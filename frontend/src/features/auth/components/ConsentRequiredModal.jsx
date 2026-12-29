import { useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import {
  HiOutlineShieldCheck,
  HiOutlineExclamationCircle,
  HiOutlineLogout,
  HiCheck,
  HiArrowRight,
} from 'react-icons/hi';
import { submitUserConsents } from '../services/authApi.service';
import { useI18n } from '../../../i18n';
import { marketingUrl } from '../../../utils/hostMode';
import ConsentAgreementText from './ConsentAgreementText';

/**
 * Modal đồng ý điều khoản & xử lý dữ liệu cá nhân (Nghị định 330/2026/NĐ-CP).
 * Bắt buộc đồng ý mới được tiếp tục sử dụng app; không có nút "Để sau".
 */
const ConsentRequiredModal = ({ isOpen, onConsented, onDecline, isOutdated = false }) => {
  const { t } = useI18n();
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleDecline = async () => {
    setDeclining(true);
    try {
      await onDecline?.();
    } finally {
      setDeclining(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!agreed) {
      setError(t('consentRequired.validationRequired'));
      return;
    }

    setLoading(true);
    try {
      const res = await submitUserConsents({
        terms: agreed,
        privacy: agreed,
        dpa: agreed,
      });

      if (res.success) {
        onConsented?.();
      } else {
        setError(res.message || res.error || t('consentRequired.failed'));
      }
    } catch (err) {
      setError(err?.response?.data?.message || err?.response?.data?.error || t('consentRequired.errorOccurred'));
    } finally {
      setLoading(false);
    }
  };

  const title = isOutdated ? t('consentRequired.titleOutdated') : t('consentRequired.title');

  return createPortal(
    <div className="modal-overlay p-4">
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="consent-required-title"
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-lg rounded-3xl overflow-hidden bg-white dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border shadow-[0_24px_64px_-20px_rgba(44,40,37,0.28)] max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top brand accent bar */}
        <div className="h-1 w-full bg-[#E85A1B]" />

        {/* Header */}
        <div className="px-6 pt-6 pb-5 bg-[#FBF8F3] dark:bg-dk-surface border-b border-[#ECE6DC] dark:border-dk-border">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-2xl bg-[#FFF3EC] border border-[#F5D6C3] text-[#E85A1B] dark:bg-orange-950/50 dark:border-orange-800/60 dark:text-orange-300 flex items-center justify-center shrink-0">
              <HiOutlineShieldCheck className="w-6 h-6" />
            </div>
            <div className="min-w-0 pt-0.5">
              <h2
                id="consent-required-title"
                className="font-editorial text-xl font-semibold text-[#2C2825] dark:text-dk-text tracking-[-0.02em] leading-snug"
              >
                {title}
              </h2>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-5">
          <p className="text-sm text-[#66625B] dark:text-dk-text2 leading-relaxed">
            {t('consentRequired.description')}
          </p>

          <label
            className={`group flex items-start gap-3.5 p-4 rounded-2xl border cursor-pointer select-none transition-all duration-200 ${
              agreed
                ? 'border-[#E85A1B]/50 bg-[#FFF7ED] dark:border-orange-500/60 dark:bg-orange-950/25'
                : 'border-[#E5DDD0] bg-[#FBF8F3]/60 hover:border-[#E85A1B]/40 hover:bg-[#FFF7ED]/50 dark:border-dk-border dark:bg-dk-surface/60'
            }`}
          >
            <span className="relative flex items-center justify-center shrink-0 mt-0.5">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => {
                  setAgreed(e.target.checked);
                  setError('');
                }}
                className="sr-only peer"
              />
              <span
                aria-hidden="true"
                className={`w-5 h-5 rounded-md border-2 flex items-center justify-center transition-all duration-150 ${
                  agreed
                    ? 'bg-[#E85A1B] border-[#E85A1B] text-white'
                    : 'bg-white dark:bg-dk-surface border-[#D9CFC0] dark:border-dk-border-strong group-hover:border-[#E85A1B]'
                }`}
              >
                {agreed && <HiCheck className="w-3.5 h-3.5 stroke-[2.5]" />}
              </span>
            </span>
            <span className="text-sm text-[#2C2825] dark:text-dk-text leading-relaxed">
              <ConsentAgreementText />
            </span>
          </label>

          {error && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-start gap-2.5 text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200/80 dark:border-red-900/50 rounded-2xl px-3.5 py-2.5"
            >
              <HiOutlineExclamationCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </motion.div>
          )}

          <div className="space-y-2.5 pt-1">
            <button
              type="submit"
              className="w-full h-11 px-4 rounded-full font-semibold text-sm text-white bg-[#E85A1B] hover:bg-[#D14C12] active:scale-[0.99] shadow-[0_8px_20px_-8px_rgba(232,90,27,0.5)] disabled:opacity-50 disabled:shadow-none disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
              disabled={loading || declining || !agreed}
            >
              {loading ? (
                <>
                  <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                  <span>{t('consentRequired.saving')}</span>
                </>
              ) : (
                <>
                  <span>{t('consentRequired.submit')}</span>
                  <HiArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            <button
              type="button"
              className="w-full h-10 px-4 rounded-full font-semibold text-sm text-[#66625B] dark:text-dk-text2 bg-white dark:bg-dk-surface border border-[#E5DDD0] dark:border-dk-border hover:bg-[#F4EFE6] hover:text-[#2C2825] dark:hover:bg-dk-raised dark:hover:text-dk-text disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
              onClick={handleDecline}
              disabled={loading || declining}
            >
              <HiOutlineLogout className="w-4 h-4" />
              <span>{declining ? t('consentRequired.loggingOut') : t('consentRequired.declineAndLogout')}</span>
            </button>
          </div>

          <div className="pt-3 border-t border-[#F0EAE0] dark:border-dk-border">
            <p className="text-xs text-center text-[#78726A] dark:text-dk-text2">
              {t('consentRequired.disagreePrompt')}{' '}
              <a
                href={marketingUrl('/contact')}
                className="text-[#E85A1B] dark:text-orange-400 hover:underline font-semibold"
              >
                {t('consentRequired.accountSettingsLink')}
              </a>
            </p>
          </div>
        </form>
      </motion.div>
    </div>,
    document.body,
  );
};

export default ConsentRequiredModal;
