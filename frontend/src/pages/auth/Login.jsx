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
import {
  HiOutlineUser,
  HiOutlineLockClosed,
  HiOutlineEye,
  HiOutlineEyeOff,
  HiOutlineShieldCheck,
  HiOutlineInformationCircle,
} from 'react-icons/hi';
import GoogleAuthButton from '../../components/GoogleAuthButton';
import { getPostAuthPath } from '../../utils/authRedirect';
import { appPath } from '../../utils/hostMode';
import TwoFactorLoginStep from '../../features/auth/components/TwoFactorLoginStep';

const Login = () => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { login, googleLogin, sessionCheckFailed } = useAuthStore();
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [twoFactor, setTwoFactor] = useState(null);

  const loginSchema = z.object({
    username: z.string().min(1, t('auth.emailRequired')),
    password: z.string().min(1, t('auth.passwordRequired')),
    rememberMe: z.boolean().optional(),
  });

  const goAfterAuth = (result) => {
    const redirect = searchParams.get('redirect');
    if (redirect && redirect.startsWith('/') && !redirect.startsWith('//')) {
      navigate(appPath(redirect));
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
        initial={{ opacity: 0, x: 12 }}
        animate={{ opacity: 1, x: 0 }}
        transition={EASE_OUT_EXPO}
        className="w-full"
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
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={EASE_OUT_EXPO}
      className="w-full"
    >
      {sessionCheckFailed && (
        <div className="mb-5 p-3.5 rounded-2xl bg-[#FFF7ED] dark:bg-amber-950/40 border border-[#F5D6C3] dark:border-amber-800">
          <p className="text-[#9A3412] dark:text-amber-300 text-xs sm:text-sm leading-relaxed">
            {t('auth.sessionCheckFailed')}
          </p>
        </div>
      )}

      {isPasswordReset && (
        <div className="mb-5 p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
          <div className="flex items-start gap-2.5">
            <div className="w-7 h-7 rounded-full bg-emerald-100 dark:bg-emerald-950/60 flex items-center justify-center shrink-0">
              <HiOutlineShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="text-emerald-800 dark:text-emerald-300 font-medium text-sm leading-relaxed">
              {t('auth.passwordChanged')}
            </p>
          </div>
        </div>
      )}

      {isActivated && (
        <div className="mb-5 p-3.5 rounded-2xl bg-[#FFF7ED] dark:bg-amber-950/40 border border-[#F5D6C3] dark:border-amber-800">
          <p className="text-[#9A3412] dark:text-amber-300 font-semibold text-sm">{t('auth.accountActivated')}</p>
          <p className="text-[#78726A] dark:text-amber-400 text-xs mt-1">
            {t('auth.email')}: <strong>{activatedUsername}</strong> · {t('auth.checkEmailForPassword')}
          </p>
        </div>
      )}

      {/* Header */}
      <div className="mb-7">
        <h1 className="font-editorial text-3xl font-semibold text-[#2C2825] dark:text-dk-text tracking-[-0.02em]">
          {t('auth.login')}
        </h1>
        <p className="text-[#66625B] dark:text-dk-text2 mt-1.5 text-sm leading-relaxed">
          {t('auth.loginSubtitle')}
        </p>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {/* Username */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#524E47] dark:text-dk-text2 mb-1.5">
            {t('auth.usernameLabel')}
          </label>
          <div className="relative group">
            <HiOutlineUser className="w-4 h-4 text-[#8A847A] dark:text-dk-muted group-focus-within:text-[#E85A1B] absolute left-4 top-1/2 -translate-y-1/2 transition-colors pointer-events-none" />
            <input
              type="text"
              {...register('username')}
              className={`w-full pl-11 pr-4 py-3 border rounded-2xl outline-none transition-all text-sm text-[#2C2825] dark:text-dk-text bg-[#FBF8F3]/50 dark:bg-dk-inset placeholder:text-[#A39D94] dark:placeholder:text-dk-muted focus:bg-white dark:focus:bg-dk-inset ${
                errors.username
                  ? 'border-red-400 focus:border-red-500 focus:ring-4 focus:ring-red-500/10'
                  : 'border-[#E5DDD0] dark:border-dk-border hover:border-[#D9CFC0] dark:hover:border-dk-border-strong focus:border-[#E85A1B] focus:ring-4 focus:ring-[#E85A1B]/10'
              }`}
              placeholder={t('auth.usernameLabel')}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
            />
          </div>
          {errors.username && (
            <p className="text-xs text-red-600 dark:text-red-400 mt-1.5">{errors.username.message}</p>
          )}
          {isTypingEmail && (
            <div className="mt-2 p-2.5 rounded-xl bg-[#FFF7ED] dark:bg-amber-950/40 border border-[#F5D6C3] dark:border-amber-800 flex items-start gap-2 text-xs text-[#9A3412] dark:text-amber-300">
              <HiOutlineInformationCircle className="w-4 h-4 text-[#E85A1B] dark:text-amber-400 shrink-0 mt-0.5" />
              <span>{t('auth.typingEmailHint')}</span>
            </div>
          )}
        </div>

        {/* Password */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#524E47] dark:text-dk-text2 mb-1.5">
            {t('auth.password')}
          </label>
          <div className="relative group">
            <HiOutlineLockClosed className="w-4 h-4 text-[#8A847A] dark:text-dk-muted group-focus-within:text-[#E85A1B] absolute left-4 top-1/2 -translate-y-1/2 transition-colors pointer-events-none" />
            <input
              type={showPassword ? 'text' : 'password'}
              {...register('password')}
              className={`w-full pl-11 pr-11 py-3 border rounded-2xl outline-none transition-all text-sm text-[#2C2825] dark:text-dk-text bg-[#FBF8F3]/50 dark:bg-dk-inset placeholder:text-[#A39D94] dark:placeholder:text-dk-muted focus:bg-white dark:focus:bg-dk-inset ${
                errors.password
                  ? 'border-red-400 focus:border-red-500 focus:ring-4 focus:ring-red-500/10'
                  : 'border-[#E5DDD0] dark:border-dk-border hover:border-[#D9CFC0] dark:hover:border-dk-border-strong focus:border-[#E85A1B] focus:ring-4 focus:ring-[#E85A1B]/10'
              }`}
              placeholder={t('auth.password')}
              autoComplete="current-password"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#8A847A] dark:text-dk-muted hover:text-[#E85A1B] dark:hover:text-orange-400 p-1 transition-colors"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <HiOutlineEyeOff className="w-4 h-4" /> : <HiOutlineEye className="w-4 h-4" />}
            </button>
          </div>
          {errors.password && (
            <p className="text-xs text-red-600 dark:text-red-400 mt-1.5">{errors.password.message}</p>
          )}
        </div>

        {/* Remember & Forgot */}
        <div className="flex items-center justify-between text-xs sm:text-sm pt-0.5">
          <label className="flex items-center cursor-pointer group">
            <div className="relative">
              <input type="checkbox" {...register('rememberMe')} className="sr-only peer" />
              <div className="w-9 h-5 bg-[#E5DDD0] dark:bg-dk-strong rounded-full peer peer-checked:bg-[#E85A1B] transition-colors cursor-pointer" />
              <div className="absolute left-0.5 top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform peer-checked:translate-x-4 cursor-pointer" />
            </div>
            <span className="ml-2.5 text-[#66625B] dark:text-dk-text2 group-hover:text-[#2C2825] dark:group-hover:text-dk-text transition-colors">
              {t('auth.rememberMe')}
            </span>
          </label>
          <Link
            to="/forgot-password"
            className="text-[#E85A1B] dark:text-orange-400 hover:text-[#D14C12] dark:hover:text-orange-300 font-semibold hover:underline underline-offset-4 transition-colors"
          >
            {t('auth.forgotPassword')}?
          </Link>
        </div>

        {/* Submit */}
        <button
          type="submit"
          disabled={isLoading}
          className="w-full py-3.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white font-semibold text-sm shadow-[0_8px_20px_-8px_rgba(232,90,27,0.5)] transition-colors disabled:opacity-60 disabled:cursor-not-allowed mt-1"
        >
          {isLoading ? (
            <span className="flex items-center justify-center gap-2">
              <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              {t('common.loading')}
            </span>
          ) : (
            t('auth.loginButton')
          )}
        </button>
      </form>

      {import.meta.env.VITE_GOOGLE_CLIENT_ID && (
        <>
          <div className="flex items-center my-6">
            <div className="flex-1 h-px bg-[#ECE6DC] dark:bg-dk-strong" />
            <span className="px-3.5 text-[11px] font-mono text-[#8A847A] dark:text-dk-muted uppercase tracking-wider">
              {t('auth.orContinueWith')}
            </span>
            <div className="flex-1 h-px bg-[#ECE6DC] dark:bg-dk-strong" />
          </div>

          <GoogleAuthButton
            onSuccess={handleGoogleSuccess}
            onError={handleGoogleError}
            text={t('auth.continueWithGoogle')}
            disabled={isLoading}
          />
          <p className="mt-2.5 text-center text-xs text-[#8A847A] dark:text-dk-muted">
            {t('auth.googleAuthHint')}
          </p>
        </>
      )}

      {/* Register link */}
      <p className="mt-7 text-center text-sm text-[#66625B] dark:text-dk-text2">
        {t('auth.dontHaveAccount')}{' '}
        <Link
          to="/register"
          className="text-[#E85A1B] dark:text-orange-400 hover:text-[#D14C12] dark:hover:text-orange-300 font-semibold hover:underline underline-offset-4 transition-colors"
        >
          {t('auth.registerHere')}
        </Link>
      </p>
    </motion.div>
  );
};

export default Login;
