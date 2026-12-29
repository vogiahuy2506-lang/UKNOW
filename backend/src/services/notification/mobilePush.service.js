import fs from 'node:fs';
import admin from 'firebase-admin';
import userDeviceTokenRepository from '../../repositories/notification/userDeviceToken.repository.js';

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

let firebaseInitAttempted = false;
let firebaseMessaging = null;

function loadServiceAccountFromEnv() {
  const base64 = String(process.env.FIREBASE_SERVICE_ACCOUNT_BASE64 || '').trim();
  if (base64) {
    return JSON.parse(Buffer.from(base64, 'base64').toString('utf8'));
  }
  const rawJson = String(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (rawJson) {
    return JSON.parse(rawJson);
  }
  const filePath = String(process.env.FIREBASE_SERVICE_ACCOUNT_PATH || '').trim();
  if (filePath && fs.existsSync(filePath)) {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  }
  return null;
}

function getMessagingClient() {
  if (process.env.NODE_ENV === 'test') return null;
  if (firebaseInitAttempted) return firebaseMessaging;
  firebaseInitAttempted = true;

  try {
    const serviceAccount = loadServiceAccountFromEnv();
    if (!serviceAccount) {
      return null;
    }
    if (!admin.apps.length) {
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
      });
    }
    firebaseMessaging = admin.messaging();
    console.log('[MobilePush] Firebase Admin FCM đã sẵn sàng.');
    return firebaseMessaging;
  } catch (error) {
    console.warn('[MobilePush] Không khởi tạo được Firebase Admin:', error?.message || error);
    firebaseMessaging = null;
    return null;
  }
}

function stringifyDataPayload(data = {}) {
  const out = {};
  for (const [k, v] of Object.entries(data || {})) {
    if (v === undefined || v === null) continue;
    out[String(k)] = typeof v === 'string' ? v : JSON.stringify(v);
  }
  return out;
}

/**
 * Gửi thông báo đẩy FCM (Android & iOS APNs qua Firebase) tới toàn bộ thiết bị đã đăng ký của danh sách userIds.
 * Không bao giờ ném lỗi làm ảnh hưởng luồng nghiệp vụ chính; tự dọn các token đã hết hạn.
 */
export async function sendMobilePushToUsers({ userIds, title, body, data = {} }) {
  if (process.env.NODE_ENV === 'test') return { sent: 0, failed: 0 };
  const messaging = getMessagingClient();
  if (!messaging) return { sent: 0, failed: 0 };

  const rows = await userDeviceTokenRepository.listTokensByUserIds(userIds);
  if (!rows.length) return { sent: 0, failed: 0 };

  const tokens = [...new Set(rows.map((r) => r.token).filter(Boolean))];
  if (!tokens.length) return { sent: 0, failed: 0 };

  const cleanTitle = String(title || 'FounderAI').slice(0, 120);
  const cleanBody = String(body || '').slice(0, 300);
  const stringData = stringifyDataPayload(data);

  let sent = 0;
  let failed = 0;
  const staleTokens = [];

  // FCM sendEachForMulticast nhận tối đa 500 token mỗi lượt
  for (let i = 0; i < tokens.length; i += 500) {
    const batch = tokens.slice(i, i + 500);
    const response = await messaging.sendEachForMulticast({
      tokens: batch,
      notification: {
        title: cleanTitle,
        body: cleanBody,
      },
      data: stringData,
      android: {
        priority: 'high',
        notification: {
          channelId: 'founderai_default',
          sound: 'default',
        },
      },
      apns: {
        payload: {
          aps: {
            sound: 'default',
          },
        },
      },
    });
    sent += response.successCount || 0;
    failed += response.failureCount || 0;
    response.responses.forEach((res, idx) => {
      if (!res.success && INVALID_TOKEN_CODES.has(res.error?.code)) {
        staleTokens.push(batch[idx]);
      }
    });
  }

  if (staleTokens.length) {
    await userDeviceTokenRepository.deleteTokensByValue(staleTokens).catch(() => {});
  }

  return { sent, failed };
}

export default { sendMobilePushToUsers };
