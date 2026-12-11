<div align="center">

<img src="./frontend/public/logo.png" alt="FounderAI Logo" width="72" />

# FounderAI

**Nền tảng Marketing Automation đa kênh, AI Chatbot & Bán hàng tích hợp cho thị trường Việt Nam**

Email • Zalo cá nhân &amp; Nhóm • WhatsApp • Telegram • AI Chatbot Studio • Landing Page CMS • Course &amp; Marketplace • PayOS

[![CI Backend Tests](https://github.com/vogiahuy2506-lang/UKNOW/actions/workflows/test-backend.yml/badge.svg?branch=main)](https://github.com/vogiahuy2506-lang/UKNOW/actions/workflows/test-backend.yml)
[![Lint](https://github.com/vogiahuy2506-lang/UKNOW/actions/workflows/lint.yml/badge.svg?branch=main)](https://github.com/vogiahuy2506-lang/UKNOW/actions/workflows/lint.yml)
[![Deploy Backend](https://github.com/vogiahuy2506-lang/UKNOW/actions/workflows/deploy-backend.yml/badge.svg?branch=main)](https://github.com/vogiahuy2506-lang/UKNOW/actions/workflows/deploy-backend.yml)
[![Deploy Frontend](https://github.com/vogiahuy2506-lang/UKNOW/actions/workflows/deploy-frontend.yml/badge.svg?branch=main)](https://github.com/vogiahuy2506-lang/UKNOW/actions/workflows/deploy-frontend.yml)

![Node.js 20](https://img.shields.io/badge/Node.js-20_ESM-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![React 18](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)
![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Tailwind CSS 3](https://img.shields.io/badge/Tailwind_CSS-3.3-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Vite 5](https://img.shields.io/badge/Vite-5-646CFF?style=flat-square&logo=vite&logoColor=white)

[Quick Start](#quick-start) · [Kiến trúc](#kiến-trúc--tech-stack) · [Testing](#testing) · [CI/CD](#cicd--deploy) · [Landing CMS](#landing-page-cms--luồng-lead-v20) · [Tài liệu](#tài-liệu-hệ-thống)

</div>

---

## Quick Start

| Dịch vụ | Thư mục | Port | Lệnh khởi chạy |
| :--- | :--- | :--- | :--- |
| **Backend API** | `backend/` | `5001` | `cd backend && npm install && npm run dev` |
| **Frontend Web** | `frontend/` | `5174` | `cd frontend && npm install && npm run dev` |

### Cài đặt Git Hooks (Khuyến nghị)

Chạy lệnh sau ở thư mục gốc để tự động kích hoạt Husky `pre-push` hook (chạy backend unit test ~1s trước khi push):

```bash
npm install
```

*(Chỉ dùng `git push --no-verify` trong trường hợp hotfix khẩn cấp được yêu cầu rõ ràng.)*

---

## Kiến trúc & Tech Stack

| Tầng | Công nghệ thực tế |
| :--- | :--- |
| **Backend** | Node.js 20 (ESM), Express 4, PostgreSQL 16, BullMQ + Redis, JWT, `node-cron`, Google Gemini, PayOS, Nodemailer / SendGrid, `zca-js` (Zalo), Baileys (WhatsApp), `mtcute` (Telegram) |
| **Frontend** | React 18, Vite 5, JavaScript (`.js`/`.jsx`), React Router v6, Zustand, TanStack Query v5, React Hook Form + Zod, Tailwind CSS 3 (`3.3.6`), Recharts, Reactflow, Tiptap, Monaco Editor, Animate UI (`motion`) |
| **Testing** | Backend: Jest 29 (ESM) + Supertest + PostgreSQL 16 • Frontend: Vitest + Testing Library + jsdom • E2E: Playwright |
| **DevOps** | GitHub Actions, Docker, VPS SSH Deploy |

> [!WARNING]
> **Lưu ý vận hành Campaign Engine:** Backend giữ state trong RAM (`activeRunIds`, rate-limit Zalo, mutex tài khoản). **Chỉ chạy 1 container/replica backend** cho luồng campaign; chạy nhiều replica khi chưa chuyển guard sang Redis/DB lock sẽ gây gửi trùng và nhân đôi hạn mức Zalo.

> [!IMPORTANT]
> **Tailwind CSS v3 Guardrail:** Frontend sử dụng Tailwind `3.3.6` (`darkMode: 'class'`). Không dùng utility chỉ có ở Tailwind v4 (`backdrop-blur-xs`, `bg-linear-*`, `outline-hidden`, `size-*`, ...). Test `tailwindClassesExist.spec.js` sẽ chặn build/CI nếu phát hiện class không hợp lệ.

---

## Testing

Backend có 2 tầng test bắt buộc trước khi merge PR hoặc deploy production:

| Loại test | Lệnh chạy | Ghi chú |
| :--- | :--- | :--- |
| **Backend Unit** | `cd backend && npm run test:unit` | ~1s, không cần DB |
| **Backend Integration** | `cd backend && npm run test:integration` | ~30s, cần PostgreSQL test (port `5433`) |
| **Toàn bộ Backend** | `cd backend && npm run test:all` | Chạy cả unit + integration |
| **Schema & Migration** | `cd backend && npm run check:schema` | Kiểm tra khớp schema & bootstrap |
| **Frontend Test** | `cd frontend && npm test` | Vitest + `tailwindClassesExist.spec.js` |
| **Frontend Lint & Build** | `cd frontend && npm run lint && npm run build` | ESLint (tối đa 5 warnings) + Vite build |

<details>
<summary><strong>Hướng dẫn chạy PostgreSQL Test Container (port 5433) cho Integration Test</strong></summary>

```bash
# 1. Khởi chạy container Postgres riêng cho test (port 5433)
docker run -d --name uknow-test-pg -p 5433:5432 \
  -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=uknow_campaign_test postgres:16-alpine

# 2. Chạy integration test
cd backend
DB_HOST=localhost DB_PORT=5433 DB_NAME=uknow_campaign_test \
  DB_USER=postgres DB_PASSWORD=postgres npm run test:integration
```

</details>

---

## CI/CD & Deploy

```mermaid
flowchart LR
  A["Push / Pull Request"] --> B["test-backend.yml (Unit + 4-shard Integration)"]
  A --> C["test-frontend.yml (ESLint + Vitest)"]
  B -->|Merge main| D["deploy-backend.yml"]
  C -->|Merge main| E["deploy-frontend.yml"]
  D --> F["Build Docker & SSH Deploy VPS"]
  E --> F
```

- **Matrix 4 shard song song:** Integration test backend chạy song song trên 4 runner với PostgreSQL service riêng để rút ngắn thời gian CI.
- **Fast-path hotfix:** `deploy-backend.yml` hỗ trợ input `skip_integration: true` khi chạy tay (`workflow_dispatch`) để chỉ đợi schema-sync + unit + lint.
- **Migration Production:** Migration PostgreSQL trên production được **chạy thủ công** sau khi merge vào `main` — CI không tự apply migration lên VPS.
- **VPS Setup:** Docker network (ví dụ `docker network create uknow_network`), file `.env` và volume tại `/root/uknow/...` phải khớp cấu hình deploy.

<details>
<summary><strong>Danh sách GitHub Secrets (Settings → Secrets and variables → Actions)</strong></summary>

| Secret | Mục đích |
| :--- | :--- |
| `DOCKERHUB_USERNAME` | User/namespace Docker Hub để login, tag image (`$USER/uknow-backend`, `$USER/uknow-frontend`) và `docker pull` trên VPS |
| `DOCKERHUB_TOKEN` | Access token Docker Hub (quyền Read & Write) |
| `VPS_HOST` | IP hoặc hostname của VPS |
| `VPS_USER` | User SSH (thường là `root`) |
| `VPS_SSH_KEY` | Private key PEM (full multiline) |

</details>

---

## Landing Page CMS — Luồng Lead (v2.0)

Từ 09/2026, hệ thống **không còn tự động chèn `<iframe>` form** mỗi khi lưu landing page. Form được thiết kế trực tiếp trong HTML và tự động bắt dữ liệu qua `founderai-capture.js`:

```html
<!-- Ví dụ: form thiết kế trong landing page -->
<form data-founderai-capture>
  <input type="text"  name="name"  placeholder="Họ tên" required />
  <input type="email" name="email" placeholder="Email"  required />
  <input type="tel"   name="phone" placeholder="SĐT"    required />
  <button type="submit">Gửi</button>
</form>
```

1. Mỗi lần lưu landing page, hệ thống tự động chèn 2 script trước `</body>`:
   - `lp-track.js` — ghi lượt xem & tracking click trên `<a href>`
   - `founderai-capture.js` — tự nhận diện form `data-founderai-capture` (hoặc form đầu tiên có trường email/phone) và bắt sự kiện submit
2. Khi khách submit form, script gọi `POST /api/public/leads` với payload `{ name, email, phone, landingPageSlug, customFields }`.
3. Lead được lưu vào bảng `leads` (`id_user` là chủ landing page) và hiển thị tại `/app/landing-leads`.

<details>
<summary><strong>Tùy chọn nâng cao & Lưu ý cho Landing Page cũ</strong></summary>

- **Trường tùy chỉnh (`occupation`, `interestArea`, `cf_xxx`):** Khai báo trong panel *Form đăng ký* (Canvas Editor → `LeadFormConfigPanel`). Các khóa `cf_*` không nằm trong khai báo sẽ bị bỏ qua lúc submit (có log cảnh báo) mà không làm mất `name` / `email` / `phone`.
- **Tắt auto-capture:** Thêm `data-auto="0"` vào thẻ `<script src=".../founderai-capture.js">`.
- **Landing page cũ có iframe:** Nếu trang cũ đang chứa `<iframe src="/embed/lead-form">` hoặc `<section data-founder-lp-embed>`, cần xóa thủ công 1 lần rồi bấm Lưu.

</details>

---

## Tài liệu hệ thống

| Tài liệu | Vai trò |
| :--- | :--- |
| [`AGENTS.md`](./AGENTS.md) | Nguồn chuẩn cho AI Agent & Kỹ sư: tech stack, lệnh dev/test, guardrails Tailwind 3, quy tắc nghiệp vụ |
| [`DESIGN.md`](./DESIGN.md) | Design System, bảng màu Light/Dark (`dk-*`), quy chuẩn tích hợp Animate UI (`imskyleen/animate-ui`) |
| [`PRODUCT.md`](./PRODUCT.md) | Đặc tả sản phẩm, vai trò người dùng & bản đồ toàn bộ module tính năng |
| [`docs/plan/animate-ui-redesign-plan.md`](./docs/plan/animate-ui-redesign-plan.md) | Kế hoạch nâng cấp toàn bộ giao diện hệ thống lên Animate UI |
| [`docs/quyet-dinh-san-pham.md`](./docs/quyet-dinh-san-pham.md) | Sổ quyết định sản phẩm: những chốt đã ra, lý do và phương án đã bác bỏ |
| [`docs/bay-ky-thuat.md`](./docs/bay-ky-thuat.md) | Tổng hợp bẫy kỹ thuật thực tế & dấu hiệu nhận biết |
| [`docs/lich-su-tinh-nang-2026-09.md`](./docs/lich-su-tinh-nang-2026-09.md) | Nhật ký tính năng theo tháng kèm commit |
| [`backend/tests/integration/README.md`](./backend/tests/integration/README.md) | Hướng dẫn chạy Integration Test với PostgreSQL |
| [`backend/ARCHITECTURE_REFACTOR_MAP.md`](./backend/ARCHITECTURE_REFACTOR_MAP.md) | Bản đồ cấu trúc & refactor backend |

> [!NOTE]
> `CLAUDE.md` (nếu dùng cục bộ) là file local gitignored — liên hệ team để lấy bản mới nhất nếu cần.
