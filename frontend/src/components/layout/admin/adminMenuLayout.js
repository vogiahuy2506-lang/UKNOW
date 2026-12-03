import {
  HiOutlineInbox,
  HiOutlineLightningBolt,
  HiOutlineGlobeAlt,
  HiOutlineCurrencyDollar,
  HiOutlineCog,
  HiOutlinePlay,
  HiOutlineExternalLink,
  HiOutlineSparkles,
  HiOutlineServer,
  HiOutlineChartBar,
  HiOutlineChatAlt2,
  HiOutlineShoppingCart,
  HiOutlineShieldCheck,
  HiOutlineTemplate,
  HiOutlineFolder,
} from 'react-icons/hi';

const SUPER_ADMIN_CATEGORY_ICONS = {
  overview: HiOutlineChartBar,
  billing_revenue: HiOutlineCurrencyDollar,
  business: HiOutlineCurrencyDollar,
  ai_ops: HiOutlineSparkles,
  ai_content: HiOutlineSparkles,
  cms_marketplace: HiOutlineGlobeAlt,
  marketplace: HiOutlineShoppingCart,
  support_comms: HiOutlineChatAlt2,
  support_system: HiOutlineServer,
  system_infra: HiOutlineServer,
};

const SUPER_ADMIN_FALLBACK_ICON_PALETTE = [
  HiOutlineChartBar,
  HiOutlineCurrencyDollar,
  HiOutlineSparkles,
  HiOutlineShoppingCart,
  HiOutlineGlobeAlt,
  HiOutlineChatAlt2,
  HiOutlineServer,
  HiOutlineShieldCheck,
  HiOutlineTemplate,
  HiOutlineCog,
  HiOutlineFolder,
];

function pickIconByKeywords(category) {
  const text = `${category?.id || ''} ${category?.nameVi || ''} ${category?.nameEn || ''}`.toLowerCase();
  if (/marketplace|chợ|sàn/.test(text)) return HiOutlineShoppingCart;
  if (/thành viên|doanh thu|revenue|billing|kinh doanh|business|thanh toán|đơn hàng/.test(text)) return HiOutlineCurrencyDollar;
  if (/giám sát|nhật ký|hệ thống|bảo mật|monitor|log|server|system|audit|infra/.test(text)) return HiOutlineServer;
  if (/nội dung|content|tin tức|landing|bài viết|cms/.test(text)) return HiOutlineGlobeAlt;
  if (/hỗ trợ|support|ticket|comms/.test(text)) return HiOutlineChatAlt2;
  if (/\bai\b|vận hành ai|mô hình|thông báo|notification/.test(text)) return HiOutlineSparkles;
  if (/tổng quan|overview|tăng trưởng|growth|dashboard/.test(text)) return HiOutlineChartBar;
  return null;
}

function resolveSuperAdminCategoryIcon(category, usedIcons, CategoryIcon) {
  const candidate =
    SUPER_ADMIN_CATEGORY_ICONS[category.id] ||
    pickIconByKeywords(category) ||
    CategoryIcon;

  if (candidate && !usedIcons.has(candidate)) {
    usedIcons.add(candidate);
    return candidate;
  }

  const unused = SUPER_ADMIN_FALLBACK_ICON_PALETTE.find((icon) => !usedIcons.has(icon));
  if (unused) {
    usedIcons.add(unused);
    return unused;
  }
  return candidate || CategoryIcon;
}

export const DEFAULT_SUPER_ADMIN_CATEGORIES = Object.freeze([
  { id: 'overview', nameVi: 'Tổng quan & Tăng trưởng', nameEn: 'Overview & Growth', icon: HiOutlineChartBar },
  { id: 'billing_revenue', nameVi: 'Thành viên & Doanh thu', nameEn: 'Members & Revenue', icon: HiOutlineCurrencyDollar },
  { id: 'ai_ops', nameVi: 'Vận hành AI', nameEn: 'AI Operations', icon: HiOutlineSparkles },
  { id: 'cms_marketplace', nameVi: 'Nội dung & Marketplace', nameEn: 'Content & Marketplace', icon: HiOutlineGlobeAlt },
  { id: 'support_comms', nameVi: 'Hỗ trợ & Thông báo', nameEn: 'Support & Comms', icon: HiOutlineChatAlt2 },
  { id: 'system_infra', nameVi: 'Hệ thống & Bảo mật', nameEn: 'System & Security', icon: HiOutlineServer },
]);

export function normalizeSuperAdminMenuCategories(categories, items) {
  const itemByKey = new Map(items.map((item) => [item.key, item]));
  const source = Array.isArray(categories) && categories.length > 0
    ? categories
    : DEFAULT_SUPER_ADMIN_CATEGORIES.map((category) => ({
      ...category,
      itemKeys: items
        .filter((item) => item.defaultCategory === category.id)
        .map((item) => item.key),
    }));

  const seenCategoryIds = new Set();
  const assignedItemKeys = new Set();
  const normalized = source
    .map((category) => {
      const id = String(category?.id || '').trim();
      if (!id || seenCategoryIds.has(id)) return null;
      seenCategoryIds.add(id);
      const itemKeys = (Array.isArray(category.itemKeys) ? category.itemKeys : [])
        .filter((key) => itemByKey.has(key) && !assignedItemKeys.has(key))
        .map((key) => {
          assignedItemKeys.add(key);
          return key;
        });
      return {
        id,
        nameVi: String(category.nameVi || id).trim(),
        nameEn: String(category.nameEn || category.nameVi || id).trim(),
        itemKeys,
      };
    })
    .filter(Boolean);

  if (normalized.length === 0) {
    return normalizeSuperAdminMenuCategories(null, items);
  }

  // A newly deployed tab must never disappear just because the persisted
  // layout predates it. Append it to its default category on read.
  for (const item of items) {
    if (assignedItemKeys.has(item.key)) continue;
    const target = normalized.find((category) => category.id === item.defaultCategory) || normalized[0];
    target.itemKeys.push(item.key);
    assignedItemKeys.add(item.key);
  }
  return normalized;
}

export function groupSuperAdminMenuItems(items, locale, categories, CategoryIcon) {
  const itemByKey = new Map(items.map((item) => [item.key, item]));
  const usedIcons = new Set();
  return normalizeSuperAdminMenuCategories(categories, items)
    .map((category) => ({
      key: 'admin-category-' + category.id,
      name: locale === 'en' ? (category.nameEn || category.nameVi) : category.nameVi,
      icon: resolveSuperAdminCategoryIcon(category, usedIcons, CategoryIcon),
      children: category.itemKeys.map((key) => itemByKey.get(key)).filter(Boolean),
    }))
    .filter((category) => category.children.length > 0);
}

/**
 * PR-1 (PLAN_MENU_CHUYEN_MUC_APP_2026-09-12) — 7 chuyên mục mặc định cho menu khách /app,
 * tái tạo ĐÚNG 6 nhóm + 3 mục lá cấp 1 đang có trong navConfig.jsx:userMenuItems hôm nay.
 *
 * `main` là ca đặc biệt: KHÔNG có tiêu đề nhóm (groupAppMenuItems trả mục lá trực tiếp, xem
 * dưới) — 3 mục của nó (ai_assistant, dashboard, affiliate_program) hôm nay hiển thị không có
 * tiêu đề. `affiliate_program` hôm nay nằm giữa nhóm Billing và Settings (không cạnh 2 mục main
 * kia) — làm phẳng thành một chuyên mục `main` duy nhất RENDER GỘP nghĩa là nó dồn lên đầu cùng
 * 2 mục main còn lại. Đã xác nhận với sếp (12/09/2026): chấp nhận dời vị trí — mục ownerOnly,
 * không đổi ai thấy được nó, chỉ đổi thứ tự trong nhóm đã thấy được.
 *
 * `icon` trên mỗi chuyên mục (trừ `main`, không cần vì không hiện tiêu đề) — nhóm hôm nay mỗi
 * cái có icon riêng (Inbox/Lightning/Globe/Cube/CurrencyDollar/Cog), KHÁC với admin category
 * (icon đồng nhất qua tham số `CategoryIcon`). Giữ riêng ở đây để không đổi icon hiển thị —
 * groupAppMenuItems dùng `category.icon` trước, chỉ rơi về `CategoryIcon` cho chuyên mục do
 * super admin tự tạo sau này (PR-2, không có icon riêng).
 */
export const DEFAULT_APP_MENU_CATEGORIES = Object.freeze([
  { id: 'main', nameVi: 'Mục chính (không tiêu đề)', nameEn: 'Main (untitled)' },
  { id: 'ai_chatbot', nameVi: 'AI Chatbot', nameEn: 'AI Chatbot', icon: HiOutlineInbox },
  { id: 'campaigns', nameVi: 'Chiến dịch', nameEn: 'Campaigns', icon: HiOutlineLightningBolt },
  { id: 'landing_page', nameVi: 'Landing page', nameEn: 'Landing page', icon: HiOutlineGlobeAlt },
  { id: 'billing', nameVi: 'Gói & Thanh toán', nameEn: 'Plan & Billing', icon: HiOutlineCurrencyDollar },
  { id: 'settings', nameVi: 'Cài đặt', nameEn: 'Settings', icon: HiOutlineCog },
]);

/**
 * Bản song sinh của `normalizeSuperAdminMenuCategories` cho scope menu khách — logic giống
 * TUYỆT ĐỐI (kể cả nhánh tự-thêm-mục-mới cho tab ship sau, dòng dưới), chỉ khác nguồn mặc định
 * (`DEFAULT_APP_MENU_CATEGORIES`) và giữ lại field `icon` khi có trên chuyên mục nguồn.
 */
export function normalizeAppMenuCategories(categories, items) {
  const itemByKey = new Map(items.map((item) => [item.key, item]));
  // Map icon mặc định theo id để fallback khi DB không trả về icon (vd: data cũ hoặc
  // category do super admin tạo chưa gán icon). Không có bước này, tất cả chuyên mục
  // rơi về cùng 1 icon mặc định ở sidebar thu gọn — đúng triệu chứng ngày 18/09/2026.
  const defaultIconById = new Map(
    DEFAULT_APP_MENU_CATEGORIES.map((c) => [c.id, c.icon])
  );
  const source = Array.isArray(categories) && categories.length > 0
    ? categories.map((category) => ({
      ...category,
      icon: category.icon || defaultIconById.get(category.id) || null,
    }))
    : DEFAULT_APP_MENU_CATEGORIES.map((category) => ({
      ...category,
      itemKeys: items
        .filter((item) => item.defaultCategory === category.id)
        .map((item) => item.key),
    }));

  const seenCategoryIds = new Set();
  const assignedItemKeys = new Set();
  const normalized = source
    .map((category) => {
      const id = String(category?.id || '').trim();
      if (!id || seenCategoryIds.has(id)) return null;
      seenCategoryIds.add(id);
      const itemKeys = (Array.isArray(category.itemKeys) ? category.itemKeys : [])
        .filter((key) => itemByKey.has(key) && !assignedItemKeys.has(key))
        .map((key) => {
          assignedItemKeys.add(key);
          return key;
        });
      return {
        id,
        nameVi: String(category.nameVi || id).trim(),
        nameEn: String(category.nameEn || category.nameVi || id).trim(),
        icon: category.icon || null,
        itemKeys,
      };
    })
    .filter(Boolean);

  if (normalized.length === 0) {
    return normalizeAppMenuCategories(null, items);
  }

  // Cùng lý do như normalizeSuperAdminMenuCategories: một tab /app ship sau khi bố cục đã lưu
  // (categories != null) sẽ không có trong itemKeys nào — thêm vào chuyên mục mặc định của
  // nó, không để vô hình.
  for (const item of items) {
    if (assignedItemKeys.has(item.key)) continue;
    const target = normalized.find((category) => category.id === item.defaultCategory) || normalized[0];
    target.itemKeys.push(item.key);
    assignedItemKeys.add(item.key);
  }
  return normalized;
}

/**
 * Bản song sinh của `groupSuperAdminMenuItems`, khác đúng hai chỗ: dùng
 * `DEFAULT_APP_MENU_CATEGORIES`/`normalizeAppMenuCategories`, và chuyên mục `main` trả về MỤC
 * LÁ TRỰC TIẾP (spread vào kết quả) thay vì bọc thành một nhóm có tiêu đề — đúng hành vi hôm
 * nay của 3 mục cấp 1 không tiêu đề.
 */
/**
 * PLAN_CHUYEN_MUC_LINK_NGOAI_2026-09-28 — super admin chèn link ngoài (YouTube/link bất kỳ) vào
 * menu khách. Chỉ `http:`/`https:` được coi là an toàn — BE (adminMenu.service.js) đã kiểm bằng
 * `new URL().protocol` khi lưu, đây là lớp phòng thủ THỨ HAI ở FE (dữ liệu cũ/lỗi ghi tay vẫn có
 * thể lọt vào DB). Dùng `new URL`, KHÔNG so chuỗi `startsWith('http')` — lý do y hệt BE.
 */
export function isSafeExternalUrl(url) {
  if (typeof url !== 'string' || !url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isYoutubeUrl(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be';
  } catch {
    return false;
  }
}

/**
 * Chuyển `links` (từ API, xem adminMenu.service.js) thành các "mục lá" tương thích với
 * `normalizeAppMenuCategories`/`groupAppMenuItems` — mỗi link có `key` (đã có tiền tố `link-` từ
 * BE) nằm trong `itemKeys` của một chuyên mục như mọi tab khác, nên không cần sửa 2 hàm đó.
 * `defaultCategory` = `categoryId` để luật "tab mồ côi tự về chuyên mục mặc định" (đã có sẵn) áp
 * dụng đúng nếu itemKeys nào đó thiếu key này (không nên xảy ra vì BE đã ràng buộc chéo, nhưng
 * dữ liệu cũ/đổi tay trực tiếp trong DB vẫn có thể tạo ra tình huống này).
 *
 * Link có URL không an toàn bị BỎ QUA hoàn toàn (không render) — lớp phòng thủ thứ hai, xem
 * `isSafeExternalUrl`.
 */
export function buildAppLinkMenuItems(links, locale) {
  if (!Array.isArray(links)) return [];
  return links
    .filter((link) => isSafeExternalUrl(link?.url))
    .map((link) => ({
      key: link.key,
      name: locale === 'en' ? (link.nameEn || link.nameVi) : link.nameVi,
      url: link.url,
      external: true,
      icon: isYoutubeUrl(link.url) ? HiOutlinePlay : HiOutlineExternalLink,
      defaultCategory: link.categoryId,
    }));
}

export function groupAppMenuItems(items, locale, categories, CategoryIcon) {
  const itemByKey = new Map(items.map((item) => [item.key, item]));
  const result = [];
  for (const category of normalizeAppMenuCategories(categories, items)) {
    const children = category.itemKeys.map((key) => itemByKey.get(key)).filter(Boolean);
    if (children.length === 0) continue;
    if (category.id === 'main') {
      result.push(...children);
      continue;
    }
    result.push({
      key: 'app-category-' + category.id,
      name: locale === 'en' ? (category.nameEn || category.nameVi) : category.nameVi,
      icon: category.icon || CategoryIcon,
      children,
    });
  }
  return result;
}
