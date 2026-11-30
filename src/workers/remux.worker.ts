import { Input, BlobSource, ALL_FORMATS, Output, StreamTarget, Mp4OutputFormat, WebMOutputFormat, EncodedVideoPacketSource, EncodedAudioPacketSource, EncodedPacketSink } from 'mediabunny';
let cancelled = false;
self.onmessage = async (event: MessageEvent) => {
  if (event.data.type === 'cancel') { cancelled = true; return; }
  const { directory, sourceName, targetName, extension, duration } = event.data as { directory: FileSystemDirectoryHandle; sourceName: string; targetName: string; extension: string; duration: number };
  let output: Output | undefined;
  let input: Input | undefined;
  let writable: FileSystemWritableFileStream | undefined;
  const check = () => { if (cancelled) throw new Error('Đã hủy tác vụ.'); };
  try {
    const file = await (await directory.getFileHandle(sourceName)).getFile();
    input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    const video = await input.getPrimaryVideoTrack();
    const audio = await input.getPrimaryAudioTrack();
    if (!video?.codec) throw new Error('Ứng dụng không đọc được hình ảnh trong file vừa ghi.');
    const vconfig = await video.getDecoderConfig();
    if (!vconfig) throw new Error('Ứng dụng không đọc được thông tin hình ảnh trong file vừa ghi.');
    writable = await (await directory.getFileHandle(targetName, { create: true })).createWritable();
    const stream = writable;
    output = new Output({
      format: extension === 'mp4' ? new Mp4OutputFormat({ fastStart: false }) : new WebMOutputFormat(),
      target: new StreamTarget(new WritableStream({
        async write(chunk) { check(); await stream.write({ type: 'write', position: chunk.position, data: chunk.data }); },
        close: () => stream.close(),
        abort: () => stream.abort(),
      }), { chunked: true, chunkSize: 1024 * 1024 }),
    });
    const vsource = new EncodedVideoPacketSource(video.codec);
    output.addVideoTrack(vsource);
    const asource = audio?.codec ? new EncodedAudioPacketSource(audio.codec) : undefined;
    const aconfig = audio ? await audio.getDecoderConfig() : null;
    if (asource && aconfig) output.addAudioTrack(asource);
    else if (audio) throw new Error('Ứng dụng không đọc được âm thanh trong file vừa ghi.');
    await output.start();
    const videoTask = async () => {
      let first = true;
      for await (const packet of new EncodedPacketSink(video).packets()) {
        check();
        await vsource.add(packet, first ? { decoderConfig: vconfig } : undefined); first = false;
        self.postMessage({ type: 'progress', value: Math.min(.99, packet.timestamp / duration) });
      }
      vsource.close();
    };
    const audioTask = async () => {
      if (!audio || !asource || !aconfig) return;
      let first = true;
      for await (const packet of new EncodedPacketSink(audio).packets()) {
        check(); await asource.add(packet, first ? { decoderConfig: aconfig } : undefined); first = false;
      }
      asource.close();
    };
    await Promise.all([videoTask(), audioTask()]);
    check(); await output.finalize(); check();
    self.postMessage({ type: 'done' });
  } catch (error) {
    try { await output?.cancel(); } catch { /* Already closed. */ }
    try { await writable?.abort(); } catch { /* Already closed. */ }
    try { await directory.removeEntry(targetName); } catch { /* Main thread also cleans up. */ }
    self.postMessage({ type: 'error', message: error instanceof Error ? error.message : 'Ứng dụng không hoàn tất được file video.', cancelled });
  } finally { input?.dispose(); }
};

