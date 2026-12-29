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
    <div className="modal-overlay p-4" onClick={loading ? undefined : onClose}>
      <div
        className="modal-content modal-content-animate w-full max-w-md rounded-3xl overflow-hidden bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border shadow-[0_24px_64px_-20px_rgba(44,40,37,0.28)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-6 py-4 bg-[#FBF8F3] dark:bg-dk-raised/60 border-b border-[#ECE6DC] dark:border-dk-border">
          <div className="w-9 h-9 rounded-2xl bg-[#FFF3EC] dark:bg-amber-950/40 border border-[#F5D6C3] dark:border-amber-800/50 text-[#E85A1B] dark:text-amber-300 flex items-center justify-center shrink-0">
            <HiOutlineGift className="w-5 h-5" />
          </div>
          <h2 className="font-editorial text-lg font-semibold text-[#2C2825] dark:text-dk-text">
            {t('referralPromptModal.title')}
          </h2>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          <p className="text-sm text-[#66625B] dark:text-dk-text2 leading-relaxed">
            {t('referralPromptModal.description')}
          </p>

          <div className="p-3.5 bg-[#FFF7ED] dark:bg-amber-950/40 border border-[#F5D6C3] dark:border-amber-800 rounded-2xl flex items-start gap-2.5 text-xs text-[#9A3412] dark:text-amber-300">
            <HiOutlineInformationCircle className="w-4 h-4 text-[#E85A1B] dark:text-amber-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              {t('referralPromptModal.warningNote')}
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#524E47] dark:text-dk-text2 mb-1.5">
              {t('referralPromptModal.label')}
            </label>
            <input
              type="text"
              value={code}
              onChange={handleCodeChange}
              autoFocus
              maxLength={20}
              className="w-full px-4 py-2.5 border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3]/50 dark:bg-dk-inset text-[#2C2825] dark:text-dk-text placeholder:text-[#A39D94] rounded-2xl text-sm uppercase tracking-wider font-mono focus:outline-none focus:bg-white dark:focus:bg-dk-inset focus:ring-4 focus:ring-[#E85A1B]/10 focus:border-[#E85A1B] transition-all"
              placeholder={t('referralPromptModal.placeholder')}
              disabled={loading}
            />
          </div>

          {error && (
            <p className="text-xs sm:text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-2xl px-3.5 py-2.5">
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
