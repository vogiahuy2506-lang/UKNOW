/**
 * Phân tách cứng chế độ hoạt động theo hostname cho FounderAI (đã bỏ hoàn toàn /app):
 * - 'marketing': founderai.biz, www.founderai.biz, localhost, 127.0.0.1
 *     → CHỈ phục vụ Landing Page, Bảng giá, Tin tức, Liên hệ, Hướng dẫn, Chính sách.
 *     → Mọi đường dẫn Auth / App / Admin tự động chuyển hướng sang App domain.
 * - 'app': app.founderai.biz, app.localhost
 *     → CHỈ phục vụ Auth (/login, /register, ...), Không gian người dùng ngay ở root / (KHÔNG còn /app) và /admin/*.
 *     → Mọi đường dẫn Marketing (/pricing, /tin-tuc, /contact, ...) tự động chuyển hướng sang Marketing domain.
 * - 'customer_landing': <slug>.founderai.biz hoặc custom domain của khách hàng.
 */

import { isNativeApp } from './nativePlatform.js';

const DEFAULT_APP_HOSTS = ['app.founderai.biz', 'app.localhost'];
const DEFAULT_MARKETING_HOSTS = ['founderai.biz', 'www.founderai.biz', 'localhost', '127.0.0.1'];

function parseHostList(raw, fallback) {
  const list = String(raw || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return new Set(list.length ? list : fallback);
}

function getCurrentHostname(hostname) {
  if (typeof hostname === 'string') return hostname.trim().toLowerCase();
  if (typeof window !== 'undefined' && window.location?.hostname) {
    return String(window.location.hostname).trim().toLowerCase();
  }
  return '';
}

function isLocalHostname(h) {
  if (!h) return true;
  if (h === 'localhost' || h === '127.0.0.1' || h === 'app.localhost') return true;
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return true;
  return false;
}

export function getHostMode(hostname) {
  // Trong app di động Capacitor (iOS/Android), luôn khoá chế độ 'app' (vào thẳng Auth / Workspace).
  if (hostname === undefined && isNativeApp()) return 'app';

  const override = String(import.meta.env.VITE_HOST_MODE || '').trim().toLowerCase();
  if (override === 'app' || override === 'marketing') {
    return override;
  }
  const h = getCurrentHostname(hostname);

  const appHosts = parseHostList(import.meta.env.VITE_APP_HOSTS, DEFAULT_APP_HOSTS);
  if (appHosts.has(h)) return 'app';

  const marketingHosts = parseHostList(import.meta.env.VITE_MARKETING_HOSTS, DEFAULT_MARKETING_HOSTS);
  if (marketingHosts.has(h) || isLocalHostname(h)) return 'marketing';

  return 'customer_landing';
}

export function isAppSubdomainHost(hostname) {
  return getHostMode(hostname) === 'app';
}

export function isMarketingHost(hostname) {
  return getHostMode(hostname) === 'marketing';
}

export function getAppOrigin(hostname) {
  const configured = String(import.meta.env.VITE_APP_ORIGIN || '').trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (hostname === undefined && isNativeApp()) return 'https://app.founderai.biz';

  const h = getCurrentHostname(hostname);
  if (isLocalHostname(h)) {
    const protocol = typeof window !== 'undefined' && window.location?.protocol ? window.location.protocol : 'http:';
    const port = typeof window !== 'undefined' && window.location?.port ? `:${window.location.port}` : '';
    return `${protocol}//app.localhost${port}`;
  }
  return 'https://app.founderai.biz';
}

export function getMarketingOrigin(hostname) {
  const configured = String(import.meta.env.VITE_MARKETING_ORIGIN || '').trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (hostname === undefined && isNativeApp()) return 'https://founderai.biz';

  const h = getCurrentHostname(hostname);
  if (isLocalHostname(h)) {
    const protocol = typeof window !== 'undefined' && window.location?.protocol ? window.location.protocol : 'http:';
    const port = typeof window !== 'undefined' && window.location?.port ? `:${window.location.port}` : '';
    return `${protocol}//localhost${port}`;
  }
  return 'https://founderai.biz';
}

/**
 * Chuẩn hoá đường dẫn trong không gian ứng dụng — BỎ HOÀN TOÀN tiền tố `/app`.
 *
 * Ví dụ:
 *   appPath('/')                    -> '/'
 *   appPath('/app')                 -> '/'
 *   appPath('/app/campaigns')       -> '/campaigns'
 *   appPath('/campaigns')           -> '/campaigns'
 *   appPath('/app/settings/inbox')  -> '/settings/inbox'
 */
export function appPath(subpath = '/') {
  const raw = String(subpath || '/').trim();
  const normalized = raw.startsWith('/') ? raw : `/${raw}`;
  if (normalized === '/app' || normalized === '/app/') return '/';
  if (normalized.startsWith('/app/')) return normalized.slice(4) || '/';
  if (normalized.startsWith('/app?')) return `/${normalized.slice(4)}`;
  if (normalized.startsWith('/app#')) return `/${normalized.slice(4)}`;
  return normalized || '/';
}

/**
 * Tạo link điều hướng tới không gian ứng dụng hoặc trang Auth từ bất kỳ host nào:
 * - Trên domain marketing (`founderai.biz`, `localhost`): trả URL đầy đủ sang App domain (`https://app.founderai.biz/...` hoặc `http://app.localhost:5174/...`)
 * - Trên domain ứng dụng (`app.founderai.biz`, `app.localhost`): trả path tương đối sạch không có `/app`
 */
export function appUrl(path = '/', hostname) {
  const mode = getHostMode(hostname);
  const clean = appPath(path);

  if (mode === 'marketing') {
    return `${getAppOrigin(hostname)}${clean}`;
  }
  return clean;
}

/**
 * Tạo link điều hướng tới trang Marketing / Landing Page từ bất kỳ host nào:
 * - Trên domain ứng dụng (`app.founderai.biz`, `app.localhost`): trả URL đầy đủ sang Marketing domain
 * - Trên domain marketing (`founderai.biz`, `localhost`): trả path tương đối SPA
 */
export function marketingUrl(path = '/', hostname) {
  const mode = getHostMode(hostname);
  const raw = String(path || '/').trim();
  const normalized = raw.startsWith('/') ? raw : `/${raw}`;

  if (mode === 'app') {
    return `${getMarketingOrigin(hostname)}${normalized}`;
  }
  return normalized;
}
