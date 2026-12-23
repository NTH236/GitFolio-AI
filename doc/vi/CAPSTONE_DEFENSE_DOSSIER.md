# Tư liệu Phản biện, Số liệu Thực chiến & Nhật ký Sự cố — Bảo vệ Đồ án Tốt nghiệp
## Dự án: GitFolio AI (`v1.0.0` → `v1.1.0`)

| Thông tin tài liệu | Chi tiết |
| :--- | :--- |
| **Mục đích** | Tài liệu tổng hợp toàn bộ **số liệu có kiểm chứng, sự cố thực tế trên Cloud/Docker, góc nhìn kỹ thuật, câu chuyện người dùng thật và bộ hỏi đáp Q&A** để tác giả sử dụng khi viết luận văn, làm slide và bảo vệ trước Hội đồng (dự kiến giữa tháng 01/2027). |
| **Phạm vi dữ liệu** | Toàn bộ vòng đời dự án từ `05/12/2026` đến `24/12/2026` (gồm mốc MVP chính thức `v1.0.0` và vòng lặp cải tiến thực tế `v1.1.0`). |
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
| `24/12/2026+` | Mở rộng **`v1.1.0`** | `EXT-UX`, `EXT-03`, `EXT-04` | Chuyển sang vòng lặp cải tiến dựa trên dữ liệu người dùng thật (UX Onboarding, sửa nút Draft/Publish, sửa nhãn `Programming Languages`, thêm Profile README và song ngữ `EN | VI`) tách riêng khỏi `v1.0.0`. |

---

## 2. "Bộ sưu tập" 6 Sự cố Thực chiến Đắt giá Nhất (Ghi điểm cực mạnh với Hội đồng)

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
* **Ý nghĩa nghiên cứu:** Minh chứng sống cho nguyên lý *"AI Coding Agent không thay thế hoàn toàn kỹ sư, mà cần quy trình giám sát & điểm ngắt (Circuit Breaker) có con người kiểm soát."*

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

### 3.3 Tổng hợp Chất lượng Kỹ thuật & Vận hành Production
* **Kiểm thử tự động:** **`539/539` Vitest** (`95,98%` lines) + **`22/22` Playwright Chromium E2E** (`11/11` Strict Live Production + `11/11` Local Standalone).
* **Tốc độ Production thực đo:** `/api/health` trung vị **`2 ms`** (`≤ 300 ms`), Public SSR `/u/NTH236` warm **LCP = `644 ms`** (`≤ 2.500 ms`), tải PDF công khai **`39,1 KB` trong `715 ms`** (`≤ 3.000 ms`).
* **Kiểm soát khiếm khuyết (Bug Tracker):** **`39` lỗi** đã được phát hiện và xác minh sửa trọn vẹn (`VERIFIED`) xuyên suốt 10 task + live Cloud + E2E.
* **An ninh:** `0` lỗ hổng `pnpm audit --audit-level=high`, `0` bí mật lộ qua `gitleaks` trên toàn bộ lịch sử Git, `0` auth backdoor trong `src/`.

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

---

## 5. Bộ Câu hỏi Phản biện Dự kiến của Hội đồng & Cách Trả lời Chắc nịch

1. **Hội đồng: *"Tại sao em chọn Render Docker thay vì Vercel cho Next.js?"***
   * **Trả lời:** Ba lý do kỹ thuật thực tế: (1) **12-Factor Staging–Production Parity** — cùng 1 Docker image chạy qua CI, Staging và Production (đặc biệt khi dùng `@react-pdf/renderer` + font tiếng Việt `Liberation TTF`); (2) **Giới hạn timeout 10 giây của Vercel Hobby** sẽ làm đứt luồng gọi AI Agent (`5–15s`), còn Render Web Service xử lý mượt; (3) Rate-limit ledger trên single-container (`WEB_CONCURRENCY=1`) hoạt động nhất quán mà chưa cần trả phí Redis. Sau này mở rộng quy mô lớn, chỉ cần thay tầng rate-limit sang Upstash Redis là có thể chuyển sang multi-replica hoặc Vercel mà không đổi business logic.

2. **Hội đồng: *"Làm sao em chứng minh AI không tự bịa ra công nghệ không có trong repo?"***
   * **Trả lời:** Em không chỉ dựa vào prompt, mà xây dựng **lớp Deterministic Grounding (`src/agent/schemas.ts`)**: mọi công nghệ AI đề xuất trong `techStack[]` và `readmeDraft.badges[]` đều bị đối chiếu chéo với bằng chứng thật đã đọc từ manifest (`package.json`, `pom.xml`, `pyproject.toml`, `go.mod`, `Cargo.toml`, `Dockerfile`, GitHub `/languages`). Thực nghiệm trên 15 repo chứng minh lớp này đã **tự động bắt và xóa `38` công nghệ AI bịa thêm**, giúp tỷ lệ bịa đặt công nghệ thực tế giảm về **`0%`** (Precision `96,67%`).

3. **Hội đồng: *"Tại sao số token trung bình là `7.261` > `3.000` như NFR-01 đề ra? Có phải thất bại không?"***
   * **Trả lời:** Đây là **đánh đổi kỹ thuật có chủ đích** giữa độ chính xác chống bịa đặt và chi phí token: để AI đọc được cây thư mục + nội dung file manifest/mã nguồn thật (như `NTH236/alphabot` không có README vẫn đạt `5/5` Rubric), cần ~6,4K prompt token cho lần phân tích đầu tiên. Em giải quyết chi phí dài hạn bằng **Tier-1 Commit-SHA Cache (`FR-04`)** — mọi lần phân tích lại cùng commit tốn **`0` token** và chỉ mất `≤ 20 ms`, kết hợp quota `10 lượt/24h` chống lạm dụng.

4. **Hội đồng: *"Làm sao chứng minh quy trình Spec-Driven + Dual-Agent QA tốt hơn dùng AI code thông thường?"***
   * **Trả lời:** Nhóm đã chạy **Thí nghiệm đối chứng A/B cách ly** trên cùng model LLM (`exp/ab-baseline-control`). Kết quả cực rõ: prompt tự do vẫn tạo ra code có **`0` lỗi ESLint/TypeScript**, nhưng lại phình to **2,28×**, **`0%` test coverage**, và để lọt **`11` lỗi thật** — trong đó có **2 lỗ hổng mức `High` làm lộ Groq Key và Gemini Key**. Ngược lại, quy trình Spec-Driven + OpenCode QA độc lập đạt **`0` lỗi lọt**, **`96,54%` coverage** và **`100%` First-Pass CI**.

5. **Hội đồng: *"Cỡ mẫu khảo sát người dùng thực tế ở `v1.0.0` chỉ có 8–9 người, hơi ít so với kế hoạch 10–15?"***
   * **Trả lời:** Em đã mời 13 sinh viên và kỹ sư dùng thử; đến mốc chốt `v1.0.0` có `8` người (và hiện tại là `9` người, gồm cả sinh viên năm 4 lẫn kỹ sư gần 10 năm kinh nghiệm) thực sự đăng nhập GitHub trải nghiệm thật và góp ý chi tiết. Em kiên quyết **không tạo dữ liệu giả** để làm đẹp con số, mà ghi trung thực vào mục *Threats to Validity* — và chính những góp ý sâu sắc từ nhóm người dùng thật này (như anh kỹ sư 10 năm, User #5, User #9) đã trực tiếp định hình bản cải tiến **`v1.1.0`** (`EXT-UX`, `EXT-03`, `EXT-04`).
