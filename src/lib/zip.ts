import type { Result } from '../types';
import { initializeStorage, getStored, removeQuietly } from './storage';
import { Cancelled, checkAbort } from './errors';
export async function createZip(files: Result[], signal: AbortSignal, progress: (n: number) => void) {
  checkAbort(signal);
  if (!files.length) throw new Error('Bạn chưa có video hoàn thành để tạo ZIP.');
  if (new Set(files.map(f => f.name.toLowerCase())).size !== files.length) throw new Error('Các kết quả có tên trùng nhau.');
  const directory = await initializeStorage(), target = crypto.randomUUID() + '.zip';
  try {
    await new Promise<void>((resolve, reject) => {
      const worker = new Worker(new URL('../workers/zip.worker.ts', import.meta.url), { type: 'module' });
      let timer: ReturnType<typeof setTimeout> | undefined;
      const cleanup = () => { clearTimeout(timer); signal.removeEventListener('abort', abort); worker.terminate(); };
      const abort = () => { worker.postMessage({ type: 'cancel' }); timer = setTimeout(() => { cleanup(); reject(new Cancelled()); }, 4000); };
      worker.onmessage = event => {
        if (event.data.type === 'progress') progress(event.data.value);
        if (event.data.type === 'done') { cleanup(); signal.aborted ? reject(new Cancelled()) : resolve(); }
        if (event.data.type === 'error') { cleanup(); reject(event.data.cancelled ? new Cancelled() : new Error(event.data.message)); }
      };
      worker.onerror = event => { cleanup(); reject(new Error(event.message || 'Ứng dụng không tạo được ZIP.')); };
      signal.addEventListener('abort', abort, { once: true });
      worker.postMessage({ directory, files, target });
      if (signal.aborted) abort();
    });
    checkAbort(signal);
    progress(100);
    return { file: await getStored(target), storageName: target };
  } catch (error) { await removeQuietly(target); throw error; }
}

