import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { EASE_OUT_EXPO } from '../lib/motion';
import AiChatbot from '../features/ai/AiChatbot';
import WorkspaceNoPermissionsCard from '../components/layout/WorkspaceNoPermissionsCard';
import WorkspaceNoAiAssistantCard from '../components/layout/WorkspaceNoAiAssistantCard';
import { appPath } from '../utils/hostMode';
import { useAuthStore } from '../stores/authStore';
import {
  isEmployeeWithoutAiAssistant,
  isEmployeeWithoutPermissions,
} from '../utils/workspacePermissions.util';

/**
 * Trang Trợ lý AI riêng biệt (`/app/assistant` hoặc `/assistant` trên app.founderai.biz):
 * - Không gian toàn màn hình tối giản trên nền giấy ấm #FBF8F3, chỉ có 1 thanh công cụ gọn duy nhất.
 * - Nhận `initialPrompt` / `pendingLandingPrompt` từ `location.state` khi chuyển mượt từ Trang chủ Home sang.
 */
const AiAssistantPage = () => {
  const activeContext = useAuthStore((state) => state.activeContext);
  const location = useLocation();
  const navigate = useNavigate();

  const urlPrompt = new URLSearchParams(location.search).get('prompt') || '';
  const initialPrompt = location.state?.initialPrompt || urlPrompt;
  const initialAutoSend = Boolean(location.state?.autoSend || initialPrompt);
  const initialPendingLandingPrompt = location.state?.pendingLandingPrompt || null;

  useEffect(() => {
    if (location.state?.initialPrompt || location.state?.pendingLandingPrompt || location.state?.autoSend || urlPrompt) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.pathname, location.state, urlPrompt, navigate]);

  if (isEmployeeWithoutPermissions(activeContext)) {
    return (
      <div className="h-full min-h-0 flex flex-col bg-[#FBF8F3] dark:bg-dk-surface">
        <WorkspaceNoPermissionsCard />
      </div>
    );
  }

  if (isEmployeeWithoutAiAssistant(activeContext)) {
    return (
      <div className="h-full min-h-0 flex flex-col bg-[#FBF8F3] dark:bg-dk-surface">
        <WorkspaceNoAiAssistantCard />
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={EASE_OUT_EXPO}
      className="h-full min-h-0 flex flex-col bg-[#FBF8F3] dark:bg-dk-bg overflow-hidden"
    >
      <AiChatbot
        variant="fullscreen"
        isOpen
        backTo={appPath('/')}
        initialPrompt={initialPrompt}
        autoSendInitialPrompt={initialAutoSend}
        initialPendingLandingPrompt={initialPendingLandingPrompt}
      />
    </motion.div>
  );
};

export default AiAssistantPage;
