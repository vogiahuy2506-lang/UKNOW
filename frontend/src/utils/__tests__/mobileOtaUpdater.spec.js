import { describe, it, expect, vi } from 'vitest';
import { initMobileOtaUpdater } from '../mobileOtaUpdater';

describe('mobileOtaUpdater', () => {
  it('trả về cleanup no-op khi chạy trên Web (không phải Capacitor native)', async () => {
    const cleanup = await initMobileOtaUpdater({ onUpdateReady: vi.fn() });
    expect(typeof cleanup).toBe('function');
    expect(() => cleanup()).not.toThrow();
  });
});
