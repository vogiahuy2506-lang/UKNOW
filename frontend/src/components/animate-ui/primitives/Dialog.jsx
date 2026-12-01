import { createContext, forwardRef, useContext } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { cn } from '../../../lib/cn';
import { SPRING_SMOOTH, EASE_OUT_EXPO } from '../../../lib/motion';

const DialogContext = createContext({ open: false });

export function Dialog({ open, onOpenChange, children, ...props }) {
  return (
    <DialogContext.Provider value={{ open: Boolean(open) }}>
      <DialogPrimitive.Root open={open} onOpenChange={onOpenChange} {...props}>
        {children}
      </DialogPrimitive.Root>
    </DialogContext.Provider>
  );
}

export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;
export const DialogPortal = DialogPrimitive.Portal;

export const DialogOverlay = forwardRef(function DialogOverlay({ className, ...props }, ref) {
  return (
    <DialogPrimitive.Overlay ref={ref} asChild {...props}>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={EASE_OUT_EXPO}
        className={cn(
          'fixed inset-0 z-50 bg-slate-900/50 dark:bg-dk-inset/80 backdrop-blur-sm',
          className,
        )}
      />
    </DialogPrimitive.Overlay>
  );
});

export const DialogContent = forwardRef(function DialogContent(
  { className, children, showCloseButton = true, closeLabel = 'Đóng', ...props },
  ref,
) {
  const { open } = useContext(DialogContext);
  const isTest = import.meta.env.MODE === 'test';

  const portal = open && (
    <DialogPortal forceMount>
      <DialogOverlay />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto pointer-events-none">
        <DialogPrimitive.Content ref={ref} asChild {...props}>
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={SPRING_SMOOTH}
            className={cn(
              'pointer-events-auto relative w-full max-w-lg rounded-2xl bg-white dark:bg-dk-surface border border-gray-200 dark:border-dk-border text-gray-900 dark:text-dk-text shadow-xl outline-none',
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
      </div>
    </DialogPortal>
  );

  if (isTest) return portal;

  return <AnimatePresence>{portal}</AnimatePresence>;
});

export function DialogHeader({ className, ...props }) {
  return (
    <div
      className={cn(
        'flex flex-col space-y-1.5 px-6 py-4 border-b border-gray-200 dark:border-dk-border',
        className,
      )}
      {...props}
    />
  );
}

export function DialogFooter({ className, ...props }) {
  return (
    <div
      className={cn(
        'flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2 gap-2 sm:gap-0 px-6 py-4 border-t border-gray-200 dark:border-dk-border',
        className,
      )}
      {...props}
    />
  );
}

export const DialogTitle = forwardRef(function DialogTitle({ className, ...props }, ref) {
  return (
    <DialogPrimitive.Title
      ref={ref}
      className={cn('text-lg font-semibold leading-none tracking-tight text-gray-900 dark:text-dk-text', className)}
      {...props}
    />
  );
});

export const DialogDescription = forwardRef(function DialogDescription({ className, ...props }, ref) {
  return (
    <DialogPrimitive.Description
      ref={ref}
      className={cn('text-sm text-gray-500 dark:text-dk-text2', className)}
      {...props}
    />
  );
});
