import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import {
  HiOutlineArrowDown,
  HiOutlineArrowUp,
  HiOutlineColorSwatch,
  HiOutlineEye,
  HiOutlineEyeOff,
  HiOutlinePlus,
  HiOutlineSparkles,
  HiOutlineTrash,
  HiOutlineViewList,
  HiOutlineX,
} from 'react-icons/hi';
import {
  INSTANT_THEMES,
  SECTION_PRESETS,
  appendPresetSection,
  applyInstantTheme,
  deleteHtmlSection,
  detectAppliedTheme,
  moveHtmlSection,
  parseHtmlSections,
  toggleHtmlSectionVisibility,
} from '../utils/landingSections.util.js';

/**
 * Bảng quản lý Khối nội dung & Đổi bảng màu tức thì 1 giây (Wave 2 Landing Studio).
 */
export default function SectionManagerPanel({
  html = '',
  onChangeHtml,
  onAskAiForSection,
  onClose,
}) {
  const [showAddPicker, setShowAddPicker] = useState(false);

  const sections = useMemo(() => parseHtmlSections(html), [html]);
  const activeTheme = useMemo(() => detectAppliedTheme(html), [html]);

  const handleApplyTheme = (themeId) => {
    const next = applyInstantTheme(html, themeId);
    onChangeHtml?.(next);
    if (themeId === 'reset') {
      toast.success('Đã khôi phục màu gốc của trang');
    } else {
      const found = INSTANT_THEMES.find((t) => t.id === themeId);
      toast.success(`Đã đổi sang bảng màu "${found?.label || themeId}"`);
    }
  };

  const handleMove = (index, direction) => {
    onChangeHtml?.(moveHtmlSection(html, index, direction));
  };

  const handleToggleVisibility = (index) => {
    onChangeHtml?.(toggleHtmlSectionVisibility(html, index));
  };

  const handleDelete = (index, label) => {
    onChangeHtml?.(deleteHtmlSection(html, index));
    toast.success(`Đã xoá khối "${label}"`);
  };

  const handleAddPreset = (preset) => {
    onChangeHtml?.(appendPresetSection(html, preset.key));
    setShowAddPicker(false);
    toast.success(`Đã thêm khối "${preset.label}" vào trang`);
  };

  return (
    <div
      className="w-full rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-3.5 shadow-xs space-y-3.5"
      data-testid="section-manager-panel"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-[#FFF4EE] text-[#E85A1B] dark:bg-orange-950/40 dark:text-orange-400">
            <HiOutlineViewList className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-[#2C2825] dark:text-dk-text truncate">
              Quản lý khối &amp; Đổi màu tức thì
            </h3>
            <p className="text-[11px] text-[#66625B] dark:text-dk-text2 truncate">
              Sắp xếp, ẩn/hiện, thêm khối sẵn hoặc đổi bảng màu trong 1 giây không tốn lượt AI.
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-[#8A8177] hover:text-[#2C2825] hover:bg-[#FBF8F3] dark:text-dk-muted dark:hover:bg-dk-raised transition-colors"
            title="Đóng bảng quản lý khối"
          >
            <HiOutlineX className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* 1. Đổi bảng màu tức thì 1 giây */}
      <div className="rounded-xl border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#2C2825] dark:text-dk-text">
            <HiOutlineColorSwatch className="w-3.5 h-3.5 text-[#E85A1B]" />
            Đổi bảng màu tức thì (1 giây)
          </span>
          {activeTheme && (
            <button
              type="button"
              onClick={() => handleApplyTheme('reset')}
              className="text-[11px] font-semibold text-[#8A8177] hover:text-[#E85A1B] underline"
            >
              Về màu gốc
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {INSTANT_THEMES.map((theme) => {
            const isActive = activeTheme === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => handleApplyTheme(theme.id)}
                className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-semibold transition-colors ${
                  isActive
                    ? 'border-[#E85A1B] bg-[#FFF4EE] text-[#B84312] dark:border-orange-700 dark:bg-orange-950/40 dark:text-orange-300'
                    : 'border-[#E5DDD0] bg-white text-[#57514A] hover:border-[#F5CBB6] dark:border-dk-border dark:bg-dk-surface dark:text-dk-text2'
                }`}
              >
                <span className="flex items-center -space-x-1 shrink-0" aria-hidden>
                  {theme.swatches.map((hex) => (
                    <span
                      key={hex}
                      className="h-3 w-3 rounded-full border border-white shadow-2xs"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </span>
                <span className="truncate">{theme.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Danh sách các khối trên trang */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-[#2C2825] dark:text-dk-text">
            Các khối trên trang ({sections.length})
          </span>
          <button
            type="button"
            onClick={() => setShowAddPicker((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors"
          >
            <HiOutlinePlus className="w-3.5 h-3.5" />
            <span>Thêm khối có sẵn</span>
          </button>
        </div>

        {showAddPicker && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 rounded-xl border border-[#F5CBB6] bg-[#FFF9F5] p-2.5 dark:border-orange-900/50 dark:bg-orange-950/20">
            {SECTION_PRESETS.map((preset) => (
              <button
                key={preset.key}
                type="button"
                onClick={() => handleAddPreset(preset)}
                className="flex flex-col items-start rounded-xl border border-[#ECE6DC] bg-white px-3 py-2 text-left hover:border-[#E85A1B] hover:bg-[#FFF4EE] dark:border-dk-border dark:bg-dk-surface transition-colors"
              >
                <span className="text-xs font-bold text-[#2C2825] dark:text-dk-text">{preset.label}</span>
                <span className="text-[11px] text-[#66625B] dark:text-dk-text2 line-clamp-1">{preset.description}</span>
              </button>
            ))}
          </div>
        )}

        {sections.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#E5DDD0] px-3 py-2.5 text-center text-[11px] text-[#8A8177] dark:border-dk-border dark:text-dk-muted">
            Trang hiện chưa chia theo thẻ khối riêng lẻ. Bạn có thể bấm &ldquo;Thêm khối có sẵn&rdquo; ở trên để chèn nhanh!
          </p>
        ) : (
          <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
            {sections.map((sec, idx) => (
              <div
                key={`${sec.index}-${sec.label}`}
                className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-xs ${
                  sec.hidden
                    ? 'border-dashed border-[#E5DDD0] bg-[#FBF8F3]/60 text-[#8A8177] dark:border-dk-border dark:bg-dk-inset/50'
                    : 'border-[#ECE6DC] bg-[#FBF8F3] text-[#2C2825] dark:border-dk-border dark:bg-dk-inset dark:text-dk-text'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-[10px] font-bold text-[#66625B] border border-[#ECE6DC] dark:bg-dk-surface dark:border-dk-border dark:text-dk-text2">
                    {idx + 1}
                  </span>
                  <span className={`truncate font-medium ${sec.hidden ? 'line-through' : ''}`}>
                    {sec.label}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {onAskAiForSection && (
                    <button
                      type="button"
                      onClick={() =>
                        onAskAiForSection(
                          `Chỉ chỉnh sửa và làm đẹp lại riêng khối "${sec.label}" (khối số ${idx + 1}), giữ nguyên các khối khác trên trang.`
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-full border border-[#F5CBB6] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#E85A1B] hover:bg-[#FFF4EE] dark:border-orange-900/60 dark:bg-dk-surface dark:text-orange-400"
                      title="Nhờ AI viết lại hoặc làm đẹp riêng khối này"
                    >
                      <HiOutlineSparkles className="w-3 h-3" />
                      <span className="hidden sm:inline">AI sửa</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleMove(idx, 'up')}
                    disabled={idx === 0}
                    className="p-1 rounded-lg text-[#66625B] hover:bg-white hover:text-[#2C2825] disabled:opacity-30 dark:text-dk-text2 dark:hover:bg-dk-surface"
                    title="Đưa lên trên"
                  >
                    <HiOutlineArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMove(idx, 'down')}
                    disabled={idx === sections.length - 1}
                    className="p-1 rounded-lg text-[#66625B] hover:bg-white hover:text-[#2C2825] disabled:opacity-30 dark:text-dk-text2 dark:hover:bg-dk-surface"
                    title="Đưa xuống dưới"
                  >
                    <HiOutlineArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleVisibility(idx)}
                    className="p-1 rounded-lg text-[#66625B] hover:bg-white hover:text-[#2C2825] dark:text-dk-text2 dark:hover:bg-dk-surface"
                    title={sec.hidden ? 'Hiện lại khối này' : 'Ẩn tạm khối này'}
                  >
                    {sec.hidden ? <HiOutlineEyeOff className="w-3.5 h-3.5" /> : <HiOutlineEye className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(idx, sec.label)}
                    className="p-1 rounded-lg text-[#8A8177] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                    title="Xoá khối này"
                  >
                    <HiOutlineTrash className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
