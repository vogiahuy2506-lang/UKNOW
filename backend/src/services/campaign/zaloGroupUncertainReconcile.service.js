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
import { reconcileUncertainReservation } from '../quota/sendQuotaReservationReconcile.service.js';

/**
 * @param {object} params
 * @param {number|string} params.reservationId
 * @param {number|string|null} [params.zaloMessageId]
 * @param {string|null} [params.groupId]
 * @param {() => Promise<boolean>} [params.checkGroupSent] hàm kiểm tra trực tiếp lịch sử nhóm (nếu có)
 * @param {object} [params.dbClient] chỉ dùng để inject khi test
 * @param {typeof reconcileUncertainReservation} [params.reconcileFn] chỉ dùng để inject khi test
 * @returns {Promise<{ resolved: boolean, outcome: 'sent'|'not_sent'|null, source: string, error?: string }>}
 */
export async function reconcileUncertainZaloGroupSend({
  reservationId,
  zaloMessageId = null,
  groupId = null,
  checkGroupSent = null,
  dbClient = db,
  reconcileFn = reconcileUncertainReservation,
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
    await reconcileFn({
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

export default { reconcileUncertainZaloGroupSend };
