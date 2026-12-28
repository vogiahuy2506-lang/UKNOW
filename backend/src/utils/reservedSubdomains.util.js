/**
 * Danh sách subdomain hệ thống / nhạy cảm bị khoá cứng để ngăn người dùng
 * tạo landing page giả mạo hệ thống, xung đột với `app.founderai.biz` hoặc lợi dụng phishing.
 */

export const RESERVED_SUBDOMAINS = new Set([
  // Ứng dụng & quản trị
  'app', 'www', 'admin', 'superadmin', 'panel', 'console', 'dashboard', 'portal',
  'manage', 'manager', 'system', 'sys', 'root', 'staff', 'internal', 'intranet', 'cms',
  // Xác thực & tài khoản
  'auth', 'login', 'signin', 'signup', 'register', 'oauth', 'sso', 'account', 'accounts',
  'profile', 'user', 'users', 'verify', 'verification', 'security', 'secure', 'password', 'reset',
  // API & hạ tầng
  'api', 'api-v1', 'api-v2', 'graphql', 'ws', 'wss', 'socket', 'webhook', 'webhooks',
  'cdn', 'static', 'assets', 'media', 'files', 'storage', 'upload', 'uploads', 'img', 'images',
  'status', 'health', 'metrics', 'monitor', 'monitoring', 'logs', 'cron', 'worker', 'queue',
  'gateway', 'proxy', 'edge', 'cloud',
  // Email & mạng
  'mail', 'email', 'webmail', 'smtp', 'imap', 'pop', 'pop3', 'mx', 'dns',
  'ns', 'ns1', 'ns2', 'ns3', 'ns4', 'ftp', 'sftp', 'ssh', 'vpn', 'localhost', 'local',
  // Thanh toán & hỗ trợ (chống giả mạo lừa đảo)
  'billing', 'pay', 'payment', 'payments', 'checkout', 'invoice', 'invoices', 'einvoice',
  'order', 'orders', 'pricing', 'plan', 'plans', 'upgrade', 'topup', 'wallet',
  'support', 'help', 'helpdesk', 'ticket', 'tickets', 'contact', 'care', 'cskh', 'hotro',
  'docs', 'doc', 'guide', 'blog', 'news', 'legal', 'terms', 'privacy', 'policy', 'abuse',
  // Thương hiệu & môi trường
  'founderai', 'founder', 'digiso', 'uknow', 'official', 'brand', 'team', 'company',
  'about', 'careers', 'dev', 'develop', 'staging', 'stage', 'test', 'testing',
  'qa', 'uat', 'beta', 'alpha', 'sandbox', 'preview', 'demo', 'trial',
  // Nền tảng bên thứ 3 dễ bị lạm dụng giả mạo
  'zalo', 'gmail', 'google', 'facebook', 'meta', 'tiktok', 'telegram', 'whatsapp',
]);

export const RESERVED_SUBDOMAIN_PREFIXES = [
  'admin-',
  'app-',
  'api-',
  'auth-',
  'support-',
  'billing-',
  'pay-',
  'founderai-',
  'digiso-',
  'uknow-',
  'system-',
  'mail-',
  'smtp-',
  'cdn-',
  'official-',
  'secure-',
  'verify-',
];

export const RESERVED_SUBDOMAIN_ERROR_MESSAGE =
  'Tên miền phụ này thuộc danh mục hệ thống được bảo vệ, vui lòng chọn tên khác';

/**
 * Kiểm tra một nhãn subdomain (vd: "app", "admin-test", "shop-hoa") có nằm trong danh sách cấm không.
 * @param {string} label
 * @returns {boolean}
 */
export function isReservedSubdomainLabel(label) {
  const normalized = String(label || '').trim().toLowerCase();
  if (!normalized) return false;
  if (RESERVED_SUBDOMAINS.has(normalized)) return true;
  return RESERVED_SUBDOMAIN_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

/**
 * Kiểm tra hostname có phải là host nền tảng bị khoá (apex hoặc `<reserved>.<baseDomain>`) hay không.
 * @param {string} hostname
 * @param {string} [baseDomain='founderai.biz']
 * @returns {boolean}
 */
export function isReservedPlatformHostname(hostname, baseDomain = process.env.LP_SUBDOMAIN_BASE || 'founderai.biz') {
  const h = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
  const base = String(baseDomain || 'founderai.biz').trim().toLowerCase().replace(/\.$/, '');
  if (!h || !base) return false;
  if (h === base) return true;
  const suffix = `.${base}`;
  if (!h.endsWith(suffix)) return false;
  const subPart = h.slice(0, -suffix.length);
  if (!subPart) return true;
  // Kiểm tra mọi nhãn trong phần subdomain (ví dụ: `app`, `foo.admin`, `admin-1`)
  return subPart.split('.').some((segment) => isReservedSubdomainLabel(segment));
}

/**
 * Ném lỗi 400 nếu slug hoặc hostname rơi vào danh sách subdomain hệ thống được bảo vệ.
 * @param {string} labelOrHostname
 * @param {string} [baseDomain]
 */
export function assertSubdomainNotReserved(labelOrHostname, baseDomain = process.env.LP_SUBDOMAIN_BASE || 'founderai.biz') {
  const value = String(labelOrHostname || '').trim().toLowerCase();
  if (!value) return;

  const isHostname = value.includes('.');
  const blocked = isHostname
    ? isReservedPlatformHostname(value, baseDomain)
    : isReservedSubdomainLabel(value);

  if (blocked) {
    const err = new Error(RESERVED_SUBDOMAIN_ERROR_MESSAGE);
    err.statusCode = 400;
    err.code = 'RESERVED_SUBDOMAIN';
    throw err;
  }
}
