import { createContext, forwardRef, useContext, useId, useState } from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { motion } from 'motion/react';
import { cn } from '../../../lib/cn';
import { SPRING_SNAPPY } from '../../../lib/motion';

const TabsContext = createContext({ value: undefined, layoutId: 'tabs-pill' });

export function Tabs({ value, defaultValue, onValueChange, children, className, ...props }) {
  const [internalValue, setInternalValue] = useState(defaultValue);
  const activeValue = value !== undefined ? value : internalValue;
  const layoutId = useId();

  const handleChange = (next) => {
    if (value === undefined) setInternalValue(next);
    onValueChange?.(next);
  };

  return (
    <TabsContext.Provider value={{ value: activeValue, layoutId }}>
      <TabsPrimitive.Root
        value={activeValue}
        defaultValue={defaultValue}
        onValueChange={handleChange}
        className={cn('w-full', className)}
        {...props}
      >
        {children}
      </TabsPrimitive.Root>
    </TabsContext.Provider>
  );
}

export const TabsList = forwardRef(function TabsList({ className, ...props }, ref) {
  return (
    <TabsPrimitive.List
      ref={ref}
      className={cn(
        'inline-flex items-center rounded-xl bg-gray-100 dark:bg-dk-raised p-1 text-gray-500 dark:text-dk-text2',
        className,
      )}
      {...props}
    />
  );
});

export const TabsTrigger = forwardRef(function TabsTrigger(
  { className, children, value, pillClassName, ...props },
  ref,
) {
  const { value: activeValue, layoutId } = useContext(TabsContext);
  const isActive = activeValue === value;

  return (
    <TabsPrimitive.Trigger
      ref={ref}
      value={value}
      className={cn(
        'relative inline-flex items-center justify-center whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors outline-none select-none',
        isActive
          ? 'text-gray-900 dark:text-dk-text'
          : 'text-gray-500 dark:text-dk-text2 hover:text-gray-800 dark:hover:text-dk-text',
        className,
      )}
      {...props}
    >
      {isActive && (
        <motion.span
          layoutId={`tabs-pill-${layoutId}`}
          transition={SPRING_SNAPPY}
          className={cn(
            'absolute inset-0 rounded-lg bg-white dark:bg-dk-surface shadow-sm',
            pillClassName,
          )}
        />
      )}
      <span className="relative z-10 inline-flex items-center gap-1.5">{children}</span>
    </TabsPrimitive.Trigger>
  );
});

export const TabsContent = forwardRef(function TabsContent({ className, ...props }, ref) {
  return (
    <TabsPrimitive.Content
      ref={ref}
      className={cn('mt-2 outline-none', className)}
      {...props}
    />
  );
});
