# Kế hoạch Cải lão hoàn đồng Toàn bộ Giao diện Hệ thống với Animate UI

- **Mục tiêu**: Nâng cấp đồng bộ toàn bộ giao diện **FounderAI** (Public, Auth, App Workspace, Admin, Marketplace) lên hệ thống chuyển động & component hiện đại dựa trên [`imskyleen/animate-ui`](https://github.com/imskyleen/animate-ui).
- **Tài liệu chuẩn đi kèm**: [`DESIGN.md`](../../DESIGN.md) · [`AGENTS.md`](../../AGENTS.md) · [`PRODUCT.md`](../../PRODUCT.md).
- **Nguyên tắc triển khai**: Chia theo từng Wave độc lập, không phá vỡ E2E Playwright (`e2e/`), giữ xanh chốt chặn Tailwind v3 (`tailwindClassesExist.spec.js`), hỗ trợ Light/Dark (`dk-*`), và tôn trọng `prefers-reduced-motion`.

---

## 1. Đánh giá Hiện trạng Kỹ thuật & Khoảng cách (Gap Analysis)

| Hạng mục | Hiện trạng trong `frontend/` | Yêu cầu của `animate-ui` | Giải pháp chuyển đổi |
|---|---|---|---|
| **React & Build** | React `18.2.0` + Vite `5.0.8` + JSX (`.js`/`.jsx`) | React 18/19 + TypeScript (`.tsx`) | Cài `motion`, `@radix-ui/react-*`, `lucide-react`, `clsx`, `tailwind-merge`. Port các component `animate-ui` sang `.jsx` đặt tại `frontend/src/components/animate-ui/` (hoặc bật `jsconfig.json` alias `@/`). |
| **CSS Framework** | Tailwind CSS `3.3.6` + `animateInPlugin` tự viết | Tailwind CSS v4 (mặc định của registry mới) | Quy đổi mọi class v4 (`size-*`, `shadow-xs`, `backdrop-blur-xs`, v.v.) về class Tailwind v3 hợp lệ trong `tailwind.config.js` để `tailwindClassesExist.spec.js` luôn pass. |
| **Motion Engine** | Chưa cài `motion` / `framer-motion`; dùng `AnimatedSection.jsx` (`IntersectionObserver` + inline `style`) và `animate-in` CSS | `motion` (`motion/react`) | Cài `motion` + bọc `<App />` bằng `<MotionConfig reducedMotion="user">`. Tạo `frontend/src/lib/motion.js` chứa spring/ease presets dùng chung. |
| **Primitives** | Tự viết `Modal.jsx` (focus trap thủ công), `ViewSwitcher.jsx`, `ThemeToggleButton.jsx`, `Skeleton.jsx` | Radix UI + Animate UI motion primitives | Giữ nguyên API props cũ của `Modal.jsx`, `ConfirmModal.jsx`, `PageHeader.jsx`... để không phải sửa 60+ trang cùng lúc, chỉ thay ruột bên trong bằng Animate UI. |

---

## 2. Lộ trình Triển khai (5 Phases)

### Phase 0 — Nền tảng & Tương thích (Foundation)
**Mục tiêu**: Thiết lập hạ tầng `motion` + `animate-ui` chạy ổn định trên React 18 + Tailwind 3 + Vitest.
1. Cài dependencies ở `frontend/`: `motion`, `clsx`, `tailwind-merge`, `lucide-react`, và các `@radix-ui/react-*` cần thiết (`dialog`, `tabs`, `accordion`, `tooltip`, `popover`, `dropdown-menu`, `switch`).
2. Thêm `frontend/src/lib/cn.js` (helper `cn(...)` gộp class) và `frontend/src/lib/motion.js` (các preset spring/ease chuẩn từ `DESIGN.md`).
3. Bọc `<MotionConfig reducedMotion="user">` tại `frontend/src/App.jsx`.
4. Tạo thư mục chuẩn `frontend/src/components/animate-ui/` (primitives + components + buttons + texts + backgrounds) đã convert sang JSX + Tailwind v3.
5. **Gate kiểm tra**: `npm test` (đặc biệt `tailwindClassesExist.spec.js`), `npm run lint`, `npm run build` đều xanh.

---

### Phase 1 — Khung Ứng dụng & Common Primitives (App Shell & Core UI)
**Mục tiêu**: Nâng cấp các thành phần dùng chung ở 100% các trang `/app/*` và `/admin/*`.
1. **Layout Shell (`MainLayout.jsx`, `Sidebar.jsx`, `Header.jsx`)**:
   - Nâng cấp `Sidebar` desktop (thu gọn/mở rộng 44px ↔ 220px) bằng spring width transition + `layoutId` active indicator cho menu item.
   - Nâng cấp Mobile Drawer và AI Side Panel (`AiChatbot`) dùng Animate UI `Sheet` / `Motion` slide-over mượt mà.
2. **Overlays (`Modal.jsx`, `ConfirmModal.jsx`, `ChannelUnavailableModal.jsx`, `PostAuthGateModals.jsx`)**:
   - Thay thế hiện/ẩn đột ngột bằng `AnimatePresence` + `Dialog` spring scale/opacity (`0.96 → 1`), backdrop fade mượt, giữ nguyên focus trap, ESC và scroll lock.
3. **Controls & Navigation (`ViewSwitcher.jsx`, `ThemeToggleButton.jsx`, `PageHeader.jsx`, `Pagination.jsx`, `NotificationBell.jsx`)**:
   - `ViewSwitcher` → Animate UI `Tabs` với pill `layoutId` trượt mượt.
   - `ThemeToggleButton` → Animate UI `ThemeTogglerButton` (chuyển icon Sun/Moon có hiệu ứng xoay/morph).
   - `NotificationBell` & các menu hành động → Animate UI `Popover` / `DropdownMenu`.
   - Thêm `CopyButton` chuẩn cho mã affiliate, link form, webhook URL, API token.
4. **Loading (`Skeleton.jsx`)**:
   - Nâng cấp `Skeleton` từ `animate-pulse` sang shimmer gradient mượt (`bg-gradient-to-r`), hỗ trợ cả Light & `dk-*`.

---

### Phase 2 — Trang Công khai & Xác thực (Public Marketing & Auth)
**Mục tiêu**: Tạo ấn tượng thị giác mạnh ("wow factor") ở phễu thu hút khách hàng mới.
1. **`HeroPage.jsx` & `PublicLayout.jsx`**:
   - Dùng `BubbleBackground` hoặc `GradientBackground` (nhẹ, tối ưu GPU) cho hero banner.
   - Tiêu đề chính dùng `HighlightText` / `GradientText`; số liệu social proof dùng `CountingNumber`.
   - Nâng cấp `AnimatedSection.jsx` sang `motion.div` (`whileInView`, `viewport={{ once: true, amount: 0.15 }}`) thay thế inline `style` cũ.
   - CTA chính dùng Animate UI `RippleButton` / `Button` màu cam `#ee7518` / `founder-teal`.
2. **`PricingPage.jsx` & `TrialDemoPage.jsx`**:
   - Nâng cấp bảng giá: toggle Tháng/Năm dùng sliding `Tabs`, giá tiền chuyển đổi mượt bằng `SlidingNumber`, FAQ dùng `Accordion` co giãn chiều cao tự nhiên.
3. **Auth (`Login.jsx`, `Register.jsx`, `ForgotPasswordPage.jsx`, `ActivatePage.jsx`)**:
   - Card đăng nhập/đăng ký vào khung bằng spring entrance nhẹ; chuyển tab/bước (2FA, OTP) dùng `AnimatePresence` slide ngang.

---

### Phase 3 — Các Module Nghiệp vụ Cốt lõi (Workspace Core)
**Mục tiêu**: Hiện đại hóa trải nghiệm làm việc hằng ngày mà vẫn giữ tốc độ thao tác cao.
1. **Dashboard (`Dashboard.jsx`, `AiHomePage.jsx`)**:
   - Các KPI cards dùng `CountingNumber` + hover elevation tinh tế.
   - `AiHomePage` & `AiChatbot`: Trạng thái AI đang xử lý dùng `ShimmeringText` / `TypingText`; danh sách gợi ý prompt dùng stagger entrance nhẹ.
2. **Campaigns & Delivery (`Campaigns.jsx`, `SimpleCampaign.jsx`, `UserDeliveryMonitorPage.jsx`)**:
   - Thanh tiến độ gửi tin dùng Animate UI `Progress` spring; `StatusChip` có pulse dot mượt cho trạng thái đang chạy.
   - *Lưu ý*: Giữ nguyên `Reactflow` trong `CampaignBuilder.jsx` — chỉ áp dụng Animate UI cho toolbar, modal cấu hình node và drawer.
3. **CRM, Inbox & Forms (`Customers.jsx`, `InboxOutboxPage.jsx`, `FormsListPage.jsx`, `LandingLeadsListPage.jsx`)**:
   - Chi tiết khách hàng / lead mở bằng `Sheet` trượt từ phải; filter tabs dùng sliding indicator; các toggle cài đặt dùng Animate UI `Switch`.
4. **Marketplace, Courses & Affiliate (`Marketplace.jsx`, `SellerDashboard.jsx`, `AffiliatePage.jsx`, `Courses.jsx`)**:
   - Card khóa học/sản phẩm có hover lift nhẹ; nút copy link giới thiệu dùng `CopyButton`; thống kê hoa hồng dùng `CountingNumber`.

---

### Phase 4 — Admin, Billing, Settings & Kiểm định Toàn diện
**Mục tiêu**: Hoàn thiện phần quản trị, cài đặt và nghiệm thu chất lượng trên toàn hệ thống.
1. **Billing & Settings (`BillingHubPage.jsx`, `TopupPage.jsx`, `ChannelSettings.jsx`, `BusinessProfilePage.jsx`)**:
   - Thanh hạn mức AI credits / gói cước dùng `Progress`; kết nối từng kênh (Zalo, Email, Facebook, Telegram, WhatsApp, TikTok) dùng `Accordion` / `Collapsible` + `Switch`.
2. **Admin Console (`AdminDashboard.jsx`, `AdminSystemHealthPage.jsx`, `AdminAiOpsPage.jsx`, `AdminFunnelPage.jsx`)**:
   - Đồng bộ toàn bộ modal, filter tabs, KPI counters và tooltip biểu đồ.
3. **Nghiệm thu & Kiểm thử Cuối (Verification Gate)**:
   - Chạy `cd frontend && npm test` (Vitest + `tailwindClassesExist.spec.js`) và `npm run build`.
   - Chạy Playwright Layout Audit & E2E (`e2e/playwright.layout-audit.config.js`, `e2e/playwright.config.js`) ở cả Desktop & Mobile, Light & Dark mode.
   - Kiểm tra bundle size sau build (đảm bảo `motion` được tree-shake tốt qua `LazyMotion` hoặc import chuẩn `motion/react-m` nếu cần tối ưu chunk).

---

## 3. Tiêu chí Hoàn thành (Definition of Done)

- [ ] Toàn bộ `Modal`, `ConfirmModal`, `Tabs`, `Accordion`, `Tooltip`, `Dropdown`, `Switch`, `Skeleton` dùng chung đã chuyển sang chuẩn Animate UI trong `frontend/src/components/animate-ui/`.
- [ ] `HeroPage`, `PricingPage`, `Login`/`Register`, `Dashboard`, `MainLayout` hoạt động mượt ở 60fps trên cả Light và Dark mode (`dk-*`).
- [ ] `<MotionConfig reducedMotion="user">` hoạt động đúng khi bật Reduce Motion.
- [ ] `cd frontend && npm test`, `npm run lint`, `npm run build` và Playwright layout audit pass 100%.
