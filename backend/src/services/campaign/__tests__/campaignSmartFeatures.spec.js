import { jest } from '@jest/globals';

const mockQuery = jest.fn();
const mockGenerateGeminiContent = jest.fn();

jest.unstable_mockModule('../../../config/database.js', () => ({
  default: { query: mockQuery },
}));

jest.unstable_mockModule('../../../utils/geminiClient.util.js', () => ({
  generateGeminiContent: mockGenerateGeminiContent,
}));

const {
  extractPlaceholders,
  pickContentVariation,
  generateAiMessageVariations,
  hasCustomerRepliedSince,
  buildRetryFailedCampaign,
} = await import('../campaignSmartFeatures.service.js');

describe('campaignSmartFeatures.service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('extractPlaceholders captures unique template variables cleanly', () => {
    expect(extractPlaceholders('Chào {{ ten_khach }}, mã của {{ten_khach}} là {{code}}')).toEqual([
      '{{ten_khach}}',
      '{{code}}',
    ]);
  });

  test('pickContentVariation rotates across base and variations deterministically', () => {
    const vars = ['Bản 1', 'Bản 2'];
    expect(pickContentVariation({ baseMessage: 'Gốc', variations: vars, recipientIndex: 0 })).toBe('Gốc');
    expect(pickContentVariation({ baseMessage: 'Gốc', variations: vars, recipientIndex: 1 })).toBe('Bản 1');
    expect(pickContentVariation({ baseMessage: 'Gốc', variations: vars, recipientIndex: 2 })).toBe('Bản 2');
    expect(pickContentVariation({ baseMessage: 'Gốc', variations: vars, recipientIndex: 3 })).toBe('Gốc');
  });

  test('generateAiMessageVariations preserves placeholders and rejects variations that drop them', async () => {
    mockGenerateGeminiContent.mockResolvedValueOnce({
      text: JSON.stringify([
        'Chào {{ten_khach}}, bên em có ưu đãi mới dành riêng cho bạn!',
        'Xin chào bạn, có ưu đãi mới nè!', // missing {{ten_khach}} -> must be filtered out
        'Mến chào {{ten_khach}}, mời bạn xem qua chương trình cuối tuần nhé!',
      ]),
    });

    const list = await generateAiMessageVariations({
      message: 'Xin chào {{ten_khach}}, mời xem ưu đãi!',
      channel: 'zalo',
      count: 3,
    });
    expect(list).toHaveLength(2);
    expect(list.every((item) => item.includes('{{ten_khach}}'))).toBe(true);
  });

  test('hasCustomerRepliedSince returns true when inbound Zalo message exists after run start', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] });
    const replied = await hasCustomerRepliedSince({
      workspaceOwnerId: 10,
      customer: { phone: '0912345678' },
      sinceIso: '2026-12-30T10:00:00Z',
    });
    expect(replied).toBe(true);
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });

  test('buildRetryFailedCampaign creates fallback_email draft only for failed recipients with email', async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ id: 55, id_campaign: 12, campaign_name: 'Chăm sóc T12', campaign_type: 'zalo', flow_json: { nodes: [] } }],
      })
      .mockResolvedValueOnce({
        rows: [
          { id_customer: 1, full_name: 'Lan', phone: '0901112222', email: 'lan@example.com' },
          { id_customer: 2, full_name: 'Hùng', phone: '0903334444', email: '' },
        ],
      })
      .mockResolvedValueOnce({
        rows: [{ id: 99, campaign_name: 'Chăm sóc T12 (Chuyển gửi Email dự phòng)', campaign_type: 'email', status: 'draft', total_customers: 1 }],
      });

    const res = await buildRetryFailedCampaign({
      workspaceOwnerId: 10,
      actorUserId: 10,
      runId: 55,
      mode: 'fallback_email',
    });
    expect(res.recipientCount).toBe(1);
    expect(res.campaign.campaign_type).toBe('email');
  });
});
