"use strict";

/*
  Service worker simples da Central da Família.
  Guarda os arquivos do app para abrir offline. Os dados da família
  continuam no localStorage do navegador (não vão para este cache) e,
  com login, sincronizam com o Supabase quando há internet.
  Ao publicar uma versão nova, aumente o número da versão abaixo.
*/
const CACHE_NAME = "central-da-familia-v4";
const APP_FILES = [
  "./",
  "./index.html",
  "./styles.css",
  "./supabase-config.js",
  "./app.js",
  "./manifest.webmanifest",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Páginas: tenta a rede primeiro (versão nova) e cai para o cache offline.
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put("./index.html", copy));
          return response;
        })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }

  // Arquivos do app: cache primeiro, rede como reserva.
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request))
  );
});

// Alertas dos pais com o app fechado (Web Push enviado pela
// Edge Function send-alert-push). O payload esperado é JSON com
// title, body, icon, badge, tag e data.url/alertId.
self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (error) {
    payload = { body: event.data ? event.data.text() : "" };
  }

  const title = payload.title || "📣 Alerta da família";
  const options = {
    body: payload.body || "Seus pais estão chamando você. Abra a Central da Família.",
    icon: payload.icon || "icons/icon-192.png",
    badge: payload.badge || "icons/icon-192.png",
    tag: payload.tag || "family-alert",
    renotify: true,
    vibrate: [300, 120, 300, 120, 500],
    data: {
      url: (payload.data && payload.data.url) || "./",
      alertId: payload.data && payload.data.alertId ? payload.data.alertId : null
    }
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawUrl = (event.notification.data && event.notification.data.url) || "./";
  // Só abre endereços do próprio app, nunca um link externo do payload.
  const targetUrl = new URL(rawUrl, self.location.origin + self.registration.scope);
  if (targetUrl.origin !== self.location.origin) {
    targetUrl.href = self.registration.scope;
  }

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (clients) => {
        for (const client of clients) {
          const clientUrl = new URL(client.url);
          if (clientUrl.origin === self.location.origin && "focus" in client) {
            if ("navigate" in client && client.url !== targetUrl.href) {
              try {
                await client.navigate(targetUrl.href);
              } catch (error) {
                // Se navegar falhar, pelo menos traz o app para frente.
              }
            }
            return client.focus();
          }
        }
        if (self.clients.openWindow) return self.clients.openWindow(targetUrl.href);
        return undefined;
      })
  );
});
