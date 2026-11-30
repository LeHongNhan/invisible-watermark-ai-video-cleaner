import { checkAbort, Cancelled } from './errors';
import type { VideoInfo } from '../types';
export function mediaEvent(video: HTMLVideoElement, event: string, signal?: AbortSignal, timeout = 20000) {
  return new Promise<void>((resolve, reject) => {
    const cleanup = () => { clearTimeout(timer); video.removeEventListener(event, done); video.removeEventListener('error', fail); signal?.removeEventListener('abort', abort); };
    const done = () => { cleanup(); resolve(); };
    const fail = () => { cleanup(); reject(new Error('Trình duyệt không đọc được video này. Bạn có thể thử bản MP4 có video H.264 và âm thanh AAC, hoặc bản WebM.')); };
    const abort = () => { cleanup(); reject(new Cancelled(String(signal?.reason || 'Đã hủy tác vụ.'))); };
    const timer = setTimeout(() => { cleanup(); reject(new Error('Trình duyệt không đọc hoặc phát được video sau 20 giây.')); }, timeout);
    video.addEventListener(event, done, { once: true }); video.addEventListener('error', fail, { once: true });
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
  });
}
export function releaseVideo(video: HTMLVideoElement) { video.pause(); video.removeAttribute('src'); video.load(); }
export async function audioMetadata(file: File, signal?: AbortSignal) {
  const [{ default: factory }, { default: wasm }] = await Promise.all([import('mediainfo.js'), import('mediainfo.js/MediaInfoModule.wasm?url')]);
  const info = await factory({ format: 'object', locateFile: () => wasm });
  try {
    const result = await info.analyzeData(file.size, async (size, offset) => {
      if (signal) checkAbort(signal);
      return new Uint8Array(await file.slice(offset, offset + size).arrayBuffer());
    });
    return result.media?.track.some(track => track['@type'] === 'Audio') ?? false;
  } finally { info.close(); }
}
export async function probeFile(file: File, signal?: AbortSignal): Promise<VideoInfo> {
  if (!file.size) throw new Error('File này không có dữ liệu video.');
  const video = document.createElement('video');
  video.muted = true; video.preload = 'auto'; video.playsInline = true;
  const url = URL.createObjectURL(file);
  try {
    const loaded = mediaEvent(video, 'loadeddata', signal);
    video.src = url; video.load(); await loaded;
    if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth || !video.videoHeight)
      throw new Error('Trình duyệt không đọc được thời lượng hoặc kích thước video.');
    const hasAudio = await audioMetadata(file, signal);
    return { width: video.videoWidth, height: video.videoHeight, duration: video.duration, hasAudio };
  } finally { releaseVideo(video); URL.revokeObjectURL(url); }
}

