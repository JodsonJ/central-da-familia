"use strict";

/*
  Service worker simples da Central da Família.
  Guarda os arquivos do app para abrir offline. Os dados da família
  continuam no localStorage do navegador (não vão para este cache) e,
  com login, sincronizam com o Supabase quando há internet.
  Ao publicar uma versão nova, aumente o número da versão abaixo.
*/
const CACHE_NAME = "central-da-familia-v2";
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
