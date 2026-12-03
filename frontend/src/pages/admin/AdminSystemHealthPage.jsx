import { Outlet, Navigate, useLocation } from 'react-router-dom';
import {
  HiOutlineHeart,
  HiOutlineServer,
  HiOutlinePaperAirplane,
  HiOutlineStatusOnline,
  HiOutlineClock,
} from 'react-icons/hi';
import PageContainer from '../../components/common/PageContainer';
import { AdminRouteTabs } from '../../features/admin/components/kit';
import { useI18n } from '../../i18n';

const AdminSystemHealthPage = () => {
  const { t } = useI18n();
  const location = useLocation();
  if (location.pathname === '/admin/health' || location.pathname === '/admin/health/') {
    return <Navigate to="/admin/health/system" replace />;
  }

  const tabs = [
    { to: '/admin/health/system', label: t('adminHealth.tabServer'), icon: HiOutlineServer, end: true },
    { to: '/admin/health/delivery', label: t('adminHealth.tabDelivery'), icon: HiOutlinePaperAirplane },
    { to: '/admin/health/diagnostic', label: t('adminHealth.tabDiagnostic'), icon: HiOutlineStatusOnline },
    { to: '/admin/health/cron', label: t('adminHealth.tabCron'), icon: HiOutlineClock },
  ];

  return (
    <PageContainer
      title={t('adminHealth.title')}
      subtitle={t('adminHealth.subtitle')}
      icon={HiOutlineHeart}
    >
      <AdminRouteTabs tabs={tabs} className="mb-2" />
      <Outlet />
    </PageContainer>
  );
};

export default AdminSystemHealthPage;
