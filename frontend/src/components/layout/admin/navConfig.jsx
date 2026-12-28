import {
  HiOutlineHome,
  HiOutlineChartBar,
  HiOutlineUsers,
  HiOutlineCog,
  HiOutlineMail,
  HiOutlineTemplate,
  HiOutlineViewList,
  HiOutlineChatAlt2,
  HiOutlineCube,
  HiOutlinePlusCircle,
  HiOutlineUserGroup,
  HiOutlineGlobeAlt,
  HiOutlineCurrencyDollar,
  HiOutlineTicket,
  HiOutlineShieldCheck,
  HiOutlineOfficeBuilding,
  HiOutlineInbox,
  HiOutlinePhotograph,
  HiOutlineServer,
  HiOutlineClipboard,
  HiOutlineClipboardList,
  HiOutlineMailOpen,
  HiOutlinePencil,
  HiOutlineDocumentText,
  HiOutlineQuestionMarkCircle,
  HiOutlineBell,
  HiOutlineFilter,
  HiOutlineShoppingCart,
  HiOutlineCollection,
  HiOutlineSupport,
  HiOutlineCreditCard,
  HiOutlineNewspaper,
  HiOutlineTrendingUp,
  HiOutlineChartPie,
} from 'react-icons/hi';

/**
 * Sidebar nav data — pulled out of Sidebar.jsx so the layout component
 * stays focused on rendering and the menu tree is easier to scan /
 * reorganise. Keys inside `name` / `section` come from the i18n catalog
 * (see src/i18n/*.js → nav.*). Permissions are checked against the active
 * employee context in the consumer.
 *
 * Each item accepts:
 *   name      — display label (i18n key resolved by caller)
 *   path      — react-router destination
 *   icon      — heroicon component
 *   end       — exact match only (NavLink)
 *   section   — group label for the super-admin sidebar
 *   children  — nested menu (collapsed by default)
 *   permission  — any-of permission keys for employee context
 *   ownerOnly   — hide entirely for employee context
 *   flag        — env var name; hide unless flag === 'true'
 *   action      — named action handled by SubmenuPanel (no path)
 *   hideInProd  — hide in production builds
 */

export const superAdminMenuItems = (t) => [
  // 1. Tổng quan & Tăng trưởng
  { key: 'dashboard', name: t('nav.dashboard'), defaultCategory: 'overview', path: '/admin', icon: HiOutlineHome, end: true },
  { key: 'website_traffic', name: t('nav.websiteTraffic', 'Traffic website'), defaultCategory: 'overview', path: '/admin/traffic', icon: HiOutlineTrendingUp },
  { key: 'activation_funnel', name: t('nav.activationFunnel'), defaultCategory: 'overview', path: '/admin/funnel', icon: HiOutlineFilter },
  { key: 'affiliate_management', name: t('nav.affiliateManagement'), defaultCategory: 'overview', path: '/admin/affiliate', icon: HiOutlineUserGroup },
  // 2. Thành viên & Doanh thu
  { key: 'member_management', name: t('nav.memberManagement'), defaultCategory: 'billing_revenue', path: '/admin/members', icon: HiOutlineShieldCheck },
  { key: 'plan_management', name: t('nav.planManagement'), defaultCategory: 'billing_revenue', path: '/admin/plans', icon: HiOutlineCurrencyDollar },
  { key: 'orders', name: t('nav.orders'), defaultCategory: 'billing_revenue', path: '/admin/orders', icon: HiOutlineClipboardList },
  { key: 'einvoices', name: t('nav.einvoices'), defaultCategory: 'billing_revenue', path: '/admin/einvoices', icon: HiOutlineDocumentText },
  { key: 'voucher_management', name: t('nav.voucherManagement'), defaultCategory: 'billing_revenue', path: '/admin/vouchers', icon: HiOutlineTicket },
  { key: 'form_payment_management', name: t('nav.formPaymentManagement'), defaultCategory: 'billing_revenue', path: '/admin/forms', icon: HiOutlineCreditCard },
  // 3. Vận hành AI
  { key: 'ai_usage_analytics', name: t('nav.aiUsageAnalytics'), defaultCategory: 'ai_ops', path: '/admin/ai-ops/usage', icon: HiOutlineChartBar },
  { key: 'ai_models', name: t('nav.aiModels'), defaultCategory: 'ai_ops', path: '/admin/ai-ops/models', icon: HiOutlineCog },
  { key: 'help_unanswered', name: t('nav.helpUnanswered'), defaultCategory: 'ai_ops', path: '/admin/ai-ops/unanswered', icon: HiOutlineQuestionMarkCircle },
  // 4. Nội dung & Marketplace
  { key: 'news_articles', name: t('news.adminNavLabel'), defaultCategory: 'cms_marketplace', path: '/admin/news', icon: HiOutlineNewspaper },
  { key: 'help_articles', name: t('nav.helpArticles'), defaultCategory: 'cms_marketplace', path: '/admin/help-articles', icon: HiOutlineDocumentText },
  { key: 'landing_customizer', name: t('nav.landingCustomizer'), defaultCategory: 'cms_marketplace', path: '/admin/landing-customizer', icon: HiOutlinePencil },
  { key: 'marketplace_management', name: t('nav.marketplaceManagement'), defaultCategory: 'cms_marketplace', path: '/app/admin/marketplace', icon: HiOutlineShoppingCart },
  { key: 'marketplace_analytics', name: t('nav.marketplaceAnalytics'), defaultCategory: 'cms_marketplace', path: '/app/admin/marketplace/analytics', icon: HiOutlineChartPie },
  // 5. Hỗ trợ & Thông báo
  { key: 'support_tickets', name: t('nav.supportTickets'), defaultCategory: 'support_comms', path: '/admin/tickets', icon: HiOutlineChatAlt2 },
  { key: 'notification_center', name: t('nav.emailCampaignCenter'), defaultCategory: 'support_comms', path: '/admin/notification-center', icon: HiOutlineMailOpen },
  { key: 'welcome_email', name: t('nav.welcomeEmail'), defaultCategory: 'support_comms', path: '/admin/welcome-email', icon: HiOutlineMail },
  // 6. Hệ thống & Bảo mật
  { key: 'server_monitoring', name: t('nav.serverMonitoring'), defaultCategory: 'system_infra', path: '/admin/health/system', icon: HiOutlineServer },
  { key: 'alert_center', name: t('nav.alertCenter'), defaultCategory: 'system_infra', path: '/admin/alerts', icon: HiOutlineBell },
  { key: 'system_audit_logs', name: t('nav.systemAuditLogs'), defaultCategory: 'system_infra', path: '/admin/audit-logs', icon: HiOutlineClipboard },
  { key: 'menu_categories', name: t('nav.menuCategories'), defaultCategory: 'system_infra', path: '/admin/menu-categories', icon: HiOutlineCollection },
];

// PR-1 (PLAN_MENU_CHUYEN_MUC_APP_2026-09-12) — làm phẳng từ cây hai tầng thành 24 mục lá có
// `key` ổn định + `defaultCategory`, để groupAppMenuItems (adminMenuLayout.js) dựng lại đúng
// cấu trúc nhóm hôm nay từ DEFAULT_APP_MENU_CATEGORIES. Mọi cổng permission/ownerOnly/flag/end
// giữ NGUYÊN giá trị so với cây cũ — đây là chỗ rủi ro nhất của PR (nhân viên thấy mục ngoài
// quyền nếu rơi mất một cổng).
export const userMenuItems = (t) => [
  { key: 'home', name: 'Trang chủ', defaultCategory: 'main', path: appPath('/'), icon: HiOutlineHome, end: true },
  { key: 'ai_assistant', name: t('nav.aiAssistant'), defaultCategory: 'main', path: appPath('/assistant'), icon: HiOutlineChatAlt2 },
  { key: 'dashboard', name: t('nav.reports'), defaultCategory: 'main', path: appPath('/reports'), icon: HiOutlineChartBar, permission: ['reports_view'] },
  { key: 'products', name: t('nav.products'), defaultCategory: 'main', path: appPath('/products'), icon: HiOutlineCube, permission: ['courses'] },
  { key: 'chatbot_studio', name: t('nav.chatbotStudio'), defaultCategory: 'ai_chatbot', path: appPath('/chatbot-studio'), icon: HiOutlineChatAlt2, permission: ['chatbots_manage'] },
  { key: 'inbox', name: t('nav.inbox'), defaultCategory: 'ai_chatbot', path: appPath('/settings/inbox'), icon: HiOutlineInbox, permission: ['inbox_view'] },
  { key: 'channel_management', name: t('nav.channelManagement'), defaultCategory: 'campaigns', path: appPath('/settings/channels'), icon: HiOutlineMail, permission: ['email_settings', 'zalo_settings'] },
  { key: 'message_templates', name: t('nav.messageTemplates'), defaultCategory: 'campaigns', path: appPath('/settings/templates'), icon: HiOutlineTemplate, permission: ['email_templates', 'zalo_templates'] },
  { key: 'campaign_management', name: t('nav.campaignManagement'), defaultCategory: 'campaigns', path: appPath('/campaigns'), icon: HiOutlineViewList, permission: ['campaigns_view'], end: true },
  { key: 'delivery_monitor', name: t('nav.deliveryMonitor'), defaultCategory: 'campaigns', path: appPath('/delivery-monitor'), icon: HiOutlineServer, permission: ['campaigns_view'] },
  { key: 'customers', name: t('nav.customers'), defaultCategory: 'campaigns', path: appPath('/customers'), icon: HiOutlineUsers, permission: ['customers'] },
  { key: 'lead_list', name: t('nav.leadList'), defaultCategory: 'landing_page', path: appPath('/landing-leads'), icon: HiOutlineUsers, permission: ['leads', 'forms'] },
  { key: 'html_pages', name: t('nav.htmlPages'), defaultCategory: 'landing_page', path: appPath('/settings/landing-pages'), icon: HiOutlineGlobeAlt, permission: ['landing_pages'] },
  { key: 'forms', name: t('nav.forms'), defaultCategory: 'landing_page', path: appPath('/forms'), icon: HiOutlineClipboardList, permission: ['forms'] },
  { key: 'billing_overview', name: t('nav.billingOverview'), defaultCategory: 'billing', path: appPath('/billing'), icon: HiOutlineClipboardList, ownerOnly: true },
  { key: 'buy_topup', name: t('nav.buyTopup'), defaultCategory: 'billing', path: appPath('/topup'), icon: HiOutlinePlusCircle, ownerOnly: true },
  { key: 'order_history', name: t('nav.orderHistory'), defaultCategory: 'billing', path: appPath('/billing?tab=orders'), icon: HiOutlineCreditCard, ownerOnly: true },
  { key: 'affiliate_program', name: t('nav.affiliateProgram'), defaultCategory: 'main', path: appPath('/affiliate'), icon: HiOutlineCurrencyDollar, ownerOnly: true },
  { key: 'business_profile', name: t('nav.businessProfile'), defaultCategory: 'settings', path: appPath('/settings/ai-profile'), icon: HiOutlineOfficeBuilding, ownerOnly: true },
  { key: 'employees', name: t('nav.employees'), defaultCategory: 'settings', path: appPath('/settings/employees'), icon: HiOutlineUserGroup, ownerOnly: true },
  { key: 'media_library', name: t('nav.mediaLibrary'), defaultCategory: 'settings', path: appPath('/settings/media-library'), icon: HiOutlinePhotograph, permission: ['media_library_view'] },
  { key: 'notifications', name: t('nav.notifications'), defaultCategory: 'settings', path: appPath('/notifications'), icon: HiOutlineBell },
  { key: 'audit_logs', name: t('nav.auditLogs'), defaultCategory: 'settings', path: appPath('/settings/audit-logs'), icon: HiOutlineClipboard, ownerOnly: true },
  // Không permission, không ownerOnly: nhân viên cũng gửi được góp ý (ticket thuộc người đăng nhập).
  { key: 'support', name: t('nav.support'), defaultCategory: 'settings', path: appPath('/support'), icon: HiOutlineSupport },
];

import { appPath } from '../../../utils/hostMode';

export const AVATAR_STYLES = {
  admin: 'from-purple-500 to-violet-600',
  super_admin: 'from-purple-500 to-violet-600',
  user: 'from-orange-500 to-red-500',
};
