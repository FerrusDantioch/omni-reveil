/* Omni-Réveil — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

/* Service Worker d'Omni-Réveil (100 % hors ligne).
   Isolation stricte sur ferrusdantioch.github.io via PREFIXE = 'omni-reveil-'.
   Aucune activation forcée : l'utilisateur choisit « Mettre à jour ». */
'use strict';

const CACHE = 'omni-reveil-v2';
const PREFIXE = 'omni-reveil-';

const FICHIERS = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './fonts/oxanium.woff2',
  './fonts/literata.woff2',
  './fonts/jetbrains-mono.woff2',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon.ico',
  './js/theme-init.js',
  './js/outils.js',
  './js/moteur-horaire.js',
  './js/stockage.js',
  './js/son-perso.js',
  './js/audio.js',
  './js/ecran.js',
  './js/notifications.js',
  './js/ui-alarmes.js',
  './js/ui-sommeil.js',
  './js/ui-chevet.js',
  './js/app.js'
];

function remplirCache() {
  return caches.open(CACHE).then((c) =>
    c.addAll(FICHIERS.map((f) => new Request(f, { cache: 'reload' })))
  );
}

function verifierCache() {
  return caches.open(CACHE)
    .then((c) => Promise.all(FICHIERS.map((f) => c.match(f))))
    .then((trouves) => (trouves.some((r) => !r) ? remplirCache() : null))
    .catch(() => {});
}

self.addEventListener('install', (e) => {
  e.waitUntil(remplirCache());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((cles) => Promise.all(
        cles.filter((k) => k.startsWith(PREFIXE) && k !== CACHE).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'activer') self.skipWaiting();
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      if (clients.length > 0) return clients[0].focus();
      return self.clients.openWindow('./');
    })
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  if (!e.request.url.startsWith(self.registration.scope)) return;

  if (e.request.mode === 'navigate') e.waitUntil(verifierCache());

  e.respondWith(
    caches.open(CACHE).then((c) =>
      c.match(e.request, { ignoreSearch: true }).then((enCache) => {
        if (enCache) return enCache;
        return fetch(e.request)
          .then((rep) => {
            if (rep && rep.status === 200 && rep.type === 'basic') {
              c.put(e.request, rep.clone()).catch(() => {});
            }
            return rep;
          })
          .catch(() => {
            if (e.request.mode === 'navigate') {
              return c.match('./index.html').then(
                (accueil) => accueil || c.match('./') || new Response('', { status: 503 })
              );
            }
            return new Response('', { status: 503 });
          });
      })
    )
  );
});
