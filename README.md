# Central da Família 🏠

Aplicativo web da família do Jodson, Sara, Bia e Jorge, juntando duas ideias:

- **Central da Família:** lista de compras, tarefas da casa, mural de recados e votação (jantar, filme etc.).
- **Desafio em Família:** pontos por tarefas e boas ações, ranking da semana, histórico e recompensas.

É um **PWA estático**, sem etapa de build: HTML, CSS e JavaScript puro, mais a biblioteca
`@supabase/supabase-js` (versão fixada) carregada do CDN jsDelivr para login e sincronização.
Foi feito para ser publicado no **GitHub Pages** (repositório público `JodsonJ/central-da-familia`)
e instalado na tela inicial do celular.

> **Estado atual:** sincronização com Supabase e o recurso **"Chamar atenção"**
> (alertas dos pais para Bia e Jorge) implementados. Sem login, os dados ficam salvos
> só neste navegador (`localStorage`). Com login por link mágico no e-mail, os dados
> são compartilhados entre os aparelhos da família pela tabela `family_state` do
> Supabase, protegida por login + RLS + lista de e-mails autorizados.
> O alerta já funciona com o app aberto (realtime + tela cheia + som + vibração).
> Para chegar também com o app **fechado**, falta ativar o Web Push no Supabase
> (Edge Function + webhook + segredos), como explicado em
> ["Alertas dos pais e notificações"](#alertas-dos-pais-e-notificações-push).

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
- **📣 Chamar atenção (só os pais):** Jodson e Sara veem, na tela inicial, um cartão
  para enviar alerta para a Bia, para o Jorge ou para os dois, com atalhos
  ("Almoço pronto! 🍽️", "Voltem pra casa 🏠", "Tomem cuidado ⚠️",
  "Venham aqui, por favor") ou mensagem livre. Bia, Jorge e quem não entrou
  **não veem** o formulário — e a RLS do banco também só aceita envio dos pais.
  No celular do filho, com o app aberto, o alerta chega na hora por realtime e abre
  em **tela cheia**, com **bipes**, **vibração** e botão **"Vi! 👍"** para confirmar a
  ciência. Ao abrir/entrar, o app também confere alertas das últimas 2 horas ainda
  não confirmados. Com as notificações ativadas (ver abaixo), o alerta chega mesmo
  com o app fechado.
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
├── supabase-config.js      # URL do projeto + chave publishable + chave VAPID pública
├── app.js                  # lógica do app + sincronização + alertas (objeto `sync`)
├── supabase/
│   ├── schema.sql          # tabelas, RLS e realtime para rodar no SQL Editor
│   └── functions/
│       └── send-alert-push/
│           └── index.ts    # Edge Function que envia o Web Push (app fechado)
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
- `family_alerts`: alertas do "Chamar atenção". Só Jodson/Sara inserem (e só em nome
  do próprio perfil); a família lê; só o filho alvo confirma a ciência
  (`acknowledged_at`/`acknowledged_by`). Um trigger impede alterar mensagem,
  remetente ou destino depois do envio. Sem delete pelo app.
- `push_subscriptions`: inscrição Web Push de cada celular. Cada membro só
  lê/cria/atualiza/apaga as inscrições do próprio perfil.
- Realtime habilitado para `family_state` e `family_alerts`, para avisar os outros
  aparelhos na hora.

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

## Alertas dos pais e notificações (push)

### O que já funciona sem ativar o push

Com a versão nova publicada e o `supabase/schema.sql` atualizado rodado no SQL Editor:

- Jodson e Sara enviam o alerta pela tela inicial (**📣 Chamar atenção**).
- Se o filho estiver com o app **aberto** (mesmo em segundo plano na aba), o alerta
  chega por realtime, abre em tela cheia, toca bipes, vibra e — se a permissão de
  notificação estiver concedida — mostra a notificação do sistema.
- Se o app estava fechado, ao abrir/entrar o filho vê alertas das **últimas 2 horas**
  ainda não confirmados.

### O que o push adiciona

Com o Web Push ativado, a notificação chega no celular da Bia e do Jorge **mesmo com
o app fechado**. Para isso, um Database Webhook avisa a Edge Function
`send-alert-push` a cada alerta novo, e ela envia a notificação assinada com as
chaves VAPID para os celulares inscritos em `push_subscriptions`.

As chaves VAPID **já foram geradas**: a pública já está em `supabase-config.js`
(`vapidPublicKey`) e a privada será entregue ao Jodson separadamente, para cadastrar
como segredo. **Não é preciso gerar chaves novas** — e a privada nunca deve entrar
no código nem no repositório.

### Passo a passo para ativar (Jodson)

1. **Rodar o schema atualizado:** no Supabase, **SQL Editor**, cole todo o
   `supabase/schema.sql` atual e clique em **Run** (idempotente; cria
   `family_alerts`, `push_subscriptions`, RLS e realtime dos alertas).
2. **Publicar a versão nova do app** no GitHub Pages (arquivos alterados:
   `index.html`, `app.js`, `styles.css`, `sw.js`, `supabase-config.js`,
   `supabase/schema.sql` e este README). A chave VAPID pública já vai no
   `supabase-config.js`.
3. **Cadastrar os segredos da Edge Function:** no Supabase, vá em
   **Edge Functions → Secrets** (ou **Project Settings → Edge Functions**) e adicione:
   - `VAPID_PUBLIC_KEY`: a mesma chave pública que está em `supabase-config.js`
     (campo `vapidPublicKey`);
   - `VAPID_PRIVATE_KEY`: a chave privada entregue separadamente ao Jodson
     (cole só aqui, nunca no GitHub);
   - `VAPID_SUBJECT`: `mailto:` seguido do e-mail do Jodson
     (ex.: `mailto:seu-email@exemplo.com`);
   - `ALERT_WEBHOOK_SECRET`: invente um texto longo e aleatório (ex.: 40 caracteres
     misturando letras e números) e guarde — ele será usado de novo no webhook.
4. **Publicar a Edge Function pelo painel:** **Edge Functions → Deploy a new function
   → Via Editor**, nomeie exatamente `send-alert-push`, apague o código de exemplo,
   cole todo o conteúdo de
   [`supabase/functions/send-alert-push/index.ts`](supabase/functions/send-alert-push/index.ts)
   e clique em **Deploy**. Nas configurações da função, **desligue a verificação de
   JWT** ("Verify JWT" / "Enforce JWT verification"): quem protege a função é o
   segredo `ALERT_WEBHOOK_SECRET`, conferido no header `x-webhook-secret`.
5. **Criar o Database Webhook:** no Supabase, **Database → Webhooks → Create a new hook**:
   - **Name:** `enviar-push-alerta-familia` (ou outro nome claro);
   - **Table:** `family_alerts` (schema `public`);
   - **Events:** somente **Insert**;
   - **Type:** **Supabase Edge Function**, função `send-alert-push`
     (se preferir HTTP Request, a URL é
     `https://oodaqyfacfwsniuylfjm.supabase.co/functions/v1/send-alert-push`,
     método POST);
   - **HTTP Headers:** adicione o header `x-webhook-secret` com **o mesmo valor**
     cadastrado no segredo `ALERT_WEBHOOK_SECRET`;
   - Salve/ative o webhook.
6. **Ativar nos celulares da Bia e do Jorge (Android/Chrome):** em cada celular,
   abrir o app publicado no **Chrome atualizado**, entrar com o próprio e-mail,
   ir em **Ajustes → 🔔 Notificações neste celular**, tocar em
   **Ativar notificações neste celular** e **permitir** as notificações.
   Adicionar o app à tela inicial ajuda a abrir rápido, mas no Android o push
   funciona pelo Chrome mesmo sem instalar. Se a permissão tiver sido negada antes,
   libere nas configurações do Chrome/Android para o site
   `jodsonj.github.io` e toque no botão de novo.
7. **Testar:** Jodson ou Sara envia um alerta de teste ("Tomem cuidado ⚠️") com o
   app fechado nos celulares dos filhos. A notificação deve aparecer; ao tocar nela,
   o app abre e mostra o alerta em tela cheia para confirmar com **"Vi! 👍"**.

> Nota breve para iPhone: notificações de app web exigem iOS 16.4 ou mais novo e o
> app adicionado à tela inicial, aberto pelo ícone. Para esta família, Bia e Jorge
> usam Android, então o caminho principal é o Chrome, como acima.

### Se o push não chegar

- Confira se o filho ativou as notificações **naquele celular** e com o **próprio
  login** (a inscrição fica vinculada ao perfil; trocar de aparelho exige ativar de novo).
- Confira os logs em **Edge Functions → send-alert-push → Logs** e o histórico em
  **Database → Webhooks**. Erro 401 na função quase sempre é o header
  `x-webhook-secret` diferente do segredo `ALERT_WEBHOOK_SECRET`.
- Inscrições expiradas (404/410) são apagadas automaticamente pela função; basta o
  filho tocar em **Ativar notificações neste celular** de novo.
- Economia de bateria do Android pode atrasar notificações de alguns aparelhos;
  se acontecer, tire o Chrome/app da otimização de bateria.

## Segurança — leia antes de mexer

- O repositório e o site do GitHub Pages são **públicos**: qualquer pessoa com o link
  abre a página e vê o código, incluindo a URL do Supabase e a chave publishable.
  Isso é esperado: a chave publishable foi feita para o front-end e, sozinha, não dá
  acesso a nada — quem protege os dados é o **login + RLS + allowlist**.
- A chave **VAPID pública** (`vapidPublicKey` em `supabase-config.js`) também é
  pública por desenho: ela só identifica o app para o serviço de push.
- **Nunca** coloque no código ou no repositório:
  - a chave **`service_role`** / **secret key** do Supabase (acesso total, ignora RLS);
  - a chave **VAPID privada** (`VAPID_PRIVATE_KEY`) — só como segredo da Edge Function;
  - o segredo do webhook (`ALERT_WEBHOOK_SECRET`);
  - a **senha do banco de dados**;
  - senhas ou tokens pessoais de qualquer tipo.
- Não crie policies abertas do tipo `using (true)` para `anon`/`authenticated`:
  isso deixaria os dados da família legíveis/editáveis por qualquer pessoa.
- Ao publicar uma versão nova dos arquivos, aumente a versão do cache em `sw.js`
  (`central-da-familia-v4` → `v5` etc.) para os celulares pegarem a atualização.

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
- **Alertas:** o som com o app aberto depende das regras do navegador — se a pessoa
  nunca interagiu com a página, o navegador pode segurar o áudio até o primeiro
  toque; vibração, tela cheia e notificação continuam chamando atenção. O push com
  o app fechado depende de permissão concedida, inscrição ativa naquele celular e
  da Edge Function/webhook configurados; a entrega é do serviço de push do
  navegador/Android e pode atrasar com economia de bateria. Escolher "os dois"
  cria um alerta para cada filho, então cada um confirma a própria ciência.
