/**
 * Phân tách chế độ hoạt động theo hostname cho FounderAI:
 * - 'marketing': founderai.biz / www.founderai.biz → chỉ phục vụ Landing Page, Bảng giá, Tin tức, Hướng dẫn, Chính sách.
 * - 'app': app.founderai.biz → phục vụ Auth (/login, /register...), Không gian người dùng ngay ở root / (KHÔNG còn /app) và /admin/*.
 * - 'combined': localhost / 127.0.0.1 (dev local & test) → phục vụ cả 2 cùng 1 host như cũ.
 * - 'customer_landing': <slug>.founderai.biz hoặc custom domain của khách hàng.
 */

const DEFAULT_APP_HOSTS = ['app.founderai.biz', 'app.localhost'];
const DEFAULT_MARKETING_HOSTS = ['founderai.biz', 'www.founderai.biz'];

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

function isLocalDevHost(h) {
  if (!h) return true;
  if (h === 'localhost' || h === '127.0.0.1') return true;
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return true;
  return false;
}

export function getHostMode(hostname) {
  const override = String(import.meta.env.VITE_HOST_MODE || '').trim().toLowerCase();
  if (override === 'app' || override === 'marketing' || override === 'combined') {
    return override;
  }
  const h = getCurrentHostname(hostname);
  if (isLocalDevHost(h)) return 'combined';

  const appHosts = parseHostList(import.meta.env.VITE_APP_HOSTS, DEFAULT_APP_HOSTS);
  if (appHosts.has(h)) return 'app';

  const marketingHosts = parseHostList(import.meta.env.VITE_MARKETING_HOSTS, DEFAULT_MARKETING_HOSTS);
  if (marketingHosts.has(h)) return 'marketing';

  return 'customer_landing';
}

export function isAppSubdomainHost(hostname) {
  return getHostMode(hostname) === 'app';
}

export function isMarketingHost(hostname) {
  return getHostMode(hostname) === 'marketing';
}

export function getAppOrigin() {
  return String(import.meta.env.VITE_APP_ORIGIN || 'https://app.founderai.biz').replace(/\/+$/, '');
}

export function getMarketingOrigin() {
  return String(import.meta.env.VITE_MARKETING_ORIGIN || 'https://founderai.biz').replace(/\/+$/, '');
}

/**
 * Chuẩn hoá đường dẫn trong không gian ứng dụng (tự bỏ tiền tố `/app` trên `app.founderai.biz`,
 * giữ `/app` khi chạy chế độ gộp ở `localhost`).
 *
 * Ví dụ:
 *   appPath('/campaigns', 'app.founderai.biz')   -> '/campaigns'
 *   appPath('/app/campaigns', 'app.founderai.biz') -> '/campaigns'
 *   appPath('/', 'app.founderai.biz')            -> '/'
 *   appPath('/campaigns', 'localhost')           -> '/app/campaigns'
 *   appPath('/', 'localhost')                    -> '/app'
 */
export function appPath(subpath = '/', hostname) {
  const raw = String(subpath || '/').trim();
  const normalized = raw.startsWith('/') ? raw : `/${raw}`;
  const stripped = normalized === '/app'
    ? '/'
    : normalized.startsWith('/app/')
      ? normalized.slice(4)
      : normalized;

  if (isAppSubdomainHost(hostname)) {
    return stripped || '/';
  }
  if (stripped === '/') return '/app';
  return `/app${stripped}`;
}

/**
 * Tạo link điều hướng tới không gian ứng dụng hoặc trang Auth từ bất kỳ host nào:
 * - Trên `founderai.biz` (marketing): trả URL đầy đủ sang `https://app.founderai.biz/...`
 * - Trên `app.founderai.biz` (app): trả path tương đối sạch không có `/app`
 * - Trên `localhost` (combined): trả path tương đối như cũ (`/login`, `/app/...`)
 */
export function appUrl(path = '/', hostname) {
  const mode = getHostMode(hostname);
  const raw = String(path || '/').trim();
  const normalized = raw.startsWith('/') ? raw : `/${raw}`;
  const isAuthOrAdmin = /^\/(login|register|forgot-password|reset-password|activate|admin)(\/|$|\?|#)/.test(normalized);

  if (mode === 'marketing') {
    if (isAuthOrAdmin) return `${getAppOrigin()}${normalized}`;
    const stripped = normalized === '/app'
      ? '/'
      : normalized.startsWith('/app/')
        ? normalized.slice(4)
        : normalized;
    return `${getAppOrigin()}${stripped}`;
  }

  if (mode === 'app') {
    if (isAuthOrAdmin) return normalized;
    return appPath(normalized, hostname);
  }

  // combined (localhost)
  if (isAuthOrAdmin) return normalized;
  return appPath(normalized, hostname);
}
