/* ARJO Canvas offline shell cache by A.R.J.
   Caches only the app package. User artwork is never cached, stored, or
   transmitted by this worker. Missing binary icons never block install. */
"use strict";
var CACHE = "arjo-canvas-shell-v10";
var SHELL = [
  "./",
  "index.html", "arj-home.webp", "arj-donate.webp",
  "style.css",
  "core.js",
  "rust-core.js",
  "rust-core.wasm",
  "guide.js",
  "app.js",
  "locale-en.js",
  "manifest.webmanifest",
  "icon.svg"
];
var OPTIONAL = [
  "icon-96.png",
  "icon-192.png",
  "icon-512.png",
  "icon-maskable-512.png",
  "apple-touch-icon.png",
  "favicon.ico"
];
self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return cache.addAll(SHELL).then(function () {
        /* Optional assets are cached one by one; a missing icon or a
           partial package must not fail the whole install. */
        return Promise.all(OPTIONAL.map(function (asset) {
          return cache.add(asset).catch(function () { return null; });
        }));
      });
    }).then(function () { return self.skipWaiting(); })
  );
});
self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (key) { return key !== CACHE; })
        .map(function (key) { return caches.delete(key); }));
    }).then(function () { return self.clients.claim(); })
  );
});
self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(function (cached) {
      /* Stale-while-revalidate: instant offline start, and a newer app
         shell replaces the cached copy in the background instead of the
         first cached version being served forever. */
      var network = fetch(request).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(CACHE).then(function (cache) { cache.put(request, copy); });
        }
        return response;
      }).catch(function () {
        if (cached) return cached;
        if (request.mode === "navigate") return caches.match("index.html");
        throw new Error("Offline and not cached.");
      });
      return cached || network;
    })
  );
});
