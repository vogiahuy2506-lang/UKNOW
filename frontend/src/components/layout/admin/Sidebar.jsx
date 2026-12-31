import { useState, useRef, useEffect } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../../stores/authStore';
import { useScrollPersistence } from '../../../hooks/useScrollPersistence';
import { useI18n } from '../../../i18n';
import { SlidingActivePill } from '../../motion/MotionPrimitives';
import {
  HiOutlineCollection,
  HiOutlineChevronLeft,
  HiOutlineChevronRight,
  HiOutlineChevronDown,
  HiOutlineSearch,
  HiOutlineX,
} from 'react-icons/hi';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '../../animate-ui/primitives/Tooltip';
import {
  superAdminMenuItems,
  userMenuItems,
} from './navConfig';
import { CAMPAIGN_DETAIL_PATH } from './campaignDetailPath';
import { groupSuperAdminMenuItems, groupAppMenuItems, buildAppLinkMenuItems } from './adminMenuLayout';
import adminMenuApiService, {
  ADMIN_MENU_LAYOUT_UPDATED_EVENT,
} from '../../../features/admin/services/adminMenuApi.service';

// Menu khách /app nay luôn có `key` ổn định trên mọi mục sau khi làm phẳng (PR-1,
// PLAN_MENU_CHUYEN_MUC_APP_2026-09-12, navConfig.jsx:userMenuItems) — `|| item.path ||
// item.name` chỉ còn là lưới an toàn, không phải đường chính.
const getMenuItemKey = (item) => item.key || item.path || item.name;

// ── Floating Submenu Panel (for collapsed sidebar) ──────────────────────────

function SubmenuPanel({ item, onClose }) {
  const { t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();

  const isBuilderPage = CAMPAIGN_DETAIL_PATH.test(location.pathname);

  const getActiveChild = (child) => {
    if (child.external || !child.path) return false;
    const [childBasePath, childQuery] = child.path.split('?');
    if (child.path === '/app/campaigns/new') {
      return isBuilderPage || location.pathname === '/app/campaigns/new';
    }
    if (childQuery) {
      return location.pathname === childBasePath && location.search.includes(childQuery);
    }
    if (childBasePath === '/app/billing') {
      return location.pathname === '/app/billing' && !location.search.includes('tab=orders');
    }
    if (child.end) return location.pathname === childBasePath;
    return location.pathname === childBasePath || location.pathname.startsWith(childBasePath + '/');
  };

  const handleAction = (child) => {
    if (child.action === 'openCreateCampaignModal') {
      navigate('/app/campaigns', { state: { openCreateCampaignModal: true } });
    } else if (child.action === 'openCreateEmployeeModal') {
      navigate('/app/settings/employees', { state: { openCreateEmployeeModal: true } });
    } else if (child.path) {
      navigate(child.path);
    }
    onClose();
  };

  return (
    <div className="fixed left-[60px] w-56 bg-white dark:bg-dk-surface shadow-2xl z-50 flex flex-col rounded-r-2xl border border-gray-200 dark:border-dk-border border-l-0"
      style={{ top: 52, height: 'calc(100vh - 52px)' }}>
      <div className="h-12 flex items-center px-4 shrink-0 border-b border-gray-100 dark:border-dk-border">
        <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-dk-raised transition-colors mr-2 -ml-2">
          <HiOutlineChevronRight className="w-4 h-4 text-gray-400 rotate-180" />
        </button>
        <span className="text-[13px] font-bold text-gray-900 dark:text-dk-text">{item.name}</span>
      </div>

      <nav className="flex-1 overflow-y-auto py-2 px-2">
        <div className="flex flex-col gap-1">
          {item.children.map((child) => {
            const isActive = getActiveChild(child);
            const displayName = child.path === '/app/campaigns/new' && isBuilderPage && location.pathname !== '/app/campaigns/new'
              ? t('sidebar.editCampaign')
              : child.name;
            const baseClass = `w-full flex items-center gap-2 pl-3 pr-2 py-1.5 text-[12px] rounded-lg transition-all ${
              isActive ? 'bg-orange-50 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400 font-semibold' : 'text-gray-600 dark:text-dk-text hover:text-gray-900 dark:hover:text-dk-text hover:bg-gray-50 dark:hover:bg-dk-raised/80'
            }`;

            if (child.action) {
              return (
                <button key={child.key || child.path} type="button" onClick={() => handleAction(child)} className={baseClass}>
                  {child.icon && <child.icon className="w-4 h-4 text-gray-400 shrink-0" />}
                  <span>{displayName}</span>
                </button>
              );
            }

            if (child.external) {
              return (
                <a
                  key={child.key || child.path}
                  href={child.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={onClose}
                  className={baseClass}
                >
                  {child.icon && <child.icon className="w-4 h-4 text-gray-400 shrink-0" />}
                  <span>{displayName}</span>
                </a>
              );
            }

            return (
              <NavLink
                key={child.key || child.path}
                to={child.path}
                end={child.end}
                onClick={onClose}
                className={() => baseClass}
              >
                {child.icon && <child.icon className="w-4 h-4 text-gray-400 shrink-0" />}
                <span>{displayName}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

// ── Sidebar Component ───────────────────────────────────────────────────────

const SIDEBAR_SIMPLE_MODE_KEY = 'founder_ai_sidebar_simple_mode';

// Từ khoá đời thường giúp người dùng low-tech tìm đúng tính năng dù không nhớ tên mục
const MENU_SYNONYMS = {
  home: 'trang chu tong quan home',
  ai_assistant: 'tro ly ai chat hoi tao giup',
  inbox: 'hop thu tin nhan khach hoi tra loi inbox',
  customers: 'khach hang danh ba crm the tag',
  campaign_management: 'chien dich gui tin zalo email lich hen',
  html_pages: 'trang ban hang landing page web',
  landing_pages: 'trang ban hang landing page web',
  forms: 'bieu mau form dat lich dang ky',
  dashboard: 'bao cao marketing doanh thu thong ke',
  products: 'san pham khoa hoc gia ban',
  channel_management: 'kenh ket noi zalo email facebook telegram whatsapp',
  email_templates: 'thu vien noi dung mau tin email zalo',
  media_library: 'thu vien anh tep media',
  employees: 'nhan vien phan quyen doi ngu',
  billing: 'goi dich vu nap luot thanh toan hoa don',
  ai_profile: 'ho so doanh nghiep thuong hieu giong van',
};

const Sidebar = ({ isOpen, isMobile, onClose, onToggle, topOffset = 0 }) => {
  const { t, locale } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  const navRef = useRef(null);
  useScrollPersistence('founder_sidebar_scroll', navRef);

  const { user, activeContext } = useAuthStore();
  const isSuperAdmin = user?.role === 'admin';
  const [adminMenuCategories, setAdminMenuCategories] = useState(null);
  const [appMenuLinks, setAppMenuLinks] = useState([]);
  const [adminFilter, setAdminFilter] = useState('');
  const menuItems = isSuperAdmin
    ? groupSuperAdminMenuItems(
      superAdminMenuItems(t),
      locale,
      adminMenuCategories,
      HiOutlineCollection
    )
    : groupAppMenuItems(
      [...userMenuItems(t), ...buildAppLinkMenuItems(appMenuLinks, locale)],
      locale,
      adminMenuCategories,
      HiOutlineCollection
    );
  const isEmployeeCtx = activeContext?.type === 'employee';
  const ctxPermissions = activeContext?.permissions || {};

  const [floatingItem, setFloatingItem] = useState(null);
  const [hoverExpanded, setHoverExpanded] = useState(false);
  const hoverTimerRef = useRef(null);

  useEffect(() => () => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
  }, []);

  const handleMouseEnterSidebar = () => {
    if (isMobile || isSuperAdmin || isOpen) return;
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    setHoverExpanded(true);
  };

  const handleMouseLeaveSidebar = () => {
    if (isMobile || isSuperAdmin || isOpen) return;
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = setTimeout(() => {
      setHoverExpanded(false);
    }, 100);
  };

  // Trạng thái hiển thị mở rộng: trên Desktop User, mở khi được ghim (isOpen) HOẶC khi đang rê chuột (hoverExpanded)
  const isVisuallyOpen = isMobile ? isOpen : (isOpen || (!isSuperAdmin && hoverExpanded));
  const isHoverOverlay = !isSuperAdmin && !isMobile && !isOpen && hoverExpanded;

  const filterItem = (item) => {
    if (item.hideInProd && import.meta.env.MODE === 'production') return false;
    if (item.flag && import.meta.env[item.flag] !== 'true') return false;
    if (item.ownerOnly && isEmployeeCtx) return false;
    if (item.permission && isEmployeeCtx) {
      return item.permission.some((p) => ctxPermissions[p] === true);
    }
    return true;
  };

  const isParentActive = (item) => {
    if (!item.children) return false;
    return item.children.some((child) => {
      if (child.external || !child.path) return false;
      const [childBasePath, childQuery] = child.path.split('?');
      if (childQuery) {
        return location.pathname === childBasePath && location.search.includes(childQuery);
      }
      if (childBasePath === '/app/billing') {
        return location.pathname === '/app/billing' && !location.search.includes('tab=orders');
      }
      if (child.end) return location.pathname === childBasePath;
      return location.pathname === childBasePath || location.pathname.startsWith(childBasePath + '/');
    })
      // PR-1 (PLAN_MENU_CHUYEN_MUC_APP_2026-09-12, việc 4) — so theo `key` chuyên mục thay vì
      // tên đã dịch: super admin đổi tên "Chiến dịch" (PR-2) không còn làm hỏng highlight khi
      // ở /app/campaigns/:id/builder (route không nằm trong children vì :id động).
      || (item.key === 'app-category-campaigns' && CAMPAIGN_DETAIL_PATH.test(location.pathname));
  };

  const applyLayoutCategories = (rawCats, rawLinks) => {
    const cats = Array.isArray(rawCats) ? rawCats : [];
    const linksList = Array.isArray(rawLinks) ? rawLinks : [];
    setAdminMenuCategories(cats);
    setAppMenuLinks(linksList);
    const items = isSuperAdmin
      ? groupSuperAdminMenuItems(superAdminMenuItems(t), locale, cats, HiOutlineCollection)
      : groupAppMenuItems(
        [...userMenuItems(t), ...buildAppLinkMenuItems(linksList, locale)],
        locale,
        cats,
        HiOutlineCollection
      );
    const visible = items
      .map((item) => {
        if (!item.children) return item;
        return { ...item, children: item.children.filter(filterItem) };
      })
      .filter((item) => filterItem(item) && (!item.children || item.children.length > 0));
    const activeParent = visible.find((item) => item.children && isParentActive(item));
    if (activeParent) {
      const activeKey = getMenuItemKey(activeParent);
      setExpandedGroupKeys((prev) => {
        if (prev.has(activeKey)) return prev;
        const next = new Set(prev);
        next.add(activeKey);
        return next;
      });
    }
  };

  const applyLayoutCategoriesRef = useRef(applyLayoutCategories);
  applyLayoutCategoriesRef.current = applyLayoutCategories;

  useEffect(() => {
    let isMounted = true;
    if (isSuperAdmin) {
      adminMenuApiService.getLayout()
        .then((response) => {
          if (isMounted) applyLayoutCategoriesRef.current(response.data?.data?.categories || [], []);
        })
        .catch((error) => {
          // Sidebar must remain usable while a new backend migration is rolling
          // out or if the layout endpoint is temporarily unavailable.
          console.warn('[Sidebar] Falling back to default admin menu:', error?.message);
        });

      const handleLayoutUpdated = (event) => {
        if (Array.isArray(event.detail?.categories)) {
          setFloatingItem(null);
          // Review Claude 13/09: tính lại nhóm đang mở theo route hiện tại thay vì đóng hết —
          // super admin vừa lưu bố cục xong không bị mất dấu mình đang đứng ở nhóm nào (cùng
          // luật với PR-3: nhóm chứa trang đang mở luôn mở).
          applyLayoutCategoriesRef.current(event.detail.categories, []);
        }
      };
      window.addEventListener(ADMIN_MENU_LAYOUT_UPDATED_EVENT, handleLayoutUpdated);
      return () => {
        isMounted = false;
        window.removeEventListener(ADMIN_MENU_LAYOUT_UPDATED_EVENT, handleLayoutUpdated);
      };
    }

    // PR-2: Đọc cấu hình menu app của khách qua GET /api/users/app-menu-layout lúc mount.
    // Giữ .catch() fallback về mặc định; không phát / lắng nghe sự kiện live update cho khách.
    adminMenuApiService.getUserAppMenuLayout()
      .then((response) => {
        if (isMounted) {
          applyLayoutCategoriesRef.current(response.data?.data?.categories || [], response.data?.data?.links || []);
        }
      })
      .catch((error) => {
        console.warn('[Sidebar] Falling back to default app menu:', error?.message);
      });

    return () => {
      isMounted = false;
    };
  }, [isSuperAdmin]);

  const handleNavClose = () => {
    setFloatingItem(null);
    setHoverExpanded(false);
    if (isMobile && onClose) onClose();
  };

  const isDesktopExpanded = !isMobile && isVisuallyOpen;

  const [simpleMode, setSimpleMode] = useState(() => {
    if (import.meta.env.VITEST) return false;
    try {
      const saved = localStorage.getItem(SIDEBAR_SIMPLE_MODE_KEY);
      if (saved === '0') return false;
      if (saved === '1') return true;
      return true;
    } catch {
      return true;
    }
  });

  const toggleSimpleMode = () => {
    setSimpleMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_SIMPLE_MODE_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const fullVisibleMenuItems = menuItems
    .map((item) => {
      if (!item.children) return item;
      return { ...item, children: item.children.filter(filterItem) };
    })
    .filter((item) => filterItem(item) && (!item.children || item.children.length > 0));

  const visibleMenuItems = (() => {
    if (isSuperAdmin || !simpleMode) return fullVisibleMenuItems;
    const allLeaves = [];
    for (const item of fullVisibleMenuItems) {
      if (item.children) {
        for (const child of item.children) allLeaves.push(child);
      } else {
        allLeaves.push(item);
      }
    }
    const dailyOrder = ['home', 'ai_assistant', 'inbox', 'campaign_management', 'customers'];
    const toolsOrder = ['html_pages', 'landing_pages', 'forms', 'dashboard'];
    const dailyItems = dailyOrder
      .map((k) => allLeaves.find((l) => l.key === k))
      .filter(Boolean)
      .map((l, idx) => (idx === 0 ? { ...l, _sectionHeader: 'Hằng ngày' } : l));
    const toolItems = toolsOrder
      .map((k) => allLeaves.find((l) => l.key === k))
      .filter(Boolean)
      .map((l, idx) => (idx === 0 ? { ...l, _sectionHeader: 'Công cụ' } : l));
    const pickedKeys = new Set([...dailyItems, ...toolItems].map((i) => i.key));
    const currentExtras = allLeaves.filter((child) => {
      if (pickedKeys.has(child.key)) return false;
      const basePath = child.path ? child.path.split('?')[0] : '';
      return Boolean(basePath) && (
        location.pathname === basePath
        || (!child.end && location.pathname.startsWith(`${basePath}/`))
      );
    });
    const combined = [...dailyItems, ...toolItems, ...currentExtras];
    return combined.length > 0 ? combined : fullVisibleMenuItems;
  })();

  const [expandedGroupKeys, setExpandedGroupKeys] = useState(() => {
    const activeParent = visibleMenuItems.find((item) => item.children && isParentActive(item));
    return new Set(activeParent ? [getMenuItemKey(activeParent)] : []);
  });

  useEffect(() => {
    setFloatingItem(null);
    const activeParent = visibleMenuItems.find((item) => item.children && isParentActive(item));
    if (activeParent) {
      const activeKey = getMenuItemKey(activeParent);
      setExpandedGroupKeys((prev) => {
        if (prev.has(activeKey)) return prev;
        const next = new Set(prev);
        next.add(activeKey);
        return next;
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, location.search]);

  const handleParentClick = (item) => {
    const itemKey = getMenuItemKey(item);
    if (isDesktopExpanded || isMobile) {
      if (item.children) {
        setExpandedGroupKeys((prev) => {
          const next = new Set(prev);
          if (next.has(itemKey)) {
            next.delete(itemKey);
          } else {
            next.add(itemKey);
          }
          return next;
        });
      } else {
        navigate(item.path);
        handleNavClose();
      }
    } else {
      if (item.children) {
        setFloatingItem((prev) => (prev && getMenuItemKey(prev) === itemKey ? null : item));
      } else {
        navigate(item.path);
      }
    }
  };

  const avatarInitial = (user?.fullName?.[0] || user?.username?.[0] || 'U').toUpperCase();

  const renderChildItems = (children) => {
    return children.map((child) => {
      const isBuilderPage = CAMPAIGN_DETAIL_PATH.test(location.pathname);
      const [childBasePath, childQuery] = (child.path || '').split('?');
      let isActiveChild = false;
      if (!child.external && child.path) {
        if (child.path === '/app/campaigns/new') {
          isActiveChild = isBuilderPage || location.pathname === '/app/campaigns/new';
        } else if (childQuery) {
          isActiveChild = location.pathname === childBasePath && location.search.includes(childQuery);
        } else if (childBasePath === '/app/billing') {
          isActiveChild = location.pathname === '/app/billing' && !location.search.includes('tab=orders');
        } else if (child.end) {
          isActiveChild = location.pathname === childBasePath;
        } else {
          isActiveChild = location.pathname === childBasePath || location.pathname.startsWith(childBasePath + '/');
        }
      }
      const displayName = child.path === '/app/campaigns/new' && isBuilderPage && location.pathname !== '/app/campaigns/new'
        ? t('sidebar.editCampaign')
        : child.name;
      const baseClassName = isSuperAdmin
        ? `relative w-full flex items-center gap-2.5 py-1.5 px-2.5 text-[13px] rounded-lg transition-all ${
            isActiveChild
              ? 'bg-primary-50/90 text-primary-700 dark:bg-primary-500/15 dark:text-primary-300 font-semibold before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-0.5 before:bg-primary-500 before:rounded-r'
              : 'text-gray-600 dark:text-dk-text2 hover:text-gray-900 dark:hover:text-dk-text hover:bg-gray-100/80 dark:hover:bg-dk-raised/60'
          }`
        : `w-[calc(100%-18px)] flex items-center gap-2 py-1.5 pl-3 pr-2 text-[13px] ml-[18px] border-l-2 rounded-r-lg transition-colors ${
            isActiveChild
              ? 'border-l-orange-500 text-orange-600 dark:text-orange-400 font-medium bg-orange-50 dark:bg-orange-950/40'
              : 'border-l-gray-200 dark:border-l-dk-border text-gray-600 dark:text-dk-text2 hover:text-gray-900 dark:hover:text-dk-text hover:bg-gray-50 dark:hover:bg-dk-raised/40 hover:border-l-gray-300 dark:hover:border-l-dk-border-strong'
          }`;

      if (child.action === 'openCreateCampaignModal') {
        return (
          <button
            key={child.key || child.path}
            type="button"
            data-menu-level="item"
            onClick={() => { navigate('/app/campaigns', { state: { openCreateCampaignModal: true } }); handleNavClose(); }}
            className={`${baseClassName} text-left`}
          >
            {child.icon && <child.icon className={`w-4 h-4 shrink-0 ${isActiveChild ? 'text-orange-600 dark:text-orange-400' : 'text-gray-400 dark:text-dk-muted'}`} />}
            <span>{displayName}</span>
          </button>
        );
      }
      if (child.action === 'openCreateEmployeeModal') {
        return (
          <button
            key={child.key || child.path}
            type="button"
            data-menu-level="item"
            onClick={() => { navigate('/app/settings/employees', { state: { openCreateEmployeeModal: true } }); handleNavClose(); }}
            className={`${baseClassName} text-left`}
          >
            {child.icon && <child.icon className={`w-4 h-4 shrink-0 ${isActiveChild ? 'text-orange-600 dark:text-orange-400' : 'text-gray-400 dark:text-dk-muted'}`} />}
            <span>{displayName}</span>
          </button>
        );
      }

      if (child.external) {
        return (
          <a
            key={child.key || child.path}
            href={child.url}
            target="_blank"
            rel="noopener noreferrer"
            data-menu-level="item"
            onClick={handleNavClose}
            className={baseClassName}
          >
            {child.icon && <child.icon className="w-4 h-4 shrink-0 text-gray-400 dark:text-dk-muted" />}
            <span>{displayName}</span>
          </a>
        );
      }

      return (
        <NavLink
          key={child.key || child.path}
          to={child.path}
          end={child.end}
          data-menu-level="item"
          aria-current={isActiveChild ? 'page' : undefined}
          onClick={handleNavClose}
          className={() => baseClassName}
        >
          {child.icon && <child.icon className={`w-4 h-4 shrink-0 ${isActiveChild ? 'text-orange-600 dark:text-orange-400' : 'text-gray-400 dark:text-dk-muted'}`} />}
          <span>{displayName}</span>
        </NavLink>
      );
    });
  };

  const sidebarWidth = isMobile ? 280 : (isVisuallyOpen ? (isSuperAdmin ? 236 : 228) : 60);
  const mobileHidden = isMobile && !isOpen;
  const normalizedFilter = adminFilter.trim().toLowerCase();
  const matchesFilterText = (entry) => {
    if (!normalizedFilter) return true;
    const name = String(entry?.name || '').toLowerCase();
    const synonyms = MENU_SYNONYMS[entry?.key] || '';
    return name.includes(normalizedFilter) || synonyms.includes(normalizedFilter);
  };
  // Khi người dùng gõ ô tìm kiếm, tự động tìm trên TOÀN BỘ tính năng (kể cả đang ở chế độ 6 mục chính)
  const filterBaseItems = normalizedFilter ? fullVisibleMenuItems : visibleMenuItems;
  const displayedMenuItems = normalizedFilter
    ? filterBaseItems
        .map((item) => {
          if (!item.children) {
            return matchesFilterText(item) ? item : null;
          }
          if (matchesFilterText(item)) {
            return item;
          }
          const matchedChildren = item.children.filter((c) => matchesFilterText(c));
          return matchedChildren.length > 0 ? { ...item, children: matchedChildren } : null;
        })
        .filter(Boolean)
    : visibleMenuItems;

  return (
    <>
      {/* Backdrop */}
      {floatingItem && (
        <div className="fixed inset-0 z-40" onClick={() => setFloatingItem(null)} />
      )}

      {/* Floating submenu panel (chỉ dùng cho Super Admin khi thu gọn) */}
      {floatingItem && isSuperAdmin && !isDesktopExpanded && (
        <SubmenuPanel item={floatingItem} onClose={() => setFloatingItem(null)} />
      )}

      <aside
        onMouseEnter={handleMouseEnterSidebar}
        onMouseLeave={handleMouseLeaveSidebar}
        className={`fixed left-0 h-full ${isSuperAdmin ? 'bg-white border-gray-200' : 'bg-[#F7F3EC] border-[#ECE6DC]'} dark:bg-dk-bg border-r dark:border-dk-border z-50 flex flex-col transition-all duration-200 ease-out ${isHoverOverlay ? 'shadow-[12px_0_32px_-12px_rgba(0,0,0,0.28)]' : ''} ${isMobile ? 'top-0' : ''} ${mobileHidden ? '-translate-x-full' : 'translate-x-0'}`}
        style={{
          width: sidebarWidth,
          top: isMobile ? 0 : topOffset,
          height: isMobile ? '100%' : `calc(100vh - ${topOffset}px)`,
        }}
      >
        {/* Mobile: show close button only */}
        {isMobile && (
          <div className="h-12 flex items-center px-4 shrink-0">
            <button onClick={onClose} className="ml-auto p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-dk-raised transition-colors shrink-0" aria-label={t('sidebar.closeMenu')}>
              <HiOutlineX className="w-5 h-5 text-gray-500 dark:text-dk-text2" />
            </button>
          </div>
        )}

        {/* Chỉ hiện ô lọc danh mục cho Super Admin (User đã có Tìm nhanh Ctrl+K duy nhất ở Topbar) */}
        {isSuperAdmin && (isOpen || isMobile) && (
          <div className="px-3 pt-3 pb-1 shrink-0">
            <div className="relative">
              <HiOutlineSearch className="w-3.5 h-3.5 text-[#8A8177] dark:text-dk-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={adminFilter}
                onChange={(e) => setAdminFilter(e.target.value)}
                placeholder={locale === 'en' ? 'Filter menu...' : 'Lọc danh mục...'}
                aria-label={locale === 'en' ? 'Filter menu' : 'Tìm nhanh tính năng'}
                className="w-full h-8 pl-8 pr-7 text-xs rounded-full bg-white dark:bg-dk-inset border border-[#E5DDD0] dark:border-dk-border text-[#2C2825] dark:text-dk-text placeholder-[#8A8177] dark:placeholder-dk-muted focus:outline-none focus:border-[#E85A1B] focus:ring-2 focus:ring-[#E85A1B]/15"
              />
              {adminFilter && (
                <button
                  type="button"
                  onClick={() => setAdminFilter('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-dk-text"
                  aria-label="Clear filter"
                >
                  <HiOutlineX className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Navigation */}
        <TooltipProvider delayDuration={180}>
        <nav ref={navRef} className={`flex-1 overflow-y-auto py-2.5 min-h-0 ${isVisuallyOpen || isMobile ? 'px-3' : 'px-2'}`}>
          <div className="flex flex-col gap-1">
            {displayedMenuItems.map((item) => {
              const itemKey = getMenuItemKey(item);

              if (!isVisuallyOpen && !isMobile) {
                const isItemActive = item.external
                  ? false
                  : item.children
                  ? isParentActive(item)
                  : (item.end ? location.pathname === item.path : (location.pathname === item.path || location.pathname.startsWith(item.path + '/')));
                const isFloatingOpen = floatingItem && getMenuItemKey(floatingItem) === itemKey;
                const iconButtonClassName = `w-full flex items-center justify-center rounded-xl py-2.5 transition-all ${
                  isFloatingOpen
                    ? 'bg-white dark:bg-orange-950/60 text-[#E85A1B] dark:text-orange-400 border border-[#ECE6DC] dark:border-orange-800/60 shadow-sm'
                    : isItemActive
                    ? isSuperAdmin
                      ? 'bg-orange-50 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400'
                      : 'bg-white dark:bg-dk-surface text-[#E85A1B] dark:text-orange-400 border border-[#ECE6DC] dark:border-dk-border shadow-sm'
                    : 'text-[#78716C] dark:text-dk-text2 hover:bg-[#F3EFE8] dark:hover:bg-dk-raised/60 hover:text-[#2C2825] dark:hover:text-dk-text'
                }`;

                if (item.external) {
                  return (
                    <Tooltip key={itemKey}>
                      <TooltipTrigger asChild>
                        <a href={item.url} target="_blank" rel="noopener noreferrer" title={item.name} className={iconButtonClassName}>
                          <item.icon className="w-5 h-5 flex-shrink-0" />
                        </a>
                      </TooltipTrigger>
                      <TooltipContent side="right">{item.name}</TooltipContent>
                    </Tooltip>
                  );
                }

                return (
                  <Tooltip key={itemKey}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => handleParentClick(item)}
                        title={item.name}
                        className={iconButtonClassName}
                      >
                        <item.icon className="w-5 h-5 flex-shrink-0" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="right">{item.name}</TooltipContent>
                  </Tooltip>
                );
              }

              if (item.children) {
                const isGroupActive = isParentActive(item);
                const isExpanded = Boolean(normalizedFilter) || expandedGroupKeys.has(itemKey);

                return (
                  <div key={itemKey} className={isSuperAdmin ? 'mb-0.5' : undefined}>
                    <button
                      type="button"
                      onClick={() => handleParentClick(item)}
                      title={item.name}
                      data-menu-level="group"
                      data-active={isGroupActive ? 'true' : 'false'}
                      aria-expanded={isExpanded}
                      className={`w-full flex items-center rounded-xl transition-all relative ${
                        isSuperAdmin
                          ? `py-1.5 px-2 text-[12px] font-semibold gap-2 ${
                              isGroupActive
                                ? 'text-primary-700 dark:text-primary-300 bg-primary-50/50 dark:bg-primary-500/10'
                                : 'text-gray-600 dark:text-dk-text2 hover:text-gray-900 dark:hover:text-dk-text hover:bg-gray-50 dark:hover:bg-dk-raised/50'
                            }`
                          : `py-2 px-3 text-[11px] font-semibold uppercase tracking-wider ${
                              isGroupActive
                                ? 'text-gray-900 dark:text-dk-text before:absolute before:left-0 before:top-2 before:bottom-2 before:w-1 before:bg-orange-500 before:rounded-r'
                                : 'text-gray-500 dark:text-dk-text2 hover:text-gray-900 dark:hover:text-dk-text hover:bg-gray-50 dark:hover:bg-dk-raised/50'
                            }`
                      }`}
                    >
                      {isSuperAdmin ? (
                        <span
                          className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                            isGroupActive
                              ? 'bg-primary-100 dark:bg-primary-500/20 text-primary-600 dark:text-primary-400'
                              : 'bg-gray-100/90 dark:bg-dk-raised text-gray-500 dark:text-dk-text2'
                          }`}
                        >
                          <item.icon className="w-3.5 h-3.5" />
                        </span>
                      ) : (
                        <item.icon className={`w-4 h-4 flex-shrink-0 mr-2.5 ${isGroupActive ? 'text-orange-500 dark:text-orange-400' : 'text-gray-400 dark:text-dk-muted'}`} />
                      )}
                      <span className="truncate flex-1 text-left">{item.name}</span>
                      <HiOutlineChevronRight
                        className={`w-3.5 h-3.5 text-gray-400 dark:text-dk-muted shrink-0 ml-auto transition-transform duration-200 ${
                          isExpanded ? 'rotate-90' : ''
                        }`}
                      />
                    </button>

                    {/* Inline submenu (expanded sidebar or mobile) */}
                    {isExpanded && (
                      <div
                        className={
                          isSuperAdmin
                            ? 'mt-1 ml-3 pl-2.5 border-l border-gray-200/80 dark:border-dk-border/70 flex flex-col gap-0.5'
                            : 'mt-1 flex flex-col gap-0.5'
                        }
                      >
                        {renderChildItems(item.children)}
                      </div>
                    )}
                  </div>
                );
              }

              const isLeafActive = item.external
                ? false
                : item.end
                ? location.pathname === item.path
                : (location.pathname === item.path || location.pathname.startsWith(item.path + '/'));

              if (item.external) {
                return (
                  <div key={itemKey}>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={item.name}
                      data-menu-level="item"
                      className="w-full flex items-center rounded-xl py-2 px-3 text-[13px] transition-colors text-gray-600 dark:text-dk-text hover:text-gray-900 dark:hover:text-dk-text hover:bg-gray-50 dark:hover:bg-dk-raised/50"
                    >
                      <item.icon className="w-4 h-4 flex-shrink-0 mr-2.5 text-gray-400 dark:text-dk-muted" />
                      <span className="flex-1 text-left truncate">{item.name}</span>
                    </a>
                  </div>
                );
              }

              return (
                <div key={itemKey} className="relative">
                  {item._sectionHeader && (isVisuallyOpen || isMobile) && (
                    <p className={`px-3 text-[10px] font-bold uppercase tracking-[0.08em] text-[#8A8177] dark:text-dk-muted ${item._sectionHeader === 'Công cụ' ? 'mt-4 mb-1.5' : 'mt-1 mb-1.5'}`}>
                      {item._sectionHeader}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => handleParentClick(item)}
                    title={item.name}
                    data-menu-level="item"
                    aria-current={isLeafActive ? 'page' : undefined}
                    className={`relative w-full flex items-center rounded-xl py-2 px-3 text-[13px] transition-colors ${
                      isLeafActive
                        ? isSuperAdmin
                          ? 'text-orange-600 dark:text-orange-400 font-semibold'
                          : 'text-[#2C2825] dark:text-dk-text font-semibold'
                        : 'text-[#57514A] dark:text-dk-text hover:text-[#2C2825] dark:hover:text-dk-text hover:bg-[#F3EFE8]/80 dark:hover:bg-dk-raised/50'
                    }`}
                  >
                    {isLeafActive && (
                      <SlidingActivePill
                        layoutId={isSuperAdmin ? 'admin-sidebar-active-pill' : 'user-sidebar-active-pill'}
                        className={
                          isSuperAdmin
                            ? 'bg-orange-50 dark:bg-orange-950/40'
                            : 'bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border shadow-[0_2px_8px_-4px_rgba(44,40,37,0.12)]'
                        }
                      />
                    )}
                    <item.icon className={`relative z-10 w-4 h-4 flex-shrink-0 mr-2.5 transition-colors ${isLeafActive ? 'text-[#E85A1B] dark:text-orange-400' : 'text-[#8A8177] dark:text-dk-muted'}`} />
                    <span className="relative z-10 flex-1 text-left truncate">{item.name}</span>
                  </button>
                </div>
              );
            })}
            {visibleMenuItems.length === 0 && (
              <div className={`py-8 text-center text-gray-400 dark:text-dk-muted text-xs ${isVisuallyOpen || isMobile ? 'px-2' : 'hidden'}`}>
                {t('employee.noPermissionsAssigned')}
              </div>
            )}
          </div>
        </nav>
        </TooltipProvider>

        {/* Footer */}
        <div className="p-2.5 shrink-0 space-y-1.5">
          {!isSuperAdmin && (isVisuallyOpen || isMobile) && fullVisibleMenuItems.length > 0 && (
            <button
              type="button"
              onClick={toggleSimpleMode}
              data-testid="sidebar-simple-mode-toggle"
              className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-[#ECE6DC] dark:border-dk-border bg-white/80 dark:bg-dk-raised px-3 py-1.5 text-xs font-medium text-[#57514A] dark:text-dk-text2 hover:border-[#E85A1B]/50 hover:text-[#E85A1B] transition-colors"
            >
              <HiOutlineChevronDown className={`w-3.5 h-3.5 transition-transform ${simpleMode ? '' : 'rotate-180'}`} />
              <span>{simpleMode ? 'Kênh & Cài đặt khác' : 'Thu gọn menu chính'}</span>
            </button>
          )}
          {isMobile ? (
            <NavLink
              to={isSuperAdmin ? '/admin' : '/app/settings/ai-profile'}
              className={({ isActive }) =>
                `flex items-center rounded-xl py-2 px-3 transition-colors ${isActive ? 'bg-[#FFF4EE] dark:bg-orange-950/40 text-[#E85A1B] dark:text-orange-400' : 'text-gray-400 dark:text-dk-text2 hover:bg-gray-50 dark:hover:bg-dk-raised/50 hover:text-gray-900 dark:hover:text-dk-text'}`
              }
              onClick={handleNavClose}
            >
              <div className={`w-8 h-8 rounded-full ${isSuperAdmin ? 'bg-[#E85A1B]' : 'bg-[#E85A1B]'} flex items-center justify-center shrink-0`}>
                <span className="text-white font-semibold text-[11px] leading-none">{avatarInitial}</span>
              </div>
              <div className="ml-2.5 flex flex-col min-w-0">
                <span className="text-[13px] font-semibold text-gray-900 dark:text-dk-text truncate">{user?.fullName || user?.username}</span>
                <span className="text-[11px] text-gray-400 dark:text-dk-text2 capitalize">{isSuperAdmin ? t('sidebar.superAdmin') : activeContext?.type === 'employee' ? t('sidebar.employee') : t('sidebar.owner')}</span>
              </div>
            </NavLink>
          ) : (
            <button
              type="button"
              onClick={() => {
                setHoverExpanded(false);
                onToggle?.();
              }}
              title={isOpen ? 'Bỏ ghim (rê chuột để mở)' : 'Ghim mở cố định'}
              className={`w-full flex items-center rounded-xl py-2 text-[#78716C] dark:text-dk-text2 hover:bg-[#EFEAE1] dark:hover:bg-dk-raised/60 hover:text-[#2C2825] dark:hover:text-dk-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E85A1B]/40 transition-colors ${
                isVisuallyOpen ? 'justify-between px-3 border-t border-[#ECE6DC] dark:border-dk-border pt-2.5' : 'justify-center'
              }`}
            >
              {isVisuallyOpen ? (
                <>
                  <span className="text-xs font-medium truncate">
                    {isOpen ? 'Bỏ ghim sidebar' : 'Ghim mở cố định'}
                  </span>
                  {isOpen ? (
                    <HiOutlineChevronLeft className="w-4 h-4 shrink-0 text-[#E85A1B]" />
                  ) : (
                    <HiOutlineChevronRight className="w-4 h-4 shrink-0" />
                  )}
                </>
              ) : (
                <HiOutlineChevronRight className="w-5 h-5" />
              )}
            </button>
          )}
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
