import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';

/**
 * Đếm số KPI mượt mà (học theo Magic UI NumberTicker).
 * Tôn trọng prefers-reduced-motion và dùng tabular-nums để không nhảy layout.
 */
export function NumberTicker({ value = 0, duration = 0.65, className = '', formatter }) {
  const prefersReduced = useReducedMotion();
  const target = Number.isFinite(Number(value)) ? Number(value) : 0;
  const [display, setDisplay] = useState(prefersReduced ? target : 0);

  useEffect(() => {
    if (prefersReduced) {
      setDisplay(target);
      return undefined;
    }
    let rafId = null;
    const startVal = 0;
    const startTime = performance.now();
    const durationMs = Math.max(180, duration * 1000);

    const tick = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      // easeOutExpo
      const eased = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
      setDisplay(Math.round(startVal + (target - startVal) * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [target, duration, prefersReduced]);

  const formatted = typeof formatter === 'function'
    ? formatter(display)
    : display.toLocaleString('vi-VN');

  return <span className={`tabular-nums ${className}`}>{formatted}</span>;
}

/**
 * Hiệu ứng chuyển trang mượt nhẹ (opacity + 6px lift trong 160ms).
 */
export function PageTransition({ routeKey, children, className = '' }) {
  const prefersReduced = useReducedMotion();
  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      key={routeKey}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Thẻ Bento có phản hồi vật lý lò xo tinh tế (hover nâng nhẹ 2px, nhấn nhẹ scale 0.985).
 */
export function SpringCard({ children, className = '', delay = 0, onClick, as = 'div', ...rest }) {
  const prefersReduced = useReducedMotion();
  const Component = as === 'button' ? motion.button : motion.div;

  if (prefersReduced) {
    const Plain = as === 'button' ? 'button' : 'div';
    return (
      <Plain onClick={onClick} className={className} {...rest}>
        {children}
      </Plain>
    );
  }

  return (
    <Component
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay, ease: [0.22, 1, 0.36, 1] }}
      whileHover={{ y: -2, transition: { type: 'spring', stiffness: 420, damping: 28 } }}
      whileTap={{ scale: 0.988 }}
      onClick={onClick}
      className={className}
      {...rest}
    >
      {children}
    </Component>
  );
}

/**
 * Khung viền tinh gọn, sạch sẽ (không gradient loè loẹt / không glow màu).
 */
export function BorderBeamBox({ children, className = '', innerClassName = '', active = false }) {
  return (
    <div
      className={`rounded-3xl border bg-white dark:bg-dk-surface transition-colors duration-200 ${
        active
          ? 'border-[#E85A1B]/70 shadow-sm'
          : 'border-[#ECE6DC] dark:border-dk-border hover:border-[#DED5C8] dark:hover:border-dk-strong'
      } ${className}`}
    >
      <div className={innerClassName}>
        {children}
      </div>
    </div>
  );
}

/**
 * Thanh nền cam nhạt trượt mượt giữa các mục đang chọn (học từ ibelick/motion-primitives AnimatedBackground).
 */
export function SlidingActivePill({ layoutId = 'active-pill', className = '' }) {
  const prefersReduced = useReducedMotion();
  if (prefersReduced) {
    return <span aria-hidden="true" className={`absolute inset-0 rounded-xl ${className}`} />;
  }
  return (
    <motion.span
      layoutId={layoutId}
      aria-hidden="true"
      transition={{ type: 'spring', stiffness: 440, damping: 34 }}
      className={`absolute inset-0 rounded-xl ${className}`}
    />
  );
}
