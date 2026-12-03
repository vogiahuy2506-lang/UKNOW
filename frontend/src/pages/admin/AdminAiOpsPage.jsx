import { Outlet, Navigate, useLocation } from 'react-router-dom';
import {
  HiOutlineChip,
  HiOutlineSparkles,
  HiOutlineCog,
  HiOutlineQuestionMarkCircle,
} from 'react-icons/hi';
import PageContainer from '../../components/common/PageContainer';
import { AdminRouteTabs } from '../../features/admin/components/kit';
import { useI18n } from '../../i18n';

const AdminAiOpsPage = () => {
  const { t } = useI18n();
  const location = useLocation();
  if (location.pathname === '/admin/ai-ops' || location.pathname === '/admin/ai-ops/') {
    return <Navigate to="/admin/ai-ops/usage" replace />;
  }

  const tabs = [
    { to: '/admin/ai-ops/usage', label: t('adminAiOps.tabs.usage', 'Chi phí AI'), icon: HiOutlineSparkles },
    { to: '/admin/ai-ops/models', label: t('adminAiOps.tabs.models', 'Model & Fallback'), icon: HiOutlineCog },
    { to: '/admin/ai-ops/unanswered', label: t('adminAiOps.tabs.unanswered', 'Câu hỏi chưa trả lời'), icon: HiOutlineQuestionMarkCircle },
  ];

  return (
    <PageContainer
      title={t('adminAiOps.title', 'AI Operations')}
      subtitle={t('adminAiOps.subtitle', 'Chi phí AI, cấu hình model và câu hỏi trợ lý chưa trả lời được.')}
      icon={HiOutlineChip}
    >
      <AdminRouteTabs tabs={tabs} className="mb-2" />
      <Outlet />
    </PageContainer>
  );
};

export default AdminAiOpsPage;
