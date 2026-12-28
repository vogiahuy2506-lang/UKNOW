import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  HiOutlineClock,
  HiOutlineCog,
  HiOutlineInbox,
  HiOutlinePaperAirplane,
} from 'react-icons/hi';
import { EASE_OUT_EXPO } from '../lib/motion';
import AiChatbot from '../features/ai/AiChatbot';
import WorkspaceNoPermissionsCard from '../components/layout/WorkspaceNoPermissionsCard';
import WorkspaceNoAiAssistantCard from '../components/layout/WorkspaceNoAiAssistantCard';
import GettingStartedCard from '../features/dashboard/components/GettingStartedCard';
import TodayStatusStrip from '../features/dashboard/components/TodayStatusStrip';
import { appPath } from '../utils/hostMode';
import { useAuthStore } from '../stores/authStore';
import {
  isEmployeeWithoutAiAssistant,
  isEmployeeWithoutPermissions,
  isEmployeeWorkspace,
} from '../utils/workspacePermissions.util';

/**
 * Trang chủ dashboard — màn hình chat AI full-width kiểu ChatGPT.
 * Nhân viên vào không gian công ty mà chủ chưa cấp quyền nào thì thấy thẻ hướng dẫn thay cho khung chat
 * (khung chat sẽ trả 403 và không nói vì sao). Có quyền khác nhưng thiếu quyền "Sử dụng Trợ lý AI" cũng
 * vậy: thấy thẻ chỉ sang menu bên trái, vì đổi không gian xong là được đưa về đúng trang này.
 * Chủ tài khoản (KHÔNG phải ngữ cảnh nhân viên) thấy thêm thẻ "3 bước bắt đầu" phía trên khung chat, cho tới khi xong cả
 * ba bước hoặc bấm Ẩn — API của thẻ chỉ dành cho chủ nên nhân viên không bao giờ gọi tới.
 */
const AiHomePage = () => {
  const activeContext = useAuthStore((state) => state.activeContext);

  if (isEmployeeWithoutPermissions(activeContext)) {
    return (
      <div className="h-full min-h-0 flex flex-col bg-gray-50 dark:bg-dk-surface">
        <WorkspaceNoPermissionsCard />
      </div>
    );
  }

  if (isEmployeeWithoutAiAssistant(activeContext)) {
    return (
      <div className="h-full min-h-0 flex flex-col bg-gray-50 dark:bg-dk-surface">
        <WorkspaceNoAiAssistantCard />
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={EASE_OUT_EXPO}
      className="h-full min-h-0 flex flex-col bg-[#FBF8F3] dark:bg-dk-surface"
    >
      {!isEmployeeWorkspace(activeContext) && <GettingStartedCard />}
      {!isEmployeeWorkspace(activeContext) && <TodayStatusStrip />}
      {!isEmployeeWorkspace(activeContext) && (
        <div
          data-testid="daily-quick-shortcuts"
          className="shrink-0 px-3 sm:px-5 pt-2 pb-1 bg-[#FBF8F3] dark:bg-dk-surface"
        >
          <div className="max-w-4xl mx-auto flex flex-nowrap sm:flex-wrap overflow-x-auto items-center sm:justify-center gap-2 pb-1 sm:pb-0">
            <Link
              to={appPath('/campaigns/simple')}
              className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-raised px-3 py-1.5 text-xs font-medium text-[#181614] dark:text-dk-text hover:border-[#E85A1B]/50 hover:text-[#E85A1B] transition-colors"
            >
              <HiOutlinePaperAirplane className="h-3.5 w-3.5 text-[#E85A1B] rotate-45" aria-hidden="true" />
              Gửi tin Zalo / Email
            </Link>
            <Link
              to={appPath('/settings/inbox')}
              className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-raised px-3 py-1.5 text-xs font-medium text-[#181614] dark:text-dk-text hover:border-[#E85A1B]/50 hover:text-[#E85A1B] transition-colors"
            >
              <HiOutlineInbox className="h-3.5 w-3.5 text-[#E85A1B]" aria-hidden="true" />
              Mở Hộp thư
            </Link>
            <Link
              to={appPath('/delivery-monitor')}
              className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-raised px-3 py-1.5 text-xs font-medium text-[#181614] dark:text-dk-text hover:border-[#E85A1B]/50 hover:text-[#E85A1B] transition-colors"
            >
              <HiOutlineClock className="h-3.5 w-3.5 text-[#E85A1B]" aria-hidden="true" />
              Giám sát hôm nay
            </Link>
            <Link
              to={appPath('/settings/channels')}
              className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-raised px-3 py-1.5 text-xs font-medium text-[#181614] dark:text-dk-text hover:border-[#E85A1B]/50 hover:text-[#E85A1B] transition-colors"
            >
              <HiOutlineCog className="h-3.5 w-3.5 text-[#E85A1B]" aria-hidden="true" />
              Quản lý kênh gửi
            </Link>
          </div>
        </div>
      )}
      <AiChatbot variant="fullscreen" isOpen />
    </motion.div>
  );
};

export default AiHomePage;
