import { Capacitor } from '@capacitor/core';

/**
 * Tiện ích nhận diện môi trường ứng dụng Native (Capacitor iOS / Android) và cầu nối plugin native.
 * An toàn tuyệt đối trên Web & Vitest (mọi lời gọi plugin đều có fallback no-op).
 */

export function isNativeApp() {
  try {
    return Boolean(Capacitor?.isNativePlatform?.());
  } catch {
    return false;
  }
}

export function getNativePlatform() {
  try {
    return Capacitor?.getPlatform?.() || 'web';
  } catch {
    return 'web';
  }
}

export function isNativeIos() {
  return isNativeApp() && getNativePlatform() === 'ios';
}

export function isNativeAndroid() {
  return isNativeApp() && getNativePlatform() === 'android';
}

/**
 * Tuân thủ Apple App Store Guideline 3.1.1:
 * Trên iOS native shell, ẩn nút thanh toán ngoài (VietQR / mua thêm gói) để tránh bị từ chối duyệt.
 * Trên Web và Android vẫn hiển thị đầy đủ bình thường.
 */
export function shouldHideExternalBilling() {
  return isNativeIos();
}

/**
 * Mở URL ngoài (trang bảng giá, chính sách, hoá đơn...) bằng SafariViewController / Chrome Custom Tabs
 * khi đang ở trong App Native, tránh đẩy WebView thoát khỏi bundle ứng dụng.
 */
export async function openExternalUrl(url) {
  if (!url) return;
  if (isNativeApp()) {
    try {
      const { Browser } = await import('@capacitor/browser');
      await Browser.open({ url, toolbarColor: '#FBF8F3' });
      return;
    } catch {
      // fallback below
    }
  }
  if (typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

/** Rung phản hồi nhẹ cho các thao tác chính trên mobile native. */
export async function triggerHapticLight() {
  if (!isNativeApp()) return;
  try {
    const { Haptics, ImpactStyle } = await import('@capacitor/haptics');
    await Haptics.impact({ style: ImpactStyle.Light });
  } catch {
    // ignore on unsupported devices
  }
}

/** Đồng bộ màu thanh trạng thái (StatusBar) theo Light / Dark mode trên iOS & Android. */
export async function syncNativeStatusBar(isDark) {
  if (!isNativeApp()) return;
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    await StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light });
    if (isNativeAndroid()) {
      await StatusBar.setBackgroundColor({ color: isDark ? '#121110' : '#FBF8F3' });
    }
  } catch {
    // ignore
  }
}

/**
 * Khởi tạo cầu nối Native một lần khi ứng dụng khởi động:
 * - Ẩn SplashScreen sau khi React mount
 * - Đồng bộ StatusBar theo theme hiện tại
 * - Gắn xử lý nút Back cứng trên Android (quay lại lịch sử thay vì đóng app)
 */
export async function initNativeBridge({ isDark = false } = {}) {
  if (!isNativeApp()) return () => {};

  const cleanups = [];

  syncNativeStatusBar(isDark);

  try {
    const { SplashScreen } = await import('@capacitor/splash-screen');
    await SplashScreen.hide();
  } catch {
    // ignore
  }

  try {
    const { App } = await import('@capacitor/app');
    const handle = await App.addListener('backButton', ({ canGoBack }) => {
      if (canGoBack && window.history.length > 1) {
        window.history.back();
      } else {
        App.exitApp();
      }
    });
    cleanups.push(() => handle.remove());
  } catch {
    // ignore
  }

  return () => {
    cleanups.forEach((fn) => {
      try { fn(); } catch { /* ignore */ }
    });
  };
}
