import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { motion } from 'motion/react';
import { EASE_OUT_EXPO } from '../../lib/motion';
import { useAuthStore } from '../../stores/authStore';
import { useI18n } from '../../i18n';
import { sendVerificationCode, getInvitationInfo } from '../../features/auth/services/authApi.service';
import { trackEvent } from '../../utils/analytics';
import {
  HiOutlineLockClosed,
  HiOutlineEye,
  HiOutlineEyeOff,
  HiOutlineUser,
  HiOutlinePhone,
  HiOutlineMail,
  HiOutlineArrowLeft,
  HiOutlineCheck,
  HiOutlineShieldCheck,
  HiOutlineTag,
} from 'react-icons/hi';
import GoogleAuthButton from '../../components/GoogleAuthButton';
import ConsentAgreementText from '../../features/auth/components/ConsentAgreementText';
import { getPostAuthPath } from '../../utils/authRedirect';
import { PASSWORD_MIN_LENGTH, PASSWORD_PATTERN } from '../../utils/passwordValidation';
import { isValidAccountPhone } from '../../utils/phoneValidation';
import { getStoredReferralCode, captureReferralFromUrl, clearStoredReferralCode } from '../../utils/referralStorage';

const registerSchema = (t, { phoneOtpEnabled = false } = {}) => z.object({
  username: z
    .string()
    .min(3, t('register.usernameMinLen'))
    .max(50, t('register.usernameMaxLen'))
    .regex(/^[A-Za-z0-9]+$/, t('register.usernamePattern')),
  email: z.string().email(t('register.invalidEmail')),
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, t('register.passwordMinChars') || t('auth.passwordMinLength'))
    .regex(
      PASSWORD_PATTERN,
      t('auth.passwordPattern') || t('auth.passwordNeedLetter') || 'Mật khẩu phải chứa ít nhất một chữ cái và một số'
    ),
  confirmPassword: z.string(),
  fullName: z.string().optional(),
  phone: phoneOtpEnabled
    ? z.string().optional()
    : z.string()
      .min(1, t('register.phoneRequired'))
      .refine(isValidAccountPhone, { message: t('register.invalidPhone') }),
  referralCode: z.string().optional(),
}).refine((d) => d.password === d.confirmPassword, {
  message: t('auth.passwordMismatch'),
  path: ['confirmPassword'],
});

const RESEND_COOLDOWN = 60;

const INPUT_BASE =
  'w-full pl-11 pr-4 py-3 border rounded-2xl outline-none transition-all text-sm text-[#2C2825] dark:text-dk-text bg-[#FBF8F3]/50 dark:bg-dk-inset placeholder:text-[#A39D94] dark:placeholder:text-dk-muted focus:bg-white dark:focus:bg-dk-inset';
const INPUT_OK =
  'border-[#E5DDD0] dark:border-dk-border hover:border-[#D9CFC0] dark:hover:border-dk-border-strong focus:border-[#E85A1B] focus:ring-4 focus:ring-[#E85A1B]/10';
const INPUT_ERR =
  'border-red-400 focus:border-red-500 focus:ring-4 focus:ring-red-500/10';

const OtpStep = ({ email, formData, onBack }) => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { register: registerUser } = useAuthStore();

  const [digits, setDigits] = useState(['', '', '', '', '', '']);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [countdown, setCountdown] = useState(RESEND_COOLDOWN);
  const timerRef = useRef(null);
  const inputRefs = useRef([]);

  useEffect(() => {
    startTimer();
    inputRefs.current[0]?.focus();
    return () => clearInterval(timerRef.current);
  }, []);

  const startTimer = () => {
    clearInterval(timerRef.current);
    setCountdown(RESEND_COOLDOWN);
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

  const handleChange = (i, val) => {
    if (!/^\d*$/.test(val)) return;
    const next = [...digits];
    next[i] = val.slice(-1);
    setDigits(next);
    if (val && i < 5) inputRefs.current[i + 1]?.focus();
  };

  const handleKeyDown = (i, e) => {
    if (e.key === 'Backspace' && !digits[i] && i > 0) {
      inputRefs.current[i - 1]?.focus();
    }
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    const next = [...digits];
    for (let i = 0; i < pasted.length; i++) next[i] = pasted[i];
    setDigits(next);
    inputRefs.current[Math.min(pasted.length, 5)]?.focus();
  };

  const handleResend = async () => {
    setIsResending(true);
    try {
      await sendVerificationCode({ email });
      setDigits(['', '', '', '', '', '']);
      startTimer();
      toast.success(t('register.resendSuccess'));
      inputRefs.current[0]?.focus();
    } catch (err) {
      toast.error(err?.response?.data?.message || t('register.resendFailed'));
    } finally {
      setIsResending(false);
    }
  };

  const handleSubmit = async () => {
    const code = digits.join('');
    if (code.length < 6) {
      toast.error(t('auth.enterFullCode'));
      return;
    }
    setIsSubmitting(true);
    try {
      const result = await registerUser({ ...formData, emailVerificationCode: code });
      clearStoredReferralCode();
      trackEvent('sign_up', { method: 'email' });
      toast.success(t('auth.registerSuccess'));
      const trialDays = result?.data?.trial?.durationDays;
      if (trialDays) {
        toast.success(t('register.trialGranted', { days: trialDays }));
      }
      navigate(getPostAuthPath(result?.data?.user));
    } catch (err) {
      const resData = err?.response?.data;
      const firstFieldError = Array.isArray(resData?.errors) && resData.errors.length > 0 ? resData.errors[0] : null;
      const fieldPath = firstFieldError?.path || firstFieldError?.param;
      const msg = firstFieldError?.msg || resData?.message || t('auth.verificationFailed');
      toast.error(msg);

      const isOtpError =
        fieldPath === 'emailVerificationCode' ||
        fieldPath === 'otp' ||
        (Boolean(msg) && /mã xác minh|mã otp|mã xác thực|mã không đúng|mã đã hết hạn/i.test(msg));
      if (isOtpError && err?.response?.status === 400) {
        setDigits(['', '', '', '', '', '']);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const code = digits.join('');

  return (
    <motion.div
      initial={{ opacity: 0, x: 12 }}
      animate={{ opacity: 1, x: 0 }}
      transition={EASE_OUT_EXPO}
      className="w-full"
    >
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#66625B] dark:text-dk-text2 hover:text-[#E85A1B] dark:hover:text-orange-400 mb-6 transition-colors group"
      >
        <HiOutlineArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform" />
        <span>{t('register.back')}</span>
      </button>

      <div className="mb-7">
        <div className="w-12 h-12 rounded-2xl bg-[#FFF3EC] dark:bg-orange-950/50 border border-[#F5D6C3] dark:border-orange-800/60 flex items-center justify-center mb-4">
          <HiOutlineShieldCheck className="w-6 h-6 text-[#E85A1B] dark:text-orange-400" />
        </div>
        <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#2C2825] dark:text-dk-text mb-1.5 tracking-[-0.02em]">
          {t('register.verifyEmail')}
        </h1>
        <p className="text-[#66625B] dark:text-dk-text2 text-sm leading-relaxed">{t('register.enterOtpCode')}</p>
        <p className="font-semibold text-[#2C2825] dark:text-dk-text text-sm mt-1 font-mono">{email}</p>
      </div>

      {/* 6 ô OTP */}
      <div className="flex justify-center gap-2.5 mb-7">
        {digits.map((d, i) => (
          <input
            key={i}
            ref={(el) => (inputRefs.current[i] = el)}
            type="text"
            inputMode="numeric"
            maxLength={1}
            value={d}
            onChange={(e) => handleChange(i, e.target.value)}
            onKeyDown={(e) => handleKeyDown(i, e)}
            onPaste={i === 0 ? handlePaste : undefined}
            className="w-11 h-13 sm:w-12 sm:h-14 text-center text-xl font-bold font-mono border rounded-2xl outline-none transition-all text-[#2C2825] dark:text-dk-text bg-[#FBF8F3]/60 dark:bg-dk-inset border-[#E5DDD0] dark:border-dk-border focus:bg-white dark:focus:bg-dk-inset focus:border-[#E85A1B] focus:ring-4 focus:ring-[#E85A1B]/10"
          />
        ))}
      </div>

      <button
        type="button"
        onClick={handleSubmit}
        disabled={isSubmitting || code.length < 6}
        className="w-full py-3.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white font-semibold text-sm shadow-[0_8px_20px_-8px_rgba(232,90,27,0.5)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {isSubmitting ? (
          <span className="flex items-center justify-center gap-2">
            <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            {t('register.verifying')}
          </span>
        ) : t('register.confirmButton')}
      </button>

      <div className="mt-6 text-center text-sm text-[#66625B] dark:text-dk-text2">
        {t('register.didntReceiveCode')}{' '}
        {countdown > 0 ? (
          <span className="text-[#8A847A] dark:text-dk-muted font-mono">{t('register.resendAfter', { n: countdown })}</span>
        ) : (
          <button
            type="button"
            onClick={handleResend}
            disabled={isResending}
            className="font-semibold text-[#E85A1B] dark:text-orange-400 hover:text-[#D14C12] transition-colors disabled:opacity-50"
          >
            {isResending ? t('register.sending') : t('register.resendButton')}
          </button>
        )}
      </div>
    </motion.div>
  );
};

const Register = () => {
  const { t } = useI18n();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [step, setStep] = useState('form');
  const [isSendingCode, setIsSendingCode] = useState(false);
  const [otpData, setOtpData] = useState(null);
  const [agreed, setAgreed] = useState(false);
  const [searchParams] = useSearchParams();
  const inviteToken = searchParams.get('invite') || searchParams.get('token') || '';
  const emailFromUrl = searchParams.get('email') || '';
  const isInvite = Boolean(inviteToken);
  const [invitationInfo, setInvitationInfo] = useState(null);
  const { register: registerUser, googleLogin, phoneOtpEnabled, fetchPhoneOtpEnabled } = useAuthStore();
  const navigate = useNavigate();

  useEffect(() => {
    fetchPhoneOtpEnabled();
  }, [fetchPhoneOtpEnabled]);

  const phoneOtpEnabledRef = useRef(phoneOtpEnabled);
  phoneOtpEnabledRef.current = phoneOtpEnabled;

  const handleGoogleSuccess = async (tokenResponse) => {
    setIsSendingCode(true);
    try {
      const activeRefCode = (watch('referralCode') || '').trim() || getStoredReferralCode() || undefined;
      const result = await googleLogin({
        access_token: tokenResponse.access_token,
        ...(activeRefCode ? { referralCode: activeRefCode } : {}),
      });
      clearStoredReferralCode();
      toast.success(t('register.googleLoginSuccess'));
      const trialDays = result?.data?.trial?.durationDays;
      if (trialDays) {
        toast.success(t('register.trialGranted', { days: trialDays }));
      }
      navigate(getPostAuthPath(result?.data?.user));
    } catch (error) {
      const message = error.response?.data?.message || t('register.googleLoginFailed');
      toast.error(message);
    } finally {
      setIsSendingCode(false);
    }
  };

  const handleGoogleError = () => {
    toast.error(t('register.googleError'));
  };

  const initialReferralCode = captureReferralFromUrl() || getStoredReferralCode() || '';
  const { register, handleSubmit, watch, setValue, formState: { errors } } = useForm({
    resolver: (values, context, options) =>
      zodResolver(registerSchema(t, { phoneOtpEnabled: phoneOtpEnabledRef.current }))(values, context, options),
    defaultValues: {
      email: emailFromUrl,
      referralCode: initialReferralCode,
    },
  });

  useEffect(() => {
    if (inviteToken) {
      if (emailFromUrl) {
        setValue('email', emailFromUrl);
      } else {
        getInvitationInfo(inviteToken)
          .then((res) => {
            if (res.data?.success && res.data?.data?.email) {
              setValue('email', res.data.data.email);
              setInvitationInfo(res.data.data);
            }
          })
          .catch((err) => {
            console.error('Fetch invite info error:', err);
          });
      }
    }
  }, [inviteToken, emailFromUrl, setValue]);

  const onSubmit = async (data) => {
    if (!agreed) {
      toast.error(t('register.acceptAllTerms') || t('auth.acceptTerms'));
      return;
    }

    if (isInvite) {
      setIsSendingCode(true);
      try {
        const cleanRef = (data.referralCode || '').trim();
        const payload = {
          username: data.username,
          email: data.email,
          password: data.password,
          fullName: data.fullName?.trim() || undefined,
          phone: data.phone?.trim() || undefined,
          referralCode: cleanRef || undefined,
          inviteToken,
          consents: {
            terms: agreed,
            privacy: agreed,
            dpa: agreed,
          },
        };
        const result = await registerUser(payload);
        clearStoredReferralCode();
        trackEvent('sign_up', { method: 'employee_invite' });
        toast.success(t('auth.registerSuccess') || 'Đăng ký và kích hoạt tài khoản thành công!');
        const trialDays = result?.data?.trial?.durationDays;
        if (trialDays) {
          toast.success(t('register.trialGranted', { days: trialDays }));
        }
        navigate(getPostAuthPath(result?.data?.user));
      } catch (err) {
        const resData = err?.response?.data;
        const msg = resData?.message || t('auth.registrationFailed') || 'Đăng ký thất bại';
        toast.error(msg);
      } finally {
        setIsSendingCode(false);
      }
      return;
    }

    setIsSendingCode(true);
    try {
      await sendVerificationCode({
        email: data.email,
        username: data.username,
        ...(!phoneOtpEnabled && data.phone ? { phone: data.phone.trim() } : {}),
      });
      const cleanRef = (data.referralCode || '').trim();
      setOtpData({
        email: data.email,
        formData: {
          username: data.username,
          email: data.email,
          password: data.password,
          fullName: data.fullName?.trim() || undefined,
          phone: data.phone?.trim() || undefined,
          referralCode: cleanRef || undefined,
          consents: {
            terms: agreed,
            privacy: agreed,
            dpa: agreed,
          },
        },
      });
      setStep('otp');
    } catch (err) {
      toast.error(err?.response?.data?.message || t('register.sendCodeFailed'));
    } finally {
      setIsSendingCode(false);
    }
  };

  if (step === 'otp' && otpData) {
    return (
      <OtpStep
        email={otpData.email}
        formData={otpData.formData}
        onBack={() => setStep('form')}
      />
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={EASE_OUT_EXPO}
      className="w-full"
    >
      {/* Header */}
      <div className="mb-6">
        <h1 className="font-editorial text-3xl font-semibold text-[#2C2825] dark:text-dk-text tracking-[-0.02em]">
          {t('register.registerTitle')}
        </h1>
        <p className="text-[#66625B] dark:text-dk-text2 mt-1.5 text-sm leading-relaxed">
          {t('register.registerSubtitle')}
        </p>
      </div>

      {/* Invite Banner */}
      {isInvite && (
        <div className="mb-5 p-3.5 rounded-2xl bg-[#FFF7ED] dark:bg-orange-950/40 border border-[#F5D6C3] dark:border-orange-800 flex items-start gap-3">
          <div className="w-8 h-8 rounded-xl bg-[#FFF3EC] dark:bg-orange-950/60 flex items-center justify-center shrink-0 mt-0.5">
            <HiOutlineShieldCheck className="w-4 h-4 text-[#E85A1B] dark:text-orange-400" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#9A3412] dark:text-orange-300">
              Hoàn tất đăng ký thành viên được mời
            </h3>
            <p className="text-xs text-[#78726A] dark:text-orange-300/80 mt-0.5 leading-relaxed">
              Bạn được mời tham gia nhóm làm việc{invitationInfo?.ownerName ? ` bởi ${invitationInfo.ownerName}` : ''}. Vui lòng hoàn tất thông tin tài khoản bên dưới để bắt đầu làm việc.
            </p>
          </div>
        </div>
      )}

      {/* Step progress */}
      {!isInvite && (
        <div className="flex items-center gap-2 mb-6">
          <div className="flex items-center justify-center w-6 h-6 rounded-full bg-[#E85A1B] text-white text-xs font-semibold">1</div>
          <div className="flex-1 h-px bg-[#ECE6DC] dark:bg-dk-strong" />
          <div className="flex items-center justify-center w-6 h-6 rounded-full bg-[#F4EFE6] dark:bg-dk-raised text-[#78726A] dark:text-dk-text2 text-xs font-semibold border border-[#E5DDD0] dark:border-dk-border">2</div>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {/* Username & Email */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#524E47] dark:text-dk-text2 mb-1.5">
              {t('auth.usernameLabel')} <span className="text-red-500">*</span>
            </label>
            <div className="relative group">
              <HiOutlineUser className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8A847A] dark:text-dk-muted group-focus-within:text-[#E85A1B] transition-colors pointer-events-none" />
              <input
                type="text"
                {...register('username')}
                className={`${INPUT_BASE} ${errors.username ? INPUT_ERR : INPUT_OK}`}
                placeholder={t('register.usernamePlaceholder')}
                autoCapitalize="none"
                autoCorrect="off"
              />
            </div>
            {errors.username && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{errors.username.message}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#524E47] dark:text-dk-text2 mb-1.5">
              {t('common.email')} <span className="text-red-500">*</span>
            </label>
            <div className="relative group">
              <HiOutlineMail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8A847A] dark:text-dk-muted group-focus-within:text-[#E85A1B] transition-colors pointer-events-none" />
              <input
                type="email"
                {...register('email')}
                readOnly={Boolean(isInvite && (emailFromUrl || invitationInfo?.email))}
                className={
                  isInvite && (emailFromUrl || invitationInfo?.email)
                    ? 'w-full pl-11 pr-4 py-3 border rounded-2xl text-sm bg-[#F4EFE6] dark:bg-dk-raised text-[#66625B] dark:text-dk-text2 border-[#E5DDD0] dark:border-dk-border cursor-not-allowed'
                    : `${INPUT_BASE} ${errors.email ? INPUT_ERR : INPUT_OK}`
                }
                placeholder={t('register.emailPlaceholder')}
                autoCapitalize="none"
                autoCorrect="off"
              />
            </div>
            {errors.email && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{errors.email.message}</p>}
          </div>
        </div>

        {/* Full Name & Phone */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#524E47] dark:text-dk-text2 mb-1.5">
              {t('register.fullName')}
            </label>
            <div className="relative group">
              <HiOutlineUser className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8A847A] dark:text-dk-muted group-focus-within:text-[#E85A1B] transition-colors pointer-events-none" />
              <input
                type="text"
                {...register('fullName')}
                className={`${INPUT_BASE} ${INPUT_OK}`}
                placeholder={t('register.fullNamePlaceholder')}
              />
            </div>
          </div>

          {!phoneOtpEnabled && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#524E47] dark:text-dk-text2 mb-1.5">
                {t('register.phone')} <span className="text-red-500">*</span>
              </label>
              <div className="relative group">
                <HiOutlinePhone className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8A847A] dark:text-dk-muted group-focus-within:text-[#E85A1B] transition-colors pointer-events-none" />
                <input
                  type="tel"
                  {...register('phone')}
                  className={`${INPUT_BASE} ${errors.phone ? INPUT_ERR : INPUT_OK}`}
                  placeholder={t('register.phonePlaceholder')}
                />
              </div>
              {errors.phone && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{errors.phone.message}</p>}
            </div>
          )}
        </div>

        {/* Password & Confirm */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#524E47] dark:text-dk-text2 mb-1.5">
              {t('auth.password')} <span className="text-red-500">*</span>
            </label>
            <div className="relative group">
              <HiOutlineLockClosed className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8A847A] dark:text-dk-muted group-focus-within:text-[#E85A1B] transition-colors pointer-events-none" />
              <input
                type={showPassword ? 'text' : 'password'}
                {...register('password')}
                className={`${INPUT_BASE} pr-10 ${errors.password ? INPUT_ERR : INPUT_OK}`}
                placeholder="••••••••"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8A847A] dark:text-dk-muted hover:text-[#E85A1B] transition-colors p-1"
              >
                {showPassword ? <HiOutlineEyeOff className="w-4 h-4" /> : <HiOutlineEye className="w-4 h-4" />}
              </button>
            </div>
            {errors.password && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{errors.password.message}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#524E47] dark:text-dk-text2 mb-1.5">
              {t('auth.confirmPassword')} <span className="text-red-500">*</span>
            </label>
            <div className="relative group">
              <HiOutlineLockClosed className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8A847A] dark:text-dk-muted group-focus-within:text-[#E85A1B] transition-colors pointer-events-none" />
              <input
                type={showConfirmPassword ? 'text' : 'password'}
                {...register('confirmPassword')}
                className={`${INPUT_BASE} pr-10 ${errors.confirmPassword ? INPUT_ERR : INPUT_OK}`}
                placeholder="••••••••"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8A847A] dark:text-dk-muted hover:text-[#E85A1B] transition-colors p-1"
              >
                {showConfirmPassword ? <HiOutlineEyeOff className="w-4 h-4" /> : <HiOutlineEye className="w-4 h-4" />}
              </button>
            </div>
            {errors.confirmPassword && (
              <p className="text-xs text-red-600 dark:text-red-400 mt-1">{errors.confirmPassword.message}</p>
            )}
          </div>
        </div>

        {/* Referral Code */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#524E47] dark:text-dk-text2 mb-1.5">
            {t('register.referralCode')}
          </label>
          <div className="relative group">
            <HiOutlineTag className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8A847A] dark:text-dk-muted group-focus-within:text-[#E85A1B] transition-colors pointer-events-none" />
            <input
              type="text"
              {...register('referralCode')}
              className={`${INPUT_BASE} ${INPUT_OK} uppercase font-mono tracking-wider`}
              placeholder={t('register.referralCodePlaceholder')}
              maxLength={16}
            />
          </div>
        </div>

        {/* Consent Checkbox */}
        <div className="pt-1">
          <label className="flex items-start gap-3 cursor-pointer group">
            <div className="relative mt-0.5 shrink-0">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-5 h-5 border-2 border-[#D9CFC0] dark:border-dk-border-strong bg-white dark:bg-dk-inset rounded-md peer-checked:bg-[#E85A1B] peer-checked:border-[#E85A1B] transition-all flex items-center justify-center">
                {agreed && <HiOutlineCheck className="w-3.5 h-3.5 text-white stroke-[2.5]" />}
              </div>
            </div>
            <span className="text-xs text-[#66625B] dark:text-dk-text2 font-medium leading-relaxed group-hover:text-[#2C2825] dark:group-hover:text-dk-text transition-colors">
              <ConsentAgreementText linkClassName="text-[#E85A1B] dark:text-orange-400 hover:text-[#D14C12] font-semibold hover:underline underline-offset-2 transition-colors" />
            </span>
          </label>
        </div>

        {/* Submit */}
        <button
          type="submit"
          disabled={isSendingCode}
          className="w-full py-3.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white font-semibold text-sm shadow-[0_8px_20px_-8px_rgba(232,90,27,0.5)] transition-colors disabled:opacity-60 disabled:cursor-not-allowed mt-1"
        >
          {isSendingCode ? (
            <span className="flex items-center justify-center gap-2">
              <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              {isInvite ? 'Đang kích hoạt...' : t('register.sendingCode')}
            </span>
          ) : (
            isInvite ? 'Hoàn tất đăng ký & Kích hoạt' : t('register.registerButton')
          )}
        </button>
      </form>

      {import.meta.env.VITE_GOOGLE_CLIENT_ID && (
        <>
          <div className="flex items-center my-6">
            <div className="flex-1 h-px bg-[#ECE6DC] dark:bg-dk-strong" />
            <span className="px-3.5 text-[11px] font-mono text-[#8A847A] dark:text-dk-muted uppercase tracking-wider">
              {t('common.or')}
            </span>
            <div className="flex-1 h-px bg-[#ECE6DC] dark:bg-dk-strong" />
          </div>

          <GoogleAuthButton
            onSuccess={handleGoogleSuccess}
            onError={handleGoogleError}
            text={t('register.continueWithGoogle')}
            disabled={isSendingCode}
          />
        </>
      )}

      <p className="mt-7 text-center text-sm text-[#66625B] dark:text-dk-text2">
        {t('auth.alreadyHaveAccount')}{' '}
        <Link
          to="/login"
          className="text-[#E85A1B] dark:text-orange-400 hover:text-[#D14C12] font-semibold hover:underline underline-offset-4 transition-colors"
        >
          {t('auth.loginHere')}
        </Link>
      </p>
    </motion.div>
  );
};

export default Register;
