import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
const directory = 'tests/fixtures';
mkdirSync(directory, { recursive: true });
const ffmpeg = process.env.FFMPEG || 'ffmpeg';
try { execFileSync(ffmpeg, ['-version'], { stdio: 'ignore' }); } catch { console.error('Install FFmpeg or set FFMPEG to its executable path.'); process.exit(1); }
function make(name, args) { execFileSync(ffmpeg, ['-hide_banner','-v','error','-y', ...args, join(directory,name)]); }
make('sound.mp4', ['-f','lavfi','-i', "color=c=black:s=320x180:r=30:d=3,drawbox=x=0:y=0:w=iw:h=ih:color=white:t=fill:enable='between(t,0.8,0.95)'", '-f','lavfi','-i', "aevalsrc=if(between(t\\,0.8\\,0.95)\\,0.5*sin(2*PI*1000*t)\\,0):s=48000:d=3", '-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac']);
make('silent.mp4', ['-f','lavfi','-i','testsrc2=size=320x180:rate=24:duration=2','-c:v','libx264','-pix_fmt','yuv420p']);
make('portrait.mp4', ['-f','lavfi','-i','testsrc2=size=180x320:rate=30:duration=2','-c:v','libx264','-pix_fmt','yuv420p']);
make('long.mp4', ['-f','lavfi','-i','testsrc2=size=640x360:rate=30:duration=20','-c:v','libx264','-pix_fmt','yuv420p']);
writeFileSync(join(directory,'broken.mp4'), 'not a video');
console.log('Created real media fixtures.');

