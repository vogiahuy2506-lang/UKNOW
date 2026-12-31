import { Suspense, useState, useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { EASE_OUT_EXPO, SPRING_SNAPPY } from '../lib/motion';
import Sidebar from '../components/layout/admin/Sidebar';
import Header from '../components/layout/admin/Header';
import { useLocalStorageState } from '../hooks/useLocalStorageState';
import { HiOutlineChatAlt2 } from 'react-icons/hi';
import MobileBottomNav from '../components/layout/MobileBottomNav';
import useIsMobile from '../hooks/useIsMobile';
import AiChatbot from '../features/ai/AiChatbot';
import { useI18n } from '../i18n';
import { useAuthStore } from '../stores/authStore';
import CreditWarningBanner from '../components/layout/CreditWarningBanner';
import TopupExpiringBanner from '../components/layout/TopupExpiringBanner';
import ChannelDisconnectBanner from '../components/layout/ChannelDisconnectBanner';
import WorkspaceInviteBanner from '../components/layout/WorkspaceInviteBanner';
import WorkspaceInviteAcceptBanner from '../components/layout/WorkspaceInviteAcceptBanner';
import PwaInstallBanner from '../components/common/PwaInstallBanner';
import { useRefreshUserOnFocus } from '../hooks/useRefreshUserOnFocus';
import { usePostAuthGates } from '../features/auth/hooks/usePostAuthGates';
import TrialWelcomeModal from '../features/auth/components/TrialWelcomeModal';
import PlanExpiryModal from '../features/auth/components/PlanExpiryModal';
import { trialWelcomeKey } from '../stores/authStore';
import { shouldWarnPlanExpiry } from '../utils/subscriptionStatus.util';
import { planExpiryDismissKey } from '../utils/billingProfile.util';
import { isPathExcludedFromPlanLock } from '../utils/planLock.util';
import { usePlanLockToastGuard } from '../features/auth/hooks/usePlanLockToastGuard';
import { PageTransition } from '../components/motion/MotionPrimitives';

const SIDEBAR_WIDTH_COLLAPSED = 60; // icon-only desktop width
const SIDEBAR_WIDTH_EXPANDED = 228; // slim expanded desktop width
const SUPER_ADMIN_SIDEBAR_WIDTH_EXPANDED = 212; // compact superadmin sidebar width
const SIDEBAR_GAP = 8; // gap between sidebar and main content
const HEADER_HEIGHT = 52; // Minimal Topbar height — matches h-[52px] in Header.jsx

// Trang con được tải lười (lazy trong App.jsx): chờ ngay trong khung, giữ nguyên sidebar/header.
const MainContentFallback = () => (
  <div className="flex-1 flex items-center justify-center py-16">
    <div className="spinner w-8 h-8" />
  </div>
);

/**
 * @param {object} props
 * @param {React.ReactNode} [props.children] Nội dung lồng trực tiếp thay cho `<Outlet />` — dùng khi
 *   một layout KHÁC cần chạy bên trong khung app (vd trung tâm hướng dẫn `/huong-dan`, xem
 *   `HelpDocsRoute.jsx`). Bỏ trống thì hoạt động như cũ: render route con qua `<Outlet />`.
 */
const MainLayout = ({ children = null }) => {
  const { t } = useI18n();
  const user = useAuthStore((s) => s.user);
  const { anyGateOpen } = usePostAuthGates();
  // Mặc định thu gọn thành thanh icon 60px (rê chuột tự trượt mở rộng 228px kiểu Arc/Claude; bấm Ghim để giữ mở cố định)
  const [sidebarOpen, setSidebarOpen] = useLocalStorageState('founder_ai_sidebar_pinned_v3', false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [aiPanelOpen, setAiPanelOpen] = useLocalStorageState('founder_ai_ai_panel_open', false);
  const [aiPanelWidth, setAiPanelWidth] = useLocalStorageState('founder_ai_chatbot_width', 420);
  const [isPanelResizing, setIsPanelResizing] = useState(false);
  const location = useLocation();
  const mainContentRef = useRef(null);
  const scrollTimerRef = useRef(null);
  const isMobile = useIsMobile();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const activeContext = useAuthStore((state) => state.activeContext);
  const fetchAiCredits = useAuthStore((state) => state.fetchAiCredits);
  // Quay lại tab thì làm mới hồ sơ: nhân viên nhận quyền/lời mời mới mà không cần F5 (PLAN_NHAN_VIEN mục 5.3).
  useRefreshUserOnFocus({ enabled: isAuthenticated && user?.role !== 'admin' });
  const [trial, setTrial] = useState(null);

  useEffect(() => {
    if (!user?.id) {
      setTrial(null);
      return;
    }
    try {
      const stored = localStorage.getItem(trialWelcomeKey(user.id));
      setTrial(stored ? JSON.parse(stored) : null);
    } catch {
      setTrial(null);
    }
  }, [user?.id]);

  const handleCloseTrialWelcome = () => {
    if (user?.id) {
      try {
        localStorage.removeItem(trialWelcomeKey(user.id));
      } catch {
        // ignore
      }
    }
    setTrial(null);
  };

  // Modal cảnh báo sắp hết hạn / đã hết hạn gói (PR-1 — mục 3)
  const billingStatus = useAuthStore((state) => state.billingStatus);
  const [expiryDismissed, setExpiryDismissed] = useState(() => {
    if (!user?.id) return false;
    try {
      return sessionStorage.getItem(planExpiryDismissKey(user.id)) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!user?.id) {
      setExpiryDismissed(false);
      return;
    }
    try {
      setExpiryDismissed(sessionStorage.getItem(planExpiryDismissKey(user.id)) === 'true');
    } catch {
      setExpiryDismissed(false);
    }
  }, [user?.id]);

  const handleClosePlanExpiry = () => {
    if (user?.id) {
      try {
        sessionStorage.setItem(planExpiryDismissKey(user.id), 'true');
      } catch {
        // ignore
      }
    }
    setExpiryDismissed(true);
  };

  // Cổng khoá gói hết hạn (PLAN_CONG_KHOA_GOI_HET_HAN_2026-10-11): server đã chặn thật (403 PLAN_EXPIRED /
  // NO_ACTIVE_PLAN) nên modal KHÔNG đóng được và KHÔNG phụ thuộc "Để sau" của cảnh báo cũ. Áp cho cả nhân
  // viên (họ cũng bị 403 vì gói của chủ). `billingStatus` null (chưa nạp hồ sơ) chỉ khoá khi server đã báo mã.
  const planLockedCode = useAuthStore((state) => state.planLockedCode);
  const planLocked =
    !anyGateOpen && !trial
    && user?.role !== 'admin'
    && Boolean(billingStatus?.isFullyExpired || billingStatus?.planRevokedAfterExpiry || planLockedCode);
  const planLockModalOpen = planLocked && !isPathExcludedFromPlanLock(location.pathname);
  // Toast lỗi chung của trang nổi trên modal (Toaster zIndex 999999) → dẹp trong lúc modal khoá mở.
  usePlanLockToastGuard(planLockModalOpen);

  // Cảnh báo đóng được (ân hạn / sắp hết hạn) — chỉ khi KHÔNG khoá.
  const planExpiryWarning =
    !anyGateOpen && !trial
    && !planLocked
    && activeContext?.type === 'self'
    && user?.role !== 'admin'
    && shouldWarnPlanExpiry(billingStatus)
    && !expiryDismissed;

  // Trình dựng chiến dịch là "full-screen editor": không padding quanh canvas, không banner credit,
  // không ghi nhớ scroll của <main>. Từ commit đầu (e24f6725) route đã nằm dưới `/app` nhưng phép
  // so vẫn là `startsWith('/campaigns')` → cờ này chưa bao giờ true; sửa 13/09/2026 (dọn nợ sau
  // PLAN_GOP_TRANG_CHIEN_DICH_MOT_MUC_2026-09-12).
  // 17/10/2026: MỌI đường dưới `/app/campaigns/` (wizard /simple, /new, trang chi tiết /:id, /:id/builder, /:id/simple) là toàn màn hình:
  // ẩn header + thu menu trái (xem effect bên dưới). Danh sách `/app/campaigns` (kể cả `?tab=`) vẫn là trang thường.
  const isFullLayout = /^(\/app)?\/campaigns\/.+/.test(location.pathname);

  const isInboxPage = location.pathname.includes('/settings/inbox');
  const isChatbotStudio = location.pathname.includes('/chatbot-studio');
  const isAssistantPage =
    location.pathname === '/assistant' ||
    location.pathname === '/app/assistant';
  const isAiHomePage =
    location.pathname === '/' ||
    location.pathname === '/app' ||
    location.pathname === '/app/' ||
    isAssistantPage;
  // Landing Studio V2 (/landing/new, /landing/:id) & Legacy Canvas
  const isLandingStudioV2 = /^(\/app)?\/landing\/(new|\d+)(\/.*)?$/.test(location.pathname);
  const isLandingCanvas = /^(\/app)?\/settings\/landing-pages\/(new|\d+\/edit)$/.test(
    location.pathname
  );
  // 11/10/2026: trang SOẠN của quản trị dùng khung editor tràn màn (components/editor/AdminEditorShell) giống canvas landing.
  const isAdminEditor = /^\/admin\/(landing-customizer|welcome-email|notification-center)\/?$/.test(location.pathname);
  // 11/10/2026: trình soạn Biểu mẫu (tạo mới / sửa) cũng là trang soạn tràn màn: danh sách trường bên trái, xem trước cố định
  // bên phải, Cài đặt là modal (features/forms/pages/FormEditorPage.jsx) — không đệm, không bo góc, không banner credit.
  const isFormEditor = /^(\/app)?\/forms\/(new|[^/]+\/edit)\/?$/.test(location.pathname);
  // 14/10/2026: Trung tâm chiến dịch (/admin/notification-center) chỉ ẩn header khi ở tab "Soạn mẫu" (tab=templates).
  const [ncMode, setNcMode] = useState('history');
  useEffect(() => {
    const handler = (e) => {
      if (typeof e?.detail === 'string') setNcMode(e.detail);
    };
    window.addEventListener('notification-center:mode-change', handler);
    return () => window.removeEventListener('notification-center:mode-change', handler);
  }, []);

  useEffect(() => {
    setNcMode('history');
  }, [location.pathname]);

  const isNotificationCenterTemplates =
    location.pathname.startsWith('/admin/notification-center') &&
    (ncMode === 'templates' || new URLSearchParams(location.search).get('tab') === 'templates');
  // Trang soạn bài viết hướng dẫn (/admin/help-articles/new, /admin/help-articles/:id): giấu sidebar để tối đa không gian cho 2 cột soạn + xem trước
  const isHelpArticleEditor = /^\/admin\/help-articles\/[^/]+$/.test(location.pathname);

  // Lắng nghe khi modal soạn template (EmailTemplateEditorModal) mở/đóng
  const [isTemplateEditorOpen, setIsTemplateEditorOpen] = useState(false);
  useEffect(() => {
    const handler = (e) => {
      setIsTemplateEditorOpen(Boolean(e?.detail?.open));
    };
    window.addEventListener('template-editor:change', handler);
    return () => window.removeEventListener('template-editor:change', handler);
  }, []);

  useEffect(() => {
    setIsTemplateEditorOpen(false);
  }, [location.pathname]);

  // Mở modal soạn template thì thu sidebar cho rộng chỗ soạn; đóng modal thì trả sidebar về như trước.
  // sidebarOpen lưu localStorage — thu mà không trả là đổi hẳn lựa chọn của người dùng cho mọi trang sau.
  const sidebarOpenBeforeTemplateEditorRef = useRef(null);
  useEffect(() => {
    if (isTemplateEditorOpen) {
      sidebarOpenBeforeTemplateEditorRef.current = sidebarOpen;
      setSidebarOpen(false);
    } else if (sidebarOpenBeforeTemplateEditorRef.current !== null) {
      if (sidebarOpenBeforeTemplateEditorRef.current) setSidebarOpen(true);
      sidebarOpenBeforeTemplateEditorRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ chạy khi modal mở/đóng, không theo sidebarOpen
  }, [isTemplateEditorOpen]);

  // Trang chiến dịch toàn màn hình cũng thu menu trái; rời hết các trang đó mới trả về trạng thái trước khi vào.
  // Đi giữa hai trang toàn màn hình thì isFullLayout giữ true nên effect không chạy lại → không mở menu giữa chừng.
  // Người dùng tự bấm mở menu khi đang ở trang toàn màn hình: effect không phụ thuộc sidebarOpen nên không ép thu lại.
  const sidebarOpenBeforeFullLayoutRef = useRef(null);
  useEffect(() => {
    if (isFullLayout) {
      if (sidebarOpenBeforeFullLayoutRef.current === null) {
        sidebarOpenBeforeFullLayoutRef.current = sidebarOpen;
        setSidebarOpen(false);
      }
    } else if (sidebarOpenBeforeFullLayoutRef.current !== null) {
      if (sidebarOpenBeforeFullLayoutRef.current) setSidebarOpen(true);
      sidebarOpenBeforeFullLayoutRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ chạy khi vào/ra trang toàn màn hình, không theo sidebarOpen
  }, [isFullLayout]);

  // Các trang soạn tràn màn: ẩn Header toàn cục, kéo topbar lên sát đỉnh
  // - Trình dựng chiến dịch (/app/campaigns/new, /app/campaigns/:id/builder)
  // - Landing Canvas
  // - Form Editor (/app/forms/new, /app/forms/:id/edit)
  // - Template Editor (khi mở modal soạn mẫu tin nhắn / email)
  // - Trang soạn quản trị: Tuỳ chỉnh landing, Email chào mừng, hoặc Trung tâm thông báo khi ở tab Soạn mẫu
  const shouldHideHeader =
    isFullLayout ||
    isLandingCanvas ||
    isFormEditor ||
    isTemplateEditorOpen ||
    (/^\/admin\/(landing-customizer|welcome-email)\/?$/.test(location.pathname)) ||
    isNotificationCenterTemplates;
  const shouldHideSidebar = isHelpArticleEditor;
  const showAiSidePanel = aiPanelOpen && !isAiHomePage && !shouldHideHeader;

  useEffect(() => {
    if (!isAuthenticated) return;
    fetchAiCredits().catch(() => {});
  }, [activeContext?.ownerId, activeContext?.type, fetchAiCredits, isAuthenticated]);

  useEffect(() => {
    setMobileDrawerOpen(false);
  }, [location.pathname]);

  // Link "Hỏi trợ lý về mục này" → open AI panel
  useEffect(() => {
    const askSlug = new URLSearchParams(location.search).get('ask');
    if (askSlug) setAiPanelOpen(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search]);

  // Quay lại từ modal chỉnh sửa template/landing page → mở lại panel trợ lý
  useEffect(() => {
    if (location.state?.openAiAssistant && !isAiHomePage) {
      setAiPanelOpen(true);
    }
  }, [location.state, isAiHomePage, setAiPanelOpen]);

  // Trang Trợ lý AI đã có chat full-screen
  useEffect(() => {
    if (isAiHomePage && aiPanelOpen) setAiPanelOpen(false);
  }, [isAiHomePage, aiPanelOpen, setAiPanelOpen]);

  // Scroll persistence per route
  useEffect(() => {
    const el = mainContentRef.current;
    if (!el || isFullLayout || isInboxPage) return;

    const storageKey = `founder_ai_scroll_${location.pathname}`;

    const rafId = requestAnimationFrame(() => {
      try {
        const stored = localStorage.getItem(storageKey);
        if (stored) {
          const { scrollTop = 0, scrollLeft = 0 } = JSON.parse(stored);
          el.scrollTop = scrollTop;
          el.scrollLeft = scrollLeft;
        } else {
          el.scrollTop = 0;
        }
      } catch {
        // ignore
      }
    });

    const handleScroll = () => {
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = setTimeout(() => {
        try {
          localStorage.setItem(storageKey, JSON.stringify({ scrollTop: el.scrollTop, scrollLeft: el.scrollLeft }));
        } catch {
          // ignore
        }
      }, 150);
    };

    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      el.removeEventListener('scroll', handleScroll);
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    };
  }, [location.pathname, isFullLayout, isInboxPage]);

  // Dispatch resize after CSS transition so Recharts/ResizeObserver re-measure
  useEffect(() => {
    const tid = setTimeout(() => window.dispatchEvent(new Event('resize')), 310);
    return () => clearTimeout(tid);
  }, [showAiSidePanel]);

  // Lắng nghe yêu cầu thu nhỏ sidebar từ các editor (ví dụ Landing Canvas lùi vào bên trái)
  useEffect(() => {
    const handleCollapseSidebar = () => setSidebarOpen(false);
    window.addEventListener('app:collapse-sidebar', handleCollapseSidebar);
    return () => window.removeEventListener('app:collapse-sidebar', handleCollapseSidebar);
  }, [setSidebarOpen]);

  const isBuilderPage = isFullLayout || isLandingCanvas || isLandingStudioV2 || isFormEditor || isAdminEditor || isHelpArticleEditor || isTemplateEditorOpen;
  // Lưu ý: Trang chủ Editorial (/, /app) là trang cuộn thường trên mobile (cần padding + MobileBottomNav),
  // chỉ /assistant mới là chat toàn màn hình không cuộn ngoài.
  const isSpecialPage = isFullLayout || isInboxPage || isAssistantPage || isChatbotStudio || isLandingCanvas || isLandingStudioV2 || isAdminEditor || isFormEditor || isHelpArticleEditor || isTemplateEditorOpen;

  // Persist sidebar width for full-screen editors
  const expandedSidebarWidth = user?.role === 'admin' ? SUPER_ADMIN_SIDEBAR_WIDTH_EXPANDED : SIDEBAR_WIDTH_EXPANDED;

  useEffect(() => {
    document.documentElement.style.setProperty('--sidebar-w', `${sidebarOpen ? expandedSidebarWidth : SIDEBAR_WIDTH_COLLAPSED}px`);
  }, [sidebarOpen, expandedSidebarWidth]);

  // Mobile layout
  if (isMobile) {
    const mobileContentClass = isSpecialPage && !isChatbotStudio
      ? 'h-full overflow-hidden'
      : 'overflow-auto';

    return (
      <div
        className={`h-[100dvh] overflow-hidden ${user?.role === 'admin' ? 'bg-gray-50' : 'bg-[#FBF8F3]'} dark:bg-dk-inset flex flex-col transition-colors`}
        style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <Header onToggleSidebar={() => setMobileDrawerOpen(true)} />

        <AnimatePresence>
          {mobileDrawerOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={EASE_OUT_EXPO}
              className="fixed inset-0 bg-black/40 backdrop-blur-sm z-30"
              onClick={() => setMobileDrawerOpen(false)}
              aria-hidden="true"
            />
          )}
        </AnimatePresence>
        <Sidebar
          isOpen={mobileDrawerOpen}
          width={280}
          isMobile
          onClose={() => setMobileDrawerOpen(false)}
          onToggle={() => setMobileDrawerOpen(!mobileDrawerOpen)}
        />

        {/* Header ở nhánh mobile nằm TRONG luồng (không fixed như desktop) → không cộng thêm paddingTop, nếu không dư một dải
            trống 44px phía trên mọi trang (đo 11/10/2026: nội dung bắt đầu ở top=88 thay vì 44). */}
        <div className="flex-1 min-h-0 min-w-0 flex flex-col">
          {!isSpecialPage && <PwaInstallBanner />}
          {!isSpecialPage && <CreditWarningBanner />}
          {!isSpecialPage && <TopupExpiringBanner />}
          {!isSpecialPage && <ChannelDisconnectBanner />}
          {!isSpecialPage && <WorkspaceInviteAcceptBanner />}
          {!isSpecialPage && <WorkspaceInviteBanner />}
          <main
            ref={mainContentRef}
            className={`flex-1 min-h-0 min-w-0 relative ${mobileContentClass} ${isSpecialPage ? '' : 'p-4'} ${
              !isSpecialPage && !shouldHideHeader && !location.pathname.startsWith('/admin') ? 'pb-20' : ''
            }`}
          >
            <div className="relative h-full flex flex-col min-h-0">
              <Suspense fallback={<MainContentFallback />}>{children ?? <Outlet />}</Suspense>
            </div>
          </main>
        </div>

        {!isSpecialPage && !shouldHideHeader && !location.pathname.startsWith('/admin') && (
          <MobileBottomNav />
        )}

        <TrialWelcomeModal
          isOpen={Boolean(trial)}
          trial={trial}
          onClose={handleCloseTrialWelcome}
        />

        <PlanExpiryModal
          isOpen={Boolean(planExpiryWarning) || planLockModalOpen}
          billingStatus={billingStatus}
          onClose={handleClosePlanExpiry}
          locked={planLockModalOpen}
          isEmployee={activeContext?.type === 'employee'}
        />

        {!isAiHomePage && !isChatbotStudio && !isLandingStudioV2 && !shouldHideHeader && (
          <AiChatbot isOpen={aiPanelOpen} onToggle={() => setAiPanelOpen(false)} />
        )}

        <AnimatePresence>
          {/* Trên mobile khi MobileBottomNav đang hiển thị, người dùng đã có tab "Trợ lý" 1 chạm ngay thanh đáy — ẩn nút nổi tránh đè nội dung */}
          {!aiPanelOpen && !isAiHomePage && !isChatbotStudio && !isLandingStudioV2 && !shouldHideHeader && (isSpecialPage || location.pathname.startsWith('/admin')) && (
            <motion.button
              type="button"
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              whileTap={{ scale: 0.96 }}
              transition={SPRING_SNAPPY}
              onClick={() => setAiPanelOpen(true)}
              className="fixed bottom-5 right-4 inline-flex items-center gap-1.5 rounded-full bg-[#E85A1B] dark:bg-orange-500 text-white px-3.5 py-2.5 text-xs font-semibold shadow-md z-30 border border-white/10"
            >
              <HiOutlineChatAlt2 className="w-4 h-4 text-white" aria-hidden="true" />
              <span>Trợ lý</span>
            </motion.button>
          )}
        </AnimatePresence>
      </div>
    );
  }

  // Desktop layout — Slim Sidebar (228px / 60px) + Minimal Topbar (52px) cho User Workspace
  const isUserWorkspace = user?.role !== 'admin';
  const showDesktopSidebar = !shouldHideSidebar;
  const effectiveHeaderHeight = isUserWorkspace ? HEADER_HEIGHT : 50;

  return (
    <div className={`h-screen overflow-hidden ${isUserWorkspace ? 'bg-[#FBF8F3]' : 'bg-[#f9fafb]'} dark:bg-dk-inset flex flex-col transition-colors`} style={{ zoom: 1 }}>
      {/* Topbar: Minimal Topbar (52px) cho User, Admin Topbar cho Super Admin */}
      {!shouldHideHeader && (
        <div
          className={`fixed top-0 left-0 right-0 z-40 ${isUserWorkspace ? 'bg-[#FBF8F3]/95 backdrop-blur-md border-[#ECE6DC]' : 'bg-white/90 backdrop-blur-md border-gray-200/80'} dark:bg-dk-bg/95 flex items-center border-b dark:border-dk-border/80 transition-all duration-300`}
          style={{
            height: effectiveHeaderHeight,
            paddingRight: showAiSidePanel && !isMobile ? aiPanelWidth : 0,
          }}
        >
          <Header />
        </div>
      )}

      {/* Slim Sidebar trái cho cả User Workspace và Super Admin trên Desktop */}
      {showDesktopSidebar && (
        <Sidebar
          isOpen={sidebarOpen}
          width={sidebarOpen ? expandedSidebarWidth : SIDEBAR_WIDTH_COLLAPSED}
          onToggle={() => setSidebarOpen(!sidebarOpen)}
          topOffset={shouldHideHeader ? 0 : effectiveHeaderHeight}
        />
      )}

      <div
        className={`flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden${!isPanelResizing ? ' transition-all duration-300' : ''}`}
        style={{
          marginLeft: !showDesktopSidebar
            ? 0
            : (sidebarOpen ? expandedSidebarWidth : SIDEBAR_WIDTH_COLLAPSED),
          marginRight: showAiSidePanel && !isMobile ? aiPanelWidth : 0,
          padding: shouldHideHeader
            ? 0
            : (isAdminEditor
                ? `${effectiveHeaderHeight}px 0 0 0`
                : (isUserWorkspace
                    ? `${effectiveHeaderHeight}px 0 0 0`
                    : (!showDesktopSidebar
                        ? `${effectiveHeaderHeight + 6}px 6px 6px 6px`
                        : `${effectiveHeaderHeight + 6}px 6px 6px ${SIDEBAR_GAP}px`))),
        }}
      >
        {!isBuilderPage && <CreditWarningBanner />}
        {!isBuilderPage && <TopupExpiringBanner />}
        {!isBuilderPage && <ChannelDisconnectBanner />}
        {!isBuilderPage && <WorkspaceInviteAcceptBanner />}
        {!isBuilderPage && <WorkspaceInviteBanner />}

        <main
          ref={mainContentRef}
          className={`flex-1 min-w-0 overflow-auto ${isUserWorkspace ? 'bg-[#FBF8F3]' : 'bg-white'} dark:bg-dk-inset ${
            isFullLayout || isLandingCanvas || isAdminEditor || isFormEditor || isTemplateEditorOpen || isUserWorkspace
              ? 'rounded-none border-0 shadow-none'
              : 'rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_rgba(15,23,42,0.04)] border border-gray-200/70 dark:border-dk-border/80 text-slate-900 dark:text-dk-text'
          } relative ${isSpecialPage ? '' : isUserWorkspace ? 'px-6 sm:px-8 py-6 text-[#2C2825] dark:text-dk-text' : 'p-2 md:p-3'}`}
        >
          <PageTransition routeKey={location.pathname} className={`relative h-full flex flex-col min-h-0 ${isUserWorkspace && !isSpecialPage ? 'max-w-6xl mx-auto w-full' : ''}`}>
            <Suspense fallback={<MainContentFallback />}>{children ?? <Outlet />}</Suspense>
          </PageTransition>
        </main>
      </div>

      {/* AI Side Panel (chỉ mở khi được gọi chủ động) */}
      {!isAiHomePage && !shouldHideHeader && (
        <AiChatbot
          isOpen={aiPanelOpen}
          onToggle={() => setAiPanelOpen(false)}
          panelWidth={aiPanelWidth}
          onWidthChange={setAiPanelWidth}
          onResizeStart={() => setIsPanelResizing(true)}
          onResizeEnd={() => { setIsPanelResizing(false); window.dispatchEvent(new Event('resize')); }}
        />
      )}

      <TrialWelcomeModal
        isOpen={Boolean(trial)}
        trial={trial}
        onClose={handleCloseTrialWelcome}
      />

      <PlanExpiryModal
        isOpen={Boolean(planExpiryWarning) || planLockModalOpen}
        billingStatus={billingStatus}
        onClose={handleClosePlanExpiry}
        locked={planLockModalOpen}
        isEmployee={activeContext?.type === 'employee'}
      />
    </div>
  );
};

export default MainLayout;
