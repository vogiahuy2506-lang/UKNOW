import { useEffect, useRef, useState } from 'react';
import { animate, useInView, useReducedMotion } from 'motion/react';
import { cn } from '../../../lib/cn';

export function CountingNumber({
  number = 0,
  fromNumber = 0,
  duration = 1.1,
  decimals = 0,
  formatter,
  className,
  once = true,
}) {
  const ref = useRef(null);
  const inView = useInView(ref, { once, amount: 'some' });
  const prefersReducedMotion = useReducedMotion();
  const isTest = import.meta.env.MODE === 'test';
  const target = Number(number) || 0;
  const skipAnimation = isTest || prefersReducedMotion;
  const [display, setDisplay] = useState(skipAnimation ? target : fromNumber);

  useEffect(() => {
    if (skipAnimation) {
      setDisplay(target);
      return undefined;
    }
    if (!inView) return undefined;
    const controls = animate(fromNumber, target, {
      duration,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => setDisplay(latest),
    });
    return () => controls.stop();
  }, [inView, fromNumber, target, duration, skipAnimation]);

  const formatted = formatter
    ? formatter(display)
    : display.toLocaleString('vi-VN', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });

  return (
    <span ref={ref} className={cn('tabular-nums', className)}>
      {formatted}
    </span>
  );
}
