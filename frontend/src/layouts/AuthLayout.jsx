import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { FaCheckCircle } from 'react-icons/fa';
import { HiOutlineArrowLeft } from 'react-icons/hi';
import founderaiLogo from '../assets/icons/founderai-logo.png';
import LanguageSwitcher from '../components/LanguageSwitcher';
import ThemeToggleButton from '../components/common/ThemeToggleButton';
import { useI18n } from '../i18n';
import { FADE_UP_ITEM, STAGGER_CONTAINER } from '../lib/motion';

/**
 * Auth Layout — Full-Viewport Responsive Split Layout:
 * - Desktop (lg+): 5/7 split (Left: Dark Editorial Branding, Right: Clean Form)
 * - Tablet (sm–md): Centered elevated card + compact legal footer
 * - Mobile (<640px): Edge-to-edge clean form + sticky-feeling topbar + safe padding
 */
const AuthLayout = ({ children }) => {
  const { t } = useI18n();
  const features = t('authLayout.features');

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-slate-50 sm:bg-slate-50 lg:bg-white dark:bg-dk-bg text-slate-900 dark:text-dk-text font-sans selection:bg-orange-500 selection:text-white transition-colors">
      {/* Left Panel: Editorial Branding (Desktop lg+) */}
      <aside className="hidden lg:flex lg:col-span-5 xl:col-span-5 relative flex-col justify-between p-8 lg:p-10 xl:p-14 bg-slate-950 text-white overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: 'radial-gradient(rgba(148,163,184,0.16) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 w-[420px] h-[420px] rounded-full bg-[radial-gradient(circle,rgba(238,117,24,0.18)_0%,transparent_70%)]"
        />

        {/* Brand */}
        <div className="relative z-10 flex items-center justify-between gap-3">
          <Link to="/" className="inline-flex items-center gap-3 hover:opacity-85 transition-opacity">
            <img src={founderaiLogo} alt="FounderAI" className="w-10 h-10 object-contain" />
            <span className="text-white font-bold text-xl tracking-tight">FounderAI</span>
          </Link>
          <ThemeToggleButton className="!text-slate-300 hover:!text-white hover:!bg-white/10" />
        </div>

        {/* Headline + Value Props */}
        <div className="relative z-10 my-auto py-8 xl:py-10 max-w-md">
          <h2 className="text-2xl xl:text-4xl font-bold text-white leading-[1.15] tracking-tight mb-4">
            {t('authLayout.headline')}
            <span className="block mt-2 text-orange-400">
              {t('authLayout.subheadline')}
            </span>
          </h2>

          <p className="text-sm xl:text-base text-slate-400 leading-relaxed mb-7 xl:mb-8">
            {t('authLayout.description')}
          </p>

          <motion.div
            variants={STAGGER_CONTAINER}
            initial="hidden"
            animate="visible"
            className="space-y-3.5"
          >
            {(Array.isArray(features) ? features : []).map((text, i) => (
              <motion.div key={i} variants={FADE_UP_ITEM} className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-orange-500/15 border border-orange-500/20 flex items-center justify-center shrink-0">
                  <FaCheckCircle className="text-orange-400 w-4 h-4" />
                </div>
                <span className="text-sm text-slate-200 font-medium">{text}</span>
              </motion.div>
            ))}
          </motion.div>
        </div>

        {/* Legal Footer */}
        <div className="relative z-10 flex items-center justify-between gap-4 pt-6 border-t border-white/10 text-xs text-slate-400">
          <span>© 2026 FounderAI</span>
          <div className="flex items-center gap-5">
            <Link to="/privacy-policy" className="hover:text-orange-400 transition-colors">
              {t('authLayout.footer.privacy')}
            </Link>
            <a href="mailto:info@digiso.vn" className="hover:text-orange-400 transition-colors">
              {t('authLayout.footer.support')}
            </a>
          </div>
        </div>
      </aside>

      {/* Right Panel: Responsive Form Area */}
      <div className="lg:col-span-7 flex flex-col min-h-screen bg-white sm:bg-slate-50/70 lg:bg-white dark:bg-dk-bg">
        {/* Top Utility Bar */}
        <header className="px-4 sm:px-8 lg:px-10 pt-4 sm:pt-5 pb-2 flex items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-dk-text2 hover:text-slate-900 dark:hover:text-dk-text transition-colors"
          >
            <img src={founderaiLogo} alt="FounderAI" className="w-8 h-8 object-contain lg:hidden" />
            <HiOutlineArrowLeft className="w-4 h-4 hidden lg:block" />
            <span className="lg:hidden font-bold text-base text-slate-900 dark:text-dk-text">FounderAI</span>
            <span className="hidden lg:inline">{t('navbar.home') || 'Trang chủ'}</span>
          </Link>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <LanguageSwitcher />
            <ThemeToggleButton />
          </div>
        </header>

        {/* Centered Form Content (card trên Tablet, phẳng thoáng trên Mobile & Desktop) */}
        <main className="flex-1 flex items-center justify-center px-4 py-6 sm:px-8 sm:py-10">
          <div className="w-full max-w-md sm:bg-white sm:dark:bg-dk-surface sm:border sm:border-slate-200/80 sm:dark:border-dk-border sm:rounded-2xl sm:p-8 sm:shadow-sm lg:max-w-md lg:bg-transparent lg:dark:bg-transparent lg:border-0 lg:rounded-none lg:p-0 lg:shadow-none">
            {children}
          </div>
        </main>

        {/* Compact Footer cho Mobile & Tablet (< lg) */}
        <footer className="lg:hidden px-4 sm:px-8 py-4 border-t border-slate-200/60 dark:border-dk-border/60 flex items-center justify-between gap-4 text-xs text-slate-400 dark:text-dk-muted">
          <span>© 2026 FounderAI</span>
          <div className="flex items-center gap-4">
            <Link to="/privacy-policy" className="hover:text-slate-700 dark:hover:text-dk-text transition-colors">
              {t('authLayout.footer.privacy')}
            </Link>
            <a href="mailto:info@digiso.vn" className="hover:text-slate-700 dark:hover:text-dk-text transition-colors">
              {t('authLayout.footer.support')}
            </a>
          </div>
        </footer>
      </div>
    </div>
  );
};

export default AuthLayout;
