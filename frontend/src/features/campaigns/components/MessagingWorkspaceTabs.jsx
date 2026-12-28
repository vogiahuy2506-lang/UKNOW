import { Link, useInRouterContext, useLocation } from 'react-router-dom';
import { HiOutlineClock, HiOutlineTemplate, HiOutlineViewList } from 'react-icons/hi';
import { appPath } from '../../../utils/hostMode';

function TabsContent({ pathname, inRouter }) {
  const tabs = [
    {
      key: 'campaigns',
      label: 'Chiến dịch',
      to: appPath('/campaigns'),
      icon: HiOutlineViewList,
      active: pathname.endsWith('/campaigns') || pathname.endsWith('/campaigns/'),
    },
    {
      key: 'monitor',
      label: 'Giám sát hôm nay',
      to: appPath('/delivery-monitor'),
      icon: HiOutlineClock,
      active: pathname.includes('/delivery-monitor'),
    },
    {
      key: 'templates',
      label: 'Mẫu tin nhắn',
      to: appPath('/settings/templates'),
      icon: HiOutlineTemplate,
      active: pathname.includes('/settings/templates'),
    },
  ];

  return (
    <div
      data-testid="messaging-workspace-tabs"
      className="flex flex-nowrap overflow-x-auto items-center gap-1.5 pb-1"
    >
      {tabs.map(({ key, label, to, icon: Icon, active }) => {
        const cls = `inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs sm:text-sm font-semibold transition-colors ${
          active
            ? 'border-[#E85A1B] bg-[#E85A1B] text-white'
            : 'border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-surface text-[#57514A] dark:text-dk-text2 hover:border-[#E85A1B]/50 hover:text-[#181614] dark:hover:text-dk-text'
        }`;
        if (!inRouter) {
          return (
            <a key={key} href={to} className={cls}>
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </a>
          );
        }
        return (
          <Link key={key} to={to} className={cls}>
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{label}</span>
          </Link>
        );
      })}
    </div>
  );
}

function RouterAwareTabs() {
  const { pathname } = useLocation();
  return <TabsContent pathname={pathname} inRouter />;
}

/**
 * Thanh tab không gian chung "Gửi tin" — gom Chiến dịch, Giám sát hôm nay và Mẫu tin nhắn
 * thành 1 trải nghiệm liền mạch, giữ nguyên toàn bộ URL cũ.
 */
export default function MessagingWorkspaceTabs() {
  const inRouter = useInRouterContext();
  if (inRouter) return <RouterAwareTabs />;
  const fallbackPath = typeof window !== 'undefined' ? window.location.pathname : '';
  return <TabsContent pathname={fallbackPath} inRouter={false} />;
}
