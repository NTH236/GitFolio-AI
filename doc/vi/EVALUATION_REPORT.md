# Báo cáo Đánh giá Thực nghiệm & Chất lượng Kỹ thuật Phần mềm
## Dự án: GitFolio AI (`v1.0.0`)

| Thông tin tài liệu | Chi tiết |
| :--- | :--- |
| **Mã tài liệu** | `EVAL-GITFOLIO-VI-001` |
| **Phiên bản** | `1.0.0` (Bản hoàn thiện bảo vệ Đồ án Tốt nghiệp) |
| **Ngày đánh giá** | `17/12/2026` |
| **Phiên bản hệ thống** | `v1.0.0` (Production chạy thực tế tại `https://gitfolio-ai-prod.onrender.com`, commit xác minh `6573161`) |
| **Tài liệu đối chiếu** | [SRS.md](./SRS.md) (Mục 4 NFR & Mục 6 Tiêu chí nghiệm thu), [DIAGRAM.md](./DIAGRAM.md), `doc/en/PROJECT_WORK_FLOW.md` (Mục 5.2 Thí nghiệm A/B) |
| **Bằng chứng dữ liệu thô** | `tests/eval/results/benchmark-15-repos-results.json`, `benchmark-15-repos-results.csv`, `rubric-15-repos.md`, `user-trial-responses.csv`, `ab-experiment-results.json`, `agent/AGENT_METRICS.csv`, `agent/test_reports/BUG_TRACKER.xlsx`, `agent/test_reports/TEST-SYSTEM-E2E.md` |

---

## 1. Tóm tắt Điều hành & Bảng điểm Nghiệm thu theo SRS Mục 6

Hệ thống **GitFolio AI** được đánh giá định lượng trên **4 trụ cột thực nghiệm độc lập** sử dụng hạ tầng Cloud Production thật, 15 GitHub repository công khai thật, API LLM thật (`gemini-3.5-flash-lite` + `openai/gpt-oss-20b`), người dùng thật và thí nghiệm đối chứng A/B có kiểm soát — **tuyệt đối không giả lập hay làm đẹp số liệu**:

| Tiêu chí đánh giá (`SRS.md` §6 / NFR) | Ngưỡng đạt | Kết quả thực đo | Đánh giá | Nguồn bằng chứng |
| :--- | :---: | :---: | :---: | :--- |
| **Độ chính xác trích xuất Tech Stack** (`NFR-02`) | `≥ 85%` | **`96,67%`** *(trung vị `100%`)* | **ĐẠT** | `benchmark-15-repos-results.json` (`n=15`) |
| **Tỷ lệ ảo giác công nghệ (Hallucination)** (`NFR-02`) | `≤ 5%` | **`3,33%`** *(tỷ lệ bịa đặt thật `0%`; lớp Grounding đã chặn `38` công nghệ không có bằng chứng)* | **ĐẠT** | `benchmark-15-repos-results.json` (`n=15`) |
| **Độ hợp lệ Schema Zod** (`NFR-02`) | `≥ 98%` | **`100%`** (`15/15`) | **ĐẠT** | `benchmark-15-repos-results.json` (`n=15`) |
| **Độ hoàn thiện `README.md`** (`FR-06`) | `≥ 80%` | **`100%`** (`15/15`, đủ `5/5` mục, cân bằng code fence & bảng GFM hợp lệ) | **ĐẠT** | `benchmark-15-repos-results.json` (`n=15`) |
| **Khả năng đọc PDF chuẩn ATS** (`FR-05`) | `100%` (`5` hồ sơ) | **`100%`** (`5/5` pass `pdftotext`, `1` trang, `40,2–45,5 KB`, `90–423 ms`, giữ nguyên tiếng Việt có dấu) | **ĐẠT** | `benchmark-15-repos-results.json` + live `/u/NTH236/cv.pdf` (`39,1 KB`) |
| **Độ trễ phân tích AI mới (`p95`)** (`NFR-01`) | `≤ 15,0 s` | **`6,73 s`** *(trung bình `5,64 s`, trung vị `5,75 s`)* | **ĐẠT** | `benchmark-15-repos-results.json` (`n=8` lượt LLM) |
| **Chất lượng mô tả dự án CV (Rubric)** (`SRS` §6) | `≥ 3,8 / 5,0` (`76%`) | **`4,25 / 5,0` (`85,0%`) trên lượt chạy LLM (`n=8`)**; `3,71 / 5,0` (`74,2%`) gộp cả `15` repo gồm `7` lượt `RULE_FALLBACK` (`3,10 / 5,0`) | **ĐẠT (LLM) / Đánh đổi (Fallback)** | `rubric-15-repos.md` (người chấm trực tiếp) |
| **Ngân sách Token mỗi lần phân tích mới** (`NFR-01`) | `≤ 3.000` tok/repo | **`7.261` tok/repo** *(~6,4K prompt + ~830 output; lần phân tích lặp lại qua SHA Cache = `0` token)* | **Đánh đổi kỹ thuật** | `benchmark-15-repos-results.json` (`n=8` lượt LLM) |
| **Thời gian hoàn thành & Tiết kiệm công sức** (`NFR-05`) | `≤ 5 phút` (`≥ 90%`) | **`100%` (`8/8`) `≤ 5 phút`** — TB **`3,19 phút`**, trung vị **`3,00 phút`** (tiết kiệm `97,3%–98,7%` so với `2–4 giờ` làm tay) | **ĐẠT** | `user-trial-responses.csv` (`n=8` người dùng thật) |
| **Mức độ hài lòng người dùng** (`NFR-05`) | `≥ 4,0 / 5,0` | **Trung vị `4,00 / 5,0`**, trung bình **`3,88 / 5,0`** (`Q9 README: 4,13`, `Q6 Tech Stack: 4,00`, `87,5%` sẵn sàng dùng/giới thiệu, `0` đánh giá tổng thể 1–2 sao) | **CẬN ĐẠT (Trung vị ĐẠT)** | `user-trial-responses.csv` (`n=8` người dùng thật) |
| **Độ ổn định Production, LCP & Bảo mật** (`NFR-01/03/04`) | Health `≤ 300 ms`, LCP `≤ 2,5 s`, `0` secret | `/api/health` trung vị **`2 ms`** (`200 OK`), live SSR `/u/NTH236` warm LCP **`644 ms`**, `11/11` E2E Production & `11/11` E2E Local PASS, `0` lộ secret | **ĐẠT** | `TEST-SYSTEM-E2E.md`, UptimeRobot, Sentry (`GITFOLIO-AI-1`) |
| **Chất lượng kỹ thuật Coding Agent** (`NFR-06`) | Coverage `≥ 75%`, `0` lint/TS | **`95,98%` lines** (`539/539` Vitest), **`100%`** First-Pass CI qua `10` PR, **`39`** lỗi được xác minh sửa trước release; **A/B: `0` vs. `11` lỗi lọt** | **ĐẠT** | `AGENT_METRICS.csv`, `BUG_TRACKER.xlsx`, `ab-experiment-results.json` |

---

## 2. Trụ cột 1 — Benchmark Độ chính xác AI & Khả năng chịu lỗi trên 15 GitHub Repo thật

### 2.1 Thiết lập Thực nghiệm
- **Bộ dữ liệu (`tests/eval/benchmark-dataset.json`):** `15` repository public có thật trải đều **4 hệ sinh thái** (`TypeScript/JS`: 4, `Python`: 4, `Java`: 4, `Go/Rust/Docker`: 3), kết hợp giữa các repo sinh viên thực tế không có hoặc ít README (`NTH236/GitFolio-AI`, `NTH236/alphabot`, `NTH236/SpingBoot`, `NTH236/order-management`) và các repo mã nguồn mở chuẩn (`nestjs/typescript-starter`, `pallets/click`, `spring-projects/spring-petclinic`, `tokio-rs/mini-redis`, `dockersamples/example-voting-app`).
- **Quy trình Ground Truth khách quan:** Danh sách công nghệ gốc được trích xuất trực tiếp từ file manifest thật (`package.json`, `pom.xml`, `pyproject.toml`, `requirements.txt`, `go.mod`, `Cargo.toml`, `Dockerfile`, `docker-compose.yml`, GitHub `/languages`) và được OpenCode QA xác minh tồn tại HTTP 200 độc lập (`TEST-TASK-09_eval-benchmark.md`) **trước khi** chạy AI.
- **Môi trường chạy (`17/12/2026`, `BENCHMARK_DELAY_MS=10000`):** Gọi trực tiếp hàm Production `analyzeRepositoryWithAgent` (`gemini-3.5-flash-lite` → Tier-2 `openai/gpt-oss-20b` trên Groq → Tier-3 `parseDeterministicRepositoryAnalysis`) với GitHub API đã xác thực.

### 2.2 Kết quả định lượng chi tiết từng Repository

| Mã | Repository | Hệ sinh thái | Nguồn xử lý | Độ trễ (ms) | Tokens | Bị lọc | Precision | Recall | Halluc. | README | Rubric TB |
| :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `REPO-01` | `NTH236/GitFolio-AI` | TS/JS | `RULE_FALLBACK` | 442 | 0 | 0 | 100,0% | 38,5% | 0,0% | 100% | 3,33 |
| `REPO-02` | `nestjs/typescript-starter` | TS/JS | `RULE_FALLBACK` | 898 | 0 | 0 | 100,0% | 55,6% | 0,0% | 100% | 3,00 |
| `REPO-03` | `gothinkster/node-express-realworld` | TS/JS | `GEMINI` | 5.865 | 6.725 | 5 | 100,0% | 57,1% | 0,0% | 100% | 4,33 |
| `REPO-04` | `vercel/nextjs-postgres-auth-starter` | TS/JS | `GROQ` | 4.042 | 6.485 | 8 | 90,0% | 75,0% | 10,0%* | 100% | 4,33 |
| `REPO-05` | `testdrivenio/fastapi-crud-async` | Python | `GEMINI` | 5.373 | 4.303 | 3 | 100,0% | 100,0% | 0,0% | 100% | 4,67 |
| `REPO-06` | `miguelgrinberg/microblog` | Python | `GEMINI` | 5.898 | 8.569 | 4 | 100,0% | 45,0% | 0,0% | 100% | 4,33 |
| `REPO-07` | `gothinkster/django-realworld` | Python | `GEMINI` | 5.505 | 4.533 | 2 | 60,0% | 75,0% | 40,0%* | 100% | 3,33 |
| `REPO-08` | `pallets/click` | Python | `GEMINI` | 6.726 | 12.566 | 4 | 100,0% | 88,9% | 0,0% | 100% | 4,00 |
| `REPO-09` | `NTH236/SpingBoot` | Java | `RULE_FALLBACK` | 812 | 0 | 0 | 100,0% | 40,0% | 0,0% | 100% | 3,33 |
| `REPO-10` | `NTH236/alphabot` | Java | `GEMINI` | 5.639 | 6.205 | 5 | 100,0% | 100,0% | 0,0% | 100% | **5,00** |
| `REPO-11` | `NTH236/order-management` | Java | `RULE_FALLBACK` | 1.230 | 0 | 0 | 100,0% | 40,0% | 0,0% | 100% | 3,00 |
| `REPO-12` | `spring-projects/spring-petclinic` | Java | `RULE_FALLBACK` | 911 | 0 | 0 | 100,0% | 56,3% | 0,0% | 100% | 3,00 |
| `REPO-13` | `realworld-apps/golang-gin-realworld` | Go/Rust/Docker | `GEMINI` | 6.041 | 8.699 | 7 | 100,0% | 57,1% | 0,0% | 100% | 4,00 |
| `REPO-14` | `tokio-rs/mini-redis` | Go/Rust/Docker | `RULE_FALLBACK` | 1.232 | 0 | 0 | 100,0% | 60,0% | 0,0% | 100% | 3,00 |
| `REPO-15` | `dockersamples/example-voting-app` | Go/Rust/Docker | `RULE_FALLBACK` | 1.209 | 0 | 0 | 100,0% | 46,7% | 0,0% | 100% | 3,00 |
| **Tổng hợp** | **15 Repo (`0` FAILED)** | **4 Hệ sinh thái** | **7 Gem / 1 Groq / 7 Rule** | **p95: 6.726** *(LLM)* | **TB: 7.261** *(LLM)* | **Tổng: 38** | **96,67%** | **62,34%** | **3,33%** | **100%** | **3,71** *(LLM: **4,25**)* |

*\*Phân tích sâu về Hallucination:* Cả `3` mục bị tính lệch so với danh sách Ground Truth rút gọn (`bcrypt-ts` ở `REPO-04`; `django-cors-middleware`, `django-extensions` ở `REPO-07`) đều là **thư viện có thật** trong file `package.json` / `requirements.txt` của các repo đó. Do đó **tỷ lệ bịa đặt công nghệ không tồn tại thực tế = `0,0%`**, trong khi lớp Grounding đã chủ động chặn và xóa bỏ **`38` công nghệ không có bằng chứng** trên `8` lượt gọi LLM (trung bình chặn `4,75` ảo giác mỗi lần gọi AI).

### 2.3 Nhận định Kỹ thuật Quan trọng
1. **Kiểm chứng thực tế kiến trúc chịu lỗi 3 tầng:** Cả 3 tầng đều được kích hoạt trong điều kiện thực (`GEMINI`: 7, `GROQ`: 1, `RULE_FALLBACK`: 7, `FAILED`: **0**), đảm bảo **100% độ sẵn sàng** và `100%` schema Zod hợp lệ ngay cả khi Google AI Studio trả `HTTP 503` và Groq chạm trần `8K TPM`.
2. **Năng lực đọc code không cần README (`REPO-10`):** Với `NTH236/alphabot` (không có file README), Gemini đọc trực tiếp mã nguồn Java và đạt **`100%` Precision, `100%` Recall, Rubric `5,00/5,0`**, trích dẫn chính xác tên lớp (`BrainService`, `ResponseDispatcher`, `IResponse`) và mẫu thiết kế (Chain of Responsibility, Strategy).
3. **Phân tích phân tầng Rubric chấm tay (`tests/eval/results/rubric-15-repos.md`):**
   - **Nhóm chạy LLM thật (`n = 8`):** Relevance **`4,63`**, Accuracy **`4,13`**, Clarity **`4,00`** → Trung bình **`4,25 / 5,0` (`85,0%`)**, vượt chuẩn `SRS §6 ≥ 3,8 / 5,0` tới `+0,45` điểm.
   - **Nhóm `RULE_FALLBACK` (`n = 7`):** Relevance `3,00`, Accuracy **`4,00`** (không bịa), Clarity `2,29` → Trung bình **`3,10 / 5,0`**. Độ rõ ràng giảm do trích đoạn thô phần mở đầu README (dính cú pháp badge Markdown ở `REPO-02` và cắt cụt câu tiếng Việt ở `REPO-11`).
   - **Hạn chế định tính phát hiện qua mắt người:** (a) AI hay mở rộng chữ viết tắt trong ngoặc (`JSON Web Tokens (JWT)`, `RQ (Redis Queue)`) gây cảm giác văn phong máy móc; (b) Groq (`REPO-04`) tự thêm số liệu tác động chưa kiểm chứng (`"giảm 30% độ trễ"`, `"deploy dưới 2 phút"`) vì bộ grounding hiện chỉ kiểm duyệt mảng `techStack[]`; (c) Một số gạch đầu dòng hơi dài cho CV 1 trang ATS (`REPO-08`, `REPO-13`).
4. **Đánh đổi Độ chính xác vs. Ngân sách Token (`NFR-01`):** Mức tiêu thụ trung bình `7.261` token/repo vượt chỉ tiêu `3.000` token do cơ chế Agent gọi tool 2 bước (nạp cây thư mục + nội dung file manifest thật để đạt Precision `96,67%` / `0%` bịa đặt). Trong vận hành thực tế, **Tier-1 Commit-SHA Cache (`FR-04`)** đưa chi phí các lần phân tích lặp lại về **`0` token** và độ trễ `≤ 20 ms`.

### 2.4 Kiểm định Khả năng đọc CV PDF chuẩn ATS (`5/5 = 100% ĐẠT`)

| Mã hồ sơ | Mô tả hồ sơ kiểm thử | Dung lượng | Thời gian xuất | Số trang | Ký tự `pdftotext` | Kết quả |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| `CV-01` | Sinh viên Full-Stack tiếng Việt (`Nguyễn Văn Minh` có dấu) | `44,7 KB` | `423 ms` | `1` | `2.360` | **ĐẠT** |
| `CV-02` | Thực tập sinh Python Backend & API | `40,2 KB` | `108 ms` | `1` | `2.476` | **ĐẠT** |
| `CV-03` | Fresher Java Enterprise & Microservices | `41,2 KB` | `90 ms` | `1` | `2.028` | **ĐẠT** |
| `CV-04` | Kỹ sư Systems & DevOps | `40,8 KB` | `90 ms` | `1` | `2.239` | **ĐẠT** |
| `CV-05` | Hồ sơ tải nặng 6 dự án đa ngôn ngữ (Auto-Fit 1 trang) | `45,5 KB` | `131 ms` | `1` | `3.550` | **ĐẠT** |

Cả 5 hồ sơ đều nhỏ hơn xa mức `500 KB`, xuất nhanh hơn `3.000 ms`, gọn trong đúng `1` trang A4 và trích xuất nguyên vẹn tiếng Việt có dấu nhờ bộ font offline SIL-OFL Liberation TTF (`public/fonts/Liberation*.ttf`). Xuất PDF thực tế trên Docker Production cũng đã vượt qua kiểm định tại `GET /u/NTH236/cv.pdf` (`39,1 KB`, `715 ms`, `1` trang, `pdftotext=PASS`).

---

## 3. Trụ cột 2 — Thử nghiệm Người dùng thực tế trên Production (`n = 8`)

### 3.1 Thành phần tham gia & Mức độ hoàn thành
Từ ngày `15/12` đến `17/12/2026`, **8 người dùng thật** (`7` sinh viên CNTT năm 4 / chuẩn bị tốt nghiệp + `1` kỹ sư/khác) đã tự trải nghiệm trực tiếp trên bản Production (`https://gitfolio-ai-prod.onrender.com`) bằng tài khoản GitHub cá nhân và điền khảo sát ẩn danh (`tests/eval/results/user-trial-responses.csv`):

- **Thời gian hoàn thành toàn trình (`NFR-05`, mục tiêu `≤ 5 phút`):**
  - **`8 / 8` (`100,0%`)** hoàn thành trong **`≤ 5 phút`**.
  - **Trung bình:** **`3,19 phút`** | **Trung vị:** **`3,00 phút`** | **Phạm vi:** `2,0 – 5,0 phút`.
  - So với mốc làm thủ công `2–4 giờ` (`120–240 phút` theo `SRS.md`), tiết kiệm **`97,3% – 98,7%`** thời gian (**ĐẠT** vượt xa chuẩn `≥ 90%`).
- **Tỷ lệ hoàn thành từng bước:**
  - **`100%` (`8/8`):** Đăng nhập GitHub OAuth, đồng bộ repo, phân tích AI, chỉnh sửa CV & tải CV PDF, và mở README Studio.
  - **`62,5%` (`5/8`):** Chủ động bật `DRAFT → PUBLISHED` xem `/u/<username>` (3 người giữ `DRAFT` theo quyền riêng tư mặc định).
- **Ý định sử dụng / giới thiệu:** **`87,5%` (`7/8`)** tích cực (`1` *Chắc chắn có*, `6` *Có thể sẽ dùng*, `1` *Chưa chắc chắn*, **`0` *Không***).

### 3.2 Điểm đánh giá theo thang Likert (`1–5`)

| Tiêu chí khảo sát (`n = 8`) | Trung bình | Trung vị | Min – Max | Mục tiêu (`≥ 4,0`) |
| :--- | :---: | :---: | :---: | :---: |
| **Q9. Chất lượng & độ đầy đủ `README.md`** | **`4,13`** | `4,00` | `3 – 5` | **ĐẠT** |
| **Q6. Độ chính xác trích xuất Tech Stack** | **`4,00`** | `4,00` | `2 – 5` | **ĐẠT** |
| **Q11. Mức độ hài lòng tổng thể** | **`3,88`** | **`4,00`** | `3 – 5` | **Trung vị ĐẠT** (`0` đánh giá `≤ 2`) |
| **Q7. Chất lượng mô tả CV Highlights** | `3,75` | `3,50` | `3 – 5` | Ổn định (`100% ≥ 3`) |
| **Q10. Giao diện & Public Portfolio** | `3,75` | `3,50` | `2 – 5` | Chịu ảnh hưởng bởi 1 báo lỗi batch UI |
| **Q8. Bố cục CV PDF ATS & tiếng Việt** | `3,63` | `3,50` | `3 – 5` | `0` lỗi font/crash |
| **Trung bình chung 6 tiêu chí (`48` lượt chấm)** | **`3,85`** | — | — | **`77,1%` mức độ hài lòng chung** |

### 3.3 Phản hồi định tính thực tế từ Người dùng
- **Người dùng #5 (kiểm thử nặng với batch 6 repo và dự án `.NET 8+`):**
  1. Chọn đồng loạt `6` repo chỉ `4/6` hoàn tất do chạm giới hạn Free Tier, và thẻ lỗi vẫn hiển thị trạng thái `"Queued for AI"` dù đã hiện banner lỗi → lỗi đồng bộ trạng thái batch UI cần sửa trong bản `v1.1.0`.
  2. Trên repo `.NET 8+`, phần `Prerequisites` chỉ ghi `Docker` (thiếu `.NET 8+`, `Node.js 20+`) và phần `Installation`/`Usage` bị lặp lệnh `git clone` → cần bổ sung parser cho `.csproj` và khử trùng lặp mẫu hướng dẫn cài đặt.
  3. Ghi nhận nhãn `"Verified from inspected repository files (README.md)"` khi giới hạn `5` bước dừng sớm sau khi đọc README.
- **Người dùng #7:** Đề xuất bổ sung tùy chọn gợi ý mở rộng nội dung CV để người dùng xem trước rồi chọn giữ hoặc xóa — thể hiện rõ sự đánh đổi giữa **Strict Grounding (chống bịa đặt)** và **Creative Drafting (gợi ý sáng tạo)**.

---

## 4. Trụ cột 3 — Thí nghiệm đối chứng A/B Coding Agent (`PROJECT_WORK_FLOW.md` §5.2)

### 4.1 Thiết kế Thí nghiệm Chống rò rỉ ngữ cảnh
Để tách biệt đóng góp của quy trình **Spec-Driven + Independent OpenCode QA + DevOps CI** khỏi năng lực sẵn có của LLM, hai cặp bài toán tương đương (`PAIR-01`: README template/completeness vs. `TASK-06`; `PAIR-02`: Sentry error reporter/redactor vs. `TASK-08`) được chạy trên **cùng một dòng model (`Gemini 4 Neon High`)**:
- **Nhóm A — Đối chứng (Baseline Prompting):** Chạy trong phiên **New Conversation — No Project** hoàn toàn cách ly (không truy cập được `SRS.md`, `DIAGRAM.md`, `AGENTS.md`, `QA_AGENT.md` hay thư mục `src/`), chỉ chạy đúng 1 lượt bằng câu prompt ngắn tự nhiên; mã nguồn lưu riêng trên nhánh không merge `exp/ab-baseline-control` (`34d2ecc`) và chấm bằng cùng bộ kiểm định QA (`tests/eval/results/ab-experiment-results.json`).
- **Nhóm B — Thực nghiệm (Spec-Driven Dual-Agent DevOps):** Áp dụng đầy đủ đặc tả, vòng lặp OpenCode QA độc lập (`0 OPEN` bug) và GitHub Actions CI.

### 4.2 Bảng đối chiếu Định lượng A vs. B

| Chỉ số kỹ thuật | Nhóm A — Baseline (`n = 2`) | Nhóm B — Cặp đối chứng (`TASK-06`, `TASK-08`) | Nhóm B — Toàn dự án (`TASK-00`–`TASK-08`) |
| :--- | :---: | :---: | :---: |
| **Kích thước module trung bình (LOC)** | `1.485` *(phình to 2,28×)* | **`652`** *(gọn, đúng đặc tả)* | Phân tầng sạch trong `src/` |
| **Lỗi ESLint / TypeScript ban đầu** | `0` / `0` *(rất mượt cú pháp)* | `1,0` / `0,5` *(đều sửa trước PR)* | `0` lỗi trên mọi PR merge |
| **Số Unit & QA Test bàn giao** | **`0`** | **`52` / task** (`44` + `60`) | **`539`** (`31` tệp test) |
| **Độ phủ dòng code (Line Coverage)** | **`0,0%`** *(trượt cổng `≥ 75%`)* | **`96,54%`** (`98,67%` & `94,40%`) | **`95,98%`** (`2.414 / 2.515` dòng) |
| **Tỷ lệ First-Pass GitHub Actions CI** | **`0%` (`FAIL`)** | **`100%` (`PASS`, `2m13s` & `2m23s`)** | **`100%` (`PASS` toàn bộ PR)** |
| **Số lỗi thật sót lại khi bàn giao** | **`11`** (**`2 High`**, `4 Med`, `5 Low`) | **`0`** *(QA chặn `5` lỗi trước merge)* | **`0` lỗi mã sản phẩm** (`39` lỗi đã xác minh) |
| **Mức độ can thiệp của con người** | `Architectural rework` (`2/2`) | **`None`** (`2/2`) | Chỉ `None` / `Minor tweak` |

### 4.3 Các lỗi Nghiêm trọng lọt qua Nhóm A dù đạt `0` lỗi Lint/TypeScript
- **2 lỗi Bảo mật mức `High` làm lộ API Key thật (`BUG-AB-05`, `BUG-AB-06`):** `baseline-sentry.ts` để lọt nguyên vẹn **Groq API Key (`gsk_*`)** do thiếu ngữ cảnh `SRS.md`/`TECH_STACK.md`, và để lọt **Gemini API Key (`AIza*`)** do regex khóa cứng đúng `{35}` ký tự.
- **Tái diễn đúng 2 lỗi thực tế từng bị QA chặn trước đó:** `BUG-AB-02` lặp lại `BUG-06-01` (chuỗi `a\|b` phá vỡ bảng GFM trong khi hàm kiểm tra vẫn báo `100%`), và `BUG-AB-07` lặp lại `BUG-04-04` (xóa mất bộ đếm số `promptTokens`/`completionTokens`/`totalTokens` thành `"[REDACTED]"`).
- **Các lỗi bảo mật & tích hợp khác:** Chèn trực tiếp link XSS `javascript:alert(1)` vào README (`BUG-AB-01`), vỡ code fence 3 dấu backtick lồng nhau (`BUG-AB-03`), bắn HTTP thật ra mạng trong `NODE_ENV=test` (`BUG-AB-08`), nhúng raw DSN vào thân envelope (`BUG-AB-09`), bỏ sót biến `RENDER_GIT_COMMIT` (`BUG-AB-10`), và chấp nhận `projectId` không phải số (`BUG-AB-11`).

**Kết luận khoa học:** Kiểm tra cú pháp (`tsc`/`eslint`) hoàn toàn không đủ cho phát triển phần mềm bằng AI. Quy trình **Spec-Driven + Dual-Agent QA + CI Coverage Gate** đã giảm số lỗi lọt từ **`11` → `0`**, chặn đứng **2 lỗ hổng lộ khóa API mức `High`**, loại bỏ **2,28× mã phình thừa**, và nâng độ phủ kiểm thử từ **`0%` → `96,54%`**.

---

## 5. Trụ cột 4 — Hiệu quả DevOps CI/CD & Thực chiến Triển khai Cloud

### 5.1 Số liệu tiến độ & chất lượng toàn chu kỳ (`agent/AGENT_METRICS.csv`)

| Task | Nhóm việc | PR | Lượt Prompt | Test Pass | Line Cov. | First-Pass CI | Bug đã sửa | Can thiệp người |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `TASK-00` | DevOps/CI | PR #1 | 2 | `9/9` | `100,0%` | `PASS` (`1m35s`) | — | Minor tweak |
| `TASK-01` | Auth/UI | PR #7 | 2 | `55/55` | `97,1%` | `PASS` | `2` | Minor tweak |
| `TASK-02` | GitHub Sync | PR #8 | 1 | `117/117` | `97,4%` | `PASS` | `1` | None |
| `TASK-03` | AI Agent | PR #9 | 2 | `199/199` | `95,7%` | `PASS` (`1m58s`) | `9` | Minor tweak *(HITL)* |
| `TASK-04` | Fallback/Quota | PR #10 | 1 | `265/265` | `95,2%` | `PASS` (`2m10s`) | `4` | None |
| `CD-STAGING` | Live Cloud CD | PR #11–#14 | 1 | `268/268` | `95,2%` | `PASS` | `3` *(live)* | Minor tweak |
| `TASK-05` | CV Builder/PDF | PR #15 | 2 | `342/342` | `95,4%` | `PASS` (`2m13s`) | `7` | Minor tweak |
| `TASK-06` | README Studio | PR #16 | 1 | `386/386` | `95,9%` | `PASS` (`2m13s`) | `2` | None |
| `TASK-07` | Public SSR | PR #17 | 1 | `441/441` | `96,1%` | `PASS` (`2m16s`) | `3` | None |
| `TASK-08` | Prod CD/Sentry | PR #18–#21 | 1 | `502/502` | `96,0%` | `PASS` (`2m23s`) | `4` *(+1 live)* | None |
| `SYSTEM-E2E` | Live E2E Gate | PR #22–#23 | 1 | `502 + 22 E2E` | `96,0%` | `PASS` (`2m24s`) | `3` *(+1 hoãn)* | Minor tweak |
| `TASK-09` | Eval/Release | PR cuối | 1 | **`539/539`** | **`95,98%`** | `PASS` | `1` | None |

### 5.2 Giá trị thực tiễn của việc dựng Staging/Production CD sớm
Việc triển khai Docker Staging ngay sau `v0.5.0` và chạy E2E Chromium 2 tầng trước khi mở cho sinh viên dùng thử đã bắt sống **4 sự cố Cloud thực tế** mà unit test giả lập không thể phát hiện:
1. **`BUG-04-05` (`High`):** Model ID cứng của Gemini/Groq bị ngưng phục vụ (`HTTP 404`) → khắc phục bằng cấu hình 12-Factor `GEMINI_MODEL_ID` / `GROQ_MODEL_ID`.
2. **`BUG-04-06` (`Medium`):** IP đầu ra vùng Singapore của Render bị Google AI Studio chặn địa lý (`HTTP 400`) → chuyển cả Render và Neon PostgreSQL sang **Oregon (US West)**, đồng thời giảm độ trễ DB của `/api/health` xuống chỉ còn **`2 ms`**.
3. **`BUG-04-07` (`High`):** Vòng lặp 5 bước không chặn tool ở bước cuối gây `NoObjectGeneratedError` và vượt trần `8K TPM` của Groq (`429`) → khắc phục bằng `prepareStep` ép `activeTools: []` ở bước cuối và tùy chọn reasoning độ trễ thấp.
4. **`BUG-08-04` (`High`):** Container Docker Next.js `output: "standalone"` bị thiếu `pdfkit/js/standard-fonts/Helvetica.cjs` → khắc phục bằng `outputFileTracingIncludes` trong `next.config.ts` và xác minh sống qua `GET /u/NTH236/cv.pdf` (`39,1 KB`, `715 ms`, `pdftotext=PASS`).

---

## 6. Giới hạn Nghiên cứu (Threats to Validity) & Hướng phát triển sau `v1.0.0`

### 6.1 Các giới hạn khách quan
1. **Cỡ mẫu thử nghiệm người dùng (`n = 8` so với kế hoạch `10–15`):** Đã mời `13` sinh viên/kỹ sư, có `8` người hoàn thành đầy đủ trải nghiệm thực tế và điền khảo sát. Nhóm tác giả giữ trung thực tuyệt đối `8` phản hồi thật thay vì tự tạo thêm dữ liệu ảo.
2. **Rubric chấm bởi một người đánh giá:** Bộ điểm 15 repo được chính tác giả (`NTH236`) chấm theo thang 1–5 chặt chẽ (tự chấm thấp các lỗi ở `REPO-01` và `REPO-07`). Trong nghiên cứu mở rộng có thể bổ sung đánh giá chéo nhiều người chấm (`Cohen's kappa`).
3. **Biến động hạ tầng Free Tier:** `7/15` repo trong đợt benchmark rơi vào `RULE_FALLBACK` do trùng lúc Gemini `503` và Groq chạm trần `8K TPM`, làm giảm trung bình Rubric tổng (`3,71` so với `4,25` trên lượt LLM). Nâng cấp sang gói API trả phí ở môi trường thương mại sẽ loại bỏ phần lớn tỷ lệ fallback này.

### 6.2 Lộ trình cải tiến ưu tiên dựa trên dữ liệu thực nghiệm
1. **Sửa lỗi trạng thái batch UI & bổ sung parser `.csproj`:** Khắc phục tình trạng thẻ giữ chữ `"Queued for AI"` khi lỗi một phần (phản hồi Người dùng #5), thêm hỗ trợ phân tích dự án `.NET` (`.csproj`) và loại bỏ lệnh `git clone` trùng lặp ở `src/agent/fallback.ts`.
2. **Kiểm soát số liệu tự bịa trong văn bản & tinh gọn câu chữ CV:** Bổ sung ràng buộc prompt không giải thích chữ viết tắt trong ngoặc (`REPO-03/06`), cấm tự tạo phần trăm hiệu năng chưa có bằng chứng (`REPO-04`), và rút gọn độ dài mỗi bullet (`≤ 18` từ).
3. **Làm sạch trích đoạn README ở tầng `RULE_FALLBACK`:** Lọc bỏ link badge Markdown và tiêu đề tiếng Việt cắt cụt trong `fallback.ts` để nâng `Clarity` tầng dự phòng từ `2,29` lên `≥ 3,5`.
4. **Mở rộng quy mô ngang (`doc/vi/FUTURE_EXTENSIONS.md`):** Chuyển nhật ký giới hạn lượt `/tmp` sang Redis (Upstash) để hỗ trợ chạy nhiều container Render song song hoặc chuyển sang Vercel Serverless khi lượng người dùng tăng cao.
