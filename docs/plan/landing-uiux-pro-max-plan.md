# Kế hoạch Thiết kế lại Toàn bộ Landing Page theo UI/UX Pro Max + Animate UI

- **Phương pháp luận**: Kết hợp [`nextlevelbuilder/ui-ux-pro-max-skill`](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) (Domain-Driven B2B SaaS Design System, Conversion-Focused Pruning, Anti-Pattern Guardrails) và [`imskyleen/animate-ui`](https://github.com/imskyleen/animate-ui).
- **Phạm vi**: `HeroNavbar.jsx`, `PublicFooter.jsx`, `HeroPage.jsx`, `PricingPage.jsx`, `ContactPage.jsx`.
- **Ràng buộc bất biến**:
  - Giữ nguyên `data-edit="..."` cho Landing Customizer.
  - Không vi phạm [`publicFalseClaims.spec.js`](file:///d:/CodeProject/UKNOW/frontend/src/test/publicFalseClaims.spec.js) (không bịa số liệu/cam kết).
  - Tuân thủ Tailwind CSS 3 (`tailwindClassesExist.spec.js`) và Dark Mode `dk-*` (`noDarkVariants.spec.js`).

---

## 1. Design System Profile (UI/UX Pro Max — B2B AI & Marketing SaaS)

| Thuộc tính | Quyết định Thiết kế | Lý do (Pro Max Rationale) |
|---|---|---|
| **Phong cách chủ đạo** | **Clean Editorial SaaS + Subtle Bento** | Tránh "AI purple/pink cliché" và tránh nền chấm bi + hình khối trang trí rối mắt; dùng bề mặt sạch (`#ffffff` / `dk-bg`), phân tách nhịp bằng viền mảnh `1px` và độ tương phản rõ nét. |
| **Bảng màu** | Nền sáng sạch + Cam thương hiệu (`#ee7518`) cho CTA chính + Emerald (`#10b981`) cho trạng thái/trust + `dk-*` cho Dark Mode. | Cam `#ee7518` tạo độ nổi cao trên nền trắng/slate, đúng nhận diện FounderAI. |
| **Anti-Patterns cần loại bỏ** | 1. Header nổi không sticky (cuộn là mất CTA).<br>2. Lặp section có thông điệp trùng nhau khiến trang quá dài.<br>3. Nền chấm bi lặp lại ở mọi section.<br>4. Hero section quá cao đẩy bảng giá / form liên hệ xuống dưới màn hình đầu tiên. | Mỗi pixel đều phải phục vụ mục tiêu: **Hiểu giá trị → Tin tưởng → Dùng thử / Liên hệ**. |

---

## 2. Đề xuất Cắt bỏ & Tinh gọn (Pruning Plan)

| Thành phần | Hiện trạng thừa / rối | Đề xuất Cắt bỏ / Gộp |
|---|---|---|
| **`HeroNavbar.jsx`** | Pill nổi `max-w-[760px]` không sticky, chật chội khi có 3 link + 2 switcher + CTA. | Đổi sang **Sticky Frosted Glass Header** (`sticky top-0`, `max-w-6xl`, `backdrop-blur-md`) để CTA luôn trong tầm tay khi cuộn. |
| **`PublicFooter.jsx`** | Cột Pháp lý 11 link xếp dọc 1 hàng làm footer quá cao; 3 nút social (`facebook.com`, `linkedin.com`, `youtube.com`) trỏ link chung chung. | Chia 11 link pháp lý thành **2 cột nhỏ (`grid-cols-2`)** giúp footer gọn ~40% chiều cao; **bỏ 3 icon social link chung chung**; giữ nguyên thông tin pháp nhân DIGISO & logo Bộ Công Thương. |
| **`HeroPage.jsx`** | 6 sections dài: Hero → 6 Features → 4 Steps → CampaignFlowLauncher → 4 Benefits (trùng ý với Features) → Section DIGISO riêng (`py-24` chỉ có 1 logo + link ngoài). | **Bỏ Section 3 (4 Benefits trùng lặp)** và **gộp Section 4 (DIGISO)** thành **Final CTA + Trust Bar** gọn ở cuối trang trước Footer. Trang chỉ còn **4 nhịp rõ ràng**: Hero + Mockup → Bento Features (6 ô) → Interactive Demo (`CampaignFlowLauncher`) + 4 Steps → Final CTA & DIGISO Trust. |
| **`PricingPage.jsx`** | Hero đầu trang cao (`pt-10 pb-12`) đẩy bảng giá xuống dưới màn hình đầu tiên. | Thu gọn thành **Compact Header** (`pt-8 pb-6`) để **3 thẻ bảng giá nằm ngay trong màn hình đầu tiên** trên desktop. |
| **`ContactPage.jsx`** | Có riêng 1 Hero Section ở trên rồi mới tới 2 cột Form/Kênh liên hệ, bắt người dùng cuộn mới thấy form. | **Bỏ Hero Section thừa** — đưa tiêu đề + mô tả ngắn + trạng thái giờ làm việc lên thẳng phần đầu của **2-Column Split Layout**. |

---

## 3. Kế hoạch Thiết kế lại Từng File

### Bước 1 — Layout Chung (`HeroNavbar.jsx` & `PublicFooter.jsx`)
- **`HeroNavbar.jsx`**: Sticky full-width frosted glass (`h-16`), `max-w-6xl`, active indicator `layoutId="public-nav-underline"`, giữ `LanguageSwitcher`, `ThemeToggleButton`, `UserMenu` / CTA.
- **`PublicFooter.jsx`**: Nền tối sắc nét, 11 link pháp lý chia 2 cột gọn, giữ nguyên thông tin pháp nhân + logo BCT, bỏ 3 nút social placeholder.

### Bước 2 — `HeroPage.jsx` (Trọng tâm)
- **Hero**: `BubbleBackground` nhẹ + badge pulsing + `HighlightText` + `RippleButton` CTA chính + CTA phụ + 3 trust pills + **`HeroDashboardMock` trong khung Browser Window** (`app.founderai.biz` + 3 traffic dots).
- **Bento Grid Features (6 ô)**: Card 1 (`Landing Page & Lead`) và Card 3 (`AI Chatbot`) có visual highlight nổi bật nhẹ; đồng bộ hover lift (`whileHover={{ y: -3 }}`).
- **How It Works (4 bước) + Interactive Campaign Demo (`CampaignFlowLauncher`)**: Đặt liền mạch thành khối "Cách hoạt động & Mô phỏng thực tế".
- **Final CTA + DIGISO Trust Strip**: Khối kêu gọi hành động cuối trang dẫn về `/register` & `/pricing` kèm badge "Phát triển bởi DIGISO" nhỏ gọn.

### Bước 3 — `PricingPage.jsx` & `ContactPage.jsx`
- **`PricingPage.jsx`**: Compact Header → `PricingSection` nằm ngay trong viewport đầu → `Accordion` FAQ gọn gàng.
- **`ContactPage.jsx`**: Bỏ Hero thừa → Split 2 cột ngay đầu trang (Trái: Trạng thái live + 4 kênh liên hệ + `CopyButton`; Phải: Form liên hệ + `AnimatePresence` success).

### Bước 4 — Kiểm định (Verification Gate)
- Chạy `publicFalseClaims.spec.js`, `tailwindClassesExist.spec.js`, `noDarkVariants.spec.js`.
- Chạy `npm run lint` và `npm run build`.
