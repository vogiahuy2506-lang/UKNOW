/**
 * Bộ khung bố cục & 8 khối nội dung thủ công cho Landing Studio V2.
 * Thuần HTML + Tailwind CDN + CSS variables theo ngành — 0 tốn lượt AI, mở tức thì trong 0 giây.
 */

export const MANUAL_INDUSTRY_PALETTES = [
  {
    key: 'spa_wellness',
    label: 'Spa & Làm đẹp',
    bg: '#FAF7F2',
    surface: '#FFFFFF',
    surfaceAlt: '#F3ECE2',
    ink: '#2A2522',
    muted: '#6B625B',
    accent: '#2F6F5E',
    accentSoft: '#E7F3EE',
    border: '#E8DFD3',
  },
  {
    key: 'fnb_restaurant',
    label: 'Ẩm thực & Quán ăn',
    bg: '#FBF7F2',
    surface: '#FFFFFF',
    surfaceAlt: '#F5EDE4',
    ink: '#29211D',
    muted: '#6E6058',
    accent: '#C84B24',
    accentSoft: '#FDEEE8',
    border: '#EAE0D6',
  },
  {
    key: 'education_course',
    label: 'Khóa học & Đào tạo',
    bg: '#F8FAFC',
    surface: '#FFFFFF',
    surfaceAlt: '#EFF4FA',
    ink: '#1E293B',
    muted: '#5B6B82',
    accent: '#1D4ED8',
    accentSoft: '#E8F0FE',
    border: '#DCE5F1',
  },
  {
    key: 'ecommerce_retail',
    label: 'Bán lẻ & Sản phẩm',
    bg: '#FBF8F3',
    surface: '#FFFFFF',
    surfaceAlt: '#F4EFE6',
    ink: '#2C2825',
    muted: '#6B645C',
    accent: '#E85A1B',
    accentSoft: '#FFF3EC',
    border: '#ECE6DC',
  },
  {
    key: 'saas_b2b',
    label: 'Dịch vụ & Doanh nghiệp',
    bg: '#F9F8F6',
    surface: '#FFFFFF',
    surfaceAlt: '#F1EFEA',
    ink: '#1F2429',
    muted: '#5E666E',
    accent: '#0F62FE',
    accentSoft: '#EAF1FF',
    border: '#E3E0D8',
  },
  {
    key: 'real_estate_interior',
    label: 'Nội thất & Bất động sản',
    bg: '#F9F7F4',
    surface: '#FFFFFF',
    surfaceAlt: '#F0EBE3',
    ink: '#25221E',
    muted: '#6B645C',
    accent: '#9A6324',
    accentSoft: '#F7EFE4',
    border: '#E6DDD0',
  },
  {
    key: 'healthcare_clinic',
    label: 'Phòng khám & Sức khỏe',
    bg: '#F6FAFA',
    surface: '#FFFFFF',
    surfaceAlt: '#EAF4F4',
    ink: '#1E2D2F',
    muted: '#556D70',
    accent: '#0E7C7B',
    accentSoft: '#E4F5F5',
    border: '#D7E8E8',
  },
  {
    key: 'event_workshop',
    label: 'Sự kiện & Workshop',
    bg: '#FBF8F3',
    surface: '#FFFFFF',
    surfaceAlt: '#F4EDE3',
    ink: '#26221F',
    muted: '#6A615B',
    accent: '#D9480F',
    accentSoft: '#FFF1EB',
    border: '#EADFD2',
  },
];

const DEFAULT_HERO_IMG = 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1200&q=80';
const DEFAULT_STORY_IMG = 'https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=1200&q=80';

function escapeHtml(raw = '') {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function slugifyManualTitle(raw = '') {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || `trang-${Date.now().toString().slice(-5)}`;
}

export const MANUAL_SECTION_LIBRARY = [
  {
    id: 'hero',
    name: 'Khối Mở đầu (Hero)',
    desc: 'Tiêu đề chính, mô tả ngắn, 2 nút hành động và ảnh nổi bật',
    buildHtml: (brand = 'Thương hiệu của bạn') => `<section data-fai-section="Khối Mở đầu" class="section">
  <div class="wrap grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
    <div class="space-y-5">
      <span class="badge">Giải pháp chuyên nghiệp</span>
      <h1 class="text-3xl sm:text-5xl font-extrabold leading-tight tracking-tight" style="color:var(--ink)">${escapeHtml(brand)} — Chăm sóc tận tâm, hiệu quả rõ rệt</h1>
      <p class="text-base leading-relaxed" style="color:var(--muted)">Giới thiệu ngắn gọn giá trị nổi bật của sản phẩm hoặc dịch vụ để khách hàng hiểu ngay trong 5 giây đầu tiên.</p>
      <div class="flex flex-wrap gap-3 pt-1">
        <a href="#dang-ky" class="btn-primary">Đăng ký tư vấn ngay</a>
        <a href="#bang-gia" class="btn-secondary">Xem bảng giá</a>
      </div>
    </div>
    <div>
      <img src="${DEFAULT_HERO_IMG}" data-fai-slot="hero" alt="${escapeHtml(brand)}" class="w-full h-[360px] object-cover rounded-3xl shadow-md" />
    </div>
  </div>
</section>`,
  },
  {
    id: 'features',
    name: 'Lợi ích / Tính năng (3 cột)',
    desc: 'Trình bày 3 ưu điểm nổi bật giúp khách tin tưởng lựa chọn',
    buildHtml: () => `<section data-fai-section="Lợi ích nổi bật" class="section section-alt">
  <div class="wrap space-y-8">
    <div class="max-w-2xl">
      <h2 class="text-2xl sm:text-3xl font-extrabold" style="color:var(--ink)">Vì sao khách hàng tin chọn chúng tôi?</h2>
      <p class="mt-2 text-sm sm:text-base" style="color:var(--muted)">Tập trung vào chất lượng thực chất, quy trình minh bạch và đồng hành lâu dài.</p>
    </div>
    <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
      <div class="card space-y-2">
        <h3 class="text-lg font-bold" style="color:var(--ink)">Chất lượng chuẩn mực</h3>
        <p class="text-sm leading-relaxed" style="color:var(--muted)">Quy trình kiểm duyệt kỹ lưỡng ở từng bước giúp mang lại kết quả ổn định nhất.</p>
      </div>
      <div class="card space-y-2">
        <h3 class="text-lg font-bold" style="color:var(--ink)">Chi phí minh bạch</h3>
        <p class="text-sm leading-relaxed" style="color:var(--muted)">Báo giá trọn gói rõ ràng ngay từ đầu, cam kết không phát sinh chi phí ẩn.</p>
      </div>
      <div class="card space-y-2">
        <h3 class="text-lg font-bold" style="color:var(--ink)">Hỗ trợ nhanh 1-1</h3>
        <p class="text-sm leading-relaxed" style="color:var(--muted)">Đội ngũ tư vấn luôn sẵn sàng giải đáp nhanh qua Zalo và điện thoại mỗi ngày.</p>
      </div>
    </div>
  </div>
</section>`,
  },
  {
    id: 'pricing',
    name: 'Bảng giá / Gói dịch vụ',
    desc: 'So sánh 2 gói dịch vụ rõ ràng kèm nút đăng ký',
    buildHtml: () => `<section id="bang-gia" data-fai-section="Bảng giá dịch vụ" class="section">
  <div class="wrap space-y-8">
    <div class="text-center max-w-2xl mx-auto">
      <h2 class="text-2xl sm:text-3xl font-extrabold" style="color:var(--ink)">Bảng giá &amp; Gói dịch vụ</h2>
      <p class="mt-2 text-sm sm:text-base" style="color:var(--muted)">Chọn gói phù hợp nhất với nhu cầu hiện tại của bạn.</p>
    </div>
    <div class="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
      <div class="card flex flex-col justify-between gap-5">
        <div class="space-y-3">
          <h3 class="text-xl font-bold" style="color:var(--ink)">Gói Tiêu Chuẩn</h3>
          <p class="text-3xl font-extrabold" style="color:var(--accent)">990.000đ</p>
          <p class="text-sm" style="color:var(--muted)">Phù hợp cho khách hàng mới bắt đầu muốn trải nghiệm dịch vụ trọn gói.</p>
          <ul class="space-y-2 text-sm pt-2" style="color:var(--ink)">
            <li>• Tư vấn chi tiết 1-1 theo nhu cầu thực tế</li>
            <li>• Triển khai nhanh chóng, đúng hẹn</li>
            <li>• Hỗ trợ giải đáp trực tiếp qua Zalo</li>
          </ul>
        </div>
        <a href="#dang-ky" class="btn-secondary text-center">Chọn gói này</a>
      </div>
      <div class="card flex flex-col justify-between gap-5" style="border-color:var(--accent); border-width:2px;">
        <div class="space-y-3">
          <span class="badge">Phổ biến nhất</span>
          <h3 class="text-xl font-bold" style="color:var(--ink)">Gói Chuyên Sâu</h3>
          <p class="text-3xl font-extrabold" style="color:var(--accent)">1.990.000đ</p>
          <p class="text-sm" style="color:var(--muted)">Đầy đủ quyền lợi ưu tiên và đồng hành dài hạn với hiệu quả tối ưu.</p>
          <ul class="space-y-2 text-sm pt-2" style="color:var(--ink)">
            <li>• Toàn bộ quyền lợi của Gói Tiêu Chuẩn</li>
            <li>• Ưu tiên xử lý nhanh &amp; tặng kèm ưu đãi</li>
            <li>• Bảo hành và chăm sóc định kỳ sau dịch vụ</li>
          </ul>
        </div>
        <a href="#dang-ky" class="btn-primary text-center">Đăng ký gói Chuyên Sâu</a>
      </div>
    </div>
  </div>
</section>`,
  },
  {
    id: 'process',
    name: 'Quy trình thực hiện (3 bước)',
    desc: 'Hướng dẫn từng bước rõ ràng để khách yên tâm đặt dịch vụ',
    buildHtml: () => `<section data-fai-section="Quy trình 3 bước" class="section section-alt">
  <div class="wrap space-y-8">
    <div class="max-w-2xl">
      <h2 class="text-2xl sm:text-3xl font-extrabold" style="color:var(--ink)">Quy trình làm việc đơn giản</h2>
      <p class="mt-2 text-sm sm:text-base" style="color:var(--muted)">Chỉ 3 bước rõ ràng từ lúc liên hệ đến khi hoàn tất.</p>
    </div>
    <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
      <div class="card space-y-2">
        <span class="badge">Bước 01</span>
        <h3 class="text-lg font-bold" style="color:var(--ink)">Tiếp nhận &amp; Tư vấn</h3>
        <p class="text-sm" style="color:var(--muted)">Để lại thông tin hoặc nhắn Zalo để được lắng nghe nhu cầu và báo giá rõ ràng.</p>
      </div>
      <div class="card space-y-2">
        <span class="badge">Bước 02</span>
        <h3 class="text-lg font-bold" style="color:var(--ink)">Triển khai đúng cam kết</h3>
        <p class="text-sm" style="color:var(--muted)">Thực hiện theo đúng phương án đã thống nhất, cập nhật tiến độ liên tục.</p>
      </div>
      <div class="card space-y-2">
        <span class="badge">Bước 03</span>
        <h3 class="text-lg font-bold" style="color:var(--ink)">Bàn giao &amp; Đồng hành</h3>
        <p class="text-sm" style="color:var(--muted)">Nghiệm thu hài lòng và tiếp tục hỗ trợ tận tình trong suốt quá trình sử dụng.</p>
      </div>
    </div>
  </div>
</section>`,
  },
  {
    id: 'story',
    name: 'Giới thiệu câu chuyện + Ảnh',
    desc: 'Khối 2 cột kể câu chuyện thương hiệu kèm hình ảnh thực tế',
    buildHtml: (brand = 'Chúng tôi') => `<section data-fai-section="Giới thiệu thương hiệu" class="section">
  <div class="wrap grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
    <div>
      <img src="${DEFAULT_STORY_IMG}" data-fai-slot="story" alt="Đội ngũ ${escapeHtml(brand)}" class="w-full h-[320px] object-cover rounded-3xl shadow-sm" />
    </div>
    <div class="space-y-4">
      <span class="badge">Về chúng tôi</span>
      <h2 class="text-2xl sm:text-3xl font-extrabold" style="color:var(--ink)">Câu chuyện của ${escapeHtml(brand)}</h2>
      <p class="text-sm sm:text-base leading-relaxed" style="color:var(--muted)">${escapeHtml(brand)} được xây dựng với mong muốn mang đến dịch vụ chân thành, rõ ràng và mang lại kết quả thực tế cho từng khách hàng.</p>
      <p class="text-sm sm:text-base leading-relaxed" style="color:var(--muted)">Mỗi phản hồi của bạn đều là động lực để đội ngũ hoàn thiện chất lượng phục vụ tốt hơn mỗi ngày.</p>
    </div>
  </div>
</section>`,
  },
  {
    id: 'testimonials',
    name: 'Đánh giá khách hàng',
    desc: 'Hiển thị nhận xét thực tế giúp tăng độ tin cậy',
    buildHtml: () => `<section data-fai-section="Đánh giá khách hàng" class="section section-alt">
  <div class="wrap space-y-8">
    <h2 class="text-2xl sm:text-3xl font-extrabold text-center" style="color:var(--ink)">Khách hàng nói gì về chúng tôi?</h2>
    <div class="grid grid-cols-1 md:grid-cols-2 gap-5 max-w-4xl mx-auto">
      <div class="card space-y-3">
        <p class="text-sm sm:text-base leading-relaxed" style="color:var(--ink)">“Dịch vụ rất chỉn chu, tư vấn dễ hiểu và làm đúng hẹn. Mình rất hài lòng và đã giới thiệu thêm bạn bè.”</p>
        <p class="text-xs font-semibold" style="color:var(--muted)">Chị Minh Anh · TP.HCM</p>
      </div>
      <div class="card space-y-3">
        <p class="text-sm sm:text-base leading-relaxed" style="color:var(--ink)">“Chi phí minh bạch ngay từ đầu, đội ngũ hỗ trợ nhiệt tình qua Zalo bất cứ lúc nào cần.”</p>
        <p class="text-xs font-semibold" style="color:var(--muted)">Anh Quốc Bảo · Hà Nội</p>
      </div>
    </div>
  </div>
</section>`,
  },
  {
    id: 'faq',
    name: 'Câu hỏi thường gặp (FAQ)',
    desc: 'Giải đáp nhanh những băn khoăn phổ biến trước khi khách đặt mua',
    buildHtml: () => `<section data-fai-section="Câu hỏi thường gặp" class="section">
  <div class="wrap max-w-3xl space-y-6">
    <h2 class="text-2xl sm:text-3xl font-extrabold text-center" style="color:var(--ink)">Câu hỏi thường gặp</h2>
    <div class="space-y-3">
      <div class="card space-y-1.5">
        <h3 class="text-base font-bold" style="color:var(--ink)">Tôi cần chuẩn bị gì trước khi đăng ký?</h3>
        <p class="text-sm" style="color:var(--muted)">Bạn chỉ cần để lại họ tên và số điện thoại, đội ngũ tư vấn sẽ liên hệ hướng dẫn chi tiết miễn phí.</p>
      </div>
      <div class="card space-y-1.5">
        <h3 class="text-base font-bold" style="color:var(--ink)">Có phát sinh chi phí ngoài báo giá không?</h3>
        <p class="text-sm" style="color:var(--muted)">Hoàn toàn không. Mọi hạng mục và chi phí đều được thống nhất minh bạch trước khi bắt đầu.</p>
      </div>
    </div>
  </div>
</section>`,
  },
  {
    id: 'lead_form',
    name: 'Biểu mẫu đăng ký tư vấn',
    desc: 'Form thu họ tên, số điện thoại và nhu cầu đồng bộ thẳng về CRM',
    buildHtml: (brand = 'chúng tôi') => `<section id="dang-ky" data-fai-section="Biểu mẫu đăng ký" class="section section-alt">
  <div class="wrap max-w-xl">
    <div class="card space-y-5">
      <div class="text-center space-y-1.5">
        <h2 class="text-2xl font-extrabold" style="color:var(--ink)">Đăng ký nhận tư vấn miễn phí</h2>
        <p class="text-sm" style="color:var(--muted)">Để lại thông tin bên dưới, ${escapeHtml(brand)} sẽ liên hệ lại trong 15 phút.</p>
      </div>
      <form data-founderai-form="true" action="/cam-on" method="get" class="space-y-3.5">
        <div>
          <label class="block text-xs font-semibold mb-1" style="color:var(--ink)">Họ và tên *</label>
          <input name="fullName" required placeholder="Nhập họ tên của bạn" class="w-full px-3.5 py-2.5 rounded-xl border text-sm" style="border-color:var(--border); background:var(--bg); color:var(--ink)" />
        </div>
        <div>
          <label class="block text-xs font-semibold mb-1" style="color:var(--ink)">Số điện thoại / Zalo *</label>
          <input name="phone" required placeholder="09xx xxx xxx" class="w-full px-3.5 py-2.5 rounded-xl border text-sm" style="border-color:var(--border); background:var(--bg); color:var(--ink)" />
        </div>
        <div>
          <label class="block text-xs font-semibold mb-1" style="color:var(--ink)">Nhu cầu quan tâm</label>
          <textarea name="note" rows="3" placeholder="Mô tả ngắn nhu cầu của bạn..." class="w-full px-3.5 py-2.5 rounded-xl border text-sm" style="border-color:var(--border); background:var(--bg); color:var(--ink)"></textarea>
        </div>
        <button type="submit" class="btn-primary w-full text-center">Gửi thông tin ngay</button>
      </form>
    </div>
  </div>
</section>`,
  },
];

export const MANUAL_STARTER_LAYOUTS = [
  {
    id: 'blank',
    name: 'Trang trắng tối giản',
    desc: 'Chỉ có đầu trang, 1 khối mở đầu và chân trang — tự thêm khối theo ý muốn.',
    sectionIds: ['hero'],
    defaultSubpages: [],
  },
  {
    id: 'service_quote',
    name: 'Giới thiệu dịch vụ & Báo giá',
    desc: 'Phù hợp dịch vụ tư vấn, spa, phòng khám, nội thất, dịch thuật, B2B.',
    sectionIds: ['hero', 'features', 'pricing', 'process', 'testimonials', 'lead_form'],
    defaultSubpages: ['bang-gia', 'gioi-thieu', 'cam-on'],
  },
  {
    id: 'product_sale',
    name: 'Trang bán sản phẩm tập trung',
    desc: 'Tối ưu chuyển đổi 1 trang gồm mở đầu, lợi ích, đánh giá và form đặt hàng.',
    sectionIds: ['hero', 'features', 'testimonials', 'faq', 'lead_form'],
    defaultSubpages: ['cam-on'],
  },
  {
    id: 'booking_event',
    name: 'Đặt lịch hẹn / Sự kiện',
    desc: 'Giới thiệu lịch trình, điểm nổi bật, câu hỏi thường gặp và form giữ chỗ.',
    sectionIds: ['hero', 'process', 'faq', 'lead_form'],
    defaultSubpages: ['gioi-thieu', 'cam-on'],
  },
  {
    id: 'lead_capture',
    name: 'Trang thu thông tin gọn (1 trang)',
    desc: 'Gọn nhẹ để chạy quảng cáo hoặc gửi link Zalo thu khách nhanh.',
    sectionIds: ['hero', 'lead_form'],
    defaultSubpages: ['cam-on'],
  },
];

export const MANUAL_SUBPAGE_OPTIONS = [
  { path: 'bang-gia', title: 'Bảng giá & Dịch vụ' },
  { path: 'gioi-thieu', title: 'Về chúng tôi' },
  { path: 'cam-on', title: 'Cảm ơn đã đăng ký' },
];

function wrapManualHtmlDocument({ brandName, pageTitle, palette, navPages, bodyHtml }) {
  const navLinksHtml = navPages
    .filter((p) => p.path !== 'cam-on')
    .map((p) => {
      const href = p.path ? `/${p.path}` : '/';
      return `<a href="${href}" class="text-sm font-semibold hover:opacity-80 transition-opacity" style="color:var(--ink)">${escapeHtml(p.title)}</a>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(pageTitle)}</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  <style>
    :root {
      --bg: ${palette.bg};
      --surface: ${palette.surface};
      --surface-alt: ${palette.surfaceAlt};
      --ink: ${palette.ink};
      --muted: ${palette.muted};
      --accent: ${palette.accent};
      --accent-soft: ${palette.accentSoft};
      --border: ${palette.border};
    }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: 'Be Vietnam Pro', system-ui, sans-serif; background: var(--bg); color: var(--ink); line-height: 1.6; }
    .wrap { max-width: 1120px; margin: 0 auto; padding: 0 20px; }
    .section { padding: 64px 0; }
    .section-alt { background: var(--surface-alt); }
    .card { background: var(--surface); border: 1px solid var(--border); border-radius: 20px; padding: 24px; }
    .badge { display: inline-flex; align-items: center; padding: 5px 12px; border-radius: 999px; font-size: 12px; font-weight: 700; background: var(--accent-soft); color: var(--accent); }
    .btn-primary { display: inline-flex; align-items: center; justify-content: center; padding: 12px 24px; border-radius: 999px; font-size: 14px; font-weight: 700; background: var(--accent); color: #ffffff; text-decoration: none; border: none; cursor: pointer; }
    .btn-secondary { display: inline-flex; align-items: center; justify-content: center; padding: 12px 22px; border-radius: 999px; font-size: 14px; font-weight: 600; background: var(--surface); color: var(--ink); border: 1px solid var(--border); text-decoration: none; cursor: pointer; }
  </style>
</head>
<body>
  <header style="background:var(--surface); border-bottom:1px solid var(--border);" class="sticky top-0 z-30">
    <div class="wrap h-16 flex items-center justify-between gap-4">
      <a href="/" class="text-lg font-extrabold tracking-tight" style="color:var(--ink); text-decoration:none;">${escapeHtml(brandName)}</a>
      <nav class="hidden md:flex items-center gap-6">${navLinksHtml}</nav>
      <a href="#dang-ky" class="btn-primary text-xs py-2 px-4">Liên hệ ngay</a>
    </div>
  </header>
  <main>
${bodyHtml}
  </main>
  <footer style="background:var(--surface); border-top:1px solid var(--border);" class="py-8">
    <div class="wrap flex flex-col sm:flex-row items-center justify-between gap-3 text-xs" style="color:var(--muted)">
      <p class="font-semibold" style="color:var(--ink)">${escapeHtml(brandName)}</p>
      <p>© ${new Date().getFullYear()} ${escapeHtml(brandName)}. Mọi quyền được bảo lưu.</p>
    </div>
  </footer>
</body>
</html>`;
}

/**
 * Dựng trọn bộ Website thủ công (Trang chủ + các trang con đã chọn) không gọi AI.
 */
export function buildManualSite({
  brandName = 'Thương hiệu của bạn',
  industryKey = 'ecommerce_retail',
  layoutId = 'service_quote',
  subpagePaths = [],
}) {
  const cleanBrand = String(brandName || '').trim() || 'Thương hiệu của bạn';
  const palette = MANUAL_INDUSTRY_PALETTES.find((p) => p.key === industryKey) || MANUAL_INDUSTRY_PALETTES[3];
  const layout = MANUAL_STARTER_LAYOUTS.find((l) => l.id === layoutId) || MANUAL_STARTER_LAYOUTS[0];

  const sectionById = Object.fromEntries(MANUAL_SECTION_LIBRARY.map((s) => [s.id, s]));
  const selectedSubpages = MANUAL_SUBPAGE_OPTIONS.filter((opt) => subpagePaths.includes(opt.path));
  const navPages = [{ path: '', title: 'Trang chủ' }, ...selectedSubpages];

  const homeBody = layout.sectionIds
    .map((id) => sectionById[id]?.buildHtml(cleanBrand) || '')
    .filter(Boolean)
    .join('\n');

  const htmlContent = wrapManualHtmlDocument({
    brandName: cleanBrand,
    pageTitle: cleanBrand,
    palette,
    navPages,
    bodyHtml: homeBody,
  });

  const subpages = selectedSubpages.map((sp) => {
    let body = '';
    if (sp.path === 'bang-gia') {
      body = `${sectionById.pricing.buildHtml(cleanBrand)}\n${sectionById.faq.buildHtml(cleanBrand)}\n${sectionById.lead_form.buildHtml(cleanBrand)}`;
    } else if (sp.path === 'gioi-thieu') {
      body = `${sectionById.story.buildHtml(cleanBrand)}\n${sectionById.features.buildHtml(cleanBrand)}\n${sectionById.testimonials.buildHtml(cleanBrand)}`;
    } else {
      body = `<section data-fai-section="Cảm ơn" class="section">
  <div class="wrap max-w-xl text-center">
    <div class="card space-y-4 py-10">
      <span class="badge">Đã nhận thông tin</span>
      <h1 class="text-2xl sm:text-3xl font-extrabold" style="color:var(--ink)">Cảm ơn bạn đã liên hệ ${escapeHtml(cleanBrand)}!</h1>
      <p class="text-sm sm:text-base" style="color:var(--muted)">Chúng tôi đã nhận được thông tin của bạn và sẽ liên hệ lại sớm nhất trong giờ làm việc.</p>
      <div class="pt-2"><a href="/" class="btn-primary">Quay về Trang chủ</a></div>
    </div>
  </div>
</section>`;
    }

    return {
      path: sp.path,
      title: sp.title,
      htmlContent: wrapManualHtmlDocument({
        brandName: cleanBrand,
        pageTitle: `${sp.title} — ${cleanBrand}`,
        palette,
        navPages,
        bodyHtml: body,
      }),
    };
  });

  return {
    industry: palette.key,
    industryLabel: palette.label,
    title: cleanBrand,
    slugSuggestion: slugifyManualTitle(cleanBrand),
    htmlContent,
    subpages,
    pageData: null,
    images: { hero: DEFAULT_HERO_IMG, story: DEFAULT_STORY_IMG },
  };
}

/**
 * Đọc danh sách các khối <section> đang có trong HTML trang hiện tại.
 */
export function listHtmlSections(html = '') {
  if (!html || typeof DOMParser === 'undefined') return [];
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const sections = Array.from(doc.querySelectorAll('main > section, body > section'));
    return sections.map((sec, idx) => {
      const explicit = sec.getAttribute('data-fai-section');
      const heading = sec.querySelector('h1, h2, h3')?.textContent?.trim();
      const label = (explicit || heading || `Khối ${idx + 1}`).slice(0, 48);
      return { index: idx, label };
    });
  } catch {
    return [];
  }
}

function serializeDoc(doc) {
  return `<!DOCTYPE html>\n${doc.documentElement.outerHTML}`;
}

export function appendHtmlSection(html = '', sectionHtml = '') {
  if (!html || !sectionHtml || typeof DOMParser === 'undefined') return html;
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const container = doc.querySelector('main') || doc.body;
    const temp = doc.createElement('div');
    temp.innerHTML = sectionHtml.trim();
    const node = temp.firstElementChild;
    if (!node) return html;
    const footer = container === doc.body ? doc.querySelector('footer') : null;
    if (footer) container.insertBefore(node, footer);
    else container.appendChild(node);
    return serializeDoc(doc);
  } catch {
    return html;
  }
}

export function moveHtmlSection(html = '', index = 0, direction = -1) {
  if (!html || typeof DOMParser === 'undefined') return html;
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const sections = Array.from(doc.querySelectorAll('main > section, body > section'));
    const targetIdx = index + direction;
    if (index < 0 || targetIdx < 0 || index >= sections.length || targetIdx >= sections.length) {
      return html;
    }
    const parent = sections[index].parentNode;
    if (direction < 0) {
      parent.insertBefore(sections[index], sections[targetIdx]);
    } else {
      parent.insertBefore(sections[targetIdx], sections[index]);
    }
    return serializeDoc(doc);
  } catch {
    return html;
  }
}

export function duplicateHtmlSection(html = '', index = 0) {
  if (!html || typeof DOMParser === 'undefined') return html;
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const sections = Array.from(doc.querySelectorAll('main > section, body > section'));
    if (index < 0 || index >= sections.length) return html;
    const clone = sections[index].cloneNode(true);
    sections[index].parentNode.insertBefore(clone, sections[index].nextSibling);
    return serializeDoc(doc);
  } catch {
    return html;
  }
}

export function removeHtmlSection(html = '', index = 0) {
  if (!html || typeof DOMParser === 'undefined') return html;
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const sections = Array.from(doc.querySelectorAll('main > section, body > section'));
    if (sections.length <= 1 || index < 0 || index >= sections.length) return html;
    sections[index].remove();
    return serializeDoc(doc);
  } catch {
    return html;
  }
}
