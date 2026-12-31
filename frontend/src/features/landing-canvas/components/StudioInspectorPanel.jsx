import { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import {
  HiOutlineCheckCircle,
  HiOutlineColorSwatch,
  HiOutlineExclamationCircle,
  HiOutlineLink,
  HiOutlinePhotograph,
  HiOutlineRefresh,
  HiOutlineSparkles,
  HiOutlineSwitchHorizontal,
  HiOutlineUpload,
  HiOutlineX,
} from 'react-icons/hi';
import api from '../../../services/api.js';
import {
  INSTANT_THEMES,
  applyInstantTheme,
  detectAppliedTheme,
} from '../utils/landingSections.util.js';
import {
  evaluatePublishReadiness,
  switchSectionLayoutVariant,
} from '../utils/siteStudioPresets.util.js';

const COLOR_SWATCHES = ['#2C2825', '#66625B', '#E85A1B', '#2563EB', '#059669', '#1E3A5F', '#FFFFFF'];
const BG_SWATCHES = ['#FFFFFF', '#FBF8F3', '#FFF4EE', '#E85A1B', '#2563EB', '#1E3A5F', '#ECFDF5'];
const FONT_SIZES = [
  { label: 'Nhỏ', value: '14px' },
  { label: 'Vừa', value: '18px' },
  { label: 'Lớn', value: '28px' },
  { label: 'Rất lớn', value: '42px' },
];
const RADIUS_OPTIONS = [
  { label: 'Vuông', value: '4px' },
  { label: 'Bo nhẹ', value: '12px' },
  { label: 'Tròn', value: '999px' },
];

/**
 * Cột Phải — Bảng Thuộc Tính trực quan kiểu Figma / Framer:
 * - Khi đang chọn 1 phần tử trên Canvas: chỉnh Chữ, Màu, Nền, Bo góc, Ảnh (tải trực tiếp), Đích đến nút bấm, Đổi kiểu bố cục khối, Point-and-Prompt AI.
 * - Khi chưa chọn phần tử: Thiết kế chung toàn Site (Đổi bảng màu 1 giây, Đồng bộ Header/Footer, Sơ đồ Phễu chuyển đổi, Publish Readiness Checklist 5 tiêu chí).
 */
export default function StudioInspectorPanel({
  html = '',
  form = {},
  subpages = [],
  checkedMobile = false,
  selectedElement = null,
  onClearSelection,
  onApplyElementPatch,
  onChangeHtml,
  onAskAiPrompt,
  onSyncHeaderFooterAll,
  onOpenSettings,
  onCreateThankYouSubpage,
  onSwitchToMobile,
  onClose,
}) {
  const [textDraft, setTextDraft] = useState('');
  const [hrefDraft, setHrefDraft] = useState('');
  const [srcDraft, setSrcDraft] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    setTextDraft(selectedElement?.text || '');
    setHrefDraft(selectedElement?.href || '');
    setSrcDraft(selectedElement?.src || '');
  }, [selectedElement]);

  const activeTheme = useMemo(() => detectAppliedTheme(html), [html]);
  const readiness = useMemo(
    () => evaluatePublishReadiness({ html, form, subpages, checkedMobile }),
    [html, form, subpages, checkedMobile]
  );

  const handleUploadImage = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('files', file);
      const { data } = await api.post('/admin/landing-pages/assets', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const uploadedUrl =
        data?.data?.[0]?.url ||
        data?.data?.url ||
        data?.assets?.[0]?.url ||
        data?.url ||
        '';
      if (!uploadedUrl) {
        toast.error('Không lấy được đường dẫn ảnh vừa tải lên');
        return;
      }
      setSrcDraft(uploadedUrl);
      onApplyElementPatch?.({ src: uploadedUrl });
      toast.success('Đã thay ảnh mới trực tiếp trên trang!');
    } catch {
      toast.error('Tải ảnh lên thất bại, thử lại sau nhé');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleChecklistAction = (item) => {
    if (item.actionType === 'ai' && item.prompt) {
      onAskAiPrompt?.(item.prompt);
    } else if (item.actionType === 'settings') {
      onOpenSettings?.('enhancements');
    } else if (item.actionType === 'create_thankyou') {
      onCreateThankYouSubpage?.();
    } else if (item.actionType === 'mobile') {
      onSwitchToMobile?.();
    }
  };

  const isTextLike = selectedElement && ['h1', 'h2', 'h3', 'h4', 'p', 'a', 'button'].includes(selectedElement.tag);
  const isLinkOrBtn = selectedElement && ['a', 'button'].includes(selectedElement.tag);
  const isImg = selectedElement && selectedElement.tag === 'img';

  return (
    <aside
      className="w-[272px] shrink-0 border-l border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-surface flex flex-col min-h-0"
      data-testid="studio-inspector-panel"
    >
      <div className="px-3.5 py-2.5 border-b border-[#ECE6DC] dark:border-dk-border flex items-center justify-between gap-2 bg-white dark:bg-dk-surface">
        <div className="min-w-0">
          <p className="text-xs font-bold text-[#2C2825] dark:text-dk-text truncate">
            {selectedElement ? `Chỉnh: ${selectedElement.kind}` : 'Thiết kế & Xuất bản'}
          </p>
          <p className="text-[10px] text-[#8A8177] dark:text-dk-muted truncate">
            {selectedElement ? 'Đổi là thấy ngay, không tốn lượt AI' : 'Bấm vào bất kỳ chi tiết nào trên trang để sửa'}
          </p>
        </div>
        {selectedElement ? (
          <button
            type="button"
            onClick={onClearSelection}
            className="text-[11px] font-semibold text-[#E85A1B] hover:underline shrink-0"
          >
            Bỏ chọn
          </button>
        ) : onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-full text-[#8A8177] hover:bg-[#FBF8F3] dark:hover:bg-dk-raised"
            title="Ẩn bảng thuộc tính"
          >
            <HiOutlineX className="w-4 h-4" />
          </button>
        ) : null}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3.5">
        {selectedElement ? (
          <>
            {/* Point-and-Prompt */}
            {onAskAiPrompt && (
              <button
                type="button"
                onClick={() =>
                  onAskAiPrompt(
                    `Hãy viết lại và làm đẹp riêng phần tử ${selectedElement.kind} hiện có nội dung "${(selectedElement.text || '').slice(0, 80)}", giữ nguyên toàn bộ các phần khác trên trang.`
                  )
                }
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] px-3 py-2 text-xs font-semibold text-white shadow-xs transition-colors"
              >
                <HiOutlineSparkles className="w-3.5 h-3.5" />
                <span>Nhờ AI sửa riêng phần tử này</span>
              </button>
            )}

            {/* Nội dung chữ */}
            {isTextLike && (
              <div className="rounded-2xl border border-[#ECE6DC] bg-white p-3 space-y-2 dark:border-dk-border dark:bg-dk-inset">
                <label className="block text-[11px] font-bold text-[#2C2825] dark:text-dk-text">Nội dung chữ</label>
                <textarea
                  rows={3}
                  value={textDraft}
                  onChange={(e) => setTextDraft(e.target.value)}
                  className="w-full rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] px-2.5 py-1.5 text-xs text-[#2C2825] focus:border-[#E85A1B] focus:outline-none dark:border-dk-border dark:bg-dk-surface dark:text-dk-text"
                />
                <button
                  type="button"
                  onClick={() => {
                    onApplyElementPatch?.({ text: textDraft });
                    toast.success('Đã cập nhật chữ');
                  }}
                  className="w-full rounded-full border border-[#F5CBB6] bg-[#FFF4EE] py-1 text-[11px] font-semibold text-[#B84312] hover:bg-[#FFE6D9]"
                >
                  Áp dụng chữ mới
                </button>
              </div>
            )}

            {/* Cỡ chữ & Căn lề */}
            {isTextLike && (
              <div className="rounded-2xl border border-[#ECE6DC] bg-white p-3 space-y-2.5 dark:border-dk-border dark:bg-dk-inset">
                <div>
                  <p className="text-[11px] font-bold text-[#2C2825] dark:text-dk-text mb-1.5">Cỡ chữ</p>
                  <div className="grid grid-cols-4 gap-1">
                    {FONT_SIZES.map((fs) => (
                      <button
                        key={fs.value}
                        type="button"
                        onClick={() => onApplyElementPatch?.({ fontSize: fs.value })}
                        className="rounded-lg border border-[#E5DDD0] bg-[#FBF8F3] py-1 text-[11px] font-semibold text-[#57514A] hover:border-[#E85A1B] hover:text-[#E85A1B] dark:border-dk-border dark:bg-dk-surface dark:text-dk-text2"
                      >
                        {fs.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-[11px] font-bold text-[#2C2825] dark:text-dk-text mb-1.5">Căn lề</p>
                  <div className="grid grid-cols-3 gap-1">
                    {[
                      { label: 'Trái', value: 'left' },
                      { label: 'Giữa', value: 'center' },
                      { label: 'Phải', value: 'right' },
                    ].map((al) => (
                      <button
                        key={al.value}
                        type="button"
                        onClick={() => onApplyElementPatch?.({ textAlign: al.value })}
                        className="rounded-lg border border-[#E5DDD0] bg-[#FBF8F3] py-1 text-[11px] font-semibold text-[#57514A] hover:border-[#E85A1B] hover:text-[#E85A1B] dark:border-dk-border dark:bg-dk-surface dark:text-dk-text2"
                      >
                        {al.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-[11px] font-bold text-[#2C2825] dark:text-dk-text mb-1.5">Màu chữ</p>
                  <div className="flex flex-wrap gap-1.5">
                    {COLOR_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => onApplyElementPatch?.({ color: hex })}
                        className="h-6 w-6 rounded-full border border-[#D8CEC0] shadow-2xs hover:scale-110 transition-transform"
                        style={{ backgroundColor: hex }}
                        title={hex}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Đích đến thông minh cho Nút bấm / Link */}
            {isLinkOrBtn && (
              <div className="rounded-2xl border border-[#ECE6DC] bg-white p-3 space-y-2.5 dark:border-dk-border dark:bg-dk-inset">
                <p className="text-[11px] font-bold text-[#2C2825] dark:text-dk-text flex items-center gap-1">
                  <HiOutlineLink className="w-3.5 h-3.5 text-[#E85A1B]" />
                  <span>Khi khách bấm nút sẽ đi đâu?</span>
                </p>
                <select
                  value={hrefDraft}
                  onChange={(e) => {
                    setHrefDraft(e.target.value);
                    onApplyElementPatch?.({ href: e.target.value });
                    toast.success('Đã gắn đường dẫn cho nút bấm');
                  }}
                  className="w-full rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] px-2.5 py-1.5 text-xs text-[#2C2825] focus:border-[#E85A1B] focus:outline-none dark:border-dk-border dark:bg-dk-surface dark:text-dk-text"
                >
                  <option value="">-- Chọn đích đến nhanh --</option>
                  <option value="/">Trang chủ (/)</option>
                  {subpages.map((sp) => (
                    <option key={sp.id} value={`/${sp.path}`}>
                      Trang con: {sp.title} (/{sp.path})
                    </option>
                  ))}
                  <option value="#dang-ky">Cuộn xuống Biểu mẫu đăng ký</option>
                </select>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={hrefDraft}
                    onChange={(e) => setHrefDraft(e.target.value)}
                    placeholder="https://zalo.me/... hoặc /bang-gia"
                    className="flex-1 min-w-0 rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] px-2.5 py-1 text-xs font-mono text-[#2C2825] focus:border-[#E85A1B] focus:outline-none dark:border-dk-border dark:bg-dk-surface dark:text-dk-text"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onApplyElementPatch?.({ href: hrefDraft });
                      toast.success('Đã lưu đường dẫn');
                    }}
                    className="rounded-xl bg-[#E85A1B] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#D14C12]"
                  >
                    Lưu
                  </button>
                </div>
                <div>
                  <p className="text-[11px] font-bold text-[#2C2825] dark:text-dk-text mb-1.5">Bo góc nút</p>
                  <div className="grid grid-cols-3 gap-1">
                    {RADIUS_OPTIONS.map((r) => (
                      <button
                        key={r.value}
                        type="button"
                        onClick={() => onApplyElementPatch?.({ borderRadius: r.value })}
                        className="rounded-lg border border-[#E5DDD0] bg-[#FBF8F3] py-1 text-[11px] font-semibold text-[#57514A] hover:border-[#E85A1B] dark:border-dk-border dark:bg-dk-surface dark:text-dk-text2"
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Tải ảnh trực tiếp khi chọn Hình ảnh */}
            {isImg && (
              <div className="rounded-2xl border border-[#ECE6DC] bg-white p-3 space-y-2.5 dark:border-dk-border dark:bg-dk-inset">
                <p className="text-[11px] font-bold text-[#2C2825] dark:text-dk-text flex items-center gap-1">
                  <HiOutlinePhotograph className="w-3.5 h-3.5 text-[#E85A1B]" />
                  <span>Đổi hình ảnh</span>
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleUploadImage}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <HiOutlineUpload className="w-3.5 h-3.5" />
                  <span>{uploading ? 'Đang tải ảnh lên...' : 'Tải ảnh từ máy tính'}</span>
                </button>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={srcDraft}
                    onChange={(e) => setSrcDraft(e.target.value)}
                    placeholder="Hoặc dán link ảnh https://..."
                    className="flex-1 min-w-0 rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] px-2.5 py-1 text-xs text-[#2C2825] dark:border-dk-border dark:bg-dk-surface dark:text-dk-text"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onApplyElementPatch?.({ src: srcDraft });
                      toast.success('Đã đổi ảnh');
                    }}
                    className="rounded-xl border border-[#F5CBB6] bg-[#FFF4EE] px-2.5 py-1 text-[11px] font-semibold text-[#B84312]"
                  >
                    Đổi
                  </button>
                </div>
              </div>
            )}

            {/* Màu nền & Đổi kiểu bố cục khối */}
            <div className="rounded-2xl border border-[#ECE6DC] bg-white p-3 space-y-2.5 dark:border-dk-border dark:bg-dk-inset">
              <div>
                <p className="text-[11px] font-bold text-[#2C2825] dark:text-dk-text mb-1.5">Màu nền</p>
                <div className="flex flex-wrap gap-1.5">
                  {BG_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => onApplyElementPatch?.({ backgroundColor: hex })}
                      className="h-6 w-6 rounded-full border border-[#D8CEC0] shadow-2xs hover:scale-110 transition-transform"
                      style={{ backgroundColor: hex }}
                      title={hex}
                    />
                  ))}
                </div>
              </div>

              {selectedElement.sectionIndex >= 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeHtml?.(switchSectionLayoutVariant(html, selectedElement.sectionIndex));
                    toast.success('Đã đổi kiểu bố cục khối trong 1 giây!');
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] hover:border-[#E85A1B] hover:text-[#E85A1B] py-1.5 text-xs font-semibold text-[#57514A] dark:border-dk-border dark:bg-dk-surface dark:text-dk-text2"
                >
                  <HiOutlineSwitchHorizontal className="w-3.5 h-3.5" />
                  <span>Đổi kiểu bố cục khối này</span>
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            {/* 1. Đổi bảng màu toàn trang trong 1 giây */}
            <div className="rounded-2xl border border-[#ECE6DC] bg-white p-3 space-y-2 dark:border-dk-border dark:bg-dk-inset">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2C2825] dark:text-dk-text">
                  <HiOutlineColorSwatch className="w-3.5 h-3.5 text-[#E85A1B]" />
                  Đổi bảng màu (1 giây)
                </span>
                {activeTheme && (
                  <button
                    type="button"
                    onClick={() => onChangeHtml?.(applyInstantTheme(html, 'reset'))}
                    className="text-[10px] font-semibold text-[#8A8177] hover:text-[#E85A1B] underline"
                  >
                    Màu gốc
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {INSTANT_THEMES.map((theme) => (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => {
                      onChangeHtml?.(applyInstantTheme(html, theme.id));
                      toast.success(`Đã đổi sang bảng màu "${theme.label}"`);
                    }}
                    className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-semibold transition-colors ${
                      activeTheme === theme.id
                        ? 'border-[#E85A1B] bg-[#FFF4EE] text-[#B84312] dark:border-orange-700 dark:bg-orange-950/40 dark:text-orange-300'
                        : 'border-[#ECE6DC] bg-[#FBF8F3] text-[#57514A] hover:border-[#F5CBB6] dark:border-dk-border dark:bg-dk-surface dark:text-dk-text2'
                    }`}
                  >
                    <span className="flex items-center -space-x-1 shrink-0" aria-hidden>
                      {theme.swatches.map((hex) => (
                        <span
                          key={hex}
                          className="h-3.5 w-3.5 rounded-full border border-white shadow-2xs"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </span>
                    <span className="truncate">{theme.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Sơ đồ Phễu chuyển đổi 1 dòng */}
            <div className="rounded-2xl border border-[#ECE6DC] bg-white p-3 space-y-2 dark:border-dk-border dark:bg-dk-inset">
              <p className="text-[11px] font-bold text-[#2C2825] dark:text-dk-text">Phễu chuyển đổi của Website</p>
              <div className="flex flex-wrap items-center gap-1 text-[10px] font-semibold">
                <span className="rounded-full bg-[#FFF4EE] text-[#B84312] px-2 py-0.5">Trang chủ</span>
                <span className="text-[#8A8177]">→</span>
                <span className="rounded-full bg-[#FBF8F3] border border-[#ECE6DC] text-[#57514A] px-2 py-0.5">Biểu mẫu</span>
                <span className="text-[#8A8177]">→</span>
                <span
                  className={`rounded-full px-2 py-0.5 ${
                    subpages.some((p) => p.path === 'cam-on')
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}
                >
                  /cam-on
                </span>
                <span className="text-[#8A8177]">→</span>
                <span className="rounded-full bg-[#FBF8F3] border border-[#ECE6DC] text-[#57514A] px-2 py-0.5">Zalo/Email</span>
              </div>
              {subpages.length > 0 && onSyncHeaderFooterAll && (
                <button
                  type="button"
                  onClick={onSyncHeaderFooterAll}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#F5CBB6] bg-[#FFF4EE] hover:bg-[#FFE6D9] py-1.5 text-[11px] font-semibold text-[#B84312]"
                >
                  <HiOutlineRefresh className="w-3.5 h-3.5" />
                  <span>Đồng bộ Menu &amp; Chân trang</span>
                </button>
              )}
            </div>

            {/* 3. Publish Readiness Checklist (5 tiêu chí chốt đơn) */}
            <div className="rounded-2xl border border-[#ECE6DC] bg-white p-3 space-y-2 dark:border-dk-border dark:bg-dk-inset">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold text-[#2C2825] dark:text-dk-text">Chuẩn chốt đơn</p>
                <span className="rounded-full bg-[#FFF4EE] px-2 py-0.5 text-[10px] font-bold text-[#E85A1B]">
                  {readiness.passedCount}/{readiness.total} đạt
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#F3EDE4] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#E85A1B] transition-all duration-300"
                  style={{ width: `${readiness.score}%` }}
                />
              </div>
              <div className="space-y-1.5 pt-1">
                {readiness.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-2 rounded-xl bg-[#FBF8F3] dark:bg-dk-surface px-2 py-1.5 text-[11px]"
                  >
                    <div className="flex items-start gap-1.5 min-w-0">
                      {item.passed ? (
                        <HiOutlineCheckCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <HiOutlineExclamationCircle className="w-3.5 h-3.5 text-[#E85A1B] shrink-0 mt-0.5" />
                      )}
                      <span className={item.passed ? 'text-[#66625B] line-through' : 'text-[#2C2825] dark:text-dk-text font-medium'}>
                        {item.label}
                      </span>
                    </div>
                    {!item.passed && (
                      <button
                        type="button"
                        onClick={() => handleChecklistAction(item)}
                        className="shrink-0 text-[10px] font-bold text-[#E85A1B] hover:underline"
                      >
                        Sửa
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
