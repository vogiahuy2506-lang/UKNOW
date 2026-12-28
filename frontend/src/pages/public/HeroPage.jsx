import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  FaArrowRight,
  FaCheck,
  FaComments,
  FaEnvelope,
  FaLaptop,
  FaShieldAlt,
  FaTimes,
  FaUsers,
} from 'react-icons/fa';
import HeroNavbar from './components/HeroNavbar';
import PublicFooter from './components/PublicFooter';
import EditorialDarkStage from './components/EditorialDarkStage';
import AnimatedSection from '../../components/AnimatedSection';
import { EASE_OUT_EXPO } from '../../lib/motion';
import HeroChatWidget from '../../features/hero/components/HeroChatWidget';
import { useI18n } from '../../i18n';
import { usePublicLandingOverrides } from '../../features/landing-customizer';
import heroSunlitBg from '../../assets/editorial/hero-sunlit-bg.jpg';
import darkSculptureBg from '../../assets/editorial/dark-sculpture-bg.jpg';

const BEFORE_ITEMS = [
  'Nhắn từng khách Zalo bằng tay, quên theo dõi khách đã hỏi giá.',
  'Gửi tin lỗi nhưng chỉ hiện mã tiếng Anh khó hiểu, không biết sửa ở đâu.',
  'Đang chạy chiến dịch thì nick bị treo hoặc bỏ qua khách mà không báo lý do.',
  'Khách nhắn từ Zalo, Gmail, WhatsApp nằm rải rác, dễ bỏ sót đơn.',
];

const AFTER_ITEMS = [
  'Tự động chăm sóc khách qua Zalo & Email theo lịch an toàn, tự giãn cách.',
  'Mọi lỗi hiển thị tiếng Việt rõ ràng kèm nút bấm đi thẳng tới chỗ kết nối lại.',
  'Tự đối soát tin Zalo nhóm, tự mở khoá kết nối treo sau 5 phút, tự mở chặn sau 7–30 ngày.',
  'Gom mọi cuộc trò chuyện về 1 Hộp thư duy nhất, trợ lý AI trực trả lời 24/7.',
];

const THREE_STEPS = [
  {
    num: '01',
    title: 'Quét QR kết nối kênh',
    desc: 'Kết nối Zalo, Gmail hoặc WhatsApp chỉ trong 30 giây — không cần cài đặt kỹ thuật phức tạp.',
  },
  {
    num: '02',
    title: 'Chọn khách & mẫu tin',
    desc: 'Nhập danh sách khách từ Excel/Google Sheet hoặc dùng mẫu kịch bản có sẵn cho ngành của bạn.',
  },
  {
    num: '03',
    title: 'Bấm chạy & theo dõi nhẹ nhàng',
    desc: 'Hệ thống tự gửi an toàn, tự báo tiến độ rõ ràng và nhắc ngay khi có khách cần bạn chốt đơn.',
  },
];

export default function HeroPage() {
  const { t } = useI18n();
  const { getOverride } = usePublicLandingOverrides('hero');
  const getValue = (baseKey, fallback) => getOverride(baseKey) || fallback;

  return (
    <div className="min-h-screen bg-[#FBF8F3] dark:bg-dk-bg text-[#141413] dark:text-dk-text transition-colors">
      {/* ── Floating Translucent Pill-Badge Header ── */}
      <HeroNavbar />

      <main className="relative overflow-x-clip">
        {/* ── 1. WARM EDITORIAL HERO + DEEP DARK SHOWCASE STAGE ── */}
        <section className="relative px-6 pt-24 pb-20 md:pt-28 md:pb-24 overflow-hidden">
          {/* Bespoke Sunlit Editorial Backdrop Artwork */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[680px] opacity-85 dark:opacity-15"
            style={{
              backgroundImage: `url(${heroSunlitBg})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center top',
              maskImage: 'linear-gradient(to bottom, black 55%, transparent 100%)',
              WebkitMaskImage: 'linear-gradient(to bottom, black 55%, transparent 100%)',
            }}
          />

          <div className="max-w-[1160px] mx-auto relative z-10">
            <div className="text-center max-w-4xl mx-auto">
              {/* Editorial Eyebrow Pill */}
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={EASE_OUT_EXPO}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/85 dark:bg-dk-surface/90 backdrop-blur-sm border border-[#E7DFD3] dark:border-dk-border text-[#451A03] dark:text-orange-300 text-xs font-medium mb-7 shadow-[0_2px_8px_rgba(20,20,19,0.04)]"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B]" />
                <span data-edit="hero.tagline">
                  {getValue('hero.tagline', t('heroPage.tagline'))} · Dành cho chủ shop & doanh nghiệp nhỏ
                </span>
              </motion.div>

              {/* Editorial Serif Display Headline with Italic Amber Accent */}
              <motion.h1
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...EASE_OUT_EXPO, delay: 0.04 }}
                className="font-editorial text-[#141413] dark:text-dk-text font-semibold tracking-[-0.025em] mb-6 text-balance"
                style={{ fontSize: 'clamp(40px, 5.4vw, 66px)', lineHeight: 1.05 }}
              >
                <span data-edit="hero.titleLine1">{getValue('hero.titleLine1', t('heroPage.heroTitleLine1'))}</span>{' '}
                <em data-edit="hero.titleAccent" className="italic font-normal text-[#E85A1B]">
                  {getValue('hero.titleAccent', t('heroPage.heroTitleAccent'))}
                </em>{' '}
                <span data-edit="hero.titleLine2">{getValue('hero.titleLine2', t('heroPage.heroTitleLine2'))}</span>
              </motion.h1>

              {/* Clear Low-Tech Subtitle */}
              <motion.p
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...EASE_OUT_EXPO, delay: 0.08 }}
                className="text-[#66625B] dark:text-dk-text2 text-base sm:text-lg max-w-2xl mx-auto mb-9 leading-relaxed text-balance"
                data-edit="hero.subtitle"
              >
                {getValue('hero.subtitle', t('heroPage.heroSubtitle'))}
              </motion.p>

              {/* High-Contrast Amber Primary CTA + Clean Ghost Secondary */}
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...EASE_OUT_EXPO, delay: 0.12 }}
                className="flex flex-col sm:flex-row items-center justify-center gap-3.5 mb-6"
              >
                <Link
                  to="/app"
                  data-edit="cta.button"
                  className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-sm sm:text-[15px] font-semibold shadow-[0_10px_28px_-10px_rgba(232,90,27,0.55)] transition-all group"
                >
                  <span>{t('heroPage.heroCtaPrimary')}</span>
                  <FaArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                </Link>
                <Link
                  to="/pricing"
                  className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full bg-white/85 dark:bg-dk-surface border border-[#E7DFD3] dark:border-dk-border text-[#141413] dark:text-dk-text hover:border-[#E85A1B]/50 text-sm sm:text-[15px] font-medium transition-colors"
                >
                  {t('heroPage.heroCtaSecondary')}
                </Link>
              </motion.div>

              <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-mono text-[#66625B] dark:text-dk-muted mb-12">
                <span>{t('heroPage.heroTrust1')}</span>
                <span className="opacity-40">·</span>
                <span>{t('heroPage.heroTrust2')}</span>
                <span className="opacity-40">·</span>
                <span>{t('heroPage.heroTrust3')}</span>
              </div>
            </div>

            {/* Signature Deep Dark Showcase Stage */}
            <AnimatedSection delay={80}>
              <EditorialDarkStage />
            </AnimatedSection>
          </div>
        </section>

        {/* ── 2. TRƯỚC & SAU KHI DÙNG FOUNDERAI (Low-Tech Empathy) ── */}
        <section className="px-6 py-20 md:py-24 bg-[#FBF8F3] dark:bg-dk-bg border-t border-[#ECE6DC] dark:border-dk-border">
          <div className="max-w-[1160px] mx-auto">
            <div className="max-w-2xl mb-12">
              <p className="font-mono text-xs uppercase tracking-[0.12em] text-[#E85A1B] mb-3">
                01 / Vì sao chủ shop chọn FounderAI
              </p>
              <h2 className="font-editorial text-3xl sm:text-[42px] font-semibold tracking-[-0.02em] leading-[1.12] text-[#141413] dark:text-dk-text text-balance">
                Bớt việc lặp lại mỗi ngày, <em className="italic font-normal text-[#E85A1B]">tập trung bán hàng</em>
              </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Before */}
              <AnimatedSection>
                <div className="h-full rounded-2xl bg-[#F4EFE6]/80 dark:bg-dk-surface/60 border border-[#E7DFD3] dark:border-dk-border p-7 sm:p-8">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/80 dark:bg-dk-raised text-xs font-medium text-[#66625B] dark:text-dk-text2 mb-6">
                    Trước khi dùng FounderAI
                  </div>
                  <ul className="space-y-4">
                    {BEFORE_ITEMS.map((text) => (
                      <li key={text} className="flex items-start gap-3 text-sm sm:text-[15px] text-[#66625B] dark:text-dk-text2 leading-relaxed">
                        <span className="w-5 h-5 rounded-full bg-[#E7DFD3] dark:bg-dk-raised text-[#66625B] dark:text-dk-muted flex items-center justify-center shrink-0 mt-0.5">
                          <FaTimes className="w-2.5 h-2.5" />
                        </span>
                        <span>{text}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </AnimatedSection>

              {/* After */}
              <AnimatedSection delay={60}>
                <div className="h-full rounded-2xl bg-white dark:bg-dk-surface border border-[#E85A1B]/30 dark:border-orange-700/50 p-7 sm:p-8 shadow-[0_16px_40px_-24px_rgba(232,90,27,0.22)]">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FEF3C7] dark:bg-orange-950/40 text-xs font-semibold text-[#451A03] dark:text-orange-300 mb-6">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B]" />
                    Khi có FounderAI đồng hành
                  </div>
                  <ul className="space-y-4">
                    {AFTER_ITEMS.map((text) => (
                      <li key={text} className="flex items-start gap-3 text-sm sm:text-[15px] text-[#141413] dark:text-dk-text leading-relaxed font-medium">
                        <span className="w-5 h-5 rounded-full bg-[#E85A1B] text-white flex items-center justify-center shrink-0 mt-0.5">
                          <FaCheck className="w-2.5 h-2.5" />
                        </span>
                        <span>{text}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </AnimatedSection>
            </div>
          </div>
        </section>

        {/* ── 3. ASYMMETRIC BENTO SHOWCASE (Pure White Canvas) ── */}
        <section className="px-6 py-20 md:py-24 bg-white dark:bg-dk-surface/30 border-t border-[#ECE6DC] dark:border-dk-border">
          <div className="max-w-[1160px] mx-auto">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
              <div className="max-w-2xl">
                <p className="font-mono text-xs uppercase tracking-[0.12em] text-[#E85A1B] mb-3">
                  02 / Bộ công cụ cốt lõi
                </p>
                <h2 className="font-editorial text-3xl sm:text-[42px] font-semibold tracking-[-0.02em] leading-[1.12] text-[#141413] dark:text-dk-text text-balance">
                  Mọi công cụ Marketing cần thiết, <em className="italic font-normal text-[#E85A1B]">gọn trong một nơi</em>
                </h2>
              </div>
              <Link
                to="/app"
                className="inline-flex items-center gap-2 text-sm font-semibold text-[#141413] dark:text-dk-text hover:text-[#E85A1B] transition-colors shrink-0"
              >
                <span>Khám phá ngay</span>
                <FaArrowRight className="w-3.5 h-3.5 text-[#E85A1B]" />
              </Link>
            </div>

            {/* Asymmetric Bento Grid: 1 Hero Feature Card (2 cols) + 4 Crisp Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {/* Highlighted Flagship Card (spans 2 columns on desktop) */}
              <AnimatedSection className="lg:col-span-2">
                <div className="h-full rounded-2xl bg-[#FBF8F3] dark:bg-dk-surface border border-[#E7DFD3] dark:border-dk-border p-7 sm:p-8 flex flex-col justify-between gap-6">
                  <div>
                    <div className="flex items-center justify-between gap-3 mb-5">
                      <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FEF3C7] dark:bg-orange-950/40 text-[#451A03] dark:text-orange-300 text-xs font-semibold">
                        <FaEnvelope className="w-3 h-3 text-[#E85A1B]" />
                        Chăm sóc tự động Zalo & Email
                      </span>
                      <span className="font-mono text-xs text-[#66625B] dark:text-dk-muted">AN TOÀN TÀI KHOẢN</span>
                    </div>
                    <h3 className="font-editorial text-2xl sm:text-[28px] font-semibold text-[#141413] dark:text-dk-text leading-[1.2] mb-3">
                      {t('heroPage.f2Title')}
                    </h3>
                    <p className="text-sm sm:text-[15px] text-[#66625B] dark:text-dk-text2 leading-relaxed max-w-xl">
                      {t('heroPage.f2Desc')} Hệ thống tự giãn cách theo tốc độ an toàn, dịch toàn bộ lỗi sang tiếng Việt và tự đối soát trạng thái tin gửi.
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-3 pt-5 border-t border-[#E7DFD3] dark:border-dk-border">
                    <div>
                      <p className="font-mono text-lg sm:text-xl font-semibold text-[#141413] dark:text-dk-text tabular-nums">5 phút</p>
                      <p className="text-xs text-[#66625B] dark:text-dk-muted">Tự mở khoá khi treo</p>
                    </div>
                    <div>
                      <p className="font-mono text-lg sm:text-xl font-semibold text-[#141413] dark:text-dk-text tabular-nums">7–30 ngày</p>
                      <p className="text-xs text-[#66625B] dark:text-dk-muted">Tự mở lại số bị chặn</p>
                    </div>
                    <div>
                      <p className="font-mono text-lg sm:text-xl font-semibold text-[#E85A1B] tabular-nums">100%</p>
                      <p className="text-xs text-[#66625B] dark:text-dk-muted">Lý do lỗi tiếng Việt</p>
                    </div>
                  </div>
                </div>
              </AnimatedSection>

              {/* Card 2: Landing Page */}
              <AnimatedSection delay={40}>
                <div className="h-full rounded-2xl bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border p-7 flex flex-col justify-between gap-4 hover:border-[#E85A1B]/40 transition-colors">
                  <div>
                    <div className="w-10 h-10 rounded-xl bg-[#FBF8F3] dark:bg-dk-raised border border-[#E7DFD3] dark:border-dk-border text-[#E85A1B] flex items-center justify-center mb-5">
                      <FaLaptop className="w-4 h-4" />
                    </div>
                    <h3 className="text-lg font-semibold text-[#141413] dark:text-dk-text mb-2">
                      {t('heroPage.f1Title')}
                    </h3>
                    <p className="text-sm text-[#66625B] dark:text-dk-text2 leading-relaxed">
                      {t('heroPage.f1Desc')}
                    </p>
                  </div>
                  <Link to="/app" className="font-mono text-xs text-[#E85A1B] hover:underline">
                    Dựng nhanh bằng AI →
                  </Link>
                </div>
              </AnimatedSection>

              {/* Card 3: Unified AI Inbox */}
              <AnimatedSection delay={60}>
                <div className="h-full rounded-2xl bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border p-7 flex flex-col justify-between gap-4 hover:border-[#E85A1B]/40 transition-colors">
                  <div>
                    <div className="w-10 h-10 rounded-xl bg-[#FBF8F3] dark:bg-dk-raised border border-[#E7DFD3] dark:border-dk-border text-[#E85A1B] flex items-center justify-center mb-5">
                      <FaComments className="w-4 h-4" />
                    </div>
                    <h3 className="text-lg font-semibold text-[#141413] dark:text-dk-text mb-2">
                      {t('heroPage.f3Title')}
                    </h3>
                    <p className="text-sm text-[#66625B] dark:text-dk-text2 leading-relaxed">
                      {t('heroPage.f3Desc')}
                    </p>
                  </div>
                  <span className="font-mono text-xs text-[#66625B] dark:text-dk-muted">Zalo · WhatsApp · Telegram</span>
                </div>
              </AnimatedSection>

              {/* Card 4: CRM */}
              <AnimatedSection delay={80}>
                <div className="h-full rounded-2xl bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border p-7 flex flex-col justify-between gap-4 hover:border-[#E85A1B]/40 transition-colors">
                  <div>
                    <div className="w-10 h-10 rounded-xl bg-[#FBF8F3] dark:bg-dk-raised border border-[#E7DFD3] dark:border-dk-border text-[#E85A1B] flex items-center justify-center mb-5">
                      <FaUsers className="w-4 h-4" />
                    </div>
                    <h3 className="text-lg font-semibold text-[#141413] dark:text-dk-text mb-2">
                      {t('heroPage.f4Title')}
                    </h3>
                    <p className="text-sm text-[#66625B] dark:text-dk-text2 leading-relaxed">
                      {t('heroPage.f4Desc')}
                    </p>
                  </div>
                  <span className="font-mono text-xs text-[#66625B] dark:text-dk-muted">Tự động gom & phân loại</span>
                </div>
              </AnimatedSection>

              {/* Card 5: Security & Permissions */}
              <AnimatedSection delay={100}>
                <div className="h-full rounded-2xl bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border p-7 flex flex-col justify-between gap-4 hover:border-[#E85A1B]/40 transition-colors">
                  <div>
                    <div className="w-10 h-10 rounded-xl bg-[#FBF8F3] dark:bg-dk-raised border border-[#E7DFD3] dark:border-dk-border text-[#E85A1B] flex items-center justify-center mb-5">
                      <FaShieldAlt className="w-4 h-4" />
                    </div>
                    <h3 className="text-lg font-semibold text-[#141413] dark:text-dk-text mb-2">
                      {t('heroPage.f6Title')}
                    </h3>
                    <p className="text-sm text-[#66625B] dark:text-dk-text2 leading-relaxed">
                      {t('heroPage.f6Desc')}
                    </p>
                  </div>
                  <Link to="/privacy-policy" className="font-mono text-xs text-[#E85A1B] hover:underline">
                    {t('footer.privacyPolicy')} →
                  </Link>
                </div>
              </AnimatedSection>
            </div>
          </div>
        </section>

        {/* ── 4. DEEP DARK CONTRAST BAND: 3 BƯỚC TRONG 3 PHÚT ── */}
        <section className="px-6 py-20 md:py-24 bg-[#0F1115] text-white">
          <div className="max-w-[1160px] mx-auto">
            <div className="max-w-2xl mb-14">
              <p className="font-mono text-xs uppercase tracking-[0.12em] text-[#E85A1B] mb-3">
                03 / Bắt đầu không cần kỹ thuật
              </p>
              <h2 className="font-editorial text-3xl sm:text-[44px] font-semibold tracking-[-0.02em] leading-[1.1] text-white text-balance">
                Từ lúc đăng ký đến chiến dịch đầu tiên chỉ trong <em className="italic font-normal text-[#E85A1B]">3 phút</em>
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {THREE_STEPS.map((step, idx) => (
                <AnimatedSection key={step.num} delay={idx * 50}>
                  <div className="h-full rounded-2xl bg-white/[0.04] border border-white/10 p-7 hover:bg-white/[0.07] transition-colors">
                    <span className="font-editorial italic text-4xl text-[#E85A1B] block mb-5">
                      {step.num}
                    </span>
                    <h3 className="text-lg font-semibold text-white mb-2.5">{step.title}</h3>
                    <p className="text-sm text-slate-300/90 leading-relaxed">{step.desc}</p>
                  </div>
                </AnimatedSection>
              ))}
            </div>
          </div>
        </section>

        {/* ── 5. EDITORIAL TESTIMONIAL PULL-QUOTE ── */}
        <section className="px-6 py-20 md:py-24 bg-[#FBF8F3] dark:bg-dk-bg">
          <div className="max-w-4xl mx-auto text-center">
            <span className="inline-block font-mono text-xs uppercase tracking-[0.12em] text-[#E85A1B] mb-6">
              Câu chuyện từ người dùng
            </span>
            <blockquote className="font-editorial italic text-2xl sm:text-3xl md:text-[34px] leading-[1.35] text-[#141413] dark:text-dk-text mb-8 text-balance">
              “Trước đây gửi tin cho khách cũ rất sợ treo nick hay lỗi khó hiểu. Từ lúc chuyển sang FounderAI,{' '}
              <span className="not-italic font-semibold text-[#E85A1B]">
                mọi thứ gọn trên một màn hình và ai trong đội cũng tự chạy được
              </span>
              .”
            </blockquote>
            <div className="inline-flex items-center gap-3 px-4 py-2 rounded-full bg-white dark:bg-dk-surface border border-[#E7DFD3] dark:border-dk-border">
              <div className="w-8 h-8 rounded-full bg-[#E85A1B] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                MH
              </div>
              <div className="text-left">
                <p className="text-xs font-semibold text-[#141413] dark:text-dk-text leading-tight">Minh Hằng</p>
                <p className="text-[11px] text-[#66625B] dark:text-dk-muted leading-tight mt-0.5">
                  Chủ hệ thống đào tạo & bán lẻ · TP.HCM
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ── 6. FINAL CTA WITH BESPOKE DARK ARCHITECTURAL ARTWORK ── */}
        <section className="px-6 pb-20 md:pb-24 bg-[#FBF8F3] dark:bg-dk-bg">
          <div className="max-w-[1160px] mx-auto">
            <div className="relative rounded-[28px] overflow-hidden bg-[#0F1115] border border-white/10 p-8 sm:p-12 md:p-16 text-white shadow-[0_28px_70px_-24px_rgba(15,17,21,0.45)]">
              <img
                src={darkSculptureBg}
                alt=""
                aria-hidden="true"
                className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover opacity-80"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0F1115] via-[#0F1115]/85 to-transparent"
              />

              <div className="relative z-10 max-w-xl">
                <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-mono text-orange-300 mb-5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B]" />
                  {t('heroPage.section4Badge')}
                </span>
                <h2 className="font-editorial text-3xl sm:text-[42px] font-semibold tracking-[-0.02em] leading-[1.1] text-white mb-4 text-balance">
                  {t('heroPage.section3Title')}
                </h2>
                <p className="text-sm sm:text-base text-slate-300 leading-relaxed mb-8">
                  {t('heroPage.section4Desc')}{' '}
                  <span className="font-semibold text-white">{t('heroPage.section4CompanyName')}</span>.
                </p>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5">
                  <Link
                    to="/app"
                    className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-sm sm:text-[15px] font-semibold shadow-[0_10px_28px_-10px_rgba(232,90,27,0.6)] transition-all whitespace-nowrap"
                  >
                    <span>{t('heroPage.heroCtaPrimary')}</span>
                    <FaArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <a
                    href="https://digiso.vn"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-medium text-white transition-colors whitespace-nowrap"
                  >
                    <span>{t('heroPage.section4Button')}</span>
                    <FaArrowRight className="w-3.5 h-3.5 text-orange-300" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
      <HeroChatWidget />
    </div>
  );
}
