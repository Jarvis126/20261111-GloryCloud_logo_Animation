// 渲染成片：在无头 Chrome 中逐帧截取播放器画面（4K），用 ffmpeg 编码为 H.264 MP4（BT.709 标准范围，无声），
// 输出到 ../成片/。用法：npm run video   （需要 Chrome 与 ffmpeg；可用 CHROME_PATH 指定 Chrome）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';
import { build, HTML, PREBUILT } from './build.mjs';

const FPS = 60;
const outDir = path.join(path.dirname(HTML), '成片');

function findChrome() {
  const cands = [
    process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome-stable', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean);
  const hit = cands.find((p) => fs.existsSync(p));
  if (!hit) throw new Error('未找到 Chrome，请设置 CHROME_PATH 环境变量');
  return hit;
}

await build();
fs.mkdirSync(outDir, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'glorycloud-frames-'));
const browser = await puppeteer.launch({ executablePath: findChrome(), args: ['--no-sandbox'] });
let total = 0;
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 2 });
  await page.goto(`${pathToFileURL(HTML).href}?autoplay=0&controls=0`, { waitUntil: 'load' });
  const duration = await page.evaluate(() => window.__anim.duration);
  total = Math.round(duration * FPS);
  for (let i = 0; i < total; i++) {
    await page.evaluate((t) => window.__anim.seek(t), i / FPS);
    await page.screenshot({ path: path.join(tmp, `f${String(i).padStart(5, '0')}.png`), clip: { x: 0, y: 0, width: 1920, height: 1080 } });
    if (i % 60 === 59) process.stdout.write(`\r渲染 ${i + 1} / ${total} 帧`);
  }
  process.stdout.write('\n');
  if (errors.length) throw new Error(errors.join('\n'));
} finally {
  await browser.close();
}

const color = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
for (const v of PREBUILT) {
  const vf = [`fps=${v.fps}`, v.w !== 3840 ? `scale=${v.w}:${v.h}:flags=lanczos` : null, 'scale=out_color_matrix=bt709:out_range=tv', 'format=yuv420p'].filter(Boolean).join(',');
  const out = path.join(outDir, v.name);
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(tmp, 'f%05d.png'),
    '-vf', vf, '-c:v', 'libx264', '-preset', 'slow', '-tune', 'animation', '-crf', '13', '-g', String(v.fps), '-profile:v', 'high',
    ...color, '-an', '-movflags', '+faststart', out,
  ], { stdio: 'inherit' });
  console.log(`成片/${v.name}  ${(fs.statSync(out).size / 1048576).toFixed(1)} MB`);
}
fs.rmSync(tmp, { recursive: true, force: true });
