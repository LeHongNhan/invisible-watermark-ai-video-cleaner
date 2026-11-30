import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowRight, Check, CheckCircle2, ChevronDown, CircleStop, FileVideo2, Film, FolderArchive, LoaderCircle, Moon, Play, Plus, RefreshCw, ShieldCheck, Sun, Upload, X } from 'lucide-react';
import type { Job, OutputFormat, Result, Settings, Status } from './types';
import { defaultName, validateNames } from './lib/names';
import { selectFormat } from './lib/formats';
import { initializeStorage, getStored, removeQuietly } from './lib/storage';
import { probeFile } from './lib/probe';
import { recordVideo } from './lib/recorder';
import { Cancelled, readableError } from './lib/errors';
import { chooseSave, saveFile } from './lib/download';

const labels: Record<Status, string> = { probing: 'Đang đọc', waiting: 'Chờ xử lý', recording: 'Đang render', finalizing: 'Đang lưu file', completed: 'Hoàn thành', failed: 'Thất bại', cancelled: 'Đã hủy' };
const size = (n: number) => n < 1024 ** 2 ? Math.max(1, Math.round(n / 1024)) + ' KB' : n >= 1024 ** 3 ? (n / 1024 ** 3).toFixed(2) + ' GB' : (n / 1024 ** 2).toFixed(1) + ' MB';
const time = (seconds: number) => { const n = Math.max(0, Math.round(seconds)); return (n >= 3600 ? String(Math.floor(n / 3600)).padStart(2, '0') + ':' : '') + String(Math.floor(n / 60) % 60).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'); };
type Busy = 'record' | 'zip' | 'save' | null;

export default function App() {
  const [jobs, renderJobs] = useState<Job[]>([]);
  const jobsRef = useRef<Job[]>([]);
  const setJobs = (next: Job[]) => { jobsRef.current = next; renderJobs(next); };
  const patch = (id: string, value: Partial<Job>) => setJobs(jobsRef.current.map(job => job.id === id ? { ...job, ...value } : job));
  const [ready, setReady] = useState(false);
  const [format, setFormat] = useState<OutputFormat>();
  const [message, setMessage] = useState('Ứng dụng đang kiểm tra trình duyệt và chỗ lưu file.');
  const [error, setError] = useState('');
  const [busy, renderBusy] = useState<Busy>(null);
  const busyRef = useRef<Busy>(null);
  const setBusy = (next: Busy) => { busyRef.current = next; renderBusy(next); };
  const [importing, setImporting] = useState(false);
  const importingRef = useRef(false);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const [settings, setSettings] = useState<Settings>({ fps: 30, bitrate: 8 });
  const [overall, setOverall] = useState(0);
  const [active, setActive] = useState('');
  const [dark, setDark] = useState(() => { try { return localStorage.getItem('recorder-theme') !== 'light'; } catch { return true; } });
  const controller = useRef<AbortController | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{ url: string; result: Result } | null>(null);
  const modal = useRef<HTMLDialogElement>(null);
  const initialized = useRef(false);
  const [zipResult, setZipResult] = useState<{ storageName: string; size: number } | null>(null);
  const zipRef = useRef<typeof zipResult>(null);
  const completed = jobs.filter(job => job.status === 'completed' && job.result);
  const locked = !!busy || importing || !ready;

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    try { localStorage.setItem('recorder-theme', dark ? 'dark' : 'light'); } catch { /* Storage settings may be disabled. */ }
  }, [dark]);
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    try { setFormat(selectFormat()); } catch (e) { setError(readableError(e)); return; }
    void initializeStorage().then(() => { setReady(true); setMessage('Trình duyệt đã sẵn sàng tạo video mới.'); }).catch(e => setError(readableError(e)));
  }, []);
  useEffect(() => {
    const visibility = () => { if (document.hidden && busyRef.current === 'record') controller.current?.abort('Tab đã bị ẩn. Bản ghi đang làm dở đã dừng; bạn có thể quay lại để ghi tiếp danh sách.'); };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (busyRef.current || jobsRef.current.some(job => job.result)) { event.preventDefault(); event.returnValue = ''; }
    };
    document.addEventListener('visibilitychange', visibility); window.addEventListener('beforeunload', beforeUnload);
    const restored = (event: PageTransitionEvent) => { if (event.persisted) location.reload(); };
    window.addEventListener('pageshow', restored);
    return () => { document.removeEventListener('visibilitychange', visibility); window.removeEventListener('beforeunload', beforeUnload); window.removeEventListener('pageshow', restored); };
  }, []);
  useEffect(() => { if (preview) modal.current?.showModal(); return () => { if (preview) URL.revokeObjectURL(preview.url); }; }, [preview]);

  async function invalidateZip() {
    const previous = zipRef.current; zipRef.current = null; setZipResult(null);
    if (previous) await removeQuietly(previous.storageName);
  }
  async function addFiles(files: File[]) {
    if (busyRef.current || importingRef.current || !ready) return;
    importingRef.current = true; setImporting(true); setError('');
    const known = new Set(jobsRef.current.map(job => job.fingerprint));
    const incoming: Job[] = []; let skipped = 0;
    for (const file of files) {
      const fingerprint = [file.name, file.size, file.lastModified].join(':');
      if (known.has(fingerprint)) { skipped++; continue; }
      known.add(fingerprint);
      incoming.push({ id: crypto.randomUUID(), fingerprint, file, outputName: defaultName(file.name), status: 'probing', progress: 0 });
    }
    setJobs([...jobsRef.current, ...incoming]);
    try {
      for (const job of incoming) {
        try { patch(job.id, { info: await probeFile(job.file), status: 'waiting' }); }
        catch (e) { patch(job.id, { status: 'failed', error: readableError(e) }); }
      }
      setMessage('Bạn đã thêm ' + incoming.length + ' video.' + (skipped ? ' Ứng dụng đã bỏ qua ' + skipped + ' file trùng.' : ''));
    } finally { importingRef.current = false; setImporting(false); }
  }
  async function removeJob(id: string) {
    if (locked) return;
    const job = jobsRef.current.find(item => item.id === id);
    setJobs(jobsRef.current.filter(item => item.id !== id));
    if (job?.result) await removeQuietly(job.result.storageName);
    await invalidateZip();
  }
  async function clearAll() {
    if (locked) return;
    const old = jobsRef.current; setJobs([]); setOverall(0); setMessage('Bạn đã xóa danh sách video.');
    await Promise.all(old.filter(job => job.result).map(job => removeQuietly(job.result!.storageName)));
    await invalidateZip();
  }
  async function runBatch(retryOnly = false) {
    if (locked || !format || !stage.current) return;
    const selected = jobsRef.current.filter(job => retryOnly ? job.status === 'failed' : ['waiting', 'failed', 'cancelled'].includes(job.status));
    if (!selected.length) { setError('Danh sách chưa có video chờ xử lý.'); return; }
    let names: Map<string, string>;
    try { names = validateNames(jobsRef.current, format.extension); } catch (e) { setError(readableError(e)); return; }
    const audio = new AudioContext();
    const activated = audio.resume();
    const stop = new AbortController();
    controller.current = stop; setBusy('record'); setError(''); setOverall(0);
    const total = selected.reduce((sum, job) => sum + (job.info?.duration || 1), 0);
    let doneDuration = 0, succeeded = 0, failed = 0;
    try {
      await activated; await invalidateZip();
      for (const original of selected) {
        if (stop.signal.aborted) break;
        const job = jobsRef.current.find(item => item.id === original.id)!;
        setActive(job.file.name); setMessage('Ứng dụng đang render ' + job.file.name);
        const video = document.createElement('video');
        video.className = 'recording-video'; video.setAttribute('aria-label', 'Video đang được render');
        stage.current?.replaceChildren(video);
        try {
          patch(job.id, { status: 'recording', progress: 0, error: undefined });
          const info = job.info ?? await probeFile(job.file, stop.signal); patch(job.id, { info });
          const result = await recordVideo(job.file, info, names.get(job.id)!, format, settings, video, audio, stop.signal, update => {
            patch(job.id, { status: update.phase === 'finalizing' ? 'finalizing' : 'recording', progress: update.progress });
            setOverall((doneDuration + (original.info?.duration || 1) * update.progress / 100) / total * 100);
          });
          patch(job.id, { status: 'completed', progress: 100, result }); succeeded++;
        } catch (e) {
          if (stop.signal.aborted || e instanceof Cancelled) { patch(job.id, { status: 'cancelled', error: String(stop.signal.reason || 'Đã hủy tác vụ.'), progress: 0 }); break; }
          patch(job.id, { status: 'failed', error: readableError(e), progress: 0 }); failed++;
        } finally { video.remove(); }
        doneDuration += original.info?.duration || 1; setOverall(doneDuration / total * 100);
      }
      if (stop.signal.aborted) setMessage(String(stop.signal.reason || 'Đã hủy. Các video hoàn thành vẫn có thể tải xuống.'));
      else { setOverall(100); setMessage('Lượt xử lý đã kết thúc. Có ' + succeeded + ' video hoàn thành và ' + failed + ' video bị lỗi.'); }
    } catch (e) { setError(readableError(e)); }
    finally { await audio.close(); controller.current = null; setActive(''); setBusy(null); }
  }
  async function downloadResult(result: Result) {
    if (busyRef.current) return;
    try {
      const handle = await chooseSave(result.name, result.mimeType); setBusy('save');
      const stop = new AbortController(); controller.current = stop;
      await saveFile(await getStored(result.storageName), result.name, handle, stop.signal);
      setMessage('Ứng dụng đã lưu ' + result.name);
    } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) setError(readableError(e)); }
    finally { controller.current = null; setBusy(null); }
  }
  async function downloadZip() {
    if (locked || !completed.length) return;
    try {
      const handle = await chooseSave('converted-videos.zip', 'application/zip');
      setBusy('zip'); setError(''); setOverall(0); setMessage('Ứng dụng đang tạo ZIP từ các video đã xong.');
      const stop = new AbortController(); controller.current = stop; await invalidateZip();
      const { createZip } = await import('./lib/zip');
      const result = await createZip(completed.map(job => job.result!), stop.signal, setOverall);
      zipRef.current = { storageName: result.storageName, size: result.file.size }; setZipResult(zipRef.current);
      await saveFile(result.file, 'converted-videos.zip', handle, stop.signal);
      setMessage('Ứng dụng đã lưu converted-videos.zip.');
    } catch (e) {
      if (e instanceof Cancelled || (e instanceof DOMException && e.name === 'AbortError')) setMessage('Bạn đã hủy tạo ZIP. Các video đã xong vẫn được giữ.');
      else setError(readableError(e));
    } finally { controller.current = null; setBusy(null); }
  }
  async function showPreview(result: Result) {
    try { setPreview({ result, url: URL.createObjectURL(await getStored(result.storageName)) }); } catch (e) { setError(readableError(e)); }
  }

  return <div className="app" onDragEnter={event => { event.preventDefault(); dragDepth.current++; if (!locked && event.dataTransfer.types.includes('Files')) setDragging(true); }} onDragOver={event => event.preventDefault()}
    onDragLeave={event => { event.preventDefault(); if (--dragDepth.current <= 0) setDragging(false); }}
    onDrop={event => { event.preventDefault(); dragDepth.current = 0; setDragging(false); void addFiles(Array.from(event.dataTransfer.files)); }}>
    <header className="topbar">
      <a href="./" className="brand" aria-label="Trang đầu Video Recorder"><span className="brand-icon"><Film size={20}/></span><span>FRAME<span className="brand-slash"> / </span>RECORDER</span></a>
      <div className="top-actions"><span className="local-badge"><span/> Render trên trình duyệt</span><button className="icon-button" onClick={() => setDark(!dark)} aria-label={dark ? 'Chuyển giao diện sáng' : 'Chuyển giao diện tối'}>{dark ? <Sun size={19}/> : <Moon size={19}/>}</button></div>
    </header>
    <main>
      <div className="intro">
        <div><h1>Tạo video mới<br/><span>không kèm metadata gốc.</span></h1><p>Web render lại hình ảnh và âm thanh thành file MP4 hoặc WebM. Các thẻ mô tả, tên phần mềm tạo video và thông tin tác giả trong file gốc không được chép sang file mới.</p></div>
        <div className="intro-note"><ShieldCheck size={22}/><p>Video được render trên trình duyệt và không cần tải lên server.</p></div>
      </div>
      <div className="workspace">
        <section className="queue-section" aria-labelledby="queue-title">
          <div className="section-heading"><div className="heading-group"><h2 id="queue-title">Danh sách video</h2><span className="count">{jobs.length}</span></div><div className="queue-actions">{jobs.length > 0 && <button className="text-button" disabled={locked} onClick={() => void clearAll()}>Xóa tất cả</button>}<button className="button small" disabled={locked} onClick={() => input.current?.click()}><Plus size={16}/>Thêm video</button></div></div>
          <input ref={input} className="visually-hidden" type="file" multiple accept="video/*,.mkv,.avi,.m4v" aria-label="Chọn video" onChange={event => { void addFiles(Array.from(event.target.files || [])); event.target.value = ''; }}/>
          {jobs.length === 0 ? <button disabled={locked} className={'dropzone ' + (dragging ? 'dragging' : '')} onClick={() => input.current?.click()}>
            <span className="drop-icon"><Upload size={29} strokeWidth={1.4}/></span><strong>Kéo video vào đây</strong><span>Bạn có thể chọn một hoặc nhiều video.</span><span className="button choose">Chọn video <ArrowRight size={16}/></span><small>Trình duyệt cần đọc được định dạng video bạn chọn.</small>
          </button> : <div className={'table-wrap ' + (dragging ? 'dragging' : '')}><table><thead><tr><th>Video gốc</th><th>Tên video mới <span>.{format?.extension || 'mp4'}</span></th><th>Trạng thái</th><th><span className="visually-hidden">Xóa</span></th></tr></thead><tbody>{jobs.map(job => <tr key={job.id}>
            <td><div className="file-cell"><span className="file-icon"><FileVideo2 size={21} strokeWidth={1.4}/></span><div><strong title={job.file.name}>{job.file.name}</strong><span>{job.info ? job.info.width + ' × ' + job.info.height + ' · ' + time(job.info.duration) + ' · ' : ''}{size(job.file.size)}</span></div></div></td>
            <td><label className="name-field"><span className="visually-hidden">Tên video mới cho {job.file.name}</span><input value={job.outputName} placeholder={defaultName(job.file.name)} disabled={locked || job.status === 'completed'} onChange={event => patch(job.id, { outputName: event.target.value })}/></label></td>
            <td><div className={'status ' + job.status}>{job.status === 'completed' ? <CheckCircle2 size={14}/> : ['recording','probing','finalizing'].includes(job.status) ? <LoaderCircle size={14} className="spin"/> : <span className="status-dot"/>}{labels[job.status]}{['recording','finalizing'].includes(job.status) && <span>{Math.floor(job.progress)}%</span>}</div>{job.error && <details className="row-error"><summary>Chi tiết</summary><p>{job.error}</p></details>}</td>
            <td><button className="icon-button remove" aria-label={'Xóa ' + job.file.name} disabled={locked} onClick={() => void removeJob(job.id)}><X size={16}/></button></td>
          </tr>)}</tbody></table></div>}
          {jobs.length > 0 && <p className="queue-footnote">Nếu bạn để trống tên, ứng dụng sẽ dùng tên gốc kèm “-clean”. Ứng dụng tự thêm đuôi file.</p>}
          <section className="record-stage" aria-label="Hình ảnh đang ghi"><div className="stage-header"><span className={busy === 'record' ? 'live-dot recording' : 'live-dot'}/><span>{busy === 'record' ? 'Video đang được render' : 'Video nguồn'}</span>{active && <span className="active-file">{active}</span>}</div>
            <div className="stage-body"><div ref={stage} className="video-mount"/>{busy !== 'record' && <div className="stage-placeholder"><Film size={25} strokeWidth={1.2}/><span>Bạn sẽ thấy video tại đây trong lúc render.</span></div>}</div></section>
        </section>
        <aside className="settings-section" aria-labelledby="settings-title">
          <h2 id="settings-title">Thiết lập video mới</h2>
          <div className="format-box"><div><span className="field-caption">Định dạng video mới</span><strong>{format?.extension.toUpperCase() || 'Đang kiểm tra…'}</strong></div><span className="format-check"><Check size={17}/></span></div>
          <p className="format-detail">{format?.label || 'Đang kiểm tra bộ mã hóa của trình duyệt'}</p>
          <label className="field-label" htmlFor="fps">Tốc độ khung hình</label><div className="select-wrap"><select id="fps" disabled={locked} value={settings.fps} onChange={event => setSettings({ ...settings, fps: Number(event.target.value) as 30 | 60 })}><option value="30">30 FPS</option><option value="60">60 FPS</option></select><ChevronDown size={16}/></div>
          <label className="field-label" htmlFor="bitrate">Chất lượng video (bitrate)</label><div className="select-wrap"><select id="bitrate" disabled={locked} value={settings.bitrate} onChange={event => setSettings({ ...settings, bitrate: Number(event.target.value) })}><option value="4">4 Mbps</option><option value="8">8 Mbps · Mặc định</option><option value="12">12 Mbps</option><option value="20">20 Mbps</option></select><ChevronDown size={16}/></div>
          <div className="settings-facts"><div><span>Kích thước</span><strong>Như video gốc</strong></div><div><span>Âm thanh</span><strong>192 kbps</strong></div><div><span>Cách xử lý</span><strong>Lần lượt từng video</strong></div></div>
          <p className="record-note">Video dài 10 phút cần khoảng 10 phút để render. Bạn cần giữ tab này hiển thị trong lúc chạy.</p>
          <button className="button primary start-button" disabled={locked || !jobs.some(job => ['waiting','failed','cancelled'].includes(job.status))} onClick={() => void runBatch()}><Play size={17} fill="currentColor"/>Tạo video mới</button>
          {jobs.some(job => job.status === 'failed') && <button className="text-button retry-button" disabled={locked} onClick={() => void runBatch(true)}><RefreshCw size={14}/>Thử lại video lỗi</button>}
          {busy && <button className="button cancel-button" onClick={() => controller.current?.abort('Bạn đã hủy xử lý. Các video đã xong vẫn được giữ.')}><CircleStop size={17}/>Hủy tác vụ</button>}
          <div className="progress-header"><span>{busy === 'zip' ? 'Đóng gói ZIP' : 'Tiến trình tổng'}</span><strong>{Math.floor(overall)}%</strong></div><progress value={overall} max="100" aria-label="Tiến trình tổng"/>
        </aside>
      </div>
      <div className="message-bar" role="status" aria-live="polite"><span className={busy || importing ? 'status-dot pulse' : 'status-dot'}/>{message}</div>
      {error && <div className="error-banner" role="alert"><span>{error}</span><button className="icon-button" aria-label="Đóng thông báo" onClick={() => setError('')}><X size={17}/></button></div>}
      <section className="results-section" aria-labelledby="results-title"><div className="section-heading"><div className="heading-group"><h2 id="results-title">Video đã tạo</h2><span className="count">{completed.length}</span></div><span className="results-total">{completed.length ? size(completed.reduce((sum, job) => sum + job.result!.size, 0)) + ' tổng cộng' : ''}</span></div>
        {completed.length ? <div className="result-list">{completed.map(job => <div className="result-row" key={job.id}><span className="result-icon"><CheckCircle2 size={20}/></span><div className="result-name"><strong>{job.result!.name}</strong><span>{size(job.result!.size)} · {time(job.result!.duration)}</span></div><span className="result-done">Hoàn thành</span><button className="button small" disabled={!!busy} aria-label={'Xem thử ' + job.result!.name} onClick={() => void showPreview(job.result!)}><Play size={14}/>Xem thử</button><button className="icon-button" disabled={!!busy} aria-label={'Tải ' + job.result!.name} onClick={() => void downloadResult(job.result!)}><ArrowDownToLine size={18}/></button></div>)}</div> : <div className="results-empty"><FolderArchive size={24} strokeWidth={1.3}/><span>Bạn chưa tạo video nào.</span></div>}
        <div className="zip-bar"><div><p className="zip-title">File ZIP chứa các video đã tạo xong.</p><span>{zipResult ? 'ZIP vừa tạo · ' + size(zipResult.size) : 'File ZIP giữ nguyên tên bạn đã đặt cho từng video.'}</span></div><button className="button zip-button" disabled={locked || !completed.length} onClick={() => void downloadZip()}><FolderArchive size={18}/>Tải tất cả (.zip)<ArrowDownToLine size={16}/></button></div>
      </section>
      <footer><span>FRAME / RECORDER</span><span>Chrome và Edge trên máy tính</span></footer>
    </main>
    {dragging && !locked && <div className="drag-overlay"><Upload size={38}/><strong>Thả video để thêm vào danh sách</strong></div>}
    <dialog ref={modal} onCancel={() => setPreview(null)} onClose={() => setPreview(null)}><div className="modal-heading"><strong>{preview?.result.name}</strong><button className="icon-button" aria-label="Đóng xem thử" onClick={() => { modal.current?.close(); setPreview(null); }}><X/></button></div>{preview && <video src={preview.url} controls playsInline className="preview-video"/>}</dialog>
  </div>;
}

