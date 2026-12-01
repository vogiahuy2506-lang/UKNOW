<div align="center">

<h1>🚀 FounderAI</h1>

<p>
  <strong>Nền tảng Marketing Automation đa kênh, AI Chatbot &amp; Bán hàng tích hợp cho thị trường Việt Nam</strong>
</p>

<p>
  Email &amp; Zalo Automation • Customer Segmentation • AI Chatbot Studio • Landing Page CMS • Course &amp; Marketplace • PayOS
</p>

<p>
  <a href="https://github.com/vogiahuy2506-lang/UKNOW/actions/workflows/test-backend.yml">
    <img src="https://github.com/vogiahuy2506-lang/UKNOW/actions/workflows/test-backend.yml/badge.svg?branch=main" alt="CI Backend Tests" />
  </a>
  <a href="https://github.com/vogiahuy2506-lang/UKNOW/actions/workflows/lint.yml">
    <img src="https://github.com/vogiahuy2506-lang/UKNOW/actions/workflows/lint.yml/badge.svg?branch=main" alt="Lint" />
  </a>
  <a href="https://github.com/vogiahuy2506-lang/UKNOW/actions/workflows/deploy-backend.yml">
    <img src="https://github.com/vogiahuy2506-lang/UKNOW/actions/workflows/deploy-backend.yml/badge.svg?branch=main" alt="Deploy Backend" />
  </a>
  <a href="https://github.com/vogiahuy2506-lang/UKNOW/actions/workflows/deploy-frontend.yml">
    <img src="https://github.com/vogiahuy2506-lang/UKNOW/actions/workflows/deploy-frontend.yml/badge.svg?branch=main" alt="Deploy Frontend" />
  </a>
</p>

<p>
  <a href="#-quick-start">Quick Start</a> •
  <a href="#-kiến-trúc--tech-stack">Kiến trúc</a> •
  <a href="#-testing">Testing</a> •
  <a href="#-cicd--deploy">CI/CD</a> •
  <a href="#-tài-liệu-hệ-thống">Tài liệu</a> •
  <a href="#-landing-page-cms--luồng-lead-v20">Landing CMS</a>
</p>

</div>

<hr />

## 🧭 Tổng quan &amp; Tài liệu Hệ thống

<table>
  <thead>
    <tr>
      <th align="left">Tài liệu</th>
      <th align="left">Vai trò</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><a href="./AGENTS.md"><strong><code>AGENTS.md</code></strong></a></td>
      <td>Nguồn chuẩn cho AI Agent &amp; Kỹ sư: tech stack, lệnh dev/test, guardrails Tailwind 3, quy tắc nghiệp vụ.</td>
    </tr>
    <tr>
      <td><a href="./DESIGN.md"><strong><code>DESIGN.md</code></strong></a></td>
      <td>Design System, bảng màu Light/Dark (<code>dk-*</code>), quy chuẩn tích hợp <strong>Animate UI</strong> (<code>imskyleen/animate-ui</code>).</td>
    </tr>
    <tr>
      <td><a href="./PRODUCT.md"><strong><code>PRODUCT.md</code></strong></a></td>
      <td>Đặc tả sản phẩm, vai trò người dùng &amp; bản đồ toàn bộ module tính năng.</td>
    </tr>
    <tr>
      <td><a href="./docs/plan/animate-ui-redesign-plan.md"><strong><code>docs/plan/animate-ui-redesign-plan.md</code></strong></a></td>
      <td>Kế hoạch nâng cấp toàn bộ giao diện hệ thống lên <strong>Animate UI</strong> (5 Phases).</td>
    </tr>
    <tr>
      <td><a href="./docs/quyet-dinh-san-pham.md"><strong><code>docs/quyet-dinh-san-pham.md</code></strong></a></td>
      <td>Sổ quyết định sản phẩm: những chốt đã ra, vì sao và cái gì đã bị bác bỏ.</td>
    </tr>
    <tr>
      <td><a href="./docs/bay-ky-thuat.md"><strong><code>docs/bay-ky-thuat.md</code></strong></a></td>
      <td>Tổng hợp bẫy kỹ thuật thực tế &amp; dấu hiệu nhận biết.</td>
    </tr>
    <tr>
      <td><a href="./docs/lich-su-tinh-nang-2026-09.md"><strong><code>docs/lich-su-tinh-nang-2026-09.md</code></strong></a></td>
      <td>Nhật ký tính năng theo tháng kèm commit.</td>
    </tr>
    <tr>
      <td><a href="./backend/tests/integration/README.md"><strong><code>backend/tests/integration/README.md</code></strong></a></td>
      <td>Hướng dẫn chạy Integration Test với PostgreSQL.</td>
    </tr>
    <tr>
      <td><a href="./backend/ARCHITECTURE_REFACTOR_MAP.md"><strong><code>backend/ARCHITECTURE_REFACTOR_MAP.md</code></strong></a></td>
      <td>Bản đồ cấu trúc &amp; refactor backend.</td>
    </tr>
  </tbody>
</table>

> 💡 `CLAUDE.md` (nếu dùng cục bộ) là file local gitignored — liên hệ team để lấy bản mới nhất nếu cần.

---

## ⚡ Quick Start

<table>
  <thead>
    <tr>
      <th align="left">Dịch vụ</th>
      <th align="left">Thư mục</th>
      <th align="left">Port</th>
      <th align="left">Lệnh khởi chạy</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><strong>Backend API</strong></td>
      <td><code>backend/</code></td>
      <td><code>5001</code></td>
      <td><code>cd backend &amp;&amp; npm install &amp;&amp; npm run dev</code></td>
    </tr>
    <tr>
      <td><strong>Frontend Web</strong></td>
      <td><code>frontend/</code></td>
      <td><code>5174</code></td>
      <td><code>cd frontend &amp;&amp; npm install &amp;&amp; npm run dev</code></td>
    </tr>
  </tbody>
</table>

---

## 🧱 Kiến trúc &amp; Tech Stack

<table>
  <thead>
    <tr>
      <th align="left">Tầng</th>
      <th align="left">Công nghệ sử dụng</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><strong>Backend</strong></td>
      <td>Node.js 20 (ESM) • Express 4 • PostgreSQL 16 • BullMQ + Redis • JWT • node-cron • Google Gemini • PayOS • Nodemailer / SendGrid • <code>zca-js</code> (Zalo) • Baileys (WhatsApp) • mtcute (Telegram)</td>
    </tr>
    <tr>
      <td><strong>Frontend</strong></td>
      <td>React 18 • Vite 5 • JavaScript (<code>.js</code>/<code>.jsx</code>) • React Router v6 • Zustand • TanStack Query v5 • React Hook Form + Zod • Tailwind CSS 3 • Recharts • Reactflow • Tiptap • Monaco Editor • <em>Nâng cấp Animate UI (<code>motion</code>)</em></td>
    </tr>
    <tr>
      <td><strong>Testing</strong></td>
      <td>Backend: Jest 29 (ESM) + Supertest + PostgreSQL 16 • Frontend: Vitest + Testing Library + jsdom • E2E: Playwright</td>
    </tr>
    <tr>
      <td><strong>DevOps</strong></td>
      <td>GitHub Actions • Docker • VPS SSH Deploy</td>
    </tr>
  </tbody>
</table>

> ⚠️ **Lưu ý vận hành Campaign Engine:** Backend giữ state trong RAM (`activeRunIds`, rate-limit Zalo, mutex tài khoản). **Chỉ chạy 1 container/replica backend** cho luồng chạy campaign. Thêm replica thứ 2 khi chưa chuyển guard sang Redis/DB lock sẽ gây gửi trùng và nhân đôi hạn mức Zalo.

---

## 🧪 Testing

Backend có 2 layer test, **gating mọi PR và deploy lên production**:

<table>
  <thead>
    <tr>
      <th align="left">Loại test</th>
      <th align="left">Lệnh chạy</th>
      <th align="center">Số lượng</th>
      <th align="center">Thời gian</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><strong>Unit</strong></td>
      <td><code>cd backend &amp;&amp; npm run test:unit</code></td>
      <td align="center">147</td>
      <td align="center">~1s</td>
    </tr>
    <tr>
      <td><strong>Integration</strong></td>
      <td><code>cd backend &amp;&amp; npm run test:integration</code></td>
      <td align="center">403</td>
      <td align="center">~30s</td>
    </tr>
    <tr>
      <td><strong>Tất cả Backend</strong></td>
      <td><code>cd backend &amp;&amp; npm run test:all</code></td>
      <td align="center">550</td>
      <td align="center">~45s</td>
    </tr>
    <tr>
      <td><strong>Frontend</strong></td>
      <td><code>cd frontend &amp;&amp; npm test</code></td>
      <td align="center">—</td>
      <td align="center">Vitest + Guardrails</td>
    </tr>
  </tbody>
</table>

<details>
<summary><strong>🐳 Hướng dẫn chạy PostgreSQL Test Container (port 5433) cho Integration Test</strong></summary>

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

<details>
<summary><strong>🪝 Git Hooks (Husky pre-push)</strong></summary>

Repo cấu hình sẵn `pre-push` hook chạy unit test (~1s) trước mỗi `git push`. Tự kích hoạt sau khi chạy `npm install` ở thư mục gốc:

```bash
npm install   # tự cài husky qua script prepare
```

Bypass khẩn cấp (chỉ dùng khi thực sự cần):

```bash
git push --no-verify
```

</details>

---

## 🚀 CI/CD &amp; Deploy

```text
Push branch ──► test-backend.yml ──► CI run: unit + integration (4 shard song song)
Mở PR       ──► test-backend.yml ──► CI run: unit + integration (4 shard song song)
                                     │
                                     └► Block merge nếu fail (branch protection)

Push main   ──► deploy-backend.yml ──► unit + integration ──► Build Docker ──► SSH Deploy VPS
```

<ul>
  <li><strong>Matrix 4 shard song song:</strong> Integration test chạy song song trên 4 VM + Postgres service riêng để rút ngắn thời gian chờ.</li>
  <li><strong>Fast-path hotfix:</strong> Workflow <code>Deploy Backend</code> hỗ trợ input <code>skip_integration: true</code> (mặc định <code>false</code>) khi chạy tay để chỉ đợi schema-sync + unit + lint (~1–2 phút).</li>
  <li><strong>Migration Production:</strong> Sau khi merge vào <code>main</code>, cần <strong>chạy migration thủ công</strong> trên DB production — CI không tự apply migration lên VPS.</li>
  <li><strong>VPS Setup:</strong> Docker network phải tồn tại (ví dụ <code>docker network create uknow_network</code>); đường dẫn <code>.env</code> và volume trong <code>/root/uknow/...</code> phải khớp thực tế.</li>
</ul>

<details>
<summary><strong>🔐 Danh sách GitHub Secrets (Settings → Secrets and variables → Actions)</strong></summary>

<table>
  <thead>
    <tr>
      <th align="left">Secret</th>
      <th align="left">Mục đích</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><code>DOCKERHUB_USERNAME</code></td>
      <td>Docker Hub user/namespace để login, tag image (<code>$USER/uknow-backend</code>, <code>$USER/uknow-frontend</code>) và <code>docker pull</code> trên VPS</td>
    </tr>
    <tr>
      <td><code>DOCKERHUB_TOKEN</code></td>
      <td>Access token Docker Hub (quyền Read &amp; Write)</td>
    </tr>
    <tr>
      <td><code>VPS_HOST</code></td>
      <td>IP hoặc hostname của VPS</td>
    </tr>
    <tr>
      <td><code>VPS_USER</code></td>
      <td>User SSH (thường là <code>root</code>)</td>
    </tr>
    <tr>
      <td><code>VPS_SSH_KEY</code></td>
      <td>Private key PEM (full multiline)</td>
    </tr>
  </tbody>
</table>

</details>

---

## 📄 Landing Page CMS — Luồng Lead (v2.0)

Từ 09/2026, hệ thống **KHÔNG còn tự động chèn `<iframe>` form** mỗi khi lưu landing page. Admin tự thiết kế form đăng ký trong HTML, script `founderai-capture.js` sẽ tự động bắt dữ liệu:

```html
<!-- Ví dụ: form admin tự thiết kế trong landing page -->
<form data-founderai-capture>
  <input type="text"  name="name"  placeholder="Họ tên" required />
  <input type="email" name="email" placeholder="Email"  required />
  <input type="tel"   name="phone" placeholder="SĐT"    required />
  <button type="submit">Gửi</button>
</form>
```

<ol>
  <li>Mỗi lần lưu landing page, hệ thống tự động chèn 2 script trước <code>&lt;/body&gt;</code>:
    <ul>
      <li><code>lp-track.js</code> — ghi lượt xem &amp; tracking click trên <code>&lt;a href&gt;</code></li>
      <li><code>founderai-capture.js</code> — tự nhận diện form <code>data-founderai-capture</code> (hoặc form đầu tiên có trường email/phone) và bắt sự kiện submit</li>
    </ul>
  </li>
  <li>Khi khách submit form, script gọi <code>POST /api/public/leads</code> với payload <code>{ name, email, phone, landingPageSlug, customFields }</code>.</li>
  <li>Lead được lưu vào bảng <code>leads</code> (<code>id_user = chủ landing page</code>) và hiển thị tại <code>/app/landing-leads</code>.</li>
</ol>

<details>
<summary><strong>⚙️ Tùy chọn nâng cao &amp; Lưu ý cho Landing Page cũ</strong></summary>

<ul>
  <li><strong>Trường tùy chỉnh (<code>occupation</code>, <code>interestArea</code>, <code>cf_xxx</code>):</strong> Khai báo trong panel <em>"Form đăng ký"</em> (Canvas Editor → <code>LeadFormConfigPanel</code>). Các khóa <code>cf_*</code> không có trong khai báo sẽ bị bỏ qua lúc submit (có log cảnh báo) mà không làm mất <code>name</code>/<code>email</code>/<code>phone</code>.</li>
  <li><strong>Tắt auto-capture:</strong> Thêm <code>data-auto="0"</code> vào thẻ <code>&lt;script src=".../founderai-capture.js"&gt;</code>.</li>
  <li><strong>Landing page cũ có iframe:</strong> Nếu trang cũ đang chứa <code>&lt;iframe src="/embed/lead-form"&gt;</code> hoặc <code>&lt;section data-founder-lp-embed&gt;</code>, admin cần xóa thủ công 1 lần rồi bấm Lưu.</li>
</ul>

</details>
