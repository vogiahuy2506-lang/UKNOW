import { useState } from 'react';
import toast from 'react-hot-toast';
import {
  HiOutlineDocumentText,
  HiOutlineHome,
  HiOutlinePlus,
  HiOutlineRefresh,
  HiOutlineSparkles,
  HiOutlineTrash,
} from 'react-icons/hi';
import {
  SUBPAGE_PRESETS,
  buildSubpagePresetHtml,
} from '../utils/siteStudioPresets.util.js';

/**
 * Tab "Trang" (Pages Panel kiểu Figma) ở Cột Trái Studio:
 * - Quản lý Trang chủ (/) và toàn bộ trang con (/gioi-thieu, /bang-gia, /cam-on...)
 * - Thêm trang con mới (chọn mẫu sẵn hoặc nhờ AI tạo đồng bộ với Trang chủ)
 * - Đồng bộ Global Header & Footer sang tất cả trang con chỉ bằng 1 bấm
 */
export default function StudioPagesPanel({
  editingId,
  siteTitle = 'Thương hiệu của bạn',
  siteSlug = '',
  subpages = [],
  activePageId = 'home', // 'home' | number (subpage.id)
  onSelectPage,
  onCreateSubpage,
  onDeleteSubpage,
  onSyncHeaderFooterAll,
  onAskAiCreateSubpage,
  syncingGlobal = false,
}) {
  const [showAdd, setShowAdd] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customPath, setCustomPath] = useState('');
  const [useAiForNew, setUseAiForNew] = useState(false);
  const [creating, setCreating] = useState(false);

  const handleQuickCreatePreset = async (preset) => {
    if (!editingId) {
      toast('Hãy bấm Lưu Trang chủ trước khi thêm trang con nhé!', { icon: '💡' });
      return;
    }
    setCreating(true);
    try {
      const htmlContent = buildSubpagePresetHtml(preset.key, siteTitle || 'Thương hiệu của bạn', [
        ...subpages,
        { path: preset.path, title: preset.title, isPublished: true },
      ]);
      const created = await onCreateSubpage?.({
        path: preset.path,
        title: preset.title,
        htmlContent,
        isPublished: true,
      });
      setShowAdd(false);
      if (created && useAiForNew && onAskAiCreateSubpage) {
        onAskAiCreateSubpage(created);
      }
    } finally {
      setCreating(false);
    }
  };

  const handleCreateCustom = async (e) => {
    e.preventDefault();
    if (!editingId) {
      toast('Hãy bấm Lưu Trang chủ trước khi thêm trang con nhé!', { icon: '💡' });
      return;
    }
    if (!customTitle.trim()) return;
    setCreating(true);
    try {
      const htmlContent = buildSubpagePresetHtml('dich-vu', siteTitle || 'Thương hiệu của bạn', subpages);
      const created = await onCreateSubpage?.({
        title: customTitle.trim(),
        path: customPath.trim() || customTitle.trim(),
        htmlContent,
        isPublished: true,
      });
      setCustomTitle('');
      setCustomPath('');
      setShowAdd(false);
      if (created && useAiForNew && onAskAiCreateSubpage) {
        onAskAiCreateSubpage(created);
      }
    } finally {
      setCreating(false);
    }
  };

  const existingPaths = new Set((subpages || []).map((p) => p.path));

  return (
    <div className="flex flex-col h-full bg-[#FBF8F3] dark:bg-dk-surface">
      <div className="px-3.5 py-3 border-b border-[#ECE6DC] dark:border-dk-border flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs font-bold text-[#2C2825] dark:text-dk-text">Trang trong Website</h3>
          <p className="text-[11px] text-[#66625B] dark:text-dk-text2 truncate">
            {siteSlug ? `${siteSlug}.founderai.biz` : 'Chung 1 tên miền, nhiều trang con'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((p) => !p)}
          className="inline-flex items-center gap-1 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors shrink-0"
        >
          <HiOutlinePlus className="w-3.5 h-3.5" />
          <span>Thêm trang</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {!editingId && (
          <div className="rounded-xl border border-[#F5CBB6] bg-[#FFF4EE] px-3 py-2 text-[11px] text-[#B84312] dark:border-orange-900/60 dark:bg-orange-950/30 dark:text-orange-300">
            Mẹo: Bấm <strong>Lưu</strong> Trang chủ 1 lần là bạn có thể tạo thêm không giới hạn trang con (/bang-gia, /gioi-thieu, /cam-on...) trên cùng tên miền.
          </div>
        )}

        {/* Trang chủ (/) */}
        <button
          type="button"
          onClick={() => onSelectPage?.('home')}
          className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors ${
            activePageId === 'home'
              ? 'border-[#E85A1B] bg-white shadow-2xs dark:bg-dk-raised'
              : 'border-[#ECE6DC] bg-white/70 hover:bg-white dark:border-dk-border dark:bg-dk-inset'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#FFF4EE] text-[#E85A1B] dark:bg-orange-950/40 dark:text-orange-400">
              <HiOutlineHome className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#2C2825] dark:text-dk-text truncate">
                {siteTitle || 'Trang chủ'}
              </p>
              <p className="text-[11px] text-[#8A8177] dark:text-dk-muted font-mono">/</p>
            </div>
          </div>
          <span className="rounded-full bg-[#FBF8F3] border border-[#ECE6DC] px-2 py-0.5 text-[10px] font-semibold text-[#66625B] dark:bg-dk-surface dark:border-dk-border dark:text-dk-text2">
            Chính
          </span>
        </button>

        {/* Danh sách các trang con */}
        {subpages.map((sp) => {
          const isActive = activePageId === sp.id;
          return (
            <div
              key={sp.id}
              className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 transition-colors ${
                isActive
                  ? 'border-[#E85A1B] bg-white shadow-2xs dark:bg-dk-raised'
                  : 'border-[#ECE6DC] bg-white/70 hover:bg-white dark:border-dk-border dark:bg-dk-inset'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectPage?.(sp.id)}
                className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
              >
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#FBF8F3] text-[#57514A] border border-[#ECE6DC] dark:bg-dk-surface dark:border-dk-border dark:text-dk-text2">
                  <HiOutlineDocumentText className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#2C2825] dark:text-dk-text truncate">{sp.title}</p>
                  <p className="text-[11px] text-[#8A8177] dark:text-dk-muted font-mono truncate">/{sp.path}</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => onDeleteSubpage?.(sp)}
                className="p-1.5 rounded-lg text-[#8A8177] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 shrink-0"
                title={`Xoá trang /${sp.path}`}
              >
                <HiOutlineTrash className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}

        {/* Form thêm trang con */}
        {showAdd && (
          <div className="rounded-2xl border border-[#F5CBB6] bg-white p-3 space-y-2.5 shadow-xs dark:border-orange-900/50 dark:bg-dk-inset">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-[#2C2825] dark:text-dk-text">Chọn nhanh mẫu trang con</p>
              <label className="inline-flex items-center gap-1 text-[11px] font-medium text-[#E85A1B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={useAiForNew}
                  onChange={(e) => setUseAiForNew(e.target.checked)}
                  className="accent-[#E85A1B]"
                />
                <HiOutlineSparkles className="w-3.5 h-3.5" />
                <span>AI viết đồng bộ</span>
              </label>
            </div>

            <div className="space-y-1.5">
              {SUBPAGE_PRESETS.map((preset) => {
                const alreadyExists = existingPaths.has(preset.path);
                return (
                  <button
                    key={preset.key}
                    type="button"
                    disabled={creating || alreadyExists}
                    onClick={() => handleQuickCreatePreset(preset)}
                    className="w-full flex items-center justify-between gap-2 rounded-xl border border-[#ECE6DC] bg-[#FBF8F3] px-2.5 py-2 text-left hover:border-[#E85A1B] hover:bg-[#FFF4EE] disabled:opacity-45 transition-colors dark:border-dk-border dark:bg-dk-surface"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#2C2825] dark:text-dk-text truncate">{preset.title}</p>
                      <p className="text-[10px] text-[#66625B] dark:text-dk-text2 truncate">/{preset.path} · {preset.description}</p>
                    </div>
                    <span className="text-[10px] font-semibold text-[#E85A1B] shrink-0">
                      {alreadyExists ? 'Đã có' : '+ Tạo'}
                    </span>
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleCreateCustom} className="pt-2 border-t border-[#ECE6DC] dark:border-dk-border space-y-1.5">
              <p className="text-[11px] font-semibold text-[#66625B] dark:text-dk-text2">Hoặc tự đặt trang mới</p>
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="Tên trang (VD: Chính sách bảo hành)"
                className="w-full rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] px-2.5 py-1.5 text-xs text-[#2C2825] focus:border-[#E85A1B] focus:outline-none dark:border-dk-border dark:bg-dk-surface dark:text-dk-text"
              />
              <input
                type="text"
                value={customPath}
                onChange={(e) => setCustomPath(e.target.value)}
                placeholder="Đường dẫn (VD: bao-hanh, để trống tự tạo)"
                className="w-full rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] px-2.5 py-1.5 text-xs font-mono text-[#2C2825] focus:border-[#E85A1B] focus:outline-none dark:border-dk-border dark:bg-dk-surface dark:text-dk-text"
              />
              <button
                type="submit"
                disabled={creating || !customTitle.trim()}
                className="w-full rounded-full bg-[#E85A1B] py-1.5 text-xs font-semibold text-white hover:bg-[#D14C12] disabled:opacity-50"
              >
                {creating ? 'Đang tạo...' : 'Tạo trang con'}
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Global Header & Footer Component Sync */}
      {subpages.length > 0 && onSyncHeaderFooterAll && (
        <div className="p-3 border-t border-[#ECE6DC] dark:border-dk-border bg-white/80 dark:bg-dk-inset">
          <button
            type="button"
            disabled={syncingGlobal}
            onClick={onSyncHeaderFooterAll}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-full border border-[#F5CBB6] bg-[#FFF4EE] hover:bg-[#FFE6D9] px-3 py-2 text-xs font-semibold text-[#B84312] disabled:opacity-50 transition-colors dark:border-orange-900/60 dark:bg-orange-950/30 dark:text-orange-300"
            title="Cập nhật thanh menu điều hướng (Header) và Chân trang (Footer) khớp link tới tất cả trang con"
          >
            <HiOutlineRefresh className={`w-3.5 h-3.5 ${syncingGlobal ? 'animate-spin' : ''}`} />
            <span>{syncingGlobal ? 'Đang đồng bộ...' : 'Đồng bộ Menu & Chân trang'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
