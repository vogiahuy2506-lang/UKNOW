import { motion } from 'motion/react';
import { cn } from '../../../lib/cn';

export function HighlightText({ text, children, className, duration = 0.7 }) {
  const content = text ?? children;
  return (
    <motion.span
      initial={{ backgroundSize: '0% 100%' }}
      whileInView={{ backgroundSize: '100% 100%' }}
      viewport={{ once: true, amount: 'some' }}
      transition={{ duration, ease: [0.22, 1, 0.36, 1] }}
      style={{
        backgroundImage: 'linear-gradient(90deg, rgba(238, 117, 24, 0.22), rgba(240, 180, 41, 0.28))',
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'left center',
      }}
      className={cn('inline rounded-md px-1.5 py-0.5', className)}
    >
      {content}
    </motion.span>
  );
}
