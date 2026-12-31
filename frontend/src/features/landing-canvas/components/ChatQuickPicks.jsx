import { useState } from 'react';
import { HiOutlineSparkles } from 'react-icons/hi';
import { CHAT_QUICK_PICKS } from '../utils/chatPromptTemplates.js';
import { useI18n } from '../../../i18n';

const GOALS = [
  { id: 'product', label: 'Bán sản phẩm' },
  { id: 'booking', label: 'Đặt lịch hẹn' },
  { id: 'bio', label: 'Link-in-Bio' },
  { id: 'event', label: 'Sự kiện / Workshop' },
];

const STYLES = [
  { id: 'editorial', label: 'Sáng ấm Editorial', instruction: 'Phong cách Sáng ấm Editorial: nền kem #FBF8F3, thẻ trắng viền mảnh #ECE6DC, chữ than ấm #2C2825, nút chính cam đất #E85A1B. KHÔNG dùng nền đen hay màu tím neon.' },
  { id: 'saas', label: 'Tối giản SaaS', instruction: 'Phong cách Tối giản Hiện đại: nền trắng tinh gọn, khoảng trắng rộng, nhấn xanh cobalt #2563EB, typography sắc nét.' },
  { id: 'promo', label: 'Bán hàng nổi bật', instruction: 'Phong cách Bán hàng Chuyển đổi cao: ưu đãi nổi bật, thẻ cam kết rõ ràng, nút CTA tương phản mạnh cam #E85A1B trên nền sáng.' },
  { id: 'executive', label: 'Cao cấp Executive', instruction: 'Phong cách Cao cấp Thanh lịch: nền sáng ngà, nhấn xanh navy #1E3A5F và vàng cát #C89B3C, bố cục sang trọng.' },
];

const QUICK_SUBPAGES = [
  { path: 'gioi-thieu', label: 'Về chúng tôi' },
  { path: 'bang-gia', label: 'Bảng giá' },
  { path: 'lien-he', label: 'Liên hệ' },
  { path: 'cam-on', label: 'Trang Cảm ơn' },
];

/**
 * Quick-pick chips + Trình tạo nhanh 30 giây (4 Loại trang + 4 Phong cách + Gắn sẵn menu đa trang).
 */
export default function ChatQuickPicks({ onPick, disabled = false }) {
  const tc = useI18n('landingCanvas.chat');
  const [showBrief, setShowBrief] = useState(false);
  const [goal, setGoal] = useState('product');
  const [styleId, setStyleId] = useState('editorial');
  const [selectedSubpages, setSelectedSubpages] = useState(['bang-gia', 'lien-he']);
  const [productName, setProductName] = useState('');
  const [offer, setOffer] = useState('');
  const [highlight, setHighlight] = useState('');

  const handleSubmitBrief = (e) => {
    e.preventDefault();
    if (!productName.trim() || disabled) return;
    const goalLabel = GOALS.find((g) => g.id === goal)?.label || 'Bán sản phẩm';
    const styleMeta = STYLES.find((s) => s.id === styleId) || STYLES[0];
    const navLinksDesc = selectedSubpages
      .map((p) => {
        const meta = QUICK_SUBPAGES.find((item) => item.path === p);
        return meta ? `"${meta.label}" (href="/${meta.path}")` : null;
      })
      .filter(Boolean)
      .join(', ');
    const prompt = [
      `Hãy thiết kế cho tôi một trang "${goalLabel}" hiện đại, chuẩn responsive (Header không bao giờ đè logo) và tối ưu chuyển đổi.`,
      `- Tên sản phẩm / dịch vụ / thương hiệu: ${productName.trim()}`,
      offer.trim() ? `- Giá bán / Ưu đãi nổi bật: ${offer.trim()}` : null,
      highlight.trim() ? `- Điểm mạnh khác biệt: ${highlight.trim()}` : null,
      `- ${styleMeta.instruction}`,
      navLinksDesc ? `- Trên thanh Header điều hướng, gắn sẵn các liên kết trang con: Trang chủ (href="/"), ${navLinksDesc}.` : null,
      `Hãy chia rõ từng phần bằng thẻ <section> chuẩn (Hero, Lợi ích, Bảng giá/Dịch vụ, Đánh giá khách hàng, FAQ, Biểu mẫu đăng ký ngắn gọn), dùng tiếng Việt tự nhiên (không dùng từ "shop").`,
    ]
      .filter(Boolean)
      .join('\n');
    onPick?.({ id: 'quick-brief', name: productName.trim(), prompt });
    setShowBrief(false);
  };

  return (
    <div className="px-3 pb-3 shrink-0 space-y-3">
      {/* Phase 3: Quick Brief 30s cho người dùng low-tech */}
      <div className="rounded-2xl border border-[#ECE6DC] bg-[#FBF8F3] p-3 dark:border-dk-border dark:bg-dk-inset">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#2C2825] dark:text-dk-text flex items-center gap-1.5">
              <HiOutlineSparkles className="w-3.5 h-3.5 text-[#E85A1B]" />
              <span>Tạo nhanh trong 30 giây</span>
            </p>
            <p className="text-[11px] text-[#66625B] dark:text-dk-text2">Điền 3 dòng cơ bản, AI tự dựng trang hoàn chỉnh.</p>
          </div>
          <button
            type="button"
            onClick={() => setShowBrief((p) => !p)}
            className="shrink-0 rounded-full border border-[#F5CBB6] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#E85A1B] hover:bg-[#FFF4EE] dark:border-orange-800/60 dark:bg-dk-surface dark:text-orange-400"
          >
            {showBrief ? 'Thu gọn' : 'Điền nhanh'}
          </button>
        </div>

        {showBrief && (
          <form onSubmit={handleSubmitBrief} className="mt-2.5 space-y-2 border-t border-[#ECE6DC] pt-2.5 dark:border-dk-border">
            <div className="flex flex-wrap gap-1.5">
              {GOALS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGoal(g.id)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    goal === g.id
                      ? 'bg-[#E85A1B] text-white'
                      : 'border border-[#E5DDD0] bg-white text-[#57514A] hover:border-[#F5CBB6] dark:border-dk-border dark:bg-dk-surface dark:text-dk-text2'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#8A8177] dark:text-dk-muted mb-1">
                Phong cách thiết kế
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {STYLES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setStyleId(s.id)}
                    className={`rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-left transition-colors ${
                      styleId === s.id
                        ? 'border border-[#E85A1B] bg-[#FFF4EE] text-[#B84312] dark:border-orange-700 dark:bg-orange-950/40 dark:text-orange-300'
                        : 'border border-[#E5DDD0] bg-white text-[#57514A] hover:border-[#F5CBB6] dark:border-dk-border dark:bg-dk-surface dark:text-dk-text2'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
            <input
              type="text"
              required
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder="Tên sản phẩm / dịch vụ (VD: Liệu trình chăm sóc da chuyên sâu)"
              className="w-full rounded-xl border border-[#E5DDD0] bg-white px-3 py-1.5 text-xs text-[#2C2825] focus:border-[#E85A1B] focus:outline-none dark:border-dk-border dark:bg-dk-surface dark:text-dk-text"
            />
            <input
              type="text"
              value={offer}
              onChange={(e) => setOffer(e.target.value)}
              placeholder="Giá / Ưu đãi (VD: Giảm 30% cho 20 khách đăng ký đầu tiên)"
              className="w-full rounded-xl border border-[#E5DDD0] bg-white px-3 py-1.5 text-xs text-[#2C2825] focus:border-[#E85A1B] focus:outline-none dark:border-dk-border dark:bg-dk-surface dark:text-dk-text"
            />
            <input
              type="text"
              value={highlight}
              onChange={(e) => setHighlight(e.target.value)}
              placeholder="Điểm nổi bật nhất (VD: Cam kết hoàn tiền, chuyên gia 10 năm)"
              className="w-full rounded-xl border border-[#E5DDD0] bg-white px-3 py-1.5 text-xs text-[#2C2825] focus:border-[#E85A1B] focus:outline-none dark:border-dk-border dark:bg-dk-surface dark:text-dk-text"
            />
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#8A8177] dark:text-dk-muted mb-1">
                Trang con gắn sẵn trên Menu
              </p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_SUBPAGES.map((sp) => {
                  const active = selectedSubpages.includes(sp.path);
                  return (
                    <button
                      key={sp.path}
                      type="button"
                      onClick={() =>
                        setSelectedSubpages((prev) =>
                          active ? prev.filter((p) => p !== sp.path) : [...prev, sp.path]
                        )
                      }
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold transition-colors ${
                        active
                          ? 'bg-[#FFF4EE] border border-[#E85A1B] text-[#B84312]'
                          : 'bg-white border border-[#E5DDD0] text-[#66625B] dark:border-dk-border dark:bg-dk-surface dark:text-dk-text2'
                      }`}
                    >
                      {active ? '✓ ' : '+ '}
                      {sp.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <button
              type="submit"
              disabled={disabled || !productName.trim()}
              className="w-full rounded-full bg-[#E85A1B] py-1.5 text-xs font-semibold text-white hover:bg-[#D14C12] disabled:opacity-50 transition-colors"
            >
              Dựng trang ngay với AI
            </button>
          </form>
        )}
      </div>

      <div>
        <p className="text-[11px] font-semibold text-gray-400 dark:text-dk-muted uppercase tracking-wider mb-2">
          {tc('quickPicksTitle')}
        </p>
        <div className="grid grid-cols-2 gap-2">
          {CHAT_QUICK_PICKS.map((pick) => (
            <button
              key={pick.id}
              type="button"
              onClick={() => onPick?.(pick)}
              disabled={disabled}
              className="flex items-center gap-2 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-dk-border bg-white dark:bg-dk-surface hover:border-orange-300 dark:hover:border-orange-700 hover:bg-orange-50 dark:hover:bg-orange-950/60 text-left text-[12px] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span className="text-lg shrink-0 leading-none" aria-hidden>
                {pick.icon}
              </span>
              <span className="font-medium text-gray-700 dark:text-dk-text truncate">{pick.name}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
