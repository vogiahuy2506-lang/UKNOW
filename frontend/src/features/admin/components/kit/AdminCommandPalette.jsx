import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { HiOutlineSearch, HiOutlineArrowRight } from 'react-icons/hi';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '../../../../components/animate-ui/primitives/Dialog';
import { superAdminMenuItems } from '../../../../components/layout/admin/navConfig';
import { useI18n } from '../../../../i18n';

/**
 * Global Command Palette (Ctrl/Cmd + K) cho Superadmin.
 * Cho phép tìm nhanh và nhảy thẳng tới bất kỳ màn hình quản trị nào.
 */
export default function AdminCommandPalette({ open, onOpenChange }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const items = useMemo(() => superAdminMenuItems(t), [t]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        String(item.name || '').toLowerCase().includes(q) ||
        String(item.path || '').toLowerCase().includes(q) ||
        String(item.key || '').toLowerCase().includes(q),
    );
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange?.(!open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  const handleSelect = (item) => {
    if (!item?.path) return;
    onOpenChange?.(false);
    setQuery('');
    navigate(item.path);
  };

  const handleKeyDown = (e) => {
    if (filtered.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % filtered.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      handleSelect(filtered[activeIndex] || filtered[0]);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="max-w-lg p-0 overflow-hidden"
        onKeyDown={handleKeyDown}
      >
        <DialogTitle className="sr-only">Tìm nhanh trang quản trị</DialogTitle>
        <DialogDescription className="sr-only">
          Nhập tên màn hình hoặc đường dẫn để chuyển nhanh trong khu vực Superadmin.
        </DialogDescription>

        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-gray-200 dark:border-dk-border">
          <HiOutlineSearch className="w-5 h-5 text-gray-400 dark:text-dk-muted shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm nhanh trang quản trị, tính năng, /admin/..."
            className="w-full bg-transparent text-sm text-gray-900 dark:text-dk-text placeholder:text-gray-400 dark:placeholder:text-dk-muted focus:outline-none"
          />
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[11px] font-medium text-gray-400 dark:text-dk-muted bg-gray-100 dark:bg-dk-raised rounded border border-gray-200 dark:border-dk-border">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-0.5">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-sm text-gray-500 dark:text-dk-text2">
              Không tìm thấy mục phù hợp.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === activeIndex;
              return (
                <button
                  key={item.key}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => handleSelect(item)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left text-sm transition-colors ${
                    isSelected
                      ? 'bg-primary-50 text-primary-700 dark:bg-primary-950/50 dark:text-primary-300'
                      : 'text-gray-700 dark:text-dk-text hover:bg-gray-50 dark:hover:bg-dk-raised'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {Icon && <Icon className="w-4 h-4 shrink-0 opacity-80" />}
                    <span className="font-medium truncate">{item.name}</span>
                  </span>
                  <span className="flex items-center gap-2 shrink-0">
                    <span className="text-xs text-gray-400 dark:text-dk-muted hidden sm:inline">
                      {item.path}
                    </span>
                    <HiOutlineArrowRight className={`w-3.5 h-3.5 transition-opacity ${isSelected ? 'opacity-100' : 'opacity-0'}`} />
                  </span>
                </button>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
