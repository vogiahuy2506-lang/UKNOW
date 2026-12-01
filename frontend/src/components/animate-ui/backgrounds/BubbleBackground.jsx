import { cn } from '../../../lib/cn';

/**
 * Nền ambient tối giản cho Public / Auth pages: ánh sáng nhẹ ở phần đầu trang,
 * tránh mảng màu loang cam/xanh lá gây nhiễu.
 */
export function BubbleBackground({ className, children }) {
  return (
    <div className={cn('relative overflow-hidden', className)}>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[480px] bg-[radial-gradient(ellipse_65%_55%_at_50%_0%,rgba(238,117,24,0.07),transparent)] dark:bg-[radial-gradient(ellipse_65%_55%_at_50%_0%,rgba(238,117,24,0.12),transparent)]"
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
