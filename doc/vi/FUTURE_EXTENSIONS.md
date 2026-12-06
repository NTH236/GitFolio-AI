# Tài liệu Mở rộng Chức năng (Hậu MVP)
## Dự án: GitFolio AI

| Thông tin tài liệu | Chi tiết |
| :--- | :--- |
| **Mã tài liệu** | `EXT-GITFOLIO-VI-001` |
| **Phiên bản** | `1.0.0` |
| **Ngày tạo** | `05/12/2026` |
| **Phạm vi thời gian** | Giai đoạn sau MVP (`v1.1.0+`, sau ngày `20/12/2026`) |
| **Ngôn ngữ** | Tiếng Việt (`vi`) |
| **Tài liệu gốc** | [SRS.md](./SRS.md) |

---

## 1. Mục đích
Tài liệu này tách riêng các **chức năng mở rộng sau MVP** nằm ngoài giới hạn 15 ngày của phiên bản `v1.0.0`. Việc tách khỏi [`SRS.md`](./SRS.md) giúp khóa chặt phạm vi thực hiện, ngăn Coding Agent tự ý sinh mã thừa gây phình kiến trúc trong quá trình phát triển MVP, đồng thời thể hiện rõ tầm nhìn mở rộng dài hạn của sản phẩm khi bảo vệ trước hội đồng.

---

## 2. Giai đoạn Mở rộng 2 (`v1.1.0` — Tối ưu Ứng tuyển & Tự động hóa GitHub)

| Mã | Tên chức năng | Mô tả & Giá trị mang lại | Ước lượng công sức | Tác động kiến trúc |
| :--- | :--- | :--- | :---: | :--- |
| `EXT-01` | **So khớp Mô tả Công việc (JD Tailoring) & Chấm điểm ATS** | Người dùng dán JD vị trí ứng tuyển; AI Agent chấm điểm độ phù hợp (0–100%), tự sắp xếp lại thứ tự dự án liên quan nhất và gợi ý tinh chỉnh gạch đầu dòng CV theo từ khóa JD. | 4–5 ngày | Thêm bảng `jd_tailoring_sessions` + 1 luồng prompt Agent mới. |
| `EXT-02` | **Tạo Pull Request `README.md` trực tiếp lên GitHub** | Thay vì tải xuống/sao chép thủ công, người dùng cấp quyền ghi tùy chọn (`public_repo`) để hệ thống tự tạo nhánh (`docs/update-readme-gitfolio`) và mở Pull Request trực tiếp vào repo trên GitHub. | 2–3 ngày | Mở rộng dịch vụ Octokit với Git API tạo nhánh/commit/PR + xin quyền OAuth tăng dần. |
| `EXT-03` | **Tạo GitHub Profile `README.md` (`username/username`)** | Tự động sinh trang giới thiệu cá nhân trên hồ sơ GitHub kèm biểu đồ ngôn ngữ, danh sách dự án nổi bật và huy hiệu mạng xã hội. | 2 ngày | Tái sử dụng công cụ sinh `README.md` sẵn có với bộ mẫu cấp hồ sơ cá nhân. |
| `EXT-04` | **Đa ngôn ngữ CV & `README.md` (Việt / Anh)** | Cho phép chọn ngôn ngữ đầu ra Tiếng Anh hoặc Tiếng Việt nhưng vẫn giữ nguyên thuật ngữ kỹ thuật chuẩn và công nghệ đã kiểm chứng. | 1–2 ngày | Thêm tham số `locale` vào prompt Agent và bảng lưu trữ. |

---

## 3. Giai đoạn Mở rộng 3 (`v2.0.0` — Mở rộng Quy mô & Phân tích)

| Mã | Tên chức năng | Mô tả & Giá trị mang lại | Ước lượng công sức | Tác động kiến trúc |
| :--- | :--- | :--- | :---: | :--- |
| `EXT-05` | **Phân tích Repository Riêng tư (Private Repo)** | Hỗ trợ sinh viên/kỹ sư phân tích kho mã nguồn riêng tư với chính sách không lưu trữ mã nguồn gốc và mã hóa token truy cập. | 3–4 ngày | Yêu cầu kho lưu khóa mã hóa OAuth + kiểm soát quyền riêng tư và nhật ký kiểm toán. |
| `EXT-06` | **Đồng bộ Tự động qua GitHub Webhook** | Tích hợp GitHub Webhook/App để khi người dùng đẩy commit mới, hệ thống tự đánh dấu kết quả phân tích cũ là lỗi thời và gợi ý cập nhật Portfolio. | 3–4 ngày | Thêm endpoint xác thực chữ ký `/api/webhooks/github` + hàng đợi xử lý nền. |
| `EXT-07` | **Thống kê Lượt xem Portfolio (Analytics)** | Thống kê ẩn danh số lượt xem trang `/u/[username]`, nguồn truy cập, dự án được bấm nhiều nhất và số lần tải CV PDF. | 2–3 ngày | Thêm bảng `portfolio_events` + biểu đồ thống kê nhẹ trên Dashboard. |
| `EXT-08` | **Thêm Giao diện & Gắn Tên miền Riêng (Custom Domain)** | Bổ sung 3–5 mẫu giao diện chuyên biệt (*Terminal CLI*, *Academic*, *Creative Grid*) và hỗ trợ trỏ tên miền cá nhân qua CNAME. | 4–5 ngày | Mở rộng Next.js Middleware định tuyến theo tên miền + bộ đăng ký theme. |

---

## 4. Ràng buộc đối với Coding Agent
> **QUY TẮC BẮT BUỘC:** Trong quá trình triển khai `v1.0.0`, Coding Agent **TUYỆT ĐỐI KHÔNG** tự ý tạo bảng dữ liệu, API, phạm vi quyền OAuth hay giao diện thuộc các mục `EXT-01` đến `EXT-08` nếu chưa được kỹ sư phụ trách chính thức đưa vào `SRS.md`.
