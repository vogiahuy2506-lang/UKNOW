import { create } from 'zustand';

/**
 * Store mở/đóng Modal Nâng cấp gói dịch vụ từ bất kỳ nút "Nâng cấp" nào trong ứng dụng
 * (Header, QuickTaskBar, BillingHubPage, ...) mà không làm người dùng rời khỏi trang đang làm việc.
 */
export const useUpgradeModalStore = create((set) => ({
  open: false,
  openUpgradeModal: () => set({ open: true }),
  closeUpgradeModal: () => set({ open: false }),
}));
