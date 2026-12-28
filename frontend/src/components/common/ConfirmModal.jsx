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
    bg: 'bg-rose-50 dark:bg-rose-950/40 border-rose-200/80 dark:border-rose-800/60 text-rose-600 dark:text-rose-400',
    icon: HiOutlineTrash,
    btn: 'bg-rose-600 hover:bg-rose-700 text-white',
  },
  warning: {
    bg: 'bg-[#FEF3C7] dark:bg-amber-950/40 border-[#FDE68A] dark:border-amber-800/60 text-[#9A3412] dark:text-amber-300',
    icon: HiOutlineExclamation,
    btn: 'bg-[#E85A1B] hover:bg-[#D14C12] text-white',
  },
  primary: {
    bg: 'bg-[#FEF3C7] dark:bg-orange-950/40 border-[#FDE68A] dark:border-orange-800/60 text-[#E85A1B] dark:text-orange-300',
    icon: HiOutlineInformationCircle,
    btn: 'bg-[#E85A1B] hover:bg-[#D14C12] text-white',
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
        className="w-full max-w-md overflow-hidden p-0 rounded-3xl border border-[#ECE6DC] dark:border-dk-border shadow-[0_24px_64px_-20px_rgba(20,20,19,0.28)]"
      >
        <div className="p-6">
          <div className="flex items-start gap-4">
            <div
              className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${iconConfig.bg}`}
            >
              <IconComponent className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1 pt-0.5">
              <DialogTitle className="font-editorial text-lg font-semibold text-[#2C2825] dark:text-dk-text leading-snug">
                {title}
              </DialogTitle>
              {message && (
                <DialogDescription className="mt-2 text-sm text-[#66625B] dark:text-dk-text2 leading-relaxed whitespace-pre-line">
                  {message}
                </DialogDescription>
              )}
            </div>
          </div>
        </div>

        <div className="px-6 py-4 bg-[#FBF8F3] dark:bg-dk-raised/60 border-t border-[#F0EAE0] dark:border-dk-border flex items-center justify-end gap-2.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={onCancel}
            disabled={isLoading}
            className="px-4 py-2 rounded-full text-xs sm:text-sm font-semibold text-[#524E47] dark:text-dk-text bg-white dark:bg-dk-surface border border-[#E5DDD0] dark:border-dk-border hover:bg-[#F4EFE6] dark:hover:bg-dk-raised transition-colors disabled:opacity-50 cursor-pointer"
          >
            {cancelText || defaultCancel}
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={onConfirm}
            disabled={isLoading}
            className={`inline-flex items-center justify-center gap-2 px-5 py-2 rounded-full text-xs sm:text-sm font-semibold transition-all disabled:opacity-50 cursor-pointer ${iconConfig.btn}`}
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
