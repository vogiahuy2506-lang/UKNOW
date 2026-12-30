import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  HiOutlineArrowRight,
  HiOutlineChat,
  HiOutlineChatAlt2,
  HiOutlineClipboardList,
  HiOutlineGlobeAlt,
  HiOutlineInbox,
  HiOutlineMail,
  HiOutlinePaperAirplane,
  HiOutlineUsers,
  HiOutlineViewList,
} from 'react-icons/hi';
import { EASE_OUT_EXPO } from '../lib/motion';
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

function getVietnameseGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Chào buổi sáng';
  if (hour < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

function getVietnameseDateLabel() {
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
    }).format(new Date());
  } catch {
    return '';
  }
}

const AI_QUICK_PROMPTS = [
  {
    id: 'today-overview',
    icon: HiOutlineChat,
    title: 'Báo cáo tình hình hôm nay',
    subtitle: 'Kênh gửi, khách mới & hộp thư',
    prompt: 'Cho mình xem báo cáo nhanh tình hình hôm nay: kênh nào đang kết nối, có bao nhiêu khách và hộp thư ra sao?',
  },
  {
    id: 'campaign',
    icon: HiOutlineClipboardList,
    title: 'Chăm khách sau mua (3 ngày)',
    subtitle: 'Dựng sẵn chuỗi 3 tin Zalo hoàn chỉnh',
    prompt: 'Dựng giúp mình chuỗi 3 tin Zalo chăm sóc khách sau khi mua hàng: ngày 1 cảm ơn, ngày 3 hỏi thăm trải nghiệm, ngày 7 tặng ưu đãi mua lại.',
  },
  {
    id: 'template',
    icon: HiOutlineMail,
    title: 'Viết & lưu mẫu tin ưu đãi',
    subtitle: 'AI viết xong tự lưu vào Thư viện',
    prompt: 'Viết giúp mình 1 mẫu tin Zalo thông báo ưu đãi cuối tuần thật tự nhiên rồi lưu luôn vào Thư viện nội dung giúp mình nhé.',
  },
  {
    id: 'landing',
    icon: HiOutlineGlobeAlt,
    title: 'Tạo trang bán hàng kèm form',
    subtitle: 'Trang giới thiệu + form nhận khách',
    prompt: 'Tạo giúp mình 1 trang giới thiệu sản phẩm/dịch vụ đẹp kèm biểu mẫu đăng ký nhận tư vấn nhé.',
    isLanding: true,
  },
];

const WORKSPACE_SHORTCUTS = [
  {
    key: 'inbox',
    to: '/settings/inbox',
    icon: HiOutlineInbox,
    title: 'Hộp thư khách hàng',
    desc: 'Trả lời Zalo, Web chat, gửi VietQR & gắn nhãn chốt đơn',
  },
  {
    key: 'campaigns',
    to: '/campaigns',
    icon: HiOutlineViewList,
    title: 'Quản lý chiến dịch',
    desc: 'Lên lịch gửi tin tự động và theo dõi tiến độ từng đợt',
  },
  {
    key: 'customers',
    to: '/customers',
    icon: HiOutlineUsers,
    title: 'Khách hàng & Leads',
    desc: 'Phân nhóm khách cũ, khách tiềm năng để chăm sóc lại',
  },
  {
    key: 'channels',
    to: '/settings/channels',
    icon: HiOutlineMail,
    title: 'Quản lý kênh gửi',
    desc: 'Kết nối Zalo QR, Gmail và cài đặt thời gian nghỉ an toàn',
  },
];

/**
 * Trang chủ Home (`/app` hoặc `/` trên app.founderai.biz) — Warm Editorial Command Center:
 * - Lời chào + Thẻ 3 bước bắt đầu + Dải tình trạng hôm nay.
 * - Thẻ khởi chạy Trợ lý AI: khi người dùng nhập câu hỏi hoặc bấm vào bất kỳ gợi ý nào,
 *   thực hiện hiệu ứng transition mượt chuyển thẳng sang trang Trợ lý AI riêng (`/app/assistant`).
 * - 4 lối tắt truy cập nhanh các khu vực vận hành chính.
 */
const AiHomePage = () => {
  const activeContext = useAuthStore((state) => state.activeContext);
  const user = useAuthStore((state) => state.user);
  const navigate = useNavigate();

  const [quickPrompt, setQuickPrompt] = useState('');
  const [transitioningToAi, setTransitioningToAi] = useState(false);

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

  const displayName = user?.fullName || user?.username || '';
  const dateLabel = getVietnameseDateLabel();

  const openAssistantWithTransition = (promptText = '', isLanding = false) => {
    if (transitioningToAi) return;
    setTransitioningToAi(true);
    const trimmed = String(promptText || '').trim();
    window.setTimeout(() => {
      navigate(appPath('/assistant'), {
        state: {
          initialPrompt: trimmed,
          autoSend: Boolean(trimmed),
          pendingLandingPrompt: isLanding && trimmed ? trimmed : null,
        },
      });
    }, 200);
  };

  const handleLauncherSubmit = (e) => {
    e.preventDefault();
    openAssistantWithTransition(quickPrompt);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={
        transitioningToAi
          ? { opacity: 0, y: -14, scale: 0.985 }
          : { opacity: 1, y: 0, scale: 1 }
      }
      transition={EASE_OUT_EXPO}
      className="h-full min-h-0 flex flex-col overflow-y-auto bg-[#FBF8F3] dark:bg-dk-bg"
    >
      {/* 1. Editorial Greeting Header */}
      <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 pt-5 pb-2 flex flex-col sm:flex-row sm:items-end justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6B645C] dark:text-dk-muted mb-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B]" aria-hidden="true" />
            <span>Trang chủ</span>
            {dateLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{dateLabel}</span>
              </>
            )}
          </div>
          <h1 className="font-editorial text-2xl sm:text-[32px] font-semibold text-[#2C2825] dark:text-dk-text tracking-tight leading-tight truncate">
            {getVietnameseGreeting()}{displayName ? `, ${displayName}` : ''}
          </h1>
        </div>
        {!isEmployeeWorkspace(activeContext) && (
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to={appPath('/settings/inbox')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-white dark:bg-dk-surface text-[#2C2825] dark:text-dk-text border border-[#ECE6DC] dark:border-dk-border hover:border-[#D5CEC2] dark:hover:border-dk-strong transition-colors"
            >
              <HiOutlineInbox className="w-3.5 h-3.5 text-[#E85A1B]" aria-hidden="true" />
              <span>Hộp thư</span>
            </Link>
            <Link
              to={appPath('/campaigns/simple')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#E85A1B] dark:bg-orange-500 text-white hover:bg-[#D14C12] dark:hover:bg-orange-600 transition-colors"
            >
              <HiOutlinePaperAirplane className="w-3.5 h-3.5 rotate-45" aria-hidden="true" />
              <span>Gửi tin ngay</span>
            </Link>
          </div>
        )}
      </div>

      {/* 2. Getting Started & Today Live Status Strip */}
      {!isEmployeeWorkspace(activeContext) && <GettingStartedCard />}
      {!isEmployeeWorkspace(activeContext) && <TodayStatusStrip />}

      {/* 3. Interactive AI Assistant Launcher Card (transitions smoothly to /app/assistant) */}
      <section
        data-testid="ai-chat"
        className="w-full max-w-5xl mx-auto px-4 sm:px-6 pt-3 pb-2 shrink-0"
      >
        <div className="rounded-3xl bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border shadow-sm p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#E85A1B] dark:text-orange-400 mb-1">
                <HiOutlineChatAlt2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Trợ lý AI đồng hành</span>
              </div>
              <h2 className="font-editorial text-xl sm:text-2xl font-semibold text-[#2C2825] dark:text-dk-text tracking-tight">
                Hôm nay bạn muốn Trợ lý AI làm giúp việc gì?
              </h2>
            </div>
            <button
              type="button"
              onClick={() => openAssistantWithTransition('')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#FBF8F3] dark:bg-dk-raised text-[#2C2825] dark:text-dk-text border border-[#ECE6DC] dark:border-dk-border hover:border-[#E85A1B]/50 hover:text-[#E85A1B] transition-colors shrink-0"
            >
              <span>Mở toàn màn hình Trợ lý AI</span>
              <HiOutlineArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleLauncherSubmit} className="relative flex items-center gap-2">
            <input
              type="text"
              value={quickPrompt}
              onChange={(e) => setQuickPrompt(e.target.value)}
              placeholder="Nhập yêu cầu của bạn (ví dụ: Viết tin nhắn Zalo chăm khách cũ cuối tuần)..."
              className="w-full pl-5 pr-32 py-3.5 rounded-full bg-[#FBF8F3] dark:bg-dk-inset border border-[#E5DDD0] dark:border-dk-border text-sm text-[#2C2825] dark:text-dk-text placeholder-[#8A8177] dark:placeholder-dk-muted focus:outline-none focus:bg-white dark:focus:bg-dk-surface focus:border-[#E85A1B] focus:ring-2 focus:ring-[#E85A1B]/15 transition-all"
            />
            <button
              type="submit"
              className="absolute right-1.5 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-semibold bg-[#E85A1B] hover:bg-[#D14C12] text-white shadow-sm transition-colors"
            >
              <span>Hỏi AI</span>
              <HiOutlineArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </form>

          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {AI_QUICK_PROMPTS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openAssistantWithTransition(item.prompt, item.isLanding)}
                  className="group flex items-start gap-2.5 text-left rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-raised p-3 hover:border-[#E85A1B]/50 hover:bg-white dark:hover:bg-dk-strong transition-all"
                >
                  <span className="p-1.5 rounded-xl bg-[#FEF3C7] dark:bg-orange-950/50 text-[#E85A1B] shrink-0">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold text-[#2C2825] dark:text-dk-text group-hover:text-[#E85A1B] transition-colors leading-snug">
                      {item.title}
                    </span>
                    <span className="block text-[11px] text-[#6B645C] dark:text-dk-text2 mt-0.5 line-clamp-2">
                      {item.subtitle}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. Quick Workspace Shortcuts */}
      {!isEmployeeWorkspace(activeContext) && (
        <section className="w-full max-w-5xl mx-auto px-4 sm:px-6 pt-3 pb-8 shrink-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6B645C] dark:text-dk-muted mb-2.5">
            Truy cập nhanh khu vực làm việc
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {WORKSPACE_SHORTCUTS.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.key}
                  to={appPath(item.to)}
                  className="group rounded-2xl bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border p-4 hover:border-[#E85A1B]/50 transition-colors flex flex-col justify-between gap-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="w-9 h-9 rounded-xl bg-[#FFF3EC] dark:bg-orange-950/40 border border-[#F5CBB6] dark:border-orange-800/50 text-[#E85A1B] dark:text-orange-400 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <HiOutlineArrowRight className="w-4 h-4 text-[#B5ADA3] group-hover:text-[#E85A1B] group-hover:translate-x-0.5 transition-all" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[#2C2825] dark:text-dk-text group-hover:text-[#E85A1B] transition-colors">
                      {item.title}
                    </h3>
                    <p className="text-xs text-[#6B645C] dark:text-dk-text2 mt-1 leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </motion.div>
  );
};

export default AiHomePage;
