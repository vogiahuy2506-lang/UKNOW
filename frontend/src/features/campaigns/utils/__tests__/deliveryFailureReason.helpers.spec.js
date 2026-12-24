import { describe, expect, it } from 'vitest';
import { formatDeliveryFailureReason } from '../deliveryFailureReason.helpers';

describe('formatDeliveryFailureReason', () => {
  it('chuyển lỗi uncertain state sang tiếng Việt rõ ràng', () => {
    const out = formatDeliveryFailureReason(
      "Prior send operation with reservation key 'cmp:123' is in uncertain state and requires reconciliation"
    );
    expect(out.translated).toBe(true);
    expect(out.label).toContain('Chưa rõ tin đã tới Zalo');
    expect(out.hint).toContain('đối soát');
  });

  it('chuyển lỗi Tham số không hợp lệ sang tiếng Việt dễ hiểu', () => {
    const out = formatDeliveryFailureReason('Tham số không hợp lệ');
    expect(out.translated).toBe(true);
    expect(out.label).toContain('chưa dùng Zalo');
  });

  it('giữ nguyên thông báo đã có ngày tự mở lại từ backend', () => {
    const msg = 'Tạm chặn (khách chặn tin người lạ), tự mở lại ngày 31/12/2026.';
    const out = formatDeliveryFailureReason(msg);
    expect(out.label).toBe(msg);
  });

  it('trả fallback khi rỗng', () => {
    const out = formatDeliveryFailureReason('', 'Không rõ lý do');
    expect(out.label).toBe('Không rõ lý do');
    expect(out.translated).toBe(false);
  });
});
