// 播放器：播放 / 暂停、拖动进度、循环、全屏、导出 MP4、嵌入代码。

import { mountScene, DURATION } from './scene.js';
import { exportMP4, exportSupported } from './export.js';

const DATA = JSON.parse(document.getElementById('anim-data').textContent);
const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const flag = (k, d) => (params.has(k) ? !['0', 'false', 'no'].includes(params.get(k)) : d);

const stage = $('#stage');
const update = mountScene($('#scene'));
const state = { t: 0, playing: false, loop: flag('loop', false), last: 0, scrubbing: false, wasPlaying: false };
const showControls = flag('controls', true);
if (!showControls) { document.body.classList.add('bare'); $('#bar').hidden = true; }

const fmtTime = (t) => {
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
};

function draw() {
  update(state.t);
  $('#time').textContent = `${fmtTime(state.t)} / ${fmtTime(DURATION)}`;
  if (!state.scrubbing) $('#seek').value = String(Math.round((state.t / DURATION) * 1000));
}

function tick(now) {
  if (!state.playing) return;
  const dt = Math.min(0.1, (now - state.last) / 1000);
  state.last = now;
  state.t += dt;
  if (state.t >= DURATION) {
    if (state.loop) state.t %= DURATION;
    else { state.t = DURATION; pause(); }
  }
  draw();
  if (state.playing) requestAnimationFrame(tick);
}

function play() {
  if (state.t >= DURATION - 1e-6) state.t = 0;
  state.playing = true;
  state.last = performance.now();
  syncButtons();
  requestAnimationFrame(tick);
  armIdle();
}
function pause() {
  state.playing = false;
  syncButtons();
  stage.classList.remove('idle');
}
const toggle = () => (state.playing ? pause() : play());

function seek(t) {
  state.t = Math.max(0, Math.min(DURATION, t));
  draw();
}

function syncButtons() {
  const ended = !state.playing && state.t >= DURATION - 1e-6;
  $('#play-icon').setAttribute('d', state.playing ? 'M7 5h3.6v14H7zM13.4 5H17v14h-3.6z' : 'M8 5.5v13l11-6.5z');
  $('#play').setAttribute('aria-label', state.playing ? '暂停' : ended ? '重播' : '播放');
  $('#loop').setAttribute('aria-pressed', String(state.loop));
  $('#bigplay').hidden = state.playing || !showControls || (state.t > 0 && !ended);
}

// 播放中鼠标静止 2 秒后隐藏控制条
let idleTimer = null;
function armIdle() {
  stage.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { if (state.playing) stage.classList.add('idle'); }, 2000);
}

$('#play').addEventListener('click', toggle);
$('#bigplay').addEventListener('click', play);
$('#restart').addEventListener('click', () => { seek(0); play(); });
$('#loop').addEventListener('click', () => { state.loop = !state.loop; syncButtons(); toast(state.loop ? '已开启循环播放' : '已关闭循环播放'); });
$('#full').addEventListener('click', fullscreen);
const seekEl = $('#seek');
seekEl.addEventListener('pointerdown', () => { state.scrubbing = true; state.wasPlaying = state.playing; pause(); });
seekEl.addEventListener('input', () => seek((seekEl.value / 1000) * DURATION));
const endScrub = () => { if (!state.scrubbing) return; state.scrubbing = false; if (state.wasPlaying) play(); };
seekEl.addEventListener('pointerup', endScrub);
seekEl.addEventListener('change', endScrub);
stage.addEventListener('pointermove', () => { if (state.playing) armIdle(); });
$('#scene').addEventListener('click', () => { if (showControls) toggle(); });

function fullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else (stage.requestFullscreen || stage.webkitRequestFullscreen || (() => {})).call(stage);
}

document.addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea, button') && e.key !== ' ') return;
  if ($('#dlg-back').classList.contains('open')) { if (e.key === 'Escape') closeDialog(); return; }
  const step = e.shiftKey ? 1 : 0.1;
  if (e.key === ' ' || e.key === 'k') { e.preventDefault(); toggle(); }
  else if (e.key === 'ArrowRight') { pause(); seek(state.t + step); }
  else if (e.key === 'ArrowLeft') { pause(); seek(state.t - step); }
  else if (e.key === 'Home') { pause(); seek(0); }
  else if (e.key === 'End') { pause(); seek(DURATION); syncButtons(); }
  else if (e.key === 'l' || e.key === 'L') $('#loop').click();
  else if (e.key === 'f' || e.key === 'F') fullscreen();
});

// ---------------- 导出 ----------------

const opts = { res: 1080, fps: 30 };
let job = null;
let lastUrl = null;

function segmented(id, key) {
  for (const b of document.querySelectorAll(`#${id} button`)) {
    b.addEventListener('click', () => {
      if (job) return;
      opts[key] = Number(b.dataset.v);
      for (const o of document.querySelectorAll(`#${id} button`)) o.setAttribute('aria-pressed', String(o === b));
      estimate();
    });
  }
}
segmented('opt-res', 'res');
segmented('opt-fps', 'fps');

const fileName = () => `光络云-Logo生长动画-${opts.res === 2160 ? '4K' : '1080p'}-${opts.fps}fps.mp4`;

function estimate() {
  const frames = Math.round(DURATION * opts.fps);
  const per = opts.res === 2160 ? 0.09 : 0.05;
  $('#est').textContent = `共 ${frames} 帧，时长 ${DURATION} 秒，预计约 ${Math.max(5, Math.round(frames * per))} 秒完成（视电脑性能而定）。文件名：${fileName()}`;
}

function openDialog() {
  pause();
  $('#dlg-back').classList.add('open');
  estimate();
  if (!exportSupported()) {
    $('#est').textContent = '当前浏览器不支持 WebCodecs 视频编码，请改用新版 Chrome、Edge 或 Safari 16.4 以上；也可以下载下方的现成成片。';
    $('#go').disabled = true;
  }
  const base = location.href.split('#')[0].split('?')[0];
  $('#embed-code').value = `<iframe src="${base}?autoplay=1&loop=1&controls=0" style="width:100%;aspect-ratio:16/9;border:0" allow="fullscreen" title="光络云 Logo 生长动画"></iframe>`;
  checkPrebuilt();
}
function closeDialog() {
  if (job) return;
  $('#dlg-back').classList.remove('open');
}
$('#export').addEventListener('click', openDialog);
$('#dlg-close').addEventListener('click', closeDialog);
$('#dlg-back').addEventListener('click', (e) => { if (e.target === e.currentTarget) closeDialog(); });
$('#copy-embed').addEventListener('click', async () => {
  const v = $('#embed-code').value;
  try { await navigator.clipboard.writeText(v); toast('已复制嵌入代码'); } catch { $('#embed-code').select(); toast('请手动复制'); }
});

$('#go').addEventListener('click', async () => {
  if (job) return;
  const width = opts.res === 2160 ? 3840 : 1920, height = opts.res === 2160 ? 2160 : 1080;
  job = { aborted: false };
  $('#go').disabled = true;
  $('#cancel').hidden = false;
  $('#again').hidden = true;
  $('#prog').hidden = false;
  $('#prog-txt').hidden = false;
  $('#prog-bar').style.width = '0%';
  try {
    const blob = await exportMP4({
      width, height, fps: opts.fps, signal: job,
      onProgress: ({ frame, total, elapsed }) => {
        const k = frame / total;
        $('#prog-bar').style.width = `${(k * 100).toFixed(1)}%`;
        const eta = k > 0.02 ? Math.max(0, Math.round(elapsed / k - elapsed)) : null;
        $('#prog-txt').textContent = `正在渲染第 ${frame} / ${total} 帧${eta !== null ? `，剩余约 ${eta} 秒` : ''}`;
      },
    });
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    lastUrl = URL.createObjectURL(blob);
    const a = $('#again');
    a.href = lastUrl;
    a.download = fileName();
    a.hidden = false;
    a.click();
    $('#prog-txt').textContent = `已完成：${fileName()}（${(blob.size / 1048576).toFixed(1)} MB）`;
    toast('视频已导出');
  } catch (e) {
    $('#prog-txt').textContent = e.name === 'AbortError' ? '已取消导出' : `导出失败：${e.message || e}`;
  } finally {
    job = null;
    $('#go').disabled = !exportSupported();
    $('#cancel').hidden = true;
  }
});
$('#cancel').addEventListener('click', () => { if (job) job.aborted = true; });

// 与网页放在一起的现成成片（离线打开单个 HTML 时不显示）
async function checkPrebuilt() {
  const list = $('#pre-list');
  if (list.dataset.done) return;
  list.dataset.done = '1';
  if (!/^https?:/.test(location.protocol)) return;
  const found = [];
  for (const f of DATA.prebuilt) {
    try {
      const r = await fetch(f.file, { method: 'HEAD', cache: 'no-store' });
      if (r.ok) found.push({ ...f, size: Number(r.headers.get('content-length')) || 0 });
    } catch { /* 文件不存在 */ }
  }
  if (!found.length) return;
  for (const f of found) {
    const a = document.createElement('a');
    a.href = f.file;
    a.download = f.name;
    a.innerHTML = `<b></b><span></span>`;
    a.querySelector('b').textContent = f.label;
    a.querySelector('span').textContent = f.size ? `${(f.size / 1048576).toFixed(1)} MB` : '';
    list.append(a);
  }
  $('#pre').hidden = false;
}

let toastTimer = null;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

// 供离线渲染脚本（scripts/render-video.mjs）逐帧调用
window.__anim = { duration: DURATION, seek: (t) => { pause(); seek(t); } };

state.t = params.has('t') ? Math.min(DURATION, Number(params.get('t')) || 0) : 0;
draw();
syncButtons();
if (flag('autoplay', true)) play();
