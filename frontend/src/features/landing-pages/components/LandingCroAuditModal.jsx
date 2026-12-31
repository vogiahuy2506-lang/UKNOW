import { createPortal } from 'react-dom';
import {
  HiOutlineCheckCircle,
  HiOutlineExclamationCircle,
  HiOutlineSparkles,
  HiOutlineX,
} from 'react-icons/hi';

/**
 * Modal hiển thị kết quả AI Chấm điểm tối ưu chuyển đổi (CRO Audit) cho Landing Page.
 */
export default function LandingCroAuditModal({ open, loading, page, result, onClose, onFixWithAi }) {
  if (!open) return null;

  const score = Number(result?.score) || 0;
  const scoreTone =
    score >= 80
      ? 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/40 dark:border-emerald-800'
      : score >= 60
        ? 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/40 dark:border-amber-800'
        : 'text-rose-700 bg-rose-50 border-rose-200 dark:text-rose-300 dark:bg-rose-950/40 dark:border-rose-800';

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/45 p-4 backdrop-blur-sm" data-testid="landing-cro-audit-modal">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        className="relative max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-[#ECE6DC] bg-white shadow-[0_24px_64px_-20px_rgba(20,20,19,0.28)] dark:border-dk-border dark:bg-dk-surface"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#F0EAE0] px-6 py-5 dark:border-dk-border">
          <div>
            <h3 className="font-editorial text-lg font-semibold text-[#2C2825] dark:text-dk-text">
              AI Chấm điểm tối ưu chuyển đổi
            </h3>
            <p className="mt-0.5 text-xs text-[#66625B] dark:text-dk-text2">
              {page?.title || page?.slug || 'Landing Page'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-[#78726A] transition-colors hover:bg-[#F4EFE6] hover:text-[#2C2825] dark:hover:bg-dk-raised dark:hover:text-dk-text"
            aria-label="Đóng"
          >
            <HiOutlineX className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 bg-[#FBF8F3]/40 p-6 dark:bg-dk-bg/40">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-10 gap-3">
              <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#E85A1B] border-t-transparent" />
              <p className="text-xs font-medium text-[#66625B] dark:text-dk-text2">
                Đang đọc bố cục trang và số liệu chuyển đổi...
              </p>
            </div>
          ) : result ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#ECE6DC] bg-white p-4 dark:border-dk-border dark:bg-dk-surface">
                <div>
                  <p className="text-xs font-medium text-[#66625B] dark:text-dk-text2">Điểm tối ưu trang</p>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className={`inline-flex items-center rounded-full border px-3 py-1 text-lg font-extrabold tabular-nums ${scoreTone}`}>
                      {score}/100
                    </span>
                    {result.stats?.conversionRatePct !== null && result.stats?.conversionRatePct !== undefined && (
                      <span className="text-xs font-semibold text-[#57514A] dark:text-dk-text2">
                        Tỷ lệ đăng ký: <strong className="text-[#E85A1B]">{result.stats.conversionRatePct}%</strong>
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-right text-xs text-[#66625B] dark:text-dk-text2 tabular-nums">
                  <div>{Number(result.stats?.viewCount || 0).toLocaleString('vi-VN')} lượt xem</div>
                  <div>{Number(result.stats?.submitCount || 0).toLocaleString('vi-VN')} khách đăng ký</div>
                </div>
              </div>

              {Array.isArray(result.strengths) && result.strengths.length > 0 && (
                <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/20">
                  <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">Điểm làm tốt</p>
                  <ul className="mt-2 space-y-1.5 text-xs text-emerald-900 dark:text-emerald-200">
                    {result.strengths.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <HiOutlineCheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {Array.isArray(result.improvements) && result.improvements.length > 0 && (
                <div className="rounded-2xl border border-amber-200/80 bg-amber-50/60 p-4 dark:border-amber-900/60 dark:bg-amber-950/20">
                  <p className="text-xs font-bold text-amber-900 dark:text-amber-300">Gợi ý sửa ngay để tăng khách đăng ký</p>
                  <ul className="mt-2 space-y-1.5 text-xs text-amber-900 dark:text-amber-200">
                    {result.improvements.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <HiOutlineExclamationCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-full border border-[#E5DDD0] bg-white px-4 py-2 text-xs font-semibold text-[#57514A] hover:bg-[#F4EFE6] dark:border-dk-border dark:bg-dk-surface dark:text-dk-text2"
                >
                  Đóng
                </button>
                {onFixWithAi && (
                  <button
                    type="button"
                    onClick={() => onFixWithAi(result.suggestedPrompt)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#E85A1B] px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#D14C12]"
                  >
                    <HiOutlineSparkles className="h-3.5 w-3.5" />
                    <span>Nhờ AI tối ưu trang giúp tôi</span>
                  </button>
                )}
              </div>
            </>
          ) : (
            <p className="text-center text-xs text-[#66625B] dark:text-dk-text2">Không có dữ liệu chấm điểm.</p>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
