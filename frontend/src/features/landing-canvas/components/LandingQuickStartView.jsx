import { useState } from 'react';
import toast from 'react-hot-toast';
import {
  HiOutlineCalendar,
  HiOutlineCode,
  HiOutlineGlobeAlt,
  HiOutlineOfficeBuilding,
  HiOutlineShoppingBag,
  HiOutlineSparkles,
  HiOutlineTemplate,
  HiOutlineTicket,
} from 'react-icons/hi';
import api from '../../../services/api';

const GOALS = [
  {
    id: 'product',
    label: 'Bán sản phẩm / dịch vụ',
    desc: 'Giới thiệu lợi ích, bảng giá & nhận đơn ngay',
    icon: HiOutlineShoppingBag,
  },
  {
    id: 'booking',
    label: 'Đặt lịch tư vấn',
    desc: 'Thu số điện thoại & hẹn lịch 1-1 nhanh gọn',
    icon: HiOutlineCalendar,
  },
  {
    id: 'brand',
    label: 'Giới thiệu thương hiệu',
    desc: 'Trang hồ sơ uy tín gửi đối tác & khách hàng',
    icon: HiOutlineGlobeAlt,
  },
  {
    id: 'event',
    label: 'Sự kiện / Workshop',
    desc: 'Lịch trình, diễn giả & đăng ký giữ chỗ',
    icon: HiOutlineTicket,
  },
];

const PALETTES = [
  {
    id: 'editorial',
    label: 'Sáng ấm Editorial',
    desc: 'Nền kem ấm, chữ than dễ đọc, nút cam nổi bật',
    swatches: ['#FBF8F3', '#E85A1B', '#2C2825'],
    instruction:
      'Phong cách Sáng ấm Editorial: nền kem #FBF8F3, thẻ trắng viền mảnh #ECE6DC, chữ than ấm #2C2825, nút chính cam đất #E85A1B. TUYỆT ĐỐI KHÔNG dùng nền đen hay màu tím neon.',
  },
  {
    id: 'minimal',
    label: 'Trắng tối giản',
    desc: 'Tinh gọn, hiện đại, tập trung vào nội dung',
    swatches: ['#FFFFFF', '#2563EB', '#0F172A'],
    instruction:
      'Phong cách Trắng tối giản Hiện đại: nền trắng tinh gọn, khoảng trắng rộng, nhấn xanh dương #2563EB, chữ đậm sắc nét. KHÔNG dùng nền đen/tím neon.',
  },
  {
    id: 'navy',
    label: 'Thanh lịch Navy',
    desc: 'Sang trọng, tạo cảm giác tin cậy cao cấp',
    swatches: ['#F7F8FA', '#1E3A5F', '#C89B3C'],
    instruction:
      'Phong cách Thanh lịch Cao cấp: nền sáng ngà #F7F8FA, nhấn xanh navy #1E3A5F và điểm nhấn vàng cát #C89B3C. KHÔNG dùng nền đen/tím neon.',
  },
];

/**
 * Màn hình khởi tạo 30 giây (/landing/new) dành riêng cho người dùng low-tech:
 * Không bắt viết prompt — chỉ cần chọn mục đích, điền tên sản phẩm/ưu đãi (hoặc bấm lấy tự động),
 * chọn 1 trong 3 bảng màu sạch đẹp và bấm "Tạo trang ngay".
 */
export default function LandingQuickStartView({
  onStartGenerate,
  onOpenTemplateGallery,
  onOpenImportHtml,
  disabled = false,
}) {
  const [goalId, setGoalId] = useState('product');
  const [paletteId, setPaletteId] = useState('editorial');
  const [name, setName] = useState('');
  const [offer, setOffer] = useState('');
  const [loadingProfile, setLoadingProfile] = useState(false);

  const handleAutoFillBusiness = async () => {
    setLoadingProfile(true);
    try {
      const [profileRes, prodRes] = await Promise.all([
        api.get('/users/business-profile').catch(() => ({ data: null })),
        api.get('/products', { params: { limit: 3 } }).catch(() => ({ data: null })),
      ]);
      const profile = profileRes?.data?.data || profileRes?.data?.profile || profileRes?.data || {};
      const products = Array.isArray(prodRes?.data?.data)
        ? prodRes.data.data
        : Array.isArray(prodRes?.data?.products)
          ? prodRes.data.products
          : [];
      const brandName = profile.businessName || profile.companyName || profile.name || '';
      const firstProduct = products[0];
      if (!brandName && !firstProduct) {
        toast('Bạn chưa điền Hồ sơ doanh nghiệp hoặc Sản phẩm. Hãy nhập trực tiếp bên dưới nhé!', { icon: '💡' });
        return;
      }
      if (firstProduct?.name) {
        setName(brandName ? `${firstProduct.name} — ${brandName}` : firstProduct.name);
        if (firstProduct.description || firstProduct.priceAmount) {
          const priceStr = firstProduct.priceAmount
            ? `Giá ${Number(firstProduct.priceAmount).toLocaleString('vi-VN')}đ`
            : '';
          setOffer([priceStr, firstProduct.description].filter(Boolean).join(' · ').slice(0, 160));
        }
      } else if (brandName) {
        setName(brandName);
        if (profile.description) setOffer(String(profile.description).slice(0, 160));
      }
      toast.success('Đã tự điền thông tin từ Hồ sơ & Sản phẩm của bạn!');
    } finally {
      setLoadingProfile(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim() || disabled) return;
    const goal = GOALS.find((g) => g.id === goalId) || GOALS[0];
    const palette = PALETTES.find((p) => p.id === paletteId) || PALETTES[0];
    const prompt = [
      `Hãy tạo một trang web "${goal.label}" gọn gàng, đẹp tự nhiên, chuẩn điện thoại và máy tính (thanh tiêu đề không bao giờ đè chữ).`,
      `- Tên sản phẩm / dịch vụ / thương hiệu: ${name.trim()}`,
      offer.trim() ? `- Ưu đãi / điểm nổi bật chính: ${offer.trim()}` : null,
      `- ${palette.instruction}`,
      `Hãy chia rõ từng phần bằng thẻ <section> chuẩn (Đầu trang rõ ràng, 3 lợi ích thực tế, Bảng giá hoặc gói dịch vụ, Đánh giá khách hàng, Hỏi đáp ngắn, và Khối kêu gọi hành động kèm biểu mẫu nhận thông tin). Dùng tiếng Việt đời thường, tự nhiên, không dùng từ "shop".`,
    ]
      .filter(Boolean)
      .join('\n');

    onStartGenerate?.({ title: name.trim(), prompt });
  };

  return (
    <div className="w-full max-w-2xl mx-auto">
      <div className="rounded-3xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-6 sm:p-8 shadow-sm space-y-6">
        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF4EE] border border-[#F5CBB6] px-3 py-1 text-[11px] font-bold text-[#B84312]">
            <HiOutlineSparkles className="w-3.5 h-3.5" />
            Tạo trang đẹp trong 30 giây
          </span>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#2C2825] dark:text-dk-text tracking-tight">
            Bạn muốn tạo trang bán hàng cho sản phẩm nào?
          </h1>
          <p className="text-xs sm:text-sm text-[#66625B] dark:text-dk-text2">
            Chỉ cần điền vài dòng cơ bản bên dưới — hệ thống tự dựng bố cục chuẩn đẹp, sau đó bạn bấm thẳng vào chữ &amp; ảnh để sửa.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Bước 1: Mục đích */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-[#2C2825] dark:text-dk-text">
              1. Mục đích chính của trang
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {GOALS.map((g) => {
                const Icon = g.icon;
                const active = goalId === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setGoalId(g.id)}
                    className={`flex items-start gap-3 rounded-2xl border p-3 text-left transition-all ${
                      active
                        ? 'border-[#E85A1B] bg-[#FFF9F5] dark:border-orange-700 dark:bg-orange-950/25 shadow-2xs'
                        : 'border-[#ECE6DC] bg-[#FBF8F3]/60 hover:border-[#F5CBB6] dark:border-dk-border dark:bg-dk-inset'
                    }`}
                  >
                    <span
                      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                        active ? 'bg-[#E85A1B] text-white' : 'bg-white text-[#57514A] border border-[#ECE6DC] dark:bg-dk-surface dark:border-dk-border'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#2C2825] dark:text-dk-text">{g.label}</p>
                      <p className="text-[11px] text-[#66625B] dark:text-dk-text2 mt-0.5">{g.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bước 2: Tên & Ưu đãi */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-[#2C2825] dark:text-dk-text">
                2. Thông tin chính của bạn
              </label>
              <button
                type="button"
                disabled={loadingProfile}
                onClick={handleAutoFillBusiness}
                className="inline-flex items-center gap-1 rounded-full border border-[#F5CBB6] bg-[#FFF4EE] hover:bg-[#FFE6D9] px-3 py-1 text-[11px] font-semibold text-[#B84312] disabled:opacity-50 transition-colors"
              >
                <HiOutlineOfficeBuilding className="w-3.5 h-3.5" />
                <span>{loadingProfile ? 'Đang lấy...' : 'Lấy sẵn từ Hồ sơ & Sản phẩm'}</span>
              </button>
            </div>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="VD: Liệu trình chăm sóc da chuyên sâu An Tâm Spa"
              className="w-full rounded-2xl border border-[#E5DDD0] bg-[#FBF8F3] focus:bg-white px-4 py-2.5 text-sm text-[#2C2825] focus:border-[#E85A1B] focus:outline-none focus:ring-2 focus:ring-[#E85A1B]/15 dark:border-dk-border dark:bg-dk-inset dark:text-dk-text"
            />
            <input
              type="text"
              value={offer}
              onChange={(e) => setOffer(e.target.value)}
              placeholder="Ưu đãi / điểm nổi bật (không bắt buộc — VD: Giảm 30% cho khách đặt lịch tuần này)"
              className="w-full rounded-2xl border border-[#E5DDD0] bg-[#FBF8F3] focus:bg-white px-4 py-2.5 text-sm text-[#2C2825] focus:border-[#E85A1B] focus:outline-none focus:ring-2 focus:ring-[#E85A1B]/15 dark:border-dk-border dark:bg-dk-inset dark:text-dk-text"
            />
          </div>

          {/* Bước 3: Chọn 1 trong 3 phong cách sạch đẹp */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-[#2C2825] dark:text-dk-text">
              3. Chọn tông màu bạn thích
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {PALETTES.map((p) => {
                const active = paletteId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPaletteId(p.id)}
                    className={`rounded-2xl border p-3 text-left transition-all space-y-1.5 ${
                      active
                        ? 'border-[#E85A1B] bg-[#FFF9F5] dark:border-orange-700 dark:bg-orange-950/25 shadow-2xs'
                        : 'border-[#ECE6DC] bg-[#FBF8F3]/60 hover:border-[#F5CBB6] dark:border-dk-border dark:bg-dk-inset'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      {p.swatches.map((hex) => (
                        <span
                          key={hex}
                          className="h-4 w-4 rounded-full border border-black/10"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    <p className="text-xs font-bold text-[#2C2825] dark:text-dk-text">{p.label}</p>
                    <p className="text-[10px] text-[#66625B] dark:text-dk-text2 leading-snug">{p.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={disabled || !name.trim()}
            className="w-full rounded-full bg-[#E85A1B] hover:bg-[#D14C12] py-3 text-sm font-bold text-white shadow-sm disabled:opacity-50 transition-colors"
          >
            Tạo trang ngay
          </button>
        </form>

        <div className="pt-3 border-t border-[#F0EAE0] dark:border-dk-border flex flex-wrap items-center justify-center gap-4 text-xs text-[#66625B] dark:text-dk-text2">
          {onOpenTemplateGallery && (
            <button
              type="button"
              onClick={onOpenTemplateGallery}
              className="inline-flex items-center gap-1.5 font-semibold hover:text-[#E85A1B] transition-colors"
            >
              <HiOutlineTemplate className="w-4 h-4" />
              <span>Hoặc chọn từ mẫu có sẵn</span>
            </button>
          )}
          {onOpenImportHtml && (
            <button
              type="button"
              onClick={onOpenImportHtml}
              className="inline-flex items-center gap-1.5 font-medium hover:text-[#E85A1B] transition-colors"
            >
              <HiOutlineCode className="w-4 h-4" />
              <span>Nhập mã HTML có sẵn</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
