import {
  isReservedSubdomainLabel,
  isReservedPlatformHostname,
  assertSubdomainNotReserved,
  RESERVED_SUBDOMAIN_ERROR_MESSAGE,
} from '../reservedSubdomains.util.js';

describe('reservedSubdomains.util — khoá subdomain hệ thống & chống giả mạo', () => {
  test('chặn các nhãn hệ thống nhạy cảm', () => {
    for (const label of ['app', 'www', 'admin', 'superadmin', 'api', 'auth', 'login', 'billing', 'mail', 'support', 'founderai', 'digiso', 'zalo']) {
      expect(isReservedSubdomainLabel(label)).toBe(true);
    }
  });

  test('chặn các tiền tố nguy hiểm kiểu admin-*, app-*, support-*, founderai-*', () => {
    for (const label of ['admin-panel', 'app-v2', 'api-internal', 'support-zalo', 'billing-vn', 'founderai-official', 'verify-account']) {
      expect(isReservedSubdomainLabel(label)).toBe(true);
    }
  });

  test('cho phép slug thương hiệu bình thường của khách', () => {
    for (const label of ['spa-minh-anh', 'senna', 'khoa-hoc-ai', 'shop-hoa-tuoi', 'nha-khoa-saigon']) {
      expect(isReservedSubdomainLabel(label)).toBe(false);
      expect(isReservedPlatformHostname(`${label}.founderai.biz`, 'founderai.biz')).toBe(false);
    }
  });

  test('chặn apex và mọi subdomain hệ thống trên founderai.biz', () => {
    expect(isReservedPlatformHostname('founderai.biz', 'founderai.biz')).toBe(true);
    expect(isReservedPlatformHostname('www.founderai.biz', 'founderai.biz')).toBe(true);
    expect(isReservedPlatformHostname('app.founderai.biz', 'founderai.biz')).toBe(true);
    expect(isReservedPlatformHostname('admin.founderai.biz', 'founderai.biz')).toBe(true);
    expect(isReservedPlatformHostname('foo.admin.founderai.biz', 'founderai.biz')).toBe(true);
    expect(isReservedPlatformHostname('custom-shop.vn', 'founderai.biz')).toBe(false);
  });

  test('assertSubdomainNotReserved ném lỗi 400 tiếng Việt với mã RESERVED_SUBDOMAIN', () => {
    expect(() => assertSubdomainNotReserved('app.founderai.biz', 'founderai.biz')).toThrow(RESERVED_SUBDOMAIN_ERROR_MESSAGE);
    try {
      assertSubdomainNotReserved('admin-vip');
    } catch (err) {
      expect(err.statusCode).toBe(400);
      expect(err.code).toBe('RESERVED_SUBDOMAIN');
    }
    expect(() => assertSubdomainNotReserved('spa-ngoc-lan.founderai.biz', 'founderai.biz')).not.toThrow();
  });
});
