import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import DashboardHeader from '../../features/dashboard/components/DashboardHeader';
import DashboardFilterPanel from '../../features/dashboard/components/DashboardFilterPanel';
import DashboardOrdersListTable from '../../features/dashboard/components/DashboardOrdersListTable';
import useOrdersList from '../../features/orders/hooks/useOrdersList';
import { useI18n } from '../../i18n';
import { appPath } from '../../utils/hostMode';
import { HiOutlineShoppingBag, HiOutlineInbox } from 'react-icons/hi';

// ─── Page skeleton ─────────────────────────────────────────────────────────────

const Skeleton = ({ className = '' }) => (
  <div className={`bg-gray-100 dark:bg-dk-raised rounded-xl animate-pulse ${className}`} />
);

const OrdersSkeleton = () => (
  <div className="space-y-6">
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
    <div className="card">
      <div className="p-5 border-b border-gray-100 dark:border-dk-border/80 flex items-center justify-between">
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3 w-24" />
        </div>
        <Skeleton className="h-9 w-56 rounded-lg" />
      </div>
      <div className="p-4 space-y-3">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-12" />
        ))}
      </div>
    </div>
  </div>
);

// ─── Main page ────────────────────────────────────────────────────────────────

/**
 * Trang danh sách đơn hàng.
 *
 * Luồng hoạt động:
 * 1. Dùng chung Header + FilterPanel của Dashboard để đồng nhất UX.
 * 2. Header hiển thị dải ngày đã áp dụng và ngày hiện tại.
 * 3. Bảng đơn hàng tái dụng DashboardOrdersListTable có đầy đủ:
 *    - Filter tabs: Tất cả / Đơn chờ / Đã hoàn thành
 *    - Filter cột kênh và trạng thái
 *    - Search text
 *    - Sort
 *    - Phân trang server-side
 *    - Drawer chi tiết đơn hàng + hành trình chiến dịch
 *
 * @returns {JSX.Element}
 */
const Orders = () => {
  const { t } = useI18n();
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false);

  const {
    ordersData,
    ordersStatusFilter,
    filters,
    campaignOptions,
    draftFilters,
    setDraftFilters,
    applyFilters,
    isLoadingOrders,
    errorMessage,
    loadOrdersPage,
    dateMode,
    setDateMode,
    activeQuickKey,
    setActiveQuickKey,
  } = useOrdersList();

  const currentDateLabel = new Date().toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  const orderQuickSummary = useMemo(() => {
    const list = Array.isArray(ordersData?.items) ? ordersData.items : [];
    const total = Number(ordersData?.pagination?.total ?? list.length);
    const completed = list.filter((o) => ['completed', 'paid', 'success'].includes(String(o.status || '').toLowerCase())).length;
    const pending = list.filter((o) => ['pending', 'awaiting_payment', 'processing'].includes(String(o.status || '').toLowerCase())).length;
    const pageRevenue = list.reduce((sum, o) => sum + Number(o.amount || o.totalAmount || o.total_amount || 0), 0);
    return { total, completed, pending, pageRevenue };
  }, [ordersData]);

  // Hiển thị skeleton chỉ khi lần đầu tải trang (chưa có data và đang loading)
  const isInitialLoading = isLoadingOrders && ordersData.items.length === 0 && !errorMessage;

  if (isInitialLoading) {
    return <OrdersSkeleton />;
  }

  const extraActions = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-2 px-3.5 py-2 rounded-full border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-surface text-xs font-medium text-[#524E47] dark:text-dk-text">
        <span>{t('orders.today')}: <span className="font-mono font-semibold text-[#2C2825] dark:text-dk-text">{currentDateLabel}</span></span>
      </div>
      <Link
        to={appPath('/settings/inbox')}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#E85A1B] hover:bg-[#E85A1B] dark:bg-orange-500 dark:hover:bg-orange-600 text-white text-xs font-semibold transition-colors"
      >
        <HiOutlineInbox className="w-3.5 h-3.5" />
        <span>Mở Hộp thư chốt đơn</span>
      </Link>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header + bộ lọc dashboard dùng lại cho trang đơn hàng */}
      <DashboardHeader
        icon={HiOutlineShoppingBag}
        filters={filters}
        onOpenFilter={() => setIsFilterPanelOpen(true)}
        isLoading={isLoadingOrders}
        title={t('orders.title')}
        description={t('orders.description')}
        filterButtonLabel={t('orders.filterButton')}
        extraActions={extraActions}
      />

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
        panelTitle={t('orders.panelTitle')}
        panelDescription={t('orders.panelDescription')}
      />

      {/* Error banner */}
      {errorMessage && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-100 dark:border-red-900/60 text-sm text-red-600 dark:text-red-300">
          <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          {errorMessage}
        </div>
      )}

      {/* Warm Editorial 4-stat summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Tổng đơn hàng', value: orderQuickSummary.total.toLocaleString('vi-VN'), accent: false },
          { label: 'Đã hoàn thành (trang này)', value: orderQuickSummary.completed.toLocaleString('vi-VN'), accent: false },
          { label: 'Đang chờ xử lý', value: orderQuickSummary.pending.toLocaleString('vi-VN'), accent: orderQuickSummary.pending > 0 },
          { label: 'Giá trị trang hiện tại', value: `${orderQuickSummary.pageRevenue.toLocaleString('vi-VN')}đ`, accent: false },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface px-4 py-3.5"
          >
            <p className="text-[11px] font-medium text-[#78726A] dark:text-dk-text2">{stat.label}</p>
            <p className={`mt-1 font-editorial text-2xl font-semibold tabular-nums ${
              stat.accent ? 'text-[#E85A1B] dark:text-orange-400' : 'text-[#2C2825] dark:text-dk-text'
            }`}>
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {/* Bảng đơn hàng — tái dụng component từ dashboard */}
      <DashboardOrdersListTable
        ordersData={ordersData}
        isLoadingOrders={isLoadingOrders}
        ordersStatusFilter={ordersStatusFilter}
        onChangePage={loadOrdersPage}
      />
    </div>
  );
};

export default Orders;
