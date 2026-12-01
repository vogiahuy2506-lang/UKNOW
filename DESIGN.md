# DESIGN.md — FounderAI Design System & Animate UI Architecture

Tài liệu quy chuẩn hệ thống thiết kế (Design System), ngôn ngữ hình ảnh và kiến trúc chuyển động (**Motion & Animate UI**) cho toàn bộ sản phẩm **FounderAI**.

---

## 1. Triết lý Thiết kế (Design Principles)

1. **Rõ ràng & Tốc độ tác nghiệp (Operational Clarity)**: Người dùng FounderAI là chủ doanh nghiệp, marketer và CSKH xử lý chiến dịch, inbox, CRM và billing hằng ngày. Giao diện ưu tiên phân cấp thông tin sắc nét, mật độ hợp lý, hành động chính nổi bật bằng màu **Cam thương hiệu (`#ee7518`)**.
2. **Chuyển động có mục đích (Purposeful Motion với `animate-ui`)**: Áp dụng hệ thống [`imskyleen/animate-ui`](https://github.com/imskyleen/animate-ui) (xây dựng trên **Motion** + **Radix Primitives** + **Tailwind CSS**) để mang lại phản hồi xúc giác mượt mà (spring physics, layout transitions, micro-interactions), nhưng **không** làm chậm thao tác lặp lại hoặc gây nhiễu trên bảng dữ liệu dày đặc.
3. **Nhất quán Light & Dark Mode**:
   - **App Workspace (`/app/*`, `/admin/*`)**: Hỗ trợ chuyển đổi Light/Dark qua `darkMode: 'class'` (`themeStore.js`) với hệ token `dk-*` (`--dk-bg`, `--dk-surface`, `--dk-raised`, `--dk-border`, `--dk-text`, ...).
   - **Public Marketing & Landing Pages**: Dùng bảng màu biên tập `founder.*` (Teal `#0b5563`, Gold `#d4900a`, Paper `#f7f5f0`, Ink `#0c0f1a`) hoặc `landing.*` (`#0a0c12`, `#111827`, `#eab308`) theo ngữ cảnh trang.

---

## 2. Design Tokens (Từ `frontend/tailwind.config.js` & `index.css`)

### 2.1. Màu sắc thương hiệu & Ngữ nghĩa
| Nhóm token | Giá trị tiêu biểu | Mục đích sử dụng |
|---|---|---|
| **Primary (Orange)** | `primary-500` (`#ee7518`), `primary-600` (`#df5c0e`), `primary-50` (`#fef7ee`) | CTA chính, focus ring (`#ee7518`), icon badge ở `PageHeader` (`from-amber-500 to-orange-500`), active state. |
| **Secondary (Slate)** | `secondary-50`..`950` (`#f6f7f9` → `#22262f`) | Văn bản phụ, viền, nền trung tính. |
| **Dark Surface (`dk-*`)** | `--dk-inset` (`10 16 28`), `--dk-bg` (`12 19 34`), `--dk-surface` (`27 37 55`), `--dk-raised` (`37 50 73`), `--dk-border` (`54 68 92`), `--dk-text` (`226 232 240`) | Toàn bộ nền, card, modal, dropdown, input khi `<html class="dark">`. |
| **Founder / Public** | `founder-teal` (`#0b5563`), `founder-gold` (`#d4900a`), `founder-paper` (`#f7f5f0`), `founder-ink` (`#0c0f1a`) | HeroPage, Pricing, Public Marketing, Checkout. |
| **Semantic** | Emerald (thành công/active), Amber (cảnh báo/pending), Red (lỗi/nguy hiểm), Sky/Blue (thông tin). | `StatusChip`, `Notice`, banners (`CreditWarningBanner`, `TopupExpiringBanner`). |

### 2.2. Typography, Spacing & Elevation
- **Font chữ**: `'Inter', system-ui, sans-serif`, bật `-webkit-font-smoothing: antialiased`.
- **Tiêu đề trang (`PageHeader`)**: `text-xl sm:text-2xl font-bold tracking-tight` + icon box `w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 shadow-md shadow-orange-500/20`.
- **Bo góc (Radius)**: Card `rounded-2xl` (16px) hoặc `rounded-xl` (12px); Button/Input `rounded-lg` (8px) hoặc `rounded-xl`; Badge/Chip `rounded-full`.
- **Bóng đổ (Shadow)**: Chỉ dùng các cỡ Tailwind v3 + `xs` (`0 1px 2px 0 rgb(0 0 0 / 0.05)`) và `2xs` (`0 1px rgb(0 0 0 / 0.05)`) đã khai báo trong `tailwind.config.js`.
- **Touch Target**: Nút `.btn` có `min-height: 44px` trên mobile (`< 768px`) và tự thu gọn trên desktop.

---

## 3. Hệ thống Animate UI (`imskyleen/animate-ui`) cho Toàn Hệ thống

### 3.1. Kiến trúc Tích hợp vào FounderAI (React 18 + Vite + Tailwind 3 + JSX)
`animate-ui` gốc phân phối qua Shadcn CLI dưới dạng TypeScript + Tailwind v4. Trong FounderAI, chuẩn tích hợp là **UI Layer nội bộ tại `frontend/src/components/animate-ui/`**:
- **Thư viện lõi**: `motion` (`motion/react`), `@radix-ui/react-*` (hoặc `radix-ui`), `clsx`, `tailwind-merge`, `lucide-react` (song song hoặc bổ trợ `react-icons`).
- **Global Wrapper**: Bọc toàn bộ `<App />` trong `<MotionConfig reducedMotion="user">` để tự động tắt/giảm chuyển động khi người dùng bật *Reduce Motion* ở OS.
- **Quy tắc Tailwind v3**: Mọi component cài từ `@animate-ui/*` bắt buộc rà soát và quy đổi class v4 (nếu có) sang Tailwind v3 hợp lệ để vượt qua `tailwindClassesExist.spec.js`.

### 3.2. Bản đồ Ánh xạ Component Animate UI → UKNOW

| Nhóm | Component Animate UI | Thay thế / Nâng cấp trong FounderAI | Quy chuẩn sử dụng |
|---|---|---|---|
| **Layout & Navigation** | `Sidebar` (Animate UI Radix Sidebar), `Sheet` / `Drawer`, `NavigationMenu` | `MainLayout` (`Sidebar.jsx`, Mobile Drawer, AI Side Panel), `PublicLayout` | Đóng/mở sidebar mượt với spring transition; active menu item dùng `layoutId` pill highlight. |
| **Overlays & Dialogs** | `Dialog`, `AlertDialog`, `Popover`, `DropdownMenu`, `Tooltip`, `HoverCard` | `Modal.jsx`, `ConfirmModal.jsx`, `ChannelUnavailableModal.jsx`, `NotificationBell.jsx`, menu action bảng | Thay thế `animate-in fade-in zoom-in-95` tĩnh bằng `AnimatePresence` + Radix Motion primitive; giữ nguyên focus trap & ESC. |
| **Tabs & Disclosure** | `Tabs` (sliding indicator), `Accordion`, `Collapsible` | `ViewSwitcher.jsx`, tabs trong `ChannelSettings`, `BillingHubPage`, `ChatbotStudioPage`, FAQ ở `PricingPage` | Indicator trượt mượt (`layoutId`) giữa các tab; chiều cao `Accordion`/`Collapsible` co giãn tự nhiên không giật layout. |
| **Buttons & Controls** | `Button` (Ripple / Liquid / Icon), `CopyButton`, `ThemeTogglerButton`, `Switch`, `Checkbox` | `.btn-primary`, `ThemeToggleButton.jsx`, nút copy link affiliate/API key/webhook, toggle bật/tắt chiến dịch & rule | Dùng `CopyButton` có trạng thái check morphing cho mọi mã giới thiệu, webhook URL, token; `ThemeTogglerButton` cho Light/Dark toggle. |
| **Texts & Numbers** | `CountingNumber`, `SlidingNumber`, `TypingText`, `HighlightText`, `GradientText`, `ShimmeringText` | KPI cards ở `Dashboard`, `SellerDashboard`, `AdminDashboard`, `HeroPage` headline, AI streaming indicator | Dùng `CountingNumber` cho số liệu tổng quan (doanh thu, leads, credits); `ShimmeringText` cho trạng thái AI đang suy nghĩ/tạo trang. |
| **Feedback & Loading** | `Progress`, `Skeleton` (shimmer motion), `Badge` | `Skeleton.jsx`, thanh tiến độ gửi campaign, quota credits bar | Nâng cấp `animate-pulse` đơn điệu thành shimmer gradient mượt; thanh quota dùng spring width transition. |
| **Backgrounds (Public Only)** | `BubbleBackground`, `GradientBackground`, `Grid` / `Topography` | `HeroPage.jsx`, `Login.jsx`, `Register.jsx`, `TrialDemoPage.jsx`, `PricingPage.jsx` | **Chỉ dùng ở trang Public/Auth**, giới hạn 1 layer nền mỗi trang để giữ 60fps trên mobile. |

### 3.3. Motion Tokens & Presets Chuẩn
Định nghĩa tập trung tại `frontend/src/lib/motion.js` để mọi trang dùng chung một "cảm giác vật lý":
- **Spring nhanh (UI controls, tabs, tooltips, dropdowns)**: `type: 'spring', stiffness: 420, damping: 32, mass: 0.8`
- **Spring vừa (Modal, Drawer, Card expand)**: `type: 'spring', stiffness: 320, damping: 28`
- **Ease mượt (Fade, Page section reveal)**: `duration: 0.25, ease: [0.22, 1, 0.36, 1]`
- **Danh sách stagger**: `staggerChildren: 0.04` (tối đa 8–10 item đầu tiên; không stagger bảng dữ liệu lớn).

### 3.4. Quy tắc Cấm (Anti-Patterns)
- **Không** chạy animation entrance lại mỗi lần re-render do state cha đổi (phải đặt `key` ổn định hoặc `viewport={{ once: true }}`).
- **Không** dùng Animate UI `Backgrounds` bên trong workspace `/app/*` hay `/admin/*` (giữ nền sạch `bg-slate-50` / `dark:bg-dk-bg` để tập trung đọc dữ liệu).
- **Không** gắn motion layout lên từng node/edge của `Reactflow` (`CampaignBuilder`) hoặc DOM preview của `LandingCanvasPage`.
