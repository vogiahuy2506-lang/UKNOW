import {
  HiOutlineCheck,
  HiOutlineExclamationCircle,
  HiOutlineRefresh,
} from 'react-icons/hi';

/**
 * Màn hình tiến trình AI trực tiếp dạng List Checklist — dùng chung cho
 * quy trình tạo Landing Page bằng AI và tạo Biểu mẫu bằng AI.
 *
 * Hiển thị từng bước đang làm (vòng xoay cam) → đã xong (tích xanh) → đang chờ,
 * kèm thanh tiến độ tổng và 2 nút cứu hộ nếu AI gặp sự cố.
 */
export default function AiProgressChecklist({
  title = 'Trợ lý AI đang thực hiện...',
  promptPreview = '',
  steps = [],
  activeStep = 0,
  errorMessage = '',
  onRetry,
  onSwitchManual,
}) {
  const total = Math.max(1, steps.length);
  const clampedActive = Math.max(0, Math.min(activeStep, total - 1));
  const progressPct = errorMessage
    ? Math.max(12, Math.round((clampedActive / total) * 100))
    : Math.min(96, Math.max(14, Math.round(((clampedActive + 0.65) / total) * 100)));

  return (
    <div className="w-full max-w-xl mx-auto rounded-3xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-6 sm:p-7 shadow-[0_14px_38px_-18px_rgba(44,40,37,0.18)] space-y-5">
      {/* Header + thanh tiến độ */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {errorMessage ? (
              <span className="w-8 h-8 rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <HiOutlineExclamationCircle className="w-5 h-5" />
              </span>
            ) : (
              <span className="w-8 h-8 rounded-full bg-[#FFF4EE] dark:bg-orange-950/40 text-[#E85A1B] dark:text-orange-400 flex items-center justify-center shrink-0">
                <span className="w-4 h-4 rounded-full border-2 border-[#E85A1B] border-t-transparent animate-spin" />
              </span>
            )}
            <div className="min-w-0">
              <h2 className="font-editorial text-lg font-semibold text-[#2C2825] dark:text-dk-text truncate">
                {errorMessage ? 'Chưa thể hoàn tất bằng AI' : title}
              </h2>
              <p className="text-xs text-[#7D756D] dark:text-dk-text2">
                {errorMessage
                  ? 'Bạn có thể thử lại hoặc chuyển sang tạo thủ công ngay bên dưới.'
                  : `Đang ở bước ${clampedActive + 1} / ${total}`}
              </p>
            </div>
          </div>
          {!errorMessage && (
            <span className="text-xs font-bold tabular-nums text-[#E85A1B] dark:text-orange-400 shrink-0">
              {progressPct}%
            </span>
          )}
        </div>

        <div className="h-1.5 w-full rounded-full bg-[#F3EFE8] dark:bg-dk-raised overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              errorMessage ? 'bg-rose-500' : 'bg-[#E85A1B]'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Trích đoạn yêu cầu người dùng đã nhập */}
      {promptPreview && (
        <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset px-3.5 py-2.5 text-xs text-[#57514A] dark:text-dk-text2">
          <span className="font-semibold text-[#2C2825] dark:text-dk-text">Yêu cầu của bạn: </span>
          <span className="line-clamp-2">{promptPreview}</span>
        </div>
      )}

      {/* Danh sách từng việc AI đang làm */}
      <ol className="space-y-2" aria-live="polite">
        {steps.map((step, idx) => {
          const isDone = !errorMessage && idx < clampedActive;
          const isCurrent = idx === clampedActive;
          const isFailed = Boolean(errorMessage) && isCurrent;
          const isDoneBeforeError = Boolean(errorMessage) && idx < clampedActive;

          return (
            <li
              key={step.title || idx}
              className={`flex items-start gap-3 rounded-2xl border px-3.5 py-3 transition-all ${
                isFailed
                  ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30'
                  : isCurrent
                    ? 'border-[#F5CBB6] dark:border-orange-800/60 bg-[#FFF4EE]/80 dark:bg-orange-950/30'
                    : isDone || isDoneBeforeError
                      ? 'border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3]/60 dark:bg-dk-raised/40'
                      : 'border-transparent bg-transparent opacity-60'
              }`}
            >
              <span
                className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0 text-[10px] font-bold ${
                  isDone || isDoneBeforeError
                    ? 'bg-emerald-500 text-white'
                    : isFailed
                      ? 'bg-rose-500 text-white'
                      : isCurrent
                        ? 'border-2 border-[#E85A1B] border-t-transparent animate-spin'
                        : 'border border-[#D5C9BA] dark:border-dk-border-strong text-[#8A8177] dark:text-dk-muted'
                }`}
              >
                {(isDone || isDoneBeforeError) && <HiOutlineCheck className="w-3.5 h-3.5" />}
                {isFailed && '!'}
                {!isDone && !isDoneBeforeError && !isCurrent && !isFailed && (idx + 1)}
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p
                    className={`text-xs sm:text-sm font-semibold ${
                      isFailed
                        ? 'text-rose-800 dark:text-rose-300'
                        : isCurrent || isDone || isDoneBeforeError
                          ? 'text-[#2C2825] dark:text-dk-text'
                          : 'text-[#7D756D] dark:text-dk-muted'
                    }`}
                  >
                    {step.title}
                  </p>
                  <span
                    className={`text-[10px] font-semibold shrink-0 ${
                      isDone || isDoneBeforeError
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : isFailed
                          ? 'text-rose-600 dark:text-rose-400'
                          : isCurrent
                            ? 'text-[#E85A1B] dark:text-orange-400'
                            : 'text-[#8A8177] dark:text-dk-muted'
                    }`}
                  >
                    {isDone || isDoneBeforeError
                      ? 'Xong'
                      : isFailed
                        ? 'Bị gián đoạn'
                        : isCurrent
                          ? 'Đang làm...'
                          : 'Chờ'}
                  </span>
                </div>
                {step.detail && (
                  <p className="text-[11px] text-[#7D756D] dark:text-dk-text2 mt-0.5 leading-relaxed">
                    {step.detail}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {/* Thông báo lỗi & nút cứu hộ */}
      {errorMessage && (
        <div
          role="alert"
          data-testid="form-ai-draft-error"
          className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 p-3.5 space-y-3"
        >
          <p className="text-xs font-medium text-rose-800 dark:text-rose-300 leading-relaxed">
            {errorMessage}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] px-4 py-2 text-xs font-semibold text-white transition-colors"
              >
                <HiOutlineRefresh className="w-3.5 h-3.5" />
                <span>Thử lại với AI</span>
              </button>
            )}
            {onSwitchManual && (
              <button
                type="button"
                onClick={onSwitchManual}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-surface hover:border-[#E85A1B] px-4 py-2 text-xs font-semibold text-[#2C2825] dark:text-dk-text transition-colors"
              >
                <span>Chuyển sang Tạo thủ công</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
