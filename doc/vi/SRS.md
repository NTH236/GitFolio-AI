# Đặc tả Yêu cầu Phần mềm (SRS)
## Dự án: GitFolio AI — Hệ thống Tự động hóa CV Kỹ thuật, Portfolio Lập trình viên & Tạo tệp `README.md` từ GitHub

| Thông tin tài liệu | Chi tiết |
| :--- | :--- |
| **Mã tài liệu** | `SRS-GITFOLIO-VI-001` |
| **Phiên bản** | `1.0.0` |
| **Ngày tạo** | `05/12/2026` |
| **Mục tiêu hoàn thành** | `19/12/2026` (Lộ trình 15 ngày) |
| **Loại dự án** | Thực hành chuyên ngành Công nghệ phần mềm — Phát triển phần mềm ứng dụng Coding Agent & Quy trình DevOps |
| **Ngôn ngữ** | Tiếng Việt (`vi`) |
| **Tài liệu liên quan** | [FUTURE_EXTENSIONS.md](./FUTURE_EXTENSIONS.md), [TECH_STACK.md](./TECH_STACK.md), [DIAGRAM.md](./DIAGRAM.md), [GIT_WORK_FLOW.md](../en/GIT_WORK_FLOW.md), [PROJECT_WORK_FLOW.md](../en/PROJECT_WORK_FLOW.md) |

---

## 1. Giới thiệu

### 1.1 Mục đích tài liệu
Tài liệu Đặc tả Yêu cầu Phần mềm (SRS) này xác định chi tiết các yêu cầu chức năng, phi chức năng, mô hình dữ liệu, ràng buộc vận hành và bộ tiêu chí đánh giá định lượng cho hệ thống **GitFolio AI**. Tài liệu phục vụ hai mục tiêu cốt lõi:
1. Làm chuẩn kỹ thuật bắt buộc cho **Coding Agent** và kỹ sư kiểm duyệt (Human Reviewer) nhằm đảm bảo triển khai đúng phạm vi, không tự ý bịa đặt tính năng.
2. Làm căn cứ đánh giá khách quan chất lượng sản phẩm đầu ra và hiệu quả quy trình phát triển phần mềm kết hợp Coding Agent + DevOps.

### 1.2 Bài toán & Nỗi đau cốt lõi
Sinh viên ngành Công nghệ thông tin và lập trình viên mới ra trường thường gặp hai trở ngại lớn khi chuẩn bị hồ sơ thực tập, bảo vệ đồ án hoặc xin việc:
1. **Khó khăn khi viết CV kỹ thuật từ đầu:** Người dùng phải tự lục lại từng kho mã nguồn (repository) cũ trên GitHub, nhớ lại kiến trúc, thư viện đã dùng rồi điền thủ công vào một mẫu CV trắng tinh. Quy trình này thường mất **2–4 giờ cho mỗi lần cập nhật CV**, dễ viết lan man, thiếu số liệu và không đạt chuẩn hệ thống lọc hồ sơ tự động (ATS).
2. **Thiếu hoặc sơ sài tệp `README.md`:** Phần lớn các đồ án môn học và dự án cá nhân không có tệp `README.md` chỉn chu (thiếu huy hiệu công nghệ, tổng quan kiến trúc, hướng dẫn cài đặt), khiến nhà tuyển dụng không đánh giá đúng năng lực kỹ thuật dù mã nguồn làm tốt.

### 1.3 Đối tượng người dùng mục tiêu
| Nhóm đối tượng | Tỷ lệ ước tính | Nhu cầu trọng tâm |
| :--- | :---: | :--- |
| **Sinh viên CNTT / Khoa học Máy tính (Năm 3–4 & Mới tốt nghiệp)** | **70% – 75%** | Chuyển đổi nhanh các đồ án trên GitHub thành CV thực tập/fresher, link Portfolio công khai và tệp `README.md` chuyên nghiệp. |
| **Lập trình viên Junior (1–2 năm kinh nghiệm)** | **15% – 20%** | Cập nhật nhanh Portfolio và tài liệu dự án cá nhân/mã nguồn mở mà không tốn thời gian trình bày thủ công. |
| **Người tự học lập trình / Chuyển ngành** | **5% – 10%** | Trình bày minh chứng mã nguồn rõ ràng, trực quan để thuyết phục nhà tuyển dụng. |

### 1.4 Phạm vi sản phẩm (MVP — v1.0.0)
**Trong phạm vi bàn giao (trước 20/12/2026):**
* Đăng nhập bằng GitHub OAuth, đồng bộ và lọc danh sách repository công khai.
* AI Agent phân tích repository bằng công cụ có giới hạn (Tool Calling) và ép chuẩn đầu ra JSON Schema.
* Cơ chế dự phòng đa tầng (Cache theo mã commit SHA trong DB → Nhà cung cấp LLM dự phòng → Bộ phân tích theo quy tắc không cần AI).
* Trình tạo & chỉnh sửa CV kỹ thuật điền sẵn dữ liệu + xuất tệp PDF chuẩn ATS.
* Trình tạo tệp `README.md` đẹp, có xem trước Markdown trực tiếp (Live Preview), sao chép nhanh và tải về `.md`.
* Trang Portfolio lập trình viên công khai (`/u/[username]`) với 2 giao diện (*Minimal Light*, *Developer Dark*).
* Quy trình DevOps CI/CD hoàn chỉnh (Docker, GitHub Actions kiểm định tự động, triển khai cloud, health check, giám sát lỗi).

**Ngoài phạm vi MVP (Giai đoạn mở rộng):**
* Toàn bộ tính năng phát triển tiếp theo (so khớp JD, đẩy thẳng PR `README.md` lên GitHub, hỗ trợ private repo, đa ngôn ngữ, thống kê truy cập…) được tách riêng tại tài liệu [`FUTURE_EXTENSIONS.md`](./FUTURE_EXTENSIONS.md).

### 1.5 Thuật ngữ & Viết tắt
* **ATS (Applicant Tracking System):** Hệ thống sàng lọc CV tự động của nhà tuyển dụng; yêu cầu tệp PDF có thể bôi đen/trích xuất văn bản sạch, bố cục rõ ràng.
* **Grounding (Ràng buộc minh chứng):** Kỹ thuật ép AI chỉ được trích xuất công nghệ/thư viện thực sự tồn tại trong tệp cấu hình và dữ liệu GitHub API, chống bịa đặt thông tin.
* **Commit SHA:** Mã băm duy nhất của commit mới nhất trên nhánh mặc định, dùng làm khóa kiểm tra bộ nhớ đệm (cache invalidation).

---

## 2. Mô tả tổng quan hệ thống

### 2.1 Kiến trúc tổng thể
GitFolio AI được xây dựng theo kiến trúc **Modular Monolith Full-Stack** trên **Next.js (App Router, TypeScript)** chạy trên **Node.js**, lưu trữ bằng **PostgreSQL**, tích hợp **GitHub REST API** và **Cloud LLM API**.

```text
[Trình duyệt / Người dùng]
      │ HTTPS
      ▼
[Ứng dụng Full-Stack Next.js (Node.js Runtime)]
  ├── Tầng Giao diện (React + Tailwind CSS + shadcn/ui + Xuất PDF)
  ├── Tầng API (/api/auth, /api/repos, /api/agent, /api/portfolio, /api/readme, /api/health)
  └── Tầng Nghiệp vụ & AI Agent
        ├── Dịch vụ đồng bộ GitHub (Octokit)
        ├── Repo Analyzer AI Agent (Vercel AI SDK + Zod + 4 Tools)
        ├── Cơ chế Dự phòng & Phân tích theo Luật (Fallback Engine)
        └── Tầng Dữ liệu (Prisma ORM)
      │                      │                       │
      ▼                      ▼                       ▼
[Cơ sở dữ liệu PostgreSQL] [GitHub REST API]   [Cloud LLM API]
(Docker Local / Neon)                          (Chính: Gemini / Phụ: Groq)
```

### 2.2 Môi trường vận hành & Ràng buộc phần cứng
* **Thiết bị phát triển:** Dell Latitude 5320 (Intel Core i5 thế hệ 11, 16 GB RAM, đồ họa tích hợp Intel Iris Xe — không có GPU rời), hệ điều hành Arch Linux x86_64, Docker Engine 29.x, Docker Compose 5.x, pnpm 12.x.
* **Ràng buộc suy luận AI:** Không chạy mô hình ngôn ngữ cục bộ (Local LLM) do thiết bị không có GPU rời và cần độ chính xác cao cho Tool Calling/JSON. Mọi tác vụ AI gọi qua Cloud LLM API miễn phí/chi phí thấp với hạn mức token được kiểm soát chặt.
* **Môi trường đóng gói & CI/CD:** Cố định ảnh Docker Node LTS (`node:22-alpine` hoặc `node:24-alpine`) trong `Dockerfile` và GitHub Actions.
* **Môi trường triển khai:** Cloud PaaS miễn phí (Vercel hoặc Render/Railway) kết hợp PostgreSQL trên Neon/Supabase, chạy công khai qua HTTPS.

---

## 3. Yêu cầu Chức năng (Functional Requirements)

### `FR-01`: Xác thực GitHub OAuth & Quản lý Phiên
* **Tác nhân:** Khách / Người dùng đã đăng nhập.
* **Mô tả:** Đăng nhập bằng tài khoản GitHub (`read:user`, `user:email`, quyền đọc repository công khai).
* **Yêu cầu chi tiết:**
  1. Lưu thông tin tài khoản (`githubId`, `username`, `displayName`, `email`, `avatarUrl`, `bio`) vào PostgreSQL khi đăng nhập lần đầu.
  2. Quản lý phiên đăng nhập an toàn qua HTTP-only cookie bằng Auth.js (NextAuth v5).
  3. Hỗ trợ đăng xuất và tự động khởi tạo bản ghi Portfolio mặc định ở trạng thái `DRAFT` gắn với `username`.
* **Tiêu chí nghiệm thu:** Thời gian đăng nhập ≤ 5 giây; mọi yêu cầu chưa xác thực tới API bảo vệ trả về `401 Unauthorized`.

### `FR-02`: Khám phá, Lọc & Đồng bộ Repository
* **Tác nhân:** Người dùng đã đăng nhập.
* **Mô tả:** Lấy danh sách các kho mã nguồn công khai từ GitHub để người dùng lựa chọn phân tích.
* **Yêu cầu chi tiết:**
  1. Gọi GitHub API qua Octokit có phân trang (tối đa 100 repo/lượt đồng bộ).
  2. Mặc định ẩn các repo fork (có nút bật lại nếu muốn) và đánh dấu repo rỗng (`size === 0`).
  3. Chấm điểm độ nổi bật (heuristic score) dựa trên số sao, thời gian cập nhật gần nhất, ngôn ngữ chính và mô tả để gợi ý các dự án chất lượng lên đầu.
  4. Lưu bộ nhớ đệm siêu dữ liệu repo (`githubRepoId`, `name`, `fullName`, `defaultBranch`, `lastCommitSha`, `stars`, `languagesJson`, `pushedAt`) vào PostgreSQL.
* **Tiêu chí nghiệm thu:** Đồng bộ ≤ 50 repo hoàn tất trong ≤ 4 giây; các lần mở Dashboard tiếp theo đọc từ DB cho đến khi người dùng bấm làm mới.

### `FR-03`: AI Agent Phân tích Mã nguồn Repository
* **Tác nhân:** Người dùng đã đăng nhập (chọn 1–6 repository để phân tích).
* **Mô tả:** AI Agent tự chủ gọi các công cụ kiểm tra cấu trúc và tệp cấu hình của repository để tổng hợp nội dung kỹ thuật chuẩn xác.
* **Bộ 4 công cụ giới hạn (Tối đa 5 bước suy luận/repo):**
  1. `get_repo_tree(owner, repo, branch)`: Đọc cây thư mục sâu tối đa 3 cấp, loại bỏ `node_modules`, `.git`, `dist`, `build`, tệp lock và tệp nhị phân (giới hạn 150 mục).
  2. `read_key_files(owner, repo, paths[])`: Đọc tối đa 5 tệp giàu ngữ nghĩa (`README.md`, `package.json`, `requirements.txt`, `pyproject.toml`, `pom.xml`, `go.mod`, `Dockerfile`, tệp entry chính), cắt ngưỡng 6.000 ký tự/tệp.
  3. `get_repo_languages(owner, repo)`: Lấy thống kê tỷ lệ ngôn ngữ lập trình từ GitHub API.
  4. `get_recent_commits(owner, repo, limit=10)`: Đọc các thông điệp commit gần nhất để nắm các tính năng trọng tâm.
* **Hợp đồng đầu ra có cấu trúc (Kiểm định bằng Zod):**
  * `projectTitle` (chuỗi), `oneLineSummary` (≤ 160 ký tự), `problemSolved` (bài toán giải quyết), `architectureSummary` (tóm tắt kiến trúc), `techStack` (mảng công nghệ có căn cứ từ tệp cấu hình/GitHub), `cvHighlights` (3–4 gạch đầu dòng thành tựu chuẩn CV), `readmeDraft` (đối tượng chứa huy hiệu, tính năng, yêu cầu môi trường, bước cài đặt, hướng dẫn chạy), `evidenceFiles` (danh sách tệp Agent đã đọc), `confidenceScore` (0.0–1.0).
* **Tiêu chí nghiệm thu:** 100% kết quả lưu DB vượt qua kiểm định Zod Schema; mức tiêu thụ trung bình ≤ 3.000 token/repo.

### `FR-04`: Cơ chế Cache, Dự phòng Đa tầng & Giới hạn Tần suất
* **Tác nhân:** Hệ thống.
* **Mô tả:** Đảm bảo hệ thống hoạt động ổn định ngay cả khi hết token/quota API AI hoặc gặp sự cố mạng.
* **Yêu cầu chi tiết:**
  1. **Tầng 1 (Cache theo Commit SHA):** Nếu `repo_analyses` đã có bản ghi trùng `(repositoryId, lastCommitSha)`, trả kết quả ngay với **0 token** (trừ khi người dùng chọn phân tích lại).
  2. **Tầng 2 (Chuyển nhà cung cấp LLM):** Khi API chính (Gemini) báo lỗi `429`, `503` hoặc quá thời gian (> 20 giây), hệ thống tự động chuyển sang API dự phòng (Groq).
  3. **Tầng 3 (Bộ phân tích theo Luật — Rule-based Fallback):** Nếu toàn bộ API AI đều không khả dụng, tự động trích xuất dữ liệu từ mô tả GitHub, ngôn ngữ API, thư viện trong `package.json`/`requirements.txt` và 500 ký tự đầu của `README.md` để trả về bản nháp hợp lệ gắn nhãn `source = "RULE_FALLBACK"`.
  4. **Giới hạn tần suất (Rate Limiting):** Tối đa **10 lượt phân tích AI mới / tài khoản / 24 giờ** trên môi trường Production.
* **Tiêu chí nghiệm thu:** Khi mô phỏng thu hồi API key hoặc lỗi HTTP 429, hệ thống vẫn trả bản nháp chỉnh sửa được trong ≤ 3 giây và không sập ứng dụng.

### `FR-05`: Trình Xây dựng CV Kỹ thuật & Xuất PDF Chuẩn ATS
* **Tác nhân:** Người dùng đã đăng nhập.
* **Mô tả:** Tự động điền thông tin từ các repo đã phân tích vào mẫu CV kỹ thuật và xuất tệp PDF.
* **Yêu cầu chi tiết:**
  1. Tự động điền phần đầu (họ tên, link GitHub, email, vị trí mong muốn), nhóm kỹ năng tổng hợp (tự khử trùng lặp từ các repo) và mục Dự án nổi bật (`projectTitle`, `techStack`, `cvHighlights`, liên kết repo).
  2. Cho phép chỉnh sửa thủ công mọi trường nội dung, bổ sung Học vấn/Kinh nghiệm, ẩn/hiện và sắp xếp lại thứ tự dự án.
  3. Xuất tệp **PDF 1 trang (hoặc đa trang gọn gàng) chuẩn ATS**, văn bản chọn/sao chép được bằng `@react-pdf/renderer` (hoặc print stylesheet chuẩn), không bị cắt chữ.
* **Tiêu chí nghiệm thu:** Tệp PDF trích xuất được văn bản sạch qua `pdftotext`, dung lượng ≤ 500 KB, thời gian xuất ≤ 3 giây.

### `FR-06`: Trình Tạo Tệp `README.md` Tự động & Xem trước Trực tiếp
* **Tác nhân:** Người dùng đã đăng nhập.
* **Mô tả:** Tự động sinh tệp `README.md` đầy đủ, trình bày đẹp mắt cho từng repository đã phân tích.
* **Yêu cầu chi tiết:**
  1. Sinh mã Markdown từ dữ liệu phân tích theo mẫu chuẩn gồm: Tiêu đề & Tóm tắt, Huy hiệu công nghệ (`shields.io`), Tính năng chính, Bảng công nghệ & Kiến trúc, Cây thư mục rút gọn, Yêu cầu & Hướng dẫn cài đặt, Cách sử dụng, Giấy phép.
  2. Giao diện **2 cột trực tiếp**: bên trái chỉnh sửa mã Markdown thô, bên phải hiển thị bản xem trước chuẩn GitHub Flavored Markdown (GFM).
  3. Hỗ trợ nút **Sao chép Markdown** một chạm, **Tải xuống `README.md`**, và lưu bản nháp vào `readme_drafts`.
* **Tiêu chí nghiệm thu:** Tệp `README.md` hợp lệ chuẩn GFM, không vỡ bảng hay khối mã, đạt tối thiểu 5 mục tài liệu tiêu chuẩn.

### `FR-07`: Trình Dựng & Xuất bản Trang Portfolio Công khai
* **Tác nhân:** Người dùng đã đăng nhập (chỉnh sửa), Nhà tuyển dụng / Khách truy cập (xem công khai).
* **Mô tả:** Xây dựng và xuất bản trang hồ sơ cá nhân công khai.
* **Yêu cầu chi tiết:**
  1. Hỗ trợ **2 giao diện (theme)**: `minimal-light` và `developer-dark`.
  2. Xem trước trực tiếp (Live Preview) trước khi xuất bản.
  3. Chuyển đổi trạng thái giữa `DRAFT` (riêng tư) và `PUBLISHED` (công khai tại `/u/[username]`).
  4. Trang `/u/[username]` hiển thị bằng Server-Side Rendering (SSR), tương thích di động (responsive), có thẻ OpenGraph và tùy chọn nút tải CV PDF.
* **Tiêu chí nghiệm thu:** `/u/[username]` trả về `200 OK` khi `PUBLISHED`, trả về `404` khi `DRAFT`, hiển thị không vỡ bố cục ở độ rộng màn hình 375px.

### `FR-08`: Kiểm tra Sức khỏe Hệ thống & Ghi nhật ký Đánh giá
* **Tác nhân:** Kỹ sư DevOps / Người đánh giá.
* **Mô tả:** Cung cấp điểm kiểm tra trạng thái vận hành và lưu số liệu thực nghiệm AI Agent.
* **Yêu cầu chi tiết:**
  1. Cung cấp `GET /api/health` kiểm tra tiến trình ứng dụng và kết nối PostgreSQL (`200 OK` kèm độ trễ hoặc `503 Service Unavailable`).
  2. Ghi log JSON có cấu trúc cho mọi phiên phân tích AI (`repositoryId`, `providerUsed`, `fallbackTriggered`, `latencyMs`, `promptTokens`, `completionTokens`, `schemaValid`).
  3. Gửi lỗi runtime chưa xử lý lên Sentry ở môi trường Production.
* **Tiêu chí nghiệm thu:** `/api/health` phản hồi ≤ 300 ms; 100% phiên phân tích có bản ghi nhật ký đầy đủ.

---

## 4. Yêu cầu Phi chức năng (Chỉ số Định lượng)

| Mã | Nhóm yêu cầu | Yêu cầu & Chỉ tiêu định lượng | Phương pháp kiểm chứng |
| :--- | :--- | :--- | :--- |
| `NFR-01` | **Hiệu năng** | API CRUD ≤ 300 ms (p95); Đọc cache phân tích ≤ 200 ms; Phân tích AI mới ≤ 15 giây (p95); Xuất PDF ≤ 3 giây; Tải trang Portfolio LCP ≤ 2,5 giây. | DevTools, Vitest benchmark, Structured Logs. |
| `NFR-02` | **Độ chính xác AI** | Đạt **70% – 85% (mục tiêu ≥ 80%)** độ chính xác kỹ thuật trên tập kiểm thử **≥ 15 repository GitHub thật** (đa ngôn ngữ, có và không có README); **≥ 98%** hợp lệ Zod Schema; tỷ lệ bịa đặt công nghệ **≤ 5%**. | Script đánh giá tự động + Chấm theo rubric. |
| `NFR-03` | **Độ tin cậy & Sẵn sàng** | Thời gian hoạt động **≥ 99%** trong giai đoạn thử nghiệm/bảo vệ; **100%** hạ cấp an toàn không lỗi khi giả lập hết quota LLM. | UptimeRobot + Kiểm thử giả lập lỗi 429/mất mạng. |
| `NFR-04` | **Bảo mật & Quyền riêng tư** | OAuth quyền tối thiểu; Cookie HTTP-only SameSite; **0** khóa bí mật lộ trong Git; **0** lỗ hổng thư viện mức Critical/High chưa xử lý; kiểm định Zod mọi đầu vào API. | Gitleaks trên CI, `pnpm audit`, Review mã nguồn. |
| `NFR-05` | **Tính khả dụng** | Sinh viên lần đầu dùng hoàn thành Đăng nhập → Phân tích repo → Xuất CV PDF & `README.md` trong **≤ 5 phút**; điểm hài lòng **≥ 4,0 / 5,0** từ khảo sát **10–15 sinh viên CNTT**. | Thử nghiệm người dùng thật sau triển khai. |
| `NFR-06` | **Bảo trì & Chất lượng DevOps** | TypeScript `strict: true` (0 lỗi); ESLint 0 lỗi; Độ phủ kiểm thử Vitest **≥ 75%** ở các module lõi/Agent/Fallback; Thời gian chạy CI **≤ 5 phút/PR**. | Nhật ký GitHub Actions & Báo cáo Coverage v8. |
| `NFR-07` | **Tính tương thích** | Khởi chạy đồng nhất 100% bằng `docker compose up`; tương thích Chrome, Firefox, Edge, Safari (2 bản mới nhất); chạy ổn định trên container Node 22/24 LTS. | Kiểm tra Docker Build trên CI & Test đa trình duyệt. |

---

## 5. Tóm tắt Mô hình Dữ liệu (PostgreSQL)

Hệ thống gồm **5 bảng chuẩn hóa** được quản lý phiên bản bằng Prisma Migration:
1. **`users`**: `id`, `githubId` (unique), `username` (unique), `displayName`, `email`, `avatarUrl`, `headline`, `bio`, `socialLinksJson`, `createdAt`, `updatedAt`.
2. **`repositories`**: `id`, `userId` (FK), `githubRepoId` (unique theo user), `name`, `fullName`, `description`, `htmlUrl`, `defaultBranch`, `lastCommitSha`, `primaryLanguage`, `languagesJson`, `stars`, `isFork`, `relevanceScore`, `pushedAt`, `syncedAt`.
3. **`repo_analyses`**: `id`, `repositoryId` (FK), `commitSha`, `providerUsed` (`GEMINI` | `GROQ` | `RULE_FALLBACK`), `resultJson` (`JSONB` chuẩn Zod), `promptTokens`, `completionTokens`, `latencyMs`, `status` (`COMPLETED` | `FAILED`), `createdAt`. *(Chỉ mục duy nhất `(repositoryId, commitSha)` phục vụ Cache Tầng 1).*
4. **`portfolios`**: `id`, `userId` (FK, unique), `slug` (unique), `theme` (`minimal-light` | `developer-dark`), `status` (`DRAFT` | `PUBLISHED`), `cvDataJson` (`JSONB` lưu nội dung CV đã sửa & thứ tự dự án), `publishedAt`, `updatedAt`.
5. **`readme_drafts`**: `id`, `repositoryId` (FK), `userId` (FK), `markdownContent` (`TEXT`), `sourceAnalysisId` (FK, nullable), `updatedAt`.

---

## 6. Đánh giá Chất lượng Sản phẩm Đầu ra so với Mong đợi

Để chứng minh khách quan sản phẩm đạt chuẩn trước khi bảo vệ, hệ thống được đối chiếu theo bảng tiêu chí đầu ra sau:

| Hạng mục đánh giá | Chất lượng mong đợi | Phương pháp đo lường | Ngưỡng đạt tối thiểu |
| :--- | :--- | :--- | :---: |
| **Độ chính xác nhận diện Tech Stack** | Nhận diện đúng ngôn ngữ/framework thực dùng trong mã nguồn, không bịa công nghệ ngoài dự án. | Đối chiếu `techStack[]` của Agent với tệp manifest thực tế trên 15 repo kiểm thử. | **≥ 85% Độ chính xác** |
| **Chất lượng mô tả dự án trong CV** | Gạch đầu dòng ngắn gọn, đúng kỹ thuật, nhấn mạnh kết quả, dùng được ngay sau chỉnh sửa nhẹ. | Chấm theo rubric (thang 1–5 về Độ liên quan, Độ chính xác, Độ rõ ràng) trên 15 repo. | **≥ 3,8 / 5,0 (76%)** |
| **Chất lượng tệp `README.md`** | Đúng cú pháp GFM, hướng dẫn cài đặt sát thực tế, có huy hiệu và cấu trúc rõ ràng. | Trình kiểm lỗi Markdown + Bảng kiểm 5 mục tiêu chuẩn trên 15 repo. | **≥ 80% Đạt chuẩn** |
| **Chất lượng tệp CV PDF (ATS)** | Bố cục 1 trang gọn đẹp, trích xuất được chữ, không chồng chéo hay cắt chữ. | Kiểm tra bằng `pdftotext` + Kiểm duyệt trực quan 5 hồ sơ mẫu. | **100% Đạt** |
| **Hiệu quả tiết kiệm thời gian** | Nhanh vượt trội so với việc tự lục repo và viết CV + README thủ công (2–4 giờ). | Đo thời gian thực tế trên 10–15 sinh viên CNTT dùng thử. | **≤ 5 phút (Tiết kiệm ≥ 90%)** |
| **Chất lượng mã nguồn từ Coding Agent** | Mã nguồn sinh theo quy trình Spec-Driven DevOps vượt qua các chốt chặn tự động. | Tỷ lệ CI xanh lần đầu, số lỗi ESLint/TS, % Test Coverage, số lượt sửa/PR. | **Coverage ≥ 75%, 0 Lỗi Lint/TS** |
