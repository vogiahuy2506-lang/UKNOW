import { describe, expect, it, jest } from '@jest/globals';

const mockQuery = jest.fn();
jest.unstable_mockModule('../../../config/database.js', () => ({
  default: { query: mockQuery },
}));

const { default: repo } = await import('../zaloCampaignRecipient.repository.js');

describe('ZaloCampaignRecipientRepository TTL auto-unblock & stranger_blocked', () => {
  it('tự mở lại sau 7 ngày đối với stranger_blocked', async () => {
    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
    mockQuery.mockResolvedValueOnce({ rows: [{ reason: 'stranger_blocked', updated_at: eightDaysAgo }] });

    const info = await repo.getPhoneUnreachableInfo(1, '0901234567');
    expect(info.unreachable).toBe(false);
    expect(info.ttlDays).toBe(7);
    expect(info.unblockAt).toBeInstanceOf(Date);
  });

  it('còn trong 7 ngày thì trả unreachable=true kèm unblockAt cho stranger_blocked', async () => {
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    mockQuery.mockResolvedValueOnce({ rows: [{ reason: 'stranger_blocked', updated_at: twoDaysAgo }] });

    const info = await repo.getPhoneUnreachableInfo(1, '0901234567');
    expect(info.unreachable).toBe(true);
    expect(info.ttlDays).toBe(7);
    expect(info.unblockAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('luồng gửi lời mời kết bạn loại trừ stranger_blocked nên vẫn gửi được', async () => {
    const oneDayAgo = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString();
    mockQuery.mockResolvedValueOnce({ rows: [{ reason: 'stranger_blocked', updated_at: oneDayAgo }] });

    const isBlocked = await repo.isPhoneUnreachable(1, '0901234567', {
      excludedReasons: ['stranger_blocked', 'sender_blocked'],
    });
    expect(isBlocked).toBe(false);
  });

  it('tự mở lại sau 30 ngày đối với not_found', async () => {
    const thirtyOneDaysAgo = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString();
    mockQuery.mockResolvedValueOnce({ rows: [{ reason: 'not_found', updated_at: thirtyOneDaysAgo }] });

    const info = await repo.getPhoneUnreachableInfo(1, '0909999999');
    expect(info.unreachable).toBe(false);
    expect(info.ttlDays).toBe(30);
  });
});
