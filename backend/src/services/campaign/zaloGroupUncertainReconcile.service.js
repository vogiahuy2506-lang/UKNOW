/**
 * Tự động kiểm tra và đối soát các đặt chỗ hạn mức (send_quota_reservations)
 * ở trạng thái `uncertain` cho tin nhắn Zalo nhóm thay vì bỏ luôn sau 3 lần lỗi.
 *
 * Quy trình:
 * 1) Kiểm tra bằng chứng trong DB (`zalo_messages`): nếu đã có `status = 'sent'` hoặc
 *    `tracking_metadata.zaloMsgId` / `provider_message_id` → kết luận `sent`, gọi
 *    `reconcileUncertainReservation({ outcome: 'sent' })`.
 * 2) Nếu chưa có bằng chứng đã gửi, thử đối chiếu thêm bằng `checkGroupSent` (tuỳ chọn).
 * 3) Nếu không có bằng chứng tin đã tới nhóm → kết luận `not_sent`, release đặt chỗ
 *    để lượt thử kế tiếp có thể gửi lại an toàn thay vì kẹt vĩnh viễn ở `uncertain`.
 */
import db from '../../config/database.js';

/**
 * @param {object} params
 * @param {number|string} params.reservationId
 * @param {number|string|null} [params.zaloMessageId]
 * @param {string|null} [params.groupId]
 * @param {() => Promise<boolean>} [params.checkGroupSent] hàm kiểm tra trực tiếp lịch sử nhóm (nếu có)
 * @param {object} [params.dbClient] chỉ dùng để inject khi test
 * @param {(args: any) => Promise<any>} [params.reconcileFn] chỉ dùng để inject khi test
 * @returns {Promise<{ resolved: boolean, outcome: 'sent'|'not_sent'|null, source: string, error?: string }>}
 */
export async function reconcileUncertainZaloGroupSend({
  reservationId,
  zaloMessageId = null,
  groupId = null,
  checkGroupSent = null,
  dbClient = db,
  reconcileFn = null,
} = {}) {
  const resId = String(reservationId ?? '').trim();
  if (!resId) {
    return { resolved: false, outcome: null, source: 'missing_reservation_id' };
  }

  let confirmedSent = false;
  let source = 'no_sent_evidence';

  // 1) Kiểm tra bằng chứng trong bảng zalo_messages
  if (zaloMessageId != null && zaloMessageId !== '') {
    try {
      const msgRes = await dbClient.query(
        `SELECT status, tracking_metadata
         FROM zalo_messages
         WHERE id = $1
         LIMIT 1`,
        [zaloMessageId]
      );
      const row = msgRes?.rows?.[0];
      if (row) {
        const status = String(row.status || '').trim().toLowerCase();
        const meta = row.tracking_metadata && typeof row.tracking_metadata === 'object'
          ? row.tracking_metadata
          : {};
        const hasProviderId = Boolean(
          meta.zaloMsgId
          || meta.zalo_message_id
          || meta.providerMessageId
          || (Array.isArray(meta.deliveredMsgIds) && meta.deliveredMsgIds.length > 0)
        );
        if (status === 'sent' || hasProviderId) {
          confirmedSent = true;
          source = 'zalo_messages_evidence';
        }
      }
    } catch (err) {
      return {
        resolved: false,
        outcome: null,
        source: 'db_check_failed',
        error: err?.message || String(err),
      };
    }
  }

  // 2) Nếu chưa có bằng chứng DB, kiểm tra trực tiếp lịch sử nhóm (nếu adapter hỗ trợ)
  if (!confirmedSent && typeof checkGroupSent === 'function') {
    try {
      const foundInGroup = await checkGroupSent();
      if (foundInGroup) {
        confirmedSent = true;
        source = 'zalo_group_history';
      }
    } catch {
      // Không chặn quy trình đối soát nếu API lịch sử nhóm tạm lỗi
    }
  }

  const outcome = confirmedSent ? 'sent' : 'not_sent';
  const note = confirmedSent
    ? `auto_reconciled_zalo_group_sent (${source}, group=${groupId || 'n/a'})`
    : `auto_reconciled_zalo_group_not_sent (${source}, group=${groupId || 'n/a'})`;

  try {
    const fn = reconcileFn
      || (await import('../quota/sendQuotaReservationReconcile.service.js')).reconcileUncertainReservation;
    await fn({
      reservationId: resId,
      outcome,
      adminUserId: null,
      note,
    });
    return { resolved: true, outcome, source };
  } catch (err) {
    return {
      resolved: false,
      outcome,
      source: 'reconcile_failed',
      error: err?.message || String(err),
    };
  }
}

export const RECONCILED_NOT_SENT_MESSAGE =
  'Đã đối soát xong: tin chưa được gửi tới nhóm Zalo — bạn có thể gửi lại cho nhóm này.';

/**
 * Quét nền các tin Zalo nhóm bị kẹt ở trạng thái `uncertain` (kể cả tin cũ từ những ngày trước)
 * để đối soát dứt điểm trong ngày thay vì để mãi trạng thái "Hệ thống đang tự kiểm tra đối soát".
 *
 * @param {{ limit?: number, dbClient?: object, reconcileFn?: Function|null }} [options]
 * @returns {Promise<{ scanned: number, sent: number, notSent: number, errors: number }>}
 */
export async function sweepPendingUncertainZaloGroups({
  limit = 50,
  dbClient = db,
  reconcileFn = null,
} = {}) {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(Number(limit)) || 50));
  const summary = { scanned: 0, sent: 0, notSent: 0, errors: 0 };

  const { rows } = await dbClient.query(
    `SELECT zm.id AS zalo_message_id,
            zm.group_id,
            zm.quota_reservation_id,
            zm.tracking_metadata,
            r.status AS reservation_status
     FROM zalo_messages zm
     LEFT JOIN send_quota_reservations r ON r.id = zm.quota_reservation_id
     WHERE zm.channel = 'zalo_group'
       AND (
         zm.error_message ILIKE '%uncertain state%'
         OR zm.error_message ILIKE '%reservation_uncertain%'
         OR r.status = 'uncertain'
       )
       AND COALESCE(zm.updated_at, zm.created_at) < NOW() - INTERVAL '5 minutes'
     ORDER BY zm.id ASC
     LIMIT $1::int`,
    [safeLimit]
  );

  for (const row of rows) {
    summary.scanned += 1;
    try {
      let outcome = null;
      if (row.quota_reservation_id && String(row.reservation_status || '').toLowerCase() === 'uncertain') {
        const reconciled = await reconcileUncertainZaloGroupSend({
          reservationId: row.quota_reservation_id,
          zaloMessageId: row.zalo_message_id,
          groupId: row.group_id,
          dbClient,
          reconcileFn,
        });
        outcome = reconciled.resolved ? reconciled.outcome : null;
      } else {
        const meta = row.tracking_metadata && typeof row.tracking_metadata === 'object'
          ? row.tracking_metadata
          : {};
        const hasEvidence = Boolean(
          meta.zaloMsgId
          || meta.zalo_message_id
          || meta.providerMessageId
          || (Array.isArray(meta.deliveredMsgIds) && meta.deliveredMsgIds.length > 0)
        );
        outcome = hasEvidence ? 'sent' : 'not_sent';
      }

      if (outcome === 'sent') {
        await dbClient.query(
          `UPDATE zalo_messages
           SET status = 'sent', error_message = NULL, updated_at = CURRENT_TIMESTAMP
           WHERE id = $1`,
          [row.zalo_message_id]
        );
        summary.sent += 1;
      } else if (outcome === 'not_sent') {
        await dbClient.query(
          `UPDATE zalo_messages
           SET status = 'failed', error_message = $2, updated_at = CURRENT_TIMESTAMP
           WHERE id = $1`,
          [row.zalo_message_id, RECONCILED_NOT_SENT_MESSAGE]
        );
        summary.notSent += 1;
      }
    } catch {
      summary.errors += 1;
    }
  }

  return summary;
}

export default { reconcileUncertainZaloGroupSend, sweepPendingUncertainZaloGroups };
