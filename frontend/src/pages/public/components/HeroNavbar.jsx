import { useState, useRef, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { LuChevronRight, LuChevronDown, LuMenu, LuX, LuLayoutDashboard, LuLogOut } from 'react-icons/lu';
import { useAuthStore } from '../../../stores/authStore';
import founderaiLogo from '../../../assets/icons/founderai-logo.png';
import LanguageSwitcher from '../../../components/LanguageSwitcher';
import ThemeToggleButton from '../../../components/common/ThemeToggleButton';
import { useI18n } from '../../../i18n';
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
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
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
  const avatarGradient = AVATAR_STYLES[user?.role] || AVATAR_STYLES['user'];
  const initial = (user?.fullName?.[0] || user?.username?.[0] || 'U').toUpperCase();
  const displayName = user?.fullName || user?.username || t('navbar.myAccount');

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 px-2 py-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-dk-raised transition-colors"
      >
        <div className={`w-7 h-7 bg-gradient-to-br ${avatarGradient} rounded-full flex items-center justify-center flex-shrink-0`}>
          <span className="text-white font-bold text-[11px]">{initial}</span>
        </div>
        <span className="text-slate-700 dark:text-dk-text font-medium text-[13px] max-w-[100px] truncate hidden sm:block">{displayName}</span>
        <LuChevronDown className={`w-3.5 h-3.5 text-slate-400 dark:text-dk-muted transition-transform hidden sm:block ${open ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -4 }}
            transition={SPRING_SNAPPY}
            className="absolute right-0 top-full mt-2 w-52 bg-white dark:bg-dk-surface rounded-xl shadow-lg border border-slate-200/80 dark:border-dk-border py-1.5 z-50 origin-top-right"
          >
            <div className="px-4 py-2.5 border-b border-slate-100 dark:border-dk-border">
              <p className="text-[11px] text-slate-400 dark:text-dk-muted leading-none mb-0.5">{t('navbar.account')}</p>
              <p className="text-[13px] font-semibold text-slate-800 dark:text-dk-text truncate">{user?.email || displayName}</p>
            </div>
            <Link
              to={dashboardPath}
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 px-4 py-2.5 text-[13px] text-slate-700 dark:text-dk-text hover:bg-slate-50 dark:hover:bg-dk-raised transition-colors"
            >
              <LuLayoutDashboard className="w-4 h-4 text-slate-400 dark:text-dk-muted" />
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
    const onScroll = () => setScrolled(window.scrollY > 12);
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

  return (
    <header
      className={`sticky top-0 z-50 transition-all duration-200 ${
        scrolled
          ? 'bg-white/90 dark:bg-dk-bg/90 backdrop-blur-md border-b border-slate-200/80 dark:border-dk-border/80 shadow-xs'
          : 'bg-white/70 dark:bg-dk-bg/70 backdrop-blur-sm border-b border-transparent'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-[72px] flex items-center justify-between gap-6 relative">
        {/* Logo + Brand */}
        <Link to="/" className="shrink-0 flex items-center gap-2.5 group">
          <img src={founderaiLogo} alt="FounderAI" className="w-11 h-11 sm:w-12 sm:h-12 object-contain drop-shadow-sm transition-transform duration-200 group-hover:scale-105" />
          <span className="font-bold text-base sm:text-lg tracking-tight text-slate-900 dark:text-dk-text group-hover:text-primary-600 dark:group-hover:text-primary-400 transition-colors">
            FounderAI
          </span>
        </Link>

        {/* Editorial Desktop Links (không bọc khung pill xám) */}
        <nav aria-label="Main navigation" className="hidden md:flex items-center gap-8">
          {navLinks.map(({ label, to }) => {
            const active = isActive(to);
            return (
              <Link
                key={label}
                to={to}
                className={`relative py-2 text-[15px] transition-colors ${
                  active
                    ? 'text-slate-900 dark:text-dk-text font-semibold'
                    : 'text-slate-600 dark:text-dk-text2 font-medium hover:text-slate-900 dark:hover:text-dk-text'
                }`}
              >
                <span>{label}</span>
                {active && (
                  <motion.span
                    layoutId="public-nav-underline"
                    transition={SPRING_SNAPPY}
                    className="absolute left-0 right-0 bottom-0 h-0.5 rounded-full bg-primary-500"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Right cluster */}
        <div className="flex items-center gap-2.5">
          <LanguageSwitcher />
          <ThemeToggleButton className="-ml-1" />

          <span className="hidden md:block h-5 w-px bg-slate-200 dark:bg-dk-border mx-1" aria-hidden="true" />

          {isAuthenticated ? (
            <div className="hidden md:block">
              <UserMenu user={user} logout={logout} activeContext={activeContext} />
            </div>
          ) : (
            <div className="hidden md:flex items-center gap-2">
              <Link
                to="/login"
                className="text-[15px] font-medium text-slate-700 dark:text-dk-text2 hover:text-slate-900 dark:hover:text-dk-text transition-colors px-3.5 py-2 rounded-xl hover:bg-slate-100/80 dark:hover:bg-dk-raised"
              >
                {t('navbar.login')}
              </Link>
              <Link
                to="/app"
                className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-white bg-primary-500 hover:bg-primary-600 rounded-xl px-5 py-2.5 shadow-sm shadow-orange-500/20 transition-colors"
              >
                {t('heroPage.heroCtaPrimary')}
                <LuChevronRight className="w-4 h-4" />
              </Link>
            </div>
          )}

          {/* Hamburger */}
          <button
            type="button"
            aria-label="Toggle menu"
            className="md:hidden p-2 rounded-lg text-slate-600 dark:text-dk-text2 hover:text-slate-900 dark:hover:text-dk-text hover:bg-slate-100 dark:hover:bg-dk-raised transition-colors"
            onClick={() => setOpen(!open)}
          >
            {open ? <LuX className="w-5 h-5" /> : <LuMenu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile dropdown */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={SPRING_SNAPPY}
            className="md:hidden absolute top-full left-0 right-0 bg-white dark:bg-dk-surface border-b border-slate-200 dark:border-dk-border shadow-lg p-4 space-y-1 z-40"
          >
            {navLinks.map(({ label, to }) => (
              <Link
                key={label}
                to={to}
                onClick={() => setOpen(false)}
                className={`block px-4 py-2.5 text-[14px] font-medium rounded-xl transition-colors ${
                  isActive(to)
                    ? 'text-primary-600 dark:text-primary-400 bg-orange-50 dark:bg-orange-950/40 font-semibold'
                    : 'text-slate-700 dark:text-dk-text2 hover:text-slate-900 dark:hover:text-dk-text hover:bg-slate-50 dark:hover:bg-dk-raised'
                }`}
              >
                {label}
              </Link>
            ))}
            <div className="border-t border-slate-100 dark:border-dk-border mt-2 pt-2 flex flex-col gap-1.5">
              {isAuthenticated ? (
                <Link
                  to={getPostAuthPath(user, activeContext)}
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2 px-4 py-2.5 text-[14px] font-medium text-slate-700 dark:text-dk-text hover:bg-slate-50 dark:hover:bg-dk-raised rounded-xl transition-colors"
                >
                  <div className="w-6 h-6 rounded-full bg-primary-500 flex items-center justify-center text-white text-[10px] font-bold shrink-0">
                    {(user?.fullName?.[0] || user?.username?.[0] || 'U').toUpperCase()}
                  </div>
                  {user?.username || user?.email}
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    onClick={() => setOpen(false)}
                    className="block px-4 py-2.5 text-[14px] font-medium text-slate-700 dark:text-dk-text hover:bg-slate-50 dark:hover:bg-dk-raised rounded-xl transition-colors"
                  >
                    {t('navbar.login')}
                  </Link>
                  <Link
                    to="/app"
                    onClick={() => setOpen(false)}
                    className="block px-4 py-2.5 text-[14px] font-semibold text-white bg-primary-500 hover:bg-primary-600 rounded-xl transition-colors text-center"
                  >
                    {t('heroPage.heroCtaPrimary')}
                  </Link>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
