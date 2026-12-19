# HUST Group TKB — Xếp Thời Khóa Biểu Nhóm

Ứng dụng web xếp thời khóa biểu nhóm dành cho sinh viên Đại học Bách khoa Hà Nội (HUST), lấy cảm hứng từ [HUST Timetable Planner](https://hust-tkb-web.vercel.app/) và nâng cấp chuyên biệt cho **nhóm nhiều sinh viên học chung môn**.

## Tính năng chính

- **Xếp lịch nhóm thông minh (Multi-Student Solver):**
  - **Bắt buộc 100%** các anh em học chung môn vào cùng một mã lớp **LT/BT** (kể cả môn tách `LT` + `BT` như `SSH1141`, `SSH1111`, `MI1121` và lớp nhiều buổi/tuần như `EE3288`).
  - **Ưu tiên học chung lớp Thí nghiệm (TN)** tối đa; cho phép chuyển 3 chế độ (`Ưu tiên chung` / `Ép chung 100%` / `Tự do`).
  - Hỗ trợ ghép cùng giờ khác tuần (tuần lẻ/chẵn của lớp `TN`/`BT`) và xử lý lớp `TN` chưa xếp lịch (`Chưa xếp lịch`).
- **Nạp sẵn dữ liệu kỳ 2026.2 (8.756 lớp · 1.922 học phần)** và mẫu 4 anh em (**Khôi, Lợi, Hiển, Sáng**) — hỗ trợ thêm/sửa/xóa thành viên, đổi nhanh `SSH1141 ↔ SSH1121` cho Sáng, hoặc tải lên file `.xlsx` kỳ mới ngay trên trình duyệt.
- **3 chế độ xem & xuất ảnh PNG:**
  - **Lưới tuần** có **Soi từng tuần** và nhãn tên bạn học chung trên từng ô môn.
  - **Bảng TKB gọn** kiểu poster in sắc nét (nền sáng/tối), tự động chú thích ca học xen kẽ theo tuần.
  - **So sánh cả nhóm (Ma trận chung)** kiểm tra toàn bộ mã lớp LT/BT và TN của từng anh em.
- **Xuất mã lớp đăng ký QLĐT & chia sẻ nhóm:**
  - Copy từng người (mỗi mã 1 dòng / cách nhau dấu phẩy) hoặc copy trọn bộ gửi Zalo/Messenger.
  - Xuất file `.ics` cho Google Calendar / Apple Calendar và link chia sẻ cấu hình nhóm.

## Chạy cục bộ

```bash
npm install
npm test
npm run dev
```

## Deploy lên Vercel

1. Mở [vercel.com](https://vercel.com) → **Add New → Project**.
2. Chọn repository `hust-group-tkb` → bấm **Deploy** (Vercel tự nhận Vite).
