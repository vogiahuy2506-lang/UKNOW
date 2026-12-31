import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  HiOutlineArrowRight,
  HiOutlineChartBar,
  HiOutlineChat,
  HiOutlineClipboardList,
  HiOutlineDocumentText,
  HiOutlineGlobeAlt,
  HiOutlineInbox,
  HiOutlineMail,
  HiOutlinePaperAirplane,
  HiOutlinePlus,
  HiOutlineUsers,
  HiOutlineViewList,
} from 'react-icons/hi';
import { EASE_OUT_EXPO } from '../lib/motion';
import { SpringCard } from '../components/motion/MotionPrimitives';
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

const DAILY_TASKS = [
  {
    id: 'today-overview',
    icon: HiOutlineChat,
    title: 'Tổng kết tình hình hôm nay',
    desc: 'Xem nhanh kênh kết nối, khách mới và tin nhắn chưa trả lời.',
    prompt: 'Cho mình xem báo cáo nhanh tình hình hôm nay: kênh nào đang kết nối, có bao nhiêu khách và hộp thư ra sao?',
  },
  {
    id: 'campaign',
    icon: HiOutlineClipboardList,
    title: 'Lập chuỗi chăm khách sau mua (3 ngày)',
    desc: 'Soạn sẵn 3 tin Zalo cảm ơn, hỏi thăm và tặng ưu đãi quay lại.',
    prompt: 'Dựng giúp mình chuỗi 3 tin Zalo chăm sóc khách sau khi mua hàng: ngày 1 cảm ơn, ngày 3 hỏi thăm trải nghiệm, ngày 7 tặng ưu đãi mua lại.',
  },
  {
    id: 'template',
    icon: HiOutlineMail,
    title: 'Soạn & lưu mẫu tin ưu đãi cuối tuần',
    desc: 'Viết tự nhiên theo giọng thương hiệu và lưu vào Thư viện nội dung.',
    prompt: 'Viết giúp mình 1 mẫu tin Zalo thông báo ưu đãi cuối tuần thật tự nhiên rồi lưu luôn vào Thư viện nội dung giúp mình nhé.',
  },
  {
    id: 'landing',
    icon: HiOutlineGlobeAlt,
    title: 'Tạo trang giới thiệu sản phẩm kèm biểu mẫu',
    desc: 'Dựng trọn bộ trang web đồng bộ với Landing Page Studio.',
    prompt: 'Tạo giúp mình 1 trang giới thiệu sản phẩm/dịch vụ đẹp kèm biểu mẫu đăng ký nhận tư vấn nhé.',
    isLanding: true,
  },
];

const WORKSPACE_DIRECTORY = [
  {
    key: 'inbox',
    to: '/settings/inbox',
    icon: HiOutlineInbox,
    title: 'Hộp thư khách hàng',
    desc: 'Trả lời Zalo, Web chat & gắn nhãn chốt đơn',
  },
  {
    key: 'campaigns',
    to: '/campaigns',
    icon: HiOutlineViewList,
    title: 'Chiến dịch gửi tin',
    desc: 'Lên lịch tự động & theo dõi kết quả từng đợt',
  },
  {
    key: 'customers',
    to: '/customers',
    icon: HiOutlineUsers,
    title: 'Khách hàng & CRM',
    desc: 'Phễu Kanban, điểm tiềm năng & phân nhóm',
  },
  {
    key: 'landing',
    to: '/landing',
    icon: HiOutlineGlobeAlt,
    title: 'Landing Page Studio',
    desc: 'Tự tạo thủ công hoặc dùng AI dựng đa trang',
  },
  {
    key: 'forms',
    to: '/forms',
    icon: HiOutlineDocumentText,
    title: 'Biểu mẫu (Forms)',
    desc: 'Form tư vấn, đặt lịch hẹn & thu tiền VietQR',
  },
  {
    key: 'reports',
    to: '/reports',
    icon: HiOutlineChartBar,
    title: 'Báo cáo & Marketing',
    desc: 'Mục tiêu tháng, phễu chuyển đổi & link UTM/QR',
  },
];

/**
 * Trang chủ Người dùng — Hướng 3: CEO Asymmetric Editorial Bento (0% AI slop).
 */
const AiHomePage = () => {
  const activeContext = useAuthStore((state) => state.activeContext);
  const user = useAuthStore((state) => state.user);
  const navigate = useNavigate();
  const [transitioningToAi, setTransitioningToAi] = useState(false);
  const [quickPrompt, setQuickPrompt] = useState('');

  if (isEmployeeWithoutPermissions(activeContext)) {
    return (
      <div className="h-full min-h-0 flex flex-col">
        <WorkspaceNoPermissionsCard />
      </div>
    );
  }

  if (isEmployeeWithoutAiAssistant(activeContext)) {
    return (
      <div className="h-full min-h-0 flex flex-col">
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
    }, 160);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={transitioningToAi ? { opacity: 0, y: -10 } : { opacity: 1, y: 0 }}
      transition={EASE_OUT_EXPO}
      className="space-y-6 pb-8"
    >
      {/* 1. Editorial Masthead Greeting */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#ECE6DC] dark:border-dk-border pb-5">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[#7D756D] dark:text-dk-muted capitalize mb-1">
            {dateLabel || 'Hôm nay'}
          </p>
          <h1 className="font-editorial text-3xl sm:text-[36px] font-semibold text-[#2C2825] dark:text-dk-text tracking-tight leading-tight truncate">
            {getVietnameseGreeting()}{displayName ? `, ${displayName}` : ''}
          </h1>
        </div>
        {!isEmployeeWorkspace(activeContext) && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              to={appPath('/settings/inbox')}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full text-xs font-semibold bg-white dark:bg-dk-surface text-[#2C2825] dark:text-dk-text border border-[#E5DDD0] dark:border-dk-border hover:border-[#D5C9BA] transition-colors"
            >
              <HiOutlineInbox className="w-3.5 h-3.5 text-[#E85A1B]" />
              <span>Hộp thư</span>
            </Link>
            <Link
              to={appPath('/campaigns/simple')}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full text-xs font-semibold bg-[#E85A1B] hover:bg-[#D14C12] text-white transition-colors"
            >
              <HiOutlinePaperAirplane className="w-3.5 h-3.5 rotate-45" />
              <span>Gửi tin ngay</span>
            </Link>
          </div>
        )}
      </div>

      {/* 2. Getting Started & Today Status Strip */}
      {!isEmployeeWorkspace(activeContext) && <GettingStartedCard />}
      {!isEmployeeWorkspace(activeContext) && <TodayStatusStrip />}

      {/* 3. Asymmetric 12-Column CEO Bento */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 cols: Ô chat trực tiếp với Trợ lý AI + Hành động & Tạo mới nhanh */}
        <section data-testid="ai-chat" className="lg:col-span-7 space-y-5">
          {/* Ô chat nhanh với Trợ lý AI ngay tại Trang chủ */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              openAssistantWithTransition(quickPrompt);
            }}
            className="rounded-3xl bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border p-5 space-y-3.5 shadow-[0_8px_28px_-16px_rgba(44,40,37,0.12)]"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-xl bg-[#FFF4EE] dark:bg-orange-950/40 text-[#E85A1B] dark:text-orange-400 flex items-center justify-center shrink-0">
                  <HiOutlineChat className="w-4 h-4" />
                </span>
                <h2 className="font-editorial text-lg font-semibold text-[#2C2825] dark:text-dk-text">
                  Hôm nay bạn muốn Trợ lý làm giúp việc gì?
                </h2>
              </div>
              <button
                type="button"
                onClick={() => openAssistantWithTransition('')}
                className="text-xs font-semibold text-[#E85A1B] dark:text-orange-400 hover:underline shrink-0"
              >
                Mở toàn màn hình →
              </button>
            </div>
            <div className="flex items-center gap-2 rounded-full border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset px-3.5 py-1.5 focus-within:border-[#E85A1B] focus-within:bg-white dark:focus-within:bg-dk-surface transition-colors">
              <input
                type="text"
                value={quickPrompt}
                onChange={(e) => setQuickPrompt(e.target.value)}
                placeholder="VD: Viết tin Zalo chăm khách cũ cuối tuần hoặc tạo trang bán hàng..."
                aria-label="Nhập yêu cầu cho Trợ lý AI"
                className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm text-[#2C2825] dark:text-dk-text placeholder:text-[#8A8177] dark:placeholder:text-dk-muted focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 h-8 px-4 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-xs font-semibold transition-colors shrink-0"
              >
                <span>Hỏi AI</span>
                <HiOutlineArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>

          {/* Lối tắt tạo mới trực tiếp (Thủ công hoặc AI) */}
          {!isEmployeeWorkspace(activeContext) && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <Link
                to={appPath('/landing/new')}
                className="flex items-center justify-between gap-2 rounded-2xl bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border px-4 py-3 hover:border-[#E85A1B]/60 transition-colors group"
              >
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#2C2825] dark:text-dk-text group-hover:text-[#E85A1B]">
                  <HiOutlinePlus className="w-4 h-4 text-[#E85A1B]" />
                  <span>Tạo Landing Page</span>
                </span>
                <HiOutlineArrowRight className="w-3.5 h-3.5 text-[#B5ADA3] group-hover:text-[#E85A1B]" />
              </Link>
              <Link
                to={appPath('/forms/new')}
                className="flex items-center justify-between gap-2 rounded-2xl bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border px-4 py-3 hover:border-[#E85A1B]/60 transition-colors group"
              >
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#2C2825] dark:text-dk-text group-hover:text-[#E85A1B]">
                  <HiOutlinePlus className="w-4 h-4 text-[#E85A1B]" />
                  <span>Tạo Biểu mẫu</span>
                </span>
                <HiOutlineArrowRight className="w-3.5 h-3.5 text-[#B5ADA3] group-hover:text-[#E85A1B]" />
              </Link>
              <Link
                to={appPath('/campaigns/simple')}
                className="flex items-center justify-between gap-2 rounded-2xl bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border px-4 py-3 hover:border-[#E85A1B]/60 transition-colors group"
              >
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#2C2825] dark:text-dk-text group-hover:text-[#E85A1B]">
                  <HiOutlinePlus className="w-4 h-4 text-[#E85A1B]" />
                  <span>Tạo Chiến dịch</span>
                </span>
                <HiOutlineArrowRight className="w-3.5 h-3.5 text-[#B5ADA3] group-hover:text-[#E85A1B]" />
              </Link>
            </div>
          )}

          {/* 4 việc làm nhanh qua Trợ lý */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-bold uppercase tracking-[0.08em] text-[#7D756D] dark:text-dk-muted">
                Nhờ Trợ lý làm nhanh hôm nay
              </h2>
              <button
                type="button"
                onClick={() => openAssistantWithTransition('')}
                className="text-xs font-semibold text-[#E85A1B] hover:underline"
              >
                Mở Trợ lý →
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {DAILY_TASKS.map((task, idx) => {
                const Icon = task.icon;
                return (
                  <SpringCard
                    key={task.id}
                    as="button"
                    type="button"
                    delay={idx * 0.03}
                    onClick={() => openAssistantWithTransition(task.prompt, task.isLanding)}
                    className="group text-left rounded-2xl bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border hover:border-[#E85A1B]/50 p-4 transition-colors flex flex-col justify-between gap-2.5"
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="w-8 h-8 rounded-xl bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border text-[#E85A1B] flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </span>
                      <HiOutlineArrowRight className="w-4 h-4 text-[#B5ADA3] group-hover:text-[#E85A1B] group-hover:translate-x-0.5 transition-all" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[#2C2825] dark:text-dk-text group-hover:text-[#E85A1B] transition-colors">
                        {task.title}
                      </p>
                      <p className="text-xs text-[#6B645C] dark:text-dk-text2 mt-1 leading-relaxed">
                        {task.desc}
                      </p>
                    </div>
                  </SpringCard>
                );
              })}
            </div>
          </div>
        </section>

        {/* Right 5 cols: Khu vực làm việc (Editorial Directory) */}
        {!isEmployeeWorkspace(activeContext) && (
          <aside className="lg:col-span-5">
            <h2 className="text-xs font-bold uppercase tracking-[0.08em] text-[#7D756D] dark:text-dk-muted mb-3">
              Khu vực làm việc
            </h2>
            <div className="rounded-3xl bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border divide-y divide-[#F0EAE0] dark:divide-dk-border overflow-hidden">
              {WORKSPACE_DIRECTORY.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.key}
                    to={appPath(item.to)}
                    className="group flex items-center gap-3.5 px-4 py-3.5 hover:bg-[#FBF8F3] dark:hover:bg-dk-raised/60 transition-colors"
                  >
                    <span className="w-9 h-9 rounded-xl bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border text-[#6B645C] group-hover:text-[#E85A1B] group-hover:border-[#F5CBB6] flex items-center justify-center shrink-0 transition-colors">
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#2C2825] dark:text-dk-text group-hover:text-[#E85A1B] transition-colors truncate">
                        {item.title}
                      </p>
                      <p className="text-xs text-[#7D756D] dark:text-dk-text2 truncate">
                        {item.desc}
                      </p>
                    </div>
                    <HiOutlineArrowRight className="w-4 h-4 text-[#B5ADA3] group-hover:text-[#E85A1B] group-hover:translate-x-0.5 transition-all shrink-0" />
                  </Link>
                );
              })}
            </div>
          </aside>
        )}
      </div>
    </motion.div>
  );
};

export default AiHomePage;
