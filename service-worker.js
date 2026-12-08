'use strict';

/* ============================================================
 成长冒险岛 v9.2.0 Service Worker
 ============================================================ */

const CACHE_PREFIX = 'gracie-pwa-';
const CACHE_VERSION = 'v9.2.0-20261208-star-cash-4';

const STATIC_CACHE =
  `${CACHE_PREFIX}${CACHE_VERSION}-static`;

const RUNTIME_CACHE =
  `${CACHE_PREFIX}${CACHE_VERSION}-runtime`;

const CORE_ASSETS = [
  './',
  './index.html',
  './v9-sync-patch.js',
  './v9.1-screen-rules.js',
  './v9.2-star-cash.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith(CACHE_PREFIX) &&
                key !== STATIC_CACHE &&
                key !== RUNTIME_CACHE
            )
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

async function handleNavigation(request) {
  try {
    const response = await fetch(request, {
      cache: 'no-store'
    });

    if (response && response.ok) {
      const cache = await caches.open(RUNTIME_CACHE);

      await cache.put(
        request,
        response.clone()
      );
    }

    return response;
  } catch (error) {
    return (
      (await caches.match(request)) ||
      (await caches.match('./index.html')) ||
      (await caches.match('./')) ||
      new Response(
        '应用当前处于离线状态，且尚未完成离线缓存。',
        {
          status: 503,
          statusText: 'Service Unavailable',
          headers: {
            'Content-Type':
              'text/plain; charset=utf-8'
          }
        }
      )
    );
  }
}

async function handleStaticAsset(request) {
  try {
    const response = await fetch(request, {
      cache: 'no-cache'
    });

    if (
      response &&
      response.ok &&
      response.type === 'basic'
    ) {
      const cache = await caches.open(
        RUNTIME_CACHE
      );

      await cache.put(
        request,
        response.clone()
      );
    }

    return response;
  } catch (error) {
    const cached = await caches.match(request);

    if (cached) {
      return cached;
    }

    return new Response('', {
      status: 504,
      statusText: 'Gateway Timeout'
    });
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;

  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) {
    return;
  }

  const acceptsHTML = (
    request.headers.get('accept') || ''
  ).includes('text/html');

  if (
    request.mode === 'navigate' ||
    acceptsHTML
  ) {
    event.respondWith(
      handleNavigation(request)
    );
    return;
  }

  event.respondWith(
    handleStaticAsset(request)
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;

  if (
    data === 'SKIP_WAITING' ||
    (
      data &&
      data.type === 'SKIP_WAITING'
    )
  ) {
    self.skipWaiting();
  }
});
