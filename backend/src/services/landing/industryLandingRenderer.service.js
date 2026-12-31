import { getIndustryRule } from './industryDesignRules.js';

function esc(val = '') {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildSharedCss(rule) {
  const { palette: p, fonts: f, radius: r } = rule;
  return `
  :root {
    --bg: ${p.bg};
    --surface: ${p.surface};
    --surface-alt: ${p.surfaceAlt};
    --ink: ${p.ink};
    --muted: ${p.muted};
    --accent: ${p.accent};
    --accent-hover: ${p.accentHover};
    --accent-soft: ${p.accentSoft};
    --border: ${p.border};
    --cta-text: ${p.ctaText};
    --r-card: ${r.card};
    --r-btn: ${r.button};
    --r-img: ${r.image};
    --font-heading: ${f.heading};
    --font-body: ${f.body};
  }
  *, *::before, *::after { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body {
    margin: 0;
    background: var(--bg);
    color: var(--ink);
    font-family: var(--font-body);
    line-height: 1.6;
    -webkit-font-smoothing: antialiased;
  }
  img { max-width: 100%; display: block; }
  a { color: inherit; }
  .wrap { max-width: 1120px; margin: 0 auto; padding: 0 24px; }
  .promo-strip {
    background: var(--accent);
    color: var(--cta-text);
    text-align: center;
    padding: 9px 16px;
    font-size: 13px;
    font-weight: 600;
  }
  .site-header {
    position: sticky;
    top: 0;
    z-index: 40;
    background: rgba(255, 255, 255, 0.92);
    backdrop-filter: blur(10px);
    border-bottom: 1px solid var(--border);
  }
  .header-inner {
    max-width: 1120px;
    margin: 0 auto;
    padding: 14px 24px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
  }
  .brand-logo {
    font-family: var(--font-heading);
    font-size: 20px;
    font-weight: 700;
    color: var(--ink);
    text-decoration: none;
    letter-spacing: -0.02em;
  }
  .site-nav {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .site-nav a {
    text-decoration: none;
    font-size: 14px;
    font-weight: 600;
    color: var(--muted);
    padding: 6px 12px;
    border-radius: 999px;
    transition: background 0.15s, color 0.15s;
  }
  .site-nav a:hover, .site-nav a.active {
    background: var(--accent-soft);
    color: var(--accent);
  }
  .btn-primary {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 12px 24px;
    border-radius: var(--r-btn);
    background: var(--accent);
    color: var(--cta-text);
    font-weight: 700;
    font-size: 14px;
    text-decoration: none;
    border: none;
    cursor: pointer;
    transition: transform 0.15s, background 0.15s;
  }
  .btn-primary:hover { background: var(--accent-hover); transform: translateY(-1px); }
  .btn-secondary {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 12px 22px;
    border-radius: var(--r-btn);
    background: var(--surface);
    color: var(--ink);
    font-weight: 600;
    font-size: 14px;
    text-decoration: none;
    border: 1px solid var(--border);
    cursor: pointer;
  }
  .btn-secondary:hover { border-color: var(--accent); color: var(--accent); }
  .badge {
    display: inline-block;
    padding: 6px 14px;
    border-radius: 999px;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.02em;
  }
  h1, h2, h3 { font-family: var(--font-heading); letter-spacing: -0.02em; margin: 0; color: var(--ink); }
  .hero { padding: 64px 0 56px; }
  .hero-grid {
    display: grid;
    grid-template-columns: 1.05fr 0.95fr;
    gap: 44px;
    align-items: center;
  }
  .hero h1 { font-size: clamp(32px, 4.4vw, 50px); line-height: 1.14; margin: 16px 0 18px; }
  .hero-sub { font-size: 16px; color: var(--muted); margin: 0 0 28px; max-width: 540px; }
  .hero-actions { display: flex; flex-wrap: wrap; gap: 12px; }
  .hero-photo-wrap {
    position: relative;
    border-radius: var(--r-img);
    overflow: hidden;
    border: 1px solid var(--border);
    background: var(--surface-alt);
    aspect-ratio: 4 / 3;
    box-shadow: 0 20px 50px -24px rgba(0,0,0,0.16);
  }
  .hero-photo-wrap img { width: 100%; height: 100%; object-fit: cover; }
  .stats-row {
    margin-top: 32px;
    padding-top: 24px;
    border-top: 1px solid var(--border);
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
  }
  .stat-val { font-family: var(--font-heading); font-size: 24px; font-weight: 700; color: var(--accent); }
  .stat-lbl { font-size: 12px; color: var(--muted); margin-top: 2px; }
  .section { padding: 64px 0; }
  .section-alt { background: var(--surface-alt); }
  .sec-head { text-align: center; max-width: 640px; margin: 0 auto 40px; }
  .sec-head h2 { font-size: clamp(26px, 3vw, 36px); margin: 10px 0 10px; line-height: 1.22; }
  .sec-head p { color: var(--muted); font-size: 15px; margin: 0; }
  .grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; }
  .grid-4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 18px; }
  .grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px; }
  .pricing-table { width: 100%; border-collapse: collapse; background: var(--surface); border-radius: var(--r-card); overflow: hidden; border: 1px solid var(--border); }
  .pricing-table th, .pricing-table td { padding: 14px 18px; text-align: left; border-bottom: 1px solid var(--border); font-size: 14px; }
  .pricing-table th { background: var(--surface-alt); font-weight: 700; color: var(--ink); }
  .step-num { width: 34px; height: 34px; border-radius: 999px; background: var(--accent-soft); color: var(--accent); font-weight: 800; font-size: 14px; display: inline-flex; align-items: center; justify-content: center; margin-bottom: 12px; }
  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--r-card);
    padding: 26px;
  }
  .card-featured { border: 2px solid var(--accent); box-shadow: 0 16px 36px -22px rgba(0,0,0,0.14); }
  .card h3 { font-size: 19px; margin-bottom: 8px; }
  .card p { font-size: 14px; color: var(--muted); margin: 0; }
  .price-tag { font-family: var(--font-heading); font-size: 28px; font-weight: 700; color: var(--accent); margin: 12px 0; }
  .check-list { list-style: none; padding: 0; margin: 16px 0 22px; display: flex; flex-direction: column; gap: 8px; font-size: 14px; color: var(--ink); }
  .check-list li::before { content: "✓ "; color: var(--accent); font-weight: 700; }
  .story-grid { display: grid; grid-template-columns: 0.95fr 1.05fr; gap: 40px; align-items: center; }
  .story-photo { border-radius: var(--r-img); overflow: hidden; border: 1px solid var(--border); aspect-ratio: 4 / 3; }
  .story-photo img { width: 100%; height: 100%; object-fit: cover; }
  .faq-list { max-width: 760px; margin: 0 auto; display: flex; flex-direction: column; gap: 12px; }
  details.faq-item {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 16px;
    padding: 16px 20px;
  }
  details.faq-item summary { font-weight: 700; font-size: 15px; cursor: pointer; list-style: none; }
  details.faq-item p { margin: 10px 0 0; font-size: 14px; color: var(--muted); }
  .lead-box {
    max-width: 780px;
    margin: 0 auto;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--r-card);
    padding: 36px 28px;
    text-align: center;
  }
  .lead-form {
    margin-top: 22px;
    display: grid;
    grid-template-columns: 1fr 1fr auto;
    gap: 12px;
  }
  .lead-form input {
    width: 100%;
    padding: 13px 16px;
    border-radius: var(--r-btn);
    border: 1px solid var(--border);
    background: var(--bg);
    color: var(--ink);
    font-size: 14px;
    font-family: var(--font-body);
  }
  .site-footer {
    border-top: 1px solid var(--border);
    padding: 36px 0;
    background: var(--surface);
    color: var(--muted);
    font-size: 13px;
  }
  .footer-inner {
    max-width: 1120px;
    margin: 0 auto;
    padding: 0 24px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }
  @media (max-width: 820px) {
    .hero { padding: 36px 0 40px; }
    .hero-grid, .story-grid, .grid-4, .grid-3, .grid-2, .lead-form { grid-template-columns: 1fr; }
    .stats-row { grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .header-inner { padding: 12px 16px; }
    .wrap { padding: 0 16px; }
    .section { padding: 44px 0; }
  }`;
}

function wrapPageHtml({ title, rule, activePath, brandName, promoBanner, navItems, bodyHtml }) {
  const safeNav = Array.isArray(navItems) ? navItems : [];
  const showNavLinks = safeNav.length > 1;

  const navHtml = showNavLinks
    ? safeNav
        .map(
          (item) =>
            `<a href="${esc(item.href)}" class="${activePath === item.href ? 'active' : ''}">${esc(item.label)}</a>`
        )
        .join('\n        ')
    : '';

  const footerLinksHtml = showNavLinks
    ? safeNav
        .map((item) => `<a href="${esc(item.href)}" style="text-decoration:none;">${esc(item.label)}</a>`)
        .join('\n        ')
    : '';

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(title)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="${esc(rule.fonts.googleImport)}" rel="stylesheet" />
  <script src="https://cdn.tailwindcss.com"></script>
  <style>${buildSharedCss(rule)}</style>
</head>
<body>
  ${promoBanner ? `<div class="promo-strip">${esc(promoBanner)}</div>` : ''}
  <header class="site-header" data-fai-global="header">
    <div class="header-inner">
      <a href="/" class="brand-logo">${esc(brandName)}</a>
      ${showNavLinks ? `<nav class="site-nav">\n        ${navHtml}\n      </nav>` : ''}
      <a href="#dang-ky" class="btn-primary">Liên hệ ngay</a>
    </div>
  </header>
  ${bodyHtml}
  <footer class="site-footer" data-fai-global="footer">
    <div class="footer-inner">
      <div>
        <strong style="color:var(--ink);font-size:15px;">${esc(brandName)}</strong>
        <p style="margin:4px 0 0;">© ${new Date().getFullYear()} ${esc(brandName)}. Mọi quyền được bảo lưu.</p>
      </div>
      ${footerLinksHtml ? `<div style="display:flex;gap:16px;flex-wrap:wrap;">\n        ${footerLinksHtml}\n      </div>` : ''}
    </div>
  </footer>
</body>
</html>`;
}

/**
 * Render các trang linh hoạt hoàn toàn do AI thiết kế riêng theo yêu cầu khách hàng,
 * nhưng vẫn khoá cứng Design System Tokens (màu, font tiếng Việt, Header/Footer liên kết, ảnh thật).
 */
export function renderCustomAiMultiPageSite({
  brandName = 'Thương hiệu của bạn',
  siteTitle = '',
  promoBanner = '',
  industryKey = 'ecommerce_retail',
  images = {},
  customPages = [],
}) {
  const rule = getIndustryRule(industryKey);
  const heroImg = images.hero || rule.fallbackImages.hero;
  const storyImg = images.story || rule.fallbackImages.story;

  const hydrateImages = (rawHtml = '') =>
    String(rawHtml || '')
      .replace(/\{\{HERO_IMAGE\}\}/g, esc(heroImg))
      .replace(/\{\{STORY_IMAGE\}\}/g, esc(storyImg))
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');

  const normalized = (Array.isArray(customPages) ? customPages : [])
    .filter((p) => p && typeof p.bodyHtml === 'string' && p.bodyHtml.trim().length > 20)
    .map((p) => {
      const cleanPath = String(p.path || '/')
        .trim()
        .toLowerCase()
        .replace(/^\/+|\/+$/g, '');
      return {
        path: cleanPath,
        title: String(p.title || (cleanPath ? cleanPath : 'Trang chủ')).trim(),
        bodyHtml: hydrateImages(p.bodyHtml),
      };
    });

  const homePage = normalized.find((p) => p.path === '') || normalized[0];
  const subPagesRaw = normalized.filter((p) => p !== homePage && p.path);

  const navItems = [
    { href: '/', label: 'Trang chủ' },
    ...subPagesRaw
      .filter((p) => p.path !== 'cam-on')
      .slice(0, 4)
      .map((p) => ({ href: `/${p.path}`, label: p.title })),
  ];

  const homeHtml = wrapPageHtml({
    title: siteTitle || brandName,
    rule,
    activePath: '/',
    brandName,
    promoBanner,
    navItems,
    bodyHtml: homePage.bodyHtml,
  });

  const subpages = subPagesRaw.map((sp) => ({
    path: sp.path,
    title: sp.title,
    htmlContent: wrapPageHtml({
      title: `${sp.title} — ${brandName}`,
      rule,
      activePath: `/${sp.path}`,
      brandName,
      promoBanner: sp.path === 'cam-on' ? '' : promoBanner,
      navItems,
      bodyHtml: sp.bodyHtml,
    }),
  }));

  return {
    industry: rule.key,
    industryLabel: rule.label,
    htmlContent: homeHtml,
    subpages,
  };
}

/**
 * Lắp ráp trọn bộ Website đa trang liên kết (Trang chủ + Trang dịch vụ/bảng giá + Về chúng tôi + Cảm ơn)
 * theo đúng Bộ Quy Tắc Thiết Kế của ngành nghề.
 */
export function renderIndustryMultiPageSite({ pageData = {}, industryKey = 'ecommerce_retail', images = {} }) {
  const rule = getIndustryRule(industryKey);
  const servicePage = rule.servicePage;
  const brandName = pageData.brandName || 'Thương hiệu của bạn';
  const heroImg = images.hero || rule.fallbackImages.hero;
  const storyImg = images.story || rule.fallbackImages.story;

  const stats = Array.isArray(pageData.trustStats) && pageData.trustStats.length > 0
    ? pageData.trustStats.slice(0, 3)
    : [
        { value: '1.200+', label: 'Khách hàng hài lòng' },
        { value: '4.9/5', label: 'Đánh giá thực tế' },
        { value: '15 phút', label: 'Phản hồi tư vấn' },
      ];

  const features = Array.isArray(pageData.features) && pageData.features.length > 0
    ? pageData.features.slice(0, 3)
    : [
        { title: 'Chất lượng kiểm chứng', description: 'Quy trình chuẩn mực, tận tâm trong từng chi tiết nhỏ nhất.' },
        { title: 'Chi phí minh bạch', description: 'Báo giá trọn gói rõ ràng ngay từ đầu, không phát sinh ẩn.' },
        { title: 'Đồng hành tận tâm', description: 'Hỗ trợ nhanh qua Zalo & Hotline xuyên suốt quá trình sử dụng.' },
      ];

  const offerings = Array.isArray(pageData.offerings) && pageData.offerings.length > 0
    ? pageData.offerings.slice(0, 3)
    : [
        {
          name: 'Gói Trải Nghiệm',
          price: '990.000đ',
          summary: 'Phù hợp cho khách hàng lần đầu trải nghiệm dịch vụ.',
          highlights: ['Tư vấn chuyên sâu 1-1', 'Triển khai nhanh trong ngày', 'Hỗ trợ trực tiếp qua Zalo'],
          featured: false,
        },
        {
          name: 'Gói Toàn Diện',
          price: '1.990.000đ',
          summary: 'Lựa chọn phổ biến nhất cho kết quả rõ rệt và bền vững.',
          highlights: ['Đầy đủ quyền lợi ưu tiên', 'Tặng kèm ưu đãi đặc biệt', 'Bảo hành & chăm sóc dài hạn'],
          featured: true,
        },
      ];

  const testimonials = Array.isArray(pageData.testimonials) && pageData.testimonials.length > 0
    ? pageData.testimonials.slice(0, 2)
    : [
        { quote: 'Trải nghiệm vượt mong đợi, đội ngũ rất tận tâm và kết quả rõ rệt ngay từ lần đầu.', author: 'Chị Minh Anh · TP.HCM' },
        { quote: 'Quy trình gọn gàng, minh bạch, tôi đã giới thiệu thêm nhiều người quen cùng sử dụng.', author: 'Anh Quốc Bảo · Hà Nội' },
      ];

  const faqs = Array.isArray(pageData.faqs) && pageData.faqs.length > 0
    ? pageData.faqs.slice(0, 3)
    : [
        { q: 'Tôi cần chuẩn bị gì trước khi đăng ký?', a: 'Bạn chỉ cần để lại họ tên và số điện thoại, chuyên viên sẽ liên hệ tư vấn chi tiết miễn phí.' },
        { q: 'Thời gian hỗ trợ và làm việc như thế nào?', a: 'Chúng tôi làm việc từ 08:30 đến 20:00 tất cả các ngày trong tuần.' },
      ];

  const offeringsCardsHtml = offerings
    .map(
      (item) => `<div class="card ${item.featured ? 'card-featured' : ''}">
        ${item.featured ? '<span class="badge">Được chọn nhiều nhất</span>' : ''}
        <h3 style="margin-top:${item.featured ? '10px' : '0'};">${esc(item.name)}</h3>
        <div class="price-tag">${esc(item.price)}</div>
        <p>${esc(item.summary)}</p>
        <ul class="check-list">
          ${(item.highlights || []).slice(0, 4).map((h) => `<li>${esc(h)}</li>`).join('')}
        </ul>
        <a href="/#dang-ky" class="${item.featured ? 'btn-primary' : 'btn-secondary'}" style="width:100%;">Đăng ký gói này</a>
      </div>`
    )
    .join('\n');

  // 1. TRANG CHỦ (/)
  const homeBody = `
  <section class="hero" data-fai-block="hero">
    <div class="wrap hero-grid">
      <div>
        <span class="badge">${esc(pageData.heroBadge || rule.label)}</span>
        <h1>${esc(pageData.heroHeadline || `${brandName} — Giải pháp tận tâm dành riêng cho bạn`)}</h1>
        <p class="hero-sub">${esc(pageData.heroSubheadline || 'Trải nghiệm dịch vụ chất lượng cao, quy trình tinh gọn và chi phí minh bạch ngay hôm nay.')}</p>
        <div class="hero-actions">
          <a href="#dang-ky" class="btn-primary">${esc(pageData.primaryCta || 'Đăng ký nhận ưu đãi')}</a>
          <a href="/${esc(servicePage.path)}" class="btn-secondary">Xem ${esc(servicePage.title.toLowerCase())}</a>
        </div>
        <div class="stats-row">
          ${stats.map((s) => `<div><div class="stat-val">${esc(s.value)}</div><div class="stat-lbl">${esc(s.label)}</div></div>`).join('')}
        </div>
      </div>
      <div class="hero-photo-wrap">
        <img src="${esc(heroImg)}" alt="${esc(brandName)}" data-fai-slot="hero" />
      </div>
    </div>
  </section>

  <section class="section section-alt" data-fai-block="features">
    <div class="wrap">
      <div class="sec-head">
        <span class="badge">Điểm khác biệt</span>
        <h2>Vì sao khách hàng tin chọn ${esc(brandName)}?</h2>
        <p>Mọi chi tiết đều được chuẩn hóa để mang lại hiệu quả thực tế và trải nghiệm dễ chịu nhất.</p>
      </div>
      <div class="grid-3">
        ${features
          .map(
            (f, i) => `<div class="card">
          <span class="badge">0${i + 1}</span>
          <h3 style="margin-top:12px;">${esc(f.title)}</h3>
          <p>${esc(f.description)}</p>
        </div>`
          )
          .join('')}
      </div>
    </div>
  </section>

  <section class="section" data-fai-block="pricing">
    <div class="wrap">
      <div class="sec-head">
        <span class="badge">${esc(servicePage.title)}</span>
        <h2>Lựa chọn phù hợp nhất cho bạn</h2>
        <p>Giá minh bạch trọn gói — bấm xem chi tiết hoặc đăng ký nhận tư vấn miễn phí.</p>
      </div>
      <div class="${offerings.length >= 3 ? 'grid-3' : 'grid-2'}">
        ${offeringsCardsHtml}
      </div>
      <div style="text-align:center;margin-top:24px;">
        <a href="/${esc(servicePage.path)}" class="btn-secondary">Xem đầy đủ ${esc(servicePage.title)} →</a>
      </div>
    </div>
  </section>

  <section class="section section-alt" data-fai-block="story">
    <div class="wrap story-grid">
      <div class="story-photo">
        <img src="${esc(storyImg)}" alt="Không gian ${esc(brandName)}" data-fai-slot="story" />
      </div>
      <div>
        <span class="badge">Về chúng tôi</span>
        <h2 style="font-size:clamp(26px,3vw,34px);margin:12px 0 14px;">${esc(pageData.storyHeadline || `Câu chuyện của ${brandName}`)}</h2>
        <p style="font-size:15px;color:var(--muted);margin:0 0 22px;">${esc(pageData.storyBody || 'Chúng tôi đặt sự hài lòng thực chất của khách hàng làm trọng tâm trong từng dịch vụ và cam kết đồng hành lâu dài.')}</p>
        <a href="/gioi-thieu" class="btn-secondary">Tìm hiểu thêm về chúng tôi →</a>
      </div>
    </div>
  </section>

  <section class="section" data-fai-block="testimonials">
    <div class="wrap">
      <div class="sec-head">
        <span class="badge">Khách hàng đánh giá</span>
        <h2>Cảm nhận thực tế từ khách hàng</h2>
      </div>
      <div class="grid-2">
        ${testimonials
          .map(
            (tm) => `<div class="card">
          <p style="font-size:15px;color:var(--ink);line-height:1.7;margin-bottom:14px;">"${esc(tm.quote)}"</p>
          <strong style="font-size:13px;color:var(--accent);">${esc(tm.author)}</strong>
        </div>`
          )
          .join('')}
      </div>
    </div>
  </section>

  <section class="section section-alt" data-fai-block="faq">
    <div class="wrap">
      <div class="sec-head">
        <span class="badge">Giải đáp nhanh</span>
        <h2>Câu hỏi thường gặp</h2>
      </div>
      <div class="faq-list">
        ${faqs
          .map(
            (f, idx) => `<details class="faq-item" ${idx === 0 ? 'open' : ''}>
          <summary>${esc(f.q)}</summary>
          <p>${esc(f.a)}</p>
        </details>`
          )
          .join('')}
      </div>
    </div>
  </section>

  <section id="dang-ky" class="section" data-fai-block="cta">
    <div class="wrap">
      <div class="lead-box">
        <span class="badge">Nhận tư vấn miễn phí</span>
        <h2 style="font-size:clamp(24px,3vw,32px);margin:12px 0 8px;">${esc(pageData.ctaHeadline || 'Để lại thông tin để nhận ưu đãi tốt nhất')}</h2>
        <p style="color:var(--muted);font-size:14px;margin:0;">Chuyên viên của ${esc(brandName)} sẽ liên hệ xác nhận trong vòng 15 phút.</p>
        <form data-founderai-form="true" action="/cam-on" method="get" class="lead-form">
          <input type="text" name="fullName" required placeholder="Họ và tên của bạn" />
          <input type="tel" name="phone" required placeholder="Số điện thoại / Zalo" />
          <button type="submit" class="btn-primary">${esc(pageData.primaryCta || 'Gửi thông tin')}</button>
        </form>
      </div>
    </div>
  </section>`;

  // 2. TRANG CON DỊCH VỤ / BẢNG GIÁ (/${servicePage.path})
  const serviceBody = `
  <section class="section" data-fai-block="pricing">
    <div class="wrap">
      <div class="sec-head">
        <span class="badge">${esc(brandName)}</span>
        <h1>${esc(servicePage.title)}</h1>
        <p>Tất cả gói dịch vụ đều minh bạch chi phí và được tư vấn chi tiết trước khi bắt đầu.</p>
      </div>
      <div class="${offerings.length >= 3 ? 'grid-3' : 'grid-2'}">
        ${offeringsCardsHtml}
      </div>
    </div>
  </section>
  <section class="section section-alt" data-fai-block="faq">
    <div class="wrap">
      <div class="sec-head"><h2>Câu hỏi về ${esc(servicePage.title.toLowerCase())}</h2></div>
      <div class="faq-list">
        ${faqs.map((f, idx) => `<details class="faq-item" ${idx === 0 ? 'open' : ''}><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}
      </div>
    </div>
  </section>`;

  // 3. TRANG CON VỀ CHÚNG TÔI (/gioi-thieu)
  const aboutBody = `
  <section class="section" data-fai-block="about">
    <div class="wrap story-grid">
      <div>
        <span class="badge">Về chúng tôi</span>
        <h1 style="font-size:clamp(30px,4vw,42px);margin:14px 0 16px;">${esc(pageData.storyHeadline || `Câu chuyện của ${brandName}`)}</h1>
        <p style="font-size:15px;color:var(--muted);margin:0 0 18px;">${esc(pageData.storyBody || 'Chúng tôi xây dựng thương hiệu dựa trên sự tận tâm, uy tín và kết quả thực tế cho từng khách hàng.')}</p>
        ${pageData.contactInfo ? `<p style="font-size:14px;color:var(--ink);font-weight:600;margin:0 0 22px;">${esc(pageData.contactInfo)}</p>` : ''}
        <a href="/#dang-ky" class="btn-primary">Liên hệ tư vấn ngay</a>
      </div>
      <div class="story-photo">
        <img src="${esc(storyImg)}" alt="${esc(brandName)}" data-fai-slot="story" />
      </div>
    </div>
  </section>`;

  // 4. TRANG CON CẢM ƠN (/cam-on)
  const thankYouBody = `
  <section class="section" data-fai-block="thankyou">
    <div class="wrap">
      <div class="lead-box" style="max-width:600px;">
        <div style="width:56px;height:56px;border-radius:999px;background:var(--accent-soft);color:var(--accent);display:inline-flex;align-items:center;justify-content:center;font-size:26px;font-weight:800;margin-bottom:14px;">✓</div>
        <h1 style="font-size:30px;margin-bottom:10px;">Cảm ơn bạn đã đăng ký!</h1>
        <p style="color:var(--muted);font-size:15px;margin:0 0 24px;">Thông tin của bạn đã được gửi thành công tới ${esc(brandName)}. Chúng tôi sẽ liên hệ lại qua Zalo hoặc Điện thoại trong vòng 15 phút.</p>
        <div style="display:flex;justify-content:center;gap:12px;flex-wrap:wrap;">
          <a href="/" class="btn-primary">Quay về Trang chủ</a>
          <a href="/${esc(servicePage.path)}" class="btn-secondary">Xem ${esc(servicePage.title)}</a>
        </div>
      </div>
    </div>
  </section>`;

  const defaultNavItems = [
    { href: '/', label: 'Trang chủ' },
    { href: `/${servicePage.path}`, label: servicePage.title },
    { href: '/gioi-thieu', label: 'Về chúng tôi' },
  ];

  const homeHtml = wrapPageHtml({
    title: pageData.siteTitle || brandName,
    rule,
    activePath: '/',
    brandName,
    promoBanner: pageData.promoBanner || '',
    navItems: defaultNavItems,
    bodyHtml: homeBody,
  });

  const subpages = [
    {
      path: servicePage.path,
      title: servicePage.title,
      htmlContent: wrapPageHtml({
        title: `${servicePage.title} — ${brandName}`,
        rule,
        activePath: `/${servicePage.path}`,
        brandName,
        promoBanner: pageData.promoBanner || '',
        navItems: defaultNavItems,
        bodyHtml: serviceBody,
      }),
    },
    {
      path: 'gioi-thieu',
      title: 'Về chúng tôi',
      htmlContent: wrapPageHtml({
        title: `Về chúng tôi — ${brandName}`,
        rule,
        activePath: '/gioi-thieu',
        brandName,
        promoBanner: '',
        navItems: defaultNavItems,
        bodyHtml: aboutBody,
      }),
    },
    {
      path: 'cam-on',
      title: 'Cảm ơn bạn đã đăng ký',
      htmlContent: wrapPageHtml({
        title: `Cảm ơn — ${brandName}`,
        rule,
        activePath: '/cam-on',
        brandName,
        promoBanner: '',
        navItems: defaultNavItems,
        bodyHtml: thankYouBody,
      }),
    },
  ];

  return {
    industry: rule.key,
    industryLabel: rule.label,
    htmlContent: homeHtml,
    subpages,
  };
}
