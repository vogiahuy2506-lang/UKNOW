import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  HiOutlineChatAlt2,
  HiOutlineClock,
  HiOutlineInbox,
  HiOutlinePaperAirplane,
  HiOutlineUsers,
} from 'react-icons/hi';
import chatbotApi from '../../features/chatbot/services/chatbotApi.service';
import { useAuthStore } from '../../stores/authStore';
import { appPath } from '../../utils/hostMode';

const getNavItems = () => [
  {
    key: 'home',
    label: 'Trợ lý',
    to: appPath('/'),
    icon: HiOutlineChatAlt2,
    match: (path) => path === '/' || path === '/app' || path === '/app/',
  },
  {
    key: 'inbox',
    label: 'Hộp thư',
    to: appPath('/settings/inbox'),
    icon: HiOutlineInbox,
    match: (path) => path.includes('/settings/inbox'),
  },
  {
    key: 'campaigns',
    label: 'Chiến dịch',
    to: appPath('/campaigns'),
    icon: HiOutlinePaperAirplane,
    match: (path) => path.startsWith('/app/campaigns') || path.startsWith('/campaigns'),
  },
  {
    key: 'monitor',
    label: 'Giám sát',
    to: appPath('/delivery-monitor'),
    icon: HiOutlineClock,
    match: (path) => path.startsWith('/app/delivery-monitor') || path.startsWith('/delivery-monitor'),
  },
  {
    key: 'customers',
    label: 'Khách hàng',
    to: appPath('/customers'),
    icon: HiOutlineUsers,
    match: (path) => path.startsWith('/app/customers') || path.startsWith('/customers'),
  },
];

/**
 * Thanh điều hướng đáy kiểu App Mobile cho người dùng low-tech trên điện thoại.
 * 5 biểu tượng đời thường + nhãn tiếng Việt rõ nghĩa + chấm báo số tin chưa đọc ở Hộp thư.
 */
export default function MobileBottomNav() {
  const { pathname } = useLocation();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const userRole = useAuthStore((s) => s.user?.role);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!isAuthenticated || userRole === 'admin') return undefined;
    let alive = true;
    (async () => {
      try {
        const res = await chatbotApi.getUnreadCount();
        const count = Number(res?.data?.data?.count ?? res?.data?.count ?? 0);
        if (alive && Number.isFinite(count) && count >= 0) {
          setUnreadCount(count);
        }
      } catch {
        // Yên lặng nếu chưa nối kênh hoặc lỗi mạng tạm thời
      }
    })();
    return () => {
      alive = false;
    };
  }, [isAuthenticated, userRole, pathname]);

  return (
    <nav
      aria-label="Điều hướng nhanh trên điện thoại"
      data-testid="mobile-bottom-nav"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      className="fixed bottom-0 inset-x-0 z-30 border-t border-[#ECE6DC] dark:border-dk-border bg-white/95 dark:bg-dk-surface/95 backdrop-blur-md lg:hidden"
    >
      <div className="grid grid-cols-5 h-16 max-w-lg mx-auto px-1">
        {getNavItems().map(({ key, label, to, icon: Icon, match }) => {
          const active = match(pathname);
          const showBadge = key === 'inbox' && unreadCount > 0;
          return (
            <Link
              key={key}
              to={to}
              className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                active
                  ? 'text-[#E85A1B] dark:text-orange-400 font-semibold'
                  : 'text-[#6B645C] dark:text-dk-text2 hover:text-[#181614] dark:hover:text-dk-text'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 -translate-x-1/2 h-0.5 w-7 rounded-full bg-[#E85A1B]"
                />
              )}
              <span className="relative inline-flex">
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                {showBadge && (
                  <span
                    data-testid="mobile-nav-unread-badge"
                    className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#E85A1B] text-white text-[9px] font-bold flex items-center justify-center leading-none"
                  >
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </span>
              <span className="truncate max-w-full px-0.5">{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
