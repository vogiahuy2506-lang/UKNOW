/**
 * P9 (PLAN_TG_WA_DAY_DU mục 16) — quyền kênh Telegram/WhatsApp theo gói: null/0/n, slot mua lẻ, nhân viên theo chủ,
 * admin, và cổng 403 CHANNEL_NOT_IN_PLAN. Mock ranh giới `checkUserResourceLimit` đúng hình dạng thật
 * ({ allowed, limit, currentCount, message }); `limit` đã cộng grant slot mua lẻ (resolveEffectiveLimit) bên trong hàm thật.
 */
import { describe, it, expect, beforeEach, jest } from '@jest/globals';

const mockCheckLimit = jest.fn();
const mockDbQuery = jest.fn();
const mockFindCurrentPlanActivation = jest.fn();

jest.unstable_mockModule('../../../utils/userResourceLimit.util.js', () => ({
  checkUserResourceLimit: mockCheckLimit,
}));
jest.unstable_mockModule('../../../config/database.js', () => ({
  default: { query: mockDbQuery },
}));
jest.unstable_mockModule('../../../utils/billingCycle.util.js', () => ({
  findCurrentPlanActivation: mockFindCurrentPlanActivation,
}));

const {
  getChannelEntitlements,
  assertChannelEntitled,
  filterChannelsByEntitlement,
  limitGrantsChannel,
  isZaloOaEntitledForOwner,
} = await import('../channelEntitlement.service.js');

function limitFor(map) {
  mockCheckLimit.mockImplementation(async ({ resourceKey }) => ({
    allowed: false, // cố ý false: BẪY — allowed=false cũng khi đã dùng đủ, không được dùng để suy ra quyền
    limit: map[resourceKey] ?? null,
    currentCount: 0,
    message: null,
  }));
}

describe('channelEntitlement — định nghĩa "có quyền"', () => {
  it('null (không giới hạn) và > 0 là có quyền; 0 là không', () => {
    expect(limitGrantsChannel(null)).toBe(true);
    expect(limitGrantsChannel(1)).toBe(true);
    expect(limitGrantsChannel(5)).toBe(true);
    expect(limitGrantsChannel(0)).toBe(false);
  });
});

describe('getChannelEntitlements', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDbQuery.mockResolvedValue({ rows: [{ role: 'user' }] });
  });

  it('trần 0 -> false; trần n / null -> true; trả kèm limits thật', async () => {
    limitFor({ telegramAccounts: 0, whatsappAccounts: 2 });
    await expect(getChannelEntitlements({ id: 7, role: 'user' })).resolves.toEqual({
      telegram: false,
      whatsapp: true,
      zalo: true,
      zalo_oa: false,
      limits: { telegram: 0, whatsapp: 2, zalo: null, zalo_oa: 0 },
    });

    limitFor({});
    await expect(getChannelEntitlements({ id: 7, role: 'user' })).resolves.toEqual({
      telegram: true,
      whatsapp: true,
      zalo: true,
      zalo_oa: false,
      limits: { telegram: null, whatsapp: null, zalo: null, zalo_oa: 0 },
    });
  });

  it('P12 Zalo: trần 0 -> false (kèm limits.zalo=0); limit=1 -> VẪN có quyền; null/n -> có quyền', async () => {
    limitFor({ zaloAccounts: 0 });
    const none = await getChannelEntitlements({ id: 7, role: 'user' });
    expect(none.zalo).toBe(false);
    expect(none.limits.zalo).toBe(0);
    expect(mockCheckLimit).toHaveBeenCalledWith(expect.objectContaining({ resourceKey: 'zaloAccounts' }));

    limitFor({ zaloAccounts: 1 });
    const one = await getChannelEntitlements({ id: 7, role: 'user' });
    expect(one.zalo).toBe(true);
    expect(one.limits.zalo).toBe(1);

    limitFor({ zaloAccounts: 5 });
    expect((await getChannelEntitlements({ id: 7, role: 'user' })).zalo).toBe(true);
    limitFor({});
    expect((await getChannelEntitlements({ id: 7, role: 'user' })).zalo).toBe(true);
  });

  it('P12 Zalo: đã DÙNG ĐỦ (allowed=false, limit=1) vẫn có quyền; nhân viên theo CHỦ; admin luôn có', async () => {
    mockCheckLimit.mockResolvedValue({ allowed: false, limit: 1, currentCount: 1, message: 'đủ rồi' });
    expect((await getChannelEntitlements({ id: 7, role: 'user' })).zalo).toBe(true);

    limitFor({ zaloAccounts: 0 });
    const employee = { id: 90, role: 'admin', activeContext: { type: 'employee', ownerId: 12, membershipId: 4 } };
    expect((await getChannelEntitlements(employee)).zalo).toBe(false);
    expect(mockCheckLimit).toHaveBeenCalledWith(expect.objectContaining({ userId: 12, roleCode: 'user', resourceKey: 'zaloAccounts' }));

    limitFor({});
    await getChannelEntitlements({ id: 1, role: 'admin' });
    expect(mockCheckLimit).toHaveBeenCalledWith(expect.objectContaining({ userId: 1, roleCode: 'admin', resourceKey: 'zaloAccounts' }));
  });

  it('đã DÙNG ĐỦ trần (allowed=false, limit>0) vẫn có quyền', async () => {
    mockCheckLimit.mockResolvedValue({ allowed: false, limit: 1, currentCount: 1, message: 'đủ rồi' });
    const result = await getChannelEntitlements({ id: 7, role: 'user' });
    expect(result.telegram).toBe(true);
    expect(result.whatsapp).toBe(true);
  });

  it('slot mua lẻ đã cộng trong limit: limit trả về >0 -> có quyền dù gói gốc 0', async () => {
    // resolveEffectiveLimit(base 0) trả 0 (không cộng grant khi base 0 là bảo toàn "không hỗ trợ"); còn base 1 + grant 2 = 3.
    limitFor({ telegramAccounts: 3, whatsappAccounts: 0 });
    const result = await getChannelEntitlements({ id: 7, role: 'user' });
    expect(result.telegram).toBe(true);
    expect(result.whatsapp).toBe(false);
  });

  it('nhân viên: tính theo CHỦ workspace và tra role của chủ, không dùng role nhân viên', async () => {
    limitFor({ telegramAccounts: 0, whatsappAccounts: 0 });
    mockDbQuery.mockResolvedValue({ rows: [{ role: 'user' }] });
    const employee = { id: 90, role: 'admin', activeContext: { type: 'employee', ownerId: 12, membershipId: 4 } };
    const result = await getChannelEntitlements(employee);
    expect(result.telegram).toBe(false);
    expect(mockCheckLimit).toHaveBeenCalledWith(expect.objectContaining({ userId: 12, roleCode: 'user', resourceKey: 'telegramAccounts' }));
    expect(mockCheckLimit).toHaveBeenCalledWith(expect.objectContaining({ userId: 12, resourceKey: 'whatsappAccounts' }));
    expect(mockDbQuery).toHaveBeenCalledWith(expect.stringMatching(/FROM users/), [12]);
  });

  it('chủ tự dùng: truyền role của chính mình (admin -> checkUserResourceLimit bỏ qua trần)', async () => {
    limitFor({});
    await getChannelEntitlements({ id: 1, role: 'admin' });
    expect(mockCheckLimit).toHaveBeenCalledWith(expect.objectContaining({ userId: 1, roleCode: 'admin' }));
    expect(mockDbQuery).not.toHaveBeenCalled();
  });

  it('đọc trần lỗi -> fail-open (không làm sập giao diện)', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockCheckLimit.mockRejectedValue(new Error('db down'));
    const result = await getChannelEntitlements({ id: 7, role: 'user' });
    expect(result).toEqual({
      telegram: true, whatsapp: true, zalo: true, zalo_oa: false, limits: { telegram: null, whatsapp: null, zalo: null, zalo_oa: 0 },
    });
    spy.mockRestore();
  });
});

describe('assertChannelEntitled', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDbQuery.mockResolvedValue({ rows: [{ role: 'user' }] });
  });

  it('trần 0 -> 403 CHANNEL_NOT_IN_PLAN có thông điệp mua thêm slot', async () => {
    limitFor({ whatsappAccounts: 0 });
    await expect(assertChannelEntitled({ channel: 'whatsapp', ownerUserId: 5 }))
      .rejects.toMatchObject({ status: 403, code: 'CHANNEL_NOT_IN_PLAN', message: expect.stringMatching(/WhatsApp.*mua thêm slot/) });
  });

  it('P12 Zalo: trần 0 -> 403 CHANNEL_NOT_IN_PLAN nhắc Zalo; limit=1 -> qua', async () => {
    limitFor({ zaloAccounts: 0 });
    await expect(assertChannelEntitled({ channel: 'zalo', ownerUserId: 5 }))
      .rejects.toMatchObject({ status: 403, code: 'CHANNEL_NOT_IN_PLAN', message: expect.stringMatching(/kênh Zalo.*mua thêm slot/) });
    limitFor({ zaloAccounts: 1 });
    await expect(assertChannelEntitled({ channel: 'zalo', ownerUserId: 5 })).resolves.toBeUndefined();
  });

  it('có trần > 0 hoặc null -> qua', async () => {
    limitFor({ telegramAccounts: 1 });
    await expect(assertChannelEntitled({ channel: 'telegram', ownerUserId: 5 })).resolves.toBeUndefined();
    limitFor({});
    await expect(assertChannelEntitled({ channel: 'whatsapp', ownerUserId: 5 })).resolves.toBeUndefined();
  });

  describe('Zalo OA quyền gói năm', () => {
    it('admin luôn có quyền Zalo OA', async () => {
      mockDbQuery.mockResolvedValue({ rows: [{ role: 'admin' }] });
      await expect(assertChannelEntitled({ channel: 'zalo_oa', ownerUserId: 1, roleCode: 'admin' })).resolves.toBeUndefined();
      expect(await isZaloOaEntitledForOwner(1, 'admin')).toBe(true);
    });

    it('khách gói tháng -> 403 ZALO_OA_YEARLY_ONLY', async () => {
      mockDbQuery.mockImplementation(async (sql) => {
        if (sql.includes('SELECT role')) return { rows: [{ role: 'user' }] };
        return { rows: [{ active_plan_id: 2, subscription_expires_at: new Date(Date.now() + 86400000).toISOString() }] };
      });
      mockFindCurrentPlanActivation.mockResolvedValue({ billing_period: 'monthly' });

      await expect(assertChannelEntitled({ channel: 'zalo_oa', ownerUserId: 5, roleCode: 'user' }))
        .rejects.toMatchObject({
          status: 403,
          code: 'ZALO_OA_YEARLY_ONLY',
          message: expect.stringMatching(/chỉ áp dụng cho khách hàng mua gói năm/),
        });
      expect(await isZaloOaEntitledForOwner(5, 'user')).toBe(false);
    });

    it('khách gói năm còn hiệu lực -> có quyền', async () => {
      mockDbQuery.mockImplementation(async (sql) => {
        if (sql.includes('SELECT role')) return { rows: [{ role: 'user' }] };
        return { rows: [{ active_plan_id: 2, subscription_expires_at: new Date(Date.now() + 86400000).toISOString() }] };
      });
      mockFindCurrentPlanActivation.mockResolvedValue({ billing_period: 'yearly' });

      await expect(assertChannelEntitled({ channel: 'zalo_oa', ownerUserId: 5, roleCode: 'user' })).resolves.toBeUndefined();
      expect(await isZaloOaEntitledForOwner(5, 'user')).toBe(true);
    });

    it('khách gói năm nhưng subscription_expires_at đã hết hạn -> không có quyền', async () => {
      mockDbQuery.mockImplementation(async (sql) => {
        if (sql.includes('SELECT role')) return { rows: [{ role: 'user' }] };
        return { rows: [{ active_plan_id: 2, subscription_expires_at: new Date(Date.now() - 86400000).toISOString() }] };
      });
      mockFindCurrentPlanActivation.mockResolvedValue({ billing_period: 'yearly' });

      await expect(assertChannelEntitled({ channel: 'zalo_oa', ownerUserId: 5, roleCode: 'user' }))
        .rejects.toMatchObject({ status: 403, code: 'ZALO_OA_YEARLY_ONLY' });
      expect(await isZaloOaEntitledForOwner(5, 'user')).toBe(false);
    });
  });
});

describe('filterChannelsByEntitlement', () => {
  it('bỏ kênh không có quyền, giữ kênh còn lại', () => {
    const channels = [{ key: 'telegram' }, { key: 'whatsapp' }];
    expect(filterChannelsByEntitlement(channels, { telegram: false, whatsapp: true })).toEqual([{ key: 'whatsapp' }]);
    expect(filterChannelsByEntitlement(channels, { telegram: false, whatsapp: false })).toEqual([]);
  });
});
