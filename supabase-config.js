"use strict";

/*
  Configuração pública do Supabase da Central da Família.

  A chave abaixo é a publishable key: ela foi feita para ficar no
  front-end (inclusive no GitHub Pages). Quem protege os dados da
  família é o login por e-mail + as regras de acesso (RLS) do banco,
  definidas em supabase/schema.sql.

  NUNCA coloque aqui (nem em nenhum arquivo do repositório):
  - a chave service_role / secret key;
  - a senha do banco de dados.
  Essas são secretas e dariam acesso total ao projeto.
*/
window.CENTRAL_DA_FAMILIA_SUPABASE = {
  url: "https://oodaqyfacfwsniuylfjm.supabase.co",
  publishableKey: "sb_publishable_PeAFWWN6o_zm-vpAhK5tFw_0K2lwBbW"
};
