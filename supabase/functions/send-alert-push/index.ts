// Central da Família — Edge Function "send-alert-push"
//
// Recebe o Database Webhook de INSERT em public.family_alerts e envia
// Web Push para os celulares inscritos da Bia e/ou do Jorge, para o
// alerta dos pais chegar mesmo com o aplicativo fechado.
//
// Segurança:
// - O webhook precisa mandar o header "x-webhook-secret" igual ao
//   segredo ALERT_WEBHOOK_SECRET. Sem isso, a função recusa (401).
//   Por isso, no painel, esta função deve ficar com a verificação de
//   JWT desligada ("Verify JWT" off): quem protege é esse segredo.
// - SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são variáveis automáticas
//   do Supabase nas Edge Functions. A service role ignora RLS e NUNCA
//   pode ir para o app/repositório; aqui, no servidor, ela só lê as
//   inscrições push dos filhos e apaga inscrições expiradas.
// - VAPID_PRIVATE_KEY é segredo cadastrado no painel. A chave pública
//   correspondente fica em supabase-config.js (vapidPublicKey) e
//   também deve ser cadastrada como VAPID_PUBLIC_KEY.
//
// Segredos esperados (Edge Functions → Secrets):
//   VAPID_PUBLIC_KEY      chave pública VAPID (a mesma do app)
//   VAPID_PRIVATE_KEY     chave privada VAPID (nunca no repositório)
//   VAPID_SUBJECT         ex.: mailto:seu-email@exemplo.com
//   ALERT_WEBHOOK_SECRET  texto longo e aleatório, igual ao header
//                         x-webhook-secret configurado no webhook

import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

type FamilyAlert = {
  id: string;
  sender_member_id: string;
  target_member_id: string;
  message: string;
  created_at?: string;
};

type PushSubscriptionRow = {
  id: string;
  member_id: string;
  endpoint: string;
  subscription: {
    endpoint: string;
    keys?: {
      p256dh?: string;
      auth?: string;
    };
  };
};

const APP_URL = "https://jodsonj.github.io/central-da-familia/";
const SENDER_NAMES: Record<string, string> = {
  jodson: "Jodson",
  sara: "Sara",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// Comparação em tempo (quase) constante para o segredo do webhook.
function secretsMatch(received: string, expected: string): boolean {
  if (!received || !expected || received.length !== expected.length) {
    return false;
  }
  let difference = 0;
  for (let index = 0; index < received.length; index += 1) {
    difference |= received.charCodeAt(index) ^ expected.charCodeAt(index);
  }
  return difference === 0;
}

function targetMemberIds(alert: FamilyAlert): string[] {
  if (alert.target_member_id === "ambos") return ["bia", "jorge"];
  if (alert.target_member_id === "bia" || alert.target_member_id === "jorge") {
    return [alert.target_member_id];
  }
  return [];
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") {
    return jsonResponse({ error: "Método não permitido." }, 405);
  }

  const webhookSecret = Deno.env.get("ALERT_WEBHOOK_SECRET") || "";
  if (!webhookSecret) {
    console.error("ALERT_WEBHOOK_SECRET não configurado.");
    return jsonResponse({ error: "Função não configurada." }, 500);
  }
  const receivedSecret = request.headers.get("x-webhook-secret") || "";
  if (!secretsMatch(receivedSecret, webhookSecret)) {
    return jsonResponse({ error: "Não autorizado." }, 401);
  }

  const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY") || "";
  const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY") || "";
  const vapidSubject = Deno.env.get("VAPID_SUBJECT") || "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!vapidPublicKey || !vapidPrivateKey || !vapidSubject ||
      !supabaseUrl || !serviceRoleKey) {
    console.error("Faltam segredos/variáveis da Edge Function.");
    return jsonResponse({ error: "Função não configurada." }, 500);
  }

  let payload: { type?: string; table?: string; record?: FamilyAlert };
  try {
    payload = await request.json();
  } catch (_error) {
    return jsonResponse({ error: "Payload inválido." }, 400);
  }

  const alert = payload.record;
  if (payload.type !== "INSERT" || payload.table !== "family_alerts" || !alert) {
    return jsonResponse({ ignored: true, reason: "Evento sem alerta novo." });
  }
  if (!SENDER_NAMES[alert.sender_member_id]) {
    return jsonResponse({ error: "Remetente inválido." }, 400);
  }
  const targets = targetMemberIds(alert);
  const message = String(alert.message || "").trim().slice(0, 240);
  if (!targets.length || !message) {
    return jsonResponse({ error: "Alerta inválido." }, 400);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase
    .from("push_subscriptions")
    .select("id, member_id, endpoint, subscription")
    .in("member_id", targets);

  if (error) {
    console.error("Falha ao buscar inscrições push.", error.message);
    return jsonResponse({ error: "Falha ao buscar inscrições push." }, 500);
  }

  const subscriptions = (data || []) as PushSubscriptionRow[];
  if (!subscriptions.length) {
    return jsonResponse({
      sent: 0,
      removed: 0,
      reason: "Nenhum celular inscrito para receber push ainda.",
    });
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

  const senderName = SENDER_NAMES[alert.sender_member_id];
  const notificationPayload = JSON.stringify({
    title: "📣 Alerta da família",
    body: `${senderName}: ${message}`,
    icon: `${APP_URL}icons/icon-192.png`,
    badge: `${APP_URL}icons/icon-192.png`,
    tag: `family-alert-${alert.id}`,
    data: {
      url: APP_URL,
      alertId: alert.id,
    },
  });

  let sent = 0;
  let removed = 0;
  let failed = 0;

  await Promise.all(subscriptions.map(async (row) => {
    try {
      await webpush.sendNotification(row.subscription, notificationPayload, {
        TTL: 60 * 60,
        urgency: "high",
      });
      sent += 1;
    } catch (sendError) {
      const statusCode = (sendError as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) {
        // Inscrição expirada/revogada: remove para não tentar de novo.
        const { error: deleteError } = await supabase
          .from("push_subscriptions")
          .delete()
          .eq("id", row.id);
        if (!deleteError) removed += 1;
        else failed += 1;
      } else {
        failed += 1;
        console.error(
          "Falha ao enviar push.",
          statusCode || "",
          sendError instanceof Error ? sendError.message : String(sendError),
        );
      }
    }
  }));

  return jsonResponse({ sent, removed, failed });
});
