import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import PageHeader from '../../components/common/PageHeader';
import { useI18n } from '../../i18n';
import {
  HiOutlinePlus,
  HiOutlineRefresh,
  HiOutlineTrash,
  HiOutlinePencil,
  HiOutlineExternalLink,
  HiOutlineClipboard,
  HiOutlineGlobeAlt,
  HiOutlineShare,
  HiOutlineShoppingCart,
  HiOutlineUserGroup,
  HiOutlineSearch,
  HiOutlineX,
  HiOutlineDuplicate,
} from 'react-icons/hi';
import ConfirmModal from '../../components/common/ConfirmModal';
import {
  deleteLandingPageAdmin,
  duplicateLandingPageAdmin,
  fetchLandingPagesAdminList,
  fetchLandingPagesDashboardStats,
} from '../../features/landing-pages/services/landingPagesAdminApi.service.js';
import marketplaceService from '../../services/marketplace.service';
import LandingPageShareModal from '../../components/marketplace/LandingPageShareModal';
import LandingPageMarketplaceModal from '../../components/marketplace/LandingPageMarketplaceModal';
import { getCustomHostname } from '../../features/landing-canvas/utils/landingDomain.js';

const BASE_DOMAIN = 'founderai.biz';
const TABS = [
  { id: 'mine', icon: HiOutlineGlobeAlt },
  { id: 'purchased', icon: HiOutlineShoppingCart },
  { id: 'shared', icon: HiOutlineUserGroup },
];

/**
 * List page cho Landing Pages admin.
 *
 * Tabs:
 *   - mine:      Tự tạo (admin/landing-pages CRUD + share)
 *   - purchased: Đã mua từ marketplace (marketplace purchases)
 *   - shared:    Được người khác chia sẻ trong hệ thống
 */
export default function LandingPagesAdminPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();

  const [activeTab, setActiveTab] = useState('mine');

  // Mine tab state
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statsPack, setStatsPack] = useState({ filters: {}, rows: [] });

  // Purchased tab state
  const [purchasedRows, setPurchasedRows] = useState([]);
  const [purchasedLoading, setPurchasedLoading] = useState(false);

  // Shared tab state
  const [sharedRows, setSharedRows] = useState([]);
  const [sharedLoading, setSharedLoading] = useState(false);

  // Share modal state
  const [sharingLandingPage, setSharingLandingPage] = useState(null);

  // Marketplace publish modal state
  const [publishingLandingPage, setPublishingLandingPage] = useState(null);

  // Delete modal state
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Search filter
  const [search, setSearch] = useState('');
  const viewMode = import.meta.env.MODE === 'test' ? 'table' : 'cards';
  const [duplicatingId, setDuplicatingId] = useState(null);

  const lpBasePath = '/landing';

  // Nếu AiChatbot điều hướng sang đây với aiDraft → chuyển tiếp sang canvas new route.
  useEffect(() => {
    const aiDraft = location.state?.aiDraft;
    if (!aiDraft) return;
    navigate('/landing/new', {
      state: { aiDraft },
      replace: true,
    });
    window.history.replaceState({}, '');
  }, [location.state, navigate]);

  const reloadMine = useCallback(async () => {
    setLoading(true);
    try {
      const [list, d] = await Promise.all([
        fetchLandingPagesAdminList(),
        fetchLandingPagesDashboardStats({ allTime: 1 }),
      ]);
      setRows(list);
      setStatsPack(d);
    } catch (e) {
      toast.error(e?.response?.data?.message || t('landingPagesAdmin.loadFailed'));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reloadPurchased = useCallback(async () => {
    setPurchasedLoading(true);
    try {
      const res = await marketplaceService.getMyPurchases({
        resourceType: 'landing_page',
        limit: 100,
      });
      // Backend returns { data: purchases[], pagination: {...} }
      const data = res.data?.data;
      setPurchasedRows(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error('Load purchased landing pages error:', e);
      toast.error(t('landingPagesAdmin.loadFailed'));
      setPurchasedRows([]);
    } finally {
      setPurchasedLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reloadShared = useCallback(async () => {
    setSharedLoading(true);
    try {
      const res = await marketplaceService.getLandingPagesSharedWithMe({ limit: 100 });
      const data = res.data?.data;
      setSharedRows(data?.items || []);
    } catch (e) {
      console.error('Load shared landing pages error:', e);
      toast.error(t('landingPagesAdmin.loadFailed'));
      setSharedRows([]);
    } finally {
      setSharedLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (activeTab === 'mine') reloadMine();
    else if (activeTab === 'purchased') reloadPurchased();
    else if (activeTab === 'shared') reloadShared();
  }, [activeTab, reloadMine, reloadPurchased, reloadShared]);

  const statsBySlug = useMemo(() => {
    const m = new Map();
    for (const r of statsPack.rows || []) {
      if (r?.slug) m.set(String(r.slug), r);
    }
    return m;
  }, [statsPack.rows]);

  const tableRows = useMemo(() => {
    return rows.map((r) => {
      const st = statsBySlug.get(r.slug) || {};
      // `customDomainHostname` của API quản trị cũng chứa `<slug>.founderai.biz` của trang dùng tên miền MIỄN PHÍ (cùng bảng
      // landing_page_domains) — chỉ hostname KHÔNG thuộc hệ thống mới là tên miền riêng (nhãn "Sub"/"Apex").
      const customHostname = getCustomHostname(r);
      const isCustom = r.domainType === 'custom' || Boolean(customHostname);
      const cleanSlug = r.slug && String(r.slug).trim() && String(r.slug).trim() !== 'null' ? String(r.slug).trim() : '';
      const domain = customHostname || (cleanSlug ? `${cleanSlug}.${BASE_DOMAIN}` : '');
      return {
        ...r,
        slug: cleanSlug,
        viewCount: Number(st.viewCount || 0),
        clickCount: Number(st.clickCount || 0),
        submitCount: Number(st.submitCount || 0),
        displayDomain: domain,
        isCustomDomain: isCustom,
        isApexDomain: Boolean(r.customDomainIsApex),
      };
    });
  }, [rows, statsBySlug]);

  const normalizedSearch = search.trim().toLowerCase();

  const filteredMineRows = useMemo(() => {
    if (!normalizedSearch) return tableRows;
    return tableRows.filter((r) =>
      (r.title || '').toLowerCase().includes(normalizedSearch) ||
      (r.slug || '').toLowerCase().includes(normalizedSearch) ||
      (r.displayDomain || '').toLowerCase().includes(normalizedSearch)
    );
  }, [tableRows, normalizedSearch]);

  const filteredPurchasedRows = useMemo(() => {
    if (!normalizedSearch) return purchasedRows;
    return purchasedRows.filter((p) => {
      const title = p.title || p.listingTitle || p.listing?.title || '';
      const seller = p.seller_name || p.seller?.fullName || p.seller?.name || p.sellerName || '';
      return title.toLowerCase().includes(normalizedSearch) || seller.toLowerCase().includes(normalizedSearch);
    });
  }, [purchasedRows, normalizedSearch]);

  const filteredSharedRows = useMemo(() => {
    if (!normalizedSearch) return sharedRows;
    return sharedRows.filter((s) => {
      const title = s.title || '';
      const email = s.sharedBy?.email || '';
      const name = s.sharedBy?.name || '';
      const domain = getCustomHostname(s) || `${s.slug}.${BASE_DOMAIN}`;
      return (
        title.toLowerCase().includes(normalizedSearch) ||
        email.toLowerCase().includes(normalizedSearch) ||
        name.toLowerCase().includes(normalizedSearch) ||
        domain.toLowerCase().includes(normalizedSearch)
      );
    });
  }, [sharedRows, normalizedSearch]);

  const openCreate = () => {
    navigate(`${lpBasePath}/new`);
  };

  const openEdit = (row) => {
    if (!row?.id) {
      toast.error('ID landing page không hợp lệ');
      return;
    }
    navigate(`${lpBasePath}/${row.id}`);
  };

  const handleDuplicate = async (row) => {
    if (!row?.id) return;
    try {
      setDuplicatingId(row.id);
      const created = await duplicateLandingPageAdmin(row.id);
      toast.success(`Đã nhân bản thành "${created.title || created.slug}"`);
      reloadMine();
    } catch (e) {
      toast.error(e?.response?.data?.message || e?.message || 'Không thể nhân bản trang');
    } finally {
      setDuplicatingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget?.id) return;
    setIsDeleting(true);
    try {
      await deleteLandingPageAdmin(deleteTarget.id);
      toast.success(t('landingPagesAdmin.deleted'));
      setDeleteTarget(null);
      reloadMine();
    } catch (e) {
      toast.error(e?.response?.data?.message || t('landingPagesAdmin.deleteFailed'));
    } finally {
      setIsDeleting(false);
    }
  };

  const copyToClipboard = (text, msg) => {
    navigator.clipboard.writeText(text).then(() => toast.success(msg || 'Đã copy'));
  };

  const getPublicUrl = (r) => {
    const customHostname = getCustomHostname(r);
    if (customHostname) {
      return `https://${customHostname}`;
    }
    const cleanSlug = r?.slug && String(r.slug).trim() && String(r.slug).trim() !== 'null' ? String(r.slug).trim() : '';
    return cleanSlug ? `https://${cleanSlug}.${BASE_DOMAIN}` : '';
  };

  const renderMineTab = () => {
    if (loading) {
      return (
        <div className="flex flex-col items-center justify-center py-16 gap-3">
          <div className="w-7 h-7 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-slate-500 font-medium">Đang tải danh sách trang đích…</p>
        </div>
      );
    }
    if (filteredMineRows.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center py-16 text-center px-4">
          <div className="w-14 h-14 rounded-2xl bg-orange-50 dark:bg-orange-950/30 border border-orange-200/60 dark:border-orange-800 flex items-center justify-center text-orange-400 mb-3 shadow-xs">
            <HiOutlineGlobeAlt className="w-7 h-7" />
          </div>
          <p className="text-sm font-semibold text-slate-700 dark:text-dk-text">
            {search ? 'Không tìm thấy trang đích nào khớp bộ lọc' : t('landingPagesAdmin.tabMineEmpty')}
          </p>
          <p className="text-xs text-slate-400 dark:text-dk-muted mt-1 max-w-sm leading-relaxed">
            {search ? 'Thử xóa từ khóa tìm kiếm hoặc kiểm tra lại tên miền.' : 'Bấm "+ Tạo trang đích" ở trên để thiết kế trang đích mới.'}
          </p>
          {!search && (
            <button
              type="button"
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-xs font-semibold shadow-xs transition-all"
              onClick={openCreate}
            >
              <HiOutlinePlus className="w-4 h-4" />
              {t('landingPagesAdmin.createNew')}
            </button>
          )}
        </div>
      );
    }
    if (viewMode === 'cards') {
      return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredMineRows.map((r) => {
            const views = Number(r.viewCount || 0);
            const submits = Number(r.submitCount || 0);
            const publicUrl = getPublicUrl(r);
            return (
              <div
                key={r.id}
                className="flex flex-col justify-between rounded-2xl border border-[#ECE6DC] bg-white p-4 shadow-2xs transition-all hover:border-[#F5CBB6] hover:shadow-sm dark:border-dk-border dark:bg-dk-surface"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-semibold text-sm text-[#2C2825] dark:text-dk-text line-clamp-1">
                        {r.title || 'Trang chưa đặt tên'}
                      </h3>
                      {r.slug && (
                        <p className="text-[11px] font-mono text-[#8A8177] dark:text-dk-muted mt-0.5 truncate">/{r.slug}</p>
                      )}
                    </div>
                    {r.isPublished ? (
                      <span className="inline-flex shrink-0 items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        Đang bật
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#F3EFE8] dark:bg-dk-raised text-[#66625B] dark:text-dk-text2 border border-[#E5DDD0] dark:border-dk-border">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#A89E92]" />
                        Bản nháp
                      </span>
                    )}
                  </div>

                  <div className="mt-3 flex items-center gap-1.5 flex-wrap">
                    {r.displayDomain ? (
                      <>
                        <code
                          className={`font-mono text-[11px] px-2 py-0.5 rounded-md border truncate max-w-[200px] ${
                            r.isCustomDomain
                              ? 'bg-[#FFF4EE] dark:bg-orange-950/40 text-[#B84312] dark:text-orange-300 border-[#F5CBB6] dark:border-orange-800/60'
                              : 'bg-[#FBF8F3] dark:bg-dk-raised text-[#57514A] dark:text-dk-text border-[#ECE6DC] dark:border-dk-border'
                          }`}
                        >
                          {r.displayDomain}
                        </code>
                        {r.isCustomDomain && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#FFF4EE] dark:bg-orange-950/40 text-[#E85A1B] dark:text-orange-300 border border-[#F5CBB6] dark:border-orange-800/60">
                            {r.isApexDomain ? 'Apex' : 'Sub'}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => copyToClipboard(publicUrl, 'Đã sao chép đường dẫn')}
                          className="p-1 rounded-lg text-[#8A8177] hover:text-[#2C2825] hover:bg-[#F3EFE8] dark:hover:bg-dk-raised transition-colors"
                          title="Sao chép đường dẫn"
                        >
                          <HiOutlineClipboard className="w-3.5 h-3.5" />
                        </button>
                        <a
                          href={publicUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1 rounded-lg text-[#8A8177] hover:text-[#E85A1B] hover:bg-[#FFF4EE] dark:hover:bg-orange-950/30 transition-colors"
                          title="Mở trong tab mới"
                        >
                          <HiOutlineExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </>
                    ) : (
                      <span className="text-[11px] italic text-[#8A8177] dark:text-dk-muted">
                        Chưa đặt đường dẫn — bấm Sửa để xuất bản
                      </span>
                    )}
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-[#F0EAE0] bg-[#FBF8F3]/70 p-2.5 text-center dark:border-dk-border dark:bg-dk-inset/60">
                    <div>
                      <div className="text-[10px] text-[#78726A] dark:text-dk-muted">{t('landingPagesAdmin.views')}</div>
                      <div className="text-xs font-bold tabular-nums text-[#2C2825] dark:text-dk-text">{views.toLocaleString('vi-VN')}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#78726A] dark:text-dk-muted">Khách để lại thông tin</div>
                      <div className="text-xs font-bold tabular-nums text-[#E85A1B] dark:text-orange-400">{submits.toLocaleString('vi-VN')}</div>
                    </div>
                  </div>
                </div>

                <div className="mt-3.5 flex items-center justify-between gap-1.5 border-t border-[#F0EAE0] pt-3 dark:border-dk-border">
                  <button
                    type="button"
                    onClick={() => openEdit(r)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF4EE] px-3.5 py-1.5 text-xs font-semibold text-[#E85A1B] hover:bg-[#FFE9DC] dark:bg-orange-950/30 dark:text-orange-300 transition-colors"
                  >
                    <HiOutlinePencil className="w-3.5 h-3.5" />
                    <span>{t('common.edit')}</span>
                  </button>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={duplicatingId === r.id}
                      onClick={() => handleDuplicate(r)}
                      className="p-1.5 rounded-lg text-[#78726A] hover:text-[#E85A1B] hover:bg-[#FFF4EE] dark:hover:bg-dk-raised transition-colors disabled:opacity-50"
                      title="Nhân bản trang"
                    >
                      <HiOutlineDuplicate className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      className="p-1.5 rounded-lg text-[#78726A] hover:text-[#E85A1B] hover:bg-[#FFF4EE] dark:hover:bg-dk-raised transition-colors"
                      title="Chia sẻ"
                      onClick={() => setSharingLandingPage(r)}
                    >
                      <HiOutlineShare className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      className="p-1.5 rounded-lg text-[#78726A] hover:text-[#E85A1B] hover:bg-[#FFF4EE] dark:hover:bg-dk-raised transition-colors"
                      title={t('landingPagesAdmin.publishToMarketplace')}
                      onClick={() => setPublishingLandingPage(r)}
                    >
                      <HiOutlineShoppingCart className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      className="p-1.5 rounded-lg text-[#78726A] hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                      title={t('common.delete')}
                      onClick={() => setDeleteTarget(r)}
                    >
                      <HiOutlineTrash className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      );
    }
    return (
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-100 dark:divide-dk-border">
          <thead className="bg-slate-50/80 dark:bg-dk-raised/60">
            <tr>
              <th className="px-6 py-3.5 text-left text-[11px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider">{t('landingPagesAdmin.titleCol')}</th>
              <th className="px-6 py-3.5 text-left text-[11px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider">{t('landingPagesAdmin.domainCol') || 'Domain'}</th>
              <th className="px-6 py-3.5 text-left text-[11px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider">{t('landingPagesAdmin.published')}</th>
              <th className="px-4 py-3.5 text-right text-[11px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider tabular-nums">{t('landingPagesAdmin.views')}</th>
              <th className="px-4 py-3.5 text-right text-[11px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider tabular-nums">{t('landingPagesAdmin.clicks')}</th>
              <th className="px-4 py-3.5 text-right text-[11px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider tabular-nums">{t('landingPagesAdmin.forms')}</th>
              <th className="px-6 py-3.5 text-left text-[11px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider">{t('landingPagesAdmin.updated')}</th>
              <th className="px-6 py-3.5 text-right text-[11px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider">{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody className="bg-white dark:bg-dk-surface divide-y divide-slate-100 dark:divide-dk-border">
            {filteredMineRows.map((r) => (
              <tr
                key={r.id}
                className="hover:bg-slate-50/70 dark:hover:bg-dk-raised/50 transition-colors"
              >
                <td className="px-6 py-4">
                  <div className="font-semibold text-sm text-slate-900 dark:text-dk-text line-clamp-1">{r.title || '—'}</div>
                  <div className="text-xs text-slate-400 dark:text-dk-muted font-mono mt-0.5">{r.slug}</div>
                </td>
                <td className="px-6 py-4">
                  <div className="flex items-center gap-2 flex-wrap">
                    <code
                      className={`font-mono text-xs px-2 py-0.5 rounded-md border ${
                        r.isCustomDomain
                          ? 'bg-[#FFF4EE] dark:bg-orange-950 text-[#B84312] dark:text-orange-300 border-[#F5CBB6] dark:border-orange-800/60'
                          : 'bg-slate-100 dark:bg-dk-raised text-slate-700 dark:text-dk-text border-slate-200 dark:border-dk-border'
                      }`}
                    >
                      {r.displayDomain}
                    </code>
                    {r.isCustomDomain && (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-semibold bg-[#FFF4EE] dark:bg-orange-950 text-[#E85A1B] dark:text-orange-300 border border-[#F5CBB6] dark:border-orange-800/60">
                        {r.isApexDomain ? 'Apex' : 'Sub'}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => copyToClipboard(getPublicUrl(r), 'Đã copy URL')}
                      className="p-1 rounded-lg text-slate-400 dark:text-dk-muted hover:text-slate-600 dark:hover:text-dk-text hover:bg-slate-100 dark:hover:bg-dk-raised transition-colors"
                      title="Copy URL"
                    >
                      <HiOutlineClipboard className="w-3.5 h-3.5" />
                    </button>
                    <a
                      href={getPublicUrl(r)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1 rounded-lg text-slate-400 dark:text-dk-muted hover:text-orange-600 dark:hover:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-950/30 transition-colors"
                      title="Mở trong tab mới"
                    >
                      <HiOutlineExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  {r.isPublished ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800 shadow-2xs">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      {t('common.yes')}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 dark:bg-dk-raised text-slate-600 dark:text-dk-text border border-slate-200 dark:border-dk-border shadow-2xs">
                      <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                      {t('common.no')}
                    </span>
                  )}
                </td>
                <td className="px-4 py-4 whitespace-nowrap text-right text-xs font-semibold tabular-nums text-slate-700 dark:text-dk-text">
                  {Number(r.viewCount || 0).toLocaleString('vi-VN')}
                </td>
                <td className="px-4 py-4 whitespace-nowrap text-right text-xs font-semibold tabular-nums text-slate-700 dark:text-dk-text">
                  {Number(r.clickCount || 0).toLocaleString('vi-VN')}
                </td>
                <td className="px-4 py-4 whitespace-nowrap text-right text-xs font-semibold tabular-nums text-slate-700 dark:text-dk-text">
                  {Number(r.submitCount || 0).toLocaleString('vi-VN')}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-xs text-slate-500 dark:text-dk-text2">
                  {r.updatedAt ? new Date(r.updatedAt).toLocaleDateString('vi-VN') + ' ' + new Date(r.updatedAt).toLocaleTimeString('vi-VN') : '—'}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-right text-sm">
                  <div className="flex items-center justify-end gap-1">
                    <button
                      type="button"
                      className="p-1.5 rounded-lg text-slate-400 dark:text-dk-muted hover:text-orange-600 dark:hover:text-orange-400 hover:bg-orange-50 dark:hover:bg-dk-raised transition-colors"
                      title="Chia sẻ"
                      onClick={() => setSharingLandingPage(r)}
                    >
                      <HiOutlineShare className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      className="p-1.5 rounded-lg text-slate-400 dark:text-dk-muted hover:text-orange-600 dark:hover:text-orange-400 hover:bg-orange-50 dark:hover:bg-dk-raised transition-colors"
                      title={t('landingPagesAdmin.publishToMarketplace')}
                      onClick={() => setPublishingLandingPage(r)}
                    >
                      <HiOutlineShoppingCart className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      className="p-1.5 rounded-lg text-slate-400 dark:text-dk-muted hover:text-orange-600 dark:hover:text-orange-400 hover:bg-orange-50 dark:hover:bg-dk-raised transition-colors"
                      title={t('common.edit')}
                      onClick={() => openEdit(r)}
                    >
                      <HiOutlinePencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      className="p-1.5 rounded-lg text-slate-400 dark:text-dk-muted hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                      title={t('common.delete')}
                      onClick={() => setDeleteTarget(r)}
                    >
                      <HiOutlineTrash className="w-4 h-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const renderPurchasedTab = () => {
    if (purchasedLoading) {
      return (
        <div className="flex flex-col items-center justify-center py-16 gap-3">
          <div className="w-7 h-7 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-slate-500 dark:text-dk-text2 font-medium">Đang tải danh sách trang đích đã mua…</p>
        </div>
      );
    }
    if (filteredPurchasedRows.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center py-16 text-center px-4">
          <div className="w-14 h-14 rounded-2xl bg-orange-50 dark:bg-orange-950/30 border border-orange-200/60 dark:border-orange-800/40 flex items-center justify-center text-orange-400 mb-3 shadow-xs">
            <HiOutlineShoppingCart className="w-7 h-7" />
          </div>
          <p className="text-sm font-semibold text-slate-700 dark:text-dk-text">
            {search ? 'Không tìm thấy trang đích đã mua nào khớp bộ lọc' : t('landingPagesAdmin.tabPurchasedEmpty')}
          </p>
        </div>
      );
    }
    return (
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-100 dark:divide-dk-border">
          <thead className="bg-slate-50/80 dark:bg-dk-raised/60">
            <tr>
              <th className="px-6 py-3.5 text-left text-[11px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider">{t('landingPagesAdmin.titleCol')}</th>
              <th className="px-6 py-3.5 text-left text-[11px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider">Người bán</th>
              <th className="px-6 py-3.5 text-left text-[11px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider">Giá</th>
              <th className="px-6 py-3.5 text-left text-[11px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider">Ngày mua</th>
              <th className="px-6 py-3.5 text-right text-[11px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider">{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody className="bg-white dark:bg-dk-surface divide-y divide-slate-100 dark:divide-dk-border">
            {filteredPurchasedRows.map((p) => (
              <tr key={p.id || p.listingId || p.listing_id} className="hover:bg-slate-50/70 dark:hover:bg-dk-raised/40 transition-colors">
                <td className="px-6 py-4 font-semibold text-sm text-slate-900 dark:text-dk-text">
                  {p.title || p.listingTitle || p.listing?.title || '—'}
                </td>
                <td className="px-6 py-4 text-xs text-slate-600 dark:text-dk-text">
                  {p.seller_name || p.seller?.fullName || p.seller?.name || p.sellerName || '—'}
                </td>
                <td className="px-6 py-4 text-xs font-semibold text-orange-600 dark:text-orange-400">
                  {t('landingPagesAdmin.purchasedPrice', { price: p.price_credits ?? p.priceCredits ?? p.price ?? 0 })}
                </td>
                <td className="px-6 py-4 text-xs text-slate-500 dark:text-dk-text2">
                  {p.purchased_at || p.purchasedAt
                    ? new Date(p.purchased_at || p.purchasedAt).toLocaleDateString('vi-VN') + ' ' + new Date(p.purchased_at || p.purchasedAt).toLocaleTimeString('vi-VN')
                    : '—'}
                </td>
                <td className="px-6 py-4 text-right">
                  <a
                    href={p.publicUrl || getPublicUrl(p)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-orange-600 dark:hover:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-950/30 inline-flex transition-colors"
                    title="Xem"
                  >
                    <HiOutlineExternalLink className="w-4 h-4" />
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const renderSharedTab = () => {
    if (sharedLoading) {
      return (
        <div className="flex flex-col items-center justify-center py-16 gap-3">
          <div className="w-7 h-7 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-slate-500 dark:text-dk-text2 font-medium">Đang tải danh sách trang đích được chia sẻ…</p>
        </div>
      );
    }
    if (filteredSharedRows.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center py-16 text-center px-4">
          <div className="w-14 h-14 rounded-2xl bg-orange-50 dark:bg-orange-950/30 border border-orange-200/60 dark:border-orange-800/40 flex items-center justify-center text-orange-400 mb-3 shadow-xs">
            <HiOutlineUserGroup className="w-7 h-7" />
          </div>
          <p className="text-sm font-semibold text-slate-700 dark:text-dk-text">
            {search ? 'Không tìm thấy trang đích được chia sẻ nào khớp bộ lọc' : t('landingPagesAdmin.tabSharedEmpty')}
          </p>
        </div>
      );
    }
    return (
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-100 dark:divide-dk-border">
          <thead className="bg-slate-50/80 dark:bg-dk-raised/60">
            <tr>
              <th className="px-6 py-3.5 text-left text-[11px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider">{t('landingPagesAdmin.titleCol')}</th>
              <th className="px-6 py-3.5 text-left text-[11px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider">{t('landingPagesAdmin.domainCol') || 'Domain'}</th>
              <th className="px-6 py-3.5 text-left text-[11px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider">Chia sẻ bởi</th>
              <th className="px-6 py-3.5 text-left text-[11px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider">{t('landingPagesAdmin.published')}</th>
              <th className="px-6 py-3.5 text-right text-[11px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider">{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody className="bg-white dark:bg-dk-surface divide-y divide-slate-100 dark:divide-dk-border">
            {filteredSharedRows.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-dk-raised/40 transition-colors">
                <td className="px-6 py-4">
                  <div className="font-semibold text-sm text-slate-900 dark:text-dk-text">{s.title || '—'}</div>
                  <div className="text-xs text-slate-400 dark:text-dk-muted mt-0.5">
                    {t('landingPagesAdmin.sharedBy', { name: s.sharedBy?.name || s.sharedBy?.email || '—' })}
                  </div>
                </td>
                <td className="px-6 py-4">
                  <code className="font-mono text-xs px-2 py-0.5 rounded-md border bg-orange-50 dark:bg-orange-950/30 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800/40">
                    {getCustomHostname(s) || `${s.slug}.${BASE_DOMAIN}`}
                  </code>
                </td>
                <td className="px-6 py-4 text-xs text-slate-600 dark:text-dk-text">
                  {s.sharedBy?.email || '—'}
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  {s.isPublished ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/40 shadow-2xs">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      {t('common.yes')}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 dark:bg-dk-raised text-slate-600 dark:text-dk-text border border-slate-200 dark:border-dk-border shadow-2xs">
                      <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                      {t('common.no')}
                    </span>
                  )}
                </td>
                <td className="px-6 py-4 text-right">
                  <a
                    href={s.publicUrl || getPublicUrl(s)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-orange-600 dark:hover:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-950/30 inline-flex transition-colors"
                    title="Xem"
                  >
                    <HiOutlineExternalLink className="w-4 h-4" />
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={HiOutlineGlobeAlt}
        title={t('landingPagesAdmin.title')}
        subtitle="Tạo trang giới thiệu sản phẩm hoặc nhận đăng ký khách hàng — tự động có đường dẫn riêng để chia sẻ."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-raised hover:bg-[#FBF8F3] dark:hover:bg-dk-strong text-xs font-semibold text-[#2C2825] dark:text-dk-text transition-colors"
              onClick={() => {
                if (activeTab === 'mine') reloadMine();
                else if (activeTab === 'purchased') reloadPurchased();
                else reloadShared();
              }}
              disabled={loading || purchasedLoading || sharedLoading}
            >
              <HiOutlineRefresh className="w-4 h-4" />
              <span>{t('landingPagesAdmin.reload')}</span>
            </button>
            {activeTab === 'mine' && (
              <button
                type="button"
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors shrink-0"
                onClick={openCreate}
              >
                <HiOutlinePlus className="w-4 h-4" />
                <span>{t('landingPagesAdmin.createNew')}</span>
              </button>
            )}
          </div>
        }
      />

      {/* ── Toolbar: Sub-tabs Pills & Search (trực tiếp trên nền kem, bỏ khung trắng bọc thừa) ── */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Sub-tabs switcher */}
        <div className="inline-flex rounded-full bg-[#EFEAE1] dark:bg-dk-raised p-1 border border-[#E5DDD0] dark:border-dk-border/80 shrink-0">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            const Icon = tab.icon;
            const label =
              tab.id === 'mine'
                ? t('landingPagesAdmin.tabMine')
                : tab.id === 'purchased'
                  ? t('landingPagesAdmin.tabPurchased')
                  : t('landingPagesAdmin.tabShared');
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-full transition-all ${
                  isActive
                    ? 'bg-white dark:bg-dk-surface text-[#E85A1B] dark:text-orange-400 border border-[#F5CBB6] dark:border-orange-800/60 shadow-2xs'
                    : 'text-[#57514A] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Live Search Input */}
        <div className="flex items-center gap-2 flex-1 sm:justify-end">
          <div className="relative flex-1 sm:max-w-xs">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#8A8177]">
              <HiOutlineSearch className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo tên hoặc đường dẫn…"
              className="w-full pl-9 pr-8 py-2 text-xs bg-white dark:bg-dk-surface border border-[#E5DDD0] dark:border-dk-border rounded-full focus:outline-none focus:border-[#E85A1B] focus:ring-2 focus:ring-[#E85A1B]/15 transition-all placeholder:text-[#8A8177] dark:placeholder:text-dk-muted text-[#2C2825] dark:text-dk-text"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-dk-text"
              >
                <HiOutlineX className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Content: Thẻ nằm trực tiếp trên nền kem (không hộp lồng hộp), bảng giữ khung trắng gọn ── */}
      {activeTab === 'mine' && viewMode === 'cards' ? (
        <div>{renderMineTab()}</div>
      ) : (
        <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface shadow-2xs overflow-hidden">
          {activeTab === 'mine' && renderMineTab()}
          {activeTab === 'purchased' && renderPurchasedTab()}
          {activeTab === 'shared' && renderSharedTab()}
        </div>
      )}

      <LandingPageShareModal
        landingPage={sharingLandingPage}
        open={Boolean(sharingLandingPage)}
        onClose={() => setSharingLandingPage(null)}
        onChanged={reloadMine}
      />
      <LandingPageMarketplaceModal
        landingPage={publishingLandingPage}
        open={Boolean(publishingLandingPage)}
        onClose={() => setPublishingLandingPage(null)}
        onSuccess={() => {
          toast.success(t('landingPagesAdmin.publishSuccess'));
        }}
      />
      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title={t('landingPagesAdmin.confirmDelete') || 'Xóa trang đích'}
        message={
          deleteTarget
            ? `Bạn có chắc chắn muốn xóa trang đích "${deleteTarget.title || deleteTarget.slug}"? Thao tác này không thể hoàn tác.`
            : ''
        }
        confirmText={t('common.delete') || 'Xóa'}
        cancelText={t('common.cancel') || 'Hủy'}
        isLoading={isDeleting}
        isDanger
      />
    </div>
  );
}
