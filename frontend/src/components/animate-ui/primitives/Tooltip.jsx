import { forwardRef } from 'react';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { motion } from 'motion/react';
import { cn } from '../../../lib/cn';
import { SPRING_SNAPPY } from '../../../lib/motion';

export const TooltipProvider = TooltipPrimitive.Provider;
export const Tooltip = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;

export const TooltipContent = forwardRef(function TooltipContent(
  { className, sideOffset = 6, children, ...props },
  ref,
) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content ref={ref} sideOffset={sideOffset} asChild {...props}>
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 2 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={SPRING_SNAPPY}
          className={cn(
            'z-50 overflow-hidden rounded-lg bg-slate-900 dark:bg-dk-strong px-2.5 py-1.5 text-xs font-medium text-white dark:text-dk-text shadow-md',
            className,
          )}
        >
          {children}
        </motion.div>
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  );
});
