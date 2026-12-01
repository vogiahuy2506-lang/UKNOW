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
import ConsentAgreementText from './ConsentAgreementText';

/**
 * Modal đồng ý điều khoản & xử lý dữ liệu cá nhân (Nghị định 330/2026/NĐ-CP).
 *
 * 🔴 QUYẾT ĐỊNH 12/09/2026: BẮT BUỘC, KHÔNG CÓ "ĐỂ SAU".
 * - Bắt buộc đồng ý mới được tiếp tục sử dụng app.
 * - Không đóng được: không có nút "Để sau", bấm overlay không tắt, không bắt phím Escape.
 * - Không đồng ý → đăng xuất; muốn xoá tài khoản → liên hệ hỗ trợ (app chưa có tự xoá).
 * - Tự động hiển thị lại khi văn bản pháp lý đổi phiên bản (isOutdated = true).
 *
 * @param {{ isOpen: boolean, onConsented?: () => void, onDecline?: () => Promise<void> | void, isOutdated?: boolean }} props
 */
const ConsentRequiredModal = ({ isOpen, onConsented, onDecline, isOutdated = false }) => {
  const { t } = useI18n();
  // Một ô đồng ý cho cả 3 văn bản (payload vẫn gửi đủ terms/privacy/dpa để backend ghi từng bằng chứng)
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
        className="w-full max-w-lg rounded-2xl overflow-hidden bg-white dark:bg-dk-raised border border-gray-200/80 dark:border-dk-border shadow-2xl dark:shadow-[0_25px_60px_-15px_rgba(0,0,0,0.9)] max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top brand accent bar */}
        <div className="h-1.5 w-full bg-gradient-to-r from-orange-500 via-amber-500 to-orange-600" />

        {/* Header */}
        <div className="px-6 pt-6 pb-5 bg-gradient-to-b from-orange-50/70 to-white dark:from-orange-950/20 dark:to-dk-raised border-b border-gray-100 dark:border-dk-border">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-lg shadow-orange-500/25 flex items-center justify-center shrink-0">
              <HiOutlineShieldCheck className="w-6 h-6" />
            </div>
            <div className="min-w-0 pt-0.5">
              <h2
                id="consent-required-title"
                className="text-lg font-bold text-gray-900 dark:text-dk-text tracking-tight leading-snug"
              >
                {title}
              </h2>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-5">
          {/* Legal context */}
          <p className="text-sm text-gray-600 dark:text-dk-text2 leading-relaxed">
            {t('consentRequired.description')}
          </p>

          {/* Interactive consent card */}
          <label
            className={`group flex items-start gap-3.5 p-4 rounded-xl border cursor-pointer select-none transition-all duration-200 ${
              agreed
                ? 'border-orange-400 bg-orange-50/70 dark:border-orange-500/60 dark:bg-orange-950/25 shadow-sm'
                : 'border-gray-200 bg-gray-50/70 hover:border-orange-300 hover:bg-orange-50/30 dark:border-dk-border dark:bg-dk-surface/60 dark:hover:border-orange-500/40'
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
                className={`w-5 h-5 rounded-md border-2 flex items-center justify-center transition-all duration-150 peer-focus-visible:ring-2 peer-focus-visible:ring-orange-500/40 peer-focus-visible:ring-offset-2 dark:peer-focus-visible:ring-offset-dk-raised ${
                  agreed
                    ? 'bg-orange-500 border-orange-500 text-white shadow-sm shadow-orange-500/30'
                    : 'bg-white dark:bg-dk-surface border-gray-300 dark:border-dk-border-strong group-hover:border-orange-400'
                }`}
              >
                {agreed && <HiCheck className="w-3.5 h-3.5 stroke-[2.5]" />}
              </span>
            </span>
            <span className="text-sm text-gray-700 dark:text-dk-text leading-relaxed">
              <ConsentAgreementText />
            </span>
          </label>

          {/* Error alert */}
          {error && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-start gap-2.5 text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200/80 dark:border-red-900/50 rounded-xl px-3.5 py-2.5"
            >
              <HiOutlineExclamationCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </motion.div>
          )}

          {/* Actions */}
          <div className="space-y-2.5 pt-1">
            <button
              type="submit"
              className="w-full h-11 px-4 rounded-xl font-semibold text-sm text-white bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-600 hover:to-orange-700 active:scale-[0.99] shadow-md shadow-orange-500/20 disabled:opacity-50 disabled:shadow-none disabled:cursor-not-allowed transition-all duration-150 flex items-center justify-center gap-2"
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
              className="w-full h-10 px-4 rounded-xl font-medium text-sm text-gray-600 dark:text-dk-text2 bg-white dark:bg-dk-surface border border-gray-200 dark:border-dk-border hover:bg-gray-50 hover:text-gray-900 dark:hover:bg-dk-raised dark:hover:text-dk-text disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-150 flex items-center justify-center gap-2"
              onClick={handleDecline}
              disabled={loading || declining}
            >
              <HiOutlineLogout className="w-4 h-4" />
              <span>{declining ? t('consentRequired.loggingOut') : t('consentRequired.declineAndLogout')}</span>
            </button>
          </div>

          {/* Footer support link */}
          <div className="pt-3 border-t border-gray-100 dark:border-dk-border">
            <p className="text-xs text-center text-gray-500 dark:text-dk-text2">
              {t('consentRequired.disagreePrompt')}{' '}
              <a
                href="/contact"
                className="text-orange-600 dark:text-orange-400 hover:underline font-medium"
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
