type SavePicker = (options: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle>;
export async function chooseSave(name: string, mimeType: string) {
  const picker = (window as Window & { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  if (!picker) return null;
  return picker.call(window, { suggestedName: name, types: [{ description: 'File kết quả', accept: { [mimeType]: ['.' + name.split('.').pop()] } }] });
}
export async function saveFile(file: File, name: string, handle: FileSystemFileHandle | null, signal?: AbortSignal) {
  if (handle) {
    const writable = await handle.createWritable();
    try { await file.stream().pipeTo(writable, { signal }); }
    catch (error) { try { await writable.abort(); } catch { /* Closed by pipe. */ } throw error; }
  } else {
    const url = URL.createObjectURL(file);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = name; anchor.click();
    // The file remains backed by OPFS while the browser begins the download.
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
}

