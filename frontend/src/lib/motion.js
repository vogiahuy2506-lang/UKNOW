/**
 * Motion presets chuẩn cho toàn bộ FounderAI (Animate UI + Motion).
 * Dùng thống nhất để giữ cùng một "cảm giác vật lý" trên mọi màn hình.
 */

/** Spring nhanh cho controls, tabs, tooltips, dropdowns, switches */
export const SPRING_SNAPPY = {
  type: 'spring',
  stiffness: 420,
  damping: 32,
  mass: 0.8,
};

/** Spring vừa cho Dialog, Sheet/Drawer, Card expand */
export const SPRING_SMOOTH = {
  type: 'spring',
  stiffness: 320,
  damping: 28,
};

/** Ease mượt cho fade, overlay, section reveal */
export const EASE_OUT_EXPO = {
  duration: 0.25,
  ease: [0.22, 1, 0.36, 1],
};

/** Stagger container cho danh sách ngắn (tối đa 8-10 item) */
export const STAGGER_CONTAINER = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.04,
    },
  },
};

/** Item con dùng kèm STAGGER_CONTAINER */
export const FADE_UP_ITEM = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: EASE_OUT_EXPO,
  },
};
