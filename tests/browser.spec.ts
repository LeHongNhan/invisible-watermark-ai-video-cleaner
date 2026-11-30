import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const fixture = (name: string) => resolve('tests/fixtures', name);
const ffmpeg = process.env.FFMPEG || 'ffmpeg';
const ffprobe = process.env.FFPROBE || ffmpeg.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1');
async function open(page: Page, webm = false) {
  await page.addInitScript(({ forceWebm }) => {
    Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: undefined });
    if (forceWebm) {
      const supported = MediaRecorder.isTypeSupported.bind(MediaRecorder);
      MediaRecorder.isTypeSupported = mime => !mime.includes('mp4') && supported(mime);
    }
  }, { forceWebm: webm });
  await page.goto('/');
  await expect(page.getByRole('status')).toHaveText('Trình duyệt đã sẵn sàng tạo video mới.');
}
async function add(page: Page, names: string[]) {
  await page.getByLabel('Chọn video', { exact: true }).setInputFiles(names.map(fixture));
  await expect(page.getByRole('status')).toContainText('Bạn đã thêm', { timeout: 30000 });
}
async function end(page: Page) {
  await expect(page.getByRole('status')).toContainText('Lượt xử lý đã kết thúc', { timeout: 60000 });
}
function info(path: string) {
  return JSON.parse(execFileSync(ffprobe, ['-v','error','-show_streams','-show_format','-of','json',path], { encoding: 'utf8' }));
}
function syncOffset(path: string) {
  const frames: { best_effort_timestamp_time: string }[] = JSON.parse(execFileSync(ffprobe, ['-v','error','-select_streams','v:0','-show_frames','-show_entries','frame=best_effort_timestamp_time','-of','json',path], { encoding:'utf8' })).frames;
  const pixels = execFileSync(ffmpeg, ['-v','error','-i',path,'-an','-vf','scale=1:1','-pix_fmt','gray','-fps_mode','passthrough','-enc_time_base','1:1000000','-f','rawvideo','-']);
  const firstFlash = [...pixels].findIndex(n => n > 180);
  if (firstFlash < 0) throw new Error('No visible flash in recorded output');
  const pcm = execFileSync(ffmpeg, ['-v','error','-i',path,'-vn','-ac','1','-ar','8000','-f','f32le','-']);
  let firstSound = -1;
  for (let i=0;i<pcm.length;i+=4) if (Math.abs(pcm.readFloatLE(i))>.08) { firstSound=i/4/8000; break; }
  if (firstSound < 0) throw new Error('Recorded audio is silent');
  return Math.abs(Number(frames[firstFlash].best_effort_timestamp_time) - firstSound);
}
test('ghi hàng loạt, file lỗi, tên riêng, audio thật và ZIP', async ({ page }, testInfo) => {
  const requests: string[] = [], errors: string[] = [];
  page.on('request', request => { if (['POST','PUT','PATCH'].includes(request.method())) requests.push(request.url()); });
  page.on('pageerror', error => errors.push(error.message));
  await open(page);
  await add(page, ['sound.mp4','broken.mp4','silent.mp4','portrait.mp4']);
  await page.getByLabel('Tên video mới cho sound.mp4').fill('Âm thanh mới');
  await page.getByLabel('Tên video mới cho silent.mp4').fill('');
  await page.getByRole('button',{name:'Tạo video mới',exact:true}).click();
  await end(page);
  await expect(page.getByRole('status')).toContainText('3 video hoàn thành và 1 video bị lỗi');
  const results = page.locator('.result-row');
  await expect(results).toHaveCount(3);
  const first = results.first();
  const name = await first.locator('.result-name strong').innerText();
  expect(name).toMatch(/^Âm thanh mới\.(mp4|webm)$/);
  const downloadPromise = page.waitForEvent('download');
  await first.getByRole('button',{name: 'Tải ' + name,exact:true}).click();
  const download = await downloadPromise;
  const output = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(output);
  const meta = info(output);
  expect(meta.streams.filter((s: {codec_type:string})=>s.codec_type==='audio')).toHaveLength(1);
  expect(Math.abs(Number(meta.format.duration)-3)).toBeLessThan(1);
  expect(syncOffset(output)).toBeLessThan(.15);
  execFileSync(ffmpeg,['-v','error','-xerror','-i',output,'-fps_mode','passthrough','-enc_time_base','1:1000000','-f','null','-']);
  const secondName = await results.nth(1).locator('.result-name strong').innerText();
  expect(secondName).toMatch(/^silent-clean\.(mp4|webm)$/);
  const silentPromise = page.waitForEvent('download');
  await results.nth(1).getByRole('button',{name:'Tải '+secondName,exact:true}).click();
  const silent = await silentPromise;
  const silentPath = testInfo.outputPath(silent.suggestedFilename()); await silent.saveAs(silentPath);
  expect(info(silentPath).streams.filter((s:{codec_type:string})=>s.codec_type==='audio')).toHaveLength(0);
  const zipPromise = page.waitForEvent('download');
  await page.getByRole('button',{name:'Tải tất cả (.zip)'}).click();
  const zip = await zipPromise; const zipPath = testInfo.outputPath('converted-videos.zip'); await zip.saveAs(zipPath);
  const { ZipReader, Uint8ArrayReader, Uint8ArrayWriter } = await import('@zip.js/zip.js');
  const reader = new ZipReader(new Uint8ArrayReader(new Uint8Array(readFileSync(zipPath))));
  const entries = await reader.getEntries();
  expect(entries.map(e=>e.filename)).toEqual([name,secondName,expect.stringMatching(/^portrait-clean\./)]);
  if (entries[0].directory) throw new Error('Expected a video entry');
  const bytes = await entries[0].getData(new Uint8ArrayWriter());
  expect(Buffer.from(bytes!)).toEqual(readFileSync(output));
  await reader.close();
  await first.getByRole('button',{name:'Xem thử '+name}).click();
  await expect(page.locator('dialog')).toBeVisible();
  await page.getByRole('button',{name:'Đóng xem thử'}).click();
  await page.screenshot({ path: testInfo.outputPath('results-dark.png'), fullPage:true });
  await page.getByRole('button',{name:'Chuyển giao diện sáng'}).click();
  await page.screenshot({ path: testInfo.outputPath('results-light.png'), fullPage:true });
  expect(requests).toEqual([]); expect(errors).toEqual([]);
});
test('WebM dự phòng là bản ghi thật có thể đọc và tua', async ({page}, testInfo) => {
  await open(page,true);
  await expect(page.locator('.format-box strong')).toHaveText('WEBM');
  await add(page,['sound.mp4']);
  await page.getByRole('button',{name:'Tạo video mới',exact:true}).click(); await end(page);
  await expect(page.locator('.result-row')).toHaveCount(1);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button',{name:'Tải sound-clean.webm',exact:true}).click();
  const download = await downloadPromise; const output = testInfo.outputPath('sound-clean.webm'); await download.saveAs(output);
  expect(info(output).streams.some((s:{codec_type:string})=>s.codec_type==='audio')).toBe(true);
  expect(syncOffset(output)).toBeLessThan(.15);
});
test('tên trùng, hủy, dọn file tạm và chạy tiếp', async ({page}) => {
  await open(page); await add(page,['long.mp4','silent.mp4']);
  const editor = page.getByLabel('Tên video mới cho silent.mp4');
  await editor.fill('long-clean');
  await page.getByRole('button',{name:'Tạo video mới',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('Trùng tên');
  await editor.fill('Tên riêng');
  await page.getByRole('button',{name:'Tạo video mới',exact:true}).click();
  await expect(page.locator('.status.recording')).toBeVisible();
  await page.waitForTimeout(1300);
  await page.getByRole('button',{name:'Hủy tác vụ',exact:true}).click();
  await expect(page.getByRole('button',{name:'Tạo video mới',exact:true})).toBeEnabled({timeout:10000});
  await expect(page.locator('.status.cancelled')).toHaveCount(1);
  await expect(page.locator('.status.waiting')).toHaveCount(1);
  const keys = await page.evaluate(async () => { const root=await navigator.storage.getDirectory(); const dir=await root.getDirectoryHandle('local-video-recorder-v1'); const values=[]; for await (const [key] of (dir as any).entries()) values.push(key); return values; });
  expect(keys).toEqual([]);
  await page.getByRole('button',{name:'Xóa long.mp4',exact:true}).click();
  await page.getByRole('button',{name:'Tạo video mới',exact:true}).click(); await end(page);
  await expect(page.locator('.result-row')).toHaveCount(1);
});



test('tab bị ẩn dừng file hiện tại và giữ video đang chờ', async ({ page, context }) => {
  await open(page); await add(page,['long.mp4','silent.mp4']);
  await page.getByRole('button',{name:'Tạo video mới',exact:true}).click();
  await expect(page.locator('.status.recording')).toBeVisible();
  await page.waitForTimeout(1100);
  const other = await context.newPage(); await other.goto('about:blank'); await other.bringToFront();
  if (!(await page.evaluate(()=>document.hidden))) {
    await page.evaluate(()=>{ Object.defineProperty(document,'hidden',{configurable:true,value:true}); document.dispatchEvent(new Event('visibilitychange')); });
  }
  await expect(page.locator('.status.cancelled')).toHaveCount(1,{timeout:10000});
  await other.close(); await page.bringToFront();
  await expect(page.getByRole('status')).toContainText('Tab đã bị ẩn');
  await expect(page.locator('.status.waiting')).toHaveCount(1);
});
test('hết dung lượng giữ kết quả trước đó và dọn bản ghi dở', async ({ page }) => {
  await open(page); await add(page,['silent.mp4']);
  await page.getByRole('button',{name:'Tạo video mới',exact:true}).click(); await end(page);
  await add(page,['long.mp4']);
  await page.evaluate(()=>{
    FileSystemWritableFileStream.prototype.write = async function() { throw new DOMException('No space','QuotaExceededError'); };
  });
  await page.getByRole('button',{name:'Tạo video mới',exact:true}).click(); await end(page);
  await expect(page.locator('.result-row')).toHaveCount(1);
  await page.getByText('Chi tiết',{exact:true}).click();
  await expect(page.locator('.row-error')).toContainText('hết chỗ');
  const keys = await page.evaluate(async()=>{const d=await (await navigator.storage.getDirectory()).getDirectoryHandle('local-video-recorder-v1');const keys=[];for await(const [key]of(d as any).entries())keys.push(key);return keys;});
  expect(keys).toHaveLength(1); expect(keys[0]).not.toMatch(/recording$/);
});
test('bộ mã hóa không khởi tạo được có thể thử lại', async ({ page }) => {
  await open(page); await add(page,['silent.mp4']);
  await page.evaluate(()=>{
    (window as any).__nativeRecorder=window.MediaRecorder;
    window.MediaRecorder = new Proxy(window.MediaRecorder,{construct(){throw new Error('Encoder unavailable');}});
  });
  await page.getByRole('button',{name:'Tạo video mới',exact:true}).click(); await end(page);
  await expect(page.locator('.status.failed')).toHaveCount(1);
  await page.evaluate(()=>{window.MediaRecorder=(window as any).__nativeRecorder;});
  await page.getByRole('button',{name:'Thử lại video lỗi'}).click(); await end(page);
  await expect(page.locator('.result-row')).toHaveCount(1);
});
test('file trùng, khóa tab thứ hai và dọn dữ liệu khi mở lại', async ({page,context},testInfo)=>{
  await open(page); await add(page,['silent.mp4']); await add(page,['silent.mp4']);
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.getByRole('status')).toContainText('bỏ qua 1 file trùng');
  const second=await context.newPage();await second.goto('/');
  await expect(second.getByRole('alert')).toContainText('tab khác');
  await second.close();await page.bringToFront();
  await page.getByRole('button',{name:'Tạo video mới',exact:true}).click();await end(page);
  page.on('dialog',dialog=>void dialog.accept()); await page.reload();
  await expect(page.getByRole('status')).toHaveText('Trình duyệt đã sẵn sàng tạo video mới.');
  const keys=await page.evaluate(async()=>{const d=await(await navigator.storage.getDirectory()).getDirectoryHandle('local-video-recorder-v1');const keys=[];for await(const[k]of(d as any).entries())keys.push(k);return keys;});
  expect(keys).toEqual([]);
  await page.screenshot({path:testInfo.outputPath('empty-desktop.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:testInfo.outputPath('empty-mobile.png'),fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});
test('ghi dài hơn theo luồng, giữ giao diện phản hồi', async({page},testInfo)=>{
  await open(page);await add(page,['long.mp4']);
  await page.evaluate(()=>{(window as any).__ticks=0;setInterval(()=>{(window as any).__ticks++},100);});
  await page.getByRole('button',{name:'Tạo video mới',exact:true}).click();
  const session=await page.context().newCDPSession(page);await session.send('Performance.enable');
  const samples:number[]=[];
  for(let i=0;i<4;i++){await page.waitForTimeout(4000);const metrics=await session.send('Performance.getMetrics');samples.push(metrics.metrics.find(m=>m.name==='JSHeapUsedSize')!.value);}
  await end(page);await expect(page.locator('.result-row')).toHaveCount(1);
  expect(await page.evaluate(()=>(window as any).__ticks)).toBeGreaterThan(150);
  expect(Math.max(...samples)-Math.min(...samples)).toBeLessThan(64*1024*1024);
  await testInfo.attach('heap-samples.json',{body:JSON.stringify(samples),contentType:'application/json'});
});


test('hủy ZIP đang chạy giữ lại các kết quả video', async ({page})=>{
  await open(page);await add(page,['silent.mp4']);
  await page.getByRole('button',{name:'Tạo video mới',exact:true}).click();await end(page);
  const result = await page.evaluate(async()=>{
    const root=await navigator.storage.getDirectory(), directory=await root.getDirectoryHandle('local-video-recorder-v1');
    const before:string[]=[];for await(const [key]of(directory as any).entries())before.push(key);
    const file=await(await directory.getFileHandle(before[0])).getFile();
    const modulePath='/src/lib/zip.ts';const {createZip}=await import(/* @vite-ignore */ modulePath);
    const signal=new AbortController();
    let cancelled=false;
    try{await createZip(Array.from({length:100},(_,i)=>({storageName:before[0],name:'video-'+i+'.mp4',size:file.size,duration:2,mimeType:'video/mp4'})),signal.signal,(n:number)=>{if(n>0)signal.abort();});}
    catch(error){cancelled=error instanceof Error&&error.name==='AbortError';}
    const after:string[]=[];for await(const[key]of(directory as any).entries())after.push(key);
    return {before,after,cancelled};
  });
  expect(result.cancelled).toBe(true);expect(result.after).toEqual(result.before);
  await expect(page.locator('.result-row')).toHaveCount(1);
});
test('lưu qua handle và ghi liên tiếp hai video có âm thanh',async({page})=>{
  await open(page);
  await page.evaluate(()=>{
    Object.defineProperty(window,'showSaveFilePicker',{configurable:true,value:async(options:{suggestedName:string})=>{
      const directory=await(await navigator.storage.getDirectory()).getDirectoryHandle('save-test',{create:true});
      return directory.getFileHandle(options.suggestedName,{create:true});
    }});
  });
  await add(page,['sound.mp4']);
  await page.getByRole('button',{name:'Tạo video mới',exact:true}).click();await end(page);
  await page.getByRole('button',{name:/^Tải sound-clean\./}).click();
  await expect(page.getByRole('status')).toContainText('đã lưu sound-clean.');
  const saved=await page.evaluate(async()=>{const d=await(await navigator.storage.getDirectory()).getDirectoryHandle('save-test');const sizes=[];for await(const[,handle]of(d as any).entries())sizes.push((await handle.getFile()).size);return sizes;});
  expect(saved[0]).toBeGreaterThan(0);
  const source=readFileSync(fixture('sound.mp4'));
  await page.getByLabel('Chọn video',{exact:true}).setInputFiles({name:'another-sound.mp4',mimeType:'video/mp4',buffer:source});
  await expect(page.getByRole('status')).toContainText('Bạn đã thêm');
  await page.getByRole('button',{name:'Tạo video mới',exact:true}).click();await end(page);
  await expect(page.locator('.result-row')).toHaveCount(2);
});

test('không xuất âm thanh im lặng khi trình duyệt bỏ qua giải mã audio',async({page})=>{
  await open(page);await add(page,['sound.mp4','silent.mp4']);
  await page.evaluate(()=>Object.defineProperty(HTMLVideoElement.prototype,'webkitAudioDecodedByteCount',{configurable:true,get:()=>0}));
  await page.getByRole('button',{name:'Tạo video mới',exact:true}).click();await end(page);
  await expect(page.locator('.status.failed')).toHaveCount(1);
  await expect(page.locator('.result-row')).toHaveCount(1);
  await page.getByText('Chi tiết',{exact:true}).click();
  await expect(page.locator('.row-error')).toContainText('không đọc được âm thanh');
});
