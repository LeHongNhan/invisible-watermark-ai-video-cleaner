import { ZipWriter, BlobReader, configure } from '@zip.js/zip.js';
configure({ useWebWorkers: false });
let stop = new AbortController();
self.onmessage = async (event: MessageEvent) => {
  if (event.data.type === 'cancel') { stop.abort(); return; }
  const { directory, files, target } = event.data as { directory: FileSystemDirectoryHandle; files: { storageName: string; name: string; size: number }[]; target: string };
  let writable: FileSystemWritableFileStream | undefined;
  try {
    if (!files.length) throw new Error('Bạn chưa có video hoàn thành để tạo ZIP.');
    writable = await (await directory.getFileHandle(target, { create: true })).createWritable();
    const writer = new ZipWriter(writable as unknown as WritableStream<Uint8Array>, { level: 0, zip64: true, bufferedWrite: false });
    const total = files.reduce((sum, f) => sum + f.size, 0);
    let done = 0;
    for (const item of files) {
      if (stop.signal.aborted) throw new Error('Đã hủy đóng gói.');
      const file = await (await directory.getFileHandle(item.storageName)).getFile();
      await writer.add(item.name, new BlobReader(file), { level: 0, signal: stop.signal, onprogress: loaded => self.postMessage({ type: 'progress', value: Math.min(99, (done + loaded) / total * 100) }) });
      done += file.size;
    }
    if (stop.signal.aborted) throw new Error('Đã hủy đóng gói.');
    await writer.close();
    self.postMessage({ type: 'done' });
  } catch (error) {
    try { await writable?.abort(); } catch { /* Already closed. */ }
    try { await directory.removeEntry(target); } catch { /* Also cleaned by main thread. */ }
    self.postMessage({ type: 'error', message: error instanceof Error ? error.message : 'Ứng dụng không tạo được ZIP.', cancelled: stop.signal.aborted });
  }
};

