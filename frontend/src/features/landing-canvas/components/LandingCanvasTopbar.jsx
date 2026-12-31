import { useMemo, useRef, useCallback, useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import {
  HiOutlineChevronLeft,
  HiOutlineTemplate,
  HiOutlineClock,
  HiOutlineCog,
  HiOutlineDocumentText,
  HiOutlineCode,
  HiOutlineClipboardList,
  HiOutlineChevronDown,
  HiOutlineCheck,
  HiOutlineRefresh,
  HiOutlineDesktopComputer,
  HiOutlineDeviceMobile,
  HiOutlineDotsHorizontal,
  HiOutlineReply,
} from 'react-icons/hi';
import { useI18n } from '../../../i18n';

/**
 * Topbar 52px (h-[52px]) studio chuyên nghiệp, giải phóng tối đa chiều cao.
 *
 * Gộp các điều khiển xem trước (Preview controls: Xem trước/Code, Desktop/Tablet/Mobile, Zoom, Fit)
 * lên chính giữa thanh Topbar, giúp loại bỏ hoàn toàn thanh Preview Toolbar riêng biệt (tiết kiệm ~56px).
 */
export default function LandingCanvasTopbar({
  form,
  setForm,
  editingId,
  saving,
  onClose,
  onSave,
  activeModalTab,
  onOpenSettingTab,
  onOpenTemplateGallery,
  onOpenVersionHistory,
  onOpenImportHtml,
  // Preview controls tinh gọn: chỉ Máy tính / Điện thoại + Hoàn tác / Làm lại + Trang con
  viewport = 'desktop',
  onViewportChange,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  activePagePath = '/',
  subpagesCount = 0,
  onOpenPagesTab,
  showPreviewControls = false,
}) {
  const tc = useI18n('landingCanvas.topbar');
  const linkedFormsCount = Array.isArray(form?.linkedForms) ? form.linkedForms.length : 0;
  const ti = useI18n('landingCanvas.importHtml');
  const closeBtnRef = useRef(null);

  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsMenuRef = useRef(null);

  // Đóng dropdown khi click outside hoặc nhấn phím Escape
  useEffect(() => {
    if (!toolsOpen) return;
    const handleClickOutside = (e) => {
      if (toolsMenuRef.current && !toolsMenuRef.current.contains(e.target)) {
        setToolsOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setToolsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [toolsOpen]);

  const titleMaxLength = useMemo(() => 200, []);

  const handleTitleChange = useCallback(
    (e) => {
      const value = e.target.value.slice(0, titleMaxLength);
      setForm((p) => ({ ...p, title: value }));
    },
    [setForm, titleMaxLength]
  );

  const handleSave = useCallback(() => {
    if (!String(form.title || '').trim()) {
      toast.error(tc('titleRequiredToast'));
      return;
    }
    onSave?.();
  }, [form.title, onSave, tc]);

  return (
    <div className="h-[52px] bg-white dark:bg-dk-surface border-b border-gray-200/90 dark:border-dk-border flex items-center justify-between px-3 sm:px-4 shrink-0 select-none shadow-2xs z-20 gap-2">
      {/* Cụm Trái: Nút Quay lại + Ô nhập Tên trang rộng rãi */}
      <div className="flex items-center gap-2 min-w-0 flex-1 max-w-[360px] lg:max-w-md shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-full text-[#66625B] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text hover:bg-[#F3EFE8] dark:hover:bg-dk-raised transition-colors shrink-0"
          title={tc('backTooltip')}
          ref={closeBtnRef}
        >
          <HiOutlineChevronLeft className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 bg-[#FBF8F3] dark:bg-dk-raised hover:bg-[#F3EFE8]/80 dark:hover:bg-dk-strong focus-within:bg-white dark:focus-within:bg-dk-raised border border-[#E5DDD0] dark:border-dk-border/80 focus-within:border-[#E85A1B] focus-within:ring-2 focus-within:ring-[#E85A1B]/15 rounded-full px-3.5 h-[36px] transition-all w-full box-border">
          <HiOutlineDocumentText className="w-4 h-4 text-[#E85A1B] shrink-0" />
          <input
            type="text"
            value={form.title || ''}
            onChange={handleTitleChange}
            placeholder={tc('titlePlaceholder')}
            className="text-xs sm:text-sm font-semibold text-[#2C2825] dark:text-dk-text bg-transparent border-none focus:outline-none min-w-0 flex-1 placeholder:text-[#8A8177] dark:placeholder:text-dk-muted placeholder:font-normal"
          />
          {!form.title?.trim() && (
            <span className="text-[10px] font-medium text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/60 px-2 py-0.5 rounded-full shrink-0 hidden sm:inline">
              {tc('titleRequired')}
            </span>
          )}
        </div>
      </div>

      {/* Cụm Giữa: Đúng 1 thanh điều khiển duy nhất — Máy tính / Điện thoại + Hoàn tác / Làm lại */}
      {showPreviewControls && (
        <div className="hidden md:flex items-center gap-2 min-w-0 shrink">
          <div className="inline-flex items-center gap-0.5 p-1 rounded-full bg-[#F3EFE8] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border">
            <button
              type="button"
              onClick={() => onViewportChange?.('desktop')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-full transition-colors ${
                viewport === 'desktop'
                  ? 'bg-white dark:bg-dk-surface text-[#E85A1B] shadow-2xs'
                  : 'text-[#57514A] dark:text-dk-text2 hover:text-[#2C2825]'
              }`}
              title="Xem bản Máy tính"
            >
              <HiOutlineDesktopComputer className="w-3.5 h-3.5" />
              <span>Máy tính</span>
            </button>
            <button
              type="button"
              onClick={() => onViewportChange?.('mobile')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-full transition-colors ${
                viewport === 'mobile'
                  ? 'bg-white dark:bg-dk-surface text-[#E85A1B] shadow-2xs'
                  : 'text-[#57514A] dark:text-dk-text2 hover:text-[#2C2825]'
              }`}
              title="Xem bản Điện thoại"
            >
              <HiOutlineDeviceMobile className="w-3.5 h-3.5" />
              <span>Điện thoại</span>
            </button>
          </div>

          {onOpenPagesTab && (
            <button
              type="button"
              onClick={onOpenPagesTab}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#ECE6DC] bg-[#FBF8F3] hover:border-[#E85A1B] px-3 py-1 text-xs font-semibold text-[#57514A] hover:text-[#E85A1B] dark:border-dk-border dark:bg-dk-inset dark:text-dk-text2 transition-colors"
              title="Chuyển trang hoặc thêm trang con (/bang-gia, /gioi-thieu, /cam-on...)"
            >
              <span>
                {activePagePath === '/'
                  ? `Trang chủ${subpagesCount > 0 ? ` (${1 + subpagesCount} trang)` : ''}`
                  : activePagePath}
              </span>
              <HiOutlineChevronDown className="w-3.5 h-3.5" />
            </button>
          )}

          {(onUndo || onRedo) && (
            <div className="inline-flex items-center gap-0.5">
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                className="p-1.5 rounded-full text-[#66625B] hover:bg-[#F3EFE8] hover:text-[#2C2825] disabled:opacity-30 transition-colors"
                title="Hoàn tác (Ctrl+Z)"
              >
                <HiOutlineReply className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo}
                className="p-1.5 rounded-full text-[#66625B] hover:bg-[#F3EFE8] hover:text-[#2C2825] disabled:opacity-30 transition-colors"
                title="Làm lại (Ctrl+Shift+Z)"
              >
                <HiOutlineReply className="w-4 h-4 -scale-x-100" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Cụm Phải: Cài đặt, Menu ⋯ gọn, Lưu */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Settings button */}
        <button
          type="button"
          onClick={() => onOpenSettingTab?.('page')}
          className={`h-[36px] px-3.5 rounded-full text-xs sm:text-sm font-semibold transition-all inline-flex items-center justify-center gap-1.5 box-border ${
            activeModalTab
              ? 'bg-[#E85A1B] text-white shadow-xs border border-transparent'
              : 'bg-[#FBF8F3] dark:bg-dk-raised text-[#2C2825] dark:text-dk-text hover:bg-[#F3EFE8] dark:hover:bg-dk-strong border border-[#ECE6DC] dark:border-dk-border/60'
          }`}
        >
          <HiOutlineCog className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline">{tc('settings')}</span>
        </button>

        {/* Menu ⋯ gọn kín đáo (chỉ giữ Mẫu sẵn, Nhập HTML, Lịch sử) */}
        <div className="relative" ref={toolsMenuRef}>
          <button
            type="button"
            onClick={() => setToolsOpen((prev) => !prev)}
            className={`h-[36px] w-[36px] rounded-full text-xs font-medium transition-all inline-flex items-center justify-center border box-border ${
              toolsOpen
                ? 'bg-[#FFF4EE] text-[#E85A1B] border-[#F5CBB6]'
                : 'bg-white dark:bg-dk-raised text-[#57514A] dark:text-dk-text border-[#ECE6DC] dark:border-dk-border/80 hover:bg-[#FBF8F3]'
            }`}
            title={tc('toolsTooltip') || 'Công cụ'}
            aria-label={tc('tools') || 'Công cụ'}
          >
            <HiOutlineDotsHorizontal className="w-4 h-4" />
          </button>

          {toolsOpen && (
            <div className="absolute right-0 mt-1.5 w-60 bg-white dark:bg-dk-surface rounded-2xl shadow-xl border border-[#ECE6DC] dark:border-dk-border py-1.5 z-50">
              <button
                type="button"
                onClick={() => {
                  setToolsOpen(false);
                  onOpenTemplateGallery?.();
                }}
                className="w-full text-left px-3.5 py-2 text-xs sm:text-sm text-[#2C2825] dark:text-dk-text hover:bg-[#FFF4EE] flex items-center gap-2.5 transition-colors"
              >
                <HiOutlineTemplate className="w-4 h-4 text-[#E85A1B] shrink-0" />
                <span className="font-semibold">{tc('templates')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setToolsOpen(false);
                  onOpenImportHtml?.();
                }}
                className="w-full text-left px-3.5 py-2 text-xs sm:text-sm text-[#2C2825] dark:text-dk-text hover:bg-[#FFF4EE] flex items-center gap-2.5 transition-colors"
              >
                <HiOutlineCode className="w-4 h-4 text-[#66625B] shrink-0" />
                <span className="font-semibold">{ti('button')}</span>
              </button>

              {editingId ? (
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    onOpenVersionHistory?.();
                  }}
                  className="w-full text-left px-3.5 py-2 text-xs sm:text-sm text-[#2C2825] dark:text-dk-text hover:bg-[#FFF4EE] flex items-center gap-2.5 transition-colors"
                >
                  <HiOutlineClock className="w-4 h-4 text-[#66625B] shrink-0" />
                  <span className="font-semibold">{tc('history')}</span>
                </button>
              ) : null}
            </div>
          )}
        </div>

        {/* PR-5b-2b mục 7 / PR-6 — chỉ hiện khi landing này có Biểu mẫu gắn: 1 biểu mẫu → mở thẳng trình soạn của nó;
            nhiều biểu mẫu → mở mục Biểu mẫu (danh sách đầy đủ + từng biểu mẫu nằm ở Cài đặt trang). */}
        {linkedFormsCount > 0 ? (
          <a
            href={linkedFormsCount === 1 ? `/app/forms/${form.linkedForms[0].id}/edit` : '/app/forms'}
            target="_blank"
            rel="noopener noreferrer"
            title={linkedFormsCount === 1 ? tc('openLinkedForm') : tc('openLinkedForms', { count: linkedFormsCount })}
            className="h-[36px] px-2.5 rounded-xl transition-colors text-blue-700 dark:text-blue-400 bg-blue-50/80 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 border border-blue-200/80 dark:border-blue-800/60 inline-flex items-center justify-center gap-1.5 text-xs font-semibold box-border"
          >
            <HiOutlineClipboardList className="w-4 h-4" />
            <span className="hidden lg:inline">
              {linkedFormsCount === 1 ? tc('openLinkedForm') : tc('openLinkedForms', { count: linkedFormsCount })}
            </span>
          </a>
        ) : null}

        <div className="w-px h-5 bg-gray-200 dark:bg-dk-raised mx-0.5 sm:mx-1" />

        {/* Nút Lưu chính (đã bỏ nút Đóng thừa vì đã có nút Quay lại bên trái) */}
        <div className="inline-flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={Boolean(saving)}
            className="inline-flex items-center justify-center h-[36px] px-4 sm:px-5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white border border-transparent active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed text-xs sm:text-sm font-semibold transition-all shadow-sm gap-1.5 box-border"
          >
            {saving ? (
              <HiOutlineRefresh className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <HiOutlineCheck className="w-3.5 h-3.5" />
            )}
            <span>{saving ? tc('saving') : tc('save')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
