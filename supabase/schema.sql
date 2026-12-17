-- =====================================================================
-- Central da Família — sincronização com Supabase (v1)
-- =====================================================================
-- COMO USAR (Jodson):
--   1. Abra o painel do Supabase do projeto
--      https://oodaqyfacfwsniuylfjm.supabase.co
--   2. Vá em SQL Editor → New query, cole TODO este arquivo e clique em Run.
--      Pode rodar de novo se precisar: ele foi feito para ser idempotente.
--   3. Depois, insira os e-mails da família na tabela family_allowlist,
--      cada um com o seu member_id ('jodson', 'sara', 'bia' ou 'jorge';
--      exemplo comentado no final deste arquivo). Use letras minúsculas.
--      Só quem estiver nessa lista consegue ler/alterar os dados,
--      mesmo que outra pessoa crie conta e faça login no app. O
--      member_id é o perfil travado daquele login: não há troca manual
--      de perfil dentro do aplicativo.
--   4. Configure as URLs de retorno do login (Authentication → URL
--      Configuration):
--        Site URL:      https://jodsonj.github.io/central-da-familia/
--        Redirect URLs: https://jodsonj.github.io/central-da-familia/
--                       http://localhost:8000
--                       http://localhost:8000/
--      Sem isso, o link mágico do e-mail não volta para o aplicativo.
--   5. O recurso "Chamar atenção" usa as tabelas family_alerts e
--      push_subscriptions criadas abaixo. Com o app aberto, o alerta
--      chega por realtime. Para notificação com o app fechado, ainda
--      é preciso publicar a Edge Function e o Database Webhook
--      descritos no README (seção "Alertas dos pais e notificações").
--
-- SEGURANÇA:
--   - A chave publishable do front-end é pública; quem protege os dados
--     é o login + o Row Level Security (RLS) abaixo.
--   - NUNCA coloque a chave service_role/secret nem a senha do banco
--     no código do app ou no repositório do GitHub.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Lista de e-mails autorizados da família, com o perfil de cada um
--    RLS ligado e NENHUMA policy para clientes: ninguém lê nem altera
--    esta tabela pelo aplicativo. Só você, aqui no SQL Editor.
--    member_id liga o e-mail ao perfil do app ('jodson', 'sara', 'bia'
--    ou 'jorge') e pode ficar nulo até o vínculo ser informado.
-- ---------------------------------------------------------------------
create table if not exists public.family_allowlist (
  email text primary key,
  member_id text,
  created_at timestamptz not null default now(),
  constraint family_allowlist_email_lowercase check (email = lower(email)),
  constraint family_allowlist_member_id_check
    check (member_id is null or member_id in ('jodson', 'sara', 'bia', 'jorge'))
);

-- Para quem já tinha rodado o schema antigo, sem a coluna member_id:
alter table public.family_allowlist
  add column if not exists member_id text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'family_allowlist_member_id_check'
      and conrelid = 'public.family_allowlist'::regclass
  ) then
    alter table public.family_allowlist
      add constraint family_allowlist_member_id_check
      check (member_id is null or member_id in ('jodson', 'sara', 'bia', 'jorge'));
  end if;
end;
$$;

-- Um perfil pertence a um único e-mail (evita dois logins como a mesma pessoa).
create unique index if not exists family_allowlist_member_id_unique
  on public.family_allowlist (member_id)
  where member_id is not null;

alter table public.family_allowlist enable row level security;

revoke all on table public.family_allowlist from anon, authenticated;

-- ---------------------------------------------------------------------
-- 2) Estado compartilhado do aplicativo (uma única linha: id 'familia')
--    Guarda compras, tarefas, recados, votação, pontos, recompensas
--    e nomes dos perfis em um JSON, no mesmo formato do localStorage.
-- ---------------------------------------------------------------------
create table if not exists public.family_state (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text,
  constraint family_state_single_row check (id = 'familia')
);

alter table public.family_state enable row level security;

-- Realtime precisa da linha completa para avisar os outros aparelhos.
alter table public.family_state replica identity full;

-- ---------------------------------------------------------------------
-- 3) Função auxiliar: o usuário logado está na lista da família?
--    SECURITY DEFINER para conseguir consultar a allowlist sem expor
--    os e-mails para os clientes (a tabela continua sem policies).
-- ---------------------------------------------------------------------
create or replace function public.is_family_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.family_allowlist
    where email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

revoke all on function public.is_family_member() from public, anon;
grant execute on function public.is_family_member() to authenticated;

-- ---------------------------------------------------------------------
-- 3b) Qual é o perfil (member_id) do usuário logado?
--     O app chama esta RPC ao entrar e trava o perfil nesse membro,
--     sem opção de trocar para outra pessoa. Retorna null quando o
--     e-mail não está na lista ou o member_id ainda não foi informado.
--     SECURITY DEFINER para consultar a allowlist sem expor os e-mails
--     (a tabela continua sem policies para clientes).
-- ---------------------------------------------------------------------
create or replace function public.my_family_member()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select member_id
  from public.family_allowlist
  where email = lower(coalesce(auth.jwt() ->> 'email', ''))
  limit 1;
$$;

revoke all on function public.my_family_member() from public, anon;
grant execute on function public.my_family_member() to authenticated;

-- ---------------------------------------------------------------------
-- 4) Atualizar updated_at automaticamente a cada gravação
-- ---------------------------------------------------------------------
create or replace function public.family_state_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists family_state_touch_updated_at on public.family_state;
create trigger family_state_touch_updated_at
  before insert or update on public.family_state
  for each row
  execute function public.family_state_touch_updated_at();

-- ---------------------------------------------------------------------
-- 5) Permissões + policies (RLS) da family_state
--    - anon (sem login): nenhum acesso.
--    - authenticated fora da allowlist: nenhum acesso.
--    - authenticated na allowlist: ler, criar e atualizar a linha
--      da família. Sem delete pelo aplicativo.
-- ---------------------------------------------------------------------
revoke all on table public.family_state from anon, authenticated;
grant select, insert, update on table public.family_state to authenticated;

drop policy if exists "familia pode ler o estado" on public.family_state;
create policy "familia pode ler o estado"
  on public.family_state
  for select
  to authenticated
  using (public.is_family_member());

drop policy if exists "familia pode criar o estado" on public.family_state;
create policy "familia pode criar o estado"
  on public.family_state
  for insert
  to authenticated
  with check (id = 'familia' and public.is_family_member());

drop policy if exists "familia pode atualizar o estado" on public.family_state;
create policy "familia pode atualizar o estado"
  on public.family_state
  for update
  to authenticated
  using (public.is_family_member())
  with check (id = 'familia' and public.is_family_member());

-- (Sem policy de delete: clientes não apagam a linha da família.
--  "Apagar tudo" no app apenas grava um estado vazio por cima.)

-- ---------------------------------------------------------------------
-- 6) Alertas "Chamar atenção" (só os pais enviam para Bia/Jorge)
--    O app cria uma linha por filho: ao escolher "os dois", ele insere
--    uma linha para 'bia' e outra para 'jorge', para cada um confirmar
--    a ciência separadamente. O valor 'ambos' também é aceito pelo
--    banco/Edge Function para um alerta único dirigido aos dois.
-- ---------------------------------------------------------------------
create table if not exists public.family_alerts (
  id uuid primary key default gen_random_uuid(),
  sender_member_id text not null
    check (sender_member_id in ('jodson', 'sara')),
  target_member_id text not null
    check (target_member_id in ('bia', 'jorge', 'ambos')),
  message text not null
    check (char_length(btrim(message)) between 1 and 240),
  created_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  acknowledged_by text
    check (acknowledged_by is null or acknowledged_by in ('bia', 'jorge')),
  constraint family_alerts_acknowledgement_pair
    check ((acknowledged_at is null) = (acknowledged_by is null))
);

create index if not exists family_alerts_target_created_idx
  on public.family_alerts (target_member_id, created_at desc);

alter table public.family_alerts enable row level security;
alter table public.family_alerts replica identity full;

-- Proteção extra no banco: depois de criado, um alerta só pode mudar
-- nos campos de ciência (acknowledged_at/acknowledged_by). Mensagem,
-- remetente, destino e data são imutáveis pelo aplicativo, e um
-- alerta já confirmado não pode ser alterado de novo.
create or replace function public.family_alerts_protect_update()
returns trigger
language plpgsql
as $$
begin
  if new.id is distinct from old.id
     or new.sender_member_id is distinct from old.sender_member_id
     or new.target_member_id is distinct from old.target_member_id
     or new.message is distinct from old.message
     or new.created_at is distinct from old.created_at then
    raise exception 'Um alerta da família não pode ser alterado depois de enviado.';
  end if;

  if old.acknowledged_at is not null then
    raise exception 'Este alerta já foi confirmado.';
  end if;

  if new.acknowledged_at is null or new.acknowledged_by is null then
    raise exception 'A confirmação precisa informar quem viu e quando.';
  end if;

  if not (
    new.acknowledged_by = old.target_member_id
    or (old.target_member_id = 'ambos' and new.acknowledged_by in ('bia', 'jorge'))
  ) then
    raise exception 'Só o filho que recebeu o alerta pode confirmar a ciência.';
  end if;

  return new;
end;
$$;

drop trigger if exists family_alerts_protect_update on public.family_alerts;
create trigger family_alerts_protect_update
  before update on public.family_alerts
  for each row
  execute function public.family_alerts_protect_update();

revoke all on table public.family_alerts from anon, authenticated;
grant select, insert, update on table public.family_alerts to authenticated;

-- Membros da família podem ler os alertas (o app mostra apenas os do
-- próprio perfil; os pais conseguem acompanhar o que enviaram).
drop policy if exists "familia pode ler alertas" on public.family_alerts;
create policy "familia pode ler alertas"
  on public.family_alerts
  for select
  to authenticated
  using (public.is_family_member());

-- SOMENTE Jodson e Sara enviam, e ninguém finge ser o outro pai/mãe:
-- sender_member_id precisa ser exatamente o perfil do login.
drop policy if exists "pais podem enviar alertas" on public.family_alerts;
create policy "pais podem enviar alertas"
  on public.family_alerts
  for insert
  to authenticated
  with check (
    public.my_family_member() in ('jodson', 'sara')
    and sender_member_id = public.my_family_member()
    and acknowledged_at is null
    and acknowledged_by is null
  );

-- Só o filho alvo confirma a ciência, em nome dele mesmo.
drop policy if exists "filho pode confirmar alerta" on public.family_alerts;
create policy "filho pode confirmar alerta"
  on public.family_alerts
  for update
  to authenticated
  using (
    acknowledged_at is null
    and (
      target_member_id = public.my_family_member()
      or (
        target_member_id = 'ambos'
        and public.my_family_member() in ('bia', 'jorge')
      )
    )
  )
  with check (
    acknowledged_at is not null
    and acknowledged_by = public.my_family_member()
    and (
      target_member_id = public.my_family_member()
      or (
        target_member_id = 'ambos'
        and public.my_family_member() in ('bia', 'jorge')
      )
    )
  );

-- Sem policy de delete: alertas não são apagados pelo aplicativo.

-- ---------------------------------------------------------------------
-- 7) Inscrições de Web Push de cada celular
--    Cada membro só enxerga/gerencia as inscrições do próprio perfil.
--    A Edge Function usa a service role (só no servidor) para ler os
--    destinos dos filhos e enviar a notificação com o app fechado.
-- ---------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  member_id text not null
    check (member_id in ('jodson', 'sara', 'bia', 'jorge')),
  endpoint text not null unique
    check (char_length(endpoint) between 1 and 2048),
  subscription jsonb not null
    check (jsonb_typeof(subscription) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_subscriptions_member_idx
  on public.push_subscriptions (member_id);

alter table public.push_subscriptions enable row level security;

create or replace function public.push_subscriptions_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists push_subscriptions_touch_updated_at
  on public.push_subscriptions;
create trigger push_subscriptions_touch_updated_at
  before update on public.push_subscriptions
  for each row
  execute function public.push_subscriptions_touch_updated_at();

revoke all on table public.push_subscriptions from anon, authenticated;
grant select, insert, update, delete
  on table public.push_subscriptions to authenticated;

drop policy if exists "membro le as proprias inscricoes push"
  on public.push_subscriptions;
create policy "membro le as proprias inscricoes push"
  on public.push_subscriptions
  for select
  to authenticated
  using (member_id = public.my_family_member());

drop policy if exists "membro cria as proprias inscricoes push"
  on public.push_subscriptions;
create policy "membro cria as proprias inscricoes push"
  on public.push_subscriptions
  for insert
  to authenticated
  with check (member_id = public.my_family_member());

drop policy if exists "membro atualiza as proprias inscricoes push"
  on public.push_subscriptions;
create policy "membro atualiza as proprias inscricoes push"
  on public.push_subscriptions
  for update
  to authenticated
  using (member_id = public.my_family_member())
  with check (member_id = public.my_family_member());

drop policy if exists "membro apaga as proprias inscricoes push"
  on public.push_subscriptions;
create policy "membro apaga as proprias inscricoes push"
  on public.push_subscriptions
  for delete
  to authenticated
  using (member_id = public.my_family_member());

-- ---------------------------------------------------------------------
-- 8) Realtime: avisar os outros aparelhos quando o estado mudar e
--    entregar alertas na hora para quem estiver com o app aberto
-- ---------------------------------------------------------------------
do $$
declare
  table_name text;
begin
  foreach table_name in array array['family_state', 'family_alerts']
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = table_name
    ) then
      execute format(
        'alter publication supabase_realtime add table public.%I',
        table_name
      );
    end if;
  end loop;
exception
  when undefined_object then
    -- Publicação de realtime ainda não existe neste projeto:
    -- o estado continua por verificação periódica e os alertas são
    -- conferidos ao abrir o app; o push depende da Edge Function.
    raise notice 'Publicação supabase_realtime não encontrada; realtime não habilitado.';
end;
$$;

-- =====================================================================
-- 9) PASSO MANUAL: cadastre os e-mails da família com o perfil de cada um
-- =====================================================================
-- Tire o comentário das linhas abaixo, troque pelos e-mails reais
-- (Jodson, Sara, Bia e Jorge, sempre em letras minúsculas) e rode
-- este trecho no SQL Editor. O member_id é o perfil travado daquele
-- login. Não coloque os e-mails reais neste arquivo no GitHub se não
-- quiser deixá-los públicos no repositório.
--
-- insert into public.family_allowlist (email, member_id) values
--   ('email-do-jodson@exemplo.com', 'jodson'),
--   ('email-da-sara@exemplo.com', 'sara'),
--   ('email-da-bia@exemplo.com', 'bia'),
--   ('email-do-jorge@exemplo.com', 'jorge')
-- on conflict (email) do update set member_id = excluded.member_id;
--
-- Para conferir quem está autorizado e com qual perfil:
-- select email, member_id, created_at from public.family_allowlist order by email;
--
-- Para remover alguém:
-- delete from public.family_allowlist where email = 'pessoa@exemplo.com';
-- =====================================================================
