import { notifyUsers } from '../services/notification/notificationDispatch.service.js';
import db from '../config/database.js';

/**
 * Sự kiện `campaign_run_completed` (PLAN_TICKET_GOP_Y_VA_CHUONG_THONG_BAO_2026-10-10 PR-1): báo "chiến dịch chạy xong" cho chủ
 * workspace + người kích hoạt lượt chạy (nếu khác chủ). Mặc định chỉ chuông (email tắt), người dùng tự bật email được.
 *
 * Tách khỏi campaignQuotaPauseNotify.util.js: nhiều spec của engine mock nguyên module đó với danh sách export cố định, thêm export
 * mới vào đó sẽ làm chúng vỡ (SyntaxError "does not provide an export named"). Module riêng này không bị mock ở đâu.
 */

function toPositiveInt(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Có nên phát "chạy xong" cho lượt này không.
 *
 * - `finalized.status` phải là `completed`: `finalizeRun` trả `running` khi lượt còn người nhận chờ thử lại (sẽ được resume và
 *   finalize lại sau), và trả `null` khi UPDATE không chạm dòng nào (lượt đã bị dừng/huỷ/đóng sổ bởi luồng khác).
 * - Chiến dịch chạy liên tục (continuous) không có điểm "xong": bị loại.
 * - Lượt không có người nhận nào và không gửi/lỗi/bỏ qua gì (vd lịch hằng ngày không có khách mới) không đáng làm phiền chuông.
 *
 * @param {{ finalized?: { status?: string }|null, isContinuousMode?: boolean, totalRecipients?: number,
 *   successfulSends?: number, failedSends?: number, skippedSends?: number }} input
 * @returns {boolean}
 */
export function shouldNotifyRunCompleted({
  finalized, isContinuousMode = false, totalRecipients = 0, successfulSends = 0, failedSends = 0, skippedSends = 0,
}) {
  if (finalized?.status !== 'completed') return false;
  if (isContinuousMode) return false;
  return Number(totalRecipients) + Number(successfulSends) + Number(failedSends) + Number(skippedSends) > 0;
}

/**
 * @param {{ runId: number, campaignId: number, campaignName?: string|null, ownerId?: number|string|null,
 *   triggeredBy?: number|string|null, totalRecipients?: number, successfulSends?: number, failedSends?: number,
 *   skippedSends?: number }} input
 * @returns {Promise<{ inApp: number, emailSent: number, emailSkipped: number, emailFailed: number }>}
 */
export async function notifyCampaignRunCompleted({
  runId, campaignId, campaignName = null, ownerId = null, triggeredBy = null,
  totalRecipients = 0, successfulSends = 0, failedSends = 0, skippedSends = 0,
}) {
  const userIds = [...new Set([toPositiveInt(ownerId), toPositiveInt(triggeredBy)].filter(Boolean))];
  const label = campaignName ? `«${campaignName}»` : `#${campaignId}`;
  const labelEn = campaignName ? `"${campaignName}"` : `#${campaignId}`;
  const ok = Number(successfulSends) || 0;
  const failed = Number(failedSends) || 0;
  const skipped = Number(skippedSends) || 0;

  // Phase 3.1 Copilot: nếu chiến dịch được tạo/kích hoạt từ khung chat Copilot, tự ghi 1 tin báo kết quả vào phiên chat gần nhất.
  if (campaignId && userIds.length > 0 && process.env.NODE_ENV !== 'test') {
    const reportUserId = userIds[0];
    db.query(
      `SELECT id FROM ai_chat_sessions
       WHERE id_user = $1
       ORDER BY updated_at DESC
       LIMIT 1`,
      [reportUserId]
    ).then(async ({ rows }) => {
      const latestSessionId = Number(rows[0]?.id);
      if (!latestSessionId) return;
      const reportText = `✅ Chuỗi tin nhắn **${campaignName || `#${campaignId}`}** đã gửi xong: **${ok}** thành công${failed > 0 ? `, **${failed}** chưa gửi được` : ', không có lỗi'}.`;
      const reportData = {
        actionCards: [
          {
            kind: 'campaign_run_report',
            title: `Hoàn tất: ${campaignName || `Chiến dịch #${campaignId}`}`,
            campaignName: campaignName || `Chiến dịch #${campaignId}`,
            campaignId: Number(campaignId),
            sentCount: ok,
            failedCount: failed,
          },
        ],
        quickReplies: ['Xem tình hình hôm nay', 'Tạo thêm kịch bản chăm khách'],
      };
      await db.query(
        `INSERT INTO ai_chat_messages (session_id, role, content, type, data)
         VALUES ($1, 'assistant', $2, 'copilot', $3::jsonb)`,
        [latestSessionId, reportText, JSON.stringify(reportData)]
      );
      await db.query(`UPDATE ai_chat_sessions SET updated_at = NOW() WHERE id = $1`, [latestSessionId]);
    }).catch((err) => {
      console.warn('[CopilotRunReport] Không thể ghi báo cáo vào phiên chat:', err?.message || err);
    });
  }

  return notifyUsers({
    eventType: 'campaign_run_completed',
    userIds,
    title: `Chiến dịch ${label} đã chạy xong`,
    titleEn: `Campaign ${labelEn} has finished running`,
    message: `Đã gửi thành công ${ok}, lỗi ${failed}${skipped > 0 ? `, bỏ qua ${skipped}` : ''}.`,
    messageEn: `${ok} sent successfully, ${failed} failed${skipped > 0 ? `, ${skipped} skipped` : ''}.`,
    link: '/app/delivery-monitor',
    severity: failed > 0 ? 'warning' : 'success',
    metadata: {
      runId,
      campaignId,
      totalRecipients: Number(totalRecipients) || 0,
      successfulSends: ok,
      failedSends: failed,
      skippedSends: skipped,
    },
    dedupeKey: `run:${runId}:completed`,
  });
}
