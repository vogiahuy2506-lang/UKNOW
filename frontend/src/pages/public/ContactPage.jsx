import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { AnimatePresence, motion } from 'motion/react';
import {
  HiOutlineMail, HiOutlinePhone, HiOutlineLocationMarker,
  HiOutlineCheckCircle, HiOutlineArrowRight,
  HiOutlineClock, HiOutlineIdentification,
} from 'react-icons/hi';
import PublicFooter from './components/PublicFooter';
import { BubbleBackground, CopyButton, HighlightText } from '../../components/animate-ui';
import { EASE_OUT_EXPO, SPRING_SMOOTH } from '../../lib/motion';
import { submitContactForm } from '../../services/contactApi.service';
import { useI18n } from '../../i18n';
import { usePublicLandingOverrides } from '../../features/landing-customizer';
import HeroChatWidget from '../../features/hero/components/HeroChatWidget';
import { getVietnamClock, isWithinBusinessHours } from './businessHours';

const getChannels = (t) => [
  {
    icon: HiOutlineMail,
    iconBg: 'bg-gradient-to-br from-orange-500 to-orange-600',
    iconRing: 'bg-orange-100 dark:bg-orange-950/40',
    label: t('contact.channelEmailLabel'),
    value: 'info@digiso.vn',
    meta: t('contact.channelEmailMeta'),
    href: 'mailto:info@digiso.vn',
  },
  {
    icon: HiOutlinePhone,
    iconBg: 'bg-gradient-to-br from-blue-500 to-indigo-600',
    iconRing: 'bg-blue-100 dark:bg-blue-950/40',
    label: t('contact.channelHotlineLabel'),
    value: '(+84) 877 909 606',
    meta: t('contact.channelHotlineMeta'),
    href: 'tel:+84877909606',
  },
  {
    icon: HiOutlineIdentification,
    iconBg: 'bg-gradient-to-br from-purple-500 to-pink-600',
    iconRing: 'bg-purple-100 dark:bg-purple-950/40',
    label: t('contact.channelTaxIdLabel'),
    value: '0316725362',
    meta: t('contact.channelTaxIdMeta'),
    href: null,
  },
  {
    icon: HiOutlineLocationMarker,
    iconBg: 'bg-gradient-to-br from-emerald-500 to-teal-600',
    iconRing: 'bg-emerald-100 dark:bg-emerald-950/40',
    label: t('contact.channelOfficeLabel'),
    value: t('contact.channelOfficeValue'),
    meta: t('contact.channelOfficeMeta'),
    href: 'https://maps.google.com/?q=I101B+Building,+Software+Park,+VNU-HCM,+Ho+Chi+Minh+City',
  },
];

function useBusinessStatus(t) {
  const [status, setStatus] = useState({ isOpen: false, label: '', detail: '' });

  useEffect(() => {
    const update = () => {
      const now = new Date();
      // Thứ 2 – Thứ 6, 8:30 – 17:00 GIỜ VIỆT NAM (businessHours.js), không theo múi giờ trình duyệt — kể cả giờ hiện ở {time}.
      const isOpen = isWithinBusinessHours(now);
      const timeStr = getVietnamClock(now).timeStr;

      setStatus({
        isOpen,
        label: isOpen ? t('contact.statusOpen') : t('contact.statusClosed'),
        detail: isOpen
          ? t('contact.statusOpenDetail', { time: timeStr })
          : t('contact.statusClosedDetail'),
      });
    };

    update();
    const timer = setInterval(update, 60000);
    return () => clearInterval(timer);
  }, [t]);

  return status;
}

export default function ContactPage() {
  const { t } = useI18n();
  const { getOverride } = usePublicLandingOverrides('contact');
  const businessStatus = useBusinessStatus(t);
  const contactChannels = getChannels(t);

  const getValue = (key, fallback) => {
    const override = getOverride(key);
    return override || fallback;
  };

  const [form, setForm] = useState({
    name: '', email: '', phone: '', company: '', message: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errors, setErrors] = useState({});

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const nextErrors = {};
    if (!form.name.trim()) nextErrors.name = t('contact.validationRequired');
    if (!form.email.trim()) {
      nextErrors.email = t('contact.validationRequired');
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      nextErrors.email = t('contact.validationEmail');
    }
    if (!form.message.trim()) {
      nextErrors.message = t('contact.validationRequired');
    } else if (form.message.trim().length < 10) {
      nextErrors.message = t('contact.validationMinLength', { n: 10 });
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const res = await submitContactForm(form);
      toast.success(res.data?.message || t('contact.sentSuccess'));
      setSubmitted(true);
      setForm({ name: '', email: '', phone: '', company: '', message: '' });
    } catch (err) {
      toast.error(err?.response?.data?.message || t('contact.errorMessage'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white dark:bg-dk-bg text-slate-900 dark:text-dk-text transition-colors">

      {/* ── DIRECT SPLIT LAYOUT (Không còn Hero Section thừa ở trên) ── */}
      <BubbleBackground className="bg-slate-50/60 dark:bg-dk-bg">
        <section className="pt-8 pb-14 md:pt-12 md:pb-20">
          <div className="max-w-6xl mx-auto px-6">
            <div className="text-center max-w-2xl mx-auto mb-8 md:mb-10">
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={EASE_OUT_EXPO}
                className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-orange-50/90 dark:bg-dk-raised border border-orange-200/70 dark:border-dk-border text-slate-700 dark:text-dk-text2 text-xs font-medium mb-4 shadow-2xs"
              >
                <span className="w-2 h-2 rounded-full bg-orange-500" />
                <span data-edit="contact.tagline">{getValue('contact.tagline', t('contact.tagline'))}</span>
              </motion.div>
              <motion.h1
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...EASE_OUT_EXPO, delay: 0.04 }}
                className="text-slate-900 dark:text-dk-text mb-3 tracking-tight"
                style={{ fontSize: 'clamp(28px, 4.5vw, 44px)', lineHeight: 1.12, fontWeight: 700 }}
                data-edit="contact.title"
              >
                {t('contact.title')}{' '}
                <HighlightText className="text-orange-600 dark:text-orange-400">
                  {t('contact.titleHighlight')}
                </HighlightText>
              </motion.h1>
              <motion.p
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...EASE_OUT_EXPO, delay: 0.08 }}
                className="text-slate-600 dark:text-dk-text2 text-sm sm:text-base leading-relaxed"
                data-edit="contact.subtitle"
              >
                {t('contact.subtitle')}
              </motion.p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[5fr_6fr] gap-6 lg:gap-8 items-stretch">

              {/* ── Left Panel — Contact Hub ── */}
              <div className="rounded-2xl border border-slate-200 dark:border-dk-border bg-gradient-to-b from-slate-50/50 dark:from-dk-inset to-white dark:to-dk-surface p-6 md:p-7 flex flex-col">
                {/* Status bar */}
                <div className="flex items-center justify-between mb-5">
                  <div className="flex items-center gap-2">
                    <span className="relative flex h-2 w-2">
                      {businessStatus.isOpen && (
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75" />
                      )}
                      <span className={`relative inline-flex rounded-full h-2 w-2 ${businessStatus.isOpen ? 'bg-green-500' : 'bg-slate-400'}`} />
                    </span>
                    <span className="text-xs font-semibold text-slate-700 dark:text-dk-text2">
                      {businessStatus.label}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-dk-muted flex items-center gap-1">
                    <HiOutlineClock className="w-3 h-3" />
                    {t('contact.workHours')}
                  </span>
                </div>

                {/* Header */}
                <div className="mb-5">
                  <h3
                    className="text-slate-900 dark:text-dk-text leading-tight mb-1.5"
                    style={{ fontSize: 'clamp(20px, 2.6vw, 26px)', fontWeight: 600 }}
                  >
                    {t('contact.connectWithTitle')}{' '}
                    <span className="text-orange-500">{t('contact.connectWithBrand')}</span>
                  </h3>
                </div>

                {/* Channel list — icon block style */}
                <div className="space-y-2.5 flex-1">
                  {contactChannels.map((ch) => {
                    const inner = (
                      <>
                        <div className={`relative w-10 h-10 rounded-xl ${ch.iconRing} flex items-center justify-center shrink-0`}>
                          <div className={`w-7 h-7 rounded-lg ${ch.iconBg} flex items-center justify-center`}>
                            <ch.icon className="w-3.5 h-3.5 text-white" />
                          </div>
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-[11px] font-medium text-slate-500 dark:text-dk-muted">
                            {ch.label}
                          </div>
                          <div className="text-sm font-semibold text-slate-900 dark:text-dk-text truncate">
                            {ch.value}
                          </div>
                          <div className="text-[11px] text-slate-400 dark:text-dk-muted truncate">
                            {ch.meta}
                          </div>
                        </div>
                        {ch.href ? (
                          <HiOutlineArrowRight className="w-4 h-4 text-slate-300 dark:text-dk-border-strong group-hover:text-orange-500 group-hover:translate-x-0.5 transition-all shrink-0" />
                        ) : (
                          <CopyButton
                            value={ch.value}
                            onCopy={() => toast.success(t('common.copied') || 'Đã sao chép')}
                            size="sm"
                          />
                        )}
                      </>
                    );

                    const cardClass = `group flex items-center gap-3.5 p-3 rounded-xl border border-slate-200 dark:border-dk-border bg-white dark:bg-dk-raised/40 transition-all ${ch.href
                      ? 'hover:border-orange-300 dark:hover:border-orange-700 hover:shadow-sm cursor-pointer'
                      : 'cursor-default'
                      }`;

                    return ch.href ? (
                      <a
                        key={ch.label}
                        href={ch.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={cardClass}
                      >
                        {inner}
                      </a>
                    ) : (
                      <div key={ch.label} className={cardClass}>
                        {inner}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* ── Right Panel — Form ── */}
              <div className="rounded-2xl border border-slate-200 dark:border-dk-border bg-white dark:bg-dk-surface p-6 md:p-7 flex flex-col">
                {/* Header */}
                <div className="mb-6 flex items-start justify-between gap-3">
                  <div>
                    <h3
                      className="text-slate-900 dark:text-dk-text leading-tight mb-1.5"
                      style={{ fontSize: 'clamp(20px, 2.6vw, 26px)', fontWeight: 600 }}
                    >
                      {t('contact.formPanelTitle')}{' '}
                      <span className="text-orange-500">{t('contact.formPanelHighlight')}</span>
                    </h3>
                  </div>
                  <div className="shrink-0 w-9 h-9 rounded-lg bg-orange-50 dark:bg-orange-950/40 flex items-center justify-center">
                    <HiOutlineMail className="w-4 h-4 text-orange-500" />
                  </div>
                </div>

                <AnimatePresence mode="wait">
                  {submitted ? (
                    <motion.div
                      key="submitted"
                      initial={{ opacity: 0, scale: 0.96 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.96 }}
                      transition={SPRING_SMOOTH}
                      className="flex-1 flex flex-col items-center justify-center text-center py-6"
                    >
                      <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-green-100 dark:bg-green-950/40 mb-3">
                        <HiOutlineCheckCircle className="w-6 h-6 text-green-600 dark:text-green-400" />
                      </div>
                      <h4 className="text-base font-semibold text-slate-900 dark:text-dk-text mb-1">
                        {t('contact.successTitle')}
                      </h4>
                      <p className="text-slate-600 dark:text-dk-text2 mb-5 text-sm">
                        {t('contact.successMessage')}
                      </p>
                      <button
                        type="button"
                        onClick={() => setSubmitted(false)}
                        className="px-4 py-2 rounded-lg border border-slate-300 dark:border-dk-border-strong text-slate-700 dark:text-dk-text2 font-medium hover:bg-slate-50 dark:hover:bg-dk-raised transition-colors text-sm"
                      >
                        {t('contact.sendAnother')}
                      </button>
                    </motion.div>
                  ) : (
                    <form onSubmit={handleSubmit} className="space-y-4 flex-1 flex flex-col" noValidate>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <FormField
                          label={t('contact.nameLabel')}
                          name="name"
                          value={form.name}
                          onChange={handleChange}
                          placeholder={t('contact.namePlaceholder')}
                          error={errors.name}
                          required
                        />
                        <FormField
                          label={t('contact.emailLabel')}
                          type="email"
                          name="email"
                          value={form.email}
                          onChange={handleChange}
                          placeholder={t('contact.emailPlaceholder')}
                          error={errors.email}
                          required
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <FormField
                          label={t('contact.phoneLabel')}
                          type="tel"
                          name="phone"
                          value={form.phone}
                          onChange={handleChange}
                          placeholder={t('contact.phonePlaceholder')}
                        />
                        <FormField
                          label={t('contact.companyLabel')}
                          name="company"
                          value={form.company}
                          onChange={handleChange}
                          placeholder={t('contact.companyPlaceholder')}
                        />
                      </div>

                      <div className="flex-1 flex flex-col">
                        <label className="block text-sm font-medium text-slate-700 dark:text-dk-text2 mb-1.5">
                          {t('contact.messageLabel')} <span className="text-red-500">*</span>
                        </label>
                        <textarea
                          name="message"
                          value={form.message}
                          onChange={handleChange}
                          rows={4}
                          placeholder={t('contact.messagePlaceholder')}
                          aria-invalid={!!errors.message}
                          className={`w-full px-3.5 py-2.5 rounded-lg border bg-white dark:bg-dk-inset text-slate-900 dark:text-dk-text placeholder:text-slate-400 dark:placeholder:text-dk-muted outline-none transition-colors resize-none text-sm flex-1 ${errors.message
                            ? 'border-red-400 focus:border-red-500'
                            : 'border-slate-200 dark:border-dk-border focus:border-orange-400'
                            }`}
                        />
                        {errors.message ? (
                          <p className="mt-1 text-xs text-red-500">{errors.message}</p>
                        ) : (
                          <div className="text-xs text-slate-400 dark:text-dk-muted mt-1 text-right">
                            {form.message.length} / 5000
                          </div>
                        )}
                      </div>

                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-semibold transition-colors disabled:opacity-60 disabled:cursor-not-allowed text-sm shadow-sm"
                      >
                        {submitting ? t('contact.submitting') : (
                          <>{t('contact.submitButton')} <HiOutlineArrowRight className="w-4 h-4" /></>
                        )}
                      </button>

                      <p className="text-xs text-slate-500 dark:text-dk-muted text-center">
                        {t('contact.privacyNote')}{' '}
                        <a href="/privacy-policy" className="text-orange-600 dark:text-orange-400 hover:underline font-medium">
                          {t('contact.privacyLink')}
                        </a>
                      </p>
                    </form>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </section>
      </BubbleBackground>

      <PublicFooter />
      <HeroChatWidget />
    </div>
  );
}

function FormField({ label, required, type = 'text', name, value, onChange, placeholder, error }) {
  return (
    <div className="flex flex-col">
      <label htmlFor={name} className="block text-sm font-medium text-slate-700 dark:text-dk-text2 mb-1.5">
        {label} {required && <span className="text-red-500">*</span>}
      </label>
      <input
        id={name}
        type={type}
        name={name}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        aria-invalid={!!error}
        className={`w-full px-3.5 py-2.5 rounded-lg border bg-white dark:bg-dk-inset text-slate-900 dark:text-dk-text placeholder:text-slate-400 dark:placeholder:text-dk-muted outline-none transition-colors text-sm ${error
          ? 'border-red-400 focus:border-red-500'
          : 'border-slate-200 dark:border-dk-border focus:border-orange-400'
          }`}
      />
      {error && (
        <p className="mt-1 text-xs text-red-500">{error}</p>
      )}
    </div>
  );
}
