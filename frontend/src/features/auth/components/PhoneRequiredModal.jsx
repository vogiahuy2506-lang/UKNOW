import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HiOutlinePhone, HiOutlineShieldCheck } from 'react-icons/hi';
import { updateMyPhone, sendPhoneOtpCode, verifyPhoneOtpCode } from '../services/authApi.service';
import { useAuthStore } from '../../../stores/authStore';
import { useI18n } from '../../../i18n';
import { isValidAccountPhone } from '../../../utils/phoneValidation';

const RESEND_COOLDOWN = 60;

const PhoneRequiredModal = ({ isOpen, onClose, onChanged }) => {
  const { t } = useI18n();
  const user = useAuthStore((s) => s.user);
  const phoneOtpEnabled = useAuthStore((s) => s.phoneOtpEnabled);

  const [step, setStep] = useState('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [countdown, setCountdown] = useState(0);
  const timerRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setPhone(user?.phone || '');
      setCode('');
      setStep('phone');
      setError('');
    }
  }, [isOpen, user?.phone]);

  useEffect(() => () => clearInterval(timerRef.current), []);

  if (!isOpen) return null;

  const startCountdown = (seconds) => {
    clearInterval(timerRef.current);
    setCountdown(seconds);
    timerRef.current = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) {
          clearInterval(timerRef.current);
          return 0;
        }
        return c - 1;
      });
    }, 1000);
  };

  const handlePhoneChange = (e) => {
    setPhone(e.target.value);
    setError('');
  };

  const handleCodeChange = (e) => {
    setCode(e.target.value.replace(/\D/g, '').slice(0, 6));
    setError('');
  };

  const submitPhoneDirect = async () => {
    const res = await updateMyPhone({ phone: phone.trim() });
    if (res.success) {
      onChanged?.(res.data?.phone ?? phone.trim());
    } else {
      setError(res.message || t('phoneRequired.failed'));
    }
  };

  const submitSendCode = async () => {
    const res = await sendPhoneOtpCode({ phone: phone.trim() });
    if (res.success) {
      setStep('code');
      startCountdown(RESEND_COOLDOWN);
    } else {
      setError(res.message || t('phoneRequired.failed'));
    }
  };

  const handlePhoneSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!isValidAccountPhone(phone)) {
      setError(t('phoneRequired.validationInvalid'));
      return;
    }

    setLoading(true);
    try {
      if (phoneOtpEnabled) {
        await submitSendCode();
      } else {
        await submitPhoneDirect();
      }
    } catch (err) {
      if (err?.response?.status === 404) {
        setError(t('phoneRequired.versionMismatchError'));
      } else {
        setError(err?.response?.data?.message || t('phoneRequired.errorOccurred'));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCodeSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (code.length !== 6) {
      setError(t('phoneRequired.codeInvalidLength'));
      return;
    }

    setLoading(true);
    try {
      const res = await verifyPhoneOtpCode({ phone: phone.trim(), code });
      if (res.success) {
        onChanged?.(res.data?.phone ?? phone.trim(), res.data?.phoneVerifiedAt);
      } else {
        setError(res.message || t('phoneRequired.failed'));
      }
    } catch (err) {
      setError(err?.response?.data?.message || t('phoneRequired.errorOccurred'));
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (countdown > 0 || loading) return;
    setError('');
    setLoading(true);
    try {
      const res = await sendPhoneOtpCode({ phone: phone.trim() });
      if (res.success) {
        startCountdown(RESEND_COOLDOWN);
      } else {
        setError(res.message || t('phoneRequired.failed'));
      }
    } catch (err) {
      const retryAfterSec = Number(err?.response?.data?.retryAfterSec);
      if (Number.isFinite(retryAfterSec) && retryAfterSec > 0) {
        startCountdown(retryAfterSec);
      }
      setError(err?.response?.data?.message || t('phoneRequired.errorOccurred'));
    } finally {
      setLoading(false);
    }
  };

  const handleBackToPhone = () => {
    setStep('phone');
    setCode('');
    setError('');
    clearInterval(timerRef.current);
    setCountdown(0);
  };

  return createPortal(
    <div className="modal-overlay p-4" onClick={loading ? undefined : onClose}>
      <div
        className="modal-content modal-content-animate w-full max-w-md rounded-3xl overflow-hidden bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border shadow-[0_24px_64px_-20px_rgba(44,40,37,0.28)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-6 py-4 bg-[#FBF8F3] dark:bg-dk-raised/60 border-b border-[#ECE6DC] dark:border-dk-border">
          <div className="w-9 h-9 rounded-2xl bg-[#FFF3EC] dark:bg-orange-950/50 border border-[#F5D6C3] dark:border-orange-800/60 text-[#E85A1B] dark:text-orange-400 flex items-center justify-center shrink-0">
            {step === 'code'
              ? <HiOutlineShieldCheck className="w-5 h-5" />
              : <HiOutlinePhone className="w-5 h-5" />}
          </div>
          <h2 className="font-editorial text-lg font-semibold text-[#2C2825] dark:text-dk-text">
            {t('phoneRequired.title')}
          </h2>
        </div>

        {step === 'phone' && (
          <form onSubmit={handlePhoneSubmit} className="px-6 py-5 space-y-4">
            <p className="text-sm text-[#66625B] dark:text-dk-text2 leading-relaxed">
              {t('phoneRequired.description')}
            </p>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#524E47] dark:text-dk-text2 mb-1.5">
                {t('phoneRequired.phoneLabel')}
              </label>
              <input
                type="tel"
                value={phone}
                onChange={handlePhoneChange}
                autoFocus
                className="w-full px-4 py-2.5 border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3]/50 dark:bg-dk-inset text-[#2C2825] dark:text-dk-text placeholder:text-[#A39D94] dark:placeholder:text-dk-muted rounded-2xl text-sm focus:outline-none focus:bg-white dark:focus:bg-dk-inset focus:ring-4 focus:ring-[#E85A1B]/10 focus:border-[#E85A1B] transition-all"
                placeholder={t('phoneRequired.phonePlaceholder')}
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
                {t('phoneRequired.later')}
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-xs sm:text-sm font-semibold transition-colors disabled:opacity-50"
                disabled={loading}
              >
                {loading
                  ? (phoneOtpEnabled ? t('phoneRequired.sendingCode') : t('phoneRequired.saving'))
                  : (phoneOtpEnabled ? t('phoneRequired.sendCode') : t('phoneRequired.submit'))}
              </button>
            </div>
          </form>
        )}

        {step === 'code' && (
          <form onSubmit={handleCodeSubmit} className="px-6 py-5 space-y-4">
            <p className="text-sm text-[#66625B] dark:text-dk-text2 leading-relaxed">
              {t('phoneRequired.otpDescription', { phone: phone.trim() })}
            </p>

            <div>
              <label
                htmlFor="phoneRequiredCode"
                className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#524E47] dark:text-dk-text2 mb-1.5"
              >
                {t('phoneRequired.codeLabel')}
              </label>
              <input
                id="phoneRequiredCode"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={handleCodeChange}
                autoFocus
                maxLength={6}
                className="w-full px-4 py-2.5 border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3]/50 dark:bg-dk-inset text-[#2C2825] dark:text-dk-text placeholder:text-[#A39D94] rounded-2xl text-center text-lg tracking-[0.4em] font-mono focus:outline-none focus:bg-white dark:focus:bg-dk-inset focus:ring-4 focus:ring-[#E85A1B]/10 focus:border-[#E85A1B] transition-all"
                placeholder="······"
              />
            </div>

            <div className="flex items-center justify-between text-xs sm:text-sm">
              <button
                type="button"
                className="text-[#66625B] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text underline underline-offset-4"
                onClick={handleBackToPhone}
                disabled={loading}
              >
                {t('phoneRequired.backToPhoneStep')}
              </button>
              <button
                type="button"
                className="text-[#E85A1B] dark:text-orange-400 hover:text-[#D14C12] font-semibold disabled:text-[#A39D94] dark:disabled:text-dk-muted disabled:cursor-not-allowed"
                onClick={handleResend}
                disabled={loading || countdown > 0}
              >
                {countdown > 0
                  ? t('phoneRequired.resendCountdown', { seconds: countdown })
                  : t('phoneRequired.resendButton')}
              </button>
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
                {t('phoneRequired.later')}
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-xs sm:text-sm font-semibold transition-colors disabled:opacity-50"
                disabled={loading || code.length !== 6}
              >
                {loading ? t('phoneRequired.verifying') : t('phoneRequired.verifyButton')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
};

export default PhoneRequiredModal;
