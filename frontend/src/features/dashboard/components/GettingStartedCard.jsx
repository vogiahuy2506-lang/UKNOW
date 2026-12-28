import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { HiCheck, HiChevronRight } from 'react-icons/hi';
import { useI18n } from '../../../i18n';
import { useAuthStore } from '../../../stores/authStore';
import dashboardApiService from '../services/dashboardApi.service';
import {
  gettingStartedDismissedKey,
  gettingStartedDoneKey,
  readFlag,
  writeFlag,
} from '../utils/gettingStartedStorage.util';

/**
 * Ba bước, theo thứ tự khách nên làm. `key` = cờ do `GET /dashboard/getting-started` trả về.
 * Bước 1 mở thẳng thẻ Zalo của Quản lý kênh (ChannelSettings đọc `#zalo`; mặc định là thẻ email).
 */
const STEPS = [
  { key: 'channelConnected', to: '/app/settings/channels#zalo' },
  { key: 'hasCustomers', to: '/app/customers' },
  { key: 'hasSentMessage', to: '/app/campaigns/simple' },
];

const isValidStatus = (data) => Boolean(data) && STEPS.every(({ key }) => typeof data[key] === 'boolean');

/**
 * Thẻ "3 bước bắt đầu" ở trang chủ (PLAN_ONBOARDING_ZALO_VA_THE_3_BUOC_2026-10-27): 41 người đăng ký trong 30 ngày, 39 đăng
 * nhập, chỉ 7 thêm được nick Zalo, 2 chạy chiến dịch — người mới không biết còn thiếu gì. Thẻ chỉ ra bước kế tiếp.
 *
 * - CHỈ cho chủ tài khoản: nơi gắn (AiHomePage) không vẽ thẻ trong ngữ cảnh nhân viên — API cũng trả 403 cho họ.
 * - Đang tải / lỗi / dữ liệu lạ → KHÔNG vẽ gì (không bao giờ chặn khung chat bên dưới).
 * - Đủ 3/3 → không vẽ và ghi cờ `done` theo user; lần sau thấy cờ thì không gọi API. Bấm "Ẩn" ghi cờ `dismissed`, cũng vậy.
 */
const GettingStartedCard = () => {
  const { t } = useI18n();
  const userId = useAuthStore((state) => state.user?.id);
  const [status, setStatus] = useState(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!userId) return undefined;
    if (readFlag(gettingStartedDoneKey(userId)) || readFlag(gettingStartedDismissedKey(userId))) return undefined;

    let cancelled = false;
    (async () => {
      try {
        const response = await dashboardApiService.getGettingStarted();
        const data = response?.data?.data;
        if (cancelled || !isValidStatus(data)) return;
        if (STEPS.every(({ key }) => data[key])) {
          writeFlag(gettingStartedDoneKey(userId));
          return;
        }
        setStatus(data);
      } catch {
        // Lỗi mạng / 403 / 404 (backend chưa có route) → không vẽ thẻ, khung chat vẫn dùng bình thường.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (!status || dismissed) return null;

  const doneCount = STEPS.filter(({ key }) => status[key]).length;
  const labels = [t('gettingStarted.step1'), t('gettingStarted.step2'), t('gettingStarted.step3')];

  const handleDismiss = () => {
    writeFlag(gettingStartedDismissedKey(userId));
    setDismissed(true);
  };

  return (
    <section
      data-testid="getting-started-card"
      aria-label={t('gettingStarted.title')}
      className="flex-shrink-0 px-4 sm:px-6 pt-2 bg-transparent"
    >
      <div className="max-w-5xl mx-auto w-full rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-raised px-4 py-3 flex flex-col lg:flex-row lg:items-center gap-2.5">
        <div className="flex items-center gap-2 shrink-0">
          <h2 className="text-xs font-semibold text-[#2C2825] dark:text-dk-text whitespace-nowrap">{t('gettingStarted.title')}</h2>
          <span
            data-testid="getting-started-progress"
            className="flex-shrink-0 rounded-full border border-[#FDE68A] dark:border-orange-800/60 bg-[#FEF3C7] dark:bg-orange-950/40 px-2.5 py-0.5 text-[11px] font-mono font-semibold text-[#9A3412] dark:text-orange-300"
          >
            {t('gettingStarted.progress', { done: doneCount, total: STEPS.length })}
          </span>
        </div>
        <ol className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 flex-1 min-w-0">
          {STEPS.map(({ key, to }, index) => {
            const isDone = status[key] === true;
            return (
              <li key={key} data-testid={`getting-started-step-${index + 1}`} data-done={isDone ? 'true' : 'false'} className="min-w-0 sm:flex-1">
                {isDone ? (
                  <div className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs text-[#8A847A] dark:text-dk-muted">
                    <span className="flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
                      <HiCheck className="w-2.5 h-2.5" aria-hidden="true" />
                    </span>
                    <span className="truncate line-through">{labels[index]}</span>
                    <span className="sr-only">{t('gettingStarted.done')}</span>
                  </div>
                ) : (
                  <Link
                    to={to}
                    className="flex items-center gap-1.5 rounded-full border border-[#ECE6DC] dark:border-dk-border px-3 py-1 text-xs font-medium text-[#2C2825] dark:text-dk-text bg-[#FBF8F3] dark:bg-dk-surface/80 hover:border-[#E85A1B] hover:text-[#E85A1B] dark:hover:text-orange-400 transition-colors"
                  >
                    <span className="flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full bg-[#E85A1B] dark:bg-orange-500 text-[10px] font-bold text-white">
                      {index + 1}
                    </span>
                    <span className="truncate">{labels[index]}</span>
                    <HiChevronRight className="ml-auto w-3.5 h-3.5 flex-shrink-0 text-[#8A847A] dark:text-dk-muted" aria-hidden="true" />
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label={t('gettingStarted.dismissLabel')}
          className="self-end lg:self-auto flex-shrink-0 rounded-md px-2 py-1 text-[11px] font-medium text-slate-400 dark:text-dk-text2 hover:bg-slate-100 dark:hover:bg-dk-strong hover:text-slate-700 dark:hover:text-dk-text transition-colors"
        >
          {t('gettingStarted.dismiss')}
        </button>
      </div>
    </section>
  );
};

export default GettingStartedCard;
