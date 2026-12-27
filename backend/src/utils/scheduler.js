import cron from 'node-cron';
import db from '../config/database.js';
import coursesController from '../controllers/courses.controller.js';
import campaignController from '../controllers/campaign.controller.js';
import { buildRenewalUrl } from './systemEmail.util.js';
import zaloPersonalInboxService from '../services/chatbot/zaloInbox.service.js';
import { startKeepAliveScheduler } from '../services/zaloSessionKeepAlive.service.js';
import { startKeepAliveScheduler as startWhatsAppKeepAliveScheduler } from '../services/chatbot/whatsappBaileysKeepAlive.service.js';
import notificationService from '../services/admin/notification.service.js';
import { safeMetadataTimestampSql } from './metadataTimestampSql.util.js';
import campaignRunService from '../services/campaign/campaignRun.service.js';
import campaignRunRepository from '../repositories/campaign/campaignRun.repository.js';
import campaignShutdownGate from '../services/campaign/campaignShutdownGate.js';
import { notifyCampaignRunFailed, notifyCampaignApprovalRequired } from './campaignQuotaPauseNotify.util.js';
import { notifyCampaignScheduleSkipped } from './campaignScheduleSkipNotify.util.js';
import { evaluateApprovalThreshold, markPendingOwnerApproval } from '../services/campaign/campaignApproval.service.js';
import { logWorkspace, AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../services/audit.service.js';
// Luật thời gian của lịch chạy (khoá ngày Hà Nội, cron runtime, N ngày) dời sang util để
// controller tính "lần chạy tiếp" bằng ĐÚNG luật nổ ở đây — xem campaignScheduleCron.util.js.
import {
  HANOI_TIME_ZONE,
  toHanoiDateKey,
  getDaysDiffFromDateKeys,
  parseCustomIntervalDaysFromCron,
  resolveRuntimeCronExpression,
} from './campaignScheduleCron.util.js';

const campaignScheduleTasks = new Map();
let isRefreshingCampaignSchedules = false;
const activeContinuousRunIds = new Set();
const activeNonContinuousResumeRunIds = new Set();

const SAFE_QUOTA_DEFER_UNTIL_SQL = safeMetadataTimestampSql("cr.run_metadata->>'quotaDeferredUntil'");
const SAFE_ZALO_DEFER_UNTIL_SQL = safeMetadataTimestampSql("cr.run_metadata->>'zaloOutboundDeferredUntil'");
const SAFE_NON_CONTINUOUS_DEFER_UNTIL_SQL = safeMetadataTimestampSql("cr.run_metadata->>'nonContinuousDeferredUntil'");
const SAFE_CHANNEL_DEFER_UNTIL_SQL = safeMetadataTimestampSql("cr.run_metadata->>'channelDeferredUntil'");

/**
 * Quyết định lịch custom có đến hạn chạy ở ngày hiện tại hay chưa.
 *
 * Luồng hoạt động:
 * 1. Parse `intervalDays` từ cron custom hiện tại.
 * 2. Lấy mốc neo theo `last_run_at` (nếu có), nếu chưa từng chạy thì dùng `created_at`.
 * 3. So sánh chênh lệch ngày (múi giờ Hà Nội) và chỉ cho chạy khi chia hết theo chu kỳ.
 *
 * @param {object} schedule bản ghi lịch custom
 * @returns {boolean}
 */
const shouldTriggerCustomScheduleToday = (schedule) => {
  const intervalDays = parseCustomIntervalDaysFromCron(schedule?.cron_expression);
  if (!intervalDays) return true;
  const anchorDateKey = toHanoiDateKey(schedule?.last_run_at || schedule?.created_at);
  const todayDateKey = toHanoiDateKey(new Date());
  const dayDiff = getDaysDiffFromDateKeys(anchorDateKey, todayDateKey);
  if (dayDiff == null) return true;
  if (dayDiff < 0) return false;
  return dayDiff % intervalDays === 0;
};

export const stopAllCampaignScheduleTasks = () => {
  for (const task of campaignScheduleTasks.values()) {
    try {
      task.stop();
      task.destroy?.();
    } catch (error) {
      console.error('[Scheduler] Không thể dừng schedule task:', error.message);
    }
  }
  campaignScheduleTasks.clear();
};

/** @internal test helper */
export const _triggerCampaignScheduleForTests = (schedule) => triggerCampaignSchedule(schedule);

/** @internal test helper — PR-5, gọi trực tiếp hàm scheduler nhặt run non-continuous để test defer channel. */
export const _recoverNonContinuousCampaignRunsForTests = () => recoverNonContinuousCampaignRuns();

/**
 * Lịch nổ mà hỏng trước khi tạo được lượt chạy (vd chiến dịch còn `draft` → createCampaignRunRecord
 * ném 400) không được chết im lặng: ghi một lượt chạy `failed` để người dùng THẤY ở popup lịch.
 * Lịch `once` hỏng thì tắt luôn — cron của `once` mã hoá ngày+tháng, để enabled thì nó tự bắn lại đúng
 * ngày đó năm sau (cùng lý do với nhánh "bỏ qua vì campaign đang chạy"). Không chạy bù, không tăng
 * run_count. Mọi lỗi ghi vết bị nuốt: đừng để nó che mất lỗi gốc.
 */
const recordFailedScheduleTrigger = async (schedule, runName, error) => {
  const campaignId = schedule?.id_campaign;
  if (!campaignId || !schedule?.id) return;
  const workspaceOwnerId = Number.parseInt(schedule?.workspace_owner_id ?? schedule?.id_user, 10);
  try {
    const failedRun = await campaignRunRepository.insertFailedScheduledRun({
      campaignId,
      workspaceOwnerId: Number.isFinite(workspaceOwnerId) ? workspaceOwnerId : null,
      scheduleId: schedule.id,
      runName,
      errorMessage: error?.message,
    });
    // PR-3 — chủ chiến dịch trước đây không biết lịch nổ hỏng (chỉ console.error, log
    // container bị xoá mỗi lần deploy). Fire-and-forget, không chặn scheduler.
    if (failedRun?.id) {
      notifyCampaignRunFailed({
        runId: failedRun.id,
        campaignId,
        reason: error?.message,
        source: 'schedule',
      }).catch((notifyErr) => {
        console.error(
          `[Scheduler] Không báo được chủ chiến dịch cho schedule #${schedule.id}:`,
          notifyErr.message
        );
      });
    }
  } catch (recordErr) {
    console.error(
      `[Scheduler] Không ghi được lượt chạy hỏng của schedule #${schedule.id}:`,
      recordErr.message
    );
  }
  if (String(schedule?.schedule_type || '').toLowerCase() === 'once') {
    try {
      await db.query(
        `UPDATE campaign_schedules
         SET enabled = false, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [schedule.id]
      );
    } catch (disableErr) {
      console.error(
        `[Scheduler] Không thể vô hiệu hoá schedule #${schedule.id}:`,
        disableErr.message
      );
    }
  }
};

/** "HH:mm dd/MM" theo giờ Hà Nội — ghép từ parts để không phụ thuộc định dạng locale của ICU. */
const formatHanoiHourMinuteDayMonth = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: HANOI_TIME_ZONE,
      hourCycle: 'h23',
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
    }).formatToParts(date).map((part) => [part.type, part.value])
  );
  return `${parts.hour}:${parts.minute} ${parts.day}/${parts.month}`;
};

/**
 * Lịch nổ khi lượt chạy trước của CHÍNH chiến dịch còn `running` → KHÔNG chạy chồng (giữ nguyên hành vi: gửi tin
 * không thu hồi được, chạy bù = gửi trễ nhiều ngày), nhưng không còn im lặng (PLAN_UOC_TINH_THOI_GIAN_CHIEN_DICH 3.4).
 * Production đo 03/10: 5 lần bỏ qua, 3 là khách thật — họ không hề biết. Ghi một dòng `campaign_runs` `failed` có
 * `run_metadata.skippedBecauseRunning` (hiện trong cửa sổ lịch) và email chủ (best-effort, đúng một lần mỗi dòng).
 *
 * Dòng này PHẢI bị loại khỏi bộ đếm "tự tắt sau N lần hỏng liên tiếp" (xem truy vấn recentRunsCheck) — nếu không,
 * lịch hằng ngày của chiến dịch chạy 3 ngày sẽ tự tắt chỉ vì bị bỏ qua.
 * Mọi lỗi bị nuốt: ghi vết không được che hành vi gốc của scheduler.
 */
const recordSkippedScheduleTrigger = async (schedule, blockingRun, { scheduleDisabled }) => {
  const campaignId = schedule?.id_campaign;
  if (!campaignId || !schedule?.id) return;
  const workspaceOwnerId = Number.parseInt(schedule?.workspace_owner_id ?? schedule?.id_user, 10);
  try {
    const startedAtText = blockingRun?.started_at ? formatHanoiHourMinuteDayMonth(blockingRun.started_at) : '';
    // pg trả BIGINT dạng chuỗi — chuẩn hoá về số cho metadata/email.
    const blockingId = blockingRun?.id != null ? Number(blockingRun.id) : null;
    const message = `Bỏ qua lượt theo lịch vì lượt chạy trước${blockingId ? ` (#${blockingId}${startedAtText ? `, bắt đầu ${startedAtText}` : ''})` : ''} chưa xong`;
    const runName = `${schedule.schedule_name || 'Lich chay'} - ${new Date().toLocaleString('vi-VN', {
      timeZone: HANOI_TIME_ZONE,
      hourCycle: 'h23',
    })}`;
    const skippedRun = await campaignRunRepository.insertFailedScheduledRun({
      campaignId,
      workspaceOwnerId: Number.isFinite(workspaceOwnerId) ? workspaceOwnerId : null,
      scheduleId: schedule.id,
      runName,
      errorMessage: message,
      extraMetadata: { skippedBecauseRunning: true, blockingRunId: blockingId },
    });
    if (skippedRun?.id && Number.isFinite(workspaceOwnerId)) {
      notifyCampaignScheduleSkipped({
        runId: skippedRun.id,
        campaignId,
        ownerId: workspaceOwnerId,
        scheduleName: schedule.schedule_name || '',
        blockingRunId: blockingId,
        blockingStartedAt: startedAtText,
        scheduleDisabled,
      }).catch((notifyErr) => {
        console.error(
          `[Scheduler] Không báo được chủ chiến dịch việc bỏ qua schedule #${schedule.id}:`,
          notifyErr.message
        );
      });
    }
  } catch (recordErr) {
    console.error(
      `[Scheduler] Không ghi được dòng "bỏ qua" của schedule #${schedule.id}:`,
      recordErr.message
    );
  }
};

const triggerCampaignSchedule = async (schedule) => {
  // Hoist: catch cần biết đã tạo được lượt chạy thật chưa (đã có thì KHÔNG ghi thêm dòng `failed`).
  let runName = null;
  let runRecord = null;
  try {
    // Hai nhánh dưới đây trước kia return im lặng — khi lịch không chạy, log không để lại
    // dấu vết nào và không thể phân biệt "cron không bắn" với "cron bắn rồi bị bỏ qua".
    const workspaceOwnerId = Number.parseInt(
      schedule?.workspace_owner_id ?? schedule?.id_user,
      10
    );
    const actorUserId = Number.parseInt(
      schedule?.created_by ?? workspaceOwnerId,
      10
    );
    if (!schedule?.id_campaign || !Number.isFinite(workspaceOwnerId)) {
      console.warn(
        `[Scheduler] Bỏ qua schedule #${schedule?.id ?? '?'}: thiếu id_campaign hoặc workspace owner ` +
          `(id_campaign=${schedule?.id_campaign ?? 'null'}, workspace_owner_id=${schedule?.workspace_owner_id ?? 'null'})`
      );
      return;
    }
    const isCustomSchedule = String(schedule?.schedule_type || '').toLowerCase() === 'custom';
    if (isCustomSchedule && !shouldTriggerCustomScheduleToday(schedule)) {
      console.log(
        `[Scheduler] Bỏ qua schedule #${schedule.id} (custom chưa tới chu kỳ): ` +
          `cron="${schedule.cron_expression}", ` +
          `mốc neo=${schedule.last_run_at ? 'last_run_at' : 'created_at'} ` +
          `${schedule.last_run_at || schedule.created_at}`
      );
      return;
    }
    console.log(
      `[Scheduler] Trigger schedule #${schedule.id} cho campaign #${schedule.id_campaign}`
    );

    const runningCheck = await db.query(
      `SELECT id, started_at
       FROM campaign_runs
       WHERE id_campaign = $1 AND status = 'running'
       ORDER BY started_at DESC, id DESC
       LIMIT 1`,
      [schedule.id_campaign]
    );
    if (runningCheck.rows.length > 0) {
      const isOnce = String(schedule?.schedule_type || '').toLowerCase() === 'once';
      console.log(
        `[Scheduler] Bỏ qua schedule #${schedule.id} vì campaign #${schedule.id_campaign} đang chạy` +
          (isOnce ? ' — vô hiệu hoá luôn vì đây là lịch chạy 1 lần' : '')
      );

      // Lịch "chạy 1 lần" bị bỏ qua thì phải tắt luôn, đừng để nằm chờ.
      //
      // Trước đây nhánh này chỉ `return`: lịch giữ nguyên enabled=true, run_count=0,
      // mà cron của `once` mã hoá ngày+tháng nên nó sẽ TỰ BẮN LẠI ĐÚNG NGÀY ĐÓ NĂM SAU.
      // Thực tế 2026-08-05: #33 và #31 cùng campaign 37, cron giống hệt "30 19 9 4 *"
      // (lịch bị tạo trùng) — #31 chạy, #33 bị bỏ qua và nằm chờ tới 9/4/2027.
      //
      // Không chạy bù: lượt chạy đang diễn ra đã làm đúng việc của lịch này rồi,
      // chạy bù nghĩa là gửi hai lần cho cùng một danh sách.
      if (isOnce) {
        try {
          await db.query(
            `UPDATE campaign_schedules
             SET enabled = false, updated_at = CURRENT_TIMESTAMP
             WHERE id = $1`,
            [schedule.id]
          );
        } catch (disableErr) {
          console.error(
            `[Scheduler] Không thể vô hiệu hoá schedule #${schedule.id}:`,
            disableErr.message
          );
        }
      }
      await recordSkippedScheduleTrigger(schedule, runningCheck.rows[0], { scheduleDisabled: isOnce });
      return;
    }

    // Luôn gắn nhãn thời điểm theo Asia/Ho_Chi_Minh (không phụ thuộc TZ của process/ máy chủ).
    runName = `${schedule.schedule_name || 'Lich chay'} - ${new Date().toLocaleString('vi-VN', {
      timeZone: HANOI_TIME_ZONE,
      hourCycle: 'h23', // h23 = 0–23; hour12:false render nửa đêm thành "24"
    })}`;

    // PR-4 (PLAN_ON_DINH_GUI_CHIEN_DICH_2026-09-26) Việc 1 — lịch tự tắt sau N lần lỗi liên tiếp.
    // Đếm N lượt chạy gần nhất của CHÍNH schedule này (mới nhất trước). Dừng đếm khi gặp dòng
    // KHÔNG phải 'failed', hoặc dòng có run_metadata.scheduleAutoDisabled (mốc reset) — dòng tự
    // tắt tự nó cũng là một dòng 'failed', không tính nó vào lần đếm kế tiếp — nếu không, lịch bật
    // lại xong nổ lần kế tiếp sẽ thấy đủ N failed (gồm cả dòng tự tắt) và tắt ngay, không chạy
    // thật lần nào (bug bản plan cũ 26/09).
    const maxConsecutiveFailures = Number(process.env.CAMPAIGN_SCHEDULE_MAX_CONSECUTIVE_FAILURES) || 3;
    const recentRunsCheck = await db.query(
      `SELECT status, error_message, run_metadata
       FROM campaign_runs
       WHERE id_schedule = $1
         AND COALESCE(run_metadata->>'skippedBecauseRunning', 'false') <> 'true'
       ORDER BY started_at DESC, id DESC
       LIMIT $2`,
      [schedule.id, maxConsecutiveFailures]
    );
    let consecutiveFailures = 0;
    let lastFailedMessage = null;
    for (const recentRun of recentRunsCheck.rows) {
      if (recentRun.run_metadata?.scheduleAutoDisabled) break;
      if (recentRun.status !== 'failed') break;
      if (consecutiveFailures === 0) lastFailedMessage = recentRun.error_message;
      consecutiveFailures += 1;
    }
    if (consecutiveFailures >= maxConsecutiveFailures) {
      console.warn(
        `[Scheduler] Schedule #${schedule.id} tự tắt sau ${consecutiveFailures} lần lỗi liên tiếp`
      );
      try {
        await db.query(
          `UPDATE campaign_schedules SET enabled = false, updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
          [schedule.id]
        );
      } catch (disableErr) {
        console.error(
          `[Scheduler] Không thể tự tắt schedule #${schedule.id}:`,
          disableErr.message
        );
      }
      try {
        await logWorkspace(
          { userId: null, ownerId: workspaceOwnerId },
          AUDIT_ACTIONS.CAMPAIGN_SCHEDULE_TOGGLED,
          AUDIT_ENTITY_TYPES.CAMPAIGN,
          schedule.id_campaign,
          { scheduleId: schedule.id, enabled: false, automatic: true, reason: lastFailedMessage }
        );
      } catch (auditErr) {
        console.warn(`[Scheduler] Ghi audit tự tắt schedule #${schedule.id} lỗi:`, auditErr.message);
      }
      const autoDisabledMessage = `Lịch tự tắt sau ${consecutiveFailures} lần lỗi liên tiếp: ${lastFailedMessage || 'Không rõ lỗi gần nhất'}`;
      try {
        const failedRun = await campaignRunRepository.insertFailedScheduledRun({
          campaignId: schedule.id_campaign,
          workspaceOwnerId,
          scheduleId: schedule.id,
          runName,
          errorMessage: autoDisabledMessage,
          extraMetadata: { scheduleAutoDisabled: true },
        });
        if (failedRun?.id) {
          notifyCampaignRunFailed({
            runId: failedRun.id,
            campaignId: schedule.id_campaign,
            reason: autoDisabledMessage,
            source: 'schedule_auto_disabled',
          }).catch((notifyErr) => {
            console.error(
              `[Scheduler] Không báo được chủ chiến dịch khi tự tắt schedule #${schedule.id}:`,
              notifyErr.message
            );
          });
        }
      } catch (recordErr) {
        console.error(
          `[Scheduler] Không ghi được lượt chạy hỏng khi tự tắt schedule #${schedule.id}:`,
          recordErr.message
        );
      }
      return;
    }

    // PR-3 (PLAN_VA_NHAN_VIEN_PHAN_QUYEN_2026-09-28) — ngưỡng duyệt chiến dịch trước đây chỉ kiểm ở
    // đường chạy ngay (campaign.controller.js#run); lịch hẹn gọi thẳng createCampaignRunRecord nên
    // nhân viên né được ngưỡng bằng cách hẹn lịch thay vì bấm chạy (RA_SOAT_NHAN_VIEN_PHAN_QUYEN mục
    // 4). Chỉ kiểm khi actor KHÁC chủ không gian — lịch do chính chủ tạo thì không có ai để "duyệt".
    if (Number.isFinite(actorUserId) && actorUserId !== workspaceOwnerId) {
      const { threshold, totalCustomers, requiresApproval } = await evaluateApprovalThreshold({
        ownerId: workspaceOwnerId,
        campaignId: schedule.id_campaign,
      });
      if (requiresApproval) {
        console.warn(
          `[Scheduler] Schedule #${schedule.id} vượt ngưỡng duyệt (${totalCustomers}/${threshold}) ` +
            `— chuyển pending_owner_approval, tắt lịch, không tạo run`
        );
        await markPendingOwnerApproval({
          ownerId: workspaceOwnerId,
          campaignId: schedule.id_campaign,
          auditContext: { userId: actorUserId, ownerId: workspaceOwnerId },
          threshold,
          totalCustomers,
          actorUserId,
        });
        // Tắt lịch trong try/catch riêng: lỗi ở đây không được rơi vào catch ngoài cùng của hàm
        // này, nếu không recordFailedScheduleTrigger sẽ ghi thêm một dòng "failed" gây hiểu nhầm —
        // chiến dịch đã chuyển pending_owner_approval thành công rồi, đây không phải một lượt hỏng.
        try {
          await db.query(
            `UPDATE campaign_schedules SET enabled = false, updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
            [schedule.id]
          );
        } catch (disableErr) {
          console.error(
            `[Scheduler] Không thể tắt schedule #${schedule.id} sau khi vượt ngưỡng duyệt:`,
            disableErr.message
          );
        }
        notifyCampaignApprovalRequired({
          campaignId: schedule.id_campaign,
          ownerId: workspaceOwnerId,
          threshold,
          totalCustomers,
        }).catch((notifyErr) => {
          console.error(
            `[Scheduler] Không báo được chủ chiến dịch vượt ngưỡng duyệt cho schedule #${schedule.id}:`,
            notifyErr.message
          );
        });
        return;
      }
    }

    runRecord = await campaignController.createCampaignRunRecord({
      campaignId: schedule.id_campaign,
      workspaceOwnerId,
      actorUserId: Number.isFinite(actorUserId) ? actorUserId : workspaceOwnerId,
      isAdmin: false,
      source: 'schedule',
      scheduleId: schedule.id,
      runName,
    });

    await db.query(
      `UPDATE campaign_schedules
       SET last_run_at = CURRENT_TIMESTAMP,
           run_count = COALESCE(run_count, 0) + 1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [schedule.id]
    );

    if (schedule.schedule_type === 'once') {
      await db.query(
        `UPDATE campaign_schedules
         SET enabled = false, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [schedule.id]
      );
    }

    campaignController.executeCampaign(schedule.id_campaign, runRecord.id, workspaceOwnerId).catch((error) => {
      console.error(`[Scheduler] Lỗi chạy campaign #${schedule.id_campaign}:`, error.message);
    });
  } catch (error) {
    if (error?.statusCode === 409) {
      console.log(
        `[Scheduler] Bỏ qua schedule #${schedule?.id} vì campaign #${schedule?.id_campaign} đang chạy`
      );
      return;
    }
    console.error(`[Scheduler] Không thể trigger schedule #${schedule?.id}:`, error.message);
    if (!runRecord) {
      await recordFailedScheduleTrigger(schedule, runName, error);
    }
  }
};

const refreshCampaignSchedules = async () => {
  if (isRefreshingCampaignSchedules) {
    return { schedules: campaignScheduleTasks.size, skipped: true };
  }
  isRefreshingCampaignSchedules = true;

  try {
    const result = await db.query(
      `SELECT
        cs.id,
        cs.id_campaign,
        cs.schedule_name,
        cs.schedule_type,
        cs.cron_expression,
        cs.last_run_at,
        cs.created_at,
        COALESCE(cs.workspace_owner_id, c.workspace_owner_id, c.id_user) AS workspace_owner_id,
        COALESCE(cs.created_by, c.created_by, c.id_user) AS created_by
       FROM campaign_schedules cs
       JOIN campaigns c ON c.id = cs.id_campaign
       WHERE cs.enabled = true`
    );

    stopAllCampaignScheduleTasks();
    for (const schedule of result.rows) {
      const runtimeCronExpression = resolveRuntimeCronExpression(schedule);
      if (!cron.validate(runtimeCronExpression)) {
        console.warn(`[Scheduler] Cron không hợp lệ cho schedule #${schedule.id}: ${runtimeCronExpression}`);
        continue;
      }
      const task = cron.schedule(runtimeCronExpression, () => {
        triggerCampaignSchedule(schedule);
      }, {
        timezone: HANOI_TIME_ZONE,
      });
      campaignScheduleTasks.set(schedule.id, task);
    }
    console.log(`[Scheduler] Đã nạp ${campaignScheduleTasks.size} lịch chạy chiến dịch`);
    return { schedules: campaignScheduleTasks.size };
  } finally {
    isRefreshingCampaignSchedules = false;
  }
};

/**
 * Chỉ wake run khi mọi mốc defer cấp run đã tới hạn. Không suy diễn từ ledger:
 * một recipient có nextDueAt tương lai không có nghĩa các recipient khác đã xong.
 * `nonContinuousDeferredUntil` chỉ được ghi ở cuối một lượt đã duyệt sạch ledger.
 */
const RUN_DEFER_READY_SQL = `AND (
  ${SAFE_QUOTA_DEFER_UNTIL_SQL} IS NULL
  OR ${SAFE_QUOTA_DEFER_UNTIL_SQL} <= NOW()
)
AND (
  ${SAFE_ZALO_DEFER_UNTIL_SQL} IS NULL
  OR ${SAFE_ZALO_DEFER_UNTIL_SQL} <= NOW()
)
AND (
  ${SAFE_NON_CONTINUOUS_DEFER_UNTIL_SQL} IS NULL
  OR ${SAFE_NON_CONTINUOUS_DEFER_UNTIL_SQL} <= NOW()
)
AND (
  ${SAFE_CHANNEL_DEFER_UNTIL_SQL} IS NULL
  OR ${SAFE_CHANNEL_DEFER_UNTIL_SQL} <= NOW()
)`;

const recoverContinuousCampaignRuns = async () => {
  // PR-A (PLAN_AN_TOAN_KHI_DEPLOY_2026-09-28) — đang shutdown thì không khởi run mới/resume
  // mới; provider call sẽ tự yield qua campaignShutdownGate ở engine, nhưng chặn sớm ở đây
  // đỡ lãng phí một vòng preflight/executeCampaign rồi lại yield ngay.
  if (campaignShutdownGate.isShuttingDown()) return { recovered: 0 };
  const result = await db.query(
    `SELECT cr.id, cr.id_campaign,
            COALESCE(cr.workspace_owner_id, c.workspace_owner_id, c.id_user) AS workspace_owner_id
     FROM campaign_runs cr
     JOIN campaigns c ON c.id = cr.id_campaign
     WHERE cr.status = 'running'
       AND LOWER(COALESCE(cr.run_metadata->>'continuousMode', 'false')) = 'true'
       ${RUN_DEFER_READY_SQL}`
  );
  if (result.rows.length === 0) return { recovered: 0 };

  let recovered = 0;
  for (const row of result.rows) {
    const runId = Number.parseInt(row.id, 10);
    const campaignId = Number.parseInt(row.id_campaign, 10);
    const userId = Number.parseInt(row.workspace_owner_id, 10);
    if (!Number.isFinite(runId) || !Number.isFinite(campaignId) || !Number.isFinite(userId)) {
      continue;
    }
    const runKey = String(runId);
    if (activeContinuousRunIds.has(runKey)) {
      continue;
    }

    activeContinuousRunIds.add(runKey);
    recovered += 1;
    console.log(`[Scheduler] Phục hồi campaign run continuous #${runId} (campaign #${campaignId})`);
    campaignController.executeCampaign(campaignId, runId, userId, null, { isResume: true, resumedBy: 'scheduler_continuous' })
      .catch((error) => {
        console.error(`[Scheduler] Lỗi phục hồi run #${runId}:`, error.message);
      })
      .finally(() => {
        activeContinuousRunIds.delete(runKey);
      });
  }
  return { recovered };
};

const triggerNonContinuousResume = ({ runId, campaignId, userId, resumedBy }) => {
  const runKey = String(runId);
  if (activeNonContinuousResumeRunIds.has(runKey)) {
    return false;
  }

  activeNonContinuousResumeRunIds.add(runKey);
  campaignController.executeCampaign(campaignId, runId, userId, null, { isResume: true, resumedBy })
    .catch((error) => {
      console.error(`[Scheduler] Lỗi phục hồi non-continuous run #${runId}:`, error.message);
    })
    .finally(() => {
      activeNonContinuousResumeRunIds.delete(runKey);
    });
  return true;
};

/**
 * Khởi chạy lại các campaign run không continuous đang ở trạng thái running.
 *
 * Luồng hoạt động:
 * 1. Quét DB lấy các run `status = running` nhưng `continuousMode != true`.
 * 2. Bỏ qua các run đã được tiến trình hiện tại phục hồi để tránh chạy trùng.
 * 3. Kích hoạt lại executeCampaign để tiếp tục luồng còn dang dở của run (schedule/chạy ngay).
 *
 * @returns {Promise<void>}
 */
const recoverNonContinuousCampaignRuns = async () => {
  // PR-A — xem chú thích ở recoverContinuousCampaignRuns phía trên.
  if (campaignShutdownGate.isShuttingDown()) return { recovered: 0 };
  const result = await db.query(
    `SELECT cr.id, cr.id_campaign,
            COALESCE(cr.workspace_owner_id, c.workspace_owner_id, c.id_user) AS workspace_owner_id
     FROM campaign_runs cr
     JOIN campaigns c ON c.id = cr.id_campaign
     WHERE cr.status = 'running'
       AND LOWER(COALESCE(cr.run_metadata->>'continuousMode', 'false')) <> 'true'
       ${RUN_DEFER_READY_SQL}`
  );
  if (result.rows.length === 0) return { recovered: 0 };

  let recovered = 0;
  for (const row of result.rows) {
    const runId = Number.parseInt(row.id, 10);
    const campaignId = Number.parseInt(row.id_campaign, 10);
    const userId = Number.parseInt(row.workspace_owner_id, 10);
    if (!Number.isFinite(runId) || !Number.isFinite(campaignId) || !Number.isFinite(userId)) {
      continue;
    }
    if (triggerNonContinuousResume({ runId, campaignId, userId, resumedBy: 'per_minute' })) {
      recovered += 1;
      console.log(`[Scheduler] Phục hồi campaign run non-continuous #${runId} (campaign #${campaignId})`);
    }
  }
  return { recovered };
};

export const requestCampaignScheduleRefresh = async () => {
  // Test env: KHÔNG đăng ký cron thật. Controller gọi hàm này fire-and-forget khi
  // tạo/sửa lịch → trong test nó chạy async sau khi test xong (log "Đã nạp N lịch"
  // → flaky "Cannot log after tests are done") VÀ cron node-cron chạy nền có thể
  // trigger campaign, làm nhiễu state các suite khác. Prod/dev refresh bình thường.
  if (process.env.NODE_ENV === 'test') return;
  try {
    await refreshCampaignSchedules();
  } catch (error) {
    console.error('[Scheduler] Lỗi khi request refresh campaign schedules:', error.message);
  }
};

/**
 * Khởi tạo các scheduled jobs
 *
 * Đặt `SCHEDULER_ENABLED=false` để bỏ qua toàn bộ — chỉ dùng ở máy, khi chạy
 * backend trên DB mẫu. Worker nền thấy chiến dịch mẫu ở trạng thái `active` thì
 * cố thực thi rồi đánh hỏng chúng; thông báo lỗi sinh ra từ đó hiện thẳng trong
 * trang Giám sát gửi tin và lọt vào ảnh minh hoạ bài hướng dẫn — người đọc thấy
 * một lỗi chỉ tồn tại ở dữ liệu mẫu. Mặc định vẫn BẬT: production không đặt biến
 * này, hành vi không đổi.
 */
export const initScheduler = () => {
  // PR-2b: nạp lại cooldown tra số Zalo còn hiệu lực từ DB vào Map trong bộ nhớ — Map mất
  // trắng mỗi lần container bị thay mới lúc deploy. Không phụ thuộc SCHEDULER_ENABLED vì đây
  // là khôi phục trạng thái, không phải một scheduled job. Fire-and-forget: lỗi nạp không được
  // chặn khởi động backend, chỉ log để biết.
  campaignRunService.hydratePhoneLookupCooldowns()
    .then((count) => {
      console.log(`[Scheduler] Đã nạp ${count} cooldown tra số Zalo còn hiệu lực`);
    })
    .catch((err) => {
      console.error('[Scheduler] Lỗi khi nạp cooldown tra số Zalo:', err?.message || err);
    });

  // PR-S2: nạp lại bộ đếm tin/giờ + mốc lần thử gần nhất của bộ giới hạn gửi Zalo từ zalo_messages
  // (Map trong RAM mất mỗi lần deploy). Cùng lý do fire-and-forget như trên.
  campaignRunService.hydrateOutboundRateLimitState()
    .then((count) => {
      console.log(`[Scheduler] Đã nạp lại bộ đếm gửi Zalo cho ${count} cặp tài khoản/kênh`);
    })
    .catch((err) => {
      console.error('[Scheduler] Lỗi khi nạp bộ đếm gửi Zalo:', err?.message || err);
    });

  if (String(process.env.SCHEDULER_ENABLED).toLowerCase() === 'false') {
    console.log('[Scheduler] SCHEDULER_ENABLED=false — bỏ qua toàn bộ scheduled job.');
    return;
  }

  // Đồng bộ khóa học từ Founder AI mỗi ngày lúc 00:30 (12:30 AM)
  // Cron format: phút giờ ngày tháng thứ
  // '30 0 * * *' = 00:30 mỗi ngày
  cron.schedule('30 0 * * *', async () => {
    console.log('[Scheduler] Bắt đầu đồng bộ khóa học hàng ngày lúc 00:30...');
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      await cronJobRunRepository.recordRun('courses_daily_sync', async () => {
        // Sync với userId mặc định = 1
        // Lưu ý: Query lấy TẤT CẢ courses để so sánh, không phân biệt user
        const result = await coursesController.syncCoursesFromFounderAI();
        if (result.success) {
          console.log('[Scheduler] Đồng bộ khóa học thành công:', {
            totalChecked: result.totalChecked,
            totalInserted: result.totalInserted,
            totalUpdated: result.totalUpdated,
            duration: result.duration,
          });
        } else {
          console.error('[Scheduler] Đồng bộ khóa học thất bại:', result.error);
          throw new Error(result.error || 'Đồng bộ khóa học thất bại');
        }

        let archived = 0;
        try {
          const { archiveExpiredVouchers } = await import('../repositories/voucher.repository.js');
          archived = await archiveExpiredVouchers();
          if (archived > 0) {
            console.log(`[Scheduler] Đã lưu trữ ${archived} voucher hết hạn`);
          }
        } catch (error) {
          console.error('[Scheduler] Lỗi khi lưu trữ voucher hết hạn:', error.message);
          throw error;
        }

        return {
          totalChecked: result.totalChecked,
          totalInserted: result.totalInserted,
          totalUpdated: result.totalUpdated,
          archived,
          synced: Number(result.totalInserted || 0) + Number(result.totalUpdated || 0) + Number(archived || 0),
        };
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi khi đồng bộ khóa học:', error.message);
    }
  }, {
    timezone: 'Asia/Ho_Chi_Minh'
  });

  console.log('[Scheduler] Đã khởi tạo scheduled job: Đồng bộ khóa học + lưu trữ voucher hết hạn lúc 00:30');

  // Refresh danh sách lịch chạy chiến dịch lệch giây để tránh trùng đúng thời điểm cron trigger.
  // Dùng cron có giây: "20 * * * * *" = giây thứ 20 của mỗi phút.
  cron.schedule('20 * * * * *', async () => {
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      await cronJobRunRepository.recordRun('campaign_scheduler_tick', async () => {
        const schedules = await refreshCampaignSchedules();
        const continuous = await recoverContinuousCampaignRuns();
        const nonContinuous = await recoverNonContinuousCampaignRuns();
        return {
          schedules: schedules?.schedules ?? 0,
          continuous: continuous?.recovered ?? 0,
          nonContinuous: nonContinuous?.recovered ?? 0,
          synced:
            Number(continuous?.recovered || 0)
            + Number(nonContinuous?.recovered || 0),
        };
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi khi refresh campaign schedules:', error.message);
    }
  }, {
    timezone: 'Asia/Ho_Chi_Minh'
  });

  refreshCampaignSchedules().catch((error) => {
    console.error('[Scheduler] Không thể nạp campaign schedules ban đầu:', error.message);
  });
  recoverContinuousCampaignRuns().catch((error) => {
    console.error('[Scheduler] Không thể phục hồi campaign run continuous ban đầu:', error.message);
  });
  recoverNonContinuousCampaignRuns().catch((error) => {
    console.error('[Scheduler] Không thể phục hồi campaign run non-continuous ban đầu:', error.message);
  });
  // ── Reset daily_sent_count — chạy lúc 00:00 mỗi ngày ─────────────────────
  cron.schedule('0 0 * * *', async () => {
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      await cronJobRunRepository.recordRun('email_daily_count_reset', async () => {
        const { rowCount } = await db.query('UPDATE email_settings SET daily_sent_count = 0');
        console.log(`[Scheduler] Reset daily_sent_count: ${rowCount} email accounts`);
        let pruned = 0;
        try {
          // Job hằng tháng giữ 45 ngày (C6-01): 14 ngày < chu kỳ tháng nên "lần chạy gần nhất" luôn bị xoá trước lần kế.
          // Import nằm TRONG try dọn dẹp để lỗi nạp registry không làm hỏng việc reset daily_sent_count ở trên.
          const { getMonthlyCronJobCodes } = await import('../services/admin/cronJobRegistry.js');
          pruned = await cronJobRunRepository.deleteOlderThan({
            olderThanDays: 14,
            keepJobCodes: getMonthlyCronJobCodes(),
          });
          if (pruned > 0) {
            console.log(`[Scheduler] Đã xoá ${pruned} dòng cron_job_runs cũ hơn 14 ngày`);
          }
        } catch (pruneErr) {
          console.error('[Scheduler] Lỗi dọn cron_job_runs:', pruneErr.message);
        }
        return { resetAccounts: rowCount || 0, pruned, synced: rowCount || 0 };
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi khi reset daily_sent_count:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  // ── Dọn tệp đính kèm chat rác — 00:20 mỗi ngày ───────────────────────────
  cron.schedule('20 0 * * *', async () => {
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      await cronJobRunRepository.recordRun('chat_attachment_cleanup', async () => {
        const { cleanupOrphanChatAttachments } = await import('../services/chatbot/chatAttachmentCleanup.service.js');
        const result = await cleanupOrphanChatAttachments();
        console.log(
          `[Scheduler] chat_attachment_cleanup: scanned=${result.scanned} deleted=${result.deleted} `
          + `rowsDeleted=${result.rowsDeleted ?? 0} skipped=${result.skipped} `
          + `untrackedDeleteEnabled=${result.untrackedDeleteEnabled} `
          + `untrackedDeleteCandidates=${result.untrackedDeleteCandidates}`
        );
        return result;
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi khi dọn chat attachments:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  // ── Dọn refresh token hết hạn quá 30 ngày — 00:50 mỗi ngày ───────────────
  cron.schedule('50 0 * * *', async () => {
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      await cronJobRunRepository.recordRun('refresh_token_cleanup', async () => {
        const { deleteExpiredRefreshTokens } = await import('../repositories/user/user.repository.js');
        const retentionDays = Number.parseInt(process.env.REFRESH_TOKEN_RETENTION_DAYS, 10) || 30;
        const deleted = await deleteExpiredRefreshTokens(retentionDays);
        console.log(`[Scheduler] refresh_token_cleanup: deleted=${deleted} retentionDays=${retentionDays}`);
        return { deleted, retentionDays };
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi khi dọn refresh_tokens:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  // ── Dọn dữ liệu quá hạn lưu trữ (NĐ 13/2023) — 01:30 mỗi ngày ─────────────
  cron.schedule('30 1 * * *', async () => {
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      await cronJobRunRepository.recordRun('data_retention_cleanup', async () => {
        const { runDataRetentionCleanup, cleanupAiCallEvents, cleanupReleasedSendQuotaReservations } = await import('../services/admin/dataRetentionCleanup.service.js');
        const result = await runDataRetentionCleanup();
        // Sổ lỗi AI (ai_call_events) > 30 ngày: KHÔNG phụ thuộc cờ DATA_RETENTION_ENABLED (xem cleanupAiCallEvents). Hỏng ở đây không được làm hỏng
        // phần dọn dữ liệu cá nhân ở trên (kết quả của nó đã có) — ghi lỗi vào kết quả của lượt chạy để thấy ở trang "Tác vụ định kỳ".
        let aiCallEventsDeleted = 0;
        let aiCallEventsError = null;
        try {
          aiCallEventsDeleted = await cleanupAiCallEvents();
        } catch (error) {
          aiCallEventsError = error?.message || String(error);
          console.error('[Scheduler] data_retention_cleanup: dọn ai_call_events lỗi:', aiCallEventsError);
        }
        // Đặt chỗ hạn mức `released` > 30 ngày (CHỈ released; uncertain/consumed không bao giờ xoá ở đây). Cùng cách cô lập lỗi như trên.
        let sendQuotaReleasedDeleted = 0;
        let sendQuotaReleasedError = null;
        try {
          sendQuotaReleasedDeleted = await cleanupReleasedSendQuotaReservations();
        } catch (error) {
          sendQuotaReleasedError = error?.message || String(error);
          console.error('[Scheduler] data_retention_cleanup: dọn send_quota_reservations released lỗi:', sendQuotaReleasedError);
        }
        console.log(
          `[Scheduler] data_retention_cleanup: enabled=${result.enabled} `
          + `totalDeleted=${result.totalDeleted} aiCallEventsDeleted=${aiCallEventsDeleted} `
          + `sendQuotaReleasedDeleted=${sendQuotaReleasedDeleted} durationMs=${result.durationMs}`
        );
        return {
          ...result,
          aiCallEventsDeleted,
          sendQuotaReleasedDeleted,
          ...(aiCallEventsError ? { aiCallEventsError } : {}),
          ...(sendQuotaReleasedError ? { sendQuotaReleasedError } : {}),
        };
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi khi dọn dữ liệu quá hạn lưu trữ:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  // ── Dọn thông báo chuông cũ (user_notifications) — 03:10 mỗi ngày ──────────
  // Đã đọc > NOTIFICATION_RETENTION_READ_DAYS (90) ngày, chưa đọc > NOTIFICATION_RETENTION_UNREAD_DAYS (180) ngày.
  cron.schedule('10 3 * * *', async () => {
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      await cronJobRunRepository.recordRun('user_notifications_cleanup', async () => {
        const { cleanupUserNotifications } = await import('../services/notification/userNotificationCleanup.service.js');
        const result = await cleanupUserNotifications();
        console.log(
          `[Scheduler] user_notifications_cleanup: readDeleted=${result.readDeleted} unreadDeleted=${result.unreadDeleted} `
          + `readDays=${result.readDays} unreadDays=${result.unreadDays}`
        );
        return result;
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi khi dọn user_notifications:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  // ── Tự đóng ticket hỗ trợ chờ khách quá 7 ngày (support_ticket_auto_close) — 03:20 mỗi ngày ──────────
  cron.schedule('20 3 * * *', async () => {
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      await cronJobRunRepository.recordRun('support_ticket_auto_close', async () => {
        const { autoCloseStaleTickets } = await import('../services/support/supportTicket.service.js');
        const result = await autoCloseStaleTickets();
        console.log(
          `[Scheduler] support_ticket_auto_close: closed=${result.closed} notified=${result.notified} `
          + `notifyFailed=${result.notifyFailed} days=${result.days}`
        );
        return result;
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi khi tự đóng ticket hỗ trợ:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  // ── Subscription reminder & expiry — chạy lúc 08:00 mỗi ngày ──────────────
  cron.schedule('0 8 * * *', async () => {
    console.log('[Subscription] Bắt đầu kiểm tra gói hết hạn...');
    const renewalUrl = buildRenewalUrl();
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      await cronJobRunRepository.recordRun('subscription_reminder', async () => {
        // 0. Kích hoạt lệnh hẹn đổi gói đã đến hạn (chạy trước findExpiredUsers để tránh hụt quyền lợi)
        try {
          const { processDueScheduledPlanChanges } = await import('../services/payment/scheduledPlanChange.service.js');
          const { processed } = await processDueScheduledPlanChanges();
          if (processed > 0) {
            console.log(`[Subscription] Đã kích hoạt ${processed} lệnh hẹn đổi gói đến hạn`);
          }
        } catch (err) {
          console.error('[Subscription] Lỗi khi kích hoạt lệnh hẹn đổi gói:', err.message);
        }

        // 1. Hết hạn: gửi thư T-0 và thu hồi active_plan_id qua service
        let expiryResult = { expiredCount: 0, emailsSent: 0 };
        try {
          const { processExpiredSubscriptions } = await import('../services/payment/subscriptionExpiry.service.js');
          expiryResult = await processExpiredSubscriptions({ renewalUrl });
        } catch (expiryErr) {
          console.error('[Subscription] Lỗi khi xử lý gói hết hạn:', expiryErr.message);
        }

        // 2 & 3. Nhắc hạn: gửi thư nhắc lần 1 (7 ngày) và lần 2 (3 ngày) qua service
        let reminderResult = { remindedWeek: 0, remindedThreeDay: 0, remindedYearly: 0, failed: 0 };
        try {
          const { sendExpiringReminders } = await import('../services/payment/subscriptionExpiry.service.js');
          reminderResult = await sendExpiringReminders({ renewalUrl });
          console.log(`[Subscription] Nhắc hạn: week=${reminderResult.remindedWeek} three=${reminderResult.remindedThreeDay} yearly=${reminderResult.remindedYearly} failed=${reminderResult.failed}`);
        } catch (reminderErr) {
          console.error('[Subscription] Lỗi khi gửi thư nhắc hạn:', reminderErr.message);
        }

        let lockedUsers = 0;
        let reminderWeek = 0;
        let reminderThree = 0;
        // 4. Khoá / mở khoá tài nguyên mua thêm hết hạn (còn gói hoặc hết gói)
        try {
          const {
            reconcileAllDueUsers,
            sendStructuralGrantReminders,
            sendLockNotices,
            startGraceForUnlockedOverage,
          } = await import('../services/payment/topupLock.service.js');
          const lockResults = await reconcileAllDueUsers();
          for (const r of lockResults) {
            if (r.locked?.length) {
              lockedUsers += 1;
              console.log(
                `[TopupLock] user=${r.userId} locked=${r.locked.length} unlocked=${r.unlocked?.length || 0}`
              );
            }
          }
          // Email báo khoá — huỷ độc lập với việc đếm/log phía trên, một user hỏng không chặn user khác
          // (xem topupLock.service.js: sendLockNotices).
          await sendLockNotices(lockResults);
          // PR-2 (mục 7.1 Việc C) — quét SAU khi slot mua lẻ hết hạn (tập 2 của reconcileAllDueUsers)
          // đã bị khoá xong, để người vừa hết hạn mua lẻ KHÔNG được ân hạn (đúng luật cũ).
          const grace = await startGraceForUnlockedOverage();
          console.log(`[TopupLock] grace started=${grace.graceStarted} emailed=${grace.emailed}`);
          const rem = await sendStructuralGrantReminders();
          reminderWeek = rem.week || 0;
          reminderThree = rem.three || 0;
          console.log(`[TopupLock] reminders week=${rem.week} three=${rem.three}`);
        } catch (lockErr) {
          console.error('[TopupLock] reconcile/reminders failed:', lockErr.message);
        }

        // Hình dạng 5 khoá giám sát là hợp đồng với dashboard — dựng bằng hàm có test,
        // đừng gõ tay lại ở đây (xem buildSubscriptionCronResult).
        const { buildSubscriptionCronResult } = await import('../services/payment/subscriptionExpiry.service.js');
        return buildSubscriptionCronResult({
          expiryResult, reminderResult, lockedUsers, reminderWeek, reminderThree,
        });
      });
    } catch (error) {
      console.error('[Subscription] Lỗi khi kiểm tra gói:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  console.log('[Scheduler] Đã khởi tạo subscription reminder cron: 08:00 hàng ngày');

  // ── Zalo Personal Inbox - Register listeners cho các connected accounts ────
  // Cache accounts 5 phút nên chỉ cần check mỗi 5 phút
  // Dùng refreshListeners() thay vì start() để tận dụng cache
  const registerZaloPersonalListeners = async () => {
    const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
    try {
      await cronJobRunRepository.recordRun('zalo_personal_listeners', async () => {
        await zaloPersonalInboxService.refreshListeners();
        const accounts = await zaloPersonalInboxService.getActiveZaloPersonalAccounts(false);
        return { accounts: accounts?.length || 0, synced: accounts?.length || 0 };
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi khi đăng ký Zalo Personal Inbox listeners:', error.message);
    }
  };

  // Chạy mỗi 5 phút thay vì 30 giây (accounts hiếm khi thay đổi)
  cron.schedule('*/5 * * * *', async () => {
    await registerZaloPersonalListeners();
  }, { timezone: HANOI_TIME_ZONE });

  // Đăng ký ngay khi khởi động
  registerZaloPersonalListeners();

  console.log('[Scheduler] Đã khởi tạo Zalo Personal Inbox: đăng ký listeners mỗi 5 phút');

  // ── Zalo Personal — background group history sync (option a: known groups only) ──
  const zaloBgSyncEnabled = String(process.env.ZALO_BG_SYNC_ENABLED ?? 'true').toLowerCase() !== 'false';
  if (zaloBgSyncEnabled) {
    const syncZaloPersonalGroupHistory = async () => {
      const cronJobRunRepository = (await import('../repositories/admin/cronJobRun.repository.js'));
      try {
        await cronJobRunRepository.recordRun('zalo_personal_bg_group_sync', async () => {
          const zaloPersonalSyncService = (await import('../services/chatbot/zaloPersonalSync.service.js')).default;
          const zaloAccountSessionService = (await import('../services/zalo/zaloAccountSession.service.js')).default;
          const accounts = await zaloPersonalInboxService.getActiveZaloPersonalAccounts(true);
          let synced = 0;
          let totalGroups = 0;
          let errors = 0;
          let skipped = 0;
          for (const acc of accounts) {
            const accountId = acc.account_id;
            const userId = acc.id_user;
            try {
              if (!zaloAccountSessionService.getAccountApi(accountId)) {
                skipped += 1;
                continue;
              }
              const result = await zaloPersonalSyncService.syncKnownGroupHistory(accountId, userId, { limit: 50 });
              synced += Number(result.synced || 0);
              totalGroups += Number(result.totalGroups || 0);
              errors += result.errors?.length || 0;
              if (result.synced > 0 || result.errors?.length) {
                console.log(
                  `[Scheduler] Zalo bg sync account=${accountId}: synced=${result.synced} groups=${result.totalGroups} errors=${result.errors?.length || 0}`
                );
              }
            } catch (err) {
              errors += 1;
              console.error(`[Scheduler] Zalo bg sync account ${accountId} failed:`, err.message);
            }
          }

          // Phân loại status:
          //  - 'success' khi không có lỗi (kể cả synced=0 — không có tin nhắn mới là bình thường)
          //  - 'failure' khi có lỗi thật
          //  - 'noop' khi không có account nào để sync
          // Trước đây synced=0 luôn = noop → alert `cron_zalo_bg_sync_noop` bắn sai mỗi 10 phút.
          let status = 'success';
          if (errors > 0) status = 'failure';
          else if (accounts.length === 0) status = 'noop';

          return { synced, totalGroups, errors, skipped, accounts: accounts.length, status };
        });
      } catch (error) {
        console.error('[Scheduler] Lỗi Zalo background group sync:', error.message);
      }
    };

    // Offset from */5 listener cron (min 0,5,10,...) — run at 5,15,25,... so they never pile
    cron.schedule('5-59/10 * * * *', async () => {
      await syncZaloPersonalGroupHistory();
    }, { timezone: HANOI_TIME_ZONE });

    console.log('[Scheduler] Đã khởi tạo Zalo Personal background group sync: phút 5/15/25/... (ZALO_BG_SYNC_ENABLED)');
  } else {
    console.log('[Scheduler] Zalo Personal background group sync TẮT (ZALO_BG_SYNC_ENABLED=false)');
  }

  // ── Zalo Personal — tự động đồng ý lời mời kết bạn (quét bù) ──
  // PLAN_ZALO_TU_DONG_DONG_Y_KET_BAN Việc 5. Sự kiện `friend_event` chỉ tới khi listener đang chạy; lời mời đến lúc nick
  // mất phiên / lúc deploy / trước khi bật công tắc chỉ được nhặt ở đây. Phút 7/17/27/... để lệch cron nhóm (5/15/25...)
  // và cron listener (0/5/10...). Lượt có thể dài hơn 10 phút (chờ 15–45s giữa các lần đồng ý): cờ dưới chặn chồng lượt.
  let zaloFriendAutoAcceptRunning = false;
  const sweepZaloFriendAutoAccept = async () => {
    if (zaloFriendAutoAcceptRunning) return;
    zaloFriendAutoAcceptRunning = true;
    const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
    try {
      await cronJobRunRepository.recordRun('zalo_friend_auto_accept', async () => {
        const zaloFriendAutoAcceptService = (await import('../services/zalo/zaloFriendAutoAccept.service.js')).default;
        return zaloFriendAutoAcceptService.sweepAllEnabledAccounts();
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi Zalo tự động đồng ý kết bạn:', error.message);
    } finally {
      zaloFriendAutoAcceptRunning = false;
    }
  };

  cron.schedule('7-59/10 * * * *', async () => {
    await sweepZaloFriendAutoAccept();
  }, { timezone: HANOI_TIME_ZONE });

  console.log('[Scheduler] Đã khởi tạo Zalo tự động đồng ý kết bạn: phút 7/17/27/...');

  // Khởi động xong: quét bù sớm sau 45s để duyệt ngay các lời mời cũ mà không cần đợi cron 10 phút
  if (process.env.NODE_ENV !== 'test') {
    setTimeout(async () => {
      try {
        await sweepZaloFriendAutoAccept();
      } catch (err) {
        console.error('[Scheduler] Quét bù Zalo kết bạn sau khởi động lỗi:', err?.message || err);
      }
    }, 45_000);
  }

  // ── Bộ dọn đặt chỗ hạn mức gửi tin (send_quota_reservations) — mỗi phút, giây 40 ──
  // PLAN_SAN_SANG_BAT_ENFORCE_HAN_MUC_2026-10-19 PR-E1. `reserved` hết lease → `released` (trả hạn mức + ví);
  // `sending` treo quá SEND_QUOTA_SENDING_UNCERTAIN_SECONDS (mặc định 1800s) → `uncertain` (KHÔNG BAO GIỜ `released`).
  // Chạy ở MỌI chế độ: shadow/off không có dòng nào nên là no-op rẻ, bật enforce là có ngay. Giây 40 để lệch
  // campaign_scheduler_tick (giây 20). Cờ chặn chồng lượt: lượt chậm không được chạy song song với lượt sau.
  let sendQuotaReservationSweepRunning = false;
  const sweepSendQuotaReservations = async () => {
    if (sendQuotaReservationSweepRunning) return;
    sendQuotaReservationSweepRunning = true;
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      await cronJobRunRepository.recordRun('send_quota_reservation_sweep', async () => {
        const { sweepReservations } = await import('../services/quota/sendQuotaReservationSweeper.service.js');
        return sweepReservations();
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi bộ dọn đặt chỗ hạn mức:', error.message);
    } finally {
      sendQuotaReservationSweepRunning = false;
    }
  };

  cron.schedule('40 * * * * *', async () => {
    await sweepSendQuotaReservations();
  }, { timezone: HANOI_TIME_ZONE });

  console.log('[Scheduler] Đã khởi tạo bộ dọn đặt chỗ hạn mức gửi tin: mỗi phút (giây 40)');

  // Quét đối soát các tin Zalo nhóm bị kẹt ở trạng thái `uncertain` (mỗi 15 phút + chạy bù sau khởi động 60s)
  let zaloGroupUncertainSweepRunning = false;
  const runZaloGroupUncertainSweep = async () => {
    if (zaloGroupUncertainSweepRunning) return;
    zaloGroupUncertainSweepRunning = true;
    try {
      const { sweepPendingUncertainZaloGroups } = await import('../services/campaign/zaloGroupUncertainReconcile.service.js');
      const res = await sweepPendingUncertainZaloGroups();
      if (res.scanned > 0) {
        console.log(`[Scheduler] Đối soát Zalo nhóm uncertain: scanned=${res.scanned}, sent=${res.sent}, notSent=${res.notSent}, errors=${res.errors}`);
      }
    } catch (error) {
      console.error('[Scheduler] Lỗi đối soát Zalo nhóm uncertain:', error?.message || error);
    } finally {
      zaloGroupUncertainSweepRunning = false;
    }
  };

  cron.schedule('*/15 * * * *', async () => {
    await runZaloGroupUncertainSweep();
  }, { timezone: HANOI_TIME_ZONE });

  if (process.env.NODE_ENV !== 'test') {
    setTimeout(() => {
      runZaloGroupUncertainSweep().catch(() => {});
    }, 60_000);
  }

  // ── Zalo Account Session Restoration - Khôi phục các tài khoản bị ngắt kết nối ────
  // Chạy mỗi 15 phút để thử khôi phục các tài khoản Zalo bị out (do server restart hoặc cookie hết hạn)
  const restoreZaloSessions = async () => {
    const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
    try {
      await cronJobRunRepository.recordRun('zalo_session_restore', async () => {
        const campaignZaloSenderService = (await import('../services/campaign/campaignZaloSender.service.js')).default;
        const result = await campaignZaloSenderService.restoreDisconnectedZaloAccounts();
        if (result.restored > 0) {
          console.log(`[Scheduler] Đã khôi phục ${result.restored}/${result.total} tài khoản Zalo`);
        }
        return {
          restored: result.restored || 0,
          total: result.total || 0,
          synced: result.restored || 0,
        };
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi khi khôi phục Zalo sessions:', error.message);
    }
  };

  // Chạy mỗi 15 phút
  cron.schedule('*/15 * * * *', async () => {
    await restoreZaloSessions();
  }, { timezone: HANOI_TIME_ZONE });

  // Chạy ngay khi khởi động để phục hồi các session bị mất
  restoreZaloSessions();

  console.log('[Scheduler] Đã khởi tạo Zalo Session Restoration: kiểm tra và khôi phục mỗi 15 phút');

  // ── Form Booking Reminder - nhắc lịch hẹn 24 giờ trước giờ hẹn ────────────────────
  // Chạy mỗi 15 phút. PLAN_FORM_DAT_LICH_THANH_TOAN_2026-09-13.md, PR-2a việc 5.
  const runFormBookingReminderJob = async () => {
    const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
    try {
      await cronJobRunRepository.recordRun('form_booking_reminder', async () => {
        const { runFormBookingReminder } = await import('../services/formBookingReminder.service.js');
        const result = await runFormBookingReminder();
        if (result.sent > 0 || result.failed > 0) {
          console.log(`[Scheduler] Nhắc lịch hẹn: gửi ${result.sent}/${result.candidates}, lỗi ${result.failed}`);
        }
        return result;
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi khi chạy nhắc lịch hẹn form:', error.message);
    }
  };

  // Chạy mỗi 15 phút
  cron.schedule('*/15 * * * *', async () => {
    await runFormBookingReminderJob();
  }, { timezone: HANOI_TIME_ZONE });

  console.log('[Scheduler] Đã khởi tạo Form Booking Reminder: nhắc lịch hẹn mỗi 15 phút');

  // ── Zalo Session Keep-Alive - LUÔN giữ đăng nhập ──────────────────────────────────
  // Chạy mỗi 5 phút để kiểm tra và restore session nếu cần
  // Đảm bảo tài khoản Zalo không bị out dù có làm gì
  startKeepAliveScheduler();
  console.log('[Scheduler] Đã khởi tạo Zalo Session Keep-Alive: giữ đăng nhập liên tục');

  // ── WhatsApp Baileys Keep-Alive - rebuild socket cho session bị đứng ─────────────
  // Chạy mỗi 5 phút (cùng cadence với Zalo). Khác Zalo: creds đã ở DB nên chỉ cần
  // rebuild WebSocket qua `connectSession()`, không cần re-login.
  startWhatsAppKeepAliveScheduler();
  console.log('[Scheduler] Đã khởi tạo WhatsApp Baileys Keep-Alive: rebuild socket mỗi 5 phút');

  // ── Telegram Keep-Alive - khôi phục phiên đang nghe bị rớt (chỉ tài khoản session_ok) ──
  if (process.env.NODE_ENV !== 'test' && process.env.TELEGRAM_GATEWAY_EMBEDDED !== 'false') {
    import('../services/chatbot/telegramKeepAlive.service.js')
      .then((mod) => mod.startTelegramKeepAliveScheduler())
      .catch((err) => console.error('[Scheduler] Lỗi khởi tạo Telegram Keep-Alive:', err.message));
    console.log('[Scheduler] Đã khởi tạo Telegram Keep-Alive: khôi phục phiên nghe tin mỗi 5 phút');
  }

  // ── Custom Domain Auto-Verify - Tự động verify pending domains ─────────────────
  // Chạy mỗi 5 phút để tự động kích hoạt domain khi DNS đã propagate
  const autoVerifyDomains = async () => {
    const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
    try {
      await cronJobRunRepository.recordRun('custom_domain_verify', async () => {
        const landingPageDomainService = (await import('../services/landingPage/landingPageDomain.service.js')).default;
        const result = await landingPageDomainService.autoVerifyPendingDomains();
        if (result.verified > 0) {
          console.log(`[Scheduler] Auto-verify domains: ${result.verified}/${result.total} activated`);
        }
        return {
          verified: result.verified || 0,
          total: result.total || 0,
          synced: result.verified || 0,
        };
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi khi auto-verify domains:', error.message);
    }
  };

  // Chạy mỗi 5 phút
  cron.schedule('*/5 * * * *', async () => {
    await autoVerifyDomains();
  }, { timezone: HANOI_TIME_ZONE });

  // Chạy ngay khi khởi động để verify các domain có thể đã sẵn sàng
  autoVerifyDomains();

  console.log('[Scheduler] Đã khởi tạo Custom Domain Auto-Verify: kiểm tra pending domains mỗi 5 phút');

  // ── Custom domain SSL auto-renewal — chạy 02:00 hàng ngày ───────────────
  // Gọi ssl-auto-provision.sh cho mọi active domain không qua Cloudflare.
  // Script tự check expiry (`openssl x509 -checkend`) và chỉ renew khi cert
  // còn < 30 ngày (mặc định Let's Encrypt) hoặc chưa tồn tại — an toàn chạy mỗi ngày.
  const renewCustomDomainSsl = async () => {
    const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
    try {
      await cronJobRunRepository.recordRun('custom_domain_ssl_renew', async () => {
        const landingPageDomainService = (await import('../services/landingPage/landingPageDomain.service.js')).default;
        const result = await landingPageDomainService.provisionSslForAllActiveDomains();
        if (result.attempted > 0) {
          console.log(
            `[Scheduler] SSL auto-renew: total=${result.total} attempted=${result.attempted} `
            + `skipped=${result.skipped} failed=${result.failed}`
          );
        }
        return {
          total: result.total || 0,
          attempted: result.attempted || 0,
          skipped: result.skipped || 0,
          failed: result.failed || 0,
          synced: result.attempted || 0,
        };
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi khi auto-renew SSL cho custom domain:', error.message);
    }
  };

  // 02:00 mỗi ngày — lệch giờ với các job khác để tránh dồn tải certbot.
  cron.schedule('0 2 * * *', async () => {
    await renewCustomDomainSsl();
  }, { timezone: HANOI_TIME_ZONE });

  // Cũng chạy ngay khi backend khởi động để bù nếu backend down trong ngày.
  renewCustomDomainSsl();

  console.log('[Scheduler] Đã khởi tạo Custom Domain SSL Auto-Renewal: kiểm tra mỗi ngày lúc 02:00');

  // ── AI Model Catalog Sync - Đồng bộ danh sách model Gemini ─────────────────────
  const aiModelSyncCron = String(process.env.AI_MODEL_SYNC_CRON || '15 2 * * *').trim();
  const syncAiModels = async () => {
    const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
    try {
      await cronJobRunRepository.recordRun('ai_model_catalog_sync', async () => {
        const { syncModelsFromGoogle } = await import('../services/ai/aiModelCatalog.service.js');
        const result = await syncModelsFromGoogle();
        console.log('[Scheduler] AI model catalog synced:', result);
        return {
          ...result,
          synced: Number(result?.fetched ?? result?.seen ?? 0),
        };
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi khi đồng bộ AI models:', error.message);
    }
  };

  if (cron.validate(aiModelSyncCron)) {
    cron.schedule(aiModelSyncCron, syncAiModels, { timezone: HANOI_TIME_ZONE });
    console.log(`[Scheduler] Đã khởi tạo AI Model Catalog Sync: ${aiModelSyncCron}`);
  } else {
    console.warn(`[Scheduler] AI_MODEL_SYNC_CRON không hợp lệ, bỏ qua sync AI models: ${aiModelSyncCron}`);
  }

  // ── Scheduled Notifications - Xử lý notification đã hẹn giờ ─────────────────
  // Chạy mỗi phút để kiểm tra và gửi các notification đã đến giờ
  const processScheduledNotifications = async () => {
    const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
    try {
      await cronJobRunRepository.recordRun('scheduled_notifications', async () => {
        const results = await notificationService.processScheduledNotifications();
        let sent = 0;
        let failed = 0;
        for (const result of results) {
          if (result.success) {
            sent += 1;
            console.log(`[Scheduler] Đã gửi notification #${result.id}: ${result.result.sent}/${result.result.total} email`);
          } else {
            failed += 1;
            console.error(`[Scheduler] Lỗi gửi notification #${result.id}: ${result.error}`);
          }
        }
        return { processed: results.length, sent, failed, synced: sent };
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi khi xử lý scheduled notifications:', error.message);
    }
  };

  // Chạy mỗi phút
  cron.schedule('* * * * *', async () => {
    await processScheduledNotifications();
  }, { timezone: HANOI_TIME_ZONE });

  console.log('[Scheduler] Đã khởi tạo Scheduled Notifications: xử lý mỗi phút');

  // ── Cleanup orphan self-serve custom plans (unpaid / abandoned) ───────────
  cron.schedule('15 * * * *', async () => {
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      await cronJobRunRepository.recordRun('custom_plan_orphan_cleanup', async () => {
        const { getPayosPendingWindowMinutes } = await import('../repositories/voucher.repository.js');
        const { cleanupOrphanCustomPlans } = await import('../services/payment/customPlan.service.js');
        const deleted = await cleanupOrphanCustomPlans(getPayosPendingWindowMinutes());
        if (deleted.length) {
          console.log(`[Scheduler] Đã xoá ${deleted.length} gói custom mồ côi: ${deleted.map((p) => p.id).join(', ')}`);
        }
        return { deleted: deleted.length, synced: deleted.length };
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi khi dọn gói custom mồ côi:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  console.log('[Scheduler] Đã khởi tạo Custom Plan orphan cleanup: mỗi giờ phút 15');

  // ── PayOS order reconcile (webhook backup) — every 10 minutes at :05/:15/... ──
  cron.schedule('5-59/10 * * * *', async () => {
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      const {
        reconcileRecentPendingOrders,
        PAYOS_RECONCILE_JOB_CODE,
      } = await import('../services/payment/payosReconcile.service.js');
      await cronJobRunRepository.recordRun(PAYOS_RECONCILE_JOB_CODE, async () => {
        const summary = await reconcileRecentPendingOrders();
        if (summary.rescued > 0) {
          console.warn(
            `[Scheduler][OPS] PayOS reconcile rescued ${summary.rescued} order(s): `
            + `${summary.rescuedOrderCodes.join(', ')}`
          );
        }
        return summary;
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi đối soát PayOS:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  console.log('[Scheduler] Đã khởi tạo PayOS order reconcile: mỗi 10 phút (phút 5/15/25/…)');

  // ── Nhắc thanh toán lại đơn gói bỏ dở — mỗi 15 phút (PLAN_NHAC_THANH_TOAN_LAI_SAU_2_GIO_2026-10-12) ──
  // Đơn cancelled vì PayOS hết hạn / khách huỷ, tuổi 2..72 giờ, chưa nhắc → 1 thư + 1 chuông kèm link /checkout?order=…
  cron.schedule('*/15 * * * *', async () => {
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      await cronJobRunRepository.recordRun('abandoned_checkout_reminder', async () => {
        const { sendAbandonedCheckoutReminders } = await import('../services/payment/abandonedCheckoutReminder.service.js');
        const result = await sendAbandonedCheckoutReminders();
        if (result.sent > 0 || result.failed > 0) {
          console.log(
            `[Scheduler] Nhắc thanh toán lại: quét ${result.scanned}, gửi ${result.sent}, bỏ qua ${result.skipped}, lỗi ${result.failed}`
          );
        }
        return result;
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi khi nhắc thanh toán lại đơn bỏ dở:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  console.log('[Scheduler] Đã khởi tạo Abandoned Checkout Reminder: nhắc thanh toán lại mỗi 15 phút');

  // ── PayOS expire stale pending — hourly at minute 25 (after reconcile ticks) ──
  cron.schedule('25 * * * *', async () => {
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      const {
        expireStalePendingOrders,
        PAYOS_EXPIRE_JOB_CODE,
      } = await import('../services/payment/payosReconcile.service.js');
      await cronJobRunRepository.recordRun(PAYOS_EXPIRE_JOB_CODE, async () => {
        const summary = await expireStalePendingOrders();
        if (summary.rescued > 0 || summary.cancelled > 0) {
          console.log(
            `[Scheduler] PayOS expire: rescued=${summary.rescued} cancelled=${summary.cancelled}`
          );
        }
        return summary;
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi huỷ đơn PayOS quá hạn:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  console.log('[Scheduler] Đã khởi tạo PayOS stale pending expire: mỗi giờ phút 25');

  // ── Ops alerts evaluator (PLAN_DO_LUONG_KPI Phần A) ─────────────────────────
  cron.schedule('*/5 * * * *', async () => {
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      await cronJobRunRepository.recordRun('alerts_evaluator', async () => {
        const { evaluateAllAlerts } = await import('../services/admin/alertEvaluator.service.js');
        const results = await evaluateAllAlerts();
        const fired = results.filter((r) => r.fired).length;
        const errors = results.filter((r) => r.error).length;
        return {
          processed: results.length,
          fired,
          errors,
          synced: fired,
        };
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi đánh giá cảnh báo:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  console.log('[Scheduler] Đã khởi tạo Alert evaluator: mỗi 5 phút');

  // ── Chatbot contact alert (PLAN_BAO_LIEN_HE_KHACH_DE_LAI_TRONG_CHAT) ─────────
  cron.schedule('*/5 * * * *', async () => {
    if (process.env.NODE_ENV === 'test') return;
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      await cronJobRunRepository.recordRun('chatbot_contact_alert', async () => {
        const { default: svc } = await import('../services/chatbot/chatbotContactAlert.service.js');
        return svc.scanAndNotify();
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi báo liên hệ khách để lại:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  console.log('[Scheduler] Đã khởi tạo Chatbot contact alert: mỗi 5 phút');

  // ── Đếm lượt khách hỏi chatbot về từng sản phẩm (PLAN_PHEU_NGUOI_GIA_SO_HOI_CHATBOT PR-D) ──
  cron.schedule('*/10 * * * *', async () => {
    if (process.env.NODE_ENV === 'test') return;
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      await cronJobRunRepository.recordRun('product_chat_mention_scan', async () => {
        const { scanProductMentions } = await import('../services/products/productMentionScan.service.js');
        return scanProductMentions();
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi quét lượt hỏi chatbot về sản phẩm:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  console.log('[Scheduler] Đã khởi tạo Product chat mention scan: mỗi 10 phút');

  // ── Báo chủ tài khoản khi kênh Zalo/Telegram/WhatsApp mất kết nối (P3 PLAN_TG_WA_DAY_DU) ──
  cron.schedule('*/10 * * * *', async () => {
    if (process.env.NODE_ENV === 'test') return;
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      await cronJobRunRepository.recordRun('channel_disconnect_alert', async () => {
        const { scanAndNotify } = await import('../services/chatbot/channelDisconnectAlert.service.js');
        return scanAndNotify();
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi báo kênh mất kết nối:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  console.log('[Scheduler] Đã khởi tạo Channel disconnect alert: mỗi 10 phút');

  // ── Chatbot digest weekly (PR-3 PLAN_BAO_LIEN_HE_KHACH_DE_LAI_TRONG_CHAT) ────
  cron.schedule('0 8 * * 1', async () => {
    if (process.env.NODE_ENV === 'test') return;
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      await cronJobRunRepository.recordRun('chatbot_digest_weekly', async () => {
        const { default: svc } = await import('../services/chatbot/chatbotDigest.service.js');
        return svc.sendDigests({ frequency: 'weekly' });
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi gửi digest tuần chatbot:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  console.log('[Scheduler] Đã khởi tạo Chatbot digest weekly: 08:00 thứ Hai hàng tuần');

  // ── Chatbot digest monthly (PR-3 PLAN_BAO_LIEN_HE_KHACH_DE_LAI_TRONG_CHAT) ───
  cron.schedule('0 8 1 * *', async () => {
    if (process.env.NODE_ENV === 'test') return;
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      await cronJobRunRepository.recordRun('chatbot_digest_monthly', async () => {
        const { default: svc } = await import('../services/chatbot/chatbotDigest.service.js');
        return svc.sendDigests({ frequency: 'monthly' });
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi gửi digest tháng chatbot:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  console.log('[Scheduler] Đã khởi tạo Chatbot digest monthly: 08:00 ngày 1 hàng tháng');

  // ── Help: backfill embedding NULL / 0-chunk (PLAN_HELP_INDEX_CRASHSAFE) ─────
  cron.schedule('*/30 * * * *', async () => {
    if (process.env.NODE_ENV === 'test') return;
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      await cronJobRunRepository.recordRun('help_reembed_pending', async () => {
        const { reindexPendingArticles } = await import('../services/help/helpCenter.service.js');
        const summary = await reindexPendingArticles({ limit: 20 });
        console.log(
          `[Scheduler] Help reembed pending: scanned=${summary.scanned} `
          + `reembedded=${summary.reembedded} stillPending=${summary.stillPending}`
        );
        return summary;
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi backfill help embedding:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  console.log('[Scheduler] Đã khởi tạo Help reembed pending: mỗi 30 phút');

  // ── Mat Bao e-invoice retry (pending/failed/lease-expired) ─────────────────
  cron.schedule('7-59/15 * * * *', async () => {
    if (process.env.NODE_ENV === 'test') return;
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      const {
        retryFailedEinvoices,
        retryEinvoiceEmails,
        repairMissingEinvoiceIntents,
        EINVOICE_RECONCILE_JOB_CODE,
        EINVOICE_EMAIL_JOB_CODE,
        EINVOICE_REPAIR_JOB_CODE,
      } = await import('../services/payment/matbaoInvoice.service.js');
      await cronJobRunRepository.recordRun(EINVOICE_RECONCILE_JOB_CODE, async () => {
        const summary = await retryFailedEinvoices({ limit: 20 });
        if (summary.issued > 0) {
          console.log(
            `[Scheduler] Mat Bao invoice retry: issued=${summary.issued} retried=${summary.retried}`,
          );
        }
        return summary;
      });
      await cronJobRunRepository.recordRun(EINVOICE_EMAIL_JOB_CODE, async () => {
        const summary = await retryEinvoiceEmails({ limit: 20 });
        if (summary.sent > 0) {
          console.log(`[Scheduler] Invoice email retry: sent=${summary.sent}`);
        }
        return summary;
      });
      await cronJobRunRepository.recordRun(EINVOICE_REPAIR_JOB_CODE, async () => {
        return repairMissingEinvoiceIntents({ limit: 20 });
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi retry hoá đơn Mắt Bão:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  console.log('[Scheduler] Đã khởi tạo Mat Bao invoice retry: mỗi 15 phút');

  // ── Storage ledger/filesystem reconciliation — nightly, off-peak ──────────
  cron.schedule('40 2 * * *', async () => {
    if (process.env.NODE_ENV === 'test') return;
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      const {
        reconcileStorageObjects,
        STORAGE_RECONCILE_JOB_CODE,
      } = await import('../services/storage/storageReconcile.service.js');
      await cronJobRunRepository.recordRun(STORAGE_RECONCILE_JOB_CODE, async () => {
        const summary = await reconcileStorageObjects();
        // PR-4b: dọn tệp khách tải lên biểu mẫu mà không nộp (> 24 giờ). Gắn vào lượt đối soát đêm này thay vì mở cron riêng: cùng việc
        // "dọn đối tượng kho mồ côi", không thêm job vào CRON_JOBS / cảnh báo. Lỗi ở đây KHÔNG được làm hỏng kết quả đối soát.
        let formFileUploads = null;
        try {
          const { cleanupFormFileUploads } = await import('../services/formFileUpload.service.js');
          formFileUploads = await cleanupFormFileUploads();
        } catch (formFileError) {
          console.error('[Scheduler] Lỗi dọn tệp tải lên biểu mẫu:', formFileError.message);
        }
        console.log(
          `[Scheduler] Storage reconcile: processed=${summary.processed} `
          + `orphaned=${summary.orphanedCount} drift=${summary.driftCount} `
          + `inspectErrors=${summary.inspectErrors} restored=${summary.restoredCount} brake=${summary.orphanBrakeTripped} `
          + `cleanup=${summary.cleanupRetryDeleted} untrackedDurableBytes=${summary.untrackedDurableBytes} `
          + `durableDeleteEnabled=${summary.untrackedDurableDeleteEnabled} `
          + `durableDeleteCandidates=${summary.untrackedDurableDeleteCandidateCount}`
        );
        return {
          ...summary,
          formFileUploads,
          synced: summary.orphanedCount
            + summary.driftCount
            + summary.restoredCount
            + summary.cleanupRetryDeleted
            + summary.expiredTempDeleted
            + summary.untrackedDeletedCount
            + (formFileUploads ? formFileUploads.expiredPending + formFileUploads.usedRemoved : 0),
        };
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi đối soát storage ledger:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  console.log('[Scheduler] Đã khởi tạo Storage reconcile: 02:40 hàng ngày');

  // ── Mat Bao E-Invoice series & year check — nightly 03:13 ─────────────────
  // Phút 13 (không phải 10) để lệch khỏi lưới 5 phút của alert evaluator: chạy
  // trùng phút thì evaluator đọc phải dòng cron 'running' còn rỗng và bắn cảnh
  // báo giả. Lọc ở repository là chốt chính, đây là lớp phòng thủ thứ hai.
  cron.schedule('13 3 * * *', async () => {
    if (process.env.NODE_ENV === 'test') return;
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      const {
        checkEinvoiceSeries,
        EINVOICE_SERIES_CHECK_JOB_CODE,
      } = await import('../services/payment/matbaoInvoice.service.js');
      await cronJobRunRepository.recordRun(EINVOICE_SERIES_CHECK_JOB_CODE, async () => {
        const summary = await checkEinvoiceSeries();
        console.log(
          `[Scheduler] Einvoice series check: status=${summary.status} cLai=${summary.cLai} `
          + `yearMismatch=${summary.yearMismatch} notFound=${summary.notFound}`
        );
        return summary;
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi kiểm tra dải số hoá đơn Mắt Bão:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  console.log('[Scheduler] Đã khởi tạo Mat Bao series check: 03:13 hàng ngày');

  // ── Async Bounce Mailbox Sync (VERP DSN via IMAP) — every 10 minutes ───────
  cron.schedule('8-59/10 * * * *', async () => {
    if (process.env.NODE_ENV === 'test') return;
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      const bounceMailboxService = (await import('../services/email/bounceMailbox.service.js')).default;
      await cronJobRunRepository.recordRun('bounce_mailbox_sync', async () => {
        const stats = await bounceMailboxService.syncBounceMailbox();
        if (stats.bouncedCount > 0) {
          console.log(
            `[Scheduler][BounceMailbox] Đã xử lý ${stats.processedCount} thư: ${stats.hardBouncedCount} hard bounce, `
            + `${stats.softBouncedCount} soft bounce, ${stats.skippedCount} skipped`
          );
        }
        return stats;
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi đồng bộ hộp thư bounce IMAP:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  console.log('[Scheduler] Đã khởi tạo Async Bounce Mailbox sync: mỗi 10 phút');

  // ── Affiliate Revenue Sweep — hourly ───────────────────────────────────────
  cron.schedule('0 * * * *', async () => {
    if (process.env.NODE_ENV === 'test') return;
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      const {
        sweepAffiliateRevenue,
        AFFILIATE_REVENUE_SWEEP_JOB_CODE,
      } = await import('../services/affiliate/affiliateRevenueSweep.service.js');
      await cronJobRunRepository.recordRun(AFFILIATE_REVENUE_SWEEP_JOB_CODE, async () => {
        const summary = await sweepAffiliateRevenue();
        if (summary.inserted > 0) {
          console.log(`[Scheduler] Affiliate revenue sweep: inserted=${summary.inserted}`);
        }
        return summary;
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi quét doanh thu affiliate:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  console.log('[Scheduler] Đã khởi tạo Affiliate revenue sweep: mỗi giờ');

  // ── Affiliate Month Closing — 03:00 on the 2nd of each month ──────────────
  cron.schedule('0 3 2 * *', async () => {
    if (process.env.NODE_ENV === 'test') return;
    try {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      const { sweepAffiliateRevenue } = await import('../services/affiliate/affiliateRevenueSweep.service.js');
      const {
        closeAffiliateMonthsCatchup,
        AFFILIATE_MONTH_CLOSING_JOB_CODE,
      } = await import('../services/affiliate/affiliateMonthClosing.service.js');

      await cronJobRunRepository.recordRun(AFFILIATE_MONTH_CLOSING_JOB_CODE, async () => {
        // Việc 6.3 — quét doanh thu ngay trước khi đóng sổ: sweep giờ chạy độc lập mỗi giờ, nhưng
        // đơn thành công ngay SÁT thời điểm đóng sổ (03:00 ngày 2) có thể chưa được sweep giờ gần
        // nhất nhặt tới. sweepAffiliateRevenue tự idempotent (ON CONFLICT DO NOTHING), gọi thêm
        // lần nữa ở đây vô hại. Lỗi ở bước này không được chặn việc đóng sổ.
        try {
          await sweepAffiliateRevenue();
        } catch (sweepErr) {
          console.error('[Scheduler] Sweep doanh thu affiliate trước khi đóng sổ lỗi (vẫn tiếp tục đóng sổ):', sweepErr.message);
        }

        // PR-4 (đợt rà soát 26/09), Việc 6.1 — không chỉ đóng tháng liền trước: chạy lại cho vài
        // tháng cũ để hoa hồng "treo" (khách bổ sung SĐT muộn) được cấp bù đúng bậc mới. Xem chú
        // thích closeAffiliateMonthsCatchup.
        const summary = await closeAffiliateMonthsCatchup();
        if (summary.insertedPeriods > 0 || summary.adjustedPeriods > 0 || summary.decreasedGrossPeriods > 0) {
          console.log(
            `[Scheduler] Affiliate month closing (tháng ${summary.monthKeys.join(', ')}): inserted=${summary.insertedPeriods}, `
            + `adjusted=${summary.adjustedPeriods}, decreased=${summary.decreasedGrossPeriods}, commission=${summary.totalCommission}, delta=${summary.totalAdjustment}`
          );
        }
        if (summary.erroredReferrers > 0) {
          console.error(`[Scheduler] Affiliate month closing: ${summary.erroredReferrers} referrer lỗi (xem log AffiliateClosing phía trên)`);
        }
        return summary;
      });
    } catch (error) {
      console.error('[Scheduler] Lỗi đóng sổ hoa hồng affiliate:', error.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  console.log('[Scheduler] Đã khởi tạo Affiliate month closing: 03:00 ngày 2 hàng tháng');

  // ── Facebook Page Access Token Auto-Refresh — 03:00 hàng ngày ─────────────
  // Meta tokens expire ~60 days. Refresh daily to ensure tokens stay valid.
  // Runs at 03:00 to avoid peak hours.
  const facebookTokenRefreshEnabled = String(process.env.FACEBOOK_TOKEN_REFRESH_ENABLED ?? 'true').toLowerCase() !== 'false';
  if (facebookTokenRefreshEnabled) {
    const refreshFacebookTokens = async () => {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      try {
        await cronJobRunRepository.recordRun('facebook_token_refresh', async () => {
          const { refreshExpiringTokens } = await import('../services/chatbot/facebookTokenRefresh.service.js');
          const result = await refreshExpiringTokens({ expiryWarningDays: 7 });
          if (result.refreshed > 0 || result.failed > 0) {
            console.log(
              `[Scheduler][Facebook] Token refresh: total=${result.total} ` +
              `refreshed=${result.refreshed} failed=${result.failed} skipped=${result.skipped}`
            );
          }
          return {
            total: result.total,
            refreshed: result.refreshed,
            failed: result.failed,
            synced: result.refreshed,
          };
        });
      } catch (error) {
        console.error('[Scheduler] Lỗi refresh Facebook tokens:', error.message);
      }
    };

    // Run at 03:00 every day (after midnight backup jobs)
    cron.schedule('0 3 * * *', async () => {
      await refreshFacebookTokens();
    }, { timezone: HANOI_TIME_ZONE });

    console.log('[Scheduler] Đã khởi tạo Facebook token refresh: 03:00 hàng ngày');
  } else {
    console.log('[Scheduler] Facebook token refresh TẮT (FACEBOOK_TOKEN_REFRESH_ENABLED=false)');
  }

  // ── Zalo OA Token Auto-Refresh — mỗi 4 giờ (Zalo access token hết hạn sau 25 giờ) ──
  const zaloOaTokenRefreshEnabled = String(process.env.ZALO_OA_TOKEN_REFRESH_ENABLED ?? 'true').toLowerCase() !== 'false';
  if (zaloOaTokenRefreshEnabled) {
    const refreshZaloOaTokens = async () => {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      try {
        await cronJobRunRepository.recordRun('zalo_oa_token_refresh', async () => {
          const zaloOaTokenRefreshService = (await import('../services/chatbot/zaloOaTokenRefresh.service.js')).default;
          const result = await zaloOaTokenRefreshService.refreshAllExpiringTokens(6);
          if (result.refreshed > 0 || result.failed > 0) {
            console.log(
              `[Scheduler][ZaloOA] Token refresh: checked=${result.checked} ` +
              `refreshed=${result.refreshed} failed=${result.failed}`
            );
          }
          return {
            total: result.checked,
            refreshed: result.refreshed,
            failed: result.failed,
            synced: result.refreshed,
          };
        });
      } catch (error) {
        console.error('[Scheduler] Lỗi refresh Zalo OA tokens:', error.message);
      }
    };

    // Chạy mỗi 4 giờ một lần (phút :20)
    cron.schedule('20 */4 * * *', async () => {
      await refreshZaloOaTokens();
    }, { timezone: HANOI_TIME_ZONE });

    console.log('[Scheduler] Đã khởi tạo Zalo OA token refresh: mỗi 4 giờ (phút :20)');
  }

  // ── TikTok Business Token Auto-Refresh — 02:00 hàng ngày ────────────────
  // Access_token hết hạn sau 24h, refresh_token sau 365d. Cron refresh tất cả
  // account có access_token_expires_at < now() + 2h (buffer). Pattern copy y
  // từ Facebook token refresh ở trên (wrap recordRun + lệch giờ để tránh
  // trùng phút 0 với cron Facebook 03:00).
  // ENV: TIKTOK_TOKEN_REFRESH_ENABLED=true (mặc định), đặt false để tắt.
  // PLAN tiktok-business-messaging-integration.md việc 2.3.
  const tiktokTokenRefreshEnabled = String(
    process.env.TIKTOK_TOKEN_REFRESH_ENABLED ?? 'true'
  ).toLowerCase() !== 'false';
  if (tiktokTokenRefreshEnabled) {
    const refreshTikTokTokens = async () => {
      const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
      try {
        await cronJobRunRepository.recordRun('tiktok_token_refresh', async () => {
          const { refreshExpiringTikTokTokens } = await import(
            '../services/tiktok/tiktokTokenRefresh.service.js'
          );
          const result = await refreshExpiringTikTokTokens({ bufferHours: 2 });
          if (result.refreshed > 0 || result.failed > 0 || result.deactivated > 0) {
            console.log(
              `[Scheduler][TikTok] Token refresh: total=${result.total} `
                + `refreshed=${result.refreshed} failed=${result.failed} `
                + `deactivated=${result.deactivated}`
            );
          }
          return {
            total: result.total,
            refreshed: result.refreshed,
            failed: result.failed,
            deactivated: result.deactivated,
            synced: result.refreshed,
          };
        });
      } catch (error) {
        console.error('[Scheduler] Lỗi refresh TikTok tokens:', error.message);
      }
    };

    // Chạy 02:00 mỗi ngày — lệch giờ với Facebook 03:00 để tránh trùng phút 0.
    cron.schedule('0 2 * * *', async () => {
      await refreshTikTokTokens();
    }, { timezone: HANOI_TIME_ZONE });

    console.log('[Scheduler] Đã khởi tạo TikTok token refresh: 02:00 hàng ngày');
  } else {
    console.log('[Scheduler] TikTok token refresh TẮT (TIKTOK_TOKEN_REFRESH_ENABLED=false)');
  }

  // ── TikTok rate limit log cleanup — 03:30 hàng ngày ────────────────
  // Xoá log cũ > 7 ngày trong bảng tiktok_outbound_log để tránh phình DB.
  // Bảng này chỉ phục vụ rate limit + audit — không cần giữ lâu.
  // (PLAN_TIKTOK_BUSINESS_MESSAGING_INTEGRATION việc 6)
  const cleanupTikTokLogs = async () => {
    const cronJobRunRepository = await import('../repositories/admin/cronJobRun.repository.js');
    await cronJobRunRepository.recordRun('tiktok_outbound_log_cleanup', async () => {
      const { default: tiktokRateLimitService } = await import(
        '../services/chatbot/tiktokRateLimit.service.js'
      );
      const result = await tiktokRateLimitService.cleanupOldLogs();
      if (result.deleted > 0) {
        console.log(`[Scheduler][TikTok] Cleanup outbound log: deleted=${result.deleted}`);
      }
      return { deleted: result.deleted };
    });
  };

  cron.schedule('30 3 * * *', async () => {
    try {
      await cleanupTikTokLogs();
    } catch (err) {
      // recordRun đã nuốt lỗi nội bộ; nếu vẫn thoát ra ngoài thì chỉ log, không để crash scheduler.
      console.error('[Scheduler] Lỗi cleanup TikTok outbound log:', err.message);
    }
  }, { timezone: HANOI_TIME_ZONE });

  console.log('[Scheduler] Đã khởi tạo TikTok outbound log cleanup: 03:30 hàng ngày');
};
