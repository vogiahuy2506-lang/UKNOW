import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from '../../../../components/animate-ui/primitives/Sheet';

/**
 * Slide-over Inspector chuẩn cho màn hình Superadmin (xem chi tiết & thao tác nhanh).
 */
export default function AdminInspectorSheet({
  open,
  onOpenChange,
  title,
  subtitle,
  badge,
  footer,
  showCloseButton,
  maxWidthClass = 'max-w-xl',
  children,
}) {
  if (import.meta.env.MODE === 'test' && !open) {
    return null;
  }

  const shouldShowClose = showCloseButton !== undefined ? showCloseButton : !footer;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        showCloseButton={shouldShowClose}
        className={`w-full ${maxWidthClass} flex flex-col p-0 overflow-hidden`}
      >
        <div className="px-6 py-4 pr-12 border-b border-gray-200 dark:border-dk-border bg-gray-50/70 dark:bg-dk-inset/50 shrink-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <SheetTitle className="text-base font-bold text-gray-900 dark:text-dk-text">
              {title}
            </SheetTitle>
            {badge}
          </div>
          {subtitle ? (
            <SheetDescription className="text-xs text-gray-500 dark:text-dk-text2 mt-1">
              {subtitle}
            </SheetDescription>
          ) : (
            <SheetDescription className="sr-only">Chi tiết mục đã chọn</SheetDescription>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {children}
        </div>

        {footer && (
          <div className="px-6 py-3.5 border-t border-gray-200 dark:border-dk-border bg-white dark:bg-dk-surface flex items-center justify-end gap-2 shrink-0">
            {footer}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
