export class Cancelled extends Error { constructor(message = 'Đã hủy tác vụ.') { super(message); this.name = 'AbortError'; } }
export const checkAbort = (signal: AbortSignal) => { if (signal.aborted) throw new Cancelled(String(signal.reason || 'Đã hủy tác vụ.')); };
export function readableError(error: unknown) {
  if (error instanceof DOMException && error.name === 'QuotaExceededError') return 'Trình duyệt đã hết chỗ lưu file. Bạn có thể tải các video đã xong rồi xóa chúng khỏi danh sách.';
  if (error instanceof Error) return error.message;
  return 'Ứng dụng chưa hoàn tất được tác vụ. Bạn có thể thử lại.';
}

