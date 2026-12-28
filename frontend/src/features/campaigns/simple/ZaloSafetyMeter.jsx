import { useMemo } from 'react';
import { HiOutlineShieldCheck, HiOutlineExclamation } from 'react-icons/hi';
import { evaluateZaloMessageSafety } from './zaloSafetyScore';

/**
 * Hộp chấm điểm "Độ an toàn tin nhắn Zalo" ngay dưới ô soạn nội dung chiến dịch.
 * Phản hồi realtime 0ms + nút 1 chạm chèn {{name}} nếu chủ shop quên cá nhân hoá.
 */
export default function ZaloSafetyMeter({ message = '', onInsertNameToken }) {
  const result = useMemo(() => evaluateZaloMessageSafety(message), [message]);

  if (result.level === 'empty') return null;

  const badgeClass =
    result.level === 'safe'
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60'
      : result.level === 'caution'
        ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60'
        : 'bg-red-50 text-red-800 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800/60';

  const barClass =
    result.level === 'safe'
      ? 'bg-emerald-500'
      : result.level === 'caution'
        ? 'bg-amber-500'
        : 'bg-red-500';

  return (
    <div
      data-testid="zalo-safety-meter"
      className="mt-3 rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-raised p-3.5 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {result.level === 'safe' ? (
            <HiOutlineShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : (
            <HiOutlineExclamation className="w-4 h-4 text-[#E85A1B] shrink-0" />
          )}
          <span className="text-xs font-semibold text-[#141413] dark:text-dk-text">
            Độ an toàn tin nhắn Zalo
          </span>
        </div>
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${badgeClass}`}>
          <span>{result.label}</span>
          <span className="font-mono">{result.score}/100</span>
        </span>
      </div>

      {/* Progress bar */}
      <div className="h-1.5 w-full rounded-full bg-[#EAE2D6] dark:bg-dk-inset overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-200 ${barClass}`}
          style={{ width: `${result.score}%` }}
        />
      </div>

      {result.tips.length > 0 && (
        <ul className="space-y-1 text-xs text-[#524E47] dark:text-dk-text2">
          {result.tips.map((tip, i) => (
            <li key={i} className="flex items-start gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B] mt-1.5 shrink-0" />
              <span>{tip}</span>
            </li>
          ))}
        </ul>
      )}

      {!result.hasNameToken && typeof onInsertNameToken === 'function' && (
        <div className="pt-0.5">
          <button
            type="button"
            onClick={onInsertNameToken}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white dark:bg-dk-surface border border-[#E5DDD0] dark:border-dk-border hover:border-[#E85A1B] text-[11px] font-semibold text-[#141413] dark:text-dk-text transition-colors"
          >
            + Thêm lời chào &#123;&#123;name&#125;&#125; đầu tin
          </button>
        </div>
      )}
    </div>
  );
}
