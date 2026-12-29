/**
 * Đăng ký Service Worker PWA cho bản Web Production (bỏ qua khi chạy dev local hoặc trong Capacitor Native).
 */
export function registerPwa() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  if (!import.meta.env.PROD) return;
  // Khi chạy trong Capacitor Native Shell, OTA updater sẽ quản lý cache thay vì Service Worker.
  if (window.Capacitor?.isNativePlatform?.()) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Yên lặng nếu trình duyệt chặn SW (vd chế độ ẩn danh)
    });
  });
}
