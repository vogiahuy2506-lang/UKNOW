import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { motion } from 'motion/react';
import { EASE_OUT_EXPO } from '../../lib/motion';
import { useAuthStore } from '../../stores/authStore';
import { useI18n } from '../../i18n';
import { HiOutlineUser, HiOutlineLockClosed, HiOutlineEye, HiOutlineEyeOff, HiOutlineShieldCheck, HiOutlineInformationCircle } from 'react-icons/hi';
import GoogleAuthButton from '../../components/GoogleAuthButton';
import { getPostAuthPath } from '../../utils/authRedirect';
import TwoFactorLoginStep from '../../features/auth/components/TwoFactorLoginStep';

/**
 * Login Page - Refactored với Impeccable design principles:
 * - Clear visual hierarchy với spacing đúng
 * - Strategic color sử dụng
 * - Micro-interactions thay vì animations lớn
 * - Better error states
 */
const Login = () => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { login, googleLogin, sessionCheckFailed } = useAuthStore();
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [focusedField, setFocusedField] = useState(null);
  // null | { challengeToken, rememberMe, method } — bước 2 khi tài khoản đã bật 2FA.
  const [twoFactor, setTwoFactor] = useState(null);

  const loginSchema = z.object({
    username: z.string().min(1, t('auth.emailRequired')),
    password: z.string().min(1, t('auth.passwordRequired')),
    rememberMe: z.boolean().optional(),
  });

  const goAfterAuth = (result) => {
    const redirect = searchParams.get('redirect');
    if (redirect && redirect.startsWith('/') && !redirect.startsWith('//')) {
      navigate(redirect);
    } else {
      navigate(getPostAuthPath(result?.data?.user));
    }
  };

  const enterTwoFactorStep = (result) => {
    const d = result.data;
    setTwoFactor({
      challengeToken: d.challengeToken,
      rememberMe: d.rememberMe ?? true,
      method: d.method,
    });
  };

  const handleGoogleSuccess = async (tokenResponse) => {
    setIsLoading(true);
    try {
      const result = await googleLogin({ access_token: tokenResponse.access_token });
      if (result?.data?.requiresTwoFactor) {
        enterTwoFactorStep(result);
        return;
      }
      toast.success(t('auth.googleLoginSuccess'));
      goAfterAuth(result);
    } catch (error) {
      const message = error.response?.data?.message || t('auth.googleLoginFailed');
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleError = () => {
    toast.error(t('auth.googleError'));
  };

  const isActivated = searchParams.get('activated') === '1';
  const activatedUsername = searchParams.get('username') || '';
  const isPasswordReset = searchParams.get('reset') === '1';

  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { rememberMe: true },
  });

  const usernameValue = useWatch({ control, name: 'username' }) || '';
  const isTypingEmail = usernameValue.includes('@');

  const onSubmit = async (data) => {
    setIsLoading(true);
    try {
      const result = await login(data.username, data.password, data.rememberMe ?? true);
      if (result?.data?.requiresTwoFactor) {
        enterTwoFactorStep(result);
        return;
      }
      toast.success(t('common.success'));
      goAfterAuth(result);
    } catch (error) {
      const message = error.response?.data?.message || t('auth.invalidCredentials');
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  };

  if (twoFactor) {
    return (
      <motion.div
        initial={{ opacity: 0, x: 16 }}
        animate={{ opacity: 1, x: 0 }}
        transition={EASE_OUT_EXPO}
        className="w-full max-w-md mx-auto"
      >
        <TwoFactorLoginStep
          challengeToken={twoFactor.challengeToken}
          rememberMe={twoFactor.rememberMe}
          onSuccess={(result) => {
            toast.success(t('common.success'));
            goAfterAuth(result);
          }}
          onBack={() => setTwoFactor(null)}
        />
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={EASE_OUT_EXPO}
      className="w-full max-w-md mx-auto"
    >
      {/* PLAN_SUA_SAU_NGHIEM_THU_2026-09-29 mục 1.F — initialize() gặp lỗi tạm thời (429/5xx/mất
          mạng) khi kiểm tra phiên cũ; token vẫn còn, không phải bị đăng xuất thật. */}
      {sessionCheckFailed && (
        <div
          className="mb-6 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 opacity-0 animate-slideDown"
          style={{ animation: 'slideDown 0.4s ease forwards' }}
        >
          <p className="text-amber-700 dark:text-amber-300 text-sm leading-relaxed">{t('auth.sessionCheckFailed')}</p>
        </div>
      )}

      {/* Banner đặt lại mật khẩu */}
      {isPasswordReset && (
        <div 
          className="mb-6 p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 opacity-0 animate-slideDown"
          style={{ animation: 'slideDown 0.4s ease forwards' }}
        >
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-950/40 flex items-center justify-center shrink-0">
              <HiOutlineShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="text-emerald-700 dark:text-emerald-300 font-medium text-sm leading-relaxed">{t('auth.passwordChanged')}</p>
          </div>
        </div>
      )}

      {/* Banner kích hoạt */}
      {isActivated && (
        <div 
          className="mb-6 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 opacity-0 animate-slideDown"
          style={{ animation: 'slideDown 0.4s ease forwards' }}
        >
          <p className="text-amber-700 dark:text-amber-300 font-medium text-sm">{t('auth.accountActivated')}</p>
          <p className="text-amber-600 dark:text-amber-400 text-xs mt-1">
            {t('auth.email')}: <strong>{activatedUsername}</strong> · {t('auth.checkEmailForPassword')}
          </p>
        </div>
      )}

      {/* Header */}
      <div className="mb-8 text-center lg:text-left">
        <h1 className="text-3xl font-bold text-slate-900 dark:text-dk-text tracking-tight">{t('auth.login')}</h1>
        <p className="text-slate-500 dark:text-dk-text2 mt-2 text-sm leading-relaxed">{t('auth.loginSubtitle')}</p>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        {/* Username */}
        <div>
          <label className="block text-sm font-semibold text-slate-700 dark:text-dk-text mb-2">
            {t('auth.usernameLabel')}
          </label>
          <div className="relative">
            <div 
              className={`absolute left-4 top-1/2 -translate-y-1/2 transition-colors duration-200 ${
                focusedField === 'username' ? 'text-orange-500 dark:text-orange-400' : 'text-slate-400 dark:text-dk-muted'
              }`}
            >
              <HiOutlineUser className="w-5 h-5" />
            </div>
            <input
              type="text"
              {...register('username')}
              onFocus={() => setFocusedField('username')}
              onBlur={() => setFocusedField(null)}
              className={`w-full pl-12 pr-4 py-3.5 border rounded-xl outline-none transition-all duration-200 text-sm text-slate-900 dark:text-dk-text bg-white dark:bg-dk-inset placeholder:text-slate-400 dark:placeholder:text-dk-muted ${
                errors.username 
                  ? 'border-red-400 focus:border-red-500 focus:ring-4 focus:ring-red-500/10' 
                  : focusedField === 'username'
                    ? 'border-orange-500 shadow-lg shadow-orange-500/10'
                    : 'border-slate-200 dark:border-dk-border hover:border-slate-300 dark:hover:border-dk-border-strong focus:border-orange-500 focus:shadow-lg focus:shadow-orange-500/10'
              }`}
              placeholder={t('auth.usernameLabel')}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
            />
          </div>
          {errors.username && (
            <p className="text-xs text-red-500 dark:text-red-400 mt-2 flex items-center gap-1">
              <span className="inline-block w-1 h-1 rounded-full bg-red-500" />
              {errors.username.message}
            </p>
          )}
          {/* Gợi ý mềm khi gõ ký tự @ */}
          {isTypingEmail && (
            <div className="mt-2.5 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300 animate-fadeIn">
              <HiOutlineInformationCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>{t('auth.typingEmailHint')}</span>
            </div>
          )}
        </div>

        {/* Password */}
        <div>
          <label className="block text-sm font-semibold text-slate-700 dark:text-dk-text mb-2">
            {t('auth.password')}
          </label>
          <div className="relative">
            <div 
              className={`absolute left-4 top-1/2 -translate-y-1/2 transition-colors duration-200 ${
                focusedField === 'password' ? 'text-orange-500 dark:text-orange-400' : 'text-slate-400 dark:text-dk-muted'
              }`}
            >
              <HiOutlineLockClosed className="w-5 h-5" />
            </div>
            <input
              type={showPassword ? 'text' : 'password'}
              {...register('password')}
              onFocus={() => setFocusedField('password')}
              onBlur={() => setFocusedField(null)}
              className={`w-full pl-12 pr-12 py-3.5 border rounded-xl outline-none transition-all duration-200 text-sm text-slate-900 dark:text-dk-text bg-white dark:bg-dk-inset placeholder:text-slate-400 dark:placeholder:text-dk-muted ${
                errors.password 
                  ? 'border-red-400 focus:border-red-500 focus:ring-4 focus:ring-red-500/10' 
                  : focusedField === 'password'
                    ? 'border-orange-500 shadow-lg shadow-orange-500/10'
                    : 'border-slate-200 dark:border-dk-border hover:border-slate-300 dark:hover:border-dk-border-strong focus:border-orange-500 focus:shadow-lg focus:shadow-orange-500/10'
              }`}
              placeholder={t('auth.password')}
              autoComplete="current-password"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 dark:text-dk-muted hover:text-orange-500 dark:hover:text-orange-400 p-1 transition-colors duration-200"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <HiOutlineEyeOff className="w-5 h-5" /> : <HiOutlineEye className="w-5 h-5" />}
            </button>
          </div>
          {errors.password && (
            <p className="text-xs text-red-500 dark:text-red-400 mt-2 flex items-center gap-1">
              <span className="inline-block w-1 h-1 rounded-full bg-red-500" />
              {errors.password.message}
            </p>
          )}
        </div>

        {/* Remember & Forgot */}
        <div className="flex items-center justify-between text-sm">
          <label className="flex items-center cursor-pointer group">
            <div className="relative">
              <input
                type="checkbox"
                {...register('rememberMe')}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-slate-200 dark:bg-dk-strong rounded-full peer peer-checked:bg-orange-500 transition-colors duration-200 cursor-pointer" />
              <div className="absolute left-0.5 top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform duration-200 peer-checked:translate-x-4 cursor-pointer" />
            </div>
            <span className="ml-3 text-slate-600 dark:text-dk-text2 group-hover:text-slate-700 dark:group-hover:text-dk-text transition-colors">{t('auth.rememberMe')}</span>
          </label>
          <Link 
            to="/forgot-password" 
            className="text-orange-500 dark:text-orange-400 hover:text-orange-600 dark:hover:text-orange-300 font-semibold hover:underline underline-offset-4 transition-colors"
          >
            {t('auth.forgotPassword')}?
          </Link>
        </div>

        {/* Submit */}
        <button
          type="submit"
          disabled={isLoading}
          className="w-full py-4 text-white font-semibold rounded-xl transition-all duration-200 hover:shadow-lg hover:shadow-orange-500/25 active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed text-sm relative overflow-hidden"
          style={{
            background: 'linear-gradient(135deg, #f97316 0%, #ea580c 50%, #dc2626 100%)',
          }}
        >
          {isLoading ? (
            <span className="flex items-center justify-center gap-2">
              <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              {t('common.loading')}
            </span>
          ) : (
            t('auth.loginButton')
          )}
        </button>
      </form>

      {import.meta.env.VITE_GOOGLE_CLIENT_ID && (
        <>
          {/* Divider */}
          <div className="flex items-center my-6">
            <div className="flex-1 h-px bg-slate-200 dark:bg-dk-strong" />
            <span className="px-4 text-xs text-slate-400 dark:text-dk-muted font-medium uppercase tracking-wider">{t('auth.orContinueWith')}</span>
            <div className="flex-1 h-px bg-slate-200 dark:bg-dk-strong" />
          </div>

          {/* Google Login */}
          <GoogleAuthButton
            onSuccess={handleGoogleSuccess}
            onError={handleGoogleError}
            text={t('auth.continueWithGoogle')}
            disabled={isLoading}
          />
          <p className="mt-2.5 text-center text-xs text-slate-400 dark:text-dk-muted">
            {t('auth.googleAuthHint')}
          </p>
        </>
      )}

      {/* Register link */}
      <p className="mt-8 text-center text-sm text-slate-600 dark:text-dk-text2">
        {t('auth.dontHaveAccount')}{' '}
        <Link 
          to="/register" 
          className="text-orange-500 dark:text-orange-400 hover:text-orange-600 dark:hover:text-orange-300 font-bold hover:underline underline-offset-4 transition-colors"
        >
          {t('auth.registerHere')}
        </Link>
      </p>
    </motion.div>
  );
};

export default Login;
