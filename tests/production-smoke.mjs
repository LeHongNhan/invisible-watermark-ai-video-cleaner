import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const base = process.env.PREVIEW_URL || 'http://127.0.0.1:4173';
const reports = [];
mkdirSync('test-results/production', { recursive: true });
for (const channel of ['chrome','msedge']) {
  for (const webm of [false,true]) {
    const browser = await chromium.launch({ channel, headless:true, args:['--autoplay-policy=no-user-gesture-required'] });
    const page = await browser.newPage({ viewport:{width:1440,height:1100} });
    const errors=[], uploads=[], responseErrors=[];
    page.on('pageerror', e=>errors.push(e.message));
    page.on('request', r=>{if(['POST','PUT','PATCH'].includes(r.method()))uploads.push(r.url());});
    page.on('response', r=>{if(r.status()>=400)responseErrors.push(r.url()+' '+r.status());});
    await page.addInitScript(({ webm })=>{
      Object.defineProperty(window,'showSaveFilePicker',{configurable:true,value:undefined});
      if(webm){const original=MediaRecorder.isTypeSupported.bind(MediaRecorder);MediaRecorder.isTypeSupported=type=>!type.includes('mp4')&&original(type);}
    },{webm});
    await page.goto(base);
    await page.getByRole('status').filter({hasText:'Trình duyệt đã sẵn sàng tạo video mới.'}).waitFor();
    await page.locator('input[type=file]').setInputFiles(resolve('tests/fixtures/sound.mp4'));
    await page.getByRole('status').filter({hasText:'Bạn đã thêm'}).waitFor();
    await page.getByRole('button',{name:'Tạo video mới',exact:true}).click();
    await page.getByRole('status').filter({hasText:'Lượt xử lý đã kết thúc'}).waitFor({timeout:30000});
    if(await page.locator('.result-row').count()!==1)throw new Error('Recording failed: '+await page.locator('.row-error').allInnerTexts());
    const name=await page.locator('.result-name strong').innerText();
    const zipPromise=page.waitForEvent('download');
    await page.getByRole('button',{name:'Tải tất cả (.zip)'}).click();
    const download=await zipPromise;await download.saveAs(resolve('test-results/production',channel+(webm?'-webm':'-mp4')+'.zip'));
    reports.push({channel,version:browser.version(),format:webm?'webm':'mp4',name,errors,uploads,responseErrors});
    if(errors.length||uploads.length||responseErrors.length)throw new Error(JSON.stringify(reports.at(-1)));
    await page.screenshot({path:'test-results/production/'+channel+(webm?'-webm':'-mp4')+'.png',fullPage:true});
    await browser.close();
  }
}
writeFileSync('test-results/production/report.json',JSON.stringify(reports,null,2));
console.log(JSON.stringify(reports,null,2));

