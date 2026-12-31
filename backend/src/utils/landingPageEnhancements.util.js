/**
 * Utility quản lý và nhúng an toàn các cấu hình mở rộng của Landing Page
 * (SEO / OG Card, Pixel ID không cần code, Thanh liên hệ nổi di động, CRO Audit).
 * Lưu gọn trong `landing_pages.custom_config` (JSONB) — không cần sửa schema DB.
 */

function escapeHtmlAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function sanitizeImageUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s) || s.startsWith('/lp-assets/') || s.startsWith('/uploads/')) {
    return s.slice(0, 500);
  }
  return '';
}

function sanitizeZaloUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^https:\/\/(zalo\.me|oa\.zalo\.me)\/[a-zA-Z0-9._/?=&-]+$/i.test(s)) {
    return s.slice(0, 300);
  }
  const digits = s.replace(/\D+/g, '');
  if (digits.length >= 8 && digits.length <= 15) {
    return `https://zalo.me/${digits}`;
  }
  return '';
}

/**
 * Chuẩn hoá và lọc XSS cho toàn bộ khối `pageEnhancements`.
 */
export function sanitizePageEnhancements(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawSeo = src.seo && typeof src.seo === 'object' ? src.seo : {};
  const rawPixels = src.pixels && typeof src.pixels === 'object' ? src.pixels : {};
  const rawCta = src.floatingCta && typeof src.floatingCta === 'object' ? src.floatingCta : {};
  const rawPromo = src.promoBar && typeof src.promoBar === 'object' ? src.promoBar : {};
  const rawSocial = src.socialProof && typeof src.socialProof === 'object' ? src.socialProof : {};

  const fbId = String(rawPixels.facebookPixelId || '').replace(/\D+/g, '').slice(0, 20);
  const ttId = String(rawPixels.tiktokPixelId || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 32);
  const gaRaw = String(rawPixels.gaMeasurementId || '').trim().toUpperCase();
  const gaId = /^G-[A-Z0-9]{4,16}$/.test(gaRaw) ? gaRaw : '';

  const hotlineDigits = String(rawCta.hotline || '').replace(/[^0-9+]/g, '').slice(0, 16);
  const followId = Number.parseInt(src.autoFollowupCampaignId, 10);

  return {
    seo: {
      title: String(rawSeo.title || '').trim().slice(0, 120),
      description: String(rawSeo.description || '').trim().slice(0, 240),
      ogImage: sanitizeImageUrl(rawSeo.ogImage),
    },
    pixels: {
      facebookPixelId: fbId.length >= 8 ? fbId : '',
      tiktokPixelId: ttId.length >= 6 ? ttId : '',
      gaMeasurementId: gaId,
    },
    floatingCta: {
      enabled: Boolean(rawCta.enabled),
      hotline: hotlineDigits,
      zaloUrl: sanitizeZaloUrl(rawCta.zaloUrl),
      label: String(rawCta.label || 'Tư vấn ngay').trim().slice(0, 40) || 'Tư vấn ngay',
      position: rawCta.position === 'left' ? 'left' : 'right',
    },
    promoBar: {
      enabled: Boolean(rawPromo.enabled),
      text: String(rawPromo.text || 'Ưu đãi đặc biệt dành riêng cho khách đăng ký hôm nay!').trim().slice(0, 140),
      endDateIso: String(rawPromo.endDateIso || '').trim().slice(0, 40),
    },
    socialProof: {
      enabled: Boolean(rawSocial.enabled),
      text: String(rawSocial.text || 'Chị Minh Anh vừa đăng ký nhận tư vấn cách đây 3 phút').trim().slice(0, 120),
    },
    autoFollowupCampaignId: Number.isInteger(followId) && followId > 0 ? followId : null,
  };
}

/**
 * Trích xuất `pageEnhancements` đã chuẩn hoá từ `landing_pages.custom_config`.
 */
export function extractPageEnhancements(customConfig) {
  const cfg = customConfig && typeof customConfig === 'object' ? customConfig : {};
  return sanitizePageEnhancements(cfg.pageEnhancements || {});
}

/**
 * Nhúng SEO/OG tags, Pixel scripts và Thanh liên hệ nổi vào HTML công khai.
 * Không làm hỏng HTML gốc nếu chưa bật tính năng nào.
 */
export function injectPageEnhancementsIntoHtml(html, customConfig) {
  let out = String(html || '');
  if (!out) return out;
  const enh = extractPageEnhancements(customConfig);

  const headParts = [];
  if (enh.seo.title) {
    const safeTitle = escapeHtmlAttr(enh.seo.title);
    headParts.push(`<meta property="og:title" content="${safeTitle}" />`);
  }
  if (enh.seo.description) {
    const safeDesc = escapeHtmlAttr(enh.seo.description);
    headParts.push(`<meta name="description" content="${safeDesc}" />`);
    headParts.push(`<meta property="og:description" content="${safeDesc}" />`);
  }
  if (enh.seo.ogImage) {
    const safeImg = escapeHtmlAttr(enh.seo.ogImage);
    headParts.push(`<meta property="og:image" content="${safeImg}" />`);
  }

  if (enh.pixels.facebookPixelId) {
    const id = enh.pixels.facebookPixelId;
    headParts.push(
      `<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${id}');fbq('track','PageView');</script>`
    );
  }
  if (enh.pixels.tiktokPixelId) {
    const id = enh.pixels.tiktokPixelId;
    headParts.push(
      `<script>!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=['page','track','identify','instances','debug','on','off','once','ready','alias','group','enableCookie','disableCookie'];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.load=function(e){var i='https://analytics.tiktok.com/i18n/pixel/events.js';ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=i;var o=d.createElement('script');o.type='text/javascript';o.async=!0;o.src=i+'?sdkid='+e+'&lib='+t;var a=d.getElementsByTagName('script')[0];a.parentNode.insertBefore(o,a)};ttq.load('${id}');ttq.page();}(window,document,'ttq');</script>`
    );
  }
  if (enh.pixels.gaMeasurementId) {
    const id = enh.pixels.gaMeasurementId;
    headParts.push(
      `<script async src="https://www.googletagmanager.com/gtag/js?id=${id}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${id}');</script>`
    );
  }

  if (headParts.length > 0) {
    const snippet = `\n<!-- FounderAI Enhancements -->\n${headParts.join('\n')}\n`;
    if (/<\/head>/i.test(out)) {
      out = out.replace(/<\/head>/i, `${snippet}</head>`);
    } else {
      out = `${snippet}${out}`;
    }
  }

  if (enh.floatingCta.enabled && (enh.floatingCta.hotline || enh.floatingCta.zaloUrl)) {
    const side = enh.floatingCta.position === 'left' ? 'left:16px;' : 'right:16px;';
    const buttons = [];
    if (enh.floatingCta.zaloUrl) {
      buttons.push(
        `<a href="${escapeHtmlAttr(enh.floatingCta.zaloUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:6px;padding:10px 16px;border-radius:9999px;background:#0068FF;color:#fff;font-family:system-ui,sans-serif;font-size:13px;font-weight:600;text-decoration:none;box-shadow:0 8px 20px rgba(0,104,255,0.28);">Nhắn Zalo</a>`
      );
    }
    if (enh.floatingCta.hotline) {
      buttons.push(
        `<a href="tel:${escapeHtmlAttr(enh.floatingCta.hotline)}" style="display:inline-flex;align-items:center;gap:6px;padding:10px 16px;border-radius:9999px;background:#E85A1B;color:#fff;font-family:system-ui,sans-serif;font-size:13px;font-weight:600;text-decoration:none;box-shadow:0 8px 20px rgba(232,90,27,0.32);">Gọi ${escapeHtmlAttr(enh.floatingCta.hotline)}</a>`
      );
    }
    const ctaHtml = `\n<!-- FounderAI Floating CTA -->\n<div id="founderai-floating-cta" style="position:fixed;bottom:20px;${side}z-index:9990;display:flex;flex-direction:column;gap:8px;align-items:${enh.floatingCta.position === 'left' ? 'flex-start' : 'flex-end'};">${buttons.join('')}</div>\n`;
    if (/<\/body>/i.test(out)) {
      out = out.replace(/<\/body>/i, `${ctaHtml}</body>`);
    } else {
      out = `${out}${ctaHtml}`;
    }
  }

  if (enh.promoBar?.enabled && enh.promoBar.text) {
    const safePromo = escapeHtmlAttr(enh.promoBar.text);
    const promoHtml = `\n<!-- FounderAI Promo Bar -->\n<div id="founderai-promo-bar" style="position:sticky;top:0;z-index:9980;background:#E85A1B;color:#fff;text-align:center;padding:8px 16px;font-family:system-ui,sans-serif;font-size:13px;font-weight:600;letter-spacing:0.01em;">${safePromo}</div>\n`;
    if (/<body[^>]*>/i.test(out)) {
      out = out.replace(/(<body[^>]*>)/i, `$1${promoHtml}`);
    } else {
      out = `${promoHtml}${out}`;
    }
  }

  if (enh.socialProof?.enabled && enh.socialProof.text) {
    const safeSocial = escapeHtmlAttr(enh.socialProof.text);
    const socialHtml = `\n<!-- FounderAI Social Proof -->\n<div id="founderai-social-proof" style="position:fixed;bottom:20px;left:16px;z-index:9985;max-width:290px;background:#fff;border:1px solid #ECE6DC;border-radius:16px;padding:10px 14px;box-shadow:0 12px 28px rgba(44,40,37,0.14);font-family:system-ui,sans-serif;font-size:12px;color:#2C2825;display:flex;align-items:center;gap:8px;"><span style="width:8px;height:8px;border-radius:9999px;background:#10B981;flex-shrink:0;"></span><span>${safeSocial}</span></div>\n`;
    if (/<\/body>/i.test(out)) {
      out = out.replace(/<\/body>/i, `${socialHtml}</body>`);
    } else {
      out = `${out}${socialHtml}`;
    }
  }

  return out;
}

/**
 * Chấm điểm tối ưu chuyển đổi (CRO Audit) cho Landing Page dựa trên cấu trúc HTML + số liệu thực tế.
 */
export function auditLandingPageCro({ title = '', htmlContent = '', customConfig = {}, stats = {} }) {
  const html = String(htmlContent || '');
  const enh = extractPageEnhancements(customConfig);
  const views = Number(stats.viewCount) || 0;
  const clicks = Number(stats.clickCount) || 0;
  const submits = Number(stats.submitCount) || 0;
  const conversionRatePct = views > 0 ? Number(((submits / views) * 100).toFixed(1)) : null;

  let score = 45;
  const strengths = [];
  const improvements = [];

  // 1. Tiêu đề chính rõ ràng (H1)
  if (/<h1[\s>]/i.test(html)) {
    score += 10;
    strengths.push('Có tiêu đề chính (H1) rõ ràng giúp khách nắm ngay thông điệp khi vào trang.');
  } else {
    improvements.push('Thiếu tiêu đề chính nổi bật ngay đầu trang — nên thêm câu lợi ích rõ ràng nhất trong 3 giây đầu.');
  }

  // 2. Có Form thu khách hoặc nút kêu gọi hành động
  if (/<form[\s>]/i.test(html) || /data-founderai-form/i.test(html)) {
    score += 15;
    strengths.push('Đã gắn biểu mẫu thu thông tin khách hàng ngay trên trang.');
  } else {
    improvements.push('Chưa thấy biểu mẫu đăng ký/nhận tư vấn — nên chèn form ngắn gọn (Tên + SĐT) để không bỏ lỡ khách.');
  }

  // 3. Hình ảnh minh họa
  const imgCount = (html.match(/<img[\s>]/gi) || []).length;
  if (imgCount >= 2) {
    score += 10;
    strengths.push(`Trang có ${imgCount} hình ảnh trực quan giúp tăng độ tin cậy.`);
  } else {
    improvements.push('Trang đang ít hình ảnh thực tế — nên thêm ảnh sản phẩm/dịch vụ hoặc ảnh khách hàng thật.');
  }

  // 4. Bằng chứng xã hội (đánh giá / câu hỏi thường gặp / cam kết)
  if (/đánh giá|khách hàng nói|cảm nhận|cam kết|bảo hành|faq|câu hỏi/i.test(html)) {
    score += 10;
    strengths.push('Có phần đánh giá khách hàng / cam kết tạo niềm tin trước khi đăng ký.');
  } else {
    improvements.push('Nên thêm mục Đánh giá khách hàng hoặc Cam kết hoàn tiền/bảo hành để khách yên tâm để lại thông tin.');
  }

  // 5. Chia sẻ mạng xã hội & nút liên hệ nổi
  if (enh.seo.ogImage && enh.seo.description) {
    score += 5;
    strengths.push('Đã cài ảnh bìa và mô tả đẹp khi gửi link qua Zalo/Facebook.');
  } else {
    improvements.push('Chưa cài Ảnh bìa & Mô tả chia sẻ Zalo/Facebook — gửi link ra ngoài dễ bị thiếu ảnh xem trước.');
  }

  if (enh.floatingCta.enabled && (enh.floatingCta.hotline || enh.floatingCta.zaloUrl)) {
    score += 5;
    strengths.push('Đã bật nút liên hệ nổi (Gọi điện / Nhắn Zalo) thuận tiện cho khách xem trên điện thoại.');
  } else {
    improvements.push('Nên bật Thanh liên hệ nổi (Gọi ngay / Nhắn Zalo) để khách di động có thể nhắn tin ngay lập tức.');
  }

  const finalScore = Math.min(100, Math.max(20, score));
  const topFixes = improvements.slice(0, 3);
  const suggestedPrompt = topFixes.length > 0
    ? `Hãy tối ưu lại trang "${title || 'Landing Page'}" để tăng tỷ lệ khách đăng ký, tập trung sửa 3 điểm sau:\n- ${topFixes.join('\n- ')}`
    : `Trang "${title || 'Landing Page'}" đang khá tốt, hãy tinh chỉnh lại câu tiêu đề đầu trang và nút kêu gọi hành động cho hấp dẫn hơn nữa.`;

  return {
    score: finalScore,
    stats: { viewCount: views, clickCount: clicks, submitCount: submits, conversionRatePct },
    strengths: strengths.slice(0, 3),
    improvements: topFixes,
    suggestedPrompt,
  };
}

export default {
  sanitizePageEnhancements,
  extractPageEnhancements,
  injectPageEnhancementsIntoHtml,
  auditLandingPageCro,
};
