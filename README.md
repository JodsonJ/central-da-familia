# Central da Família 🏠

Aplicativo web da família do Jodson, Sara, Bia e Jorge, juntando duas ideias:

- **Central da Família:** lista de compras, tarefas da casa, mural de recados e votação (jantar, filme etc.).
- **Desafio em Família:** pontos por tarefas e boas ações, ranking da semana, histórico e recompensas.

É um **PWA estático**, sem etapa de build: HTML, CSS e JavaScript puro, mais a biblioteca
`@supabase/supabase-js` (versão fixada) carregada do CDN jsDelivr para login e sincronização.
Foi feito para ser publicado no **GitHub Pages** (repositório público `JodsonJ/central-da-familia`)
e instalado na tela inicial do celular.

> **Estado atual:** sincronização com Supabase implementada (v1), ainda **não publicada**.
> Sem login, os dados ficam salvos só neste navegador (`localStorage`).
> Com login por link mágico no e-mail, os dados são compartilhados entre os aparelhos
> da família pela tabela `family_state` do Supabase, protegida por login + RLS +
> lista de e-mails autorizados. Para ativar, siga o passo a passo abaixo.

## O que já funciona

- **Perfis dos 4 membros** (Jodson, Sara, Bia e Jorge), **sem troca manual de perfil**:
  quem está usando é definido pelo login — cada e-mail autorizado é vinculado a um
  `member_id` no Supabase e o topo do app só mostra "Você está usando como …".
  Em **Ajustes**, cada pessoa altera apenas o próprio nome; os outros ficam bloqueados.
- **Lista de compras:** adicionar, marcar como comprado, excluir e ver quem adicionou.
  Botão para limpar os itens já comprados.
- **Tarefas da casa:** adicionar com responsável e pontos; ao concluir, os pontos vão para
  **quem concluiu** (mesmo se a tarefa estava com outra pessoa). Reabrir a tarefa remove os pontos.
- **Mural de recados:** publicar e excluir recados, com autor e horário.
- **Votação:** criar pergunta com opções, um voto por membro, resultado com barras,
  percentuais e quem votou em cada opção.
- **Desafio em Família:** ranking de pontos da semana (segunda a domingo), pontos extras
  por boas ações, histórico de pontos e lista de recompensas editável
  (ex.: vencedor escolhe o filme ou o cardápio de domingo).
- **Login e sincronização:** em **Ajustes → Conta e sincronização**, cada pessoa entra com o
  próprio e-mail (link mágico, sem senha) e o app confirma o perfil vinculado àquele
  e-mail pela RPC `my_family_member`. Sem login, não há troca de perfil: o app mostra um
  aviso para entrar. O estado inteiro do app é compartilhado:
  a primeira pessoa a entrar envia os dados do aparelho dela; as outras recebem os dados
  da família ao entrar. Alterações sobem automaticamente e chegam aos outros aparelhos
  por realtime (com verificação periódica de reserva). O banner no topo mostra o estado:
  modo local, sincronizando, sincronizado ou erro.
- **PWA:** `manifest.webmanifest` + service worker para instalar na tela inicial
  e abrir offline (os dados locais continuam acessíveis sem internet; a sincronização
  retoma quando a conexão voltar).
- **Dados de exemplo** genéricos (compras, tarefas, recado, votação, pontos e recompensas)
  marcados como "exemplo", com botão **Apagar exemplos** no topo e em Ajustes.
  Dica: apague os exemplos antes de a família começar a usar de verdade.

## Como rodar localmente

A forma recomendada é um servidor local simples (assim o service worker, a instalação
e o retorno do link mágico funcionam):

```bash
cd central-da-familia
python3 -m http.server 8000
```

Depois abra <http://localhost:8000> no navegador.

Também dá para abrir o `index.html` direto com dois cliques: o app funciona em modo local,
mas **sem** service worker/offline, sem instalação e sem login (o link mágico precisa de
uma URL `http://localhost` ou `https://`).

## Estrutura

```text
central-da-familia/
├── index.html              # estrutura das telas (Início, Compras, Tarefas, Mural, Votação, Desafio, Ajustes)
├── styles.css              # visual mobile-first, sem fontes ou CSS externos
├── supabase-config.js      # URL do projeto + chave publishable (pública)
├── app.js                  # lógica do app + camada de sincronização (objeto `sync`)
├── supabase/
│   └── schema.sql          # tabelas, RLS e realtime para rodar no SQL Editor
├── manifest.webmanifest    # nome, cores e ícones do PWA
├── sw.js                   # service worker (cache offline dos arquivos do app)
├── icons/
│   ├── icon.svg
│   ├── icon-192.png
│   ├── icon-512.png
│   └── icon-maskable-512.png
└── README.md
```

## Ativar a sincronização (passo a passo para o Jodson)

O projeto Supabase já existe (`https://oodaqyfacfwsniuylfjm.supabase.co`) e a URL +
chave publishable já estão em `supabase-config.js`. Faltam estes passos no painel:

### 1. Criar as tabelas e as regras de acesso

1. Abra o painel do Supabase e entre no projeto.
2. Vá em **SQL Editor → New query**.
3. Cole **todo** o conteúdo de [`supabase/schema.sql`](supabase/schema.sql) e clique em **Run**.
   Pode rodar de novo se precisar: o script é idempotente.

Isso cria:

- `family_allowlist`: e-mails autorizados, cada um com o seu `member_id`
  (`jodson`, `sara`, `bia` ou `jorge`). RLS ligado e **nenhuma** policy para clientes —
  só você gerencia pelo SQL Editor. A RPC `my_family_member()` devolve ao app apenas o
  perfil do e-mail logado, sem expor a lista.
- `family_state`: uma única linha (`id = 'familia'`) com o estado do app em JSON.
  Só lê/cria/atualiza quem está logado **e** com o e-mail na allowlist. Sem delete pelo app.
- Realtime habilitado para avisar os outros aparelhos quando algo mudar.

### 2. Cadastrar os e-mails da família, cada um com o seu perfil

Ainda no **SQL Editor**, rode (trocando pelos e-mails reais, em letras minúsculas).
O `member_id` é o perfil travado daquele login — é ele que impede alguém de usar
o app como outra pessoa por engano:

```sql
insert into public.family_allowlist (email, member_id) values
  ('email-do-jodson@exemplo.com', 'jodson'),
  ('email-da-sara@exemplo.com', 'sara'),
  ('email-da-bia@exemplo.com', 'bia'),
  ('email-do-jorge@exemplo.com', 'jorge')
on conflict (email) do update set member_id = excluded.member_id;
```

Não coloque os e-mails reais neste README nem no `schema.sql` do GitHub se não quiser
deixá-los públicos no repositório — rode o comando direto no painel.

#### Já tinha rodado o schema antigo (sem `member_id`)?

Rode este SQL de atualização no **SQL Editor** — ele cria a coluna, a regra de valores,
a RPC `my_family_member()` e já vincula o e-mail do Jodson ao perfil `jodson`
(depois é só repetir o `insert` acima para Sara, Bia e Jorge):

```sql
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

create unique index if not exists family_allowlist_member_id_unique
  on public.family_allowlist (member_id)
  where member_id is not null;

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

insert into public.family_allowlist (email, member_id)
values ('jodsonj@gmail.com', 'jodson')
on conflict (email) do update set member_id = excluded.member_id;

select email, member_id from public.family_allowlist order by email;
```

Rodar o `supabase/schema.sql` inteiro de novo também funciona: ele é idempotente e
já inclui essa atualização (só o vínculo dos e-mails continua manual).

> Importante: qualquer pessoa pode pedir um link mágico e criar conta, mas **só os
> e-mails da allowlist conseguem ler ou alterar os dados da família**. Quem estiver
> fora da lista vê uma mensagem de "e-mail ainda não autorizado" e continua em modo local.

### 3. Configurar as URLs de retorno do login

No painel: **Authentication → URL Configuration**

- **Site URL:** `https://jodsonj.github.io/central-da-familia/`
- **Redirect URLs** (adicione as três):
  - `https://jodsonj.github.io/central-da-familia/`
  - `http://localhost:8000`
  - `http://localhost:8000/`

Sem isso, o link mágico do e-mail não volta para o aplicativo.

### 4. Publicar no GitHub Pages

1. Enviar estes arquivos para a branch `main` do repositório `JodsonJ/central-da-familia`
   (liberando o repositório para quem for publicar, se necessário).
2. No GitHub: **Settings → Pages → Build and deployment**. Se o repositório tiver o
   workflow de publicação (`.github/workflows/pages.yml`), escolha **GitHub Actions**;
   senão, **Deploy from a branch**, branch `main`, pasta `/ (root)`.
3. O endereço ficará `https://jodsonj.github.io/central-da-familia/`.
4. No celular, abrir o endereço e usar **Adicionar à tela inicial / Instalar app**.

### 5. Cada pessoa entra uma vez

1. Abrir o app publicado, ir em **Ajustes → Conta e sincronização**.
2. Digitar o próprio e-mail (o mesmo cadastrado na allowlist) e tocar em
   **Enviar link de acesso**.
3. Abrir o e-mail **no mesmo aparelho** e tocar no link. Pronto: a sessão fica salva,
   o topo passa a mostrar "Você está usando como …" com o perfil daquele e-mail
   e os dados passam a sincronizar sozinhos. Se aparecer o aviso de perfil ainda
   não vinculado, confira o `member_id` daquele e-mail na `family_allowlist`
   (passo 2) e toque em **Sincronizar agora**.

A primeira pessoa a entrar envia os dados que estavam no aparelho dela; as demais
recebem os dados da família ao entrar. Se algo der errado (tabela não criada, e-mail
fora da lista, sem internet), o app avisa em português e continua funcionando em modo local.

## Segurança — leia antes de mexer

- O repositório e o site do GitHub Pages são **públicos**: qualquer pessoa com o link
  abre a página e vê o código, incluindo a URL do Supabase e a chave publishable.
  Isso é esperado: a chave publishable foi feita para o front-end e, sozinha, não dá
  acesso a nada — quem protege os dados é o **login + RLS + allowlist**.
- **Nunca** coloque no código ou no repositório:
  - a chave **`service_role`** / **secret key** do Supabase (acesso total, ignora RLS);
  - a **senha do banco de dados**;
  - senhas ou tokens pessoais de qualquer tipo.
- Não crie policies abertas do tipo `using (true)` para `anon`/`authenticated`:
  isso deixaria os dados da família legíveis/editáveis por qualquer pessoa.
- Ao publicar uma versão nova dos arquivos, aumente a versão do cache em `sw.js`
  (`central-da-familia-v3` → `v4` etc.) para os celulares pegarem a atualização.

## Privacidade e limitações desta v1

- O estado inteiro da família fica em **uma linha JSON** (`family_state`). É simples e
  suficiente para 4 pessoas, mas edições simultâneas no mesmo instante seguem a regra
  "a última gravação vence" — na prática, com debounce + realtime, conflitos são raros.
- Sem login ou sem internet, cada aparelho usa a cópia local; ao reconectar e entrar,
  o estado remoto da família é o que vale (alterações locais feitas deslogado podem
  ser substituídas na primeira sincronização).
- O perfil de quem está usando vem do login (`member_id` vinculado ao e-mail) e não
  pode ser trocado dentro do app. Sem login ou sem vínculo, o app avisa e não oferece
  troca manual — mas a navegação e a visualização continuam liberadas em modo local.
  Ações intencionais para outra pessoa continuam existindo (ex.: criar tarefa com
  responsável diferente); o que acabou foi agir *como* outra pessoa por engano.
- Em **Ajustes** dá para apagar só os exemplos ou apagar tudo e recomeçar
  (com sincronização ativa, apaga para toda a família).
