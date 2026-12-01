import { useEffect } from 'react';
import { HiOutlineExclamation, HiOutlineTrash, HiOutlineInformationCircle } from 'react-icons/hi';
import { motion } from 'motion/react';
import { useI18n } from '../../i18n';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../animate-ui/primitives/Dialog';

function useSafeI18n() {
  try {
    return useI18n();
  } catch {
    return { t: (k) => k };
  }
}

const VARIANT_CONFIG = {
  danger: {
    bg: 'bg-rose-50 dark:bg-rose-950/40 border-rose-100 dark:border-rose-800 text-rose-600 dark:text-rose-400',
    icon: HiOutlineTrash,
    btn: 'bg-rose-600 hover:bg-rose-700 text-white shadow-rose-600/20',
  },
  warning: {
    bg: 'bg-amber-50 dark:bg-amber-950/40 border-amber-100 dark:border-amber-800 text-amber-600 dark:text-amber-400',
    icon: HiOutlineExclamation,
    btn: 'bg-amber-600 hover:bg-amber-700 text-white shadow-amber-600/20',
  },
  primary: {
    bg: 'bg-primary-50 dark:bg-primary-950/40 border-primary-100 dark:border-primary-800 text-primary-600 dark:text-primary-400',
    icon: HiOutlineInformationCircle,
    btn: 'bg-primary-600 hover:bg-primary-700 text-white shadow-primary-600/20',
  },
};

/**
 * Modal xác nhận hành động chuẩn hoá cho toàn bộ hệ thống (xóa, ngắt kết nối, thao tác nguy hiểm).
 * Thay thế cho window.confirm() mặc định của trình duyệt.
 */
export default function ConfirmModal({
  isOpen,
  title,
  message,
  onConfirm,
  onCancel,
  confirmText,
  cancelText,
  variant = 'danger', // 'danger' | 'warning' | 'primary'
  isLoading = false,
}) {
  const { t } = useSafeI18n();
  const defaultCancel = (t('common.cancel') !== 'common.cancel' ? t('common.cancel') : null) || 'Hủy';
  const defaultConfirm = (t('common.confirm') !== 'common.confirm' ? t('common.confirm') : null) || 'Xác nhận';

  const iconConfig = VARIANT_CONFIG[variant] || VARIANT_CONFIG.danger;
  const IconComponent = iconConfig.icon;

  // Giữ tương thích với các caller/test dispatch Escape trên `window` (Radix nghe trên `document`).
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleWindowKeyDown = (e) => {
      if (e.key === 'Escape' && !isLoading) {
        onCancel?.();
      }
    };
    window.addEventListener('keydown', handleWindowKeyDown);
    return () => window.removeEventListener('keydown', handleWindowKeyDown);
  }, [isOpen, isLoading, onCancel]);

  return (
    <Dialog
      open={Boolean(isOpen)}
      onOpenChange={(open) => {
        if (!open && !isLoading) onCancel?.();
      }}
    >
      <DialogContent
        showCloseButton={false}
        data-testid="confirm-modal"
        onEscapeKeyDown={(e) => {
          if (isLoading) e.preventDefault();
        }}
        onPointerDownOutside={(e) => {
          if (isLoading) e.preventDefault();
        }}
        className="w-full max-w-md overflow-hidden p-0 rounded-2xl border border-slate-200/90 dark:border-dk-border/90 shadow-2xl"
      >
        <div className="p-6">
          <div className="flex items-start gap-4">
            <div
              className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 shadow-xs ${iconConfig.bg}`}
            >
              <IconComponent className="w-6 h-6" />
            </div>
            <div className="min-w-0 flex-1 pt-0.5">
              <DialogTitle className="text-base sm:text-lg font-bold text-slate-900 dark:text-dk-text leading-snug">
                {title}
              </DialogTitle>
              {message && (
                <DialogDescription className="mt-2 text-sm text-slate-600 dark:text-dk-text2 leading-relaxed whitespace-pre-line">
                  {message}
                </DialogDescription>
              )}
            </div>
          </div>
        </div>

        <div className="px-6 py-4 bg-slate-50/80 dark:bg-dk-raised/80 border-t border-slate-100 dark:border-dk-border flex items-center justify-end gap-2.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={onCancel}
            disabled={isLoading}
            className="px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-700 dark:text-dk-text bg-white dark:bg-dk-surface border border-slate-200 dark:border-dk-border hover:bg-slate-50 dark:hover:bg-dk-raised transition-colors shadow-2xs disabled:opacity-50 cursor-pointer"
          >
            {cancelText || defaultCancel}
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={onConfirm}
            disabled={isLoading}
            className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold shadow-md transition-all disabled:opacity-50 cursor-pointer ${iconConfig.btn}`}
          >
            {isLoading && (
              <span className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
            )}
            <span>{confirmText || defaultConfirm}</span>
          </motion.button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
