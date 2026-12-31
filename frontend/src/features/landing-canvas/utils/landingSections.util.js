/**
 * Tiện ích quản lý khối (Section Manager) & đổi bảng màu tức thì 1 giây (Instant Theme Switcher)
 * cho Landing Page Studio.
 *
 * Tất cả xử lý trên chuỗi HTML sạch bằng regex an toàn, không dùng innerHTML hay eval.
 */

const SECTION_TAG_RE = /<section\b[^>]*>[\s\S]*?<\/section>/gi;
const THEME_STYLE_RE = /<style\s+id=["']founderai-theme-override["'][^>]*>[\s\S]*?<\/style>/i;

export const INSTANT_THEMES = [
  {
    id: 'editorial',
    label: 'Sáng ấm Editorial',
    shortLabel: 'Sáng ấm',
    swatches: ['#FBF8F3', '#E85A1B', '#2C2825'],
    css: `
      :root { --fai-bg:#FBF8F3; --fai-surface:#FFFFFF; --fai-ink:#2C2825; --fai-muted:#66625B; --fai-accent:#E85A1B; --fai-border:#ECE6DC; }
      body { background-color:#FBF8F3 !important; color:#2C2825 !important; }
      header, nav { background-color:#FFFFFF !important; color:#2C2825 !important; border-bottom:1px solid #ECE6DC !important; }
      header a, nav a, header span, nav span { color:#2C2825 !important; }
      section { background-color:transparent; }
      h1, h2, h3, h4 { color:#2C2825 !important; }
      [class*="bg-clip-text"], [class*="text-transparent"] { background-image:none !important; -webkit-text-fill-color:#E85A1B !important; color:#E85A1B !important; }
      .cta-btn, header a[class*="bg-"], nav a[class*="bg-"], a[class*="bg-indigo"], a[class*="bg-purple"], a[class*="bg-violet"], a[class*="bg-blue"], a[class*="bg-orange"], button[type="submit"] { background-color:#E85A1B !important; background-image:none !important; color:#FFFFFF !important; border-color:#E85A1B !important; }
    `,
  },
  {
    id: 'saas',
    label: 'Trắng tối giản',
    shortLabel: 'Tối giản',
    swatches: ['#FFFFFF', '#2563EB', '#0F172A'],
    css: `
      :root { --fai-bg:#FFFFFF; --fai-surface:#F8FAFC; --fai-ink:#0F172A; --fai-muted:#475569; --fai-accent:#2563EB; --fai-border:#E2E8F0; }
      body { background-color:#FFFFFF !important; color:#0F172A !important; }
      header, nav { background-color:#FFFFFF !important; color:#0F172A !important; border-bottom:1px solid #E2E8F0 !important; }
      header a, nav a, header span, nav span { color:#0F172A !important; }
      h1, h2, h3, h4 { color:#0F172A !important; }
      [class*="bg-clip-text"], [class*="text-transparent"] { background-image:none !important; -webkit-text-fill-color:#2563EB !important; color:#2563EB !important; }
      .cta-btn, header a[class*="bg-"], nav a[class*="bg-"], a[class*="bg-indigo"], a[class*="bg-purple"], a[class*="bg-violet"], a[class*="bg-blue"], a[class*="bg-orange"], button[type="submit"] { background-color:#2563EB !important; background-image:none !important; color:#FFFFFF !important; border-color:#2563EB !important; }
    `,
  },
  {
    id: 'executive',
    label: 'Thanh lịch Navy',
    shortLabel: 'Navy',
    swatches: ['#F7F8FA', '#1E3A5F', '#C89B3C'],
    css: `
      :root { --fai-bg:#F7F8FA; --fai-surface:#FFFFFF; --fai-ink:#162436; --fai-muted:#526071; --fai-accent:#1E3A5F; --fai-border:#DDE3EA; }
      body { background-color:#F7F8FA !important; color:#162436 !important; }
      header, nav { background-color:#FFFFFF !important; color:#162436 !important; border-bottom:1px solid #DDE3EA !important; }
      header a, nav a, header span, nav span { color:#162436 !important; }
      h1, h2, h3, h4 { color:#162436 !important; }
      [class*="bg-clip-text"], [class*="text-transparent"] { background-image:none !important; -webkit-text-fill-color:#1E3A5F !important; color:#1E3A5F !important; }
      .cta-btn, header a[class*="bg-"], nav a[class*="bg-"], a[class*="bg-indigo"], a[class*="bg-purple"], a[class*="bg-violet"], a[class*="bg-blue"], a[class*="bg-orange"], button[type="submit"] { background-color:#1E3A5F !important; background-image:none !important; color:#FFFFFF !important; border-color:#1E3A5F !important; }
    `,
  },
  {
    id: 'promo',
    label: 'Cam đất nổi bật',
    shortLabel: 'Cam đất',
    swatches: ['#FFF8F3', '#D9480F', '#231F1C'],
    css: `
      :root { --fai-bg:#FFF8F3; --fai-surface:#FFFFFF; --fai-ink:#231F1C; --fai-muted:#5C534B; --fai-accent:#D9480F; --fai-border:#F5D5C3; }
      body { background-color:#FFF8F3 !important; color:#231F1C !important; }
      header, nav { background-color:#FFFFFF !important; color:#231F1C !important; border-bottom:1px solid #F5D5C3 !important; }
      header a, nav a, header span, nav span { color:#231F1C !important; }
      h1, h2, h3, h4 { color:#231F1C !important; }
      [class*="bg-clip-text"], [class*="text-transparent"] { background-image:none !important; -webkit-text-fill-color:#D9480F !important; color:#D9480F !important; }
      .cta-btn, header a[class*="bg-"], nav a[class*="bg-"], a[class*="bg-indigo"], a[class*="bg-purple"], a[class*="bg-violet"], a[class*="bg-blue"], a[class*="bg-orange"], button[type="submit"] { background-color:#D9480F !important; background-image:none !important; color:#FFFFFF !important; border-color:#D9480F !important; }
    `,
  },
];

export const SECTION_PRESETS = [
  {
    key: 'hero',
    label: 'Đầu trang (Hero)',
    description: 'Tiêu đề lớn, mô tả ngắn và nút hành động chính',
    html: `<section data-fai-block="hero" style="padding:72px 24px;background:#FBF8F3;color:#2C2825;font-family:system-ui,-apple-system,sans-serif;">
  <div style="max-width:960px;margin:0 auto;text-align:center;">
    <span style="display:inline-block;padding:6px 14px;border-radius:999px;background:#FFF0E8;color:#E85A1B;font-size:13px;font-weight:700;margin-bottom:16px;">Giải pháp dành cho bạn</span>
    <h1 style="font-size:44px;line-height:1.15;font-weight:800;margin:0 0 18px;color:#2C2825;">Tăng trưởng khách hàng bền vững chỉ trong 30 ngày</h1>
    <p style="font-size:18px;line-height:1.6;color:#66625B;max-width:640px;margin:0 auto 28px;">Giải pháp tinh gọn, dễ triển khai giúp thương hiệu của bạn chinh phục khách hàng mục tiêu với chi phí tối ưu nhất.</p>
    <a href="#dang-ky" class="cta-btn" style="display:inline-block;padding:14px 28px;border-radius:999px;background:#E85A1B;color:#FFFFFF;font-weight:700;font-size:15px;text-decoration:none;">Đăng ký tư vấn miễn phí</a>
  </div>
</section>`,
  },
  {
    key: 'features',
    label: 'Lợi ích nổi bật (3 cột)',
    description: '3 lý do thuyết phục khách hàng chọn bạn',
    html: `<section data-fai-block="features" style="padding:64px 24px;background:#FFFFFF;color:#2C2825;font-family:system-ui,-apple-system,sans-serif;">
  <div style="max-width:1040px;margin:0 auto;">
    <h2 style="font-size:32px;font-weight:800;text-align:center;margin:0 0 36px;color:#2C2825;">Vì sao khách hàng tin chọn chúng tôi?</h2>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:20px;">
      <div style="padding:24px;border-radius:20px;background:#FBF8F3;border:1px solid #ECE6DC;">
        <h3 style="font-size:18px;font-weight:700;margin:0 0 8px;">Triển khai siêu nhanh</h3>
        <p style="font-size:14px;line-height:1.6;color:#66625B;margin:0;">Hoàn thiện gọn gàng trong vài ngày, không rườm rà kỹ thuật.</p>
      </div>
      <div style="padding:24px;border-radius:20px;background:#FBF8F3;border:1px solid #ECE6DC;">
        <h3 style="font-size:18px;font-weight:700;margin:0 0 8px;">Chi phí minh bạch</h3>
        <p style="font-size:14px;line-height:1.6;color:#66625B;margin:0;">Báo giá trọn gói ngay từ đầu, cam kết không phát sinh chi phí ẩn.</p>
      </div>
      <div style="padding:24px;border-radius:20px;background:#FBF8F3;border:1px solid #ECE6DC;">
        <h3 style="font-size:18px;font-weight:700;margin:0 0 8px;">Đồng hành 1-1</h3>
        <p style="font-size:14px;line-height:1.6;color:#66625B;margin:0;">Đội ngũ chuyên gia hỗ trợ tận tâm xuyên suốt quá trình sử dụng.</p>
      </div>
    </div>
  </div>
</section>`,
  },
  {
    key: 'pricing',
    label: 'Bảng giá dịch vụ',
    description: '2 gói so sánh rõ ràng kèm gói khuyên dùng',
    html: `<section data-fai-block="pricing" style="padding:64px 24px;background:#FBF8F3;color:#2C2825;font-family:system-ui,-apple-system,sans-serif;">
  <div style="max-width:920px;margin:0 auto;">
    <h2 style="font-size:32px;font-weight:800;text-align:center;margin:0 0 32px;">Bảng giá minh bạch</h2>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:20px;">
      <div style="padding:28px;border-radius:22px;background:#FFFFFF;border:1px solid #ECE6DC;">
        <p style="font-size:13px;font-weight:700;color:#66625B;margin:0 0 8px;">GÓI TIÊU CHUẨN</p>
        <p style="font-size:32px;font-weight:800;margin:0 0 16px;">1.490.000đ</p>
        <p style="font-size:14px;color:#66625B;line-height:1.6;margin:0 0 20px;">Phù hợp cho người mới bắt đầu muốn trải nghiệm dịch vụ trọn vẹn.</p>
        <a href="#dang-ky" class="cta-btn" style="display:inline-block;padding:10px 20px;border-radius:999px;background:#E85A1B;color:#FFFFFF;font-weight:700;font-size:14px;text-decoration:none;">Chọn gói này</a>
      </div>
      <div style="padding:28px;border-radius:22px;background:#FFFFFF;border:2px solid #E85A1B;">
        <p style="font-size:13px;font-weight:700;color:#E85A1B;margin:0 0 8px;">GÓI CHUYÊN SÂU · PHỔ BIẾN NHẤT</p>
        <p style="font-size:32px;font-weight:800;margin:0 0 16px;">2.990.000đ</p>
        <p style="font-size:14px;color:#66625B;line-height:1.6;margin:0 0 20px;">Đầy đủ quyền lợi ưu tiên, tặng kèm tư vấn 1-1 và bảo hành 12 tháng.</p>
        <a href="#dang-ky" class="cta-btn" style="display:inline-block;padding:10px 20px;border-radius:999px;background:#E85A1B;color:#FFFFFF;font-weight:700;font-size:14px;text-decoration:none;">Đăng ký ngay</a>
      </div>
    </div>
  </div>
</section>`,
  },
  {
    key: 'testimonials',
    label: 'Đánh giá khách hàng',
    description: 'Lời nhận xét thực tế tăng độ tin cậy',
    html: `<section data-fai-block="testimonials" style="padding:64px 24px;background:#FFFFFF;color:#2C2825;font-family:system-ui,-apple-system,sans-serif;">
  <div style="max-width:980px;margin:0 auto;">
    <h2 style="font-size:30px;font-weight:800;text-align:center;margin:0 0 32px;">Khách hàng nói gì về chúng tôi?</h2>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:20px;">
      <div style="padding:24px;border-radius:20px;background:#FBF8F3;border:1px solid #ECE6DC;">
        <p style="font-size:14px;line-height:1.65;color:#2C2825;margin:0 0 14px;">"Trải nghiệm vượt mong đợi, đội ngũ tư vấn rất kỹ và kết quả rõ rệt ngay từ tuần đầu tiên."</p>
        <p style="font-size:13px;font-weight:700;color:#E85A1B;margin:0;">Chị Minh Anh · TP.HCM</p>
      </div>
      <div style="padding:24px;border-radius:20px;background:#FBF8F3;border:1px solid #ECE6DC;">
        <p style="font-size:14px;line-height:1.65;color:#2C2825;margin:0 0 14px;">"Quy trình gọn gàng, minh bạch, tiết kiệm cho doanh nghiệp của tôi rất nhiều thời gian."</p>
        <p style="font-size:13px;font-weight:700;color:#E85A1B;margin:0;">Anh Quốc Bảo · Hà Nội</p>
      </div>
    </div>
  </div>
</section>`,
  },
  {
    key: 'faq',
    label: 'Câu hỏi thường gặp (FAQ)',
    description: 'Giải đáp nhanh 3 thắc mắc phổ biến nhất',
    html: `<section data-fai-block="faq" style="padding:64px 24px;background:#FBF8F3;color:#2C2825;font-family:system-ui,-apple-system,sans-serif;">
  <div style="max-width:760px;margin:0 auto;">
    <h2 style="font-size:30px;font-weight:800;text-align:center;margin:0 0 28px;">Câu hỏi thường gặp</h2>
    <div style="display:flex;flex-direction:column;gap:12px;">
      <div style="padding:18px 20px;border-radius:16px;background:#FFFFFF;border:1px solid #ECE6DC;">
        <h3 style="font-size:16px;font-weight:700;margin:0 0 6px;">Tôi chưa có kinh nghiệm có sử dụng được không?</h3>
        <p style="font-size:14px;color:#66625B;margin:0;line-height:1.6;">Hoàn toàn được. Đội ngũ sẽ hướng dẫn từng bước và đồng hành cùng bạn ngay từ ngày đầu.</p>
      </div>
      <div style="padding:18px 20px;border-radius:16px;background:#FFFFFF;border:1px solid #ECE6DC;">
        <h3 style="font-size:16px;font-weight:700;margin:0 0 6px;">Chính sách bảo hành và hỗ trợ như thế nào?</h3>
        <p style="font-size:14px;color:#66625B;margin:0;line-height:1.6;">Chúng tôi hỗ trợ trực tiếp qua Zalo & Điện thoại tất cả các ngày trong tuần.</p>
      </div>
    </div>
  </div>
</section>`,
  },
  {
    key: 'cta',
    label: 'Kêu gọi hành động (CTA)',
    description: 'Khối chốt đơn cuối trang nổi bật',
    html: `<section id="dang-ky" data-fai-block="cta" style="padding:64px 24px;background:#FFF4EE;color:#2C2825;font-family:system-ui,-apple-system,sans-serif;">
  <div style="max-width:760px;margin:0 auto;text-align:center;padding:36px 24px;border-radius:24px;background:#FFFFFF;border:1px solid #F5CBB6;">
    <h2 style="font-size:30px;font-weight:800;margin:0 0 12px;color:#2C2825;">Sẵn sàng bắt đầu ngay hôm nay?</h2>
    <p style="font-size:15px;color:#66625B;margin:0 0 24px;">Để lại thông tin để nhận ưu đãi tốt nhất và được chuyên gia tư vấn miễn phí trong 15 phút.</p>
    <a href="#top" class="cta-btn" style="display:inline-block;padding:14px 32px;border-radius:999px;background:#E85A1B;color:#FFFFFF;font-weight:700;font-size:15px;text-decoration:none;">Nhận tư vấn ngay</a>
  </div>
</section>`,
  },
];

function stripTags(raw = '') {
  return String(raw)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function inferSectionLabel(sectionHtml, index) {
  const lower = sectionHtml.toLowerCase();
  const blockAttr = sectionHtml.match(/data-fai-block=["']([^"']+)["']/i)?.[1];
  if (blockAttr === 'hero') return 'Đầu trang (Hero)';
  if (blockAttr === 'features') return 'Lợi ích nổi bật';
  if (blockAttr === 'pricing') return 'Bảng giá';
  if (blockAttr === 'testimonials') return 'Đánh giá khách hàng';
  if (blockAttr === 'faq') return 'Câu hỏi thường gặp';
  if (blockAttr === 'cta') return 'Kêu gọi hành động';

  const headingMatch = sectionHtml.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i);
  const headingText = headingMatch ? stripTags(headingMatch[1]) : '';
  if (headingText) {
    return headingText.length > 42 ? `${headingText.slice(0, 42)}…` : headingText;
  }

  if (index === 0) return 'Đầu trang (Hero)';
  if (lower.includes('faq') || lower.includes('câu hỏi')) return 'Câu hỏi thường gặp';
  if (lower.includes('giá') || lower.includes('pricing')) return 'Bảng giá';
  if (lower.includes('<form') || lower.includes('đăng ký')) return 'Biểu mẫu đăng ký';
  return `Khối nội dung #${index + 1}`;
}

/**
 * Tách danh sách tất cả thẻ <section> trên trang.
 */
export function parseHtmlSections(html = '') {
  const source = String(html || '');
  const sections = [];
  let match;
  const re = new RegExp(SECTION_TAG_RE.source, 'gi');
  let idx = 0;
  while ((match = re.exec(source)) !== null) {
    const raw = match[0];
    const hidden = /data-fai-hidden=["']1["']/i.test(raw);
    sections.push({
      index: idx,
      start: match.index,
      end: match.index + raw.length,
      label: inferSectionLabel(raw, idx),
      hidden,
      html: raw,
    });
    idx += 1;
  }
  return sections;
}

/**
 * Đổi vị trí 2 section liền kề (lên hoặc xuống).
 */
export function moveHtmlSection(html = '', index, direction = 'up') {
  const source = String(html || '');
  const sections = parseHtmlSections(source);
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || index >= sections.length || targetIndex < 0 || targetIndex >= sections.length) {
    return source;
  }
  const firstIdx = Math.min(index, targetIndex);
  const secondIdx = Math.max(index, targetIndex);
  const first = sections[firstIdx];
  const second = sections[secondIdx];

  return (
    source.slice(0, first.start) +
    second.html +
    source.slice(first.end, second.start) +
    first.html +
    source.slice(second.end)
  );
}

/**
 * Ẩn hoặc hiện lại 1 section mà không làm mất nội dung.
 */
export function toggleHtmlSectionVisibility(html = '', index) {
  const source = String(html || '');
  const sections = parseHtmlSections(source);
  const target = sections[index];
  if (!target) return source;

  let nextSection = target.html;
  if (target.hidden) {
    nextSection = nextSection
      .replace(/\s*data-fai-hidden=["']1["']/i, '')
      .replace(/\s*display\s*:\s*none\s*!important\s*;?/i, '');
  } else {
    nextSection = nextSection.replace(/^<section\b([^>]*)>/i, (full, attrs) => {
      if (/style=["']/i.test(attrs)) {
        const updatedAttrs = attrs.replace(/style=(["'])([\s\S]*?)\1/i, (_, q, st) => {
          const clean = st.trim().replace(/;$/, '');
          return `style=${q}${clean ? `${clean};` : ''}display:none !important;${q}`;
        });
        return `<section data-fai-hidden="1"${updatedAttrs}>`;
      }
      return `<section data-fai-hidden="1" style="display:none !important;"${attrs}>`;
    });
  }

  return source.slice(0, target.start) + nextSection + source.slice(target.end);
}

/**
 * Xoá hẳn 1 section khỏi HTML.
 */
export function deleteHtmlSection(html = '', index) {
  const source = String(html || '');
  const sections = parseHtmlSections(source);
  const target = sections[index];
  if (!target) return source;
  return source.slice(0, target.start) + source.slice(target.end);
}

/**
 * Chèn thêm 1 khối mẫu có sẵn vào cuối nội dung (trước </footer> hoặc </body>).
 */
export function appendPresetSection(html = '', presetKey) {
  const source = String(html || '');
  const preset = SECTION_PRESETS.find((p) => p.key === presetKey);
  if (!preset) return source;
  if (!source.trim()) return preset.html;
  if (/<footer\b/i.test(source)) {
    return source.replace(/<footer\b/i, `${preset.html}\n<footer`);
  }
  if (/<\/body>/i.test(source)) {
    return source.replace(/<\/body>/i, `${preset.html}\n</body>`);
  }
  return `${source}\n${preset.html}`;
}

/**
 * Đổi bảng màu toàn trang trong 1 giây bằng cách chèn/thay <style id="founderai-theme-override">.
 */
export function applyInstantTheme(html = '', themeId = 'reset') {
  const source = String(html || '');
  const cleaned = source.replace(THEME_STYLE_RE, '').trim();
  if (!themeId || themeId === 'reset') return cleaned;

  const theme = INSTANT_THEMES.find((t) => t.id === themeId);
  if (!theme) return cleaned;

  const styleTag = `<style id="founderai-theme-override" data-theme="${theme.id}">${theme.css.trim()}</style>`;
  if (/<\/head>/i.test(cleaned)) {
    return cleaned.replace(/<\/head>/i, `${styleTag}\n</head>`);
  }
  if (/<body\b/i.test(cleaned)) {
    return cleaned.replace(/<body\b/i, `${styleTag}\n<body`);
  }
  return `${styleTag}\n${cleaned}`;
}

/**
 * Đọc bảng màu hiện đang áp dụng trên HTML (nếu có).
 */
export function detectAppliedTheme(html = '') {
  const match = String(html || '').match(/<style\s+id=["']founderai-theme-override["'][^>]*data-theme=["']([^"']+)["']/i);
  return match ? match[1] : null;
}
