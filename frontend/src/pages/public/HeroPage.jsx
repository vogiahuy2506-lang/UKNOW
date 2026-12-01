import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  FaEnvelope, FaComments, FaUsers, FaChartBar, FaBolt, FaShieldAlt,
  FaCheck, FaArrowRight,
  FaLaptop, FaChartLine, FaLock,
  FaBullseye, FaTools,
} from 'react-icons/fa';
import HeroNavbar from './components/HeroNavbar';
import PublicFooter from './components/PublicFooter';
import HeroDashboardMock from './components/HeroDashboardMock';
import CampaignFlowLauncher from './components/CampaignFlowLauncher';
import AnimatedSection from '../../components/AnimatedSection';
import { BubbleBackground, HighlightText, RippleButton } from '../../components/animate-ui';
import { EASE_OUT_EXPO, SPRING_SNAPPY } from '../../lib/motion';
import HeroChatWidget from '../../features/hero/components/HeroChatWidget';
import CampaignFlowModal from '../../features/hero/components/CampaignFlowModal';
import { useI18n } from '../../i18n';
import { usePublicLandingOverrides } from '../../features/landing-customizer';

const getFeatures = (t) => [
  {
    icon: FaLaptop,
    title: t('heroPage.f1Title'),
    description: t('heroPage.f1Desc'),
    highlight: t('heroPage.f1Highlight'),
  },
  {
    icon: FaEnvelope,
    title: t('heroPage.f2Title'),
    description: t('heroPage.f2Desc'),
    highlight: t('heroPage.f2Highlight'),
  },
  {
    icon: FaComments,
    title: t('heroPage.f3Title'),
    description: t('heroPage.f3Desc'),
    highlight: t('heroPage.f3Highlight'),
  },
  {
    icon: FaUsers,
    title: t('heroPage.f4Title'),
    description: t('heroPage.f4Desc'),
    highlight: t('heroPage.f4Highlight'),
  },
  {
    icon: FaChartLine,
    title: t('heroPage.f5Title'),
    description: t('heroPage.f5Desc'),
    highlight: t('heroPage.f5Highlight'),
  },
  {
    icon: FaLock,
    title: t('heroPage.f6Title'),
    description: t('heroPage.f6Desc'),
    highlight: t('heroPage.f6Highlight'),
  },
];

const getSteps = (t) => [
  {
    number: '01',
    title: t('heroPage.s1Title'),
    description: t('heroPage.s1Desc'),
    icon: FaBolt,
  },
  {
    number: '02',
    title: t('heroPage.s2Title'),
    description: t('heroPage.s2Desc'),
    icon: FaTools,
  },
  {
    number: '03',
    title: t('heroPage.s3Title'),
    description: t('heroPage.s3Desc'),
    icon: FaBullseye,
  },
  {
    number: '04',
    title: t('heroPage.s4Title'),
    description: t('heroPage.s4Desc'),
    icon: FaChartBar,
  },
];

export default function HeroPage() {
  const { t } = useI18n();
  const { getOverride } = usePublicLandingOverrides('hero');
  const features = getFeatures(t);
  const steps = getSteps(t);
  const [campaignModalOpen, setCampaignModalOpen] = useState(false);
  const [campaignModalFlow, setCampaignModalFlow] = useState(null);

  useEffect(() => {
    const handler = (e) => {
      const key = e.detail?.flowKey;
      if (key) {
        setCampaignModalFlow(key);
        setCampaignModalOpen(true);
      }
    };
    window.addEventListener('open-campaign-flow', handler);
    return () => window.removeEventListener('open-campaign-flow', handler);
  }, []);

  const getValue = (baseKey, fallback) => {
    const override = getOverride(baseKey);
    return override || fallback;
  };

  return (
    <div className="min-h-screen bg-white dark:bg-dk-bg text-slate-900 dark:text-dk-text transition-colors">

      {/* ── Sticky Frosted Glass Header ── */}
      <HeroNavbar />

      {/* ── 1. HERO + BROWSER-FRAMED PRODUCT PREVIEW ── */}
      <BubbleBackground className="bg-white dark:bg-dk-bg">
        <section className="relative px-6 pt-10 pb-16 md:pt-16 md:pb-24 overflow-hidden">
          <div
            className="absolute inset-0 opacity-[0.18] pointer-events-none"
            style={{
              backgroundImage: 'radial-gradient(#94a3b8 1px, transparent 1px)',
              backgroundSize: '24px 24px',
              maskImage: 'radial-gradient(ellipse 75% 65% at 50% 30%, black 35%, transparent 100%)',
              WebkitMaskImage: 'radial-gradient(ellipse 75% 65% at 50% 30%, black 35%, transparent 100%)',
            }}
          />

          <div className="max-w-5xl mx-auto text-center relative z-10">
            {/* Pill Badge */}
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={EASE_OUT_EXPO}
              className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-orange-50/90 dark:bg-dk-raised border border-orange-200/70 dark:border-dk-border text-slate-700 dark:text-dk-text2 text-xs sm:text-sm font-medium mb-6 shadow-2xs"
            >
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-orange-500" />
              </span>
              <span data-edit="hero.tagline">{getValue('hero.tagline', t('heroPage.tagline'))}</span>
            </motion.div>

            {/* Editorial Headline */}
            <motion.h1
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...EASE_OUT_EXPO, delay: 0.05 }}
              className="text-slate-900 dark:text-dk-text mb-5 tracking-tight"
              style={{ fontSize: 'clamp(34px, 5.4vw, 58px)', lineHeight: 1.1, fontWeight: 700 }}
            >
              <span data-edit="hero.titleLine1">{getValue('hero.titleLine1', t('heroPage.heroTitleLine1'))}</span>{' '}
              <HighlightText className="text-orange-600 dark:text-orange-400">
                <span data-edit="hero.titleAccent">{getValue('hero.titleAccent', t('heroPage.heroTitleAccent'))}</span>
              </HighlightText>
              <br />
              <span data-edit="hero.titleLine2" className="text-orange-500">{getValue('hero.titleLine2', t('heroPage.heroTitleLine2'))}</span>
            </motion.h1>

            {/* Subtitle */}
            <motion.p
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...EASE_OUT_EXPO, delay: 0.1 }}
              className="text-slate-600 dark:text-dk-text2 text-base sm:text-lg md:text-xl max-w-2xl mx-auto mb-8 leading-relaxed"
              data-edit="hero.subtitle"
            >
              {getValue('hero.subtitle', t('heroPage.heroSubtitle'))}
            </motion.p>

            {/* Primary + Secondary CTA */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...EASE_OUT_EXPO, delay: 0.15 }}
              className="flex flex-col sm:flex-row items-center justify-center gap-3.5"
            >
              <Link to="/app" data-edit="cta.button">
                <RippleButton className="px-7 py-3.5 text-base font-semibold rounded-xl shadow-md shadow-orange-500/20 group">
                  <span>{t('heroPage.heroCtaPrimary')}</span>
                  <FaArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                </RippleButton>
              </Link>
              <Link
                to="/pricing"
                className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl border border-slate-300 dark:border-dk-border-strong bg-white/80 dark:bg-dk-surface/80 text-slate-700 dark:text-dk-text font-medium hover:bg-slate-50 dark:hover:bg-dk-raised transition-colors text-base"
              >
                {t('heroPage.heroCtaSecondary')}
              </Link>
            </motion.div>

            {/* Trust Row */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ ...EASE_OUT_EXPO, delay: 0.2 }}
              className="flex flex-wrap items-center justify-center gap-x-7 gap-y-2.5 mt-8 text-xs sm:text-sm text-slate-500 dark:text-dk-muted"
            >
              <span className="inline-flex items-center gap-2">
                <FaCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                {t('heroPage.heroTrust1')}
              </span>
              <span className="inline-flex items-center gap-2">
                <FaCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                {t('heroPage.heroTrust2')}
              </span>
              <span className="inline-flex items-center gap-2">
                <FaCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                {t('heroPage.heroTrust3')}
              </span>
            </motion.div>

            {/* FounderAI Dashboard Mock (đã có sẵn khung browser bên trong) */}
            <AnimatedSection delay={140}>
              <div className="mt-8">
                <HeroDashboardMock />
              </div>
            </AnimatedSection>
          </div>
        </section>
      </BubbleBackground>

      {/* ── 2. BENTO GRID: 6 TÍNH NĂNG CỐT LÕI ── */}
      <section className="py-20 md:py-24 bg-slate-50/70 dark:bg-dk-surface/40 border-y border-slate-200/60 dark:border-dk-border/60">
        <div className="max-w-6xl mx-auto px-6">
          <div className="text-center mb-14">
            <span className="inline-block px-4 py-1.5 bg-orange-100 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 rounded-full text-xs font-bold uppercase tracking-wider mb-4">
              {t('heroPage.section1Badge')}
            </span>
            <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-slate-900 dark:text-dk-text mb-3">
              {t('heroPage.section1Title')}
            </h2>
            <p className="text-slate-600 dark:text-dk-text2 max-w-xl mx-auto text-sm sm:text-base">
              {t('heroPage.section1Subtitle')}
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {features.map((feature, i) => (
              <AnimatedSection key={i} delay={i * 50}>
                <motion.div
                  whileHover={{ y: -3 }}
                  transition={SPRING_SNAPPY}
                  className="h-full rounded-2xl border border-slate-200/80 dark:border-dk-border bg-white dark:bg-dk-surface p-6 shadow-xs hover:shadow-md hover:border-orange-200 dark:hover:border-orange-700/60 transition-colors flex flex-col justify-between"
                >
                  <div>
                    <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white flex items-center justify-center shadow-sm shadow-orange-500/20 mb-4">
                      <feature.icon className="w-5 h-5" />
                    </div>
                    <h3 className="text-lg font-semibold text-slate-900 dark:text-dk-text mb-2">{feature.title}</h3>
                    <p className="text-slate-600 dark:text-dk-text2 text-sm leading-relaxed mb-4">{feature.description}</p>
                  </div>
                  <div>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/40 px-2.5 py-1 rounded-lg">
                      {feature.highlight}
                    </span>
                  </div>
                </motion.div>
              </AnimatedSection>
            ))}
          </div>

          {/* Security & Infrastructure Strip (gộp từ Benefits #4 để giữ cam kết HTTPS/TLS) */}
          <AnimatedSection delay={120}>
            <div className="mt-10 rounded-2xl border border-slate-200/80 dark:border-dk-border bg-white dark:bg-dk-surface px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-2xs">
              <div className="flex items-center gap-3 text-left">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <FaShieldAlt className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-dk-text">{t('heroPage.b4Title')}</p>
                  <p className="text-xs text-slate-600 dark:text-dk-text2">{t('heroPage.b4Desc')}</p>
                </div>
              </div>
              <Link
                to="/privacy-policy"
                className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline whitespace-nowrap shrink-0"
              >
                {t('footer.privacyPolicy')} →
              </Link>
            </div>
          </AnimatedSection>
        </div>
      </section>

      {/* ── 3. QUY TRÌNH 4 BƯỚC + MÔ PHỎNG CHIẾN DỊCH ── */}
      <section className="py-20 md:py-24 bg-white dark:bg-dk-bg">
        <div className="max-w-6xl mx-auto px-6">
          <div className="text-center mb-14">
            <span className="inline-block px-4 py-1.5 bg-slate-100 dark:bg-dk-raised text-slate-700 dark:text-dk-text2 rounded-full text-xs font-bold uppercase tracking-wider mb-4">
              {t('heroPage.section2Badge')}
            </span>
            <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-slate-900 dark:text-dk-text mb-3">
              {t('heroPage.section2Title')}
            </h2>
            <p className="text-slate-600 dark:text-dk-text2 max-w-lg mx-auto text-sm sm:text-base">
              {t('heroPage.section2Subtitle')}
            </p>
          </div>

          <div className="relative mb-16">
            <div className="hidden md:block absolute top-11 left-[12.5%] right-[12.5%] h-0.5 bg-gradient-to-r from-orange-200 via-orange-300 to-orange-200 dark:from-dk-border dark:via-orange-700/60 dark:to-dk-border" />

            <div className="grid md:grid-cols-4 gap-6">
              {steps.map((step, i) => (
                <AnimatedSection key={i} delay={i * 70}>
                  <motion.div
                    whileHover={{ y: -2 }}
                    transition={SPRING_SNAPPY}
                    className="h-full rounded-2xl border border-slate-200/80 dark:border-dk-border bg-white dark:bg-dk-surface p-6 text-center relative shadow-xs hover:shadow-md transition-shadow"
                  >
                    <div className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-white dark:bg-dk-surface border-2 border-orange-500 text-orange-600 dark:text-orange-400 font-bold text-sm mb-4 relative z-10 shadow-sm">
                      {step.number}
                    </div>
                    <div className="w-9 h-9 mx-auto mb-3 rounded-lg bg-slate-50 dark:bg-dk-raised flex items-center justify-center text-slate-500 dark:text-dk-text2">
                      <step.icon className="w-4 h-4" />
                    </div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-dk-text mb-2">{step.title}</h3>
                    <p className="text-sm text-slate-600 dark:text-dk-text2 leading-relaxed">{step.description}</p>
                  </motion.div>
                </AnimatedSection>
              ))}
            </div>
          </div>

          {/* Interactive Campaign Flow Simulator */}
          <div className="max-w-5xl mx-auto pt-6 border-t border-slate-100 dark:border-dk-border">
            <CampaignFlowLauncher t={t} />

            <div className="mt-8 max-w-2xl mx-auto">
              <div className="bg-gradient-to-br from-orange-50 dark:from-orange-950/40 to-amber-50 dark:to-amber-950/40 border border-orange-200 dark:border-orange-800 rounded-xl p-4 shadow-2xs">
                <p className="text-xs text-orange-900 dark:text-orange-300 leading-relaxed">
                  <span className="font-semibold">💡 {t('heroPage.campaignDemo.tipTitle') || 'Mẹo:'}</span>{' '}
                  {t('heroPage.campaignDemo.tipContent') || 'Bạn có thể kết hợp cả 3 loại chiến dịch để tiếp cận khách hàng qua nhiều kênh.'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── 4. FINAL CTA + DIGISO TRUST BAR ── */}
      <section className="py-16 md:py-20 bg-slate-50/70 dark:bg-dk-surface/40 border-t border-slate-200/60 dark:border-dk-border/60">
        <div className="max-w-5xl mx-auto px-6">
          <div className="rounded-3xl border border-slate-200/90 dark:border-dk-border bg-white dark:bg-dk-surface p-8 md:p-12 shadow-sm flex flex-col lg:flex-row items-center justify-between gap-8">
            <div className="text-center lg:text-left max-w-xl">
              <span className="inline-block px-3.5 py-1 bg-orange-100 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 rounded-full text-xs font-bold uppercase tracking-wider mb-3">
                {t('heroPage.section4Badge')}
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-dk-text mb-3">
                {t('heroPage.section3Title')}
              </h2>
              <p className="text-slate-600 dark:text-dk-text2 text-sm sm:text-base leading-relaxed">
                {t('heroPage.section4Desc')}{' '}
                <span className="font-semibold text-slate-900 dark:text-dk-text">{t('heroPage.section4CompanyName')}</span>.
              </p>
            </div>

            <div className="flex flex-col items-stretch gap-3 shrink-0 w-full sm:w-auto">
              <Link to="/app" className="w-full">
                <RippleButton className="w-full px-7 py-3.5 text-sm sm:text-base font-semibold rounded-xl shadow-md shadow-orange-500/20 whitespace-nowrap justify-center">
                  <span>{t('heroPage.heroCtaPrimary')}</span>
                  <FaArrowRight className="w-4 h-4" />
                </RippleButton>
              </Link>
              <a
                href="https://digiso.vn"
                target="_blank"
                rel="noopener noreferrer"
                className="group w-full inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl border border-slate-200/90 dark:border-dk-border bg-slate-50/80 dark:bg-dk-raised/60 hover:bg-white dark:hover:bg-dk-raised hover:border-orange-300 dark:hover:border-orange-500/50 text-sm font-semibold text-slate-700 dark:text-dk-text shadow-sm transition-all duration-200 whitespace-nowrap"
              >
                <span>{t('heroPage.section4Button')}</span>
                <FaArrowRight className="w-3.5 h-3.5 text-slate-400 dark:text-dk-muted group-hover:text-orange-500 group-hover:translate-x-0.5 transition-all duration-200" />
              </a>
            </div>
          </div>
        </div>
      </section>

      <PublicFooter />

      <HeroChatWidget />

      <CampaignFlowModal
        open={campaignModalOpen}
        flowKey={campaignModalFlow}
        onClose={() => setCampaignModalOpen(false)}
      />
    </div>
  );
}
