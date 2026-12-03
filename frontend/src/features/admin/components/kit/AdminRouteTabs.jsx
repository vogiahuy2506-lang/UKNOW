import { useLocation, useNavigate } from 'react-router-dom';
import { Tabs, TabsList, TabsTrigger } from '../../../../components/animate-ui/primitives/Tabs';

/**
 * Route-synced Tabs dùng Animate UI sliding pill indicator cho các Hub /admin/*.
 * @param {{ tabs: Array<{ to: string, label: string, icon?: any, end?: boolean }> }} props
 */
export default function AdminRouteTabs({ tabs = [], className = '' }) {
  const location = useLocation();
  const navigate = useNavigate();

  const activeTab =
    tabs.find((tab) =>
      tab.end ? location.pathname === tab.to : location.pathname.startsWith(tab.to),
    )?.to || tabs[0]?.to;

  return (
    <Tabs
      value={activeTab}
      onValueChange={(nextPath) => {
        if (nextPath && nextPath !== location.pathname) {
          navigate(nextPath);
        }
      }}
      className={className}
    >
      <TabsList className="flex-wrap h-auto gap-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <TabsTrigger key={tab.to} value={tab.to}>
              {Icon && <Icon className="w-4 h-4 shrink-0" />}
              <span>{tab.label}</span>
            </TabsTrigger>
          );
        })}
      </TabsList>
    </Tabs>
  );
}
