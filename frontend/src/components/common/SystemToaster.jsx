import toast, { Toaster, resolveValue } from 'react-hot-toast';
import {
  HiCheckCircle,
  HiExclamationCircle,
  HiInformationCircle,
  HiX,
} from 'react-icons/hi';

const VARIANT_STYLES = {
  success: {
    bar: 'bg-emerald-500',
    border: 'border-emerald-200/80 dark:border-emerald-800/50',
    iconWrap: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400',
    Icon: HiCheckCircle,
  },
  error: {
    bar: 'bg-red-500',
    border: 'border-red-200/80 dark:border-red-800/50',
    iconWrap: 'bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400',
    Icon: HiExclamationCircle,
  },
  loading: {
    bar: 'bg-primary-500',
    border: 'border-primary-200/80 dark:border-primary-800/50',
    iconWrap: 'bg-primary-50 text-primary-600 dark:bg-primary-950/50 dark:text-primary-400',
    Icon: null,
  },
  blank: {
    bar: 'bg-primary-500',
    border: 'border-slate-200/80 dark:border-dk-border',
    iconWrap: 'bg-slate-100 text-slate-600 dark:bg-dk-inset dark:text-dk-text2',
    Icon: HiInformationCircle,
  },
};

export function ToastCard({ t }) {
  if (t.type === 'custom') {
    return resolveValue(t.message, t);
  }

  const style = VARIANT_STYLES[t.type] || VARIANT_STYLES.blank;
  const StatusIcon = style.Icon;

  return (
    <div
      role={t.type === 'error' ? 'alert' : 'status'}
      aria-live={t.type === 'error' ? 'assertive' : 'polite'}
      className={`relative flex items-start gap-3 w-full max-w-sm pl-4 pr-3 py-3 rounded-2xl bg-white/95 dark:bg-dk-raised/95 backdrop-blur-md border shadow-lg shadow-slate-900/10 dark:shadow-black/40 overflow-hidden transition-all duration-200 ${style.border} ${
        t.visible ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 -translate-y-2 scale-95'
      }`}
    >
      {/* Left status accent bar */}
      <span className={`absolute left-0 top-0 bottom-0 w-1 ${style.bar}`} aria-hidden="true" />

      {/* Status icon or custom icon */}
      <div className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${style.iconWrap}`}>
        {t.icon ? (
          <span className="text-sm leading-none">{t.icon}</span>
        ) : t.type === 'loading' ? (
          <span className="w-4 h-4 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
        ) : StatusIcon ? (
          <StatusIcon className="w-4 h-4" />
        ) : null}
      </div>

      {/* Message */}
      <div className="flex-1 min-w-0 pt-0.5 text-[13px] font-medium leading-snug text-slate-800 dark:text-dk-text break-words">
        {resolveValue(t.message, t)}
      </div>

      {/* Dismiss button */}
      {t.type !== 'loading' && (
        <button
          type="button"
          onClick={() => toast.dismiss(t.id)}
          className="p-1 rounded-lg text-slate-400 dark:text-dk-muted hover:text-slate-600 dark:hover:text-dk-text hover:bg-slate-100 dark:hover:bg-dk-inset transition-colors shrink-0"
          aria-label="Đóng thông báo"
        >
          <HiX className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

/**
 * Toaster toàn hệ thống: đồng bộ light/dark theme (`dk-*`), thanh nhấn trạng thái,
 * icon rõ ràng và nút đóng nhanh cho mọi lệnh `toast.*`.
 */
const SystemToaster = () => (
  <Toaster
    position="top-right"
    gutter={10}
    containerStyle={{
      top: 16,
      right: 16,
      zIndex: 999999,
    }}
    toastOptions={{
      duration: 3500,
      success: { duration: 3200 },
      error: { duration: 4800 },
    }}
  >
    {(t) => <ToastCard t={t} />}
  </Toaster>
);

export default SystemToaster;
