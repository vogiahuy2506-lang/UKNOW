import { forwardRef } from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { motion } from 'motion/react';
import { cn } from '../../../lib/cn';
import { SPRING_SNAPPY } from '../../../lib/motion';

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverAnchor = PopoverPrimitive.Anchor;

export const PopoverContent = forwardRef(function PopoverContent(
  { className, align = 'center', sideOffset = 6, children, ...props },
  ref,
) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        ref={ref}
        align={align}
        sideOffset={sideOffset}
        asChild
        {...props}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={SPRING_SNAPPY}
          className={cn(
            'z-50 w-72 rounded-xl border border-gray-200 dark:border-dk-border bg-white dark:bg-dk-surface p-4 text-gray-900 dark:text-dk-text shadow-lg outline-none',
            className,
          )}
        >
          {children}
        </motion.div>
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  );
});
