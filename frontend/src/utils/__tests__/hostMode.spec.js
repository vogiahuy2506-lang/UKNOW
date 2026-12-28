import { describe, it, expect } from 'vitest';
import { getHostMode, appPath, appUrl } from '../hostMode';

describe('hostMode — tách domain founderai.biz (marketing) và app.founderai.biz (app)', () => {
  it('nhận diện đúng 4 chế độ host', () => {
    expect(getHostMode('founderai.biz')).toBe('marketing');
    expect(getHostMode('www.founderai.biz')).toBe('marketing');
    expect(getHostMode('app.founderai.biz')).toBe('app');
    expect(getHostMode('app.localhost')).toBe('app');
    expect(getHostMode('localhost')).toBe('combined');
    expect(getHostMode('127.0.0.1')).toBe('combined');
    expect(getHostMode('spa-minh-anh.founderai.biz')).toBe('customer_landing');
    expect(getHostMode('customshop.vn')).toBe('customer_landing');
  });

  it('appPath bỏ /app trên app.founderai.biz / app.localhost và giữ /app trên localhost', () => {
    expect(appPath('/', 'app.founderai.biz')).toBe('/');
    expect(appPath('/app', 'app.founderai.biz')).toBe('/');
    expect(appPath('/campaigns', 'app.founderai.biz')).toBe('/campaigns');
    expect(appPath('/app/settings/inbox', 'app.founderai.biz')).toBe('/settings/inbox');
    expect(appPath('/app/products', 'app.localhost')).toBe('/products');

    expect(appPath('/', 'localhost')).toBe('/app');
    expect(appPath('/campaigns', 'localhost')).toBe('/app/campaigns');
    expect(appPath('/app/settings/inbox', 'localhost')).toBe('/app/settings/inbox');
  });

  it('appUrl trỏ sang https://app.founderai.biz khi đang đứng ở founderai.biz', () => {
    expect(appUrl('/login', 'founderai.biz')).toBe('https://app.founderai.biz/login');
    expect(appUrl('/register', 'founderai.biz')).toBe('https://app.founderai.biz/register');
    expect(appUrl('/app', 'founderai.biz')).toBe('https://app.founderai.biz/');
    expect(appUrl('/app/campaigns', 'founderai.biz')).toBe('https://app.founderai.biz/campaigns');
    expect(appUrl('/admin', 'founderai.biz')).toBe('https://app.founderai.biz/admin');

    expect(appUrl('/login', 'app.founderai.biz')).toBe('/login');
    expect(appUrl('/app/campaigns', 'app.founderai.biz')).toBe('/campaigns');
  });
});
