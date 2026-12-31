import { jest } from '@jest/globals';

const mockQuery = jest.fn();

jest.unstable_mockModule('../../../config/database.js', () => ({
  default: { query: mockQuery },
}));

const {
  doesTriggerMatchEvent,
  findMatchingTriggersForEvent,
} = await import('../campaignEventTrigger.service.js');

const {
  splitRecipientsForAbTest,
  pickWinningVariant,
} = await import('../campaignAbTest.service.js');

describe('Phase 3: Event Triggers & Simple A/B Test', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('doesTriggerMatchEvent matches form_submitted, tag_added, and customer_inactivity', () => {
    expect(doesTriggerMatchEvent(
      { is_active: true, trigger_type: 'form_submitted', trigger_config: { formId: 7 } },
      { formId: 7 }
    )).toBe(true);
    expect(doesTriggerMatchEvent(
      { is_active: true, trigger_type: 'form_submitted', trigger_config: { formId: 7 } },
      { formId: 9 }
    )).toBe(false);
    expect(doesTriggerMatchEvent(
      { is_active: true, trigger_type: 'tag_added', trigger_config: { tagName: 'Quan tâm' } },
      { tagName: 'quan tâm' }
    )).toBe(true);
    expect(doesTriggerMatchEvent(
      { is_active: true, trigger_type: 'customer_inactivity', trigger_config: { inactiveDays: 14 } },
      { inactiveDays: 20 }
    )).toBe(true);
  });

  test('findMatchingTriggersForEvent skips campaigns inside customer cooldown window', async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [
          { id: 1, campaign_id: 101, trigger_type: 'tag_added', trigger_config: { tagName: 'VIP' }, is_active: true, cooldown_hours: 24 },
          { id: 2, campaign_id: 102, trigger_type: 'tag_added', trigger_config: { tagName: 'VIP' }, is_active: true, cooldown_hours: 24 },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ '?column?': 1 }] }) // campaign 101 already sent recently -> skip
      .mockResolvedValueOnce({ rows: [] }); // campaign 102 eligible -> fire

    const matched = await findMatchingTriggersForEvent({
      workspaceOwnerId: 5,
      triggerType: 'tag_added',
      eventPayload: { tagName: 'VIP' },
      customerId: 42,
    });
    expect(matched.map((r) => r.campaign_id)).toEqual([102]);
  });

  test('splitRecipientsForAbTest splits 100 recipients into 20% A, 20% B, 60% holdout', () => {
    const recipients = Array.from({ length: 100 }, (_, i) => ({ id: i + 1 }));
    const { variantA, variantB, holdout } = splitRecipientsForAbTest(recipients, 20);
    expect(variantA).toHaveLength(20);
    expect(variantB).toHaveLength(20);
    expect(holdout).toHaveLength(60);
  });

  test('pickWinningVariant selects B when B has higher reply rate, A on tie', () => {
    expect(pickWinningVariant({
      statsA: { sent: 20, replied: 2 },
      statsB: { sent: 20, replied: 6 },
      metric: 'reply_rate',
    })).toBe('B');
    expect(pickWinningVariant({
      statsA: { sent: 20, opened: 10 },
      statsB: { sent: 20, opened: 10 },
      metric: 'open_rate',
    })).toBe('A');
  });
});
