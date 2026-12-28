import { useState, useEffect, useRef, useCallback } from 'react';
import toast from 'react-hot-toast';
import {
  HiOutlineSearch,
  HiOutlineX,
  HiOutlineViewGrid,
  HiOutlineViewList,
  HiOutlinePlus,
  HiOutlineShoppingBag,
  HiOutlineChevronDown,
} from 'react-icons/hi';
import marketplaceService from '../../services/marketplace.service';
import ListingCard from '../../components/marketplace/ListingCard';
import { useI18n } from '../../i18n';

const MarketplaceContent = ({ onClose, activeTab, onTabChange, onSelectListing, onSelectMyListing, onShowCreateForm }) => {
  const t = useI18n('marketplace');

  const [listings, setListings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 1 });

  const [currentTab, setCurrentTab] = useState(activeTab || 'browse');
  const [filters, setFilters] = useState({ type: 'all', sort: 'rating', search: '' });
  const [viewMode, setViewMode] = useState('grid');

  const TABS = [
    { id: 'browse', label: t('browse.tabBrowse') || 'Khám phá' },
    { id: 'my', label: t('browse.tabMine') || 'Của tôi' },
  ];

  const SORT_OPTIONS = [
    { value: 'rating', label: t('browse.sortRating') || 'Đánh giá cao nhất' },
    { value: 'newest', label: t('browse.sortNewest') || 'Mới nhất' },
    { value: 'popular', label: t('browse.sortPopular') || 'Phổ biến nhất' },
    { value: 'price_asc', label: t('browse.sortPriceAsc') || 'Giá thấp → cao' },
    { value: 'price_desc', label: t('browse.sortPriceDesc') || 'Giá cao → thấp' },
  ];

  // Filter options - grouped logically
const TYPE_OPTIONS = [
    { value: 'all', label: 'Tất cả' },
    { value: 'campaign', label: 'Chiến dịch' },
    { value: 'chatbot', label: 'Chatbot' },
    { value: 'landing_page', label: 'Landing page' },
  ];

  const filterTimeoutRef = useRef(null);
  const sentinelRef = useRef(null);
  const loadingMoreRef = useRef(false);

  const currentTabRef = useRef(currentTab);
  const filtersRef = useRef(filters);

  useEffect(() => { currentTabRef.current = currentTab; }, [currentTab]);
  useEffect(() => { filtersRef.current = filters; }, [filters]);

  useEffect(() => {
    if (activeTab && activeTab !== currentTab) {
      setCurrentTab(activeTab);
      setFilters({ type: 'all', sort: 'rating', search: '' });
      setPagination((prev) => ({ ...prev, page: 1 }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  const fetchListings = useCallback(
    async (tab, filterState, page, { append = false } = {}) => {
      if (append) {
        if (loadingMoreRef.current) return;
        loadingMoreRef.current = true;
        setIsLoadingMore(true);
      } else {
        setIsLoading(true);
      }

      try {
        const params = {
          page,
          limit: 12,
          ...(filterState.type && filterState.type !== 'all' && { resource_type: filterState.type }),
          ...(filterState.sort && { sort: filterState.sort }),
          ...(filterState.search && { search: filterState.search }),
        };

        let response;
        switch (tab) {
          case 'my':
            response = await marketplaceService.getMyListings(params);
            break;
          default:
            response = await marketplaceService.browse(params);
        }

        const payload = response?.data?.data;
        const rows = Array.isArray(payload)
          ? payload
          : Array.isArray(payload?.items)
            ? payload.items
            : [];

        setListings((prev) => (append ? [...prev, ...rows] : rows));
        if (response?.data?.pagination) {
          setPagination((prev) => ({
            ...prev,
            ...response.data.pagination,
            page: response.data.pagination.page ?? page,
          }));
        }
      } catch (error) {
        toast.error(t('common.loadError'));
      } finally {
        if (append) {
          setIsLoadingMore(false);
          loadingMoreRef.current = false;
        } else {
          setIsLoading(false);
        }
      }
    },
    [t]
  );

  useEffect(() => {
    if (filterTimeoutRef.current) clearTimeout(filterTimeoutRef.current);
    filterTimeoutRef.current = setTimeout(() => {
      fetchListings(currentTabRef.current, filtersRef.current, 1, { append: false });
      setPagination((prev) => ({ ...prev, page: 1 }));
    }, 300);
    return () => clearTimeout(filterTimeoutRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTab, filters.type, filters.sort, filters.search]);

  useEffect(() => {
    if (currentTab === 'browse') {
      marketplaceService
        .browse({ page: 1, limit: 1 })
        .catch(() => {});
    }
  }, [currentTab]);

  useEffect(() => {
    if (!sentinelRef.current) return undefined;
    if (pagination.page >= pagination.totalPages) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        const [entry] = entries;
        if (entry.isIntersecting && !isLoading && !isLoadingMore) {
          const nextPage = pagination.page + 1;
          fetchListings(currentTabRef.current, filtersRef.current, nextPage, { append: true });
          setPagination((prev) => ({ ...prev, page: nextPage }));
        }
      },
      { rootMargin: '200px' }
    );

    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pagination.page, pagination.totalPages, isLoading, isLoadingMore]);

  const handleListingClick = (id, e) => {
    e?.preventDefault();
    e?.stopPropagation();
    // Tab "Khám phá" → mở chi tiết public
    // Tab "Của tôi" → mở settings
    if (currentTab === 'my') {
      onSelectMyListing?.(id);
    } else {
      onSelectListing?.(id);
    }
  };

  const handleTabChange = (tabId) => {
    setCurrentTab(tabId);
    onTabChange?.(tabId);
  };

  const handleCreateListing = () => {
    onShowCreateForm?.();
  };

  const clearFilters = () => {
    setFilters({ type: 'all', sort: 'rating', search: '' });
  };

  const hasActiveFilters = filters.search || filters.type !== 'all' || filters.sort !== 'rating';

  const showEndOfList =
    !isLoading && !isLoadingMore && listings.length > 0 && pagination.page >= pagination.totalPages;

  return (
    <div className="flex flex-col h-full bg-[#FBF8F3] dark:bg-dk-bg">
      {/* Warm Editorial Header */}
      <header className="flex-shrink-0 bg-white dark:bg-dk-surface border-b border-[#ECE6DC] dark:border-dk-border">
        <div className="px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          {/* Left: Brand & Title */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#FFF3EC] dark:bg-orange-950/50 border border-[#F5CBB6] dark:border-orange-800/60 flex items-center justify-center shrink-0">
              <HiOutlineShoppingBag className="w-5 h-5 text-[#E85A1B] dark:text-orange-400" />
            </div>
            <div className="min-w-0">
              <h1 className="font-editorial text-xl sm:text-2xl font-semibold text-[#2C2825] dark:text-dk-text leading-tight truncate">
                {t('browse.headerTitle') || 'Marketplace'}
              </h1>
              <p className="text-xs text-[#6B645C] dark:text-dk-text2 leading-tight mt-0.5 truncate">
                {t('browse.headerSubtitle') || 'Khám phá và chia sẻ template'}
              </p>
            </div>
          </div>

          {/* Center: Pill Tabs */}
          <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[#F3EFE8] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border">
            {TABS.map((tab) => {
              const isActive = currentTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabChange(tab.id)}
                  className={`px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition-all ${
                    isActive
                      ? 'bg-white dark:bg-dk-surface text-[#E85A1B] dark:text-orange-400 border border-[#F5CBB6] dark:border-orange-800/60 shadow-sm'
                      : 'text-[#57514A] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Right: CTA + Close */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCreateListing}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors"
            >
              <HiOutlinePlus className="w-4 h-4" />
              <span>{t('browse.postListing') || 'Chia sẻ template'}</span>
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-full bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border hover:border-[#D5CEC2] text-[#6B645C] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text transition-colors"
                aria-label={t('browse.close') || 'Đóng'}
              >
                <HiOutlineX className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Body */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-7xl mx-auto px-5 sm:px-6 py-5">
          {/* Search & Filters Bar */}
          <div className="bg-white dark:bg-dk-surface rounded-2xl border border-[#ECE6DC] dark:border-dk-border p-4 mb-5 shadow-sm">
            {/* Top row: Search + Actions */}
            <div className="flex flex-col lg:flex-row lg:items-center gap-3">
              {/* Search */}
              <div className="flex-1 relative">
                <HiOutlineSearch className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8A8177] dark:text-dk-muted" />
                <input
                  type="text"
                  placeholder={t('browse.searchPlaceholder') || 'Tìm kiếm template...'}
                  value={filters.search}
                  onChange={(e) => setFilters((prev) => ({ ...prev, search: e.target.value }))}
                  className="h-10 w-full pl-10 pr-9 text-sm bg-[#FBF8F3] dark:bg-dk-inset text-[#2C2825] dark:text-dk-text placeholder-[#8A8177] dark:placeholder-dk-muted border border-[#E5DDD0] dark:border-dk-border rounded-full focus:bg-white dark:focus:bg-dk-raised focus:border-[#E85A1B] focus:ring-2 focus:ring-[#E85A1B]/15 focus:outline-none transition-all"
                />
                {filters.search && (
                  <button
                    type="button"
                    onClick={() => setFilters((prev) => ({ ...prev, search: '' }))}
                    aria-label={t('browse.clearSearch') || 'Xóa'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 hover:bg-[#F3EFE8] dark:hover:bg-dk-strong rounded-full transition-colors"
                  >
                    <HiOutlineX className="w-4 h-4 text-[#8A8177] dark:text-dk-muted" />
                  </button>
                )}
              </div>

              {/* Sort + View */}
              <div className="flex items-center gap-2 flex-shrink-0">
                <div className="relative">
                  <select
                    value={filters.sort}
                    onChange={(e) => setFilters((prev) => ({ ...prev, sort: e.target.value }))}
                    className="h-10 pl-4 pr-9 text-xs sm:text-sm font-medium bg-[#FBF8F3] dark:bg-dk-inset text-[#2C2825] dark:text-dk-text border border-[#E5DDD0] dark:border-dk-border rounded-full focus:bg-white dark:focus:bg-dk-raised focus:border-[#E85A1B] focus:ring-2 focus:ring-[#E85A1B]/15 focus:outline-none transition-all appearance-none cursor-pointer min-w-[165px]"
                  >
                    {SORT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                  <HiOutlineChevronDown className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8A8177] dark:text-dk-muted" />
                </div>

                <div className="flex items-center gap-0.5 p-1 bg-[#F3EFE8] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border rounded-full flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    className={`h-8 w-8 inline-flex items-center justify-center rounded-full transition-all ${
                      viewMode === 'grid' ? 'bg-white dark:bg-dk-surface shadow-sm text-[#E85A1B] dark:text-orange-400' : 'text-[#6B645C] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text'
                    }`}
                    aria-label={t('browse.viewGrid') || 'Lưới'}
                  >
                    <HiOutlineViewGrid className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    className={`h-8 w-8 inline-flex items-center justify-center rounded-full transition-all ${
                      viewMode === 'list' ? 'bg-white dark:bg-dk-surface shadow-sm text-[#E85A1B] dark:text-orange-400' : 'text-[#6B645C] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text'
                    }`}
                    aria-label={t('browse.viewList') || 'Danh sách'}
                  >
                    <HiOutlineViewList className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Filter chips row */}
            <div className="flex flex-wrap items-center gap-2 mt-3.5 pt-3.5 border-t border-[#F0EAE0] dark:border-dk-border">
              {/* Type filter */}
              <span className="text-xs text-[#8A8177] dark:text-dk-muted font-medium mr-1">Loại:</span>
              <div className="flex flex-wrap items-center gap-1.5">
                {TYPE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setFilters((prev) => ({ ...prev, type: opt.value }))}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-full transition-all ${
                      filters.type === opt.value
                        ? 'bg-[#E85A1B] text-white shadow-sm'
                        : 'bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border text-[#57514A] dark:text-dk-text2 hover:border-[#F5CBB6] hover:text-[#E85A1B]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Clear filters */}
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="ml-auto text-xs text-[#E85A1B] dark:text-orange-400 hover:underline font-semibold flex items-center gap-1"
                >
                  <HiOutlineX className="w-3.5 h-3.5" />
                  Xóa lọc
                </button>
              )}
            </div>
          </div>

          {/* Results count */}
          <div className="flex items-center justify-between mb-4">
            <p className="text-xs sm:text-sm text-[#6B645C] dark:text-dk-text2">
              <span className="font-semibold text-[#2C2825] dark:text-dk-text tabular-nums">{pagination.total || 0}</span> template sẵn sàng dùng ngay
            </p>
          </div>

          {/* Loading skeleton */}
          {isLoading && (
            <div className={viewMode === 'grid'
              ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4'
              : 'space-y-2'
            }>
              {[...Array(8)].map((_, i) => (
                <div key={i} className="bg-white dark:bg-dk-surface rounded-2xl overflow-hidden animate-pulse border border-[#ECE6DC] dark:border-dk-border">
                  <div className="p-5">
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex gap-2">
                        <div className="h-5 w-20 bg-[#F3EFE8] dark:bg-dk-raised rounded-full" />
                        <div className="h-5 w-16 bg-[#F3EFE8] dark:bg-dk-raised rounded-full" />
                      </div>
                    </div>
                    <div className="h-5 bg-[#F3EFE8] dark:bg-dk-raised rounded-lg w-3/4 mb-3" />
                    <div className="h-3 bg-[#F3EFE8] dark:bg-dk-raised rounded w-full mb-2" />
                    <div className="h-3 bg-[#F3EFE8] dark:bg-dk-raised rounded w-2/3" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Empty state */}
          {!isLoading && listings.length === 0 && (
            <div className="bg-white dark:bg-dk-surface rounded-3xl p-12 text-center border border-[#ECE6DC] dark:border-dk-border shadow-sm">
              <div className="w-14 h-14 bg-[#FFF3EC] dark:bg-orange-950/40 border border-[#F5CBB6] dark:border-orange-800/50 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <HiOutlineShoppingBag className="w-7 h-7 text-[#E85A1B] dark:text-orange-400" />
              </div>
              <h3 className="font-editorial text-xl font-semibold text-[#2C2825] dark:text-dk-text mb-1.5">
                {filters.search || filters.type !== 'all' ? 'Không tìm thấy kết quả' : 'Chưa có template nào'}
              </h3>
              <p className="text-[#6B645C] dark:text-dk-text2 mb-5 max-w-sm mx-auto text-sm">
                {filters.search || filters.type !== 'all'
                  ? 'Thử tìm kiếm với từ khóa khác hoặc xóa bộ lọc'
                  : 'Hãy là người đầu tiên chia sẻ template của bạn'}
              </p>
              {!(filters.search || filters.type !== 'all') ? (
                <button type="button" onClick={handleCreateListing} className="btn btn-primary">
                  <HiOutlinePlus className="w-4 h-4 mr-1.5" />
                  Tạo template đầu tiên
                </button>
              ) : (
                <button type="button" onClick={clearFilters} className="btn btn-secondary">
                  Xóa bộ lọc
                </button>
              )}
            </div>
          )}

          {/* Grid view */}
          {!isLoading && listings.length > 0 && viewMode === 'grid' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {listings.map((listing) => (
                <ListingCard
                  key={listing.id}
                  listing={listing}
                  view="grid"
                  onClick={handleListingClick}
                  labels={{
                    free: t('browse.priceFree') || 'Miễn phí',
                    creditsShort: t('browse.priceCreditsShort') || 'credits',
                    viewLabel: t('common.view') || 'Xem',
                  }}
                />
              ))}
            </div>
          )}

          {/* List view */}
          {!isLoading && listings.length > 0 && viewMode === 'list' && (
            <div className="bg-white dark:bg-dk-surface rounded-xl border border-gray-100 dark:border-dk-border overflow-hidden">
              {listings.map((listing, index) => (
                <div key={listing.id} className={index !== listings.length - 1 ? 'border-b border-gray-100 dark:border-dk-border' : ''}>
                  <ListingCard
                    listing={listing}
                    view="list"
                    onClick={handleListingClick}
                    labels={{
                      free: t('browse.priceFree') || 'Miễn phí',
                      creditsShort: t('browse.priceCreditsShort') || 'credits',
                      viewLabel: t('common.view') || 'Xem',
                    }}
                  />
                </div>
              ))}
            </div>
          )}

          {/* Loading more */}
          {!isLoading && listings.length > 0 && (
            <div className="mt-6 flex flex-col items-center gap-2">
              {isLoadingMore && (
                <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-dk-text2">
                  <div className="spinner w-4 h-4" />
                  Đang tải thêm...
                </div>
              )}
              {showEndOfList && (
                <p className="text-sm text-gray-400 dark:text-dk-muted">
                  Đã hiển thị tất cả {listings.length} template
                </p>
              )}
              <div ref={sentinelRef} aria-hidden="true" className="h-1 w-full" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default MarketplaceContent;