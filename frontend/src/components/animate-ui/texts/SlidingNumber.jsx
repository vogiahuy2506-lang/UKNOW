import { AnimatePresence, motion } from 'motion/react';
import { cn } from '../../../lib/cn';
import { SPRING_SNAPPY } from '../../../lib/motion';

export function SlidingNumber({ value, formatter, className }) {
  const text = formatter ? formatter(value) : String(value ?? '');

  return (
    <span className={cn('inline-flex overflow-hidden tabular-nums align-bottom', className)}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={text}
          initial={{ y: '60%', opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: '-60%', opacity: 0 }}
          transition={SPRING_SNAPPY}
          className="inline-block"
        >
          {text}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
