import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  HiOutlineExternalLink,
  HiOutlineEye,
  HiOutlineNewspaper,
  HiOutlinePencil,
  HiOutlinePlus,
  HiOutlineRefresh,
  HiOutlineStar,
  HiOutlineTrash,
  HiOutlineCheckCircle,
  HiStar,
} from 'react-icons/hi';
import PageContainer from '../../components/common/PageContainer';
import ConfirmModal from '../../components/common/ConfirmModal';
import Skeleton from '../../components/common/Skeleton';
import { CopyButton } from '../../components/animate-ui/buttons/CopyButton';
import { Tabs, TabsList, TabsTrigger } from '../../components/animate-ui/primitives/Tabs';
import {
  AdminFilterToolbar,
  AdminInspectorSheet,
  AdminKpiCard,
} from '../../features/admin/components/kit';
import { useI18n } from '../../i18n';
import {
  adminDeleteNews,
  adminGetNews,
  adminListNews,
  adminUpdateNews,
  estimateReadingMinutes,
  formatNewsDate,
  getNewsCategoryMeta,
  NEWS_CATEGORIES,
} from '../../services/news.service';

const PAGE_SIZE = 15;

export default function AdminNewsPage() {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('all');
  const [category, setCategory] = useState('all');
  const [q, setQ] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [previewItem, setPreviewItem] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminListNews({
        status: status !== 'all' ? status : undefined,
        category: category !== 'all' ? category : undefined,
        q: q.trim() || undefined,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
      });
      const data = res?.data?.result || {};
      setItems(data.items || []);
      setTotal(data.total || 0);
    } catch (err) {
      toast.error(err?.response?.data?.message || t('news.admin.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [status, category, q, page, t]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    setPage(1);
  }, [status, category, q]);

  const stats = useMemo(() => {
    const published = items.filter((i) => i.status === 'published').length;
    const featured = items.filter((i) => i.is_featured).length;
    const views = items.reduce((sum, i) => sum + Number(i.view_count || 0), 0);
    return { published, featured, views };
  }, [items]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const handleToggleStatus = async (item) => {
    const nextStatus = item.status === 'published' ? 'draft' : 'published';
    setBusyId(item.id);
    try {
      await adminUpdateNews(item.id, { status: nextStatus });
      toast.success(nextStatus === 'published' ? t('news.admin.publishedToast') : t('news.admin.draftToast'));
      loadList();
    } catch (err) {
      toast.error(err?.response?.data?.message || t('news.admin.updateFailed'));
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleFeatured = async (item) => {
    setBusyId(item.id);
    try {
      await adminUpdateNews(item.id, { is_featured: !item.is_featured });
      toast.success(!item.is_featured ? t('news.admin.featuredToast') : t('news.admin.unfeaturedToast'));
      loadList();
    } catch (err) {
      toast.error(err?.response?.data?.message || t('news.admin.updateFailed'));
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setBusyId(target.id);
    try {
      await adminDeleteNews(target.id);
      toast.success(t('news.admin.deleted'));
      if (previewItem?.id === target.id) setPreviewItem(null);
      loadList();
    } catch (err) {
      toast.error(err?.response?.data?.message || t('news.admin.deleteFailed'));
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenPreview = async (item) => {
    setPreviewItem(item);
    setPreviewLoading(true);
    try {
      const res = await adminGetNews(item.id);
      if (res?.data?.result) {
        setPreviewItem(res.data.result);
      }
    } catch {
      // Fallback to list item data
    } finally {
      setPreviewLoading(false);
    }
  };

  const publicUrlFor = (slug) =>
    typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}/tin-tuc/${slug}`
      : `/tin-tuc/${slug}`;

  return (
    <PageContainer
      title={t('news.admin.title')}
      subtitle={t('news.admin.subtitle', { total })}
      icon={HiOutlineNewspaper}
      actions={(
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadList}
            disabled={loading}
            className="btn btn-secondary inline-flex items-center gap-1.5 text-xs"
          >
            <HiOutlineRefresh className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
          <a
            href="/tin-tuc"
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-secondary inline-flex items-center gap-1.5 text-xs"
          >
            <HiOutlineExternalLink className="w-4 h-4" />
            <span>{t('news.admin.viewPublic')}</span>
          </a>
          <button
            type="button"
            onClick={() => navigate('/admin/news/new')}
            className="btn btn-primary inline-flex items-center gap-1.5 text-xs"
          >
            <HiOutlinePlus className="w-4 h-4" />
            <span>{t('news.admin.createButton')}</span>
          </button>
        </div>
      )}
    >
      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <AdminKpiCard
          icon={HiOutlineNewspaper}
          label="Tổng bài viết (theo bộ lọc)"
          numericValue={total}
          color="text-primary-600 dark:text-primary-400"
          bg="bg-primary-50 dark:bg-primary-950/40"
        />
        <AdminKpiCard
          icon={HiOutlineCheckCircle}
          label="Đã xuất bản (trang hiện tại)"
          numericValue={stats.published}
          sub={`${stats.featured} bài nổi bật`}
          color="text-emerald-600 dark:text-emerald-400"
          bg="bg-emerald-50 dark:bg-emerald-950/40"
        />
        <AdminKpiCard
          icon={HiOutlineEye}
          label="Tổng lượt đọc (trang hiện tại)"
          numericValue={stats.views}
          color="text-blue-600 dark:text-blue-400"
          bg="bg-blue-50 dark:bg-blue-950/40"
        />
      </div>

      {/* Filters & Status Tabs */}
      <AdminFilterToolbar
        searchValue={q}
        onSearchChange={setQ}
        searchPlaceholder={t('news.admin.searchPlaceholder')}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <Tabs value={status} onValueChange={setStatus} className="w-auto">
              <TabsList>
                <TabsTrigger value="all">{t('news.admin.allStatuses')}</TabsTrigger>
                <TabsTrigger value="published">{t('news.admin.published')}</TabsTrigger>
                <TabsTrigger value="draft">{t('news.admin.draft')}</TabsTrigger>
              </TabsList>
            </Tabs>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="input md:w-48 text-sm py-1.5"
            >
              {NEWS_CATEGORIES.map((cat) => (
                <option key={cat.key} value={cat.key}>{t(`news.categories.${cat.key}`)}</option>
              ))}
            </select>
          </div>
        }
      />

      {/* Table */}
      <div className="bg-white dark:bg-dk-surface rounded-xl border border-gray-200 dark:border-dk-border overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            <Skeleton className="h-12 rounded-xl" />
            <Skeleton className="h-12 rounded-xl" />
            <Skeleton className="h-12 rounded-xl" />
            <Skeleton className="h-12 rounded-xl" />
          </div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center">
            <HiOutlineNewspaper className="w-10 h-10 text-gray-300 dark:text-dk-muted mx-auto mb-3" />
            <p className="text-sm font-medium text-gray-700 dark:text-dk-text mb-1">{t('news.admin.emptyTitle')}</p>
            <p className="text-xs text-gray-500 dark:text-dk-text2 mb-4">{t('news.admin.emptyDesc')}</p>
            <button
              type="button"
              onClick={() => navigate('/admin/news/new')}
              className="btn btn-primary text-xs inline-flex items-center gap-1.5"
            >
              <HiOutlinePlus className="w-4 h-4" />
              <span>{t('news.admin.createButton')}</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 dark:border-dk-border bg-gray-50/70 dark:bg-dk-raised text-xs font-semibold text-gray-500 dark:text-dk-text2 uppercase">
                  <th className="py-3 px-4">{t('news.admin.colArticle')}</th>
                  <th className="py-3 px-4">{t('news.admin.colCategory')}</th>
                  <th className="py-3 px-4">{t('news.admin.colStatus')}</th>
                  <th className="py-3 px-4 text-center">{t('news.admin.colFeatured')}</th>
                  <th className="py-3 px-4 text-right">{t('news.admin.colViews')}</th>
                  <th className="py-3 px-4">{t('news.admin.colPublishedAt')}</th>
                  <th className="py-3 px-4 text-right">{t('news.admin.colActions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-dk-border text-sm">
                {items.map((item) => {
                  const catMeta = getNewsCategoryMeta(item.category, t);
                  const isBusy = busyId === item.id;
                  return (
                    <tr key={item.id} className="hover:bg-gray-50/70 dark:hover:bg-dk-raised/40 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3 min-w-[240px]">
                          <img
                            src={item.cover_image_url || '/og-cover.png'}
                            alt=""
                            className="w-14 h-10 rounded-lg object-cover border border-gray-200 dark:border-dk-border shrink-0 bg-gray-100"
                          />
                          <div className="min-w-0">
                            <Link
                              to={`/admin/news/${item.id}`}
                              className="font-semibold text-gray-900 dark:text-dk-text hover:text-orange-600 dark:hover:text-orange-400 line-clamp-1"
                            >
                              {item.title}
                            </Link>
                            <div className="flex items-center gap-1.5 text-xs text-gray-400 dark:text-dk-muted">
                              <span className="truncate">/tin-tuc/{item.slug}</span>
                              <CopyButton
                                value={publicUrlFor(item.slug)}
                                size="sm"
                                className="h-5 px-1.5 text-[10px]"
                              />
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${catMeta.badgeClass}`}>
                          {catMeta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleStatus(item)}
                          className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                            item.status === 'published'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 hover:bg-emerald-200'
                              : 'bg-gray-100 text-gray-600 dark:bg-dk-raised dark:text-dk-text2 hover:bg-gray-200'
                          }`}
                        >
                          {item.status === 'published' ? t('news.admin.published') : t('news.admin.draft')}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleFeatured(item)}
                          title={item.is_featured ? t('news.admin.unfeaturedToast') : t('news.admin.featuredToast')}
                          className="p-1.5 rounded-lg hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors"
                        >
                          {item.is_featured ? (
                            <HiStar className="w-5 h-5 text-amber-500" />
                          ) : (
                            <HiOutlineStar className="w-5 h-5 text-gray-400" />
                          )}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-gray-600 dark:text-dk-text2">
                        {Number(item.view_count || 0).toLocaleString(locale === 'en' ? 'en-US' : 'vi-VN')}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs text-gray-500 dark:text-dk-text2">
                        {formatNewsDate(item.published_at || item.created_at, locale)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenPreview(item)}
                            className="p-1.5 rounded-lg text-gray-500 hover:text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-950/30"
                            title="Xem nhanh"
                          >
                            <HiOutlineEye className="w-4 h-4" />
                          </button>
                          {item.status === 'published' && (
                            <a
                              href={`/tin-tuc/${item.slug}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 rounded-lg text-gray-500 hover:text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-950/30"
                              title="Xem bài viết công khai"
                            >
                              <HiOutlineExternalLink className="w-4 h-4" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => navigate(`/admin/news/${item.id}`)}
                            className="p-1.5 rounded-lg text-gray-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                            title="Chỉnh sửa"
                          >
                            <HiOutlinePencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setDeleteTarget(item)}
                            className="p-1.5 rounded-lg text-gray-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                            title="Xoá"
                          >
                            <HiOutlineTrash className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-gray-100 dark:border-dk-border flex items-center justify-between text-sm text-gray-500 dark:text-dk-text2">
            <span>
              Trang {page} / {totalPages} ({total} bài viết)
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="btn btn-secondary px-3 py-1.5 text-xs disabled:opacity-40"
              >
                ← Trước
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="btn btn-secondary px-3 py-1.5 text-xs disabled:opacity-40"
              >
                Sau →
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Quick Preview Sheet */}
      <AdminInspectorSheet
        open={Boolean(previewItem)}
        onOpenChange={(open) => { if (!open) setPreviewItem(null); }}
        title={previewItem?.title || 'Xem trước bài viết'}
        subtitle={previewItem ? `/tin-tuc/${previewItem.slug} · ${estimateReadingMinutes(previewItem.body_html)} phút đọc` : ''}
        maxWidthClass="max-w-2xl"
        footer={
          previewItem && (
            <>
              <CopyButton
                value={publicUrlFor(previewItem.slug)}
                label="Copy link"
                copiedLabel="Đã chép"
              />
              <button
                type="button"
                onClick={() => {
                  const id = previewItem.id;
                  setPreviewItem(null);
                  navigate(`/admin/news/${id}`);
                }}
                className="btn btn-primary text-xs inline-flex items-center gap-1.5"
              >
                <HiOutlinePencil className="w-4 h-4" />
                Chỉnh sửa bài viết
              </button>
            </>
          )
        }
      >
        {previewItem && (
          <div className="space-y-4">
            {previewItem.cover_image_url && (
              <img
                src={previewItem.cover_image_url}
                alt={previewItem.title}
                className="w-full aspect-video object-cover rounded-xl border border-gray-200 dark:border-dk-border"
              />
            )}
            {previewItem.summary && (
              <p className="text-sm text-gray-600 dark:text-dk-text2 bg-gray-50 dark:bg-dk-inset p-3.5 rounded-xl border border-gray-100 dark:border-dk-border">
                {previewItem.summary}
              </p>
            )}
            {previewLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
                <Skeleton className="h-4 w-4/6" />
              </div>
            ) : previewItem.body_html ? (
              <div
                className="prose prose-sm max-w-none dark:prose-invert"
                dangerouslySetInnerHTML={{ __html: previewItem.body_html }}
              />
            ) : (
              <p className="text-sm text-gray-400 dark:text-dk-muted italic">Bài viết chưa có nội dung chi tiết.</p>
            )}
          </div>
        )}
      </AdminInspectorSheet>

      {/* Confirm Delete Modal */}
      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Xoá bài viết?"
        message={deleteTarget ? t('news.admin.confirmDelete', { title: deleteTarget.title }) : ''}
        variant="danger"
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </PageContainer>
  );
}
