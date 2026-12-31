import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { HiOutlineArrowCircleUp, HiOutlineClipboardList, HiOutlineX } from 'react-icons/hi';
import { useUpgradeModalStore } from '../../stores/upgradeModalStore';
import { appPath } from '../../utils/hostMode';
import PricingSection from '../../pages/public/components/PricingSection';

export default function UpgradePlanModal() {
  const open = useUpgradeModalStore((s) => s.open);
  const closeUpgradeModal = useUpgradeModalStore((s) => s.closeUpgradeModal);
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') closeUpgradeModal();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, closeUpgradeModal]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-5 bg-black/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Nâng cấp gói dịch vụ"
      onClick={closeUpgradeModal}
    >
      <div
        className="w-full max-w-6xl max-h-[90vh] rounded-3xl bg-[#FBF8F3] dark:bg-dk-bg border border-[#ECE6DC] dark:border-dk-border shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Compact Warm Editorial Modal Header */}
        <div className="px-5 sm:px-7 py-4 bg-white dark:bg-dk-surface border-b border-[#ECE6DC] dark:border-dk-border flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#FFF4EE] dark:bg-orange-950/40 border border-[#F5D6C6] dark:border-orange-900/50 text-[#E85A1B] flex items-center justify-center shrink-0">
              <HiOutlineArrowCircleUp className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-[#2C2825] dark:text-dk-text truncate">
                Nâng cấp gói dịch vụ
              </h2>
              <p className="text-xs text-[#6B635B] dark:text-dk-text2 truncate">
                Chọn gói phù hợp nhu cầu — dữ liệu, khách hàng và kịch bản hiện tại luôn được giữ nguyên.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                closeUpgradeModal();
                navigate(appPath('/billing'));
              }}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-raised hover:bg-[#F3ECE1] dark:hover:bg-dk-strong text-xs font-semibold text-[#2C2825] dark:text-dk-text transition-colors"
            >
              <HiOutlineClipboardList className="w-4 h-4 text-[#E85A1B]" />
              <span>Quản lý gói & Hoá đơn</span>
            </button>
            <button
              type="button"
              onClick={closeUpgradeModal}
              aria-label="Đóng"
              className="w-9 h-9 rounded-full border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-raised hover:bg-[#F3ECE1] dark:hover:bg-dk-strong text-[#6B635B] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text flex items-center justify-center transition-colors"
            >
              <HiOutlineX className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Pricing Body */}
        <div className="flex-1 overflow-y-auto px-1 sm:px-2 py-4">
          <PricingSection embedded compact onBeforeNavigate={closeUpgradeModal} />
        </div>
      </div>
    </div>,
    document.body
  );
}
