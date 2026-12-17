-- =====================================================================
-- Central da Família — sincronização com Supabase (v1)
-- =====================================================================
-- COMO USAR (Jodson):
--   1. Abra o painel do Supabase do projeto
--      https://oodaqyfacfwsniuylfjm.supabase.co
--   2. Vá em SQL Editor → New query, cole TODO este arquivo e clique em Run.
--      Pode rodar de novo se precisar: ele foi feito para ser idempotente.
--   3. Depois, insira os e-mails da família na tabela family_allowlist
--      (exemplo comentado no final deste arquivo). Use letras minúsculas.
--      Só quem estiver nessa lista consegue ler/alterar os dados,
--      mesmo que outra pessoa crie conta e faça login no app.
--   4. Configure as URLs de retorno do login (Authentication → URL
--      Configuration):
--        Site URL:      https://jodsonj.github.io/central-da-familia/
--        Redirect URLs: https://jodsonj.github.io/central-da-familia/
--                       http://localhost:8000
--                       http://localhost:8000/
--      Sem isso, o link mágico do e-mail não volta para o aplicativo.
--
-- SEGURANÇA:
--   - A chave publishable do front-end é pública; quem protege os dados
--     é o login + o Row Level Security (RLS) abaixo.
--   - NUNCA coloque a chave service_role/secret nem a senha do banco
--     no código do app ou no repositório do GitHub.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Lista de e-mails autorizados da família
--    RLS ligado e NENHUMA policy para clientes: ninguém lê nem altera
--    esta tabela pelo aplicativo. Só você, aqui no SQL Editor.
-- ---------------------------------------------------------------------
create table if not exists public.family_allowlist (
  email text primary key,
  created_at timestamptz not null default now(),
  constraint family_allowlist_email_lowercase check (email = lower(email))
);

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
-- 6) Realtime: avisar os outros aparelhos quando o estado mudar
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'family_state'
  ) then
    alter publication supabase_realtime add table public.family_state;
  end if;
exception
  when undefined_object then
    -- Publicação de realtime ainda não existe neste projeto:
    -- o app continua sincronizando ao abrir e por verificação periódica.
    raise notice 'Publicação supabase_realtime não encontrada; realtime não habilitado.';
end;
$$;

-- =====================================================================
-- 7) PASSO MANUAL: cadastre os e-mails da família
-- =====================================================================
-- Tire o comentário das linhas abaixo, troque pelos e-mails reais
-- (Jodson, Sara, Bia e Jorge, sempre em letras minúsculas) e rode
-- este trecho no SQL Editor. Não coloque os e-mails reais neste
-- arquivo no GitHub se não quiser deixá-los públicos no repositório.
--
-- insert into public.family_allowlist (email) values
--   ('email-do-jodson@exemplo.com'),
--   ('email-da-sara@exemplo.com'),
--   ('email-da-bia@exemplo.com'),
--   ('email-do-jorge@exemplo.com')
-- on conflict (email) do nothing;
--
-- Para conferir quem está autorizado:
-- select email, created_at from public.family_allowlist order by email;
--
-- Para remover alguém:
-- delete from public.family_allowlist where email = 'pessoa@exemplo.com';
-- =====================================================================
