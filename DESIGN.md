# DESIGN.md — FounderAI v2 Design System (Refero Orange × Digistay × DigiPrint)

Tài liệu quy chuẩn hệ thống thiết kế thống nhất cho **FounderAI** — kết hợp:
- **Refero Styles (Orange)** (`styles.refero.design/?q=orange` — Mollie, Rulebase, Clears.ai): nền sáng ấm (chalk/paper), tương phản chữ cao, dùng **màu cam có tiết chế** chỉ cho CTA chính, trạng thái active và điểm nhấn quan trọng.
- **Digistay** (`../Digistay/DESIGN.md`): bảng màu semantic ấm (`#FBF9F6` nền giấy ấm, viền mảnh trung tính, hệ trạng thái `ok`/`warn`/`err`/`info` rõ nghĩa), khoảng thở thoáng, nhịp chuyển động spring mượt.
- **DigiPrint Studio** (`../digivectai/DESIGN.md`): chuẩn anti-slop (**không lạm dụng gradient text**, **không chồng bóng đổ mềm lên viền đậm**, **không lồng card trong card**), `tabular-nums` cho mọi con số/giá tiền/thống kê, ưu tiên độ sắc nét tiếng Việt.
- **Low-Tech Friendly Marketing UX**: thiết kế cho chủ shop và người không rành kỹ thuật — mỗi màn hình trả lời rõ *"Đang ở đâu? Chuyện gì đang xảy ra? Bấm nút nào tiếp theo?"*.

---

## 1. Triết lý Thiết kế (Core Principles)

1. **Ấm áp, Tin cậy & Chuyên nghiệp**: Tránh cảm giác "dashboard kỹ thuật lạnh lẽo". Nền sáng ấm (`#FBF9F6` cho public/marketing, `#F8FAFC` sạch cho workspace) + chữ đậm rõ ràng (`#1B1C1A` / `slate-900`) giúp đọc lâu không mỏi mắt.
2. **Cam Thương hiệu Có Tiết Chế (Restrained Orange)**: `#EE7518` / `orange-500` chỉ xuất hiện ở: CTA chính, focus ring, tab/menu đang chọn, và số bước quan trọng. Không tô gradient cam rực lên mọi icon box.
3. **1 Khối = 1 Độ nổi (Single Elevation)**: Dùng viền mảnh `1px` (`border-slate-200/80` / `dark:border-dk-border`) làm phân cấp chính; không vừa viền đậm vừa bóng đổ lớn, không lồng card trong card.
4. **Dễ dùng cho người low-tech**:
   - Không hiển thị mã lỗi/tiếng Anh kỹ thuật ra trực diện (luôn dịch tiếng Việt + gợi ý hành động + link bấm đi thẳng chỗ sửa).
   - Mỗi vùng thao tác chỉ có **1 nút hành động chính (Primary CTA)**.
   - Mọi số tiền, lượt gửi, phần trăm dùng `tabular-nums` để thẳng hàng, dễ so sánh.
   - Empty state luôn có hướng dẫn 1 câu + 1 nút bắt đầu ngay.

---

## 2. Design Tokens

### 2.1. Màu sắc
| Vai trò | Light Mode | Dark Mode (`html.dark`) | Quy tắc sử dụng |
|---|---|---|---|
| **Nền Public/Marketing** | `#FBF9F6` (Warm Paper) | `rgb(var(--dk-bg))` (`#0C1322`) | HeroPage, Pricing, Docs, Tin tức. |
| **Nền Workspace** | `#F8FAFC` (Clean Slate) | `rgb(var(--dk-bg))` | `/app/*`, `/admin/*`. |
| **Card / Panel** | `#FFFFFF` | `rgb(var(--dk-surface))` (`#1B2537`) | Dùng `1px` hairline border. |
| **Primary Accent (Orange)** | `#EE7518` (`primary-500`) / hover `#DF5C0E` | `#F19342` / `#EE7518` | CTA chính, active indicator, focus ring. |
| **Accent Soft** | `#FEF7EE` (`orange-50`) | `orange-950/40` | Nền pill nhấn nhẹ, icon container nhỏ. |
| **Ink / Text chính** | `#111315` / `slate-900` | `rgb(var(--dk-text))` | Tiêu đề, số liệu chính. |
| **Muted / Text phụ** | `#5C5852` / `slate-600` | `rgb(var(--dk-text2))` | Mô tả, chú thích (tối thiểu contrast AA). |
| **Semantic Status** | Emerald (OK) · Amber (Chờ/Cảnh báo) · Rose/Red (Lỗi) · Sky/Blue (Thông tin) | Bản `/40` tương ứng | Đồng nhất ở mọi badge, banner, toast. |

### 2.2. Typography & Spacing
- **Font UI**: `'Inter', system-ui, sans-serif` (cân nhắc mở rộng `'Be Vietnam Pro'` cho display heading ở các trang public).
- **Mono / Numbers**: `font-mono` chỉ cho mã đơn, SĐT, email gốc, phím tắt (`Ctrl+K`), và `tabular-nums` cho mọi bảng số liệu/KPI.
- **Radius chuẩn**: Card `rounded-2xl` (16px) hoặc `rounded-xl` (12px) · Button/Input `rounded-xl` hoặc `rounded-lg` · Badge/Chip `rounded-full`.
- **Touch Target**: Tối thiểu `44px` chiều cao cho nút bấm trên mobile (`< 768px`).

---

## 3. Quy tắc Đồng bộ Giao diện & Hoàn thiện Tính năng (Từng bước)

1. **Public / Marketing (`HeroPage`, `PricingPage`, `HeroNavbar`, `PublicFooter`)**
   - Nền giấy ấm `#FBF9F6` xen kẽ dải `#FFFFFF` có hairline `border-y`.
   - Hero rõ thông điệp 1 câu, 1 CTA chính nổi bật, preview sản phẩm thật ngay dưới fold.
   - Bento card tính năng tối giản: icon vuông nhẹ nền `orange-50` (không tô gradient cam toàn bộ 6 ô).
2. **Core App Workspace (Ưu tiên Low-Tech)**
   - **Onboarding & AI Home (`AiHomePage`, `Dashboard`)**: checklist 3 bước rõ ràng, ngôn ngữ gần gũi.
   - **Quản lý kênh gửi (`ChannelSettings`)**: tách rõ *Kết nối* / *Tạm nghỉ an toàn* / *Trạng thái lỗi*.
   - **Chiến dịch & Giám sát (`Campaigns`, `CampaignBuilder`, `UserDeliveryMonitorPage`)**: số liệu `tabular-nums`, badge đồng nhất, lỗi tiếng Việt + nút bấm đi thẳng chỗ sửa.
   - **Hộp thư đa kênh (`ChatbotStudioPage` / `InboxOutboxPage`)**: bố cục phẳng, lọc nhanh *Chưa đọc* / *Cần người trả lời*.
3. **Motion (`animate-ui` + `motion`)**
   - Giữ `MotionConfig reducedMotion="user"`.
   - Spring nhanh (`stiffness: 420, damping: 32`) cho tabs/dropdown; spring vừa (`stiffness: 320, damping: 28`) cho modal/drawer.
   - Không stagger bảng dữ liệu lớn; không dùng background animation trong `/app/*` hay `/admin/*`.

---

## 4. Quy tắc Cấm (Anti-Slop Guardrails)
- Không dùng `dark:` kèm màu trung tính viết cứng (`dark:text-white`, `dark:bg-slate-800`...) — luôn dùng token `dk-*` (`noDarkVariants.spec.js`).
- Không dùng class Tailwind v4 không tồn tại trong v3 (`tailwindClassesExist.spec.js`).
- Không lồng card trong card nhiều tầng gây rối mắt cho người dùng mới.
- Không hiện thông báo lỗi tiếng Anh/mã kỹ thuật thô cho chủ shop.
