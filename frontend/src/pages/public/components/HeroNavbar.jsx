import { useState, useRef, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { LuChevronRight, LuChevronDown, LuMenu, LuX, LuLayoutDashboard, LuLogOut } from 'react-icons/lu';
import { useAuthStore } from '../../../stores/authStore';
import founderaiLogo from '../../../assets/icons/founderai-logo.png';
import LanguageSwitcher from '../../../components/LanguageSwitcher';
import ThemeToggleButton from '../../../components/common/ThemeToggleButton';
import { useI18n } from '../../../i18n';
import AppLink from '../../../components/common/AppLink';
import { getPostAuthPath } from '../../../utils/authRedirect';
import { SPRING_SNAPPY } from '../../../lib/motion';

const AVATAR_STYLES = {
  admin: 'from-purple-500 to-violet-600',
  super_admin: 'from-purple-500 to-violet-600',
  user: 'from-orange-500 to-red-500',
};

function UserMenu({ user, logout, activeContext }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleLogout = async () => {
    setOpen(false);
    await logout();
    navigate('/login');
  };

  const dashboardPath = getPostAuthPath(user, activeContext);
  const dashboardLabel = dashboardPath === '/' ? t('navbar.home') : t('navbar.adminDashboard');
  const avatarGradient = AVATAR_STYLES[user?.role] || AVATAR_STYLES.user;
  const initial = (user?.fullName?.[0] || user?.username?.[0] || 'U').toUpperCase();
  const displayName = user?.fullName || user?.username || t('navbar.myAccount');

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 px-2 py-1.5 rounded-full hover:bg-[#F3ECE1] dark:hover:bg-dk-raised transition-colors"
      >
        <div className={`w-7 h-7 bg-gradient-to-br ${avatarGradient} rounded-full flex items-center justify-center flex-shrink-0`}>
          <span className="text-white font-bold text-[11px]">{initial}</span>
        </div>
        <span className="text-[#141413] dark:text-dk-text font-medium text-[13px] max-w-[100px] truncate hidden sm:block">
          {displayName}
        </span>
        <LuChevronDown className={`w-3.5 h-3.5 text-[#66625B] dark:text-dk-muted transition-transform hidden sm:block ${open ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -4 }}
            transition={SPRING_SNAPPY}
            className="absolute right-0 top-full mt-2 w-52 bg-white dark:bg-dk-surface rounded-2xl shadow-lg border border-[#E7DFD3] dark:border-dk-border py-1.5 z-50 origin-top-right"
          >
            <div className="px-4 py-2.5 border-b border-[#F0EAE0] dark:border-dk-border">
              <p className="text-[11px] text-[#66625B] dark:text-dk-muted leading-none mb-0.5">{t('navbar.account')}</p>
              <p className="text-[13px] font-semibold text-[#141413] dark:text-dk-text truncate">{user?.email || displayName}</p>
            </div>
            <Link
              to={dashboardPath}
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 px-4 py-2.5 text-[13px] text-[#141413] dark:text-dk-text hover:bg-[#FBF8F3] dark:hover:bg-dk-raised transition-colors"
            >
              <LuLayoutDashboard className="w-4 h-4 text-[#66625B] dark:text-dk-muted" />
              {dashboardLabel}
            </Link>
            <button
              onClick={handleLogout}
              className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 transition-colors"
            >
              <LuLogOut className="w-4 h-4" />
              {t('navbar.logout')}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function HeroNavbar() {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { isAuthenticated, user, logout, activeContext } = useAuthStore();
  const { pathname } = useLocation();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const isActive = (to) => (to === '/' ? pathname === '/' : pathname.startsWith(to));

  const navLinks = [
    { label: t('navbar.home'), to: '/' },
    { label: t('navbar.pricing'), to: '/pricing' },
    { label: locale === 'en' ? 'News' : 'Tin tức', to: '/tin-tuc' },
    { label: t('navbar.contact'), to: '/contact' },
  ];

  const isOverlayPage =
    pathname === '/' ||
    pathname === '/pricing' ||
    pathname === '/tin-tuc' ||
    pathname === '/contact';

  return (
    <>
      {!isOverlayPage && <div className="h-[74px]" aria-hidden="true" />}
      <header className="fixed top-0 inset-x-0 z-50 px-4 pt-3 pb-1 pointer-events-none">
        <div
          className={`pointer-events-auto max-w-[1200px] mx-auto px-3 sm:px-5 h-14 rounded-full backdrop-blur-xl transition-all duration-300 flex items-center justify-between gap-4 relative ${
            scrolled
              ? 'bg-[#FBF8F3]/92 dark:bg-dk-bg/92 border border-[#E7DFD3] dark:border-dk-border shadow-[0_12px_32px_-12px_rgba(20,20,19,0.14)]'
              : 'bg-white/80 dark:bg-dk-bg/80 border border-[#E7DFD3]/80 dark:border-dk-border/80 shadow-[0_2px_10px_rgba(20,20,19,0.04)]'
          }`}
        >
          {/* Editorial Brand Lockup (Original crisp logo) */}
          <Link to="/" className="shrink-0 flex items-center gap-2.5 group pl-1">
            <img
              src={founderaiLogo}
              alt="FounderAI"
              className="w-9 h-9 object-contain shrink-0 transition-transform duration-200 group-hover:scale-105"
            />
            <span className="font-editorial font-semibold text-[17px] tracking-[-0.02em] text-[#141413] dark:text-dk-text">
              FounderAI
            </span>
          </Link>

          {/* Sliding Warm Pill Desktop Navigation (balanced spacing, never collides) */}
          <nav
            aria-label="Main navigation"
            className="hidden lg:flex items-center gap-1"
          >
            {navLinks.map(({ label, to }) => {
              const active = isActive(to);
              return (
                <Link
                  key={label}
                  to={to}
                  className={`relative px-3.5 py-1.5 rounded-full text-[13px] font-medium transition-colors ${
                    active
                      ? 'text-[#141413] dark:text-dk-text'
                      : 'text-[#66625B] dark:text-dk-text2 hover:text-[#141413] dark:hover:text-dk-text'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="public-editorial-nav-pill"
                      transition={SPRING_SNAPPY}
                      className="absolute inset-0 rounded-full bg-[#F3ECE1] dark:bg-dk-raised -z-10"
                    />
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    {active && <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B]" />}
                    {label}
                  </span>
                </Link>
              );
            })}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <LanguageSwitcher />
            <ThemeToggleButton className="-ml-0.5" />

            <span className="hidden md:block h-4 w-px bg-[#E7DFD3] dark:bg-dk-border mx-1" aria-hidden="true" />

            {isAuthenticated ? (
              <div className="hidden md:block">
                <UserMenu user={user} logout={logout} activeContext={activeContext} />
              </div>
            ) : (
              <div className="hidden md:flex items-center gap-1.5">
                <AppLink
                  to="/login"
                  className="text-[13px] font-medium text-[#66625B] dark:text-dk-text2 hover:text-[#141413] dark:hover:text-dk-text px-3.5 py-1.5 rounded-full hover:bg-[#F3ECE1]/70 dark:hover:bg-dk-raised transition-colors"
                >
                  {t('navbar.login')}
                </AppLink>
                <AppLink
                  to="/app"
                  className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-white bg-[#E85A1B] hover:bg-[#D14C12] dark:bg-orange-500 dark:hover:bg-orange-600 rounded-full px-4 py-2 shadow-[0_6px_16px_-6px_rgba(232,90,27,0.55)] transition-all group"
                >
                  <span>{t('heroPage.heroCtaPrimary')}</span>
                  <LuChevronRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                </AppLink>
              </div>
            )}

            {/* Mobile / Tablet Hamburger */}
            <button
              type="button"
              aria-label="Toggle menu"
              className="lg:hidden p-2 rounded-full text-[#141413] dark:text-dk-text hover:bg-[#F3ECE1] dark:hover:bg-dk-raised transition-colors"
              onClick={() => setOpen(!open)}
            >
              {open ? <LuX className="w-5 h-5" /> : <LuMenu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Floating Mobile Dropdown Card */}
        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0, y: -8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={SPRING_SNAPPY}
              className="pointer-events-auto lg:hidden max-w-[1140px] mx-auto mt-2 rounded-2xl bg-[#FBF8F3]/98 dark:bg-dk-surface/98 backdrop-blur-xl border border-[#E7DFD3] dark:border-dk-border shadow-xl overflow-hidden"
            >
              <div className="p-3 space-y-1">
                {navLinks.map(({ label, to }) => {
                  const active = isActive(to);
                  return (
                    <Link
                      key={label}
                      to={to}
                      onClick={() => setOpen(false)}
                      className={`flex items-center justify-between px-4 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                        active
                          ? 'bg-[#F3ECE1] dark:bg-dk-raised text-[#141413] dark:text-dk-text'
                          : 'text-[#66625B] dark:text-dk-text2 hover:bg-white/70 dark:hover:bg-dk-raised/60'
                      }`}
                    >
                      <span>{label}</span>
                      {active && <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B]" />}
                    </Link>
                  );
                })}
              </div>

              <div className="p-3 pt-2 border-t border-[#E7DFD3] dark:border-dk-border space-y-2">
                {isAuthenticated ? (
                  <AppLink
                    to={getPostAuthPath(user, activeContext)}
                    onClick={() => setOpen(false)}
                    className="block w-full text-center px-4 py-2.5 rounded-full bg-[#E85A1B] text-white text-sm font-semibold"
                  >
                    {t('navbar.adminDashboard')}
                  </AppLink>
                ) : (
                  <>
                    <AppLink
                      to="/login"
                      onClick={() => setOpen(false)}
                      className="block w-full text-center px-4 py-2.5 rounded-full border border-[#E7DFD3] dark:border-dk-border bg-white dark:bg-dk-raised text-[#141413] dark:text-dk-text text-sm font-medium"
                    >
                      {t('navbar.login')}
                    </AppLink>
                    <AppLink
                      to="/app"
                      onClick={() => setOpen(false)}
                      className="block w-full text-center px-4 py-2.5 rounded-full bg-[#E85A1B] text-white text-sm font-semibold"
                    >
                      {t('heroPage.heroCtaPrimary')}
                    </AppLink>
                  </>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>
    </>
  );
}
