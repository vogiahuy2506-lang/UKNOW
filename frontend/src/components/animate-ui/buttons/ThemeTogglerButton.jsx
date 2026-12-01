import { AnimatePresence, motion } from 'motion/react';
import { Moon, Sun } from 'lucide-react';
import { cn } from '../../../lib/cn';
import { SPRING_SNAPPY } from '../../../lib/motion';

export function ThemeTogglerButton({ isDark, onToggle, label, variant = 'default', className }) {
  const variantClass =
    variant === 'onDark'
      ? 'text-slate-300 hover:text-white hover:bg-white/15'
      : 'text-gray-500 hover:text-gray-900 hover:bg-gray-100 dark:text-dk-text dark:hover:text-amber-400 dark:hover:bg-dk-raised';

  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.9 }}
      onClick={onToggle}
      title={label}
      aria-label={label}
      className={cn(
        'inline-flex items-center justify-center w-8 h-8 rounded-lg transition-colors shrink-0',
        variantClass,
        className,
      )}
    >
      <AnimatePresence mode="wait" initial={false}>
        {isDark ? (
          <motion.span
            key="sun"
            initial={{ rotate: -60, opacity: 0, scale: 0.6 }}
            animate={{ rotate: 0, opacity: 1, scale: 1 }}
            exit={{ rotate: 60, opacity: 0, scale: 0.6 }}
            transition={SPRING_SNAPPY}
            className="text-amber-400"
          >
            <Sun className="w-4 h-4" />
          </motion.span>
        ) : (
          <motion.span
            key="moon"
            initial={{ rotate: 60, opacity: 0, scale: 0.6 }}
            animate={{ rotate: 0, opacity: 1, scale: 1 }}
            exit={{ rotate: -60, opacity: 0, scale: 0.6 }}
            transition={SPRING_SNAPPY}
            className={variant === 'onDark' ? 'text-slate-300' : 'text-slate-600'}
          >
            <Moon className="w-4 h-4" />
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  );
}
