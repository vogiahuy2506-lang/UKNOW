import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  FaEnvelope, FaComments, FaUsers, FaChartBar, FaBolt, FaShieldAlt,
  FaCheck, FaArrowRight,
  FaLaptop, FaChartLine, FaLock,
  FaBullseye, FaClock, FaTools,
  FaPiggyBank,
} from 'react-icons/fa';
import HeroNavbar from './components/HeroNavbar';
import PublicFooter from './components/PublicFooter';
import HeroDashboardMock from './components/HeroDashboardMock';
import CampaignFlowLauncher from './components/CampaignFlowLauncher';
import AnimatedSection from '../../components/AnimatedSection';
import { BubbleBackground, HighlightText } from '../../components/animate-ui';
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

const getBenefits = (t) => [
  {
    icon: FaClock,
    title: t('heroPage.b1Title'),
    description: t('heroPage.b1Desc'),
  },
  {
    icon: FaUsers,
    title: t('heroPage.b2Title'),
    description: t('heroPage.b2Desc'),
  },
  {
    icon: FaPiggyBank,
    title: t('heroPage.b3Title'),
    description: t('heroPage.b3Desc'),
  },
  {
    icon: FaShieldAlt,
    title: t('heroPage.b4Title'),
    description: t('heroPage.b4Desc'),
  },
];

export default function HeroPage() {
  const { t } = useI18n();
  const { getOverride } = usePublicLandingOverrides('hero');
  const features = getFeatures(t);
  const steps = getSteps(t);
  const benefits = getBenefits(t);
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

      {/* ── Navigation ── */}
      <HeroNavbar />

      {/* ── Hero Section ── */}
      <BubbleBackground className="bg-white dark:bg-dk-bg">
      <section className="relative px-6 pt-12 pb-20 md:pt-16 md:pb-28 overflow-hidden">
        {/* Background dots */}
        <div className="absolute inset-0 opacity-[0.3] pointer-events-none" style={{
          backgroundImage: 'radial-gradient(#94a3b8 1px, transparent 1px)',
          backgroundSize: '24px 24px'
        }} />

        {/* Decorative shapes */}
        <div className="absolute top-16 left-8 w-24 h-24 border border-orange-200 dark:border-orange-800 rounded-full opacity-40" />
        <div className="absolute top-36 left-16 w-14 h-14 border border-blue-200 dark:border-blue-800 rounded-2xl rotate-12 opacity-40" />
        <div className="absolute bottom-20 right-16 w-20 h-20 border border-purple-200 dark:border-purple-800 rounded-full opacity-40" />
        <div className="absolute bottom-36 right-28 w-10 h-10 bg-orange-100 dark:bg-orange-950/40 rounded-lg rotate-45 opacity-30" />
        <div className="absolute top-1/2 left-6 w-6 h-6 bg-blue-100 dark:bg-blue-950/40 rounded-full opacity-25" />

        {/* Floating icons - minimal */}
        <svg className="absolute top-28 left-1/4 w-8 h-8 text-orange-400 opacity-25" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
        </svg>
        <svg className="absolute bottom-32 right-20 w-8 h-8 text-blue-400 opacity-25" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
        </svg>
        <svg className="absolute top-1/3 right-1/4 w-8 h-8 text-purple-400 opacity-25" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
        </svg>
        <svg className="absolute bottom-1/3 left-20 w-8 h-8 text-green-400 opacity-25" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <svg className="absolute top-1/2 right-10 w-8 h-8 text-rose-400 opacity-25" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
        </svg>

        <div className="max-w-4xl mx-auto text-center relative z-10">
          {/* Badge */}
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-slate-100 dark:bg-dk-raised text-slate-700 dark:text-dk-text2 text-sm font-medium mb-8 border border-transparent">
            <span className="w-2 h-2 rounded-full bg-orange-500" />
            <span data-edit="hero.tagline">{getValue('hero.tagline', t('heroPage.tagline'))}</span>
          </div>

          {/* Title */}
          <h1
            className="text-slate-900 dark:text-dk-text mb-6"
            style={{ fontSize: 'clamp(32px, 6vw, 56px)', lineHeight: 1.15, fontWeight: 600 }}
          >
            <span data-edit="hero.titleLine1">{getValue('hero.titleLine1', t('heroPage.heroTitleLine1'))}</span>{' '}
            <HighlightText className="text-orange-500">
              <span data-edit="hero.titleAccent">{getValue('hero.titleAccent', t('heroPage.heroTitleAccent'))}</span>
            </HighlightText>
            <br />
            <span data-edit="hero.titleLine2" className="text-orange-500">{getValue('hero.titleLine2', t('heroPage.heroTitleLine2'))}</span>
          </h1>

          {/* Subtitle */}
          <p
            className="text-slate-600 dark:text-dk-text2 text-lg md:text-xl max-w-2xl mx-auto mb-10 leading-relaxed"
            data-edit="hero.subtitle"
          >
            {getValue('hero.subtitle', t('heroPage.heroSubtitle'))}
          </p>

          {/* CTA Buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              to="/app"
              className="inline-flex items-center gap-2 px-8 py-4 bg-orange-500 text-white font-semibold rounded-lg hover:bg-orange-600 transition-colors text-base"
              data-edit="cta.button"
            >
              {t('heroPage.heroCtaPrimary')}
              <FaArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/pricing"
              className="inline-flex items-center gap-2 px-8 py-4 border border-slate-300 dark:border-dk-border-strong text-slate-700 dark:text-dk-text2 font-medium rounded-lg hover:bg-slate-50 dark:hover:bg-dk-raised transition-colors text-base"
            >
              {t('heroPage.heroCtaSecondary')}
            </Link>
          </div>

          {/* Trust indicators */}
          <div className="flex flex-wrap items-center justify-center gap-6 mt-10 text-sm text-slate-500 dark:text-dk-muted">
            <span className="flex items-center gap-2">
              <FaCheck className="w-4 h-4 text-green-500" />
              {t('heroPage.heroTrust1')}
            </span>
            <span className="flex items-center gap-2">
              <FaCheck className="w-4 h-4 text-green-500" />
              {t('heroPage.heroTrust2')}
            </span>
            <span className="flex items-center gap-2">
              <FaCheck className="w-4 h-4 text-green-500" />
              {t('heroPage.heroTrust3')}
            </span>
          </div>

          {/* Founder AI Dashboard Mock */}
          <AnimatedSection delay={200}>
            <div className="mt-6">
              <HeroDashboardMock />
            </div>
          </AnimatedSection>
        </div>
      </section>
      </BubbleBackground>

      {/* ── Divider ── */}
      <div className="max-w-6xl mx-auto px-6">
        <div className="h-px bg-gradient-to-r from-transparent via-slate-300 dark:via-dk-border-strong to-transparent" />
      </div>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* ── SECTION 1: Giải pháp thay đổi cuộc chơi ── */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      <section className="py-20 md:py-28 bg-white dark:bg-dk-bg relative overflow-hidden">
        {/* Grid background */}
        <div className="absolute inset-0 opacity-[0.3] pointer-events-none" style={{
          backgroundImage: 'radial-gradient(#94a3b8 1px, transparent 1px)',
          backgroundSize: '24px 24px'
        }} />
        <div className="max-w-6xl mx-auto px-6 relative z-10">
          <div className="text-center mb-16">
            <span className="inline-block px-4 py-1.5 bg-orange-100 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 rounded-full text-xs font-bold uppercase tracking-wider mb-4">
              {t('heroPage.section1Badge')}
            </span>
            <h2 className="text-3xl md:text-4xl font-semibold text-slate-900 dark:text-dk-text mb-4">
              {t('heroPage.section1Title')}
            </h2>
            <p className="text-slate-600 dark:text-dk-text2 max-w-xl mx-auto">
              {t('heroPage.section1Subtitle')}
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-x-10 gap-y-12">
            {features.map((feature, i) => (
              <AnimatedSection key={i} delay={i * 80}>
                <div className="flex gap-4">
                  <div className="w-12 h-12 bg-orange-100 dark:bg-orange-950/40 rounded-xl flex items-center justify-center shrink-0">
                    <feature.icon className="w-5 h-5 text-orange-600 dark:text-orange-400" />
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-slate-900 dark:text-dk-text mb-2">{feature.title}</h3>
                    <p className="text-slate-600 dark:text-dk-text2 text-sm leading-relaxed mb-3">{feature.description}</p>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/40 px-2 py-1 rounded">
                      {feature.highlight}
                    </span>
                  </div>
                </div>
              </AnimatedSection>
            ))}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* ── SECTION 2: Bắt đầu trong 15 phút ── */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      <section className="py-20 md:py-28 bg-slate-50/50 dark:bg-dk-surface/40">
        <div className="max-w-6xl mx-auto px-6">
          <div className="text-center mb-16">
            <span className="inline-block px-4 py-1.5 bg-slate-200 dark:bg-dk-strong text-slate-700 dark:text-dk-text2 rounded-full text-xs font-bold uppercase tracking-wider mb-4">
              {t('heroPage.section2Badge')}
            </span>
            <h2 className="text-3xl md:text-4xl font-semibold text-slate-900 dark:text-dk-text mb-4">
              {t('heroPage.section2Title')}
            </h2>
            <p className="text-slate-600 dark:text-dk-text2 max-w-lg mx-auto">
              {t('heroPage.section2Subtitle')}
            </p>
          </div>

          {/* Steps với timeline connector */}
          <div className="relative">
            {/* Desktop timeline line */}
            <div className="hidden md:block absolute top-16 left-[12.5%] right-[12.5%] h-0.5 bg-slate-200 dark:bg-dk-strong" />

            <div className="grid md:grid-cols-4 gap-8">
              {steps.map((step, i) => (
                <AnimatedSection key={i} delay={i * 100}>
                  <div className="text-center relative">
                    {/* Step number */}
                    <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-white dark:bg-dk-surface border-2 border-orange-500 text-orange-600 dark:text-orange-400 font-bold text-sm mb-6 relative z-10 shadow-sm">
                      {step.number}
                    </div>
                    {/* Icon */}
                    <div className="w-10 h-10 mx-auto mb-4 flex items-center justify-center text-slate-400 dark:text-dk-muted">
                      <step.icon className="w-5 h-5" />
                    </div>
                    {/* Content */}
                    <h3 className="text-base font-semibold text-slate-900 dark:text-dk-text mb-2">{step.title}</h3>
                    <p className="text-sm text-slate-600 dark:text-dk-text2 leading-relaxed">{step.description}</p>
                  </div>
                </AnimatedSection>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── Divider ── */}
      <div className="max-w-6xl mx-auto px-6">
        <div className="h-px bg-gradient-to-r from-transparent via-slate-300 dark:via-dk-border-strong to-transparent" />
      </div>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* ── SECTION 2.5: Xem chiến dịch chạy ntn trong hệ thống ── */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      <section className="py-20 md:py-28 bg-white dark:bg-dk-bg relative overflow-hidden">
        {/* Grid background */}
        <div className="absolute inset-0 opacity-[0.3] pointer-events-none" style={{
          backgroundImage: 'radial-gradient(#94a3b8 1px, transparent 1px)',
          backgroundSize: '24px 24px'
        }} />
        <div className="max-w-5xl mx-auto px-6 relative z-10">
          <CampaignFlowLauncher t={t} />

          <div className="mt-10 max-w-2xl mx-auto">
            <div className="bg-gradient-to-br from-orange-50 dark:from-orange-950/40 to-amber-50 dark:to-amber-950/40 border border-orange-200 dark:border-orange-800 rounded-xl p-4">
              <p className="text-xs text-orange-900 dark:text-orange-300 leading-relaxed">
                <span className="font-semibold">💡 {t('heroPage.campaignDemo.tipTitle') || 'Mẹo:'}</span>{' '}
                {t('heroPage.campaignDemo.tipContent') || 'Bạn có thể kết hợp cả 3 loại chiến dịch để tiếp cận khách hàng qua nhiều kênh.'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Divider ── */}
      <div className="max-w-6xl mx-auto px-6">
        <div className="h-px bg-gradient-to-r from-transparent via-slate-300 dark:via-dk-border-strong to-transparent" />
      </div>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* ── SECTION 3: Tại sao chọn Founder AI? ── */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      <section className="py-20 md:py-28 bg-white dark:bg-dk-bg relative overflow-hidden">
        {/* Grid background */}
        <div className="absolute inset-0 opacity-[0.3] pointer-events-none" style={{
          backgroundImage: 'radial-gradient(#94a3b8 1px, transparent 1px)',
          backgroundSize: '24px 24px'
        }} />
        <div className="max-w-5xl mx-auto px-6">
          <div className="text-center mb-16 relative z-10">
          <h2 className="text-[26px] md:text-[34px] font-semibold text-slate-900 dark:text-dk-text mb-4 whitespace-nowrap">
            {t('heroPage.section3Title')}
          </h2>
            <p className="text-slate-600 dark:text-dk-text2 max-w-lg mx-auto">
              {t('heroPage.section3Subtitle')}
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-8">
            {benefits.map((b, i) => (
              <AnimatedSection key={i} delay={i * 80}>
                <div className="h-full text-center p-6 rounded-2xl border border-slate-200 dark:border-dk-border bg-white/50 dark:bg-dk-surface/50 hover:border-orange-200 dark:hover:border-orange-700 hover:bg-orange-50/30 dark:hover:bg-orange-950/30 transition-colors relative z-10 flex flex-col items-center">
                  <div className="w-14 h-14 mb-5 flex items-center justify-center bg-orange-100 dark:bg-orange-950/40 rounded-xl shrink-0">
                    <b.icon className="w-6 h-6 text-orange-500" />
                  </div>
                  <h3 className="text-lg font-semibold text-slate-900 dark:text-dk-text mb-3 min-h-[3.5rem] flex items-center">{b.title}</h3>
                  <p className="text-sm text-slate-600 dark:text-dk-text2 leading-relaxed min-h-[3rem]">{b.description}</p>
                </div>
              </AnimatedSection>
            ))}
          </div>
        </div>
      </section>

      {/* ── Divider ── */}
      <div className="max-w-6xl mx-auto px-6">
        <div className="h-px bg-gradient-to-r from-transparent via-slate-300 dark:via-dk-border-strong to-transparent" />
      </div>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* ── SECTION 4: Đơn vị phát triển ── */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      <section className="py-20 md:py-24 bg-slate-50/40 dark:bg-dk-surface/40 relative overflow-hidden">
        {/* Grid background */}
        <div className="absolute inset-0 opacity-[0.3] pointer-events-none" style={{
          backgroundImage: 'radial-gradient(#94a3b8 1px, transparent 1px)',
          backgroundSize: '24px 24px'
        }} />
        <div className="max-w-4xl mx-auto px-6 text-center relative z-10">
          <span className="inline-block px-4 py-1.5 bg-slate-100 dark:bg-dk-raised text-slate-600 dark:text-dk-text2 rounded-full text-xs font-bold uppercase tracking-wider mb-6">
            {t('heroPage.section4Badge')}
          </span>
          <div className="flex items-center justify-center mb-4">
            <img
              src="/logo-digiso.png"
              alt="DIGISO Logo"
              className="h-16 md:h-20 w-auto dark:bg-dk-text dark:rounded-2xl dark:p-2"
            />
          </div>

          <p className="text-slate-600 dark:text-dk-text2 text-lg max-w-xl mx-auto mb-8 leading-relaxed text-center">
            {t('heroPage.section4Desc')}{' '}
            <span className="font-semibold text-slate-900 dark:text-dk-text whitespace-nowrap">{t('heroPage.section4CompanyName')}</span>.
          </p>

          <a
            href="https://digiso.vn"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-6 py-3 bg-orange-500 text-white font-medium rounded-lg hover:bg-orange-600 transition-colors text-sm"
          >
            {t('heroPage.section4Button')}
            <FaArrowRight className="w-4 h-4" />
          </a>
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

