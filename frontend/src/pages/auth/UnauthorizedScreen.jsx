import { useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  HiOutlineArrowRight,
  HiOutlineHome,
  HiOutlineLogout,
  HiOutlineShieldExclamation,
} from 'react-icons/hi';
import { useAuthStore } from '../../stores/authStore';
import Navbar from '../../components/layout/client/Navbar';
import Footer from '../../components/layout/client/Footer';
import { useI18n } from '../../i18n';
import { getPostAuthPath } from '../../utils/authRedirect';
import RecheckPermissionsButton from '../../components/layout/RecheckPermissionsButton';

/**
 * UnauthorizedScreen
 *
 * `reason="permission"`: route đòi một quyền nhân viên mà chủ chưa cấp — chỉ khi đó mới nói "{công ty} chưa
 * cấp quyền này cho bạn" và có nút kiểm tra lại. Các lý do khác (chỉ chủ tài khoản, tính năng tắt, chỉ admin)
 * giữ câu chung — nói "chưa cấp quyền" ở đó là sai và nút kiểm tra lại vô ích.
 */
const UnauthorizedScreen = ({ reason = 'other' }) => {
  const { t } = useI18n();
  const { user, logout, activeContext } = useAuthStore();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const homePath = getPostAuthPath(user, activeContext);
  const isPermissionDenied = reason === 'permission' && activeContext?.type === 'employee';
  const isInsideAppLayout = pathname.startsWith('/app');

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const userInitial = String(user?.full_name || user?.username || user?.email || 'U')
    .trim()
    .charAt(0)
    .toUpperCase();

  const card = (
    <motion.section
      initial={{ opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      className="w-full max-w-md rounded-2xl bg-white dark:bg-dk-raised border border-gray-200/80 dark:border-dk-border shadow-xl dark:shadow-[0_25px_60px_-15px_rgba(0,0,0,0.75)] overflow-hidden"
    >
      {/* Top accent bar */}
      <div className="h-1.5 w-full bg-gradient-to-r from-red-500 via-orange-500 to-amber-500" />

      {/* Header */}
      <div className="px-6 pt-7 pb-5 text-center bg-gradient-to-b from-red-50/60 via-orange-50/30 to-white dark:from-red-950/20 dark:via-dk-raised dark:to-dk-raised border-b border-gray-100 dark:border-dk-border">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-red-500 to-orange-500 text-white shadow-lg shadow-red-500/20 flex items-center justify-center mb-4">
          <HiOutlineShieldExclamation className="w-7 h-7" />
        </div>

        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-red-100/80 text-red-700 dark:bg-red-950/60 dark:text-red-300 border border-red-200/60 dark:border-red-800/50 mb-3">
          <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
          {t('unauthorized.badge')}
        </span>

        <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-dk-text tracking-tight">
          {t('unauthorized.title')}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-gray-600 dark:text-dk-text2">
          {isPermissionDenied
            ? t('unauthorized.employeeDescription', {
                ownerName: activeContext.ownerName || t('workspaceNoPermissions.fallbackOwner'),
              })
            : t('unauthorized.description')}
        </p>
      </div>

      {/* Body */}
      <div className="px-6 py-5 space-y-4">
        {user && (
          <div className="flex items-center gap-3 rounded-xl px-4 py-3 bg-gray-50 dark:bg-dk-surface border border-gray-200/80 dark:border-dk-border text-left">
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-orange-500 to-amber-500 text-white text-xs font-bold flex items-center justify-center shrink-0 shadow-sm">
              {userInitial}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium text-gray-500 dark:text-dk-text2">
                {t('unauthorized.loginWith')}
              </p>
              <p className="text-sm font-semibold text-gray-900 dark:text-dk-text truncate">
                {user.email || user.username}
              </p>
            </div>
          </div>
        )}

        {isPermissionDenied && (
          <RecheckPermissionsButton buttonClassName="w-full h-10 rounded-xl border border-orange-200 dark:border-orange-800/60 bg-orange-50 dark:bg-orange-950/40 px-4 text-sm font-semibold text-orange-700 dark:text-orange-300 transition-all hover:bg-orange-100 dark:hover:bg-orange-950/60 disabled:opacity-60" />
        )}

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => navigate(homePath)}
            className="w-full sm:flex-1 h-11 px-5 rounded-xl font-semibold text-sm text-white bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-600 hover:to-orange-700 active:scale-[0.99] shadow-md shadow-orange-500/20 transition-all duration-150 inline-flex items-center justify-center gap-2"
          >
            <HiOutlineHome className="w-4 h-4" />
            <span>{t('unauthorized.goToMyPage')}</span>
            <HiOutlineArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full sm:w-auto h-11 px-5 rounded-xl font-medium text-sm text-gray-600 dark:text-dk-text2 bg-white dark:bg-dk-surface border border-gray-200 dark:border-dk-border hover:border-red-200 dark:hover:border-red-800/60 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400 transition-all duration-150 inline-flex items-center justify-center gap-2"
          >
            <HiOutlineLogout className="w-4 h-4" />
            <span>{t('unauthorized.logout')}</span>
          </button>
        </div>
      </div>
    </motion.section>
  );

  // Khi đang nằm trong DashboardLayout (/app/*), không render lại Navbar/Footer để tránh đụng header/sidebar.
  if (isInsideAppLayout) {
    return (
      <div className="min-h-[calc(100vh-10rem)] flex items-center justify-center px-4 py-10">
        {card}
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-gray-50 dark:bg-dk-bg">
      <Navbar />
      <main className="flex-1 flex items-center justify-center px-4 py-12 sm:py-16">
        {card}
      </main>
      <Footer />
    </div>
  );
};

export default UnauthorizedScreen;
