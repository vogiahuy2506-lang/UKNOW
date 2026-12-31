import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { FaArrowRight, FaCheck } from 'react-icons/fa';
import { HiOutlineChatAlt2, HiOutlineShieldCheck } from 'react-icons/hi';
import { useI18n } from '../../i18n';
import { usePublicLandingOverrides } from '../../features/landing-customizer';
import PublicFooter from './components/PublicFooter';
import AnimatedSection from '../../components/AnimatedSection';
import AppLink from '../../components/common/AppLink';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '../../components/animate-ui';
import { EASE_OUT_EXPO } from '../../lib/motion';
import PricingSection from './components/PricingSection';
import HeroChatWidget from '../../features/hero/components/HeroChatWidget';
import heroSunlitBg from '../../assets/editorial/hero-sunlit-bg.jpg';
import darkSculptureBg from '../../assets/editorial/dark-sculpture-bg.jpg';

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

const COMMITMENTS = [
  {
    num: '01',
    label: 'MINH BẠCH CHI PHÍ',
    title: 'Không phụ phí ẩn theo từng tin nhắn',
    desc: 'Gửi tin Zalo cá nhân, Zalo nhóm và Gmail trong hạn mức gói mà không bị tính thêm cước phát sinh bất ngờ.',
  },
  {
    num: '02',
    label: 'ĐỒNG HÀNH 1-1',
    title: 'Hỗ trợ cài đặt Zalo & mẫu tin đầu tiên',
    desc: 'Đội ngũ kỹ thuật Việt Nam hướng dẫn trực tiếp cách quét QR kết nối, nhập danh sách khách và chạy chiến dịch đầu tiên.',
  },
  {
    num: '03',
    label: 'LINH HOẠT NÂNG CẤP',
    title: 'Bắt đầu miễn phí, mở rộng bất kỳ lúc nào',
    desc: 'Dùng thử trọn vẹn các tính năng cốt lõi trước khi nâng gói. Dữ liệu khách hàng và kịch bản luôn được giữ nguyên.',
  },
];

export default function PricingPage({ inApp = false }) {
  const { t } = useI18n();
  const { getOverride } = usePublicLandingOverrides('pricing');
  const faqs = getFaqs(t);

  const getValue = (key, fallback) => {
    const override = getOverride(key);
    return override || fallback;
  };

  return (
    <div className={`${inApp ? 'rounded-3xl border border-[#ECE6DC] dark:border-dk-border overflow-hidden' : 'min-h-screen'} bg-[#FBF8F3] dark:bg-dk-bg text-[#141413] dark:text-dk-text transition-colors overflow-x-clip`}>
      {/* ── 01. Warm Editorial Sunlit Header ── */}
      <section className={`relative px-4 sm:px-6 ${inApp ? 'pt-8 pb-6 md:pt-10 md:pb-8' : 'pt-24 pb-10 md:pt-28 md:pb-12'} overflow-hidden`}>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-96 opacity-75 dark:opacity-15"
          style={{
            backgroundImage: `url(${heroSunlitBg})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center top',
            maskImage: 'linear-gradient(to bottom, black 52%, transparent 100%)',
            WebkitMaskImage: 'linear-gradient(to bottom, black 52%, transparent 100%)',
          }}
        />
        <div className="max-w-4xl mx-auto text-center relative z-10">
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={EASE_OUT_EXPO}
            className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/95 dark:bg-dk-raised border border-[#E7DFD3] dark:border-dk-border text-[#451A03] dark:text-orange-300 text-xs font-medium mb-5"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B]" />
            <span data-edit="pricing.badge">{getValue('pricing.badge', t('pricingPage.badge'))}</span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...EASE_OUT_EXPO, delay: 0.04 }}
            className="font-editorial text-[#141413] dark:text-dk-text mb-4 tracking-[-0.025em] font-semibold text-balance"
            style={{ fontSize: 'clamp(34px, 4.8vw, 56px)', lineHeight: 1.06 }}
            data-edit="pricing.title"
          >
            {t('pricingPage.titlePrefix')}{' '}
            <em className="italic font-normal text-[#E85A1B]">
              {t('pricingPage.titleHighlight')}
            </em>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...EASE_OUT_EXPO, delay: 0.08 }}
            className="text-[#66625B] dark:text-dk-text2 text-sm sm:text-base max-w-2xl mx-auto mb-7 leading-relaxed"
            data-edit="pricing.subtitle"
          >
            {t('pricingPage.subtitle')}
          </motion.p>

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ ...EASE_OUT_EXPO, delay: 0.14 }}
            className="inline-flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 px-5 py-2.5 rounded-2xl sm:rounded-full bg-white/90 dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border text-xs font-mono text-[#524E47] dark:text-dk-text2"
          >
            <span className="inline-flex items-center gap-1.5">
              <FaCheck className="w-3 h-3 text-[#E85A1B]" />
              {t('pricingPage.trust1')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <FaCheck className="w-3 h-3 text-[#E85A1B]" />
              {t('pricingPage.trust2')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <FaCheck className="w-3 h-3 text-[#E85A1B]" />
              {t('pricingPage.trust3')}
            </span>
          </motion.div>
        </div>
      </section>

      {/* ── 02. Pricing Cards (fetched from /api/plans) ── */}
      <div className="border-t border-[#ECE6DC] dark:border-dk-border/60 bg-white dark:bg-dk-surface/20">
        <PricingSection embedded />
      </div>

      {/* ── 03. Deep Dark Architectural Commitment Band ── */}
      <section className="relative bg-[#0F1115] text-white border-y border-white/10 overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage: `url(${darkSculptureBg})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        />
        <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 py-16 md:py-20">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10 pb-8 border-b border-white/10">
            <div className="max-w-xl">
              <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] text-[#FF8A50] mb-3">
                <HiOutlineShieldCheck className="w-4 h-4" />
                <span>CAM KẾT RÕ RÀNG CHO DOANH NGHIỆP</span>
              </div>
              <h2
                className="font-editorial font-semibold tracking-[-0.02em] text-white"
                style={{ fontSize: 'clamp(28px, 3.6vw, 40px)', lineHeight: 1.12 }}
              >
                Đơn giản khi bắt đầu,{' '}
                <em className="italic font-normal text-[#FF8A50]">an tâm</em> khi vận hành
              </h2>
            </div>
            <p className="text-sm text-stone-400 max-w-sm leading-relaxed">
              Thiết kế để người không rành kỹ thuật vẫn tự triển khai chăm sóc khách hàng trong ngày đầu tiên.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {COMMITMENTS.map((item) => (
              <div
                key={item.num}
                className="rounded-2xl bg-white/[0.03] border border-white/10 p-6 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-5">
                    <span className="font-mono text-xs text-[#FF8A50]">{item.num}</span>
                    <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-stone-400">
                      {item.label}
                    </span>
                  </div>
                  <h3 className="font-editorial text-xl font-semibold text-white mb-2.5 leading-snug">
                    {item.title}
                  </h3>
                  <p className="text-sm text-stone-400 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── 04. Editorial 2-Column FAQ ── */}
      <section className="py-16 md:py-24 bg-[#FBF8F3] dark:bg-dk-bg">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            {/* Sticky Left Editorial Column */}
            <div className="lg:col-span-4 lg:sticky lg:top-24 space-y-5">
              <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] text-[#E85A1B]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B]" />
                <span>CÂU HỎI THƯỜNG GẶP</span>
              </div>
              <h2 className="font-editorial text-3xl md:text-4xl font-semibold tracking-[-0.02em] text-[#141413] dark:text-dk-text leading-tight">
                {t('pricingPage.faqTitle')}
              </h2>
              <p className="text-sm text-[#66625B] dark:text-dk-text2 leading-relaxed">
                {t('pricingPage.faqSubtitle')}
              </p>

              <div className="rounded-2xl bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border p-5 space-y-3">
                <div className="w-9 h-9 rounded-xl bg-[#FEF3C7] dark:bg-orange-950/40 text-[#E85A1B] dark:text-orange-300 flex items-center justify-center">
                  <HiOutlineChatAlt2 className="w-5 h-5" />
                </div>
                <div className="text-sm font-semibold text-[#141413] dark:text-dk-text">
                  Cần tư vấn chọn gói phù hợp?
                </div>
                <p className="text-xs text-[#66625B] dark:text-dk-text2 leading-relaxed">
                  Nhắn cho đội ngũ Founder AI để được tư vấn theo đúng số lượng khách và kênh bán hàng của bạn.
                </p>
                <Link
                  to="/contact"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E85A1B] dark:text-orange-400 hover:underline pt-1"
                >
                  <span>Liên hệ tư vấn trực tiếp</span>
                  <FaArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </div>

            {/* Right Accordion Column */}
            <div className="lg:col-span-8">
              <Accordion type="single" collapsible defaultValue="faq-0" className="space-y-3">
                {faqs.map((faq, i) => (
                  <AnimatedSection key={i} delay={i * 50}>
                    <AccordionItem
                      value={`faq-${i}`}
                      className="bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border rounded-2xl px-5 sm:px-6 hover:border-[#D9CFC0] dark:hover:border-orange-700/60 transition-colors"
                    >
                      <AccordionTrigger className="text-[15px] sm:text-base font-semibold text-[#141413] dark:text-dk-text py-5 text-left">
                        {faq.q}
                      </AccordionTrigger>
                      <AccordionContent className="text-sm text-[#66625B] dark:text-dk-text2 leading-relaxed pb-5">
                        {faq.a}
                      </AccordionContent>
                    </AccordionItem>
                  </AnimatedSection>
                ))}
              </Accordion>
            </div>
          </div>
        </div>
      </section>

      {/* ── 05. Final Editorial CTA Band (chỉ hiện ở trang public) ── */}
      {!inApp && (
        <>
          <section className="px-4 sm:px-6 pb-16 md:pb-20">
            <div className="max-w-6xl mx-auto rounded-3xl bg-[#0F1115] border border-white/10 px-6 py-10 sm:px-10 sm:py-12 text-white flex flex-col md:flex-row items-center justify-between gap-6">
              <div className="text-center md:text-left max-w-xl">
                <h2 className="font-editorial text-2xl sm:text-3xl font-semibold tracking-[-0.02em] mb-2">
                  Sẵn sàng tự động hoá chăm sóc khách hàng?
                </h2>
                <p className="text-sm text-stone-400 leading-relaxed">
                  Tạo tài khoản miễn phí ngay hôm nay, kết nối Zalo trong 30 giây và gửi chiến dịch đầu tiên.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 shrink-0">
                <AppLink
                  to="/register"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-sm font-semibold transition-colors min-h-[44px]"
                >
                  <span>Bắt đầu miễn phí</span>
                  <FaArrowRight className="w-3.5 h-3.5" />
                </AppLink>
                <Link
                  to="/contact"
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-white text-sm font-medium transition-colors min-h-[44px]"
                >
                  <span>Nhận tư vấn</span>
                </Link>
              </div>
            </div>
          </section>

          <PublicFooter />
          <HeroChatWidget />
        </>
      )}
    </div>
  );
}
