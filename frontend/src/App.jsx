import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import SystemToaster from './components/common/SystemToaster';
import { useAuthStore } from './stores/authStore';
import { useThemeStore, applyThemeToDocument } from './stores/themeStore';
import { Suspense, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { MotionConfig } from 'motion/react';

import { isPrimaryAppHostname } from './utils/isPrimaryAppHost.js';
import { getHostMode, appPath, appUrl, marketingUrl } from './utils/hostMode.js';
import { initNativeBridge, syncNativeStatusBar } from './utils/nativePlatform.js';
import { initMobileOtaUpdater } from './utils/mobileOtaUpdater.js';
import { initMobilePushNotifications } from './utils/mobilePush.js';
import { lazyWithRetry } from './utils/lazyWithRetry.js';
import { useI18n, I18nProvider } from './i18n';
import RouteAnalytics from './components/RouteAnalytics';
import ReferralCapture from './components/ReferralCapture';
import PostAuthGateModals from './features/auth/components/PostAuthGateModals';

// Layouts
import MainLayout from './layouts/MainLayout';
import AuthLayout from './layouts/AuthLayout';
import CheckoutLayout from './layouts/CheckoutLayout';
import { PublicLayoutLite } from './layouts/PublicLayout';
import PolicyLayout from './layouts/PolicyLayout';
import HelpDocsRoute from './layouts/HelpDocsRoute';

// Pages
import Login from './pages/auth/Login';
import Register from './pages/auth/Register';
const AiHomePage = lazyWithRetry(() => import('./pages/AiHomePage'));
const AiAssistantPage = lazyWithRetry(() => import('./pages/AiAssistantPage'));
const Dashboard = lazyWithRetry(() => import('./pages/Dashboard'));
const Campaigns = lazyWithRetry(() => import('./pages/campaigns/Campaigns'));
const CampaignBuilder = lazyWithRetry(() => import('./pages/campaigns/CampaignBuilder'));
const SimpleCampaign = lazyWithRetry(() => import('./pages/campaigns/SimpleCampaign'));
const Customers = lazyWithRetry(() => import('./pages/customers/Customers'));
const CampaignCustomers = lazyWithRetry(() => import('./pages/customers/CampaignCustomers'));
const ChannelSettings = lazyWithRetry(() => import('./pages/settings/ChannelSettings'));
const EmployeeManagement = lazyWithRetry(() => import('./pages/settings/EmployeeManagement'));
const LandingFeaturedCoursesPage = lazyWithRetry(() => import('./pages/settings/LandingFeaturedCoursesPage'));
const LandingTestimonialsPage = lazyWithRetry(() => import('./pages/settings/LandingTestimonialsPage'));
const LandingPagesAdminPage = lazyWithRetry(() => import('./pages/settings/LandingPagesAdminPage'));
const LandingStudioV2Page = lazyWithRetry(() => import('./features/landing-studio-v2/pages/LandingStudioV2Page.jsx'));
const LandingCanvasPage = lazyWithRetry(() => import('./features/landing-canvas/pages/LandingCanvasPage.jsx'));
const BusinessProfilePage = lazyWithRetry(() => import('./pages/settings/BusinessProfilePage'));
const InboxOutboxPage = lazyWithRetry(() => import('./pages/settings/InboxOutboxPage'));
const MediaLibraryPage = lazyWithRetry(() => import('./pages/settings/MediaLibraryPage'));
const ChatbotStudioPage = lazyWithRetry(() => import('./pages/studio/ChatbotStudioPage'));
const ChannelTemplates = lazyWithRetry(() => import('./pages/templates/ChannelTemplates'));
const Courses = lazyWithRetry(() => import('./pages/courses/Courses'));
const Products = lazyWithRetry(() => import('./pages/products/Products'));
const Orders = lazyWithRetry(() => import('./pages/orders/Orders'));
const TopupPage = lazyWithRetry(() => import('./pages/billing/TopupPage'));
const BillingHubPage = lazyWithRetry(() => import('./pages/billing/BillingHubPage'));
const LandingLeadsListPage = lazyWithRetry(() => import('./pages/landing-leads/LandingLeadsListPage'));
const PublicDataPolicyPage = lazyWithRetry(() => import('./pages/public/PublicDataPolicyPage'));
const PublicDPA = lazyWithRetry(() => import('./pages/public/PublicDPA'));
const TermsOfService = lazyWithRetry(() => import('./pages/public/TermsOfService'));
const PricingPolicy = lazyWithRetry(() => import('./pages/public/PricingPolicy'));
const PaymentPolicy = lazyWithRetry(() => import('./pages/public/PaymentPolicy'));
const ComplaintPolicy = lazyWithRetry(() => import('./pages/public/ComplaintPolicy'));
const RefundPolicy = lazyWithRetry(() => import('./pages/public/RefundPolicy'));
const ServiceTerms = lazyWithRetry(() => import('./pages/public/ServiceTerms'));
const ServiceDeliveryPolicy = lazyWithRetry(() => import('./pages/public/ServiceDeliveryPolicy'));
const Support = lazyWithRetry(() => import('./pages/public/Support'));
const RightsAndDuties = lazyWithRetry(() => import('./pages/public/RightsAndDuties'));
import PolicyArchivedVersionPage from './pages/public/PolicyArchivedVersionPage';
const TrialDemoPage = lazyWithRetry(() => import('./pages/public/TrialDemoPage'));
const HeroPage = lazyWithRetry(() => import('./pages/public/HeroPage'));
const PricingPage = lazyWithRetry(() => import('./pages/public/PricingPage'));
const ContactPage = lazyWithRetry(() => import('./pages/public/ContactPage'));
const HelpIndexPage = lazyWithRetry(() => import('./pages/docs/HelpIndexPage'));
const HelpArticlePage = lazyWithRetry(() => import('./pages/docs/HelpArticlePage'));
const NewsIndexPage = lazyWithRetry(() => import('./pages/public/NewsIndexPage'));
const NewsArticlePage = lazyWithRetry(() => import('./pages/public/NewsArticlePage'));
import LandingHtmlModeGate from './features/landing-customizer/components/LandingHtmlModeGate.jsx';
const LpRendererPage = lazyWithRetry(() => import('./pages/public/LpRendererPage'));
const LpRendererByHost = lazyWithRetry(() => import('./pages/public/LpRendererByHost.jsx'));
// @deprecated Lớp tương thích cho landing page CŨ còn <iframe src="/embed/lead-form?...">
// (khôi phục từ 50c05cd2 sau khi 3c514bc8 xoá — trang mới dùng founderai-capture.js). Gỡ
// sau khi các trang cũ được lưu lại.
const EmbedLeadFormPage = lazyWithRetry(() => import('./pages/public/EmbedLeadFormPage'));
const PublicChatbotPage = lazyWithRetry(() => import('./pages/public/PublicChatbotPage'));
const PublicFormPage = lazyWithRetry(() => import('./features/forms/pages/PublicFormPage'));
const FormSubmissionStatusPage = lazyWithRetry(() => import('./features/forms/pages/FormSubmissionStatusPage'));
const FormsListPage = lazyWithRetry(() => import('./features/forms/pages/FormsListPage'));
const FormEditorPage = lazyWithRetry(() => import('./features/forms/pages/FormEditorPage'));
const FormSubmissionsPage = lazyWithRetry(() => import('./features/forms/pages/FormSubmissionsPage'));
const LearningPage = lazyWithRetry(() => import('./pages/learning/LearningPage'));
const CheckoutPage = lazyWithRetry(() => import('./pages/checkout/CheckoutPage'));
const PaymentSuccessPage = lazyWithRetry(() => import('./pages/checkout/PaymentSuccess'));
const InvoicePage = lazyWithRetry(() => import('./pages/invoices/InvoicePage'));
const AdminDashboard = lazyWithRetry(() => import('./pages/admin/AdminDashboard'));
const AdminTrafficPage = lazyWithRetry(() => import('./pages/admin/AdminTrafficPage'));
const AdminMembersPage = lazyWithRetry(() => import('./pages/admin/AdminMembersPage'));
const AdminPlansPage = lazyWithRetry(() => import('./pages/admin/AdminPlansPage'));
const AdminOrdersPage = lazyWithRetry(() => import('./pages/admin/AdminOrdersPage'));
const AdminFormsPage = lazyWithRetry(() => import('./pages/admin/AdminFormsPage'));
const AdminEinvoicesPage = lazyWithRetry(() => import('./pages/admin/AdminEinvoicesPage'));
const AdminVouchersPage = lazyWithRetry(() => import('./pages/admin/AdminVouchersPage'));
const AdminSystemPage = lazyWithRetry(() => import('./pages/admin/AdminSystemPage'));
const AdminDeliveryMonitorPage = lazyWithRetry(() => import('./pages/admin/AdminDeliveryMonitorPage'));
const AdminAiUsagePage = lazyWithRetry(() => import('./pages/admin/AdminAiUsagePage'));
const AdminAiModelsPage = lazyWithRetry(() => import('./pages/admin/AdminAiModelsPage'));
const AdminHelpArticlesPage = lazyWithRetry(() => import('./pages/admin/AdminHelpArticlesPage'));
const AdminHelpArticleEditPage = lazyWithRetry(() => import('./pages/admin/AdminHelpArticleEditPage'));
const AdminNewsPage = lazyWithRetry(() => import('./pages/admin/AdminNewsPage'));
const AdminNewsEditPage = lazyWithRetry(() => import('./pages/admin/AdminNewsEditPage'));
const AdminHelpUnansweredPage = lazyWithRetry(() => import('./pages/admin/AdminHelpUnansweredPage'));
const AdminMenuCategoriesPage = lazyWithRetry(() => import('./pages/admin/AdminMenuCategoriesPage'));
const AdminWelcomeEmailPage = lazyWithRetry(() => import('./pages/admin/AdminWelcomeEmailPage'));
const AdminAlertsPage = lazyWithRetry(() => import('./pages/admin/AdminAlertsPage'));
const AdminFunnelPage = lazyWithRetry(() => import('./pages/admin/AdminFunnelPage'));
const AdminSystemHealthPage = lazyWithRetry(() => import('./pages/admin/AdminSystemHealthPage'));
const AdminCronStatusPanel = lazyWithRetry(() => import('./pages/admin/AdminCronStatusPanel'));
const AdminAiOpsPage = lazyWithRetry(() => import('./pages/admin/AdminAiOpsPage'));
const DiagnosticPage = lazyWithRetry(() => import('./pages/admin/DiagnosticPage'));
const NotificationCenter = lazyWithRetry(() => import('./pages/admin/NotificationCenter'));
const AdminAuditLogsPage = lazyWithRetry(() => import('./pages/admin/AdminAuditLogsPage'));
const LandingPageCustomizer = lazyWithRetry(() => import('./pages/superadmin/LandingPageCustomizer'));
const AuditLogsPage = lazyWithRetry(() => import('./pages/settings/AuditLogsPage'));
const UserDeliveryMonitorPage = lazyWithRetry(() => import('./pages/campaigns/UserDeliveryMonitorPage'));
const NotificationsPage = lazyWithRetry(() => import('./pages/notifications/NotificationsPage'));
const NotificationPreferencesPage = lazyWithRetry(() => import('./pages/settings/NotificationPreferencesPage'));
const SupportTicketsPage = lazyWithRetry(() => import('./pages/support/SupportTicketsPage'));
const SupportTicketDetailPage = lazyWithRetry(() => import('./pages/support/SupportTicketDetailPage'));
const AdminSupportTicketsPage = lazyWithRetry(() => import('./pages/admin/AdminSupportTicketsPage'));
const AdminSupportTicketDetailPage = lazyWithRetry(() => import('./pages/admin/AdminSupportTicketDetailPage'));
import UnauthorizedScreen from './pages/auth/UnauthorizedScreen';
import LoadingScreen from './components/LoadingScreen';
import ProtectedRoute from './components/routes/ProtectedRoute';
import AdminRoute from './components/routes/AdminRoute';
import PermissionRoute from './components/routes/PermissionRoute';
const ActivatePage = lazyWithRetry(() => import('./pages/auth/ActivatePage'));
const ForgotPasswordPage = lazyWithRetry(() => import('./pages/auth/ForgotPasswordPage'));
const ResetPasswordPage = lazyWithRetry(() => import('./pages/auth/ResetPasswordPage'));
const Marketplace = lazyWithRetry(() => import('./pages/marketplace/Marketplace'));
import { MarketplaceModalProvider } from './contexts/MarketplaceModalProvider';
import { useMarketplaceModal } from './contexts/useMarketplaceModal';
import MarketplaceModal from './components/marketplace/MarketplaceModal';
import UpgradePlanModal from './components/billing/UpgradePlanModal';
const MarketplaceListingRedirect = lazyWithRetry(() => import('./pages/marketplace/MarketplaceListingRedirect'));
const MarketplaceCreateRedirect = lazyWithRetry(() => import('./pages/marketplace/MarketplaceCreateRedirect'));
const AdminMarketplace = lazyWithRetry(() => import('./pages/marketplace/AdminMarketplace'));
const MarketplaceAnalytics = lazyWithRetry(() => import('./pages/marketplace/MarketplaceAnalytics'));
const ListingSettings = lazyWithRetry(() => import('./pages/marketplace/ListingSettings'));
const SellerDashboard = lazyWithRetry(() => import('./pages/marketplace/SellerDashboard'));
const AffiliatePage = lazyWithRetry(() => import('./pages/affiliate/AffiliatePage'));
const AdminAffiliatePage = lazyWithRetry(() => import('./pages/admin/AdminAffiliatePage'));
import { getPostAuthPath } from './utils/authRedirect';

// Chỉ self context (user_admin) được vào — employee context thấy màn hình unauthorized
const OwnerRoute = ({ children }) => {
  const { activeContext } = useAuthStore();
  if (activeContext?.type === 'employee') return <UnauthorizedScreen />;
  return children;
};

// Gác route bằng cờ tính năng (Feature flag)
const FeatureFlagRoute = ({ flag, children }) => {
  if (import.meta.env[flag] !== 'true') return <UnauthorizedScreen />;
  return children;
};

// Redirect nếu đã đăng nhập: ưu tiên ?redirect=<path nội bộ hợp lệ> (vd /pricing), ngược lại theo role/gói
const PublicRoute = ({ children }) => {
  const { isAuthenticated, isLoading, user, activeContext } = useAuthStore();
  const { search } = useLocation();

  useEffect(() => {
    if (isLoading) {
      const timeout = setTimeout(() => {
        useAuthStore.setState({ isLoading: false, isAuthenticated: false });
      }, 5000);
      return () => clearTimeout(timeout);
    }
  }, [isLoading]);

  if (isLoading) return <LoadingScreen />;
  if (isAuthenticated) {
    const redirect = new URLSearchParams(search).get('redirect');
    if (redirect && redirect.startsWith('/') && !redirect.startsWith('//')) {
      return <Navigate to={appPath(redirect)} replace />;
    }
    return <Navigate to={getPostAuthPath(user, activeContext)} replace />;
  }

  return children;
};

// Trang bảng giá chạy trực tiếp trên App domain (app.founderai.biz / app.localhost) để giữ nguyên
// phiên đăng nhập & không bị đẩy sang domain marketing làm mất token khi nâng cấp gói.
const AppPricingRoute = () => {
  const { isAuthenticated, isLoading } = useAuthStore();
  const hasStoredToken = (() => {
    try {
      return Boolean(localStorage.getItem('accessToken') || sessionStorage.getItem('accessToken'));
    } catch {
      return false;
    }
  })();

  if (isAuthenticated || (isLoading && hasStoredToken)) {
    return (
      <MainLayout>
        <PricingPage inApp />
      </MainLayout>
    );
  }

  return (
    <PublicLayoutLite>
      <LandingHtmlModeGate page="pricing" title="Bảng giá — Founder AI">
        <PricingPage />
      </LandingHtmlModeGate>
    </PublicLayoutLite>
  );
};

// Link cũ `/app/campaigns/:id/simple` (tab "Từng bước" đã bỏ) → trang chi tiết.
const CampaignSimpleRedirect = () => {
  const { id } = useParams();
  return <Navigate to={appPath(`/campaigns/${id}`)} replace />;
};

// Khi chạy trên `app.founderai.biz`, tự chuyển hướng link cũ `/app` hoặc `/app/*` → `/*` để không bao giờ chết 404.
const StripAppPrefixRedirect = () => {
  const { pathname, search, hash } = useLocation();
  const stripped = pathname === '/app'
    ? '/'
    : pathname.startsWith('/app/')
      ? pathname.slice(4)
      : pathname;
  return <Navigate to={`${stripped || '/'}${search}${hash}`} replace />;
};

// Khi chạy trên domain marketing (`founderai.biz` / `localhost`), chuyển thẳng mọi route Auth / App / Admin sang App domain (`app.founderai.biz` / `app.localhost`).
const ExternalAppRedirect = () => {
  const { pathname, search, hash } = useLocation();
  useEffect(() => {
    const target = `${appUrl(pathname)}${search}${hash}`;
    if (typeof window !== 'undefined' && /^https?:\/\//i.test(target)) {
      window.location.replace(target);
    }
  }, [pathname, search, hash]);
  return <LoadingScreen />;
};

function MarketingToReportsRedirect() {
  const { search } = useLocation();
  return <Navigate to={appPath(`/reports${search || ''}`)} replace />;
}

// Khi chạy trên App domain (`app.founderai.biz` / `app.localhost`), chuyển thẳng mọi route Marketing (/pricing, /tin-tuc, /contact...) sang Marketing domain.
const ExternalMarketingRedirect = () => {
  const { pathname, search, hash } = useLocation();
  useEffect(() => {
    const target = `${marketingUrl(pathname)}${search}${hash}`;
    if (typeof window !== 'undefined' && /^https?:\/\//i.test(target)) {
      window.location.replace(target);
    }
  }, [pathname, search, hash]);
  return <LoadingScreen />;
};

// Modal phải nằm trong <Router> để MarketplaceContent (dùng useNavigate) hoạt động.
const MarketplaceModalRoot = () => {
  const {
    open,
    selectedListingId,
    selectedMyListingId,
    activeTab,
    hideMarketplace,
    onSelectListing,
    onSelectMyListing,
    onTabChange,
    showCreateForm,
    onCreateSuccess,
    showCreateListingForm,
  } = useMarketplaceModal();
  return (
    <MarketplaceModal
      open={open}
      onClose={hideMarketplace}
      // Tab "Khám phá" - chi tiết public
      selectedListingId={selectedListingId}
      onSelectListing={onSelectListing}
      // Tab "Của tôi" - settings template
      selectedMyListingId={selectedMyListingId}
      onSelectMyListing={onSelectMyListing}
      activeTab={activeTab}
      onTabChange={onTabChange}
      showCreateForm={showCreateForm}
      onCreateSuccess={onCreateSuccess}
      onShowCreateForm={showCreateListingForm}
    />
  );
};

function ThemeScopeHandler() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const theme = useThemeStore((s) => s.theme);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  useEffect(() => {
    applyThemeToDocument(theme, pathname);
    syncNativeStatusBar(theme === 'dark');
  }, [theme, pathname]);
  useEffect(() => {
    let cleanupBridge = () => {};
    let cleanupOta = () => {};
    initNativeBridge({ isDark: theme === 'dark' }).then((fn) => {
      cleanupBridge = fn;
    });
    initMobileOtaUpdater().then((fn) => {
      cleanupOta = fn;
    });
    return () => {
      cleanupBridge();
      cleanupOta();
    };
    // Khởi tạo native bridge & self-hosted OTA updater 1 lần duy nhất lúc mở app
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!isAuthenticated) return undefined;
    let cleanupPush = () => {};
    initMobilePushNotifications({
      onNavigate: (targetPath) => navigate(targetPath),
    }).then((fn) => {
      cleanupPush = fn;
    });
    return () => cleanupPush();
  }, [isAuthenticated, navigate]);
  return null;
}

function AppContent() {
  const { t } = useI18n();
  const toaster = <SystemToaster />;

  const hostMode = typeof window !== 'undefined' ? getHostMode(window.location.hostname) : 'marketing';
  const isKnownPlatformHost =
    hostMode === 'app' || hostMode === 'marketing'
    || (typeof window !== 'undefined' && isPrimaryAppHostname(window.location.hostname));

  if (typeof window !== 'undefined' && !isKnownPlatformHost) {
    return (
      <>
        {toaster}
        <Suspense fallback={<LoadingScreen />}>
          <LpRendererByHost />
        </Suspense>
        {createPortal(<div id="modal-root"></div>, document.body)}
      </>
    );
  }

  const isAppHost = hostMode === 'app';
  const isMarketingOnly = !isAppHost;

  const userWorkspaceChildRoutes = (
    <>
      <Route index element={<AiHomePage />} />
      <Route path="assistant" element={<AiAssistantPage />} />
      <Route path="reports" element={<PermissionRoute permission="reports_view"><Dashboard /></PermissionRoute>} />
      <Route path="marketing" element={<MarketingToReportsRedirect />} />

      {/* Campaigns */}
      <Route path="campaigns" element={<PermissionRoute permission="campaigns_view"><Campaigns /></PermissionRoute>} />
      <Route path="campaigns/simple" element={<PermissionRoute permission="campaigns_create"><SimpleCampaign /></PermissionRoute>} />
      <Route path="campaigns/:id" element={<PermissionRoute permission="campaigns_view"><CampaignBuilder /></PermissionRoute>} />
      <Route path="campaigns/:id/simple" element={<CampaignSimpleRedirect />} />
      <Route path="campaigns/:id/builder" element={<PermissionRoute permission="campaigns_create"><CampaignBuilder /></PermissionRoute>} />
      <Route path="campaigns/new" element={<PermissionRoute permission="campaigns_create"><CampaignBuilder /></PermissionRoute>} />
      <Route path="campaign-run" element={<Navigate to={appPath('/campaigns?tab=schedules')} replace />} />
      <Route path="quick-send" element={<Navigate to={appPath('/campaigns/simple')} replace />} />
      <Route path="delivery-monitor" element={<PermissionRoute permission="campaigns_view"><UserDeliveryMonitorPage /></PermissionRoute>} />

      {/* Customers */}
      <Route path="customers" element={<PermissionRoute permission="customers"><Customers /></PermissionRoute>} />
      <Route path="customers/:campaignId" element={<PermissionRoute permission="customers"><CampaignCustomers /></PermissionRoute>} />
      <Route path="customers/:campaignId/:customerId" element={<PermissionRoute permission="customers"><CampaignCustomers /></PermissionRoute>} />

      {/* Thông báo & Góp ý hỗ trợ */}
      <Route path="notifications" element={<NotificationsPage />} />
      <Route path="settings/notifications" element={<NotificationPreferencesPage />} />
      <Route path="support" element={<SupportTicketsPage />} />
      <Route path="support/:id" element={<SupportTicketDetailPage />} />

      {/* Settings */}
      <Route path="settings/channels" element={<PermissionRoute permission={['email_settings', 'zalo_settings', 'chatbot_channels_manage']}><ChannelSettings /></PermissionRoute>} />
      <Route path="settings/employees" element={<OwnerRoute><EmployeeManagement /></OwnerRoute>} />
      <Route path="settings/audit-logs" element={<OwnerRoute><AuditLogsPage /></OwnerRoute>} />
      <Route path="settings/landing-featured-courses" element={<FeatureFlagRoute flag="VITE_FEATURE_LANDING_CMS"><OwnerRoute><LandingFeaturedCoursesPage /></OwnerRoute></FeatureFlagRoute>} />
      <Route path="settings/landing-testimonials" element={<FeatureFlagRoute flag="VITE_FEATURE_LANDING_CMS"><OwnerRoute><LandingTestimonialsPage /></OwnerRoute></FeatureFlagRoute>} />
      {/* Landing Page / Website V2 (Sạch mới 100%, không còn giao diện cũ) */}
      <Route path="landing" element={<PermissionRoute permission="landing_pages"><LandingPagesAdminPage /></PermissionRoute>} />
      <Route path="landing/new" element={<PermissionRoute permission="landing_pages"><LandingStudioV2Page /></PermissionRoute>} />
      <Route path="landing/:id" element={<PermissionRoute permission="landing_pages"><LandingStudioV2Page /></PermissionRoute>} />
      <Route path="landing/:id/edit" element={<PermissionRoute permission="landing_pages"><LandingStudioV2Page /></PermissionRoute>} />
      <Route path="settings/landing-pages" element={<Navigate to={appPath('/landing')} replace />} />
      <Route path="settings/landing-pages/new" element={<Navigate to={appPath('/landing/new')} replace />} />
      <Route path="settings/landing-pages/:id/edit" element={<PermissionRoute permission="landing_pages"><LandingCanvasPage /></PermissionRoute>} />
      <Route path="settings/ai-profile" element={<OwnerRoute><BusinessProfilePage /></OwnerRoute>} />
      <Route path="chatbot-studio" element={<PermissionRoute permission="chatbots_manage"><ChatbotStudioPage /></PermissionRoute>} />
      <Route path="settings/inbox" element={<PermissionRoute permission="inbox_view"><InboxOutboxPage /></PermissionRoute>} />
      <Route path="settings/media-library" element={<PermissionRoute permission="media_library_view"><MediaLibraryPage /></PermissionRoute>} />
      <Route path="orders" element={<OwnerRoute><Orders /></OwnerRoute>} />
      <Route path="billing" element={<OwnerRoute><BillingHubPage /></OwnerRoute>} />
      <Route path="topup" element={<OwnerRoute><TopupPage /></OwnerRoute>} />
      <Route path="affiliate" element={<OwnerRoute><AffiliatePage /></OwnerRoute>} />
      <Route path="settings/templates" element={<PermissionRoute permission={['email_templates', 'zalo_templates']}><ChannelTemplates /></PermissionRoute>} />

      {/* Redirect các route cũ */}
      <Route path="settings/email" element={<Navigate to={appPath('/settings/channels')} replace />} />
      <Route path="settings/zalo" element={<Navigate to={appPath('/settings/channels')} replace />} />
      <Route path="settings/email-templates" element={<Navigate to={appPath('/settings/templates')} replace />} />
      <Route path="settings/zalo-templates" element={<Navigate to={appPath('/settings/templates')} replace />} />
      <Route path="settings/knowledge-base" element={<Navigate to={appPath('/chatbot-studio')} replace />} />
      <Route path="settings/sub-assistants" element={<Navigate to={appPath('/chatbot-studio')} replace />} />
      <Route path="settings/chatbot-widget" element={<Navigate to={appPath('/chatbot-studio')} replace />} />
      <Route path="settings/chatbot-channels" element={<Navigate to={appPath('/chatbot-studio')} replace />} />

      {/* Courses / Products / Leads / Forms / Marketplace */}
      <Route path="courses" element={<FeatureFlagRoute flag="VITE_FEATURE_COURSES"><PermissionRoute permission="courses"><Courses /></PermissionRoute></FeatureFlagRoute>} />
      <Route path="products" element={<PermissionRoute permission="courses"><Products /></PermissionRoute>} />
      <Route path="landing-leads" element={<PermissionRoute permission={['leads', 'forms']}><LandingLeadsListPage /></PermissionRoute>} />
      <Route path="forms" element={<PermissionRoute permission="forms"><FormsListPage /></PermissionRoute>} />
      <Route path="forms/new" element={<PermissionRoute permission="forms"><FormEditorPage /></PermissionRoute>} />
      <Route path="forms/:id/edit" element={<PermissionRoute permission="forms"><FormEditorPage /></PermissionRoute>} />
      <Route path="forms/:id/submissions" element={<PermissionRoute permission="forms"><FormSubmissionsPage /></PermissionRoute>} />
      <Route path="marketplace" element={<Marketplace />} />
      <Route path="marketplace/my" element={<Marketplace />} />
      <Route path="marketplace/my-purchases" element={<Marketplace />} />
      <Route path="marketplace/my-favorites" element={<Marketplace />} />
      <Route path="marketplace/create" element={<MarketplaceCreateRedirect />} />
      <Route path="marketplace/:id" element={<MarketplaceListingRedirect />} />
      <Route path="marketplace/listing/:id/settings" element={<ListingSettings />} />
      <Route path="marketplace/seller-dashboard" element={<SellerDashboard />} />
      <Route path="admin/marketplace" element={<AdminMarketplace />} />
      <Route path="admin/marketplace/analytics" element={<MarketplaceAnalytics />} />
    </>
  );

  return (
    <>
      <MarketplaceModalProvider>
        <Router>
          <ThemeScopeHandler />
          <RouteAnalytics />
          <ReferralCapture />
          <PostAuthGateModals />
          {toaster}
          {/* Một Suspense bọc toàn bộ route lazy; trong khung app MainLayout có Suspense riêng ở chỗ
              <Outlet /> để đổi trang không nháy mất sidebar/header. */}
          <Suspense fallback={<LoadingScreen />}>
          <Routes>
          {/* Auth Routes — trên domain marketing tự chuyển sang app.founderai.biz */}
          <Route path="/login" element={
            isMarketingOnly ? <ExternalAppRedirect /> : (
              <PublicRoute>
                <AuthLayout>
                  <Login />
                </AuthLayout>
              </PublicRoute>
            )
          } />
          <Route path="/register" element={
            isMarketingOnly ? <ExternalAppRedirect /> : (
              <PublicRoute>
                <AuthLayout>
                  <Register />
                </AuthLayout>
              </PublicRoute>
            )
          } />

          {/* Trang chủ — trên app.founderai.biz là Không gian người dùng (bỏ /app), trên founderai.biz là Landing Hero */}
          {!isAppHost && (
            <Route
              path="/"
              element={(
                <LandingHtmlModeGate page="hero" title="Founder AI">
                  <HeroPage />
                </LandingHtmlModeGate>
              )}
            />
          )}

          {/* Trial Demo Page — chỉ mở ở Marketing domain */}
          <Route path="/trial-demo" element={isAppHost ? <ExternalMarketingRedirect /> : <TrialDemoPage />} />

          {/* Public pages — trên App domain giữ /pricing nội bộ để nâng cấp không mất phiên đăng nhập */}
          {isAppHost ? (
            <>
              <Route path="/pricing" element={<AppPricingRoute />} />
              <Route path="/contact" element={<ExternalMarketingRedirect />} />
              <Route path="/tin-tuc" element={<ExternalMarketingRedirect />} />
              <Route path="/tin-tuc/*" element={<ExternalMarketingRedirect />} />
            </>
          ) : (
            <Route element={<PublicLayoutLite />}>
              <Route
                path="/pricing"
                element={(
                  <LandingHtmlModeGate page="pricing" title={t('app.pageTitle.pricing')}>
                    <PricingPage />
                  </LandingHtmlModeGate>
                )}
              />
              <Route
                path="/contact"
                element={(
                  <LandingHtmlModeGate page="contact" title={t('app.pageTitle.contact')}>
                    <ContactPage />
                  </LandingHtmlModeGate>
                )}
              />
              <Route path="/tin-tuc" element={<NewsIndexPage />} />
              <Route path="/tin-tuc/:slug" element={<NewsArticlePage />} />
            </Route>
          )}

          {/* Trung tâm hướng dẫn — đã đăng nhập thì chạy trong khung app (giữ menu chính),
              chưa đăng nhập thì layout công khai như cũ. Xem HelpDocsRoute.jsx. */}
          <Route path="/huong-dan" element={<HelpDocsRoute />}>
            <Route index element={<HelpIndexPage />} />
            <Route path=":slug" element={<HelpArticlePage />} />
          </Route>

          {/* Thanh toán — video background, không có navbar/footer */}
          <Route path="/checkout" element={<CheckoutLayout><CheckoutPage /></CheckoutLayout>} />
          <Route path="/payment-success" element={<CheckoutLayout><PaymentSuccessPage /></CheckoutLayout>} />
          <Route
            path="/invoices/:orderCode"
            element={(
              <ProtectedRoute>
                <CheckoutLayout><InvoicePage /></CheckoutLayout>
              </ProtectedRoute>
            )}
          />

          {/* Policy Routes — khoá cứng ở Marketing domain */}
          {isAppHost ? (
            <>
              <Route path="/privacy-policy" element={<ExternalMarketingRedirect />} />
              <Route path="/privacy-policy/" element={<ExternalMarketingRedirect />} />
              <Route path="/public-dpa" element={<ExternalMarketingRedirect />} />
              <Route path="/public-dpa/" element={<ExternalMarketingRedirect />} />
              <Route path="/terms" element={<ExternalMarketingRedirect />} />
              <Route path="/terms/" element={<ExternalMarketingRedirect />} />
              <Route path="/pricing-policy" element={<ExternalMarketingRedirect />} />
              <Route path="/pricing-policy/" element={<ExternalMarketingRedirect />} />
              <Route path="/payment-policy" element={<ExternalMarketingRedirect />} />
              <Route path="/payment-policy/" element={<ExternalMarketingRedirect />} />
              <Route path="/complaint-policy" element={<ExternalMarketingRedirect />} />
              <Route path="/complaint-policy/" element={<ExternalMarketingRedirect />} />
              <Route path="/refund-policy" element={<ExternalMarketingRedirect />} />
              <Route path="/refund-policy/" element={<ExternalMarketingRedirect />} />
              <Route path="/service-terms" element={<ExternalMarketingRedirect />} />
              <Route path="/service-terms/" element={<ExternalMarketingRedirect />} />
              <Route path="/service-delivery-policy" element={<ExternalMarketingRedirect />} />
              <Route path="/service-delivery-policy/" element={<ExternalMarketingRedirect />} />
              <Route path="/rights-and-duties" element={<ExternalMarketingRedirect />} />
              <Route path="/rights-and-duties/" element={<ExternalMarketingRedirect />} />
              <Route path="/policy-versions/:slug/:date" element={<ExternalMarketingRedirect />} />
            </>
          ) : (
            <Route element={<PolicyLayout />}>
              <Route path="/privacy-policy" element={<PublicDataPolicyPage />} />
              <Route path="/privacy-policy/" element={<PublicDataPolicyPage />} />
              <Route path="/public-dpa" element={<PublicDPA />} />
              <Route path="/public-dpa/" element={<PublicDPA />} />
              <Route path="/terms" element={<TermsOfService />} />
              <Route path="/terms/" element={<TermsOfService />} />
              <Route path="/pricing-policy" element={<PricingPolicy />} />
              <Route path="/pricing-policy/" element={<PricingPolicy />} />
              <Route path="/payment-policy" element={<PaymentPolicy />} />
              <Route path="/payment-policy/" element={<PaymentPolicy />} />
              <Route path="/complaint-policy" element={<ComplaintPolicy />} />
              <Route path="/complaint-policy/" element={<ComplaintPolicy />} />
              <Route path="/refund-policy" element={<RefundPolicy />} />
              <Route path="/refund-policy/" element={<RefundPolicy />} />
              <Route path="/service-terms" element={<ServiceTerms />} />
              <Route path="/service-terms/" element={<ServiceTerms />} />
              <Route path="/service-delivery-policy" element={<ServiceDeliveryPolicy />} />
              <Route path="/service-delivery-policy/" element={<ServiceDeliveryPolicy />} />
              <Route path="/rights-and-duties" element={<RightsAndDuties />} />
              <Route path="/rights-and-duties/" element={<RightsAndDuties />} />
              <Route path="/support" element={<Support />} />
              <Route path="/support/" element={<Support />} />
              <Route path="/policy-versions/:slug/:date" element={<PolicyArchivedVersionPage />} />
            </Route>
          )}

          {/* Kích hoạt tài khoản & Quên mật khẩu */}
          <Route path="/activate" element={isMarketingOnly ? <ExternalAppRedirect /> : <AuthLayout><ActivatePage /></AuthLayout>} />
          <Route path="/forgot-password" element={
            isMarketingOnly ? <ExternalAppRedirect /> : (
              <PublicRoute>
                <AuthLayout><ForgotPasswordPage /></AuthLayout>
              </PublicRoute>
            )
          } />
          <Route path="/reset-password" element={isMarketingOnly ? <ExternalAppRedirect /> : <AuthLayout><ResetPasswordPage /></AuthLayout>} />

          {/* Điều hướng các URL cũ hoặc sai chính tả */}
          <Route path="/l" element={<Navigate to="/" replace />} />
          <Route path="/private-policy" element={<Navigate to="/privacy-policy" replace />} />

          {/* Các route hỗ trợ khác */}
          <Route path="/lp/:slug" element={<LpRendererPage />} />
          {/* @deprecated compat cho trang cũ còn iframe /embed/lead-form — gỡ sau khi trang cũ được lưu lại */}
          <Route path="/embed/lead-form" element={<EmbedLeadFormPage />} />
          <Route path="/chat/:chatbotId" element={<PublicChatbotPage />} />
          <Route path="/f/:publicKey" element={<PublicFormPage />} />
          <Route path="/f/:publicKey/s/:accessToken" element={<FormSubmissionStatusPage />} />
          <Route path="/learning" element={<LearningPage />} />

          {/* Protected Routes — KHOÁ CỨNG tách domain, BỎ HOÀN TOÀN /app:
              - Trên App domain (`app.founderai.biz` / `app.localhost`): mount thẳng ở `/` (link cũ `/app/*` tự cắt `/app`)
              - Trên Marketing domain (`founderai.biz` / `localhost`): mọi route App / Admin tự chuyển sang App domain */}
          {isMarketingOnly ? (
            <>
              <Route path="/app" element={<ExternalAppRedirect />} />
              <Route path="/app/*" element={<ExternalAppRedirect />} />
              <Route path="/admin" element={<ExternalAppRedirect />} />
              <Route path="/admin/*" element={<ExternalAppRedirect />} />
              <Route path="/assistant" element={<ExternalAppRedirect />} />
              <Route path="/reports" element={<ExternalAppRedirect />} />
              <Route path="/campaigns" element={<ExternalAppRedirect />} />
              <Route path="/campaigns/*" element={<ExternalAppRedirect />} />
              <Route path="/campaign-run" element={<ExternalAppRedirect />} />
              <Route path="/quick-send" element={<ExternalAppRedirect />} />
              <Route path="/delivery-monitor" element={<ExternalAppRedirect />} />
              <Route path="/customers" element={<ExternalAppRedirect />} />
              <Route path="/customers/*" element={<ExternalAppRedirect />} />
              <Route path="/notifications" element={<ExternalAppRedirect />} />
              <Route path="/settings/*" element={<ExternalAppRedirect />} />
              <Route path="/chatbot-studio" element={<ExternalAppRedirect />} />
              <Route path="/orders" element={<ExternalAppRedirect />} />
              <Route path="/billing" element={<ExternalAppRedirect />} />
              <Route path="/topup" element={<ExternalAppRedirect />} />
              <Route path="/affiliate" element={<ExternalAppRedirect />} />
              <Route path="/courses" element={<ExternalAppRedirect />} />
              <Route path="/products" element={<ExternalAppRedirect />} />
              <Route path="/landing-leads" element={<ExternalAppRedirect />} />
              <Route path="/forms" element={<ExternalAppRedirect />} />
              <Route path="/forms/*" element={<ExternalAppRedirect />} />
              <Route path="/marketplace" element={<ExternalAppRedirect />} />
              <Route path="/marketplace/*" element={<ExternalAppRedirect />} />
            </>
          ) : (
            <>
              <Route path="/app" element={<StripAppPrefixRedirect />} />
              <Route path="/app/*" element={<StripAppPrefixRedirect />} />
              <Route path="/" element={<ProtectedRoute><MainLayout /></ProtectedRoute>}>
                {userWorkspaceChildRoutes}
              </Route>
            </>
          )}

          {/* Admin Routes - chỉ super_admin */}
          {!isMarketingOnly && (
          <Route path="/admin" element={
            <AdminRoute>
              <MainLayout />
            </AdminRoute>
          }>
            <Route index element={<AdminDashboard />} />
            <Route path="traffic" element={<AdminTrafficPage />} />
            <Route path="members" element={<AdminMembersPage />} />
            <Route path="plans" element={<AdminPlansPage />} />
            <Route path="vouchers" element={<AdminVouchersPage />} />
            <Route path="orders" element={<AdminOrdersPage />} />
            <Route path="forms" element={<AdminFormsPage />} />
            <Route path="einvoices" element={<AdminEinvoicesPage />} />
            <Route path="affiliate" element={<AdminAffiliatePage />} />
            <Route path="alerts" element={<AdminAlertsPage />} />
            <Route path="funnel" element={<AdminFunnelPage />} />
            <Route path="health" element={<AdminSystemHealthPage />}>
              <Route path="system" element={<AdminSystemPage />} />
              <Route path="delivery" element={<AdminDeliveryMonitorPage />} />
              <Route path="diagnostic" element={<DiagnosticPage />} />
              <Route path="cron" element={<AdminCronStatusPanel />} />
            </Route>
            <Route path="ai-ops" element={<AdminAiOpsPage />}>
              <Route path="usage" element={<AdminAiUsagePage />} />
              <Route path="models" element={<AdminAiModelsPage />} />
              <Route path="unanswered" element={<AdminHelpUnansweredPage />} />
            </Route>
            <Route path="system" element={<Navigate to="/admin/health/system" replace />} />
            <Route path="delivery-monitor" element={<Navigate to="/admin/health/delivery" replace />} />
            <Route path="diagnostic" element={<Navigate to="/admin/health/diagnostic" replace />} />
            <Route path="ai-usage" element={<Navigate to="/admin/ai-ops/usage" replace />} />
            <Route path="help-unanswered" element={<Navigate to="/admin/ai-ops/unanswered" replace />} />
            <Route path="ai-models" element={<Navigate to="/admin/ai-ops/models" replace />} />
            <Route path="help-articles" element={<AdminHelpArticlesPage />} />
            <Route path="help-articles/:id" element={<AdminHelpArticleEditPage />} />
            <Route path="news" element={<AdminNewsPage />} />
            <Route path="news/:id" element={<AdminNewsEditPage />} />
            <Route path="menu-categories" element={<AdminMenuCategoriesPage />} />
            <Route path="welcome-email" element={<AdminWelcomeEmailPage />} />
            <Route path="audit-logs" element={<AdminAuditLogsPage />} />
            <Route path="notification-center" element={<NotificationCenter />} />
            {/* Chuông thông báo của super admin: ProtectedRoute đá admin khỏi /app/*, nên cặp trang này có bản /admin riêng */}
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="settings/notifications" element={<NotificationPreferencesPage />} />
            {/* Ticket góp ý của super admin (link trong chuông: /admin/tickets/<id>) */}
            <Route path="tickets" element={<AdminSupportTicketsPage />} />
            <Route path="tickets/:id" element={<AdminSupportTicketDetailPage />} />
            <Route path="landing-customizer" element={<LandingPageCustomizer />} />
            <Route path="marketplace" element={<AdminMarketplace />} />
            <Route path="marketplace/analytics" element={<MarketplaceAnalytics />} />
          </Route>
          )}

          {/* 404 - Nếu gõ sai thì quay về trang chủ Landing */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
          </Suspense>
        <MarketplaceModalRoot />
        <UpgradePlanModal />
        </Router>
      </MarketplaceModalProvider>
      {createPortal(<div id="modal-root"></div>, document.body)}
    </>
  );
}

function App() {
  return (
    <MotionConfig reducedMotion="user">
      <I18nProvider>
        <AppContent />
      </I18nProvider>
    </MotionConfig>
  );
}

export default App;
