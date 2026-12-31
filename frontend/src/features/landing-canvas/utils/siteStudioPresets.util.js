import { parseHtmlSections } from './landingSections.util.js';

function esc(val = '') {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatVnd(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) return 'Liên hệ';
  return `${n.toLocaleString('vi-VN')}đ`;
}

/**
 * 3 Khối Chốt Đơn Thông Minh (Smart Conversion Blocks) bổ sung cho 6 khối chuẩn.
 */
export const SMART_CONVERSION_PRESETS = [
  {
    key: 'countdown',
    label: 'Đồng hồ đếm ngược ưu đãi',
    description: 'Tạo cảm giác khan hiếm thúc đẩy khách đăng ký ngay',
    isSmart: true,
    html: `<section data-fai-block="countdown" style="padding:48px 24px;background:#FFF4EE;color:#2C2825;font-family:system-ui,-apple-system,sans-serif;">
  <div style="max-width:860px;margin:0 auto;text-align:center;padding:32px 24px;border-radius:24px;background:#FFFFFF;border:1px solid #F5CBB6;">
    <span style="display:inline-block;padding:5px 14px;border-radius:999px;background:#E85A1B;color:#FFFFFF;font-size:12px;font-weight:700;margin-bottom:12px;">ƯU ĐÃI CÓ HẠN</span>
    <h2 style="font-size:28px;font-weight:800;margin:0 0 8px;color:#2C2825;">Giảm ngay 30% cho khách hàng đăng ký hôm nay</h2>
    <p style="font-size:14px;color:#66625B;margin:0 0 20px;">Chương trình kết thúc sau:</p>
    <div data-fai-countdown style="display:inline-flex;gap:12px;justify-content:center;margin-bottom:22px;">
      <div style="min-width:68px;padding:12px 10px;border-radius:14px;background:#FBF8F3;border:1px solid #ECE6DC;"><div style="font-size:24px;font-weight:800;color:#E85A1B;">02</div><div style="font-size:11px;color:#66625B;">Ngày</div></div>
      <div style="min-width:68px;padding:12px 10px;border-radius:14px;background:#FBF8F3;border:1px solid #ECE6DC;"><div style="font-size:24px;font-weight:800;color:#E85A1B;">14</div><div style="font-size:11px;color:#66625B;">Giờ</div></div>
      <div style="min-width:68px;padding:12px 10px;border-radius:14px;background:#FBF8F3;border:1px solid #ECE6DC;"><div style="font-size:24px;font-weight:800;color:#E85A1B;">35</div><div style="font-size:11px;color:#66625B;">Phút</div></div>
    </div>
    <div><a href="#dang-ky" class="cta-btn" style="display:inline-block;padding:13px 28px;border-radius:999px;background:#E85A1B;color:#FFFFFF;font-weight:700;font-size:15px;text-decoration:none;">Giữ suất ưu đãi ngay</a></div>
  </div>
</section>`,
  },
  {
    key: 'comparison',
    label: 'So sánh Trước / Sau',
    description: 'Làm rõ sự khác biệt trước và sau khi sử dụng dịch vụ',
    isSmart: true,
    html: `<section data-fai-block="comparison" style="padding:64px 24px;background:#FFFFFF;color:#2C2825;font-family:system-ui,-apple-system,sans-serif;">
  <div style="max-width:960px;margin:0 auto;">
    <h2 style="font-size:30px;font-weight:800;text-align:center;margin:0 0 32px;color:#2C2825;">Sự khác biệt rõ rệt khi đồng hành cùng chúng tôi</h2>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:20px;">
      <div style="padding:26px;border-radius:20px;background:#FBF8F3;border:1px solid #ECE6DC;">
        <p style="font-size:13px;font-weight:700;color:#8A8177;margin:0 0 12px;">TRƯỚC ĐÂY</p>
        <ul style="margin:0;padding-left:18px;line-height:1.9;font-size:14px;color:#66625B;">
          <li>Tốn nhiều thời gian làm thủ công, dễ bỏ sót khách hàng</li>
          <li>Chi phí quảng cáo cao nhưng tỷ lệ chốt đơn thấp</li>
          <li>Không có quy trình rõ ràng, khó đo lường kết quả</li>
        </ul>
      </div>
      <div style="padding:26px;border-radius:20px;background:#FFF9F5;border:2px solid #E85A1B;">
        <p style="font-size:13px;font-weight:700;color:#E85A1B;margin:0 0 12px;">SAU KHI SỬ DỤNG GIẢI PHÁP</p>
        <ul style="margin:0;padding-left:18px;line-height:1.9;font-size:14px;color:#2C2825;font-weight:500;">
          <li>Vận hành tinh gọn, chăm sóc khách tự động 24/7</li>
          <li>Tăng tỷ lệ chuyển đổi rõ rệt ngay từ tháng đầu tiên</li>
          <li>Minh bạch số liệu, có chuyên gia đồng hành 1-1</li>
        </ul>
      </div>
    </div>
  </div>
</section>`,
  },
  {
    key: 'map_booking',
    label: 'Địa chỉ, Bản đồ & Đặt lịch',
    description: 'Hiển thị thông tin liên hệ, giờ mở cửa và nút đặt hẹn nhanh',
    isSmart: true,
    html: `<section data-fai-block="map_booking" style="padding:64px 24px;background:#FBF8F3;color:#2C2825;font-family:system-ui,-apple-system,sans-serif;">
  <div style="max-width:960px;margin:0 auto;display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:24px;align-items:center;">
    <div>
      <span style="display:inline-block;padding:5px 12px;border-radius:999px;background:#FFF0E8;color:#E85A1B;font-size:12px;font-weight:700;margin-bottom:10px;">GHÉ THĂM HOẶC ĐẶT LỊCH</span>
      <h2 style="font-size:28px;font-weight:800;margin:0 0 12px;color:#2C2825;">Đặt lịch tư vấn trực tiếp</h2>
      <p style="font-size:14px;line-height:1.7;color:#66625B;margin:0 0 16px;">Địa chỉ: 123 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh<br/>Giờ làm việc: 08:30 – 20:00 (Thứ 2 – Chủ nhật)<br/>Hotline: 0901 234 567</p>
      <a href="#dang-ky" class="cta-btn" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#E85A1B;color:#FFFFFF;font-weight:700;font-size:14px;text-decoration:none;">Đặt lịch hẹn ngay</a>
    </div>
    <div style="padding:28px;border-radius:20px;background:#FFFFFF;border:1px solid #ECE6DC;text-align:center;">
      <p style="font-size:15px;font-weight:700;color:#2C2825;margin:0 0 8px;">Vị trí trên bản đồ</p>
      <p style="font-size:13px;color:#66625B;margin:0 0 16px;">Hỗ trợ đỗ xe miễn phí &amp; tiếp đón ưu tiên cho khách đặt lịch trước.</p>
      <a href="https://maps.google.com" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:10px 20px;border-radius:999px;border:1px solid #E5DDD0;background:#FBF8F3;color:#2C2825;font-weight:600;font-size:13px;text-decoration:none;">Mở chỉ đường Google Maps</a>
    </div>
  </div>
</section>`,
  },
  {
    key: 'lead_magnet',
    label: 'Quà tặng thu khách (Lead Magnet)',
    description: 'Tặng Ebook / Checklist / Mã giảm giá đổi lấy SĐT & Email',
    isSmart: true,
    html: `<section data-fai-block="lead_magnet" style="padding:64px 24px;background:#FFF4EE;color:#2C2825;font-family:system-ui,-apple-system,sans-serif;">
  <div style="max-width:880px;margin:0 auto;padding:34px 28px;border-radius:26px;background:#FFFFFF;border:2px solid #F5CBB6;display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:24px;align-items:center;">
    <div>
      <span style="display:inline-block;padding:5px 12px;border-radius:999px;background:#FFF0E8;color:#E85A1B;font-size:12px;font-weight:700;margin-bottom:10px;">QUÀ TẶNG MIỄN PHÍ 100%</span>
      <h2 style="font-size:28px;font-weight:800;margin:0 0 10px;color:#2C2825;">Nhận trọn bộ Checklist &amp; Mã ưu đãi 20% ngay hôm nay</h2>
      <p style="font-size:14px;line-height:1.65;color:#66625B;margin:0;">Để lại thông tin để hệ thống tự động gửi tài liệu kèm mã ưu đãi qua Zalo &amp; Email của bạn trong 5 giây.</p>
    </div>
    <div style="text-align:center;">
      <a href="/cam-on" class="cta-btn" style="display:inline-block;width:100%;box-sizing:border-box;padding:14px 24px;border-radius:999px;background:#E85A1B;color:#FFFFFF;font-weight:700;font-size:15px;text-decoration:none;">Nhận quà miễn phí ngay</a>
      <p style="font-size:11px;color:#8A8177;margin:10px 0 0;">Cam kết bảo mật thông tin · Không làm phiền</p>
    </div>
  </div>
</section>`,
  },
];

/**
 * 5 mẫu trang con sẵn sàng cho Multi-Page Site.
 */
export const SUBPAGE_PRESETS = [
  {
    key: 'gioi-thieu',
    path: 'gioi-thieu',
    title: 'Về chúng tôi',
    description: 'Câu chuyện thương hiệu, giá trị cốt lõi & đội ngũ',
  },
  {
    key: 'bang-gia',
    path: 'bang-gia',
    title: 'Bảng giá dịch vụ',
    description: 'So sánh rõ ràng các gói & nút đăng ký nổi bật',
  },
  {
    key: 'dich-vu',
    path: 'dich-vu',
    title: 'Sản phẩm & Dịch vụ',
    description: 'Trưng bày chi tiết giải pháp dành cho khách hàng',
  },
  {
    key: 'lien-he',
    path: 'lien-he',
    title: 'Liên hệ & Đặt lịch',
    description: 'Thông tin liên hệ, giờ mở cửa & hẹn lịch tư vấn',
  },
  {
    key: 'cam-on',
    path: 'cam-on',
    title: 'Cảm ơn bạn đã đăng ký',
    description: 'Trang đích sau khi khách gửi biểu mẫu (Phễu chốt đơn)',
  },
];

export function buildSharedHeaderHtml(brandTitle = 'Thương hiệu của bạn', subpages = []) {
  const navLinks = [
    { href: '/', label: 'Trang chủ' },
    ...(Array.isArray(subpages)
      ? subpages
          .filter((p) => p && p.path && p.path !== 'cam-on' && p.isPublished !== false)
          .slice(0, 5)
          .map((p) => ({ href: `/${p.path}`, label: p.title || p.path }))
      : []),
  ];

  const linksHtml = navLinks
    .map(
      (item) =>
        `<a href="${esc(item.href)}" style="color:#57514A;text-decoration:none;font-size:14px;font-weight:600;padding:6px 10px;border-radius:999px;">${esc(item.label)}</a>`
    )
    .join('\n      ');

  return `<header data-fai-global="header" style="position:sticky;top:0;z-index:40;background:rgba(251,248,243,0.95);backdrop-filter:blur(8px);border-bottom:1px solid #ECE6DC;font-family:system-ui,-apple-system,sans-serif;">
  <div style="max-width:1120px;margin:0 auto;padding:14px 24px;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;">
    <a href="/" style="font-size:18px;font-weight:800;color:#2C2825;text-decoration:none;letter-spacing:-0.02em;">${esc(brandTitle)}</a>
    <nav style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
      ${linksHtml}
    </nav>
    <a href="/lien-he" class="cta-btn" style="display:inline-block;padding:9px 18px;border-radius:999px;background:#E85A1B;color:#FFFFFF;font-size:13px;font-weight:700;text-decoration:none;">Liên hệ ngay</a>
  </div>
</header>`;
}

export function buildSharedFooterHtml(brandTitle = 'Thương hiệu của bạn') {
  return `<footer data-fai-global="footer" style="padding:36px 24px;background:#FBF8F3;border-top:1px solid #ECE6DC;color:#66625B;font-family:system-ui,-apple-system,sans-serif;text-align:center;">
  <div style="max-width:960px;margin:0 auto;">
    <p style="font-size:15px;font-weight:700;color:#2C2825;margin:0 0 6px;">${esc(brandTitle)}</p>
    <p style="font-size:13px;margin:0;">© ${new Date().getFullYear()} ${esc(brandTitle)}. Mọi quyền được bảo lưu.</p>
  </div>
</footer>`;
}

export function buildSubpagePresetHtml(presetKey, brandTitle = 'Thương hiệu của bạn', subpages = []) {
  const header = buildSharedHeaderHtml(brandTitle, subpages);
  const footer = buildSharedFooterHtml(brandTitle);

  let body = '';
  if (presetKey === 'cam-on') {
    body = `<section data-fai-block="thankyou" style="padding:88px 24px;background:#FBF8F3;color:#2C2825;font-family:system-ui,-apple-system,sans-serif;">
  <div style="max-width:640px;margin:0 auto;text-align:center;padding:42px 28px;border-radius:26px;background:#FFFFFF;border:1px solid #ECE6DC;">
    <div style="width:56px;height:56px;border-radius:999px;background:#ECFDF5;color:#059669;display:inline-flex;align-items:center;justify-content:center;font-size:26px;font-weight:800;margin-bottom:16px;">✓</div>
    <h1 style="font-size:32px;font-weight:800;margin:0 0 12px;color:#2C2825;">Cảm ơn bạn đã đăng ký!</h1>
    <p style="font-size:15px;line-height:1.65;color:#66625B;margin:0 0 26px;">Thông tin của bạn đã được tiếp nhận thành công. Đội ngũ ${esc(brandTitle)} sẽ liên hệ xác nhận trong vòng 15 phút làm việc.</p>
    <a href="/" class="cta-btn" style="display:inline-block;padding:12px 26px;border-radius:999px;background:#E85A1B;color:#FFFFFF;font-weight:700;font-size:14px;text-decoration:none;">Quay về Trang chủ</a>
  </div>
</section>`;
  } else if (presetKey === 'bang-gia') {
    body = `<section data-fai-block="pricing" style="padding:72px 24px;background:#FBF8F3;color:#2C2825;font-family:system-ui,-apple-system,sans-serif;">
  <div style="max-width:960px;margin:0 auto;">
    <h1 style="font-size:38px;font-weight:800;text-align:center;margin:0 0 12px;">Bảng giá minh bạch</h1>
    <p style="font-size:16px;color:#66625B;text-align:center;max-width:580px;margin:0 auto 36px;">Chọn gói dịch vụ phù hợp nhất với nhu cầu hiện tại của bạn — cam kết không chi phí ẩn.</p>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:20px;">
      <div style="padding:28px;border-radius:22px;background:#FFFFFF;border:1px solid #ECE6DC;">
        <p style="font-size:12px;font-weight:700;color:#66625B;margin:0 0 8px;">GÓI KHỞI ĐẦU</p>
        <p style="font-size:32px;font-weight:800;margin:0 0 14px;">1.490.000đ</p>
        <p style="font-size:14px;color:#66625B;line-height:1.6;margin:0 0 20px;">Trải nghiệm đầy đủ tính năng cơ bản kèm hướng dẫn chi tiết.</p>
        <a href="/lien-he" class="cta-btn" style="display:inline-block;padding:10px 22px;border-radius:999px;background:#E85A1B;color:#FFFFFF;font-weight:700;font-size:14px;text-decoration:none;">Chọn gói này</a>
      </div>
      <div style="padding:28px;border-radius:22px;background:#FFFFFF;border:2px solid #E85A1B;">
        <p style="font-size:12px;font-weight:700;color:#E85A1B;margin:0 0 8px;">GÓI CHUYÊN SÂU · PHỔ BIẾN</p>
        <p style="font-size:32px;font-weight:800;margin:0 0 14px;">2.990.000đ</p>
        <p style="font-size:14px;color:#66625B;line-height:1.6;margin:0 0 20px;">Tối ưu trọn gói, ưu tiên hỗ trợ 1-1 và bảo hành dài hạn.</p>
        <a href="/lien-he" class="cta-btn" style="display:inline-block;padding:10px 22px;border-radius:999px;background:#E85A1B;color:#FFFFFF;font-weight:700;font-size:14px;text-decoration:none;">Đăng ký ngay</a>
      </div>
    </div>
  </div>
</section>`;
  } else if (presetKey === 'gioi-thieu') {
    body = `<section data-fai-block="about" style="padding:72px 24px;background:#FBF8F3;color:#2C2825;font-family:system-ui,-apple-system,sans-serif;">
  <div style="max-width:860px;margin:0 auto;">
    <span style="display:inline-block;padding:5px 14px;border-radius:999px;background:#FFF0E8;color:#E85A1B;font-size:12px;font-weight:700;margin-bottom:14px;">VỀ CHÚNG TÔI</span>
    <h1 style="font-size:38px;font-weight:800;margin:0 0 16px;color:#2C2825;">Câu chuyện của ${esc(brandTitle)}</h1>
    <p style="font-size:16px;line-height:1.75;color:#57514A;margin:0 0 24px;">Chúng tôi ra đời với mong muốn mang đến giải pháp tinh gọn, minh bạch và hiệu quả thực chất cho khách hàng. Mỗi sản phẩm và dịch vụ đều được chăm chút từ những chi tiết nhỏ nhất.</p>
    <a href="/bang-gia" class="cta-btn" style="display:inline-block;padding:12px 26px;border-radius:999px;background:#E85A1B;color:#FFFFFF;font-weight:700;font-size:14px;text-decoration:none;">Xem bảng giá dịch vụ</a>
  </div>
</section>`;
  } else if (presetKey === 'lien-he') {
    body = SMART_CONVERSION_PRESETS.find((p) => p.key === 'map_booking')?.html || '';
  } else {
    body = `<section data-fai-block="services" style="padding:72px 24px;background:#FBF8F3;color:#2C2825;font-family:system-ui,-apple-system,sans-serif;">
  <div style="max-width:960px;margin:0 auto;text-align:center;">
    <h1 style="font-size:38px;font-weight:800;margin:0 0 14px;">Sản phẩm &amp; Dịch vụ tại ${esc(brandTitle)}</h1>
    <p style="font-size:16px;color:#66625B;max-width:600px;margin:0 auto 28px;">Khám phá các giải pháp được thiết kế riêng để giúp bạn đạt mục tiêu nhanh hơn và bền vững hơn.</p>
    <a href="/lien-he" class="cta-btn" style="display:inline-block;padding:12px 28px;border-radius:999px;background:#E85A1B;color:#FFFFFF;font-weight:700;font-size:14px;text-decoration:none;">Nhận tư vấn miễn phí</a>
  </div>
</section>`;
  }

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(brandTitle)}</title>
</head>
<body style="margin:0;background:#FBF8F3;color:#2C2825;">
${header}
${body}
${footer}
</body>
</html>`;
}

/**
 * Dynamic Business Sync: dựng khối Sản phẩm / Bảng giá từ danh sách sản phẩm thật của doanh nghiệp.
 */
export function buildProductsSectionHtml(products = []) {
  const list = (Array.isArray(products) ? products : []).slice(0, 6);
  if (list.length === 0) return '';

  const cards = list
    .map((p) => {
      const name = esc(p.name || p.title || 'Sản phẩm');
      const desc = esc(String(p.description || p.shortDescription || '').slice(0, 120));
      const price = formatVnd(p.priceAmount ?? p.price);
      const img = p.imageUrl || p.image_url || p.thumbnailUrl || '';
      const imgHtml = img
        ? `<img src="${esc(img)}" alt="${name}" style="width:100%;height:180px;object-fit:cover;border-radius:14px;margin-bottom:14px;" />`
        : '';
      return `<div style="padding:22px;border-radius:20px;background:#FFFFFF;border:1px solid #ECE6DC;display:flex;flex-direction:column;justify-content:space-between;">
      <div>
        ${imgHtml}
        <h3 style="font-size:18px;font-weight:700;margin:0 0 6px;color:#2C2825;">${name}</h3>
        ${desc ? `<p style="font-size:13px;line-height:1.6;color:#66625B;margin:0 0 14px;">${desc}</p>` : ''}
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding-top:10px;border-top:1px solid #F3EDE4;">
        <span style="font-size:18px;font-weight:800;color:#E85A1B;">${esc(price)}</span>
        <a href="#dang-ky" class="cta-btn" style="display:inline-block;padding:8px 16px;border-radius:999px;background:#E85A1B;color:#FFFFFF;font-size:13px;font-weight:700;text-decoration:none;">Đặt mua</a>
      </div>
    </div>`;
    })
    .join('\n    ');

  return `<section data-fai-block="products" style="padding:64px 24px;background:#FBF8F3;color:#2C2825;font-family:system-ui,-apple-system,sans-serif;">
  <div style="max-width:1060px;margin:0 auto;">
    <h2 style="font-size:32px;font-weight:800;text-align:center;margin:0 0 10px;color:#2C2825;">Sản phẩm &amp; Dịch vụ nổi bật</h2>
    <p style="font-size:15px;color:#66625B;text-align:center;margin:0 0 32px;">Cập nhật trực tiếp từ danh mục chính thức của chúng tôi.</p>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:20px;">
      ${cards}
    </div>
  </div>
</section>`;
}

/**
 * Global Header & Footer Component Sync:
 * Đồng bộ thanh <header> và <footer> (có link tới mọi trang con) vào HTML mục tiêu.
 */
export function syncGlobalHeaderFooter(targetHtml = '', brandTitle = 'Thương hiệu của bạn', subpages = []) {
  let next = String(targetHtml || '');
  const headerHtml = buildSharedHeaderHtml(brandTitle, subpages);
  const footerHtml = buildSharedFooterHtml(brandTitle);

  if (/<header\b[^>]*>[\s\S]*?<\/header>/i.test(next)) {
    next = next.replace(/<header\b[^>]*>[\s\S]*?<\/header>/i, headerHtml);
  } else if (/<body\b[^>]*>/i.test(next)) {
    next = next.replace(/<body\b[^>]*>/i, (m) => `${m}\n${headerHtml}`);
  } else {
    next = `${headerHtml}\n${next}`;
  }

  if (/<footer\b[^>]*>[\s\S]*?<\/footer>/i.test(next)) {
    next = next.replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/i, footerHtml);
  } else if (/<\/body>/i.test(next)) {
    next = next.replace(/<\/body>/i, `${footerHtml}\n</body>`);
  } else {
    next = `${next}\n${footerHtml}`;
  }

  return next;
}

/**
 * Đổi kiểu bố cục của 1 khối trong 1 giây (Section Layout Variant Switcher) mà giữ nguyên nội dung chữ.
 */
export function switchSectionLayoutVariant(html = '', sectionIndex = 0) {
  const source = String(html || '');
  const sections = parseHtmlSections(source);
  const target = sections[sectionIndex];
  if (!target) return source;

  let nextSection = target.html;
  const isAlt = /data-fai-variant=["']alt["']/i.test(nextSection);

  if (isAlt) {
    // Quay về bố cục chuẩn (căn giữa / 3 cột thoáng)
    nextSection = nextSection
      .replace(/\s*data-fai-variant=["']alt["']/i, '')
      .replace(/text-align:\s*left/gi, 'text-align:center')
      .replace(/minmax\(320px,\s*1fr\)/gi, 'minmax(240px,1fr)');
  } else {
    // Lật sang bố cục biến thể (căn trái biên tập / 2 cột rộng)
    nextSection = nextSection
      .replace(/^<section\b/i, '<section data-fai-variant="alt"')
      .replace(/text-align:\s*center/gi, 'text-align:left')
      .replace(/minmax\(240px,\s*1fr\)/gi, 'minmax(320px,1fr)');
  }

  return source.slice(0, target.start) + nextSection + source.slice(target.end);
}

/**
 * Publish Readiness Checklist (5 tiêu chí chốt đơn trước khi xuất bản).
 */
export function evaluatePublishReadiness({ html = '', form = {}, subpages = [], checkedMobile = false }) {
  const src = String(html || '');
  const lower = src.toLowerCase();
  const enhancements = form?.pageEnhancements || {};

  const hasCta = /<(a|button)\b[^>]*(cta|đăng ký|mua|tư vấn|liên hệ|nhận|bắt đầu)/i.test(src) || /class=["'][^"']*cta-btn/i.test(src);
  const hasLeadCapture =
    lower.includes('<form') ||
    lower.includes('data-founderai-form') ||
    Boolean(enhancements?.floatingCta?.enabled && (enhancements?.floatingCta?.zaloPhone || enhancements?.floatingCta?.hotline));
  const hasThankYouPage = Array.isArray(subpages) && subpages.some((p) => p.path === 'cam-on' && p.isPublished !== false);
  const hasSeoOg = Boolean(
    String(enhancements?.seo?.title || form?.title || '').trim() &&
      String(enhancements?.seo?.description || '').trim()
  );

  const items = [
    {
      id: 'cta',
      label: 'Có nút kêu gọi hành động (CTA) rõ ràng',
      passed: hasCta,
      actionType: 'ai',
      actionLabel: 'Nhờ AI thêm nút CTA',
      prompt: 'Thêm một nút kêu gọi hành động (CTA) nổi bật màu cam #E85A1B ở ngay đầu trang để khách bấm đăng ký.',
    },
    {
      id: 'lead',
      label: 'Có Biểu mẫu thu khách hoặc Nút Zalo nổi',
      passed: hasLeadCapture,
      actionType: 'settings',
      actionLabel: 'Bật nút Zalo / Biểu mẫu',
    },
    {
      id: 'thankyou',
      label: 'Có Trang Cảm ơn (/cam-on) khép kín phễu',
      passed: hasThankYouPage,
      actionType: 'create_thankyou',
      actionLabel: 'Tạo nhanh /cam-on',
    },
    {
      id: 'seo',
      label: 'Đã điền Tiêu đề & Mô tả chia sẻ Zalo/Facebook',
      passed: hasSeoOg,
      actionType: 'settings',
      actionLabel: 'Điền ngay',
    },
    {
      id: 'mobile',
      label: 'Đã xem thử hiển thị trên Điện thoại',
      passed: Boolean(checkedMobile),
      actionType: 'mobile',
      actionLabel: 'Xem bản Điện thoại',
    },
  ];

  const passedCount = items.filter((i) => i.passed).length;
  return {
    items,
    passedCount,
    total: items.length,
    score: Math.round((passedCount / items.length) * 100),
  };
}
