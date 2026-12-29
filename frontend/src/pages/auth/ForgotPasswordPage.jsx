import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { HiOutlineMail, HiOutlineArrowLeft, HiOutlineCheckCircle } from 'react-icons/hi';
import { useI18n } from '../../i18n';
import { requestPasswordReset } from '../../features/auth/services/authApi.service';
import { EASE_OUT_EXPO, SPRING_SMOOTH } from '../../lib/motion';

const ForgotPasswordPage = () => {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!email.trim()) {
      setError(t('forgotPassword.validationEmail'));
      return;
    }
    setIsLoading(true);
    try {
      await requestPasswordReset({ email: email.trim() });
      setSubmitted(true);
    } catch {
      setError(t('forgotPassword.errorSend'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={EASE_OUT_EXPO}
      className="w-full"
    >
      <Link
        to="/login"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#66625B] dark:text-dk-text2 hover:text-[#E85A1B] dark:hover:text-orange-400 mb-6 transition-colors group"
      >
        <HiOutlineArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform" />
        <span>{t('forgotPassword.backToLogin')}</span>
      </Link>

      <AnimatePresence mode="wait">
        {submitted ? (
          <motion.div
            key="submitted"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={SPRING_SMOOTH}
            className="space-y-6"
          >
            <div className="p-6 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800 text-center space-y-3.5">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <HiOutlineCheckCircle className="w-7 h-7" />
              </div>
              <div>
                <p className="font-editorial text-xl font-semibold text-[#2C2825] dark:text-dk-text">
                  {t('forgotPassword.successTitle')}
                </p>
                <p className="text-[#66625B] dark:text-dk-text2 text-sm mt-2 leading-relaxed">
                  {t('forgotPassword.successMessage')} <strong className="text-[#2C2825] dark:text-dk-text">{email}</strong>{' '}
                  {t('forgotPassword.successNote')} <strong className="text-[#2C2825] dark:text-dk-text">{t('forgotPassword.successHour')}</strong>.
                </p>
              </div>
              <p className="text-[#78726A] dark:text-dk-muted text-xs">{t('forgotPassword.successSpamNote')}</p>
            </div>

            <Link
              to="/login"
              className="block w-full py-3.5 text-center font-semibold text-sm rounded-full text-white bg-[#E85A1B] hover:bg-[#D14C12] transition-colors shadow-[0_8px_20px_-8px_rgba(232,90,27,0.5)]"
            >
              {t('forgotPassword.backToLogin')}
            </Link>
          </motion.div>
        ) : (
          <motion.div key="form" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="mb-7">
              <div className="w-12 h-12 rounded-2xl bg-[#FFF3EC] dark:bg-orange-950/50 border border-[#F5D6C3] dark:border-orange-800/60 flex items-center justify-center mb-4">
                <HiOutlineMail className="w-6 h-6 text-[#E85A1B] dark:text-orange-400" />
              </div>
              <h1 className="font-editorial text-3xl font-semibold text-[#2C2825] dark:text-dk-text tracking-[-0.02em] mb-1.5">
                {t('forgotPassword.title')}
              </h1>
              <p className="text-sm text-[#66625B] dark:text-dk-text2 leading-relaxed">
                {t('forgotPassword.subtitle')}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#524E47] dark:text-dk-text2 mb-1.5">
                  {t('forgotPassword.emailLabel')}
                </label>
                <div className="relative group">
                  <HiOutlineMail className="w-4 h-4 text-[#8A847A] dark:text-dk-muted group-focus-within:text-[#E85A1B] absolute left-4 top-1/2 -translate-y-1/2 transition-colors pointer-events-none" />
                  <input
                    type="email"
                    className={`w-full pl-11 pr-4 py-3 border rounded-2xl outline-none transition-all text-sm text-[#2C2825] dark:text-dk-text bg-[#FBF8F3]/50 dark:bg-dk-inset placeholder:text-[#A39D94] dark:placeholder:text-dk-muted focus:bg-white dark:focus:bg-dk-inset ${
                      error
                        ? 'border-red-400 focus:border-red-500 focus:ring-4 focus:ring-red-500/10'
                        : 'border-[#E5DDD0] dark:border-dk-border hover:border-[#D9CFC0] dark:hover:border-dk-border-strong focus:border-[#E85A1B] focus:ring-4 focus:ring-[#E85A1B]/10'
                    }`}
                    placeholder={t('forgotPassword.emailPlaceholder')}
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); setError(''); }}
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                  />
                </div>
                {error && <p className="text-xs text-red-600 dark:text-red-400 mt-1.5">{error}</p>}
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white font-semibold text-sm shadow-[0_8px_20px_-8px_rgba(232,90,27,0.5)] transition-colors disabled:opacity-60"
              >
                {isLoading ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    {t('forgotPassword.sending')}
                  </span>
                ) : t('forgotPassword.submitButton')}
              </button>

              <p className="text-center text-sm text-[#66625B] dark:text-dk-text2">
                Nhớ mật khẩu?{' '}
                <Link
                  to="/login"
                  className="font-semibold text-[#E85A1B] dark:text-orange-400 hover:text-[#D14C12] hover:underline underline-offset-4 transition-colors"
                >
                  {t('forgotPassword.backToLogin')}
                </Link>
              </p>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export default ForgotPasswordPage;
