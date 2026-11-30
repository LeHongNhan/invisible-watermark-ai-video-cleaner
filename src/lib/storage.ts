let initialization: Promise<FileSystemDirectoryHandle> | undefined;
let releaseLock: (() => void) | undefined;
export function initializeStorage() {
  return initialization ??= (async () => {
    if (!navigator.storage?.getDirectory || !navigator.locks) throw new Error('Trình duyệt này chưa hỗ trợ lưu video trong lúc render. Bạn có thể dùng Chrome hoặc Edge trên máy tính.');
    await new Promise<void>((resolve, reject) => {
      void navigator.locks.request('local-video-recorder-v1', { ifAvailable: true }, async lock => {
        if (!lock) { reject(new Error('Ứng dụng đang mở ở tab khác. Bạn có thể đóng tab đó rồi tải lại trang này.')); return; }
        resolve();
        await new Promise<void>(done => { releaseLock = done; });
      }).catch(reject);
    });
    try {
      const root = await navigator.storage.getDirectory();
      const directory = await root.getDirectoryHandle('local-video-recorder-v1', { create: true });
      // The exclusive tab lock ensures cleanup never deletes another active tab's files.
      for await (const key of (directory as FileSystemDirectoryHandle & { keys(): AsyncIterableIterator<string> }).keys()) {
        await directory.removeEntry(key, { recursive: true });
      }
      window.addEventListener('pagehide', () => { releaseLock?.(); }, { once: true });
      return directory;
    } catch (error) { releaseLock?.(); throw error; }
  })();
}
export async function getStored(name: string) {
  const directory = await initializeStorage();
  return (await directory.getFileHandle(name)).getFile();
}
export async function removeStored(name: string) {
  const directory = await initializeStorage();
  try { await directory.removeEntry(name); }
  catch (error) { if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error; }
}
export async function removeQuietly(name: string) { try { await removeStored(name); } catch { /* Stale files are cleaned at the next launch. */ } }
export async function openStored(name: string) {
  return (await (await initializeStorage()).getFileHandle(name, { create: true })).createWritable();
}

