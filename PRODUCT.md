# PRODUCT.md — FounderAI Product Specification

Tài liệu mô tả tổng thể sản phẩm **FounderAI** — nền tảng Marketing Automation đa kênh, AI Chatbot & Bán hàng tích hợp dành cho thị trường Việt Nam.

---

## 1. Tầm nhìn & Đối tượng sử dụng

**FounderAI** giúp doanh nghiệp vừa và nhỏ (SME), nhà đào tạo/bán khóa học, và đội ngũ kinh doanh tại Việt Nam vận hành trọn vẹn vòng đời khách hàng trên một workspace duy nhất: **Thu hút Lead → Nuôi dưỡng đa kênh → Chăm sóc bằng AI Chatbot → Chốt đơn & Thanh toán → Quản trị đội ngũ & Đối tác**.

### Nhóm người dùng & Ngữ cảnh (Contexts)
1. **Chủ Workspace (`user_admin` / Owner)**: Toàn quyền thiết lập kênh gửi, chiến dịch, AI chatbot, landing page, khóa học/sản phẩm, billing và phân quyền nhân viên.
2. **Nhân viên (`employee` context)**: Làm việc trong workspace của chủ doanh nghiệp theo ma trận phân quyền (`PermissionRoute`, `EmployeeManagement`). Bị chặn khỏi các route chỉ dành cho Owner (`OwnerRoute`).
3. **Khách hàng cuối (End-user / Lead / Học viên)**: Tương tác qua Landing Page, Form công khai, Widget AI Chatbot, trang học tập (`/learning`), trang thanh toán (`CheckoutPage`) và cổng hỗ trợ.
4. **Super Admin (`admin`)**: Vận hành toàn nền tảng tại `/admin/*` (quản lý thành viên, gói cước, AI models & usage, hóa đơn điện tử, voucher, funnel, system health, delivery monitor, support tickets, affiliate & marketplace).

---

## 2. Bản đồ Tính năng & Module Hệ thống

### 2.1. Marketing Automation Đa kênh (`Campaigns`, `Templates`, `Delivery Monitor`)
- **Kênh hỗ trợ**: Email (SMTP / SendGrid), Zalo cá nhân (`zca-js`), Zalo OA (`/oa/message/cs`, templates), WhatsApp (Baileys & API), Telegram (mtcute), Facebook Messenger, TikTok Business Messaging.
- **Campaign Builder**: Kéo thả luồng logic với Reactflow (`CampaignBuilder`), chiến dịch nhanh (`SimpleCampaign`), lịch chạy tự động (`campaignSchedule`), theo dõi tiến độ & trạng thái gửi thời gian thực (`UserDeliveryMonitorPage`).
- **Quản lý sự đồng ý (`marketing_consent`)**: Tuân thủ 3 trạng thái (`TRUE`, `NULL` chưa hỏi → vẫn gửi, `FALSE` đã từ chối → chặn tuyệt đối).

### 2.2. AI Assistant & Chatbot Studio (`AiHomePage`, `AiChatbot`, `ChatbotStudioPage`)
- **Trợ lý AI trong Workspace (`AiChatbot` side panel)**: Hỗ trợ tạo nội dung, sửa landing page, hỏi đáp dữ liệu ngay trong `MainLayout`.
- **Chatbot Studio & Public Chatbot**: Tạo chatbot đa kênh (Web Widget, Telegram, WhatsApp, Zalo, Facebook) với system instruction, RAG/tài liệu kiến thức, giới hạn credit/token.
- **Chính sách Model & Credit**: 1 model AI thống nhất toàn hệ thống do Super Admin chọn; trừ 1 credit mỗi lượt AI trả lời thành công.

### 2.3. CRM, Leads & Hộp thư Đa kênh (`Customers`, `InboxOutboxPage`, `Forms`)
- **Khách hàng & Phân nhóm**: Quản lý danh sách khách hàng (`Customers`), đồng bộ Google Sheets, phân khúc theo chiến dịch (`CampaignCustomers`).
- **Lead & Form Builder**: Tạo form đăng ký (`FormsListPage`, `FormEditorPage`), thu lead từ Landing Page qua `lp-track.js` và `founderai-capture.js` (`LandingLeadsListPage`), hỗ trợ `customFields` (`cf_*`).
- **Inbox / Outbox**: Hộp thư tập trung (`InboxOutboxPage`) để theo dõi và phản hồi hội thoại đa kênh.

### 2.4. Landing Page CMS & Canvas (`LandingCanvasPage`, `LandingPagesAdminPage`)
- **Canvas Editor**: Trình chỉnh sửa landing page trực quan, hỗ trợ preview đa thiết bị, gắn form đăng ký (`LeadFormConfigPanel`), nhờ AI tạo/chỉnh sửa HTML và tự động gắn tracking script khi lưu.
- **Multi-domain & SSL**: Hỗ trợ xuất bản theo slug hoặc tên miền riêng (`LpRendererPage`, `LpRendererByHost`).

### 2.5. Thương mại, Khóa học, Marketplace & Affiliate
- **Sản phẩm & Khóa học**: Quản lý `Products`, `Courses`, trình học tập (`LearningPage`), đơn hàng (`Orders`), và luồng thanh toán trực tuyến qua **PayOS** (`CheckoutPage`, `PaymentSuccessPage`).
- **Marketplace & Seller Dashboard**: Sàn kết nối/niêm yết sản phẩm & dịch vụ (`Marketplace`, `SellerDashboard`, `MarketplaceAnalytics`, `AdminMarketplace`).
- **Chương trình Đối tác (Affiliate)**: Ghi nhận link giới thiệu (`ReferralCapture`), theo dõi hoa hồng và rút tiền (`AffiliatePage`, `AdminAffiliatePage`).

### 2.6. Billing, Credits, Top-up & Hóa đơn điện tử
- **Quản lý gói & Nạp tiền**: `BillingHubPage`, `TopupPage`, cảnh báo sắp hết credit/gói (`CreditWarningBanner`, `TopupExpiringBanner`, `PlanExpiryModal`), khóa tính năng theo gói (`ChannelLockBadge`, `planLock.util`).
- **Hóa đơn & Voucher**: Xuất hóa đơn (`InvoicePage`, `AdminEinvoicesPage`), quản lý mã giảm giá (`AdminVouchersPage`).

### 2.7. Trung tâm Trợ giúp, Thông báo & Hỗ trợ
- **Help Center (`/huong-dan`)**: Kho bài viết hướng dẫn (`HelpIndexPage`, `HelpArticlePage`) và trợ lý tra cứu AI.
- **Thông báo & Ticket**: Chuông thông báo thời gian thực (`NotificationBell`, `NotificationsPage`), cài đặt kênh nhận thông báo, và hệ thống Support Tickets (`SupportTicketsPage`, `AdminSupportTicketsPage`).

---

## 3. Định hướng Nâng cấp Trải nghiệm (UI/UX Modernization)

Toàn bộ giao diện hệ thống đang được định hướng nâng cấp đồng bộ ("cải lão hoàn đồng") bằng **Animate UI (`imskyleen/animate-ui`)** theo kế hoạch tại [`docs/plan/animate-ui-redesign-plan.md`](./docs/plan/animate-ui-redesign-plan.md) và tiêu chuẩn trong [`DESIGN.md`](./DESIGN.md):
- Nâng tầm cảm giác hiện đại, mượt mà ở các màn hình Public (`HeroPage`, `PricingPage`, `Login`/`Register`) để tăng tỷ lệ chuyển đổi.
- Chuẩn hóa toàn bộ Modal, Drawer, Tabs, Tooltip, Dropdown, Skeleton, KPI Counters trong Workspace & Admin để thao tác nhanh, phản hồi rõ ràng mà vẫn giữ vững hiệu năng và tính ổn định của bộ test hiện có.
