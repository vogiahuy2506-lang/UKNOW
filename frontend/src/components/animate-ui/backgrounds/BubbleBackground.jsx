import { motion } from 'motion/react';
import { cn } from '../../../lib/cn';

/**
 * Nền bong bóng chuyển động nhẹ (chỉ dùng cho Public / Auth pages theo DESIGN.md).
 */
export function BubbleBackground({ className, children }) {
  return (
    <div className={cn('relative overflow-hidden', className)}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <motion.div
          animate={{ x: [0, 30, -20, 0], y: [0, -25, 20, 0], scale: [1, 1.08, 0.96, 1] }}
          transition={{ duration: 16, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-orange-400/15 blur-3xl"
        />
        <motion.div
          animate={{ x: [0, -35, 20, 0], y: [0, 30, -20, 0], scale: [1, 0.94, 1.06, 1] }}
          transition={{ duration: 20, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -bottom-24 -right-24 w-96 h-96 rounded-full bg-teal-500/15 blur-3xl"
        />
      </div>
      <div className="relative z-10">{children}</div>
    </div>
  );
}
