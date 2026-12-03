import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  HiOutlineExternalLink,
  HiOutlineNewspaper,
  HiOutlinePencil,
  HiOutlinePlus,
  HiOutlineSearch,
  HiOutlineStar,
  HiOutlineTrash,
  HiStar,
} from 'react-icons/hi';
import PageContainer from '../../components/common/PageContainer';
import { useI18n } from '../../i18n';
import {
  adminDeleteNews,
  adminListNews,
  adminUpdateNews,
  formatNewsDate,
  getNewsCategoryMeta,
  NEWS_CATEGORIES,
} from '../../services/news.service';

export default function AdminNewsPage() {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('all');
  const [category, setCategory] = useState('all');
  const [q, setQ] = useState('');
  const [busyId, setBusyId] = useState(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminListNews({
        status: status !== 'all' ? status : undefined,
        category: category !== 'all' ? category : undefined,
        q: q.trim() || undefined,
        limit: 100,
      });
      const data = res?.data?.result || {};
      setItems(data.items || []);
      setTotal(data.total || 0);
    } catch (err) {
      toast.error(err?.response?.data?.message || t('news.admin.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [status, category, q, t]);

  useEffect(() => {
    loadList();
  }, [loadList]);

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

  const handleDelete = async (item) => {
    if (!window.confirm(t('news.admin.confirmDelete', { title: item.title }))) return;
    setBusyId(item.id);
    try {
      await adminDeleteNews(item.id);
      toast.success(t('news.admin.deleted'));
      loadList();
    } catch (err) {
      toast.error(err?.response?.data?.message || t('news.admin.deleteFailed'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <PageContainer
      title={t('news.admin.title')}
      subtitle={t('news.admin.subtitle', { total })}
      actions={(
        <div className="flex items-center gap-2">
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
      {/* Filters */}
      <div className="bg-white dark:bg-dk-surface rounded-xl border border-gray-200 dark:border-dk-border p-4 mb-5 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <HiOutlineSearch className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('news.admin.searchPlaceholder')}
            className="input pl-10 w-full text-sm"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="input md:w-48 text-sm"
        >
          {NEWS_CATEGORIES.map((cat) => (
            <option key={cat.key} value={cat.key}>{t(`news.categories.${cat.key}`)}</option>
          ))}
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="input md:w-44 text-sm"
        >
          <option value="all">{t('news.admin.allStatuses')}</option>
          <option value="published">{t('news.admin.published')}</option>
          <option value="draft">{t('news.admin.draft')}</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-dk-surface rounded-xl border border-gray-200 dark:border-dk-border overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-gray-500 dark:text-dk-text2">{t('news.admin.loading')}</div>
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
                            <div className="text-xs text-gray-400 dark:text-dk-muted truncate">
                              /tin-tuc/{item.slug}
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
                          {item.status === 'published' && (
                            <a
                              href={`/tin-tuc/${item.slug}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 rounded-lg text-gray-500 hover:text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-950/30"
                              title="Xem bài viết"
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
                            onClick={() => handleDelete(item)}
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
      </div>
    </PageContainer>
  );
}
