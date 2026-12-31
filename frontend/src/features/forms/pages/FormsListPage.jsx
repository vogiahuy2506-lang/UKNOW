import { useEffect, useState, useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  HiOutlinePlus,
  HiOutlinePencil,
  HiOutlineTrash,
  HiOutlineShare,
  HiOutlineInbox,
  HiOutlineEye,
  HiOutlineEyeOff,
  HiOutlineExclamationCircle,
  HiOutlineClipboardList,
  HiOutlineSearch,
  HiOutlineClipboardCopy,
  HiOutlineDuplicate,
  HiOutlineCalendar,
  HiOutlineCreditCard,
} from 'react-icons/hi';
import PageHeader from '../../../components/common/PageHeader';
import { useI18n } from '../../../i18n';
import {
  fetchForms,
  fetchFormById,
  createForm,
  deleteForm,
  publishForm,
} from '../services/formAdminApi.service';
import ShareModal from '../components/ShareModal';

const FORM_INDUSTRY_PRESETS = [
  {
    id: 'consult',
    label: 'Đăng ký tư vấn',
    prompt: 'Biểu mẫu Đăng ký nhận tư vấn gồm: Họ và tên, Số điện thoại, Nhu cầu quan tâm và Khung giờ tiện nghe máy.',
  },
  {
    id: 'booking',
    label: 'Đặt lịch Spa / Dịch vụ',
    prompt: 'Biểu mẫu Đặt lịch hẹn dịch vụ gồm: Họ tên, SĐT, Email, Dịch vụ muốn đặt, Khung giờ mong muốn và Ghi chú.',
  },
  {
    id: 'event',
    label: 'Đăng ký Workshop / Sự kiện',
    prompt: 'Biểu mẫu Đăng ký tham gia sự kiện / hội thảo gồm: Họ tên, Email, SĐT, Lĩnh vực công việc và Câu hỏi gửi diễn giả.',
  },
  {
    id: 'order',
    label: 'Đặt hàng nhanh',
    prompt: 'Biểu mẫu Đặt hàng nhanh gồm: Họ tên, SĐT, Sản phẩm/Gói chọn, Số lượng và Địa chỉ nhận hàng.',
  },
];

const STATUS_FILTERS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'published', label: 'Đang mở' },
  { key: 'draft', label: 'Nháp' },
  { key: 'booking', label: 'Có đặt lịch' },
  { key: 'payment', label: 'Có thu tiền' },
];

export default function FormsListPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const formsBasePath = location.pathname.startsWith('/app/') ? '/app/forms' : '/forms';

  const [forms, setForms] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [duplicatingId, setDuplicatingId] = useState(null);

  // Modal chia sẻ & QR
  const [shareForm, setShareForm] = useState(null);

  // Modal xác nhận xoá kèm số bài nộp
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadForms = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const data = await fetchForms();
      setForms(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.response?.data?.message || t('forms.listPage.loadError'));
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadForms();
  }, [loadForms]);

  const stats = useMemo(() => {
    const total = forms.length;
    const published = forms.filter((f) => f.isPublished && !f.adminDisabledAt).length;
    const totalSubmissions = forms.reduce((sum, f) => sum + (Number(f.submissionCount) || 0), 0);
    return { total, published, totalSubmissions };
  }, [forms]);

  const filteredForms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return forms.filter((f) => {
      if (statusFilter === 'published' && (!f.isPublished || f.adminDisabledAt)) return false;
      if (statusFilter === 'draft' && (f.isPublished || f.adminDisabledAt)) return false;
      if (statusFilter === 'booking' && !f.bookingConfig?.enabled && !f.bookingEnabled) return false;
      if (statusFilter === 'payment' && !f.paymentConfig?.enabled && !f.paymentEnabled) return false;
      if (q) {
        const hay = `${f.title || ''} ${f.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [forms, searchQuery, statusFilter]);

  const handleTogglePublish = async (form) => {
    try {
      const updated = await publishForm(form.id, !form.isPublished);
      setForms((prev) =>
        prev.map((f) => (f.id === form.id ? { ...f, isPublished: updated.isPublished } : f))
      );
      toast.success(t('forms.publishSuccess'));
    } catch (err) {
      toast.error(err.response?.data?.message || t('forms.listPage.togglePublishError'));
    }
  };

  const handleCopyLink = (form) => {
    const key = form.publicKey || form.public_key;
    if (!key) {
      setShareForm(form);
      return;
    }
    const url = `${window.location.origin}/f/${key}`;
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(
        () => toast.success('Đã sao chép đường dẫn biểu mẫu gửi khách!'),
        () => setShareForm(form)
      );
    } else {
      setShareForm(form);
    }
  };

  const handleDuplicate = async (form) => {
    if (duplicatingId) return;
    setDuplicatingId(form.id);
    try {
      const detail = await fetchFormById(form.id);
      if (!detail) throw new Error('Không tải được biểu mẫu gốc');
      const created = await createForm({
        title: `${detail.title || form.title} (Bản sao)`.slice(0, 200),
        description: detail.description || '',
        fields: detail.fields || [],
        settings: detail.settings || {},
        theme: detail.theme || undefined,
        bookingConfig: detail.bookingConfig || undefined,
      });
      if (created) {
        setForms((prev) => [created, ...prev]);
        toast.success('Đã nhân bản biểu mẫu thành công!');
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Không thể nhân bản biểu mẫu lúc này');
    } finally {
      setDuplicatingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteForm(deleteTarget.id);
      setForms((prev) => prev.filter((f) => f.id !== deleteTarget.id));
      toast.success(t('forms.deleteSuccess'));
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err.response?.data?.message || t('forms.listPage.deleteError'));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <PageHeader
        icon={HiOutlineClipboardList}
        title={t('forms.title')}
        subtitle={t('forms.subtitle')}
        actions={
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate(`${formsBasePath}/new`)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors shrink-0"
            >
              <HiOutlinePlus className="w-4 h-4" />
              <span>{t('forms.createNew')}</span>
            </button>
          </div>
        }
      />

      {/* Compact Stats & Quick Templates */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-5 grid grid-cols-3 gap-2.5">
          <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface px-3.5 py-3">
            <p className="text-[11px] font-medium text-[#7D756D] dark:text-dk-text2">Biểu mẫu</p>
            <p className="text-xl font-bold text-[#2C2825] dark:text-dk-text tabular-nums mt-0.5">{stats.total}</p>
          </div>
          <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface px-3.5 py-3">
            <p className="text-[11px] font-medium text-[#7D756D] dark:text-dk-text2">Đang mở</p>
            <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">{stats.published}</p>
          </div>
          <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface px-3.5 py-3">
            <p className="text-[11px] font-medium text-[#7D756D] dark:text-dk-text2">Tổng lượt điền</p>
            <p className="text-xl font-bold text-[#E85A1B] tabular-nums mt-0.5">{stats.totalSubmissions}</p>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-surface px-4 py-3 flex flex-col justify-center gap-2">
          <span className="text-xs font-semibold text-[#57514A] dark:text-dk-text2">
            Mẫu khởi tạo nhanh:
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {FORM_INDUSTRY_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => navigate(`${formsBasePath}/new`, { state: { aiPrompt: preset.prompt } })}
                className="inline-flex items-center gap-1 rounded-full border border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-raised px-3 py-1 text-xs font-medium text-[#2C2825] dark:text-dk-text hover:border-[#E85A1B] hover:text-[#E85A1B] transition-colors"
              >
                <span>{preset.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Search & Filter Bar */}
      {forms.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-full bg-[#F4EFE6] dark:bg-dk-raised border border-[#E5DDD0] dark:border-dk-border">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setStatusFilter(f.key)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  statusFilter === f.key
                    ? 'bg-[#E85A1B] text-white'
                    : 'text-[#66625B] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <HiOutlineSearch className="w-4 h-4 text-[#8A8177] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên biểu mẫu..."
              className="w-full h-9 pl-9 pr-3.5 rounded-full border border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-surface text-xs sm:text-sm text-[#2C2825] dark:text-dk-text placeholder:text-[#9A9288] focus:outline-none focus:border-[#E85A1B]"
            />
          </div>
        </div>
      )}

      {/* Lỗi tải */}
      {error && (
        <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 text-sm flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={loadForms}
            className="font-semibold underline hover:text-red-800"
          >
            {t('forms.listPage.retry')}
          </button>
        </div>
      )}

      {/* Loading state */}
      {isLoading ? (
        <div className="rounded-3xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface shadow-sm p-16 flex flex-col items-center justify-center gap-3">
          <div className="w-7 h-7 border-2 border-[#E85A1B] border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-[#6B645C] dark:text-dk-text2 font-medium">{t('forms.listPage.loading')}</p>
        </div>
      ) : forms.length === 0 ? (
        <div className="rounded-3xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface shadow-sm py-16 text-center px-4">
          <div className="w-14 h-14 mx-auto mb-3.5 rounded-2xl bg-[#FFF3EC] dark:bg-orange-950/40 border border-[#F5CBB6] dark:border-orange-800/60 text-[#E85A1B] dark:text-orange-300 flex items-center justify-center">
            <HiOutlinePlus className="w-7 h-7" />
          </div>
          <h3 className="font-editorial text-xl font-semibold text-[#2C2825] dark:text-dk-text mb-1.5">{t('forms.listPage.empty')}</h3>
          <p className="text-xs sm:text-sm text-[#6B645C] dark:text-dk-muted mb-5 max-w-md mx-auto leading-relaxed">
            {t('forms.listPage.emptyDescription')}
          </p>
          <button
            type="button"
            onClick={() => navigate(`${formsBasePath}/new`)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors"
          >
            <HiOutlinePlus className="w-4 h-4" />
            <span>{t('forms.createNew')}</span>
          </button>
        </div>
      ) : filteredForms.length === 0 ? (
        <div className="rounded-3xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface py-12 text-center px-4">
          <p className="text-sm font-semibold text-[#2C2825] dark:text-dk-text">Không tìm thấy biểu mẫu phù hợp</p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setStatusFilter('all');
            }}
            className="mt-3 text-xs font-semibold text-[#E85A1B] hover:underline"
          >
            Xem tất cả biểu mẫu
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredForms.map((form) => {
            const submissionCount = Number(form.submissionCount) || 0;
            const hasBooking = Boolean(form.bookingConfig?.enabled || form.bookingEnabled);
            const hasPayment = Boolean(form.paymentConfig?.enabled || form.paymentEnabled);

            return (
              <article
                key={form.id}
                className="rounded-3xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-5 shadow-[0_8px_24px_-16px_rgba(44,40,37,0.12)] hover:border-[#DECFC0] dark:hover:border-dk-strong transition-all flex flex-col justify-between gap-4"
              >
                <div>
                  {/* Status + Feature Pills */}
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {form.adminDisabledAt ? (
                        <span
                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-900/50"
                          title={t('forms.listPage.statusAdminDisabledHint')}
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                          {t('forms.listPage.statusAdminDisabled')}
                        </span>
                      ) : form.isPublished ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-900/50">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          {t('forms.isPublished')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#F4EFE6] dark:bg-dk-raised text-[#6B645C] dark:text-dk-text2 border border-[#E5DDD0] dark:border-dk-border">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#9A9288]" />
                          {t('forms.isDraft')}
                        </span>
                      )}

                      {hasBooking && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#FFF4EE] dark:bg-orange-950/30 text-[#E85A1B] dark:text-orange-300 border border-[#F5D6C6] dark:border-orange-900/50">
                          <HiOutlineCalendar className="w-3 h-3" />
                          Đặt lịch
                        </span>
                      )}
                      {hasPayment && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-900/50">
                          <HiOutlineCreditCard className="w-3 h-3" />
                          Thu tiền
                        </span>
                      )}
                    </div>

                    {/* Quick utility icon buttons */}
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => handleTogglePublish(form)}
                        title={form.isPublished ? t('forms.unpublish') : t('forms.publish')}
                        className="p-1.5 rounded-lg text-[#8A8177] hover:text-[#E85A1B] hover:bg-[#FFF4EE] dark:hover:bg-dk-raised transition-colors"
                      >
                        {form.isPublished ? <HiOutlineEyeOff className="w-4 h-4" /> : <HiOutlineEye className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicate(form)}
                        disabled={duplicatingId === form.id}
                        title="Nhân bản biểu mẫu"
                        className="p-1.5 rounded-lg text-[#8A8177] hover:text-[#E85A1B] hover:bg-[#FFF4EE] dark:hover:bg-dk-raised transition-colors disabled:opacity-40"
                      >
                        <HiOutlineDuplicate className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(form)}
                        title={t('forms.delete')}
                        className="p-1.5 rounded-lg text-[#8A8177] hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                      >
                        <HiOutlineTrash className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Title & Description */}
                  <button
                    type="button"
                    onClick={() => navigate(`${formsBasePath}/${form.id}/edit`)}
                    className="text-left group block w-full"
                  >
                    <h3 className="font-bold text-base text-[#2C2825] dark:text-dk-text group-hover:text-[#E85A1B] transition-colors line-clamp-1">
                      {form.title}
                    </h3>
                    <p className="text-xs text-[#7D756D] dark:text-dk-text2 mt-1 line-clamp-2 min-h-[32px]">
                      {form.description || 'Biểu mẫu thu thông tin khách hàng đồng bộ tự động vào CRM.'}
                    </p>
                  </button>

                  {/* Submission metric bar */}
                  <button
                    type="button"
                    onClick={() => navigate(`${formsBasePath}/${form.id}/submissions`)}
                    className="mt-3 w-full flex items-center justify-between px-3 py-2 rounded-xl bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border hover:border-[#E85A1B]/50 transition-colors text-left"
                  >
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#57514A] dark:text-dk-text2">
                      <HiOutlineInbox className="w-4 h-4 text-[#E85A1B]" />
                      <span>{t('forms.listPage.submissionCount', { count: submissionCount })}</span>
                    </span>
                    <span className="text-[11px] font-semibold text-[#E85A1B]">Xem danh sách →</span>
                  </button>
                </div>

                {/* Clear Labeled Action Row */}
                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#F0EAE0] dark:border-dk-border">
                  <button
                    type="button"
                    onClick={() => navigate(`${formsBasePath}/${form.id}/edit`)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-xs font-semibold transition-colors"
                  >
                    <HiOutlinePencil className="w-3.5 h-3.5" />
                    <span>Chỉnh sửa</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyLink(form)}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-full bg-[#FBF8F3] dark:bg-dk-raised border border-[#E5DDD0] dark:border-dk-border hover:border-[#E85A1B]/50 text-[#2C2825] dark:text-dk-text text-xs font-semibold transition-colors"
                  >
                    <HiOutlineClipboardCopy className="w-3.5 h-3.5 text-[#E85A1B]" />
                    <span>Chép link</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShareForm(form)}
                    title={t('forms.share')}
                    className="inline-flex items-center justify-center gap-1 h-9 px-3 rounded-full bg-[#FBF8F3] dark:bg-dk-raised border border-[#E5DDD0] dark:border-dk-border hover:border-[#E85A1B]/50 text-[#57514A] dark:text-dk-text2 text-xs font-semibold transition-colors"
                  >
                    <HiOutlineShare className="w-3.5 h-3.5" />
                    <span>QR</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Share Modal */}
      {shareForm && (
        <ShareModal
          form={shareForm}
          isOpen={Boolean(shareForm)}
          onClose={() => setShareForm(null)}
        />
      )}

      {/* Modal xác nhận xoá kèm số bài nộp */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-md bg-white dark:bg-dk-surface rounded-3xl shadow-xl border border-[#ECE6DC] dark:border-dk-border p-6">
            <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border border-red-200/70 dark:border-red-900/50 flex items-center justify-center mb-4">
              <HiOutlineExclamationCircle className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-semibold text-[#2C2825] dark:text-dk-text mb-2">
              {t('forms.deleteConfirmTitle')}
            </h3>
            <p className="text-sm text-[#6B645C] dark:text-dk-text2 leading-relaxed mb-6">
              {t('forms.listPage.deleteConfirmMessage', {
                title: deleteTarget.title,
                count: deleteTarget.submissionCount || 0,
              })}
            </p>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={isDeleting}
                className="px-4 py-2 rounded-full text-sm font-medium text-[#57514A] dark:text-dk-text2 hover:bg-[#F4EFE6] dark:hover:bg-dk-raised transition-colors"
              >
                {t('forms.listPage.cancel')}
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="px-5 py-2 rounded-full text-sm font-semibold text-white bg-red-600 hover:bg-red-700 transition-colors shadow-sm disabled:opacity-50"
              >
                {isDeleting ? t('forms.listPage.deleting') : t('forms.listPage.confirmDelete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
