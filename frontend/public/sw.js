/* FounderAI Lightweight PWA Service Worker
 * - Network-first cho HTML & điều hướng: push code mới lên web là PWA nhận ngay ở lần mở kế tiếp.
 * - KHÔNG bao giờ cache /api/* hoặc /socket.io/* để tránh giữ dữ liệu cũ hay lỗi phiên đăng nhập.
 * - Cache-first cho tài nguyên tĩnh có hash (/assets/*, /icons/*).
 */

const CACHE_NAME = 'founderai-static-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Bỏ qua tuyệt đối API, WebSocket, OTA bundles
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/socket.io/') ||
    url.pathname.startsWith('/mobile-ota/')
  ) {
    return;
  }

  // Tài nguyên tĩnh có hash hoặc icon PWA -> cache-first
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request).then((res) => {
            if (res && res.ok) {
              cache.put(request, res.clone());
            }
            return res;
          });
        })
      )
    );
    return;
  }

  // Điều hướng HTML -> network-first (luôn lấy bản web mới nhất sau khi deploy)
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('/index.html'))
    );
  }
});
