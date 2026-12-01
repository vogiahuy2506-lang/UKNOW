# Kế hoạch Thiết kế lại Toàn bộ Trang Auth (UI/UX Pro Max + Animate UI)

- **Phạm vi**: `AuthLayout.jsx`, `Login.jsx`, `Register.jsx`, `ForgotPasswordPage.jsx`, `ResetPasswordPage.jsx`, `ActivatePage.jsx`.
- **Mục tiêu**: Đồng bộ ngôn ngữ thiết kế sạch, hiện đại của Landing Page mới (`HeroPage`) sang toàn bộ luồng xác thực, tăng tốc độ tải (bỏ video CDN ngoài) và cải thiện trải nghiệm nhập liệu/chuyển bước.
- **Ràng buộc**: Giữ nguyên logic `authStore`, `TwoFactorLoginStep`, `GoogleAuthButton`, `ConsentAgreementText`, tuân thủ `publicFalseClaims.spec.js` (không ghi "hỗ trợ 24/7"), `noDarkVariants.spec.js` (`dk-*`), và `tailwindClassesExist.spec.js`.

---

## 1. Phân tích Hiện trạng & Đề xuất Cắt bỏ

| Thành phần | Hiện trạng | Đề xuất Cải tiến / Cắt bỏ |
|---|---|---|
| **`AuthLayout.jsx`** | 1. Tải `<video>` từ CloudFront CDN ngoài + 2 blur orbs `600px`/`500px` (nặng GPU, chậm).<br>2. Đóng hộp `max-w-[1000px]` giữa màn hình, chia 2 mảng tối/sáng gắt. | - **Bỏ `<video>` nền ngoài & 2 blur orbs nặng**.<br>- Chuyển sang **Full-Viewport Split Layout** (`min-h-screen grid lg:grid-cols-12`): Cột trái (`lg:col-span-5`) nền `bg-slate-950` + radial spotlight cam nhẹ; Cột phải (`lg:col-span-7`) nền trắng/tối sạch (`bg-white dark:bg-dk-bg`), đặt `← Trang chủ`, `LanguageSwitcher`, `ThemeToggleButton` gọn ở góc trên phải. |
| **`Login.jsx`** | Form chuẩn nhưng nút bấm tĩnh, thông báo/2FA chuyển cảnh đơn giản. | - Nâng cấp nút submit sang Animate UI `RippleButton`.<br>- Chuyển bước Login ↔ `TwoFactorLoginStep` mượt bằng `AnimatePresence`.<br>- Chuẩn hóa input focus ring & error state. |
| **`Register.jsx`** | 2 bước Form ↔ OTP, ô OTP tĩnh, thanh tiến độ đơn giản. | - Thêm step indicator (`1. Thông tin` → `2. Xác thực Email`) với thanh tiến trình `motion.div`.<br>- Chuyển Form ↔ `OtpStep` bằng `AnimatePresence`, nút gửi dùng `RippleButton`. |
| **`ForgotPasswordPage.jsx`, `ResetPasswordPage.jsx`, `ActivatePage.jsx`** | Giao diện rời rạc, chưa đồng bộ motion và button mới. | - Đồng bộ card/icon header, `RippleButton`, và `AnimatePresence` cho trạng thái gửi email thành công / đổi mật khẩu thành công / kích hoạt tài khoản. |

---

## 2. Lộ trình Thực thi (3 Bước)

1. **Bước 1 — `AuthLayout.jsx`**: Bỏ video CDN ngoài, dựng Full-Viewport Split Layout (5/7) + topbar tiện ích (`Trang chủ`, `LanguageSwitcher`, `ThemeToggleButton`) hoạt động mượt trên cả Desktop & Mobile, Light & Dark (`dk-*`).
2. **Bước 2 — `Login.jsx` & `Register.jsx`**: Nâng cấp nút CTA (`RippleButton`), `AnimatePresence` chuyển bước 2FA/OTP, step indicator ở `Register`.
3. **Bước 3 — `ForgotPasswordPage.jsx`, `ResetPasswordPage.jsx`, `ActivatePage.jsx` + Kiểm định**: Đồng bộ toàn bộ trang Auth còn lại, chạy `publicFalseClaims.spec.js`, `noDarkVariants.spec.js`, `tailwindClassesExist.spec.js`, `npm run lint` và `npm run build`.
