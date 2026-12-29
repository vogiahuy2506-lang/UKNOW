import { useState } from 'react';
import { HiOutlineShieldCheck } from 'react-icons/hi';
import { useAuthStore } from '../../../stores/authStore';
import { useI18n } from '../../../i18n';

/**
 * Bước 2 của đăng nhập khi tài khoản đã bật xác thực hai lớp.
 * Gửi challengeToken + mã (6 số TOTP hoặc mã khôi phục) lên /auth/2fa/verify.
 */
const TwoFactorLoginStep = ({ challengeToken, rememberMe = true, onSuccess, onBack }) => {
  const { t } = useI18n();
  const verifyTwoFactor = useAuthStore((s) => s.verifyTwoFactor);
  const [useRecovery, setUseRecovery] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    const raw = e.target.value;
    setError('');
    if (useRecovery) {
      setCode(raw.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 11));
    } else {
      setCode(raw.replace(/\D/g, '').slice(0, 6));
    }
  };

  const toggleMode = () => {
    setUseRecovery((v) => !v);
    setCode('');
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    const trimmed = code.trim();
    if (!trimmed) {
      setError(t('twoFactor.codeRequired'));
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await verifyTwoFactor({ challengeToken, code: trimmed, rememberMe });
      onSuccess?.(result);
    } catch (err) {
      const status = err?.response?.status;
      const serverMessage = err?.response?.data?.message;
      if (status === 401) {
        setError(t('twoFactor.invalidCode'));
      } else if (status === 403 || status === 429) {
        setError(serverMessage || t('twoFactor.lockedFallback'));
      } else {
        setError(serverMessage || t('twoFactor.verifyFailed'));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <div className="mb-7 text-center sm:text-left">
        <div className="w-12 h-12 rounded-2xl bg-[#FFF3EC] dark:bg-orange-950/50 border border-[#F5D6C3] dark:border-orange-800/60 flex items-center justify-center mb-4 mx-auto sm:mx-0">
          <HiOutlineShieldCheck className="w-6 h-6 text-[#E85A1B] dark:text-orange-400" />
        </div>
        <h1 className="font-editorial text-3xl font-semibold text-[#2C2825] dark:text-dk-text tracking-[-0.02em]">
          {t('twoFactor.loginTitle')}
        </h1>
        <p className="text-[#66625B] dark:text-dk-text2 mt-1.5 text-sm leading-relaxed">
          {useRecovery ? t('twoFactor.loginSubtitleRecovery') : t('twoFactor.loginSubtitle')}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label htmlFor="two-factor-code" className="block text-sm font-semibold text-[#2C2825] dark:text-dk-text mb-2">
            {useRecovery ? t('twoFactor.recoveryCodeLabel') : t('twoFactor.codeLabel')}
          </label>
          <input
            id="two-factor-code"
            type="text"
            value={code}
            onChange={handleChange}
            inputMode={useRecovery ? 'text' : 'numeric'}
            autoComplete="one-time-code"
            autoFocus
            maxLength={useRecovery ? 11 : 6}
            placeholder={useRecovery ? 'XXXXX-XXXXX' : '123456'}
            className="w-full px-4 py-3.5 border border-[#E5DDD0] dark:border-dk-border rounded-2xl outline-none text-center text-xl tracking-[0.35em] font-mono text-[#2C2825] dark:text-dk-text bg-[#FBF8F3]/50 dark:bg-dk-inset placeholder:text-[#A39D94] dark:placeholder:text-dk-muted hover:border-[#D9CFC0] dark:hover:border-dk-border-strong focus:bg-white dark:focus:bg-dk-inset focus:border-[#E85A1B] focus:ring-4 focus:ring-[#E85A1B]/10 transition-all"
          />
          {error && (
            <p role="alert" className="text-xs text-red-600 dark:text-red-400 mt-2">{error}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white font-semibold text-sm shadow-[0_8px_20px_-8px_rgba(232,90,27,0.5)] transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {loading ? t('common.loading') : t('twoFactor.confirm')}
        </button>
      </form>

      <div className="mt-6 flex items-center justify-between text-sm">
        <button
          type="button"
          onClick={toggleMode}
          className="text-[#E85A1B] hover:text-[#D14C12] dark:text-orange-400 dark:hover:text-orange-300 font-semibold hover:underline underline-offset-4"
        >
          {useRecovery ? t('twoFactor.useAuthenticator') : t('twoFactor.useRecovery')}
        </button>
        <button
          type="button"
          onClick={onBack}
          className="text-[#66625B] hover:text-[#2C2825] dark:text-dk-text2 dark:hover:text-dk-text hover:underline underline-offset-4"
        >
          {t('twoFactor.back')}
        </button>
      </div>
    </div>
  );
};

export default TwoFactorLoginStep;
