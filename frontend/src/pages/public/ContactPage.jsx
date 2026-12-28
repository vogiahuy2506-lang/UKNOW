import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { AnimatePresence, motion } from 'motion/react';
import {
  HiOutlineMail,
  HiOutlinePhone,
  HiOutlineLocationMarker,
  HiOutlineCheckCircle,
  HiOutlineArrowRight,
  HiOutlineClock,
  HiOutlineIdentification,
} from 'react-icons/hi';
import PublicFooter from './components/PublicFooter';
import { CopyButton } from '../../components/animate-ui';
import { EASE_OUT_EXPO, SPRING_SMOOTH } from '../../lib/motion';
import { submitContactForm } from '../../services/contactApi.service';
import { useI18n } from '../../i18n';
import { usePublicLandingOverrides } from '../../features/landing-customizer';
import HeroChatWidget from '../../features/hero/components/HeroChatWidget';
import { getVietnamClock, isWithinBusinessHours } from './businessHours';
import heroSunlitBg from '../../assets/editorial/hero-sunlit-bg.jpg';
import darkSculptureBg from '../../assets/editorial/dark-sculpture-bg.jpg';

const getChannels = (t) => [
  {
    icon: HiOutlineMail,
    label: t('contact.channelEmailLabel'),
    value: 'info@digiso.vn',
    meta: t('contact.channelEmailMeta'),
    href: 'mailto:info@digiso.vn',
  },
  {
    icon: HiOutlinePhone,
    label: t('contact.channelHotlineLabel'),
    value: '(+84) 877 909 606',
    meta: t('contact.channelHotlineMeta'),
    href: 'tel:+84877909606',
  },
  {
    icon: HiOutlineIdentification,
    label: t('contact.channelTaxIdLabel'),
    value: '0316725362',
    meta: t('contact.channelTaxIdMeta'),
    href: null,
  },
  {
    icon: HiOutlineLocationMarker,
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
    name: '',
    email: '',
    phone: '',
    company: '',
    message: '',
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
    <div className="min-h-screen bg-[#FBF8F3] dark:bg-dk-bg text-[#141413] dark:text-dk-text transition-colors overflow-x-clip">
      <section className="relative pt-24 pb-16 md:pt-28 md:pb-24 overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-96 opacity-75 dark:opacity-15"
          style={{
            backgroundImage: `url(${heroSunlitBg})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center top',
            maskImage: 'linear-gradient(to bottom, black 50%, transparent 100%)',
            WebkitMaskImage: 'linear-gradient(to bottom, black 50%, transparent 100%)',
          }}
        />

        <div className="max-w-6xl mx-auto px-4 sm:px-6 relative z-10">
          {/* Editorial Header */}
          <div className="text-center max-w-2xl mx-auto mb-10 md:mb-12">
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={EASE_OUT_EXPO}
              className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/95 dark:bg-dk-raised border border-[#E7DFD3] dark:border-dk-border text-[#451A03] dark:text-orange-300 text-xs font-medium mb-4"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B]" />
              <span data-edit="contact.tagline">
                {getValue('contact.tagline', t('contact.tagline'))}
              </span>
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...EASE_OUT_EXPO, delay: 0.04 }}
              className="font-editorial text-[#141413] dark:text-dk-text mb-3 tracking-[-0.025em] font-semibold text-balance"
              style={{ fontSize: 'clamp(34px, 4.6vw, 52px)', lineHeight: 1.08 }}
              data-edit="contact.title"
            >
              {t('contact.title')}{' '}
              <em className="italic font-normal text-[#E85A1B]">
                {t('contact.titleHighlight')}
              </em>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...EASE_OUT_EXPO, delay: 0.08 }}
              className="text-[#66625B] dark:text-dk-text2 text-sm sm:text-base leading-relaxed"
              data-edit="contact.subtitle"
            >
              {t('contact.subtitle')}
            </motion.p>
          </div>

          {/* High-Contrast Editorial Split: Deep Dark Hub + Paper White Form */}
          <div className="grid grid-cols-1 lg:grid-cols-[5fr_7fr] gap-6 lg:gap-8 items-stretch">
            {/* ── Left Panel — Deep Dark Editorial Contact Hub ── */}
            <div className="relative rounded-3xl bg-[#0F1115] border border-white/10 p-6 sm:p-8 text-white flex flex-col overflow-hidden">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-20"
                style={{
                  backgroundImage: `url(${darkSculptureBg})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }}
              />

              <div className="relative z-10 flex flex-col flex-1">
                {/* Live Vietnam business hours bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 mb-6 pb-5 border-b border-white/10">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.06] border border-white/10">
                    <span className="relative flex h-2 w-2">
                      {businessStatus.isOpen && (
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                      )}
                      <span
                        className={`relative inline-flex rounded-full h-2 w-2 ${
                          businessStatus.isOpen ? 'bg-emerald-400' : 'bg-stone-400'
                        }`}
                      />
                    </span>
                    <span className="text-xs font-medium text-stone-200">
                      {businessStatus.label}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-stone-400 flex items-center gap-1.5">
                    <HiOutlineClock className="w-3.5 h-3.5 text-[#FF8A50]" />
                    {t('contact.workHours')}
                  </span>
                </div>

                {/* Hub Heading */}
                <div className="mb-6">
                  <h2
                    className="font-editorial text-white leading-tight mb-2 font-semibold"
                    style={{ fontSize: 'clamp(22px, 2.8vw, 30px)' }}
                  >
                    {t('contact.connectWithTitle')}{' '}
                    <em className="italic font-normal text-[#FF8A50]">
                      {t('contact.connectWithBrand')}
                    </em>
                  </h2>
                  {businessStatus.detail && (
                    <p className="text-xs text-stone-400 leading-relaxed">
                      {businessStatus.detail}
                    </p>
                  )}
                </div>

                {/* Contact Channels */}
                <div className="space-y-3 flex-1">
                  {contactChannels.map((ch) => {
                    const inner = (
                      <>
                        <div className="w-10 h-10 rounded-xl bg-white/[0.07] border border-white/10 flex items-center justify-center shrink-0 text-[#FF8A50]">
                          <ch.icon className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-[11px] font-mono uppercase tracking-wider text-stone-400">
                            {ch.label}
                          </div>
                          <div className="text-sm font-semibold text-white truncate mt-0.5">
                            {ch.value}
                          </div>
                          <div className="text-[11px] text-stone-400 truncate">
                            {ch.meta}
                          </div>
                        </div>
                        {ch.href ? (
                          <HiOutlineArrowRight className="w-4 h-4 text-stone-500 group-hover:text-[#FF8A50] group-hover:translate-x-0.5 transition-all shrink-0" />
                        ) : (
                          <CopyButton
                            value={ch.value}
                            onCopy={() => toast.success(t('common.copied') || 'Đã sao chép')}
                            size="sm"
                          />
                        )}
                      </>
                    );

                    const cardClass = `group flex items-center gap-3.5 p-3.5 rounded-2xl border border-white/10 bg-white/[0.03] transition-colors ${
                      ch.href
                        ? 'hover:bg-white/[0.07] hover:border-white/20 cursor-pointer'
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

                {/* Reassuring SLA footer */}
                <div className="mt-6 pt-5 border-t border-white/10 flex items-center gap-2.5 text-xs text-stone-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FF8A50] shrink-0" />
                  <span>Phản hồi nhanh trong giờ hành chính, hỗ trợ trực tiếp qua Zalo & Email.</span>
                </div>
              </div>
            </div>

            {/* ── Right Panel — Paper White Editorial Form ── */}
            <div className="rounded-3xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-6 sm:p-8 flex flex-col">
              <div className="mb-6 flex items-start justify-between gap-3 pb-5 border-b border-[#F0EAE0] dark:border-dk-border">
                <div>
                  <h2
                    className="font-editorial text-[#141413] dark:text-dk-text leading-tight font-semibold"
                    style={{ fontSize: 'clamp(22px, 2.8vw, 30px)' }}
                  >
                    {t('contact.formPanelTitle')}{' '}
                    <em className="italic font-normal text-[#E85A1B]">
                      {t('contact.formPanelHighlight')}
                    </em>
                  </h2>
                </div>
                <div className="shrink-0 w-10 h-10 rounded-xl bg-[#FEF3C7] dark:bg-orange-950/40 text-[#E85A1B] dark:text-orange-300 flex items-center justify-center">
                  <HiOutlineMail className="w-5 h-5" />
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
                    className="flex-1 flex flex-col items-center justify-center text-center py-8"
                  >
                    <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-emerald-100 dark:bg-emerald-950/40 mb-4">
                      <HiOutlineCheckCircle className="w-7 h-7 text-emerald-600 dark:text-emerald-400" />
                    </div>
                    <h4 className="font-editorial text-xl font-semibold text-[#141413] dark:text-dk-text mb-1.5">
                      {t('contact.successTitle')}
                    </h4>
                    <p className="text-[#66625B] dark:text-dk-text2 mb-6 text-sm max-w-sm">
                      {t('contact.successMessage')}
                    </p>
                    <button
                      type="button"
                      onClick={() => setSubmitted(false)}
                      className="px-5 py-2.5 rounded-full border border-[#E5DDD0] dark:border-dk-border-strong text-[#141413] dark:text-dk-text font-medium hover:bg-[#F3ECE1] dark:hover:bg-dk-raised transition-colors text-sm"
                    >
                      {t('contact.sendAnother')}
                    </button>
                  </motion.div>
                ) : (
                  <form
                    onSubmit={handleSubmit}
                    className="space-y-4 flex-1 flex flex-col"
                    noValidate
                  >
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
                      <label className="block text-xs font-semibold uppercase tracking-wide text-[#524E47] dark:text-dk-text2 mb-1.5">
                        {t('contact.messageLabel')} <span className="text-red-500">*</span>
                      </label>
                      <textarea
                        name="message"
                        value={form.message}
                        onChange={handleChange}
                        rows={4}
                        placeholder={t('contact.messagePlaceholder')}
                        aria-invalid={!!errors.message}
                        className={`w-full px-4 py-3 rounded-xl border bg-[#FBF8F3]/60 dark:bg-dk-inset text-[#141413] dark:text-dk-text placeholder:text-[#9A948A] dark:placeholder:text-dk-muted outline-none transition-colors resize-none text-sm flex-1 focus:bg-white dark:focus:bg-dk-surface ${
                          errors.message
                            ? 'border-red-400 focus:border-red-500'
                            : 'border-[#E5DDD0] dark:border-dk-border focus:border-[#E85A1B]'
                        }`}
                      />
                      {errors.message ? (
                        <p className="mt-1 text-xs text-red-500">{errors.message}</p>
                      ) : (
                        <div className="text-[11px] font-mono text-[#8A847A] dark:text-dk-muted mt-1.5 text-right">
                          {form.message.length} / 5000
                        </div>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white font-semibold transition-colors disabled:opacity-60 disabled:cursor-not-allowed text-sm min-h-[48px]"
                    >
                      {submitting ? (
                        t('contact.submitting')
                      ) : (
                        <>
                          <span>{t('contact.submitButton')}</span>
                          <HiOutlineArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>

                    <p className="text-xs text-[#78726A] dark:text-dk-muted text-center">
                      {t('contact.privacyNote')}{' '}
                      <a
                        href="/privacy-policy"
                        className="text-[#E85A1B] dark:text-orange-400 hover:underline font-medium"
                      >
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

      <PublicFooter />
      <HeroChatWidget />
    </div>
  );
}

function FormField({ label, required, type = 'text', name, value, onChange, placeholder, error }) {
  return (
    <div className="flex flex-col">
      <label
        htmlFor={name}
        className="block text-xs font-semibold uppercase tracking-wide text-[#524E47] dark:text-dk-text2 mb-1.5"
      >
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
        className={`w-full px-4 py-2.5 rounded-xl border bg-[#FBF8F3]/60 dark:bg-dk-inset text-[#141413] dark:text-dk-text placeholder:text-[#9A948A] dark:placeholder:text-dk-muted outline-none transition-colors text-sm min-h-[44px] focus:bg-white dark:focus:bg-dk-surface ${
          error
            ? 'border-red-400 focus:border-red-500'
            : 'border-[#E5DDD0] dark:border-dk-border focus:border-[#E85A1B]'
        }`}
      />
      {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
    </div>
  );
}
