import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  HiOutlineArrowLeft,
  HiOutlineCheck,
  HiOutlineExternalLink,
  HiOutlineTrash,
} from 'react-icons/hi';
import PageContainer from '../../components/common/PageContainer';
import RichTextEditor from '../../components/editor/RichTextEditor';
import {
  adminCreateNews,
  adminDeleteNews,
  adminGetNews,
  adminUpdateNews,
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

  const [form, setForm] = useState(EMPTY_FORM);
  const [slugTouched, setSlugTouched] = useState(!isCreate);
  const [loading, setLoading] = useState(!isCreate);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isCreate) {
      setForm(EMPTY_FORM);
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
          setForm({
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
          });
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

  const handleTitleChange = (val) => {
    setForm((prev) => ({
      ...prev,
      title: val,
      slug: !slugTouched ? slugify(val) : prev.slug,
    }));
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
        const createdId = res?.data?.result?.id;
        if (createdId) {
          navigate(`/admin/news/${createdId}`, { replace: true });
        } else {
          navigate('/admin/news');
        }
      } else {
        await adminUpdateNews(id, form);
        toast.success('Đã lưu thay đổi bài viết');
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Lưu bài viết thất bại');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (isCreate) return;
    if (!window.confirm('Bạn có chắc muốn xoá bài viết này?')) return;
    try {
      await adminDeleteNews(id);
      toast.success('Đã xoá bài viết');
      navigate('/admin/news');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Xoá bài viết thất bại');
    }
  };

  if (loading) {
    return (
      <PageContainer title="Đang tải bài viết...">
        <div className="p-10 text-center text-sm text-gray-500 dark:text-dk-text2">Đang tải dữ liệu...</div>
      </PageContainer>
    );
  }

  return (
    <PageContainer
      title={isCreate ? 'Tạo bài viết Tin tức mới' : 'Chỉnh sửa bài viết'}
      subtitle={form.slug ? `/tin-tuc/${form.slug}` : 'Tự động tạo slug từ tiêu đề'}
      actions={(
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/admin/news')}
            className="btn btn-secondary inline-flex items-center gap-1.5 text-xs"
          >
            <HiOutlineArrowLeft className="w-4 h-4" />
            <span>Danh sách</span>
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
              onClick={handleDelete}
              className="btn btn-secondary text-red-600 hover:bg-red-50 inline-flex items-center gap-1.5 text-xs"
            >
              <HiOutlineTrash className="w-4 h-4" />
              <span>Xoá</span>
            </button>
          )}
        </div>
      )}
    >
      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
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

        {/* Sidebar Settings & SEO */}
        <div className="lg:col-span-4 space-y-5">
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

            <label className="flex items-center gap-2.5 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={form.is_featured}
                onChange={(e) => setForm((prev) => ({ ...prev, is_featured: e.target.checked }))}
                className="w-4 h-4 rounded border-gray-300 text-orange-500 focus:ring-orange-500"
              />
              <span className="text-sm font-medium text-gray-700 dark:text-dk-text">Ghim làm bài viết nổi bật</span>
            </label>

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
              <label className="block text-xs font-semibold text-gray-700 dark:text-dk-text mb-1.5">URL Ảnh bìa (OG Image)</label>
              <input
                type="text"
                value={form.cover_image_url}
                onChange={(e) => setForm((prev) => ({ ...prev, cover_image_url: e.target.value }))}
                placeholder="https://... hoặc /og-cover.png"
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
              <label className="block text-xs font-semibold text-gray-700 dark:text-dk-text mb-1.5">SEO Title (tuỳ chọn)</label>
              <input
                type="text"
                value={form.seo_title}
                onChange={(e) => setForm((prev) => ({ ...prev, seo_title: e.target.value }))}
                placeholder={form.title || 'Mặc định dùng tiêu đề bài viết'}
                className="input w-full text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-dk-text mb-1.5">SEO Description (tuỳ chọn)</label>
              <textarea
                rows={3}
                value={form.seo_description}
                onChange={(e) => setForm((prev) => ({ ...prev, seo_description: e.target.value }))}
                placeholder={form.summary || 'Mặc định dùng tóm tắt bài viết'}
                className="input w-full text-sm"
              />
            </div>
          </div>
        </div>
      </form>
    </PageContainer>
  );
}
