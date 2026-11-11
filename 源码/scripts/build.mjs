// 构建单文件播放器 ../光络云-Logo生长动画.html（CSS、JS 与数据全部内联，可离线打开或嵌入网页）
// 用法：npm run build
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';
import { logoSVG } from '../src/render.js';

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = path.resolve(src, '..');
export const HTML = path.join(pkg, '光络云-Logo生长动画.html');

export const PREBUILT = [
  { file: '成片/光络云-Logo生长动画-4K-30fps.mp4', name: '光络云-Logo生长动画-4K-30fps.mp4', label: '4K（3840 × 2160）· 30fps', w: 3840, h: 2160, fps: 30 },
  { file: '成片/光络云-Logo生长动画-1080p-60fps.mp4', name: '光络云-Logo生长动画-1080p-60fps.mp4', label: '1080p（1920 × 1080）· 60fps', w: 1920, h: 1080, fps: 60 },
];

export async function build() {
  const js = await esbuild.build({
    entryPoints: [path.join(src, 'src/anim/player.js')], bundle: true, format: 'iife', minify: true, target: ['es2020'], write: false, charset: 'utf8', legalComments: 'none',
  });
  const css = await esbuild.transform(fs.readFileSync(path.join(src, 'src/anim/player.css'), 'utf8'), { loader: 'css', minify: true });
  const fav = `data:image/svg+xml,${encodeURIComponent(logoSVG(0.25).replace(/ id="[^"]*"/g, ''))}`;
  const data = { prebuilt: PREBUILT.map(({ file, name, label }) => ({ file, name, label })) };
  const html = fs.readFileSync(path.join(src, 'src/anim/index.html'), 'utf8')
    .replace('__FAVICON__', () => fav)
    .replace('__CSS__', () => css.code.trim())
    .replace('__DATA__', () => JSON.stringify(data).replace(/</g, '\\u003c'))
    .replace('__JS__', () => js.outputFiles[0].text.trim().replace(/<\/script/gi, '<\\/script'));
  fs.writeFileSync(HTML, html);
  console.log(`已生成 ${path.basename(HTML)}（${(Buffer.byteLength(html) / 1024).toFixed(0)} KB）`);
  return HTML;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await build();
