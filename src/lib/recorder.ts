import type { OutputFormat, RecordUpdate, Result, Settings, VideoInfo } from '../types';
import { Cancelled, checkAbort } from './errors';
import { mediaEvent, releaseVideo, probeFile } from './probe';
import { openStored, getStored, removeQuietly } from './storage';
import { finalizeRecording } from './remux';

export async function recordVideo(file: File, info: VideoInfo, name: string, format: OutputFormat, settings: Settings,
  video: HTMLVideoElement, audio: AudioContext, signal: AbortSignal, update: (event: RecordUpdate) => void): Promise<Result> {
  checkAbort(signal);
  const id = crypto.randomUUID();
  const rawName = id + '.recording', output = id + '.' + format.extension;
  const url = URL.createObjectURL(file);
  let writer: FileSystemWritableFileStream | undefined;
  let source: MediaElementAudioSourceNode | undefined;
  let destination: MediaStreamAudioDestinationNode | undefined;
  let recorder: MediaRecorder | undefined;
  let stream: MediaStream | undefined;
  let frameId: number | undefined;
  let writeQueue = Promise.resolve();
  let writeError: unknown;
  let pendingBytes = 0;
  let watchdog: ReturnType<typeof setInterval> | undefined;
  let frameFallback: ReturnType<typeof setInterval> | undefined;
  let abortRecording: (() => void) | undefined;
  let finished = false;
  let started = false;
  let stopped: Promise<void> | undefined;
  try {
    const ready = mediaEvent(video, 'loadeddata', signal);
    video.src = url; video.preload = 'auto'; video.playsInline = true; video.muted = false; video.playbackRate = 1;
    video.load(); await ready;
    checkAbort(signal);
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    const context = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
    if (!context) throw new Error('Trình duyệt không tạo được khung hình để render video.');
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    stream = canvas.captureStream(0);
    const canvasTrack = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
    if (info.hasAudio) {
      source = audio.createMediaElementSource(video);
      destination = audio.createMediaStreamDestination();
      source.connect(destination);
      for (const track of destination.stream.getAudioTracks()) stream.addTrack(track);
    }
    if (audio.state !== 'running') await audio.resume();
    checkAbort(signal);
    writer = await openStored(rawName);
    recorder = new MediaRecorder(stream, { mimeType: format.mimeType, videoBitsPerSecond: settings.bitrate * 1000000, audioBitsPerSecond: 192000 });
    const recording = recorder;
    let lastDraw = -Infinity;
    const capture = () => {
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvasTrack.requestFrame(); lastDraw = performance.now();
    };
    const draw = () => {
      if (signal.aborted || recording.state === 'inactive') return;
      if (performance.now() - lastDraw >= 1000 / settings.fps - 2) capture();
      frameId = video.requestVideoFrameCallback(draw);
    };
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const settle = (error?: unknown) => { if (settled) return; settled = true; error ? reject(error) : resolve(); };
      const fail = (error: unknown) => { settle(error); if (recording.state !== 'inactive') recording.stop(); video.pause(); };
      abortRecording = () => fail(new Cancelled(String(signal.reason || 'Đã hủy tác vụ.')));
      signal.addEventListener('abort', abortRecording, { once: true });
      recording.ondataavailable = event => {
        if (!event.data.size) return;
        pendingBytes += event.data.size;
        if (pendingBytes > 32 * 1024 * 1024) { fail(new Error('Ổ đĩa không ghi kịp dữ liệu video. Bạn có thể giảm bitrate rồi thử lại.')); return; }
        writeQueue = writeQueue.then(async () => {
          if (signal.aborted) return;
          await writer!.write(event.data);
          pendingBytes -= event.data.size;
        }).catch(error => { writeError = error; fail(error); });
      };
      recording.onerror = () => fail(new Error('Trình duyệt gặp lỗi khi tạo video. Bạn có thể giảm bitrate hoặc chọn 30 FPS rồi thử lại.'));
      recording.onstop = () => settle();
      stopped = new Promise<void>(done => recording.addEventListener('stop', () => done(), { once: true }));
      video.onended = () => {
        const decoded = (video as HTMLVideoElement & { webkitAudioDecodedByteCount?: number }).webkitAudioDecodedByteCount;
        if (info.hasAudio && decoded === 0) { fail(new Error('Trình duyệt không đọc được âm thanh của file nguồn. Bạn có thể thử bản MP4 có âm thanh AAC.')); return; }
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        if (recording.state !== 'inactive') recording.stop();
      };
      video.onerror = () => fail(new Error('Trình duyệt dừng giải mã video giữa chừng.'));
      let previousTime = -1, lastAdvance = performance.now(), lastUpdate = 0;
      watchdog = setInterval(() => {
        if (video.currentTime !== previousTime) { previousTime = video.currentTime; lastAdvance = performance.now(); }
        if (performance.now() - lastAdvance > 20000) fail(new Error('Video đã ngừng phát trong 20 giây. Bạn có thể thử lại file này.'));
        if (audio.state === 'suspended' && info.hasAudio) fail(new Error('Trình duyệt đã tạm dừng âm thanh. Bạn có thể thử ghi lại.'));
      }, 1000);
      video.ontimeupdate = () => {
        if (performance.now() - lastUpdate > 150) { lastUpdate = performance.now(); update({ phase: 'recording', progress: Math.min(95, video.currentTime / info.duration * 95) }); }
      };
      recording.start(1000); started = true;
      capture();
      frameFallback = setInterval(() => {
        if (recording.state === 'recording' && !video.paused && !document.hidden && performance.now() - lastDraw > 120) capture();
      }, 1000 / settings.fps);
      frameId = video.requestVideoFrameCallback(draw);
      update({ phase: 'recording', progress: 0 });
      void video.play().catch(error => fail(new Error('Không phát được video: ' + (error instanceof Error ? error.message : String(error)))));
      if (signal.aborted) abortRecording();
    });
    clearInterval(watchdog); clearInterval(frameFallback);
    if (abortRecording) signal.removeEventListener('abort', abortRecording);
    await writeQueue;
    if (writeError) throw writeError;
    checkAbort(signal);
    await writer.close(); writer = undefined;
    update({ phase: 'finalizing', progress: 96 });
    await finalizeRecording(rawName, output, format.extension, info.duration, signal);
    checkAbort(signal);
    const result = await getStored(output);
    if (!result.size) throw new Error('File vừa tạo không có dữ liệu.');
    const verified = await probeFile(result, signal);
    if (verified.width !== info.width || verified.height !== info.height || verified.hasAudio !== info.hasAudio)
      throw new Error('Video vừa tạo có kích thước hoặc âm thanh không khớp với file gốc.');
    if (Math.abs(verified.duration - info.duration) > Math.max(1, info.duration * .01))
      throw new Error('Thời lượng video mới lệch quá nhiều so với file gốc. Bạn có thể thử lại video này.');
    await verifyPlayback(result, verified.duration, signal);
    checkAbort(signal); finished = true;
    return { storageName: output, name, size: result.size, duration: verified.duration, mimeType: format.extension === 'mp4' ? 'video/mp4' : 'video/webm' };
  } finally {
    clearInterval(watchdog); clearInterval(frameFallback);
    if (abortRecording) signal.removeEventListener('abort', abortRecording);
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    if (started) await stopped;
    if (recorder) { recorder.ondataavailable = null; recorder.onerror = null; recorder.onstop = null; }
    if (frameId !== undefined) video.cancelVideoFrameCallback(frameId);
    video.onended = null; video.onerror = null; video.ontimeupdate = null;
    releaseVideo(video); URL.revokeObjectURL(url);
    stream?.getTracks().forEach(track => track.stop());
    source?.disconnect(); destination?.disconnect();
    await writeQueue;
    try { await writer?.abort(); } catch { /* Already closed. */ }
    await removeQuietly(rawName);
    if (!finished) await removeQuietly(output);
  }
}
async function verifyPlayback(file: File, duration: number, signal: AbortSignal) {
  const video = document.createElement('video');
  const url = URL.createObjectURL(file);
  video.muted = true; video.playsInline = true;
  try {
    const ready = mediaEvent(video, 'loadeddata', signal);
    video.src = url; video.load(); await ready;
    const playing = mediaEvent(video, 'playing', signal);
    await Promise.all([video.play(), playing]); video.pause();
    if (duration > .25) {
      const seeked = mediaEvent(video, 'seeked', signal);
      video.currentTime = duration * .6; await seeked;
      if (Math.abs(video.currentTime - duration * .6) > .2) throw new Error('Trình duyệt không tua được video vừa tạo.');
    }
  } finally { releaseVideo(video); URL.revokeObjectURL(url); }
}

