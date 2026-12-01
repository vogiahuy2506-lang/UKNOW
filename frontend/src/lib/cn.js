import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * Gộp class Tailwind an toàn, tự động xử lý xung đột utility.
 * @param {...import('clsx').ClassValue} inputs
 * @returns {string}
 */
export function cn(...inputs) {
  return twMerge(clsx(inputs));
}
