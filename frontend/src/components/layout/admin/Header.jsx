import { useState, useRef, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  HiOutlineLogout,
  HiOutlineLockClosed,
  HiOutlineUserCircle,
  HiOutlineGlobeAlt,
  HiOutlineCheck,
  HiOutlineUser,
  HiOutlineUserGroup,
  HiOutlineChevronDown,
  HiOutlineShoppingCart,
  HiOutlineSparkles,
  HiOutlineAcademicCap,
  HiOutlineDocumentText,
  HiOutlineExternalLink,
  HiOutlineMenu,
  HiOutlineBell,
  HiOutlineSupport,
  HiOutlineSearch,
  HiOutlineServer,
  HiOutlineNewspaper,
} from 'react-icons/hi';
import { useAuthStore } from '../../../stores/authStore';
import { useI18n } from '../../../i18n';
import { useMarketplaceModal } from '../../../contexts/useMarketplaceModal';
import NotificationBell from '../NotificationBell';
import ThemeToggleButton from '../../common/ThemeToggleButton';
import { notificationsPagePath } from '../../../features/notifications/utils/notificationPaths';
import { supportListPath } from '../../../features/support/utils/supportConstants';
import AccountProfileModal from '../../../features/auth/components/AccountProfileModal';
import ChangePasswordModal from '../../../features/auth/components/ChangePasswordModal';
import AdminCommandPalette from '../../../features/admin/components/kit/AdminCommandPalette';
import UserCommandPalette from './UserCommandPalette';
import logoIcon from '../../../assets/icons/founderai-logo.png';

const AVATAR_STYLES = {
  admin: 'from-purple-500 to-violet-600',
  super_admin: 'from-purple-500 to-violet-600',
  user: 'from-orange-500 to-red-500',
};

const Header = ({ onToggleSidebar }) => {
  const { t, locale, changeLocale } = useI18n();
  const { user, logout, activeContext, switchContext, refreshCurrentUser, aiCredits } = useAuthStore();
  const navigate = useNavigate();
  const { showMarketplace } = useMarketplaceModal();

  const [profileOpen, setProfileOpen] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const [showAccountProfile, setShowAccountProfile] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const isSuperAdmin = user?.role === 'admin';
  const remainingAiCredits =
    aiCredits?.limit != null ? Math.max(0, Number(aiCredits.limit) - Number(aiCredits.used || 0)) : null;
  const profileRef = useRef(null);
  const docsRef = useRef(null);

  useEffect(() => {
    const handleClick = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileOpen(false);
      }
      if (docsRef.current && !docsRef.current.contains(e.target)) {
        setDocsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const quickItems = [
    { key: 'home', label: t('header.home'), onClick: () => navigate('/') },
    { key: 'docs', label: t('header.docs') },
    { key: 'contact', label: t('header.contact'), onClick: () => navigate('/contact') },
    { key: 'upgrade', label: t('header.upgrade'), accent: 'primary', onClick: () => navigate('/pricing') },
    { key: 'marketplace', label: 'Marketplace', accent: true, onClick: () => showMarketplace() },
  ];

  const avatarGradient = AVATAR_STYLES[user?.role] || AVATAR_STYLES['user'];
  const avatarInitial = (user?.fullName?.[0] || user?.username?.[0] || 'U').toUpperCase();
  const displayName = user?.fullName || user?.username || 'User';

  return (
    <>
      <header className="w-full h-[44px] bg-white dark:bg-dk-bg flex items-center pl-3 pr-3 border-b border-gray-200 dark:border-dk-border/80 transition-colors">
        {/* Mobile Menu Button */}
        {onToggleSidebar && (
          <button
            type="button"
            onClick={onToggleSidebar}
            className="lg:hidden mr-2 p-1.5 text-gray-500 hover:bg-gray-100 dark:text-dk-text2 dark:hover:bg-dk-raised rounded-md transition-colors"
            aria-label={t('header.openMenu')}
          >
            <HiOutlineMenu className="w-5 h-5" />
          </button>
        )}

        {/* Left: Logo + Brand — icon's left edge aligned with sidebar icons */}
        <Link to={isSuperAdmin ? '/admin' : '/'} className="flex items-center gap-2.5 shrink-0 group">
          <span className="w-9 h-9 flex items-center justify-center shrink-0">
            <img src={logoIcon} alt="Founder AI" className="w-9 h-9 object-contain drop-shadow-sm" />
          </span>
          <span className="text-[18px] font-extrabold text-gray-900 dark:text-dk-text tracking-tight hidden sm:inline leading-none">
            Founder AI
          </span>
        </Link>
        {isSuperAdmin && (
          <span className="ml-2 hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200/80 dark:border-purple-800/60 shrink-0">
            Admin
          </span>
        )}

        {/* Superadmin: centered Command Bar + clean admin shortcuts (no Upgrade/Marketplace CTAs) */}
        {isSuperAdmin ? (
          <>
            <div className="flex-1 flex items-center justify-center px-3 min-w-0">
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                className="hidden md:inline-flex items-center justify-between gap-3 w-full max-w-sm h-8 px-3 rounded-xl border border-gray-200 dark:border-dk-border bg-gray-50/90 dark:bg-dk-surface text-xs text-gray-500 dark:text-dk-text2 hover:border-primary-300 dark:hover:border-primary-700 hover:text-gray-800 dark:hover:text-dk-text transition-colors"
                title="Tìm nhanh màn hình quản trị (Ctrl+K)"
              >
                <span className="flex items-center gap-2 truncate">
                  <HiOutlineSearch className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                  <span className="truncate">Tìm nhanh trang, tính năng...</span>
                </span>
                <kbd className="px-1.5 py-0.5 text-[10px] font-medium bg-white dark:bg-dk-raised rounded border border-gray-200 dark:border-dk-border shrink-0">
                  Ctrl K
                </kbd>
              </button>
            </div>

            <nav className="hidden xl:flex items-center gap-1 mr-2">
              <Link
                to="/admin/health/system"
                className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-[12px] font-medium text-gray-600 hover:text-gray-900 hover:bg-gray-100 dark:text-dk-text2 dark:hover:text-dk-text dark:hover:bg-dk-raised transition-colors"
              >
                <HiOutlineServer className="w-3.5 h-3.5" />
                <span>Hệ thống</span>
              </Link>
              <Link
                to="/admin/news"
                className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-[12px] font-medium text-gray-600 hover:text-gray-900 hover:bg-gray-100 dark:text-dk-text2 dark:hover:text-dk-text dark:hover:bg-dk-raised transition-colors"
              >
                <HiOutlineNewspaper className="w-3.5 h-3.5" />
                <span>Tin tức</span>
              </Link>
              <a
                href="/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg text-[12px] font-medium text-gray-600 hover:text-gray-900 hover:bg-gray-100 dark:text-dk-text2 dark:hover:text-dk-text dark:hover:bg-dk-raised transition-colors"
              >
                <span>{t('header.home')}</span>
                <HiOutlineExternalLink className="w-3 h-3 text-gray-400" />
              </a>
            </nav>

            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="md:hidden inline-flex items-center justify-center w-8 h-8 rounded-lg text-gray-500 hover:bg-gray-100 dark:text-dk-text2 dark:hover:bg-dk-raised transition-colors"
              aria-label="Tìm nhanh"
            >
              <HiOutlineSearch className="w-4 h-4" />
            </button>
          </>
        ) : (
          <>
            {/* Quick Jump search (Ctrl+K) + AI Credits pill */}
            <div className="flex-1 flex items-center gap-2 pl-3 min-w-0">
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                className="hidden md:inline-flex items-center justify-between gap-2 w-48 xl:w-64 h-7 px-2.5 rounded-lg border border-gray-200 dark:border-dk-border bg-gray-50/80 dark:bg-dk-surface text-xs text-gray-500 dark:text-dk-text2 hover:border-primary-300 dark:hover:border-primary-700 hover:text-gray-800 dark:hover:text-dk-text transition-colors"
                title="Tìm nhanh tính năng (Ctrl+K)"
              >
                <span className="flex items-center gap-1.5 truncate">
                  <HiOutlineSearch className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                  <span className="truncate">Tìm nhanh...</span>
                </span>
                <kbd className="px-1 py-0.5 text-[10px] font-medium bg-white dark:bg-dk-raised rounded border border-gray-200 dark:border-dk-border shrink-0">
                  Ctrl K
                </kbd>
              </button>

              {remainingAiCredits != null && activeContext?.type !== 'employee' && (
                <Link
                  to="/app/topup"
                  className="hidden xl:inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60 hover:bg-amber-100 dark:hover:bg-amber-950/60 transition-colors shrink-0"
                  title="Số lượt AI còn lại trong kỳ"
                >
                  <HiOutlineSparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span className="tabular-nums">{remainingAiCredits.toLocaleString('vi-VN')} lượt AI</span>
                </Link>
              )}
            </div>

            {/* Center: quick nav (user workspace) */}
            <nav className="hidden lg:flex items-center gap-1 mr-1">
              {quickItems.map((item) => {
                if (item.key === 'docs') {
                  return (
                    <div key={item.key} className="relative" ref={docsRef}>
                      <button
                        type="button"
                        onClick={() => {
                          setDocsOpen((open) => !open);
                          setProfileOpen(false);
                        }}
                        aria-haspopup="menu"
                        aria-expanded={docsOpen}
                        className="inline-flex items-center h-7 px-2 rounded-md text-[12px] font-medium whitespace-nowrap text-gray-600 hover:text-gray-900 hover:bg-gray-100 dark:text-dk-text dark:hover:text-dk-text dark:hover:bg-dk-raised transition-all"
                      >
                        {item.label}
                        <HiOutlineChevronDown className={`w-3.5 h-3.5 ml-1 transition-transform ${docsOpen ? 'rotate-180' : ''}`} />
                      </button>

                      {docsOpen && (
                        <div
                          role="menu"
                          className="absolute left-0 mt-2 w-52 rounded-xl border border-gray-100 dark:border-dk-border/80 bg-white dark:bg-dk-surface p-1.5 shadow-xl z-50"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setDocsOpen(false);
                              navigate('/huong-dan');
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-gray-700 dark:text-dk-text hover:bg-gray-50 dark:hover:bg-dk-raised/80 rounded-lg transition-colors"
                          >
                            <HiOutlineDocumentText className="w-4 h-4 text-gray-400" />
                            {item.label}
                          </button>
                          <a
                            href="https://khoahoc.founderai.biz/"
                            target="_blank"
                            rel="noopener noreferrer"
                            role="menuitem"
                            onClick={() => setDocsOpen(false)}
                            className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-gray-700 dark:text-dk-text hover:bg-gray-50 dark:hover:bg-dk-raised/80 rounded-lg transition-colors"
                          >
                            <HiOutlineAcademicCap className="w-4 h-4 text-gray-400" />
                            <span className="flex-1 text-left">{t('header.courses')}</span>
                            <HiOutlineExternalLink className="w-3.5 h-3.5 text-gray-400" />
                          </a>
                        </div>
                      )}
                    </div>
                  );
                }

                const accentClass =
                  item.accent === 'primary'
                    ? 'border border-primary-300 dark:border-primary-700/70 bg-primary-50/80 dark:bg-primary-950/40 text-primary-700 dark:text-primary-300 hover:bg-primary-100 dark:hover:bg-primary-950/70'
                    : item.accent
                    ? 'bg-orange-600 text-white hover:bg-orange-700 shadow-sm'
                    : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100 dark:text-dk-text dark:hover:text-dk-text dark:hover:bg-dk-raised';
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={item.onClick}
                    className={`inline-flex items-center h-7 px-2.5 rounded-lg text-[12px] font-medium whitespace-nowrap transition-all ${accentClass}`}
                  >
                    {item.key === 'marketplace' && <HiOutlineShoppingCart className="w-3.5 h-3.5 mr-1.5" />}
                    {item.key === 'upgrade' && <HiOutlineSparkles className="w-3.5 h-3.5 mr-1.5" />}
                    {item.label}
                  </button>
                );
              })}
            </nav>

            {/* Mobile: compact marketplace icon */}
            <button
              type="button"
              onClick={() => showMarketplace()}
              className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-lg bg-orange-600 text-white hover:bg-orange-700 shadow-sm transition-colors"
              aria-label="Marketplace"
            >
              <HiOutlineShoppingCart className="w-4 h-4" />
            </button>
          </>
        )}

        {/* Chuông thông báo — desktop lẫn mobile (mobile chỉ là icon), cả /app và /admin */}
        <NotificationBell />

        {/* Theme Toggle Button (Light / Dark) — dùng chung với thanh điều hướng công khai */}
        <ThemeToggleButton className="mx-1" />

        {/* Right: profile dropdown */}
        <div className="relative shrink-0" ref={profileRef}>
          <button
            type="button"
            onClick={() => {
              const nextOpen = !profileOpen;
              setProfileOpen(nextOpen);
              setDocsOpen(false);
              // Mở menu = lúc người dùng đi tìm "không gian công ty": làm mới danh sách để lời mời/quyền mới
              // (chủ vừa thêm mình) hiện ra ngay, không phải F5 (PLAN_NHAN_VIEN mục 5.3).
              if (nextOpen) refreshCurrentUser();
            }}
            className="flex items-center gap-1.5 h-8 px-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-dk-raised transition-colors"
          >
            <div
              className={`w-7 h-7 rounded-lg bg-gradient-to-br ${avatarGradient} flex items-center justify-center shrink-0 shadow-sm`}
            >
              <span className="text-white font-bold text-[11px] leading-none">{avatarInitial}</span>
            </div>
            <div className="hidden lg:flex flex-col items-start flex-1 min-w-0">
              <span className="text-[13px] font-semibold text-gray-900 dark:text-dk-text leading-tight truncate">{displayName}</span>
              <span className="text-[10px] text-gray-400 dark:text-dk-text2 leading-tight capitalize">
                {isSuperAdmin ? t('sidebar.superAdmin') : activeContext?.type === 'employee' ? t('sidebar.employee') : t('sidebar.owner')}
              </span>
            </div>
            <HiOutlineChevronDown className={`w-4 h-4 text-gray-400 transition-transform shrink-0 ${profileOpen ? 'rotate-180' : ''}`} />
          </button>

          {profileOpen && (
            <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-dk-surface rounded-2xl shadow-2xl border border-gray-100 dark:border-dk-border/80 overflow-hidden z-50">
              <div className="px-4 py-3.5 bg-gradient-to-r from-gray-50 to-white dark:from-dk-inset dark:to-dk-surface border-b border-gray-100 dark:border-dk-border">
                <p className="text-[13px] font-bold text-gray-900 dark:text-dk-text truncate">{user?.fullName || user?.username}</p>
                <p className="text-[12px] text-gray-500 dark:text-dk-text2 truncate mt-0.5">{user?.email}</p>
              </div>

              {/* Context switcher */}
              <div className="p-2 border-b border-gray-100 dark:border-dk-border">
                <p className="px-3 py-1.5 text-[10px] font-bold text-gray-400 dark:text-dk-text2 uppercase tracking-wider">
                  {t('header.activeContext')}
                </p>
                {/* Dòng này hiện với MỌI người, kể cả người chưa có gói riêng. Chỗ họ tới là
                    NoPlanScreen (App.jsx, ProtectedRoute) — trang nói rõ "chưa có gói", mời xem bảng
                    giá và liệt kê các công ty họ đang làm nhân viên.
                    Đừng đổi `ProtectedRoute` về `<Navigate to="/" />`: cú điều hướng đó đua với
                    `navigate('/app')` ngay dưới đây và để lại TRANG TRẮNG không một dòng lỗi — đúng
                    sự cố production 23/09/2026. */}
                <button
                  onClick={async () => { setProfileOpen(false); await switchContext(null); navigate('/app'); }}
                  className={`w-full flex items-center justify-between px-3 py-2 text-[13px] rounded-xl transition-colors ${
                    activeContext.type === 'self'
                      ? 'bg-orange-50 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400 font-semibold'
                      : 'text-gray-700 dark:text-dk-text hover:bg-gray-50 dark:hover:bg-dk-raised/70'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <HiOutlineUser className="w-4 h-4" />
                    {t('header.personal')}
                  </div>
                  {activeContext.type === 'self' && <HiOutlineCheck className="w-4 h-4" />}
                </button>
                {user?.memberships?.map((m) => (
                  <button
                    key={m.ownerId}
                    onClick={async () => { setProfileOpen(false); await switchContext(m.ownerId); navigate('/app'); }}
                    className={`w-full flex items-center justify-between px-3 py-2 text-[13px] rounded-xl transition-colors mt-1 ${
                      activeContext.type === 'employee' && activeContext.ownerId === m.ownerId
                        ? 'bg-orange-50 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400 font-semibold'
                        : 'text-gray-700 dark:text-dk-text hover:bg-gray-50 dark:hover:bg-dk-raised/70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <HiOutlineUserGroup className="w-4 h-4" />
                      {/* 180px = bề rộng còn lại của menu 256px sau icon + dấu tích. Ở 140px, "Nhân viên của …" bị
                          cắt ngay trước tên công ty — đúng phần người dùng cần đọc. `title` để rê chuột xem đủ. */}
                      <span
                        className="truncate max-w-[180px]"
                        title={t('header.employeeOf', { ownerName: m.ownerName || m.ownerUsername })}
                      >
                        {t('header.employeeOf', { ownerName: m.ownerName || m.ownerUsername })}
                      </span>
                    </div>
                    {activeContext.type === 'employee' && activeContext.ownerId === m.ownerId && (
                      <HiOutlineCheck className="w-4 h-4 shrink-0" />
                    )}
                  </button>
                ))}
              </div>

              {/* Settings */}
              <div className="p-1.5">
                <button
                  onClick={() => { setShowAccountProfile(true); setProfileOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-gray-700 dark:text-dk-text hover:bg-gray-50 dark:hover:bg-dk-raised/70 rounded-xl transition-colors"
                >
                  <HiOutlineUserCircle className="w-4 h-4 text-gray-400" />
                  {t('sidebar.accountInfo')}
                </button>
                <button
                  onClick={() => { navigate(notificationsPagePath(user)); setProfileOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-gray-700 dark:text-dk-text hover:bg-gray-50 dark:hover:bg-dk-raised/70 rounded-xl transition-colors"
                >
                  <HiOutlineBell className="w-4 h-4 text-gray-400" />
                  {t('header.notifications')}
                </button>
                <button
                  onClick={() => { navigate(supportListPath(user)); setProfileOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-gray-700 dark:text-dk-text hover:bg-gray-50 dark:hover:bg-dk-raised/70 rounded-xl transition-colors"
                >
                  <HiOutlineSupport className="w-4 h-4 text-gray-400" />
                  {t('header.support')}
                </button>
                <button
                  onClick={() => { setShowChangePassword(true); setProfileOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-gray-700 dark:text-dk-text hover:bg-gray-50 dark:hover:bg-dk-raised/70 rounded-xl transition-colors"
                >
                  <HiOutlineLockClosed className="w-4 h-4 text-gray-400" />
                  {t('sidebar.changePassword')}
                </button>
                <div className="flex items-center justify-between px-3 py-2">
                  <div className="flex items-center gap-2 text-[13px] text-gray-500 dark:text-dk-text2">
                    <HiOutlineGlobeAlt className="w-4 h-4" />
                    {t('sidebar.language')}
                  </div>
                  <div className="flex items-center gap-0.5">
                    {[{ code: 'vi', flag: '🇻🇳' }, { code: 'en', flag: '🇺🇸' }].map(({ code, flag }) => (
                      <button
                        key={code}
                        onClick={() => changeLocale(code)}
                        className={`text-[15px] px-1.5 py-1 rounded-lg transition-all ${
                          locale === code ? 'bg-gray-100 dark:bg-dk-raised opacity-100' : 'opacity-40 hover:opacity-80'
                        }`}
                      >
                        {flag}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="p-1.5 border-t border-gray-100 dark:border-dk-border">
                <button
                  onClick={async () => { await logout(); navigate('/login'); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-red-600 dark:text-rose-400 hover:bg-red-50 dark:hover:bg-rose-950/30 rounded-xl transition-colors"
                >
                  <HiOutlineLogout className="w-4 h-4" />
                  {t('sidebar.logout')}
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      <AccountProfileModal isOpen={showAccountProfile} onClose={() => setShowAccountProfile(false)} />
      <ChangePasswordModal isOpen={showChangePassword} onClose={() => setShowChangePassword(false)} />
      {isSuperAdmin ? (
        <AdminCommandPalette open={commandOpen} onOpenChange={setCommandOpen} />
      ) : (
        <UserCommandPalette open={commandOpen} onOpenChange={setCommandOpen} />
      )}
    </>
  );
};

export default Header;
