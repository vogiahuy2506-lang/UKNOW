import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  HiChevronDown,
  HiOutlineCheckCircle,
  HiOutlineClock,
  HiOutlineExclamationCircle,
  HiOutlineInformationCircle,
  HiOutlinePlay,
  HiOutlineRefresh,
  HiOutlineServer,
} from 'react-icons/hi';
import toast from 'react-hot-toast';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import PageHeader from '../../components/common/PageHeader';
import MessagingWorkspaceTabs from '../../features/campaigns/components/MessagingWorkspaceTabs';
import useIsMobile from '../../hooks/useIsMobile';
import api from '../../services/api';
import userDeliveryMonitorApiService from '../../features/campaign/services/userDeliveryMonitorApi.service';
import { useI18n } from '../../i18n';
import { getCampaignTypeMeta } from '../../utils/campaignTypeDisplay';
import {
  HOURLY_CHART_CHANNELS,
  buildHourlySlots,
  formatVnDayMonthTime,
  formatVnResumeTime,
  formatVnTime,
  getWaitReasonI18nKey,
} from '../../features/campaigns/utils/deliveryMonitor.helpers';
import { formatDeliveryFailureReason } from '../../features/campaigns/utils/deliveryFailureReason.helpers';
import {
  buildEstimateView,
  describeEstimateDuration,
  formatEstimateDateTime,
} from '../../features/campaigns/utils/campaignEstimate.helpers';

// PLAN_SO_LIEU_DUNG_GON_KHOP_2026-09-30, PR-4b — trang trả lời MỘT câu: hôm nay gửi tới đâu rồi, có gì đang kẹt.
// Số theo khoảng thời gian dài thuộc trang Báo cáo; ở đây không có bộ chọn 7/30/90 ngày.

const fmt = (value) => Number(value || 0).toLocaleString('vi-VN');

// Tự làm mới mỗi phút và CHỈ khi tab đang hiển thị (mỗi lượt đọc tin của chủ lớn tốn hàng trăm ms).
const REFRESH_INTERVAL_MS = 60_000;
const isTabHidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

// Ước tính thời gian còn lại: mỗi lượt gọi tối đa 1 lần / 5 phút (backend cũng đệm 5 phút), dù trang tự làm mới mỗi phút.
const RUN_ESTIMATE_MIN_INTERVAL_MS = 5 * 60 * 1000;
// Mã cảnh báo cho biết con số có thể thấp hơn thực tế (không mô hình được) → hiện dấu "có thể lâu hơn".
const MAY_BE_LONGER_CODES = ['zalo_phone_lookup_unmodeled', 'email_provider_rate_limited'];

const channelColor = {
  email: '#f97316',
  zalo_personal: '#2563eb',
  zalo_group: '#10b981',
  zalo_friend_request: '#8b5cf6',
  telegram: '#0ea5e9',
  whatsapp: '#22c55e',
};

const KNOWN_RUN_STATUSES = ['running', 'completed', 'stopped', 'failed'];

// Đang chờ KHÔNG đỏ / vàng: chờ hạn mức, giờ yên lặng, SMTP nhả... là vận hành bình thường, không phải sự cố.
const runStatusBadgeClass = (run) => {
  if (run.waitingUntil) return 'badge-gray';
  const status = String(run.status || '').toLowerCase();
  if (status === 'failed') return 'badge-error';
  if (status === 'running') return 'badge-info';
  if (status === 'completed') return 'badge-success';
  return 'badge-gray';
};

const toneMap = {
  green: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400',
  red: 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400',
  neutral: 'bg-gray-100 dark:bg-dk-raised text-gray-600 dark:text-dk-text',
};

const SummaryCard = ({ testId, icon: Icon, label, value, tone = 'green', children }) => (
  <div className="card p-5" data-testid={testId}>
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold uppercase tracking-wider text-[#6B645C] dark:text-dk-text2">{label}</p>
        <p className="font-editorial mt-1.5 text-3xl font-semibold tabular-nums text-[#2C2825] dark:text-dk-text">{value}</p>
        <div className="mt-1.5 space-y-1 text-xs text-[#6B645C] dark:text-dk-text2">{children}</div>
      </div>
      <div className={`rounded-2xl p-3 ${toneMap[tone] || toneMap.green}`}>
        <Icon className="h-5 w-5" />
      </div>
    </div>
  </div>
);

const HourlyTooltip = ({ active, payload, label, t }) => {
  if (!active || !payload?.length) return null;
  const rows = payload.filter((item) => Number(item.value) > 0);
  return (
    <div className="rounded-xl border border-gray-200 dark:border-dk-border bg-white dark:bg-dk-surface p-3 text-sm shadow-lg text-slate-800 dark:text-dk-text">
      <p className="mb-1 font-semibold text-gray-700 dark:text-dk-text">{label}</p>
      {rows.length === 0 ? (
        <p className="text-gray-400 dark:text-dk-muted">{t('userDeliveryMonitor.hourlyNone')}</p>
      ) : rows.map((item) => (
        <p key={item.dataKey} style={{ color: item.color }}>
          {t(`userDeliveryMonitor.channel.${item.dataKey}`)}: <strong>{fmt(item.value)}</strong>
        </p>
      ))}
    </div>
  );
};

const severityClass = {
  critical: 'border-red-100 dark:border-red-900/40 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300',
  warning: 'border-amber-100 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300',
};

const getSignalAction = (signal) => {
  const code = String(signal?.code || '').toLowerCase();
  if (code.includes('zalo')) {
    return { label: 'Mở Quản lý kênh Zalo', to: '/app/settings/channels#zalo' };
  }
  if (code.includes('email') || code.includes('smtp') || code.includes('gmail')) {
    return { label: 'Mở Quản lý kênh Email', to: '/app/settings/channels#email' };
  }
  if (code.includes('whatsapp')) {
    return { label: 'Mở Quản lý kênh WhatsApp', to: '/app/settings/channels#whatsapp' };
  }
  if (code.includes('telegram')) {
    return { label: 'Mở Quản lý kênh Telegram', to: '/app/settings/channels#telegram' };
  }
  return { label: 'Mở Quản lý kênh gửi', to: '/app/settings/channels' };
};

const SignalsBanner = ({ signals, t }) => {
  if (!signals?.length) return null;
  return (
    <div className="space-y-2">
      {signals.map((signal, index) => {
        const action = getSignalAction(signal);
        return (
          <div
            key={`${signal.code}-${signal.accountId ?? index}`}
            className={`flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-xl border px-4 py-3 text-sm ${severityClass[signal.level] || severityClass.warning}`}
          >
            <div className="min-w-0">
              <p className="font-semibold">{t(`userDeliveryMonitor.signal.${signal.code}`)}</p>
              {signal.accountName && (
                <p className="mt-0.5 text-xs opacity-80">{t('userDeliveryMonitor.signalAccount', { name: signal.accountName })}</p>
              )}
              {signal.silentDrops != null && signal.attempts != null && (
                <p className="mt-0.5 text-xs opacity-80">{t('userDeliveryMonitor.signalSilentDropDetail', { drops: fmt(signal.silentDrops), attempts: fmt(signal.attempts) })}</p>
              )}
              {signal.value !== null && signal.value !== undefined && (
                <p className="mt-0.5 text-xs opacity-80">{t('userDeliveryMonitor.signalRate', { value: fmt(signal.value) })}</p>
              )}
            </div>
            <a
              href={action.to}
              className="inline-flex shrink-0 items-center justify-center rounded-full border border-current/25 bg-white/80 dark:bg-dk-surface/80 px-3 py-1.5 text-xs font-semibold hover:bg-white dark:hover:bg-dk-raised transition-colors w-fit"
            >
              {action.label} →
            </a>
          </div>
        );
      })}
    </div>
  );
};

const formatAuditExplanation = (audit, t) => {
  if (!audit) return null;
  const parts = [];
  if (audit.skippedNoRecipient > 0) {
    parts.push(t('userDeliveryMonitor.failures.auditSkippedNoRecipient', { count: audit.skippedNoRecipient }));
  }
  if (audit.skippedAlreadySent > 0) {
    parts.push(t('userDeliveryMonitor.failures.auditSkippedAlreadySent', { count: audit.skippedAlreadySent }));
  }
  if (audit.skippedNotDue > 0) {
    parts.push(t('userDeliveryMonitor.failures.auditSkippedNotDue', { count: audit.skippedNotDue }));
  }
  if (audit.skippedCompleted > 0) {
    parts.push(t('userDeliveryMonitor.failures.auditSkippedCompleted', { count: audit.skippedCompleted }));
  }
  if (audit.skippedUnreachable > 0) {
    parts.push(t('userDeliveryMonitor.failures.auditSkippedUnreachable', { count: audit.skippedUnreachable }));
  }
  if (audit.skippedConsentRefused > 0) {
    parts.push(t('userDeliveryMonitor.failures.auditSkippedConsentRefused', { count: audit.skippedConsentRefused }));
  }
  if (audit.skippedSenderBlocked > 0) {
    parts.push(t('userDeliveryMonitor.failures.auditSkippedSenderBlocked', { count: audit.skippedSenderBlocked }));
  }
  const skippedDetail = parts.length > 0 ? `; ${parts.join(', ')}` : '';
  return t('userDeliveryMonitor.failures.auditSummary', {
    sourceRows: audit.sourceRows ?? 0,
    withRecipient: audit.withRecipient ?? 0,
    attempted: audit.attempted ?? 0,
    skippedDetail,
  });
};

const recipientLabel = (item) => (
  item.recipientDisplay && item.recipientDisplay !== item.recipient
    ? `${item.recipientDisplay} (${item.recipient})`
    : item.recipient
);

/** Danh sách người chưa gửi được của một lượt: mỗi người/bước một dòng, đã trừ lần gửi lại thành công. */
const FailuresDetail = ({ state, failedCount, t }) => {
  if (state?.loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-4 text-xs text-gray-500 dark:text-dk-text2" data-testid="failures-loading">
        <HiOutlineRefresh className="h-4 w-4 animate-spin text-gray-400 dark:text-dk-muted" />
        <span>{t('userDeliveryMonitor.failures.loading')}</span>
      </div>
    );
  }
  if (!state?.data) {
    return <p className="py-2 text-xs text-red-500 dark:text-red-400">{state?.error || t('userDeliveryMonitor.failures.loadError')}</p>;
  }

  const items = state.data.failures || [];
  const auditText = state.data.recipientAudit ? formatAuditExplanation(state.data.recipientAudit, t) : null;

  return (
    <div className="space-y-3">
      {auditText && (
        <div
          className="flex items-center gap-2 rounded-lg border border-amber-200/60 dark:border-amber-800/40 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-xs font-medium text-amber-900 dark:text-amber-200"
          data-testid="recipient-audit-explanation"
        >
          <HiOutlineExclamationCircle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>{auditText}</span>
        </div>
      )}

      {items.length === 0 ? (
        <p className="py-2 text-xs text-gray-500 dark:text-dk-text2">{t('userDeliveryMonitor.failures.noFailures')}</p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-gray-200/80 dark:border-dk-border bg-white dark:bg-dk-surface shadow-xs">
            <table className="min-w-full text-xs">
              <thead className="border-b border-gray-100 dark:border-dk-border bg-gray-50 dark:bg-dk-raised/60 text-left font-medium text-gray-500 dark:text-dk-text2">
                <tr>
                  <th className="px-4 py-2">{t('userDeliveryMonitor.failures.recipient')}</th>
                  <th className="px-4 py-2">{t('userDeliveryMonitor.failures.reason')}</th>
                  <th className="px-4 py-2">{t('userDeliveryMonitor.failures.count')}</th>
                  <th className="px-4 py-2">{t('userDeliveryMonitor.failures.lastAt')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-dk-border text-gray-700 dark:text-dk-text" data-testid="failures-table-body">
                {items.map((item, idx) => {
                  const friendly = formatDeliveryFailureReason(
                    item.reason,
                    t('userDeliveryMonitor.failures.reasonUnknown')
                  );
                  return (
                    <tr key={`${item.channel}-${item.recipient}-${idx}`} className="hover:bg-gray-50/60 dark:hover:bg-dk-raised/40" data-testid="failure-item-row">
                      <td className="px-4 py-2 font-mono font-medium text-gray-900 dark:text-dk-text">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="inline-block h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: channelColor[item.channel] || channelColor.zalo_personal }}
                          />
                          {recipientLabel(item)}
                          {item.channel !== 'email' && (
                            <span
                              data-testid="failure-channel-label"
                              className="rounded bg-gray-100 dark:bg-dk-raised px-1.5 py-0.5 font-sans text-[10px] font-medium text-gray-600 dark:text-dk-text"
                            >
                              {t(`userDeliveryMonitor.channel.${item.channel}`)}
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="px-4 py-2">
                        <span
                          title={item.reason || friendly.label}
                          className="inline-flex max-w-[28rem] items-center rounded-md border border-red-200/60 dark:border-red-800/40 bg-red-50 dark:bg-red-950/30 px-2 py-0.5 text-xs font-medium text-red-700 dark:text-red-300"
                        >
                          <span className="truncate">{friendly.label}</span>
                        </span>
                        {friendly.hint && (
                          <p className="mt-1 text-[11px] text-gray-500 dark:text-dk-text2">
                            {friendly.hint}
                            {friendly.action && (
                              <>
                                {' '}
                                <a
                                  href={friendly.action.to}
                                  className="font-medium text-orange-600 underline hover:text-orange-700 dark:text-orange-400 dark:hover:text-orange-300"
                                >
                                  {friendly.action.label} →
                                </a>
                              </>
                            )}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-2 font-medium text-gray-800 dark:text-dk-text">
                        {t('userDeliveryMonitor.failures.countText', { count: item.attempts || 1 })}
                      </td>
                      <td className="px-4 py-2 text-gray-500 dark:text-dk-text2">{formatVnDayMonthTime(item.lastAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {failedCount > items.length && (
            <p className="text-xs text-gray-400 dark:text-dk-muted">{t('userDeliveryMonitor.failures.truncated', { shown: fmt(items.length), total: fmt(failedCount) })}</p>
          )}
        </>
      )}
    </div>
  );
};

/**
 * "Dự kiến xong: dd/MM HH:mm (còn khoảng N giờ)" của một lượt ĐANG CHẠY, dưới số "Đã gửi". `finishAtLatest` là số chính
 * (như hộp ước tính khi chạy / đặt lịch). Lỗi / không có ước tính → không hiện gì. `refreshKey` đổi mỗi lần overview làm
 * mới; hiệu ứng chỉ gọi lại API khi đã quá 5 phút kể từ lần gọi trước CỦA LƯỢT NÀY.
 */
const RunEstimateLine = ({ runId, refreshKey, t }) => {
  const [state, setState] = useState({ continuous: false, view: null });
  const lastCallAtRef = useRef(0);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  useEffect(() => {
    const nowMs = Date.now();
    if (lastCallAtRef.current && nowMs - lastCallAtRef.current < RUN_ESTIMATE_MIN_INTERVAL_MS) return;
    lastCallAtRef.current = nowMs;
    (async () => {
      let next = { continuous: false, view: null };
      try {
        const res = await userDeliveryMonitorApiService.getRunEstimate(runId);
        const body = res?.data?.data;
        next = { continuous: body?.continuous === true, view: buildEstimateView(body?.estimate) };
      } catch {
        // Ước tính chỉ là thông tin thêm: lỗi mạng / 500 thì không hiện gì, không làm vỡ bảng.
      }
      if (aliveRef.current) setState(next);
    })();
  }, [runId, refreshKey]);

  if (state.continuous) {
    return <p className="mt-0.5 text-xs text-gray-500 dark:text-dk-text2" data-testid="run-estimate-continuous">{t('userDeliveryMonitor.estimate.continuous')}</p>;
  }
  const { view } = state;
  if (!view || !view.finishAtLatest) return null;
  const duration = describeEstimateDuration(new Date(), view.finishAtLatest);
  const mayBeLonger = view.warnings.some((w) => MAY_BE_LONGER_CODES.includes(w.code));
  return (
    <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-500 dark:text-dk-text2" data-testid="run-estimate">
      <span>
        {t('userDeliveryMonitor.estimate.finish', {
          time: formatEstimateDateTime(view.finishAtLatest),
          duration: duration ? t(`campaignEstimate.duration.${duration.unit}`, { value: duration.value }) : '',
        })}
      </span>
      {mayBeLonger && (
        <span title={t('userDeliveryMonitor.estimate.mayBeLonger')} aria-label={t('userDeliveryMonitor.estimate.mayBeLonger')} data-testid="run-estimate-longer">
          <HiOutlineInformationCircle className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" />
        </span>
      )}
    </p>
  );
};

const RunsTable = ({ runs, now, generatedAt, onRetrySuccess, t }) => {
  const isMobile = useIsMobile();
  const [expandedRunId, setExpandedRunId] = useState(null);
  const [failuresMap, setFailuresMap] = useState({});
  const [retryConfirmRun, setRetryConfirmRun] = useState(null);
  const [retryingId, setRetryingId] = useState(null);

  const handleConfirmRetry = useCallback(async () => {
    if (!retryConfirmRun?.campaignId) return;
    setRetryingId(retryConfirmRun.runId);
    try {
      await api.post(`/campaigns/${retryConfirmRun.campaignId}/run`);
      toast.success('Đã bắt đầu chạy lại chiến dịch cho các khách chưa nhận được tin.');
      setRetryConfirmRun(null);
      onRetrySuccess?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Không thể chạy lại chiến dịch lúc này. Vui lòng kiểm tra kết nối kênh gửi.');
    } finally {
      setRetryingId(null);
    }
  }, [retryConfirmRun, onRetrySuccess]);

  const canRetryRun = (run) =>
    Boolean(run?.campaignId) && run.failed > 0 && String(run.status || '').toLowerCase() !== 'running';

  const toggleRunFailures = useCallback(async (runId) => {
    if (expandedRunId === runId) {
      setExpandedRunId(null);
      return;
    }
    setExpandedRunId(runId);
    if (!failuresMap[runId] || failuresMap[runId].error) {
      setFailuresMap((prev) => ({ ...prev, [runId]: { loading: true, data: null, error: null } }));
      try {
        const res = await userDeliveryMonitorApiService.getRunFailures(runId);
        setFailuresMap((prev) => ({ ...prev, [runId]: { loading: false, data: res.data?.data || null, error: null } }));
      } catch (err) {
        const errMsg = err?.response?.data?.message || t('userDeliveryMonitor.failures.loadError');
        toast.error(errMsg);
        setFailuresMap((prev) => ({ ...prev, [runId]: { loading: false, data: null, error: errMsg } }));
      }
    }
  }, [expandedRunId, failuresMap, t]);

  const statusLabel = (run) => {
    if (run.waitingUntil) {
      return t('userDeliveryMonitor.runStatus.waiting', {
        reason: t(getWaitReasonI18nKey(run.waitingReason)),
        time: formatVnResumeTime(run.waitingUntil, now),
      });
    }
    const status = String(run.status || '').toLowerCase();
    // Trạng thái lạ (dữ liệu cũ) in nguyên chuỗi gốc — in khoá dịch thô còn tệ hơn.
    return KNOWN_RUN_STATUSES.includes(status) ? t(`userDeliveryMonitor.runStatus.${status}`) : (run.status || '-');
  };

  return (
    <div className="card overflow-hidden">
      <div className="border-b border-gray-100 dark:border-dk-border px-5 py-4">
        <h2 className="text-sm font-semibold text-gray-700 dark:text-dk-text">{t('userDeliveryMonitor.runsTitle')}</h2>
        <p className="mt-0.5 text-xs text-gray-400 dark:text-dk-muted">{t('userDeliveryMonitor.runsDesc')}</p>
      </div>

      {/* Giao diện Card dọc tối ưu cho điện thoại (390px) — chỉ mount khi màn hình nhỏ */}
      {isMobile ? (
      <div className="divide-y divide-gray-100 dark:divide-dk-border">
        {runs.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-gray-400 dark:text-dk-muted">{t('userDeliveryMonitor.runsEmpty')}</p>
        ) : runs.map((run) => {
          const isExpanded = expandedRunId === run.runId;
          const typeMeta = getCampaignTypeMeta(run.campaignType);
          return (
            <div key={`m-${run.runId}`} className="p-4 space-y-3" data-testid={`run-card-mobile-${run.runId}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-gray-900 dark:text-dk-text leading-snug">
                    {run.campaignName || `#${run.runId}`}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${typeMeta.className}`}>
                      {typeMeta.label}
                    </span>
                    <span className="text-[11px] text-gray-500 dark:text-dk-text2">
                      {formatVnDayMonthTime(run.startedAt)}
                    </span>
                  </div>
                </div>
                <span className={`badge shrink-0 text-[11px] ${runStatusBadgeClass(run)}`}>
                  {statusLabel(run)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#FBF8F3] dark:bg-dk-raised/60 border border-[#ECE6DC] dark:border-dk-border p-2.5 text-xs">
                <div>
                  <span className="text-gray-500 dark:text-dk-text2">{t('userDeliveryMonitor.col.sent')}</span>
                  <p className="mt-0.5 font-semibold text-gray-900 dark:text-dk-text">
                    {run.planned != null ? `${fmt(run.sent)} / ${fmt(run.planned)}` : fmt(run.sent)}
                  </p>
                </div>
                <div>
                  <span className="text-gray-500 dark:text-dk-text2">{t('userDeliveryMonitor.col.failed')}</span>
                  <p className={`mt-0.5 font-semibold ${run.failed > 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-400 dark:text-dk-muted'}`}>
                    {fmt(run.failed)}
                  </p>
                </div>
              </div>

              {(run.failed > 0 || canRetryRun(run)) && (
                <div className="flex flex-wrap items-center gap-2">
                  {run.failed > 0 && (
                    <button
                      type="button"
                      onClick={() => toggleRunFailures(run.runId)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-red-200 dark:border-red-800/50 bg-red-50 dark:bg-red-950/30 px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300"
                    >
                      {isExpanded ? 'Ẩn chi tiết lỗi' : `Xem ${fmt(run.failed)} tin lỗi`}
                      <HiChevronDown className={`h-3.5 w-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                    </button>
                  )}
                  {canRetryRun(run) && (
                    <button
                      type="button"
                      onClick={() => setRetryConfirmRun(run)}
                      disabled={retryingId === run.runId}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-[#E85A1B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#D14C12] disabled:opacity-50"
                    >
                      <HiOutlinePlay className="h-3.5 w-3.5" aria-hidden="true" />
                      Gửi tiếp tin lỗi
                    </button>
                  )}
                </div>
              )}

              {isExpanded && (
                <div className="rounded-xl border border-gray-200/80 dark:border-dk-border bg-slate-50/75 dark:bg-dk-raised/40 p-3">
                  <FailuresDetail state={failuresMap[run.runId]} failedCount={run.failed} t={t} />
                </div>
              )}
            </div>
          );
        })}
      </div>
      ) : (
      /* Bảng đầy đủ cho Desktop */
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 dark:bg-dk-raised/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-dk-text2">
            <tr>
              <th className="px-5 py-3">{t('userDeliveryMonitor.col.campaign')}</th>
              <th className="px-5 py-3">{t('userDeliveryMonitor.col.startedAt')}</th>
              <th className="px-5 py-3">{t('userDeliveryMonitor.col.status')}</th>
              <th className="px-5 py-3">{t('userDeliveryMonitor.col.sent')}</th>
              <th className="px-5 py-3">{t('userDeliveryMonitor.col.failed')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-dk-border">
            {runs.length === 0 ? (
              <tr><td colSpan={5} className="px-5 py-8 text-center text-gray-400 dark:text-dk-muted">{t('userDeliveryMonitor.runsEmpty')}</td></tr>
            ) : runs.map((run) => {
              const isExpanded = expandedRunId === run.runId;
              const typeMeta = getCampaignTypeMeta(run.campaignType);
              return (
                <Fragment key={run.runId}>
                  <tr data-testid={`run-row-${run.runId}`}>
                    <td className="px-5 py-3">
                      <p className="font-semibold text-gray-900 dark:text-dk-text">{run.campaignName || `#${run.runId}`}</p>
                      <span className={`mt-1 inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${typeMeta.className}`}>
                        {typeMeta.label}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-gray-700 dark:text-dk-text">{formatVnDayMonthTime(run.startedAt)}</td>
                    <td className="px-5 py-3">
                      <span className={`badge text-xs ${runStatusBadgeClass(run)}`} data-testid="run-status">
                        {statusLabel(run)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3">
                      <span className="font-medium text-gray-900 dark:text-dk-text" data-testid="run-sent">
                        {run.planned != null ? `${fmt(run.sent)} / ${fmt(run.planned)}` : fmt(run.sent)}
                      </span>
                      {String(run.status || '').toLowerCase() === 'running' && (
                        <RunEstimateLine runId={run.runId} refreshKey={generatedAt} t={t} />
                      )}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {run.failed > 0 ? (
                          <button
                            type="button"
                            onClick={() => toggleRunFailures(run.runId)}
                            className="inline-flex cursor-pointer items-center gap-1 font-medium text-red-600 dark:text-red-400 hover:text-red-800 dark:hover:text-red-300 hover:underline focus:outline-none"
                            title={isExpanded ? t('userDeliveryMonitor.failures.hideDetails') : t('userDeliveryMonitor.failures.viewDetails')}
                            aria-label={isExpanded
                              ? t('userDeliveryMonitor.failures.hideLabel', { count: fmt(run.failed) })
                              : t('userDeliveryMonitor.failures.openLabel', { count: fmt(run.failed) })}
                            aria-expanded={isExpanded}
                          >
                            {fmt(run.failed)}
                            <HiChevronDown className={`inline-block h-3.5 w-3.5 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
                          </button>
                        ) : (
                          <span className="text-gray-400 dark:text-dk-muted">0</span>
                        )}
                        {canRetryRun(run) && (
                          <button
                            type="button"
                            onClick={() => setRetryConfirmRun(run)}
                            disabled={retryingId === run.runId}
                            data-testid={`run-retry-${run.runId}`}
                            className="inline-flex items-center gap-1 rounded-full border border-[#E85A1B]/30 bg-[#FEF3C7]/60 dark:bg-orange-950/40 px-2.5 py-1 text-[11px] font-semibold text-[#9A3412] dark:text-orange-300 hover:bg-[#E85A1B] hover:text-white transition-colors disabled:opacity-50"
                          >
                            <HiOutlinePlay className="h-3 w-3" aria-hidden="true" />
                            Gửi tiếp
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  {isExpanded && (
                    <tr className="border-b border-gray-100 dark:border-dk-border bg-slate-50/75 dark:bg-dk-raised/40" data-testid={`run-failures-row-${run.runId}`}>
                      <td colSpan={5} className="px-5 py-4">
                        <FailuresDetail state={failuresMap[run.runId]} failedCount={run.failed} t={t} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      )}

      {/* Modal xác nhận gửi tiếp tin lỗi */}
      {retryConfirmRun && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => !retryingId && setRetryConfirmRun(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-[#2C2825] dark:text-dk-text">
              Gửi tiếp các tin chưa thành công?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#57514A] dark:text-dk-text2">
              Chiến dịch <strong className="text-[#2C2825] dark:text-dk-text">{retryConfirmRun.campaignName || `#${retryConfirmRun.runId}`}</strong> sẽ chạy lại. Hệ thống tự động bỏ qua khách đã nhận thành công và chỉ gửi tiếp các số chưa gửi được.
            </p>
            <p className="mt-2 text-xs text-[#7A7269] dark:text-dk-muted">
              Mẹo: Hãy đảm bảo tài khoản Zalo / Gmail của bạn đã được kết nối lại trong mục Quản lý kênh gửi trước khi bấm xác nhận.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRetryConfirmRun(null)}
                disabled={Boolean(retryingId)}
                className="rounded-full border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-raised px-4 py-2 text-sm font-medium text-[#57514A] dark:text-dk-text hover:bg-[#FBF8F3] dark:hover:bg-dk-strong"
              >
                Huỷ
              </button>
              <button
                type="button"
                onClick={handleConfirmRetry}
                disabled={Boolean(retryingId)}
                data-testid="confirm-retry-run-btn"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#E85A1B] px-5 py-2 text-sm font-semibold text-white hover:bg-[#D14C12] disabled:opacity-50"
              >
                {retryingId ? 'Đang khởi chạy...' : 'Gửi tiếp ngay'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default function UserDeliveryMonitorPage() {
  const { t } = useI18n();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const lastFetchAtRef = useRef(0);

  const fetchData = useCallback(async () => {
    lastFetchAtRef.current = Date.now();
    setError('');
    setLoading(true);
    try {
      const res = await userDeliveryMonitorApiService.getOverview();
      setData(res.data.data);
    } catch (err) {
      setError(err?.response?.data?.message || t('userDeliveryMonitor.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchData();
    // Chỉ làm mới khi tab đang hiển thị; quay lại tab sau khi dữ liệu đã cũ hơn một chu kỳ thì làm mới ngay.
    const timerId = setInterval(() => {
      if (!isTabHidden()) fetchData();
    }, REFRESH_INTERVAL_MS);
    const onVisibilityChange = () => {
      if (!isTabHidden() && Date.now() - lastFetchAtRef.current >= REFRESH_INTERVAL_MS) fetchData();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      clearInterval(timerId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [fetchData]);

  const today = data?.today;
  const waiting = data?.waiting;
  const now = useMemo(() => (data?.generatedAt ? new Date(data.generatedAt) : new Date()), [data?.generatedAt]);
  const hourlySlots = useMemo(() => buildHourlySlots(data?.hourly, data?.generatedAt), [data?.hourly, data?.generatedAt]);
  const hasHourlyData = hourlySlots.some((slot) => slot.total > 0);
  const sentChannels = (today?.byChannel || []).filter((row) => row.sent > 0);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="h-10 w-72 animate-pulse rounded-xl bg-gray-100 dark:bg-dk-raised" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[0, 1, 2].map((item) => <div key={item} className="h-32 animate-pulse rounded-2xl bg-gray-100 dark:bg-dk-raised" />)}
        </div>
        <div className="h-80 animate-pulse rounded-2xl bg-gray-100 dark:bg-dk-raised" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <MessagingWorkspaceTabs />
      <PageHeader
        icon={HiOutlineServer}
        title={t('userDeliveryMonitor.title')}
        subtitle={t('userDeliveryMonitor.description')}
        actions={(
          <>
            {data?.generatedAt && (
              <span className="text-xs text-gray-400 dark:text-dk-muted" data-testid="updated-at">
                {t('userDeliveryMonitor.updatedAt', { time: formatVnTime(data.generatedAt) })}
              </span>
            )}
            <button type="button" onClick={fetchData} className="btn btn-secondary" disabled={loading}>
              <HiOutlineRefresh className="mr-2 h-4 w-4" />
              {t('userDeliveryMonitor.refresh')}
            </button>
          </>
        )}
      />

      {error && (
        <div className="rounded-xl border border-red-100 dark:border-red-900/40 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">{error}</div>
      )}

      {data && (
        <>
          <SignalsBanner signals={data.signals || []} t={t} />

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <SummaryCard
              testId="card-sent"
              icon={HiOutlineCheckCircle}
              label={t('userDeliveryMonitor.cards.sent')}
              value={fmt(today?.sent)}
              tone="green"
            >
              {sentChannels.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {sentChannels.map((row) => (
                    <span
                      key={row.channel}
                      data-testid="sent-channel-chip"
                      className="inline-flex items-center gap-1 rounded-full bg-gray-100 dark:bg-dk-raised px-2 py-0.5 text-[11px] font-medium text-gray-600 dark:text-dk-text"
                    >
                      <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: channelColor[row.channel] }} />
                      {t(`userDeliveryMonitor.channel.${row.channel}`)} {fmt(row.sent)}
                    </span>
                  ))}
                </div>
              )}
              {today?.friendRequests?.sent > 0 && (
                <p data-testid="friend-requests-sent">{t('userDeliveryMonitor.cards.friendRequests', { count: fmt(today.friendRequests.sent) })}</p>
              )}
            </SummaryCard>

            <SummaryCard
              testId="card-failed"
              icon={HiOutlineExclamationCircle}
              label={t('userDeliveryMonitor.cards.failed')}
              value={fmt(today?.failed)}
              tone={today?.failed > 0 ? 'red' : 'green'}
            >
              <p>{t('userDeliveryMonitor.cards.failedHint')}</p>
              {today?.friendRequests?.failed > 0 && (
                <p data-testid="friend-requests-failed">{t('userDeliveryMonitor.cards.friendRequestsFailed', { count: fmt(today.friendRequests.failed) })}</p>
              )}
            </SummaryCard>

            <SummaryCard
              testId="card-waiting"
              icon={HiOutlineClock}
              label={t('userDeliveryMonitor.cards.waiting')}
              value={fmt(waiting?.count)}
              tone="neutral"
            >
              {waiting?.count > 0 && waiting.first ? (
                <p data-testid="waiting-detail">
                  {t('userDeliveryMonitor.cards.waitingDetail', {
                    count: fmt(waiting.count),
                    reason: t(getWaitReasonI18nKey(waiting.first.waitingReason)),
                    time: formatVnResumeTime(waiting.first.waitingUntil, now),
                  })}
                </p>
              ) : (
                <p>{t('userDeliveryMonitor.cards.waitingNone')}</p>
              )}
              {data.running > 0 && (
                <p data-testid="running-count">{t('userDeliveryMonitor.cards.running', { count: fmt(data.running) })}</p>
              )}
            </SummaryCard>
          </div>

          <div className="card p-5">
            <h2 className="mb-4 text-sm font-semibold text-gray-700 dark:text-dk-text">{t('userDeliveryMonitor.hourlyTitle')}</h2>
            {hasHourlyData ? (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={hourlySlots} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={2} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip content={<HourlyTooltip t={t} />} />
                  <Legend />
                  {HOURLY_CHART_CHANNELS.map((channel) => (
                    <Bar
                      key={channel}
                      dataKey={channel}
                      name={t(`userDeliveryMonitor.channel.${channel}`)}
                      stackId="sent"
                      fill={channelColor[channel]}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className="py-16 text-center text-sm text-gray-400">{t('userDeliveryMonitor.hourlyEmpty')}</p>
            )}
          </div>

          <RunsTable runs={data.runs || []} now={now} generatedAt={data.generatedAt} onRetrySuccess={fetchData} t={t} />
        </>
      )}
    </div>
  );
}
