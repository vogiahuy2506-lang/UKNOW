import { describe, expect, it } from '@jest/globals';
import ZaloRateLimiter, { ZALO_ACCOUNT_MUTEX_TIMEOUT_MS } from '../zaloRateLimiter.js';

describe('ZaloRateLimiter mutex auto-unlock & configurable cooldown', () => {
  it('mặc định timeout mutex là 5 phút', () => {
    expect(ZALO_ACCOUNT_MUTEX_TIMEOUT_MS).toBe(5 * 60 * 1000);
    const limiter = new ZaloRateLimiter();
    expect(limiter.ZALO_ACCOUNT_MUTEX_TIMEOUT_MS).toBe(5 * 60 * 1000);
  });

  it('tự mở khoá khi task bị treo quá timeoutMs', async () => {
    const limiter = new ZaloRateLimiter({ ZALO_ACCOUNT_MUTEX_TIMEOUT_MS: 40 });
    await expect(
      limiter.runWithZaloAccountMutex('acc-1', () => new Promise(() => {}))
    ).rejects.toMatchObject({
      code: 'ZALO_ACCOUNT_MUTEX_TIMEOUT',
      status: 504,
    });

    // Sau khi tự mở khoá, tác vụ tiếp theo chạy bình thường
    const res = await limiter.runWithZaloAccountMutex('acc-1', async () => 'ok');
    expect(res).toBe('ok');
  });

  it('cho phép cài đặt thời gian tạm nghỉ theo phút và reset về mặc định', () => {
    const limiter = new ZaloRateLimiter();
    expect(limiter.setPhoneLookupCooldownMinutes(15)).toBe(15);
    const before = Date.now();
    const until = limiter.scheduleZaloPersonalPhoneLookupCooldown('acc-2');
    const diffMin = (until - before) / 60000;
    expect(diffMin).toBeGreaterThanOrEqual(14.9);
    expect(diffMin).toBeLessThanOrEqual(15.2);

    expect(limiter.setPhoneLookupCooldownMinutes(null)).toBeNull();
  });

  it('từ chối số phút không hợp lệ (< 1 hoặc > 1440)', () => {
    const limiter = new ZaloRateLimiter();
    expect(() => limiter.setPhoneLookupCooldownMinutes(1441)).toThrow();
    expect(() => limiter.setPhoneLookupCooldownMinutes(-5)).toThrow();
  });
});
