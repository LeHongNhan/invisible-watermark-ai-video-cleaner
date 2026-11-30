import type { OutputFormat } from '../types';
export function selectFormat(): OutputFormat {
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream || !window.AudioContext || !HTMLVideoElement.prototype.requestVideoFrameCallback)
    throw new Error('Trình duyệt này chưa hỗ trợ đầy đủ chức năng tạo video. Bạn có thể dùng Chrome hoặc Edge trên máy tính.');
  const candidates: OutputFormat[] = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4', label: 'MP4 · H.264 / AAC' },
    { mimeType: 'video/mp4', extension: 'mp4', label: 'MP4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm', label: 'WebM · VP9 / Opus' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm', label: 'WebM · VP8 / Opus' },
  ];
  const format = candidates.find(item => MediaRecorder.isTypeSupported(item.mimeType));
  if (!format) throw new Error('Trình duyệt này không tạo được file MP4 hoặc WebM.');
  return format;
}

