import { jest } from '@jest/globals';

const mockQuery = jest.fn();

jest.unstable_mockModule('../../../config/database.js', () => ({
  default: { query: mockQuery },
}));

const { getCustomer360Timeline } = await import('../customerTimeline.service.js');

describe('customerTimeline.service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('aggregates tags, campaigns, forms, and inbox alerts sorted newest first', async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ id: 15, full_name: 'Nguyễn Lan', email: 'lan@example.com', phone: '0909111222', customer_source: 'form', notes: 'VIP', created_at: '2026-12-01T00:00:00Z' }],
      })
      .mockResolvedValueOnce({ rows: [{ id: 1, name: 'VIP', color: '#E85A1B' }] })
      .mockResolvedValueOnce({
        rows: [{ id: 10, status: 'sent', campaign_id: 3, campaign_name: 'Ưu đãi T12', campaign_type: 'zalo', created_at: '2026-12-29T10:00:00Z' }],
      })
      .mockResolvedValueOnce({
        rows: [{ id: 20, form_id: 5, form_title: 'Đăng ký tư vấn', created_at: '2026-12-28T09:00:00Z' }],
      })
      .mockResolvedValueOnce({
        rows: [{ id: 30, channel: 'webchat', summary: 'Hỏi giá liệu trình', handled_at: null, created_at: '2026-12-30T08:00:00Z' }],
      });

    const data = await getCustomer360Timeline({ workspaceOwnerId: 1, customerId: 15 });
    expect(data.customer.fullName).toBe('Nguyễn Lan');
    expect(data.tags).toHaveLength(1);
    expect(data.events.map((e) => e.kind)).toEqual(['inbox', 'campaign', 'form']);
  });
});
