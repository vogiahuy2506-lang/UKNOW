import { isNativeApp } from './nativePlatform.js';
import { getAppOrigin } from './hostMode.js';

const OTA_MANIFEST_PATH = '/mobile-ota/latest.json';
const LAST_APPLIED_KEY = 'founderai_mobile_ota_version';

function getOtaManifestUrl() {
  const configured = String(import.meta.env.VITE_MOBILE_OTA_URL || '').trim();
  if (configured) return configured;
  return `${getAppOrigin()}${OTA_MANIFEST_PATH}`;
}

/**
 * Tự động kiểm tra và tải bản cập nhật web OTA tự host trên `app.founderai.biz/mobile-ota/latest.json`.
 * - Gọi `notifyAppReady()` ngay khi app mở để xác nhận bản hiện tại chạy ổn (nếu lỗi JS trắng trang,
 *   `@capgo/capacitor-updater` sẽ tự rollback về bản trước đó).
 * - Tải bản mới hoàn toàn ở chế độ nền và áp dụng vào lần mở/quay lại app kế tiếp.
 * - Chi phí $0/tháng, không phụ thuộc Capgo Cloud.
 */
export async function initMobileOtaUpdater({ onUpdateReady } = {}) {
  if (!isNativeApp()) return () => {};

  let CapacitorUpdater;
  try {
    ({ CapacitorUpdater } = await import('@capgo/capacitor-updater'));
    await CapacitorUpdater.notifyAppReady();
  } catch {
    return () => {};
  }

  let checking = false;

  const checkAndDownload = async () => {
    if (checking) return;
    checking = true;
    try {
      const res = await fetch(`${getOtaManifestUrl()}?t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const manifest = await res.json();
      const version = String(manifest?.version || '').trim();
      const url = String(manifest?.url || '').trim();
      if (!version || !url) return;

      let currentVersion = '';
      try {
        const current = await CapacitorUpdater.current();
        currentVersion = String(current?.bundle?.version || '');
      } catch {
        currentVersion = '';
      }
      const savedVersion = (() => {
        try {
          return localStorage.getItem(LAST_APPLIED_KEY) || '';
        } catch {
          return '';
        }
      })();

      if (version === currentVersion || version === savedVersion) {
        return;
      }

      const bundle = await CapacitorUpdater.download({ url, version });
      if (bundle?.id) {
        await CapacitorUpdater.next({ id: bundle.id });
        try {
          localStorage.setItem(LAST_APPLIED_KEY, version);
        } catch {
          // ignore
        }
        onUpdateReady?.({ version, bundleId: bundle.id });
      }
    } catch {
      // Yên lặng nếu mất mạng tạm thời — lần mở sau sẽ kiểm tra lại
    } finally {
      checking = false;
    }
  };

  // Kiểm tra ngay khi mở app (trễ 2.5s để không tranh băng thông với lần tải dữ liệu đầu tiên)
  const bootTimer = setTimeout(checkAndDownload, 2500);

  // Kiểm tra lại mỗi khi người dùng quay lại app từ nền
  let removeStateListener = null;
  try {
    const { App } = await import('@capacitor/app');
    const handle = await App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) checkAndDownload();
    });
    removeStateListener = () => handle.remove();
  } catch {
    // ignore
  }

  return () => {
    clearTimeout(bootTimer);
    removeStateListener?.();
  };
}
