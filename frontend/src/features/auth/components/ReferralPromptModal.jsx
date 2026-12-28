import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { HiOutlineGift, HiOutlineInformationCircle } from 'react-icons/hi';
import { bindReferrer } from '../services/authApi.service';
import { useI18n } from '../../../i18n';

/**
 * Modal nhắc nhập mã giới thiệu (Affiliate) ngay sau khi đăng ký tài khoản.
 *
 * Quy tắc nghiệp vụ (yêu cầu sếp):
 * - Chỉ cho nhập 1 lần lúc mới đăng ký (trong 24h đầu, sau các bước đổi mk / đồng ý / SĐT).
 * - Nếu bấm "Bỏ qua / Tôi không có mã", vĩnh viễn không hỏi lại và không cho nhập lại trong trang cá nhân.
 *
 * @param {{ isOpen: boolean, onClose: () => void, onSuccess: (updatedData: any) => void }} props
 */
const ReferralPromptModal = ({ isOpen, onClose, onSuccess }) => {
  const { t } = useI18n();
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setCode('');
      setError('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCodeChange = (e) => {
    setCode(e.target.value.toUpperCase().replace(/\s+/g, ''));
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) {
      setError(t('referralPromptModal.invalidCode'));
      return;
    }

    setLoading(true);
    setError('');
    try {
      const res = await bindReferrer({ referralCode: cleanCode });
      if (res?.success) {
        onSuccess?.(res.data);
      } else {
        setError(res?.message || t('referralPromptModal.failed'));
      }
    } catch (err) {
      const errCode = err?.response?.data?.code;
      const errMsg = err?.response?.data?.message;

      if (errCode === 'SELF_REFERRAL') {
        setError(t('referralPromptModal.selfReferral'));
      } else if (errCode === 'ALREADY_REFERRED') {
        setError(t('referralPromptModal.alreadyReferred'));
      } else if (errCode === 'REFERRAL_EXPIRED') {
        setError(t('referralPromptModal.timeExpired'));
      } else if (errCode === 'INVALID_REFERRAL_CODE') {
        setError(t('referralPromptModal.invalidCode'));
      } else {
        setError(errMsg || t('referralPromptModal.failed'));
      }
    } finally {
      setLoading(false);
    }
  };

  return createPortal(
    <div className="modal-overlay" onClick={loading ? undefined : onClose}>
      <div
        className="modal-content modal-content-animate w-full max-w-md mx-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-6 py-4 border-b border-[#F0EAE0] dark:border-dk-border">
          <div className="w-9 h-9 rounded-2xl bg-[#FEF3C7] dark:bg-amber-950/40 border border-[#FDE68A] dark:border-amber-800/50 text-[#E85A1B] dark:text-amber-300 flex items-center justify-center flex-shrink-0">
            <HiOutlineGift className="w-5 h-5" />
          </div>
          <h2 className="font-editorial text-lg font-semibold text-[#141413] dark:text-dk-text">
            {t('referralPromptModal.title')}
          </h2>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          <p className="text-sm text-gray-600 dark:text-dk-text2">
            {t('referralPromptModal.description')}
          </p>

          <div className="p-3 bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800 rounded-lg flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
            <HiOutlineInformationCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              {t('referralPromptModal.warningNote')}
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-dk-text mb-1">
              {t('referralPromptModal.label')}
            </label>
            <input
              type="text"
              value={code}
              onChange={handleCodeChange}
              autoFocus
              maxLength={20}
              className="w-full px-3 py-2 border border-gray-300 dark:border-dk-border-strong dark:bg-dk-inset dark:text-dk-text dark:placeholder-dk-muted rounded-lg text-sm uppercase tracking-wider font-mono focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              placeholder={t('referralPromptModal.placeholder')}
              disabled={loading}
            />
          </div>

          {error && (
            <p className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-100 dark:border-red-800 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex justify-end items-center gap-2.5 pt-3 border-t border-[#F0EAE0] dark:border-dk-border">
            <button
              type="button"
              className="px-4 py-2 rounded-full border border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-surface text-xs sm:text-sm font-semibold text-[#524E47] dark:text-dk-text hover:bg-[#F4EFE6] dark:hover:bg-dk-raised transition-colors"
              onClick={onClose}
              disabled={loading}
            >
              {t('referralPromptModal.skip')}
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-xs sm:text-sm font-semibold transition-colors disabled:opacity-50"
              disabled={loading || !code.trim()}
            >
              {loading ? t('referralPromptModal.submitting') : t('referralPromptModal.submit')}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};

export default ReferralPromptModal;
