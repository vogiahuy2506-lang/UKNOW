import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  HiOutlineClock,
  HiOutlineExclamation,
  HiOutlineShieldExclamation,
  HiOutlineX,
  HiOutlineArrowRight,
} from 'react-icons/hi';
import { useI18n } from '../../../i18n';
import { appPath, marketingUrl } from '../../../utils/hostMode';

/**
 * Modal cảnh báo sắp hết hạn / đã hết hạn gói dịch vụ (PR-1).
 * Thiết kế có nút đóng (không chặn người dùng), hỗ trợ 3 giọng thông báo theo thứ tự:
 * 1. Đã hết hạn (isFullyExpired || planRevokedAfterExpiry)
 * 2. Đang trong ân hạn (isInGracePeriod)
 * 3. Sắp hết hạn trong <= 3 ngày (daysUntilExpiry <= 3)
 *
 * Chế độ `locked` (cổng khoá gói hết hạn, PLAN_CONG_KHOA_GOI_HET_HAN_2026-10-11): server đã chặn
 * (403 PLAN_EXPIRED / NO_ACTIVE_PLAN) nên modal KHÔNG đóng được — không nút X, click nền không đóng,
 * không "Để sau". Luôn dùng giọng "đã hết hạn" (kể cả khi `billingStatus` chưa nạp hoặc tài khoản
 * không có gói), nút chính dẫn tới gia hạn (chủ) hoặc bảng giá (nhân viên).
 *
 * @param {{
 *   isOpen: boolean,
 *   billingStatus: object|null,
 *   onClose: () => void,
 *   locked?: boolean,
 *   isEmployee?: boolean
 * }} props
 */
const PlanExpiryModal = ({ isOpen, billingStatus, onClose, locked = false, isEmployee = false }) => {
  const { t } = useI18n();
  const navigate = useNavigate();

  if (!isOpen || (!billingStatus && !locked)) return null;

  const status = billingStatus || {};
  const isExpired = locked || Boolean(status.isFullyExpired || status.planRevokedAfterExpiry);
  const isInGrace = Boolean(status.isInGracePeriod);
  const daysUntilExpiry = typeof status.daysUntilExpiry === 'number' ? status.daysUntilExpiry : null;
  const isExpiringSoon = daysUntilExpiry !== null && daysUntilExpiry <= 3 && daysUntilExpiry > 0;

  // Xác định cấu hình hiển thị theo đúng thứ tự bảng 3.3 của plan
  let config = null;

  if (isExpired) {
    config = {
      title: t('planExpiryModal.expiredTitle'),
      description: locked
        ? t(isEmployee ? 'planExpiryModal.lockedEmployeeDesc' : 'planExpiryModal.lockedDesc')
        : t('planExpiryModal.expiredDesc'),
      badge: t('planExpiryModal.badgeExpired'),
      badgeClass: 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800',
      iconContainerClass: 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800',
      Icon: HiOutlineShieldExclamation,
    };
  } else if (isInGrace) {
    const graceDays = status.graceDaysLeft != null ? status.graceDaysLeft : 1;
    config = {
      title: t('planExpiryModal.graceTitle'),
      description: t('planExpiryModal.graceDesc', { days: graceDays }),
      badge: t('planExpiryModal.badgeGrace'),
      badgeClass: 'bg-[#FEF3C7] dark:bg-amber-950/40 text-[#9A3412] dark:text-amber-300 border-[#FDE68A] dark:border-amber-800',
      iconContainerClass: 'bg-[#FEF3C7] dark:bg-amber-950/40 text-[#E85A1B] dark:text-amber-400 border-[#FDE68A] dark:border-amber-800',
      Icon: HiOutlineClock,
    };
  } else if (isExpiringSoon) {
    config = {
      title: t('planExpiryModal.expiringTitle'),
      description: t('planExpiryModal.expiringDesc', { days: daysUntilExpiry }),
      badge: t('planExpiryModal.badgeExpiring'),
      badgeClass: 'bg-[#FEF3C7] dark:bg-orange-950/40 text-[#9A3412] dark:text-orange-300 border-[#FDE68A] dark:border-orange-800',
      iconContainerClass: 'bg-[#FEF3C7] dark:bg-orange-950/40 text-[#E85A1B] dark:text-orange-400 border-[#FDE68A] dark:border-orange-800',
      Icon: HiOutlineExclamation,
    };
  } else {
    // Không thuộc diện cần hiển thị cảnh báo
    return null;
  }

  const handleUpgrade = () => {
    if (locked) {
      if (isEmployee) {
        const target = marketingUrl('/pricing');
        if (/^https?:\/\//i.test(target)) {
          window.location.href = target;
        } else {
          navigate(target);
        }
        return;
      }
      navigate(appPath('/billing'));
      return;
    }
    onClose();
    navigate(appPath('/billing'));
  };

  const handleSupport = () => {
    navigate(appPath('/support'));
  };

  const primaryLabel = locked
    ? t(isEmployee ? 'planExpiryModal.viewPricing' : 'planExpiryModal.renewNow')
    : t('planExpiryModal.upgradeNow');

  const { Icon } = config;

  return createPortal(
    <div
      className="modal-overlay z-50 flex items-center justify-center p-4 bg-[#141413]/45 backdrop-blur-sm fixed inset-0"
      onClick={locked ? undefined : onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="plan-expiry-modal-title"
    >
      <div
        className="modal-content modal-content-animate relative w-full max-w-md bg-white dark:bg-dk-surface rounded-3xl shadow-[0_24px_64px_-20px_rgba(20,20,19,0.28)] border border-[#ECE6DC] dark:border-dk-border overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button — chế độ khoá không có lối thoát ngoài gia hạn / hỗ trợ */}
        {!locked && (
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 p-2 rounded-full text-[#78726A] dark:text-dk-muted hover:text-[#141413] dark:hover:text-dk-text hover:bg-[#F4EFE6] dark:hover:bg-dk-raised transition-colors"
            aria-label={t('common.close') || 'Đóng'}
          >
            <HiOutlineX className="w-4 h-4" />
          </button>
        )}

        <div className="p-6 sm:p-7 text-center">
          {/* Header Icon */}
          <div className="flex justify-center mb-4">
            <div className={`w-14 h-14 rounded-2xl border flex items-center justify-center ${config.iconContainerClass}`}>
              <Icon className="w-7 h-7" />
            </div>
          </div>

          {/* Badge */}
          <div className="mb-2.5">
            <span className={`inline-flex items-center px-3 py-0.5 rounded-full text-[11px] font-semibold border ${config.badgeClass}`}>
              {config.badge}
            </span>
          </div>

          {/* Title */}
          <h2 id="plan-expiry-modal-title" className="font-editorial text-2xl font-semibold tracking-[-0.02em] text-[#141413] dark:text-dk-text mb-2">
            {config.title}
          </h2>

          {/* Description */}
          <p className="text-sm text-[#66625B] dark:text-dk-text2 leading-relaxed">
            {config.description}
          </p>
        </div>

        {/* Warm Editorial Footer Actions */}
        <div className="px-6 py-4 bg-[#FBF8F3] dark:bg-dk-raised/60 border-t border-[#F0EAE0] dark:border-dk-border flex flex-col sm:flex-row-reverse gap-2.5">
          <button
            type="button"
            onClick={handleUpgrade}
            className="w-full flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#E85A1B] hover:bg-[#D14C12] text-white text-sm font-semibold rounded-full transition-colors"
          >
            <span>{primaryLabel}</span>
            <HiOutlineArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={locked ? handleSupport : onClose}
            className="w-full sm:w-auto px-5 py-2.5 text-sm font-semibold text-[#524E47] dark:text-dk-text bg-white dark:bg-dk-surface hover:bg-[#F4EFE6] dark:hover:bg-dk-raised rounded-full transition-colors border border-[#E5DDD0] dark:border-dk-border"
          >
            {locked ? t('planExpiryModal.needSupport') : t('planExpiryModal.remindLater')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default PlanExpiryModal;
