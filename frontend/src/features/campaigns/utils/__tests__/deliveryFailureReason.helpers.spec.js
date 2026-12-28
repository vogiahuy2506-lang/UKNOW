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

  it('chuyển lỗi Gmail 534-5.7.9 / Invalid login sang tiếng Việt hướng dẫn kết nối lại', () => {
    const out = formatDeliveryFailureReason(
      'Invalid login: 534-5.7.9 Please log in with your web browser and then try again.'
    );
    expect(out.translated).toBe(true);
    expect(out.label).toContain('Gmail');
    expect(out.hint).toContain('Quản lý kênh gửi');
    expect(out.action).toEqual({ label: 'Kết nối lại Email', to: '/app/settings/channels#email' });
  });

  it('chuyển lỗi Telegram / WhatsApp / SMTP connection sang tiếng Việt kèm nút hành động', () => {
    const tg = formatDeliveryFailureReason('AUTH_KEY_UNREGISTERED');
    expect(tg.translated).toBe(true);
    expect(tg.label).toContain('Telegram');
    expect(tg.action?.to).toBe('/app/settings/channels#telegram');

    const wa = formatDeliveryFailureReason('whatsapp_not_connected');
    expect(wa.translated).toBe(true);
    expect(wa.label).toContain('WhatsApp');
    expect(wa.action?.to).toBe('/app/settings/channels#whatsapp');

    const smtp = formatDeliveryFailureReason('connect ECONNREFUSED 127.0.0.1:587');
    expect(smtp.translated).toBe(true);
    expect(smtp.label).toContain('SMTP');
    expect(smtp.action?.to).toBe('/app/settings/channels#email');
  });
});
