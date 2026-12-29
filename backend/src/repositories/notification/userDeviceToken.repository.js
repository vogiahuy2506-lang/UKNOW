import db from '../../config/database.js';

const VALID_PLATFORMS = new Set(['ios', 'android', 'web']);

export async function upsertDeviceToken({ userId, token, platform = 'android', deviceName = null }) {
  const cleanToken = String(token || '').trim();
  const cleanPlatform = VALID_PLATFORMS.has(platform) ? platform : 'android';
  const cleanDevice = deviceName ? String(deviceName).trim().slice(0, 120) : null;

  const { rows } = await db.query(
    `INSERT INTO user_device_tokens (user_id, token, platform, device_name, last_seen_at, updated_at)
     VALUES ($1, $2, $3, $4, NOW(), NOW())
     ON CONFLICT (token) DO UPDATE
       SET user_id = EXCLUDED.user_id,
           platform = EXCLUDED.platform,
           device_name = COALESCE(EXCLUDED.device_name, user_device_tokens.device_name),
           last_seen_at = NOW(),
           updated_at = NOW()
     RETURNING id, user_id AS "userId", platform, device_name AS "deviceName", last_seen_at AS "lastSeenAt"`,
    [userId, cleanToken, cleanPlatform, cleanDevice],
  );
  return rows[0] || null;
}

export async function deleteDeviceToken({ userId, token }) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) return 0;
  const result = await db.query(
    'DELETE FROM user_device_tokens WHERE user_id = $1 AND token = $2',
    [userId, cleanToken],
  );
  return result.rowCount || 0;
}

export async function deleteTokensByValue(tokens) {
  const list = Array.isArray(tokens) ? tokens.filter(Boolean) : [];
  if (!list.length) return 0;
  const result = await db.query(
    'DELETE FROM user_device_tokens WHERE token = ANY($1::text[])',
    [list],
  );
  return result.rowCount || 0;
}

export async function listTokensByUserIds(userIds) {
  const ids = Array.isArray(userIds) ? userIds.map((id) => Number(id)).filter((id) => Number.isSafeInteger(id) && id > 0) : [];
  if (!ids.length) return [];
  const { rows } = await db.query(
    `SELECT token, platform, user_id AS "userId"
     FROM user_device_tokens
     WHERE user_id = ANY($1::bigint[])`,
    [ids],
  );
  return rows;
}

export default {
  upsertDeviceToken,
  deleteDeviceToken,
  deleteTokensByValue,
  listTokensByUserIds,
};
