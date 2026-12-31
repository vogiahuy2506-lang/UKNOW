import { useState, useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  HiOutlineCalendar,
  HiOutlineChartBar,
  HiOutlineClipboardCopy,
  HiOutlineLightningBolt,
  HiOutlineLink,
} from 'react-icons/hi';
import { useReactToPrint } from 'react-to-print';
import { useI18n } from '../i18n';
import api from '../services/api';
import DashboardHeader from '../features/dashboard/components/DashboardHeader';
import DashboardFilterPanel from '../features/dashboard/components/DashboardFilterPanel';
import DashboardKpiCards from '../features/dashboard/components/DashboardKpiCards';
import DashboardOrdersChart from '../features/dashboard/components/DashboardOrdersChart';
import DashboardSentChart from '../features/dashboard/components/DashboardSentChart';
import DashboardCampaignsTable from '../features/dashboard/components/DashboardCampaignsTable';
import DashboardReportLinks from '../features/dashboard/components/DashboardReportLinks';
import DashboardOrdersListTable from '../features/dashboard/components/DashboardOrdersListTable';
import DashboardPrintLayout from '../features/dashboard/components/DashboardPrintLayout';
import EmployeeMyContributionCard from '../components/EmployeeMyContributionCard';
import { useAuthStore } from '../stores/authStore';
import { isEmployeeWorkspace } from '../utils/workspacePermissions.util';
import { useDashboardAnalytics } from '../features/dashboard/hooks/useDashboardAnalytics';
import dashboardApiService from '../features/dashboard/services/dashboardApi.service';
import DashboardAiInsightCard from '../features/dashboard/components/DashboardAiInsightCard';
import ProactiveAiCmoCard from '../features/dashboard/components/ProactiveAiCmoCard';
import MonthlyGoalStrip from '../features/dashboard/components/MonthlyGoalStrip';
import MarketingFunnelAndUtmSection from '../features/dashboard/components/MarketingFunnelAndUtmSection';
import MarketingHubTabsSection from '../features/dashboard/components/MarketingHubTabsSection';

const REPORT_TABS = [
  { key: 'overview', label: 'Tổng quan', icon: HiOutlineChartBar },
  { key: 'automations', label: 'Tự động hóa', icon: HiOutlineLightningBolt },
  { key: 'links', label: 'Link UTM & Mã QR', icon: HiOutlineLink },
  { key: 'calendar', label: 'Lịch Marketing', icon: HiOutlineCalendar },
];
import {
  normalizeDashboardInsightForUi,
  extractInsightFromDashboardInsightsResponse,
  isInsightPayloadUsable,
} from '../features/dashboard/utils/dashboardInsightStorage.util';
import { dashboardFiltersMatch } from '../features/dashboard/utils/dashboardInsightSummary.util';

import Skeleton from '../components/common/Skeleton';

/**
 * Format thời gian lưu insight (hiển thị cho người dùng).
 *
 * @param {string} iso - Chuỗi ISO (từ DB)
 * @returns {string}
 */
function formatInsightSavedAt(iso, locale = 'vi') {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString(locale === 'en' ? 'en-US' : 'vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  } catch {
    return '';
  }
}

/** Full-page skeleton while initial data loads */
const DashboardSkeleton = () => (
  <div className="space-y-6">
    {/* Header skeleton */}
    <div className="flex items-center justify-between">
      <div className="space-y-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-80" />
      </div>
      <div className="flex gap-2.5">
        <Skeleton className="h-9 w-40 rounded-xl" />
        <Skeleton className="h-9 w-24 rounded-lg" />
      </div>
    </div>

    {/* KPI cards skeleton */}
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="card p-5 space-y-3">
          <div className="flex items-start justify-between">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="w-9 h-9 rounded-lg" />
          </div>
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-3 w-44" />
        </div>
      ))}
    </div>

    {/* Charts skeleton */}
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <div className="card p-5 space-y-4">
        <div className="flex items-start justify-between">
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-3 w-36" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-7 w-24 rounded-lg" />
            <Skeleton className="h-7 w-24 rounded-lg" />
          </div>
        </div>
        <Skeleton className="h-64" />
      </div>
      <div className="card p-5 space-y-4">
        <div className="flex items-start justify-between">
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-52" />
            <Skeleton className="h-3 w-40" />
          </div>
          <Skeleton className="h-8 w-48 rounded-xl" />
        </div>
        <Skeleton className="h-64" />
      </div>
    </div>

    {/* Table skeleton */}
    <div className="card">
      <div className="p-5 border-b border-gray-100 dark:border-dk-border flex items-center justify-between">
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3 w-24" />
        </div>
        <Skeleton className="h-9 w-56 rounded-lg" />
      </div>
      <div className="p-4 space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-12" />
        ))}
      </div>
    </div>
  </div>
);

/**
 * Trang "Báo cáo" (`/app/reports`): 4 thẻ + biểu đồ "Đã gửi mỗi ngày" + bảng "Chiến dịch trong kỳ"; chủ tài khoản thấy
 * thêm biểu đồ và danh sách đơn hàng. Bảng lượt chạy và thống kê landing chuyển sang trang riêng (chỉ còn đường dẫn).
 *
 * Composes all dashboard feature components.
 * Manages filter panel open/close state at page level.
 * All data loading and business state is delegated to useDashboardAnalytics hook.
 *
 * @returns {JSX.Element}
 */
const Dashboard = () => {
  const { t, locale } = useI18n();
  const printRef = useRef(null);
  /** Giữ tiêu đề tab gốc để khôi phục sau in — giảm chữ trên chân trang PDF khi trình duyệt bật đầu/cuối trang */
  const documentTitleForPrintRef = useRef(
    typeof document !== 'undefined' ? document.title : ''
  );
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab = REPORT_TABS.some((item) => item.key === rawTab) ? rawTab : 'overview';
  const selectTab = (key) => {
    setSearchParams(key === 'overview' ? {} : { tab: key }, { replace: true });
  };

  // Dữ liệu Marketing hợp nhất (Phễu + UTM + Automation + Link + Lịch)
  const [marketingAnalytics, setMarketingAnalytics] = useState(null);
  const [utmLinks, setUtmLinks] = useState([]);
  const [automations, setAutomations] = useState([]);
  const [calendarItems, setCalendarItems] = useState([]);

  useEffect(() => {
    let cancelled = false;
    const safeGet = (url, cfg) => Promise.resolve(api.get(url, cfg)).catch(() => ({ data: null }));
    Promise.all([
      safeGet('/marketing/analytics/overview', { params: { days: 30 } }),
      safeGet('/marketing/utm-links'),
      safeGet('/marketing/automations'),
      safeGet('/marketing/calendar'),
    ]).then(([anRes, linkRes, autoRes, calRes]) => {
      if (cancelled) return;
      if (anRes?.data?.data) setMarketingAnalytics(anRes.data.data);
      if (Array.isArray(linkRes?.data?.data)) setUtmLinks(linkRes.data.data);
      if (Array.isArray(autoRes?.data?.data)) setAutomations(autoRes.data.data);
      if (Array.isArray(calRes?.data?.data)) setCalendarItems(calRes.data.data);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleCopyWeeklySummary = () => {
    const funnel = marketingAnalytics?.funnel || [];
    const views = funnel.find((f) => f.key === 'views')?.count || 0;
    const leads = funnel.find((f) => f.key === 'leads')?.count || 0;
    const won = funnel.find((f) => f.key === 'won')?.count || 0;
    const wonVal = Number(marketingAnalytics?.revenue?.wonValue || 0).toLocaleString('vi-VN');
    const conv = marketingAnalytics?.revenue?.conversionRate || 0;
    const summaryText = [
      `📊 TÓM TẮT BÁO CÁO MARKETING (30 NGÀY QUA)`,
      `- Lượt xem trang: ${views}`,
      `- Khách để lại thông tin: ${leads} (Tỷ lệ chuyển đổi: ${conv}%)`,
      `- Đã chốt đơn: ${won} · Doanh thu: ${wonVal}đ`,
      `- Tổng tin đã gửi: ${overview?.totalSent || 0}`,
    ].join('\n');
    navigator.clipboard?.writeText(summaryText);
    toast.success('Đã chép tóm tắt báo cáo — bạn có thể dán thẳng vào Zalo!');
  };

  /**
   * Nhân viên (ngữ cảnh công ty) không thấy khối đơn hàng — biểu đồ + danh sách có SĐT/email khách, route
   * `/dashboard/orders` chỉ cho chủ. Ẩn hẳn khối, không hiện bảng rỗng; các thẻ và biểu đồ gửi tin vẫn là số của công ty.
   */
  const user = useAuthStore((state) => state.user);
  const storeActiveContext = useAuthStore((state) => state.activeContext);
  const activeContext = storeActiveContext || user?.activeContext;
  const isEmployee = isEmployeeWorkspace(activeContext) || user?.role === 'employee';
  const showOrders = !isEmployee;
  /** Link sang trang khác chỉ hiện khi người xem có quyền mở trang đó (nhân viên: theo quyền được cấp). */
  const canOpen = (permission) => !isEmployee || activeContext?.permissions?.[permission] === true;

  // Lifted from DashboardFilterPanel so state survives skeleton re-mounts during data loading
  const [dateMode, setDateMode] = useState('quick');
  const [activeQuickKey, setActiveQuickKey] = useState('3m');

  const {
    overview,
    analytics,
    campaignsData,
    ordersData,
    ordersStatusFilter,
    campaignOptions,
    filters,
    draftFilters,
    setDraftFilters,
    applyFilters,
    isLoading,
    isLoadingOrders,
    errorMessage,
    loadOrdersPage,
  } = useDashboardAnalytics({ includeOrders: showOrders });

  /**
   * In qua iframe: clone giữ nguyên `absolute left:-14000px` của vùng ẩn màn hình → preview trắng.
   * Reset vị trí chỉ trong stylesheet của iframe (pageStyle), không ảnh hưởng Ctrl+P trang chính.
   */
  /**
   * documentTitle rỗng để Chrome/Edge không chèn tên file dạng Dashboard-... vào chân trang khi bật «Đầu trang và chân trang».
   * Vẫn nên tắt tùy chọn đó trong hộp thoại in để ẩn URL, ngày, số trang.
   */
  const handlePrintDashboard = useReactToPrint({
    contentRef: printRef,
    documentTitle: () => '',
    pageStyle: `
      @page { margin: 12mm; }
      @media print {
        body {
          print-color-adjust: exact;
          -webkit-print-color-adjust: exact;
        }
        .dashboard-print-root {
          position: static !important;
          left: auto !important;
          top: auto !important;
          width: 100% !important;
        }
      }
    `,
    // react-to-print v3 luôn gọi onBeforePrint().then(...); bắt buộc trả Promise, không được undefined.
    onBeforePrint: async () => {
      documentTitleForPrintRef.current = document.title;
      document.title = '';
    },
    onAfterPrint: () => {
      document.title = documentTitleForPrintRef.current || '';
    },
  });

  const [insights, setInsights] = useState(null);
  const [isGeneratingInsights, setIsGeneratingInsights] = useState(false);
  const [insightError, setInsightError] = useState('');
  /** Thời điểm phân tích hiển thị ở dòng "Phân tích lúc …" (ISO; bản lưu lấy từ DB, bản vừa tạo lấy giờ máy). */
  const [storedInsightSavedAt, setStoredInsightSavedAt] = useState('');
  /**
   * Bộ lọc mà bản phân tích đang giữ được tạo ra với (bản lưu: `filtersSnapshot` từ server; bản vừa tạo: bộ lọc lúc bấm).
   * Chỉ hiện phân tích khi TRÙNG bộ lọc đang xem — đổi bộ lọc thì phân tích cũ ẩn, thẻ quay về lời mời phân tích.
   */
  const [insightFilters, setInsightFilters] = useState(null);

  /** Chỉ tải insight đã lưu từ API một lần sau khi dữ liệu dashboard sẵn sàng. */
  const insightHydratedRef = useRef(false);

  useEffect(() => {
    if (isLoading) return;
    if (insightHydratedRef.current) return;
    insightHydratedRef.current = true;

    (async () => {
      try {
        const res = await dashboardApiService.getSavedInsight();
        const payload = res?.data?.data;
        if (payload?.insights) {
          const normalized = normalizeDashboardInsightForUi(payload.insights);
          if (normalized && isInsightPayloadUsable(normalized)) {
            setInsights(normalized);
            setInsightFilters(payload.filtersSnapshot || null);
            setStoredInsightSavedAt(payload.savedAt || '');
          }
        }
      } catch (e) {
        console.error('Load saved dashboard insight error:', e);
      }
    })();
  }, [isLoading]);

  if (isLoading) {
    return <DashboardSkeleton />;
  }

  const dailySent = analytics?.dailySent || [];
  const ordersTimeline = analytics?.ordersTimeline || [];
  const isMonthlyView = activeQuickKey?.endsWith('m') ?? false;
  /** Kỳ đang lọc có ít nhất một đơn (chờ hoặc đã mua): tổng ở overview hoặc ngày nào đó trong chuỗi thời gian. */
  const hasOrdersInRange =
    Number(overview?.orders?.completed || 0) + Number(overview?.orders?.pending || 0) > 0 ||
    ordersTimeline.some((d) => Number(d?.completedOrders || 0) + Number(d?.pendingOrders || 0) > 0);
  /** Biểu đồ + danh sách đơn: chỉ chủ tài khoản VÀ có đơn trong kỳ — không để khối rỗng chiếm chỗ. */
  const showOrdersBlock = showOrders && hasOrdersInRange;
  /** Phân tích chỉ hiện khi tạo ra với đúng bộ lọc đang xem (xem `insightFilters`). */
  const visibleInsights = insights && dashboardFiltersMatch(insightFilters, filters) ? insights : null;

  /**
   * Gọi backend sinh insight bằng Gemini theo bộ lọc đang áp dụng.
   *
   * Luồng hoạt động:
   * 1. Khóa nút trong lúc chạy để tránh spam request.
   * 2. Chỉ gửi `filters` + `locale`: số liệu do SERVER tự tính bằng đúng các hàm của trang này, nên lời phân tích
   *    luôn khớp các thẻ (không nhận số từ trình duyệt).
   * 3. Nhận JSON insight và render dưới từng biểu đồ (backend lưu DB nếu payload đủ dùng).
   */
  const handleGenerateInsights = async () => {
    setIsGeneratingInsights(true);
    setInsightError('');
    try {
      const response = await dashboardApiService.generateInsights({
        filters,
        locale,
      });
      const data = extractInsightFromDashboardInsightsResponse(response);
      const normalized = normalizeDashboardInsightForUi(data);
      setInsights(normalized);
      setInsightFilters(filters);
      setStoredInsightSavedAt(normalized ? new Date().toISOString() : '');
    } catch (error) {
      console.error('Generate dashboard insights error:', error);
      setInsightError(t('dashboard.insightAnalysisFailed'));
    } finally {
      setIsGeneratingInsights(false);
    }
  };

  return (
    <div className="relative">
    <div className="space-y-6 pb-6">
      {/* Page header */}
      <DashboardHeader
        filters={filters}
        onOpenFilter={() => setIsFilterPanelOpen(true)}
        isLoading={isLoading}
        extraActions={
          <>
            <button
              type="button"
              className="btn btn-primary flex items-center gap-2 shadow-sm"
              onClick={handleGenerateInsights}
              disabled={isLoading || isGeneratingInsights}
              title={t('dashboard.insightTooltip')}
            >
              <HiOutlineChartBar className="w-4 h-4" aria-hidden="true" />
              {isGeneratingInsights ? t('dashboard.analyzing') : t('dashboard.analyzeInsight')}
            </button>
            <button
              type="button"
              className="btn btn-secondary flex items-center justify-center shadow-sm"
              onClick={() => handlePrintDashboard()}
              disabled={isLoading}
              title={t('dashboard.printPdfTip')}
              aria-label={t('dashboard.printPdf')}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"
                />
              </svg>
            </button>
            <button
              type="button"
              onClick={handleCopyWeeklySummary}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-raised hover:border-[#E85A1B] px-3 py-1.5 text-xs font-semibold text-[#57514A] dark:text-dk-text hover:text-[#E85A1B] transition-colors"
              title="Sao chép nhanh đoạn tóm tắt kết quả để gửi qua Zalo"
            >
              <HiOutlineClipboardCopy className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Chép tóm tắt</span>
            </button>
          </>
        }
      />

      {/* Thanh 4 Tab Hợp Nhất: Tổng quan · Tự động hóa · Link UTM & Mã QR · Lịch Marketing */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-full bg-[#F3EFE8] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border"
          role="tablist"
        >
          {REPORT_TABS.map((tabItem) => {
            const Icon = tabItem.icon;
            const isSelected = activeTab === tabItem.key;
            return (
              <button
                key={tabItem.key}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => selectTab(tabItem.key)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition-all ${
                  isSelected
                    ? 'bg-white dark:bg-dk-surface text-[#E85A1B] dark:text-orange-400 border border-[#F5CBB6] dark:border-orange-800/60 shadow-sm'
                    : 'text-[#57514A] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tabItem.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Slide-over filter panel */}
      <DashboardFilterPanel
        isOpen={isFilterPanelOpen}
        onClose={() => setIsFilterPanelOpen(false)}
        draftFilters={draftFilters}
        setDraftFilters={setDraftFilters}
        campaignOptions={campaignOptions}
        onApply={applyFilters}
        dateMode={dateMode}
        setDateMode={setDateMode}
        activeQuickKey={activeQuickKey}
        setActiveQuickKey={setActiveQuickKey}
      />

      {/* Error banner */}
      {errorMessage && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-100 dark:border-red-800 text-sm text-red-600 dark:text-red-400">
          <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          {errorMessage}
        </div>
      )}

      {activeTab !== 'overview' ? (
        <MarketingHubTabsSection
          activeTab={activeTab}
          utmLinks={utmLinks}
          setUtmLinks={setUtmLinks}
          automations={automations}
          setAutomations={setAutomations}
          calendarItems={calendarItems}
        />
      ) : (
        <>
          <EmployeeMyContributionCard />

          {/* Mục tiêu tháng (Khách mới & Doanh thu chốt đơn) */}
          <MonthlyGoalStrip
            actualLeads={(marketingAnalytics?.funnel || []).find((f) => f.key === 'leads')?.count || 0}
            actualRevenue={marketingAnalytics?.revenue?.wonValue || 0}
          />

          {/* Giám đốc Marketing AI chủ động — 3 việc ưu tiên nhất hôm nay */}
          <ProactiveAiCmoCard onSelectTab={selectTab} />

          {/* Thanh hành động nhanh */}
          {(canOpen('campaigns_view') || canOpen('campaigns_create')) && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-surface px-4 py-3 text-xs sm:text-sm">
              <span className="text-[#57514A] dark:text-dk-text2">
                Cần xem hôm nay đã gửi tới đâu hoặc gửi ngay chiến dịch mới cho khách?
              </span>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {canOpen('campaigns_view') && (
                  <Link
                    to="/delivery-monitor"
                    className="inline-flex items-center rounded-full border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-raised px-3.5 py-1.5 text-xs font-semibold text-[#2C2825] dark:text-dk-text hover:border-[#E85A1B]/50 transition-colors"
                  >
                    Xem tiến độ gửi hôm nay →
                  </Link>
                )}
                {canOpen('campaigns_create') && (
                  <Link
                    to="/campaigns/simple"
                    className="inline-flex items-center rounded-full bg-[#E85A1B] hover:bg-[#D14C12] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors"
                  >
                    + Tạo chiến dịch mới
                  </Link>
                )}
              </div>
            </div>
          )}

          {/* KPI Cards — 4 thẻ theo bộ lọc */}
          <DashboardKpiCards overview={overview} />

          {/* Phễu chuyển đổi toàn hành trình (bấm được) + Bảng nguồn UTM */}
          <MarketingFunnelAndUtmSection
            analytics={marketingAnalytics}
            onOpenLinksTab={() => selectTab('links')}
          />

          {/* Biểu đồ "Đã gửi mỗi ngày" (mọi người xem) + đơn hàng theo thời gian (chỉ chủ tài khoản VÀ kỳ đang lọc có đơn) */}
          <div className={`grid grid-cols-1 ${showOrdersBlock ? 'xl:grid-cols-2' : ''} gap-4`}>
            <DashboardSentChart dailySent={dailySent} isMonthlyView={isMonthlyView} />
            {showOrdersBlock && <DashboardOrdersChart timeline={ordersTimeline} isMonthlyView={isMonthlyView} />}
          </div>

          {/* Chiến dịch trong kỳ (gộp thay các bảng top) */}
          <DashboardCampaignsTable campaigns={campaignsData} />

          {/* Phân tích AI gọn: tổng quan + tối đa 3 việc nên làm; "Xem chi tiết" mở phần đầy đủ */}
          <DashboardAiInsightCard
            insights={visibleInsights}
            isLoading={isGeneratingInsights}
            error={insightError}
            savedAtLabel={visibleInsights && storedInsightSavedAt ? formatInsightSavedAt(storedInsightSavedAt, locale) : ''}
            showOrders={showOrdersBlock}
          />

          {/* Danh sách đơn hàng: chỉ chủ tài khoản (có SĐT/email khách) và chỉ khi kỳ đang lọc có đơn */}
          {showOrdersBlock && (
            <DashboardOrdersListTable
              ordersData={ordersData}
              isLoadingOrders={isLoadingOrders}
              ordersStatusFilter={ordersStatusFilter}
              onChangePage={loadOrdersPage}
            />
          )}

          {/* Lượt chạy → Giám sát gửi tin; thống kê landing → trang Landing page */}
          <DashboardReportLinks
            showDeliveryMonitor={canOpen('campaigns_view')}
            showLanding={canOpen('landing_pages')}
          />
        </>
      )}
    </div>

    {/*
      Bản in ẩn: khung `fixed` cao 0 + overflow hidden nên KHÔNG nằm trong luồng bố cục (trước đây `absolute top-0`
      kéo dài vùng cuộn → khoảng trắng cuối trang). Nội dung vẫn được dựng đủ rộng 1180px; react-to-print chỉ
      clone node có `ref` (bỏ khung ngoài), nên bản in PDF vẫn đầy đủ.
      giữ sáng: vùng in/xuất PDF luôn nền trắng (không thêm dark: cho khung này).
    */}
    <div
      data-testid="dashboard-print-frame"
      className="pointer-events-none fixed left-0 top-0 h-0 w-0 overflow-hidden"
      aria-hidden
    >
    <div
      ref={printRef}
      className="dashboard-print-root w-[1180px] bg-white"
    >
      <DashboardPrintLayout
        filters={filters}
        overview={overview}
        insights={visibleInsights}
        isGeneratingInsights={isGeneratingInsights}
        insightError={insightError}
        dailySent={dailySent}
        ordersTimeline={ordersTimeline}
        campaigns={campaignsData}
        isMonthlyView={isMonthlyView}
        showOrders={showOrders}
      />
    </div>
    </div>
    </div>
  );
};

export default Dashboard;
