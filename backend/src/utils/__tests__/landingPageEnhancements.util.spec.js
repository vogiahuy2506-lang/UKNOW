import {
  sanitizePageEnhancements,
  injectPageEnhancementsIntoHtml,
  auditLandingPageCro,
} from '../landingPageEnhancements.util.js';

describe('landingPageEnhancements.util', () => {
  test('sanitizePageEnhancements strips XSS from pixels and normalizes Zalo phone', () => {
    const clean = sanitizePageEnhancements({
      seo: {
        title: 'Ưu đãi tháng 12',
        description: 'Giảm 20% dịch vụ chăm sóc',
        ogImage: 'javascript:alert(1)',
      },
      pixels: {
        facebookPixelId: "1234567890';alert(1);//",
        tiktokPixelId: 'TTPIXEL99<script>',
        gaMeasurementId: 'G-ABCD1234',
      },
      floatingCta: {
        enabled: true,
        hotline: '0909 123 456',
        zaloUrl: '0909123456',
      },
    });

    expect(clean.seo.ogImage).toBe('');
    expect(clean.pixels.facebookPixelId).toBe('12345678901');
    expect(clean.pixels.tiktokPixelId).toBe('TTPIXEL99script');
    expect(clean.pixels.gaMeasurementId).toBe('G-ABCD1234');
    expect(clean.floatingCta.zaloUrl).toBe('https://zalo.me/0909123456');
    expect(clean.floatingCta.hotline).toBe('0909123456');
  });

  test('injectPageEnhancementsIntoHtml injects OG tags, pixels, and floating CTA cleanly', () => {
    const baseHtml = '<!doctype html><html><head><title>Demo</title></head><body><h1>Xin chào</h1></body></html>';
    const rendered = injectPageEnhancementsIntoHtml(baseHtml, {
      pageEnhancements: {
        seo: {
          title: 'Khóa học bán hàng',
          description: 'Học thực chiến trong 7 ngày',
          ogImage: 'https://founderai.biz/cover.png',
        },
        pixels: {
          facebookPixelId: '123456789012',
          gaMeasurementId: 'G-TEST9999',
        },
        floatingCta: {
          enabled: true,
          hotline: '0912345678',
          zaloUrl: 'https://zalo.me/0912345678',
        },
      },
    });

    expect(rendered).toContain('<meta property="og:title" content="Khóa học bán hàng" />');
    expect(rendered).toContain('<meta property="og:image" content="https://founderai.biz/cover.png" />');
    expect(rendered).toContain("fbq('init','123456789012')");
    expect(rendered).toContain("gtag('config','G-TEST9999')");
    expect(rendered).toContain('id="founderai-floating-cta"');
    expect(rendered).toContain('href="tel:0912345678"');
  });

  test('injectPageEnhancementsIntoHtml injects promoBar and socialProof safely', () => {
    const baseHtml = '<!doctype html><html><head></head><body><h1>Demo</h1></body></html>';
    const rendered = injectPageEnhancementsIntoHtml(baseHtml, {
      pageEnhancements: {
        promoBar: { enabled: true, text: 'Giảm 20% hôm nay <script>' },
        socialProof: { enabled: true, text: 'Chị Lan vừa đăng ký 2 phút trước' },
      },
    });
    expect(rendered).toContain('id="founderai-promo-bar"');
    expect(rendered).toContain('&lt;script&gt;');
    expect(rendered).toContain('id="founderai-social-proof"');
    expect(rendered).toContain('Chị Lan vừa đăng ký 2 phút trước');
  });

  test('auditLandingPageCro returns score, conversion rate, strengths and concrete improvements', () => {
    const res = auditLandingPageCro({
      title: 'Trang bán khóa học',
      htmlContent: '<html><body><h1>Làm chủ kinh doanh</h1><form><input name="phone"/></form><img src="a.jpg"/><img src="b.jpg"/><p>Đánh giá khách hàng 5 sao</p></body></html>',
      stats: { viewCount: 200, clickCount: 40, submitCount: 12 },
    });

    expect(res.score).toBeGreaterThanOrEqual(80);
    expect(res.stats.conversionRatePct).toBe(6);
    expect(res.strengths.length).toBeGreaterThan(0);
    expect(res.improvements.length).toBeGreaterThan(0);
    expect(res.suggestedPrompt).toContain('Trang bán khóa học');
  });
});
