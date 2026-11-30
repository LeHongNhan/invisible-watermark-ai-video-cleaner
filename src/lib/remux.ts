import { initializeStorage } from './storage';
import { Cancelled, checkAbort } from './errors';
export async function finalizeRecording(sourceName: string, targetName: string, extension: string, duration: number, signal: AbortSignal) {
  checkAbort(signal);
  const directory = await initializeStorage();
  return new Promise<void>((resolve, reject) => {
    const worker = new Worker(new URL('../workers/remux.worker.ts', import.meta.url), { type: 'module' });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cleanup = () => { clearTimeout(timer); signal.removeEventListener('abort', abort); worker.terminate(); };
    const abort = () => { worker.postMessage({ type: 'cancel' }); timer = setTimeout(() => { cleanup(); reject(new Cancelled(String(signal.reason))); }, 4000); };
    worker.onmessage = event => {
      if (event.data.type === 'done') { cleanup(); signal.aborted ? reject(new Cancelled(String(signal.reason))) : resolve(); }
      if (event.data.type === 'error') { cleanup(); reject(event.data.cancelled ? new Cancelled(String(signal.reason)) : new Error(event.data.message)); }
    };
    worker.onerror = event => { cleanup(); reject(new Error(event.message || 'Ứng dụng không hoàn tất được file video.')); };
    signal.addEventListener('abort', abort, { once: true });
    worker.postMessage({ directory, sourceName, targetName, extension, duration });
    if (signal.aborted) abort();
  });
}

