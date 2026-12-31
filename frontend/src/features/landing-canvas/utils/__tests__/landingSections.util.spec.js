import { describe, it, expect } from 'vitest';
import {
  parseHtmlSections,
  moveHtmlSection,
  toggleHtmlSectionVisibility,
  deleteHtmlSection,
  appendPresetSection,
  applyInstantTheme,
  detectAppliedTheme,
  SECTION_PRESETS,
  INSTANT_THEMES,
} from '../landingSections.util.js';

const SAMPLE_HTML = `<!doctype html>
<html>
<head><title>Demo</title></head>
<body>
  <section data-fai-block="hero"><h1>Chào mừng</h1></section>
  <section><h2>Lợi ích tuyệt vời</h2><p>Chi tiết</p></section>
  <section><h2>Bảng giá</h2></section>
  <footer>Bản quyền</footer>
</body>
</html>`;

describe('landingSections.util', () => {
  it('tách đúng danh sách section và suy luận nhãn tiếng Việt', () => {
    const sections = parseHtmlSections(SAMPLE_HTML);
    expect(sections).toHaveLength(3);
    expect(sections[0].label).toBe('Đầu trang (Hero)');
    expect(sections[1].label).toBe('Lợi ích tuyệt vời');
    expect(sections[2].label).toBe('Bảng giá');
    expect(sections.every((s) => s.hidden === false)).toBe(true);
  });

  it('di chuyển section lên và xuống chính xác', () => {
    const movedUp = moveHtmlSection(SAMPLE_HTML, 2, 'up');
    const afterUp = parseHtmlSections(movedUp);
    expect(afterUp.map((s) => s.label)).toEqual(['Đầu trang (Hero)', 'Bảng giá', 'Lợi ích tuyệt vời']);

    const movedDown = moveHtmlSection(movedUp, 0, 'down');
    const afterDown = parseHtmlSections(movedDown);
    expect(afterDown.map((s) => s.label)).toEqual(['Bảng giá', 'Đầu trang (Hero)', 'Lợi ích tuyệt vời']);
  });

  it('ẩn và hiện lại section mà không mất nội dung', () => {
    const hiddenHtml = toggleHtmlSectionVisibility(SAMPLE_HTML, 1);
    const parsedHidden = parseHtmlSections(hiddenHtml);
    expect(parsedHidden[1].hidden).toBe(true);
    expect(parsedHidden[1].html).toContain('display:none !important;');

    const shownHtml = toggleHtmlSectionVisibility(hiddenHtml, 1);
    const parsedShown = parseHtmlSections(shownHtml);
    expect(parsedShown[1].hidden).toBe(false);
    expect(parsedShown[1].html).toContain('Lợi ích tuyệt vời');
  });

  it('xoá đúng section được chọn', () => {
    const deleted = deleteHtmlSection(SAMPLE_HTML, 1);
    const remaining = parseHtmlSections(deleted);
    expect(remaining).toHaveLength(2);
    expect(remaining.map((s) => s.label)).toEqual(['Đầu trang (Hero)', 'Bảng giá']);
  });

  it('chèn thêm khối mẫu sẵn trước footer', () => {
    expect(SECTION_PRESETS).toHaveLength(6);
    const next = appendPresetSection(SAMPLE_HTML, 'faq');
    const sections = parseHtmlSections(next);
    expect(sections).toHaveLength(4);
    expect(sections[3].label).toBe('Câu hỏi thường gặp');
    expect(next.indexOf('data-fai-block="faq"')).toBeLessThan(next.indexOf('<footer'));
  });

  it('đổi bảng màu tức thì trong 1 giây và gỡ bỏ sạch khi reset', () => {
    expect(INSTANT_THEMES).toHaveLength(4);
    const themed = applyInstantTheme(SAMPLE_HTML, 'editorial');
    expect(detectAppliedTheme(themed)).toBe('editorial');
    expect(themed).toContain('founderai-theme-override');
    expect(themed).toContain('#FBF8F3');

    const switched = applyInstantTheme(themed, 'executive');
    expect(detectAppliedTheme(switched)).toBe('executive');
    expect((switched.match(/founderai-theme-override/g) || []).length).toBe(1);

    const reset = applyInstantTheme(switched, 'reset');
    expect(detectAppliedTheme(reset)).toBeNull();
    expect(reset).not.toContain('founderai-theme-override');
  });
});
