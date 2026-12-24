import db from '../../config/database.js';
import campaignRunRepository from '../../repositories/campaign/campaignRun.repository.js';
import campaignScheduleRepository from '../../repositories/campaign/campaignSchedule.repository.js';
import recipientLedgerRepository from '../../repositories/campaign/recipientLedger.repository.js';
import campaignFlowService from './campaignFlow.service.js';
import campaignNodeReferences from './campaignNodeReferences.service.js';
import campaignNodeDataService from './campaignNodeData.service.js';
import campaignTagStepService from './campaignTagStep.service.js';
import campaignEmailSenderService from './campaignEmailSender.service.js';
import campaignExecutionLogService from './campaignExecutionLog.service.js';
import campaignChannelRegistry from './campaignChannelRegistry.service.js';
import campaignChannelRunner, { createCampaignChannelQuotaGate } from './campaignChannelRunner.service.js';
import campaignShutdownGate from './campaignShutdownGate.js';
import campaignZaloSenderService from './campaignZaloSender.service.js';
import zaloCampaignRecipientService from './zaloCampaignRecipient.service.js';
import { getSharedZaloRateLimiter } from './zaloOutboundRateLimiterSingleton.js';
import { reconcileUncertainZaloGroupSend } from './zaloGroupUncertainReconcile.service.js';
import {
  isZaloAccountStrangerBanError,
  isZaloGroupUnreachableError,
  isZaloSenderBlockedError,
  isZaloUnreachableRecipientError,
} from '../../utils/zaloPhoneCampaign.util.js';
import { normalizeVietnamesePhone } from '../../utils/vietnamesePhone.util.js';
import { isPhoneHeader } from '../../utils/columnHeaderMatch.util.js';
import { applyIdSelection, isSelectionFiltered, resolveSelectionMode } from '../../utils/selectionMode.util.js';
import { formatUtcAndVietnamForLog } from '../../utils/vnTimeFormat.util.js';
import { executeWithTimeoutRetry, isNetworkTimeoutError } from '../../utils/zaloTimeoutRetry.util.js';
import { classifyZaloSendError, mapZaloErrorCategoryToLedgerReason } from '../../utils/zaloSendErrorClassifier.util.js';
import {
  isZaloPartialDeliveryResult,
  mapZaloPartialDelivery,
  buildZaloPartialCampaignOutcome,
  resolveZaloContinuousSendFailureProgress,
  shouldAdvanceZaloContinuousLedger,
  shouldAdvanceZaloOneShotLedger,
} from '../../utils/zaloDispatchDelivery.util.js';
import {
  buildZaloPersonalProgressMessage as formatZaloPersonalProgressMessage,
  buildZaloProgressForLog as formatZaloProgressForLog,
  resolveZaloProgressCounters,
} from '../../utils/zaloProgressCounters.util.js';
import {
  evaluateZaloSilentDropGuard,
  ZALO_SILENT_DROP_GUARD_DEFER_REASON,
} from '../../utils/zaloSilentDropGuard.util.js';
import { ZALO_SILENT_DROP_CATEGORY } from '../../utils/zaloDispatchDelivery.util.js';
import { isAdminRole } from '../../utils/roleScope.util.js';
import { enforceCampaignSlotOnActivationTx } from '../../utils/userResourceLimit.util.js';
import { resourceIsLocked } from '../../utils/topupLockGate.util.js';
import { checkSendQuota } from '../../utils/userSendLimit.util.js';
import { EFFECTIVE_PLAN_ID_SQL, resolveBillingUserId } from '../../utils/billingCycle.util.js';
import { maybeDebitWalletForSend } from '../payment/topupWallet.service.js';
import emailSettingsRepository from '../../repositories/email/emailSettings.repository.js';
import zaloMessageRepository from '../../repositories/campaign/zaloMessage.repository.js';
import campaignCrudRepository from '../../repositories/campaign/campaignCrud.repository.js';
import customerMutationRepository from '../../repositories/customer/customerMutation.repository.js';
import customerZaloTrackingRepository from '../../repositories/customer/customerZaloTracking.repository.js';
import zaloTemplateRepository from '../../repositories/zalo/zaloTemplate.repository.js';
import zaloSettingRepository from '../../repositories/zalo/zaloSetting.repository.js';
import { measureJsonUtf8Bytes } from '../../utils/dataColumnSelection.util.js';
import {
  QUOTA_DEFER_CLEAR_KEYS,
  notifyCampaignQuotaPaused,
  notifyCampaignQuotaStopped,
  notifyCampaignRunFailed,
} from '../../utils/campaignQuotaPauseNotify.util.js';
import {
  shouldNotifyRunCompleted,
  notifyCampaignRunCompleted,
} from '../../utils/campaignRunCompletedNotify.util.js';
import {
  isPhoneLookupCooldownReason,
  isStrangerBanReason,
  STRANGER_BAN_DEFER_REASON,
  recordPhoneLookupDeferDay,
  notifyCampaignSendingSlow,
} from '../../utils/campaignSlowSendNotify.util.js';
import { validateCampaignPreflight } from './campaignPreflight.service.js';
import {
  assertRunZaloAccountsAssigned,
  collectEffectiveZaloAccountIds,
  resolveRunTriggerUserId,
} from './campaignZaloAccess.service.js';
import { createRunChannelAccessGuard } from './campaignChannelAccess.service.js';
import {
  deriveVariablesForText,
  renderTemplateText,
  neutralizeUnresolvedTemplateVariables,
} from '../../utils/templateVariableAutoMap.util.js';
import { findStaleCampaignRunReservations } from '../../repositories/sendQuota.repository.js';
import { checkAccountDailyLimit } from '../quota/accountDailyLimit.service.js';
import { shouldReplaceRecipientProgressCache } from './recipientProgressCache.util.js';
import { buildContinuousDataNodeItemKey } from '../../utils/campaignContinuousDedupKey.util.js';

export const EMAIL_API_DELAY_MIN_MS = 50;
export const EMAIL_API_DELAY_MAX_MS = 250;
export const ZALO_API_DELAY_MIN_MS = 25;
export const ZALO_API_DELAY_MAX_MS = 125;
export const ZALO_GROUP_TEMPLATE_DELAY_MIN_MS = 250;

export const CAMPAIGN_EMAIL_SKIP_LABELS = {
  unsubscribed: 'Đã hủy đăng ký nhận email',
  hard_bounced: 'Địa chỉ email bị hard bounce',
  consent_withdrawn: 'Khách từ chối hoặc đã rút lại đồng ý nhận tin',
};
export const ZALO_GROUP_TEMPLATE_DELAY_MAX_MS = 1250;

/** Khoá xoá khỏi run_metadata khi lượt Zalo hết hoãn và chạy tiếp (mốc hoãn cũ + mốc chạy tiếp thật). */
export const ZALO_DEFER_CLEAR_KEYS = [
  'zaloOutboundDeferredUntil',
  'zaloDeferredReason',
  'zaloDeferredAt',
  'zaloOutboundResumeEffectiveAt',
];

class CampaignRunService {
  constructor() {
    const parsePositiveInt = (value, defaultValue) => {
      const parsed = Number.parseInt(value, 10);
      if (!Number.isFinite(parsed) || parsed <= 0) return defaultValue;
      return parsed;
    };
    const parseEnvBoolean = (value, defaultValue) => {
      const normalized = String(value ?? '').trim().toLowerCase();
      if (!normalized) return defaultValue;
      if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
      if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
      return defaultValue;
    };

    // Giữ danh sách run đang thực thi trong RAM để tránh chạy trùng cùng một runId.
    this.activeRunIds = new Set();
    // Hàng đợi cho các run chờ slot trống (chỉ áp dụng cho one-shot và setup phase).
    this.pendingRunQueue = [];
    // Giới hạn số campaign one-shot chạy đồng thời (cấu hình qua env MAX_CONCURRENT_CAMPAIGNS).
    this.MAX_CONCURRENT_CAMPAIGNS = Number.parseInt(process.env.MAX_CONCURRENT_CAMPAIGNS, 10) || 3;

    // --- Pool riêng cho continuous campaigns ---
    // Tất cả continuous runs đang hoạt động (cả sleeping lẫn processing).
    this.continuousRunIds = new Set();
    // Số worker slot khả dụng cho continuous campaigns đang trong phase xử lý (không sleep).
    this.MAX_CONTINUOUS_WORKERS = Number.parseInt(process.env.MAX_CONTINUOUS_WORKERS, 10) || 10;
    this.continuousAvailableWorkers = this.MAX_CONTINUOUS_WORKERS;
    // Hàng đợi các resolve() đang chờ worker slot.
    this.continuousWorkerQueue = [];
    // Tập runKey đang giữ worker slot (để cleanup an toàn ở finally).
    this.continuousWorkerHolders = new Set();

    // Giới hạn batch gửi trong chế độ continuous để tăng throughput nhưng vẫn tránh quá tải Redis/API.
    this.CONTINUOUS_EMAIL_BATCH_SIZE = parsePositiveInt(
      process.env.CONTINUOUS_EMAIL_BATCH_SIZE,
      12
    );
    this.CONTINUOUS_ZALO_PERSONAL_BATCH_SIZE = parsePositiveInt(
      process.env.CONTINUOUS_ZALO_PERSONAL_BATCH_SIZE,
      1
    );
    this.CONTINUOUS_ZALO_FRIEND_BATCH_SIZE = parsePositiveInt(
      process.env.CONTINUOUS_ZALO_FRIEND_BATCH_SIZE,
      8
    );
    this.CONTINUOUS_ZALO_GROUP_BATCH_SIZE = parsePositiveInt(
      process.env.CONTINUOUS_ZALO_GROUP_BATCH_SIZE,
      6
    );
    // Với continuous + BullMQ, mặc định tắt random delay để worker queue chủ động điều tiết tốc độ.
    this.CONTINUOUS_RANDOM_DELAY_ENABLED = parseEnvBoolean(
      process.env.CONTINUOUS_RANDOM_DELAY_ENABLED,
      false
    );

    // One-shot/non-continuous: nếu thời gian chờ giữa các step quá dài thì nhả slot để không block queue.
    this.NON_CONTINUOUS_YIELD_SLOT_MIN_WAIT_MS = parsePositiveInt(
      process.env.NON_CONTINUOUS_YIELD_SLOT_MIN_WAIT_MS,
      30 * 60 * 1000
    );
    // Continuous: sau N lần gửi Zalo thất bại liên tiếp cho cùng recipient → chốt ledger (không thử lại vô hạn). 0 = không giới hạn.
    {
      const rawMax = Number.parseInt(process.env.CONTINUOUS_ZALO_MAX_SEND_FAILURES, 10);
      this.CONTINUOUS_ZALO_MAX_SEND_FAILURES = Number.isFinite(rawMax) && rawMax >= 0 ? rawMax : 5;
    }
    // One-shot: trần thử lại khi gửi Zalo thất bại + khoảng giãn cách giữa 2 lần thử (ms)
    {
      const rawMax = Number.parseInt(process.env.ZALO_ONESHOT_MAX_SEND_FAILURES, 10);
      this.ZALO_ONESHOT_MAX_SEND_FAILURES = Number.isFinite(rawMax) && rawMax >= 0 ? rawMax : 3;

      const rawDelay = Number.parseInt(process.env.ZALO_ONESHOT_RETRY_DELAY_MS, 10);
      this.ZALO_ONESHOT_RETRY_DELAY_MS = Number.isFinite(rawDelay) && rawDelay >= 0 ? rawDelay : 6 * 60 * 60 * 1000;
    }
    // PR-2 (đợt rà soát 26/09), Việc 3 — continuous email trước đây KHÔNG có trần: lỗi ném ra từ
    // sendEmailWithLogging() (SMTP/network lỗi không phân loại được thành bounce/config/quota) bị
    // thử lại MỖI chu kỳ continuous vô hạn, cộng failedSends mỗi lần (bằng chứng run 377:
    // failedSends=7.907 trong khi email_messages chỉ có 18 dòng failed thật). Cùng khuôn
    // CONTINUOUS_ZALO_MAX_SEND_FAILURES: 0 = không giới hạn.
    {
      const rawMax = Number.parseInt(process.env.CONTINUOUS_EMAIL_MAX_SEND_FAILURES, 10);
      this.CONTINUOUS_EMAIL_MAX_SEND_FAILURES = Number.isFinite(rawMax) && rawMax >= 0 ? rawMax : 5;
    }
    // PR-6b (PLAN_ON_DINH_GUI_CHIEN_DICH_2026-09-26) — cầu dao SMTP: N kết quả smtp_transient_retry_scheduled
    // LIÊN TIẾP (reset khi có kết quả khác) trong một lần chạy node email → nhả slot chờ, không gõ cửa cả
    // danh sách khi SMTP đang sập (mỗi người vẫn phải chờ hết greeting timeout mới biết là lỗi).
    {
      const rawThreshold = Number.parseInt(process.env.EMAIL_TRANSIENT_BURST_THRESHOLD, 10);
      this.EMAIL_TRANSIENT_BURST_THRESHOLD = Number.isFinite(rawThreshold) && rawThreshold > 0 ? rawThreshold : 10;

      const rawPauseMs = Number.parseInt(process.env.EMAIL_TRANSIENT_BURST_PAUSE_MS, 10);
      this.EMAIL_TRANSIENT_BURST_PAUSE_MS = Number.isFinite(rawPauseMs) && rawPauseMs >= 0 ? rawPauseMs : 15 * 60 * 1000;
    }
    // PR-7b (PLAN_ON_DINH_GUI_CHIEN_DICH_2026-09-26) — cửa sổ chống trùng liên-run: nếu cùng
    // campaign + kênh + người nhận + bước đã có dòng sent ở RUN KHÁC trong N giờ gần nhất thì bỏ
    // qua gửi lại (vụ chiến dịch 396: lưu flow giữa 2 lượt đổi id_node, run sau gửi lại bước 1 cho
    // 17 người). 0 = tắt cửa sổ liên-run (chỉ còn dedupe cùng-run như cũ).
    {
      const rawHours = Number.parseInt(process.env.CAMPAIGN_CROSS_RUN_DEDUPE_HOURS, 10);
      this.CAMPAIGN_CROSS_RUN_DEDUPE_HOURS = Number.isFinite(rawHours) && rawHours >= 0 ? rawHours : 24;
    }

    // --- Zalo rate-limit state & policy (shared env builder with diagnostic runner) ---
    // PR-2 Việc 5 — instance dùng CHUNG với zaloSettings.controller.js (gửi nhanh), không phải
    // instance riêng của tiến trình chiến dịch nữa (xem zaloOutboundRateLimiterSingleton.js).
    this.zaloRateLimiter = getSharedZaloRateLimiter();

    // PR-4 (tách tầng kênh gửi) — quotaGate THẬT cho node kênh 'adapter' (thay bản throw
    // CHANNEL_QUOTA_NOT_WIRED của PR-3). Property (không phải hằng số) để test override bằng bản
    // no-op, cùng khuôn `this.zaloRateLimiter.XXX` ở các spec khác.
    this.channelQuotaGate = createCampaignChannelQuotaGate();

    // RunId đã gửi email quota-pause trong process hiện tại (để clear cờ sau resume/gửi lại).
    this._quotaPauseNotifiedRunIds = new Set();
  }
  
  async runWithZaloAccountMutex(accountId, task) {
    return this.zaloRateLimiter.runWithZaloAccountMutex(accountId, task);
  }

  /**
   * Đọc trạng thái outbound live của account trong process campaign worker hiện tại.
   * Read-only: không gọi mark/enforce/reset state.
   *
   * @param {object} input
   * @param {string|number} input.accountId
   * @param {'zalo_personal'|'zalo_group'|'zalo_friend_request'} input.channel
   * @param {number|string|null} [input.userId]
   * @param {string|null} [input.roleCode]
   * @returns {Promise<object>}
   */
  async getOutboundAccountStatus({
    accountId,
    channel = 'zalo_personal',
    userId = null,
    roleCode = null,
  } = {}) {
    const safeChannel = String(channel || 'zalo_personal').trim() || 'zalo_personal';
    const account = await campaignZaloSenderService.getCampaignZaloAccount({
      userId,
      accountId,
      roleCode,
    });
    const nowMs = Date.now();
    const policy = this.zaloRateLimiter.resolveOutboundPolicy(safeChannel, account);
    const quota = this.zaloRateLimiter.getOutboundQuotaStatus(account.id, safeChannel, account);
    const phoneLookupCooldownUntilMs = safeChannel === 'zalo_personal'
      ? this.zaloRateLimiter.getPhoneLookupCooldownUntil(account.id)
      : 0;
    const quietUntilMs = this.zaloRateLimiter.computeNextAllowedSendAtByQuietHours(nowMs);
    return {
      accountId: account.id,
      accountName: account.displayName,
      channel: safeChannel,
      generatedAt: new Date(nowMs).toISOString(),
      policy,
      quota,
      phoneLookupCooldown: {
        untilMs: phoneLookupCooldownUntilMs > nowMs ? phoneLookupCooldownUntilMs : null,
        remainingMs: phoneLookupCooldownUntilMs > nowMs ? phoneLookupCooldownUntilMs - nowMs : 0,
      },
      quietHours: {
        inQuietHours: Boolean(quietUntilMs),
        untilMs: quietUntilMs || null,
        remainingMs: quietUntilMs ? Math.max(0, quietUntilMs - nowMs) : 0,
        start: this.zaloRateLimiter.ZALO_OUTBOUND_QUIET_HOURS_START_SAFE,
        end: this.zaloRateLimiter.ZALO_OUTBOUND_QUIET_HOURS_END_SAFE,
      },
    };
  }

  /**
   * PLAN_ON_DINH_GUI_CHIEN_DICH_2026-09-26 PR-9 Việc 1 — duyệt `ids` theo thứ tự, bỏ qua id đang
   * bị khoá top-up (`resourceIsLocked`, cùng điều kiện `campaignPreflight.service.js` đã kiểm),
   * thử `getCampaignZaloAccount` cho từng id, trả về tài khoản ĐẦU TIÊN dùng được.
   *
   * Trước PR-9: `select_zalo_account` (pool) và `send_zalo_personal`/`send_zalo_friend_request`
   * (nhiều tài khoản, khi chưa có `selectedZaloAccount` từ node trước) đều cứng lấy phần tử ĐẦU
   * TIÊN rồi gọi thẳng `getCampaignZaloAccount` không try — tài khoản đầu chết làm cả node "chết"
   * dù tài khoản khác trong danh sách vẫn dùng được. Đo prod 28/09: chưa gây hại (0 node thật bật
   * ≥2 tài khoản), sửa để tính năng pool không gãy khi khách dùng ≥2 tài khoản.
   *
   * Không đụng tới `pickMultiZaloPersonalAccount` (closure trong node `send_zalo_personal` nhiều
   * tài khoản, ~dòng 5120) — đó là cơ chế xoay vòng tài khoản theo TỪNG người nhận lúc gửi thật,
   * đã tự xử lý tốt. Hàm này chỉ sửa bước giải tài khoản ĐẠI DIỆN lúc vào node, bước gác trước cả
   * `pickMultiZaloPersonalAccount` — tài khoản đầu chết ở đây là chặn đứng node trước khi cơ chế
   * xoay vòng kia có cơ hội chạy.
   *
   * Không id nào dùng được → ném lỗi của id ĐẦU TIÊN (giữ nguyên thông điệp báo lỗi hôm nay).
   *
   * @param {object} params
   * @param {Array<string|number>} params.ids danh sách id theo đúng thứ tự ưu tiên
   * @param {number|string} params.userId
   * @param {string} params.roleCode
   * @param {number[]|null} [params.accessibleAccountIds] tài khoản người chạy được giao (xem getCampaignZaloAccount); id ngoài
   *   danh sách bị chặn như id không dùng được, và nếu KHÔNG id nào qua thì ném lỗi của id đầu tiên (lỗi 403 chưa giao, không
   *   phải "chưa sẵn sàng")
   * @returns {Promise<{account: object, id: string}>} tài khoản dùng được đầu tiên + id đã chọn
   */
  async pickFirstUsableZaloAccount({ ids, userId, roleCode, accessibleAccountIds }) {
    const candidateIds = (Array.isArray(ids) ? ids : [])
      .map((id) => String(id || '').trim())
      .filter(Boolean);
    if (candidateIds.length === 0) {
      throw new Error('Chưa chọn tài khoản Zalo gửi');
    }

    let firstError = null;
    for (const candidateId of candidateIds) {
      // eslint-disable-next-line no-await-in-loop
      const locked = await resourceIsLocked('zalo_accounts', candidateId);
      if (locked) {
        if (!firstError) firstError = new Error('Tài khoản Zalo đã chọn chưa ở trạng thái sẵn sàng');
        continue;
      }
      try {
        // eslint-disable-next-line no-await-in-loop
        const account = await campaignZaloSenderService.getCampaignZaloAccount({
          userId,
          accountId: candidateId,
          roleCode,
          accessibleAccountIds,
        });
        return { account, id: candidateId };
      } catch (err) {
        if (!firstError) firstError = err;
      }
    }
    throw firstError;
  }

  /**
   * Nếu run còn mốc defer trong tương lai → thoát sớm để không chiếm slot (scheduler sẽ gọi lại sau).
   * Nếu mốc đã quá hạn hoặc dữ liệu sai → xóa các khóa defer khỏi metadata rồi chạy bình thường.
   *
   * Luồng hoạt động:
   * 1. Đọc `run_metadata` của run đang `running`.
   * 2. Không có mốc defer → false (không thoát).
   * 3. Parse ISO; nếu còn trong tương lai → true (caller return sớm, finally nhả slot).
   * 4. Nếu đã đến hạn hoặc parse lỗi → xóa khóa defer và false.
   *
   * @param {number} runId id lượt chạy
   * @returns {Promise<boolean>} true nếu nên thoát sớm khỏi `_doExecuteCampaign`
   */
  async _exitIfRunDeferredUntilFuture(runId, resumeContext = {}) {
    const meta = (await campaignRunRepository.getRunMetadata(runId)) || {};
    const deferredConfigs = [
      {
        untilKey: 'zaloOutboundDeferredUntil',
        reasonKey: 'zaloDeferredReason',
        atKey: 'zaloDeferredAt',
        label: 'zalo',
        // 3 khoá cũ + mốc chạy tiếp THẬT (gộp giờ yên lặng) — nếu không dọn, dòng trạng thái hiển thị mốc của lần hoãn trước.
        // `phoneLookupDeferVnDays` / `sendingSlowNotifiedAt` CỐ Ý không nằm đây: phải sống qua các lượt resume.
        clearKeys: ZALO_DEFER_CLEAR_KEYS,
      },
      {
        untilKey: 'nonContinuousDeferredUntil',
        reasonKey: 'nonContinuousDeferredReason',
        atKey: 'nonContinuousDeferredAt',
        label: 'non_continuous',
        clearKeys: null,
      },
      {
        untilKey: 'quotaDeferredUntil',
        reasonKey: 'quotaDeferredReason',
        atKey: 'quotaDeferredAt',
        label: 'plan_quota',
        clearKeys: QUOTA_DEFER_CLEAR_KEYS,
      },
      {
        untilKey: 'channelDeferredUntil',
        reasonKey: 'channelDeferredReason',
        atKey: 'channelDeferredAt',
        label: 'channel',
        clearKeys: null,
      },
    ];
    for (const deferConfig of deferredConfigs) {
      const raw = meta?.[deferConfig.untilKey];
      if (raw === undefined || raw === null || String(raw).trim() === '') {
        continue;
      }
      const untilMs = Date.parse(String(raw));
      const keysToClear = deferConfig.clearKeys
        || [deferConfig.untilKey, deferConfig.reasonKey, deferConfig.atKey];
      if (!Number.isFinite(untilMs)) {
        await campaignRunRepository.clearDeferMetadataKeys(runId, keysToClear);
        if (deferConfig.label === 'plan_quota') {
          this._quotaPauseNotifiedRunIds.delete(Number(runId));
        }
        continue;
      }
      if (untilMs > Date.now()) {
        const deferReason = String(meta?.[deferConfig.reasonKey] || '').trim() || 'unknown';
        const reasonNote = deferReason === 'quiet_hours'
          ? ` — lý do=quiet_hours; ${this._explainZaloQuietHoursPolicyForLog()}`
          : ` — lý do=${deferReason}`;
        console.log(
          `[CampaignRun] run=${runId} vẫn chờ ${deferConfig.untilKey}=${formatUtcAndVietnamForLog(raw)}`
          + `${reasonNote} (${deferConfig.label}) — thoát sớm, không chiếm slot`
        );
        return true;
      }
      await this.recordScheduleDrift({
        runId,
        expectedAt: raw,
        actualAt: new Date(),
        reason: meta?.[deferConfig.reasonKey] || deferConfig.label,
        resumedBy: resumeContext?.resumedBy || 'campaign_run',
        step: null,
      });
      await campaignRunRepository.clearDeferMetadataKeys(runId, keysToClear);
      if (deferConfig.label === 'plan_quota') {
        this._quotaPauseNotifiedRunIds.delete(Number(runId));
      }
    }
    return false;
  }

  /**
   * Fire-and-forget email khi hoãn vì plan quota (không chặn worker).
   *
   * @param {{ runId: number, campaignId: number, reason: string, resetAt: Date|string }} input
   * @returns {void}
   */
  _notifyQuotaPausedFireAndForget(input) {
    notifyCampaignQuotaPaused(input)
      .then((result) => {
        // Theo dõi mọi đợt plan_quota (kể cả đã claim cờ / thiếu email) để clear khi resume.
        if (result?.skipped && result?.reason === 'not_plan_quota') return;
        this._quotaPauseNotifiedRunIds.add(Number(input.runId));
      })
      .catch((err) => {
        console.warn(
          `[CampaignQuotaNotify] paused email failed run=${input?.runId}:`,
          err?.message || err
        );
      });
  }

  /**
   * Fire-and-forget email khi hard-fail vì hết hạn mức / gói hết hạn.
   *
   * @param {{ campaignId: number, reason?: string }} input
   * @returns {void}
   */
  _notifyQuotaStoppedFireAndForget(input) {
    notifyCampaignQuotaStopped(input).catch((err) => {
      console.warn(
        `[CampaignQuotaNotify] stopped email failed campaign=${input?.campaignId}:`,
        err?.message || err
      );
    });
  }

  /**
   * PR-3 — đóng sổ một lượt chạy hỏng (failRun) rồi báo chủ chiến dịch (fire-and-forget, không
   * chặn worker). KHÔNG dùng cho lỗi hết hạn mức gói — nhánh đó đã có
   * _notifyQuotaStoppedFireAndForget riêng (R:350, R:1438, R:3847), đừng đổi.
   *
   * @param {number} runId
   * @param {number} campaignId
   * @param {string} message
   * @param {string} source nguồn gây fail (vd 'smtp_config', 'network_init', 'catch_all', 'zalo_pool_unavailable')
   * @returns {Promise<void>}
   */
  async _failRunAndNotify(runId, campaignId, message, source) {
    await campaignRunRepository.failRun(runId, message);
    notifyCampaignRunFailed({ runId, campaignId, reason: message, source }).catch((err) => {
      console.warn(
        `[CampaignRunFailedNotify] email failed run=${runId} campaign=${campaignId}:`,
        err?.message || err
      );
    });
  }

  /**
   * PR-1c — lưới thứ hai cho kênh Zalo: cổng reservation (campaignZaloSender.service.js) ném
   * PLAN_SEND_LIMIT_EXCEEDED khi reserveSendQuota() từ chối. Hạn mức KHÔNG tự reset được (gói
   * hết hạn / không có gói / kênh bị khoá, error.resetAt rỗng) thì phải dừng hẳn run — cùng khuôn
   * PR-1 (assertSendQuotaOrYield) và PR-1b (email). Hạn mức CÓ mốc reset (ngày/tháng) thì bỏ qua,
   * giữ nguyên hành vi cũ (đếm thất bại rồi tiếp tục) — không phải lỗi, khách vẫn dùng bình thường.
   *
   * @param {Error} error
   * @param {{ runId: number, campaignId: number }} ctx
   * @returns {Promise<void>}
   */
  async _stopRunIfPlanQuotaBlocked(error, { runId, campaignId }) {
    if (error?.code !== 'PLAN_SEND_LIMIT_EXCEEDED') return;
    if (error.resetAt) return;
    const message = error.message || 'Vượt giới hạn gửi của gói dịch vụ.';
    this._notifyQuotaStoppedFireAndForget({ campaignId, reason: message });
    // Đóng sổ TRƯỚC khi ném: nhánh log RUN_STOPPED ở catch tổng chỉ console.log + return, không
    // tự đóng sổ — thiếu bước này run kẹt nguyên 'running' và scheduler resume lại chính nó.
    await campaignRunRepository.failRun(runId, message);
    const err = new Error(message);
    err.code = 'RUN_STOPPED';
    err.quotaBlocked = true;
    err.quotaLimitType = error.limitType;
    throw err;
  }

  /**
   * Xoá cờ/key quota-defer sau khi run tiến triển lại (gửi thành công hậu-resume).
   * Chỉ đụng DB khi process này đã từng notify pause cho runId.
   *
   * @param {number} runId
   * @returns {Promise<void>}
   */
  async _clearQuotaPauseStateAfterProgress(runId) {
    const id = Number(runId);
    if (!Number.isFinite(id) || !this._quotaPauseNotifiedRunIds.has(id)) return;
    try {
      await campaignRunRepository.clearDeferMetadataKeys(runId, QUOTA_DEFER_CLEAR_KEYS);
    } catch (err) {
      console.warn(
        `[CampaignQuotaNotify] clear quota pause meta failed run=${runId}:`,
        err?.message || err
      );
      return;
    }
    this._quotaPauseNotifiedRunIds.delete(id);
  }

  /**
   * Ghi mốc lệch lịch gần nhất vào run_metadata và log chuẩn hóa để theo dõi drift scheduler.
   *
   * @param {object} input
   * @param {number} input.runId
   * @param {string|Date|number} input.expectedAt
   * @param {string|Date|number} [input.actualAt]
   * @param {string} [input.reason]
   * @param {string} [input.resumedBy]
   * @param {number|string|null} [input.step]
   * @returns {Promise<void>}
   */
  async recordScheduleDrift({
    runId,
    expectedAt,
    actualAt = new Date(),
    reason = 'schedule',
    resumedBy = 'campaign_run',
    step = null,
  }) {
    const expectedMs = Date.parse(String(expectedAt || ''));
    const actualDate = actualAt instanceof Date ? actualAt : new Date(actualAt);
    const actualMs = actualDate.getTime();
    if (!Number.isFinite(expectedMs) || !Number.isFinite(actualMs)) return;

    const driftMs = Math.max(0, actualMs - expectedMs);
    const expectedIso = new Date(expectedMs).toISOString();
    const actualIso = actualDate.toISOString();
    const patch = {
      lastResumeExpectedAt: expectedIso,
      lastResumeActualAt: actualIso,
      lastResumeDriftMs: driftMs,
      lastResumeReason: String(reason || 'schedule'),
      lastResumeResumedBy: String(resumedBy || 'campaign_run'),
      ...(step !== null && step !== undefined ? { lastResumeStep: Number.parseInt(step, 10) || 0 } : {}),
    };

    await campaignRunRepository.patchRunMetadata(runId, patch);
    console.log(
      `[CampaignRun][Drift] run=${runId} step=${step ?? '-'} expected=${expectedIso} `
      + `actual=${actualIso} drift_ms=${driftMs} resumed_by=${patch.lastResumeResumedBy} reason=${patch.lastResumeReason}`
    );
  }

  /**
   * Giải thích khung giờ yên lặng Zalo cho log vận hành: wall-clock Việt Nam (cố định +7 trong code), không theo UTC máy chủ.
   *
   * @returns {string}
   */
  _explainZaloQuietHoursPolicyForLog() {
    return this.zaloRateLimiter.explainQuietHoursPolicyForLog();
  }

  /**
   * Lưu mốc defer vào `run_metadata` và ném tín hiệu điều phối để nhả slot hiện tại.
   *
   * Luồng hoạt động:
   * 1. Ghi mốc resume + reason + thời điểm defer vào DB.
   * 2. Ném `RUN_YIELD_SLOT` để caller kết thúc sớm, `finally` sẽ giải phóng slot.
   *
   * @param {object} input
   * @param {number} input.runId
   * @param {number} input.campaignId
   * @param {number} input.waitMs thời gian chờ còn lại (ms)
   * @param {string} input.reason mã ngữ cảnh
   * @param {string} input.untilKey khóa metadata lưu mốc resume
   * @param {string} input.reasonKey khóa metadata lưu reason
   * @param {string} input.atKey khóa metadata lưu thời điểm defer
   * @param {string} input.label nhãn phục vụ log
   * @param {object} [input.extra] metadata bổ sung (ví dụ account id, account name)
   * @param {((resumeAtMs: number) => object)|null} [input.deriveExtra] tính thêm khoá metadata từ CHÍNH mốc resume vừa dùng cho `untilKey`
   *   (để khoá phái sinh không lệch vài ms so với `untilKey`)
   * @returns {Promise<never>}
   */
  async persistRunDeferYieldSlot({
    runId,
    campaignId,
    waitMs,
    reason,
    untilKey,
    reasonKey,
    atKey,
    label,
    extra = {},
    deriveExtra = null,
  }) {
    const w = Math.max(0, Number.parseInt(waitMs, 10) || 0);
    const resumeAt = new Date(Date.now() + w);
    const resumeLabel = formatUtcAndVietnamForLog(resumeAt);
    const patch = {
      [untilKey]: resumeAt.toISOString(),
      [reasonKey]: String(reason || 'wait'),
      [atKey]: new Date().toISOString(),
      ...extra,
      ...(typeof deriveExtra === 'function' ? deriveExtra(resumeAt.getTime()) : {}),
    };
    await campaignRunRepository.patchRunMetadata(runId, patch);
    const quietNote = String(reason) === 'quiet_hours' ? ` — ${this._explainZaloQuietHoursPolicyForLog()}` : '';
    const err = new Error(
      `${label} chờ ${Math.round(w / 1000)}s (${String(reason || 'wait')}) — resume ~ ${resumeLabel}${quietNote} — nhả slot, scheduler/resume sẽ chạy tiếp.`
    );
    err.code = 'RUN_YIELD_SLOT';
    err.campaignId = campaignId;
    err.runId = runId;
    throw err;
  }

  /**
   * Lưu mốc resume Zalo vào DB và ném lỗi điều khiển để `finally` nhả slot one-shot / worker continuous.
   *
   * Luồng hoạt động:
   * 1. Merge JSON vào `campaign_runs.run_metadata` (mốc ISO, lý do, thời điểm ghi, thông tin tài khoản nếu có).
   * 2. Ném `RUN_YIELD_SLOT` — catch ở `_doExecuteCampaign` không đánh fail run.
   *
   * @param {object} input
   * @param {number} input.runId
   * @param {number} input.campaignId
   * @param {number} input.waitMs thời gian chờ còn lại (ms)
   * @param {string} input.reason mã ngữ cảnh (log / debug)
   * @param {number|string|null} [input.accountId] id tài khoản Zalo bị chặn
   * @param {string|null} [input.accountName] tên hiển thị của tài khoản
   * @returns {Promise<never>}
   */
  async persistZaloDeferYieldSlot({
    runId,
    campaignId,
    waitMs,
    reason,
    accountId = null,
    accountName = null,
  }) {
    const extra = {};
    if (accountId != null) extra.zaloDeferredAccountId = accountId;
    if (accountName != null) extra.zaloDeferredAccountName = accountName;

    // Khoá tra số (cả 3 reason) → ghi ngày VN vào `phoneLookupDeferVnDays` (sống qua các lượt resume, KHÔNG nằm trong
    // ZALO_DEFER_CLEAR_KEYS). Khoá 2 ngày VN liền kề → báo chủ chiến dịch sau khi patch.
    const reasonStr = String(reason || 'zalo_outbound_wait');
    let notifySlow = false;
    let notifyCause = 'phone_lookup';
    if (isStrangerBanReason(reasonStr)) {
      // PR-4 Việc 4.4 — cả tài khoản bị cấm nhắn người lạ: báo ngay (chống lặp bằng cờ 7 ngày trong util), không cần tích ngày.
      notifySlow = true;
      notifyCause = 'stranger_ban';
    } else if (isPhoneLookupCooldownReason(reasonStr)) {
      try {
        const meta = (await campaignRunRepository.getRunMetadata(runId)) || {};
        const tracked = recordPhoneLookupDeferDay(meta.phoneLookupDeferVnDays, new Date());
        extra.phoneLookupDeferVnDays = tracked.days;
        notifySlow = tracked.shouldNotify;
      } catch (error) {
        // Đếm ngày chỉ phục vụ thông báo — lỗi đọc metadata không được chặn việc hoãn run.
        console.warn(
          `[CampaignRun] run=${runId} không đọc được phoneLookupDeferVnDays: ${error?.message || error}`
        );
      }
    }

    try {
      await this.persistRunDeferYieldSlot({
        runId,
        campaignId,
        waitMs,
        reason: reasonStr,
        untilKey: 'zaloOutboundDeferredUntil',
        reasonKey: 'zaloDeferredReason',
        atKey: 'zaloDeferredAt',
        label: 'Zalo outbound',
        extra,
        // Mốc chạy tiếp THẬT: `zaloOutboundDeferredUntil` (vd 00:00 khi khoá tra số) vẫn là mốc scheduler/SQL đọc, còn nếu mốc
        // rơi vào giờ yên lặng thì lượt chạy sẽ chỉ gửi được khi hết giờ yên lặng (06:00) — dòng trạng thái phải hiện mốc đó.
        deriveExtra: (resumeAtMs) => ({
          zaloOutboundResumeEffectiveAt: new Date(
            this.zaloRateLimiter.computeNextAllowedSendAtByQuietHours(resumeAtMs) || resumeAtMs
          ).toISOString(),
        }),
      });
    } catch (err) {
      // Patch metadata đã xong trước khi ném RUN_YIELD_SLOT → báo sau patch, không await (khuôn persistQuotaDeferYieldSlot).
      if (err?.code === 'RUN_YIELD_SLOT' && notifySlow) {
        this._notifySendingSlowFireAndForget({
          runId,
          campaignId,
          cause: notifyCause,
          accountName: accountId != null ? accountName : null,
        });
      }
      throw err;
    }
  }

  /**
   * Fire-and-forget chuông "chiến dịch gửi chậm bất thường" (không chặn worker, lỗi chỉ log).
   *
   * @param {{ runId: number, campaignId: number, cause: 'phone_lookup'|'stranger_ban', accountName?: string|null }} input
   * @returns {void}
   */
  _notifySendingSlowFireAndForget(input) {
    notifyCampaignSendingSlow(input).catch((err) => {
      console.warn(
        `[CampaignSlowSendNotify] notify failed run=${input?.runId}:`,
        err?.message || err
      );
    });
  }

  /**
   * Lưu mốc resume khi chạm plan send-quota và ném RUN_YIELD_SLOT để nhả slot.
   *
   * @param {object} input
   * @param {number} input.runId
   * @param {number} input.campaignId
   * @param {number} input.waitMs
   * @param {string} [input.reason]
   * @returns {Promise<never>}
   */
  async persistQuotaDeferYieldSlot({ runId, campaignId, waitMs, reason }) {
    const reasonStr = String(reason || 'plan_quota');
    const w = Math.max(0, Number.parseInt(waitMs, 10) || 0);
    const resetAt = new Date(Date.now() + w);
    try {
      await this.persistRunDeferYieldSlot({
        runId,
        campaignId,
        waitMs,
        reason: reasonStr,
        untilKey: 'quotaDeferredUntil',
        reasonKey: 'quotaDeferredReason',
        atKey: 'quotaDeferredAt',
        label: 'Plan quota',
      });
    } catch (err) {
      // Patch metadata đã xong trước khi throw RUN_YIELD_SLOT → notify sau patch, không await.
      if (err?.code === 'RUN_YIELD_SLOT') {
        this._notifyQuotaPausedFireAndForget({
          runId,
          campaignId,
          reason: reasonStr,
          resetAt,
        });
      }
      throw err;
    }
  }

  /**
   * Nhận diện lỗi Zalo khi tra số quá nhiều / vượt quota request — áp cooldown gửi cá nhân theo tài khoản.
   *
   * @param {unknown} error
   * @returns {boolean}
   */
  isZaloPersonalPhoneLookupRateLimitError(error) {
    return this.zaloRateLimiter.isZaloPersonalPhoneLookupRateLimitError(error);
  }

  /**
   * Đặt cooldown gửi Zalo cá nhân cho tài khoản (sau lỗi tra số quá nhiều).
   *
   * @param {string|number} accountId
   * @returns {number} epoch ms mốc hết cooldown
   */
  scheduleZaloPersonalPhoneLookupCooldown(accountId) {
    return this.zaloRateLimiter.scheduleZaloPersonalPhoneLookupCooldown(accountId);
  }

  /**
   * Ghi cooldown tra số xuống `zalo_settings` để sống sót qua deploy (PR-2b) — Map trong
   * zaloRateLimiter chỉ ở bộ nhớ tiến trình, mất khi container bị thay mới.
   *
   * Lỗi ghi DB KHÔNG được ném ra ngoài: Map trong bộ nhớ vẫn đang có tác dụng cho tiến
   * trình hiện tại, mất persistence chỉ ảnh hưởng nếu deploy xảy ra ngay sau đó — còn đỡ
   * hơn làm gãy cả luồng gửi vì một lỗi ghi phụ.
   *
   * @param {string|number} accountId
   * @param {number} untilMs epoch ms mốc hết cooldown
   * @returns {Promise<void>}
   */
  async _persistPhoneLookupCooldown(accountId, untilMs) {
    try {
      await zaloSettingRepository.setPhoneLookupCooldown(accountId, new Date(untilMs));
    } catch (err) {
      console.warn(`[ZaloCooldown] không ghi được cooldown account=${accountId}:`, err?.message || err);
    }
  }

  /**
   * Nạp lại cooldown tra số còn hiệu lực từ DB vào Map trong bộ nhớ — chạy một lần lúc
   * khởi động (initScheduler). Production chỉ chạy đúng MỘT container backend cho campaign
   * (xem CLAUDE.md — "Campaign runtime — single process only"), nên nạp lúc khởi động là đủ,
   * không cần khoá phân tán.
   *
   * @returns {Promise<number>} số cooldown đã nạp
   */
  async hydratePhoneLookupCooldowns() {
    const rows = await zaloSettingRepository.listActivePhoneLookupCooldowns();
    for (const row of rows) {
      const accountId = String(row.id ?? '').trim();
      const untilMs = new Date(row.phone_lookup_cooldown_until).getTime();
      if (!accountId || !Number.isFinite(untilMs)) continue;
      // Math.max giống hệt scheduleZaloPersonalPhoneLookupCooldown — nạp lại từ DB cũng
      // không được rút ngắn một mốc đang có sẵn trong Map (ví dụ nếu hydrate bị gọi lại).
      const prevUntil = Number(this.zaloRateLimiter.zaloPersonalPhoneLookupCooldownUntil.get(accountId)) || 0;
      this.zaloRateLimiter.zaloPersonalPhoneLookupCooldownUntil.set(accountId, Math.max(prevUntil, untilMs));
    }
    return rows.length;
  }

  /**
   * Nạp lại bộ đếm tin/giờ + mốc lần thử gần nhất của bộ giới hạn gửi Zalo từ `zalo_messages` —
   * chạy một lần lúc khởi động (initScheduler), cạnh `hydratePhoneLookupCooldowns`. Map
   * `zaloOutboundRateLimitState` nằm trong RAM nên mất trắng mỗi lần deploy: không nạp lại thì
   * tài khoản vừa gửi đủ hạn mức giờ được gửi tiếp ngay và bỏ qua khoảng giãn cách giữa 2 tin.
   *
   * Mỗi kênh dùng `windowMs` của policy kênh đó. "Lần thử" = mọi dòng có account_id trong cửa sổ
   * (xem `zaloMessageRepository.listRecentOutboundAttemptsByAccount`).
   *
   * @returns {Promise<number>} số cặp (tài khoản, kênh) đã nạp
   */
  async hydrateOutboundRateLimitState() {
    let loaded = 0;
    for (const channel of ['zalo_personal', 'zalo_group', 'zalo_friend_request']) {
      const policy = this.zaloRateLimiter.resolveOutboundPolicy(channel);
      const windowMs = Math.max(1, Number.parseInt(policy.windowMs, 10) || (60 * 60 * 1000));
      const rows = await zaloMessageRepository.listRecentOutboundAttemptsByAccount(channel, windowMs);
      for (const row of rows) {
        const created = this.zaloRateLimiter.hydrateOutboundAttemptState({
          accountId: row.accountId,
          channel,
          attemptCount: row.attemptCount,
          windowStartMs: new Date(row.firstAttemptAt).getTime(),
          lastAttemptAtMs: new Date(row.lastAttemptAt).getTime(),
        });
        if (created) loaded += 1;
      }
    }
    return loaded;
  }

  /**
   * Nhận diện lỗi tài khoản Zalo mất phiên đăng nhập/không sẵn sàng để loại khỏi pool gửi.
   *
   * @param {unknown} error
   * @returns {boolean}
   */
  isZaloAccountUnavailableError(error) {
    const msg = String(error?.message ?? error ?? '').trim().toLowerCase();
    if (!msg) return false;
    return msg.includes('phiên đăng nhập zalo của tài khoản đã chọn không còn hiệu lực')
      || msg.includes('vui lòng đăng nhập lại trong cài đặt zalo')
      || msg.includes('tài khoản zalo đã chọn chưa ở trạng thái sẵn sàng')
      || msg.includes('không tìm thấy tài khoản zalo đã chọn')
      || msg.includes('cookie_text_empty')
      || msg.includes('restore_session_failed');
  }

  /**
   * Sinh chu kỳ quét cho continuous mode theo khoảng ngẫu nhiên cố định.
   *
   * Luồng hoạt động:
   * 1. Chọn ngẫu nhiên số phút trong đoạn 120-300.
   * 2. Ràng buộc theo bước nhảy 5 phút.
   * 3. Quy đổi sang milliseconds để dùng cho sleep nội bộ.
   *
   * @returns {number} Thời gian chờ tính theo milliseconds.
   */
  getRandomContinuousPollIntervalMs() {
    const minMinutes = 120;
    const maxMinutes = 300;
    const stepMinutes = 5;
    const totalSteps = Math.floor((maxMinutes - minMinutes) / stepMinutes);
    const randomStep = Math.floor(Math.random() * (totalSteps + 1));
    const selectedMinutes = minMinutes + (randomStep * stepMinutes);
    return selectedMinutes * 60 * 1000;
  }

  /**
   * Chặn sớm chiến dịch không thuộc phạm vi chạy của người gọi (404, cùng thông điệp với
   * createCampaignRunRecord). Gọi TRƯỚC mọi bước đọc/ghi theo `campaignId` do client gửi — nhất là
   * đánh giá ngưỡng duyệt của nhân viên, vốn nêu số người nhận và đổi trạng thái chiến dịch.
   *
   * @param {{ campaignId: number, isAdmin?: boolean, workspaceOwnerId: number }} input
   * @returns {Promise<void>}
   */
  async assertCampaignInRunScope({ campaignId, isAdmin = false, workspaceOwnerId }) {
    const inScope = Number.isInteger(campaignId) && campaignId > 0
      ? await campaignRunRepository.existsInRunScope({ campaignId, isAdmin, workspaceOwnerId })
      : false;
    if (!inScope) {
      const error = new Error('Không tìm thấy chiến dịch');
      error.statusCode = 404;
      throw error;
    }
  }

  /**
   * `scheduleId` do client gửi chỉ được gắn vào lượt chạy khi đúng là lịch CỦA chiến dịch đang chạy và
   * cùng workspace. Không khớp thì bỏ về null (không báo lỗi): qua HTTP không có người dùng hợp lệ
   * nào gửi tham số này — lượt chạy theo lịch do scheduler tạo, không đi đường này.
   *
   * @param {{ scheduleId: number|null, campaignId: number, isAdmin?: boolean, workspaceOwnerId: number }} input
   * @returns {Promise<number|null>}
   */
  async resolveVerifiedScheduleId({ scheduleId, campaignId, isAdmin = false, workspaceOwnerId }) {
    if (!Number.isInteger(scheduleId) || scheduleId <= 0) return null;
    const schedule = await campaignScheduleRepository.findById({
      id: scheduleId,
      userId: workspaceOwnerId,
      workspaceOwnerId,
      isAdmin,
    });
    if (!schedule || Number(schedule.id_campaign) !== Number(campaignId)) return null;
    return Number(schedule.id);
  }

  /**
   * Create a campaign run row with lock and conflict checks.
   *
   * `enforceCampaignSlot`: true CHỈ khi NGƯỜI DÙNG bấm chạy (Chạy ngay / duyệt chiến dịch chờ duyệt) — kiểm suất chiến
   * dịch của gói trong CÙNG transaction với việc tạo run (xem enforceCampaignSlotOnActivationTx). Scheduler KHÔNG bao giờ
   * truyền cờ này: lượt hẹn giờ đã qua cổng lúc tạo/bật lịch; lúc cron bắn, lịch có thể đã tắt trong DB (cron trong bộ
   * nhớ chỉ nạp lại theo chu kỳ) nên chiến dịch trông như không chiếm suất — chặn ở đây là chặn oan lịch khách đã đặt.
   *
   * @param {object} input
   * @returns {Promise<object>}
   */
  async createCampaignRunRecord({
    campaignId,
    userId = null,
    workspaceOwnerId = userId,
    actorUserId = userId,
    roleCode,
    isAdmin = isAdminRole(roleCode),
    source,
    scheduleId = null,
    runName = '',
    runOptions = {},
    activatePendingApproval = false,
    autoActivate = false,
    enforceCampaignSlot = false,
  }) {
    const client = await db.getClient();
    let runRecord;
    let finalRunName = '';

    try {
      await client.query('BEGIN');
      const campaignData = await campaignRunRepository.findCampaignForRunTx(client, {
        campaignId,
        isAdmin,
        userId: actorUserId,
        workspaceOwnerId,
      });

      if (!campaignData) {
        const error = new Error('Không tìm thấy chiến dịch');
        error.statusCode = 404;
        throw error;
      }

      const shouldActivatePendingApproval = activatePendingApproval
        && campaignData.status === 'pending_owner_approval';
      // Tự kích hoạt khi NGƯỜI DÙNG chủ động bấm "Chạy ngay" cho chiến dịch nháp/tạm dừng —
      // TUYỆT ĐỐI không áp dụng cho lượt chạy từ lịch (source === 'schedule'): chiến dịch vừa
      // "Tạm dừng" mà lịch tự bật lại thì nút Tạm dừng mất nghĩa (PLAN_NUT_HANH_DONG..., PR-3).
      const shouldAutoActivateDraftOrPaused = autoActivate
        && source !== 'schedule'
        && (campaignData.status === 'draft' || campaignData.status === 'paused');
      if (
        campaignData.status !== 'active'
        && !shouldActivatePendingApproval
        && !shouldAutoActivateDraftOrPaused
      ) {
        const error = new Error('Chỉ có thể chạy chiến dịch đang hoạt động');
        error.statusCode = 400;
        throw error;
      }

      if (await campaignRunRepository.hasActiveRunForCampaignTx(client, campaignId)) {
        const error = new Error('Chiến dịch này đã có lượt chạy đang hoạt động');
        error.statusCode = 409;
        throw error;
      }

      // Preflight validation: kiểm tra node gửi, tài khoản, sheet trước khi tạo run record
      // `actorUserIds` = NGƯỜI KÍCH HOẠT lượt chạy (PLAN_GIAO_TAI_KHOAN_ZALO_CHO_NHAN_VIEN PR-G3): người bấm chạy, người duyệt, hoặc
      // — lượt từ lịch — người tạo lịch (scheduler truyền `created_by` của lịch làm `actorUserId`). Là nhân viên thì tài khoản Zalo
      // của chiến dịch phải được giao cho CHÍNH người đó; là chủ thì không lọc, kể cả chiến dịch do nhân viên tạo.
      await validateCampaignPreflight({
        campaignId,
        workspaceOwnerId: campaignData.workspace_owner_id || workspaceOwnerId,
        actorUserIds: [actorUserId],
      });

      if (shouldActivatePendingApproval) {
        const activatedCampaign = await campaignRunRepository.activatePendingApprovalCampaignTx(client, {
          campaignId,
          isAdmin,
          workspaceOwnerId,
        });
        if (!activatedCampaign) {
          const error = new Error('Chiến dịch không còn ở trạng thái chờ phê duyệt.');
          error.statusCode = 409;
          throw error;
        }
      }

      if (shouldAutoActivateDraftOrPaused) {
        const activatedCampaign = await campaignRunRepository.activateDraftOrPausedCampaignTx(client, {
          campaignId,
          isAdmin,
          workspaceOwnerId,
        });
        if (!activatedCampaign) {
          const error = new Error('Chiến dịch không còn ở trạng thái nháp hoặc tạm dừng.');
          error.statusCode = 409;
          throw error;
        }
      }

      const runType = source === 'schedule' ? 'scheduled' : 'manual';
      finalRunName = runName || campaignData.campaign_name;
      const rawAdjacentDelay = Number.parseInt(runOptions?.adjacentZaloNodeDelayMs, 10);
      const adjacentZaloNodeDelayMs = Number.isFinite(rawAdjacentDelay) && rawAdjacentDelay >= 0
        ? rawAdjacentDelay
        : null;
      const continuousMode = Boolean(runOptions?.continuousMode);
      const rawPollIntervalMs = Number.parseInt(runOptions?.pollIntervalMs, 10);
      const pollIntervalMs = Number.isFinite(rawPollIntervalMs)
        ? Math.max(1000, rawPollIntervalMs)
        : null;
      const rawResumeFromRunId = Number.parseInt(runOptions?.resumeFromRunId, 10);
      const resumeFromRunId = Number.isFinite(rawResumeFromRunId) && rawResumeFromRunId > 0
        ? rawResumeFromRunId
        : null;
      if (continuousMode && resumeFromRunId !== null) {
        const resumeRunCheck = await campaignRunRepository.findResumeSourceRunTx(client, {
          resumeFromRunId,
          campaignId,
          isAdmin,
          userId: actorUserId,
          workspaceOwnerId,
        });
        if (!resumeRunCheck) {
          const error = new Error('Lượt continuous cũ để chạy tiếp không hợp lệ');
          error.statusCode = 400;
          throw error;
        }
      }
      const runMetadata = {
        triggeredBy: actorUserId,
        source,
        runName: finalRunName,
        ...(adjacentZaloNodeDelayMs !== null ? { adjacentZaloNodeDelayMs } : {}),
        ...(continuousMode ? { continuousMode: true } : {}),
        ...(continuousMode && pollIntervalMs !== null ? { pollIntervalMs } : {}),
        ...(continuousMode && pollIntervalMs !== null
          ? { continuousCycleMinutes: Math.max(1, Math.round(pollIntervalMs / (60 * 1000))) }
          : {}),
        ...(continuousMode && resumeFromRunId !== null ? { resumeFromRunId } : {}),
      };

      // Chiến dịch đã chạy xong không chiếm suất → bấm chạy lại là chiếm suất trở lại, phải còn chỗ. Đặt SÁT trước
      // INSERT run (cùng transaction, giữ advisory lock tới COMMIT) để hai lần bấm song song không cùng lọt qua trần.
      if (enforceCampaignSlot) {
        await enforceCampaignSlotOnActivationTx(client, {
          userId: campaignData.workspace_owner_id || workspaceOwnerId,
          roleCode,
          campaignId,
        });
      }

      const runResult = await campaignRunRepository.insertRunTx(client, {
        campaignId,
        scheduleId,
        runType,
        runMetadata,
        workspaceOwnerId: campaignData.workspace_owner_id,
        // Manual click → actor; scheduled → NULL (plan 0a)
        triggeredBy: runType === 'manual' ? actorUserId : null,
      });

      runRecord = {
        ...runResult,
        campaign_owner_id: campaignData.workspace_owner_id,
      };
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    if (runRecord?.id) {
      try {
        await campaignRunRepository.updateRunName(runRecord.id, finalRunName);
      } catch {
        // Keep compatibility when run_name column does not exist.
      }
    }

    return runRecord;
  }

  /**
   * Stop a running campaign run that belongs to the authenticated user.
   *
   * @param {object} input
   * @param {number} input.runId campaign run identifier
   * @param {number} input.userId owner identifier
   * @returns {Promise<{found: boolean, stopped: boolean}>}
   */
  async stopCampaignRun({
    runId,
    userId = null,
    workspaceOwnerId = userId,
    roleCode,
    isAdmin = isAdminRole(roleCode),
  }) {
    const stoppedRows = await campaignRunRepository.stopRun(
      runId,
      isAdmin,
      userId,
      workspaceOwnerId
    );

    if (stoppedRows.length === 0) {
      const found = await campaignRunRepository.checkRunExists(
        runId,
        isAdmin,
        userId,
        workspaceOwnerId
      );
      return {
        found,
        stopped: false,
      };
    }

    return {
      found: true,
      stopped: true,
    };
  }

  /**
   * Tiếp tục một run continuous cũ bằng chính run_id hiện có.
   *
   * Luồng hoạt động:
   * 1. Khóa bản ghi run để kiểm tra quyền sở hữu và trạng thái continuous.
   * 2. Chặn nếu campaign đang có run khác ở trạng thái running.
   * 3. Set lại trạng thái run về running, cập nhật metadata cần thiết để tiếp tục xử lý.
   *
   * @param {object} input
   * @param {number} input.campaignId id campaign đang chạy
   * @param {number} input.userId chủ sở hữu campaign
   * @param {number} input.runId run continuous cần chạy tiếp
   * @param {object} [input.runOptions] tuỳ chọn runtime (poll interval, delay...)
   * @returns {Promise<object>} run record sau khi cập nhật
   */
  async resumeContinuousRunRecord({
    campaignId,
    userId = null,
    workspaceOwnerId = userId,
    actorUserId = userId,
    roleCode,
    isAdmin = isAdminRole(roleCode),
    runId,
    runOptions = {},
    enforceCampaignSlot = false,
  }) {
    const client = await db.getClient();
    try {
      await client.query('BEGIN');
      const currentRun = await campaignRunRepository.findRunForContinuousResumeTx(client, {
        runId,
        campaignId,
        isAdmin,
        userId: actorUserId,
        workspaceOwnerId,
      });
      if (!currentRun) {
        const error = new Error('Không tìm thấy lượt continuous cũ để chạy tiếp');
        error.statusCode = 404;
        throw error;
      }
      const isContinuousRun = String(currentRun?.run_metadata?.continuousMode || '').trim().toLowerCase() === 'true'
        || currentRun?.run_metadata?.continuousMode === true;
      if (!isContinuousRun) {
        const error = new Error('Lượt chạy đã chọn không phải continuous mode');
        error.statusCode = 400;
        throw error;
      }
      if (String(currentRun?.status || '').trim().toLowerCase() === 'running') {
        const error = new Error('Lượt chạy continuous này đang hoạt động');
        error.statusCode = 409;
        throw error;
      }

      if (await campaignRunRepository.hasOtherActiveRunForCampaignTx(client, campaignId, runId)) {
        const error = new Error('Chiến dịch này đã có lượt chạy khác đang hoạt động');
        error.statusCode = 409;
        throw error;
      }

      // Preflight validation: kiểm tra node gửi, tài khoản, sheet trước khi resume
      await validateCampaignPreflight({
        campaignId,
        workspaceOwnerId: currentRun.workspace_owner_id || workspaceOwnerId,
        // Người bấm "chạy tiếp" — người kích hoạt (xem createCampaignRunRecord).
        actorUserIds: [actorUserId],
      });

      const rawAdjacentDelay = Number.parseInt(runOptions?.adjacentZaloNodeDelayMs, 10);
      const adjacentZaloNodeDelayMs = Number.isFinite(rawAdjacentDelay) && rawAdjacentDelay >= 0
        ? rawAdjacentDelay
        : null;
      const rawPollIntervalMs = Number.parseInt(runOptions?.pollIntervalMs, 10);
      const pollIntervalMs = Number.isFinite(rawPollIntervalMs) && rawPollIntervalMs >= 1000
        ? rawPollIntervalMs
        : null;

      const mergedMetadata = {
        ...(currentRun.run_metadata || {}),
        triggeredBy: actorUserId,
        source: 'campaign_run',
        continuousMode: true,
      };
      if (adjacentZaloNodeDelayMs !== null) {
        mergedMetadata.adjacentZaloNodeDelayMs = adjacentZaloNodeDelayMs;
      }
      if (pollIntervalMs !== null) {
        mergedMetadata.pollIntervalMs = pollIntervalMs;
        mergedMetadata.continuousCycleMinutes = Math.max(1, Math.round(pollIntervalMs / (60 * 1000)));
      }
      // Resume chính run cũ nên không cần fallback sang run khác.
      delete mergedMetadata.resumeFromRunId;

      // Chạy tiếp một lượt continuous đã xong = chiến dịch chiếm suất trở lại (xem createCampaignRunRecord).
      if (enforceCampaignSlot) {
        await enforceCampaignSlotOnActivationTx(client, {
          userId: currentRun.effective_workspace_owner_id || workspaceOwnerId,
          roleCode,
          campaignId,
        });
      }

      const updatedRun = await campaignRunRepository.resumeContinuousRunTx(client, {
        runId,
        runMetadata: mergedMetadata,
      });

      await client.query('COMMIT');
      return {
        ...updatedRun,
        campaign_owner_id: currentRun.effective_workspace_owner_id || null,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Throw a controlled error when a run is no longer in running status.
   *
   * @param {number} runId campaign run identifier
   * @returns {Promise<void>}
   */
  async ensureRunStillRunning(runId) {
    const status = String(await campaignRunRepository.getRunStatus(runId) || '').trim().toLowerCase();
    if (status === 'running') return;
    const stopError = new Error('Lượt chạy đã được dừng');
    stopError.code = 'RUN_STOPPED';
    throw stopError;
  }

  /**
   * Quan sát các reservation quá hạn lease thuộc run đang resume (PR-Q4c Reconciliation Observation Hook).
   * Dò các reservation 'reserved' quá expires_at, 'sending' quá stale interval, hoặc 'uncertain' thuộc run.
   * Không tự động mutate/consume/release — sweeper PR-Q5 sẽ xử lý.
   * Zero PII: chỉ log runId, reservationId, sourceType, status, ageSeconds.
   * Không ném lỗi ra ngoài làm gián đoạn luồng thực thi campaign.
   *
   * @param {number|string} runId
   * @param {object} [options]
   * @param {boolean} [options.isSourceRun]
   * @returns {Promise<{rows: Array<object>, totalCount: number, hasMore: boolean}>}
   */
  async observeStaleReservationsOnRunResume(runId, options = {}) {
    try {
      const result = await findStaleCampaignRunReservations(db, {
        runId,
        ...options,
      });
      const rows = result?.rows || [];
      const totalCount = typeof result?.totalCount === 'number'
        ? result.totalCount
        : rows.length;
      const hasMore = Boolean(result?.hasMore ?? (totalCount > rows.length));

      if (totalCount > 0) {
        const sourceContext = options?.isSourceRun ? ' (source run)' : '';
        console.warn(
          `[CampaignRun][ReconciliationObservation] run=${runId}${sourceContext} phát hiện ${totalCount} reservation đọng/quá hạn lease (sample ${rows.length}, hasMore=${hasMore}):`,
          {
            runId: Number.parseInt(runId, 10),
            isSourceRun: Boolean(options?.isSourceRun),
            totalStalledCount: totalCount,
            sampleCount: rows.length,
            hasMore,
            reservations: rows.map((r) => ({
              reservationId: r.id,
              sourceType: r.source_type,
              status: r.status,
              ageSeconds: r.age_seconds != null ? Number(r.age_seconds) : null,
            })),
          }
        );
      }
      return result || { rows: [], totalCount: 0, hasMore: false };
    } catch (err) {
      console.warn(`[CampaignRun][ReconciliationObservation] run=${runId} warning:`, err?.message);
      return {
        rows: [],
        totalCount: 0,
        hasMore: false,
      };
    }
  }

  /**
   * Queue dispatcher cho thực thi chiến dịch.
   *
   * Luồng hoạt động:
   * 1. Tính runKey từ runId, từ chối nếu runId đã đang chạy.
   * 2. Nếu số run đang hoạt động < MAX_CONCURRENT_CAMPAIGNS → chạy ngay.
   * 3. Nếu đạt ngưỡng → đẩy vào pendingRunQueue, trả Promise đợi slot trống.
   * 4. Khi một run kết thúc (_doExecuteCampaign finally), gọi _startNextFromQueue.
   *
   * @param {number} campaignId
   * @param {number} runId
   * @param {number} userId
   * @param {string|null} roleCode
   * @param {{resumedBy?: string}} executionOptions
   * @returns {Promise<void>}
   */
  async executeCampaign(campaignId, runId, userId, roleCode = null, executionOptions = {}) {
    const normalizedRunId = Number.parseInt(runId, 10);
    const runKey = Number.isFinite(normalizedRunId) ? String(normalizedRunId) : String(runId || '').trim();
    if (!runKey) {
      throw new Error('Thiếu runId để thực thi chiến dịch');
    }
    const isQueuedRun = this.pendingRunQueue.some((queueItem) => queueItem?.runKey === runKey);
    if (this.activeRunIds.has(runKey) || this.continuousRunIds.has(runKey) || isQueuedRun) {
      // Chặn tuyệt đối việc cùng 1 runId bị start song song (manual + recover/scheduler),
      // nếu không cùng recipient/template có thể bị gửi trùng trong chế độ continuous.
      console.log(`[CampaignRun] Bỏ qua executeCampaign trùng runId=${runKey}`);
      return;
    }
    // Nếu đạt ngưỡng chạy đồng thời → đưa vào hàng đợi, đợi slot trống.
    if (this.activeRunIds.size >= this.MAX_CONCURRENT_CAMPAIGNS) {
      return new Promise((resolve, reject) => {
        this.pendingRunQueue.push({
          campaignId,
          runId,
          userId,
          roleCode,
          executionOptions,
          runKey,
          resolve,
          reject,
        });
        console.log(
          `[CampaignRun] Queued run=${runKey} (queue_size=${this.pendingRunQueue.length}, active=${this.activeRunIds.size}/${this.MAX_CONCURRENT_CAMPAIGNS})`
        );
      });
    }
    await this._doExecuteCampaign(campaignId, runId, userId, runKey, roleCode, executionOptions);
  }

  /**
   * Lấy run tiếp theo từ hàng đợi và khởi động nếu còn slot trống.
   * Được gọi trong finally block của _doExecuteCampaign khi 1 run hoàn tất.
   */
  _startNextFromQueue() {
    if (!this.pendingRunQueue.length) return;
    if (this.activeRunIds.size >= this.MAX_CONCURRENT_CAMPAIGNS) return;
    const next = this.pendingRunQueue.shift();
    if (!next) return;
    console.log(
      `[CampaignRun] Dequeued run=${next.runKey} (remaining=${this.pendingRunQueue.length}, active=${this.activeRunIds.size}/${this.MAX_CONCURRENT_CAMPAIGNS})`
    );
    this._doExecuteCampaign(next.campaignId, next.runId, next.userId, next.runKey, next.roleCode, next.executionOptions)
      .then(next.resolve)
      .catch(next.reject);
  }

  /**
   * Chờ lấy worker slot cho continuous campaign.
   *
   * Luồng hoạt động:
   * 1. Nếu còn slot khả dụng → chiếm ngay, đăng ký vào continuousWorkerHolders.
   * 2. Nếu hết slot → đẩy resolve() vào hàng đợi, await cho đến khi được đánh thức.
   * 3. Khi được đánh thức → đăng ký vào continuousWorkerHolders (slot đã chuyển giao).
   *
   * @param {string} runKey ID của run đang chờ slot.
   * @returns {Promise<void>}
   */
  async _acquireContinuousWorker(runKey) {
    if (this.continuousAvailableWorkers > 0) {
      this.continuousAvailableWorkers -= 1;
      this.continuousWorkerHolders.add(runKey);
      return;
    }
    // Chờ cho đến khi có slot được giải phóng.
    await new Promise((resolve) => {
      this.continuousWorkerQueue.push({ runKey, resolve });
    });
    // Slot đã được chuyển giao trực tiếp bởi _releaseContinuousWorker.
    this.continuousWorkerHolders.add(runKey);
  }

  /**
   * Giải phóng worker slot, đánh thức waiter tiếp theo nếu có.
   * Idempotent: an toàn khi gọi nhiều lần hoặc khi runKey chưa giữ slot.
   *
   * Luồng hoạt động:
   * 1. Bỏ qua nếu runKey không nằm trong continuousWorkerHolders.
   * 2. Xóa khỏi continuousWorkerHolders.
   * 3. Nếu có waiter → chuyển giao slot trực tiếp (không tăng availableWorkers).
   * 4. Nếu không có waiter → tăng continuousAvailableWorkers lại 1.
   *
   * @param {string} runKey ID của run đang giải phóng slot.
   */
  _releaseContinuousWorker(runKey) {
    if (!this.continuousWorkerHolders.has(runKey)) return;
    this.continuousWorkerHolders.delete(runKey);
    const next = this.continuousWorkerQueue.shift();
    if (next) {
      // Chuyển giao slot trực tiếp cho waiter kế tiếp (không đi qua availableWorkers).
      next.resolve();
    } else {
      this.continuousAvailableWorkers += 1;
    }
  }

  /**
   * Thực thi campaign nodes theo thứ tự flow.
   * Được tách từ executeCampaign để hỗ trợ hàng đợi campaign.
   *
   * Luồng hoạt động:
   * 1. Đánh dấu runKey vào activeRunIds.
   * 2. Chạy toàn bộ node theo thứ tự topological.
   * 3. finally: xóa khỏi activeRunIds, gọi _startNextFromQueue mở slot.
   *
   * @param {number} campaignId
   * @param {number} runId
   * @param {number} userId
   * @param {string} runKey
   * @param {string|null} roleCode
   * @param {{resumedBy?: string}} executionOptions
   * @returns {Promise<void>}
   */
  async _doExecuteCampaign(campaignId, runId, userId, runKey, roleCode = null, executionOptions = {}) {
    this.activeRunIds.add(runKey);
    const isResume = Boolean(
      executionOptions?.isResume === true
      || (typeof executionOptions?.resumedBy === 'string' && executionOptions.resumedBy.trim().length > 0)
      || Boolean(executionOptions?.continueRunId)
      || Boolean(executionOptions?.resumeFromRunId)
    );
    const resumeContext = {
      resumedBy: String(executionOptions?.resumedBy || 'manual_or_internal'),
    };
    const recordedScheduleDriftStepKeys = new Set();
    let nodeOutputs = {};
    let lastOutputItems = [];
    // PR-2 (PLAN_ON_DINH_GUI_CHIEN_DICH_2026-09-26) — Bất biến bộ đếm lượt chạy:
    // - total_recipients = số NGƯỜI-BƯỚC (một cặp khách/nhóm/số × một bước gửi) run này đã đưa
    //   vào, mỗi người-bước tính ĐÚNG MỘT LẦN trong CẢ ĐỜI run (kể cả qua nhiều lượt gọi
    //   executeCampaign do resume) — không cộng lại mỗi lượt gọi, không cộng lại mỗi chu kỳ
    //   continuous đến hạn cho cùng một người-bước đang chờ thử lại.
    // - successful/failed/skipped = KẾT CỤC CUỐI của người-bước (đã hết đường thử lại), không
    //   phải mỗi LẦN THỬ. Một người-bước còn hẹn thử lại (nextDueAt trong tương lai, hoặc còn
    //   dưới trần retry) KHÔNG được tính vào bất kỳ nhóm nào trong ba nhóm này.
    // - Bất biến: ok + failed + skipped ≤ total, luôn đúng tại mọi thời điểm đọc.
    // - total KHÔNG đổi qua các lượt chạy tiếp (resume) trừ khi nguồn dữ liệu có người/nhóm/số MỚI
    //   chưa từng xuất hiện ở bất kỳ lượt nào trước đó.
    let totalRecipients = 0;
    let successfulSends = 0;
    let failedSends = 0;
    let skippedSends = 0;
    // Chỉ true SAU KHI bộ đếm trong RAM đã được nạp lại từ DB (getRunForExecution). Trước mốc đó
    // RAM = 0 ≠ DB, ghi ở catch sẽ ĐÈ số cộng dồn của các lượt trước về 0.
    let runCountersLoaded = false;
    // Người-bước đã CỘNG vào totalRecipients (lần đầu thấy, chưa có dòng sổ cái) nhưng chưa được ghi
    // sổ cái. Nếu lượt nhả slot/dừng giữa chừng, người này vẫn `updatedAt === null` ở lượt resume và sẽ
    // được cộng LẦN NỮA — nên phần đã cộng của họ phải trừ đi khi lưu bộ đếm lúc thoát sớm.
    // Khoá = buildRecipientLedgerKey(); giá trị = tổng số người-bước đã cộng cho khoá đó.
    const pendingFirstSightTotals = new Map();
    /**
     * Lưu bộ đếm khi lượt gọi kết thúc sớm (nhả slot / dừng). Trước đây updateRunProgress chỉ chạy ở
     * cuối khối gửi nên người-bước đã xử lý trong khối dở dang bị mất khỏi campaign_runs. Best-effort:
     * lỗi ghi chỉ cảnh báo, không che lỗi gốc.
     */
    const pendingFirstSightTotal = () => {
      let sum = 0;
      for (const n of pendingFirstSightTotals.values()) sum += n;
      return sum;
    };
    const persistRunCountersOnEarlyExit = async () => {
      if (!runCountersLoaded) return;
      try {
        await campaignRunRepository.updateRunProgress(runId, {
          totalRecipients: Math.max(0, totalRecipients - pendingFirstSightTotal()),
          successfulSends,
          failedSends,
          skippedSends,
        });
      } catch (persistError) {
        console.warn(
          `[Campaign ${campaignId}] Run ${runId} không lưu được bộ đếm khi thoát sớm: `
          + String(persistError?.message || persistError)
        );
      }
    };
    try {
      // Reconciliation hook: quan sát reservation quá hạn lease ngay đầu run nếu có tín hiệu resume
      // Chạy trước early-return defer để không bỏ sót reservation đọng khi resume thủ công trước mốc defer.
      const rawEarlyMetadata = (await campaignRunRepository.getRunMetadata(runId)) || {};
      const rawEarlyResumeFromRunId = Number.parseInt(
        rawEarlyMetadata?.resumeFromRunId ?? executionOptions?.resumeFromRunId,
        10
      );
      const effectiveEarlyResumeFromRunId = Number.isFinite(rawEarlyResumeFromRunId)
        && rawEarlyResumeFromRunId > 0
        && rawEarlyResumeFromRunId !== Number.parseInt(runId, 10)
        ? rawEarlyResumeFromRunId
        : null;
      const isEarlyRunResume = Boolean(
        isResume || effectiveEarlyResumeFromRunId !== null
      );
      if (isEarlyRunResume) {
        await this.observeStaleReservationsOnRunResume(runId);
        if (effectiveEarlyResumeFromRunId !== null) {
          await this.observeStaleReservationsOnRunResume(effectiveEarlyResumeFromRunId, { isSourceRun: true });
        }
      }

      // Đã yield slot trước đó do chờ dài; nếu mốc resume chưa tới thì thoát ngay (scheduler gọi lại sau).
      if (await this._exitIfRunDeferredUntilFuture(runId, resumeContext)) {
        return;
      }
      console.log(`[Campaign ${campaignId}] Bắt đầu thực thi...`);
      const pickNodeItems = (nodeId) => {
        const key = String(nodeId || '').trim();
        if (!key) return [];
        return Array.isArray(nodeOutputs[key]) ? nodeOutputs[key] : [];
      };
      const collectListFromSource = ({
        sourceMode = 'manual',
        manualValue = '',
        sourceNodeId = '',
        sourceField = '',
      }) => {
        const mode = String(sourceMode || 'manual').trim();
        if (mode === 'manual') {
          return campaignZaloSenderService.parseListText(manualValue);
        }
        const key = String(sourceNodeId || '').trim();
        const field = String(sourceField || '').trim();
        if (!key || !field) return [];
        const sourceItems = pickNodeItems(key);
        const values = [];
        sourceItems.forEach((item) => {
          const raw = item?.[field];
          if (Array.isArray(raw)) {
            raw.forEach((value) => values.push(...campaignZaloSenderService.parseListText(value)));
          } else {
            values.push(...campaignZaloSenderService.parseListText(raw));
          }
        });
        return Array.from(new Set(values));
      };
      // Bug: người nhận sheet/DB mất số 0 đầu (Excel/Sheets lưu SĐT dạng số, vd 388180856)
      // đi thẳng tới tra số Zalo và rớt — xem vietnamesePhone.util.js đầu file. `collectEntries
      // FromSource` dùng chung cho SĐT (Zalo cá nhân, kết bạn) VÀ groupId (Zalo nhóm) — áp mù
      // normalizeVietnamesePhone cho groupId là sai domain. `normalizePhoneEntries` mặc định
      // `false`; caller chỉ bật khi CHẮC nguồn là SĐT.
      const normalizePhoneEntryValue = (rawValue) => {
        const trimmed = String(rawValue || '').trim();
        if (!trimmed) return trimmed;
        // normalizeVietnamesePhone không nhận diện được thì trả lại chuỗi đã trim nguyên vẹn
        // (không rỗng) — giữ đúng nguyên tắc "không nhận diện được thì giữ nguyên giá trị gốc".
        return normalizeVietnamesePhone(trimmed) || trimmed;
      };
      const collectEntriesFromSource = ({
        sourceMode = 'manual',
        manualValue = '',
        sourceNodeId = '',
        sourceField = '',
        normalizePhoneEntries = false,
      }) => {
        const mode = String(sourceMode || 'manual').trim();
        if (mode === 'manual') {
          return campaignZaloSenderService.parseListText(manualValue).map((value) => ({
            value: normalizePhoneEntries ? normalizePhoneEntryValue(value) : value,
            row: null,
          }));
        }
        const key = String(sourceNodeId || '').trim();
        const field = String(sourceField || '').trim();
        if (!key || !field) return [];
        const sourceItems = pickNodeItems(key);
        const entries = [];
        sourceItems.forEach((item) => {
          const raw = item?.[field];
          const values = Array.isArray(raw)
            ? raw.flatMap((inner) => campaignZaloSenderService.parseListText(inner))
            : campaignZaloSenderService.parseListText(raw);
          values.forEach((value) => entries.push({
            value,
            row: item || null,
          }));
        });
        const dedupMap = new Map();
        entries.forEach((entry) => {
          let keyValue = String(entry.value || '').trim();
          if (!keyValue) return;
          if (normalizePhoneEntries) keyValue = normalizePhoneEntryValue(keyValue);
          if (!dedupMap.has(keyValue)) dedupMap.set(keyValue, { ...entry, value: keyValue });
        });
        return Array.from(dedupMap.values());
      };
      const continuousNodeDataState = new Map();
      // buildContinuousDataNodeItemKey: tách thành hàm export riêng ở
      // utils/campaignContinuousDedupKey.util.js (có unit test) — bản cũ định nghĩa cục bộ trong
      // closure này, không export, không cách nào test độc lập được (PR-6a review).
      /**
       * Merge output node dữ liệu theo chế độ continuous, chỉ giữ item mới.
       *
       * @param {object} input
       * @param {number|string} input.nodeId id node
       * @param {string} input.nodeSubtype subtype node
       * @param {Array<Record<string, any>>} input.fetchedItems danh sách vừa đọc được
       * @returns {{allItems: Array<Record<string, any>>, newItems: Array<Record<string, any>>}}
       */
      const mergeContinuousNodeItems = ({ nodeId, nodeSubtype, fetchedItems }) => {
        const safeNodeId = String(nodeId || '').trim();
        const incomingItems = Array.isArray(fetchedItems) ? fetchedItems : [];
        if (!safeNodeId) {
          return {
            allItems: incomingItems,
            newItems: incomingItems,
          };
        }

        const previousState = continuousNodeDataState.get(safeNodeId) || {
          allItems: [],
          seenKeys: new Set(),
        };
        const seenKeys = new Set(previousState.seenKeys);
        const allItems = [...previousState.allItems];
        const newItems = [];

        incomingItems.forEach((item) => {
          const itemKey = buildContinuousDataNodeItemKey(nodeSubtype, item);
          if (seenKeys.has(itemKey)) return;
          seenKeys.add(itemKey);
          allItems.push(item);
          newItems.push(item);
        });

        continuousNodeDataState.set(safeNodeId, {
          allItems,
          seenKeys,
        });

        return {
          allItems,
          newItems,
        };
      };
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const sleepWithRunCheck = async (ms) => {
        const waitMs = Math.max(0, Number.parseInt(ms, 10) || 0);
        if (waitMs <= 0) return;
        // Thích nghi CHECK_INTERVAL theo tổng thời gian sleep để giảm DB queries.
        // Sleep > 60s (thường là poll interval 5-30p): check mỗi 30s → ~10 queries/5p/campaign.
        // Sleep 10-60s (giữa các bước gửi): check mỗi 5s.
        // Sleep < 10s (delay ngắn): check mỗi 1s như cũ.
        // So sánh: trước đây với 100 campaigns ngủ 5p = 30.000 queries/5p;
        // sau khi sửa = 1.000 queries/5p (giảm 97%).
        const CHECK_INTERVAL_MS = waitMs > 60_000 ? 30_000 : waitMs > 10_000 ? 5_000 : 1_000;
        let elapsedMs = 0;
        while (elapsedMs < waitMs) {
          await this.ensureRunStillRunning(runId);
          const chunkMs = Math.min(CHECK_INTERVAL_MS, waitMs - elapsedMs);
          await sleep(chunkMs);
          elapsedMs += chunkMs;
        }
        await this.ensureRunStillRunning(runId);
      };
      /**
       * Delay Zalo outbound: chờ ngắn giữ nguyên slot; chờ dài (>= env) thì lưu mốc resume và nhả slot.
       *
       * Luồng hoạt động:
       * 1. waitMs <= 0 → không làm gì.
       * 2. waitMs < ZALO_OUTBOUND_YIELD_SLOT_MIN_WAIT_MS → sleep nội bộ (giữ slot one-shot / worker).
       * 3. waitMs đủ lớn → ghi `zaloOutboundDeferredUntil` và ném RUN_YIELD_SLOT (finally nhả slot).
       *
       * @param {number} waitMs thời gian chờ còn lại (ms)
       * @param {string} reason mã ngữ cảnh (phone_lookup_cooldown / quiet_hours / rate_limited)
       * @param {object} [context={}] ngữ cảnh phụ (accountId, accountName)
       * @returns {Promise<void>}
       */
      const yieldOrSleepZaloOutboundWait = async (waitMs, reason, context = {}) => {
        const w = Math.max(0, Number.parseInt(waitMs, 10) || 0);
        if (w <= 0) return;
        if (w >= this.zaloRateLimiter.ZALO_OUTBOUND_YIELD_SLOT_MIN_WAIT_MS) {
          await this.persistZaloDeferYieldSlot({
            runId,
            campaignId,
            waitMs: w,
            reason,
            accountId: context.accountId ?? null,
            accountName: context.accountName ?? null,
          });
        }
        await sleepWithRunCheck(w);
      };
      /**
       * Pre-check plan send-quota trước khi enqueue/gửi.
       * Chạm limit có resetAt → pause & tự resume; expired/disabled → hard-fail.
       *
       * @param {'email'|'zalo'} channel
       * @returns {Promise<void>}
       */
      const assertSendQuotaOrYield = async (channel) => {
        // KHÔNG truyền roleCode: quota của owner phải áp bất kể ai trigger run
        // (superadmin chạy hộ vẫn tính) — nhất quán với pre-check email trong
        // campaignEmailSender và backstop trong send*ByQueue (đều không có roleCode).
        const quota = await checkSendQuota({ userId, channel });
        if (quota.allowed) return;
        if (!quota.resetAt) {
          this._notifyQuotaStoppedFireAndForget({
            campaignId,
            reason: quota.message || 'Vượt giới hạn gửi của gói dịch vụ.',
          });
          const message = quota.message || 'Vượt giới hạn gửi của gói dịch vụ.';
          // Đóng sổ TRƯỚC khi ném: các catch site chỉ log + return cho RUN_STOPPED,
          // không tự đóng sổ — không failRun() ở đây thì run kẹt nguyên 'running' và
          // scheduler resume lại chính nó, tái lập đúng vòng lặp đang muốn chặn.
          await campaignRunRepository.failRun(runId, message);
          const err = new Error(message);
          err.code = 'RUN_STOPPED';
          err.quotaBlocked = true;
          err.quotaLimitType = quota.limitType;
          throw err;
        }
        const waitMs = Math.max(0, new Date(quota.resetAt).getTime() - Date.now());
        if (waitMs < this.zaloRateLimiter.ZALO_OUTBOUND_YIELD_SLOT_MIN_WAIT_MS) {
          await sleepWithRunCheck(waitMs);
          return;
        }
        await this.persistQuotaDeferYieldSlot({
          runId,
          campaignId,
          waitMs,
          reason: `plan_quota_${quota.limitType}`,
        });
      };
      /**
       * Add random delay for outbound email/Zalo API calls.
       *
       * @param {string} reason
       * @returns {Promise<void>}
       */
      const waitRandomApiDelay = async (reason = 'api_call') => {
        await this.ensureRunStillRunning(runId);
        // Tách riêng delay theo kênh để có thể giảm tốc độ chờ cho Zalo
        // mà không làm thay đổi nhịp gửi email đã cấu hình.
        const isZaloDelay = String(reason || '').toLowerCase().includes('zalo');
        const minDelayMs = isZaloDelay ? ZALO_API_DELAY_MIN_MS : EMAIL_API_DELAY_MIN_MS;
        const maxDelayMs = isZaloDelay ? ZALO_API_DELAY_MAX_MS : EMAIL_API_DELAY_MAX_MS;
        const delayMs = Math.floor(
          Math.random() * (maxDelayMs - minDelayMs + 1)
        ) + minDelayMs;
        console.log(
          `[CampaignRun][Delay] run=${runId} reason=${reason} random_delay_ms=${delayMs}`
        );
        await sleepWithRunCheck(delayMs);
      };
      /**
       * Tính toán các tham số rate-limit cho từng kênh Zalo.
       *
       * Luồng hoạt động:
       * 1. Lấy default chung (100 tin/giờ, 20–50s).
       * 2. Nếu có override theo kênh thì dùng override.
       * 3. Tương thích ngược cho Zalo cá nhân: nếu còn cấu hình `ZALO_PERSONAL_BLOCK_*` thì map sang limit/window.
       * 4. Với kênh cá nhân: nếu `accountHint` có cột override từ `zalo_settings` thì ghi đè limit/delay cho đúng TK.
       *
       * @param {'zalo_personal'|'zalo_group'|'zalo_friend_request'} channel
       * @param {object|null} [accountHint] bản ghi tài khoản từ `getCampaignZaloAccount` (optional fields override)
       * @returns {{limitPerWindow: number, windowMs: number, minDelayMs: number, maxDelayMs: number}}
       */
      const resolveZaloOutboundPolicy = (channel, accountHint = null) =>
        this.zaloRateLimiter.resolveOutboundPolicy(channel, accountHint);
      /**
       * Nếu đang trong khung giờ yên lặng (mặc định 23:00–06:00), trả về mốc thời gian được phép gửi tiếp theo.
       * Giờ trên đồng hồ Việt Nam: cộng offset +7 rồi đọc getUTC* — không dùng múi giờ OS/Node, không phải “23h–6h UTC”.
       *
       * @param {number} nowMs
       * @returns {number|null} epoch ms của quietEnd (giờ VN) kế tiếp, hoặc null nếu không bị chặn.
       */
      const computeNextAllowedZaloSendAtByQuietHours = (nowMs) =>
        this.zaloRateLimiter.computeNextAllowedSendAtByQuietHours(nowMs);
      const enforceZaloOutboundPolicyBeforeSend = async ({
        accountId,
        channel,
        zaloAccountPolicyHint = null,
        requiresPhoneLookup = true,
      }) => {
        // Giới hạn gửi/ngày do NGƯỜI DÙNG tự đặt cho TÀI KHOẢN — khác policy theo GIỜ dưới đây
        // (PLAN_GIOI_HAN_GUI_THEO_NGAY_2026-09-22 Việc 4). Đọc từ CHÍNH account model đã nạp sẵn
        // (zaloAccountPolicyHint.userDailySendLimit, map từ zalo_settings.user_daily_send_limit ở
        // mapCampaignZaloAccount()) — không tra thêm DB mỗi tin, không unconditional query mới
        // trong hot path (11 unit spec không mock repository/DB mới đã đỏ khi thử cách đó).
        // zalo_friend_request/zalo_group trước PR này KHÔNG truyền hint — đã bổ sung ở 2 lời gọi
        // enforceZaloOutboundPolicyBeforeSend bên dưới; an toàn vì resolveOutboundPolicy() chỉ đọc
        // field giờ/tài khoản của hint khi channel === 'zalo_personal' (zaloRateLimiter.js), nên 2
        // kênh kia không bị ảnh hưởng bởi việc giờ có thêm hint.
        const dailyLimit = zaloAccountPolicyHint?.userDailySendLimit ?? null;
        const dailyCheck = await checkAccountDailyLimit({ channel: 'zalo', accountId, limit: dailyLimit });
        if (!dailyCheck.allowed) {
          const waitMs = Math.max(0, dailyCheck.resetAt.getTime() - Date.now());
          // reason PHẢI giữ tiền tố `plan_quota_` — notifyCampaignQuotaPaused() bỏ qua âm thầm
          // (không gửi mail) mọi reason không bắt đầu bằng `plan_quota` (isPlanQuotaReason()).
          // Dùng đúng chuỗi 'account_daily' như lệnh giao ghi sẽ làm khách không nhận được thông
          // báo tạm dừng nào cả — phát hiện lúc đọc campaignQuotaPauseNotify.util.js, không có
          // trong plan gốc.
          await this.persistQuotaDeferYieldSlot({
            runId,
            campaignId,
            waitMs,
            reason: 'plan_quota_account_daily',
          });
        }
        return this.zaloRateLimiter.enforceOutboundPolicyBeforeSend({
          accountId,
          channel,
          zaloAccountPolicyHint,
          requiresPhoneLookup,
          yieldOrSleep: yieldOrSleepZaloOutboundWait,
          sleepWithRunCheck,
          ensureRunStillRunning: () => this.ensureRunStillRunning(runId),
          runId,
        });
      };
      /**
       * Ghi nhận một lần gửi thành công để tính quota theo giờ.
       *
       * @param {object} input
       * @param {string|number} input.accountId
       * @param {'zalo_personal'|'zalo_group'|'zalo_friend_request'} input.channel
       * @param {object|null} [input.zaloAccountPolicyHint] gợi ý policy theo từng TK (cá nhân)
       */
      const markZaloOutboundSuccess = ({ accountId, channel, zaloAccountPolicyHint = null }) =>
        this.zaloRateLimiter.markOutboundSuccess({ accountId, channel, zaloAccountPolicyHint });
      /**
       * Chờ ngẫu nhiên 0.25-1.25 giây giữa 2 lần gửi nhóm trong cùng một template step.
       *
       * @param {string} reason ngữ cảnh để log debug
       * @returns {Promise<void>}
       */
      const waitRandomZaloGroupTemplateDelay = async (reason = 'zalo_group_template_step') => {
        await this.ensureRunStillRunning(runId);
        const delayMs = Math.floor(
          Math.random() * (ZALO_GROUP_TEMPLATE_DELAY_MAX_MS - ZALO_GROUP_TEMPLATE_DELAY_MIN_MS + 1)
        ) + ZALO_GROUP_TEMPLATE_DELAY_MIN_MS;
        console.log(
          `[CampaignRun][Delay] run=${runId} reason=${reason} random_delay_ms=${delayMs}`
        );
        await sleepWithRunCheck(delayMs);
      };
      const shouldApplyRandomDelayInContinuous = () => this.CONTINUOUS_RANDOM_DELAY_ENABLED;
      /**
       * Chạy danh sách task theo batch song song có giới hạn.
       * Dùng cho continuous mode để tăng tốc gửi nhiều recipient nhưng vẫn kiểm soát tải.
       *
       * Luồng hoạt động:
       * 1. Chia toàn bộ input thành từng batch theo `concurrency`.
       * 2. Trong mỗi batch chạy song song bằng Promise.all.
       * 3. Chờ batch hiện tại xong mới chuyển batch tiếp theo để tránh bùng nổ tài nguyên.
       *
       * @param {object} input
       * @param {Array<any>} input.items danh sách phần tử cần xử lý
       * @param {number} input.concurrency số lượng xử lý song song tối đa mỗi batch
       * @param {(item: any) => Promise<void>} input.handler hàm xử lý từng phần tử
       * @returns {Promise<void>}
       */
      const runTasksWithConcurrency = async ({ items = [], concurrency = 1, handler }) => {
        const sourceItems = Array.isArray(items) ? items : [];
        const safeConcurrency = Math.max(1, Number.parseInt(concurrency, 10) || 1);
        for (let index = 0; index < sourceItems.length; index += safeConcurrency) {
          const batch = sourceItems.slice(index, index + safeConcurrency);
          await Promise.all(
            batch.map(async (item) => {
              await handler(item);
            })
          );
        }
      };
      const unitToMs = (unit) => {
        if (unit === 'hours') return 60 * 60 * 1000;
        if (unit === 'days') return 24 * 60 * 60 * 1000;
        return 60 * 1000;
      };
      /**
       * Wait until configured schedule point and return computed target time.
       * Use scheduled time anchors instead of completion time to avoid cumulative drift.
       *
       * @param {object} input
       * @param {number} input.scheduleStartAt
       * @param {number} input.previousStepTargetAt
       * @param {object} input.step
       * @param {string} input.channel
       * @param {string} input.recipientKey
       * @param {number} input.stepIndex
       * @returns {Promise<number>}
       */
      const waitForScheduledStep = async ({
        scheduleStartAt,
        previousStepTargetAt,
        step,
        channel,
        recipientKey,
        stepIndex,
      }) => {
        const delayMs = Math.max(0, parseInt(step?.delayValue || 0, 10)) * unitToMs(step?.delayUnit || 'minutes');
        const delayFrom = String(step?.delayFrom || 'start').trim() === 'prev' ? 'prev' : 'start';
        const baseTime = delayFrom === 'prev' ? previousStepTargetAt : scheduleStartAt;
        const targetTime = baseTime + delayMs;
        const waitMs = Math.max(0, targetTime - Date.now());
        if (waitMs > 0) {
          if (
            !isContinuousMode
            && waitMs >= this.NON_CONTINUOUS_YIELD_SLOT_MIN_WAIT_MS
          ) {
            await this.persistRunDeferYieldSlot({
              runId,
              campaignId,
              waitMs,
              reason: `scheduled_step_${String(channel || 'unknown')}_${Number.parseInt(stepIndex, 10) || 0}`,
              untilKey: 'nonContinuousDeferredUntil',
              reasonKey: 'nonContinuousDeferredReason',
              atKey: 'nonContinuousDeferredAt',
              label: 'Non-continuous step',
            });
          }
          console.log(
            `[CampaignRun][Schedule] run=${runId} channel=${channel} recipient=${recipientKey} ` +
            `step=${stepIndex} wait_ms=${waitMs} delay_from=${delayFrom} delay_ms=${delayMs}`
          );
          await sleepWithRunCheck(waitMs);
        }
        return targetTime;
      };
      let isContinuousMode = false;
      let resumeFromRunId = null;
      let configuredContinuousPollIntervalMs = null;
      const localRecipientProgress = new Map();
      const resumedRecipientProgress = new Map();
      let isRecipientLedgerTableAvailable = true;
      const buildRecipientLedgerKey = ({ nodeId, channel, recipientKey }) =>
        `${String(nodeId)}::${String(channel)}::${String(recipientKey || '').trim().toLowerCase()}`;
      /**
       * Cộng total cho người-bước thấy lần đầu VÀ ghi nhớ phần đã cộng cho tới khi họ có dòng sổ cái
       * (upsertRecipientProgress xoá khỏi pendingFirstSightTotals). Khoá chuẩn hoá y hệt sổ cái.
       */
      const countFirstSight = ({ nodeId, channel, recipientKey, n }) => {
        const count = Math.max(0, Number(n) || 0);
        totalRecipients += count;
        const key = buildRecipientLedgerKey({ nodeId, channel, recipientKey });
        pendingFirstSightTotals.set(key, (pendingFirstSightTotals.get(key) || 0) + count);
      };
      const createEmptyRecipientProgress = () => ({
        lastCompletedStep: 0,
        isFullyCompleted: false,
        firstSentAt: null,
        lastCompletedAt: null,
        nextDueAt: null,
        retryCount: 0,
        /** Số lần gửi Zalo thất bại liên tiếp (continuous), lưu trong meta ledger. */
        zaloSendFailureCount: 0,
        /** PR-2 — số lần gửi email thất bại liên tiếp (continuous), cùng khuôn zaloSendFailureCount. */
        emailSendFailureCount: 0,
        // Chỉ có khi state đến từ PostgreSQL. Dùng để chặn callback cũ ghi lùi cache.
        updatedAt: null,
      });
      /**
       * Read recipient step progress from DB ledger; fallback to in-memory map when table not present.
       *
       * @param {object} input
       * @param {number|string} input.nodeId
       * @param {string} input.channel
       * @param {string} input.recipientKey
       * @returns {Promise<{lastCompletedStep:number,isFullyCompleted:boolean}>}
       */
      const getRecipientProgress = async ({ nodeId, channel, recipientKey }) => {
        const safeRecipientKey = String(recipientKey || '').trim().toLowerCase();
        if (!safeRecipientKey) return createEmptyRecipientProgress();
        const localKey = buildRecipientLedgerKey({ nodeId, channel, recipientKey: safeRecipientKey });
        if (localRecipientProgress.has(localKey)) {
          return localRecipientProgress.get(localKey) || createEmptyRecipientProgress();
        }
        if (resumedRecipientProgress.has(localKey)) {
          return resumedRecipientProgress.get(localKey) || createEmptyRecipientProgress();
        }
        if (!isRecipientLedgerTableAvailable) return createEmptyRecipientProgress();
        try {
          const progressRow = await recipientLedgerRepository.getRecipientProgress({
            runId,
            nodeId,
            channel,
            recipientKey: safeRecipientKey,
          });
          if (!progressRow) {
            if (Number.isFinite(resumeFromRunId) && resumeFromRunId > 0) {
              const resumeRow = await recipientLedgerRepository.getRecipientProgress({
                runId: resumeFromRunId,
                nodeId,
                channel,
                recipientKey: safeRecipientKey,
              });
              if (resumeRow) {
                const resumeMeta = resumeRow.meta || {};
                const resumedProgress = {
                  lastCompletedStep: Number.parseInt(resumeRow.last_completed_step, 10) || 0,
                  isFullyCompleted: Boolean(resumeRow.is_fully_completed),
                  firstSentAt: resumeMeta?.firstSentAt || null,
                  lastCompletedAt: resumeMeta?.lastCompletedAt || null,
                  nextDueAt: resumeMeta?.nextDueAt || null,
                  retryCount: Math.max(0, Number.parseInt(resumeMeta?.retryCount, 10) || 0),
                  zaloSendFailureCount: Math.max(0, Number.parseInt(resumeMeta?.zaloSendFailureCount, 10) || 0),
                  emailSendFailureCount: Math.max(0, Number.parseInt(resumeMeta?.emailSendFailureCount, 10) || 0),
                  updatedAt: resumeRow.updated_at || null,
                  updatedAtEpochUs: resumeRow.updated_at_epoch_us ?? null,
                };
                resumedRecipientProgress.set(localKey, resumedProgress);
                return resumedProgress;
              }
            }
            return createEmptyRecipientProgress();
          }
          const meta = progressRow.meta || {};
          const currentProgress = {
            lastCompletedStep: Number.parseInt(progressRow.last_completed_step, 10) || 0,
            isFullyCompleted: Boolean(progressRow.is_fully_completed),
            firstSentAt: meta?.firstSentAt || null,
            lastCompletedAt: meta?.lastCompletedAt || null,
            nextDueAt: meta?.nextDueAt || null,
            retryCount: Math.max(0, Number.parseInt(meta?.retryCount, 10) || 0),
            zaloSendFailureCount: Math.max(0, Number.parseInt(meta?.zaloSendFailureCount, 10) || 0),
            emailSendFailureCount: Math.max(0, Number.parseInt(meta?.emailSendFailureCount, 10) || 0),
            updatedAt: progressRow.updated_at || null,
            updatedAtEpochUs: progressRow.updated_at_epoch_us ?? null,
          };
          localRecipientProgress.set(localKey, currentProgress);
          return currentProgress;
        } catch (error) {
          if (String(error?.code || '') === '42P01' || String(error?.code || '') === '42703') {
            isRecipientLedgerTableAvailable = false;
            return createEmptyRecipientProgress();
          }
          throw error;
        }
      };
      /**
       * Ghi/ghi đè tiến độ recipient vào ledger DB (và map bộ nhớ khi không có bảng).
       *
       * Luồng hoạt động:
       * 1. Merge `meta` mới với bản ghi cũ theo `||` (jsonb).
       * 2. Khi lên lịch retry SMTP rate-limit: truyền `retryCount` để lưu vào meta.
       * 3. Khi hoàn thành bước (sang template kế / kết thúc chuỗi): bật `removeRetryCountFromMeta`
       *    để gỡ hẳn khóa `retryCount` khỏi jsonb — tránh sót giá trị cũ sau merge.
       *
       * @param {object} input
       * @param {number|string} input.nodeId
       * @param {string} input.channel
       * @param {string} input.recipientKey
       * @param {number} input.completedStep
       * @param {number} input.totalSteps
       * @param {number|null} [input.retryCount] số lần retry SMTP đang theo dõi cho recipient (dùng cho email)
       * @param {boolean} [input.removeRetryCountFromMeta] khi true: sau merge meta sẽ gỡ khóa `retryCount` khỏi jsonb (hoàn thành bước / sang template kế)
       * @param {number|null} [input.zaloSendFailureCount] đếm lỗi gửi Zalo liên tiếp (continuous); null = không ghi đè khóa trong payload merge
       * @param {string|null} [input.zaloAbandonReason] lý do chốt recipient sau quá giới hạn lỗi (vd. max_send_failures)
       * @param {boolean} [input.removeZaloFailureFromMeta] khi true: gỡ `zaloSendFailureCount` và `zaloAbandonReason` khỏi meta (gửi Zalo thành công)
       * @param {string|null} [input.lastFailureReason] mã lý do lần gửi Zalo hỏng gần nhất, đã chuẩn hoá
       *   (invalid_format/stranger_blocked/not_found/rate_limited/unknown — cùng bộ mã với
       *   zalo_unreachable_phones.reason). Ghi đè mỗi lần hỏng, KHÔNG cộng dồn thành nhiều dòng.
       *   Bị gỡ cùng zaloSendFailureCount khi removeZaloFailureFromMeta=true (gửi lại thành công).
       * @param {string|null} [input.lastFailureAt] thời điểm ghi nhận lastFailureReason (ISO string)
       * @returns {Promise<void>}
       */
      const upsertRecipientProgress = async ({
        nodeId,
        channel,
        recipientKey,
        completedStep,
        totalSteps,
        firstSentAt = null,
        lastCompletedAt = null,
        nextDueAt = null,
        retryCount = null,
        removeRetryCountFromMeta = false,
        zaloSendFailureCount = null,
        zaloAbandonReason = null,
        removeZaloFailureFromMeta = false,
        emailSendFailureCount = null,
        emailAbandonReason = null,
        removeEmailFailureFromMeta = false,
        lastFailureReason = null,
        lastFailureAt = null,
      }) => {
        const safeRecipientKey = String(recipientKey || '').trim().toLowerCase();
        if (!safeRecipientKey) return;
        const safeCompletedStep = Math.max(0, Number.parseInt(completedStep, 10) || 0);
        const safeTotalSteps = Math.max(1, Number.parseInt(totalSteps, 10) || 1);
        const isFullyCompleted = safeCompletedStep >= safeTotalSteps;
        const localKey = buildRecipientLedgerKey({ nodeId, channel, recipientKey: safeRecipientKey });
        // Khi hoàn thành bước: đồng bộ bộ nhớ về 0 để smtpLimitRetryCount không kéo dài sang template kế.
        const resolvedRetryCount = removeRetryCountFromMeta
          ? 0
          : Math.max(0, Number.parseInt(retryCount, 10) || 0);
        const prevMem = localRecipientProgress.get(localKey) || createEmptyRecipientProgress();
        let resolvedZaloFail = prevMem.zaloSendFailureCount || 0;
        if (removeZaloFailureFromMeta) {
          resolvedZaloFail = 0;
        } else if (Number.isFinite(Number.parseInt(zaloSendFailureCount, 10))) {
          resolvedZaloFail = Math.max(0, Number.parseInt(zaloSendFailureCount, 10) || 0);
        }
        let resolvedEmailFail = prevMem.emailSendFailureCount || 0;
        if (removeEmailFailureFromMeta) {
          resolvedEmailFail = 0;
        } else if (Number.isFinite(Number.parseInt(emailSendFailureCount, 10))) {
          resolvedEmailFail = Math.max(0, Number.parseInt(emailSendFailureCount, 10) || 0);
        }
        const memRow = {
          lastCompletedStep: safeCompletedStep,
          isFullyCompleted,
          firstSentAt,
          lastCompletedAt,
          nextDueAt,
          retryCount: resolvedRetryCount,
          zaloSendFailureCount: resolvedZaloFail,
          emailSendFailureCount: resolvedEmailFail,
          updatedAt: null,
        };
        const cacheRecipientProgress = (progress) => {
          const currentLocal = localRecipientProgress.get(localKey);
          if (shouldReplaceRecipientProgressCache(currentLocal, progress)) {
            localRecipientProgress.set(localKey, progress);
          }

          // `resumedRecipientProgress` chỉ là fallback khi run hiện tại chưa
          // có row local. Không cho callback cũ làm lùi state đã quan sát.
          const currentResumed = resumedRecipientProgress.get(localKey);
          if (shouldReplaceRecipientProgressCache(currentResumed, progress)) {
            resumedRecipientProgress.set(localKey, progress);
          }
        };

        // Các môi trường legacy chưa có bảng ledger chỉ có thể dựa vào memory.
        if (!isRecipientLedgerTableAvailable) {
          cacheRecipientProgress(memRow);
          return;
        }
        try {
          const metaPayload = {
            ...(firstSentAt ? { firstSentAt } : {}),
            ...(lastCompletedAt ? { lastCompletedAt } : {}),
            ...(nextDueAt ? { nextDueAt } : {}),
            ...(Number.isFinite(Number.parseInt(retryCount, 10))
              ? { retryCount: Math.max(0, Number.parseInt(retryCount, 10) || 0) }
              : {}),
            ...(Number.isFinite(Number.parseInt(zaloSendFailureCount, 10))
              ? { zaloSendFailureCount: Math.max(0, Number.parseInt(zaloSendFailureCount, 10) || 0) }
              : {}),
            ...(zaloAbandonReason && String(zaloAbandonReason).trim()
              ? { zaloAbandonReason: String(zaloAbandonReason).trim() }
              : {}),
            ...(Number.isFinite(Number.parseInt(emailSendFailureCount, 10))
              ? { emailSendFailureCount: Math.max(0, Number.parseInt(emailSendFailureCount, 10) || 0) }
              : {}),
            ...(emailAbandonReason && String(emailAbandonReason).trim()
              ? { emailAbandonReason: String(emailAbandonReason).trim() }
              : {}),
            ...(lastFailureReason && String(lastFailureReason).trim()
              ? {
                lastFailureReason: String(lastFailureReason).trim(),
                lastFailureAt: lastFailureAt || new Date().toISOString(),
              }
              : {}),
          };
          const persistedRow = await recipientLedgerRepository.upsertRecipientProgress({
            runId,
            campaignId,
            nodeId,
            channel,
            recipientKey: safeRecipientKey,
            completedStep: safeCompletedStep,
            isFullyCompleted,
            metaPayload,
            removeRetryCountFromMeta,
            removeZaloFailureFromMeta,
            removeEmailFailureFromMeta,
          });

          // PostgreSQL là arbiter cho out-of-order writes. Chỉ cập nhật cache sau
          // commit và luôn dùng state RETURNING; nếu stale write bị DB từ chối,
          // worker hiện tại không được đọc lại payload lùi bước của chính nó.
          const persistedMeta = persistedRow?.meta || {};
          cacheRecipientProgress(persistedRow
            ? {
              lastCompletedStep: Math.max(0, Number.parseInt(persistedRow.last_completed_step, 10) || 0),
              isFullyCompleted: Boolean(persistedRow.is_fully_completed),
              firstSentAt: persistedMeta.firstSentAt || null,
              lastCompletedAt: persistedMeta.lastCompletedAt || null,
              nextDueAt: persistedMeta.nextDueAt || null,
              retryCount: Math.max(0, Number.parseInt(persistedMeta.retryCount, 10) || 0),
              zaloSendFailureCount: Math.max(0, Number.parseInt(persistedMeta.zaloSendFailureCount, 10) || 0),
              emailSendFailureCount: Math.max(0, Number.parseInt(persistedMeta.emailSendFailureCount, 10) || 0),
              updatedAt: persistedRow.updated_at || null,
              updatedAtEpochUs: persistedRow.updated_at_epoch_us ?? null,
            }
            : memRow);
          // Đã có dòng sổ cái thật → lượt resume sẽ thấy updatedAt !== null, không còn "chờ cộng".
          pendingFirstSightTotals.delete(localKey);
        } catch (error) {
          if (String(error?.code || '') === '42P01' || String(error?.code || '') === '42703') {
            isRecipientLedgerTableAvailable = false;
            cacheRecipientProgress(memRow);
            return;
          }
          throw error;
        }
      };
      /**
       * Chuẩn hóa thời gian về ISO múi giờ Hà Nội (+07:00) để lưu metadata nhất quán.
       *
       * Luồng hoạt động:
       * 1. Parse đầu vào về mốc thời gian hợp lệ (ms).
       * 2. Dịch mốc UTC sang múi giờ cố định +07:00.
       * 3. Trả về chuỗi ISO có hậu tố `+07:00`.
       *
       * @param {string|number|Date} [input]
       * @returns {string|null}
       */
      const toHoChiMinhIso = (input = Date.now()) => {
        const baseDate = input instanceof Date ? input : new Date(input);
        if (Number.isNaN(baseDate.getTime())) return null;
        const utcPlusSevenOffsetMs = 7 * 60 * 60 * 1000;
        const shiftedDate = new Date(baseDate.getTime() + utcPlusSevenOffsetMs);
        const year = shiftedDate.getUTCFullYear();
        const month = String(shiftedDate.getUTCMonth() + 1).padStart(2, '0');
        const day = String(shiftedDate.getUTCDate()).padStart(2, '0');
        const hour = String(shiftedDate.getUTCHours()).padStart(2, '0');
        const minute = String(shiftedDate.getUTCMinutes()).padStart(2, '0');
        const second = String(shiftedDate.getUTCSeconds()).padStart(2, '0');
        const millisecond = String(shiftedDate.getUTCMilliseconds()).padStart(3, '0');
        return `${year}-${month}-${day}T${hour}:${minute}:${second}.${millisecond}+07:00`;
      };
      const computeStepDueAt = ({
        steps = [],
        completedStep = 0,
        firstSentAt = null,
        lastCompletedAt = null,
        sendMode = 'all',
      }) => {
        const safeCompletedStep = Math.max(0, Number.parseInt(completedStep, 10) || 0);
        if (safeCompletedStep >= steps.length) return null;
        if (sendMode !== 'schedule') return toHoChiMinhIso();
        const nextStep = steps[safeCompletedStep];
        const delayMs = Math.max(0, parseInt(nextStep?.delayValue || 0, 10)) * unitToMs(nextStep?.delayUnit || 'minutes');
        const delayFrom = String(nextStep?.delayFrom || 'start').trim() === 'prev' ? 'prev' : 'start';
        const baseTimestamp = delayFrom === 'prev'
          ? (lastCompletedAt ? Date.parse(lastCompletedAt) : Date.now())
          : (firstSentAt ? Date.parse(firstSentAt) : Date.now());
        return toHoChiMinhIso(baseTimestamp + delayMs);
      };
      /**
       * Đánh giá trạng thái đến hạn của `nextDueAt` để dùng chung cho mọi channel.
       *
       * Luồng hoạt động:
       * 1. Nếu chưa có `nextDueAt` thì cho phép chạy ngay (step đầu hoặc không có delay).
       * 2. Nếu parse được timestamp thì chỉ cho chạy khi `Date.now() >= nextDueAt`.
       * 3. Nếu `nextDueAt` sai định dạng, chặn xử lý để tránh gửi sớm ngoài lịch.
       *
       * @param {string|null|undefined} nextDueAt mốc chạy tiếp theo lưu trong recipient ledger
       * @returns {{hasDueAt: boolean, nextDueAtMs: number|null, isDueNow: boolean}}
       */
      const resolveNextDueAtStatus = (nextDueAt) => {
        const normalizedNextDueAt = String(nextDueAt || '').trim();
        if (!normalizedNextDueAt) {
          return {
            hasDueAt: false,
            nextDueAtMs: null,
            isDueNow: true,
          };
        }
        const nextDueAtMs = Date.parse(normalizedNextDueAt);
        if (!Number.isFinite(nextDueAtMs)) {
          console.warn(
            `[CampaignRun][Schedule] run=${runId} invalid_next_due_at=${normalizedNextDueAt}`
          );
          return {
            hasDueAt: true,
            nextDueAtMs: null,
            isDueNow: false,
          };
        }
        return {
          hasDueAt: true,
          nextDueAtMs,
          isDueNow: nextDueAtMs <= Date.now(),
        };
      };
      const shouldProcessRecipientStep = ({
        progress = null,
        stepIndex = 0,
        totalSteps = 1,
      }) => {
        const safeTotalSteps = Math.max(1, Number.parseInt(totalSteps, 10) || 1);
        const safeProgress = progress && typeof progress === 'object'
          ? progress
          : createEmptyRecipientProgress();
        const nextStepIndex = Math.max(0, Number.parseInt(safeProgress.lastCompletedStep, 10) || 0);
        if (safeProgress.isFullyCompleted || nextStepIndex >= safeTotalSteps) return false;
        // Chặn xử lý sớm khi recipient đang có mốc nextDueAt trong tương lai.
        // Đây là guard dùng chung cho cả luồng resume one-shot để không gửi retry trước hạn.
        const dueStatus = resolveNextDueAtStatus(safeProgress?.nextDueAt);
        if (!dueStatus.isDueNow) {
          return false;
        }
        return nextStepIndex === Math.max(0, Number.parseInt(stepIndex, 10) || 0);
      };
      /**
       * Ghi nhận một recipient đã hoàn tất step thành công để lần chạy sau chỉ gửi step tiếp theo.
       *
       * Luồng hoạt động:
       * 1. Chuẩn hóa thời điểm hoàn tất hiện tại theo ISO +07.
       * 2. Tính `nextDueAt` dựa theo `sendMode` và delay cấu hình.
       * 3. Upsert vào `campaign_run_recipient_steps` cùng `id_run` hiện tại.
       *
       * @param {object} input
       * @param {number|string} input.nodeId
       * @param {string} input.channel
       * @param {string} input.recipientKey
       * @param {number} input.completedStep
       * @param {number} input.totalSteps
       * @param {{firstSentAt?: string|null}} [input.progress]
       * @param {Array<object>} [input.steps]
       * @param {string} [input.sendMode]
       * @param {Date|number|null} [input.completedAtOverride] PR-7b — dùng giờ gửi của dòng cũ
       *   (đồng bộ liên-run) thay vì "bây giờ", để mốc bước sau tính đúng theo lúc đã gửi thật.
       * @returns {Promise<void>}
       */
      const markRecipientStepCompleted = async ({
        nodeId,
        channel,
        recipientKey,
        completedStep,
        totalSteps,
        progress = null,
        steps = [],
        sendMode = 'all',
        completedAtOverride = null,
      }) => {
        const completedAtIso = completedAtOverride ? toHoChiMinhIso(completedAtOverride) : toHoChiMinhIso();
        const firstSentAt = progress?.firstSentAt || completedAtIso;
        const dueStatus = resolveNextDueAtStatus(progress?.nextDueAt);
        if (
          String(sendMode || '').trim() === 'schedule'
          && dueStatus.hasDueAt
          && dueStatus.nextDueAtMs !== null
          && dueStatus.nextDueAtMs <= Date.now()
        ) {
          const driftStepKey = [
            String(nodeId || ''),
            String(channel || ''),
            String(Number.parseInt(completedStep, 10) || 0),
          ].join('::');
          if (!recordedScheduleDriftStepKeys.has(driftStepKey)) {
            recordedScheduleDriftStepKeys.add(driftStepKey);
            await this.recordScheduleDrift({
              runId,
              expectedAt: progress.nextDueAt,
              actualAt: new Date(),
              reason: `recipient_step_${String(channel || 'unknown')}`,
              resumedBy: resumeContext?.resumedBy || 'campaign_run',
              step: completedStep,
            });
          }
        }
        const nextDueAt = computeStepDueAt({
          steps,
          completedStep,
          firstSentAt,
          lastCompletedAt: completedAtIso,
          sendMode,
        });
        const zaloChannels = new Set(['zalo_personal', 'zalo_group', 'zalo_friend_request']);
        await upsertRecipientProgress({
          nodeId,
          channel,
          recipientKey,
          completedStep,
          totalSteps,
          firstSentAt,
          lastCompletedAt: completedAtIso,
          nextDueAt,
          removeRetryCountFromMeta: true,
          removeZaloFailureFromMeta: zaloChannels.has(String(channel || '').trim()),
        });
      };
      /**
       * Nếu email_messages đã có bản ghi gửi thành công cho cùng run + chiến dịch + bước + người nhận
       * nhưng ledger (campaign_run_recipient_steps) chưa kịp cập nhật: chỉ đồng bộ ledger, không gửi SMTP lại.
       *
       * Luồng hoạt động:
       * 1. Tra cứu email_messages theo id_run, id_campaign, email_step, recipient (không lọc id_node).
       * 2. Nếu có → gọi markRecipientStepCompleted cho đúng node hiện tại (ledger vẫn theo id_node).
       * 3. Trả về true để caller bỏ qua sendEmailWithLogging.
       *
       * @param {object} input
       * @param {number|string} input.nodeId id node send_email
       * @param {string} input.recipientEmail email người nhận (đã lowercase tốt nhất)
       * @param {number} input.emailStepOneBased thứ tự bước 1-based
       * @param {number} input.totalSteps tổng bước trong node
       * @param {object|null} input.progress tiến độ ledger hiện tại
       * @param {Array<object>} input.scheduleSteps mảng bước (delay lịch)
       * @param {string} input.sendMode chế độ gửi node
       * @returns {Promise<boolean>} true nếu đã đồng bộ và cần bỏ qua gửi
       */
      const trySyncLedgerFromExistingEmailMessage = async ({
        nodeId,
        recipientEmail,
        emailStepOneBased,
        totalSteps,
        progress,
        scheduleSteps,
        sendMode,
      }) => {
        const nid = Number.parseInt(nodeId, 10);
        const step = Math.max(1, Number.parseInt(emailStepOneBased, 10) || 1);
        const safeTotal = Math.max(1, Number.parseInt(totalSteps, 10) || 1);
        const emailKey = String(recipientEmail || '').trim().toLowerCase();
        if (!Number.isFinite(nid) || !emailKey || !runId || !campaignId) return false;
        let existing = await emailSettingsRepository.findExistingSentCampaignEmail({
          runId,
          campaignId,
          recipientEmail: emailKey,
          emailStep: step,
        });
        // PR-7b (SỬA 27/09 lần 3) — không thấy cùng-run thì tra RUN KHÁC trong cửa sổ
        // CAMPAIGN_CROSS_RUN_DEDUPE_HOURS (0 = tắt). Khoá LUÔN có id_node — lưu flow đổi id_node =
        // "đổi ý" (nội dung mới, cố ý), không phải trùng; chỉ dừng lượt rồi tạo lượt mới ngay
        // (cùng id_node) mới bị coi là trùng.
        let isCrossRun = false;
        if (!existing && this.CAMPAIGN_CROSS_RUN_DEDUPE_HOURS > 0) {
          existing = await emailSettingsRepository.findExistingSentCampaignEmailCrossRun({
            ownRunId: runId,
            campaignId,
            nodeId: nid,
            recipientEmail: emailKey,
            emailStep: step,
            windowHours: this.CAMPAIGN_CROSS_RUN_DEDUPE_HOURS,
          });
          isCrossRun = Boolean(existing);
        }
        if (!existing) return false;
        await markRecipientStepCompleted({
          nodeId: nid,
          channel: 'email',
          recipientKey: emailKey,
          completedStep: step,
          totalSteps: safeTotal,
          progress,
          steps: Array.isArray(scheduleSteps) ? scheduleSteps : [],
          sendMode: String(sendMode || 'all').trim(),
          completedAtOverride: isCrossRun ? existing.sent_at_tz : null,
        });
        if (isCrossRun) {
          console.info(
            `[CampaignRun][CrossRunDedupe] run=${runId} node=${nid} channel=email email=${emailKey} step=${step} `
            + `run_cu=${existing.id_run} gio_gui=${existing.sent_at_tz.toISOString()} `
            + `id_email_message=${existing.id} — đồng bộ ledger liên-run, bỏ qua gửi lại`
          );
        } else {
          console.info(
            `[CampaignRun][EmailDedupe] run=${runId} node=${nid} email=${emailKey} step=${step} `
            + `id_email_message=${existing.id} — đồng bộ ledger, bỏ qua gửi lại`
          );
        }
        return true;
      };
      /**
       * Nếu zalo_messages đã ghi gửi thành công nhưng ledger chưa cập nhật: đồng bộ ledger, không gửi Zalo lại.
       *
       * @param {object} input
       * @param {number|string} input.nodeId
       * @param {string} input.channel zalo_personal | zalo_group | zalo_friend_request
       * @param {string} input.recipientKey
       * @param {number} input.zaloStepOneBased thứ tự bước 1-based
       * @param {number} input.totalSteps
       * @param {object|null} input.progress
       * @param {Array<object>} input.scheduleSteps
       * @param {string} input.sendMode
       * @returns {Promise<boolean>}
       */
      const trySyncLedgerFromExistingZaloMessage = async ({
        nodeId,
        channel,
        recipientKey,
        zaloStepOneBased,
        totalSteps,
        progress,
        scheduleSteps,
        sendMode,
      }) => {
        const nid = Number.parseInt(nodeId, 10);
        const step = Math.max(1, Number.parseInt(zaloStepOneBased, 10) || 1);
        const safeTotal = Math.max(1, Number.parseInt(totalSteps, 10) || 1);
        const safeChannel = String(channel || '').trim();
        const recipient = String(recipientKey || '').trim();
        if (!Number.isFinite(nid) || !safeChannel || !recipient || !runId || !campaignId) return false;
        let existing = await zaloMessageRepository.findExistingSentCampaignZaloMessage({
          runId,
          campaignId,
          channel: safeChannel,
          recipientKey: recipient,
          zaloStep: step,
        });
        // PR-7b (SỬA 27/09 lần 3) — không thấy cùng-run thì tra RUN KHÁC trong cửa sổ
        // CAMPAIGN_CROSS_RUN_DEDUPE_HOURS (0 = tắt). Khoá LUÔN có id_node — lưu flow đổi id_node =
        // "đổi ý" (nội dung mới, cố ý), không phải trùng; chỉ dừng lượt rồi tạo lượt mới ngay
        // (cùng id_node) mới bị coi là trùng.
        let isCrossRun = false;
        if (!existing && this.CAMPAIGN_CROSS_RUN_DEDUPE_HOURS > 0) {
          existing = await zaloMessageRepository.findExistingSentCampaignZaloMessageCrossRun({
            ownRunId: runId,
            campaignId,
            nodeId: nid,
            channel: safeChannel,
            recipientKey: recipient,
            zaloStep: step,
            windowHours: this.CAMPAIGN_CROSS_RUN_DEDUPE_HOURS,
          });
          isCrossRun = Boolean(existing);
        }
        if (!existing) return false;
        await markRecipientStepCompleted({
          nodeId: nid,
          channel: safeChannel,
          recipientKey: recipient,
          completedStep: step,
          totalSteps: safeTotal,
          progress,
          steps: Array.isArray(scheduleSteps) ? scheduleSteps : [],
          sendMode: String(sendMode || 'all').trim(),
          completedAtOverride: isCrossRun ? existing.sent_at_tz : null,
        });
        if (isCrossRun) {
          console.info(
            `[CampaignRun][CrossRunDedupe] run=${runId} node=${nid} channel=${safeChannel} `
            + `recipient=${recipient} step=${step} run_cu=${existing.id_run} `
            + `gio_gui=${existing.sent_at_tz.toISOString()} `
            + `id_zalo_message=${existing.id} — đồng bộ ledger liên-run, bỏ qua gửi lại`
          );
        } else {
          console.info(
            `[CampaignRun][ZaloDedupe] run=${runId} node=${nid} channel=${safeChannel} `
            + `recipient=${recipient} step=${step} id_zalo_message=${existing.id} — đồng bộ ledger, bỏ qua gửi lại`
          );
        }
        return true;
      };
      const resolveTemplateVariablesFromMappings = ({
        mappings = [],
        entry = null,
        fallbackNodeId = '',
      }) => {
        const variables = {};
        (Array.isArray(mappings) ? mappings : []).forEach((mapping) => {
          const key = String(mapping?.key || '').trim();
          if (!key) return;
          const sourceType = String(mapping?.sourceType || 'manual').trim() === 'node' ? 'node' : 'manual';
          if (sourceType !== 'node') {
            variables[key] = mapping?.value ?? '';
            return;
          }
          const field = String(mapping?.field || '').trim();
          if (!field) {
            variables[key] = '';
            return;
          }
          const mappingNodeId = String(mapping?.nodeId || fallbackNodeId || '').trim();
          if (!mappingNodeId) {
            variables[key] = entry?.row?.[field] ?? '';
            return;
          }
          const mappingItems = pickNodeItems(mappingNodeId);
          const firstRow = mappingItems[0] || null;
          const useEntryRow = mappingNodeId === String(fallbackNodeId || '').trim();
          const selectedRow = useEntryRow ? (entry?.row || firstRow) : firstRow;
          variables[key] = selectedRow?.[field] ?? '';
        });
        return variables;
      };

      const campaign = await campaignCrudRepository.findCampaignById({
        campaignId,
        isAdmin: true,
        userId: null,
      });
      /** Có node gửi Zalo cá nhân đa tài khoản → runtime bỏ qua lấy danh sách bạn bè. */
      const flowJsonHasZaloPersonalMulti = campaignFlowService.flowJsonHasZaloPersonalMultiAccount(
        campaign?.flow_json
      );
      const runRow = await campaignRunRepository.getRunForExecution(runId);
      // PR-2 — trước đây getRunForExecution() không SELECT total_recipients/skipped_sends nên cả
      // hai luôn về 0 mỗi lượt gọi lại (resume) dù DB đã có giá trị cộng dồn từ lượt trước.
      totalRecipients = Number(runRow?.total_recipients || 0);
      successfulSends = Number(runRow?.successful_sends || 0);
      failedSends = Number(runRow?.failed_sends || 0);
      skippedSends = Number(runRow?.skipped_sends || 0);
      runCountersLoaded = true;
      const runSource = String(runRow?.run_metadata?.source || 'campaign_run').trim() || 'campaign_run';
      const rawAdjacentDelay = Number.parseInt(runRow?.run_metadata?.adjacentZaloNodeDelayMs, 10);
      const adjacentZaloNodeDelayMs = Number.isFinite(rawAdjacentDelay) && rawAdjacentDelay > 0
        ? rawAdjacentDelay
        : 0;
      const rawContinuousMode = runRow?.run_metadata?.continuousMode;
      isContinuousMode = runSource === 'campaign_run'
        && (rawContinuousMode === true || String(rawContinuousMode).trim().toLowerCase() === 'true');
      const rawResumeFromRunId = Number.parseInt(
        runRow?.run_metadata?.resumeFromRunId ?? executionOptions?.resumeFromRunId,
        10
      );
      const effectiveResumeFromRunId = Number.isFinite(rawResumeFromRunId)
        && rawResumeFromRunId > 0
        && rawResumeFromRunId !== Number.parseInt(runId, 10)
        ? rawResumeFromRunId
        : null;
      if (isContinuousMode && effectiveResumeFromRunId !== null) {
        resumeFromRunId = effectiveResumeFromRunId;
      }
      const rawPollIntervalMs = Number.parseInt(runRow?.run_metadata?.pollIntervalMs, 10);
      const rawPollIntervalMinutes = Number.parseInt(
        runRow?.run_metadata?.continuousCycleMinutes
          ?? runRow?.run_metadata?.pollIntervalMinutes,
        10
      );
      if (isContinuousMode && Number.isFinite(rawPollIntervalMs)) {
        configuredContinuousPollIntervalMs = Math.max(60 * 1000, rawPollIntervalMs);
      } else if (isContinuousMode && Number.isFinite(rawPollIntervalMinutes) && rawPollIntervalMinutes > 0) {
        configuredContinuousPollIntervalMs = rawPollIntervalMinutes * 60 * 1000;
      }
      if (isContinuousMode && Number.isFinite(resumeFromRunId)) {
        console.log(`[CampaignRun][Continuous] run=${runId} resume_from_run=${resumeFromRunId}`);
      }
      if (isContinuousMode && Number.isFinite(configuredContinuousPollIntervalMs)) {
        console.log(
          `[CampaignRun][Continuous] run=${runId} configured_poll_ms=${configuredContinuousPollIntervalMs}`
        );
      }
      const trackingBaseUrl = (String(process.env.TRACKING_BASE_URL || '').trim() || 'http://localhost:5000').replace(/\/+$/, '');
      const UTM_SOURCE_BY_ZALO_CHANNEL = {
        personal: 'zalo_person_campaign',
        group: 'zalo_group_campaign',
      };

      /**
       * Chuẩn hóa customer id từ nhiều kiểu output node khác nhau.
       *
       * Luồng hoạt động:
       * 1. Ưu tiên các field thể hiện rõ id khách hàng (`id_customer`, `customer_id`, ...).
       * 2. Chỉ fallback về `row.id` khi row có dấu hiệu là bản ghi của bảng customers.
       * 3. Trả về `null` nếu không parse được số hợp lệ để tránh ghi FK sai vào campaign_executions.
       *
       * @param {Record<string, any>|null} row Dòng dữ liệu đầu ra từ node nguồn.
       * @returns {number|null} ID khách hàng hợp lệ theo bảng customers.
       */
      const extractCustomerIdFromRow = (row) => {
        if (!row || typeof row !== 'object') return null;

        const explicitCandidate = row.id_customer
          ?? row.customer_id
          ?? row.customerId
          ?? row.idCustomer
          ?? row.customer?.id
          ?? null;
        const explicitParsed = Number.parseInt(explicitCandidate, 10);
        if (Number.isFinite(explicitParsed)) return explicitParsed;

        // Chỉ dùng row.id khi row có cấu trúc giống bảng customers để tránh nhầm với id bảng trung gian.
        const isLikelyCustomerRow = row.id_user != null
          || row.email_subscribed != null
          || row.email_hard_bounced != null
          || row.zalo_id != null
          || row.full_name != null
          || row.customer_source != null;
        if (!isLikelyCustomerRow) return null;

        const fallbackParsed = Number.parseInt(row.id, 10);
        return Number.isFinite(fallbackParsed) ? fallbackParsed : null;
      };
      const resolveGroupDisplayName = (groupId, entry = null) => {
        const raw = entry?.row || entry || {};
        const candidate = raw?.groupName
          || raw?.name
          || raw?.group_name
          || raw?.title
          || null;
        const normalized = String(candidate || '').trim();
        if (normalized) return normalized;
        return String(groupId || '').trim() || null;
      };
      const normalizeAttachmentMetadata = (attachments = []) => {
        if (!Array.isArray(attachments) || attachments.length === 0) return [];
        return attachments.map((item) => {
          const source = item && typeof item === 'object' ? item : {};
          const displayName = String(
            source.displayName
            || source.fileName
            || source.name
            || source.originalName
            || source.title
            || source.url
            || 'Tệp đính kèm'
          ).trim();
          return {
            displayName,
            type: String(source.type || source.mediaType || source.mime || source.contentType || '').trim() || null,
            url: String(source.url || source.downloadUrl || source.publicUrl || '').trim() || null,
            storageKey: String(source.key || source.storageKey || source.s3Key || '').trim() || null,
          };
        });
      };
      /**
       * Extract one best-effort email value from source row.
       *
       * @param {Record<string, any>|null} row
       * @returns {string}
       */
      const extractEmailFromEntryRow = (row = null) => {
        if (!row || typeof row !== 'object') return '';
        const candidates = [row.email, row.Email, row.mail, row.contact_email];
        for (const candidate of candidates) {
          const value = String(candidate || '').trim();
          if (!value) continue;
          if (value.includes('@')) return value;
        }
        return '';
      };
      /**
       * Extract one best-effort customer name from source row.
       *
       * @param {Record<string, any>|null} row
       * @returns {string}
       */
      const extractFullNameFromEntryRow = (row = null) => {
        if (!row || typeof row !== 'object') return '';
        const candidates = [row.full_name, row.fullName, row.name, row.customer_name, row.display_name];
        for (const candidate of candidates) {
          const value = String(candidate || '').trim();
          if (value) return value;
        }
        return '';
      };
      /**
       * Chuẩn hóa tên người gửi/tài khoản Zalo để đưa vào payload log.
       *
       * @param {Record<string, any>|null} account tài khoản Zalo đang gửi
       * @returns {string|null}
       */
      const resolveZaloSenderName = (account = null) => {
        if (!account || typeof account !== 'object') return null;
        const candidates = [
          account.displayName,
          account.fullName,
          account.name,
          account.username,
          account.phone,
        ];
        for (const candidate of candidates) {
          const value = String(candidate || '').trim();
          if (value) return value;
        }
        return null;
      };
      /**
       * Best-effort lấy tên Zalo người nhận từ nhiều nguồn dữ liệu khác nhau.
       *
       * @param {object} input dữ liệu ngữ cảnh khi gửi tin
       * @param {Record<string, any>|null} input.entryRow dòng dữ liệu nguồn
       * @param {Record<string, any>|null} input.sendResult phản hồi từ API Zalo
       * @param {string} [input.fallbackRecipient] fallback theo người nhận
       * @returns {string|null}
       */
      const resolveZaloRecipientName = ({
        entryRow = null,
        sendResult = null,
        fallbackRecipient = '',
      } = {}) => {
        const rowCandidates = entryRow && typeof entryRow === 'object'
          ? [
            entryRow.full_name,
            entryRow.fullName,
            entryRow.display_name,
            entryRow.displayName,
            entryRow.zalo_display,
            entryRow.zaloDisplay,
            entryRow.name,
            entryRow.customer_name,
            entryRow.zalo_name,
            entryRow.zaloName,
            entryRow.friend_name,
            entryRow.friendName,
          ]
          : [];
        const responseCandidates = sendResult && typeof sendResult === 'object'
          ? [
            sendResult.zalo_display,
            sendResult.zaloDisplay,
            sendResult.zaloName,
            sendResult.zalo_name,
            sendResult.fullName,
            sendResult.full_name,
            sendResult.displayName,
            sendResult.display_name,
            sendResult.name,
            sendResult.friendName,
            sendResult.friend_name,
            sendResult.recipientName,
            sendResult.recipient_name,
            sendResult.toName,
            sendResult.to_name,
          ]
          : [];
          const prioritizedRowCandidates = rowCandidates.length
          ? [
            entryRow?.zalo_name,
            entryRow?.zaloName,
            entryRow?.zalo_display,
            entryRow?.zaloDisplay,
            entryRow?.friend_name,
            entryRow?.friendName,
            entryRow?.display_name,
            entryRow?.displayName,
            entryRow?.full_name,
            entryRow?.fullName,
            entryRow?.name,
            entryRow?.customer_name,
          ]
          : [];
        const candidates = [...responseCandidates, ...prioritizedRowCandidates, fallbackRecipient];
        for (const candidate of candidates) {
          const value = String(candidate || '').trim();
          if (value) return value;
        }
        return null;
      };
      /**
       * Extract Zalo UID from source row (from node output).
       * Supports multiple field name conventions used by different node types.
       *
       * @param {Record<string, any>|null} row
       * @returns {string}
       */
      const extractZaloUidFromRow = (row = null) => {
        if (!row || typeof row !== 'object') return '';
        const candidates = [row.uid, row.zalo_id, row.zaloId, row.zalo_uid, row.zaloUid];
        for (const candidate of candidates) {
          const value = String(candidate || '').trim();
          if (value) return value;
        }
        return '';
      };
      /**
       * Determine whether send friend request failed because target is already a friend.
       *
       * @param {unknown} error
       * @returns {boolean}
       */
      const isAlreadyZaloFriendError = (error) => {
        const message = String(error?.message || error || '').trim().toLowerCase();
        if (!message) return false;
        return [
          'đã là bạn bè',
          'da la ban be',
          'already friend',
          'already friends',
          'is friend',
        ].some((keyword) => message.includes(keyword));
      };
      /**
       * Upsert customer by phone and mark Zalo friendship status.
       *
       * @param {object} input
       * @param {string} input.phone
       * @param {string} [input.uid]
       * @param {Record<string, any>|null} [input.entryRow]
       * @returns {Promise<{customerId: number|null, action: 'updated'|'created'|'skipped'}>}
       */
      const upsertZaloFriendCustomerByPhone = async ({
        phone,
        uid = '',
        entryRow = null,
      }) => {
        const normalizedPhone = String(phone || '').trim();
        if (!normalizedPhone) return { customerId: null, action: 'skipped' };

        const normalizedUid = String(uid || '').trim();
        const rowEmail = extractEmailFromEntryRow(entryRow);
        const rowFullName = extractFullNameFromEntryRow(entryRow);
        const existingCustomerIdRaw = await customerMutationRepository.findZaloFriendCustomerByPhone(
          userId,
          normalizedPhone
        );
        const existingCustomerId = Number.parseInt(existingCustomerIdRaw, 10);

        if (Number.isFinite(existingCustomerId)) {
          await customerMutationRepository.updateZaloFriendCustomerByPhone({
            userId,
            customerId: existingCustomerId,
            phone: normalizedPhone,
            uid: normalizedUid,
            fullName: rowFullName,
            email: rowEmail,
          });
          return {
            customerId: existingCustomerId,
            action: 'updated',
          };
        }

        const insertedCustomerId = await customerMutationRepository.insertZaloFriendCustomer({
          userId,
          email: rowEmail,
          phone: normalizedPhone,
          uid: normalizedUid,
          fullName: rowFullName,
        });
        return {
          customerId: Number.parseInt(insertedCustomerId, 10) || null,
          action: 'created',
        };
      };

      /**
       * Upsert customer's zalo_id by resolved UID after a successful personal message send.
       *
       * Logic:
       * - If customerId is known → update that customer's zalo_id if not already set.
       * - If no customerId → find customer by phone or existing zalo_id and update.
       * - If no customer found and phone available → create a minimal customer record.
       *
       * @param {object} input
       * @param {number} input.userId
       * @param {string} input.uid     Zalo UID resolved from send response
       * @param {string} [input.phone] Phone number of recipient (when recipientType=phone)
       * @param {number|null} [input.customerId] Customer DB id if already resolved
       * @returns {Promise<void>}
       */
      const upsertCustomerZaloUid = async ({ userId: targetUserId, uid, phone = '', customerId: targetCustomerId = null }) => {
        const normalizedUid = String(uid || '').trim();
        if (!normalizedUid) return;

        const normalizedPhone = String(phone || '').trim();
        const parsedCustomerId = Number.parseInt(targetCustomerId, 10);

        // Fast path: customer is known – update zalo_id if missing
        if (Number.isFinite(parsedCustomerId)) {
          await customerMutationRepository.updateCustomerZaloUidIfEmpty(
            targetUserId,
            parsedCustomerId,
            normalizedUid
          );
          return;
        }

        const foundId = await customerMutationRepository.findCustomerByUidOrPhone(
          targetUserId,
          normalizedUid,
          normalizedPhone || '__no_phone__'
        );

        if (foundId) {
          await customerMutationRepository.updateCustomerZaloUid(foundId, normalizedUid);
          return;
        }

        if (normalizedPhone) {
          await customerMutationRepository.insertMinimalCustomerByPhoneUid(
            targetUserId,
            normalizedPhone,
            normalizedUid
          );
        }
      };

      /**
       * Ensure one customer id is available for personal Zalo send tracking.
       * This is required so `utm_customer` can be embedded even when recipient is a raw UID.
       *
       * @param {object} input
       * @param {number} input.userId
       * @param {'phone'|'uid'} [input.recipientType]
       * @param {string} [input.recipient]
       * @param {Record<string, any>|null} [input.entryRow]
       * @param {number|null} [input.customerId]
       * @param {string} [input.entryUid]
       * @returns {Promise<number|null>}
       */
      const ensureCustomerForZaloPersonalRecipient = async ({
        userId: targetUserId,
        recipientType = 'phone',
        recipient = '',
        entryRow = null,
        customerId: targetCustomerId = null,
        entryUid = '',
      }) => {
        const parsedCustomerId = Number.parseInt(targetCustomerId, 10);
        const normalizedRecipientType = String(recipientType || 'phone').trim().toLowerCase() === 'uid'
          ? 'uid'
          : 'phone';
        const normalizedRecipient = String(recipient || '').trim();
        const normalizedUid = String(
          normalizedRecipientType === 'uid' ? normalizedRecipient : (entryUid || '')
        ).trim();
        const normalizedPhone = String(normalizedRecipientType === 'phone' ? normalizedRecipient : '').trim();
        const rowEmail = extractEmailFromEntryRow(entryRow);
        const rowFullName = extractFullNameFromEntryRow(entryRow);

        // Không chặn nhánh phone-only: vẫn cần tạo/find customer để ghi hành trình Zalo như email.
        if (!Number.isFinite(parsedCustomerId) && !normalizedUid && !normalizedPhone) {
          return null;
        }

        if (Number.isFinite(parsedCustomerId)) {
          /**
           * Chỉ chấp nhận customerId đầu vào khi thực sự thuộc về đúng user.
           * Điều này chặn trường hợp upstream truyền nhầm id của bảng trung gian
           * (vd: customer_purchases.id) khiến journey/execution bị gắn sai khách.
           */
          const verifiedCustomerIdRaw = await customerMutationRepository.findOwnedCustomerId(
            targetUserId,
            parsedCustomerId
          );
          const verifiedCustomerId = Number.parseInt(verifiedCustomerIdRaw, 10);
          if (!Number.isFinite(verifiedCustomerId)) {
            // Không return sớm: tiếp tục fallback theo UID/phone/email để tìm đúng customer.
          } else {
            await customerMutationRepository.updateZaloPersonalEnsuredCustomer({
              userId: targetUserId,
              customerId: verifiedCustomerId,
              fullName: rowFullName,
              email: rowEmail,
              phone: normalizedPhone,
              uid: normalizedUid,
              utmSource: UTM_SOURCE_BY_ZALO_CHANNEL.personal,
            });
            return verifiedCustomerId;
          }
        }

        const existingCustomerIdRaw = await customerMutationRepository.findZaloPersonalCustomerByIdentifiers(
          targetUserId,
          normalizedUid,
          normalizedPhone,
          rowEmail
        );
        const existingCustomerId = Number.parseInt(existingCustomerIdRaw, 10);
        if (Number.isFinite(existingCustomerId)) {
          await customerMutationRepository.updateZaloPersonalEnsuredCustomer({
            userId: targetUserId,
            customerId: existingCustomerId,
            fullName: rowFullName,
            email: rowEmail,
            phone: normalizedPhone,
            uid: normalizedUid,
            utmSource: UTM_SOURCE_BY_ZALO_CHANNEL.personal,
          });
          return existingCustomerId;
        }

        const insertedCustomerId = await customerMutationRepository.insertZaloPersonalCustomer({
          userId: targetUserId,
          email: rowEmail,
          phone: normalizedPhone,
          uid: normalizedUid,
          fullName: rowFullName,
          utmSource: UTM_SOURCE_BY_ZALO_CHANNEL.personal,
        });
        return Number.parseInt(insertedCustomerId, 10) || null;
      };

      const createZaloMessageTrackingRecord = async ({
        nodeId = null,
        channel = 'zalo_personal',
        recipientType = null,
        recipientValue = null,
        uid = null,
        groupId = null,
        accountId = null,
        accountName = null,
        messageText = '',
        customerId = null,
        trackingToken = '',
        trackingMetadata = {},
      }) => {
        const insertResultId = await zaloMessageRepository.insertCampaignZaloMessage({
          campaignId,
          runId,
          customerId,
          nodeId,
          channel,
          recipientType,
          recipientValue,
          uid,
          groupId,
          accountId,
          accountName,
          messageText,
          trackingToken,
          trackingBaseUrl,
          trackingMetadata: {
            source: runSource,
            status: 'queued',
            ...(trackingMetadata && typeof trackingMetadata === 'object' ? trackingMetadata : {}),
          },
          workspaceOwnerId: campaign?.workspace_owner_id || campaign?.id_user || null,
          actorUserId: campaign?.created_by || campaign?.id_user || null,
        });
        return insertResultId || null;
      };

      const ZALO_OWNER_PREDICATE = 'COALESCE(c.workspace_owner_id, c.id_user) = $1';

      const updateZaloMessageTrackingMeta = async (zaloMessageId, metadata = {}) => {
        if (!Number.isFinite(Number.parseInt(zaloMessageId, 10))) return;
        if (metadata?.status !== 'sent') {
          await zaloMessageRepository.mergeZaloMessageTrackingMetadata(zaloMessageId, metadata);
          return;
        }
        // PR-Q4b: nếu send đã đi qua atomic quota reservation (campaignZaloSenderService đã
        // reserve/consume trong worker), consumeSendQuota() đã tự debit ví qua
        // topup_debits(source_key=quota_reservation:<id>) rồi — không debit lại ở đây,
        // chỉ gắn link quota_reservation_id để audit. metadata.quotaReservationId không được
        // lưu vào tracking_metadata JSONB (cột riêng, không lặp dữ liệu).
        const { quotaReservationId, ...metadataToMerge } = metadata;
        const rawReservationId = Number.parseInt(quotaReservationId, 10);
        const hasReservationLink = Number.isFinite(rawReservationId);

        if (hasReservationLink) {
          await zaloMessageRepository.withTransaction(async (client) => {
            await zaloMessageRepository.mergeZaloMessageTrackingMetadata(zaloMessageId, metadataToMerge, client);
            await zaloMessageRepository.linkQuotaReservation(zaloMessageId, rawReservationId, client);
          });
          return;
        }

        // Cùng TX: đánh dấu sent + trừ ví (nếu vượt hạn mức gói) — legacy path (reservation mode off/shadow).
        await zaloMessageRepository.withTransaction(async (client) => {
          await zaloMessageRepository.mergeZaloMessageTrackingMetadata(zaloMessageId, metadataToMerge, client);
          const billingUserId = await resolveBillingUserId(userId);
          if (!billingUserId) return;
          const { rows: limitRows } = await client.query(
            `SELECT p.monthly_zalo_limit
             FROM users u
             JOIN plans p ON p.id = (${EFFECTIVE_PLAN_ID_SQL})
             WHERE u.id = $1
             LIMIT 1`,
            [billingUserId]
          );
          const rawLimit = limitRows[0]?.monthly_zalo_limit;
          const planLimit = rawLimit == null || rawLimit === ''
            ? null
            : Number.parseInt(rawLimit, 10);
          const { getBillingCycle } = await import('../../utils/billingCycle.util.js');
          const { countZaloSentThisMonth } = await import('../../utils/userSendLimit.util.js');
          const cycle = await getBillingCycle(billingUserId, {}, client);
          const usageCountAfterSend = (cycle?.hasPlan && cycle.cycleStart && cycle.cycleEnd)
            ? await countZaloSentThisMonth(
                billingUserId,
                cycle.cycleStart,
                cycle.cycleEnd,
                client
              )
            : 0;
          await maybeDebitWalletForSend(client, {
            billingUserId,
            itemKey: 'zalo_messages',
            sourceKey: `zalo_message:${zaloMessageId}`,
            planLimit: Number.isFinite(planLimit) ? planLimit : null,
            usageCountAfterSend,
          });
        });
      };

      const logZaloSentJourneyEvent = async ({
        customerId = null,
        nodeId = null,
        zaloMessageId = null,
        messageText = '',
        channel = 'zalo',
        trackingToken = null,
      }) => {
        const parsedCustomerId = Number.parseInt(customerId, 10);
        const parsedZaloMessageId = Number.parseInt(zaloMessageId, 10);
        const eventChannel = String(channel || '').trim().toLowerCase() === 'zalo_group'
          ? 'zalo_group'
          : 'zalo';
        const isZaloGroupChannel = eventChannel === 'zalo_group';
        const canTrackPersonalJourney = Number.isFinite(parsedCustomerId);
        if (!Number.isFinite(parsedZaloMessageId)) return;
        // Zalo cá nhân cần id_customer; Zalo group được phép lưu journey không gắn khách.
        if (!isZaloGroupChannel && !canTrackPersonalJourney) return;
        await customerZaloTrackingRepository.insertZaloSentJourney({
          customerId: canTrackPersonalJourney ? parsedCustomerId : null,
          campaignId,
          runId,
          nodeId,
          eventChannel,
          zaloMessageId: parsedZaloMessageId,
          eventData: {
            description: isZaloGroupChannel
              ? 'Đã gửi tin nhắn Zalo nhóm'
              : 'Đã gửi tin nhắn Zalo',
            channel: eventChannel,
            message: String(messageText || '').slice(0, 500),
            trackingToken: String(trackingToken || '').trim() || null,
          },
        });
      };

      const nodes = await campaignCrudRepository.findNodesByCampaignId(campaignId);
      const connections = await campaignCrudRepository.findConnectionsByCampaignId(campaignId);

      if (nodes.length === 0) throw new Error('Chiến dịch không có node nào');

      // PLAN_GIAO_TAI_KHOAN_ZALO_CHO_NHAN_VIEN PR-G3 — nhân viên chỉ gửi bằng tài khoản Zalo ĐƯỢC GIAO. Chỉ kiểm theo NGƯỜI KÍCH
      // HOẠT lượt chạy (`resolveRunTriggerUserId`: người bấm chạy / người tạo-bật lịch / người chạy tiếp / người duyệt), KHÔNG
      // theo người tạo chiến dịch: việc giao bảo vệ tài khoản của chủ khỏi nhân viên, chủ tự chạy thì luôn được — kể cả chiến
      // dịch do nhân viên tạo. Người kích hoạt là chủ / super admin → không lọc (`zaloAccessibleIds = null`). Là nhân viên →
      // MỌI tài khoản Zalo của chiến dịch phải thuộc danh sách được giao của CHÍNH người đó TẠI THỜI ĐIỂM CHẠY (không giao nhau
      // với người tạo), không thì đóng sổ run 'failed' kèm lý do rõ ("Tài khoản Zalo "X" chưa được giao cho nhân viên "Y"") và
      // KHÔNG gửi tin. Chỉ khi không xác định được người kích hoạt (run cũ thiếu dữ liệu) mới rơi về `campaigns.created_by`.
      // Đi qua MỌI đường chạy nền (chạy tay, lịch, chạy liên tục, phục hồi sau deploy) vì cùng vào hàm này.
      // Mặc định [] (hỏng thì chặn): chưa tính xong thì mọi lần lấy tài khoản đều bị chặn.
      let zaloAccessibleIds = [];
      let zaloAccessCheckedAtMs = 0;
      const ZALO_ACCESS_RECHECK_MS = 5 * 60 * 1000;
      const enforceZaloAccessForRun = async () => {
        try {
          const scope = await assertRunZaloAccountsAssigned({
            ownerId: userId,
            actorUserIds: [
              resolveRunTriggerUserId({
                metadataTriggeredBy: runRow?.run_metadata?.triggeredBy,
                triggeredBy: runRow?.triggered_by,
                scheduleCreatedBy: runRow?.schedule_created_by,
                campaignCreatedBy: campaign?.created_by,
              }),
            ],
            accountIds: collectEffectiveZaloAccountIds(nodes),
          });
          zaloAccessibleIds = scope.accessibleIds;
          zaloAccessCheckedAtMs = Date.now();
        } catch (accessError) {
          if (accessError?.code !== 'ZALO_ACCOUNT_NOT_ASSIGNED') throw accessError;
          zaloAccessibleIds = [];
          // Đóng sổ TRƯỚC khi ném (cùng khuôn hạn mức gói): nhánh RUN_STOPPED ở catch tổng chỉ log + return.
          await this._failRunAndNotify(runId, campaignId, accessError.message, 'zalo_account_not_assigned');
          const stopError = new Error(accessError.message);
          stopError.code = 'RUN_STOPPED';
          stopError.zaloAccessBlocked = true;
          throw stopError;
        }
      };
      // Mọi lần lấy tài khoản Zalo lúc chạy đi qua đây: chủ gỡ giao giữa chừng thì tối đa ZALO_ACCESS_RECHECK_MS sau lượt chạy
      // dừng (kiểm lại cả lúc bắt đầu mỗi chu kỳ chạy liên tục).
      const getZaloAccountForRun = async (args) => {
        if (Date.now() - zaloAccessCheckedAtMs > ZALO_ACCESS_RECHECK_MS) await enforceZaloAccessForRun();
        return campaignZaloSenderService.getCampaignZaloAccount({ ...args, accessibleAccountIds: zaloAccessibleIds });
      };

      // PLAN_GIAO_TK_TG_WA PR-H2 — cùng khuôn với Zalo cho node Telegram / WhatsApp: nhân viên chỉ gửi bằng tài khoản ĐƯỢC GIAO,
      // kiểm theo NGƯỜI KÍCH HOẠT lượt chạy (không theo người tạo chiến dịch; chủ tự chạy thì luôn được). Sai thì đóng sổ run
      // 'failed' kèm lý do rõ và KHÔNG gửi tin. Kiểm đầu mỗi chu kỳ + sau tối đa 5 phút (chủ gỡ giao giữa chừng thì dừng).
      // Mặc định phạm vi RỖNG (hỏng thì chặn): chưa tính xong thì adapter chặn mọi tài khoản.
      const channelAccessGuard = createRunChannelAccessGuard({
        ownerId: userId,
        nodes,
        getActorUserIds: () => [
          resolveRunTriggerUserId({
            metadataTriggeredBy: runRow?.run_metadata?.triggeredBy,
            triggeredBy: runRow?.triggered_by,
            scheduleCreatedBy: runRow?.schedule_created_by,
            campaignCreatedBy: campaign?.created_by,
          }),
        ],
        onBlocked: (accessError) => this._failRunAndNotify(runId, campaignId, accessError.message, 'channel_account_not_assigned'),
      });

      const orderMap = campaignFlowService.buildExecutionOrderMap(nodes, connections, {
        nodeIdKey: 'id',
        sourceKey: 'source_node_id',
        targetKey: 'target_node_id',
      });
      const orderedNodes = [...nodes]
        .filter((node) => orderMap.has(String(node.id)))
        .sort((a, b) => {
          const orderA = orderMap.get(String(a.id)) || Number.MAX_SAFE_INTEGER;
          const orderB = orderMap.get(String(b.id)) || Number.MAX_SAFE_INTEGER;
          if (orderA !== orderB) return orderA - orderB;
          return Number(a.execution_order || 0) - Number(b.execution_order || 0);
        });
      const flowNodeIdMap = campaignFlowService.buildFlowNodeIdMap(campaign?.flow_json, orderedNodes);
      const resolveNodeId = (id) => {
        const key = String(id ?? '').trim();
        if (!key) return '';
        return flowNodeIdMap.get(key) || key;
      };

      // Lưới thứ hai cho tham chiếu khối hụt (preflight là lưới thứ nhất): khối gửi lấy người nhận / nhóm / khách từ một khối
      // không còn tồn tại thì nhận danh sách rỗng và lượt chạy kết thúc "completed" 0/0 trong im lặng. Dừng TRƯỚC khi chạy
      // khối nào: đóng sổ 'failed' + báo chủ (cùng khuôn `zaloAccessBlocked` ở trên — nhánh RUN_STOPPED ở catch tổng chỉ log
      // rồi return, không tự đóng sổ). Kiểm trên dữ liệu thô, trước vòng chuẩn hoá bên dưới (vòng đó ghi đè config/thứ tự).
      const danglingReferences = campaignNodeReferences.findDanglingNodeReferences({
        flowJson: campaign?.flow_json,
        nodes,
        connections,
      });
      if (danglingReferences.length > 0) {
        const danglingMessage = campaignNodeReferences.buildDanglingReferenceMessage(danglingReferences);
        await this._failRunAndNotify(runId, campaignId, danglingMessage, 'dangling_node_reference');
        const stopError = new Error(danglingMessage);
        stopError.code = 'RUN_STOPPED';
        stopError.danglingReference = true;
        throw stopError;
      }

      for (let idx = 0; idx < orderedNodes.length; idx += 1) {
        const node = orderedNodes[idx];
        const nextOrder = idx + 1;
        node.execution_order = nextOrder;
        node.config = campaignFlowService.normalizeNodeReferenceConfig(node.config || {}, resolveNodeId);
        await campaignCrudRepository.updateNodeExecutionOrder(node.id, nextOrder);
      }

      let hasPendingRecipientDue = false;
      let pendingRecipientDueCount = 0;
      /**
       * Theo dõi trong phiên chạy: có recipient được hẹn retry do SMTP rate-limit.
       * Bắt buộc khai báo trước — `markRunHasPendingEmailRetry` gán giá trị; thiếu `let` sẽ gây ReferenceError (strict) và chặn cả lưu ledger.
       */
      let hasPendingEmailRetry = false;
      let pendingEmailRetryCount = 0;
      let emailRateLimitPausedUntilMs = null;
      /** Cờ ghi metadata phản hồi SMTP rate-limit đúng một lần trong phiên chạy để tránh UPDATE lặp cho hàng nghìn recipient. */
      let hasRecordedEmailRateLimitMetadata = false;
      // SMTP bị provider limit thì khóa campaign 12 giờ trước khi quét/gửi lại.
      const EMAIL_RATE_LIMIT_PAUSE_MS = 12 * 60 * 60 * 1000;
      /** Số bản ghi còn `meta.retryCount` trong nhóm đang chờ `nextDueAt` — chỉ có sau khi sync ledger; null = chưa sync trong phiên. */
      let pendingRecipientWithRetryMetaInLedger = null;
      /** Mốc `nextDueAt` sớm nhất của một lượt đã duyệt xong; dùng để park run-level an toàn. */
      let pendingRecipientNextDueAt = null;
      /** Chỉ true khi mọi recipient ledger chưa hoàn tất đều có `nextDueAt` hợp lệ ở tương lai. */
      let allPendingRecipientsWaitUntilFuture = false;
      let selectedZaloAccount = null;
      /** Cấu hình node «Chọn tài khoản Zalo» gần nhất trên luồng thực thi (pool / một TK). */
      let lastSelectZaloAccountConfig = null;
      /**
       * Đọc cờ boolean từ config node (JSON) một cách an toàn.
       * Tránh lỗi `Boolean("false") === true` khi giá trị lưu dạng chuỗi không chuẩn.
       *
       * @param {object|null|undefined} cfg
       * @param {string} key
       * @returns {boolean}
       */
      const isTruthyConfigFlag = (cfg, key) => {
        if (!cfg || typeof cfg !== 'object') return false;
        const v = cfg[key];
        if (v === true || v === 1) return true;
        if (v === false || v === 0 || v == null) return false;
        const s = String(v).trim().toLowerCase();
        return s === 'true' || s === '1';
      };
      /**
       * Tìm node «chọn tài khoản Zalo» gần nhất phía trước node hiện tại (theo thứ tự topo).
       * Dùng khi resume/restart làm mất biến `lastSelectZaloAccountConfig` trong khi chu kỳ continuous có thể bỏ qua bước chọn TK.
       *
       * @param {string|number} currentNodeId
       * @returns {object|null}
       */
      const findLastUpstreamSelectZaloAccountConfig = (currentNodeId) => {
        const stopAt = String(currentNodeId || '').trim();
        let last = null;
        for (const n of orderedNodes) {
          if (String(n?.id || '').trim() === stopAt) break;
          const st = String(n?.node_subtype || '').trim().toLowerCase();
          if (st === 'select_zalo_account') {
            last = campaignFlowService.normalizeNodeReferenceConfig(n.config || {}, resolveNodeId);
          }
        }
        return last;
      };
      /**
       * Gộp cấu hình pool: ưu tiên bản đã chạy trong phiên, fallback từ định nghĩa node trên flow.
       *
       * @param {string|number} currentNodeId
       * @returns {object}
       */
      const mergeZaloSelectPoolConfig = (currentNodeId) => ({
        ...(findLastUpstreamSelectZaloAccountConfig(currentNodeId) || {}),
        ...(lastSelectZaloAccountConfig || {}),
      });
      const zaloTemplateContentCache = new Map();
      const zaloTemplateAttachmentSourceCache = new Map();
      /**
       * Đồng bộ trạng thái “còn recipient chờ mốc nextDueAt” từ ledger trước khi finalize run.
       *
       * Luồng hoạt động:
       * 1. Chỉ kiểm tra cho run one-shot.
       * 2. Đếm toàn bộ recipient chưa hoàn tất ở mọi channel có `nextDueAt` trong tương lai
       *    (ví dụ: template step kế tiếp, lịch schedule, hoặc retry theo chính sách từng kênh).
       * 3. Đếm riêng recipient chưa có mốc tương lai hợp lệ. Chỉ khi số này bằng 0 mới được
       *    park cả run — nếu không, scheduler phải tiếp tục nhận nuôi để xử lý phần còn dang dở.
       * 4. Đếm thêm (con) các dòng còn `meta.retryCount` > 0 để phục vụ chẩn đoán retry SMTP.
       *
       * @returns {Promise<void>}
       */
      const syncPendingEmailRetryFromLedger = async () => {
        if (isContinuousMode || !isRecipientLedgerTableAvailable) return;
        try {
          const pendingRow = await recipientLedgerRepository.countPendingDue(runId);
          const pendingCount = Number.parseInt(pendingRow?.pending_count, 10) || 0;
          const pendingWithoutFutureDue = Number.parseInt(
            pendingRow?.pending_without_future_due,
            10
          ) || 0;
          const pendingWithRetryMeta = Number.parseInt(pendingRow?.pending_with_retry_meta, 10) || 0;
          if (pendingCount > 0) {
            hasPendingRecipientDue = true;
            pendingRecipientDueCount = Math.max(pendingRecipientDueCount, pendingCount);
            pendingRecipientWithRetryMetaInLedger = pendingWithRetryMeta;
            const rawNextDueAt = String(pendingRow?.next_due_at || '').trim();
            const nextDueAtMs = Date.parse(rawNextDueAt);
            if (
              pendingWithoutFutureDue === 0
              && Number.isFinite(nextDueAtMs)
              && nextDueAtMs > Date.now()
            ) {
              pendingRecipientNextDueAt = new Date(nextDueAtMs).toISOString();
              allPendingRecipientsWaitUntilFuture = true;
            }
          }
        } catch (pendingCheckError) {
          if (String(pendingCheckError?.code || '') === '42P01' || String(pendingCheckError?.code || '') === '42703') {
            isRecipientLedgerTableAvailable = false;
            return;
          }
          throw pendingCheckError;
        }
      };
      /**
       * Kiểm tra lỗi thiếu key file trên storage (S3/compatible).
       *
       * Luồng hoạt động:
       * 1. Gom các trường mã lỗi phổ biến từ SDK (`name/code/Code`).
       * 2. Chuẩn hóa message lỗi về lowercase để dò cụm từ đặc trưng.
       * 3. Trả `true` khi xác định là lỗi "không tồn tại object key".
       *
       * @param {any} error Đối tượng lỗi phát sinh khi tải file đính kèm.
       * @returns {boolean} `true` nếu là lỗi thiếu key storage.
       */
      const isMissingStorageKeyError = (error) => {
        const codeCandidates = [
          error?.name,
          error?.code,
          error?.Code,
          error?.$metadata?.code,
        ].map((value) => String(value || '').trim().toLowerCase());
        if (codeCandidates.some((value) => value === 'nosuchkey')) {
          return true;
        }
        const message = String(error?.message || '').trim().toLowerCase();
        return message.includes('the specified key does not exist')
          || message.includes('specified key does not exist')
          || message.includes('nosuchkey');
      };
      /**
       * Tải danh sách file đính kèm template theo hướng an toàn cho run liên tục.
       *
       * Luồng hoạt động:
       * 1. Thử tải toàn bộ attachment từ storage như luồng chuẩn.
       * 2. Nếu lỗi thiếu key storage -> ghi cảnh báo và fallback gửi tin không kèm file.
       * 3. Với lỗi khác -> ném lại để giữ hành vi fail-fast cho lỗi nghiêm trọng.
       *
       * @param {object} input
       * @param {Array<any>} input.templateAttachments Danh sách attachment metadata của template.
       * @param {string|number|null} input.templateId ID template để log chẩn đoán.
       * @returns {Promise<Array<any>>} Danh sách attachment source hợp lệ để gửi.
       */
      const prepareZaloTemplateAttachmentsSafely = async ({ templateAttachments = [], templateId = null }) => {
        try {
          return await campaignZaloSenderService.prepareZaloAttachmentSources(
            templateAttachments,
            {
              cache: zaloTemplateAttachmentSourceCache,
              ownerUserId: campaign.workspace_owner_id || campaign.id_user,
            }
          );
        } catch (error) {
          if (!isMissingStorageKeyError(error)) {
            throw error;
          }
          console.warn(
            `[CampaignRun][Zalo] run=${runId} template=${templateId || 'unknown'} skip_missing_attachment_key: ${error.message}`
          );
          return [];
        }
      };
      const getZaloTemplateContent = async (templateId) => {
        const templateIdNum = parseInt(templateId, 10);
        if (!Number.isFinite(templateIdNum)) {
          throw new Error('Template Zalo không hợp lệ');
        }
        if (!zaloTemplateContentCache.has(templateIdNum)) {
          const templateRow = await zaloTemplateRepository.findContentByIdForUser(templateIdNum, userId);
          if (!templateRow) {
            throw new Error('Không tìm thấy template Zalo đã chọn');
          }
          const content = String(
            templateRow?.body_text || templateRow?.body_html || ''
          ).trim();
          if (!content) {
            throw new Error('Template Zalo không có nội dung để gửi');
          }
          const attachments = Array.isArray(templateRow?.attachments)
            ? templateRow.attachments
            : [];
          zaloTemplateContentCache.set(templateIdNum, {
            message: content,
            attachments,
          });
        }
        return (
          zaloTemplateContentCache.get(templateIdNum)
          || { message: '', attachments: [] }
        );
      };
      const isZaloNodeSubtype = (nodeSubtype = '') => {
        const normalized = String(nodeSubtype || '').trim().toLowerCase();
        if (!normalized) return false;
        return normalized.includes('zalo') || normalized === 'get_all_friends' || normalized === 'get_all_groups';
      };
      const refreshSourceNodeOutput = async (sourceNodeId) => {
        const safeSourceNodeId = String(sourceNodeId || '').trim();
        if (!safeSourceNodeId) return;
        const sourceNode = orderedNodes.find((item) => String(item?.id || '').trim() === safeSourceNodeId);
        if (!sourceNode) return;
        const sourceSubtype = String(sourceNode.node_subtype || '').trim().toLowerCase();
        const supportedRefreshSubtypes = new Set([
          'read_sheet',
          'google_sheet',
          'read_interested_customers',
          'interested_customers',
          'read_courses_db',
          'read_products_db',
          'read_landing_leads',
          'read_form_submissions',
          'save_customer',
          'customer_segment',
        ]);
        if (!supportedRefreshSubtypes.has(sourceSubtype)) return;
        const refreshedPack = await executeWithTimeoutRetry({
          operationName: `refresh_source_node_${sourceSubtype || 'data'}`,
          operation: () => campaignNodeDataService.getCustomersFromDataNode(
            { ...sourceNode, config: campaignFlowService.normalizeNodeReferenceConfig(sourceNode.config || {}, resolveNodeId) },
            userId,
            orderedNodes
          ),
          onRetry: ({ attempt, maxAttempts, delayMs }) => {
            console.warn(
              `[CampaignRun][Retry] run=${runId} op=refresh_source_node attempt=${attempt}/${maxAttempts} `
              + `next_delay_ms=${delayMs} source_node=${safeSourceNodeId}`
            );
          },
        });
        const refreshedItems = Array.isArray(refreshedPack?.items) ? refreshedPack.items : [];
        nodeOutputs[safeSourceNodeId] = refreshedItems;
      };
      const refreshUpstreamDataNodesBefore = async (targetNodeId) => {
        const safeTargetNodeId = String(targetNodeId || '').trim();
        if (!safeTargetNodeId) return;
        const targetIndex = orderedNodes.findIndex((item) => String(item?.id || '').trim() === safeTargetNodeId);
        if (targetIndex <= 0) return;
        for (let i = 0; i < targetIndex; i += 1) {
          const upstreamNode = orderedNodes[i];
          const upstreamSubtype = String(upstreamNode?.node_subtype || '').trim().toLowerCase();
          const skipSubtypes = new Set([
            'manual_trigger',
            'schedule_trigger',
            'start',
            // PR-1 (tách tầng kênh gửi) — nguồn kênh gửi đọc từ registry thay vì ghi cứng.
            ...campaignChannelRegistry.getSendNodeSubtypes(),
          ]);
          if (skipSubtypes.has(upstreamSubtype)) continue;
          // eslint-disable-next-line no-await-in-loop
          await refreshSourceNodeOutput(upstreamNode.id);
        }
      };

      const CONTINUOUS_SUPPORTED_ACTION_SUBTYPES = new Set([
        // PR-1 (tách tầng kênh gửi) — nguồn kênh gửi đọc từ registry thay vì ghi cứng.
        ...campaignChannelRegistry.getContinuousSupportedSubtypes(),
        'save_customer',
      ]);
      const hasContinuousSupportedActionNode = orderedNodes.some((item) => {
        const subtype = String(item?.node_subtype || '').trim().toLowerCase();
        return CONTINUOUS_SUPPORTED_ACTION_SUBTYPES.has(subtype);
      });
      if (isContinuousMode && !hasContinuousSupportedActionNode) {
        console.log(
          `[CampaignRun][Continuous] run=${runId} disable_continuous_mode reason=no_supported_action_nodes`
        );
        isContinuousMode = false;
      }

      // Sau khi xác nhận isContinuousMode, giải phóng slot one-shot để không block
      // campaign khác. Continuous campaign sẽ được theo dõi qua continuousRunIds riêng.
      if (isContinuousMode) {
        this.activeRunIds.delete(runKey);
        this._startNextFromQueue();
        this.continuousRunIds.add(runKey);
        console.log(
          `[CampaignRun][Continuous] run=${runKey} registered in continuous pool `
          + `(continuous=${this.continuousRunIds.size}, workers=${this.MAX_CONTINUOUS_WORKERS - this.continuousAvailableWorkers}/${this.MAX_CONTINUOUS_WORKERS})`
        );
      }

      let previousNodeSubtype = '';
      /** nodeId khối Gắn tag → khoá dòng đã khớp khách (chỉ chế độ liên tục, xem nhánh `tag_contact`). */
      const tagDoneKeysByNode = new Map();
      let continuousCycleIndex = 0;
      let nextContinuousWakeAtMs = null;
      /**
       * Ghi nhận thời điểm gần nhất cần đánh thức vòng chạy liên tục.
       *
       * Luồng hoạt động:
       * 1. Bỏ qua mốc thời gian không hợp lệ hoặc đã quá hạn.
       * 2. Luôn giữ mốc nhỏ nhất (sớm nhất) để vòng lặp thức dậy đúng lúc.
       *
       * @param {number|null|undefined} dueAtMs Mốc thời gian (timestamp ms) của lần gửi tiếp theo.
       * @returns {void}
       */
      const registerNextContinuousWakeAt = (dueAtMs) => {
        if (!Number.isFinite(dueAtMs)) return;
        if (dueAtMs <= Date.now()) return;
        if (!Number.isFinite(nextContinuousWakeAtMs) || dueAtMs < nextContinuousWakeAtMs) {
          nextContinuousWakeAtMs = dueAtMs;
        }
      };
      while (true) {
        // PR-G3 — kiểm tài khoản Zalo được giao trước MỖI chu kỳ (lần đầu = kiểm lúc bắt đầu, trước khi gửi bất kỳ tin nào).
        await enforceZaloAccessForRun();
        await channelAccessGuard.enforce();
        nextContinuousWakeAtMs = null;
        let shouldPauseUntilNextContinuousCycle = false;
        const isEmailRateLimitCooldownActive = (
          isContinuousMode
          && Number.isFinite(emailRateLimitPausedUntilMs)
          && emailRateLimitPausedUntilMs > Date.now()
        );
        if (isEmailRateLimitCooldownActive) {
          shouldPauseUntilNextContinuousCycle = true;
          registerNextContinuousWakeAt(emailRateLimitPausedUntilMs);
        }
        // Chiếm worker slot trước khi xử lý nodes trong chu kỳ này.
        // Sleeping campaigns không giữ slot → cho phép 50-100 campaigns đăng ký
        // nhưng chỉ MAX_CONTINUOUS_WORKERS campaigns xử lý đồng thời.
        let hasContinuousWorker = false;
        if (isContinuousMode && !isEmailRateLimitCooldownActive) {
          await this._acquireContinuousWorker(runKey);
          hasContinuousWorker = true;
        }
        for (const node of orderedNodes) {
          if (isEmailRateLimitCooldownActive) break;
          await this.ensureRunStillRunning(runId);
          const nodeSubtype = String(node.node_subtype || '').toLowerCase();
          const nodeType = String(node.node_type || '').toLowerCase();
          const isReplayCycle = isContinuousMode && continuousCycleIndex > 0;
          // PR-1 (tách tầng kênh gửi) — nguồn kênh gửi đọc từ registry thay vì ghi cứng. SỬA CỐ Ý:
          // trước đây danh sách này THIẾU send_zalo_group (bug ngủ — campaign nhóm continuous bị bỏ
          // qua node gửi ở mọi chu kỳ replay; 0 chiến dịch nhóm chạy continuous trên prod 30 ngày, an
          // toàn để sửa — xem mục 1 plan). registry đã có send_zalo_group trong continuousReplay.
          const replayAllowedSubtypes = [
            ...campaignChannelRegistry.getContinuousReplaySubtypes(),
            'save_customer',
            'tag_contact',
          ];
          if (
            isReplayCycle
            && nodeType === 'action'
            && !replayAllowedSubtypes.includes(nodeSubtype)
          ) {
            previousNodeSubtype = nodeSubtype;
            continue;
          }
          const isTriggerNode = nodeSubtype.includes('trigger') || nodeSubtype === 'start' || nodeType === 'trigger';
          const shouldDelayBetweenAdjacentZaloNodes = (
            adjacentZaloNodeDelayMs > 0
            && isZaloNodeSubtype(previousNodeSubtype)
            && isZaloNodeSubtype(nodeSubtype)
          );
          if (shouldDelayBetweenAdjacentZaloNodes) {
            console.log(
              `[CampaignRun][Delay] run=${runId} adjacent_zalo_node_delay_ms=${adjacentZaloNodeDelayMs} ` +
              `from=${previousNodeSubtype || 'unknown'} to=${nodeSubtype || 'unknown'}`
            );
            await sleepWithRunCheck(adjacentZaloNodeDelayMs);
          }
          previousNodeSubtype = nodeSubtype;

          try {
            if (isTriggerNode) {
              await campaignExecutionLogService.logExecutionNode({
                campaignId,
                runId,
                node,
                status: 'success',
                executionData: {
                  message: 'Khởi chạy thủ công',
                  items: [],
                  schema: [],
                  meta: { triggered: true },
                },
              });
              continue;
            }

        if (['read_sheet', 'google_sheet', 'read_interested_customers', 'interested_customers', 'read_courses_db', 'read_products_db', 'read_landing_leads', 'read_form_submissions'].includes(nodeSubtype)) {
          const nodeDataPack = await executeWithTimeoutRetry({
            operationName: `data_node_${nodeSubtype || 'read_data'}`,
            operation: () => campaignNodeDataService.getCustomersFromDataNode(node, userId, nodes),
            onRetry: ({ attempt, maxAttempts, delayMs }) => {
              console.warn(
                `[CampaignRun][Retry] run=${runId} op=data_node_read attempt=${attempt}/${maxAttempts} `
                + `next_delay_ms=${delayMs} node=${nodeSubtype || node.id}`
              );
            },
          });
          const dataLoadMeta = nodeDataPack?.dataLoadMeta && typeof nodeDataPack.dataLoadMeta === 'object'
            ? nodeDataPack.dataLoadMeta
            : {};
          const fetchedItems = Array.isArray(nodeDataPack?.items) ? nodeDataPack.items : [];
          const mergedNodeData = isContinuousMode
            ? mergeContinuousNodeItems({
                nodeId: node.id,
                nodeSubtype,
                fetchedItems,
              })
            : {
                allItems: fetchedItems,
                newItems: fetchedItems,
              };
          const outputItems = isContinuousMode ? mergedNodeData.newItems : mergedNodeData.allItems;
          const previewItems = outputItems.slice(0, 100);
          const fetched = outputItems.length;
          const totalItems = mergedNodeData.allItems.length;
          let nodeStatus = 'success';
          let message = isContinuousMode
            ? campaignFlowService.buildNodeSuccessMessage(nodeSubtype, { fetched, total: totalItems })
            : campaignFlowService.buildNodeSuccessMessage(nodeSubtype, { fetched, total: fetched });

          if (
            ['read_sheet', 'google_sheet'].includes(nodeSubtype)
            && fetched > 0
            && dataLoadMeta.contactRowCount === 0
          ) {
            nodeStatus = 'warning';
            message = `Đọc được ${fetched} dòng nhưng không có cột email/SĐT — chiến dịch sẽ không gửi được cho ai`;
          }

          nodeOutputs[String(node.id)] = mergedNodeData.allItems;
          lastOutputItems = mergedNodeData.allItems;

          const accumulatedPayloadBytesUtf8 = measureJsonUtf8Bytes(mergedNodeData.allItems);

          await campaignExecutionLogService.logExecutionNode({
            campaignId,
            runId,
            node,
            status: nodeStatus,
            executionData: {
              message,
              fetchedCustomers: fetched,
              sourceNodeType: node.node_subtype,
              items: previewItems,
              schema: campaignFlowService.buildSchemaFromRows(previewItems),
              meta: {
                fetched,
                totalItems,
                previewed: previewItems.length,
                accumulatedPayloadBytesUtf8,
                dataLoadMeta,
                ...(isContinuousMode
                  ? { newItems: fetched, accumulatedItems: totalItems, continuousMode: true }
                  : {}),
              },
            },
          });
          continue;
        }

        if (nodeSubtype === 'save_customer') {
          const config = campaignFlowService.normalizeNodeReferenceConfig(node.config || {}, resolveNodeId);
          const fieldMap = config.saveCustomerFieldMap || {};
          const customFields = Array.isArray(config.saveCustomerCustomFields) ? config.saveCustomerCustomFields : [];
          const mappedSourceNodeIds = [
            config.saveCustomerNodeId,
            ...Object.values(fieldMap).map((m) => m?.nodeId),
            ...customFields.map((m) => m?.nodeId),
          ]
            .map((id) => String(id || '').trim())
            .filter((id, idx, arr) => id && arr.indexOf(id) === idx);
          const preferredSourceNodeId = mappedSourceNodeIds[0] || '';
          if (!preferredSourceNodeId) throw new Error('Chưa chọn node dữ liệu để lưu khách hàng');

          const baseItems = Array.isArray(nodeOutputs[preferredSourceNodeId]) ? nodeOutputs[preferredSourceNodeId] : [];
          const sourceItems = baseItems.map((row, index) => {
            const nodeData = {};
            mappedSourceNodeIds.forEach((nodeId) => {
              const items = Array.isArray(nodeOutputs[nodeId]) ? nodeOutputs[nodeId] : [];
              nodeData[nodeId] = items[index] ?? null;
            });
            return {
              ...(row || {}),
              __rowIndex: index,
              __nodeData: nodeData,
            };
          });
          const mappedLogItems = campaignFlowService.buildSaveCustomerLogItems(sourceItems, fieldMap, customFields);

          const saveSummary = sourceItems.length > 0
            ? await campaignNodeDataService.saveCustomersFromCampaign(sourceItems, campaignId, userId, { ...node, config }, runId)
            : { saved: 0, updated: 0, skipped: 0, unchanged: 0 };

          nodeOutputs[String(node.id)] = sourceItems;
          lastOutputItems = sourceItems;

          await campaignExecutionLogService.logExecutionNode({
            campaignId,
            runId,
            node,
            status: 'success',
            executionData: {
              message: campaignFlowService.buildNodeSuccessMessage('save_customer', {
                inserted: saveSummary.saved,
                updated: saveSummary.updated,
                skipped: saveSummary.skipped,
                unchanged: saveSummary.unchanged,
              }),
              savedCustomers: saveSummary.saved,
              updatedCustomers: saveSummary.updated,
              skippedCustomers: saveSummary.skipped,
              unchangedCustomers: saveSummary.unchanged,
              items: mappedLogItems.slice(0, 100),
              schema: campaignFlowService.buildSchemaFromRows(mappedLogItems.slice(0, 1)),
              meta: {
                inserted: saveSummary.saved,
                updated: saveSummary.updated,
                skipped: saveSummary.skipped,
                unchanged: saveSummary.unchanged,
                totalItems: mappedLogItems.length,
                previewed: Math.min(mappedLogItems.length, 100),
              },
            },
          });
          continue;
        }

        // PR-T2 — khối "Gắn tag". Hành vi ở MỌI chế độ chạy (cố ý đơn giản, KHÔNG phụ thuộc kết quả gửi):
        // - Chạy đúng một lần mỗi lượt duyệt khối, ngay khi vòng duyệt tới khối này (sau khối gửi trong thứ tự sơ đồ),
        //   cho TẤT CẢ dòng của khối nguồn — không đợi từng tin gửi xong, không lọc theo gửi thành công/thất bại.
        // - Chuỗi hẹn giờ nhiều tin / lượt bị nhả slot rồi resume: mỗi lần resume duyệt lại cả sơ đồ nên bước này chạy
        //   lại; gắn/gỡ idempotent nên lặp không đổi kết quả, và người MỚI vào nguồn giữa hai lượt được gắn thêm.
        // - Chế độ liên tục: được phép chạy ở chu kỳ replay để người mới vào nguồn được gắn; `tagDoneKeysByNode` nhớ
        //   dòng đã khớp để không tra lại cả danh sách tích luỹ mỗi chu kỳ, và chu kỳ không có gì mới thì không ghi log.
        // - Chỉ gắn/gỡ cho khách ĐÃ CÓ trong workspace (khớp email/SĐT); không tạo khách mới.
        if (nodeSubtype === 'tag_contact') {
          const config = campaignFlowService.normalizeNodeReferenceConfig(node.config || {}, resolveNodeId);
          const tagSourceNodeId = String(config.tagSourceNodeId || '').trim();
          const tagItems = tagSourceNodeId
            ? (Array.isArray(nodeOutputs[tagSourceNodeId]) ? nodeOutputs[tagSourceNodeId] : [])
            : (Array.isArray(lastOutputItems) ? lastOutputItems : []);
          const tagNodeKey = String(node.id);
          let tagDoneKeys = null;
          if (isContinuousMode) {
            tagDoneKeys = tagDoneKeysByNode.get(tagNodeKey) || new Set();
            tagDoneKeysByNode.set(tagNodeKey, tagDoneKeys);
          }
          let tagResult;
          try {
            tagResult = await campaignTagStepService.applyStep({
              workspaceOwnerId: campaign?.workspace_owner_id || campaign?.id_user || userId,
              items: tagItems,
              tagAction: config.tagAction,
              tagName: config.tagName,
              campaignId,
              runId,
              doneKeys: tagDoneKeys,
            });
          } catch (tagError) {
            // Gắn tag là bước phụ chạy SAU khi gửi: lỗi (tên tag trống, trần 200 tag, DB) chỉ ghi cảnh báo ở khối,
            // không làm hỏng cả lượt chạy đã gửi tin xong.
            if (tagError?.code === 'RUN_STOPPED') throw tagError;
            console.warn(`[CampaignRun] run=${runId} tag_contact node=${node.id} lỗi: ${tagError?.message || tagError}`);
            await campaignExecutionLogService.logExecutionNode({
              campaignId,
              runId,
              node,
              status: 'warning',
              errorMessage: tagError?.message || 'Không gắn được tag',
              executionData: {
                message: `Không gắn được tag: ${tagError?.message || 'lỗi không xác định'}`,
                items: [],
                schema: [],
                meta: { tagAction: config.tagAction || 'add', tagName: config.tagName || '' },
              },
            });
            continue;
          }
          nodeOutputs[tagNodeKey] = tagItems;
          lastOutputItems = tagItems;

          const isIdleTagReplay = isReplayCycle && tagResult.totalItems === 0;
          if (!isIdleTagReplay) {
            const verb = tagResult.action === 'remove' ? 'Đã gỡ' : 'Đã gắn';
            await campaignExecutionLogService.logExecutionNode({
              campaignId,
              runId,
              node,
              status: 'success',
              executionData: {
                message: `${verb} tag "${tagResult.tagName}" cho ${tagResult.changed} khách `
                  + `(${tagResult.matched}/${tagResult.totalItems} dòng khớp khách đã lưu, ${tagResult.notFound} không tìm thấy khách)`,
                items: [],
                schema: [],
                meta: {
                  tagAction: tagResult.action,
                  tagId: tagResult.tagId,
                  tagName: tagResult.tagName,
                  totalItems: tagResult.totalItems,
                  matched: tagResult.matched,
                  notFound: tagResult.notFound,
                  changed: tagResult.changed,
                },
              },
            });
          }
          continue;
        }

        if (nodeSubtype === 'select_zalo_account') {
          const config = campaignFlowService.normalizeNodeReferenceConfig(node.config || {}, resolveNodeId);
          lastSelectZaloAccountConfig = config;
          const poolEnabled = Boolean(config.zaloPoolMultiAccountEnabled);
          const poolIds = [...new Set(
            (Array.isArray(config.zaloPoolAccountIds) ? config.zaloPoolAccountIds : [])
              .map((id) => String(id || '').trim())
              .filter(Boolean)
          )];
          let selectedAccountId;
          let account;
          if (poolEnabled && poolIds.length > 0) {
            // PR-9 Việc 1 — thử từng id trong pool theo thứ tự, không cứng lấy phần tử đầu.
            const picked = await this.pickFirstUsableZaloAccount({ ids: poolIds, userId, roleCode, accessibleAccountIds: zaloAccessibleIds });
            account = picked.account;
            selectedAccountId = picked.id;
          } else {
            selectedAccountId = String(config.zaloAccountId || '').trim();
            if (!selectedAccountId) {
              throw new Error('Node chọn tài khoản Zalo chưa có dữ liệu tài khoản (hoặc pool rỗng)');
            }
            account = await getZaloAccountForRun({
              userId,
              accountId: selectedAccountId,
              roleCode,
            });
          }
          selectedZaloAccount = account;
          /**
           * Với node chọn tài khoản ở chế độ pool:
           * - Vẫn dùng account đầu tiên làm đại diện để giữ tương thích luồng gửi hiện tại.
           * - Đồng thời xuất đủ danh sách tài khoản pool để UI Run hiển thị đúng toàn bộ tài khoản đã chọn.
           */
          let outputItems = [{
            ...account,
            __zaloAccountSelected: true,
          }];
          if (poolEnabled && poolIds.length > 0) {
            const resolvedPoolAccounts = await Promise.all(
              poolIds.map(async (poolId) => {
                const normalizedPoolId = String(poolId || '').trim();
                if (!normalizedPoolId) return null;
                // PR-9 — đánh dấu đúng tài khoản THẬT SỰ được chọn (có thể không phải phần tử
                // đầu, nếu id đầu tiên đã bị pickFirstUsableZaloAccount bỏ qua vì chết/khoá).
                if (normalizedPoolId === selectedAccountId) {
                  return {
                    ...account,
                    id: normalizedPoolId || account.id,
                    __zaloAccountSelected: true,
                  };
                }
                try {
                  const poolAccount = await getZaloAccountForRun({
                    userId,
                    accountId: normalizedPoolId,
                    roleCode,
                  });
                  return {
                    ...poolAccount,
                    __zaloAccountSelected: false,
                  };
                } catch {
                  return {
                    id: normalizedPoolId,
                    displayName: normalizedPoolId || 'Tài khoản Zalo',
                    status: 'unknown',
                    isActive: true,
                    isDefault: false,
                    __zaloAccountSelected: false,
                  };
                }
              })
            );
            outputItems = resolvedPoolAccounts.filter(Boolean);
          }
          outputItems = outputItems.map((item) => ({
            ...item,
            ...(poolEnabled && poolIds.length > 0 ? { __zaloPoolAccountIds: poolIds } : {}),
          }));
          nodeOutputs[String(node.id)] = outputItems;
          lastOutputItems = outputItems;

          await campaignExecutionLogService.logExecutionNode({
            campaignId,
            runId,
            node,
            status: 'success',
            executionData: {
              message: poolEnabled && poolIds.length > 1
                ? `Đã chọn pool ${poolIds.length} tài khoản Zalo (đại diện: ${account.displayName})`
                : `Đã chọn tài khoản Zalo: ${account.displayName}`,
              items: outputItems,
              schema: campaignFlowService.buildSchemaFromRows(outputItems),
              meta: {
                selected: true,
                accountId: account.id,
                poolEnabled,
                poolSize: poolIds.length,
              },
            },
          });
          continue;
        }

        if (nodeSubtype === 'send_email') {
          const config = campaignFlowService.normalizeNodeReferenceConfig(node.config || {}, resolveNodeId);
          const emailSteps = Array.isArray(config.emailSteps)
            ? config.emailSteps.filter((step) => Number.isFinite(parseInt(step?.templateId, 10)))
            : [];
          const resolveEmailRecipients = () => {
            let recipientRows = [];
            if (config.recipientSource === 'manual') {
              recipientRows = campaignFlowService.parseEmailList(config.recipientEmails).map((email) => ({ email }));
            } else if (config.recipientSource === 'node' && String(config.recipientNodeId || '').trim()) {
              const sourceNodeId = String(config.recipientNodeId).trim();
              const sourceItems = Array.isArray(nodeOutputs[sourceNodeId]) ? nodeOutputs[sourceNodeId] : [];
              const field = String(config.recipientField || '').trim() || 'email';
              const mappedSourceNodeIds = [
                sourceNodeId,
                ...emailSteps.flatMap((step) => (Array.isArray(step?.templateMappings) ? step.templateMappings : []).map((mapping) => mapping?.nodeId)),
              ]
                .map((id) => String(id || '').trim())
                .filter((id, idx, arr) => id && arr.indexOf(id) === idx);
              sourceItems.forEach((row, rowIndex) => {
                const raw = row?.[field];
                const emails = Array.isArray(raw) ? raw : campaignFlowService.parseEmailList(raw);
                const nodeData = {};
                mappedSourceNodeIds.forEach((nodeId) => {
                  const items = Array.isArray(nodeOutputs[nodeId]) ? nodeOutputs[nodeId] : [];
                  nodeData[nodeId] = items[rowIndex] ?? items[0] ?? null;
                });
                emails.forEach((email) => {
                  const value = String(email || '').trim();
                  if (!value) return;
                  recipientRows.push({
                    ...row,
                    email: value,
                    __rowIndex: rowIndex,
                    __nodeData: nodeData,
                  });
                });
              });
            } else {
              recipientRows = (Array.isArray(lastOutputItems) ? lastOutputItems : [])
                .map((row) => {
                  const email = String(row?.email || '').trim();
                  return email ? { ...row, email } : null;
                })
                .filter(Boolean);
            }
            return Array.from(
              new Map(
                recipientRows.map((row) => {
                  const normalizedEmail = String(row.email || '').trim().toLowerCase();
                  const customerId = extractCustomerIdFromRow(row);
                  return [
                    normalizedEmail,
                    {
                      ...row,
                      // Chuẩn hóa id để các bước log execution luôn dùng đúng customers.id.
                      id: customerId,
                      id_customer: customerId,
                    },
                  ];
                })
              ).values()
            ).filter((row) => String(row.email || '').trim());
          };
          let dedupedRecipients = resolveEmailRecipients();

          const emailSendMode = String(config.sendMode || 'all').trim();
          const sendResults = [];
          /**
           * Chuẩn hóa payload log cho node gửi email để UI luôn đọc được bảng dữ liệu.
           *
           * Luồng hoạt động:
           * 1. Gói kết quả hiện tại vào mảng `items` (kể cả khi chỉ có 1 bản ghi).
           * 2. Đính kèm `schema` + `meta` để frontend aggregate đúng theo node.
           * 3. Giữ trường `message` ở cấp root để panel log hiển thị nhanh.
           *
           * @param {object} payload kết quả gửi hiện tại
           * @returns {{message: string, items: Array<object>, schema: Array<object>, meta: object}}
           */
          const buildSendEmailExecutionData = (payload = {}) => {
            const item = { ...payload };
            const sentAtTimestamp = Date.parse(String(item?.sentAt || '').trim());
            if (Number.isFinite(sentAtTimestamp)) {
              // Đồng bộ timezone cho riêng log node email: luôn hiển thị mốc gửi theo UTC+7.
              item.sentAt = toHoChiMinhIso(sentAtTimestamp);
            }
            const attempted = successfulSends + failedSends + skippedSends;
            const sent = successfulSends;
            const failed = failedSends;
            return {
              message: String(payload?.message || ''),
              items: [item],
              schema: campaignFlowService.buildSchemaFromRows([item]),
              meta: {
                attempted,
                sent,
                skipped: skippedSends,
                failed,
                totalItems: sendResults.length,
              },
            };
          };
          /**
           * Chuẩn hóa thời điểm retry từ worker về định dạng ISO +07 để lưu vào recipient ledger.
           *
           * Luồng hoạt động:
           * 1. Nhận `scheduledAt` từ kết quả gửi (có thể null/rỗng).
           * 2. Parse thành timestamp hợp lệ, nếu lỗi thì bỏ qua để không ghi sai lịch.
           * 3. Convert về ISO +07 dùng chung với `nextDueAt`.
           *
           * @param {string|null|undefined} scheduledAt
           * @returns {string|null}
           */
          const normalizeRetryScheduledAt = (scheduledAt) => {
            if (!scheduledAt) return null;
            const timestamp = Date.parse(scheduledAt);
            if (!Number.isFinite(timestamp)) return null;
            return toHoChiMinhIso(timestamp);
          };
          /**
           * Ghi nhận run hiện còn recipient đang chờ retry do provider rate-limit.
           *
           * Luồng hoạt động:
           * 1. Đặt cờ để chặn bước finalize `completed` ở cuối run one-shot.
           * 2. Đếm số lượt retry đã được lên lịch để phục vụ quan sát log.
           *
           * @returns {void}
           */
          const markRunHasPendingEmailRetry = () => {
            hasPendingEmailRetry = true;
            pendingEmailRetryCount += 1;
          };
          /**
           * Đánh dấu campaign cần tạm dừng 24h khi SMTP account bị provider limit.
           *
           * Luồng hoạt động:
           * 1. Set cờ pending để run không bị finalize completed sai trong cùng phiên.
           * 2. Lưu mốc resume tuyệt đối sau 12h để vòng continuous không quét thêm khách mới.
           * 3. Ưu tiên mốc sớm nhất nếu nhiều recipient cùng báo limit trong một cycle.
           *
           * @returns {number} timestamp (ms) thời điểm resume
           */
          const markCampaignPausedByEmailRateLimit = () => {
            const pauseUntilMs = Date.now() + EMAIL_RATE_LIMIT_PAUSE_MS;
            hasPendingRecipientDue = true;
            pendingRecipientDueCount = Math.max(1, pendingRecipientDueCount);
            if (!Number.isFinite(emailRateLimitPausedUntilMs) || pauseUntilMs < emailRateLimitPausedUntilMs) {
              emailRateLimitPausedUntilMs = pauseUntilMs;
            }
            registerNextContinuousWakeAt(emailRateLimitPausedUntilMs);
            return emailRateLimitPausedUntilMs;
          };
          // PR-6b — sống theo MỘT lần chạy node email (khai báo ở closure bao ngoài, KHÔNG phải
          // `this.` — instance CampaignRunService dùng chung cho nhiều run đồng thời). Reset về 0 ở
          // MỌI kết quả không phải smtp_transient_retry_scheduled (xem ngay dưới đầu try).
          let consecutiveSmtpTransientCount = 0;
          const sendEmailWithLogging = async ({
            customer,
            runtimeNode,
            stepMeta = null,
            progress = null,
            applyRandomDelay = true,
            // PR-2 — cần để gọi upsertRecipientProgress({completedStep: totalSteps, ...}) khi trần
            // thất bại continuous bị chạm (đánh dấu hoàn thành, không phải hardcode 1).
            totalSteps = 1,
          }) => {
            const recipientEmailForLog = String(customer?.email || '').trim() || null;
            if (applyRandomDelay) {
              // eslint-disable-next-line no-await-in-loop
              await waitRandomApiDelay(`email_send_step_${stepMeta?.stepIndex || 1}`);
            }
            try {
              const retryCountFromProgress = Math.max(
                0,
                Number.parseInt(progress?.retryCount, 10) || 0
              );
              const scheduledRetryAtFromProgress = String(progress?.nextDueAt || '').trim();
              // Đồng bộ retry metadata từ ledger để:
              // 1) không reset bộ đếm retry về lần 1 ở mỗi vòng xử lý;
              // 2) có guard chặn gửi sớm hơn mốc nextDueAt nếu worker lệch nhịp.
              const retryMeta = {
                ...(retryCountFromProgress > 0 ? { smtpLimitRetryCount: retryCountFromProgress } : {}),
                ...(scheduledRetryAtFromProgress ? { scheduledRetryAt: scheduledRetryAtFromProgress } : {}),
              };
              const emailSendMeta = {
                emailStep: Math.max(1, Number.parseInt(stepMeta?.stepIndex, 10) || 1),
              };
              // PR-A (PLAN_AN_TOAN_KHI_DEPLOY_2026-09-28) — TRƯỚC lời gọi nhà cung cấp: đang shutdown
              // thì không mở lượt gửi mới, nhả slot cho container mới resume (run giữ 'running', KHÔNG
              // ghi metadata defer nào — khác channelDeferredUntil của PR-5b, đây chỉ là tín hiệu
              // điều phối tức thời, không cần lưu DB vì không có "chờ tới mốc" nào cả).
              if (campaignShutdownGate.isShuttingDown()) {
                const shutdownErr = new Error('Tiến trình đang shutdown, tạm dừng gửi email.');
                shutdownErr.code = 'RUN_YIELD_SLOT';
                throw shutdownErr;
              }
              const sendResult = await campaignShutdownGate.trackInFlight(() => executeWithTimeoutRetry({
                operationName: 'send_email_node',
                operation: () => campaignEmailSenderService.sendEmailToCustomer(
                  runtimeNode,
                  customer,
                  campaign,
                  runId,
                  Object.keys(retryMeta).length > 0 ? retryMeta : null,
                  emailSendMeta
                ),
                onRetry: ({ attempt, maxAttempts, delayMs }) => {
                  console.warn(
                    `[CampaignRun][Retry] run=${runId} op=send_email_node attempt=${attempt}/${maxAttempts} `
                    + `next_delay_ms=${delayMs} email=${String(customer?.email || '').trim()}`
                  );
                },
              }));

              // PR-6b — MỘT chỗ tính đúng cho MỌI đường ra của hàm (skip/bounce/failed khác/success
              // đều reset về 0; chỉ smtp_transient_retry_scheduled mới +1). Đặt Ở ĐÂY (trước mọi
              // nhánh rẽ) để không phải rải lại `= 0` ở từng return bên dưới.
              consecutiveSmtpTransientCount = (
                sendResult?.status === 'failed'
                && sendResult?.errorType === 'smtp_transient_retry_scheduled'
              ) ? consecutiveSmtpTransientCount + 1 : 0;

              // Xử lý các trường hợp bỏ qua (unsubscribed / hard bounced)
              if (sendResult.status === 'skipped') {
                // PR-2, Việc 4 — trước đây skip (unsubscribed/hard bounce/từ chối đồng ý) không được
                // tính vào bộ đếm nào cả, làm total/ok/failed/skipped không khớp số người thực đã xử lý.
                skippedSends += 1;
                const skipMessage = CAMPAIGN_EMAIL_SKIP_LABELS[sendResult.reason] || 'Bỏ qua';
                const skippedPayload = {
                  ...sendResult,
                  message: skipMessage,
                  templateId: stepMeta?.templateId || null,
                  stepIndex: stepMeta?.stepIndex || null,
                  sendMode: stepMeta?.sendMode || null,
                };
                sendResults.push(skippedPayload);
                await campaignExecutionLogService.logExecutionNode({
                  campaignId,
                  runId,
                  node,
                  customerId: customer.id || null,
                  recipientEmail: recipientEmailForLog,
                  status: 'warning',
                  progressCurrent: successfulSends + failedSends + skippedSends,
                  progressTotal: totalRecipients,
                  executionData: buildSendEmailExecutionData(skippedPayload),
                });
                // Với chạy liên tục, email đã bị skip thì không được gọi lại ở các vòng sau.
                // Đồng thời dừng luôn các step còn lại của cùng recipient trong lần chạy hiện tại.
                const shouldStopRemainingSteps = true;
                return {
                  success: false,
                  stopRemainingStepsForRecipient: shouldStopRemainingSteps,
                };
              }

              // Xử lý bounce từ SMTP (hard hoặc soft)
              if (sendResult.status === 'bounced') {
                failedSends += 1;
                const bounceLabel = sendResult.bounceType === 'hard' ? 'Hard bounce' : 'Soft bounce';
                const bouncePayload = {
                  ...sendResult,
                  message: `${bounceLabel}: ${sendResult.bounceReason || 'Email không thể gửi được'}`,
                  templateId: stepMeta?.templateId || null,
                  stepIndex: stepMeta?.stepIndex || null,
                  sendMode: stepMeta?.sendMode || null,
                };
                sendResults.push(bouncePayload);
                await campaignExecutionLogService.logExecutionNode({
                  campaignId,
                  runId,
                  node,
                  customerId: customer.id || null,
                  recipientEmail: recipientEmailForLog,
                  status: 'failed',
                  progressCurrent: successfulSends + failedSends + skippedSends,
                  progressTotal: totalRecipients,
                  errorMessage: bouncePayload.message,
                  executionData: buildSendEmailExecutionData(bouncePayload),
                });
                return {
                  success: false,
                  // Bounce là trạng thái kết thúc recipient: không retry lại trong chạy liên tục.
                  stopRemainingStepsForRecipient: true,
                };
              }

              // Lỗi cấu hình SMTP (ví dụ 535) không phải bounce của người nhận.
              if (sendResult.status === 'failed') {
                const isRateLimitedRetryScheduled = sendResult.errorType === 'smtp_rate_limited_retry_scheduled';
                const isPlanQuotaExceeded = sendResult.errorType === 'plan_send_limit_exceeded';
                const isSmtpConfigError = sendResult.errorType === 'smtp_config';
                // PR-6 (PLAN_ON_DINH_GUI_CHIEN_DICH_2026-09-26) Việc 3 — còn hẹn thử lại SMTP lỗi
                // tạm thời TRƯỚC DATA (chưa hết EMAIL_TRANSIENT_MAX_ATTEMPTS) thì KHÔNG được tính
                // failed, giống hệt isRateLimitedRetryScheduled. errorType 'smtp_transient' (ĐÃ hết
                // lượt) vẫn đi qua nhánh failed chung phía dưới bình thường (đếm đúng một lần).
                const isTransientRetryScheduled = sendResult.errorType === 'smtp_transient_retry_scheduled';
                if (!isRateLimitedRetryScheduled && !isPlanQuotaExceeded && !isSmtpConfigError && !isTransientRetryScheduled) {
                  failedSends += 1;
                }
                if (isSmtpConfigError) {
                  // Lỗi cấu hình SMTP (ví dụ 535 authentication failed) là lỗi hạ tầng/cấu hình của toàn bộ
                  // chiến dịch/tài khoản gửi, KHÔNG phải lỗi riêng lẻ của người nhận. Phải DỪNG HẲN run ngay lập tức,
                  // tránh lặp hết danh sách người nhận (bằng chứng prod 07-08/09: 2.464 email failed vì 535).
                  const message = sendResult.error || 'Lỗi cấu hình tài khoản gửi email (SMTP).';
                  await campaignExecutionLogService.logExecutionNode({
                    campaignId,
                    runId,
                    node,
                    customerId: customer.id || null,
                    recipientEmail: recipientEmailForLog,
                    status: 'failed',
                    progressCurrent: successfulSends + failedSends + skippedSends,
                    progressTotal: totalRecipients,
                    errorMessage: message,
                    executionData: buildSendEmailExecutionData({
                      ...sendResult,
                      message,
                    }),
                  });
                  await this._failRunAndNotify(runId, campaignId, message, 'smtp_config');
                  const err = new Error(message);
                  err.code = 'RUN_STOPPED';
                  throw err;
                }
                if (isPlanQuotaExceeded) {
                  if (!sendResult.resetAt) {
                    // resetAt: null → hạn mức không tự reset được (gói hết hạn/không có gói/bị
                    // khoá) — phải DỪNG HẲN run, không đếm thất bại rồi tiếp tục người kế (PR-1b).
                    // Kênh email đi qua reserveSendQuota()/campaignEmailSender.service.js, KHÔNG
                    // qua assertSendQuotaOrYield() nên PR-1 gốc (chỉ sửa hàm đó) không chạm nhánh
                    // này — xác nhận bằng phép thử production 10/09: gói hết hạn, cả 3 người nhận
                    // đều bị đếm failedSends rồi tiếp tục, run kết thúc completed thay vì failed.
                    const message = sendResult.error || 'Vượt giới hạn gửi của gói dịch vụ.';
                    await campaignExecutionLogService.logExecutionNode({
                      campaignId,
                      runId,
                      node,
                      customerId: customer.id || null,
                      recipientEmail: recipientEmailForLog,
                      status: 'failed',
                      progressCurrent: successfulSends + failedSends + skippedSends,
                      progressTotal: totalRecipients,
                      errorMessage: message,
                      executionData: buildSendEmailExecutionData({
                        ...sendResult,
                        message,
                      }),
                    });
                    this._notifyQuotaStoppedFireAndForget({ campaignId, reason: message });
                    await campaignRunRepository.failRun(runId, message);
                    const err = new Error(message);
                    err.code = 'RUN_STOPPED';
                    err.quotaBlocked = true;
                    err.quotaLimitType = sendResult.limitType;
                    throw err;
                  } else {
                    const failedMessage = sendResult.error
                      || 'Đã đạt giới hạn gửi email của gói dịch vụ.';
                    await campaignExecutionLogService.logExecutionNode({
                      campaignId,
                      runId,
                      node,
                      customerId: customer.id || null,
                      recipientEmail: recipientEmailForLog,
                      status: 'warning',
                      progressCurrent: successfulSends + failedSends + skippedSends,
                      progressTotal: totalRecipients,
                      errorMessage: failedMessage,
                      executionData: buildSendEmailExecutionData({
                        ...sendResult,
                        message: failedMessage,
                      }),
                    });
                    const waitMs = Math.max(0, new Date(sendResult.resetAt).getTime() - Date.now());
                    await this.persistQuotaDeferYieldSlot({
                      runId,
                      campaignId,
                      waitMs,
                      reason: `plan_quota_${sendResult.limitType || sendResult.period || 'limit'}`,
                    });
                  }
                }
                if (isTransientRetryScheduled) {
                  markRunHasPendingEmailRetry();
                  const transientMessage = sendResult.error || 'Máy chủ email tạm thời không nhận kết nối.';
                  await campaignExecutionLogService.logExecutionNode({
                    campaignId,
                    runId,
                    node,
                    customerId: customer.id || null,
                    recipientEmail: recipientEmailForLog,
                    status: 'warning',
                    progressCurrent: successfulSends + failedSends + skippedSends,
                    progressTotal: totalRecipients,
                    errorMessage: transientMessage,
                    executionData: buildSendEmailExecutionData({
                      ...sendResult,
                      message: transientMessage,
                    }),
                  });
                  // KHÔNG gọi markCampaignPausedByEmailRateLimit / đặt pauseCampaignForRateLimit —
                  // lỗi tạm thời TRƯỚC DATA của MỘT lần gửi không phải "provider đang giới hạn cả
                  // tài khoản", không cần đóng băng toàn campaign 12h như nhánh rate-limit.
                  //
                  // PR-6b — cầu dao: N lần smtp_transient_retry_scheduled LIÊN TIẾP (không riêng gì
                  // người này — mọi người trong node) là dấu hiệu SMTP đang sập, không phải một
                  // recipient xui xẻo. Gõ cửa tiếp cả danh sách chỉ tổ chờ hết greeting timeout từng
                  // người một cách vô ích (và với 421 "quá nhiều kết nối" thì càng làm nặng thêm) —
                  // nhả slot 15 phút, scheduler resume sau. Người dính transient đã có nextDueAt
                  // riêng trong ledger (PR-6), không đổi gì — resume xong ai tới hạn thì gửi lại.
                  if (consecutiveSmtpTransientCount >= this.EMAIL_TRANSIENT_BURST_THRESHOLD) {
                    const burstMessage = `Máy chủ email lỗi kết nối ${consecutiveSmtpTransientCount} lần liên tiếp, `
                      + `tạm dừng ${Math.round(this.EMAIL_TRANSIENT_BURST_PAUSE_MS / 60000)} phút`;
                    await campaignExecutionLogService.logExecutionNode({
                      campaignId,
                      runId,
                      node,
                      status: 'warning',
                      executionData: {
                        message: burstMessage,
                        items: [],
                        schema: [],
                        meta: { consecutiveSmtpTransientCount },
                      },
                    });
                    await this.persistRunDeferYieldSlot({
                      runId,
                      campaignId,
                      waitMs: this.EMAIL_TRANSIENT_BURST_PAUSE_MS,
                      reason: 'smtp_transient_burst',
                      untilKey: 'channelDeferredUntil',
                      reasonKey: 'channelDeferredReason',
                      atKey: 'channelDeferredAt',
                      label: 'Email SMTP',
                      extra: { channelDeferredChannel: 'email' },
                    });
                    // persistRunDeferYieldSlot tự ném RUN_YIELD_SLOT — không rơi xuống return bên dưới.
                  }
                  return {
                    success: false,
                    stopRemainingStepsForRecipient: true,
                    preservePendingStep: true,
                    retryScheduledAt: sendResult.retryScheduledAt,
                    retryAttemptCount: Math.max(
                      0,
                      Number.parseInt(sendResult?.retryAttemptCount, 10) || 0
                    ),
                  };
                }
                if (isRateLimitedRetryScheduled) {
                  const pauseUntilMs = markCampaignPausedByEmailRateLimit();
                  markRunHasPendingEmailRetry();
                  if (!hasRecordedEmailRateLimitMetadata && sendResult?.providerResponse) {
                    hasRecordedEmailRateLimitMetadata = true;
                    const recipientEmail = String(customer?.email || '').trim();
                    const recipientDomain = recipientEmail.includes('@')
                      ? recipientEmail.split('@').pop()
                      : null;
                    await campaignRunRepository.patchRunMetadata(runId, {
                      emailRateLimitResponse: sendResult.providerResponse,
                      emailRateLimitResponseCode: sendResult.providerResponseCode ?? null,
                      emailRateLimitAt: toHoChiMinhIso(),
                      emailRateLimitRecipientDomain: recipientDomain,
                      emailRateLimitSettingId: sendResult.settingId ?? runtimeNode?.config?.fromEmailId ?? null,
                    }).catch((patchErr) => {
                      console.error(`[CampaignRun] Failed to patch email rate limit metadata for run=${runId}:`, patchErr.message);
                    });
                  }
                  return {
                    success: false,
                    stopRemainingStepsForRecipient: true,
                    preservePendingStep: true,
                    pauseCampaignForRateLimit: true,
                    // Luôn đồng bộ theo cooldown campaign để tránh lệch lịch do worker trả về mốc khác.
                    retryScheduledAt: toHoChiMinhIso(pauseUntilMs),
                    retryAttemptCount: Math.max(
                      0,
                      Number.parseInt(sendResult?.retryAttemptCount, 10) || 0
                    ),
                  };
                }
                const failedMessage = sendResult.errorType === 'smtp_config'
                  ? `Lỗi cấu hình SMTP: ${sendResult.error || 'Xác thực email gửi không hợp lệ'}`
                  : (sendResult.error || 'Gửi email thất bại');
                const failedPayload = {
                  ...sendResult,
                  message: failedMessage,
                  retryAttemptCount: Math.max(0, Number.parseInt(sendResult?.retryAttemptCount, 10) || 0),
                  templateId: stepMeta?.templateId || null,
                  stepIndex: stepMeta?.stepIndex || null,
                  sendMode: stepMeta?.sendMode || null,
                };
                sendResults.push(failedPayload);
                await campaignExecutionLogService.logExecutionNode({
                  campaignId,
                  runId,
                  node,
                  customerId: customer.id || null,
                  recipientEmail: recipientEmailForLog,
                  status: isRateLimitedRetryScheduled ? 'warning' : 'failed',
                  progressCurrent: successfulSends + failedSends + skippedSends,
                  progressTotal: totalRecipients,
                  errorMessage: failedMessage,
                  executionData: buildSendEmailExecutionData(failedPayload),
                });
                return {
                  success: false,
                  stopRemainingStepsForRecipient: true,
                };
              }

              successfulSends += 1;
              void this._clearQuotaPauseStateAfterProgress(runId);
              const progressMessage = `Đã gửi ${successfulSends + failedSends + skippedSends}/${totalRecipients}`;
              const resultPayload = {
                ...sendResult,
                message: progressMessage,
                templateId: stepMeta?.templateId || null,
                stepIndex: stepMeta?.stepIndex || null,
                sendMode: stepMeta?.sendMode || null,
              };
              sendResults.push(resultPayload);

              await campaignExecutionLogService.logExecutionNode({
                campaignId,
                runId,
                node,
                customerId: customer.id || null,
                recipientEmail: recipientEmailForLog,
                status: 'success',
                progressCurrent: successfulSends + failedSends + skippedSends,
                progressTotal: totalRecipients,
                executionData: buildSendEmailExecutionData(resultPayload),
              });
              return { success: true };
            } catch (error) {
              if (error?.code === 'RUN_YIELD_SLOT') throw error;
              if (error?.code === 'RUN_STOPPED') throw error;
              // PR-6b — ném ra ngoài luồng sendResult (network/timeout chưa phân loại được thành
              // smtp_transient_retry_scheduled) là "kết quả khác" theo đúng nghĩa của cầu dao — reset.
              consecutiveSmtpTransientCount = 0;
              // PR-2, Việc 3 — trước đây continuous KHÔNG có trần: lỗi ném ra (SMTP/network không
              // phân loại được thành bounce/config/quota) tính failedSends MỖI CHU KỲ dù còn thử lại
              // vô hạn (bằng chứng production: hàng nghìn dòng failed lặp lại cho cùng một người).
              // Theo khuôn zalo_personal (~5733-5846, CONTINUOUS_ZALO_MAX_SEND_FAILURES): dưới trần
              // CONTINUOUS_EMAIL_MAX_SEND_FAILURES chỉ ghi bộ đếm vào ledger, KHÔNG cộng failedSends
              // — chu kỳ continuous sau sẽ thử lại người này (nextDueAt giữ nguyên → due ngay).
              // Tới trần mới cộng +1 và đánh dấu hoàn thành (completedStep = totalSteps) để dừng thử.
              // One-shot GIỮ NGUYÊN (đếm ngay như trước) — one-shot không có continuous-resume để
              // "để chu kỳ sau thử lại".
              let shouldCountAsEmailFailure = true;
              if (isContinuousMode && this.CONTINUOUS_EMAIL_MAX_SEND_FAILURES > 0) {
                const emailRecipientKey = String(customer?.email || '').trim().toLowerCase();
                const prevEmailFail = Math.max(0, Number.parseInt(progress?.emailSendFailureCount, 10) || 0);
                const { nextFailureCount: nextEmailFail, abandon: shouldAbandonEmail } = (
                  resolveZaloContinuousSendFailureProgress({
                    prevFailureCount: prevEmailFail,
                    maxFailures: this.CONTINUOUS_EMAIL_MAX_SEND_FAILURES,
                  })
                );
                const emailFailTotalSteps = Math.max(1, Number.parseInt(totalSteps, 10) || 1);
                const failureAt = toHoChiMinhIso();
                shouldCountAsEmailFailure = shouldAbandonEmail;
                if (shouldAbandonEmail) {
                  // eslint-disable-next-line no-await-in-loop
                  await upsertRecipientProgress({
                    nodeId: node.id,
                    channel: 'email',
                    recipientKey: emailRecipientKey,
                    completedStep: emailFailTotalSteps,
                    totalSteps: emailFailTotalSteps,
                    firstSentAt: progress?.firstSentAt || failureAt,
                    lastCompletedAt: failureAt,
                    nextDueAt: null,
                    emailSendFailureCount: nextEmailFail,
                    emailAbandonReason: 'max_send_failures',
                    lastFailureReason: 'send_error',
                    lastFailureAt: failureAt,
                  });
                } else {
                  // eslint-disable-next-line no-await-in-loop
                  await upsertRecipientProgress({
                    nodeId: node.id,
                    channel: 'email',
                    recipientKey: emailRecipientKey,
                    completedStep: progress?.lastCompletedStep || 0,
                    totalSteps: emailFailTotalSteps,
                    firstSentAt: progress?.firstSentAt || null,
                    lastCompletedAt: progress?.lastCompletedAt || null,
                    nextDueAt: progress?.nextDueAt || null,
                    emailSendFailureCount: nextEmailFail,
                    lastFailureReason: 'send_error',
                    lastFailureAt: failureAt,
                  });
                }
              }
              if (shouldCountAsEmailFailure) {
                failedSends += 1;
              }
              const progressMessage = `Đã gửi ${successfulSends + failedSends + skippedSends}/${totalRecipients}`;
              const failedPayload = {
                to: customer.email,
                status: 'failed',
                error: error.message,
                message: progressMessage,
                templateId: stepMeta?.templateId || null,
                stepIndex: stepMeta?.stepIndex || null,
                sendMode: stepMeta?.sendMode || null,
              };
              sendResults.push(failedPayload);

              await campaignExecutionLogService.logExecutionNode({
                campaignId,
                runId,
                node,
                customerId: customer.id || null,
                recipientEmail: recipientEmailForLog,
                status: 'failed',
                progressCurrent: successfulSends + failedSends + skippedSends,
                progressTotal: totalRecipients,
                errorMessage: error.message,
                executionData: buildSendEmailExecutionData(failedPayload),
              });
              return { success: false };
            }
          };

          if (isContinuousMode) {
            const loopEmailSteps = emailSteps.length > 0 ? emailSteps : [{ templateId: config.emailTemplateId || null }];
            const loopEmailSendMode = String(config.sendMode || 'all').trim();
            await refreshUpstreamDataNodesBefore(node.id);
            if (config.recipientSource === 'node' && String(config.recipientNodeId || '').trim()) {
              await refreshSourceNodeOutput(String(config.recipientNodeId || '').trim());
            }
            dedupedRecipients = resolveEmailRecipients();
            if (dedupedRecipients.length === 0) {
              await campaignExecutionLogService.logExecutionNode({
                campaignId,
                runId,
                node,
                status: 'warning',
                executionData: {
                  message: 'Chưa có khách mới hợp lệ để gửi email trong chế độ chạy liên tục',
                  items: [],
                  schema: [],
                  meta: { totalItems: 0, continuousMode: true },
                },
              });
            }
            await runTasksWithConcurrency({
              items: dedupedRecipients,
              concurrency: this.CONTINUOUS_EMAIL_BATCH_SIZE,
              handler: async (customer) => {
                if (shouldPauseUntilNextContinuousCycle) return;
                const customerKey = String(customer?.email || '').trim().toLowerCase();
                if (!customerKey) return;
                try {
                  const progress = await getRecipientProgress({
                    nodeId: node.id,
                    channel: 'email',
                    recipientKey: customerKey,
                  });
                  const nextStepIndex = Math.max(0, progress.lastCompletedStep || 0);
                  if (progress.isFullyCompleted || nextStepIndex >= loopEmailSteps.length) return;
                  const dueStatus = resolveNextDueAtStatus(progress.nextDueAt);
                  if (!dueStatus.isDueNow) {
                    registerNextContinuousWakeAt(dueStatus.nextDueAtMs);
                    return;
                  }
                  const syncedFromExistingEmail = await trySyncLedgerFromExistingEmailMessage({
                    nodeId: node.id,
                    recipientEmail: customerKey,
                    emailStepOneBased: nextStepIndex + 1,
                    totalSteps: loopEmailSteps.length,
                    progress,
                    scheduleSteps: loopEmailSteps,
                    sendMode: loopEmailSendMode,
                  });
                  if (syncedFromExistingEmail) {
                    const completedAtIso = toHoChiMinhIso();
                    const firstSentAt = progress.firstSentAt || completedAtIso;
                    const nextDueAtDeduped = computeStepDueAt({
                      steps: loopEmailSteps,
                      completedStep: nextStepIndex + 1,
                      firstSentAt,
                      lastCompletedAt: completedAtIso,
                      sendMode: loopEmailSendMode,
                    });
                    registerNextContinuousWakeAt(nextDueAtDeduped ? Date.parse(nextDueAtDeduped) : null);
                    return;
                  }
                  const step = loopEmailSteps[nextStepIndex];
                  const runtimeNode = {
                    ...node,
                    config: {
                      ...config,
                      emailTemplateId: step.templateId || config.emailTemplateId,
                      emailSteps: [step],
                    },
                  };
                  // PR-2 — chỉ cộng vào total khi lần đầu tiên thấy khách này ở node này (chưa có
                  // dòng ledger nào, updatedAt===null); cộng đủ số bước MỘT LẦN, không cộng lại
                  // mỗi chu kỳ continuous đến hạn cho cùng một khách đang ở bước đã biết.
                  if (progress.updatedAt === null) {
                    countFirstSight({ nodeId: node.id, channel: 'email', recipientKey: customerKey, n: loopEmailSteps.length });
                  }
                  const sendOutcome = await sendEmailWithLogging({
                    customer,
                    runtimeNode,
                    stepMeta: {
                      templateId: step.templateId || null,
                      stepIndex: nextStepIndex + 1,
                      sendMode: loopEmailSendMode,
                    },
                    progress,
                    // Continuous mode ưu tiên throughput, delay ngẫu nhiên được điều khiển bằng env.
                    applyRandomDelay: shouldApplyRandomDelayInContinuous(),
                    totalSteps: loopEmailSteps.length,
                  });
                  if (sendOutcome?.success) {
                    const completedAtIso = toHoChiMinhIso();
                    const firstSentAt = progress.firstSentAt || completedAtIso;
                    const nextDueAt = computeStepDueAt({
                      steps: loopEmailSteps,
                      completedStep: nextStepIndex + 1,
                      firstSentAt,
                      lastCompletedAt: completedAtIso,
                      sendMode: loopEmailSendMode,
                    });
                    await upsertRecipientProgress({
                      nodeId: node.id,
                      channel: 'email',
                      recipientKey: customerKey,
                      completedStep: nextStepIndex + 1,
                      totalSteps: loopEmailSteps.length,
                      firstSentAt,
                      lastCompletedAt: completedAtIso,
                      nextDueAt,
                      removeRetryCountFromMeta: true,
                      // Gửi được rồi thì bộ đếm lỗi email về 0 (cùng khuôn removeZaloFailureFromMeta),
                      // nếu không bước sau thừa hưởng số lỗi của bước trước và bị bỏ sớm.
                      removeEmailFailureFromMeta: true,
                    });
                    registerNextContinuousWakeAt(nextDueAt ? Date.parse(nextDueAt) : null);
                  } else if (sendOutcome?.preservePendingStep) {
                    const retryScheduledAt = normalizeRetryScheduledAt(sendOutcome.retryScheduledAt);
                    if (retryScheduledAt) {
                      await upsertRecipientProgress({
                        nodeId: node.id,
                        channel: 'email',
                        recipientKey: customerKey,
                        completedStep: nextStepIndex,
                        totalSteps: loopEmailSteps.length,
                        firstSentAt: progress.firstSentAt || null,
                        lastCompletedAt: progress.lastCompletedAt || null,
                        nextDueAt: retryScheduledAt,
                        retryCount: Math.max(1, Number.parseInt(sendOutcome?.retryAttemptCount, 10) || 1),
                      });
                      registerNextContinuousWakeAt(Date.parse(retryScheduledAt));
                    }
                    if (sendOutcome?.pauseCampaignForRateLimit) {
                      shouldPauseUntilNextContinuousCycle = true;
                    }
                  } else if (sendOutcome?.stopRemainingStepsForRecipient) {
                    const completedAtIso = toHoChiMinhIso();
                    await upsertRecipientProgress({
                      nodeId: node.id,
                      channel: 'email',
                      recipientKey: customerKey,
                      completedStep: loopEmailSteps.length,
                      totalSteps: loopEmailSteps.length,
                      firstSentAt: progress.firstSentAt || completedAtIso,
                      lastCompletedAt: completedAtIso,
                      nextDueAt: null,
                      removeRetryCountFromMeta: true,
                    });
                  }
                } catch (recipientError) {
                  // Lỗi của 1 khách không được dừng toàn bộ run; chỉ propagate lệnh dừng do user / quota defer.
                  if (recipientError?.code === 'RUN_STOPPED') throw recipientError;
                  if (recipientError?.code === 'RUN_YIELD_SLOT') throw recipientError;
                  console.error(
                    `[CampaignRun][Email] run=${runId} email=${customerKey} step_error:`,
                    recipientError.message
                  );
                }
              },
            });
            nodeOutputs[String(node.id)] = sendResults;
            lastOutputItems = sendResults;
            await campaignRunRepository.updateRunProgress(runId, { totalRecipients, successfulSends, failedSends, skippedSends });
            if (shouldPauseUntilNextContinuousCycle) {
              break;
            }
            continue;
          }

          if (emailSteps.length > 0) {
            const stoppedRecipientKeys = new Set();
            /**
             * Gửi 1 step email cho toàn bộ người nhận, bảo đảm đúng thứ tự theo step.
             *
             * Luồng hoạt động:
             * 1. Duyệt toàn bộ danh sách khách ở step hiện tại.
             * 2. Bỏ qua khách đã bị chặn các step tiếp theo (unsubscribed/bounce/failed cứng).
             * 3. Gửi lần lượt từng khách, cập nhật cờ dừng nếu cần để không chạy step sau cho khách đó.
             *
             * @param {object} step dữ liệu step email hiện tại
             * @param {number} stepIndex chỉ số step (0-based)
             * @returns {Promise<void>}
             */
            const runEmailTemplateStep = async (step, stepIndex) => {
              for (const customer of dedupedRecipients) {
                const customerKey = String(customer.email || '').trim().toLowerCase() || 'unknown';
                if (stoppedRecipientKeys.has(customerKey)) continue;
                // eslint-disable-next-line no-await-in-loop
                const progress = await getRecipientProgress({
                  nodeId: node.id,
                  channel: 'email',
                  recipientKey: customerKey,
                });
                // PR-2 — cộng total đúng MỘT LẦN cho toàn bộ số bước của khách này, ngay lúc lần
                // đầu tiên thấy khách (chưa có dòng ledger nào). Trước đây cộng blanket
                // dedupedRecipients.length × emailSteps.length TRƯỚC vòng lặp step nên mỗi lượt
                // executeCampaign gọi lại (resume) cộng lại từ đầu cho MỌI khách kể cả đã xong.
                if (progress.updatedAt === null) {
                  countFirstSight({ nodeId: node.id, channel: 'email', recipientKey: customerKey, n: emailSteps.length });
                }
                if (!shouldProcessRecipientStep({
                  progress,
                  stepIndex,
                  totalSteps: emailSteps.length,
                })) {
                  continue;
                }
                // eslint-disable-next-line no-await-in-loop
                const dedupedEmailLedger = await trySyncLedgerFromExistingEmailMessage({
                  nodeId: node.id,
                  recipientEmail: customerKey,
                  emailStepOneBased: stepIndex + 1,
                  totalSteps: emailSteps.length,
                  progress,
                  scheduleSteps: emailSteps,
                  sendMode: emailSendMode,
                });
                if (dedupedEmailLedger) {
                  continue;
                }
                const runtimeNode = {
                  ...node,
                  config: {
                    ...config,
                    emailTemplateId: step.templateId || config.emailTemplateId,
                    emailSteps: [step],
                  },
                };
                // eslint-disable-next-line no-await-in-loop
                const sendOutcome = await sendEmailWithLogging({
                  customer,
                  runtimeNode,
                  stepMeta: {
                    templateId: step.templateId || null,
                    stepIndex: stepIndex + 1,
                    sendMode: emailSendMode,
                  },
                  progress,
                  applyRandomDelay: true,
                  totalSteps: emailSteps.length,
                });
                if (sendOutcome?.stopRemainingStepsForRecipient) {
                  stoppedRecipientKeys.add(customerKey);
                  if (sendOutcome?.preservePendingStep) {
                    const retryScheduledAt = normalizeRetryScheduledAt(sendOutcome.retryScheduledAt);
                    if (retryScheduledAt) {
                      // eslint-disable-next-line no-await-in-loop
                      await upsertRecipientProgress({
                        nodeId: node.id,
                        channel: 'email',
                        recipientKey: customerKey,
                        completedStep: progress?.lastCompletedStep || 0,
                        totalSteps: emailSteps.length,
                        firstSentAt: progress?.firstSentAt || null,
                        lastCompletedAt: progress?.lastCompletedAt || null,
                        nextDueAt: retryScheduledAt,
                        retryCount: Math.max(1, Number.parseInt(sendOutcome?.retryAttemptCount, 10) || 1),
                      });
                    }
                  } else {
                    // eslint-disable-next-line no-await-in-loop
                    await markRecipientStepCompleted({
                      nodeId: node.id,
                      channel: 'email',
                      recipientKey: customerKey,
                      completedStep: emailSteps.length,
                      totalSteps: emailSteps.length,
                      progress,
                      steps: emailSteps,
                      sendMode: emailSendMode,
                    });
                  }
                } else if (sendOutcome?.success) {
                  // eslint-disable-next-line no-await-in-loop
                  await markRecipientStepCompleted({
                    nodeId: node.id,
                    channel: 'email',
                    recipientKey: customerKey,
                    completedStep: stepIndex + 1,
                    totalSteps: emailSteps.length,
                    progress,
                    steps: emailSteps,
                    sendMode: emailSendMode,
                  });
                }
              }
            };

            /**
             * Không sleep theo run-level cho non-continuous schedule.
             * Lý do: mốc chờ đã được quản lý bằng `nextDueAt` theo từng recipient trong ledger,
             * nếu sleep toàn run sẽ làm lệch lịch khi recover/retry và gây "quá hạn nhưng chưa gửi".
             */
            for (let stepIndex = 0; stepIndex < emailSteps.length; stepIndex += 1) {
              // eslint-disable-next-line no-await-in-loop
              await runEmailTemplateStep(emailSteps[stepIndex], stepIndex);
            }
          } else {
            for (const customer of dedupedRecipients) {
              const customerKey = String(customer?.email || '').trim().toLowerCase();
              if (!customerKey) continue;
              // eslint-disable-next-line no-await-in-loop
              const progress = await getRecipientProgress({
                nodeId: node.id,
                channel: 'email',
                recipientKey: customerKey,
              });
              // PR-2 — xem chú thích ở nhánh multi-step phía trên.
              if (progress.updatedAt === null) {
                countFirstSight({ nodeId: node.id, channel: 'email', recipientKey: customerKey, n: 1 });
              }
              if (!shouldProcessRecipientStep({
                progress,
                stepIndex: 0,
                totalSteps: 1,
              })) {
                continue;
              }
              // eslint-disable-next-line no-await-in-loop
              const dedupedSingleStepEmail = await trySyncLedgerFromExistingEmailMessage({
                nodeId: node.id,
                recipientEmail: customerKey,
                emailStepOneBased: 1,
                totalSteps: 1,
                progress,
                scheduleSteps: [{ templateId: config.emailTemplateId || null }],
                sendMode: 'all',
              });
              if (dedupedSingleStepEmail) {
                continue;
              }
              // eslint-disable-next-line no-await-in-loop
              const sendOutcome = await sendEmailWithLogging({
                customer,
                runtimeNode: node,
                stepMeta: null,
                progress,
                applyRandomDelay: true,
              });
              if (sendOutcome?.success) {
                // eslint-disable-next-line no-await-in-loop
                await markRecipientStepCompleted({
                  nodeId: node.id,
                  channel: 'email',
                  recipientKey: customerKey,
                  completedStep: 1,
                  totalSteps: 1,
                  progress,
                  steps: [{ templateId: config.emailTemplateId || null }],
                  sendMode: 'all',
                });
              } else if (sendOutcome?.stopRemainingStepsForRecipient) {
                if (sendOutcome?.preservePendingStep) {
                  const retryScheduledAt = normalizeRetryScheduledAt(sendOutcome.retryScheduledAt);
                  if (retryScheduledAt) {
                    // eslint-disable-next-line no-await-in-loop
                    await upsertRecipientProgress({
                      nodeId: node.id,
                      channel: 'email',
                      recipientKey: customerKey,
                      completedStep: progress?.lastCompletedStep || 0,
                      totalSteps: 1,
                      firstSentAt: progress?.firstSentAt || null,
                      lastCompletedAt: progress?.lastCompletedAt || null,
                      nextDueAt: retryScheduledAt,
                      retryCount: Math.max(1, Number.parseInt(sendOutcome?.retryAttemptCount, 10) || 1),
                    });
                  }
                } else {
                  // eslint-disable-next-line no-await-in-loop
                  await markRecipientStepCompleted({
                    nodeId: node.id,
                    channel: 'email',
                    recipientKey: customerKey,
                    completedStep: 1,
                    totalSteps: 1,
                    progress,
                    steps: [{ templateId: config.emailTemplateId || null }],
                    sendMode: 'all',
                  });
                }
              }
            }
          }

          nodeOutputs[String(node.id)] = sendResults;
          lastOutputItems = sendResults;

          if (dedupedRecipients.length === 0) {
            await campaignExecutionLogService.logExecutionNode({
              campaignId,
              runId,
              node,
              status: 'warning',
              executionData: {
                message: 'Không có người nhận hợp lệ để gửi email',
                items: [],
                schema: [],
                meta: { totalItems: 0 },
              },
            });
          }

          await campaignRunRepository.updateRunProgress(runId, { totalRecipients, successfulSends, failedSends, skippedSends });
          continue;
        }

        if (nodeSubtype === 'get_all_friends') {
          if (flowJsonHasZaloPersonalMulti) {
            const emptyFriends = [];
            nodeOutputs[String(node.id)] = emptyFriends;
            lastOutputItems = emptyFriends;
            await campaignExecutionLogService.logExecutionNode({
              campaignId,
              runId,
              node,
              status: 'warning',
              executionData: {
                message:
                  'Chế độ đa tài khoản Zalo cá nhân — bỏ qua lấy danh sách bạn bè (flow không dùng nguồn này).',
                items: [],
                schema: [],
                meta: {
                  totalItems: 0,
                  skippedReason: 'zalo_personal_multi_account',
                },
              },
            });
            continue;
          }
          const config = campaignFlowService.normalizeNodeReferenceConfig(node.config || {}, resolveNodeId);
          const accountSourceNodeId = String(config.zaloFriendAccountNodeId || '').trim();
          const selectedFriendIds = (Array.isArray(config.zaloSelectedFriendIds) ? config.zaloSelectedFriendIds : [])
            .map((value) => String(value || '').trim())
            .filter((value, idx, arr) => value && arr.indexOf(value) === idx);
          const excludedFriendIds = (Array.isArray(config.zaloExcludedFriendIds) ? config.zaloExcludedFriendIds : [])
            .map((value) => String(value || '').trim())
            .filter((value, idx, arr) => value && arr.indexOf(value) === idx);
          const selectionMode = resolveSelectionMode(config.zaloFriendSelectionMode, selectedFriendIds);
          const extractFriendId = (item) => String(
            item?.uid
            || item?.id
            || item?.userId
            || ''
          ).trim();
          // `fixed` mà chưa chọn ai → 0 bạn (không rơi xuống "tất cả bạn bè"): xem utils/selectionMode.util.js. Trả rỗng NGAY, không
          // kết nối Zalo / không tải toàn bộ bạn bè (rồi tra hồ sơ từng người) chỉ để lọc bỏ hết — tốn quota gọi API và gây sự chú ý vô ích.
          const selectsNobody = selectionMode === 'fixed' && selectedFriendIds.length === 0;
          let items = [];
          if (!selectsNobody) {
            const sourceNodeItems = accountSourceNodeId ? pickNodeItems(accountSourceNodeId) : [];
            const sourceNodeAccount = sourceNodeItems[0] || null;
            const accountFromSourceNode = sourceNodeAccount?.id
              ? await getZaloAccountForRun({
                userId,
                accountId: sourceNodeAccount.id,
                roleCode,
              })
              : null;
            const account = accountFromSourceNode
              || selectedZaloAccount
              || await getZaloAccountForRun({
                userId,
                accountId: config.zaloAccountId,
                roleCode,
              });
            selectedZaloAccount = account;
            const api = await campaignZaloSenderService.getConnectedApiOrSyncStatus({
              accountId: account.id,
              userId: account.userId || userId,
            });
            const count = Number.isFinite(parseInt(config.zaloFriendsCount, 10))
              ? parseInt(config.zaloFriendsCount, 10)
              : undefined;
            const page = Number.isFinite(parseInt(config.zaloFriendsPage, 10))
              ? parseInt(config.zaloFriendsPage, 10)
              : undefined;
            await waitRandomApiDelay('zalo_get_all_friends');
            const friendItems = await campaignZaloSenderService.getAllFriendsWithRetry(api, count, page);
            const allItems = await campaignZaloSenderService.normalizeFriendsWithProfileLookup(api, friendItems);
            items = applyIdSelection(allItems, {
              mode: selectionMode,
              selectedIds: selectedFriendIds,
              excludedIds: excludedFriendIds,
              getId: extractFriendId,
            });
          }
          const mergedFriendData = isContinuousMode
            ? mergeContinuousNodeItems({
                nodeId: node.id,
                nodeSubtype,
                fetchedItems: items,
              })
            : {
                allItems: items,
                newItems: items,
              };
          const outputFriendItems = isContinuousMode ? mergedFriendData.newItems : mergedFriendData.allItems;
          nodeOutputs[String(node.id)] = mergedFriendData.allItems;
          lastOutputItems = mergedFriendData.allItems;

          await campaignExecutionLogService.logExecutionNode({
            campaignId,
            runId,
            node,
            status: 'success',
            executionData: {
              message: isContinuousMode
                ? `Lấy danh sách bạn bè Zalo thành công (${outputFriendItems.length}/${mergedFriendData.allItems.length})`
                : `Lấy danh sách bạn bè Zalo thành công (${outputFriendItems.length})`,
              items: outputFriendItems.slice(0, 100),
              schema: campaignFlowService.buildSchemaFromRows(outputFriendItems),
              meta: {
                totalItems: mergedFriendData.allItems.length,
                filtered: isSelectionFiltered({ mode: selectionMode, excludedIds: excludedFriendIds }),
                selectionMode,
                accountSourceNodeId: accountSourceNodeId || null,
                ...(isContinuousMode
                  ? {
                      newItems: outputFriendItems.length,
                      accumulatedItems: mergedFriendData.allItems.length,
                      continuousMode: true,
                    }
                  : {}),
              },
            },
          });
          continue;
        }

        if (nodeSubtype === 'get_all_groups') {
          const config = campaignFlowService.normalizeNodeReferenceConfig(node.config || {}, resolveNodeId);
          const accountSourceNodeId = String(config.zaloGroupAccountNodeId || '').trim();
          const sourceNodeItems = accountSourceNodeId ? pickNodeItems(accountSourceNodeId) : [];
          const sourceNodeAccount = sourceNodeItems[0] || null;
          const accountFromSourceNode = sourceNodeAccount?.id
            ? await getZaloAccountForRun({
              userId,
              accountId: sourceNodeAccount.id,
              roleCode,
            })
            : null;
          const account = accountFromSourceNode
            || selectedZaloAccount
            || await getZaloAccountForRun({
              userId,
              accountId: config.zaloAccountId,
              roleCode,
            });
          selectedZaloAccount = account;
          const api = await campaignZaloSenderService.getConnectedApiOrSyncStatus({
            accountId: account.id,
            userId: account.userId || userId,
          });
          await waitRandomApiDelay('zalo_get_all_groups');
          const groupResp = await campaignZaloSenderService.getAllGroupsWithRetry(api);
          const baseItems = campaignZaloSenderService.extractGroupsFromResponse(groupResp);
          const allItems = await campaignZaloSenderService.enrichGroupNames(api, baseItems);
          const isSelectionSnapshotLocked = Boolean(config.zaloGroupSelectionSnapshotLocked);
          const selectedGroupIds = (Array.isArray(config.zaloSelectedGroupIds) ? config.zaloSelectedGroupIds : [])
            .map((value) => String(value || '').trim())
            .filter((value, idx, arr) => value && arr.indexOf(value) === idx);
          const selectedSet = new Set(selectedGroupIds);
          // Nếu người dùng đã khóa snapshot từ thao tác "chọn tất cả", không tự động thêm nhóm mới ở lượt quét sau.
          const items = (selectedSet.size > 0 || isSelectionSnapshotLocked)
            ? allItems.filter((item) => selectedSet.has(String(item.groupId || '').trim()))
            : allItems;
          nodeOutputs[String(node.id)] = items;
          lastOutputItems = items;

          await campaignExecutionLogService.logExecutionNode({
            campaignId,
            runId,
            node,
            status: 'success',
            executionData: {
              message: `Lấy thông tin nhóm Zalo thành công (${items.length})`,
              items: items.slice(0, 100),
              schema: campaignFlowService.buildSchemaFromRows(items),
              meta: {
                totalItems: items.length,
                filtered: selectedSet.size > 0 || isSelectionSnapshotLocked,
                selectionSnapshotLocked: isSelectionSnapshotLocked,
                accountSourceNodeId: accountSourceNodeId || null,
                version: String(groupResp?.version || ''),
              },
            },
          });
          continue;
        }

        if (nodeSubtype === 'send_zalo_personal') {
          const config = campaignFlowService.normalizeNodeReferenceConfig(node.config || {}, resolveNodeId);
          const poolCfg = mergeZaloSelectPoolConfig(node.id);
          const poolFromSelect = isTruthyConfigFlag(poolCfg, 'zaloPoolMultiAccountEnabled');
          const poolIdsSelect = [...new Set(
            (Array.isArray(poolCfg.zaloPoolAccountIds) ? poolCfg.zaloPoolAccountIds : [])
              .map((id) => String(id || '').trim())
              .filter(Boolean)
          )];
          const rawMultiIds = poolFromSelect
            ? poolIdsSelect
            : (Array.isArray(config.zaloPersonalAccountIds) ? config.zaloPersonalAccountIds : []);
          const multiAccountIds = [...new Set(
            rawMultiIds.map((id) => String(id || '').trim()).filter(Boolean)
          )];
          const multiEnabled = multiAccountIds.length > 0 && (
            poolFromSelect || isTruthyConfigFlag(config, 'zaloPersonalMultiAccountEnabled')
          );

          // PR-9 Việc 1 — thử từng id trong danh sách nhiều tài khoản theo thứ tự, không cứng
          // lấy phần tử đầu (tài khoản đầu chết trước đây làm chết cả node dù tài khoản khác
          // trong danh sách vẫn dùng được).
          const account = selectedZaloAccount
            || (multiEnabled
              ? (await this.pickFirstUsableZaloAccount({ ids: multiAccountIds, userId, roleCode, accessibleAccountIds: zaloAccessibleIds })).account
              : await getZaloAccountForRun({
                userId,
                accountId: config.zaloAccountId,
                roleCode,
              }));
          selectedZaloAccount = account;
          const api = multiEnabled
            ? null
            : await campaignZaloSenderService.getConnectedApiOrSyncStatus({
              accountId: account.id,
              userId: account.userId || userId,
            });

          const recipientType = String(config.zaloRecipientType || 'phone').trim().toLowerCase() === 'uid'
            ? 'uid'
            : 'phone';
          const recipientSource = config.zaloRecipientSource || config.recipientSource || 'manual';
          const manualPhones = config.zaloRecipientPhones || config.recipientPhones || '';
          const sourceNodeId = config.zaloRecipientNodeId || config.recipientNodeId || '';
          const sourceField = config.zaloRecipientField
            || config.recipientField
            || (recipientType === 'uid' ? 'uid' : 'phone');
          let sourceRowsCount = 0;
          let withRecipientCount = 0;
          let skippedNoRecipientCount = 0;
          let skippedAlreadySentCount = 0;
          let skippedNotDueCount = 0;
          let skippedCompletedCount = 0;
          let skippedUnreachableCount = 0;
          let skippedConsentRefusedCount = 0;
          let skippedSenderBlockedCount = 0;
          let attemptedSendsCount = 0;

          const resolveZaloRecipients = () => {
            // For node source: scan multiple field names per row so customers with
            // zalo_phone (but no phone) or zalo_id (uid mode) are not silently skipped.
            if (recipientSource === 'node' && String(sourceNodeId || '').trim()) {
              const sourceItems = pickNodeItems(sourceNodeId);
              sourceRowsCount = sourceItems.length;
              const fallbackFields = recipientType === 'uid'
                ? [sourceField, 'zalo_id', 'zaloId', 'uid'].filter((v, i, arr) => v && arr.indexOf(v) === i)
                : [sourceField, 'phone', 'zalo_phone', 'zaloPhone'].filter((v, i, arr) => v && arr.indexOf(v) === i);

              const dedupMap = new Map();
              sourceItems.forEach((item) => {
                let matched = false;
                for (const field of fallbackFields) {
                  const raw = item?.[field];
                  const values = Array.isArray(raw)
                    ? raw.flatMap((inner) => campaignZaloSenderService.parseListText(inner))
                    : campaignZaloSenderService.parseListText(raw);
                  if (values.length === 0) continue;
                  // First field with data wins for this row; add all its values then stop.
                  values.forEach((value) => {
                    let key = String(value || '').trim();
                    // recipientType 'phone' — chuẩn hoá số mất số 0 đầu (Excel/Sheets). 'uid' thì
                    // không phải SĐT, không chạm vào (fallbackFields ở nhánh đó cũng chỉ quét
                    // zalo_id/zaloId/uid, không lẫn giá trị SĐT).
                    if (recipientType === 'phone') key = normalizePhoneEntryValue(key);
                    if (key && !dedupMap.has(key)) dedupMap.set(key, { value: key, row: item || null });
                  });
                  matched = true;
                  break;
                }

                if (!matched && recipientType === 'phone') {
                  const headerKey = Object.keys(item || {}).find((k) => isPhoneHeader(k));
                  if (headerKey) {
                    const raw = item?.[headerKey];
                    const values = Array.isArray(raw)
                      ? raw.flatMap((inner) => campaignZaloSenderService.parseListText(inner))
                      : campaignZaloSenderService.parseListText(raw);
                    if (values.length > 0) {
                      values.forEach((value) => {
                        let key = String(value || '').trim();
                        if (recipientType === 'phone') key = normalizePhoneEntryValue(key);
                        if (key && !dedupMap.has(key)) dedupMap.set(key, { value: key, row: item || null });
                      });
                      matched = true;
                    }
                  }
                }

                if (matched) {
                  withRecipientCount += 1;
                } else {
                  skippedNoRecipientCount += 1;
                }
              });

              const dedupedRecipients = Array.from(dedupMap.keys());
              const recipientEntryMap = new Map(dedupMap.entries());
              return { dedupedRecipients, recipientEntryMap };
            }

            // Manual source: original behaviour unchanged.
            const recipientEntries = collectEntriesFromSource({
              sourceMode: recipientSource,
              manualValue: manualPhones,
              sourceNodeId,
              sourceField,
              normalizePhoneEntries: recipientType === 'phone',
            });
            sourceRowsCount = recipientEntries.length;
            withRecipientCount = recipientEntries.length;
            skippedNoRecipientCount = 0;
            const rawRecipients = recipientEntries.map((entry) => entry.value);
            const dedupedRecipients = Array.from(
              new Set(rawRecipients.map((item) => String(item || '').trim()).filter(Boolean))
            );
            const recipientEntryMap = new Map(
              recipientEntries.map((entry) => [String(entry?.value || '').trim(), entry])
            );
            return { dedupedRecipients, recipientEntryMap };
          };
          let { dedupedRecipients, recipientEntryMap } = resolveZaloRecipients();

          const syncRecipientAuditMetadata = async () => {
            const audit = {
              sourceRows: sourceRowsCount,
              withRecipient: withRecipientCount,
              deduped: Array.isArray(dedupedRecipients) ? dedupedRecipients.length : 0,
              skippedNoRecipient: skippedNoRecipientCount,
              skippedAlreadySent: skippedAlreadySentCount,
              skippedNotDue: skippedNotDueCount,
              skippedCompleted: skippedCompletedCount,
              skippedUnreachable: skippedUnreachableCount,
              skippedConsentRefused: skippedConsentRefusedCount,
              skippedSenderBlocked: skippedSenderBlockedCount,
              attempted: attemptedSendsCount,
              updatedAt: toHoChiMinhIso(),
            };
            await (campaignRunRepository.mergeRunMetadata?.(runId, { recipientAudit: audit }) || Promise.resolve()).catch(() => {});
          };
          /**
           * Chỉ nhận step có templateId hợp lệ để tránh lỗi runtime khi UI tạo sẵn step rỗng.
           */
          const templateSteps = Array.isArray(config.zaloPersonalTemplateSteps)
            ? config.zaloPersonalTemplateSteps.filter((step) => Number.isFinite(parseInt(step?.templateId, 10)))
            : [];
          const sendResults = [];
          const unavailableMultiAccountIds = new Set();
          const unavailableMultiAccountErrors = new Map();
          /**
           * Theo dõi template Zalo cá nhân: mỗi lần đổi `stepIndex` (template 1 → 2),
           * chuỗi «Đã gửi X/Y» trong log chỉ đếm trong phạm vi template hiện tại (Y = số người nhận).
           */
          let lastZaloPersonalTemplateStepIndex = null;
          let zaloPersonalStepProgressStart = 0;
          /**
           * Đếm silent-drop trong lượt chạy này (Zalo trả msgId = 0 → không xác nhận phát tin).
           * Đây là tín hiệu MẠNH (Zalo đã từ chối phát tin) — dùng để tự dừng lượt chạy khi tỉ lệ
           * quá cao, tránh đốt slot và rủi ro khoá nick (sự cố production 23/10/2026).
           * Lưu ý: tín hiệu silent-drop ở tầng "msgId > 0 nhưng Zalo âm thầm bỏ" KHÔNG quan sát
           * được từ phía backend — xem zaloSilentDropGuard.util.js.
           */
          let zaloPersonalSilentDropCount = 0;
          let zaloPersonalConsecutiveSilentDrops = 0;
          /**
           * Chuẩn hóa payload execution cho node gửi Zalo cá nhân để UI log luôn tích lũy đúng.
           *
           * @param {object} payload kết quả gửi hiện tại
           * @returns {{message: string, items: Array<object>, schema: Array<object>, meta: object}}
           */
          const buildSendZaloPersonalExecutionData = (payload = {}) => {
            const item = { ...payload };
            // Meta tách 3 con số để UI hiện được: attempted = đã xử lý, sent = gửi thật,
            // notDelivered = không tới nơi. Trước đây chỉ có attempted (đếm cả lần hỏng) →
            // UI tưởng mọi người trong danh sách đều đã nhận tin.
            const progressCounters = resolveZaloProgressCounters({
              successfulSends,
              failedSends,
              skippedSends,
            });
            return {
              message: String(payload?.messageText || payload?.message || ''),
              items: [item],
              schema: campaignFlowService.buildSchemaFromRows([item]),
              meta: {
                attempted: progressCounters.processed,
                sent: progressCounters.sent,
                skipped: progressCounters.skipped,
                failed: progressCounters.failed,
                notDelivered: progressCounters.notDelivered,
                totalItems: sendResults.length,
              },
            };
          };
          const buildZaloPersonalErrorObservation = (error) => {
            const observed = campaignZaloSenderService.extractZaloSendObservability(error);
            const classificationError = error && typeof error === 'object'
              ? {
                ...error,
                message: observed.message || error.message,
                code: error.code,
                cause: error.cause,
                response: error.response,
                failedReason: error.failedReason,
                zaloRetry: error.zaloRetry,
              }
              : observed.message || error;
            const classified = classifyZaloSendError(classificationError, {
              stage: observed.stage || error?.stage || 'send',
            });
            return {
              errorStage: observed.stage || error?.stage || null,
              errorCategory: classified.category,
              errorLabel: classified.label,
              lookupMs: observed.lookupMs,
              sendMs: observed.sendMs,
              attempts: observed.attempts,
              cleanMessage: observed.message || String(error?.message || '').trim(),
            };
          };
          const withZaloPersonalObservation = (payload, observation) => ({
            ...payload,
            errorStage: observation?.errorStage || null,
            errorCategory: observation?.errorCategory || null,
            errorLabel: observation?.errorLabel || null,
            lookupMs: observation?.lookupMs ?? null,
            sendMs: observation?.sendMs ?? null,
            attempts: observation?.attempts ?? null,
          });
          /**
           * TỰ DỪNG khi Zalo nuốt tin quá nhiều (silent drop) — sự cố production 23/10/2026:
           * UI hiện "Đã gửi 19/200" nhưng Zalo chỉ nhận ~5 tin, và phần mềm vẫn bắn tiếp 20–25 tin.
           * Tín hiệu ở đây là TẦNG PHÁT HIỆN ĐƯỢC: Zalo trả msgId = 0 (không xác nhận phát tin)
           * → category ZALO_SILENT_DROP. Khi tỉ lệ vượt ngưỡng: dừng lượt chạy + tạm dừng
           * chiến dịch + báo chủ, thay vì đốt slot tiếp và rủi ro khoá nick.
           *
           * Lưu ý: tin Zalo nhận msgId > 0 rồi âm thầm bỏ (anti-spam) KHÔNG quan sát được từ phía
           * backend — số "đã gửi" phía ta chỉ là TRẦN trên thực tế (xem zaloProgressCounters.util.js).
           *
           * @param {object} error lỗi gửi vừa bắt
           * @param {object} account tài khoản Zalo đang gửi (để báo chủ)
           * @returns {Promise<void>}
           */
          const enforceZaloSilentDropGuard = async (error, account) => {
            const observation = buildZaloPersonalErrorObservation(error);
            if (observation.errorCategory !== ZALO_SILENT_DROP_CATEGORY) {
              zaloPersonalConsecutiveSilentDrops = 0;
              return;
            }
            zaloPersonalSilentDropCount += 1;
            zaloPersonalConsecutiveSilentDrops += 1;
            const guard = evaluateZaloSilentDropGuard({
              // +1: lỗi đang xử lý CHƯA được cộng vào failedSends/skippedSends (guard gọi trước các
              // nhánh đếm), nhưng nó đã là 1 lần đã thử gửi — tính vào mẫu số cho đúng.
              attempts: successfulSends + failedSends + skippedSends + 1,
              silentDrops: zaloPersonalSilentDropCount,
              consecutive: zaloPersonalConsecutiveSilentDrops,
            });
            if (!guard.shouldStop) return;
            console.warn(
              `[CampaignRun][ZaloPersonal] run=${runId} account=${account?.id} `
              + `Zalo nuốt tin quá nhiều (${guard.reason}) → dừng lượt chạy + tạm dừng chiến dịch. `
              + `Đã gửi ${successfulSends}, không tới nơi ${failedSends + skippedSends}.`
            );
            await campaignCrudRepository.pauseCampaignIfActive(campaignId);
            // Báo chủ chiến dịch (chuông + email) — cùng khuôn "gửi chậm bất thường".
            this._notifySendingSlowFireAndForget({
              runId,
              campaignId,
              cause: 'silent_drop',
              accountName: account?.displayName || null,
            });
            const stopNote = new Error(
              `Zalo không xác nhận phát tin với nhiều người nhận (${guard.reason}). `
              + 'Chiến dịch đã được tạm dừng để tránh gửi thêm và rủi ro khoá tài khoản Zalo. '
              + 'Vui lòng kiểm tra lại danh sách người nhận hoặc thử tài khoản Zalo khác rồi kích hoạt lại chiến dịch.'
            );
            stopNote.code = 'CAMPAIGN_PAUSED_BY_ZALO_SILENT_DROP';
            throw stopNote;
          };

          /**
           * Xáo trộn mảng (Fisher–Yates) để chọn tài khoản gửi ngẫu nhiên trong pool.
           *
           * @param {Array<string>} input
           * @returns {Array<string>}
           */
          const shuffleMultiAccountIds = (input) => {
            const arr = [...input];
            for (let i = arr.length - 1; i > 0; i -= 1) {
              const j = Math.floor(Math.random() * (i + 1));
              [arr[i], arr[j]] = [arr[j], arr[i]];
            }
            return arr;
          };
          // Lưu binding account theo recipient trong phạm vi node hiện tại để các step kế tiếp dùng ổn định.
          const recipientBindingMap = new Map();

          /**
           * Re-check các tài khoản đã từng bị loại do lỗi login để đưa lại vào pool nếu đã đăng nhập lại.
           * @returns {Promise<void>}
           */
          const recoverUnavailableMultiAccounts = async () => {
            if (!unavailableMultiAccountIds.size) return;
            const pendingRecoverIds = Array.from(unavailableMultiAccountIds);
            for (const accountId of pendingRecoverIds) {
              try {
                // eslint-disable-next-line no-await-in-loop
                const recoveredAccount = await getZaloAccountForRun({
                  userId,
                  accountId,
                  roleCode,
                });
                // eslint-disable-next-line no-await-in-loop
                await campaignZaloSenderService.getConnectedApiOrSyncStatus({
                  accountId: recoveredAccount.id,
                  userId: recoveredAccount.userId || userId,
                });
                unavailableMultiAccountIds.delete(String(accountId));
                unavailableMultiAccountErrors.delete(String(accountId));
              } catch {
                // Chưa recover thì giữ nguyên blacklist và thử lại ở lần pick tiếp theo.
              }
            }
          };
          /**
           * Chọn tài khoản Zalo gửi khi bật đa tài khoản: ưu tiên binding theo SĐT; UID thì xáo trộn pool (không lưu DB).
           *
           * @param {string} recipient
           * @param {'phone'|'uid'} rt
           * @param {object} [options]
           * @param {boolean} [options.requiresPhoneLookup=true]
           * @returns {Promise<object>}
           */
          const pickMultiZaloPersonalAccount = async (
            recipient,
            rt,
            { requiresPhoneLookup = true } = {}
          ) => {
            const poolSet = new Set(multiAccountIds.map((x) => String(x)));
            await recoverUnavailableMultiAccounts();
            const availablePoolIds = multiAccountIds.filter(
              (id) => !unavailableMultiAccountIds.has(String(id || '').trim())
            );
            if (!availablePoolIds.length) {
              const allUnavailableError = new Error(
                'Tất cả tài khoản Zalo trong pool đều mất đăng nhập hoặc không sẵn sàng.'
              );
              allUnavailableError.code = 'ALL_ZALO_POOL_ACCOUNTS_UNAVAILABLE';
              allUnavailableError.unavailableAccountIds = [...unavailableMultiAccountIds];
              allUnavailableError.unavailableReasons = Object.fromEntries(unavailableMultiAccountErrors.entries());
              throw allUnavailableError;
            }
            /**
             * Map ghim account theo từng khách trong suốt node hiện tại:
             * - Ưu tiên khóa theo customerId (nếu có)
             * - fallback về SĐT chuẩn hóa (phone) hoặc UID
             * Nhờ đó 3 step của cùng khách luôn đi qua cùng một tài khoản Zalo.
             */
            const buildRecipientBindingKey = (entry = null) => {
              const customerId = extractCustomerIdFromRow(entry);
              if (customerId != null && String(customerId).trim()) {
                return `customer:${String(customerId).trim()}`;
              }
              if (rt === 'phone') {
                const normalizedPhone = zaloCampaignRecipientService.normalizePhone(recipient);
                if (normalizedPhone) return `phone:${normalizedPhone}`;
              }
              const uidValue = String(
                extractZaloUidFromRow(entry)
                || recipient
                || ''
              ).trim().toLowerCase();
              return uidValue ? `uid:${uidValue}` : '';
            };
            const bindingKey = buildRecipientBindingKey(
              recipientEntryMap.get(String(recipient || '').trim())?.row || null
            );
            const pinnedAccountId = bindingKey ? String(recipientBindingMap.get(bindingKey) || '') : '';
            if (
              pinnedAccountId
              && poolSet.has(pinnedAccountId)
              && !unavailableMultiAccountIds.has(pinnedAccountId)
            ) {
              return getZaloAccountForRun({
                userId,
                accountId: pinnedAccountId,
                roleCode,
              });
            }

            if (rt === 'phone') {
              const normalized = zaloCampaignRecipientService.normalizePhone(recipient);
              if (normalized) {
                const bound = await zaloCampaignRecipientService.getBoundSenderAccountId(
                  userId,
                  normalized,
                  runId
                );
                if (
                  bound
                  && poolSet.has(String(bound))
                  && !unavailableMultiAccountIds.has(String(bound))
                ) {
                  if (bindingKey) {
                    recipientBindingMap.set(bindingKey, String(bound));
                  }
                  return getZaloAccountForRun({
                    userId,
                    accountId: bound,
                    roleCode,
                  });
                }
              }
              const nowMs = Date.now();
              const order = shuffleMultiAccountIds([...availablePoolIds]);
              const notInPhoneCooldown = requiresPhoneLookup
                ? order.filter((id) => {
                    const until = this.zaloRateLimiter.getPhoneLookupCooldownUntil(String(id));
                    return until <= nowMs;
                  })
                : order;
              if (requiresPhoneLookup && notInPhoneCooldown.length === 0 && order.length > 0) {
                // Mọi tài khoản trong pool đều đang cooldown tra số — KHÔNG được lấy đại một
                // tài khoản đang bị phạt để gửi tiếp (mỗi lượt như vậy lại cộng thêm vào hạn mức
                // đang cạn). Phải chờ tới mốc cooldown gần nhất rồi nhả slot cho scheduler resume.
                const earliestUntilMs = Math.min(
                  ...order.map((id) => this.zaloRateLimiter.getPhoneLookupCooldownUntil(String(id)))
                );
                const waitMs = Math.max(0, earliestUntilMs - nowMs);
                console.log(
                  `[CampaignRun][ZaloPersonal] run=${runId} tất cả tài khoản trong pool đều đang `
                  + `cooldown tra số → chờ đến epoch_ms=${earliestUntilMs} wait_ms=${waitMs}`
                );
                if (waitMs > 0) {
                  await this.persistZaloDeferYieldSlot({
                    runId,
                    campaignId,
                    waitMs,
                    reason: 'all_accounts_phone_lookup_cooldown',
                    accountName: `pool ${order.length} tài khoản`,
                  });
                }
              }
              const tryOrder = notInPhoneCooldown.length > 0 ? notInPhoneCooldown : order;
              const pickedId = tryOrder[0];
              if (normalized) {
                await zaloCampaignRecipientService.bindSenderAccount(userId, normalized, pickedId, runId);
              }
              if (bindingKey) {
                recipientBindingMap.set(bindingKey, String(pickedId));
              }
              return getZaloAccountForRun({
                userId,
                accountId: pickedId,
                roleCode,
              });
            }
            const uidOrder = shuffleMultiAccountIds([...availablePoolIds]);
            const pickedUidAccountId = String(uidOrder[0] || '');
            if (bindingKey && pickedUidAccountId) {
              recipientBindingMap.set(bindingKey, pickedUidAccountId);
            }
            return getZaloAccountForRun({
              userId,
              accountId: pickedUidAccountId,
              roleCode,
            });
          };

          const sendSingleRecipient = async ({
            recipient,
            message,
            attachments = [],
            stepMeta = null,
            variables = {},
            entryRow = null,
          }) => {
            attemptedSendsCount += 1;
            /**
             * Đồng bộ mốc đếm theo template: khi stepIndex đổi (template 1 → template 2),
             * tiến độ hiển thị quay về 1/N trong phạm vi template hiện tại.
             */
            const syncZaloPersonalTemplateProgress = () => {
              const si = stepMeta?.stepIndex;
              if (si != null && dedupedRecipients.length > 0) {
                if (lastZaloPersonalTemplateStepIndex !== si) {
                  lastZaloPersonalTemplateStepIndex = si;
                  zaloPersonalStepProgressStart = successfulSends + failedSends + skippedSends;
                }
              }
            };
            const buildZaloPersonalProgressMessage = () => {
              const si = stepMeta?.stepIndex;
              const counters = { successfulSends, failedSends, skippedSends };
              if (si != null && dedupedRecipients.length > 0) {
                return formatZaloPersonalProgressMessage(
                  counters,
                  dedupedRecipients.length,
                  zaloPersonalStepProgressStart
                );
              }
              return formatZaloPersonalProgressMessage(counters, totalRecipients, 0);
            };
            const getZaloPersonalProgressForLog = () => {
              const si = stepMeta?.stepIndex;
              const counters = { successfulSends, failedSends, skippedSends };
              if (si != null && dedupedRecipients.length > 0) {
                return formatZaloProgressForLog(
                  counters,
                  dedupedRecipients.length,
                  zaloPersonalStepProgressStart
                );
              }
              return formatZaloProgressForLog(counters, totalRecipients, 0);
            };
            let zaloMessageId = null;
            let customerId = extractCustomerIdFromRow(entryRow);
            // Extract Zalo UID from entry row (available when source is a Zalo friends node)
            const entryZaloUid = extractZaloUidFromRow(entryRow);
            const knownUid = entryZaloUid
              || (recipientType === 'phone'
                ? await customerMutationRepository.findKnownZaloUidByPhone(userId, recipient)
                : '');
            const requiresPhoneLookup = recipientType === 'phone' && !knownUid;
            let trackingToken = '';
            let resolvedRecipientZaloName = null;

            /** Tài khoản/API thực tế cho lần gửi (đa tài khoản thì khác nhau theo SĐT). */
            let workingAccount = account;
            let workingApi = api;
            try {
              syncZaloPersonalTemplateProgress();
              if (recipientType === 'phone') {
                // eslint-disable-next-line no-await-in-loop
                const unreachableInfo = typeof zaloCampaignRecipientService.getPhoneUnreachableInfo === 'function'
                  ? await zaloCampaignRecipientService.getPhoneUnreachableInfo(userId, recipient)
                  : { unreachable: await zaloCampaignRecipientService.isPhoneUnreachable(userId, recipient), reason: null, unblockAt: null };
                if (unreachableInfo?.unreachable) {
                  skippedSends += 1;
                  skippedUnreachableCount += 1;
                  const unblockDateText = unreachableInfo.unblockAt
                    ? new Date(unreachableInfo.unblockAt).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
                    : null;
                  const reasonLabelMap = {
                    stranger_blocked: 'khách chặn tin người lạ (vẫn có thể gửi lời mời kết bạn)',
                    sender_blocked: 'tài khoản gửi bị khách chặn',
                    policy_violation: 'Zalo tạm chặn theo chính sách',
                    not_found: 'số này chưa dùng Zalo',
                  };
                  const readableReason = reasonLabelMap[unreachableInfo.reason] || 'chưa gửi được Zalo';
                  const friendlySkipDetail = unblockDateText
                    ? `Tạm chặn (${readableReason}), tự mở lại ngày ${unblockDateText}.`
                    : `Tạm chặn (${readableReason}), không tốn lượt gửi.`;
                  const progressMessage = buildZaloPersonalProgressMessage();
                  const sentAt = toHoChiMinhIso();
                  const accForLog = workingAccount;
                  const senderName = resolveZaloSenderName(accForLog);
                  const zaloName = resolveZaloRecipientName({
                    entryRow,
                    sendResult: null,
                    fallbackRecipient: recipient,
                  });
                  const skipPayload = {
                    channel: 'zalo_personal',
                    accountId: accForLog.id,
                    accountName: accForLog.displayName,
                    senderName,
                    zaloName,
                    groupName: null,
                    recipientType,
                    recipient,
                    customerId,
                    zaloMessageId: null,
                    phone: recipient,
                    message,
                    status: 'skipped',
                    skipReason: 'zalo_unreachable_cached',
                    skipDetail: friendlySkipDetail,
                    messageText: progressMessage,
                    sentAt,
                    templateId: stepMeta?.templateId || null,
                    stepIndex: stepMeta?.stepIndex || null,
                    attachmentsCount: Array.isArray(attachments) ? attachments.length : 0,
                    trackingToken: '',
                    variables,
                  };
                  sendResults.push(skipPayload);
                  {
                    const zpLog = getZaloPersonalProgressForLog();
                    await campaignExecutionLogService.logExecutionNode({
                      campaignId,
                      runId,
                      node,
                      status: 'success',
                      progressCurrent: zpLog.current,
                      progressTotal: zpLog.total,
                      executionData: buildSendZaloPersonalExecutionData(skipPayload),
                    });
                  }
                  return { success: true, skippedUnreachable: true };
                }
              }
              // Dòng gửi theo uid vẫn phải kiểm đồng ý theo SĐT, nên phải dò cột SĐT theo
              // ĐÚNG bộ tên mà đường gửi vẫn dùng (`campaignZaloSender.service.js:1156-1179`).
              // Chỉ dò `phone` + `sdt` là chốt đồng ý tự tắt im lặng với bảng dữ liệu đặt tên
              // cột kiểu `so_dien_thoai`/`phone_number`/`mobile` — lead đã từ chối vẫn nhận tin.
              const phoneForConsent = recipientType === 'phone'
                ? recipient
                : ([
                  entryRow?.phone, entryRow?.phoneNumber, entryRow?.phone_number,
                  entryRow?.zaloPhone, entryRow?.zalo_phone, entryRow?.mobile,
                  entryRow?.mobilePhone, entryRow?.mobile_phone, entryRow?.phoneNo,
                  entryRow?.phone_no, entryRow?.contactPhone, entryRow?.contact_phone,
                  entryRow?.sdt, entryRow?.so_dien_thoai,
                ].find((value) => String(value ?? '').trim() !== '') ?? null);
              if (phoneForConsent) {
                // eslint-disable-next-line no-await-in-loop
                const consentRefused = await zaloCampaignRecipientService.isLeadPhoneConsentRefused(
                    userId,
                    phoneForConsent
                  );
                if (consentRefused) {
                  skippedSends += 1;
                  skippedConsentRefusedCount += 1;
                  const progressMessage = buildZaloPersonalProgressMessage();
                  const sentAt = toHoChiMinhIso();
                  const accForLog = workingAccount;
                  const senderName = resolveZaloSenderName(accForLog);
                  const zaloName = resolveZaloRecipientName({
                    entryRow,
                    sendResult: null,
                    fallbackRecipient: recipient,
                  });
                  const skipPayload = {
                    channel: 'zalo_personal',
                    accountId: accForLog.id,
                    accountName: accForLog.displayName,
                    senderName,
                    zaloName,
                    groupName: null,
                    recipientType,
                    recipient,
                    customerId,
                    zaloMessageId: null,
                    phone: recipientType === 'phone' ? recipient : phoneForConsent,
                    message,
                    status: 'skipped',
                    skipReason: 'consent_refused',
                    skipDetail: 'Khách đã từ chối nhận tin ở biểu mẫu/landing — bỏ qua, không tra số.',
                    messageText: progressMessage,
                    sentAt,
                    templateId: stepMeta?.templateId || null,
                    stepIndex: stepMeta?.stepIndex || null,
                    attachmentsCount: Array.isArray(attachments) ? attachments.length : 0,
                    trackingToken: '',
                    variables,
                  };
                  sendResults.push(skipPayload);
                  {
                    const zpLog = getZaloPersonalProgressForLog();
                    // eslint-disable-next-line no-await-in-loop
                    await campaignExecutionLogService.logExecutionNode({
                      campaignId,
                      runId,
                      node,
                      status: 'success',
                      progressCurrent: zpLog.current,
                      progressTotal: zpLog.total,
                      executionData: buildSendZaloPersonalExecutionData(skipPayload),
                    });
                  }
                  return { success: true, skippedConsentRefused: true };
                }
              }
              if (multiEnabled) {
                const maxSwitchAttempt = Math.max(1, multiAccountIds.length);
                let switched = false;
                for (let switchAttempt = 0; switchAttempt < maxSwitchAttempt; switchAttempt += 1) {
                // eslint-disable-next-line no-await-in-loop
                workingAccount = await pickMultiZaloPersonalAccount(recipient, recipientType, {
                  requiresPhoneLookup,
                });
                // eslint-disable-next-line no-await-in-loop
                try {
                  // eslint-disable-next-line no-await-in-loop
                  workingApi = await campaignZaloSenderService.getConnectedApiOrSyncStatus({
                    accountId: workingAccount.id,
                    userId: workingAccount.userId || userId,
                  });
                  unavailableMultiAccountIds.delete(String(workingAccount.id || '').trim());
                  unavailableMultiAccountErrors.delete(String(workingAccount.id || '').trim());
                  switched = true;
                  break;
                } catch (accountError) {
                  if (!this.isZaloAccountUnavailableError(accountError)) {
                    throw accountError;
                  }
                  const unavailableAccountId = String(workingAccount?.id || '').trim();
                  if (unavailableAccountId) {
                    unavailableMultiAccountIds.add(unavailableAccountId);
                    unavailableMultiAccountErrors.set(
                      unavailableAccountId,
                      String(accountError?.message || '').trim() || 'account_unavailable'
                    );
                  }
                  if (unavailableMultiAccountIds.size >= multiAccountIds.length) {
                    const allUnavailableError = new Error(
                      'Tất cả tài khoản Zalo trong pool đều mất đăng nhập hoặc không sẵn sàng.'
                    );
                    allUnavailableError.code = 'ALL_ZALO_POOL_ACCOUNTS_UNAVAILABLE';
                    allUnavailableError.unavailableAccountIds = [...unavailableMultiAccountIds];
                    allUnavailableError.unavailableReasons = Object.fromEntries(unavailableMultiAccountErrors.entries());
                    throw allUnavailableError;
                  }
                }
              }
              if (!switched) {
                const allUnavailableError = new Error(
                  'Tất cả tài khoản Zalo trong pool đều mất đăng nhập hoặc không sẵn sàng.'
                );
                allUnavailableError.code = 'ALL_ZALO_POOL_ACCOUNTS_UNAVAILABLE';
                allUnavailableError.unavailableAccountIds = [...unavailableMultiAccountIds];
                allUnavailableError.unavailableReasons = Object.fromEntries(unavailableMultiAccountErrors.entries());
                throw allUnavailableError;
              }
              await waitRandomApiDelay('zalo_personal_multi_account');
            }
            const sendOutcome = await this.runWithZaloAccountMutex(
              workingAccount.id,
              async () => {
              await assertSendQuotaOrYield('zalo');
              // Policy Zalo outbound: giới hạn theo tài khoản + kênh (có thể override từng TK trên zalo_settings).
              await enforceZaloOutboundPolicyBeforeSend({
                accountId: workingAccount.id,
                channel: 'zalo_personal',
                zaloAccountPolicyHint: workingAccount,
                requiresPhoneLookup,
              });
              customerId = await ensureCustomerForZaloPersonalRecipient({
                userId,
                recipientType,
                recipient,
                entryRow,
                customerId,
                entryUid: entryZaloUid,
              });
              /**
               * Resolve UID trước khi tạo tracking để tránh lưu tracking "mồ côi"
               * trong các trường hợp Zalo trả về lỗi tra số/quota và cần defer.
               */
              const lookupStartedAt = Date.now();
              let lookupMs = null;
              let resolvedRecipientUid = null;
              let lookupZaloName = null;
              if (!requiresPhoneLookup) {
                resolvedRecipientUid = recipientType === 'uid' ? recipient : knownUid;
                lookupMs = 0;
                lookupZaloName = null;
                const source = entryZaloUid ? 'row' : 'customer';
                console.log(
                  `[CampaignRun][ZaloPersonal] run=${runId} recipient=${recipient} lookup_skipped=true source=${source} known_uid=${resolvedRecipientUid}`
                );
              } else {
                try {
                  const lookupResult = await campaignZaloSenderService.resolveUidFromRecipient({
                    api: workingApi,
                    recipient,
                    recipientType,
                  });
                  lookupMs = Date.now() - lookupStartedAt;
                  resolvedRecipientUid = lookupResult.uid;
                  lookupZaloName = lookupResult.zaloName;
                } catch (error) {
                  campaignZaloSenderService.annotateZaloSendError(error, {
                    stage: 'lookup',
                    lookupMs: Date.now() - lookupStartedAt,
                    attempts: Number.parseInt(error?.zaloRetry?.attempt, 10) || null,
                  });
                  throw error;
                }
              }
              resolvedRecipientZaloName = String(lookupZaloName || '').trim() || null;
              trackingToken = campaignZaloSenderService.createTrackingToken();
              zaloMessageId = await createZaloMessageTrackingRecord({
                nodeId: node.id,
                channel: 'zalo_personal',
                recipientType,
                recipientValue: recipient,
                accountId: workingAccount.id,
                accountName: workingAccount.displayName,
                messageText: message,
                customerId,
                trackingToken,
                trackingMetadata: {
                  stepIndex: stepMeta?.stepIndex ?? null,
                },
              });
              const shouldTrackClickLink = stepMeta?.enableLinkTracking !== false;
              const trackedPayload = shouldTrackClickLink
                ? await campaignZaloSenderService.buildTrackedMessageText({
                    message,
                    trackingBaseUrl,
                    trackingToken,
                    utmSource: UTM_SOURCE_BY_ZALO_CHANNEL.personal,
                    campaignId,
                    runId,
                    customerId,
                    zaloMessageId,
                    zaloUid: entryZaloUid || null,
                    useShortLink: true,
                    includeLinkTargets: true,
                  })
                : String(message || '').trim();
              const trackedMessage = typeof trackedPayload === 'string'
                ? trackedPayload
                : String(trackedPayload?.message || '').trim();
              const trackedLinkTargets = trackedPayload && typeof trackedPayload === 'object'
                ? trackedPayload.linkTargets || {}
                : {};
              await updateZaloMessageTrackingMeta(zaloMessageId, {
                linkTargets: trackedLinkTargets,
              });
              const sendStartedAt = Date.now();
              let sendResult;
              try {
                // PR-A — TRƯỚC lời gọi nhà cung cấp: xem chú thích ở nhánh email phía trên.
                if (campaignShutdownGate.isShuttingDown()) {
                  const shutdownErr = new Error('Tiến trình đang shutdown, tạm dừng gửi Zalo cá nhân.');
                  shutdownErr.code = 'RUN_YIELD_SLOT';
                  throw shutdownErr;
                }
                sendResult = await campaignShutdownGate.trackInFlight(() => campaignZaloSenderService.sendPersonalMessageQueued({
                  userId,
                  accountId: workingAccount.id,
                  recipient: resolvedRecipientUid,
                  recipientType: 'uid',
                  // recipient ở trên là UID đã resolve (dùng để gọi provider); quotaRecipientKey
                  // là định danh gốc từ dữ liệu campaign (phone/uid trước resolve) — ổn định qua
                  // các lần retry cùng logical send, dùng để build reservation key (PR-Q4b).
                  quotaRecipientKey: recipient,
                  // message (bên dưới, tham số gửi thật) đã bị rewrite tracking link/short-code
                  // NGẪU NHIÊN mỗi lần chạy — dùng nó để fingerprint sẽ làm retry lệch fingerprint
                  // và bị 409 IDEMPOTENCY_KEY_REUSED. quotaContentKey giữ nội dung gốc trước khi
                  // rewrite, ổn định qua các lần thử cùng logical send (PR-Q4b, review độc lập).
                  quotaContentKey: message,
                  runId,
                  nodeId: node.id,
                  stepIndex: stepMeta?.stepIndex ?? 1,
                  zaloMessageId,
                  message: trackedMessage,
                  attachments,
                }));
              } catch (error) {
                campaignZaloSenderService.annotateZaloSendError(error, {
                  stage: error?.stage || 'send',
                  lookupMs,
                  sendMs: Date.now() - sendStartedAt,
                  attempts: Number.parseInt(error?.zaloRetry?.attempt, 10) || null,
                });
                throw error;
              }
              sendResult.lookupMs = lookupMs;
              sendResult.sendMs = Number.isFinite(Number(sendResult.sendMs))
                ? Number(sendResult.sendMs)
                : Date.now() - sendStartedAt;
              if (resolvedRecipientZaloName && !sendResult.zaloName && !sendResult.zalo_display) {
                sendResult.zaloName = resolvedRecipientZaloName;
                sendResult.zalo_display = resolvedRecipientZaloName;
              }
              if (isZaloPartialDeliveryResult(sendResult)) {
                return {
                  sendResult,
                  trackedMessage,
                  status: 'partial',
                };
              }
              markZaloOutboundSuccess({
                accountId: workingAccount.id,
                channel: 'zalo_personal',
                zaloAccountPolicyHint: workingAccount,
              });
              return {
                sendResult,
                trackedMessage,
                status: 'success',
              };
            }
          );
          if (sendOutcome?.status === 'partial' || isZaloPartialDeliveryResult(sendOutcome?.sendResult)) {
            failedSends += 1;
            const { sendResult, trackedMessage } = sendOutcome;
            const mapped = mapZaloPartialDelivery(sendResult);
            const progressMessage = buildZaloPersonalProgressMessage();
            const sentAt = toHoChiMinhIso();
            const senderName = resolveZaloSenderName(workingAccount);
            const zaloName = resolveZaloRecipientName({
              entryRow,
              sendResult,
              fallbackRecipient: recipient,
            });
            const failedPayload = withZaloPersonalObservation({
              channel: 'zalo_personal',
              accountId: workingAccount.id,
              accountName: workingAccount.displayName,
              senderName,
              zaloName,
              zalo_display: zaloName,
              groupName: null,
              recipientType,
              recipient,
              customerId,
              zaloMessageId,
              phone: sendResult.phone || (recipientType === 'phone' ? recipient : null),
              message: trackedMessage,
              status: 'partial',
              error: mapped.errorLabel,
              uid: sendResult.uid || null,
              resolvedUid: sendResult.uid || null,
              lookupMs: Number.isFinite(Number(sendResult.lookupMs)) ? Number(sendResult.lookupMs) : null,
              sendMs: Number.isFinite(Number(sendResult.sendMs)) ? Number(sendResult.sendMs) : null,
              messageText: progressMessage,
              sentAt,
              templateId: stepMeta?.templateId || null,
              stepIndex: stepMeta?.stepIndex || null,
              attachmentsCount: Array.isArray(attachments) ? attachments.length : 0,
              trackingToken,
              variables,
              dispatchCount: mapped.dispatchCount,
              failedDispatchIndex: mapped.failedDispatchIndex,
            }, {
              errorStage: mapped.errorStage,
              errorCategory: mapped.errorCategory,
              errorLabel: mapped.errorLabel,
              lookupMs: Number.isFinite(Number(sendResult.lookupMs)) ? Number(sendResult.lookupMs) : null,
              sendMs: Number.isFinite(Number(sendResult.sendMs)) ? Number(sendResult.sendMs) : null,
              attempts: null,
              cleanMessage: mapped.errorLabel,
            });
            await updateZaloMessageTrackingMeta(zaloMessageId, {
              status: 'failed',
              error: mapped.errorLabel,
              errorCategory: mapped.errorCategory,
              errorLabel: mapped.errorLabel,
              stepIndex: stepMeta?.stepIndex ?? null,
            });
            sendResults.push(failedPayload);
            {
              const zpLog = getZaloPersonalProgressForLog();
              await campaignExecutionLogService.logExecutionNode({
                campaignId,
                runId,
                node,
                status: 'failed',
                progressCurrent: zpLog.current,
                progressTotal: zpLog.total,
                errorMessage: mapped.errorLabel,
                executionData: buildSendZaloPersonalExecutionData(failedPayload),
              });
            }
            return buildZaloPartialCampaignOutcome(sendResult);
          }
          successfulSends += 1;
          void this._clearQuotaPauseStateAfterProgress(runId);
          const { sendResult, trackedMessage } = sendOutcome;
              const progressMessage = buildZaloPersonalProgressMessage();
              // UID resolved by Zalo API (always available after successful send)
              const resolvedUid = String(sendResult.uid || entryZaloUid || '').trim();
              const sentAt = toHoChiMinhIso();
              const senderName = resolveZaloSenderName(workingAccount);
              const zaloName = resolveZaloRecipientName({
                entryRow,
                sendResult,
                fallbackRecipient: recipient,
              });
              const resultPayload = {
                channel: 'zalo_personal',
                accountId: workingAccount.id,
                accountName: workingAccount.displayName,
                senderName,
                zaloName,
                zalo_display: zaloName,
                groupName: null,
                recipientType,
                recipient,
                customerId,
                zaloMessageId,
                phone: sendResult.phone || (recipientType === 'phone' ? recipient : null),
                message: trackedMessage,
                status: 'success',
                uid: resolvedUid || null,
                resolvedUid: resolvedUid || null,
                lookupMs: Number.isFinite(Number(sendResult.lookupMs)) ? Number(sendResult.lookupMs) : null,
                sendMs: Number.isFinite(Number(sendResult.sendMs)) ? Number(sendResult.sendMs) : null,
                response: sendResult.response || null,
                messageText: progressMessage,
                sentAt,
                templateId: stepMeta?.templateId || null,
                stepIndex: stepMeta?.stepIndex || null,
                attachmentsCount: Array.isArray(attachments) ? attachments.length : 0,
                trackingToken,
                variables,
              };
              await updateZaloMessageTrackingMeta(zaloMessageId, {
                status: 'sent',
                stepIndex: stepMeta?.stepIndex ?? null,
                uid: resolvedUid || null,
                response: sendResult.response || null,
                quotaReservationId: sendResult.quotaReservationId || null,
              });
              // Upsert customer zalo_id using resolved UID
              if (resolvedUid) {
                const phone = String(sendResult.phone || (recipientType === 'phone' ? recipient : '') || '').trim();
                await upsertCustomerZaloUid({ userId, uid: resolvedUid, phone, customerId });
              }
              await logZaloSentJourneyEvent({
                customerId,
                nodeId: node.id,
                zaloMessageId,
                messageText: trackedMessage,
                channel: 'zalo',
                trackingToken,
              });
              sendResults.push(resultPayload);
              {
                const zpLog = getZaloPersonalProgressForLog();
                await campaignExecutionLogService.logExecutionNode({
                  campaignId,
                  runId,
                  node,
                  status: 'success',
                  progressCurrent: zpLog.current,
                  progressTotal: zpLog.total,
                  executionData: buildSendZaloPersonalExecutionData(resultPayload),
                });
              }
              return { success: true };
            } catch (error) {
              if (error?.code === 'RUN_STOPPED') {
                throw error;
              }
              await this._stopRunIfPlanQuotaBlocked(error, { runId, campaignId });
              if (error?.code === 'ALL_ZALO_POOL_ACCOUNTS_UNAVAILABLE') {
                await campaignCrudRepository.pauseCampaignIfActive(campaignId);
                const pauseNote = new Error(
                  'Tất cả tài khoản Zalo trong pool đều mất đăng nhập hoặc không sẵn sàng. '
                  + 'Chiến dịch đã được tạm dừng, vui lòng đăng nhập lại ít nhất một tài khoản rồi kích hoạt lại.'
                );
                pauseNote.code = 'CAMPAIGN_PAUSED_BY_ZALO_POOL_UNAVAILABLE';
                throw pauseNote;
              }
              // RUN_YIELD_SLOT là tín hiệu điều phối slot/resume, không phải lỗi gửi.
              if (error?.code === 'RUN_YIELD_SLOT') {
                throw error;
              }
              // Tự dừng khi Zalo nuốt tin quá nhiều (msgId = 0) — đặt TRƯỚC các nhánh lỗi
              // "bỏ qua / chặn" để không bỏ sót lần drop nào (xem enforceZaloSilentDropGuard).
              await enforceZaloSilentDropGuard(error, workingAccount);
              if (!multiEnabled && this.isZaloAccountUnavailableError(error)) {
                await campaignCrudRepository.pauseCampaignIfActive(campaignId);
                const pauseNote = new Error(
                  'Tài khoản Zalo đã mất kết nối (có thể do đăng nhập ở nơi khác). '
                  + 'Chiến dịch đã được tạm dừng, vui lòng đăng nhập lại tài khoản Zalo rồi kích hoạt lại.'
                );
                pauseNote.code = 'CAMPAIGN_PAUSED_BY_ZALO_ACCOUNT_UNAVAILABLE';
                throw pauseNote;
              }
              if (this.isZaloPersonalPhoneLookupRateLimitError(error)) {
                const untilMs = this.scheduleZaloPersonalPhoneLookupCooldown(workingAccount.id);
                await this._persistPhoneLookupCooldown(workingAccount.id, untilMs);
                const waitMs = Math.max(0, untilMs - Date.now());
                const observation = buildZaloPersonalErrorObservation(error);
                console.log(
                  `[CampaignRun][ZaloPersonal] run=${runId} account=${workingAccount.id} `
                  + `lỗi_giới_hạn_zalo (tra_số / vượt_request) → cooldown `
                  // PR-2 đổi mốc cooldown sang 00:00 giờ VN, nên phải in khoảng chờ THẬT.
                  // In hằng số env (3h) ở đây là nói dối: log sẽ ghi "3h đến <mốc nửa đêm>",
                  // người đọc log lúc nghiệm thu sẽ tưởng bản vá chưa ăn.
                  + `${(waitMs / 3600000).toFixed(1)}h đến epoch_ms=${untilMs} `
                  + `category=${observation.errorCategory} stage=${observation.errorStage || 'lookup'} lookup_ms=${observation.lookupMs ?? '-'}`
                );
                if (waitMs > 0) {
                  await this.persistZaloDeferYieldSlot({
                    runId,
                    campaignId,
                    waitMs,
                    reason: 'phone_lookup_cooldown_api_error',
                    accountId: workingAccount.id,
                    accountName: workingAccount.displayName || null,
                  });
                }
                // Không có wait hợp lệ thì vẫn thoát yên lặng, không tính failed/log execution.
                return { success: false, deferred: true };
              }
              if (isZaloSenderBlockedError(error)) {
                skippedSends += 1;
                skippedSenderBlockedCount += 1;
                const progressMessage = buildZaloPersonalProgressMessage();
                const sentAt = toHoChiMinhIso();
                const senderName = resolveZaloSenderName(workingAccount);
                const zaloName = resolveZaloRecipientName({
                  entryRow,
                  sendResult: null,
                  fallbackRecipient: recipient,
                });
                const observation = buildZaloPersonalErrorObservation(error);
                const senderBlockedPayload = withZaloPersonalObservation({
                  channel: 'zalo_personal',
                  accountId: workingAccount.id,
                  accountName: workingAccount.displayName,
                  senderName,
                  zaloName,
                  groupName: null,
                  recipientType,
                  recipient,
                  customerId,
                  zaloMessageId,
                  phone: recipientType === 'phone' ? recipient : null,
                  message,
                  status: 'skipped',
                  skipReason: 'zalo_sender_blocked',
                  skipDetail: observation.cleanMessage
                    || 'Người nhận đang chặn tin nhắn từ tài khoản gửi hiện tại.',
                  messageText: progressMessage,
                  sentAt,
                  templateId: stepMeta?.templateId || null,
                  stepIndex: stepMeta?.stepIndex || null,
                  attachmentsCount: Array.isArray(attachments) ? attachments.length : 0,
                  trackingToken,
                  variables,
                }, observation);
                sendResults.push(senderBlockedPayload);
                {
                  const zpLog = getZaloPersonalProgressForLog();
                  await campaignExecutionLogService.logExecutionNode({
                    campaignId,
                    runId,
                    node,
                    status: 'success',
                    progressCurrent: zpLog.current,
                    progressTotal: zpLog.total,
                    executionData: buildSendZaloPersonalExecutionData(senderBlockedPayload),
                  });
                }
                if (!multiEnabled) {
                  // PR-4 Việc 4.3 — MỘT tài khoản gửi: người nhận chặn tin từ người lạ thì bước sau cũng chặn y vậy, mà mỗi
                  // lần thử lại là tốn thêm một lượt tra số. Đóng người đó (xong hết bước, không hẹn lại) theo khuôn nhánh
                  // bỏ cuộc `max_zalo_send_failures`. BẪY: trả `success: false` (không phải `true`) — vòng gọi
                  // `markRecipientStepCompleted` khi `shouldAdvanceZaloOneShotLedger`/`...ContinuousLedger` (success===true),
                  // sẽ ghi đè tiến độ "xong hết" về `stepIndex + 1` rồi bước sau lại tra số lần nữa. Nhiều tài khoản: giữ
                  // nguyên (tài khoản khác trong pool có thể vẫn nhắn được người này).
                  const blockedProgress = await getRecipientProgress({
                    nodeId: node.id,
                    channel: 'zalo_personal',
                    recipientKey: recipient,
                  });
                  const blockedTotalSteps = templateSteps.length > 0 ? templateSteps.length : 1;
                  await upsertRecipientProgress({
                    nodeId: node.id,
                    channel: 'zalo_personal',
                    recipientKey: recipient,
                    completedStep: blockedTotalSteps,
                    totalSteps: blockedTotalSteps,
                    firstSentAt: blockedProgress.firstSentAt || sentAt,
                    lastCompletedAt: sentAt,
                    nextDueAt: null,
                    zaloAbandonReason: 'recipient_blocks_strangers',
                    lastFailureReason: mapZaloErrorCategoryToLedgerReason(observation.errorCategory),
                    lastFailureAt: sentAt,
                  });
                  return { success: false, skippedSenderBlocked: true };
                }
                return { success: true, skippedSenderBlocked: true };
              }
              if (
                recipientType === 'phone'
                && isZaloUnreachableRecipientError(error)
              ) {
                await zaloCampaignRecipientService.markPhoneUnreachableFromError(
                  userId,
                  recipient,
                  error,
                  runId
                );
                skippedSends += 1;
                skippedUnreachableCount += 1;
                const progressMessage = buildZaloPersonalProgressMessage();
                const sentAt = toHoChiMinhIso();
                const senderName = resolveZaloSenderName(workingAccount);
                const zaloName = resolveZaloRecipientName({
                  entryRow,
                  sendResult: null,
                  fallbackRecipient: recipient,
                });
                const observation = buildZaloPersonalErrorObservation(error);
                const skipPayload = withZaloPersonalObservation({
                  channel: 'zalo_personal',
                  accountId: workingAccount.id,
                  accountName: workingAccount.displayName,
                  senderName,
                  zaloName,
                  groupName: null,
                  recipientType,
                  recipient,
                  customerId,
                  zaloMessageId,
                  phone: recipient,
                  message,
                  status: 'skipped',
                  skipReason: 'zalo_unreachable',
                  skipDetail: observation.cleanMessage
                    || 'SĐT không hợp lệ hoặc không tìm thấy trên Zalo — đã ghi nhận, không tốn slot gửi.',
                  messageText: progressMessage,
                  sentAt,
                  templateId: stepMeta?.templateId || null,
                  stepIndex: stepMeta?.stepIndex || null,
                  attachmentsCount: Array.isArray(attachments) ? attachments.length : 0,
                  trackingToken,
                  variables,
                }, observation);
                sendResults.push(skipPayload);
                {
                  const zpLog = getZaloPersonalProgressForLog();
                  await campaignExecutionLogService.logExecutionNode({
                    campaignId,
                    runId,
                    node,
                    status: 'success',
                    progressCurrent: zpLog.current,
                    progressTotal: zpLog.total,
                    executionData: buildSendZaloPersonalExecutionData(skipPayload),
                  });
                }
                return { success: true, skippedUnreachable: true };
              }
              // PR-4 Việc 4.4 — Zalo tạm CẤM CẢ TÀI KHOẢN nhắn người chưa kết bạn ("Bạn đang bị cấm nhắn tin cho người lạ").
              // Đây là lỗi của TÀI KHOẢN (mọi người lạ đều dính), khác `isZaloSenderBlockedError` ("không thể nhận tin nhắn từ
              // bạn" = một người nhận chặn mình) — đếm nó như lỗi từng người thì mỗi người bị "đốt" 3–5 lần rồi bỏ vĩnh viễn
              // (run 476: 195 người). Nhận diện bằng `isZaloAccountStrangerBanError` (cụm "bị cấm nhắn tin") — KHÔNG dùng
              // category NOT_FRIEND_OR_BLOCKED vì nhóm đó rộng ("chặn", "hạn chế"...: một câu lỗi tương lai về MỘT người nhận sẽ làm
              // hoãn cả lượt mỗi ngày); category là phép "người lạ" nên cụm hẹp này đã nằm trong nó, giữ category chỉ thừa. Vẫn loại
              // lỗi quyền riêng tư CỦA NGƯỜI NHẬN (`isZaloUnreachableRecipientError`). Chỉ MỘT tài khoản: nhiều tài khoản thì tài khoản khác
              // trong pool có thể vẫn nhắn được → giữ nguyên hành vi cũ. KHÔNG tăng zaloSendFailureCount, KHÔNG ghi failed:
              // hoãn cả lượt tới sáng 06:00 VN kế tiếp (thời hạn cấm của Zalo không ai biết — mỗi sáng thử lại một tin là đủ rẻ).
              if (
                !multiEnabled
                && !isZaloUnreachableRecipientError(error)
                && isZaloAccountStrangerBanError(error)
              ) {
                const banWaitMs = Math.max(
                  1,
                  this.zaloRateLimiter.computeNextMorningSendAtMs(Date.now()) - Date.now()
                );
                console.warn(
                  `[CampaignRun][ZaloPersonal] run=${runId} account=${workingAccount.id} bị Zalo cấm nhắn người lạ `
                  + `→ hoãn cả lượt ${(banWaitMs / 3600000).toFixed(1)}h (không tính lỗi người nhận ${String(recipient || '').trim()}).`
                );
                await this.persistZaloDeferYieldSlot({
                  runId,
                  campaignId,
                  waitMs: banWaitMs,
                  reason: STRANGER_BAN_DEFER_REASON,
                  accountId: workingAccount.id,
                  accountName: workingAccount.displayName || null,
                });
              }
              /**
               * Continuous: đếm lỗi gửi liên tiếp; đạt ngưỡng → chốt recipient (không thử lại vô hạn).
               * Dùng `templateSteps.length` làm tổng bước (cùng số bước với stepsWithMessage khi build).
               */
              const totalStepsForRecipient = templateSteps.length > 0 ? templateSteps.length : 1;
              const recordZaloFailureToLedger = async ({
                nodeId,
                recipientKey,
                errorCategory,
                totalSteps,
                failureAt,
                zaloSendFailureCount = null,
                nextDueAt = undefined,
              }) => {
                // Sổ cái là ghi chép, không được làm hỏng lượt gửi: upsertRecipientProgress ném lại
                // mọi lỗi DB không phải 42P01/42703 (:1843-1848). Trước PR-1 nhánh hỏng một lần không
                // ghi sổ cái nên chưa từng lộ; giờ ghi ở mọi chế độ thì phải nuốt lỗi và log.
                try {
                  // eslint-disable-next-line no-await-in-loop
                  const zp = await getRecipientProgress({
                    nodeId,
                    channel: 'zalo_personal',
                    recipientKey,
                  });
                  // eslint-disable-next-line no-await-in-loop
                  await upsertRecipientProgress({
                    nodeId,
                    channel: 'zalo_personal',
                    recipientKey,
                    completedStep: zp.lastCompletedStep || 0,
                    totalSteps,
                    firstSentAt: zp.firstSentAt,
                    lastCompletedAt: zp.lastCompletedAt,
                    nextDueAt: nextDueAt !== undefined ? nextDueAt : zp.nextDueAt,
                    zaloSendFailureCount,
                    lastFailureReason: mapZaloErrorCategoryToLedgerReason(errorCategory),
                    lastFailureAt: failureAt,
                  });
                } catch (ledgerError) {
                  console.warn(
                    `[CampaignRun][ZaloPersonal] run=${runId} recipient=${String(recipientKey || '').trim()} `
                    + `không ghi được lastFailureReason vào sổ cái: ${ledgerError?.message || ledgerError}`
                  );
                }
              };
              const maxFailures = isContinuousMode
                ? this.CONTINUOUS_ZALO_MAX_SEND_FAILURES
                : this.ZALO_ONESHOT_MAX_SEND_FAILURES;
              let hasRecordedFailureToLedger = false;
              if (maxFailures > 0) {
                // eslint-disable-next-line no-await-in-loop
                const zp = await getRecipientProgress({
                  nodeId: node.id,
                  channel: 'zalo_personal',
                  recipientKey: recipient,
                });
                const prevFail = Math.max(0, Number.parseInt(zp.zaloSendFailureCount, 10) || 0);
                const { nextFailureCount: nextFail, abandon } = resolveZaloContinuousSendFailureProgress({
                  prevFailureCount: prevFail,
                  maxFailures,
                });
                if (abandon) {
                  failedSends += 1;
                  const observation = buildZaloPersonalErrorObservation(error);
                  const lastFailureReason = mapZaloErrorCategoryToLedgerReason(observation.errorCategory);
                  const modeLabel = isContinuousMode ? 'continuous' : 'one-shot';
                  const abandonNote = (
                    ` — đã dừng thử sau ${nextFail} lần gửi thất bại (${modeLabel}, max=${maxFailures}).`
                  );
                  const progressMessage = buildZaloPersonalProgressMessage();
                  const sentAt = toHoChiMinhIso();
                  const senderName = resolveZaloSenderName(workingAccount);
                  const zaloName = resolveZaloRecipientName({
                    entryRow,
                    sendResult: null,
                    fallbackRecipient: recipient,
                  });
                  const failedPayload = withZaloPersonalObservation({
                    channel: 'zalo_personal',
                    accountId: workingAccount.id,
                    accountName: workingAccount.displayName,
                    senderName,
                    zaloName,
                    zalo_display: zaloName,
                    groupName: null,
                    recipientType,
                    recipient,
                    customerId,
                    zaloMessageId,
                    message,
                    status: 'failed',
                    error: `${observation.cleanMessage}${abandonNote}`,
                    skipReason: 'max_zalo_send_failures',
                    messageText: progressMessage,
                    sentAt,
                    templateId: stepMeta?.templateId || null,
                    stepIndex: stepMeta?.stepIndex || null,
                    attachmentsCount: Array.isArray(attachments) ? attachments.length : 0,
                    trackingToken,
                    variables,
                  }, observation);
                  // eslint-disable-next-line no-await-in-loop
                  await upsertRecipientProgress({
                    nodeId: node.id,
                    channel: 'zalo_personal',
                    recipientKey: recipient,
                    completedStep: totalStepsForRecipient,
                    totalSteps: totalStepsForRecipient,
                    firstSentAt: zp.firstSentAt || sentAt,
                    lastCompletedAt: sentAt,
                    nextDueAt: null,
                    zaloSendFailureCount: nextFail,
                    zaloAbandonReason: 'max_send_failures',
                    lastFailureReason,
                    lastFailureAt: sentAt,
                  });
                  await updateZaloMessageTrackingMeta(zaloMessageId, {
                    status: 'failed',
                    error: failedPayload.error,
                  });
                  sendResults.push(failedPayload);
                  {
                    const zpLog = getZaloPersonalProgressForLog();
                    await campaignExecutionLogService.logExecutionNode({
                      campaignId,
                      runId,
                      node,
                      status: 'failed',
                      progressCurrent: zpLog.current,
                      progressTotal: zpLog.total,
                      errorMessage: failedPayload.error,
                      executionData: buildSendZaloPersonalExecutionData(failedPayload),
                    });
                  }
                  console.warn(
                    `[CampaignRun][ZaloPersonal] run=${runId} recipient=${String(recipient || '').trim()} `
                    + `chốt ledger sau ${nextFail} lần lỗi gửi (${modeLabel}).`
                  );
                  return { success: false };
                }
                // Chưa chốt (chưa đạt ngưỡng abandon) nhưng vẫn phải ghi lý do lần này —
                // "hỏng lần 2 vì lý do khác" thì lastFailureReason phải cập nhật theo, không
                // chỉ ghi ở lần chốt cuối cùng.
                const retryObservation = buildZaloPersonalErrorObservation(error);
                const retryFailureAt = toHoChiMinhIso();
                const retryNextDueAt = !isContinuousMode && this.ZALO_ONESHOT_RETRY_DELAY_MS > 0
                  ? toHoChiMinhIso(Date.now() + this.ZALO_ONESHOT_RETRY_DELAY_MS)
                  : undefined;
                await recordZaloFailureToLedger({
                  nodeId: node.id,
                  recipientKey: recipient,
                  errorCategory: retryObservation.errorCategory,
                  totalSteps: totalStepsForRecipient,
                  failureAt: retryFailureAt,
                  zaloSendFailureCount: nextFail,
                  nextDueAt: retryNextDueAt,
                });
                hasRecordedFailureToLedger = true;
              }

              const observation = buildZaloPersonalErrorObservation(error);
              const mappedReason = mapZaloErrorCategoryToLedgerReason(observation.errorCategory);

              // Việc 1.2: "Tham số không hợp lệ" lặp lại cùng số → đánh dấu không liên hệ được
              if (mappedReason === 'invalid_parameter' && recipientType === 'phone') {
                const repeatedFailCount = (await zaloMessageRepository.countFailedByRecipientAndError?.({
                  userId,
                  recipientValue: recipient,
                  errorLike: 'tham số không hợp lệ',
                  sinceDays: 30,
                  excludeZaloMessageId: zaloMessageId,
                })) ?? 0;
                if (repeatedFailCount >= 1) {
                  await zaloCampaignRecipientService.markPhoneUnreachableFromError(
                    userId,
                    recipient,
                    error,
                    runId
                  );
                  skippedSends += 1;
                  const progressMessage = buildZaloPersonalProgressMessage();
                  const sentAt = toHoChiMinhIso();
                  const senderName = resolveZaloSenderName(workingAccount);
                  const zaloName = resolveZaloRecipientName({
                    entryRow,
                    sendResult: null,
                    fallbackRecipient: recipient,
                  });
                  const skipPayload = withZaloPersonalObservation({
                    channel: 'zalo_personal',
                    accountId: workingAccount.id,
                    accountName: workingAccount.displayName,
                    senderName,
                    zaloName,
                    groupName: null,
                    recipientType,
                    recipient,
                    customerId,
                    zaloMessageId,
                    phone: recipient,
                    message,
                    status: 'skipped',
                    skipReason: 'zalo_unreachable',
                    skipDetail: observation.cleanMessage
                      || 'Tham số không hợp lệ lặp lại — đã đánh dấu không liên hệ được, không tốn slot gửi.',
                    messageText: progressMessage,
                    sentAt,
                    templateId: stepMeta?.templateId || null,
                    stepIndex: stepMeta?.stepIndex || null,
                    attachmentsCount: Array.isArray(attachments) ? attachments.length : 0,
                    trackingToken,
                    variables,
                  }, observation);
                  sendResults.push(skipPayload);
                  {
                    const zpLog = getZaloPersonalProgressForLog();
                    await campaignExecutionLogService.logExecutionNode({
                      campaignId,
                      runId,
                      node,
                      status: 'success',
                      progressCurrent: zpLog.current,
                      progressTotal: zpLog.total,
                      executionData: buildSendZaloPersonalExecutionData(skipPayload),
                    });
                  }
                  return { success: true, skippedUnreachable: true };
                }
              }

              // PR-2 (đợt rà soát 26/09), Việc 3 — chỉ cộng failed ở đây khi KHÔNG còn lượt thử lại
              // nào được ghi (hasRecordedFailureToLedger vẫn false nghĩa là trần đếm lỗi đang tắt,
              // maxFailures<=0, nên đây là lần thử DUY NHẤT — kết cục cuối thật sự). Nếu đã ghi lại
              // lỗi để retry (hasRecordedFailureToLedger=true) thì người-bước này còn hẹn thử lại,
              // KHÔNG được tính failed ở đây — trước đây cộng vô điều kiện nên mỗi lần thử lại
              // (chưa đạt trần ở Việc "abandon" phía trên) đều cộng thêm, làm failedSends phình lên
              // nhiều hơn số người thật sự bị bỏ cuộc.
              if (!hasRecordedFailureToLedger) {
                failedSends += 1;
              }
              const sentAt = toHoChiMinhIso();

              if (!hasRecordedFailureToLedger) {
                // Việc 1.1: Ghi lastFailureReason cho mọi lượt hỏng Zalo cá nhân (khi tắt trần đếm lỗi)
                await recordZaloFailureToLedger({
                  nodeId: node.id,
                  recipientKey: recipient,
                  errorCategory: observation.errorCategory,
                  totalSteps: totalStepsForRecipient,
                  failureAt: sentAt,
                  zaloSendFailureCount: null,
                });
              }

              const progressMessage = buildZaloPersonalProgressMessage();
              const senderName = resolveZaloSenderName(workingAccount);
              const zaloName = resolveZaloRecipientName({
                entryRow,
                sendResult: null,
                fallbackRecipient: recipient,
              });
              const failedPayload = withZaloPersonalObservation({
                channel: 'zalo_personal',
                accountId: workingAccount.id,
                accountName: workingAccount.displayName,
                senderName,
                zaloName,
                groupName: null,
                recipientType,
                recipient,
                customerId,
                zaloMessageId,
                message,
                status: 'failed',
                error: observation.cleanMessage,
                messageText: progressMessage,
                sentAt,
                templateId: stepMeta?.templateId || null,
                stepIndex: stepMeta?.stepIndex || null,
                attachmentsCount: Array.isArray(attachments) ? attachments.length : 0,
                trackingToken,
                variables,
              }, observation);
              await updateZaloMessageTrackingMeta(zaloMessageId, {
                status: 'failed',
                error: failedPayload.error,
              });
              sendResults.push(failedPayload);
              {
                const zpLog = getZaloPersonalProgressForLog();
                await campaignExecutionLogService.logExecutionNode({
                  campaignId,
                  runId,
                  node,
                  status: 'failed',
                  progressCurrent: zpLog.current,
                  progressTotal: zpLog.total,
                  errorMessage: failedPayload.error,
                  executionData: buildSendZaloPersonalExecutionData(failedPayload),
                });
              }
              return { success: false };
            } finally {
              // PR-3: điểm giải quyết DUY NHẤT cho mọi đường thoát sớm (throw/return) phía trên
              // mà không cập nhật tracking_metadata — chạy vô hại nếu message đã 'sent'/'failed'
              // (điều kiện WHERE ...='queued' nằm trong SQL của markAbandonedIfStillQueued).
              if (zaloMessageId) {
                try {
                  await zaloMessageRepository.markAbandonedIfStillQueued(zaloMessageId);
                } catch (err) {
                  console.warn(`[ZaloTracking] không đóng sổ được message=${zaloMessageId}:`, err?.message || err);
                }
              }
            }
          };

          if (isContinuousMode) {
            const sendMode = String(config.zaloPersonalSendMode || 'all').trim();
            const stepsWithMessage = [];
            if (templateSteps.length > 0) {
              for (const step of templateSteps) {
                // eslint-disable-next-line no-await-in-loop
                const stepTemplate = await getZaloTemplateContent(step.templateId);
                // eslint-disable-next-line no-await-in-loop
                const stepAttachments = await prepareZaloTemplateAttachmentsSafely({
                  templateAttachments: stepTemplate.attachments,
                  templateId: step.templateId,
                });
                stepsWithMessage.push({
                  ...step,
                  message: stepTemplate.message,
                  attachments: stepAttachments,
                });
              }
            }
            await refreshUpstreamDataNodesBefore(node.id);
            if (recipientSource === 'node' && String(sourceNodeId || '').trim()) {
              await refreshSourceNodeOutput(String(sourceNodeId || '').trim());
            }
            const resolvedRecipients = resolveZaloRecipients();
            dedupedRecipients = resolvedRecipients.dedupedRecipients;
            recipientEntryMap = resolvedRecipients.recipientEntryMap;
            if (dedupedRecipients.length === 0) {
              await campaignExecutionLogService.logExecutionNode({
                campaignId,
                runId,
                node,
                status: 'warning',
                executionData: {
                  message: recipientType === 'uid'
                    ? 'Chưa có UID mới hợp lệ trong chế độ chạy liên tục'
                    : 'Chưa có số điện thoại mới hợp lệ trong chế độ chạy liên tục',
                  items: [],
                  schema: [],
                  meta: { totalItems: 0, continuousMode: true },
                },
              });
            }
            /**
             * Pool đa TK: state rate-limit theo `accountId` — có thể gửi song song, mỗi TK tối đa 1 luồng gửi tại một thời điểm
             * trong batch (số luồng = số tài khoản trong pool). Một TK: concurrency 1 như cũ.
             */
            const zaloPersonalConcurrency = multiEnabled ? Math.max(1, multiAccountIds.length) : 1;
            if (!multiEnabled && this.CONTINUOUS_ZALO_PERSONAL_BATCH_SIZE > zaloPersonalConcurrency) {
              console.warn(
                `[CampaignRun][ZaloPersonal] run=${runId} CONTINUOUS_ZALO_PERSONAL_BATCH_SIZE=`
                + `${this.CONTINUOUS_ZALO_PERSONAL_BATCH_SIZE} bị ép xuống ${zaloPersonalConcurrency} `
                + 'do policy giới hạn tin Zalo cá nhân (một tài khoản).'
              );
            }
            if (multiEnabled) {
              console.log(
                `[CampaignRun][ZaloPersonal] run=${runId} pool_multi=true accounts=${multiAccountIds.length} `
                + `continuous_concurrency=${zaloPersonalConcurrency}`
              );
            }
            await runTasksWithConcurrency({
              items: dedupedRecipients,
              concurrency: zaloPersonalConcurrency,
              handler: async (recipient) => {
                const normalizedRecipient = String(recipient || '').trim();
                if (!normalizedRecipient) return;
                try {
                  const progress = await getRecipientProgress({
                    nodeId: node.id,
                    channel: 'zalo_personal',
                    recipientKey: normalizedRecipient,
                  });
                  const nextStepIndex = Math.max(0, progress.lastCompletedStep || 0);
                  const entry = recipientEntryMap.get(normalizedRecipient) || null;
                  if (templateSteps.length > 0) {
                    if (progress.isFullyCompleted || nextStepIndex >= stepsWithMessage.length) {
                      skippedCompletedCount += 1;
                      return;
                    }
                    const dueStatus = resolveNextDueAtStatus(progress.nextDueAt);
                    if (!dueStatus.isDueNow) {
                      registerNextContinuousWakeAt(dueStatus.nextDueAtMs);
                      skippedNotDueCount += 1;
                      return;
                    }
                    const step = stepsWithMessage[nextStepIndex];
                    const mappings = Array.isArray(step?.templateMappings) ? step.templateMappings : [];
                    const { variables } = deriveVariablesForText(step.message, {
                      mappings,
                      entry,
                      fallbackNodeId: sourceNodeId,
                      resolveFromMappings: resolveTemplateVariablesFromMappings,
                      logContext: { runId, nodeId: node.id, stepIndex: nextStepIndex },
                    });
                    const renderedMessage = neutralizeUnresolvedTemplateVariables(
                      renderTemplateText(step.message, variables).trim(),
                      { campaignId, nodeId: node.id }
                    );
                    if (!renderedMessage) return;
                    const dedupedZaloLedger = await trySyncLedgerFromExistingZaloMessage({
                      nodeId: node.id,
                      channel: 'zalo_personal',
                      recipientKey: normalizedRecipient,
                      zaloStepOneBased: nextStepIndex + 1,
                      totalSteps: stepsWithMessage.length,
                      progress,
                      scheduleSteps: stepsWithMessage,
                      sendMode,
                    });
                    if (dedupedZaloLedger) {
                      skippedAlreadySentCount += 1;
                      return;
                    }
                    // PR-2 — cộng đủ số bước MỘT LẦN khi lần đầu thấy người nhận, không cộng lại
                    // mỗi chu kỳ continuous đến hạn cho cùng người nhận đang ở bước đã biết.
                    if (progress.updatedAt === null) {
                      countFirstSight({ nodeId: node.id, channel: 'zalo_personal', recipientKey: normalizedRecipient, n: stepsWithMessage.length });
                    }
                    const sendOutcome = await sendSingleRecipient({
                      recipient: normalizedRecipient,
                      message: renderedMessage,
                      attachments: step.attachments,
                      stepMeta: {
                        templateId: step.templateId,
                        stepIndex: nextStepIndex + 1,
                        enableLinkTracking: step.enableLinkTracking !== false,
                      },
                      variables,
                      entryRow: entry?.row || null,
                    });
                    if (shouldAdvanceZaloContinuousLedger(sendOutcome)) {
                      const completedAtIso = toHoChiMinhIso();
                      const firstSentAt = progress.firstSentAt || completedAtIso;
                      const nextDueAt = computeStepDueAt({
                        steps: stepsWithMessage,
                        completedStep: nextStepIndex + 1,
                        firstSentAt,
                        lastCompletedAt: completedAtIso,
                        sendMode,
                      });
                      await upsertRecipientProgress({
                        nodeId: node.id,
                        channel: 'zalo_personal',
                        recipientKey: normalizedRecipient,
                        completedStep: nextStepIndex + 1,
                        totalSteps: stepsWithMessage.length,
                        firstSentAt,
                        lastCompletedAt: completedAtIso,
                        nextDueAt,
                        removeZaloFailureFromMeta: true,
                      });
                      registerNextContinuousWakeAt(nextDueAt ? Date.parse(nextDueAt) : null);
                    }
                    return;
                  }
                  if (progress.isFullyCompleted || nextStepIndex >= 1) {
                    skippedCompletedCount += 1;
                    return;
                  }
                  const dueStatus = resolveNextDueAtStatus(progress.nextDueAt);
                  if (!dueStatus.isDueNow) {
                    registerNextContinuousWakeAt(dueStatus.nextDueAtMs);
                    skippedNotDueCount += 1;
                    return;
                  }
                  const message = String(config.zaloMessage || config.message || '').trim();
                  if (!message) return;
                  const dedupedZaloSingle = await trySyncLedgerFromExistingZaloMessage({
                    nodeId: node.id,
                    channel: 'zalo_personal',
                    recipientKey: normalizedRecipient,
                    zaloStepOneBased: 1,
                    totalSteps: 1,
                    progress,
                    scheduleSteps: [{ message }],
                    sendMode: 'all',
                  });
                  if (dedupedZaloSingle) {
                    skippedAlreadySentCount += 1;
                    return;
                  }
                  // PR-2 — xem chú thích ở nhánh multi-step phía trên.
                  if (progress.updatedAt === null) {
                    countFirstSight({ nodeId: node.id, channel: 'zalo_personal', recipientKey: normalizedRecipient, n: 1 });
                  }
                  const sendOutcome = await sendSingleRecipient({
                    recipient: normalizedRecipient,
                    message,
                    entryRow: entry?.row || null,
                  });
                  if (shouldAdvanceZaloContinuousLedger(sendOutcome)) {
                    const completedAtIso = toHoChiMinhIso();
                    await upsertRecipientProgress({
                      nodeId: node.id,
                      channel: 'zalo_personal',
                      recipientKey: normalizedRecipient,
                      completedStep: 1,
                      totalSteps: 1,
                      firstSentAt: progress.firstSentAt || completedAtIso,
                      lastCompletedAt: completedAtIso,
                      nextDueAt: null,
                      removeZaloFailureFromMeta: true,
                    });
                  }
                } catch (recipientError) {
                  // Lỗi của 1 khách không được dừng toàn bộ run; ngoại lệ:
                  // - RUN_STOPPED: người dùng dừng thủ công.
                  // - RUN_YIELD_SLOT: defer outbound Zalo toàn run theo tài khoản.
                  if (recipientError?.code === 'RUN_STOPPED') throw recipientError;
                  if (recipientError?.code === 'RUN_YIELD_SLOT') throw recipientError;
                  await this._stopRunIfPlanQuotaBlocked(recipientError, { runId, campaignId });
                  console.error(
                    `[CampaignRun][Zalo] run=${runId} recipient=${normalizedRecipient} step_error:`,
                    recipientError.message
                  );
                }
              },
            });
            nodeOutputs[String(node.id)] = sendResults;
            lastOutputItems = sendResults;
            await campaignRunRepository.updateRunProgress(runId, { totalRecipients, successfulSends, failedSends, skippedSends });
            await syncRecipientAuditMetadata();
            continue;
          }

          if (templateSteps.length > 0) {
            const sendMode = String(config.zaloPersonalSendMode || 'all').trim();
            const stepsWithMessage = [];
            for (const step of templateSteps) {
              // eslint-disable-next-line no-await-in-loop
              const stepTemplate = await getZaloTemplateContent(step.templateId);
              // eslint-disable-next-line no-await-in-loop
              const stepAttachments = await prepareZaloTemplateAttachmentsSafely({
                templateAttachments: stepTemplate.attachments,
                templateId: step.templateId,
              });
              stepsWithMessage.push({
                ...step,
                message: stepTemplate.message,
                attachments: stepAttachments,
              });
            }
            /**
             * Một người nhận × một template step (non-continuous).
             * Pool đa TK: nhiều recipient chạy song song; mỗi TK vẫn bị giới hạn bởi `enforceZaloOutboundPolicyBeforeSend` riêng.
             *
             * @param {object} step
             * @param {number} stepIndex chỉ số 0-based
             * @param {string} recipient
             * @param {{ priorityPass?: boolean }} [options] `priorityPass` (PR-4 Việc 4.2): lượt ưu tiên bước sau — chỉ gửi bước
             *   `stepIndex` ≥ 1 cho người ĐÃ có dòng sổ cái và đang đúng bước đó; KHÔNG chạm bộ đếm (không cộng total lần đầu thấy,
             *   không cộng skippedCompletedCount) vì vòng chính ngay sau đó vẫn duyệt lại đủ mọi người × mọi bước.
             * @returns {Promise<void>}
             */
            const processOneZaloPersonalTemplateRecipient = async (step, stepIndex, recipient, { priorityPass = false } = {}) => {
              const normalizedRecipient = String(recipient || '').trim();
              if (!normalizedRecipient) return;
              const progress = await getRecipientProgress({
                nodeId: node.id,
                channel: 'zalo_personal',
                recipientKey: normalizedRecipient,
              });
              if (priorityPass) {
                if (progress.updatedAt === null || !shouldProcessRecipientStep({
                  progress,
                  stepIndex,
                  totalSteps: stepsWithMessage.length,
                })) {
                  return;
                }
              } else {
                // PR-2 — cộng total đúng MỘT LẦN cho toàn bộ số bước của người nhận này, ngay lúc
                // lần đầu thấy (chưa có dòng ledger). Trước đây cộng blanket TRƯỚC vòng lặp step
                // nên mỗi lượt gọi lại (resume) cộng lại từ đầu cho MỌI người nhận.
                if (progress.updatedAt === null) {
                  countFirstSight({ nodeId: node.id, channel: 'zalo_personal', recipientKey: normalizedRecipient, n: stepsWithMessage.length });
                }
                if (!shouldProcessRecipientStep({
                  progress,
                  stepIndex,
                  totalSteps: stepsWithMessage.length,
                })) {
                  skippedCompletedCount += 1;
                  return;
                }
              }
              const entry = recipientEntryMap.get(normalizedRecipient) || null;
              const mappings = Array.isArray(step?.templateMappings) ? step.templateMappings : [];
              const { variables } = deriveVariablesForText(step.message, {
                mappings,
                entry,
                fallbackNodeId: sourceNodeId,
                resolveFromMappings: resolveTemplateVariablesFromMappings,
                logContext: { runId, nodeId: node.id, stepIndex },
              });
              const renderedMessage = neutralizeUnresolvedTemplateVariables(
                renderTemplateText(step.message, variables).trim(),
                { campaignId, nodeId: node.id }
              );
              if (!renderedMessage) {
                throw new Error(`Thiếu nội dung tin nhắn cho người nhận ${recipient}`);
              }
              const dedupedZaloLedger = await trySyncLedgerFromExistingZaloMessage({
                nodeId: node.id,
                channel: 'zalo_personal',
                recipientKey: normalizedRecipient,
                zaloStepOneBased: stepIndex + 1,
                totalSteps: stepsWithMessage.length,
                progress,
                scheduleSteps: stepsWithMessage,
                sendMode,
              });
              if (dedupedZaloLedger) {
                skippedAlreadySentCount += 1;
                return;
              }
              const sendOutcome = await sendSingleRecipient({
                recipient: normalizedRecipient,
                message: renderedMessage,
                attachments: step.attachments,
                stepMeta: {
                  templateId: step.templateId,
                  stepIndex: stepIndex + 1,
                  enableLinkTracking: step.enableLinkTracking !== false,
                },
                variables,
                entryRow: entry?.row || null,
              });
              if (shouldAdvanceZaloOneShotLedger(sendOutcome)) {
                await markRecipientStepCompleted({
                  nodeId: node.id,
                  channel: 'zalo_personal',
                  recipientKey: normalizedRecipient,
                  completedStep: stepIndex + 1,
                  totalSteps: stepsWithMessage.length,
                  progress,
                  steps: stepsWithMessage,
                  sendMode,
                });
              }
            };
            const zaloPersonalPoolConcurrency = multiEnabled
              ? Math.max(1, multiAccountIds.length)
              : 1;

            // Tắt nhánh sleep theo run-level cho schedule mode ở non-continuous để tránh dời lịch nextDueAt.
            if (false && sendMode === 'schedule') {
              // Chạy theo từng step cho toàn bộ người nhận để giữ đúng thứ tự:
              // step 1 gửi cho tất cả -> đợi lịch -> step 2 gửi cho tất cả.
              const scheduleStartAt = Date.now();
              let previousStepTargetAt = scheduleStartAt;
              for (let stepIndex = 0; stepIndex < stepsWithMessage.length; stepIndex += 1) {
                const step = stepsWithMessage[stepIndex];
                // eslint-disable-next-line no-await-in-loop
                previousStepTargetAt = await waitForScheduledStep({
                  scheduleStartAt,
                  previousStepTargetAt,
                  step,
                  channel: 'zalo_personal',
                  recipientKey: 'all_recipients',
                  stepIndex: stepIndex + 1,
                });
                // eslint-disable-next-line no-restricted-syntax
                for (const recipient of dedupedRecipients) {
                  const normalizedRecipient = String(recipient || '').trim();
                  if (!normalizedRecipient) continue;
                  // eslint-disable-next-line no-await-in-loop
                  const progress = await getRecipientProgress({
                    nodeId: node.id,
                    channel: 'zalo_personal',
                    recipientKey: normalizedRecipient,
                  });
                  if (!shouldProcessRecipientStep({
                    progress,
                    stepIndex,
                    totalSteps: stepsWithMessage.length,
                  })) {
                    continue;
                  }
                  const entry = recipientEntryMap.get(normalizedRecipient) || null;
                  const mappings = Array.isArray(step?.templateMappings) ? step.templateMappings : [];
                  const { variables } = deriveVariablesForText(step.message, {
                    mappings,
                    entry,
                    fallbackNodeId: sourceNodeId,
                    resolveFromMappings: resolveTemplateVariablesFromMappings,
                    logContext: { runId, nodeId: node.id, stepIndex },
                  });
                  const renderedMessage = neutralizeUnresolvedTemplateVariables(
                    renderTemplateText(step.message, variables).trim(),
                    { campaignId, nodeId: node.id }
                  );
                  if (!renderedMessage) {
                    throw new Error(`Thiếu nội dung tin nhắn cho người nhận ${recipient}`);
                  }
                  // eslint-disable-next-line no-await-in-loop
                  const sendOutcome = await sendSingleRecipient({
                    recipient: normalizedRecipient,
                    message: renderedMessage,
                    attachments: step.attachments,
                    stepMeta: {
                      templateId: step.templateId,
                      stepIndex: stepIndex + 1,
                      enableLinkTracking: step.enableLinkTracking !== false,
                    },
                    variables,
                    entryRow: entry?.row || null,
                  });
                  if (shouldAdvanceZaloOneShotLedger(sendOutcome)) {
                    // eslint-disable-next-line no-await-in-loop
                    await markRecipientStepCompleted({
                      nodeId: node.id,
                      channel: 'zalo_personal',
                      recipientKey: normalizedRecipient,
                      completedStep: stepIndex + 1,
                      totalSteps: stepsWithMessage.length,
                      progress,
                      steps: stepsWithMessage,
                      sendMode,
                    });
                  }
                }
              }
            } else {
              // PR-4 Việc 4.2 — lượt ưu tiên bước sau. Vòng chính bên dưới duyệt "bước 1 cho TẤT CẢ rồi mới bước 2": danh sách
              // dài thì bước 1 không bao giờ hết trong ngày (mỗi ngày chỉ tra được ít số) nên bước 2 chưa từng chạy, dù
              // hàng trăm người đã nhận bước 1 quá hạn. Người ĐÃ BIẾT uid gửi được mà không tốn lượt tra số (và không bị cổng
              // khoá tra số chặn), nên cho họ nhận bước sau TRƯỚC khi vòng chính đi tra số người mới. Duyệt bước cuối → bước 2.
              // Chuỗi độ trễ 0 của người mới vẫn chạy như cũ ở vòng chính (lượt này chỉ đụng người đã có sổ cái).
              if (stepsWithMessage.length > 1) {
                const priorityRecipients = [];
                const needKnownUidLookup = [];
                for (const recipient of dedupedRecipients) {
                  const key = String(recipient || '').trim();
                  if (!key) continue;
                  if (
                    recipientType === 'uid'
                    || extractZaloUidFromRow(recipientEntryMap.get(key)?.row || null)
                  ) {
                    priorityRecipients.push(recipient);
                  } else {
                    needKnownUidLookup.push(recipient);
                  }
                }
                if (needKnownUidLookup.length > 0) {
                  try {
                    const phonesWithKnownUid = await customerMutationRepository.findPhonesWithKnownZaloUid(
                      userId,
                      needKnownUidLookup
                    );
                    for (const recipient of needKnownUidLookup) {
                      if (phonesWithKnownUid.has(String(recipient || '').trim())) priorityRecipients.push(recipient);
                    }
                  } catch (lookupError) {
                    // Lượt ưu tiên chỉ là tối ưu thứ tự — lỗi tra uid hàng loạt không được làm hỏng lượt chạy.
                    console.warn(
                      `[CampaignRun][ZaloPersonal] run=${runId} bỏ lượt ưu tiên bước sau, không tra được uid hàng loạt: `
                      + `${lookupError?.message || lookupError}`
                    );
                  }
                }
                if (priorityRecipients.length > 0) {
                  for (let stepIndex = stepsWithMessage.length - 1; stepIndex >= 1; stepIndex -= 1) {
                    const step = stepsWithMessage[stepIndex];
                    if (multiEnabled) {
                      // eslint-disable-next-line no-await-in-loop
                      await runTasksWithConcurrency({
                        items: priorityRecipients,
                        concurrency: zaloPersonalPoolConcurrency,
                        handler: async (recipient) => {
                          await processOneZaloPersonalTemplateRecipient(step, stepIndex, recipient, { priorityPass: true });
                        },
                      });
                    } else {
                      // eslint-disable-next-line no-restricted-syntax
                      for (const recipient of priorityRecipients) {
                        // eslint-disable-next-line no-await-in-loop
                        await processOneZaloPersonalTemplateRecipient(step, stepIndex, recipient, { priorityPass: true });
                      }
                    }
                  }
                }
              }
              for (let stepIndex = 0; stepIndex < stepsWithMessage.length; stepIndex += 1) {
                const step = stepsWithMessage[stepIndex];
                if (multiEnabled) {
                  await runTasksWithConcurrency({
                    items: dedupedRecipients,
                    concurrency: zaloPersonalPoolConcurrency,
                    handler: async (recipient) => {
                      await processOneZaloPersonalTemplateRecipient(step, stepIndex, recipient);
                    },
                  });
                } else {
                  // eslint-disable-next-line no-restricted-syntax
                  for (const recipient of dedupedRecipients) {
                    // eslint-disable-next-line no-await-in-loop
                    await processOneZaloPersonalTemplateRecipient(step, stepIndex, recipient);
                  }
                }
              }
            }
          } else {
            const message = String(config.zaloMessage || config.message || '').trim();
            if (!message) {
              throw new Error('Thiếu nội dung tin nhắn Zalo');
            }
            /**
             * Gửi một tin đơn (không multi-step) cho một recipient; tái dùng cho pool song song.
             *
             * @param {string} recipient
             * @returns {Promise<void>}
             */
            const processOneZaloPersonalSingleMessage = async (recipient) => {
              const normalizedRecipient = String(recipient || '').trim();
              if (!normalizedRecipient) return;
              const progress = await getRecipientProgress({
                nodeId: node.id,
                channel: 'zalo_personal',
                recipientKey: normalizedRecipient,
              });
              // PR-2 — xem chú thích ở nhánh multi-step phía trên.
              if (progress.updatedAt === null) {
                countFirstSight({ nodeId: node.id, channel: 'zalo_personal', recipientKey: normalizedRecipient, n: 1 });
              }
              if (!shouldProcessRecipientStep({
                progress,
                stepIndex: 0,
                totalSteps: 1,
              })) {
                skippedCompletedCount += 1;
                return;
              }
              const dedupedZaloSingle = await trySyncLedgerFromExistingZaloMessage({
                nodeId: node.id,
                channel: 'zalo_personal',
                recipientKey: normalizedRecipient,
                zaloStepOneBased: 1,
                totalSteps: 1,
                progress,
                scheduleSteps: [{ message }],
                sendMode: 'all',
              });
              if (dedupedZaloSingle) {
                skippedAlreadySentCount += 1;
                return;
              }
              const entry = recipientEntryMap.get(normalizedRecipient) || null;
              const sendOutcome = await sendSingleRecipient({
                recipient: normalizedRecipient,
                message,
                entryRow: entry?.row || null,
              });
              if (shouldAdvanceZaloOneShotLedger(sendOutcome)) {
                await markRecipientStepCompleted({
                  nodeId: node.id,
                  channel: 'zalo_personal',
                  recipientKey: normalizedRecipient,
                  completedStep: 1,
                  totalSteps: 1,
                  progress,
                  steps: [{ message }],
                  sendMode: 'all',
                });
              }
            };
            const singleMsgPoolConc = multiEnabled
              ? Math.max(1, multiAccountIds.length)
              : 1;
            if (multiEnabled) {
              await runTasksWithConcurrency({
                items: dedupedRecipients,
                concurrency: singleMsgPoolConc,
                handler: async (recipient) => {
                  await processOneZaloPersonalSingleMessage(recipient);
                },
              });
            } else {
              // eslint-disable-next-line no-restricted-syntax
              for (const recipient of dedupedRecipients) {
                // eslint-disable-next-line no-await-in-loop
                await processOneZaloPersonalSingleMessage(recipient);
              }
            }
          }

          nodeOutputs[String(node.id)] = sendResults;
          lastOutputItems = sendResults;
          await syncRecipientAuditMetadata();

          if (dedupedRecipients.length === 0) {
            await campaignExecutionLogService.logExecutionNode({
              campaignId,
              runId,
              node,
              status: 'warning',
              executionData: {
                message: recipientType === 'uid'
                  ? 'Không có UID hợp lệ để gửi tin Zalo'
                  : 'Không có số điện thoại hợp lệ để gửi tin Zalo',
                items: [],
                schema: [],
                meta: { totalItems: 0 },
              },
            });
          }

          await campaignRunRepository.updateRunProgress(runId, { totalRecipients, successfulSends, failedSends, skippedSends });
          continue;
        }

        if (nodeSubtype === 'send_zalo_friend_request') {
          const config = campaignFlowService.normalizeNodeReferenceConfig(node.config || {}, resolveNodeId);
          const poolCfgFr = mergeZaloSelectPoolConfig(node.id);
          const poolFromSelectFr = isTruthyConfigFlag(poolCfgFr, 'zaloPoolMultiAccountEnabled');
          const poolIdsFr = [...new Set(
            (Array.isArray(poolCfgFr.zaloPoolAccountIds) ? poolCfgFr.zaloPoolAccountIds : [])
              .map((id) => String(id || '').trim())
              .filter(Boolean)
          )];
          const rawFriendMultiIds = poolFromSelectFr
            ? poolIdsFr
            : (Array.isArray(config.zaloFriendAccountIds) ? config.zaloFriendAccountIds : []);
          const friendMultiAccountIds = [...new Set(
            rawFriendMultiIds.map((id) => String(id || '').trim()).filter(Boolean)
          )];
          const friendMultiEnabled = friendMultiAccountIds.length > 0 && (
            poolFromSelectFr || isTruthyConfigFlag(config, 'zaloFriendMultiAccountEnabled')
          );
          // PR-9 Việc 1 — thử từng id trong danh sách nhiều tài khoản theo thứ tự, không cứng
          // lấy phần tử đầu.
          const account = selectedZaloAccount
            || (friendMultiEnabled
              ? (await this.pickFirstUsableZaloAccount({ ids: friendMultiAccountIds, userId, roleCode, accessibleAccountIds: zaloAccessibleIds })).account
              : await getZaloAccountForRun({
                userId,
                accountId: config.zaloAccountId,
                roleCode,
              }));
          selectedZaloAccount = account;
          const api = friendMultiEnabled
            ? null
            : await campaignZaloSenderService.getConnectedApiOrSyncStatus({
              accountId: account.id,
              userId: account.userId || userId,
            });
          const recipientSource = config.zaloFriendSource || 'manual';
          const manualPhones = config.zaloFriendPhones || '';
          const sourceNodeId = config.zaloFriendNodeId || '';
          const sourceField = config.zaloFriendField || 'phone';
          const phoneEntries = collectEntriesFromSource({
            sourceMode: recipientSource,
            manualValue: manualPhones,
            sourceNodeId,
            sourceField,
            // Lời mời kết bạn luôn là SĐT — không có nhánh uid nào ở node này.
            normalizePhoneEntries: true,
          });
          const dedupePhoneEntries = (entries = []) => {
            const dedupedPhones = Array.from(
              new Set(
                (Array.isArray(entries) ? entries : [])
                  .map((item) => String(item?.value || '').trim())
                  .filter(Boolean)
              )
            );
            const entryMap = new Map(
              (Array.isArray(entries) ? entries : [])
                .map((item) => [String(item?.value || '').trim(), item])
                .filter((item) => item[0])
            );
            return dedupedPhones.map((phone) => entryMap.get(phone) || { value: phone, row: null });
          };
          let effectivePhoneEntries = Array.isArray(phoneEntries) ? phoneEntries : [];
          if (isContinuousMode) {
            await refreshUpstreamDataNodesBefore(node.id);
            if (recipientSource === 'node' && String(sourceNodeId || '').trim()) {
              await refreshSourceNodeOutput(String(sourceNodeId || '').trim());
            }
            const refreshedPhoneEntries = collectEntriesFromSource({
              sourceMode: recipientSource,
              manualValue: manualPhones,
              sourceNodeId,
              sourceField,
              normalizePhoneEntries: true,
            });
            effectivePhoneEntries = dedupePhoneEntries(refreshedPhoneEntries);
          }
          const contentMode = String(config.zaloFriendContentMode || 'manual').trim();
          let templateBody = String(config.zaloFriendTemplateBody || '').trim();
          if (contentMode === 'template' && !templateBody) {
            const templateId = parseInt(config.zaloFriendTemplateId, 10);
            if (!Number.isFinite(templateId)) {
              throw new Error('Chưa chọn template lời mời kết bạn');
            }
            const templateContent = await getZaloTemplateContent(templateId);
            templateBody = String(templateContent.message || '').trim();
            if (!templateBody) {
              throw new Error('Template Zalo không có nội dung để gửi lời mời kết bạn');
            }
          }

          const sendResults = [];
          /**
           * Chuẩn hóa payload execution cho node gửi lời mời kết bạn để UI log tích lũy đúng theo từng item.
           *
           * @param {object} payload kết quả xử lý hiện tại
           * @returns {{message: string, items: Array<object>, schema: Array<object>, meta: object}}
           */
          const buildSendZaloFriendExecutionData = (payload = {}) => {
            const item = { ...payload };
            const attempted = successfulSends + failedSends + skippedSends;
            return {
              message: String(payload?.messageText || payload?.message || ''),
              items: [item],
              schema: campaignFlowService.buildSchemaFromRows([item]),
              meta: {
                attempted,
                sent: successfulSends,
                skipped: skippedSends,
                failed: failedSends,
                totalItems: sendResults.length,
              },
            };
          };

          /**
           * Xáo trộn pool tài khoản cho lời mời kết bạn đa tài khoản.
           *
           * @param {Array<string>} input
           * @returns {Array<string>}
           */
          const shuffleFriendMultiAccountIds = (input) => {
            const arr = [...input];
            for (let i = arr.length - 1; i > 0; i -= 1) {
              const j = Math.floor(Math.random() * (i + 1));
              [arr[i], arr[j]] = [arr[j], arr[i]];
            }
            return arr;
          };

          /**
           * Chọn tài khoản gửi lời mời kết bạn khi bật đa tài khoản (cùng bảng binding với Zalo cá nhân).
           *
           * @param {string} phone
           * @returns {Promise<object>}
           */
          const pickFriendMultiAccount = async (phone) => {
            const normalized = zaloCampaignRecipientService.normalizePhone(phone);
            const poolSet = new Set(friendMultiAccountIds.map((x) => String(x)));
            if (normalized) {
              const bound = await zaloCampaignRecipientService.getBoundSenderAccountId(
                userId,
                normalized,
                runId
              );
              if (bound && poolSet.has(String(bound))) {
                return getZaloAccountForRun({
                  userId,
                  accountId: bound,
                  roleCode,
                });
              }
            }
            const nowMs = Date.now();
            const order = shuffleFriendMultiAccountIds([...friendMultiAccountIds]);
            const notInPhoneCooldown = order.filter((id) => {
              const until = this.zaloRateLimiter.getPhoneLookupCooldownUntil(String(id));
              return until <= nowMs;
            });
            if (notInPhoneCooldown.length === 0 && order.length > 0) {
              // Mọi tài khoản trong pool đều đang cooldown tra số — KHÔNG được lấy đại một tài
              // khoản đang bị phạt để gửi tiếp (mỗi lượt như vậy lại cộng thêm vào hạn mức đang
              // cạn). Phải chờ tới mốc cooldown gần nhất rồi nhả slot cho scheduler resume.
              const earliestUntilMs = Math.min(
                ...order.map((id) => this.zaloRateLimiter.getPhoneLookupCooldownUntil(String(id)))
              );
              const waitMs = Math.max(0, earliestUntilMs - nowMs);
              console.log(
                `[CampaignRun][ZaloFriend] run=${runId} tất cả tài khoản trong pool đều đang `
                + `cooldown tra số → chờ đến epoch_ms=${earliestUntilMs} wait_ms=${waitMs}`
              );
              if (waitMs > 0) {
                await this.persistZaloDeferYieldSlot({
                  runId,
                  campaignId,
                  waitMs,
                  reason: 'all_accounts_phone_lookup_cooldown',
                  accountName: `pool ${order.length} tài khoản`,
                });
              }
            }
            const tryOrder = notInPhoneCooldown.length > 0 ? notInPhoneCooldown : order;
            const pickedId = tryOrder[0];
            if (normalized) {
              await zaloCampaignRecipientService.bindSenderAccount(userId, normalized, pickedId, runId);
            }
            return getZaloAccountForRun({
              userId,
              accountId: pickedId,
              roleCode,
            });
          };

          let skippedUnreachableFriendCount = 0;
          let skippedConsentRefusedFriendCount = 0;
          let attemptedFriendCount = 0;

          for (const entry of effectivePhoneEntries) {
            const phone = String(entry.value || '').trim();
            if (!phone) continue;
            attemptedFriendCount += 1;
            let progress = null;
            {
              // PR-7a — áp cho cả one-shot và continuous: mỗi số chỉ được gửi lời mời thành công đúng 1 lần trong cùng run.
              // eslint-disable-next-line no-await-in-loop
              progress = await getRecipientProgress({
                nodeId: node.id,
                channel: 'zalo_friend_request',
                recipientKey: phone,
              });
              const nextStepIndex = Math.max(0, progress.lastCompletedStep || 0);
              if (progress.isFullyCompleted || nextStepIndex >= 1) continue;
              const dueStatus = resolveNextDueAtStatus(progress.nextDueAt);
              if (!dueStatus.isDueNow) {
                registerNextContinuousWakeAt(dueStatus.nextDueAtMs);
                continue;
              }
              const dedupedFriend = await trySyncLedgerFromExistingZaloMessage({
                nodeId: node.id,
                channel: 'zalo_friend_request',
                recipientKey: phone,
                zaloStepOneBased: 1,
                totalSteps: 1,
                progress,
                scheduleSteps: [],
                sendMode: 'all',
              });
              if (dedupedFriend) continue;
              // PR-2 — cộng đúng MỘT LẦN khi lần đầu thấy số này (chưa có dòng ledger), không cộng
              // lại mỗi chu kỳ continuous đến hạn cho cùng số đang chờ.
              if (progress.updatedAt === null) {
                countFirstSight({ nodeId: node.id, channel: 'zalo_friend_request', recipientKey: phone, n: 1 });
              }
            }
            let message = String(config.zaloFriendRequestMessage || '').trim();
            if (contentMode === 'template') {
              const mappings = Array.isArray(config.zaloFriendTemplateMappings)
                ? config.zaloFriendTemplateMappings
                : [];
              const variables = {};
              mappings.forEach((mapping) => {
                const key = String(mapping?.key || '').trim();
                if (!key) return;
                const sourceType = mapping?.sourceType === 'recipient_field'
                  ? 'node'
                  : String(mapping?.sourceType || 'manual').trim();
                if (sourceType === 'node') {
                  const field = String(mapping?.field || '').trim();
                  if (!field) {
                    variables[key] = '';
                    return;
                  }
                  const mappingNodeId = String(mapping?.nodeId || sourceNodeId || '').trim();
                  if (!mappingNodeId) {
                    variables[key] = entry?.row?.[field] ?? '';
                    return;
                  }
                  const mappingItems = pickNodeItems(mappingNodeId);
                  const firstRow = mappingItems[0] || null;
                  const useRecipientRow = mappingNodeId === String(sourceNodeId || '').trim();
                  const selectedRow = useRecipientRow ? (entry?.row || firstRow) : firstRow;
                  variables[key] = selectedRow?.[field] ?? '';
                  return;
                }
                variables[key] = mapping?.value ?? '';
              });
              message = renderTemplateText(templateBody, variables).trim();
            }
            if (!message) {
              throw new Error(`Thiếu lời nhắn mời kết bạn cho số ${phone}`);
            }
            let customerId = extractCustomerIdFromRow(entry?.row || null);
            if (!Number.isFinite(Number.parseInt(customerId, 10))) {
              // Tạo/đồng bộ customer theo phone để có dữ liệu hành trình giống luồng email.
              // eslint-disable-next-line no-await-in-loop
              const customerSync = await upsertZaloFriendCustomerByPhone({
                phone,
                uid: '',
                entryRow: entry?.row || null,
              });
              customerId = customerSync.customerId;
            }
            // eslint-disable-next-line no-await-in-loop
            const unreachableFriendInfo = typeof zaloCampaignRecipientService.getPhoneUnreachableInfo === 'function'
              ? await zaloCampaignRecipientService.getPhoneUnreachableInfo(userId, phone, {
                excludedReasons: ['stranger_blocked', 'sender_blocked'],
              })
              : {
                unreachable: await zaloCampaignRecipientService.isPhoneUnreachable(userId, phone, {
                  excludedReasons: ['stranger_blocked', 'sender_blocked'],
                }),
                reason: null,
                unblockAt: null,
              };
            if (unreachableFriendInfo?.unreachable) {
              skippedSends += 1;
              skippedUnreachableFriendCount += 1;
              const friendUnblockDate = unreachableFriendInfo.unblockAt
                ? new Date(unreachableFriendInfo.unblockAt).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
                : null;
              const friendSkipDetail = friendUnblockDate
                ? `Số này chưa dùng Zalo — tạm bỏ qua lời mời kết bạn, tự mở lại ngày ${friendUnblockDate}.`
                : 'Số này chưa dùng Zalo — tạm bỏ qua lời mời kết bạn, không tốn slot.';
              const progressMessage = `Đã xử lý ${successfulSends + failedSends + skippedSends}/${totalRecipients}`;
              const skipPayload = {
                channel: 'zalo_friend_request',
                accountId: account.id,
                accountName: account.displayName,
                phone,
                requestMessage: message,
                status: 'skipped',
                contentMode,
                skipReason: 'zalo_unreachable_cached',
                skipDetail: friendSkipDetail,
                customerId: Number.parseInt(customerId, 10) || null,
                zaloMessageId: null,
                trackingToken: '',
                messageText: progressMessage,
              };
              sendResults.push(skipPayload);
              // eslint-disable-next-line no-await-in-loop
              await campaignExecutionLogService.logExecutionNode({
                campaignId,
                runId,
                node,
                status: 'success',
                progressCurrent: successfulSends + failedSends + skippedSends,
                progressTotal: totalRecipients,
                executionData: buildSendZaloFriendExecutionData(skipPayload),
              });
              {
                const completedAtIso = toHoChiMinhIso();
                // eslint-disable-next-line no-await-in-loop
                await upsertRecipientProgress({
                  nodeId: node.id,
                  channel: 'zalo_friend_request',
                  recipientKey: phone,
                  completedStep: 1,
                  totalSteps: 1,
                  firstSentAt: progress?.firstSentAt || completedAtIso,
                  lastCompletedAt: completedAtIso,
                  nextDueAt: null,
                  removeZaloFailureFromMeta: true,
                });
              }
              // eslint-disable-next-line no-continue
              continue;
            }
            // eslint-disable-next-line no-await-in-loop
            const consentRefusedFriend = await zaloCampaignRecipientService.isLeadPhoneConsentRefused(
                userId,
                phone
              );
            if (consentRefusedFriend) {
              skippedSends += 1;
              skippedConsentRefusedFriendCount += 1;
              const progressMessage = `Đã xử lý ${successfulSends + failedSends + skippedSends}/${totalRecipients}`;
              const skipPayload = {
                channel: 'zalo_friend_request',
                accountId: account.id,
                accountName: account.displayName,
                phone,
                requestMessage: message,
                status: 'skipped',
                contentMode,
                skipReason: 'consent_refused',
                skipDetail: 'Khách đã từ chối nhận tin ở biểu mẫu/landing — bỏ qua lời mời kết bạn.',
                customerId: Number.parseInt(customerId, 10) || null,
                zaloMessageId: null,
                trackingToken: '',
                messageText: progressMessage,
              };
              sendResults.push(skipPayload);
              // eslint-disable-next-line no-await-in-loop
              await campaignExecutionLogService.logExecutionNode({
                campaignId,
                runId,
                node,
                status: 'success',
                progressCurrent: successfulSends + failedSends + skippedSends,
                progressTotal: totalRecipients,
                executionData: buildSendZaloFriendExecutionData(skipPayload),
              });
              {
                const completedAtIso = toHoChiMinhIso();
                // eslint-disable-next-line no-await-in-loop
                await upsertRecipientProgress({
                  nodeId: node.id,
                  channel: 'zalo_friend_request',
                  recipientKey: phone,
                  completedStep: 1,
                  totalSteps: 1,
                  firstSentAt: progress?.firstSentAt || completedAtIso,
                  lastCompletedAt: completedAtIso,
                  nextDueAt: null,
                  removeZaloFailureFromMeta: true,
                });
              }
              // eslint-disable-next-line no-continue
              continue;
            }
            let workingAccount = account;
            if (friendMultiEnabled) {
              // eslint-disable-next-line no-await-in-loop
              workingAccount = await pickFriendMultiAccount(phone);
            }
            let zaloMessageId = null;
            const trackingToken = campaignZaloSenderService.createTrackingToken();
            try {
              await assertSendQuotaOrYield('zalo');
              await enforceZaloOutboundPolicyBeforeSend({
                accountId: workingAccount.id,
                channel: 'zalo_friend_request',
                // Chỉ dùng cho giới hạn/ngày tự đặt (Việc 4) — vô hại với policy giờ vì
                // resolveOutboundPolicy() chỉ đọc field giờ của hint khi channel === 'zalo_personal'.
                zaloAccountPolicyHint: workingAccount,
              });
              // PR-3: tạo placeholder SAU khi qua cổng nhịp gửi (khớp khuôn nhánh cá nhân/nhóm)
              // nhưng vẫn TRƯỚC lệnh gửi thật — PR-Q4b cần placeholder tồn tại trước để gắn
              // quota_reservation_id.
              // eslint-disable-next-line no-await-in-loop
              zaloMessageId = await createZaloMessageTrackingRecord({
                nodeId: node.id,
                channel: 'zalo_friend_request',
                recipientType: 'phone',
                recipientValue: phone,
                uid: null,
                groupId: null,
                accountId: workingAccount.id,
                accountName: workingAccount.displayName,
                messageText: message,
                customerId: Number.parseInt(customerId, 10) || null,
                trackingToken,
                trackingMetadata: {
                  contentMode,
                  status: 'queued',
                  stepIndex: 1,
                },
              });
              // PR-A — TRƯỚC lời gọi nhà cung cấp: xem chú thích ở nhánh email phía trên.
              if (campaignShutdownGate.isShuttingDown()) {
                const shutdownErr = new Error('Tiến trình đang shutdown, tạm dừng gửi lời mời kết bạn Zalo.');
                shutdownErr.code = 'RUN_YIELD_SLOT';
                throw shutdownErr;
              }
              const sendResult = await campaignShutdownGate.trackInFlight(() => campaignZaloSenderService.sendFriendRequestQueued({
                userId,
                accountId: workingAccount.id,
                phone,
                quotaRecipientKey: phone,
                quotaContentKey: message,
                runId,
                nodeId: node.id,
                stepIndex: 1,
                zaloMessageId,
                message,
              }));
              successfulSends += 1;
              void this._clearQuotaPauseStateAfterProgress(runId);
              markZaloOutboundSuccess({ accountId: workingAccount.id, channel: 'zalo_friend_request' });
              const progressMessage = `Đã xử lý ${successfulSends + failedSends + skippedSends}/${totalRecipients}`;
              const resultPayload = {
                channel: 'zalo_friend_request',
                accountId: workingAccount.id,
                accountName: workingAccount.displayName,
                phone,
                requestMessage: message,
                status: 'success',
                contentMode,
                customerId: Number.parseInt(customerId, 10) || null,
                zaloMessageId,
                trackingToken,
                uid: sendResult.uid || null,
                response: sendResult.response || null,
                messageText: progressMessage,
              };
              await updateZaloMessageTrackingMeta(zaloMessageId, {
                status: 'sent',
                stepIndex: 1,
                uid: sendResult.uid || null,
                response: sendResult.response || null,
                quotaReservationId: sendResult.quotaReservationId || null,
              });
              await logZaloSentJourneyEvent({
                customerId: Number.parseInt(customerId, 10) || null,
                nodeId: node.id,
                zaloMessageId,
                messageText: message,
                channel: 'zalo',
                trackingToken,
              });
              sendResults.push(resultPayload);
              await campaignExecutionLogService.logExecutionNode({
                campaignId,
                runId,
                node,
                status: 'success',
                progressCurrent: successfulSends + failedSends + skippedSends,
                progressTotal: totalRecipients,
                executionData: buildSendZaloFriendExecutionData(resultPayload),
              });
              {
                const completedAtIso = toHoChiMinhIso();
                // eslint-disable-next-line no-await-in-loop
                await upsertRecipientProgress({
                  nodeId: node.id,
                  channel: 'zalo_friend_request',
                  recipientKey: phone,
                  completedStep: 1,
                  totalSteps: 1,
                  firstSentAt: progress?.firstSentAt || completedAtIso,
                  lastCompletedAt: completedAtIso,
                  nextDueAt: null,
                  removeZaloFailureFromMeta: true,
                });
              }
            } catch (error) {
              if (error?.code === 'RUN_STOPPED') {
                throw error;
              }
              if (error?.code === 'RUN_YIELD_SLOT') {
                throw error;
              }
              await this._stopRunIfPlanQuotaBlocked(error, { runId, campaignId });
              if (this.isZaloPersonalPhoneLookupRateLimitError(error)) {
                const untilMs = this.scheduleZaloPersonalPhoneLookupCooldown(workingAccount.id);
                await this._persistPhoneLookupCooldown(workingAccount.id, untilMs);
                const waitMs = Math.max(0, untilMs - Date.now());
                console.log(
                  `[CampaignRun][ZaloFriend] run=${runId} account=${workingAccount.id} `
                  + `lỗi_giới_hạn_tra_số → cooldown đến epoch_ms=${untilMs}`
                );
                if (waitMs > 0) {
                  await this.persistZaloDeferYieldSlot({
                    runId,
                    campaignId,
                    waitMs,
                    reason: 'phone_lookup_cooldown_api_error',
                    accountId: workingAccount.id,
                    accountName: workingAccount.displayName || null,
                  });
                }
                // Không có wait hợp lệ thì vẫn thoát yên lặng, không tính failed/log execution —
                // giống nhánh Zalo cá nhân ở trên.
                continue;
              }
              if (isZaloUnreachableRecipientError(error)) {
                await zaloCampaignRecipientService.markPhoneUnreachableFromError(userId, phone, error, runId);
                skippedSends += 1;
                const progressMessage = `Đã xử lý ${successfulSends + failedSends + skippedSends}/${totalRecipients}`;
                const skipPayload = {
                  channel: 'zalo_friend_request',
                  accountId: workingAccount.id,
                  accountName: workingAccount.displayName,
                  phone,
                  requestMessage: message,
                  status: 'skipped',
                  contentMode,
                  skipReason: 'zalo_unreachable',
                  skipDetail: String(error?.message || '').trim()
                    || 'SĐT không hợp lệ hoặc không tìm thấy trên Zalo — đã ghi nhận.',
                  customerId: Number.parseInt(customerId, 10) || null,
                  zaloMessageId,
                  trackingToken,
                  messageText: progressMessage,
                };
                sendResults.push(skipPayload);
                await campaignExecutionLogService.logExecutionNode({
                  campaignId,
                  runId,
                  node,
                  status: 'success',
                  progressCurrent: successfulSends + failedSends + skippedSends,
                  progressTotal: totalRecipients,
                  executionData: buildSendZaloFriendExecutionData(skipPayload),
                });
                {
                  const completedAtIso = toHoChiMinhIso();
                  // eslint-disable-next-line no-await-in-loop
                  await upsertRecipientProgress({
                    nodeId: node.id,
                    channel: 'zalo_friend_request',
                    recipientKey: phone,
                    completedStep: 1,
                    totalSteps: 1,
                    firstSentAt: progress?.firstSentAt || completedAtIso,
                    lastCompletedAt: completedAtIso,
                    nextDueAt: null,
                    removeZaloFailureFromMeta: true,
                  });
                }
              } else if (isAlreadyZaloFriendError(error)) {
                try {
                  const customerSync = await upsertZaloFriendCustomerByPhone({
                    phone,
                    uid: '',
                    entryRow: entry?.row || null,
                  });
                  successfulSends += 1;
                  void this._clearQuotaPauseStateAfterProgress(runId);
                  const progressMessage = `Đã xử lý ${successfulSends + failedSends + skippedSends}/${totalRecipients}`;
                  const alreadyFriendPayload = {
                    channel: 'zalo_friend_request',
                    accountId: workingAccount.id,
                    accountName: workingAccount.displayName,
                    phone,
                    requestMessage: message,
                    status: 'success',
                    contentMode,
                    friendRequestStatus: 'already_friend',
                    responseMessage: String(error?.message || '').trim() || 'Người nhận đã là bạn bè Zalo',
                    customerId: customerSync.customerId || Number.parseInt(customerId, 10) || null,
                    zaloMessageId,
                    trackingToken,
                    customerSyncAction: customerSync.action,
                    messageText: progressMessage,
                  };
                  await updateZaloMessageTrackingMeta(zaloMessageId, {
                    status: 'sent',
                    friendRequestStatus: 'already_friend',
                    responseMessage: alreadyFriendPayload.responseMessage,
                    customerId: alreadyFriendPayload.customerId,
                  });
                  await logZaloSentJourneyEvent({
                    customerId: alreadyFriendPayload.customerId,
                    nodeId: node.id,
                    zaloMessageId,
                    messageText: message,
                    channel: 'zalo',
                    trackingToken,
                  });
                  sendResults.push(alreadyFriendPayload);
                  await campaignExecutionLogService.logExecutionNode({
                    campaignId,
                    runId,
                    node,
                    status: 'success',
                    progressCurrent: successfulSends + failedSends + skippedSends,
                    progressTotal: totalRecipients,
                    executionData: buildSendZaloFriendExecutionData(alreadyFriendPayload),
                  });
                  {
                    const completedAtIso = toHoChiMinhIso();
                    // eslint-disable-next-line no-await-in-loop
                    await upsertRecipientProgress({
                      nodeId: node.id,
                      channel: 'zalo_friend_request',
                      recipientKey: phone,
                      completedStep: 1,
                      totalSteps: 1,
                      firstSentAt: progress?.firstSentAt || completedAtIso,
                      lastCompletedAt: completedAtIso,
                      nextDueAt: null,
                      removeZaloFailureFromMeta: true,
                    });
                  }
                } catch (customerSyncError) {
                  failedSends += 1;
                  const progressMessage = `Đã xử lý ${successfulSends + failedSends + skippedSends}/${totalRecipients}`;
                  const failedPayload = {
                    channel: 'zalo_friend_request',
                    accountId: workingAccount.id,
                    accountName: workingAccount.displayName,
                    phone,
                    requestMessage: message,
                    status: 'failed',
                    contentMode,
                    customerId: Number.parseInt(customerId, 10) || null,
                    zaloMessageId,
                    trackingToken,
                    error: `Đã là bạn bè nhưng đồng bộ khách hàng thất bại: ${customerSyncError.message}`,
                    messageText: progressMessage,
                  };
                  await updateZaloMessageTrackingMeta(zaloMessageId, {
                    status: 'failed',
                    error: failedPayload.error,
                    customerId: failedPayload.customerId,
                  });
                  sendResults.push(failedPayload);
                  await campaignExecutionLogService.logExecutionNode({
                    campaignId,
                    runId,
                    node,
                    status: 'failed',
                    progressCurrent: successfulSends + failedSends + skippedSends,
                    progressTotal: totalRecipients,
                    errorMessage: failedPayload.error,
                    executionData: buildSendZaloFriendExecutionData(failedPayload),
                  });
                }
              } else if (isZaloSenderBlockedError(error)) {
                skippedSends += 1;
                const progressMessage = `Đã xử lý ${successfulSends + failedSends + skippedSends}/${totalRecipients}`;
                const senderBlockedPayload = {
                  channel: 'zalo_friend_request',
                  accountId: workingAccount.id,
                  accountName: workingAccount.displayName,
                  phone,
                  requestMessage: message,
                  status: 'skipped',
                  contentMode,
                  skipReason: 'zalo_sender_blocked',
                  skipDetail: String(error?.message || '').trim()
                    || 'Người nhận chặn lời mời kết bạn từ tài khoản gửi hiện tại.',
                  customerId: Number.parseInt(customerId, 10) || null,
                  zaloMessageId,
                  trackingToken,
                  messageText: progressMessage,
                };
                sendResults.push(senderBlockedPayload);
                // eslint-disable-next-line no-await-in-loop
                await campaignExecutionLogService.logExecutionNode({
                  campaignId,
                  runId,
                  node,
                  status: 'success',
                  progressCurrent: successfulSends + failedSends + skippedSends,
                  progressTotal: totalRecipients,
                  executionData: buildSendZaloFriendExecutionData(senderBlockedPayload),
                });
                {
                  const completedAtIso = toHoChiMinhIso();
                  // eslint-disable-next-line no-await-in-loop
                  await upsertRecipientProgress({
                    nodeId: node.id,
                    channel: 'zalo_friend_request',
                    recipientKey: phone,
                    completedStep: 1,
                    totalSteps: 1,
                    firstSentAt: progress?.firstSentAt || completedAtIso,
                    lastCompletedAt: completedAtIso,
                    nextDueAt: null,
                    removeZaloFailureFromMeta: true,
                  });
                }
              } else {
                const maxFailures = isContinuousMode
                  ? this.CONTINUOUS_ZALO_MAX_SEND_FAILURES
                  : this.ZALO_ONESHOT_MAX_SEND_FAILURES;
                if (maxFailures > 0) {
                  // eslint-disable-next-line no-await-in-loop
                  const zp = await getRecipientProgress({
                    nodeId: node.id,
                    channel: 'zalo_friend_request',
                    recipientKey: phone,
                  });
                  const prevFail = Math.max(0, Number.parseInt(zp.zaloSendFailureCount, 10) || 0);
                  const { nextFailureCount: nextFail, abandon } = resolveZaloContinuousSendFailureProgress({
                    prevFailureCount: prevFail,
                    maxFailures,
                  });
                  if (abandon) {
                    failedSends += 1;
                    const modeLabel = isContinuousMode ? 'continuous' : 'one-shot';
                    const abandonNote = (
                      ` — đã dừng thử sau ${nextFail} lần gửi thất bại (${modeLabel}, max=${maxFailures}).`
                    );
                    const errText = `${String(error?.message || '').trim()}${abandonNote}`;
                    const abandonFailureReason = mapZaloErrorCategoryToLedgerReason(
                      classifyZaloSendError(error, { stage: error?.stage || 'send' }).category
                    );
                    const abandonFailureAt = toHoChiMinhIso();
                    const progressMessage = `Đã xử lý ${successfulSends + failedSends + skippedSends}/${totalRecipients}`;
                    const failedPayload = {
                      channel: 'zalo_friend_request',
                      accountId: workingAccount.id,
                      accountName: workingAccount.displayName,
                      phone,
                      requestMessage: message,
                      status: 'failed',
                      contentMode,
                      customerId: Number.parseInt(customerId, 10) || null,
                      zaloMessageId,
                      trackingToken,
                      error: errText,
                      skipReason: 'max_zalo_send_failures',
                      messageText: progressMessage,
                    };
                    // eslint-disable-next-line no-await-in-loop
                    await upsertRecipientProgress({
                      nodeId: node.id,
                      channel: 'zalo_friend_request',
                      recipientKey: phone,
                      completedStep: 1,
                      totalSteps: 1,
                      firstSentAt: zp.firstSentAt || abandonFailureAt,
                      lastCompletedAt: abandonFailureAt,
                      nextDueAt: null,
                      zaloSendFailureCount: nextFail,
                      zaloAbandonReason: 'max_send_failures',
                      lastFailureReason: abandonFailureReason,
                      lastFailureAt: abandonFailureAt,
                    });
                    await updateZaloMessageTrackingMeta(zaloMessageId, {
                      status: 'failed',
                      error: errText,
                      customerId: failedPayload.customerId,
                    });
                    sendResults.push(failedPayload);
                    await campaignExecutionLogService.logExecutionNode({
                      campaignId,
                      runId,
                      node,
                      status: 'failed',
                      progressCurrent: successfulSends + failedSends + skippedSends,
                      progressTotal: totalRecipients,
                      errorMessage: errText,
                      executionData: buildSendZaloFriendExecutionData(failedPayload),
                    });
                    console.warn(
                      `[CampaignRun][ZaloFriend] run=${runId} phone=${String(phone || '').trim()} `
                      + `chốt ledger sau ${nextFail} lần lỗi gửi (${modeLabel}).`
                    );
                  } else {
                    // Chưa chốt (chưa đạt ngưỡng abandon) nhưng vẫn phải ghi lý do lần này —
                    // xem giải thích tương tự ở nhánh zalo_personal.
                    const retryFailureReason = mapZaloErrorCategoryToLedgerReason(
                      classifyZaloSendError(error, { stage: error?.stage || 'send' }).category
                    );
                    const retryNextDueAt = !isContinuousMode && this.ZALO_ONESHOT_RETRY_DELAY_MS > 0
                      ? toHoChiMinhIso(Date.now() + this.ZALO_ONESHOT_RETRY_DELAY_MS)
                      : zp.nextDueAt;
                    // eslint-disable-next-line no-await-in-loop
                    await upsertRecipientProgress({
                      nodeId: node.id,
                      channel: 'zalo_friend_request',
                      recipientKey: phone,
                      completedStep: zp.lastCompletedStep || 0,
                      totalSteps: 1,
                      firstSentAt: zp.firstSentAt,
                      lastCompletedAt: zp.lastCompletedAt,
                      nextDueAt: retryNextDueAt,
                      zaloSendFailureCount: nextFail,
                      lastFailureReason: retryFailureReason,
                      lastFailureAt: toHoChiMinhIso(),
                    });
                    // PR-2 (đợt rà soát 26/09), Việc 3 — nhánh này (chưa đạt ngưỡng abandon) LUÔN
                    // còn lượt thử lại (nextDueAt vừa ghi ở trên), không phải kết cục cuối — trước
                    // đây cộng vô điều kiện nên mỗi vòng thử lại (tới khi đạt trần ở nhánh abandon
                    // phía trên) đều cộng thêm, làm failedSends phình lên nhiều lần cho CÙNG một số.
                    const progressMessage = `Đã xử lý ${successfulSends + failedSends + skippedSends}/${totalRecipients}`;
                    const failedPayload = {
                      channel: 'zalo_friend_request',
                      accountId: workingAccount.id,
                      accountName: workingAccount.displayName,
                      phone,
                      requestMessage: message,
                      status: 'failed',
                      contentMode,
                      customerId: Number.parseInt(customerId, 10) || null,
                      zaloMessageId,
                      trackingToken,
                      error: error.message,
                      messageText: progressMessage,
                    };
                    await updateZaloMessageTrackingMeta(zaloMessageId, {
                      status: 'failed',
                      error: error.message,
                      customerId: failedPayload.customerId,
                    });
                    sendResults.push(failedPayload);
                    await campaignExecutionLogService.logExecutionNode({
                      campaignId,
                      runId,
                      node,
                      status: 'failed',
                      progressCurrent: successfulSends + failedSends + skippedSends,
                      progressTotal: totalRecipients,
                      errorMessage: error.message,
                      executionData: buildSendZaloFriendExecutionData(failedPayload),
                    });
                  }
                } else {
                  failedSends += 1;
                  const progressMessage = `Đã xử lý ${successfulSends + failedSends + skippedSends}/${totalRecipients}`;
                  const failedPayload = {
                    channel: 'zalo_friend_request',
                    accountId: workingAccount.id,
                    accountName: workingAccount.displayName,
                    phone,
                    requestMessage: message,
                    status: 'failed',
                    contentMode,
                    customerId: Number.parseInt(customerId, 10) || null,
                    zaloMessageId,
                    trackingToken,
                    error: error.message,
                    messageText: progressMessage,
                  };
                  await updateZaloMessageTrackingMeta(zaloMessageId, {
                    status: 'failed',
                    error: error.message,
                    customerId: failedPayload.customerId,
                  });
                  sendResults.push(failedPayload);
                  await campaignExecutionLogService.logExecutionNode({
                    campaignId,
                    runId,
                    node,
                    status: 'failed',
                    progressCurrent: successfulSends + failedSends + skippedSends,
                    progressTotal: totalRecipients,
                    errorMessage: error.message,
                    executionData: buildSendZaloFriendExecutionData(failedPayload),
                  });
                }
              }
            } finally {
              // PR-3: điểm giải quyết DUY NHẤT cho mọi đường thoát sớm (throw/return) phía trên
              // mà không cập nhật tracking_metadata — chạy vô hại nếu message đã 'sent'/'failed'
              // (điều kiện WHERE ...='queued' nằm trong SQL của markAbandonedIfStillQueued).
              if (zaloMessageId) {
                try {
                  await zaloMessageRepository.markAbandonedIfStillQueued(zaloMessageId);
                } catch (err) {
                  console.warn(`[ZaloTracking] không đóng sổ được message=${zaloMessageId}:`, err?.message || err);
                }
              }
            }
          }

          nodeOutputs[String(node.id)] = sendResults;
          lastOutputItems = sendResults;

          if (effectivePhoneEntries.length === 0) {
            await campaignExecutionLogService.logExecutionNode({
              campaignId,
              runId,
              node,
              status: 'warning',
              executionData: {
                message: isContinuousMode
                  ? 'Chưa có số điện thoại mới hợp lệ để gửi lời mời kết bạn'
                  : 'Không có số điện thoại hợp lệ để gửi lời mời kết bạn',
                items: [],
                schema: [],
                meta: isContinuousMode ? { totalItems: 0, continuousMode: true } : { totalItems: 0 },
              },
            });
          }

          await (campaignRunRepository.mergeRunMetadata?.(runId, {
            recipientAudit: {
              sourceRows: effectivePhoneEntries.length,
              withRecipient: effectivePhoneEntries.length,
              deduped: effectivePhoneEntries.length,
              skippedNoRecipient: 0,
              skippedAlreadySent: 0,
              skippedNotDue: 0,
              skippedCompleted: 0,
              skippedUnreachable: skippedUnreachableFriendCount,
              skippedConsentRefused: skippedConsentRefusedFriendCount,
              skippedSenderBlocked: 0,
              attempted: attemptedFriendCount,
              updatedAt: toHoChiMinhIso(),
            },
          }) || Promise.resolve()).catch(() => {});

          await campaignRunRepository.updateRunProgress(runId, { totalRecipients, successfulSends, failedSends, skippedSends });
          continue;
        }

        if (nodeSubtype === 'send_zalo_group') {
          const config = campaignFlowService.normalizeNodeReferenceConfig(node.config || {}, resolveNodeId);
          const account = selectedZaloAccount
            || await getZaloAccountForRun({
              userId,
              accountId: config.zaloAccountId,
              roleCode,
            });
          selectedZaloAccount = account;
          const api = await campaignZaloSenderService.getConnectedApiOrSyncStatus({
            accountId: account.id,
            userId: account.userId || userId,
          });
          const groupSource = config.zaloGroupSource || 'manual';
          const manualGroupIds = config.zaloGroupIds || '';
          const sourceNodeId = config.zaloGroupNodeId || '';
          const sourceField = config.zaloGroupField || 'groupId';
          const groupEntries = collectEntriesFromSource({
            sourceMode: groupSource,
            manualValue: manualGroupIds,
            sourceNodeId,
            sourceField,
          });
          const rawGroupIds = groupEntries.map((entry) => entry.value);
          const dedupedGroupIds = Array.from(new Set(rawGroupIds.map((item) => String(item || '').trim()).filter(Boolean)));
          const groupEntryMap = new Map(
            groupEntries.map((entry) => [String(entry?.value || '').trim(), entry])
          );
          const groupIdSet = await campaignZaloSenderService.getAllGroupIdSet(api);
          const sendResults = [];
          /**
           * Chuẩn hóa payload execution cho node gửi Zalo nhóm để UI log luôn đọc được bảng dữ liệu.
           *
           * Luồng hoạt động:
           * 1. Bọc kết quả hiện tại vào `items` để mỗi lần gửi đều có 1 bản ghi chuẩn.
           * 2. Cập nhật `schema` tương ứng với item mới nhất.
           * 3. Ghi `meta.totalItems` theo số bản ghi đã tích lũy ở runtime.
           *
           * @param {object} payload kết quả gửi hiện tại
           * @returns {{message: string, items: Array<object>, schema: Array<object>, meta: object}}
           */
          const buildSendZaloGroupExecutionData = (payload = {}) => {
            const item = { ...payload };
            const attempted = successfulSends + failedSends + skippedSends;
            return {
              message: String(payload?.messageText || payload?.message || ''),
              items: [item],
              schema: campaignFlowService.buildSchemaFromRows([item]),
              meta: {
                attempted,
                sent: successfulSends,
                skipped: skippedSends,
                failed: failedSends,
                totalItems: sendResults.length,
              },
            };
          };
          const buildZaloGroupErrorObservation = (error) => {
            const classified = classifyZaloSendError(error, { stage: error?.stage || 'send' });
            return {
              errorStage: error?.stage || 'send',
              errorCategory: classified.category,
              errorLabel: classified.label,
              cleanMessage: String(error?.message || '').trim(),
            };
          };
          const withZaloGroupObservation = (payload, observation) => ({
            ...payload,
            errorStage: observation?.errorStage || null,
            errorCategory: observation?.errorCategory || null,
            errorLabel: observation?.errorLabel || null,
          });
          const sendSingleGroup = async ({
            groupId,
            message,
            attachments = [],
            stepMeta = null,
            variables = {},
            groupEntry = null,
            applyRandomDelay = true,
          }) => {
            let zaloMessageId = null;
            const trackingToken = campaignZaloSenderService.createTrackingToken();
            const groupName = resolveGroupDisplayName(groupId, groupEntry);
            const attachmentList = normalizeAttachmentMetadata(attachments);
            // `applyRandomDelay` giữ lại để tương thích lời gọi cũ; policy delay/giới hạn hiện áp theo rule Zalo outbound dùng chung.
            void applyRandomDelay;
            try {
              if (groupIdSet.size > 0 && !groupIdSet.has(groupId)) {
                throw new Error(`Không tìm thấy nhóm ${groupId} trong tài khoản Zalo hiện tại`);
              }
              await assertSendQuotaOrYield('zalo');
              await enforceZaloOutboundPolicyBeforeSend({
                accountId: account.id,
                channel: 'zalo_group',
                // Chỉ dùng cho giới hạn/ngày tự đặt (Việc 4) — vô hại với policy giờ, lý do như trên.
                zaloAccountPolicyHint: account,
              });
              zaloMessageId = await createZaloMessageTrackingRecord({
                nodeId: node.id,
                channel: 'zalo_group',
                recipientType: 'group',
                recipientValue: groupId,
                groupId,
                accountId: account.id,
                accountName: account.displayName,
                messageText: message,
                customerId: null,
                trackingToken,
                trackingMetadata: {
                  groupName,
                  attachments: attachmentList,
                  attachmentsCount: attachmentList.length,
                  stepIndex: stepMeta?.stepIndex ?? null,
                },
              });
              const shouldTrackClickLink = stepMeta?.enableLinkTracking !== false;
              const trackedPayload = shouldTrackClickLink
                ? await campaignZaloSenderService.buildTrackedMessageText({
                    message,
                    trackingBaseUrl,
                    trackingToken,
                    utmSource: UTM_SOURCE_BY_ZALO_CHANNEL.group,
                    campaignId,
                    runId,
                    customerId: null,
                    zaloMessageId,
                    useShortLink: true,
                    includeLinkTargets: true,
                  })
                : String(message || '').trim();
              const trackedMessage = typeof trackedPayload === 'string'
                ? trackedPayload
                : String(trackedPayload?.message || '').trim();
              const trackedLinkTargets = trackedPayload && typeof trackedPayload === 'object'
                ? trackedPayload.linkTargets || {}
                : {};
              await updateZaloMessageTrackingMeta(zaloMessageId, {
                linkTargets: trackedLinkTargets,
              });
              // PR-A — TRƯỚC lời gọi nhà cung cấp: xem chú thích ở nhánh email phía trên.
              if (campaignShutdownGate.isShuttingDown()) {
                const shutdownErr = new Error('Tiến trình đang shutdown, tạm dừng gửi Zalo nhóm.');
                shutdownErr.code = 'RUN_YIELD_SLOT';
                throw shutdownErr;
              }
              const sendGroupPayload = {
                userId,
                accountId: account.id,
                groupId,
                quotaRecipientKey: groupId,
                quotaContentKey: message,
                runId,
                nodeId: node.id,
                stepIndex: stepMeta?.stepIndex ?? 1,
                zaloMessageId,
                message: trackedMessage,
                attachments,
              };
              let sendResult;
              try {
                sendResult = await campaignShutdownGate.trackInFlight(
                  () => campaignZaloSenderService.sendGroupMessageQueued(sendGroupPayload)
                );
              } catch (sendErr) {
                if (sendErr?.code === 'RESERVATION_UNCERTAIN' && sendErr?.reservationId) {
                  const reconciled = await reconcileUncertainZaloGroupSend({
                    reservationId: sendErr.reservationId,
                    zaloMessageId,
                    groupId,
                  });
                  if (reconciled.resolved && reconciled.outcome === 'sent') {
                    // Bằng chứng xác nhận tin đã tới nhóm → coi như đã gửi thành công, không bỏ luôn
                    sendResult = { success: true, reconciledSent: true, source: reconciled.source };
                  } else if (reconciled.resolved && reconciled.outcome === 'not_sent') {
                    // Xác nhận chưa gửi → đặt chỗ đã release, thử gửi lại một lần ngay
                    sendResult = await campaignShutdownGate.trackInFlight(
                      () => campaignZaloSenderService.sendGroupMessageQueued(sendGroupPayload)
                    );
                  } else {
                    throw sendErr;
                  }
                } else {
                  throw sendErr;
                }
              }
              if (isZaloPartialDeliveryResult(sendResult)) {
                failedSends += 1;
                const mapped = mapZaloPartialDelivery(sendResult);
                const progressMessage = formatZaloPersonalProgressMessage({ successfulSends, failedSends, skippedSends }, totalRecipients, 0);
                const sentAt = toHoChiMinhIso();
                const senderName = resolveZaloSenderName(account);
                const failedPayload = {
                  channel: 'zalo_group',
                  accountId: account.id,
                  accountName: account.displayName,
                  senderName,
                  zaloName: senderName,
                  groupId,
                  groupName,
                  zaloMessageId,
                  message: trackedMessage,
                  status: 'partial',
                  error: mapped.errorLabel,
                  errorStage: mapped.errorStage,
                  errorCategory: mapped.errorCategory,
                  errorLabel: mapped.errorLabel,
                  messageText: progressMessage,
                  sentAt,
                  templateId: stepMeta?.templateId || null,
                  stepIndex: stepMeta?.stepIndex || null,
                  attachmentsCount: Array.isArray(attachments) ? attachments.length : 0,
                  trackingToken,
                  variables,
                  dispatchCount: mapped.dispatchCount,
                  failedDispatchIndex: mapped.failedDispatchIndex,
                };
                await updateZaloMessageTrackingMeta(zaloMessageId, {
                  status: 'failed',
                  error: mapped.errorLabel,
                  errorCategory: mapped.errorCategory,
                  errorLabel: mapped.errorLabel,
                  stepIndex: stepMeta?.stepIndex ?? null,
                  groupName,
                  attachments: attachmentList,
                  attachmentsCount: attachmentList.length,
                });
                sendResults.push(failedPayload);
                await campaignExecutionLogService.logExecutionNode({
                  campaignId,
                  runId,
                  node,
                  status: 'failed',
                  progressCurrent: successfulSends + failedSends + skippedSends,
                  progressTotal: totalRecipients,
                  errorMessage: mapped.errorLabel,
                  executionData: buildSendZaloGroupExecutionData(failedPayload),
                });
                return buildZaloPartialCampaignOutcome(sendResult);
              }
              successfulSends += 1;
              void this._clearQuotaPauseStateAfterProgress(runId);
              markZaloOutboundSuccess({ accountId: account.id, channel: 'zalo_group' });
              const progressMessage = formatZaloPersonalProgressMessage({ successfulSends, failedSends, skippedSends }, totalRecipients, 0);
              const sentAt = toHoChiMinhIso();
              const senderName = resolveZaloSenderName(account);
              const zaloName = senderName;
              const resultPayload = {
                channel: 'zalo_group',
                accountId: account.id,
                accountName: account.displayName,
                senderName,
                zaloName,
                groupId,
                groupName,
                zaloMessageId,
                message: trackedMessage,
                status: 'success',
                response: sendResult.response || null,
                messageText: progressMessage,
                sentAt,
                templateId: stepMeta?.templateId || null,
                stepIndex: stepMeta?.stepIndex || null,
                attachmentsCount: Array.isArray(attachments) ? attachments.length : 0,
                trackingToken,
                variables,
              };
              await updateZaloMessageTrackingMeta(zaloMessageId, {
                status: 'sent',
                stepIndex: stepMeta?.stepIndex ?? null,
                response: sendResult.response || null,
                groupName,
                attachments: attachmentList,
                attachmentsCount: attachmentList.length,
                quotaReservationId: sendResult.quotaReservationId || null,
              });
              await logZaloSentJourneyEvent({
                customerId: null,
                nodeId: node.id,
                zaloMessageId,
                messageText: trackedMessage,
                channel: 'zalo_group',
                trackingToken,
              });
              sendResults.push(resultPayload);
              await campaignExecutionLogService.logExecutionNode({
                campaignId,
                runId,
                node,
                status: 'success',
                progressCurrent: successfulSends + failedSends + skippedSends,
                progressTotal: totalRecipients,
                executionData: buildSendZaloGroupExecutionData(resultPayload),
              });
              return { success: true, status: 'success' };
            } catch (error) {
              if (error?.code === 'RUN_YIELD_SLOT') throw error;
              if (error?.code === 'RUN_STOPPED') throw error;
              await this._stopRunIfPlanQuotaBlocked(error, { runId, campaignId });
              const zaloGroupTemplateStepsForLimit = Array.isArray(config.zaloGroupTemplateSteps)
                ? config.zaloGroupTemplateSteps.filter((step) => Number.isFinite(parseInt(step?.templateId, 10)))
                : [];
              const totalGroupSteps = zaloGroupTemplateStepsForLimit.length > 0
                ? zaloGroupTemplateStepsForLimit.length
                : 1;
              if (isZaloGroupUnreachableError(error)) {
                skippedSends += 1;
                const progressMessage = formatZaloPersonalProgressMessage({ successfulSends, failedSends, skippedSends }, totalRecipients, 0);
                const sentAt = toHoChiMinhIso();
                const senderName = resolveZaloSenderName(account);
                const skipPayload = {
                  channel: 'zalo_group',
                  accountId: account.id,
                  accountName: account.displayName,
                  senderName,
                  zaloName: senderName,
                  groupId,
                  groupName,
                  zaloMessageId,
                  message,
                  status: 'skipped',
                  skipReason: 'zalo_group_unreachable',
                  skipDetail: String(error?.message || '').trim()
                    || 'Nhóm không còn tồn tại hoặc tài khoản không còn trong nhóm.',
                  messageText: progressMessage,
                  sentAt,
                  templateId: stepMeta?.templateId || null,
                  stepIndex: stepMeta?.stepIndex || null,
                  attachmentsCount: Array.isArray(attachments) ? attachments.length : 0,
                  trackingToken,
                  variables,
                  attachments: attachmentList,
                };
                sendResults.push(skipPayload);
                // eslint-disable-next-line no-await-in-loop
                await campaignExecutionLogService.logExecutionNode({
                  campaignId,
                  runId,
                  node,
                  status: 'success',
                  progressCurrent: successfulSends + failedSends + skippedSends,
                  progressTotal: totalRecipients,
                  executionData: buildSendZaloGroupExecutionData(skipPayload),
                });
                if (isContinuousMode) {
                  const completedAtIso = toHoChiMinhIso();
                  // eslint-disable-next-line no-await-in-loop
                  await upsertRecipientProgress({
                    nodeId: node.id,
                    channel: 'zalo_group',
                    recipientKey: groupId,
                    completedStep: totalGroupSteps,
                    totalSteps: totalGroupSteps,
                    firstSentAt: completedAtIso,
                    lastCompletedAt: completedAtIso,
                    nextDueAt: null,
                    removeZaloFailureFromMeta: true,
                  });
                }
                return { success: true, skippedGroupUnreachable: true };
              }
              // PR-5 (PLAN_ON_DINH_GUI_CHIEN_DICH_2026-09-26) Việc 1 — khuôn y hệt zalo_personal
              // (R:5823-5826 cùng file): trước đây chỉ continuous mới thử lại, nhóm one-shot lỗi
              // là kết "failed" ngay lần đầu (không có nextDueAt) dù chưa chắc là lỗi vĩnh viễn.
              const maxFailures = isContinuousMode
                ? this.CONTINUOUS_ZALO_MAX_SEND_FAILURES
                : this.ZALO_ONESHOT_MAX_SEND_FAILURES;
              let hasRecordedFailureToLedger = false;
              // Việc 3 — hiển thị errorLabel + giờ hẹn thử lại thay vì cleanMessage kỹ thuật
              // (chỉ dùng khi nhánh "chưa tới trần" phía dưới thật sự ghi hẹn thử lại).
              let retryDisplayMessage = null;
              if (maxFailures > 0) {
                // eslint-disable-next-line no-await-in-loop
                const zp = await getRecipientProgress({
                  nodeId: node.id,
                  channel: 'zalo_group',
                  recipientKey: groupId,
                });
                const prevFail = Math.max(0, Number.parseInt(zp.zaloSendFailureCount, 10) || 0);
                const { nextFailureCount: nextFail, abandon } = resolveZaloContinuousSendFailureProgress({
                  prevFailureCount: prevFail,
                  maxFailures,
                });
                if (abandon) {
                  failedSends += 1;
                  const modeLabel = isContinuousMode ? 'continuous' : 'one-shot';
                  const abandonNote = (
                    ` — đã dừng thử sau ${nextFail} lần gửi thất bại (${modeLabel}, max=${maxFailures}).`
                  );
                  const progressMessage = formatZaloPersonalProgressMessage({ successfulSends, failedSends, skippedSends }, totalRecipients, 0);
                  const sentAt = toHoChiMinhIso();
                  const senderName = resolveZaloSenderName(account);
                  const zaloName = senderName;
                  const observation = buildZaloGroupErrorObservation(error);
                  const errText = `${observation.cleanMessage}${abandonNote}`;
                  const failedPayload = withZaloGroupObservation({
                    channel: 'zalo_group',
                    accountId: account.id,
                    accountName: account.displayName,
                    senderName,
                    zaloName,
                    groupId,
                    groupName,
                    zaloMessageId,
                    message,
                    status: 'failed',
                    error: errText,
                    skipReason: 'max_zalo_send_failures',
                    messageText: progressMessage,
                    sentAt,
                    templateId: stepMeta?.templateId || null,
                    stepIndex: stepMeta?.stepIndex || null,
                    attachmentsCount: Array.isArray(attachments) ? attachments.length : 0,
                    trackingToken,
                    variables,
                    attachments: attachmentList,
                  }, observation);
                  // eslint-disable-next-line no-await-in-loop
                  await upsertRecipientProgress({
                    nodeId: node.id,
                    channel: 'zalo_group',
                    recipientKey: groupId,
                    completedStep: totalGroupSteps,
                    totalSteps: totalGroupSteps,
                    firstSentAt: zp.firstSentAt || sentAt,
                    lastCompletedAt: sentAt,
                    nextDueAt: null,
                    zaloSendFailureCount: nextFail,
                    zaloAbandonReason: 'max_send_failures',
                    lastFailureReason: mapZaloErrorCategoryToLedgerReason(observation.errorCategory),
                    lastFailureAt: sentAt,
                  });
                  await updateZaloMessageTrackingMeta(zaloMessageId, {
                    status: 'failed',
                    error: errText,
                    errorCategory: observation.errorCategory,
                    errorLabel: observation.errorLabel,
                    errorStage: observation.errorStage,
                    groupName,
                    attachments: attachmentList,
                    attachmentsCount: attachmentList.length,
                  });
                  sendResults.push(failedPayload);
                  await campaignExecutionLogService.logExecutionNode({
                    campaignId,
                    runId,
                    node,
                    status: 'failed',
                    progressCurrent: successfulSends + failedSends + skippedSends,
                    progressTotal: totalRecipients,
                    errorMessage: errText,
                    executionData: buildSendZaloGroupExecutionData(failedPayload),
                  });
                  console.warn(
                    `[CampaignRun][ZaloGroup] run=${runId} groupId=${String(groupId || '').trim()} `
                    + `chốt ledger sau ${nextFail} lần lỗi gửi (${modeLabel}).`
                  );
                  return { success: false, status: 'failed', error: errText };
                }
                // Chưa chốt (chưa đạt ngưỡng abandon) nhưng vẫn phải ghi lý do lần này —
                // xem giải thích tương tự ở nhánh zalo_personal. nextDueAt: one-shot hẹn lại theo
                // ZALO_ONESHOT_RETRY_DELAY_MS (khuôn R:5919-5935); continuous giữ nguyên zp.nextDueAt.
                const retryObservation = buildZaloGroupErrorObservation(error);
                const retryNextDueAt = !isContinuousMode && this.ZALO_ONESHOT_RETRY_DELAY_MS > 0
                  ? toHoChiMinhIso(Date.now() + this.ZALO_ONESHOT_RETRY_DELAY_MS)
                  : zp.nextDueAt;
                // eslint-disable-next-line no-await-in-loop
                await upsertRecipientProgress({
                  nodeId: node.id,
                  channel: 'zalo_group',
                  recipientKey: groupId,
                  completedStep: zp.lastCompletedStep || 0,
                  totalSteps: totalGroupSteps,
                  firstSentAt: zp.firstSentAt,
                  lastCompletedAt: zp.lastCompletedAt,
                  nextDueAt: retryNextDueAt,
                  zaloSendFailureCount: nextFail,
                  lastFailureReason: mapZaloErrorCategoryToLedgerReason(retryObservation.errorCategory),
                  lastFailureAt: toHoChiMinhIso(),
                });
                hasRecordedFailureToLedger = true;
                // PR-5 Việc 3 — errorLabel tiếng Việt thay vì cleanMessage kỹ thuật (vd
                // "[ZALO_SEND_NOT_DELIVERED] Zalo did not confirm delivery op=…") cho log/payload
                // hiển thị; tracking_metadata phía dưới vẫn giữ cleanMessage như cũ để đo.
                // Continuous không đặt mốc hẹn mới (giữ zp.nextDueAt — mốc đến hạn cũ, thường đã qua):
                // in giờ ra sẽ là giờ trong quá khứ, nên nói "chu kỳ kế tiếp" thay vì một giờ sai.
                const retryWhenLabel = !isContinuousMode && retryNextDueAt
                  ? `lúc ${new Intl.DateTimeFormat('vi-VN', {
                    timeZone: 'Asia/Ho_Chi_Minh',
                    hour: '2-digit',
                    minute: '2-digit',
                    hourCycle: 'h23', // h23 = 0–23; hour12:false render nửa đêm thành "24"
                  }).format(new Date(retryNextDueAt))}`
                  : 'ở chu kỳ gửi kế tiếp';
                retryDisplayMessage = `${retryObservation.errorLabel} — sẽ thử lại ${retryWhenLabel} (lần ${nextFail}/${maxFailures})`;
              }
              // PR-5 Việc 1 (R:7988 cũ) — cộng failedSends vô điều kiện phá bất biến
              // ok+failed+skipped ≤ total khi continuous chưa tới trần vẫn cộng mỗi lần thử lại.
              // Khuôn R:6015: chỉ cộng khi KHÔNG còn hẹn thử lại nào vừa được ghi ở trên.
              if (!hasRecordedFailureToLedger) {
                failedSends += 1;
              }
              const observation = buildZaloGroupErrorObservation(error);
              // PR-5 Việc 3 — nhánh "chưa tới trần" (retryDisplayMessage đã tính ở trên) hiển thị
              // errorLabel + giờ hẹn thử lại cho người xem log/payload; tracking_metadata (đo đạc)
              // vẫn giữ nguyên cleanMessage như cũ, không đổi.
              const displayError = retryDisplayMessage || (observation.cleanMessage || error.message);
              const progressMessage = formatZaloPersonalProgressMessage({ successfulSends, failedSends, skippedSends }, totalRecipients, 0);
              const sentAt = toHoChiMinhIso();
              const senderName = resolveZaloSenderName(account);
              const zaloName = senderName;
              const failedPayload = withZaloGroupObservation({
                channel: 'zalo_group',
                accountId: account.id,
                accountName: account.displayName,
                senderName,
                zaloName,
                groupId,
                groupName,
                zaloMessageId,
                message,
                status: 'failed',
                error: displayError,
                messageText: progressMessage,
                sentAt,
                templateId: stepMeta?.templateId || null,
                stepIndex: stepMeta?.stepIndex || null,
                attachmentsCount: Array.isArray(attachments) ? attachments.length : 0,
                trackingToken,
                variables,
                attachments: attachmentList,
              }, observation);
              await updateZaloMessageTrackingMeta(zaloMessageId, {
                status: 'failed',
                error: observation.cleanMessage || error.message,
                errorCategory: observation.errorCategory,
                errorLabel: observation.errorLabel,
                errorStage: observation.errorStage,
                groupName,
                attachments: attachmentList,
                attachmentsCount: attachmentList.length,
              });
              sendResults.push(failedPayload);
              await campaignExecutionLogService.logExecutionNode({
                campaignId,
                runId,
                node,
                status: 'failed',
                progressCurrent: successfulSends + failedSends + skippedSends,
                progressTotal: totalRecipients,
                errorMessage: displayError,
                executionData: buildSendZaloGroupExecutionData(failedPayload),
              });
              return { success: false, status: 'failed', error: displayError };
            } finally {
              // PR-3: điểm giải quyết DUY NHẤT cho mọi đường thoát sớm (throw/return) phía trên
              // mà không cập nhật tracking_metadata — chạy vô hại nếu message đã 'sent'/'failed'
              // (điều kiện WHERE ...='queued' nằm trong SQL của markAbandonedIfStillQueued).
              if (zaloMessageId) {
                try {
                  await zaloMessageRepository.markAbandonedIfStillQueued(zaloMessageId);
                } catch (err) {
                  console.warn(`[ZaloTracking] không đóng sổ được message=${zaloMessageId}:`, err?.message || err);
                }
              }
            }
          };

          /**
           * Chỉ nhận step có templateId hợp lệ để tránh gọi tải template với id rỗng.
           */
          const templateSteps = Array.isArray(config.zaloGroupTemplateSteps)
            ? config.zaloGroupTemplateSteps.filter((step) => Number.isFinite(parseInt(step?.templateId, 10)))
            : [];
          const manualGroupAttachmentsRaw = Array.isArray(config.zaloGroupAttachments)
            ? config.zaloGroupAttachments
            : [];
          const manualGroupAttachments = await prepareZaloTemplateAttachmentsSafely({
            templateAttachments: manualGroupAttachmentsRaw,
            templateId: null,
          });

          // --- Continuous mode: theo dõi tiến trình gửi theo nhóm, tránh gửi lại nhóm đã xong ---
          if (isContinuousMode) {
            const sendMode = String(config.zaloGroupSendMode || 'all').trim();
            const stepsWithMessage = [];
            if (templateSteps.length > 0) {
              for (const step of templateSteps) {
                // eslint-disable-next-line no-await-in-loop
                const stepTemplate = await getZaloTemplateContent(step.templateId);
                // eslint-disable-next-line no-await-in-loop
                const stepAttachments = await prepareZaloTemplateAttachmentsSafely({
                  templateAttachments: stepTemplate.attachments,
                  templateId: step.templateId,
                });
                stepsWithMessage.push({
                  ...step,
                  message: stepTemplate.message,
                  attachments: stepAttachments,
                });
              }
            }
            await refreshUpstreamDataNodesBefore(node.id);
            if (groupSource === 'node' && String(sourceNodeId || '').trim()) {
              await refreshSourceNodeOutput(String(sourceNodeId || '').trim());
            }
            const refreshedGroupEntries = collectEntriesFromSource({
              sourceMode: groupSource,
              manualValue: manualGroupIds,
              sourceNodeId,
              sourceField,
            });
            const refreshedGroupIds = Array.from(
              new Set(refreshedGroupEntries.map((entry) => String(entry.value || '').trim()).filter(Boolean))
            );
            const refreshedGroupEntryMap = new Map(
              refreshedGroupEntries.map((entry) => [String(entry?.value || '').trim(), entry])
            );
            if (refreshedGroupIds.length === 0) {
              await campaignExecutionLogService.logExecutionNode({
                campaignId,
                runId,
                node,
                status: 'warning',
                executionData: {
                  message: 'Chưa có nhóm mới hợp lệ để gửi tin trong chế độ chạy liên tục',
                  items: [],
                  schema: [],
                  meta: { totalItems: 0, continuousMode: true },
                },
              });
            }
            // Gửi Zalo nhóm tuần tự để giữ đúng delay 20–50s và quota 100 tin/giờ theo tài khoản.
            const zaloGroupConcurrency = 1;
            if (this.CONTINUOUS_ZALO_GROUP_BATCH_SIZE > zaloGroupConcurrency) {
              console.warn(
                `[CampaignRun][ZaloGroup] run=${runId} CONTINUOUS_ZALO_GROUP_BATCH_SIZE=`
                + `${this.CONTINUOUS_ZALO_GROUP_BATCH_SIZE} bị ép xuống ${zaloGroupConcurrency} `
                + 'do policy giới hạn tin Zalo.'
              );
            }
            await runTasksWithConcurrency({
              items: refreshedGroupIds,
              concurrency: zaloGroupConcurrency,
              handler: async (groupId) => {
                const normalizedGroupId = String(groupId || '').trim();
                if (!normalizedGroupId) return;
                try {
                  const progress = await getRecipientProgress({
                    nodeId: node.id,
                    channel: 'zalo_group',
                    recipientKey: normalizedGroupId,
                  });
                  const nextStepIndex = Math.max(0, progress.lastCompletedStep || 0);
                  const entry = refreshedGroupEntryMap.get(normalizedGroupId) || null;
                  if (stepsWithMessage.length > 0) {
                    if (progress.isFullyCompleted || nextStepIndex >= stepsWithMessage.length) return;
                    const dueStatus = resolveNextDueAtStatus(progress.nextDueAt);
                    if (!dueStatus.isDueNow) {
                      registerNextContinuousWakeAt(dueStatus.nextDueAtMs);
                      return;
                    }
                    const step = stepsWithMessage[nextStepIndex];
                    const mappings = Array.isArray(step?.templateMappings) ? step.templateMappings : [];
                    const { variables } = deriveVariablesForText(step.message, {
                      mappings,
                      entry,
                      fallbackNodeId: sourceNodeId,
                      resolveFromMappings: resolveTemplateVariablesFromMappings,
                      logContext: { runId, nodeId: node.id, stepIndex: nextStepIndex },
                    });
                    const renderedMessage = neutralizeUnresolvedTemplateVariables(
                      renderTemplateText(step.message, variables).trim(),
                      { campaignId, nodeId: node.id }
                    );
                    if (!renderedMessage) return;
                    const dedupedZaloGroup = await trySyncLedgerFromExistingZaloMessage({
                      nodeId: node.id,
                      channel: 'zalo_group',
                      recipientKey: normalizedGroupId,
                      zaloStepOneBased: nextStepIndex + 1,
                      totalSteps: stepsWithMessage.length,
                      progress,
                      scheduleSteps: stepsWithMessage,
                      sendMode,
                    });
                    if (dedupedZaloGroup) return;
                    // PR-2 — cộng đủ số bước MỘT LẦN khi lần đầu thấy nhóm này, không cộng lại mỗi
                    // chu kỳ continuous đến hạn cho cùng nhóm đang ở bước đã biết.
                    if (progress.updatedAt === null) {
                      countFirstSight({ nodeId: node.id, channel: 'zalo_group', recipientKey: normalizedGroupId, n: stepsWithMessage.length });
                    }
                    const sendOutcome = await sendSingleGroup({
                      groupId: normalizedGroupId,
                      message: renderedMessage,
                      attachments: step.attachments,
                      stepMeta: {
                        templateId: step.templateId,
                        stepIndex: nextStepIndex + 1,
                        enableLinkTracking: step.enableLinkTracking !== false,
                      },
                      variables,
                      groupEntry: entry,
                      applyRandomDelay: shouldApplyRandomDelayInContinuous(),
                    });
                    if (shouldAdvanceZaloContinuousLedger(sendOutcome)) {
                      const completedAtIso = toHoChiMinhIso();
                      const firstSentAt = progress.firstSentAt || completedAtIso;
                      const nextDueAt = computeStepDueAt({
                        steps: stepsWithMessage,
                        completedStep: nextStepIndex + 1,
                        firstSentAt,
                        lastCompletedAt: completedAtIso,
                        sendMode,
                      });
                      await upsertRecipientProgress({
                        nodeId: node.id,
                        channel: 'zalo_group',
                        recipientKey: normalizedGroupId,
                        completedStep: nextStepIndex + 1,
                        totalSteps: stepsWithMessage.length,
                        firstSentAt,
                        lastCompletedAt: completedAtIso,
                        nextDueAt,
                        removeZaloFailureFromMeta: true,
                      });
                      registerNextContinuousWakeAt(nextDueAt ? Date.parse(nextDueAt) : null);
                    }
                    return;
                  }
                  // Không có templateSteps: mỗi nhóm chỉ gửi 1 lần (step duy nhất)
                  if (progress.isFullyCompleted || nextStepIndex >= 1) return;
                  const dueStatus = resolveNextDueAtStatus(progress.nextDueAt);
                  if (!dueStatus.isDueNow) {
                    registerNextContinuousWakeAt(dueStatus.nextDueAtMs);
                    return;
                  }
                  const message = String(config.zaloGroupMessage || '').trim();
                  if (!message) return;
                  const dedupedZaloGroupSingle = await trySyncLedgerFromExistingZaloMessage({
                    nodeId: node.id,
                    channel: 'zalo_group',
                    recipientKey: normalizedGroupId,
                    zaloStepOneBased: 1,
                    totalSteps: 1,
                    progress,
                    scheduleSteps: [{ message }],
                    sendMode: 'all',
                  });
                  if (dedupedZaloGroupSingle) return;
                  // PR-2 — xem chú thích ở nhánh multi-step phía trên.
                  if (progress.updatedAt === null) {
                    countFirstSight({ nodeId: node.id, channel: 'zalo_group', recipientKey: normalizedGroupId, n: 1 });
                  }
                  const sendOutcome = await sendSingleGroup({
                    groupId: normalizedGroupId,
                    message,
                    attachments: manualGroupAttachments,
                    groupEntry: entry,
                    applyRandomDelay: shouldApplyRandomDelayInContinuous(),
                  });
                  if (shouldAdvanceZaloContinuousLedger(sendOutcome)) {
                    const completedAtIso = toHoChiMinhIso();
                    await upsertRecipientProgress({
                      nodeId: node.id,
                      channel: 'zalo_group',
                      recipientKey: normalizedGroupId,
                      completedStep: 1,
                      totalSteps: 1,
                      firstSentAt: progress.firstSentAt || completedAtIso,
                      lastCompletedAt: completedAtIso,
                      nextDueAt: null,
                      removeZaloFailureFromMeta: true,
                    });
                  }
                } catch (groupError) {
                  // Lỗi của 1 nhóm không dừng toàn bộ run; chỉ propagate lệnh dừng do user / quota defer.
                  if (groupError?.code === 'RUN_STOPPED') throw groupError;
                  if (groupError?.code === 'RUN_YIELD_SLOT') throw groupError;
                  await this._stopRunIfPlanQuotaBlocked(groupError, { runId, campaignId });
                  console.error(
                    `[CampaignRun][ZaloGroup] run=${runId} groupId=${normalizedGroupId} step_error:`,
                    groupError.message
                  );
                }
              },
            });
            nodeOutputs[String(node.id)] = sendResults;
            lastOutputItems = sendResults;
            await campaignRunRepository.updateRunProgress(runId, { totalRecipients, successfulSends, failedSends, skippedSends });
            continue;
          }

          if (templateSteps.length > 0) {
            const sendMode = String(config.zaloGroupSendMode || 'all').trim();
            const stepsWithMessage = [];
            for (const step of templateSteps) {
              // eslint-disable-next-line no-await-in-loop
              const stepTemplate = await getZaloTemplateContent(step.templateId);
              // eslint-disable-next-line no-await-in-loop
              const stepAttachments = await prepareZaloTemplateAttachmentsSafely({
                templateAttachments: stepTemplate.attachments,
                templateId: step.templateId,
              });
              stepsWithMessage.push({
                ...step,
                message: stepTemplate.message,
                attachments: stepAttachments,
              });
            }
            /**
             * Gửi 1 template step cho toàn bộ nhóm, mỗi nhóm cách nhau 5-10 giây.
             *
             * Luồng hoạt động:
             * 1. Render nội dung theo mapping riêng từng nhóm.
             * 2. Gửi tuần tự từng nhóm để kiểm soát nhịp gửi trong cùng template.
             * 3. Chèn delay 5-10 giây giữa 2 lần gửi liên tiếp.
             *
             * @param {object} step dữ liệu template step đã resolve nội dung template
             * @param {number} stepIndex chỉ số step
             * @returns {Promise<void>}
             */
            const runZaloGroupTemplateStep = async (step, stepIndex) => {
              for (let groupIndex = 0; groupIndex < dedupedGroupIds.length; groupIndex += 1) {
                const groupId = dedupedGroupIds[groupIndex];
                const normalizedGroupId = String(groupId || '').trim();
                if (!normalizedGroupId) continue;
                // eslint-disable-next-line no-await-in-loop
                const progress = await getRecipientProgress({
                  nodeId: node.id,
                  channel: 'zalo_group',
                  recipientKey: normalizedGroupId,
                });
                // PR-2 — cộng total đúng MỘT LẦN cho toàn bộ số bước của nhóm này, ngay lúc lần
                // đầu thấy (chưa có dòng ledger). Trước đây cộng blanket TRƯỚC vòng lặp step nên
                // mỗi lượt gọi lại (resume) cộng lại từ đầu cho MỌI nhóm.
                if (progress.updatedAt === null) {
                  countFirstSight({ nodeId: node.id, channel: 'zalo_group', recipientKey: normalizedGroupId, n: stepsWithMessage.length });
                }
                if (!shouldProcessRecipientStep({
                  progress,
                  stepIndex,
                  totalSteps: stepsWithMessage.length,
                })) {
                  continue;
                }
                if (groupIndex > 0) {
                  // eslint-disable-next-line no-await-in-loop
                  await waitRandomZaloGroupTemplateDelay(`zalo_group_step_${stepIndex + 1}`);
                }
                const entry = groupEntryMap.get(normalizedGroupId) || null;
                const mappings = Array.isArray(step?.templateMappings) ? step.templateMappings : [];
                const { variables } = deriveVariablesForText(step.message, {
                  mappings,
                  entry,
                  fallbackNodeId: sourceNodeId,
                  resolveFromMappings: resolveTemplateVariablesFromMappings,
                  logContext: { runId, nodeId: node.id, stepIndex },
                });
                const renderedMessage = neutralizeUnresolvedTemplateVariables(
                  renderTemplateText(step.message, variables).trim(),
                  { campaignId, nodeId: node.id }
                );
                if (!renderedMessage) {
                  throw new Error(`Thiếu nội dung tin nhắn cho nhóm ${normalizedGroupId}`);
                }
                const dedupedZaloGroup = await trySyncLedgerFromExistingZaloMessage({
                  nodeId: node.id,
                  channel: 'zalo_group',
                  recipientKey: normalizedGroupId,
                  zaloStepOneBased: stepIndex + 1,
                  totalSteps: stepsWithMessage.length,
                  progress,
                  scheduleSteps: stepsWithMessage,
                  sendMode,
                });
                if (dedupedZaloGroup) continue;
                // eslint-disable-next-line no-await-in-loop
                const sendOutcome = await sendSingleGroup({
                  groupId: normalizedGroupId,
                  message: renderedMessage,
                  attachments: step.attachments,
                  stepMeta: {
                    templateId: step.templateId,
                    stepIndex: stepIndex + 1,
                    enableLinkTracking: step.enableLinkTracking !== false,
                  },
                  variables,
                  groupEntry: entry,
                  applyRandomDelay: false,
                });
                if (shouldAdvanceZaloOneShotLedger(sendOutcome)) {
                  // eslint-disable-next-line no-await-in-loop
                  await markRecipientStepCompleted({
                    nodeId: node.id,
                    channel: 'zalo_group',
                    recipientKey: normalizedGroupId,
                    completedStep: stepIndex + 1,
                    totalSteps: stepsWithMessage.length,
                    progress,
                    steps: stepsWithMessage,
                    sendMode,
                  });
                }
              }
            };

            // Tắt nhánh sleep theo run-level cho schedule mode ở non-continuous để tránh dời lịch nextDueAt.
            if (false && sendMode === 'schedule') {
              const scheduleStartAt = Date.now();
              let previousStepTargetAt = scheduleStartAt;
              for (let stepIndex = 0; stepIndex < stepsWithMessage.length; stepIndex += 1) {
                const step = stepsWithMessage[stepIndex];
                // eslint-disable-next-line no-await-in-loop
                previousStepTargetAt = await waitForScheduledStep({
                  scheduleStartAt,
                  previousStepTargetAt,
                  step,
                  channel: 'zalo_group',
                  recipientKey: 'all_groups',
                  stepIndex: stepIndex + 1,
                });
                // eslint-disable-next-line no-await-in-loop
                await runZaloGroupTemplateStep(step, stepIndex);
              }
            } else {
              for (let stepIndex = 0; stepIndex < stepsWithMessage.length; stepIndex += 1) {
                // eslint-disable-next-line no-await-in-loop
                await runZaloGroupTemplateStep(stepsWithMessage[stepIndex], stepIndex);
              }
            }
          } else {
            const message = String(config.zaloGroupMessage || '').trim();
            if (!message) {
              throw new Error('Thiếu nội dung tin nhắn nhóm');
            }
            for (const groupId of dedupedGroupIds) {
              const normalizedGroupId = String(groupId || '').trim();
              if (!normalizedGroupId) continue;
              // eslint-disable-next-line no-await-in-loop
              const progress = await getRecipientProgress({
                nodeId: node.id,
                channel: 'zalo_group',
                recipientKey: normalizedGroupId,
              });
              // PR-2 — xem chú thích ở nhánh multi-step phía trên.
              if (progress.updatedAt === null) {
                countFirstSight({ nodeId: node.id, channel: 'zalo_group', recipientKey: normalizedGroupId, n: 1 });
              }
              if (!shouldProcessRecipientStep({
                progress,
                stepIndex: 0,
                totalSteps: 1,
              })) {
                continue;
              }
              const entry = groupEntryMap.get(normalizedGroupId) || null;
              // eslint-disable-next-line no-await-in-loop
              const sendOutcome = await sendSingleGroup({
                groupId: normalizedGroupId,
                message,
                attachments: manualGroupAttachments,
                groupEntry: entry,
              });
              if (shouldAdvanceZaloOneShotLedger(sendOutcome)) {
                // eslint-disable-next-line no-await-in-loop
                await markRecipientStepCompleted({
                  nodeId: node.id,
                  channel: 'zalo_group',
                  recipientKey: normalizedGroupId,
                  completedStep: 1,
                  totalSteps: 1,
                  progress,
                  steps: [{ message }],
                  sendMode: 'all',
                });
              }
            }
          }

          nodeOutputs[String(node.id)] = sendResults;
          lastOutputItems = sendResults;

          if (dedupedGroupIds.length === 0) {
            await campaignExecutionLogService.logExecutionNode({
              campaignId,
              runId,
              node,
              status: 'warning',
              executionData: {
                message: 'Không có group id hợp lệ để gửi tin nhắn nhóm',
                items: [],
                schema: [],
                meta: { totalItems: 0 },
              },
            });
          }

          await campaignRunRepository.updateRunProgress(runId, { totalRecipients, successfulSends, failedSends, skippedSends });
          continue;
        }

        // PR-3 (tách tầng kênh gửi) — node kênh 'adapter' (Telegram/WhatsApp từ PR-6+, mock ở
        // test) đi qua runner chung (campaignChannelRunner.service.js) thay vì viết riêng từng
        // khối như 4 kênh legacy ở trên. Đặt TRƯỚC cầu dao PR-1 ngay dưới đây: cầu dao chỉ chặn
        // subtype "có ý gửi" mà registry KHÔNG biết — subtype adapter ĐÃ được registry biết
        // (getAdapterDescriptorBySubtype trả về descriptor khác null) nên phải xử lý ở đây trước,
        // không được rơi xuống cầu dao rồi bị báo UNSUPPORTED_SEND_NODE oan.
        const adapterDescriptor = campaignChannelRegistry.getAdapterDescriptorBySubtype(nodeSubtype);
        if (adapterDescriptor) {
          let adapterResult;
          try {
            // PR-H2 — chủ gỡ giao giữa chừng thì tối đa 5 phút sau lượt chạy dừng (kiểm lại cả lúc bắt đầu mỗi chu kỳ).
            await channelAccessGuard.ensureFresh();
            adapterResult = await campaignChannelRunner.runAdapterSendNode({
              descriptor: adapterDescriptor,
              runId,
              campaignId,
              userId,
              workspaceOwnerId: campaign.workspace_owner_id || campaign.id_user,
              node,
              config: node.config || {},
              nodeOutputs,
              lastOutputItems,
              crossRunDedupeHours: this.CAMPAIGN_CROSS_RUN_DEDUPE_HOURS,
              // P7 — run continuous: hết người nhận ở một chu kỳ là bình thường (chờ hội thoại mới), không failed.
              allowEmptyRecipients: isContinuousMode,
              getRecipientProgress,
              markRecipientStepCompleted,
              upsertRecipientProgress,
              toHoChiMinhIso,
              ensureRunStillRunning: () => this.ensureRunStillRunning(runId),
              logExecutionNode: campaignExecutionLogService.logExecutionNode,
              quotaGate: this.channelQuotaGate,
              accessibleChannelRefs: channelAccessGuard.getScope(),
            });
          } catch (adapterError) {
            // F1 (review vòng 1 PR-3) — runner ném lỗi (quiet_hours/rate_limit/auth/not_configured/
            // CHANNEL_QUOTA_NOT_WIRED/RUN_STOPPED) vẫn phải cộng số đã tích luỹ trước khi dừng, kẻo
            // run failed hiển thị 0 gửi dù đã gửi thật và vỡ bất biến ok+failed+skipped ≤ total ở
            // lần resume sau. `partialResult` do runner tự gắn (giữ nguyên code/instanceof lỗi gốc).
            if (adapterError?.partialResult) {
              const pr = adapterError.partialResult;
              totalRecipients += pr.total;
              successfulSends += pr.success;
              failedSends += pr.failed;
              skippedSends += pr.skipped;
              await campaignRunRepository.updateRunProgress(runId, { totalRecipients, successfulSends, failedSends, skippedSends });
            }

            // PR-5 — quiet_hours/rate_limit của kênh adapter defer (run vẫn 'running', scheduler
            // đánh thức) thay vì run failed. Ledger KHÔNG đổi: người dính lỗi này ở PR-3 đã ở trạng
            // thái CHƯA XONG (không markRecipientStepCompleted), resume sẽ gửi lại đúng bước. Dùng
            // reason 'channel_quiet_hours'/'channel_rate_limit' — TUYỆT ĐỐI không dùng 'quiet_hours'
            // trần: persistRunDeferYieldSlot so sánh đúng chuỗi đó để chèn câu giải thích khung giờ
            // yên lặng CỦA ZALO vào log (_explainZaloQuietHoursPolicyForLog), sai ngữ cảnh ở đây.
            if (adapterError?.code === 'CHANNEL_QUIET_HOURS' || adapterError?.code === 'CHANNEL_RATE_LIMIT') {
              const waitMs = Number.parseInt(adapterError?.waitMs, 10);
              if (Number.isFinite(waitMs) && waitMs >= 0) {
                const reason = adapterError.code === 'CHANNEL_QUIET_HOURS'
                  ? 'channel_quiet_hours'
                  : 'channel_rate_limit';
                await this.persistRunDeferYieldSlot({
                  runId,
                  campaignId,
                  waitMs,
                  reason,
                  untilKey: 'channelDeferredUntil',
                  reasonKey: 'channelDeferredReason',
                  atKey: 'channelDeferredAt',
                  label: `Kênh ${adapterDescriptor.key}`,
                  extra: { channelDeferredChannel: adapterDescriptor.key },
                });
                // persistRunDeferYieldSlot tự ném RUN_YIELD_SLOT — không rơi xuống throw bên dưới.
              }
            }

            // P4 (PLAN_TG_WA_DAY_DU) — chạm trần gửi/NGÀY do người dùng tự đặt cho tài khoản Telegram/WhatsApp: hoãn CẢ NODE tới
            // 00:00 giờ VN hôm sau, y như Zalo (`enforceZaloOutboundPolicyBeforeSend`). Dùng persistQuotaDeferYieldSlot với reason
            // mang tiền tố `plan_quota_account_daily` để chủ nhận đúng email "chiến dịch tạm dừng vì giới hạn bạn tự đặt"
            // (notifyCampaignQuotaPaused bỏ qua reason không bắt đầu bằng plan_quota) và scheduler đánh thức theo quotaDeferredUntil.
            if (adapterError?.code === 'CHANNEL_DAILY_LIMIT') {
              const dailyWaitMs = Number.parseInt(adapterError?.waitMs, 10);
              if (Number.isFinite(dailyWaitMs) && dailyWaitMs >= 0) {
                await this.persistQuotaDeferYieldSlot({
                  runId,
                  campaignId,
                  waitMs: dailyWaitMs,
                  reason: `plan_quota_account_daily_${adapterDescriptor.key}`,
                });
                // tự ném RUN_YIELD_SLOT.
              }
            }

            // PLAN_SEND_LIMIT_EXCEEDED — đúng khuôn assertSendQuotaOrYield (R:1460-1493): có
            // resetAt thì defer bằng quotaDeferredUntil (dùng LẠI như Zalo, không phải khoá riêng
            // cho kênh); không có resetAt (gói hết hạn) thì dừng cứng — tái dùng
            // _stopRunIfPlanQuotaBlocked (helper CÓ SẴN, đang dùng cho nhánh Zalo/email) thay vì
            // chép lại logic.
            if (adapterError?.code === 'PLAN_SEND_LIMIT_EXCEEDED') {
              if (adapterError.resetAt) {
                await this.persistQuotaDeferYieldSlot({
                  runId,
                  campaignId,
                  waitMs: Math.max(0, new Date(adapterError.resetAt).getTime() - Date.now()),
                  // P10 — hậu tố kênh: email "tạm dừng vì hết hạn mức" nói đúng Telegram/WhatsApp (channelLabelFromQuotaReason),
                  // trước đây `plan_quota_monthly` trần → nhãn chung "gửi". Tiền tố `plan_quota` giữ nguyên (isPlanQuotaReason).
                  reason: `plan_quota_${adapterError.limitType || 'unknown'}_${adapterDescriptor.key}`,
                });
                // tự ném RUN_YIELD_SLOT.
              } else {
                await this._stopRunIfPlanQuotaBlocked(adapterError, { runId, campaignId });
                // tự ném RUN_STOPPED khi resetAt rỗng; no-op (rơi xuống throw dưới) nếu không phải
                // PLAN_SEND_LIMIT_EXCEEDED — không xảy ra ở đây vì đã kiểm code ở trên.
              }
            }

            // P2 — MẤT PHIÊN tài khoản gửi (category 'auth': Telegram AUTH_KEY_UNREGISTERED/SESSION_REVOKED…, WhatsApp
            // đăng xuất/mất kết nối): trước đây ném thẳng CHANNEL_AUTH -> run failed, chiến dịch VẪN 'active' nên
            // lịch chạy lại và lại lỗi. Đúng khuôn Zalo (ALL_ZALO_POOL_ACCOUNTS_UNAVAILABLE / ACCOUNT_UNAVAILABLE):
            // tạm dừng chiến dịch + câu tiếng Việt nêu kênh; catch tổng bên dưới đóng sổ run + email chủ qua
            // _failRunAndNotify -> notifyCampaignRunFailed (đường "run hỏng" sẵn có). Lịch (campaignSchedule) tự tắt
            // sau 3 lỗi liên tiếp — giữ nguyên. Chỉ 'auth'; 'not_configured' (hạ tầng chưa bật) vẫn là run failed.
            if (adapterError?.code === 'CHANNEL_AUTH') {
              const channelLabel = campaignChannelRegistry.getAdapterChannelLabel(adapterDescriptor.key);
              await campaignCrudRepository.pauseCampaignIfActive(campaignId);
              const pauseNote = new Error(
                `Tài khoản ${channelLabel} đã mất phiên đăng nhập hoặc mất kết nối. `
                + 'Chiến dịch đã được tạm dừng, vui lòng đăng nhập lại tài khoản rồi kích hoạt lại chiến dịch.'
                // Lỗi gốc của nhà cung cấp giữ lại cho người vận hành đọc campaign_runs.error_message (email chủ
                // dùng câu thân thiện từ campaignRunFailureLabel, không đưa nguyên chuỗi này).
                + ` (Chi tiết kỹ thuật: ${String(adapterError?.message || 'không rõ')})`
              );
              pauseNote.code = 'CAMPAIGN_PAUSED_BY_CHANNEL_ACCOUNT_UNAVAILABLE';
              throw pauseNote;
            }

            // PR-H2 — tài khoản gửi bị gỡ giao trong khoảng giữa hai lần kiểm lại (`resolveAccount` chặn bằng phạm vi cũ): đóng sổ
            // 'failed' với lý do rõ, giống nhánh kiểm đầu chu kỳ (`channelAccessGuard.enforce`), KHÔNG gửi tin.
            if (adapterError?.code === 'CHANNEL_ACCOUNT_NOT_ASSIGNED') {
              await this._failRunAndNotify(runId, campaignId, adapterError.message, 'channel_account_not_assigned');
              const stopError = new Error(adapterError.message);
              stopError.code = 'RUN_STOPPED';
              stopError.channelAccessBlocked = true;
              throw stopError;
            }

            // Mã khác (not_configured/RUN_STOPPED/RUN_YIELD_SLOT/…) → ném tiếp như cũ, run failed.
            throw adapterError;
          }

          totalRecipients += adapterResult.total;
          successfulSends += adapterResult.success;
          failedSends += adapterResult.failed;
          skippedSends += adapterResult.skipped;
          nodeOutputs[String(node.id)] = adapterResult.outputItems;
          lastOutputItems = adapterResult.outputItems;

          // P7 — có người đang CHỜ bước kế (độ trễ giữa các bước): continuous đánh thức chu kỳ đúng mốc sớm nhất
          // (thay vì đợi hết chu kỳ quét 2-5 phút). One-shot không cần gì thêm: ledger đã có `nextDueAt` nên cuối lượt
          // `syncPendingEmailRetryFromLedger` giữ run 'running' + `nonContinuousDeferredUntil` (đúng cơ chế Zalo/email),
          // scheduler resume khi tới hạn.
          registerNextContinuousWakeAt(adapterResult.nextDueAtMs);

          // P7 — chu kỳ replay không có gì mới (0 người mới/0 gửi) thì KHÔNG ghi log node: continuous quét mỗi
          // 2-5 phút, ghi mỗi chu kỳ sẽ phình bảng log vô ích.
          const isIdleReplayCycle = isReplayCycle
            && adapterResult.total === 0
            && adapterResult.success === 0
            && adapterResult.failed === 0
            && adapterResult.skipped === 0;
          if (!isIdleReplayCycle) {
            await campaignExecutionLogService.logExecutionNode({
              campaignId,
              runId,
              node,
              status: 'success',
              executionData: {
                message: `Đã gửi ${adapterResult.success}/${adapterResult.total}, thất bại `
                  + `${adapterResult.failed}, bỏ qua ${adapterResult.skipped}`,
                items: adapterResult.outputItems,
                schema: [],
                meta: { channel: adapterDescriptor.key },
              },
            });
          }

          await campaignRunRepository.updateRunProgress(runId, { totalRecipients, successfulSends, failedSends, skippedSends });
          continue;
        }

            // PR-1 (tách tầng kênh gửi) — cầu dao: subtype "có ý gửi" (biết trong registry hoặc bắt
            // đầu bằng send_) mà không khớp bất kỳ nhánh nào ở trên (registry không biết) KHÔNG được
            // rơi xuống log "success" mặc định — ghi log node failed rồi throw để catch bên dưới
            // đánh dấu run failed. Node không-phải-gửi (wait_time, condition, subtype cụt…) vẫn dùng
            // nhánh default cũ (log success, bỏ qua) — không đổi hành vi 7 node chết sẵn có.
            if (
              campaignChannelRegistry.isSendIntentSubtype(nodeSubtype)
              && !campaignChannelRegistry.isKnownSendSubtype(nodeSubtype)
            ) {
              const unsupportedMessage = `Loại node gửi "${nodeSubtype}" chưa được hỗ trợ (node ${node.id})`;
              await campaignExecutionLogService.logExecutionNode({
                campaignId,
                runId,
                node,
                status: 'failed',
                errorMessage: unsupportedMessage,
                executionData: {
                  message: unsupportedMessage,
                  items: [],
                  schema: [],
                  meta: { code: 'UNSUPPORTED_SEND_NODE', nodeSubtype },
                },
              });
              const unsupportedError = new Error(unsupportedMessage);
              unsupportedError.code = 'UNSUPPORTED_SEND_NODE';
              throw unsupportedError;
            }

            await campaignExecutionLogService.logExecutionNode({
              campaignId,
              runId,
              node,
              status: 'success',
              executionData: {
                message: 'Node chưa có logic chạy riêng, bỏ qua',
                items: [],
                schema: [],
                meta: { skipped: true },
              },
            });
          } catch (nodeError) {
            const isTimeout = isNetworkTimeoutError(nodeError);
            if (!(isContinuousMode && isTimeout)) {
              throw nodeError;
            }

            const retryMeta = nodeError?.zaloRetry || {};
            const maxAttempts = Number.isFinite(retryMeta?.maxAttempts)
              ? retryMeta.maxAttempts
              : 4;
            const operationName = String(retryMeta?.operationName || 'zalo_operation').trim();
            const pauseMessage = `Node ${nodeSubtype || node.id} timeout sau ${maxAttempts} lần thử, `
              + 'hệ thống tạm dừng và chờ đến chu kỳ quét mới để chạy lại';
            await campaignExecutionLogService.logExecutionNode({
              campaignId,
              runId,
              node,
              status: 'warning',
              errorMessage: nodeError?.message || 'Lỗi timeout khi gọi Zalo API',
              executionData: {
                message: pauseMessage,
                error: nodeError?.message || 'Lỗi timeout khi gọi Zalo API',
                items: [],
                schema: [],
                meta: {
                  totalItems: 0,
                  timeoutRetryFailed: true,
                  maxAttempts,
                  operationName,
                  continuousMode: true,
                },
              },
            });
            console.warn(
              `[CampaignRun][Continuous][Timeout] run=${runId} node=${nodeSubtype || node.id} `
              + `op=${operationName} retry=${maxAttempts} -> pause_until_next_cycle`
            );
            shouldPauseUntilNextContinuousCycle = true;
            break;
          }
        }
        // Giải phóng worker slot trước khi sleep để campaign khác có thể xử lý.
        // Sleeping campaigns không chiếm slot → hỗ trợ 50-100 campaigns chạy đồng thời.
        if (isContinuousMode && hasContinuousWorker) this._releaseContinuousWorker(runKey);

        if (!isContinuousMode) break;
        if (shouldPauseUntilNextContinuousCycle) {
          console.log(
            isEmailRateLimitCooldownActive
              ? `[CampaignRun][Continuous] run=${runId} pause_until_next_cycle reason=email_sender_cooldown wake_at=${emailRateLimitPausedUntilMs}`
              : `[CampaignRun][Continuous] run=${runId} pause_until_next_cycle reason=timeout_retry_exhausted`
          );
        }
        continuousCycleIndex += 1;
        const randomContinuousPollIntervalMs = this.getRandomContinuousPollIntervalMs();
        const effectiveContinuousPollIntervalMs = Number.isFinite(configuredContinuousPollIntervalMs)
          ? configuredContinuousPollIntervalMs
          : randomContinuousPollIntervalMs;
        const pollStrategy = Number.isFinite(configuredContinuousPollIntervalMs)
          ? 'fixed_user_config'
          : 'random_120_300_step_5';
        const wakeByDueMs = Number.isFinite(nextContinuousWakeAtMs)
          ? Math.max(0, nextContinuousWakeAtMs - Date.now())
          : effectiveContinuousPollIntervalMs;
        const baseSleepMs = Math.max(1000, Math.min(effectiveContinuousPollIntervalMs, wakeByDueMs));
        // Jitter ±30% để phân tán wake-up time, tránh thundering herd khi nhiều
        // campaigns có cùng poll interval thức dậy đồng thời.
        const jitterMs = Math.floor((Math.random() * 2 - 1) * 0.3 * baseSleepMs);
        const nextSleepMs = Math.max(1000, baseSleepMs + jitterMs);
        console.log(
          `[CampaignRun][Continuous] run=${runId} cycle=${continuousCycleIndex} sleep_ms=${nextSleepMs} `
          + `(base=${baseSleepMs} jitter=${jitterMs > 0 ? '+' : ''}${jitterMs}) `
          + `poll_ms=${effectiveContinuousPollIntervalMs} poll_strategy=${pollStrategy} `
          + `wake_at=${nextContinuousWakeAtMs || 'poll_interval'} `
          + `workers=${this.MAX_CONTINUOUS_WORKERS - this.continuousAvailableWorkers}/${this.MAX_CONTINUOUS_WORKERS}`
        );
        await sleepWithRunCheck(nextSleepMs);
      }

      await syncPendingEmailRetryFromLedger();

      // Chỉ park run-level ở lượt one-shot đã chạy trọn vẹn và mọi recipient còn lại
      // đều có nextDueAt hợp lệ ở tương lai. Ghi cùng UPDATE finalize để không có cửa sổ
      // scheduler nhìn thấy run `running` nhưng chưa có marker.
      const nonContinuousDeferPatch = (
        hasPendingRecipientDue
        && !isContinuousMode
        && allPendingRecipientsWaitUntilFuture
        && pendingRecipientNextDueAt
      )
        ? {
          nonContinuousDeferredUntil: pendingRecipientNextDueAt,
          nonContinuousDeferredReason: 'all_recipients_waiting_next_due',
          nonContinuousDeferredAt: new Date().toISOString(),
        }
        : null;
      const finalizedRun = await campaignRunRepository.finalizeRun(
        runId,
        hasPendingRecipientDue && !isContinuousMode,
        { totalRecipients, successfulSends, failedSends, skippedSends },
        nonContinuousDeferPatch
      );

      await campaignCrudRepository.updateCampaignLastRunStats(campaignId);

      // Chuông "chiến dịch chạy xong" (PLAN_TICKET_GOP_Y_VA_CHUONG_THONG_BAO PR-1): CHỈ khi UPDATE vừa ghi 'completed' thật
      // (finalizeRun trả null khi lượt đã bị dừng/huỷ, trả 'running' khi còn người nhận chờ thử lại) và không phải chạy liên tục.
      // Fire-and-forget: thông báo hỏng không được làm hỏng lượt chạy.
      if (shouldNotifyRunCompleted({
        finalized: finalizedRun,
        isContinuousMode,
        totalRecipients,
        successfulSends,
        failedSends,
        skippedSends,
      })) {
        notifyCampaignRunCompleted({
          runId,
          campaignId,
          campaignName: campaign?.campaign_name,
          ownerId: campaign?.workspace_owner_id || campaign?.id_user,
          triggeredBy: resolveRunTriggerUserId({
            metadataTriggeredBy: runRow?.run_metadata?.triggeredBy,
            triggeredBy: runRow?.triggered_by,
            scheduleCreatedBy: runRow?.schedule_created_by,
          }),
          totalRecipients,
          successfulSends,
          failedSends,
          skippedSends,
        }).catch((err) => {
          console.warn(
            `[CampaignRunCompletedNotify] thông báo lỗi run=${runId} campaign=${campaignId}:`,
            err?.message || err
          );
        });
      }

      if (hasPendingRecipientDue && !isContinuousMode) {
        const ledgerRetryHint = pendingRecipientWithRetryMetaInLedger !== null
          ? ` Trong số đó (theo ledger) ${pendingRecipientWithRetryMetaInLedger} bản ghi còn meta.retryCount (thường là chờ gửi lại sau rate-limit SMTP).`
          : '';
        console.log(
          `[Campaign ${campaignId}] Run ${runId} giữ trạng thái running: `
          + `${pendingRecipientDueCount} recipient chưa hoàn tất và có nextDueAt trong tương lai`
          + ' (gồm lịch bước/template kế, lịch schedule hoặc hẹn gửi lại theo chính sách retry — không bắt buộc phải có meta.retryCount).'
          + ledgerRetryHint
        );
      } else {
        console.log(`[Campaign ${campaignId}] Hoàn thành: ${successfulSends} thành công, ${skippedSends} bỏ qua, ${failedSends} thất bại`);
      }
    } catch (error) {
      if (error?.code === 'CAMPAIGN_PAUSED_BY_ZALO_POOL_UNAVAILABLE') {
        // PR-3 — trước đây ghi 'completed' (completeRunWithError): lượt chạy CHƯA XONG bị đánh
        // dấu như đã xong, chủ chiến dịch không biết pool Zalo đã rớt hết. Phải đánh 'failed' +
        // báo, giống mọi nhánh dừng-vì-lỗi khác.
        const poolMessage = String(error?.message || 'Chiến dịch đã tạm dừng do toàn bộ tài khoản Zalo không sẵn sàng');
        await this._failRunAndNotify(runId, campaignId, poolMessage, 'zalo_pool_unavailable');
        console.warn(`[Campaign ${campaignId}] ${poolMessage}`);
        return;
      }
      if (error?.code === 'CAMPAIGN_PAUSED_BY_ZALO_SILENT_DROP') {
        // Tự dừng vì Zalo nuốt tin quá nhiều (msgId = 0) — chiến dịch đã tạm dừng ở
        // enforceZaloSilentDropGuard; đóng sổ run 'failed' + báo chủ (cùng khuôn nhánh pool Zalo).
        const silentDropMessage = String(
          error?.message || 'Chiến dịch đã tạm dừng do Zalo không xác nhận phát tin với nhiều người nhận'
        );
        await this._failRunAndNotify(runId, campaignId, silentDropMessage, 'zalo_silent_drop');
        console.warn(`[Campaign ${campaignId}] ${silentDropMessage}`);
        await persistRunCountersOnEarlyExit();
        return;
      }
      if (error?.code === 'CAMPAIGN_PAUSED_BY_CHANNEL_ACCOUNT_UNAVAILABLE') {
        // P2 — kênh adapter (Telegram/WhatsApp) mất phiên: chiến dịch đã tạm dừng ở nhánh adapter phía trên; đóng
        // sổ run 'failed' + email chủ (cùng khuôn nhánh pool Zalo ngay trên).
        const channelMessage = String(error?.message || 'Chiến dịch đã tạm dừng do tài khoản gửi mất phiên đăng nhập');
        await this._failRunAndNotify(runId, campaignId, channelMessage, 'channel_account_unavailable');
        console.warn(`[Campaign ${campaignId}] ${channelMessage}`);
        return;
      }
      if (error?.code === 'RUN_STOPPED') {
        console.log(error?.quotaBlocked
          ? `[Campaign ${campaignId}] Run ${runId} dừng do hết hạn mức gói: ${error.message}`
          : error?.danglingReference
            ? `[Campaign ${campaignId}] Run ${runId} dừng vì khối đang trỏ tới khối nguồn không còn tồn tại: ${error.message}`
          : (error?.zaloAccessBlocked || error?.channelAccessBlocked)
            ? `[Campaign ${campaignId}] Run ${runId} dừng vì tài khoản ${error.channelAccessBlocked ? 'Telegram/WhatsApp' : 'Zalo'} chưa được giao: ${error.message}`
            : `[Campaign ${campaignId}] Lượt chạy ${runId} đã được dừng bởi người dùng`);
        await persistRunCountersOnEarlyExit();
        return;
      }
      if (error?.code === 'RUN_YIELD_SLOT') {
        console.log(
          `[Campaign ${campaignId}] Run ${runId} nhả slot chờ resume: `
          + String(error?.message || 'RUN_YIELD_SLOT')
        );
        await persistRunCountersOnEarlyExit();
        return;
      }
      if (isNetworkTimeoutError(error)) {
        if (totalRecipients > 0) {
          console.warn(
            `[Campaign ${campaignId}] Run ${runId} gặp lỗi mạng tạm thời, `
            + `giữ 'running' để scheduler resume: ${String(error?.message || 'network timeout')}`
          );
          return;
        }
        console.warn(
          `[Campaign ${campaignId}] Run ${runId} gặp lỗi mạng khi chưa giải ra người nhận (totalRecipients=0), `
          + `đánh failed: ${String(error?.message || 'network timeout')}`
        );
        await this._failRunAndNotify(
          runId,
          campaignId,
          `Lỗi kết nối mạng trong lúc khởi tạo danh sách người nhận: ${String(error?.message || 'network timeout')}`,
          'network_init'
        );
        return;
      }
      console.error(`[Campaign ${campaignId}] Lỗi thực thi:`, error);
      await this._failRunAndNotify(runId, campaignId, error.message, 'catch_all');
    } finally {
      // Giải phóng worker slot nếu run kết thúc đột ngột trong lúc đang xử lý.
      // _releaseContinuousWorker là idempotent – an toàn khi chưa giữ slot.
      this._releaseContinuousWorker(runKey);
      // Xóa khỏi cả hai tracking set.
      this.continuousRunIds.delete(runKey);
      this.activeRunIds.delete(runKey);
      // Mở slot one-shot → khởi động run tiếp theo trong hàng đợi (nếu có).
      this._startNextFromQueue();
    }
  }
}

export default new CampaignRunService();
