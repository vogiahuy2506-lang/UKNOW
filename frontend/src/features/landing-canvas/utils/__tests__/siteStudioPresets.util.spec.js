import { describe, it, expect } from 'vitest';
import {
  SMART_CONVERSION_PRESETS,
  SUBPAGE_PRESETS,
  buildSubpagePresetHtml,
  buildProductsSectionHtml,
  syncGlobalHeaderFooter,
  switchSectionLayoutVariant,
  evaluatePublishReadiness,
} from '../siteStudioPresets.util.js';

describe('siteStudioPresets.util', () => {
  it('cung cấp đủ 4 Smart Conversion Blocks (gồm Lead Magnet) và 5 mẫu trang con', () => {
    expect(SMART_CONVERSION_PRESETS).toHaveLength(4);
    expect(SMART_CONVERSION_PRESETS.map((p) => p.key)).toContain('lead_magnet');
    expect(SUBPAGE_PRESETS).toHaveLength(5);
    const thankYouHtml = buildSubpagePresetHtml('cam-on', 'An Tâm Spa', [{ path: 'bang-gia', title: 'Bảng giá' }]);
    expect(thankYouHtml).toContain('Cảm ơn bạn đã đăng ký');
    expect(thankYouHtml).toContain('href="/bang-gia"');
  });

  it('dựng khối sản phẩm từ kho với đúng tên, giá và chống XSS', () => {
    const html = buildProductsSectionHtml([
      { name: 'Gói Chăm Sóc <script>alert(1)</script>', priceAmount: 1500000, description: 'Liệu trình 60 phút' },
    ]);
    expect(html).toContain('data-fai-block="products"');
    expect(html).toContain('1.500.000đ');
    expect(html).not.toContain('<script>');
  });

  it('đồng bộ Global Header và Footer cho trang con', () => {
    const raw = '<!DOCTYPE html><html><body><section><h1>Nội dung</h1></section></body></html>';
    const synced = syncGlobalHeaderFooter(raw, 'Founder Demo', [
      { path: 'gioi-thieu', title: 'Giới thiệu', isPublished: true },
      { path: 'bang-gia', title: 'Bảng giá', isPublished: true },
    ]);
    expect(synced).toContain('data-fai-global="header"');
    expect(synced).toContain('data-fai-global="footer"');
    expect(synced).toContain('href="/bang-gia"');
  });

  it('đổi kiểu bố cục khối 1 giây và giữ nguyên chữ', () => {
    const html = '<section style="text-align:center;"><h1>Tiêu đề giữ nguyên</h1></section>';
    const flipped = switchSectionLayoutVariant(html, 0);
    expect(flipped).toContain('data-fai-variant="alt"');
    expect(flipped).toContain('text-align:left');
    expect(flipped).toContain('Tiêu đề giữ nguyên');

    const back = switchSectionLayoutVariant(flipped, 0);
    expect(back).not.toContain('data-fai-variant="alt"');
    expect(back).toContain('text-align:center');
  });

  it('chấm điểm Publish Readiness Checklist 5 tiêu chí chính xác', () => {
    const full = evaluatePublishReadiness({
      html: '<section><form></form><a class="cta-btn">Đăng ký</a></section>',
      form: { title: 'Demo', pageEnhancements: { seo: { title: 'Demo', description: 'Mô tả hay' } } },
      subpages: [{ path: 'cam-on', isPublished: true }],
      checkedMobile: true,
    });
    expect(full.passedCount).toBe(5);
    expect(full.score).toBe(100);
  });
});
