import { useState } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import {
  HiOutlineLockClosed,
  HiOutlineEye,
  HiOutlineEyeOff,
  HiOutlineShieldCheck,
  HiOutlineCheckCircle,
  HiOutlineCheck,
  HiOutlineExclamationCircle,
  HiOutlineArrowLeft,
} from 'react-icons/hi';
import toast from 'react-hot-toast';
import { useI18n } from '../../i18n';
import { activateAccount } from '../../features/auth/services/authApi.service';
import { useAuthStore } from '../../stores/authStore';
import GoogleAuthButton from '../../components/GoogleAuthButton';
import { getPostAuthPath } from '../../utils/authRedirect';

const ActivatePage = () => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const { googleLogin } = useAuthStore();

  const [state, setState] = useState('form'); // 'form' | 'success' | 'error'
  const [errorMessage, setErrorMessage] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [validationError, setValidationError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  const hasMinLength = password.length >= 8;
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;

  const handleGoogleSuccess = async (tokenResponse) => {
    setIsGoogleLoading(true);
    try {
      const result = await googleLogin({ access_token: tokenResponse.access_token });
      toast.success(t('auth.googleLoginSuccess') || 'Đăng nhập thành công!');
      navigate(getPostAuthPath(result?.data?.user));
    } catch (error) {
      const message = error.response?.data?.message || t('auth.googleLoginFailed') || 'Đăng nhập Google thất bại';
      toast.error(message);
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleGoogleError = () => {
    toast.error(t('auth.googleError') || 'Đăng nhập Google thất bại');
  };

  const validatePassword = (pwd) => {
    if (pwd.length < 8) return t('auth.passwordMinLength') || 'Mật khẩu phải có ít nhất 8 ký tự';
    if (!/[a-zA-Z]/.test(pwd)) return t('auth.passwordNeedLetter') || 'Mật khẩu phải chứa ít nhất 1 chữ cái';
    if (!/[0-9]/.test(pwd)) return t('auth.passwordNeedNumber') || 'Mật khẩu phải chứa ít nhất 1 chữ số';
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setValidationError('');

    const pwdError = validatePassword(password);
    if (pwdError) {
      setValidationError(pwdError);
      return;
    }
    if (password !== confirmPassword) {
      setValidationError(t('auth.passwordMismatch') || 'Mật khẩu xác nhận không khớp');
      return;
    }

    setIsSubmitting(true);
    try {
      await activateAccount({ token, password });
      setState('success');
    } catch (err) {
      setState('error');
      setErrorMessage(err?.response?.data?.message || t('activate.expiredOrInvalid'));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!token) {
    return (
      <div className="w-full text-center py-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 flex items-center justify-center mb-5">
          <HiOutlineExclamationCircle className="w-7 h-7 text-red-600 dark:text-red-400" />
        </div>
        <h2 className="font-editorial text-2xl font-semibold text-[#2C2825] dark:text-dk-text mb-2">
          {t('activate.failedTitle')}
        </h2>
        <p className="text-[#66625B] dark:text-dk-text2 text-sm leading-relaxed mb-5">
          {t('activate.invalidLink')}
        </p>
        <div className="p-4 rounded-2xl bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border text-xs text-[#66625B] dark:text-dk-text2 mb-6 text-left leading-relaxed">
          {t('activate.contactManager')}
        </div>
        <Link
          to="/login"
          className="inline-flex items-center justify-center gap-2 w-full py-3.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white font-semibold text-sm transition-colors"
        >
          <HiOutlineArrowLeft className="w-4 h-4" />
          <span>{t('activate.backToLogin')}</span>
        </Link>
      </div>
    );
  }

  if (state === 'success') {
    return (
      <div className="w-full text-center py-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center mb-4">
          <HiOutlineCheck className="w-7 h-7 text-emerald-600 dark:text-emerald-400 stroke-[2.5]" />
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold mb-3">
          <HiOutlineCheckCircle className="w-3.5 h-3.5" />
          <span>Thành công</span>
        </div>
        <h2 className="font-editorial text-2xl font-semibold text-[#2C2825] dark:text-dk-text mb-2">
          {t('activate.successTitle')}
        </h2>
        <p className="text-[#66625B] dark:text-dk-text2 text-sm leading-relaxed mb-7">
          {t('activate.successMessage')}
        </p>
        <Link
          to="/login?activated=1"
          className="inline-flex items-center justify-center gap-2 w-full py-3.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white font-semibold text-sm transition-colors"
        >
          <span>{t('activate.loginNow')}</span>
        </Link>
      </div>
    );
  }

  if (state === 'error') {
    return (
      <div className="w-full text-center py-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 flex items-center justify-center mb-5">
          <HiOutlineExclamationCircle className="w-7 h-7 text-red-600 dark:text-red-400" />
        </div>
        <h2 className="font-editorial text-2xl font-semibold text-[#2C2825] dark:text-dk-text mb-2">
          {t('activate.failedTitle')}
        </h2>
        <p className="text-[#66625B] dark:text-dk-text2 text-sm leading-relaxed mb-5">{errorMessage}</p>
        <div className="p-4 rounded-2xl bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border text-xs text-[#66625B] dark:text-dk-text2 mb-6 text-left leading-relaxed">
          {t('activate.contactManager')}
        </div>
        <Link
          to="/login"
          className="inline-flex items-center justify-center gap-2 w-full py-3.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white font-semibold text-sm transition-colors"
        >
          <HiOutlineArrowLeft className="w-4 h-4" />
          <span>{t('activate.backToLogin')}</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="mb-6">
        <div className="flex items-center gap-2.5 mb-3">
          <div className="w-10 h-10 rounded-2xl bg-[#FFF3EC] dark:bg-orange-950/50 border border-[#F5D6C3] dark:border-orange-800/60 flex items-center justify-center">
            <HiOutlineShieldCheck className="w-5 h-5 text-[#E85A1B] dark:text-orange-400" />
          </div>
          <span className="inline-flex items-center px-3 py-0.5 rounded-full text-xs font-semibold bg-[#FFF3EC] dark:bg-orange-950/40 text-[#C84A12] dark:text-orange-300 border border-[#F5D6C3] dark:border-orange-800">
            {t('activate.badge')}
          </span>
        </div>

        <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#2C2825] dark:text-dk-text tracking-[-0.02em] mb-1.5">
          {t('activate.title')}
        </h1>
        <p className="text-[#66625B] dark:text-dk-text2 text-sm leading-relaxed">{t('activate.subtitle')}</p>
      </div>

      {/* Suggest full registration */}
      <div className="mb-5 p-3.5 rounded-2xl bg-[#FFF7ED] dark:bg-orange-950/30 border border-[#F5D6C3] dark:border-orange-800/60 flex items-center justify-between gap-3 text-xs text-[#9A3412] dark:text-orange-300">
        <div>
          <p className="font-semibold">Bạn muốn cập nhật đầy đủ thông tin cá nhân?</p>
          <p className="text-[#78726A] dark:text-orange-300/80 mt-0.5">Điền họ tên, tên đăng nhập, số điện thoại ngay từ đầu.</p>
        </div>
        <Link
          to={`/register?invite=${token}`}
          className="shrink-0 px-3.5 py-1.5 bg-[#E85A1B] hover:bg-[#D14C12] text-white font-semibold rounded-full transition-colors"
        >
          Trang đăng ký →
        </Link>
      </div>

      {/* Google quick activation */}
      <div className="mb-5">
        <div className="p-3 rounded-2xl bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border mb-3">
          <p className="text-xs text-[#66625B] dark:text-dk-text2 leading-relaxed">
            {t('activate.googleSectionDesc')}
          </p>
        </div>
        <GoogleAuthButton
          onSuccess={handleGoogleSuccess}
          onError={handleGoogleError}
          text={t('activate.googleSectionTitle')}
          disabled={isGoogleLoading || isSubmitting}
        />
      </div>

      <div className="flex items-center my-5">
        <div className="flex-1 h-px bg-[#ECE6DC] dark:bg-dk-strong" />
        <span className="px-3 text-[11px] font-mono text-[#8A847A] dark:text-dk-muted uppercase tracking-wider">
          {t('activate.orCreatePassword')}
        </span>
        <div className="flex-1 h-px bg-[#ECE6DC] dark:bg-dk-strong" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#524E47] dark:text-dk-text2 mb-1.5">
            {t('auth.newPassword')}
          </label>
          <div className="relative group">
            <HiOutlineLockClosed className="w-4 h-4 text-[#8A847A] dark:text-dk-muted group-focus-within:text-[#E85A1B] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none transition-colors" />
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full pl-11 pr-11 py-3 text-sm text-[#2C2825] dark:text-dk-text bg-[#FBF8F3]/50 dark:bg-dk-inset border border-[#E5DDD0] dark:border-dk-border rounded-2xl outline-none transition-all placeholder:text-[#A39D94] dark:placeholder:text-dk-muted hover:border-[#D9CFC0] focus:bg-white dark:focus:bg-dk-inset focus:border-[#E85A1B] focus:ring-4 focus:ring-[#E85A1B]/10"
              placeholder={t('auth.enterNewPassword')}
              minLength={8}
              required
              disabled={isSubmitting}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#8A847A] dark:text-dk-muted hover:text-[#E85A1B] transition-colors p-1"
              tabIndex={-1}
            >
              {showPassword ? <HiOutlineEyeOff className="w-4 h-4" /> : <HiOutlineEye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#524E47] dark:text-dk-text2 mb-1.5">
            {t('auth.confirmPassword')}
          </label>
          <div className="relative group">
            <HiOutlineLockClosed className="w-4 h-4 text-[#8A847A] dark:text-dk-muted group-focus-within:text-[#E85A1B] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none transition-colors" />
            <input
              type={showConfirmPassword ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full pl-11 pr-11 py-3 text-sm text-[#2C2825] dark:text-dk-text bg-[#FBF8F3]/50 dark:bg-dk-inset border border-[#E5DDD0] dark:border-dk-border rounded-2xl outline-none transition-all placeholder:text-[#A39D94] dark:placeholder:text-dk-muted hover:border-[#D9CFC0] focus:bg-white dark:focus:bg-dk-inset focus:border-[#E85A1B] focus:ring-4 focus:ring-[#E85A1B]/10"
              placeholder={t('auth.confirmNewPassword')}
              minLength={8}
              required
              disabled={isSubmitting}
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#8A847A] dark:text-dk-muted hover:text-[#E85A1B] transition-colors p-1"
              tabIndex={-1}
            >
              {showConfirmPassword ? <HiOutlineEyeOff className="w-4 h-4" /> : <HiOutlineEye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {validationError && (
          <div className="p-3 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800">
            <p className="text-red-600 dark:text-red-400 text-xs font-medium flex items-center gap-1.5">
              <HiOutlineExclamationCircle className="w-4 h-4 shrink-0" />
              <span>{validationError}</span>
            </p>
          </div>
        )}

        {/* Password Checklist */}
        <div className="p-3.5 rounded-2xl bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border">
          <p className="text-xs font-semibold text-[#524E47] dark:text-dk-text2 mb-2">Yêu cầu bảo mật:</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
            {[
              { ok: hasMinLength, label: 'Tối thiểu 8 ký tự' },
              { ok: hasLetter, label: 'Ít nhất 1 chữ cái' },
              { ok: hasNumber, label: 'Ít nhất 1 chữ số' },
              { ok: passwordsMatch, label: 'Khớp mật khẩu' },
            ].map((item) => (
              <div
                key={item.label}
                className={`flex items-center gap-1.5 transition-colors ${
                  item.ok ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-[#8A847A] dark:text-dk-muted'
                }`}
              >
                <HiOutlineCheck className={`w-3.5 h-3.5 ${item.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#D9CFC0] dark:text-dk-border-strong'}`} />
                <span>{item.label}</span>
              </div>
            ))}
          </div>
        </div>

        <button
          type="submit"
          disabled={isSubmitting || isGoogleLoading}
          className="w-full py-3.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white font-semibold text-sm shadow-[0_8px_20px_-8px_rgba(232,90,27,0.5)] transition-colors disabled:opacity-60 disabled:pointer-events-none"
        >
          {isSubmitting ? t('activate.activating') : t('activate.activateButton')}
        </button>

        <p className="text-center text-xs text-[#8A847A] dark:text-dk-muted leading-relaxed pt-1">
          {t('activate.infoNote')}
        </p>

        <div className="pt-1 text-center">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#66625B] dark:text-dk-text2 hover:text-[#E85A1B] dark:hover:text-orange-400 transition-colors"
          >
            <HiOutlineArrowLeft className="w-3.5 h-3.5" />
            <span>{t('activate.backToLogin')}</span>
          </Link>
        </div>
      </form>
    </div>
  );
};

export default ActivatePage;
