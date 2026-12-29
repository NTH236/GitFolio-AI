# Tư liệu Phản biện, Số liệu Thực chiến & Nhật ký Sự cố — Bảo vệ Đồ án Tốt nghiệp
## Dự án: GitFolio AI (`v1.0.0` → `v1.1.0`)

| Thông tin tài liệu | Chi tiết |
| :--- | :--- |
| **Mục đích** | Tài liệu tổng hợp toàn bộ **số liệu có kiểm chứng, sự cố thực tế trên Cloud/Docker, góc nhìn kỹ thuật và câu chuyện người dùng thật** để tác giả sử dụng khi viết luận văn, làm slide và trình bày trước Hội đồng (dự kiến giữa tháng 01/2027). |
| **Phạm vi dữ liệu** | Toàn bộ vòng đời dự án từ `05/12/2026` đến `27/12/2026` (gồm mốc MVP đóng băng `v1.0.0`, trọn bộ vòng lặp cải tiến theo người dùng `v1.1.0` — PR `#26`–`#32`, và nhật ký vận hành Cloud thực tế). |
| **Nguyên tắc dữ liệu** | **100% số liệu thật** trích từ lịch sử Git, GitHub Actions CI/CD, `BUG_TRACKER.xlsx`, Render Logs, Sentry, UptimeRobot, 15-repo Benchmark và khảo sát người dùng thực tế — **không giả lập**. |

---

## 1. Dòng thời gian Dự án & Các cột mốc (Timeline có đối chứng Git)

| Ngày | Mốc / Tag | Commit / PR | Sự kiện kỹ thuật nổi bật (Đáng nhấn mạnh khi thuyết trình) |
| :--- | :--- | :---: | :--- |
| `05–06/12/2026` | `v0.0.1-bootstrap` | `1e49806` (PR #1–#2) | Hoàn thiện bộ đặc tả đóng băng (`SRS`, `DIAGRAM`, `TECH_STACK`, `GIT_WORK_FLOW`, `AGENTS.md`), dựng khung Next.js 15 + Prisma + Docker + GitHub Actions CI + đặt khóa chất lượng `lines ≥ 75%`. |
| `07–08/12/2026` | Thiết lập Dual-Agent | PR #3, #5, #6 | Xây dựng mô hình **Dual-Agent độc lập**: Coding Agent viết code; **OpenCode CLI (`qa`)** chạy model khác (DeepSeek) với quyền *read-only* trên `src/`, tự thiết kế test độc lập và sinh bảng `BUG_TRACKER.xlsx` theo từng task. |
| `08/12/2026` | **`v0.1.0`** | `a6c34c7` (PR #7) | Hoàn thiện `FR-01` (GitHub OAuth, Landing Page, Dashboard Shell). QA bắt 2 lỗi `Low` (`BUG-01-01/02`) và xác minh sửa 100%. |
| `08/12/2026` | Core AI (`FR-02..04`) | PR #8, #9, #10 | Hoàn thành Repo Sync, Repo Analyzer AI Agent (4 tool giới hạn + Grounding), và cơ chế chịu lỗi 3 tầng + Rate Limit `10/24h`. Riêng `TASK-03` minh họa rõ **Human-in-the-Loop Circuit Breaker** (chi tiết Mục 3). |
| `08/12/2026` | **`v0.5.0`** | `1c1b1c4` (PR #10) | **Quyết định DevOps bước ngoặt:** Không đợi đến cuối đồ án mới deploy — dựng luôn **Render Docker Staging CD** (`cd-staging.yml`) ngay giữa dự án (`PR #11`), nhờ đó bắt sống **3 lỗi Cloud nghiêm trọng (`BUG-04-05..07`)** sớm hơn 1 tuần! |
| `09/12/2026` | **`v0.9.0`** | `a7d497b` (PR #15–#17) | Hoàn thiện trọn bộ tính năng MVP (`FR-05` CV Builder + PDF tiếng Việt offline, `FR-06` README Studio, `FR-07` Public SSR Portfolio). Đạt **`441/441`** tests (`96,06%` lines), **`31/31` bug `VERIFIED`, `0 OPEN`**. |
| `09/12/2026` | **`v1.0.0-rc1`** | `ae183df` (PR #18–#21) | Dựng Production CD (`cd-prod.yml`), Sentry v7 zero-dependency (`GITFOLIO-AI-1`), UptimeRobot 5 phút, `/api/health` đạt **`2 ms`** (Neon + Render cùng vùng Oregon). **Bắt sống & vá lỗi Docker Standalone `pdfkit` (`BUG-08-04`)** trước khi gắn tag! |
| `12/12/2026` | System E2E Gate | `6573161` (PR #22–#23) | Chạy bộ **Playwright Chromium E2E 2 tầng** trên server thật trước khi gửi cho người dùng: **11/11 Strict Live Production PASS** (warm LCP **`644 ms`**, live PDF `39,1 KB / 715 ms`) + **11/11 Local Standalone PASS**, đồng thời vá lỗi `favicon 404` (`src/app/icon.svg`). |
| `15–18/12/2026` | User Trial + Benchmark + A/B | PR #24–#25 | Thu thập **`9` phản hồi người dùng thật** (gồm sinh viên năm 4 + kỹ sư 10 năm kinh nghiệm), chạy **15-repo Benchmark thật**, thực hiện **Thí nghiệm đối chứng A/B**, xuất báo cáo song ngữ `EVALUATION_REPORT.md`. |
| `17/12/2026` | **`v1.0.0`** | `9682772` (PR #25) | **Chính thức phát hành Release `v1.0.0` trên `main` sớm hơn hạn `19/12` tận 2 ngày** (`539/539` tests, `95,98%` lines, `100%` First-Pass CI). |
| `23–25/12/2026` | **`v1.1.0`** *(Hoàn tất `EXT-UX`, `EXT-03`, `EXT-04`)* | `8c5c23a` (PR #26–#30) | Hoàn thành trọn bộ vòng lặp cải tiến dựa trên dữ liệu người dùng thật + tự trải nghiệm (`github.com/NTH236`): Onboarding 4 bước, nút Draft/Publish & `extendTailwindMerge`, nhãn `Programming Languages`, GitHub Profile `README.md` kèm bộ chọn Dự án Nổi bật, song ngữ `EN \| VI` (0 phụ thuộc), vá lỗi Next.js 15 Client Router Cache. Đạt **`663/663` Vitest (`96,34%` lines)**, **`48/48` bug `VERIFIED`, `0 OPEN`**, **`100%` First-Pass CI** (xem chi tiết [V1.1_POST_RELEASE_ADDENDUM.md](./V1.1_POST_RELEASE_ADDENDUM.md)). |

---

## 2. "Bộ sưu tập" 10 Sự cố Thực chiến Đắt giá Nhất (Ghi điểm cực mạnh với Hội đồng)

Hội đồng chấm đồ án rất thích nghe sinh viên phân tích **những lỗi thật mà unit test giả lập bỏ lọt, nhưng kiến trúc DevOps/QA thực chiến đã bắt được**:

### Sự cố 1 — Model AI bị ngưng phục vụ bất ngờ (`BUG-04-05`, `High`, `08/12/2026`)
* **Bối cảnh:** Toàn bộ 265 unit test chạy local xanh 100% (vì mock LLM), nhưng ngay phút đầu tiên deploy lên Render Staging, cả Primary Gemini (`gemini-2.5-flash`) lẫn Tier-2 Groq (`llama-3.3-70b-versatile`) đều trả **`HTTP 404`** vì nhà cung cấp vừa khai tử/hạn chế model vào tháng 12/2026.
* **Cách xử lý (`PR #12`, `2b2963e`):** Cập nhật model mặc định mới nhất (`gemini-3.5-flash-lite` + `openai/gpt-oss-20b`), đồng thời **áp dụng nguyên lý 12-Factor App** đưa `GEMINI_MODEL_ID` và `GROQ_MODEL_ID` ra biến môi trường để đổi model nóng trên Cloud không cần sửa code/build lại.
* **Bài học:** *Không bao giờ hardcode tên model AI; luôn tách cấu hình khỏi mã nguồn.*

### Sự cố 2 — Chặn địa lý Cloud & Co-location tối ưu độ trễ (`BUG-04-06`, `Medium`, `08/12/2026`)
* **Bối cảnh:** Khi deploy Render tại vùng **Singapore**, Google AI Studio Free Tier trả về **`HTTP 400: User location is not supported for the API use`** do dải IP đầu ra của Render Singapore bị chặn địa lý.
* **Cách xử lý:** Chuyển đồng bộ cả **Render Web Service** và **Neon PostgreSQL 16** sang vùng **Oregon (US West)**.
* **Hiệu quả kép:** Vừa hết hoàn toàn lỗi `HTTP 400` (Gemini chạy mượt), vừa kéo độ trễ DB `/api/health` từ mức xa vùng xuống còn **`2–3 ms`** (nhanh gấp **100 lần** chuẩn `≤ 300 ms` của `NFR-03`).

### Sự cố 3 — Vòng lặp Tool-Calling AI bị nghẽn & vượt trần 8K TPM (`BUG-04-07`, `High`, `09/12/2026`)
* **Bối cảnh:** Trên repo thật có nhiều file (`NTH236/SpingBoot`), Gemini tiêu tốn `6.227` token gọi hết 5 bước tool mà chưa kịp xuất JSON → văng `NoObjectGeneratedError` rồi timeout `20s`; chuyển sang Groq `120B` thì chạm trần **`8K TPM`** của gói Free (`9.9K` token → `HTTP 429`).
* **Cách xử lý (`PR #13`, `f556da9`):** Dùng hook `prepareStep` của Vercel AI SDK v7 **cưỡng chế `activeTools: []` ở bước cuối cùng** để ép LLM bắt buộc xuất JSON, bỏ gọi thừa `get_repo_languages` khi đã có sẵn ngôn ngữ, bật chế độ reasoning độ trễ thấp (`thinkingLevel: "minimal"`, `reasoningEffort: "low"`), và tái sử dụng bằng chứng đã thu thập khi retry.
* **Kết quả:** Thời gian phản hồi thực đo `p95` trên Benchmark 15 repo chỉ còn **`6,73 giây`** (mục tiêu `≤ 15 giây`).

### Sự cố 4 — Next.js Standalone Docker bỏ sót file font của `pdfkit` (`BUG-08-04`, `High`, `09/12/2026`)
* **Bối cảnh:** Toàn bộ **`501/501` Vitest test** và bản chạy local (`pnpm dev`) xuất CV PDF tiếng Việt ngon lành. Chỉ khi đẩy container Docker (`output: "standalone"`) lên **Production thật**, bấm Export PDF mới văng `MODULE_NOT_FOUND: Cannot find module './standard-fonts/Helvetica.cjs'` do trình lọc file `@vercel/nft` không nhận diện được lệnh `require()` động bên trong `pdfkit@0.21.0`.
* **Cách xử lý (`PR #20`, `fda10d3`):** Thêm `"pdfkit"` vào `serverExternalPackages` và khai báo `outputFileTracingIncludes` trong `next.config.ts` cho cả `/api/portfolio/cv-pdf` và `/u/[username]/cv.pdf`, kèm test khóa hồi quy và kiểm chứng trực tiếp bằng `node` trên thư mục `.next/standalone/` + kiểm thử sống trên Production (`GET /u/NTH236/cv.pdf` → `39,1 KB`, `715 ms`, `1` trang, `pdftotext PASS`).

### Sự cố 5 — Font Helvetica mặc định làm hỏng toàn bộ dấu tiếng Việt trong CV PDF (`BUG-05-01`, `Medium`, `09/12/2026`)
* **Bối cảnh:** Giao diện Web Preview hiển thị tiếng Việt bình thường, nhưng khi xuất file PDF thật, OpenCode QA chạy `pdftotext` phát hiện `"Nguyễn Văn Đức"` bị vỡ thành `"NGUYÄ N VN è C"` do font Helvetica dựng sẵn chỉ hỗ trợ bảng mã WinAnsi.
* **Cách xử lý (`5041a4e`):** Nhúng bộ font mã nguồn mở **SIL-OFL Liberation TTF** (`public/fonts/Liberation*.ttf`, offline 100%, không gọi CDN) + đăng ký trong `AtsResumePdf.tsx`. Kết quả `5/5` hồ sơ mẫu trong Benchmark (gồm `Nguyễn Văn Minh`, `Đại học Công nghệ Thông tin`) đạt **`100%` `pdftotext` PASS**.

### Sự cố 6 — Cơ chế Human-in-the-Loop Circuit Breaker cứu vòng lặp Agent (`BUG-03-06`, `08/12/2026`)
* **Bối cảnh:** Trong `TASK-03`, OpenCode QA phát hiện regex che secret bị hở khi gặp chuỗi mật khẩu nhiều từ trong dấu ngoặc (`password='correct horse battery staple'`). Coding Agent tự sửa 2 vòng liên tiếp vẫn chưa triệt để — đúng luật **Circuit Breaker tối đa 2 vòng** trong `AGENTS.md`, hệ thống dừng lại báo cáo con người.
* **Cách xử lý (`e903ee9`):** Kỹ sư người (Human-in-the-Loop) trực tiếp can thiệp viết biểu thức regex khớp tới dấu ngoặc đóng (hỗ trợ cả ký tự escape `\"`), OpenCode QA Retest #3 xác nhận **`VERIFIED`** (`9/9` bug đóng sạch).
* **Ý nghĩa nghiên cứu:** Minh chứng sống cho nguyên lý *"AI Coding Agent không thay thế hoàn toàn kỹ sư, mà cần quy trình giám sát & điểm ngắt (Circuit Breaker) có con người kiểm soát."* (Cơ chế này tiếp tục phát huy tác dụng lần thứ 2 tại `EXT-UX` với `BUG-EXT-UX-02` khi con người can thiệp đảo thứ tự regex ở commit `c57aa2d`, đưa QA Retest #3 về `33/33 PASS`.)

### Sự cố 7 — Xung đột `tailwind-merge` xóa mất màu chữ nút Primary trên Staging (`PR #27`, `23/12/2026`)
* **Bối cảnh:** Trên giao diện Staging thật, các nút nhỏ màu chàm (`Publish Live`, `Tải README.md`) bị mất độ tương phản (chữ tối trên nền chàm gây mỏi mắt) dù code đã ghi rõ `text-light-on-primary`.
* **Nguyên nhân gốc:** Cấu hình mặc định của `tailwind-merge` không nhận diện các token cỡ chữ tùy biến của hệ thiết kế Stitch (`text-label-sm`) nên nhầm tưởng đó là class màu chữ và **xóa mất `text-light-on-primary`**!
* **Cách xử lý (`ec121ff`):** Khai báo `extendTailwindMerge` trong `src/lib/utils.ts` đăng ký đầy đủ nhóm `font-size` tùy biến, kèm unit test hồi quy trong `tests/ext-ux.test.ts` — sửa triệt để trên toàn ứng dụng chỉ bằng 1 điểm cấu hình.

### Sự cố 8 — Next.js 15 Client Router Cache làm bật lại bản nháp cũ khi chuyển tab (`PR #30`, `25/12/2026`)
* **Bối cảnh:** Khi tác giả trực tiếp dogfooding tạo Profile README thật cho `github.com/NTH236` trên Staging (xóa 2 dự án, bấm **Lưu** báo `• Đã lưu`), chuyển sang tab README Kho mã nguồn rồi quay lại tab Profile README thì giao diện lại hiện bản 4 dự án cũ chưa sửa dù dữ liệu trong PostgreSQL đã được lưu đúng!
* **Nguyên nhân gốc:** Next.js 15 `<Link>` tự động prefetch và giữ bản RSC payload cũ trong Client Router Cache khi người dùng chưa gọi `router.refresh()` sau thao tác `PUT`.
* **Cách xử lý (`8c5c23a`):** Đặt mặc định `prefetch={false}` trên `GuardedDashboardLink`, cấp hàm `refreshRouter()` từ `UnsavedChangesContext` gọi sau mọi thao tác Lưu/Tạo lại/Reset trên cả 4 editor, kèm `revalidatePath()` an toàn trên các route `PUT` — đồng thời bổ sung luôn **Bộ chọn Dự án Nổi bật** giúp người dùng tick chọn/bỏ chọn dự án thay vì phải xóa tay Markdown.

### Sự cố 9 — Cạn kiệt Hạn mức Miễn phí OpenCode QA giữa phiên kiểm thử `EXT-04` (`24/12/2026`)
* **Bối cảnh:** Trong `EXT-04` (Song ngữ `EN | VI`), OpenCode QA chạy model miễn phí đã kịp hoàn tất bộ `20` bài kiểm thử AST/SSR độc lập (`tests/qa/v1.1/ext-04.qa.test.ts`) và bắt trúng `4` lỗi (`BUG-EXT-04-01..04`), nhưng ngay trước lượt Retest #1 thì toàn bộ pool model miễn phí của nhà cung cấp chạm trần hạn mức tài khoản (`Free usage limit reached`).
* **Cách xử lý minh bạch:** Không bỏ qua hay nới lỏng test — Coding Agent vá triệt để cả 4 lỗi (`750e167`), sau đó Senior Architect trực tiếp chạy xác minh lại trên nguyên bản bộ `20` test do OpenCode viết (`20/20 PASS`, `0` key dịch thừa), và ghi nhận trung thực tình huống hạ tầng này vào `TEST-EXT-04_bilingual-vi-en.md` và `BUG_TRACKER.csv`.
* **Bài học quản trị rủi ro AI:** Luôn tách biệt *bộ test sinh ra bởi QA độc lập* (được lưu vĩnh viễn trong Git) khỏi *dịch vụ cloud tạm thời*, giúp quy trình xác minh vẫn khách quan ngay cả khi nhà cung cấp AI miễn phí gián đoạn.

### Sự cố 10 — Bẫy FinOps & Crash-Loop do gộp Liveness Probe với truy vấn DB Serverless (`27/12/2026`)
* **Bối cảnh:** Sau 18 ngày chạy Production ổn định (`09/12` → `27/12`), Neon PostgreSQL Free Tier đột ngột khóa kết nối với cảnh báo **`Monthly compute allowance used (100 CU-hrs)`** (`110,36 CU-hrs` đã dùng, lưu lượng dữ liệu thực tế chỉ `32,92 MB` storage / `21,22 MB` network!), đồng thời UptimeRobot tụt uptime 24h xuống `62,86%`.
* **Phân tích nguyên nhân gốc (2 hệ quả song song từ cùng 1 sai lầm kiến trúc):**
  1. **Triệt tiêu cơ chế Scale-to-Zero của Serverless DB:** Neon mặc định tự ngủ đông (auto-suspend) sau `5 phút` không có truy vấn. Tuy nhiên cả **UptimeRobot** (ping `/api/health` mỗi `5 phút`, `24/7`) lẫn **Render Health Check** (ping `/api/health` mỗi `5 giây` khi instance thức) đều gọi thẳng vào `/api/health` vốn chạy `SELECT 1` (`prisma.$queryRaw`) xuống Neon → DB bị giữ thức **100% thời gian (`18 ngày × 24h × 0,25 CU = 108 CU-hrs`, khớp thực đo `110,36 CU-hrs`)**.
  2. **Hiệu ứng Crash-Loop khởi động lại container vô ích:** Ngay cả sau khi đã Pause UptimeRobot 21 phút, log Render vẫn ghi nhận `09:55:31` → `09:55:36` → `09:55:41` (`Health check failed: database unreachable`) và đúng `09:55:42` Render buộc **`Instance restarted`** dù tiến trình Next.js hoàn toàn khỏe mạnh! Nguyên nhân là Render coi thất bại của Health Check Path như lỗi chết container (Liveness), nên khi DB bên ngoài gặp sự cố lại đi giết & khởi động lại web server trong vòng lặp vô tận.
* **Giải pháp kiến trúc chuẩn SRE:** Tách rạch ròi **Liveness Probe (`GET /api/live`, `0` truy vấn DB)** dành riêng cho Render Health Check & UptimeRobot (giữ web server ấm nhưng cho phép Neon ngủ đông khi không có người dùng thật, cắt giảm **> 90%** mức tiêu thụ `CU-hrs`) và **Readiness / Deep Health (`GET /api/health`, chạy `SELECT 1`)** dành riêng cho smoke-test sau deploy (`cd-prod.yml`) và chẩn đoán thủ công.
* **Bài học Cloud / SRE:** *Không bao giờ đặt truy vấn phụ thuộc bên ngoài (DB / third-party API) vào Liveness Probe; đặc biệt với Serverless Database tính tiền theo thời gian thức (`CU-hrs`), một health check sai vị trí có thể vừa phá sản hạn mức compute vừa gây Crash-Loop dây chuyền.*

---

## 3. Bằng chứng Định lượng Nổi bật (Tóm tắt sẵn để đưa lên Slide)

### 3.1 Kết quả Thí nghiệm Đối chứng A/B Coding Agent (`17/12/2026`)
*Cùng 1 dòng model LLM (`Gemini 4 Neon High`), Nhóm A chạy trong phiên **No-Project** cách ly hoàn toàn (không có Spec/QA/CI), lưu bằng chứng tại nhánh không merge `exp/ab-baseline-control` (`34d2ecc`):*

| Chỉ số | Nhóm A — Baseline Prompting (`n = 2`) | Nhóm B — Spec-Driven Dual-Agent (`TASK-06`, `TASK-08`) | Tác động thực tế |
| :--- | :---: | :---: | :--- |
| Lỗi cú pháp (ESLint / TS) | `0` / `0` | `0` / `0` *(khi merge)* | **Cú pháp đúng ≠ Phần mềm an toàn** |
| Kích thước code (LOC TB) | `1.485` dòng | **`652` dòng** | Giảm **2,28×** độ phình thừa |
| Unit + QA Tests | **`0`** | **`52` tests / task** | Từ không kiểm thử → kiểm thử tự động |
| Line Coverage (%) | **`0,0%`** | **`96,54%`** | Vượt xa ngưỡng CI `≥ 75%` |
| First-Pass CI | **`0%` (FAIL)** | **`100%` (PASS)** | Đạt chuẩn tích hợp liên tục |
| **Số lỗi thật lọt khi bàn giao** | **`11` lỗi** (**`2 High`**, `4 Med`, `5 Low`) | **`0` lỗi** *(QA chặn 5 lỗi trước merge)* | **Giảm 100% lỗi lọt** |

> **Chi tiết đắt giá nhất:** Nhóm Baseline (không có `SRS.md`/`TECH_STACK.md`) đã **để lộ nguyên vẹn cả 2 khóa API thật của hệ thống là Groq (`gsk_*`) và Gemini (`AIza*`)** dù đạt `0` lỗi ESLint/TypeScript, đồng thời tái diễn y hệt 2 lỗi cũ (`BUG-04-04` xóa mất số liệu `promptTokens` và `BUG-06-01` vỡ bảng Markdown `a\|b`)!

### 3.2 Kết quả Benchmark 15 Repo GitHub Thật (`17/12/2026`)
* **Phân bổ chịu lỗi 3 tầng:** `7` Gemini + `1` Groq + `7` Rule Fallback + **`0` FAILED** (`100%` Availability).
* **Tech Stack Precision:** **`96,67%`** (trung vị `100%`, chuẩn `≥ 85%`) — **PASS**.
* **Hallucination Rate:** **`3,33%`** (chuẩn `≤ 5%`; thực tế 3 gói bị trừ điểm đều là thư viện có thật trong manifest → **tỷ lệ bịa đặt thật = `0%`**; riêng lớp Grounding đã chủ động chặn **`38` công nghệ không có bằng chứng** trên 8 lượt LLM!).
* **Zod Validity:** **`100%`** (`15/15`) | **`README.md` Completeness:** **`100%`** (`15/15`) | **ATS PDF:** **`5/5 = 100%`**.
* **`p95` Latency (LLM):** **`6,73 giây`** (chuẩn `≤ 15 giây`) — **PASS**.
* **Điểm Rubric chấm tay:** **`4,25 / 5,0` (`85%`)** trên các lượt LLM (`n=8`, đạt chuẩn `≥ 3,8`); **`3,71 / 5,0`** khi gộp 7 lượt `RULE_FALLBACK` (`3,10 / 5,0`) — thể hiện trung thực đánh đổi giữa *độ sẵn sàng 100%* và *độ trau chuốt câu văn* ở tầng dự phòng.
* **Đánh đổi Token:** `7.261` tok/repo mới (do tool-calling đọc manifest thật để giữ `0%` bịa đặt) → bù lại bằng **Tier-1 SHA Cache = `0` token** ở mọi lần gọi sau.

### 3.3 Tổng hợp Chất lượng Kỹ thuật & Vận hành Production (`v1.0.0` → `v1.1.0`)
* **Kiểm thử tự động:** Tăng từ `539/539` (`v1.0.0`, `95,98%` lines) lên **`663/663` Vitest trên `37/37` tệp (`96,34%` lines)** ở `v1.1.0` + **`22/22` Playwright Chromium E2E** (`11/11` Strict Live Production + `11/11` Local Standalone).
* **Tốc độ Production thực đo:** `/api/health` trung vị **`2 ms`** (`≤ 300 ms`), Public SSR `/u/NTH236` warm **LCP = `644 ms`** (`≤ 2.500 ms`), tải PDF công khai **`39,1 KB` trong `715 ms`** (`≤ 3.000 ms`).
* **Kiểm soát khiếm khuyết (Bug Tracker):** **`48/48` lỗi** (`40` lỗi từ `v1.0.0`/Cloud/E2E + `8` lỗi từ `v1.1.0`) đã được phát hiện và xác minh sửa trọn vẹn (`VERIFIED`, **`0 OPEN`**).
* **An ninh & Gọn nhẹ:** `0` lỗ hổng `pnpm audit --audit-level=high`, `0` bí mật lộ qua `gitleaks` trên toàn bộ lịch sử `148+` commit, `0` auth backdoor trong `src/`, `0` thay đổi Prisma schema và `0` phụ thuộc npm runtime mới cho toàn bộ `v1.1.0`.
* **Bằng chứng sử dụng thực tế (Dogfooding):** Trang GitHub Profile thật của tác giả tại **`https://github.com/NTH236`** được tạo trực tiếp bởi chính tính năng `EXT-03` của GitFolio AI `v1.1.0`.

---

## 4. Góc nhìn & Phản hồi Người dùng Thực tế (`n = 9`, `15–18/12/2026`) → Động lực cho `v1.1.0`

| Chỉ số người dùng thật | Mốc `v1.0.0` (`n = 8`, chốt `17/12`) | Cập nhật mới nhất (`n = 9`, thêm User #9 ngày `18/12`) |
| :--- | :---: | :---: |
| Thời gian hoàn thành `≤ 5 phút` | `100%` (`8/8`, TB `3,19 phút`) | **`100%` (`9/9`, TB `3,39 phút`)** — tiết kiệm `>97%` thời gian |
| Mức độ hài lòng tổng thể (`Q11`, chuẩn `≥ 4,0`) | `3,88` (trung vị `4,00`) | **`4,00 / 5,00` (ĐẠT chuẩn cứng `NFR-05`!)** |
| Chất lượng `README.md` (`Q9`) | `4,13` | **`4,22 / 5,00`** |
| Độ chính xác Tech Stack (`Q6`) | `4,00` | **`4,11 / 5,00`** |
| Sẵn sàng dùng / giới thiệu | `87,5%` (`7/8`) | **`88,9%` (`8/9`, `0` người chọn Không)** |
| Hoàn thành bước 6 (Publish `/u/<user>`) | `62,5%` (`5/8`) | `66,7%` (`6/9`) — *bước duy nhất thấp hơn 100%* |

### Những phát hiện UX thực tế cực giá trị từ phản hồi người dùng (giải thích lý do phát triển `v1.1.0`)
1. **Phát hiện từ dữ liệu bước 6 (`66,7%`) + tự kiểm thử:** Thanh header của `PortfolioEditorClient` dùng công tắc không nhãn bên cạnh thẻ `• Draft` xám và icon mũi tên `↗` bị mờ quá nhỏ → người dùng không nhận ra phải bật `Published` mới mở được trang cá nhân.
2. **Phản hồi của Kỹ sư 10 năm kinh nghiệm (`23/12/2026`):** Khi vào CV Builder chưa phân tích repo, nhãn cột ghi mỗi chữ **`Languages`** khiến anh hiểu nhầm là ngoại ngữ và nhập `Vietnamese, English, Chinese`; đồng thời giao diện trống 1 dropdown dưới đáy khiến người mới *"không biết mò khổ"*, đề xuất chuyển sang **nhập trực tiếp theo từng hàng** kèm nhãn rõ **`Programming Languages`**.
3. **Phản hồi của Người dùng #5 (`16/12/2026` — test nặng batch 6 repo & `.NET 8+`):** Bắt trúng 3 lỗi thực tế: (a) chọn 6 repo lỗi một phần khiến card bị kẹt chữ `"Queued for AI"`; (b) thiếu hỗ trợ `.csproj` của `.NET 8+` trong `Prerequisites`; (c) lặp lệnh `git clone` giữa `Installation` và `Usage` ở tầng fallback.
4. **Phản hồi của Người dùng #9 (`18/12/2026`, `5/5` toàn bộ tiêu chí, `/u/kyly-74`):** Chia sẻ riêng rằng giao diện 100% tiếng Anh khiến sinh viên yếu tiếng Anh mất nhiều thời gian mày mò → động lực trực tiếp triển khai **`EXT-04` (Song ngữ `EN | VI`)**.
5. **Góp ý từ góc nhìn người tuyển dụng (Non-tech HR) & trải nghiệm thị giác:** Nút icon `</>` trên Portfolio không rõ là link GitHub (HR dễ ngại bấm vì tưởng link lạ); khung User Account + Quota bị trôi xuống đáy trang dài; 2 logo favicon vs sidebar không đồng nhất; nút `Save` chìm màu dễ quên lưu; nhu cầu tạo luôn **GitHub Profile README (`username/username` — `EXT-03`)**.
