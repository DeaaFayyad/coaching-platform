/*
 * Service worker (D-101). Deliberately small and deliberately forgetful:
 *  - it stores only static, non-personal files (build assets, icons) and one offline page;
 *  - it NEVER stores a page, an API response, a Supabase call, or anything for a signed-in user, so a shared phone
 *    can't show someone else's data, and signing out leaves nothing behind;
 *  - it never touches anything but GET requests to this site.
 */
const CACHE = "static-v1";
const OFFLINE_URL = "/offline";
const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

function isStaticAsset(url) {
  return url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/");
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && response.type === "basic") {
    const copy = response.clone();
    caches.open(CACHE).then((cache) => cache.put(request, copy));
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return; // never touch a mutation
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // never touch Supabase, fonts, anything off-site

  if (isStaticAsset(url)) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (request.mode === "navigate") {
    // Always the network. Only if it is unreachable do we show the offline page; the page itself is never kept.
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
  }
  // Everything else (data requests, auth, API) goes straight to the network, untouched.
});
