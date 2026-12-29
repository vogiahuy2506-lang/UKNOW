import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  HiOutlineGift,
  HiOutlineCheckCircle,
  HiOutlineCalendar,
  HiOutlineX,
  HiOutlineArrowRight,
} from 'react-icons/hi';
import { useI18n } from '../../../i18n';
import { appPath } from '../../../utils/hostMode';

/**
 * Modal chào mừng và thông báo kích hoạt gói dùng thử cho tài khoản mới.
 */
const TrialWelcomeModal = ({ isOpen, trial, onClose }) => {
  const { t } = useI18n();
  const navigate = useNavigate();

  if (!isOpen || !trial) return null;

  const durationDays = trial.durationDays != null ? trial.durationDays : 10;
  const expiresText = trial.expiresAt
    ? new Date(trial.expiresAt).toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : '';

  const handleViewPlans = () => {
    onClose();
    navigate(appPath('/billing'));
  };

  const benefits = [];
  if (trial.messagesPerPeriod && Number(trial.messagesPerPeriod) > 0) {
    benefits.push(t('trialWelcome.featureMessages', { count: trial.messagesPerPeriod }));
  }
  if (trial.aiCreditsPerPeriod && Number(trial.aiCreditsPerPeriod) > 0) {
    benefits.push(t('trialWelcome.featureAiCredits', { count: trial.aiCreditsPerPeriod }));
  }
  if (trial.maxChatbots && Number(trial.maxChatbots) > 0) {
    benefits.push(t('trialWelcome.featureChatbot', { count: trial.maxChatbots }));
  } else if (trial.maxChatbots === 0 || trial.maxChatbots == null) {
    benefits.push(t('trialWelcome.featureChatbotUnlimited'));
  }

  return createPortal(
    <div
      className="modal-overlay z-50 flex items-center justify-center p-4 bg-[#2C2825]/45 backdrop-blur-sm fixed inset-0"
      onClick={onClose}
    >
      <div
        className="modal-content modal-content-animate relative w-full max-w-lg bg-white dark:bg-dk-surface rounded-3xl shadow-[0_24px_64px_-20px_rgba(44,40,37,0.28)] border border-[#ECE6DC] dark:border-dk-border overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1 bg-[#E85A1B]" />

        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-full text-[#78726A] dark:text-dk-muted hover:text-[#2C2825] dark:hover:text-dk-text hover:bg-[#F4EFE6] dark:hover:bg-dk-raised transition-colors"
          aria-label={t('common.close') || 'Đóng'}
        >
          <HiOutlineX className="w-4 h-4" />
        </button>

        <div className="p-6 sm:p-8">
          <div className="flex flex-col items-center text-center">
            <div className="w-14 h-14 rounded-2xl bg-[#FFF3EC] dark:bg-orange-950/40 border border-[#F5D6C3] dark:border-orange-800 flex items-center justify-center text-[#E85A1B] dark:text-orange-400 mb-4">
              <HiOutlineGift className="w-7 h-7" />
            </div>

            <h2 className="font-editorial text-2xl font-semibold text-[#2C2825] dark:text-dk-text tracking-[-0.02em] mb-1.5">
              {t('trialWelcome.title')}
            </h2>
            <p className="text-sm text-[#66625B] dark:text-dk-text2 max-w-sm mb-5 leading-relaxed">
              {t('trialWelcome.subtitle')}
            </p>

            {/* Trial Plan Badge Card */}
            <div className="w-full bg-[#FBF8F3] dark:bg-orange-950/30 border border-[#ECE6DC] dark:border-orange-800 rounded-2xl p-4 mb-5 text-left">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider bg-[#E85A1B] text-white rounded-full">
                    {trial.planName || t('trialWelcome.planLabel')}
                  </span>
                  <span className="text-sm font-semibold text-[#2C2825] dark:text-dk-text">
                    {t('trialWelcome.duration', { days: durationDays })}
                  </span>
                </div>
              </div>

              {expiresText && (
                <div className="flex items-center gap-1.5 text-xs text-[#66625B] dark:text-dk-text2 mt-1">
                  <HiOutlineCalendar className="w-4 h-4 text-[#E85A1B] dark:text-orange-400 shrink-0" />
                  <span>{t('trialWelcome.expiresOn', { date: expiresText })}</span>
                </div>
              )}
            </div>

            {benefits.length > 0 && (
              <div className="w-full text-left mb-6">
                <h4 className="text-[11px] font-mono uppercase tracking-[0.1em] text-[#78726A] dark:text-dk-muted mb-3">
                  {t('trialWelcome.highlightTitle')}
                </h4>
                <ul className="space-y-2.5">
                  {benefits.map((benefit, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 text-sm text-[#2C2825] dark:text-dk-text">
                      <HiOutlineCheckCircle className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>{benefit}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row items-center gap-2.5 w-full pt-2">
              <button
                type="button"
                onClick={handleViewPlans}
                className="w-full sm:w-1/2 px-5 py-2.5 text-sm font-semibold text-[#524E47] dark:text-dk-text bg-white dark:bg-dk-raised hover:bg-[#F4EFE6] dark:hover:bg-dk-strong border border-[#E5DDD0] dark:border-dk-border rounded-full transition-colors flex items-center justify-center gap-1.5"
              >
                <span>{t('trialWelcome.viewPlans')}</span>
                <HiOutlineArrowRight className="w-4 h-4 text-[#78726A] dark:text-dk-text2" />
              </button>

              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-1/2 px-5 py-2.5 text-sm font-semibold text-white bg-[#E85A1B] hover:bg-[#D14C12] rounded-full shadow-[0_8px_20px_-8px_rgba(232,90,27,0.5)] transition-colors flex items-center justify-center gap-1.5"
              >
                <span>{t('trialWelcome.startNow')}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default TrialWelcomeModal;
