import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import {
  HiOutlineArrowDown,
  HiOutlineArrowUp,
  HiOutlineEye,
  HiOutlineEyeOff,
  HiOutlineOfficeBuilding,
  HiOutlinePlus,
  HiOutlineShoppingBag,
  HiOutlineSparkles,
  HiOutlineSwitchHorizontal,
  HiOutlineTrash,
} from 'react-icons/hi';
import api from '../../../services/api.js';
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
import {
  SMART_CONVERSION_PRESETS,
  buildProductsSectionHtml,
  switchSectionLayoutVariant,
} from '../utils/siteStudioPresets.util.js';

/**
 * Tab "Nội dung & Màu" ở Cột Trái:
 * - Đổi 1 trong 3 tông màu chuẩn đẹp trong 1 giây
 * - Quản lý các phần trên trang (kéo-thả đổi vị trí, ẩn/hiện, xoá, đổi kiểu bố cục)
 * - Thêm phần mới + Chèn sản phẩm từ kho + Điền thông tin thương hiệu
 */
export default function StudioLayersPanel({
  html = '',
  onChangeHtml,
  onAskAiForSection,
  onApplyBrandProfile,
}) {
  const [showAddBlocks, setShowAddBlocks] = useState(false);
  const [dragIndex, setDragIndex] = useState(null);
  const [showProducts, setShowProducts] = useState(false);
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [selectedProductIds, setSelectedProductIds] = useState([]);
  const [loadingBrand, setLoadingBrand] = useState(false);

  const sections = useMemo(() => parseHtmlSections(html), [html]);
  const activeTheme = useMemo(() => detectAppliedTheme(html), [html]);

  const appendRawSection = (sectionHtml, label) => {
    const source = String(html || '');
    let next = sectionHtml;
    if (source.trim()) {
      if (/<footer\b/i.test(source)) {
        next = source.replace(/<footer\b/i, `${sectionHtml}\n<footer`);
      } else if (/<\/body>/i.test(source)) {
        next = source.replace(/<\/body>/i, `${sectionHtml}\n</body>`);
      } else {
        next = `${source}\n${sectionHtml}`;
      }
    }
    onChangeHtml?.(next);
    toast.success(`Đã thêm phần "${label}" vào trang`);
  };

  const handleOpenProducts = async () => {
    const nextOpen = !showProducts;
    setShowProducts(nextOpen);
    if (!nextOpen || products.length > 0) return;
    setLoadingProducts(true);
    try {
      const { data } = await api.get('/products', { params: { limit: 20 } });
      const rows = Array.isArray(data?.data) ? data.data : Array.isArray(data?.products) ? data.products : [];
      setProducts(rows);
      setSelectedProductIds(rows.slice(0, 3).map((p) => p.id));
    } catch {
      toast.error('Không tải được danh sách sản phẩm lúc này');
    } finally {
      setLoadingProducts(false);
    }
  };

  const handleInsertProducts = () => {
    const chosen = products.filter((p) => selectedProductIds.includes(p.id));
    if (chosen.length === 0) {
      toast.error('Hãy chọn ít nhất 1 sản phẩm');
      return;
    }
    const blockHtml = buildProductsSectionHtml(chosen);
    appendRawSection(blockHtml, `Danh mục ${chosen.length} sản phẩm`);
    setShowProducts(false);
  };

  const handleFillBrandProfile = async () => {
    setLoadingBrand(true);
    try {
      const { data } = await api.get('/users/business-profile');
      const profile = data?.data || data?.profile || data || {};
      const brandName = profile.businessName || profile.companyName || profile.name || '';
      const phone = profile.phone || profile.hotline || profile.zaloPhone || '';
      if (!brandName && !phone) {
        toast('Hồ sơ doanh nghiệp chưa có tên thương hiệu hoặc SĐT.', { icon: '💡' });
        return;
      }
      onApplyBrandProfile?.({ brandName, phone, address: profile.address || '' });
      toast.success(`Đã điền thông tin thương hiệu "${brandName || phone}"!`);
    } catch {
      toast.error('Không lấy được thông tin Hồ sơ doanh nghiệp');
    } finally {
      setLoadingBrand(false);
    }
  };

  const handleDropSection = (targetIdx) => {
    if (dragIndex === null || dragIndex === targetIdx) return;
    let currentHtml = html;
    let cur = dragIndex;
    while (cur < targetIdx) {
      currentHtml = moveHtmlSection(currentHtml, cur, 'down');
      cur += 1;
    }
    while (cur > targetIdx) {
      currentHtml = moveHtmlSection(currentHtml, cur, 'up');
      cur -= 1;
    }
    onChangeHtml?.(currentHtml);
    setDragIndex(null);
  };

  return (
    <div className="flex flex-col h-full bg-[#FBF8F3] dark:bg-dk-surface">
      <div className="px-3.5 py-3 border-b border-[#ECE6DC] dark:border-dk-border space-y-2.5">
        {/* 3 bảng màu đổi trong 1 giây */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A8177]">Đổi tông màu (1 giây)</span>
            {activeTheme && (
              <button
                type="button"
                onClick={() => onChangeHtml?.(applyInstantTheme(html, 'reset'))}
                className="text-[10px] font-semibold text-[#E85A1B] hover:underline"
              >
                Màu gốc
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-1">
            {INSTANT_THEMES.slice(0, 3).map((th) => (
              <button
                key={th.id}
                type="button"
                onClick={() => {
                  onChangeHtml?.(applyInstantTheme(html, th.id));
                  toast.success(`Đã đổi sang "${th.label}"`);
                }}
                className={`flex items-center justify-center gap-1 rounded-xl border py-1.5 px-1.5 text-[10px] font-semibold transition-colors ${
                  activeTheme === th.id
                    ? 'border-[#E85A1B] bg-[#FFF4EE] text-[#B84312]'
                    : 'border-[#E5DDD0] bg-white text-[#57514A] hover:border-[#F5CBB6] dark:border-dk-border dark:bg-dk-inset dark:text-dk-text2'
                }`}
                title={th.label}
              >
                <span className="h-2.5 w-2.5 rounded-full border border-black/10 shrink-0" style={{ backgroundColor: th.swatches[1] }} />
                <span className="truncate">{th.shortLabel || th.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <h3 className="text-xs font-bold text-[#2C2825] dark:text-dk-text">
            Các phần trên trang ({sections.length})
          </h3>
          <button
            type="button"
            onClick={() => setShowAddBlocks((p) => !p)}
            className="inline-flex items-center gap-1 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors"
          >
            <HiOutlinePlus className="w-3.5 h-3.5" />
            <span>Thêm phần</span>
          </button>
        </div>

        {/* 2 nút dữ liệu thật của doanh nghiệp */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={handleOpenProducts}
            className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#E5DDD0] bg-white hover:border-[#E85A1B] hover:text-[#E85A1B] px-2 py-1.5 text-[11px] font-semibold text-[#57514A] dark:border-dk-border dark:bg-dk-inset dark:text-dk-text2 transition-colors"
          >
            <HiOutlineShoppingBag className="w-3.5 h-3.5 text-[#E85A1B]" />
            <span className="truncate">Chèn sản phẩm</span>
          </button>
          <button
            type="button"
            disabled={loadingBrand}
            onClick={handleFillBrandProfile}
            className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#E5DDD0] bg-white hover:border-[#E85A1B] hover:text-[#E85A1B] px-2 py-1.5 text-[11px] font-semibold text-[#57514A] disabled:opacity-50 dark:border-dk-border dark:bg-dk-inset dark:text-dk-text2 transition-colors"
          >
            <HiOutlineOfficeBuilding className="w-3.5 h-3.5 text-[#E85A1B]" />
            <span className="truncate">{loadingBrand ? 'Đang lấy...' : 'Điền thương hiệu'}</span>
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {showProducts && (
          <div className="rounded-2xl border border-[#F5CBB6] bg-white p-3 space-y-2 dark:border-orange-900/50 dark:bg-dk-inset">
            <p className="text-xs font-bold text-[#2C2825] dark:text-dk-text">Chọn sản phẩm thật để chèn</p>
            {loadingProducts ? (
              <p className="text-[11px] text-[#8A8177]">Đang tải kho sản phẩm...</p>
            ) : products.length === 0 ? (
              <p className="text-[11px] text-[#8A8177]">Chưa có sản phẩm nào trong kho.</p>
            ) : (
              <>
                <div className="max-h-36 overflow-y-auto space-y-1">
                  {products.map((p) => {
                    const checked = selectedProductIds.includes(p.id);
                    return (
                      <label
                        key={p.id}
                        className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-[#FBF8F3] dark:hover:bg-dk-surface cursor-pointer text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedProductIds((prev) =>
                              checked ? prev.filter((id) => id !== p.id) : [...prev, p.id].slice(0, 6)
                            )
                          }
                          className="accent-[#E85A1B]"
                        />
                        <span className="truncate font-medium text-[#2C2825] dark:text-dk-text flex-1">{p.name || p.title}</span>
                      </label>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={handleInsertProducts}
                  className="w-full rounded-full bg-[#E85A1B] py-1.5 text-xs font-semibold text-white hover:bg-[#D14C12]"
                >
                  Chèn {selectedProductIds.length} sản phẩm vào trang
                </button>
              </>
            )}
          </div>
        )}

        {showAddBlocks && (
          <div className="rounded-2xl border border-[#F5CBB6] bg-white p-3 space-y-2.5 dark:border-orange-900/50 dark:bg-dk-inset">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#8A8177] mb-1.5">
                Phần thiết yếu
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {SECTION_PRESETS.map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => {
                      onChangeHtml?.(appendPresetSection(html, preset.key));
                      setShowAddBlocks(false);
                      toast.success(`Đã thêm phần "${preset.label}"`);
                    }}
                    className="rounded-xl border border-[#ECE6DC] bg-[#FBF8F3] px-2.5 py-2 text-left hover:border-[#E85A1B] hover:bg-[#FFF4EE] dark:border-dk-border dark:bg-dk-surface transition-colors"
                  >
                    <p className="text-[11px] font-bold text-[#2C2825] dark:text-dk-text truncate">{preset.label}</p>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#E85A1B] mb-1.5">
                Phần chốt đơn nổi bật
              </p>
              <div className="space-y-1.5">
                {SMART_CONVERSION_PRESETS.map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => {
                      appendRawSection(preset.html, preset.label);
                      setShowAddBlocks(false);
                    }}
                    className="w-full rounded-xl border border-[#F5CBB6] bg-[#FFF9F5] px-2.5 py-2 text-left hover:border-[#E85A1B] dark:border-orange-900/50 dark:bg-orange-950/20 transition-colors"
                  >
                    <p className="text-xs font-bold text-[#2C2825] dark:text-dk-text">{preset.label}</p>
                    <p className="text-[10px] text-[#66625B] dark:text-dk-text2 truncate">{preset.description}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {sections.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#E5DDD0] px-3 py-4 text-center text-[11px] text-[#8A8177] dark:border-dk-border dark:text-dk-muted">
            Bấm <strong>+ Thêm phần</strong> hoặc qua tab <strong>Nhờ AI sửa</strong> để bổ sung nội dung.
          </p>
        ) : (
          <div className="space-y-2">
            {sections.map((sec, idx) => (
              <div
                key={`${sec.index}-${sec.label}`}
                draggable
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDropSection(idx)}
                className={`group rounded-2xl border px-3 py-2.5 text-xs transition-colors cursor-grab active:cursor-grabbing space-y-2 ${
                  sec.hidden
                    ? 'border-dashed border-[#E5DDD0] bg-white/50 text-[#8A8177] dark:border-dk-border dark:bg-dk-inset/40'
                    : 'border-[#ECE6DC] bg-white text-[#2C2825] hover:border-[#F5CBB6] dark:border-dk-border dark:bg-dk-inset dark:text-dk-text'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FBF8F3] border border-[#ECE6DC] text-[10px] font-bold text-[#66625B] dark:bg-dk-surface dark:border-dk-border">
                    {idx + 1}
                  </span>
                  <span className={`font-semibold leading-snug line-clamp-1 flex-1 ${sec.hidden ? 'line-through' : ''}`}>
                    {sec.label}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-1 pt-1 border-t border-[#F5F0E8] dark:border-dk-border">
                  <div className="flex items-center gap-1">
                    {onAskAiForSection && (
                      <button
                        type="button"
                        onClick={() =>
                          onAskAiForSection(
                            `Chỉ chỉnh sửa và làm đẹp lại riêng phần "${sec.label}" (phần số ${idx + 1}), giữ nguyên các phần khác.`
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-full bg-[#FFF4EE] hover:bg-[#FFE6D9] px-2 py-0.5 text-[10px] font-semibold text-[#B84312] transition-colors"
                      >
                        <HiOutlineSparkles className="w-3 h-3" />
                        <span>AI sửa</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onChangeHtml?.(switchSectionLayoutVariant(html, idx));
                        toast.success(`Đã đổi kiểu bố cục "${sec.label}"`);
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-[#FBF8F3] hover:bg-[#F3EDE4] px-2 py-0.5 text-[10px] font-medium text-[#57514A] transition-colors"
                      title="Đổi kiểu bố cục"
                    >
                      <HiOutlineSwitchHorizontal className="w-3 h-3" />
                      <span>Bố cục</span>
                    </button>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => onChangeHtml?.(moveHtmlSection(html, idx, 'up'))}
                      disabled={idx === 0}
                      className="p-1 rounded-lg text-[#66625B] hover:bg-[#FBF8F3] disabled:opacity-30"
                      title="Đưa lên"
                    >
                      <HiOutlineArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeHtml?.(moveHtmlSection(html, idx, 'down'))}
                      disabled={idx === sections.length - 1}
                      className="p-1 rounded-lg text-[#66625B] hover:bg-[#FBF8F3] disabled:opacity-30"
                      title="Đưa xuống"
                    >
                      <HiOutlineArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeHtml?.(toggleHtmlSectionVisibility(html, idx))}
                      className="p-1 rounded-lg text-[#66625B] hover:bg-[#FBF8F3]"
                      title={sec.hidden ? 'Hiện lại' : 'Ẩn tạm'}
                    >
                      {sec.hidden ? <HiOutlineEyeOff className="w-3.5 h-3.5" /> : <HiOutlineEye className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onChangeHtml?.(deleteHtmlSection(html, idx));
                        toast.success(`Đã xoá phần "${sec.label}"`);
                      }}
                      className="p-1 rounded-lg text-[#8A8177] hover:bg-red-50 hover:text-red-600"
                      title="Xoá phần"
                    >
                      <HiOutlineTrash className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
