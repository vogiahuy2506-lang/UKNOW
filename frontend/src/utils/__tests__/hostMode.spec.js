import { describe, it, expect } from 'vitest';
import { getHostMode, appPath, appUrl, marketingUrl } from '../hostMode';

describe('hostMode — khoá cứng tách domain marketing và app, bỏ hoàn toàn /app', () => {
  it('nhận diện đúng 3 chế độ host (không còn combined)', () => {
    expect(getHostMode('founderai.biz')).toBe('marketing');
    expect(getHostMode('www.founderai.biz')).toBe('marketing');
    expect(getHostMode('localhost')).toBe('marketing');
    expect(getHostMode('127.0.0.1')).toBe('marketing');

    expect(getHostMode('app.founderai.biz')).toBe('app');
    expect(getHostMode('app.localhost')).toBe('app');

    expect(getHostMode('spa-minh-anh.founderai.biz')).toBe('customer_landing');
    expect(getHostMode('customshop.vn')).toBe('customer_landing');
  });

  it('appPath luôn bỏ hoàn toàn tiền tố /app trên mọi host', () => {
    expect(appPath('/')).toBe('/');
    expect(appPath('/app')).toBe('/');
    expect(appPath('/app/')).toBe('/');
    expect(appPath('/campaigns')).toBe('/campaigns');
    expect(appPath('/app/settings/inbox')).toBe('/settings/inbox');
    expect(appPath('/app/products')).toBe('/products');
    expect(appPath('/app?tab=schedules')).toBe('/?tab=schedules');
  });

  it('appUrl trỏ sang App domain khi đang ở Marketing domain và trả relative path trên App domain', () => {
    expect(appUrl('/login', 'founderai.biz')).toBe('https://app.founderai.biz/login');
    expect(appUrl('/register', 'founderai.biz')).toBe('https://app.founderai.biz/register');
    expect(appUrl('/app', 'founderai.biz')).toBe('https://app.founderai.biz/');
    expect(appUrl('/app/campaigns', 'founderai.biz')).toBe('https://app.founderai.biz/campaigns');
    expect(appUrl('/admin', 'founderai.biz')).toBe('https://app.founderai.biz/admin');

    expect(appUrl('/login', 'localhost')).toMatch(/^https?:\/\/app\.localhost(?::\d+)?\/login$/);
    expect(appUrl('/app/campaigns', 'localhost')).toMatch(/^https?:\/\/app\.localhost(?::\d+)?\/campaigns$/);

    expect(appUrl('/login', 'app.founderai.biz')).toBe('/login');
    expect(appUrl('/app/campaigns', 'app.founderai.biz')).toBe('/campaigns');
    expect(appUrl('/app', 'app.localhost')).toBe('/');
  });

  it('marketingUrl trỏ sang Marketing domain khi đang ở App domain và trả relative path trên Marketing domain', () => {
    expect(marketingUrl('/', 'app.founderai.biz')).toBe('https://founderai.biz/');
    expect(marketingUrl('/pricing', 'app.founderai.biz')).toBe('https://founderai.biz/pricing');
    expect(marketingUrl('/tin-tuc', 'app.founderai.biz')).toBe('https://founderai.biz/tin-tuc');
    expect(marketingUrl('/pricing', 'app.localhost')).toMatch(/^https?:\/\/localhost(?::\d+)?\/pricing$/);

    expect(marketingUrl('/', 'founderai.biz')).toBe('/');
    expect(marketingUrl('/pricing', 'localhost')).toBe('/pricing');
  });
});
