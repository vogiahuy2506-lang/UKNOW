import { jest } from '@jest/globals';

const mockQuery = jest.fn();
const mockSendQuickTestMessage = jest.fn();

jest.unstable_mockModule('../../../config/database.js', () => ({
  default: { query: mockQuery },
}));

jest.unstable_mockModule('../../campaign/campaignQuickSend.service.js', () => ({
  default: { sendQuickTestMessage: mockSendQuickTestMessage },
}));

const { executeCopilotTool } = await import('../aiCopilotTools.service.js');

describe('aiCopilotTools Phase 1 upgrades', () => {
  const ctx = { ownerUserId: 10, actorUserId: 10, isEmployee: false, permissions: {} };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('send_test_message replaces sample placeholders and returns test_message_sent card', async () => {
    mockSendQuickTestMessage.mockResolvedValueOnce({ ok: true });
    const out = await executeCopilotTool(
      'send_test_message',
      { channel: 'zalo', recipient: '0912345678', message: 'Chào {{ten_khach}}, mời bạn nhận ưu đãi!' },
      ctx
    );
    expect(out.result.sent).toBe(true);
    expect(out.actionCard.kind).toBe('test_message_sent');
    expect(out.actionCard.preview).toContain('Nguyễn Minh Anh');
    expect(mockSendQuickTestMessage).toHaveBeenCalledTimes(1);
  });

  test('get_daily_business_briefing returns consolidated metrics & daily_briefing_card', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ total: 120, today_count: 5, week_count: 22 }] })
      .mockResolvedValueOnce({ rows: [{ unhandled: 3 }] })
      .mockResolvedValueOnce({ rows: [{ active_count: 2, total_count: 6 }] })
      .mockResolvedValueOnce({ rows: [{ published_count: 4, total_count: 5 }] });

    const out = await executeCopilotTool('get_daily_business_briefing', {}, ctx);
    expect(out.result.newCustomersToday).toBe(5);
    expect(out.result.unhandledContacts).toBe(3);
    expect(out.actionCard.kind).toBe('daily_briefing_card');
  });

  test('add_or_tag_customer updates existing customer and attaches real tag without duplicating', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ id: 88, full_name: 'Chị Lan', phone: '0909111222', email: null, notes: 'Khách cũ' }] })
      .mockResolvedValueOnce({ rows: [] }) // update notes
      .mockResolvedValueOnce({ rows: [{ id: 7, name: 'VIP' }] }) // find tag
      .mockResolvedValueOnce({ rows: [] }); // insert assignment

    const out = await executeCopilotTool(
      'add_or_tag_customer',
      { fullName: 'Chị Lan', phone: '0909111222', notes: 'Quan tâm gói mới', tagName: 'VIP' },
      ctx
    );
    expect(out.result.updatedExisting).toBe(true);
    expect(out.result.tagName).toBe('VIP');
    expect(out.actionCard.kind).toBe('customer_saved');
  });

  test('audit_or_duplicate_landing_page returns landing_cro_audit card with score and suggestions', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 42, slug: 'khoa-hoc-ai', title: 'Khóa học AI', html_content: '<h1>Học AI</h1><form></form>', custom_config: {} }],
    });

    const out = await executeCopilotTool('audit_or_duplicate_landing_page', { action: 'audit', landingPageId: 42 }, ctx);
    expect(out.actionCard.kind).toBe('landing_cro_audit');
    expect(out.actionCard.score).toBeGreaterThanOrEqual(60);
    expect(out.actionCard.editLink).toBe('/landing/42');
  });
});
