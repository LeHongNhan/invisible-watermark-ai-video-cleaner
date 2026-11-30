# Invisible Watermark AI Video Cleaner

Ứng dụng ghi lại hình và âm thanh của video ngay trong trình duyệt. Bạn có thể thêm nhiều video, đặt tên riêng cho từng file và tải các kết quả thành công trong một ZIP.

Video được xử lý trên máy của bạn. Website chỉ tải giao diện và các thư viện cần thiết; file video không được gửi lên máy chủ.

## Chạy trên máy

Dự án dùng Node.js từ 22.12 trở lên. Trong PowerShell tại thư mục dự án:

```powershell
npm ci
npm run dev
```

Sau đó mở địa chỉ Vite hiển thị, mặc định là `http://127.0.0.1:5173`.

Để chạy bản production:

```powershell
npm run build
npm run preview
```

Ứng dụng cần được mở qua localhost hoặc HTTPS để dùng vùng lưu trữ của trình duyệt. Mở trực tiếp file HTML sẽ không chạy đầy đủ các chức năng.

## Ghi lại video

1. Bạn có thể nhấn **Thêm video** hoặc kéo thả file vào trang. Trình duyệt sẽ kiểm tra khả năng đọc từng file.
2. Mỗi dòng có một ô tên đầu ra. Nếu để trống, ứng dụng dùng tên gốc kèm `-clean`; phần mở rộng được thêm tự động.
3. Bạn có thể chọn 30 hoặc 60 FPS và bitrate 4, 8, 12 hoặc 20 Mbps. Mặc định là 30 FPS và 8 Mbps. Bitrate cao hơn thường tạo file lớn hơn.
4. Khi nhấn **Tạo video mới**, ứng dụng ghi từng video theo thứ tự. Bạn cần giữ tab hiển thị; thời gian ghi xấp xỉ tổng thời lượng video.
5. Sau khi hoàn thành, bạn có thể xem thử, tải từng video hoặc chọn **Tải tất cả (.zip)**.

Nếu một video lỗi, các video còn lại vẫn tiếp tục. Bạn có thể mở **Chi tiết** trên dòng lỗi hoặc dùng **Thử lại video lỗi**.

Khi hủy hoặc chuyển sang tab khác, ứng dụng bỏ bản ghi đang làm dở, giữ kết quả đã hoàn thành và dừng hàng đợi. Sau khi quay lại, **Tạo video mới** sẽ chạy các file còn chờ, bị hủy hoặc thất bại.

## Định dạng và lưu file

Ứng dụng hỗ trợ Chrome và Edge trên máy tính. MP4 được ưu tiên khi trình duyệt có bộ mã hóa phù hợp; nếu không, ứng dụng dùng WebM. Định dạng được hiển thị trước khi ghi và phần mở rộng luôn khớp với file thực tế.

Video giữ kích thước hiển thị và tỷ lệ khung hình. FPS là giá trị mục tiêu; máy chạy chậm có thể làm rơi khung hình. Âm thanh được lấy trực tiếp từ video, không dùng microphone. Bản ghi có một luồng âm thanh từ nội dung trình duyệt đang phát; video không tiếng được xuất không có luồng âm thanh.

Khi trình duyệt hỗ trợ chọn nơi lưu, ứng dụng mở hộp thoại lưu file. Trường hợp còn lại, file được tải qua chức năng tải xuống của trình duyệt. ZIP có tên mặc định `converted-videos.zip` và chỉ chứa kết quả thành công còn trong danh sách.

Dữ liệu tạm được ghi vào OPFS, vùng lưu trữ riêng của website trong trình duyệt. Xóa một dòng sẽ xóa kết quả tương ứng trong vùng này, không xóa file gốc hoặc file đã tải xuống. Khi tải lại trang, danh sách không được khôi phục và dữ liệu của phiên trước được dọn khi ứng dụng mở lại. Mỗi trình duyệt chỉ chạy một tab ghi để tránh các tab xóa dữ liệu của nhau.

## Đưa lên Vercel

1. Bạn đưa mã nguồn cùng `package-lock.json` lên một repository GitHub.
2. Trong Vercel, chọn **Add New → Project**, rồi import repository.
3. Framework là **Vite**, lệnh build là `npm run build`, thư mục đầu ra là `dist`. Dự án không cần biến môi trường.
4. Sau khi deploy, bạn mở địa chỉ HTTPS để sử dụng.

Bạn cũng có thể deploy từ terminal tại thư mục dự án:

```powershell
npx.cmd vercel login
npx.cmd vercel --prod
```

File `vercel.json` đã có cấu hình build. Vercel chỉ phục vụ website tĩnh; máy của người dùng thực hiện việc ghi và tạo ZIP.

## Kiểm thử

```powershell
npm test
```

Kiểm thử trình duyệt cần cài Chrome, Edge, FFmpeg và FFprobe. Hai công cụ FFmpeg chỉ dùng để tạo và kiểm tra video trong bộ kiểm thử; website không cần chúng khi chạy.

```powershell
npm run test:e2e
```

Nếu FFmpeg và FFprobe chưa có trong PATH, bạn có thể đặt đường dẫn trước khi chạy:

```powershell
$env:FFMPEG = 'C:/ffmpeg/bin/ffmpeg.exe'
$env:FFPROBE = 'C:/ffmpeg/bin/ffprobe.exe'
npm run test:e2e
```

Lệnh này tạo video thử rồi chạy Playwright trên cả Chrome và Edge. Chi tiết kết quả và phạm vi kiểm thử nằm trong [TESTING.md](TESTING.md).

## Xử lý lỗi

- Nếu trình duyệt không đọc được file, bạn có thể thử bản MP4 H.264/AAC hoặc WebM.
- Nếu vùng lưu trữ hết chỗ, bạn có thể tải các kết quả đã xong rồi xóa chúng khỏi danh sách để giải phóng dung lượng.
- Nếu bộ mã hóa báo lỗi hoặc ghi chậm, bạn có thể giảm bitrate, chọn 30 FPS rồi thử lại.
- Nếu ứng dụng báo đang mở ở tab khác, bạn có thể đóng tab đó rồi tải lại trang.

