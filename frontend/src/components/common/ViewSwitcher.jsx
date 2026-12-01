import { HiOutlineViewGrid, HiOutlineViewList, HiOutlineViewBoards } from 'react-icons/hi';
import { Tabs, TabsList, TabsTrigger } from '../animate-ui/primitives/Tabs';

const VIEW_TYPES = {
  GRID: 'grid',
  LIST: 'list',
  BOARD: 'board',
};

/**
 * ViewSwitcher - Component for switching between different view types
 * Nâng cấp với Animate UI Tabs sliding pill indicator.
 */
const ViewSwitcher = ({
  currentView,
  onViewChange,
  availableViews = ['grid', 'list'],
  size = 'md',
}) => {
  const views = availableViews.map((v) => ({
    type: v,
    icon: v === 'grid' ? HiOutlineViewGrid : v === 'list' ? HiOutlineViewList : HiOutlineViewBoards,
    label: v === 'grid' ? 'Grid' : v === 'list' ? 'List' : 'Board',
  }));

  const sizeClasses = {
    sm: 'p-1',
    md: 'p-1',
    lg: 'p-1.5',
  };

  const iconSizeClasses = {
    sm: 'w-4 h-4',
    md: 'w-4 h-4',
    lg: 'w-5 h-5',
  };

  return (
    <Tabs value={currentView} onValueChange={onViewChange} className="w-auto">
      <TabsList className={`rounded-lg ${sizeClasses[size] || sizeClasses.md}`}>
        {views.map(({ type, icon: Icon, label }) => (
          <TabsTrigger
            key={type}
            value={type}
            title={label}
            aria-label={label}
            className="p-1.5 rounded-md"
            pillClassName="rounded-md"
          >
            <Icon className={iconSizeClasses[size] || iconSizeClasses.md} />
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
};

export { VIEW_TYPES };
export default ViewSwitcher;
