import { describe, expect, it } from 'vitest';
import { evaluateZaloMessageSafety } from '../zaloSafetyScore';

describe('evaluateZaloMessageSafety', () => {
  it('trả về empty khi chưa có nội dung', () => {
    const res = evaluateZaloMessageSafety('   ');
    expect(res.level).toBe('empty');
    expect(res.score).toBe(0);
  });

  it('chấm điểm an toàn cao (>= 80) khi có {{name}} và giọng tự nhiên', () => {
    const res = evaluateZaloMessageSafety(
      'Chào {{name}}, bên em vừa về mẫu mới rất hợp gu anh/chị. Nhắn em nếu cần xem ảnh thực tế nhé ạ!'
    );
    expect(res.level).toBe('safe');
    expect(res.score).toBeGreaterThanOrEqual(80);
    expect(res.hasNameToken).toBe(true);
  });

  it('cảnh báo rủi ro khi thiếu {{name}}, nhiều link, viết HOA và từ nhạy cảm', () => {
    const res = evaluateZaloMessageSafety(
      'GIẢM GIÁ 90% MIỄN PHÍ 100% NHẤN NGAY https://a.com https://b.com https://c.com'
    );
    expect(res.level).toBe('risk');
    expect(res.score).toBeLessThan(55);
    expect(res.hasNameToken).toBe(false);
    expect(res.tips.length).toBeGreaterThan(0);
  });
});
