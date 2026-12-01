import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Copy } from 'lucide-react';
import { cn } from '../../../lib/cn';
import { SPRING_SNAPPY } from '../../../lib/motion';

export function CopyButton({
  value,
  onCopy,
  className,
  label = 'Sao chép',
  copiedLabel = 'Đã sao chép',
  size = 'md',
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(String(value));
      setCopied(true);
      onCopy?.(value);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback im lặng nếu trình duyệt chặn clipboard
    }
  };

  const sizeClass = size === 'sm' ? 'h-7 w-7' : 'h-8 w-8';

  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.92 }}
      onClick={handleCopy}
      title={copied ? copiedLabel : label}
      aria-label={copied ? copiedLabel : label}
      className={cn(
        'inline-flex items-center justify-center rounded-lg border border-gray-200 dark:border-dk-border bg-white dark:bg-dk-surface text-gray-600 dark:text-dk-text2 hover:text-gray-900 dark:hover:text-dk-text hover:bg-gray-50 dark:hover:bg-dk-raised transition-colors',
        sizeClass,
        className,
      )}
    >
      <AnimatePresence mode="wait" initial={false}>
        {copied ? (
          <motion.span
            key="check"
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.5, opacity: 0 }}
            transition={SPRING_SNAPPY}
            className="text-emerald-500"
          >
            <Check className="w-4 h-4" />
          </motion.span>
        ) : (
          <motion.span
            key="copy"
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.5, opacity: 0 }}
            transition={SPRING_SNAPPY}
          >
            <Copy className="w-4 h-4" />
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  );
}
