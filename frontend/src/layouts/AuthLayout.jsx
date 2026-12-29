import { HiOutlineArrowLeft } from 'react-icons/hi';
import founderaiLogo from '../assets/icons/founderai-logo.png';
import heroSunlitBg from '../assets/editorial/hero-sunlit-bg.jpg';
import LanguageSwitcher from '../components/LanguageSwitcher';
import ThemeToggleButton from '../components/common/ThemeToggleButton';
import MarketingLink from '../components/common/MarketingLink';
import { useI18n } from '../i18n';

/**
 * Auth Layout — Centered Sunlit Editorial Canvas:
 * - Nền kem nắng #FBF8F3 tràn toàn màn hình, đồng bộ tuyệt đối với Landing Page và Workspace
 * - Các link Trang chủ / Bảo mật / Điều khoản dùng MarketingLink để nhảy đúng về domain Marketing
 * - 1 thẻ Paper White #FFFFFF bo tròn đặt giữa màn hình, tối ưu tập trung cho người dùng low-tech
 */
const AuthLayout = ({ children }) => {
  const { t } = useI18n();

  return (
    <div className="min-h-screen relative flex flex-col bg-[#FBF8F3] dark:bg-dk-bg text-[#2C2825] dark:text-dk-text font-sans selection:bg-[#E85A1B] selection:text-white transition-colors overflow-x-clip">
      {/* Soft Sunlit Top Wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[360px] opacity-65 dark:opacity-12"
        style={{
          backgroundImage: `url(${heroSunlitBg})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center top',
          maskImage: 'linear-gradient(to bottom, black 35%, transparent 100%)',
          WebkitMaskImage: 'linear-gradient(to bottom, black 35%, transparent 100%)',
        }}
      />

      {/* Minimal Top Bar — z-30 để dropdown LanguageSwitcher luôn nổi trên main */}
      <header className="relative z-30 w-full max-w-5xl mx-auto px-4 sm:px-6 pt-5 pb-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <MarketingLink to="/" className="inline-flex items-center gap-2.5 group">
            <img
              src={founderaiLogo}
              alt="FounderAI"
              className="w-8 h-8 object-contain shrink-0 transition-transform duration-200 group-hover:scale-105"
            />
            <span className="font-editorial font-semibold text-lg tracking-[-0.02em] text-[#2C2825] dark:text-dk-text">
              FounderAI
            </span>
          </MarketingLink>

          <MarketingLink
            to="/"
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/85 dark:bg-dk-surface border border-[#E7DFD3] dark:border-dk-border text-xs font-medium text-[#66625B] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text hover:border-[#E85A1B]/50 transition-colors"
          >
            <HiOutlineArrowLeft className="w-3 h-3 text-[#E85A1B]" />
            <span>{t('navbar.home') || 'Trang chủ'}</span>
          </MarketingLink>
        </div>

        <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-white/90 dark:bg-dk-surface border border-[#E7DFD3] dark:border-dk-border">
          <LanguageSwitcher />
          <ThemeToggleButton />
        </div>
      </header>

      {/* Centered Paper White Auth Card */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 py-8 sm:px-6 sm:py-12">
        <div className="w-full max-w-[460px]">
          <div className="rounded-3xl bg-white dark:bg-dk-surface border border-[#E7DFD3] dark:border-dk-border p-6 sm:p-9 shadow-[0_24px_60px_-28px_rgba(44,40,37,0.12)] dark:shadow-none">
            {children}
          </div>

          <p className="mt-5 text-center text-xs font-mono text-[#78726A] dark:text-dk-muted">
            Bảo mật SSL · Hỗ trợ 1-1 qua Zalo & Email
          </p>
        </div>
      </main>

      {/* Minimal Editorial Footer */}
      <footer className="relative z-10 w-full max-w-5xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#78726A] dark:text-dk-muted border-t border-[#ECE6DC]/80 dark:border-dk-border/60">
        <span>© 2026 FounderAI</span>
        <div className="flex items-center gap-5">
          <MarketingLink to="/privacy-policy" className="hover:text-[#E85A1B] transition-colors">
            {t('authLayout.footer.privacy')}
          </MarketingLink>
          <MarketingLink to="/terms" className="hover:text-[#E85A1B] transition-colors">
            Điều khoản
          </MarketingLink>
          <a href="mailto:info@digiso.vn" className="hover:text-[#E85A1B] transition-colors">
            {t('authLayout.footer.support')}
          </a>
        </div>
      </footer>
    </div>
  );
};

export default AuthLayout;
