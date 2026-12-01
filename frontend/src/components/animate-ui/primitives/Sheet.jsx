import { createContext, forwardRef, useContext } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { cn } from '../../../lib/cn';
import { SPRING_SMOOTH, EASE_OUT_EXPO } from '../../../lib/motion';

const SheetContext = createContext({ open: false });

const SIDE_VARIANTS = {
  right: {
    container: 'inset-y-0 right-0 h-full w-3/4 max-w-md border-l',
    initial: { x: '100%' },
    animate: { x: 0 },
    exit: { x: '100%' },
  },
  left: {
    container: 'inset-y-0 left-0 h-full w-3/4 max-w-md border-r',
    initial: { x: '-100%' },
    animate: { x: 0 },
    exit: { x: '-100%' },
  },
  top: {
    container: 'inset-x-0 top-0 w-full border-b',
    initial: { y: '-100%' },
    animate: { y: 0 },
    exit: { y: '-100%' },
  },
  bottom: {
    container: 'inset-x-0 bottom-0 w-full border-t rounded-t-2xl',
    initial: { y: '100%' },
    animate: { y: 0 },
    exit: { y: '100%' },
  },
};

export function Sheet({ open, onOpenChange, children, ...props }) {
  return (
    <SheetContext.Provider value={{ open: Boolean(open) }}>
      <DialogPrimitive.Root open={open} onOpenChange={onOpenChange} {...props}>
        {children}
      </DialogPrimitive.Root>
    </SheetContext.Provider>
  );
}

export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.Close;
export const SheetTitle = DialogPrimitive.Title;
export const SheetDescription = DialogPrimitive.Description;

export const SheetContent = forwardRef(function SheetContent(
  { side = 'right', className, children, showCloseButton = true, closeLabel = 'Đóng', ...props },
  ref,
) {
  const { open } = useContext(SheetContext);
  const preset = SIDE_VARIANTS[side] || SIDE_VARIANTS.right;

  return (
    <AnimatePresence>
      {open && (
        <DialogPrimitive.Portal forceMount>
          <DialogPrimitive.Overlay asChild>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={EASE_OUT_EXPO}
              className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-dk-inset/80 backdrop-blur-sm"
            />
          </DialogPrimitive.Overlay>
          <DialogPrimitive.Content ref={ref} asChild {...props}>
            <motion.div
              initial={preset.initial}
              animate={preset.animate}
              exit={preset.exit}
              transition={SPRING_SMOOTH}
              className={cn(
                'fixed z-50 bg-white dark:bg-dk-surface border-gray-200 dark:border-dk-border text-gray-900 dark:text-dk-text shadow-2xl outline-none',
                preset.container,
                className,
              )}
            >
              {children}
              {showCloseButton && (
                <DialogPrimitive.Close
                  aria-label={closeLabel}
                  className="absolute top-3.5 right-3.5 p-1.5 rounded-lg text-gray-400 dark:text-dk-muted hover:text-gray-600 dark:hover:text-dk-text hover:bg-gray-100 dark:hover:bg-dk-raised transition-colors"
                >
                  <X className="w-4 h-4" />
                </DialogPrimitive.Close>
              )}
            </motion.div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      )}
    </AnimatePresence>
  );
});
