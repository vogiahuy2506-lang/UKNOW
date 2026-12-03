import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  HiOutlineArrowLeft,
  HiOutlineCheck,
  HiOutlineExternalLink,
  HiOutlineNewspaper,
  HiOutlinePhotograph,
  HiOutlineSparkles,
  HiOutlineTrash,
} from 'react-icons/hi';
import PageContainer from '../../components/common/PageContainer';
import ConfirmModal from '../../components/common/ConfirmModal';
import Skeleton from '../../components/common/Skeleton';
import RichTextEditor from '../../components/editor/RichTextEditor';
import { CopyButton } from '../../components/animate-ui/buttons/CopyButton';
import { Switch } from '../../components/animate-ui/primitives/Switch';
import {
  adminAiSuggestNews,
  adminCreateNews,
  adminDeleteNews,
  adminGetNews,
  adminUpdateNews,
  adminUploadNewsCover,
  estimateReadingMinutes,
  NEWS_CATEGORIES,
} from '../../services/news.service';

const EMPTY_FORM = {
  title: '',
  slug: '',
  summary: '',
  cover_image_url: '',
  category: 'product_update',
  body_html: '',
  author_name: 'FounderAI Team',
  is_featured: false,
  status: 'draft',
  seo_title: '',
  seo_description: '',
};

function slugify(input) {
  return String(input || '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
}

export default function AdminNewsEditPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isCreate = id === 'new';
  const fileInputRef = useRef(null);

  const [form, setForm] = useState(EMPTY_FORM);
  const [initialSnapshot, setInitialSnapshot] = useState(JSON.stringify(EMPTY_FORM));
  const [slugTouched, setSlugTouched] = useState(!isCreate);
  const [loading, setLoading] = useState(!isCreate);
  const [saving, setSaving] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [aiSuggesting, setAiSuggesting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);

  useEffect(() => {
    if (isCreate) {
      setForm(EMPTY_FORM);
      setInitialSnapshot(JSON.stringify(EMPTY_FORM));
      setSlugTouched(false);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const loadArticle = async () => {
      setLoading(true);
      try {
        const res = await adminGetNews(id);
        const article = res?.data?.result;
        if (!cancelled && article) {
          const loaded = {
            title: article.title || '',
            slug: article.slug || '',
            summary: article.summary || '',
            cover_image_url: article.cover_image_url || '',
            category: article.category || 'product_update',
            body_html: article.body_html || '',
            author_name: article.author_name || 'FounderAI Team',
            is_featured: Boolean(article.is_featured),
            status: article.status || 'draft',
            seo_title: article.seo_title || '',
            seo_description: article.seo_description || '',
          };
          setForm(loaded);
          setInitialSnapshot(JSON.stringify(loaded));
          setSlugTouched(true);
        }
      } catch (err) {
        toast.error(err?.response?.data?.message || 'Không tải được bài viết');
        navigate('/admin/news');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    loadArticle();
    return () => {
      cancelled = true;
    };
  }, [id, isCreate, navigate]);

  const isDirty = useMemo(() => JSON.stringify(form) !== initialSnapshot, [form, initialSnapshot]);

  useEffect(() => {
    if (!isDirty) return undefined;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const handleTitleChange = (val) => {
    setForm((prev) => ({
      ...prev,
      title: val,
      slug: !slugTouched ? slugify(val) : prev.slug,
    }));
  };

  const handlePickCover = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || uploadingCover) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Vui lòng chọn tệp hình ảnh (PNG, JPG, WebP...)');
      return;
    }
    setUploadingCover(true);
    try {
      const res = await adminUploadNewsCover(file);
      const url = res?.data?.data?.url;
      if (!url) throw new Error('Không nhận được URL ảnh');
      setForm((prev) => ({ ...prev, cover_image_url: url }));
      toast.success('Đã tải ảnh bìa lên');
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Tải ảnh bìa thất bại');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleAiSuggest = async () => {
    if (aiSuggesting) return;
    if (!form.title.trim() && !form.body_html.trim()) {
      toast.error('Hãy nhập tiêu đề hoặc nội dung bài viết trước');
      return;
    }
    setAiSuggesting(true);
    try {
      const res = await adminAiSuggestNews({
        title: form.title,
        body_html: form.body_html,
      });
      const result = res?.data?.result || {};
      setForm((prev) => ({
        ...prev,
        summary: result.summary || prev.summary,
        seo_title: result.seo_title || prev.seo_title,
        seo_description: result.seo_description || prev.seo_description,
      }));
      toast.success('AI đã gợi ý Tóm tắt & SEO');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'AI gợi ý thất bại');
    } finally {
      setAiSuggesting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) {
      toast.error('Vui lòng nhập tiêu đề bài viết');
      return;
    }

    setSaving(true);
    try {
      if (isCreate) {
        const res = await adminCreateNews(form);
        toast.success('Đã tạo bài viết mới');
        setInitialSnapshot(JSON.stringify(form));
        const createdId = res?.data?.result?.id;
        if (createdId) {
          navigate(`/admin/news/${createdId}`, { replace: true });
        } else {
          navigate('/admin/news');
        }
      } else {
        await adminUpdateNews(id, form);
        setInitialSnapshot(JSON.stringify(form));
        toast.success('Đã lưu thay đổi bài viết');
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Lưu bài viết thất bại');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    setConfirmDeleteOpen(false);
    if (isCreate) return;
    try {
      await adminDeleteNews(id);
      toast.success('Đã xoá bài viết');
      navigate('/admin/news');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Xoá bài viết thất bại');
    }
  };

  const handleBackToList = () => {
    if (isDirty) {
      setConfirmLeaveOpen(true);
      return;
    }
    navigate('/admin/news');
  };

  const effectiveSeoTitle = (form.seo_title || form.title || 'Tiêu đề bài viết').trim();
  const effectiveSeoDesc = (form.seo_description || form.summary || 'Mô tả ngắn hiển thị trên kết quả tìm kiếm Google...').trim();
  const readingMinutes = estimateReadingMinutes(form.body_html);

  if (loading) {
    return (
      <PageContainer title="Đang tải bài viết..." icon={HiOutlineNewspaper}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-4">
            <Skeleton className="h-24 rounded-2xl" />
            <Skeleton className="h-96 rounded-2xl" />
          </div>
          <div className="lg:col-span-4 space-y-4">
            <Skeleton className="h-64 rounded-2xl" />
            <Skeleton className="h-64 rounded-2xl" />
          </div>
        </div>
      </PageContainer>
    );
  }

  return (
    <PageContainer
      title={isCreate ? 'Tạo bài viết Tin tức mới' : 'Chỉnh sửa bài viết'}
      subtitle={
        <span className="inline-flex items-center gap-2 flex-wrap">
          <span>{form.slug ? `/tin-tuc/${form.slug}` : 'Tự động tạo slug từ tiêu đề'}</span>
          <span>·</span>
          <span>~{readingMinutes} phút đọc</span>
          {isDirty && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
              Chưa lưu thay đổi
            </span>
          )}
        </span>
      }
      icon={HiOutlineNewspaper}
      actions={(
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleBackToList}
            className="btn btn-secondary inline-flex items-center gap-1.5 text-xs"
          >
            <HiOutlineArrowLeft className="w-4 h-4" />
            <span>Danh sách</span>
          </button>
          <button
            type="button"
            onClick={handleAiSuggest}
            disabled={aiSuggesting}
            className="btn btn-secondary inline-flex items-center gap-1.5 text-xs text-primary-600 dark:text-primary-400 border-primary-200 dark:border-primary-800/60"
          >
            <HiOutlineSparkles className={`w-4 h-4 ${aiSuggesting ? 'animate-spin' : ''}`} />
            <span>{aiSuggesting ? 'AI đang gợi ý...' : 'AI gợi ý Tóm tắt & SEO'}</span>
          </button>
          {!isCreate && form.status === 'published' && form.slug && (
            <a
              href={`/tin-tuc/${form.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary inline-flex items-center gap-1.5 text-xs"
            >
              <HiOutlineExternalLink className="w-4 h-4" />
              <span>Xem công khai</span>
            </a>
          )}
          {!isCreate && (
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="btn btn-secondary text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 inline-flex items-center gap-1.5 text-xs"
            >
              <HiOutlineTrash className="w-4 h-4" />
              <span>Xoá</span>
            </button>
          )}
        </div>
      )}
    >
      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Editor */}
        <div className="lg:col-span-8 space-y-5">
          <div className="bg-white dark:bg-dk-surface rounded-xl border border-gray-200 dark:border-dk-border p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-dk-text mb-1.5">
                Tiêu đề bài viết <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder="Ví dụ: Ra mắt AI Chatbot Đa Kênh & Tự động hoá Zalo OA"
                className="input w-full text-base font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-dk-text mb-1.5">
                Đường dẫn (Slug)
              </label>
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-400 shrink-0">/tin-tuc/</span>
                <input
                  type="text"
                  value={form.slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setForm((prev) => ({ ...prev, slug: e.target.value }));
                  }}
                  placeholder="ra-mat-ai-chatbot-da-kenh"
                  className="input w-full text-sm font-mono"
                />
                {form.slug && (
                  <CopyButton
                    value={`${window.location?.origin || ''}/tin-tuc/${form.slug}`}
                    size="sm"
                  />
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-dk-text mb-1.5">
                Tóm tắt ngắn
              </label>
              <textarea
                rows={3}
                value={form.summary}
                onChange={(e) => setForm((prev) => ({ ...prev, summary: e.target.value }))}
                placeholder="Mô tả ngắn gọn nội dung chính hiển thị trên card danh sách và link preview..."
                className="input w-full text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-dk-text mb-1.5">
                Nội dung bài viết
              </label>
              <RichTextEditor
                value={form.body_html}
                onChange={(html) => setForm((prev) => ({ ...prev, body_html: html }))}
              />
            </div>
          </div>
        </div>

        {/* Sticky Sidebar Settings & SEO */}
        <div className="lg:col-span-4 space-y-5 lg:sticky lg:top-6">
          <div className="bg-white dark:bg-dk-surface rounded-xl border border-gray-200 dark:border-dk-border p-5 space-y-4">
            <h3 className="text-sm font-bold text-gray-900 dark:text-dk-text">Xuất bản &amp; Phân loại</h3>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-dk-text mb-1.5">Trạng thái</label>
              <select
                value={form.status}
                onChange={(e) => setForm((prev) => ({ ...prev, status: e.target.value }))}
                className="input w-full text-sm"
              >
                <option value="draft">Bản nháp (Ẩn)</option>
                <option value="published">Đã xuất bản (Công khai)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-dk-text mb-1.5">Chuyên mục</label>
              <select
                value={form.category}
                onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                className="input w-full text-sm"
              >
                {NEWS_CATEGORIES.filter((c) => c.key !== 'all').map((cat) => (
                  <option key={cat.key} value={cat.key}>{cat.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-dk-text mb-1.5">Tác giả</label>
              <input
                type="text"
                value={form.author_name}
                onChange={(e) => setForm((prev) => ({ ...prev, author_name: e.target.value }))}
                className="input w-full text-sm"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-sm font-medium text-gray-700 dark:text-dk-text">Ghim làm bài viết nổi bật</span>
              <Switch
                checked={form.is_featured}
                onCheckedChange={(checked) => setForm((prev) => ({ ...prev, is_featured: Boolean(checked) }))}
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="btn btn-primary w-full inline-flex items-center justify-center gap-2"
            >
              <HiOutlineCheck className="w-4 h-4" />
              <span>{saving ? 'Đang lưu...' : (isCreate ? 'Đăng bài viết' : 'Lưu thay đổi')}</span>
            </button>
          </div>

          <div className="bg-white dark:bg-dk-surface rounded-xl border border-gray-200 dark:border-dk-border p-5 space-y-4">
            <h3 className="text-sm font-bold text-gray-900 dark:text-dk-text">Ảnh bìa &amp; SEO / OpenGraph</h3>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-gray-700 dark:text-dk-text">Ảnh bìa (OG Image)</label>
                <button
                  type="button"
                  disabled={uploadingCover}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary-600 hover:text-primary-700 dark:text-primary-400"
                >
                  <HiOutlinePhotograph className="w-3.5 h-3.5" />
                  {uploadingCover ? 'Đang tải...' : 'Tải ảnh lên'}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePickCover}
                  className="hidden"
                />
              </div>
              <input
                type="text"
                value={form.cover_image_url}
                onChange={(e) => setForm((prev) => ({ ...prev, cover_image_url: e.target.value }))}
                placeholder="https://... hoặc bấm Tải ảnh lên"
                className="input w-full text-sm"
              />
              {form.cover_image_url && (
                <img
                  src={form.cover_image_url}
                  alt="Cover preview"
                  className="mt-2.5 w-full aspect-video object-cover rounded-lg border border-gray-200 dark:border-dk-border"
                />
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-gray-700 dark:text-dk-text">SEO Title</label>
                <span className={`text-[11px] tabular-nums ${effectiveSeoTitle.length > 60 ? 'text-amber-600' : 'text-gray-400'}`}>
                  {effectiveSeoTitle.length}/60
                </span>
              </div>
              <input
                type="text"
                value={form.seo_title}
                onChange={(e) => setForm((prev) => ({ ...prev, seo_title: e.target.value }))}
                placeholder={form.title || 'Mặc định dùng tiêu đề bài viết'}
                className="input w-full text-sm"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-gray-700 dark:text-dk-text">SEO Description</label>
                <span className={`text-[11px] tabular-nums ${effectiveSeoDesc.length > 160 ? 'text-amber-600' : 'text-gray-400'}`}>
                  {effectiveSeoDesc.length}/160
                </span>
              </div>
              <textarea
                rows={3}
                value={form.seo_description}
                onChange={(e) => setForm((prev) => ({ ...prev, seo_description: e.target.value }))}
                placeholder={form.summary || 'Mặc định dùng tóm tắt bài viết'}
                className="input w-full text-sm"
              />
            </div>

            {/* Google Snippet Preview */}
            <div className="rounded-xl border border-gray-200 dark:border-dk-border bg-gray-50/70 dark:bg-dk-inset p-3.5 space-y-1">
              <p className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-dk-muted font-medium">
                Xem trước Google Search
              </p>
              <p className="text-xs text-emerald-700 dark:text-emerald-400 truncate">
                founderai.biz › tin-tuc › {form.slug || 'slug-bai-viet'}
              </p>
              <p className="text-sm font-semibold text-blue-700 dark:text-blue-400 line-clamp-1">
                {effectiveSeoTitle}
              </p>
              <p className="text-xs text-gray-600 dark:text-dk-text2 line-clamp-2">
                {effectiveSeoDesc}
              </p>
            </div>
          </div>
        </div>
      </form>

      <ConfirmModal
        isOpen={confirmDeleteOpen}
        title="Xoá bài viết?"
        message="Bạn có chắc muốn xoá bài viết này? Hành động không thể hoàn tác."
        variant="danger"
        onConfirm={handleConfirmDelete}
        onClose={() => setConfirmDeleteOpen(false)}
      />

      <ConfirmModal
        isOpen={confirmLeaveOpen}
        title="Rời trang khi chưa lưu?"
        message="Bạn có thay đổi chưa được lưu. Nếu rời trang, các chỉnh sửa sẽ bị mất."
        variant="warning"
        onConfirm={() => {
          setConfirmLeaveOpen(false);
          navigate('/admin/news');
        }}
        onClose={() => setConfirmLeaveOpen(false)}
      />
    </PageContainer>
  );
}
