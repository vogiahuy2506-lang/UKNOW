# Kế hoạch Thiết kế lại Toàn diện Superadmin Console (`/admin/*`)

- **Phạm vi**: Toàn bộ kiến trúc điều hướng, giao diện, component dùng chung, luồng nghiệp vụ và trải nghiệm vận hành của **Superadmin** (`role === 'admin'`).
- **Nền tảng thiết kế**: Tuân thủ [`DESIGN.md`](../../DESIGN.md) và [`animate-ui-redesign-plan.md`](./animate-ui-redesign-plan.md) (React 18 + Tailwind CSS v3 + `dk-*` Dark Mode + `frontend/src/components/animate-ui/`).
- **Nguyên tắc cốt lõi**:
  1. **Tác nghiệp nhanh (Zero-friction Operations)**: Giảm số lần chuyển trang bằng Slide-over `Sheet` Inspector, Global Command Palette (`Ctrl/Cmd + K`), và bộ lọc dính (sticky filter bar).
  2. **Tái cấu trúc 24+ trang phân tán thành các Hub mạch lạc**: Gom đúng nghiệp vụ (Kinh doanh, AI Ops, CMS & Giao diện, Vận hành & Giám sát, Marketplace).
  3. **Chia nhỏ các file đơn khối (Monolith Splitting)**: Tách các trang 30–66 KB (`AdminMembersPage`, `DiagnosticPage`, `NotificationCenter`, `AdminVouchersPage`, `AdminHelpArticleEditPage`, `AdminOrdersPage`) thành Container + Hooks + Table/Drawer components.

---

## 1. Đánh giá Hiện trạng (Audit từ Codebase)

### 1.1. Bất hợp lý về Kiến trúc Thông tin (`navConfig.jsx` & `adminMenuLayout.js`)
Hiện tại `superAdminMenuItems` có **24 mục** chia vào 5 nhóm, nhưng phân nhóm đang chồng chéo:
- `landing_customizer` và `menu_categories` đang nằm trong nhóm **`monitoring` (Giám sát & nhật ký)** dù bản chất là cấu hình giao diện & CMS.
- Nhóm **`messaging` (AI & thông báo)** đang ôm 8 mục không cùng tính chất: `ai_usage_analytics`, `ai_models`, `help_articles`, `news_articles`, `help_unanswered`, `support_tickets`, `welcome_email`, `notification_center`.
- `AdminAiOpsPage` mới gom 2 tab (`usage`, `unanswered`), trong khi `AdminAiModelsPage` lại đứng riêng ở cấp 1.
- `LandingPageCustomizer.jsx` nằm lạc ở `frontend/src/pages/superadmin/` trong khi 30+ trang khác nằm ở `frontend/src/pages/admin/`.

### 1.2. Bất cập về Giao diện & UX
- **Chưa đồng bộ Animate UI (Phase 4)**: `AdminDashboard` vẫn dùng skeleton `animate-pulse` tự viết và số tĩnh; `AdminSystemHealthPage` và `AdminAiOpsPage` dùng tab `NavLink` tĩnh thay vì `Tabs` có `layoutId` trượt mượt.
- **Bảng dữ liệu nặng nề**: Mỗi trang tự viết bộ lọc, bảng, phân trang và modal chi tiết riêng. Chưa có **Slide-over `Sheet` Inspector** để xem nhanh hồ sơ thành viên / đơn hàng / hóa đơn điện tử / ticket mà không mất vị trí cuộn trang.
- **Thiếu điều hướng nhanh**: Với 24+ màn hình quản trị, chưa có `Ctrl/Cmd + K` Command Palette để nhảy thẳng tới trang, tìm nhanh email khách hàng hoặc mã đơn hàng.
- **File quá lớn khó bảo trì**: `AdminMembersPage.jsx` (66.6 KB), `DiagnosticPage.jsx` (51.7 KB), `NotificationCenter.jsx` (48.0 KB), `AdminVouchersPage.jsx` (47.6 KB), `AdminHelpArticleEditPage.jsx` (39.0 KB), `AdminAffiliatePage.jsx` (36.3 KB), `AdminWelcomeEmailPage.jsx` (35.6 KB), `AdminOrdersPage.jsx` (31.6 KB).

---

## 2. Kiến trúc Điều hướng Mới (Information Architecture)

Tái cấu trúc 5 nhóm trong `DEFAULT_SUPER_ADMIN_CATEGORIES` thành **6 nhóm rõ nghĩa**, giữ backward-compatibility cho `adminMenuLayout.js` (mọi `key` cũ giữ nguyên hoặc map redirect):

| Nhóm mới (`id`) | Tên hiển thị | Các trang / Hub bên trong |
|---|---|---|
| **1. `overview`** | **Tổng quan & Tăng trưởng** | • `dashboard` — **Command Center (`/admin`)**: KPI, Doanh thu, Attention Queue, System Pulse<br>• `website_traffic` *(mới)* — **Traffic Website (`/admin/traffic`)**: Pageviews, Unique Visitors, UTM/Referrer, Thiết bị, Top Pages<br>• `activation_funnel` — **Phễu kích hoạt (`/admin/funnel`)** |
| **2. `business`** | **Khách hàng & Doanh thu** | • `member_management` — **Thành viên & Workspace (`/admin/members`)**<br>• `orders` — **Đơn hàng (`/admin/orders`)**<br>• `plan_management` — **Gói dịch vụ (`/admin/plans`)**<br>• `voucher_management` — **Voucher & Khuyến mãi (`/admin/vouchers`)**<br>• `einvoices` — **Hóa đơn điện tử (`/admin/einvoices`)**<br>• `form_payment_management` — **Thanh toán Form (`/admin/forms`)**<br>• `affiliate_management` — **Đối tác & Hoa hồng (`/admin/affiliate`)** |
| **3. `ai_ops`** *(mới / tách từ `messaging`)* | **AI Operations** | • **AI Ops Hub (`/admin/ai-ops/*`)** gồm 3 tab thống nhất:<br>  1. Chi phí & Token (`/admin/ai-ops/usage`)<br>  2. Model & Routing (`/admin/ai-ops/models` — alias `/admin/ai-models`)<br>  3. Câu hỏi chưa trả lời (`/admin/ai-ops/unanswered`) |
| **4. `support_comms`** | **Hỗ trợ & Truyền thông** | • `support_tickets` — **Ticket hỗ trợ (`/admin/tickets`)**<br>• `notification_center` — **Trung tâm thông báo & Email (`/admin/notification-center`)**<br>• `welcome_email` — **Email chào mừng (`/admin/welcome-email`)** |
| **5. `cms_branding`** *(mới)* | **Nội dung & Thương hiệu** | • `news_articles` — **Tin tức (`/admin/news`)**<br>• `help_articles` — **Trung tâm trợ giúp (`/admin/help-articles`)**<br>• `landing_customizer` — **Tùy biến Trang chủ (`/admin/landing-customizer`)**<br>• `menu_categories` — **Cấu trúc Menu (`/admin/menu-categories`)** |
| **6. `monitoring`** | **Hệ thống & Giám sát** | • **System Health Hub (`/admin/health/*`)**: Server, Delivery Monitor, Diagnostic, Cron Jobs<br>• `alert_center` — **Cảnh báo hệ thống (`/admin/alerts`)**<br>• `system_audit_logs` — **Nhật ký thao tác (`/admin/audit-logs`)** |
| **7. `marketplace`** | **Marketplace** | • `marketplace_management` — **Quản lý Marketplace (`/app/admin/marketplace`)**<br>• `marketplace_analytics` — **Phân tích Marketplace (`/app/admin/marketplace/analytics`)** |

---

## 3. Hệ thống UI Kit Dùng chung cho Admin (`frontend/src/features/admin/components/`)

Trước khi thiết kế lại từng trang, chuẩn hóa **6 pattern dùng chung** (xây dựng trên `animate-ui` + `dk-*` tokens từ `DESIGN.md`):

1. **`AdminCommandPalette` (`Ctrl/Cmd + K`)**: Gắn trên `Header.jsx` khi `isSuperAdmin === true`, cho phép nhảy nhanh tới 24+ màn hình admin và tìm nhanh theo email user / mã đơn hàng.
2. **`AdminPageShell` & `AdminTabs`**: Thay thế các `<NavLink>` rời rạc ở `AdminSystemHealthPage` và `AdminAiOpsPage` bằng `animate-ui/primitives/Tabs` có pill trượt mượt (`layoutId="admin-tab-indicator"`).
3. **`AdminKpiCard` & `AdminAttentionBanner`**:
   - Số liệu dùng `CountingNumber`, có badge `%` tăng/giảm, sparkline hoặc sub-metric rõ ràng.
   - `AdminAttentionBanner` đặt trên đầu Dashboard để gom toàn bộ việc cần xử lý khẩn cấp (đơn thanh toán sau hủy, HĐĐT kẹt, rút tiền affiliate quá hạn, cảnh báo Critical, câu hỏi AI chưa trả lời).
4. **`AdminFilterToolbar`**: Thanh lọc chuẩn hóa gồm ô tìm kiếm debounce, quick-filter pills (All / Active / Pending / Error), chọn khoảng ngày, nút `Export` và `Refresh` có trạng thái quay.
5. **`AdminDataTable` + Mobile Card Fallback**: Header sticky, sort indicator, row hover mượt, bulk selection bar nổi phía dưới khi tick chọn nhiều dòng, `CopyButton` cho ID/email/mã đơn/token, và `Skeleton` shimmer khi tải.
6. **`AdminInspectorSheet`** (dùng `animate-ui/primitives/Sheet`): Ngăn kéo trượt từ bên phải (`480px–640px`) để xem chi tiết & thao tác ngay tại chỗ cho Member, Order, E-Invoice, Voucher, Ticket, Alert, Audit Log.

---

## 4. Thiết kế lại Chi tiết theo Từng Nhóm Trang & Tính năng

### Nhóm 1: Tổng quan & Tăng trưởng
- **`AdminDashboard.jsx` → Executive Command Center**:
  - **Tầng 1 — Attention Strip**: Banner cảnh báo ưu tiên cao (chỉ hiện các mục `> 0`, bấm vào nhảy thẳng tới danh sách đã lọc sẵn).
  - **Tầng 2 — KPI Grid (4–6 cards)**: Doanh thu kỳ, Đơn hàng mới, Thành viên trả phí / Dùng thử, Chi phí AI trong ngày, Tình trạng hệ thống (DB/Redis/Queue badge). Có bộ lọc nhanh `Hôm nay / 7 ngày / 30 ngày / Tháng này`.
  - **Tầng 3 — Charts (2 cột)**: Biểu đồ doanh thu theo ngày/tháng + Biểu đồ tăng trưởng người dùng & kích hoạt gói (tối ưu tooltip chuẩn Light/Dark).
  - **Tầng 4 — Live Activity & Recent Orders**: Đơn hàng gần nhất + Cảnh báo/Ticket mới nhất kèm nút mở `Sheet` xem nhanh.
- **`AdminFunnelPage.jsx` → Activation Funnel**:
  - Trực quan hóa từng bước chuyển đổi (Đăng ký → Xác thực → Tạo tài sản đầu tiên → Kết nối kênh → Chạy chiến dịch → Trả phí) dạng thanh tiến độ tỷ lệ chuyển đổi + bảng cohort drop-off để biết người dùng rớt ở bước nào nhiều nhất.
- **`AdminTrafficPage.jsx` *(mới)* → Website Traffic Analytics (`/admin/traffic`)**:
  - **Dữ liệu nền sẵn có**: Tận dụng bảng `landing_page_events` (hiện đã ghi `POST /api/public/landing-analytics/view` cho trang chủ `slug = 'l'` và các landing page với `visitor_id`, `utm_source`, `utm_medium`, `utm_campaign`, `referrer`, `user_agent`). Mở rộng tracking nhẹ cho các route public (`/pricing`, `/news`, `/news/:slug`, `/contact`, `/register`).
  - **Giao diện & Chỉ số**:
    - KPI cards: Tổng lượt xem (Pageviews), Khách truy cập duy nhất (Unique Visitors), Lượt bấm CTA, Tỷ lệ chuyển đổi sang Đăng ký / Lead.
    - Biểu đồ đường/vùng theo giờ hoặc theo ngày (`Hôm nay / 7 ngày / 30 ngày / 90 ngày`).
    - Bảng phân tích **Nguồn Traffic (`utm_source`, `utm_campaign`, `referrer`)**, **Top trang xem nhiều nhất**, và **Thiết bị (Mobile / Desktop)** parse từ `user_agent`.

### Nhóm 2: Khách hàng & Doanh thu
- **`AdminMembersPage.jsx` (tách nhỏ từ 66 KB)**:
  - Tách thành: `MembersFilterBar`, `MembersTable`, `MemberInspectorSheet` (gồm tabs: *Tổng quan & Gói*, *Hạn mức & Credits*, *Đơn hàng*, *Thao tác nhanh*: gia hạn, đổi gói, khóa/mở, cộng/trừ quota, impersonate nếu hỗ trợ).
  - Bổ sung quick-segment chips: *Tất cả*, *Đang trả phí*, *Sắp hết hạn*, *Dùng thử*, *Bị khóa*.
- **`AdminOrdersPage.jsx` & `AdminEinvoicesPage.jsx` & `AdminFormsPage.jsx`**:
  - Chuẩn hóa timeline trạng thái đơn hàng trong `OrderInspectorSheet` (Tạo đơn → Thanh toán PayOS → Kích hoạt gói → Xuất HĐĐT).
  - Nút xử lý nhanh cho đơn `paid_after_cancelled` và nút retry xuất/đồng bộ HĐĐT kẹt ngay trong Sheet.
- **`AdminPlansPage.jsx` & `AdminVouchersPage.jsx`**:
  - `AdminPlansPage`: Chuyển sang **Plan Comparison Matrix + Card Grid** (dễ so sánh giá tháng/năm, hạn mức email/Zalo/AI/landing page giữa các gói, bật/tắt `Switch` active, mở `Sheet` sửa chi tiết).
  - `AdminVouchersPage` (tách nhỏ từ 47 KB): Tách `VoucherStatsHeader`, `VoucherTable`, `VoucherFormModal`, `VoucherUsageSheet` (xem ai đã dùng mã nào).
- **`AdminAffiliatePage.jsx`**:
  - Tách rõ 2 tab: **Yêu cầu rút tiền** (highlight `affiliateWithdrawalUrgency` quá hạn SLA, duyệt/từ chối hàng loạt) và **Danh sách CTV & Hoa hồng**.

### Nhóm 3: AI Operations (`/admin/ai-ops/*`)
- Gom `AdminAiUsagePage`, `AdminAiModelsPage`, `AdminHelpUnansweredPage` vào chung **AI Ops Hub** (`AdminAiOpsPage.jsx` dùng `AdminTabs`):
  - **Tab Chi phí & Sử dụng**: KPI tổng token, chi phí ước tính, top user/tính năng ngốn token (`hero_consultation`, `chatbot`, `landing_ai`), biểu đồ theo ngày/model.
  - **Tab Cấu hình Model & Fallback**: Card theo từng nhóm tác vụ (Chat, Landing, Tư vấn trang chủ, Embedding), chọn model chính + model dự phòng, test ping trực tiếp.
  - **Tab Câu hỏi chưa trả lời**: Hàng đợi các câu hỏi mà trợ lý AI/Help bot trả lời chưa đạt hoặc bị khách báo chưa hài lòng → có nút **"Tạo bài Help từ câu hỏi này"** chuyển thẳng sang `AdminHelpArticleEditPage` với tiêu đề điền sẵn.

### Nhóm 4: Hỗ trợ & Truyền thông
- **`AdminSupportTicketsPage.jsx` & `AdminSupportTicketDetailPage.jsx`**:
  - Nâng cấp thành **Split-view Inbox (Master-Detail)** giống giao diện CSKH hiện đại: danh sách ticket bên trái (lọc theo trạng thái/ưu tiên/chưa đọc), khung hội thoại & ghi chú nội bộ bên phải, hỗ trợ trả lời nhanh mà không phải load lại cả trang.
- **`NotificationCenter.jsx` (48 KB) & `BulkNotificationPage.jsx`**:
  - Tách thành: **Composer (Soạn & Chọn kênh In-app / Email / Push)** + **Preview trực tiếp** + **Lịch sử chiến dịch thông báo & tỷ lệ đọc/gửi**.
- **`AdminWelcomeEmailPage.jsx`**:
  - Bố cục 2 cột: Form cấu hình & biến mẫu bên trái, **Live Email Preview (Desktop/Mobile toggle)** bên phải, kèm nút "Gửi email test".

### Nhóm 5: Nội dung & Thương hiệu (CMS)
- **`AdminNewsPage.jsx` & `AdminNewsEditPage.jsx` / `AdminHelpArticlesPage.jsx` & `AdminHelpArticleEditPage.jsx`**:
  - Thống nhất layout CMS: Danh sách có lọc theo chuyên mục/trạng thái Publish-Draft, thumbnail preview; trang Edit chia **Canvas soạn thảo chính (trái)** + **Thanh Publish / SEO / Slug / Chuyên mục (phải)**.
- **`LandingPageCustomizer.jsx` (chuyển/chuẩn hóa cấu trúc về `admin/`)**:
  - Đồng bộ header, tabs (`Testimonials`, `Featured Courses`, `Sections`), drag/order controls và live preview link.
- **`AdminMenuCategoriesPage.jsx`**:
  - Chuẩn hóa giao diện kéo-thả/sắp xếp chuyên mục cho cả Superadmin và App Workspace kèm cảnh báo mục rỗng/link ngoài rõ ràng.

### Nhóm 6: Hệ thống & Giám sát (`/admin/health/*`, Alerts, Audit Logs)
- **`AdminSystemHealthPage.jsx` (4 tabs: Server, Delivery, Diagnostic, Cron)**:
  - Header tổng hợp trạng thái 4 thành phần (DB Pool, Redis, BullMQ Workers, Disk/Memory) + nút Auto-refresh (`Switch` 10s/30s).
  - Tách `DiagnosticPage.jsx` (51 KB) thành các panel nhỏ theo từng kênh/dịch vụ (Email SMTP, Zalo Personal/OA, Telegram MTProto, WhatsApp Baileys, Send Quota Reconcile).
  - `AdminCronStatusPanel`: Hiện trạng thái chạy gần nhất, lần chạy tiếp theo, thời gian chạy, nút "Chạy ngay" (Trigger) có xác nhận.
- **`AdminAlertsPage.jsx` & `AdminAuditLogsPage.jsx`**:
  - `AdminAlertsPage`: Badge mức độ (`critical`, `warning`, `info`), nút Resolve/Acknowledge nhanh, mở `Sheet` xem stack/context.
  - `AdminAuditLogsPage`: Lọc theo actor, action, resource; click dòng mở `Sheet` xem **JSON Diff (Before / After)** dễ đọc kèm `CopyButton`.

---

## 5. Lộ trình Triển khai Đề xuất (4 Waves)

| Wave | Mục tiêu chính | File / Khu vực tác động | Tiêu chí xong (DoD) |
|---|---|---|---|
| **Wave 1: Nền tảng & Điều hướng** | Tái cấu trúc `navConfig` & `adminMenuLayout` (6 nhóm), nâng cấp `AdminTabs`, xây `AdminCommandPalette`, `AdminFilterToolbar`, `AdminInspectorSheet`, `AdminKpiCard`. | `navConfig.jsx`, `adminMenuLayout.js`, `Header.jsx`, `App.jsx`, `features/admin/components/*`, `AdminSystemHealthPage.jsx`, `AdminAiOpsPage.jsx` | Menu mới gọn, không gãy route cũ (`/admin/ai-models` redirect/alias mượt), `navRoutes.spec.jsx` & `tailwindClassesExist.spec.js` pass. |
| **Wave 2: Command Center, Traffic & Doanh thu** | Thiết kế lại `AdminDashboard`, bổ sung `AdminTrafficPage` (`/admin/traffic`), tách nhỏ `AdminMembersPage`, `AdminOrdersPage`, `AdminVouchersPage`, `AdminPlansPage`, `AdminAffiliatePage`, `AdminEinvoicesPage`. | `pages/admin/AdminDashboard.jsx`, `AdminTrafficPage.jsx`, `AdminMembersPage.jsx`, `AdminOrdersPage.jsx`, `AdminPlansPage.jsx`, `AdminVouchersPage.jsx`, `AdminAffiliatePage.jsx` | Toàn bộ Inspector dùng `Sheet`, `CountingNumber`, `Skeleton` shimmer; các spec `AdminDashboard.spec`, `AdminMembersPage.spec`, `AdminOrdersPage.spec`, `AdminVouchersPage.*.spec` pass. |
| **Wave 3: AI Ops, Hỗ trợ & CMS** | Gộp AI Models vào AI Ops Hub, nâng cấp `AdminSupportTicketsPage` sang Split-view, tách `NotificationCenter`, chuẩn hóa layout 2 cột cho `AdminNewsEditPage`, `AdminHelpArticleEditPage`, `AdminWelcomeEmailPage`. | `AdminAiOpsPage.jsx`, `AdminAiModelsPage.jsx`, `AdminSupportTicketsPage.jsx`, `NotificationCenter.jsx`, `AdminNews*`, `AdminHelp*`, `AdminWelcomeEmailPage.jsx` | Luồng tạo bài Help từ `Unanswered` hoạt động; ticket split-view responsive desktop/mobile; test spec pass. |
| **Wave 4: Hệ thống, Giám sát & Kiểm định** | Tách nhỏ `DiagnosticPage` (51 KB), nâng cấp `AdminAlertsPage` & `AdminAuditLogsPage` với JSON Diff Sheet, Audit Light/Dark + Mobile + Playwright E2E. | `DiagnosticPage.jsx`, `AdminSystemPage.jsx`, `AdminDeliveryMonitorPage.jsx`, `AdminCronStatusPanel.jsx`, `AdminAlertsPage.jsx`, `AdminAuditLogsPage.jsx` | `cd frontend && npm test`, `npm run lint`, `npm run build` và `e2e/` pass 100%; cập nhật `graphify update .`. |
