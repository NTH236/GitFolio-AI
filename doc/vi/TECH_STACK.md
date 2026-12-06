# Đặc tả Công nghệ, Ngôn ngữ, Thư viện & Phụ thuộc Hệ thống
## Dự án: GitFolio AI

| Thông tin tài liệu | Chi tiết |
| :--- | :--- |
| **Mã tài liệu** | `TECH-GITFOLIO-VI-001` |
| **Phiên bản** | `1.0.0` |
| **Ngày tạo** | `05/12/2026` |
| **Môi trường đích** | Local: Arch Linux x86_64 (Dell Latitude 5320, i5-11th, 16GB RAM, Iris Xe, Docker 29.x) \| CI/Prod: Node 22/24 LTS Alpine Linux |
| **Ngôn ngữ** | Tiếng Việt (`vi`) |
| **Tài liệu liên quan** | [SRS.md](./SRS.md), [DIAGRAM.md](./DIAGRAM.md), [GIT_WORK_FLOW.md](../en/GIT_WORK_FLOW.md) |

---

## 1. Ngôn ngữ, Môi trường thực thi & Framework Nền tảng

| Tên | Giải thích sơ bộ | Nguồn | Mục đích áp dụng trong dự án |
| :--- | :--- | :--- | :--- |
| **Node.js (v22/v24 LTS trên CI/Docker)** | Môi trường thực thi JavaScript/TypeScript phía máy chủ xây trên nhân V8. | https://nodejs.org | Chạy máy chủ Backend của Next.js, API Routes, bộ điều phối AI Agent, kiểm thử Vitest và tiến trình build. |
| **TypeScript (`^5.x`, `strict: true`)** | Ngôn ngữ mở rộng của JavaScript bổ sung kiểm tra kiểu dữ liệu tĩnh. | https://www.typescriptlang.org | Đồng nhất kiểu dữ liệu từ FE, BE, Prisma đến Zod; giảm mạnh lỗi suy diễn sai kiểu khi Coding Agent sinh mã. |
| **Next.js (App Router, `^15.x`)** | Framework full-stack dựa trên React hỗ trợ SSR, Server Components và API Route Handlers. | https://nextjs.org | Đảm nhận đồng thời Frontend (Dashboard, Editor, trang Portfolio công khai `/u/[username]` SSR) và Backend API trong một kiến trúc Modular Monolith gọn nhẹ. |
| **React (`^19.x`)** | Thư viện xây dựng giao diện người dùng theo mô hình component khai báo. | https://react.dev | Dựng các trình chỉnh sửa trực tiếp 2 cột (CV/Portfolio/README) và các mẫu giao diện Portfolio tái sử dụng. |
| **pnpm (`^12.x` / Corepack)** | Trình quản lý gói Node.js tốc độ cao, tiết kiệm dung lượng ổ đĩa, phân giải phụ thuộc chặt chẽ. | https://pnpm.io | Quản lý thư viện đồng nhất qua `pnpm-lock.yaml` trên máy Arch Linux cục bộ, Docker và GitHub Actions CI. |

---

## 2. Giao diện (UI), Xem trước Markdown & Xuất CV PDF

| Tên | Giải thích sơ bộ | Nguồn | Mục đích áp dụng trong dự án |
| :--- | :--- | :--- | :--- |
| **Tailwind CSS (`^4.x` / `^3.4+`)** | Framework CSS theo hướng utility-first được biên dịch tối ưu khi build. | https://tailwindcss.com | Tạo kiểu nhanh, đồng bộ và tương thích di động cho Dashboard, Editor, 2 giao diện Portfolio (`minimal-light`, `developer-dark`) và bố cục in. |
| **shadcn/ui (nền Radix UI)** | Bộ UI component chuẩn truy cập xây bằng Tailwind, chép thẳng mã nguồn vào dự án. | https://ui.shadcn.com | Cung cấp sẵn Form, Dialog, Tabs, Card, Badge, Toast đẹp và dễ tùy biến mà không phụ thuộc thư viện CSS nặng. |
| **Lucide React** | Thư viện biểu tượng SVG siêu nhẹ, hỗ trợ tree-shaking cho React. | https://lucide.dev | Hiển thị biểu tượng trực quan trên thanh điều hướng, thẻ dự án, trang Portfolio và thanh công cụ chỉnh sửa. |
| **react-markdown + remark-gfm** | Thư viện hiển thị Markdown cho React kèm tiện ích mở rộng GitHub Flavored Markdown. | https://github.com/remarkjs/react-markdown | Hiển thị bản xem trước GFM trực tiếp (bảng, khối mã, danh sách, huy hiệu) ở cột phải trong tính năng tạo `README.md` (`FR-06`). |
| **`@react-pdf/renderer`** | Thư viện sinh tệp PDF khai báo trực tiếp từ React component, không cần trình duyệt headless. | https://react-pdf.org | Xuất tệp CV PDF 1 trang chuẩn ATS (`FR-05`), bôi đen văn bản được, tốc độ ≤ 3 giây và dung lượng ≤ 500 KB trên server miễn phí (không tốn RAM chạy Chromium). |

---

## 3. Dịch vụ Backend, Xác thực, Cơ sở dữ liệu & Kiểm định

| Tên | Giải thích sơ bộ | Nguồn | Mục đích áp dụng trong dự án |
| :--- | :--- | :--- | :--- |
| **PostgreSQL (`16-alpine`)** | Hệ quản trị CSDL quan hệ mã nguồn mở, hỗ trợ mạnh kiểu `JSONB` và chuẩn ACID. | https://www.postgresql.org | Lưu trữ 5 bảng lõi (`users`, `repositories`, `repo_analyses`, `portfolios`, `readme_drafts`) và chỉ mục cache theo Commit SHA. |
| **Prisma ORM (`^6.x`)** | Công cụ ORM cho TypeScript tự động sinh kiểu dữ liệu và quản lý SQL migration. | https://www.prisma.io | Tạo lớp truy vấn CSDL an toàn kiểu dữ liệu và chạy `prisma migrate deploy` tự động trong quy trình CD. |
| **Auth.js (NextAuth v5)** | Thư viện xác thực chuẩn cho Next.js App Router hỗ trợ OAuth 2.0. | https://authjs.dev | Xử lý đăng nhập GitHub OAuth (`FR-01`), quản lý cookie phiên HTTP-only an toàn và middleware bảo vệ API. |
| **Octokit (`@octokit/rest`)** | Bộ SDK chính thức của GitHub cho REST API có phân trang và kiểm soát rate-limit. | https://github.com/octokit/octokit.js | Lấy danh sách repo, cây thư mục lọc sạch, tệp cấu hình (`package.json`, `README.md`), ngôn ngữ và lịch sử commit (`FR-02`, `FR-03`). |
| **Zod (`^3.x`)** | Thư viện định nghĩa và kiểm định lược đồ dữ liệu thời điểm chạy cho TypeScript. | https://zod.dev | Kiểm định toàn bộ đầu vào API/biến môi trường và **ép chuẩn đầu ra JSON** của AI Agent (`FR-03`, `NFR-04`). |

---

## 4. Điều phối AI Agent & Nhà cung cấp Cloud LLM

| Tên | Giải thích sơ bộ | Nguồn | Mục đích áp dụng trong dự án |
| :--- | :--- | :--- | :--- |
| **Vercel AI SDK (`ai`)** | Bộ SDK TypeScript thống nhất hỗ trợ gọi đa nhà cung cấp LLM, Tool Calling nhiều bước và xuất đối tượng có cấu trúc. | https://sdk.vercel.ai | Điều phối Repo Analyzer AI Agent (`FR-03`) với giới hạn bước (`maxSteps`), ép kiểu Zod, đo token và chuyển đổi nhà cung cấp dự phòng chỉ bằng 1 dòng cấu hình. |
| **`@ai-sdk/google` (Gemini API)** | Gói kết nối chính thức tới mô hình Google Gemini Cloud (như Gemini Flash). | https://ai.google.dev | Nhà cung cấp Cloud LLM chính: độ chính xác gọi tool/JSON cao (80–90%), hạn mức miễn phí tốt, không tải lên GPU laptop. |
| **`@ai-sdk/groq` (Groq API)** | Gói kết nối tới hạ tầng suy luận tốc độ cao Groq LPU (như Llama 3.3 70B). | https://console.groq.com | Nhà cung cấp LLM dự phòng Tầng 2 tự động kích hoạt khi API chính lỗi `429` hoặc quá thời gian (`FR-04`). |

---

## 5. Kiểm thử, Chất lượng Mã nguồn & Bảo mật (Đánh giá Coding Agent)

| Tên | Giải thích sơ bộ | Nguồn | Mục đích áp dụng trong dự án |
| :--- | :--- | :--- | :--- |
| **Vitest (`+ @vitest/coverage-v8`)** | Framework kiểm thử đơn vị & tích hợp hiện đại cho TypeScript, tốc độ chạy cực nhanh. | https://vitest.dev | Chạy Unit/Integration Test cho dịch vụ lõi, Fallback Engine, Zod Schema; đo `% Coverage` (≥ 75%) và chạy kịch bản chấm độ chính xác Agent trên 15 repo. |
| **ESLint (`+ eslint-config-next`)** | Công cụ phân tích tĩnh kiểm tra lỗi và chuẩn mã nguồn JS/TS/Next.js. | https://eslint.org | Đảm bảo 0 lỗi lint trong chốt chặn CI và đo lường định lượng độ sạch của mã do Coding Agent sinh ra. |
| **Prettier** | Công cụ chuẩn hóa định dạng mã nguồn tự động. | https://prettier.io | Giữ phong cách định dạng đồng nhất giữa người và Coding Agent, tránh tạo diff nhiễu trong Pull Request. |
| **Gitleaks** | Công cụ quét khóa bí mật (secret scanner) tốc độ cao cho kho Git và CI. | https://github.com/gitleaks/gitleaks | Chặn sớm việc vô tình commit khóa GitHub OAuth, chuỗi kết nối DB hoặc khóa API AI (`NFR-04`). |

---

## 6. DevOps, Đóng gói, Triển khai Cloud & Giám sát

| Tên | Giải thích sơ bộ | Nguồn | Mục đích áp dụng trong dự án |
| :--- | :--- | :--- | :--- |
| **Git & GitHub** | Hệ thống quản lý phiên bản phân tán và nền tảng quản lý PR/Issue. | https://github.com | Áp dụng quy trình GitFlow, khóa nhánh bảo vệ, duyệt PR và lưu nhật ký thống kê phục vụ đánh giá Coding Agent. |
| **Docker & Docker Compose** | Nền tảng đóng gói container và điều phối đa dịch vụ cục bộ. | https://www.docker.com | Chạy đồng bộ PostgreSQL + App trên máy Arch Linux cục bộ và kiểm chứng build image sản phẩm tự động trong CI. |
| **GitHub Actions** | Nền tảng tự động hóa CI/CD tích hợp trực tiếp trong kho GitHub. | https://github.com/features/actions | Tự động chạy chốt chặn CI (Lint → Typecheck → Vitest → Gitleaks → Docker Build) trên mỗi PR và kích hoạt triển khai CD. |
| **Neon (Serverless PostgreSQL)** | Dịch vụ PostgreSQL đám mây không máy chủ có gói miễn phí và kết nối TLS. | https://neon.tech | Lưu trữ cơ sở dữ liệu cho môi trường Staging và Production thực tế với chi phí 0 đồng. |
| **Vercel** *(hoặc Render / Railway)* | Nền tảng triển khai đám mây (PaaS) hỗ trợ tự động HTTPS và Preview URL theo PR. | https://vercel.com (hoặc https://render.com) | Triển khai ứng dụng ra địa chỉ công khai (`FR-07`); dùng Render/Railway nếu muốn triển khai trực tiếp từ Docker Image trên GHCR. |
| **Sentry** | Nền tảng thu thập và theo dõi lỗi runtime ứng dụng (gói miễn phí). | https://sentry.io | Tự động ghi nhận lỗi phát sinh trên môi trường Production (`FR-08`) kèm stack trace đầy đủ. |
| **UptimeRobot** | Dịch vụ giám sát trạng thái hoạt động HTTP định kỳ (gói miễn phí). | https://uptimerobot.com | Kiểm tra `GET /api/health` mỗi 5 phút để đo và duy trì chỉ tiêu uptime ≥ 99% (`NFR-03`). |

---

## 7. Đánh giá Top 5 Công nghệ Quan trọng nhất trong Dự án

### 7.1 Phương pháp chấm điểm có trọng số
Các công nghệ được đánh giá trên **thang điểm 10** theo 4 tiêu chí trọng số bám sát ràng buộc đồ án (thời hạn 15 ngày, không có GPU rời, mục tiêu chính xác AI 70–85%, yêu cầu đánh giá DevOps):
* **Tầm ảnh hưởng Kiến trúc (30%):** Vai trò xương sống đối với cấu trúc toàn hệ thống.
* **Tốc độ Hoàn thành trong 15 ngày (25%):** Khả năng rút ngắn thời gian phát triển và độ tương thích cao với Coding Agent.
* **Chất lượng & Độ chính xác Đầu ra (25%):** Tác động trực tiếp tới chất lượng CV, `README.md`, Portfolio và tính ổn định.
* **Mức độ Sẵn sàng DevOps & Triển khai (20%):** Khả năng kiểm thử tự động, đóng gói đồng nhất và triển khai miễn phí.

### 7.2 Bảng xếp hạng Top 5 Công nghệ Cốt lõi

| Hạng | Công nghệ | Ảnh hưởng Kiến trúc (30%) | Tốc độ 15 ngày (25%) | Chất lượng Đầu ra (25%) | Sẵn sàng DevOps (20%) | **Điểm Tổng hợp** |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| **1** | **Next.js (App Router + TypeScript trên Node.js)** | 9,8 | 9,6 | 9,0 | 9,5 | **9,49 / 10** |
| **2** | **Vercel AI SDK (`ai`) + Gemini/Groq Cloud API** | 9,5 | 9,2 | 9,8 | 8,8 | **9,36 / 10** |
| **3** | **PostgreSQL + Prisma ORM** | 9,2 | 9,0 | 8,8 | 9,4 | **9,09 / 10** |
| **4** | **Docker + GitHub Actions (CI/CD Quality Gates)** | 8,5 | 8,4 | 9,0 | 9,9 | **8,88 / 10** |
| **5** | **Octokit (`@octokit/rest`) + Zod Validation** | 9,0 | 8,8 | 9,4 | 8,0 | **8,85 / 10** |

### 7.3 Lý do xếp hạng Top 5
1. **Hạng 1 — Next.js (App Router + TypeScript trên Node.js) [`9,49/10`]:** Loại bỏ hoàn toàn chi phí duy trì 2 kho mã nguồn FE/BE tách biệt, cấu hình CORS và triển khai kép trong khung thời gian gấp 15 ngày. Hệ sinh thái TypeScript cũng là ngôn ngữ giúp Coding Agent sinh mã chính xác nhất, đồng thời hỗ trợ sẵn SSR cho trang Portfolio công khai `/u/[username]`.
2. **Hạng 2 — Vercel AI SDK + Gemini/Groq Cloud API [`9,36/10`]:** Giải quyết triệt để nút thắt phần cứng (laptop Dell Latitude 5320 không có GPU rời) và trực tiếp tạo nên giá trị cốt lõi của sản phẩm. Hỗ trợ Tool Calling nhiều bước, ép chuẩn JSON bằng Zod và chuyển đổi nhà cung cấp dự phòng mượt mà giúp đạt vững mốc chính xác 70–85%.
3. **Hạng 3 — PostgreSQL + Prisma ORM [`9,09/10`]:** Kết hợp hoàn hảo giữa ràng buộc quan hệ chặt chẽ (`users` → `repositories` → `portfolios`) và lưu trữ `JSONB` linh hoạt cho kết quả phân tích AI. Chỉ mục duy nhất theo Commit SHA giúp bật Cache Tầng 1 (tiết kiệm >80% token AI), còn `prisma migrate deploy` tích hợp tự động mượt mà vào quy trình CD.
4. **Hạng 4 — Docker + GitHub Actions [`8,88/10`]:** Là trụ cột cho quy trình DevOps và bài toán đánh giá Coding Agent của giảng viên. Mọi Pull Request đều phải vượt qua kiểm định tự động (Lint, TypeScript, Vitest Coverage, Gitleaks, Docker Build), mang lại bảng số liệu đánh giá khách quan thay vì nhận định cảm tính.
5. **Hạng 5 — Octokit + Zod [`8,85/10`]:** Octokit đảm bảo thu thập dữ liệu gốc từ GitHub chính xác và tôn trọng rate-limit (cây thư mục, manifest, ngôn ngữ, commit), còn Zod đóng vai trò "lá chắn hợp đồng dữ liệu" ngăn cả đầu vào lỗi lẫn JSON bịa đặt của AI làm hỏng quá trình xuất CV, `README.md` và Portfolio.
