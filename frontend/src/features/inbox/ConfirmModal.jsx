import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { HiOutlineExclamation } from 'react-icons/hi';
import { useI18n } from '../../i18n';

const ConfirmModal = ({ isOpen, title, message, onConfirm, onCancel, confirmText, cancelText, danger = false }) => {
  const { t } = useI18n();
  const modalRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      setTimeout(() => modalRef.current?.focus(), 50);
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onCancel?.();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-[#E85A1B]/45 backdrop-blur-sm" onClick={onCancel} />
      <div
        ref={modalRef}
        tabIndex={-1}
        className="relative bg-white dark:bg-dk-surface rounded-3xl shadow-[0_24px_64px_-20px_rgba(20,20,19,0.28)] border border-[#ECE6DC] dark:border-dk-border w-full max-w-md overflow-hidden modal-content-animate"
        role="dialog"
        aria-modal="true"
      >
        <div className="p-6">
          <div className="flex items-start gap-4">
            <div className={`flex-shrink-0 w-11 h-11 rounded-2xl border flex items-center justify-center ${
              danger
                ? 'bg-rose-50 border-rose-200/80 dark:bg-rose-950/50 dark:border-rose-800/60'
                : 'bg-[#FEF3C7] border-[#FDE68A] dark:bg-orange-950/50 dark:border-orange-800/60'
            }`}>
              <HiOutlineExclamation className={`w-5 h-5 ${danger ? 'text-rose-600 dark:text-rose-400' : 'text-[#E85A1B] dark:text-orange-300'}`} />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="font-editorial text-lg font-semibold text-[#2C2825] dark:text-dk-text leading-snug">{title}</h3>
              {message && <p className="mt-2 text-sm text-[#66625B] dark:text-dk-text2 leading-relaxed">{message}</p>}
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-2.5 px-6 py-4 bg-[#FBF8F3] dark:bg-dk-raised/60 border-t border-[#F0EAE0] dark:border-dk-border">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs sm:text-sm font-semibold text-[#524E47] dark:text-dk-text bg-white dark:bg-dk-surface border border-[#E5DDD0] dark:border-dk-border rounded-full hover:bg-[#F4EFE6] dark:hover:bg-dk-raised transition-colors"
          >
            {cancelText || t('common.cancel') || 'Hủy'}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-5 py-2 text-xs sm:text-sm font-semibold text-white rounded-full transition-colors ${
              danger
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-[#E85A1B] hover:bg-[#D14C12]'
            }`}
          >
            {confirmText || t('common.confirm') || 'Xác nhận'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ConfirmModal;
