import { forwardRef } from 'react';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import { motion } from 'motion/react';
import { cn } from '../../../lib/cn';
import { SPRING_SNAPPY } from '../../../lib/motion';

export const Switch = forwardRef(function Switch({ className, checked, ...props }, ref) {
  return (
    <SwitchPrimitive.Root
      ref={ref}
      checked={checked}
      className={cn(
        'peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors outline-none disabled:cursor-not-allowed disabled:opacity-50',
        checked
          ? 'bg-primary-500'
          : 'bg-gray-200 dark:bg-dk-strong',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb asChild>
        <motion.span
          layout
          transition={SPRING_SNAPPY}
          className={cn(
            'pointer-events-none block h-5 w-5 rounded-full bg-white shadow-sm',
            checked ? 'translate-x-5' : 'translate-x-0',
          )}
        />
      </SwitchPrimitive.Thumb>
    </SwitchPrimitive.Root>
  );
});
