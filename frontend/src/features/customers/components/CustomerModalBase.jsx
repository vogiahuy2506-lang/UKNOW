import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { HiOutlineX } from 'react-icons/hi';
import { useI18n } from '../../../i18n';

/**
 * @param {object} props
 * @param {object} [props.contentStyle] ghi đè kích thước khung (mặc định 80vw x 80vh, tối đa 1100px) —
 *   form nhỏ truyền { maxWidth: '520px', height: 'auto', maxHeight: '90vh' }.
 */
const BaseModal = ({ isOpen, onClose, title, children, contentStyle }) => {
  const { t } = useI18n();
  const closeBtnRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    const handler = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      requestAnimationFrame(() => closeBtnRef.current?.focus());
    }
    return () => { document.body.style.overflow = ''; };
  }, [isOpen]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="modal-content-animate relative flex flex-col bg-white dark:bg-dk-surface rounded-3xl shadow-[0_24px_64px_-20px_rgba(20,20,19,0.28)] border border-[#ECE6DC] dark:border-dk-border overflow-hidden"
        style={{ width: '92vw', maxWidth: '1100px', height: '82vh', ...contentStyle }}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#F0EAE0] dark:border-dk-border shrink-0 bg-white dark:bg-dk-surface">
          <h2 className="font-editorial text-lg sm:text-xl font-semibold text-[#141413] dark:text-dk-text truncate pr-4">{title}</h2>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-[#F4EFE6] dark:hover:bg-dk-raised text-[#78726A] hover:text-[#141413] dark:text-dk-text2 dark:hover:text-dk-text transition-colors shrink-0"
            aria-label={t('common.close')}
          >
            <HiOutlineX className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default BaseModal;
