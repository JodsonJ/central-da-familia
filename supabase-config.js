"use strict";

/*
  Configuração pública do Supabase da Central da Família.

  A chave abaixo é a publishable key: ela foi feita para ficar no
  front-end (inclusive no GitHub Pages). Quem protege os dados da
  família é o login por e-mail + as regras de acesso (RLS) do banco,
  definidas em supabase/schema.sql.

  A vapidPublicKey também é pública: ela identifica o app para o
  serviço de Web Push do navegador e precisa ficar no front-end.
  A chave VAPID PRIVADA correspondente nunca entra aqui nem no
  repositório; ela fica só como segredo VAPID_PRIVATE_KEY da
  Edge Function no Supabase.

  NUNCA coloque aqui (nem em nenhum arquivo do repositório):
  - a chave service_role / secret key;
  - a chave VAPID privada;
  - a senha do banco de dados.
  Essas são secretas e dariam acesso total ao projeto ou permitiriam
  enviar notificações em nome do app.
*/
window.CENTRAL_DA_FAMILIA_SUPABASE = {
  url: "https://oodaqyfacfwsniuylfjm.supabase.co",
  publishableKey: "sb_publishable_PeAFWWN6o_zm-vpAhK5tFw_0K2lwBbW",
  vapidPublicKey: "BDbMvBkeucH7LksuEEeLCObiiQmT0VXuTMVQAfZp6obItjD6DUhmmJ78mPWtE7MQq1wgdYfeIDQ4SuMHuP67MXA"
};
