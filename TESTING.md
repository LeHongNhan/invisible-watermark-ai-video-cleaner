# Kiểm thử bản web

Kiểm thử ngày 26/11/2026 trên Windows, với Chrome 158.0.8127.88 và Edge 158.0.4370.33.

Đã chạy thành công 11 kiểm thử tên file, 22 lượt kiểm thử trình duyệt và 4 lượt kiểm tra bản production. Build TypeScript và Vite thành công.

| Nội dung | Cách kiểm tra |
|---|---|
| Ghi nhiều video | Ghi nguồn có tiếng, không tiếng, video dọc và một file hỏng trong cùng danh sách. |
| Tên đầu ra | Kiểm tra hậu tố mặc định, trường trống, tên tiếng Việt, tên Windows không hợp lệ và tên trùng. |
| Hình và âm thanh | Tạo clip chớp trắng kèm tiếng bíp, đọc timestamp hình và mẫu âm thanh của file xuất; sai lệch dưới 150 ms trên các mẫu đã chạy. |
| MP4 và WebM | Ghi MP4 bằng bộ mã hóa của trình duyệt; tắt lựa chọn MP4 trong kiểm thử để chạy đường WebM thật. |
| Audio không được giải mã | Giả lập bộ đếm audio không tăng; file có tiếng báo lỗi, file không tiếng vẫn hoàn thành. |
| Video không tiếng | FFprobe xác nhận file đầu ra không có luồng âm thanh. |
| Tua và thời lượng | Ứng dụng đọc lại file, phát thử và tua; kiểm tra thời lượng so với nguồn. |
| ZIP | Tải và đọc ZIP, đối chiếu tên từng mục và nội dung file đầu tiên với video tải riêng. |
| Hủy ghi và hủy ZIP | Kiểm tra không còn bản ghi dở; kết quả video đã hoàn thành vẫn còn. |
| Lỗi bộ mã hóa và thiếu dung lượng | Gây lỗi tại API tương ứng, kiểm tra trạng thái, dọn file tạm, giữ kết quả trước và thử lại. |
| Nhiều tab và tải lại trang | Tab thứ hai không được mở vùng dữ liệu đang dùng; dữ liệu cũ được dọn khi tải lại. |
| Giao diện và bộ nhớ | Ghi clip 20 giây, lấy mẫu JavaScript heap và đếm callback giao diện; chênh lệch heap trong mẫu dưới 64 MiB. |
| Giao diện sáng/tối | Chụp giao diện ở desktop và chiều rộng 390 px, kiểm tra không tràn trang. |
| Bản production | Ghi MP4, WebM và tạo ZIP trên cả hai trình duyệt; không có lỗi JavaScript, HTTP 4xx/5xx hoặc request POST/PUT/PATCH. |

Bài kiểm thử tab bị ẩn chuyển sang tab khác. Nếu chế độ headless vẫn giữ cả hai tab hiển thị, bài kiểm thử phát sự kiện ẩn tab để kiểm tra cùng đường xử lý. Bài kiểm thử lưu qua hộp thoại cung cấp FileSystemFileHandle thật trong OPFS; chưa tự động thao tác hộp thoại lưu file của Windows.

Mẫu video dài nhất trong bộ hiện tại là 20 giây. Kiểm tra heap chỉ đo bộ nhớ JavaScript, không đo toàn bộ bộ nhớ native của trình duyệt, GPU hoặc áp lực ổ đĩa. Chưa kiểm chứng video nhiều giờ, HDR, 4K/60 FPS trên các cấu hình máy khác hoặc kết quả gắn nhãn AI của nền tảng.

Có thể xem lại báo cáo Playwright bằng `npx playwright show-report`. Để kiểm tra bản production, chạy `npm run build`, `npm run preview -- --port 4173` rồi chạy `node tests/production-smoke.mjs` ở terminal khác.

