import { useState, useRef, useEffect } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../../stores/authStore';
import { useScrollPersistence } from '../../../hooks/useScrollPersistence';
import { useI18n } from '../../../i18n';
import {
  HiOutlineCollection,
  HiOutlineChevronLeft,
  HiOutlineChevronRight,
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
  AVATAR_STYLES,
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
    <div className="fixed left-[44px] w-56 bg-white dark:bg-dk-surface shadow-2xl z-50 flex flex-col rounded-r-2xl border border-gray-200 dark:border-dk-border border-l-0"
      style={{ top: 44, height: 'calc(100vh - 44px)' }}>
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
const CORE_SIMPLE_MENU_KEYS = new Set([
  'home',
  'ai_assistant',
  'inbox',
  'campaign_management',
  'customers',
  'channel_management',
]);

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
    if (isMobile && onClose) onClose();
  };

  const isDesktopExpanded = !isMobile && isOpen;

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
    const flatLeaves = [];
    for (const item of fullVisibleMenuItems) {
      if (item.children) {
        for (const child of item.children) {
          const basePath = child.path ? child.path.split('?')[0] : '';
          const isCurrent = Boolean(basePath) && (
            location.pathname === basePath
            || (!child.end && location.pathname.startsWith(`${basePath}/`))
          );
          if (CORE_SIMPLE_MENU_KEYS.has(child.key) || isCurrent) {
            flatLeaves.push(child);
          }
        }
      } else if (CORE_SIMPLE_MENU_KEYS.has(item.key)) {
        flatLeaves.push(item);
      }
    }
    return flatLeaves.length > 0 ? flatLeaves : fullVisibleMenuItems;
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

  const avatarGradient = AVATAR_STYLES[user?.role] || AVATAR_STYLES['user'];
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
              : 'border-l-gray-200 dark:border-l-slate-800 text-gray-600 dark:text-dk-text2 hover:text-gray-900 dark:hover:text-dk-text hover:bg-gray-50 dark:hover:bg-dk-raised/40 hover:border-l-gray-300 dark:hover:border-l-slate-700'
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

  const sidebarWidth = isMobile ? 280 : (isOpen ? (isSuperAdmin ? 236 : 220) : 44);
  const mobileHidden = isMobile && !isOpen;
  const normalizedAdminFilter = isSuperAdmin ? adminFilter.trim().toLowerCase() : '';
  const displayedMenuItems = normalizedAdminFilter
    ? visibleMenuItems
        .map((item) => {
          if (!item.children) {
            return item.name?.toLowerCase().includes(normalizedAdminFilter) ? item : null;
          }
          if (item.name?.toLowerCase().includes(normalizedAdminFilter)) {
            return item;
          }
          const matchedChildren = item.children.filter((c) =>
            c.name?.toLowerCase().includes(normalizedAdminFilter)
          );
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

      {/* Floating submenu panel (for collapsed sidebar) */}
      {floatingItem && !isDesktopExpanded && (
        <SubmenuPanel item={floatingItem} onClose={() => setFloatingItem(null)} />
      )}

      <aside
        className={`fixed left-0 h-full ${isSuperAdmin ? 'bg-white border-gray-200' : 'bg-[#FBF8F3] border-[#ECE6DC]'} dark:bg-dk-bg border-r dark:border-dk-border z-50 flex flex-col transition-all duration-300 ${isMobile ? 'top-0' : ''} ${mobileHidden ? '-translate-x-full' : 'translate-x-0'}`}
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

        {/* Navigation */}
        <TooltipProvider delayDuration={180}>
        <nav ref={navRef} className={`flex-1 overflow-y-auto py-3 min-h-0 ${isOpen || isMobile ? 'px-3' : 'px-2'}`}>
          {isSuperAdmin && (isOpen || isMobile) && (
            <div className="mb-2.5 relative">
              <HiOutlineSearch className="w-3.5 h-3.5 text-gray-400 dark:text-dk-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={adminFilter}
                onChange={(e) => setAdminFilter(e.target.value)}
                placeholder={locale === 'en' ? 'Filter menu...' : 'Lọc danh mục...'}
                aria-label={locale === 'en' ? 'Filter menu' : 'Lọc danh mục'}
                className="w-full h-8 pl-8 pr-7 text-xs rounded-lg bg-gray-50 dark:bg-dk-inset border border-gray-200/80 dark:border-dk-border text-gray-700 dark:text-dk-text placeholder-gray-400 dark:placeholder-dk-muted focus:outline-none focus:border-primary-400 focus:ring-1 focus:ring-primary-400/30"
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
          )}
          <div className="flex flex-col gap-1">
            {displayedMenuItems.map((item) => {
              const itemKey = getMenuItemKey(item);

              if (!isOpen && !isMobile) {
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
                const isExpanded = Boolean(normalizedAdminFilter) || expandedGroupKeys.has(itemKey);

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
                <div key={itemKey}>
                  <button
                    type="button"
                    onClick={() => handleParentClick(item)}
                    title={item.name}
                    data-menu-level="item"
                    aria-current={isLeafActive ? 'page' : undefined}
                    className={`w-full flex items-center rounded-full py-2 px-3 text-[13px] transition-colors ${
                      isLeafActive
                        ? isSuperAdmin
                          ? 'bg-orange-50 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400 font-medium'
                          : 'bg-white dark:bg-dk-surface text-[#2C2825] dark:text-dk-text font-semibold border border-[#ECE6DC] dark:border-dk-border shadow-sm'
                        : 'text-[#57514A] dark:text-dk-text hover:text-[#2C2825] dark:hover:text-dk-text hover:bg-[#F3EFE8] dark:hover:bg-dk-raised/50'
                    }`}
                  >
                    <item.icon className={`w-4 h-4 flex-shrink-0 mr-2.5 ${isLeafActive ? 'text-[#E85A1B] dark:text-orange-400' : 'text-[#8A8177] dark:text-dk-muted'}`} />
                    <span className="flex-1 text-left truncate">{item.name}</span>
                  </button>
                </div>
              );
            })}
            {visibleMenuItems.length === 0 && (
              <div className={`py-8 text-center text-gray-400 dark:text-dk-muted text-xs ${isOpen || isMobile ? 'px-2' : 'hidden'}`}>
                {t('employee.noPermissionsAssigned')}
              </div>
            )}
          </div>
        </nav>
        </TooltipProvider>

        {/* Footer */}
        <div className="p-2 shrink-0 space-y-1.5">
          {!isSuperAdmin && (isOpen || isMobile) && fullVisibleMenuItems.length > 0 && (
            <button
              type="button"
              onClick={toggleSimpleMode}
              data-testid="sidebar-simple-mode-toggle"
              className="w-full flex items-center justify-center gap-1.5 rounded-full border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-raised px-3 py-2 text-xs font-semibold text-[#57514A] dark:text-dk-text2 hover:border-[#E85A1B]/50 hover:text-[#E85A1B] transition-colors"
            >
              {simpleMode ? 'Mở rộng tất cả tính năng' : 'Thu gọn còn 5 mục chính'}
            </button>
          )}
          {isMobile ? (
            <NavLink
              to={isSuperAdmin ? '/admin' : '/app/settings/ai-profile'}
              className={({ isActive }) =>
                `flex items-center rounded-xl py-2 px-3 transition-colors ${isActive ? 'bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400' : 'text-gray-400 dark:text-dk-text2 hover:bg-gray-50 dark:hover:bg-dk-raised/50 hover:text-gray-900 dark:hover:text-dk-text'}`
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
              onClick={onToggle}
              title={isOpen ? t('sidebar.collapseMenu') : t('sidebar.expandMenu')}
              className={`w-full flex items-center rounded-xl py-2 text-gray-500 dark:text-dk-text2 hover:bg-gray-100/80 dark:hover:bg-dk-raised/60 hover:text-gray-900 dark:hover:text-dk-text transition-colors ${
                isOpen ? 'justify-between px-3 border-t border-gray-100 dark:border-dk-border pt-2.5' : 'justify-center'
              }`}
            >
              {isOpen ? (
                <>
                  <span className="text-xs font-medium">{t('sidebar.collapseMenu')}</span>
                  <HiOutlineChevronLeft className="w-4 h-4 shrink-0" />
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
