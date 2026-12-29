import toast from 'react-hot-toast';
import api from '../services/api.js';
import { isNativeApp, getNativePlatform } from './nativePlatform.js';
import { appPath } from './hostMode.js';

const STORED_TOKEN_KEY = 'founderai_mobile_push_token';

/**
 * Khởi tạo & đăng ký Push Notifications (FCM Android + APNs iOS) khi người dùng đã đăng nhập
 * trong App Mobile Native. Tự gửi token về `POST /api/notifications/device-tokens`, hiện toast
 * khi có thông báo lúc đang mở app, và điều hướng đúng màn hình khi người dùng bấm thông báo.
 */
export async function initMobilePushNotifications({ onNavigate } = {}) {
  if (!isNativeApp()) return () => {};

  let PushNotifications;
  try {
    ({ PushNotifications } = await import('@capacitor/push-notifications'));
  } catch {
    return () => {};
  }

  const handles = [];

  try {
    let perm = await PushNotifications.checkPermissions();
    if (perm.receive === 'prompt') {
      perm = await PushNotifications.requestPermissions();
    }
    if (perm.receive !== 'granted') {
      return () => {};
    }

    const regHandle = await PushNotifications.addListener('registration', async (tokenObj) => {
      const token = String(tokenObj?.value || '').trim();
      if (!token) return;
      try {
        localStorage.setItem(STORED_TOKEN_KEY, token);
      } catch {
        // ignore
      }
      try {
        await api.post('/notifications/device-tokens', {
          token,
          platform: getNativePlatform(),
        });
      } catch {
        // Yên lặng nếu mất mạng — lần mở sau sẽ đăng ký lại
      }
    });
    handles.push(regHandle);

    const recvHandle = await PushNotifications.addListener('pushNotificationReceived', (notification) => {
      const title = notification?.title || 'FounderAI';
      const body = notification?.body || '';
      toast(body ? `${title}: ${body}` : title, { duration: 4500 });
    });
    handles.push(recvHandle);

    const tapHandle = await PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
      const rawLink = action?.notification?.data?.link;
      if (typeof rawLink === 'string' && rawLink.startsWith('/')) {
        onNavigate?.(appPath(rawLink));
      }
    });
    handles.push(tapHandle);

    await PushNotifications.register();
  } catch {
    // ignore native permission errors
  }

  return () => {
    handles.forEach((h) => {
      try { h.remove(); } catch { /* ignore */ }
    });
  };
}

/** Gỡ device token khỏi backend khi người dùng đăng xuất trên app mobile. */
export async function unregisterMobilePushToken() {
  if (!isNativeApp()) return;
  let token = '';
  try {
    token = localStorage.getItem(STORED_TOKEN_KEY) || '';
    localStorage.removeItem(STORED_TOKEN_KEY);
  } catch {
    return;
  }
  if (!token) return;
  try {
    await api.delete('/notifications/device-tokens', { data: { token } });
  } catch {
    // ignore
  }
}
