# Cấu trúc xử lý

Dự án dùng React, TypeScript và Vite. Giao diện điều phối hàng đợi trong `src/App.tsx`; các module ở `src/lib/` xử lý media, tên file, lưu trữ và tải xuống. Hai Web Worker phụ trách hoàn tất video và đóng ZIP.

## Ghi hình và tiếng

Bộ đọc dùng thẻ video để kiểm tra khả năng giải mã, kích thước và thời lượng; MediaInfo đọc thông tin luồng âm thanh từ các lát file. Thư viện và WASM được tải từ website khi cần.

Mỗi tác vụ tạo một phần tử video mới. Khung hình được vẽ lên canvas qua `requestVideoFrameCallback`, sau đó yêu cầu chụp chủ động bằng `CanvasCaptureMediaStreamTrack.requestFrame()`. Bộ hẹn giờ bổ sung khung hình khi callback chậm nhưng video vẫn phát và tab còn hiển thị.

Với video có tiếng, Web Audio đưa âm thanh từ phần tử video sang `MediaStreamAudioDestinationNode`. Nút này chỉ nối vào luồng ghi, không nối ra loa. MediaRecorder nhận luồng hình và tiếng, phát dữ liệu theo từng phần khoảng một giây.

Mỗi phần dữ liệu được ghi tuần tự xuống OPFS. Nếu dữ liệu chờ ghi vượt 32 MiB, tác vụ dừng để tránh tích lũy không giới hạn trong RAM.

## Hoàn tất và xác minh

Worker dùng Mediabunny đọc bản ghi từ OPFS và đóng gói lại theo luồng. File đầu ra được ghi đúng vị trí byte để cập nhật thời lượng và chỉ mục tua. Bước này không mã hóa lại dữ liệu vừa được MediaRecorder tạo.

Ứng dụng kiểm tra file có dữ liệu, kích thước và luồng âm thanh khớp nguồn. Thời lượng được phép lệch tối đa một giây hoặc 1% so với nguồn, lấy mức lớn hơn. Sau đó trình duyệt thử phát và tua tới 60% thời lượng trước khi đánh dấu hoàn thành.

Kiểm tra này xác nhận khả năng đọc và phát thử, không thay thế việc giải mã toàn bộ từng file dài.

## Hàng đợi và lưu trữ

Mỗi video có trạng thái chờ, đang ghi, đang hoàn tất, hoàn thành, thất bại hoặc đã hủy. Lỗi từng file không làm dừng lượt xử lý. Hủy dùng AbortController và dọn cả bản ghi thô lẫn file đầu ra chưa hoàn thành.

Dữ liệu nằm trong thư mục OPFS `local-video-recorder-v1`. Web Locks giữ quyền sử dụng độc quyền theo tab. Khi khởi động, ứng dụng lấy khóa rồi dọn dữ liệu cũ. Các kết quả chỉ tồn tại trong phiên hiện tại; tải lại trang sẽ bắt đầu danh sách mới.

Worker ZIP đọc các file thành công, dùng ZIP64 và không nén lại nội dung video. Kết quả ZIP cũng được ghi xuống OPFS trước khi lưu ra nơi người dùng chọn hoặc chuyển cho chức năng tải xuống.

## Triển khai

Bản build không có API xử lý video, cơ sở dữ liệu hay dịch vụ lưu file trên máy chủ. Font, WASM và Worker đều được phục vụ cùng website. Cấu hình Vercel nằm trong `vercel.json`.

