import { motion } from 'motion/react';
import { useI18n } from '../../i18n';
import { usePublicLandingOverrides } from '../../features/landing-customizer';
import PublicFooter from './components/PublicFooter';
import AnimatedSection from '../../components/AnimatedSection';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  BubbleBackground,
  HighlightText,
} from '../../components/animate-ui';
import { EASE_OUT_EXPO } from '../../lib/motion';
import PricingSection from './components/PricingSection';
import HeroChatWidget from '../../features/hero/components/HeroChatWidget';
import { FaCheck } from 'react-icons/fa';

const getFaqs = (t) => [
  {
    q: t('pricingPage.faq1Q'),
    a: t('pricingPage.faq1A'),
  },
  {
    q: t('pricingPage.faq2Q'),
    a: t('pricingPage.faq2A'),
  },
  {
    q: t('pricingPage.faq3Q'),
    a: t('pricingPage.faq3A'),
  },
  {
    q: t('pricingPage.faq4Q'),
    a: t('pricingPage.faq4A'),
  },
];

export default function PricingPage() {
  const { t } = useI18n();
  const { getOverride } = usePublicLandingOverrides('pricing');
  const faqs = getFaqs(t);

  const getValue = (key, fallback) => {
    const override = getOverride(key);
    return override || fallback;
  };

  return (
    <div className="min-h-screen bg-white dark:bg-dk-bg text-slate-900 dark:text-dk-text transition-colors">
      {/* ── Compact Header (đẩy PricingSection lên ngay màn hình đầu tiên) ── */}
      <BubbleBackground className="bg-white dark:bg-dk-bg">
        <section className="relative px-6 pt-8 pb-6 md:pt-10 md:pb-8 overflow-hidden">
          <div className="max-w-4xl mx-auto text-center relative z-10">
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={EASE_OUT_EXPO}
              className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-orange-50/90 dark:bg-dk-raised border border-orange-200/70 dark:border-dk-border text-slate-700 dark:text-dk-text2 text-xs font-medium mb-4 shadow-2xs"
            >
              <span className="w-2 h-2 rounded-full bg-orange-500" />
              <span data-edit="pricing.badge">{getValue('pricing.badge', t('pricingPage.badge'))}</span>
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...EASE_OUT_EXPO, delay: 0.04 }}
              className="text-slate-900 dark:text-dk-text mb-3 tracking-tight"
              style={{ fontSize: 'clamp(28px, 4.5vw, 44px)', lineHeight: 1.12, fontWeight: 700 }}
              data-edit="pricing.title"
            >
              {t('pricingPage.titlePrefix')}{' '}
              <HighlightText className="text-orange-600 dark:text-orange-400">
                {t('pricingPage.titleHighlight')}
              </HighlightText>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...EASE_OUT_EXPO, delay: 0.08 }}
              className="text-slate-600 dark:text-dk-text2 text-sm sm:text-base max-w-2xl mx-auto mb-5 leading-relaxed"
              data-edit="pricing.subtitle"
            >
              {t('pricingPage.subtitle')}
            </motion.p>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ ...EASE_OUT_EXPO, delay: 0.14 }}
              className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs sm:text-sm text-slate-500 dark:text-dk-muted"
            >
              <span className="inline-flex items-center gap-1.5">
                <FaCheck className="w-3.5 h-3.5 text-emerald-500" />
                {t('pricingPage.trust1')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <FaCheck className="w-3.5 h-3.5 text-emerald-500" />
                {t('pricingPage.trust2')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <FaCheck className="w-3.5 h-3.5 text-emerald-500" />
                {t('pricingPage.trust3')}
              </span>
            </motion.div>
          </div>
        </section>
      </BubbleBackground>

      {/* ── Pricing Cards (fetched from /api/plans) ── */}
      <div className="border-t border-slate-200/60 dark:border-dk-border/60">
        <PricingSection embedded />
      </div>

      {/* ── FAQ ── */}
      <section className="py-20 md:py-24 bg-slate-50/70 dark:bg-dk-surface/40 border-t border-slate-200/60 dark:border-dk-border/60">
        <div className="max-w-3xl mx-auto px-6 relative z-10">
          <div className="text-center mb-12">
            <h2 className="text-3xl md:text-4xl font-semibold text-slate-900 dark:text-dk-text mb-4">
              {t('pricingPage.faqTitle')}
            </h2>
            <p className="text-slate-600 dark:text-dk-text2">
              {t('pricingPage.faqSubtitle')}
            </p>
          </div>

          <Accordion type="single" collapsible defaultValue="faq-0" className="space-y-3">
            {faqs.map((faq, i) => (
              <AnimatedSection key={i} delay={i * 60}>
                <AccordionItem
                  value={`faq-${i}`}
                  className="bg-white dark:bg-dk-surface border border-slate-200 dark:border-dk-border rounded-xl px-6 hover:border-orange-200 dark:hover:border-orange-700 transition-colors"
                >
                  <AccordionTrigger className="text-base font-semibold text-slate-900 dark:text-dk-text py-5">
                    {faq.q}
                  </AccordionTrigger>
                  <AccordionContent className="text-sm text-slate-600 dark:text-dk-text2 leading-relaxed pb-5">
                    {faq.a}
                  </AccordionContent>
                </AccordionItem>
              </AnimatedSection>
            ))}
          </Accordion>
        </div>
      </section>

      <PublicFooter />
      <HeroChatWidget />
    </div>
  );
}
