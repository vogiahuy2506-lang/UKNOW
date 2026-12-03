import { HiOutlineSearch, HiOutlineX } from 'react-icons/hi';

/**
 * Thanh công cụ lọc chuẩn cho các bảng quản trị Superadmin.
 */
export default function AdminFilterToolbar({
  searchValue = '',
  onSearchChange,
  searchPlaceholder = 'Tìm kiếm...',
  chips = [],
  activeChip,
  onChipChange,
  actions,
  children,
}) {
  return (
    <div className="card p-3.5 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
        {onSearchChange && (
          <div className="relative flex-1 max-w-md">
            <HiOutlineSearch className="w-4 h-4 text-gray-400 dark:text-dk-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchValue}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="input pl-9 pr-8 py-2 text-sm w-full"
            />
            {searchValue && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Xóa tìm kiếm"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-dk-text"
              >
                <HiOutlineX className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {actions && (
          <div className="flex items-center gap-2 flex-wrap">
            {actions}
          </div>
        )}
      </div>

      {(chips.length > 0 || children) && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-gray-100 dark:border-dk-border/60">
          {chips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {chips.map((chip) => {
                const isActive = activeChip === chip.value;
                return (
                  <button
                    key={chip.value}
                    type="button"
                    onClick={() => onChipChange?.(chip.value)}
                    className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-primary-500 text-white shadow-sm'
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-dk-raised dark:text-dk-text2 dark:hover:text-dk-text'
                    }`}
                  >
                    {chip.label}
                    {chip.count != null && (
                      <span className={`ml-1.5 ${isActive ? 'text-white/90' : 'text-gray-400 dark:text-dk-muted'}`}>
                        {chip.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
          {children}
        </div>
      )}
    </div>
  );
}
