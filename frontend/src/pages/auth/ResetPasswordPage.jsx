import { useState } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import {
  HiOutlineLockClosed,
  HiOutlineEye,
  HiOutlineEyeOff,
  HiOutlineShieldCheck,
  HiOutlineExclamationCircle,
} from 'react-icons/hi';
import { useI18n } from '../../i18n';
import { resetPassword } from '../../features/auth/services/authApi.service';
import { PASSWORD_MIN_LENGTH, PASSWORD_PATTERN } from '../../utils/passwordValidation';

const ResetPasswordPage = () => {
  const { t } = useI18n();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const { register, handleSubmit, watch, formState: { errors } } = useForm();
  const password = watch('password');

  const onSubmit = async (values) => {
    setIsSubmitting(true);
    setServerError('');
    try {
      await resetPassword({ token, password: values.password });
      navigate('/login?reset=1', { replace: true });
    } catch (err) {
      setServerError(err?.response?.data?.message || t('resetPassword.errorReset'));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!token) {
    return (
      <div className="w-full text-center py-6">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 flex items-center justify-center mb-5">
          <HiOutlineExclamationCircle className="w-7 h-7 text-red-600 dark:text-red-400" />
        </div>
        <h2 className="font-editorial text-2xl font-semibold text-[#2C2825] dark:text-dk-text mb-2">
          {t('resetPassword.invalidLink')}
        </h2>
        <p className="text-[#66625B] dark:text-dk-text2 text-sm mb-7">
          {t('resetPassword.pleaseRequestAgain')}
        </p>
        <Link
          to="/forgot-password"
          className="inline-block w-full py-3.5 text-center font-semibold text-sm rounded-full text-white bg-[#E85A1B] hover:bg-[#D14C12] transition-colors shadow-[0_8px_20px_-8px_rgba(232,90,27,0.5)]"
        >
          {t('resetPassword.requestReset')}
        </Link>
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="mb-7">
        <div className="w-12 h-12 rounded-2xl bg-[#FFF3EC] dark:bg-orange-950/50 border border-[#F5D6C3] dark:border-orange-800/60 flex items-center justify-center mb-4">
          <HiOutlineShieldCheck className="w-6 h-6 text-[#E85A1B] dark:text-orange-400" />
        </div>
        <h1 className="font-editorial text-3xl font-semibold text-[#2C2825] dark:text-dk-text tracking-[-0.02em] mb-1.5">
          {t('resetPassword.title')}
        </h1>
        <p className="text-sm text-[#66625B] dark:text-dk-text2 leading-relaxed">
          {t('resetPassword.subtitle')}
        </p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#524E47] dark:text-dk-text2 mb-1.5">
            {t('resetPassword.newPasswordLabel')}
          </label>
          <div className="relative group">
            <HiOutlineLockClosed className="w-4 h-4 text-[#8A847A] dark:text-dk-muted group-focus-within:text-[#E85A1B] absolute left-4 top-1/2 -translate-y-1/2 transition-colors pointer-events-none" />
            <input
              type={showPassword ? 'text' : 'password'}
              className={`w-full pl-11 pr-11 py-3 border rounded-2xl outline-none transition-all text-sm text-[#2C2825] dark:text-dk-text bg-[#FBF8F3]/50 dark:bg-dk-inset placeholder:text-[#A39D94] dark:placeholder:text-dk-muted focus:bg-white dark:focus:bg-dk-inset ${
                errors.password
                  ? 'border-red-400 focus:border-red-500 focus:ring-4 focus:ring-red-500/10'
                  : 'border-[#E5DDD0] dark:border-dk-border hover:border-[#D9CFC0] dark:hover:border-dk-border-strong focus:border-[#E85A1B] focus:ring-4 focus:ring-[#E85A1B]/10'
              }`}
              placeholder={t('resetPassword.newPasswordPlaceholder')}
              {...register('password', {
                required: t('resetPassword.validationPasswordRequired'),
                minLength: { value: PASSWORD_MIN_LENGTH, message: t('resetPassword.validationPasswordMin') },
                pattern: {
                  value: PASSWORD_PATTERN,
                  message:
                    t('auth.passwordPattern')
                    || t('auth.passwordNeedLetter')
                    || 'Mật khẩu phải chứa ít nhất một chữ cái và một số',
                },
              })}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#8A847A] dark:text-dk-muted hover:text-[#E85A1B] p-1 transition-colors"
            >
              {showPassword ? <HiOutlineEyeOff className="w-4 h-4" /> : <HiOutlineEye className="w-4 h-4" />}
            </button>
          </div>
          {errors.password && <p className="text-xs text-red-600 dark:text-red-400 mt-1.5">{errors.password.message}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#524E47] dark:text-dk-text2 mb-1.5">
            {t('resetPassword.confirmPasswordLabel')}
          </label>
          <div className="relative group">
            <HiOutlineLockClosed className="w-4 h-4 text-[#8A847A] dark:text-dk-muted group-focus-within:text-[#E85A1B] absolute left-4 top-1/2 -translate-y-1/2 transition-colors pointer-events-none" />
            <input
              type={showConfirmPassword ? 'text' : 'password'}
              className={`w-full pl-11 pr-11 py-3 border rounded-2xl outline-none transition-all text-sm text-[#2C2825] dark:text-dk-text bg-[#FBF8F3]/50 dark:bg-dk-inset placeholder:text-[#A39D94] dark:placeholder:text-dk-muted focus:bg-white dark:focus:bg-dk-inset ${
                errors.confirmPassword
                  ? 'border-red-400 focus:border-red-500 focus:ring-4 focus:ring-red-500/10'
                  : 'border-[#E5DDD0] dark:border-dk-border hover:border-[#D9CFC0] dark:hover:border-dk-border-strong focus:border-[#E85A1B] focus:ring-4 focus:ring-[#E85A1B]/10'
              }`}
              placeholder={t('resetPassword.confirmPasswordPlaceholder')}
              {...register('confirmPassword', {
                required: t('resetPassword.validationConfirmRequired'),
                validate: (v) => v === password || t('resetPassword.validationMismatch'),
              })}
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#8A847A] dark:text-dk-muted hover:text-[#E85A1B] p-1 transition-colors"
            >
              {showConfirmPassword ? <HiOutlineEyeOff className="w-4 h-4" /> : <HiOutlineEye className="w-4 h-4" />}
            </button>
          </div>
          {errors.confirmPassword && (
            <p className="text-xs text-red-600 dark:text-red-400 mt-1.5">{errors.confirmPassword.message}</p>
          )}
        </div>

        {serverError && (
          <div className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800">
            <p className="text-red-600 dark:text-red-400 text-xs sm:text-sm">{serverError}</p>
            {serverError.includes(t('resetPassword.errorExpired').split(' ')[0]) && (
              <Link to="/forgot-password" className="text-red-700 dark:text-red-300 font-semibold text-xs hover:underline mt-1.5 block">
                {t('resetPassword.requestReset')}
              </Link>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full py-3.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white font-semibold text-sm shadow-[0_8px_20px_-8px_rgba(232,90,27,0.5)] transition-colors disabled:opacity-60 mt-1"
        >
          {isSubmitting ? (
            <span className="flex items-center justify-center gap-2">
              <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              {t('resetPassword.saving')}
            </span>
          ) : t('resetPassword.submitButton')}
        </button>
      </form>
    </div>
  );
};

export default ResetPasswordPage;
