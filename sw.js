/* ARJO Canvas offline shell cache by A.R.J.
   Caches only the app package. User artwork is never cached, stored, or
   transmitted by this worker. Missing binary icons never block install. */
"use strict";
var CACHE = "arjo-canvas-shell-v1";
var SHELL = [
  "./",
  "index.html",
  "style.css",
  "core.js",
  "guide.js",
  "app.js",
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
      if (cached) return cached;
      return fetch(request).catch(function () {
        if (request.mode === "navigate") return caches.match("index.html");
        throw new Error("Offline and not cached.");
      });
    })
  );
});
