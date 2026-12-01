import { motion } from 'motion/react';
import { cn } from '../../../lib/cn';

export function ShimmeringText({ text, children, className, duration = 2 }) {
  const content = text ?? children;
  return (
    <motion.span
      animate={{ backgroundPosition: ['200% 50%', '-200% 50%'] }}
      transition={{ duration, repeat: Infinity, ease: 'linear' }}
      style={{
        backgroundImage:
          'linear-gradient(90deg, currentColor 0%, currentColor 35%, #ee7518 50%, currentColor 65%, currentColor 100%)',
        backgroundSize: '200% 100%',
        WebkitBackgroundClip: 'text',
        backgroundClip: 'text',
      }}
      className={cn('inline-block text-transparent select-none', className)}
    >
      {content}
    </motion.span>
  );
}
