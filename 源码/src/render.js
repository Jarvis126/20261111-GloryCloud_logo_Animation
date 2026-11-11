// SVG 渲染：所有视图、图层、分步与展示板都由同一套函数生成；网页显示与导出使用同一个字符串。
// 只用 path / circle / line / rect / text / image / clipPath，导入 Figma、Illustrator 后均可直接编辑。

import { buildConstruction, STEPS, xv } from './construction.js';
import { makeFrame, pathD, fmt, el, esc } from './svg.js';
import { pt, polar, add, sub, unit, circleCircle, closestTo, line, arc, jointAngles, segEnd } from './geom.js';

export const COLORS = { primary: '#1CB1C8', secondary: '#34C724' };
export const FONT = "'PingFang SC','Hiragino Sans GB','Microsoft YaHei','Noto Sans CJK SC','Source Han Sans SC','WenQuanYi Micro Hei',sans-serif";

export const THEMES = {
  light: {
    bg: '#FFFFFF', grid4: '#EEF2F5', grid1: '#DCE2E7', key: '#AAB6BF', axis: '#7F8C96', ink: '#22303A', soft: '#5F6E78',
    circle: '#33424C', guide: '#8F9BA4', accent: '#E5484D', dim: '#E5484D', chip: '#FFFFFF', gray: '#A3AAB1',
    grayLight: '#E3E7EA', grayMid: '#C9CFD4', detailBg: '#FFFFFF', tangent: '#FFFFFF', badgeText: '#FFFFFF',
  },
  dark: {
    bg: '#0C161B', grid4: '#122029', grid1: '#1A2B35', key: '#3A5261', axis: '#4F6A7A', ink: '#DCE5EA', soft: '#8FA3AE',
    circle: '#B9C8D0', guide: '#5F7986', accent: '#FF6B70', dim: '#FF8A8E', chip: '#0C161B', gray: '#5D6E78',
    grayLight: '#1D2D36', grayMid: '#2B3D48', detailBg: '#0F1C22', tangent: '#0C161B', badgeText: '#0C161B',
  },
};

export const LAYERS = [
  { id: 'grid', name: '网格' },
  { id: 'base', name: '基础形（倒角前）' },
  { id: 'circles', name: '正圆' },
  { id: 'points', name: '圆心与切点' },
  { id: 'labels', name: '标注' },
  { id: 'dims', name: '尺寸链' },
  { id: 'detail', name: '细节放大' },
  { id: 'overlay', name: '原稿对照' },
];

const L = (on) => Object.fromEntries(LAYERS.map((l) => [l.id, on.includes(l.id)]));
export const VIEWS = [
  { id: 'grid', name: '网格法', theme: 'light', logo: 'gray', layers: L(['grid', 'dims']), file: '网格法构建图' },
  { id: 'circle', name: '正圆法', theme: 'light', logo: 'color', layers: L(['grid', 'circles', 'points', 'labels', 'dims', 'detail']), file: '正圆法构建图' },
  { id: 'dark', name: '暗色展示', theme: 'dark', logo: 'color', layers: L(['grid', 'circles']), file: '暗色展示' },
  { id: 'board', name: '展示板', board: true, file: '展示板' },
  { id: 'pure', name: '纯净 Logo', pure: true, file: '纯净Logo' },
];

let CONS = null;
export const cons = () => (CONS ||= buildConstruction());

export const S = 80; // 每 x 的画布单位
export const MAIN = { u0: -9, u1: 9, h0: -3, h1: 10 };
const DETAIL_W = 5.6;

// ---------------- 文字与基础元素 ----------------

const CJK = /[\u2E80-\u9FFF\uFF00-\uFFEF\u3000-\u303F]/;
export function textWidth(t, size) {
  let w = 0;
  for (const ch of String(t)) {
    if (CJK.test(ch)) w += 1;
    else if (ch === ' ') w += 0.3;
    else if ('.,:;·°|'.includes(ch)) w += 0.32;
    else if ('φ×−—'.includes(ch)) w += 0.62;
    else if (/[A-Z#]/.test(ch)) w += 0.66;
    else w += 0.56;
  }
  return w * size;
}

function text(x, y, s, o = {}) {
  const { size = 17, anchor = 'middle', fill = '#222', weight = 400, opacity } = o;
  return el('text', { x, y, 'font-size': size, 'font-family': FONT, 'text-anchor': anchor, fill, 'font-weight': weight, opacity }, esc(s));
}

/** 带底牌的标注：压在图形上方时也清晰可读。 */
function chip(x, y, s, th, o = {}) {
  const { size = 16, anchor = 'middle', fill = th.ink, weight = 600, pad = 4 } = o;
  const w = textWidth(s, size);
  const h = size * 1.32;
  const x0 = anchor === 'middle' ? x - w / 2 : anchor === 'start' ? x : x - w;
  return el('rect', { x: x0 - pad, y: y - h / 2, width: w + 2 * pad, height: h, rx: 3, fill: th.chip, 'fill-opacity': 0.9 })
    + text(x, y + size * 0.36, s, { size, anchor, fill, weight });
}

const ln = (a, b, stroke, w, extra = {}) => el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke, 'stroke-width': w, ...extra });
const ci = (c, r, extra) => el('circle', { cx: c[0], cy: c[1], r, ...extra });
const g = (id, body, extra = {}) => (body ? el('g', { id, ...extra }, body) : '');

function arcD(F, c, r, a0, a1) {
  const sweep = a1 - a0;
  const n = Math.max(1, Math.ceil(Math.abs(sweep) / 90));
  const p0 = F.P(polar(c, r, a0));
  let d = `M${fmt(p0[0])} ${fmt(p0[1])}`;
  for (let i = 1; i <= n; i++) {
    const q = F.P(polar(c, r, a0 + (sweep * i) / n));
    d += `A${fmt(F.L(r))} ${fmt(F.L(r))} 0 0 ${sweep < 0 ? 1 : 0} ${fmt(q[0])} ${fmt(q[1])}`;
  }
  return d;
}

function arrow(tip, deg, size, fill) {
  const a = (deg * Math.PI) / 180;
  const p1 = [tip[0] - size * Math.cos(a - 0.38), tip[1] - size * Math.sin(a - 0.38)];
  const p2 = [tip[0] - size * Math.cos(a + 0.38), tip[1] - size * Math.sin(a + 0.38)];
  return el('path', { d: `M${fmt(tip[0])} ${fmt(tip[1])}L${fmt(p1[0])} ${fmt(p1[1])}L${fmt(p2[0])} ${fmt(p2[1])}Z`, fill });
}

/** 两点间的小尺寸：双箭头 + 数值。 */
function measure(F, a, b, label, th, o = {}) {
  const { color = th.dim, size = 15, offset = 0.22, side = 1, w = 1.2 } = o;
  const A = F.P(a), B = F.P(b);
  const ang = (Math.atan2(B[1] - A[1], B[0] - A[0]) * 180) / Math.PI;
  let s = ln(A, B, color, w) + arrow(B, ang, 9, color) + arrow(A, ang + 180, 9, color);
  const m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
  const n = [-(B[1] - A[1]), B[0] - A[0]];
  const nl = Math.hypot(n[0], n[1]) || 1;
  const off = F.L(offset) * side;
  s += chip(m[0] + (n[0] / nl) * off, m[1] + (n[1] / nl) * off, label, th, { size, fill: color });
  return s;
}

// ---------------- 图层 ----------------

function logoPaths(F, model, mode, th) {
  return model.shapes.map((s) => {
    const fill = mode === 'gray' ? th.gray : mode === 'light' ? th.grayMid : COLORS[s.color];
    return el('path', { id: s.name.replace(/\s/g, ''), d: pathD(s.segs, F), fill });
  }).join('');
}

function gridLayer(F, th, area, o = {}) {
  const C = cons();
  const { keys = false, labels = true, accentAxes = false } = o;
  const { u0, u1, h0, h1 } = area;
  let fine = '', major = '', key = '', axes = '', lab = '';
  for (let i = Math.ceil(u0 * 4); i <= Math.floor(u1 * 4); i++) {
    const u = i / 4;
    const seg = ln([F.X(u), F.Y(h1)], [F.X(u), F.Y(h0)], i % 4 ? th.grid4 : th.grid1, i % 4 ? 0.8 : 1);
    if (i % 4) fine += seg; else major += seg;
  }
  for (let i = Math.ceil(h0 * 4); i <= Math.floor(h1 * 4); i++) {
    const h = i / 4;
    const seg = ln([F.X(u0), F.Y(h)], [F.X(u1), F.Y(h)], i % 4 ? th.grid4 : th.grid1, i % 4 ? 0.8 : 1);
    if (i % 4) fine += seg; else major += seg;
  }
  if (keys) {
    const st = { 'stroke-dasharray': '10 5' };
    for (const k of C.hLines) if (k.h !== 0) key += ln([F.X(u0), F.Y(k.h)], [F.X(u1), F.Y(k.h)], th.key, 1.3, st);
    for (const k of C.vLines) if (k.u !== 0) key += ln([F.X(k.u), F.Y(h0)], [F.X(k.u), F.Y(h1)], th.key, 1.3, st);
  }
  const axCol = accentAxes ? th.accent : th.axis;
  axes += ln([F.X(0), F.Y(h0)], [F.X(0), F.Y(h1)], axCol, accentAxes ? 1.8 : 1.4, { 'stroke-dasharray': '24 6 4 6' });
  axes += ln([F.X(u0), F.Y(0)], [F.X(u1), F.Y(0)], axCol, accentAxes ? 1.8 : 1.4, { 'stroke-dasharray': '24 6 4 6' });
  if (labels) {
    for (let u = Math.ceil(u0) + 1; u < Math.floor(u1); u++) lab += text(F.X(u), F.Y(h1) + 18, `${u}`, { size: 12, fill: th.soft });
    for (let h = Math.ceil(h0) + 1; h < Math.floor(h1); h++) lab += text(F.X(u0) + 8, F.Y(h) + 4, `${h}`, { size: 12, fill: th.soft, anchor: 'start' });
    lab += chip(F.X(0.14), F.Y(h1 - 0.33), '中轴', th, { size: 13, anchor: 'start', fill: th.soft, weight: 400 });
    lab += chip(F.X(u0 + 0.38), F.Y(-0.22), '基线', th, { size: 13, anchor: 'start', fill: th.soft, weight: 400 });
  }
  return g('网格', g('细分0.25x', fine) + g('模数1x', major) + g('关键线', key) + g('中轴与基线', axes) + g('坐标', lab));
}

function circlesLayer(F, th, o = {}) {
  const C = cons();
  const { filter = () => true, accent = null, dotted = false, weight = 1 } = o;
  let s = '';
  for (const c of C.circles) {
    if (!filter(c)) continue;
    const acc = accent && accent(c);
    const guide = c.group === 'guide';
    const extra = {
      fill: 'none', stroke: acc ? th.accent : guide ? th.guide : th.circle,
      'stroke-width': (acc ? 1.8 : guide ? 1 : 1.15) * weight,
      'stroke-dasharray': guide ? '3 5' : dotted ? '2 4' : undefined,
      id: c.name.replace(/[\s（）()]/g, ''),
    };
    s += ci(F.P(c.c), F.L(c.r), extra);
  }
  return g('正圆', s);
}

function pointsLayer(F, th, o = {}) {
  const C = cons();
  const { circleFilter = () => true, joints = C.joints, accent = null, size = 1 } = o;
  let cen = '', tan = '', cor = '';
  for (const k of C.centers) {
    if (!k.of.some((id) => circleFilter(C.circles.find((c) => c.id === id)))) continue;
    const col = accent && accent(k) ? th.accent : th.ink;
    const P = F.P(k.p);
    cen += ci(P, 3.4 * size, { fill: col }) + ln([P[0] - 7 * size, P[1]], [P[0] + 7 * size, P[1]], col, 0.9) + ln([P[0], P[1] - 7 * size], [P[0], P[1] + 7 * size], col, 0.9);
  }
  for (const j of joints) {
    const P = F.P(j.p);
    if (j.kind === 'tangent') tan += ci(P, 4 * size, { fill: th.tangent, stroke: th.accent, 'stroke-width': 1.6 });
    else cor += el('rect', { x: P[0] - 4.2 * size, y: P[1] - 4.2 * size, width: 8.4 * size, height: 8.4 * size, fill: th.accent, transform: `rotate(45 ${fmt(P[0])} ${fmt(P[1])})` });
  }
  return g('圆心与切点', g('圆心', cen) + g('切点', tan) + g('尖角交点', cor));
}

function baseLayer(F, th) {
  const s = cons().base.shapes.map((sh) => el('path', { d: pathD(sh.segs, F), fill: 'none', stroke: th.accent, 'stroke-width': 1.5, 'stroke-dasharray': '7 5' })).join('');
  return g('基础形-倒角前', s);
}

function circleLabels(F, th, o = {}) {
  const { filter = () => true, accent = null, size = 16 } = o;
  let s = '';
  for (const c of cons().circles) {
    if (!c.label || !filter(c)) continue;
    const P = F.P(polar(c.c, c.r + c.lr, c.la));
    s += chip(P[0], P[1], c.label, th, { size, fill: accent && accent(c) ? th.accent : th.ink });
  }
  return s;
}

function angleMarks(F, th, o = {}) {
  const { filter = () => true, accent = null } = o;
  let s = '';
  for (const a of cons().angles) {
    if (!filter(a)) continue;
    const col = accent && accent(a) ? th.accent : th.dim;
    const dash = { 'stroke-dasharray': '4 4' };
    if (a.rays[0] > 0) s += ln(F.P(a.c), F.P(polar(a.c, a.rays[0], a.a0)), col, 0.9, dash);
    if (a.rays[1] > 0) s += ln(F.P(a.c), F.P(polar(a.c, a.rays[1], a.a1)), col, 0.9, dash);
    s += el('path', { d: arcD(F, a.c, a.r, a.a0, a.a1), fill: 'none', stroke: col, 'stroke-width': 1.2 });
    const dir = a.a1 < a.a0 ? -1 : 1;
    s += arrow(F.P(polar(a.c, a.r, a.a1)), -(a.a1 + 90 * dir), 8, col);
    const P = F.P(polar(a.c, a.lr, a.lm));
    s += chip(P[0], P[1], a.label, th, { size: 14, fill: col });
  }
  return s;
}

function labelsLayer(F, th) {
  const C = cons();
  const d = C.derived;
  let s = circleLabels(F, th) + angleMarks(F, th);
  const notes = [
    { p: add(d.tipPoint, pt(0.12, 0.42)), t: `尖角 ${d.tipAngle.toFixed(1)}°` },
    { p: pt(0.55, -0.45), t: 'φ1x 圆头 × 4 · 圆角 r 0.5x' },
    { p: add(d.notch.c, pt(-0.62, 0.32)), t: 'r 0.25x' },
    { p: add(d.joint.c, pt(0.1, -0.46)), t: 'r 0.25x' },
  ];
  for (const n of notes) { const P = F.P(n.p); s += chip(P[0], P[1], n.t, th, { size: 14, fill: th.soft, weight: 500 }); }
  return g('标注', s);
}

function chainLayer(F, th, ch) {
  const col = th.dim;
  const tick = (P) => ln([P[0] - 6, P[1] + 6], [P[0] + 6, P[1] - 6], col, 1.6);
  const t = ch.ticks;
  const size = ch.total ? 17 : 15;
  let s = '';
  if (ch.dir === 'h') {
    const y = F.Y(ch.at);
    s += ln([F.X(t[0]) - 10, y], [F.X(t[t.length - 1]) + 10, y], col, 1.1);
    for (const u of t) {
      if (ch.from !== null) s += ln([F.X(u), F.Y(ch.from - 0.12)], [F.X(u), y + 10], col, 0.8, { opacity: 0.7 });
      s += tick([F.X(u), y]);
    }
    for (let i = 0; i < t.length - 1; i++) s += chip(F.X((t[i] + t[i + 1]) / 2), y - F.L(0.19), xv(t[i + 1] - t[i]), th, { size, fill: col });
  } else {
    const x = F.X(ch.at);
    const side = ch.side === -1 ? -1 : 1;
    s += ln([x, F.Y(t[0]) + 10], [x, F.Y(t[t.length - 1]) - 10], col, 1.1);
    for (const h of t) {
      if (ch.from !== null) s += ln([F.X(ch.from + 0.12), F.Y(h)], [x + 10, F.Y(h)], col, 0.8, { opacity: 0.7 });
      s += tick([x, F.Y(h)]);
    }
    for (let i = 0; i < t.length - 1; i++) s += chip(x + side * 11, F.Y((t[i] + t[i + 1]) / 2), xv(t[i + 1] - t[i]), th, { size, fill: col, anchor: side === 1 ? 'start' : 'end' });
  }
  return s;
}

function dimsLayer(F, th, area, o = {}) {
  const C = cons();
  const { chains = C.chains.map((c) => c.id), marks = true, legend = true } = o;
  let s = '';
  for (const ch of C.chains) if (chains.includes(ch.id)) s += chainLayer(F, th, ch);
  if (marks) {
    for (const m of C.strokeMarks) s += measure(F, m.a, m.b, m.label, th, { side: m.a.y === m.b.y ? 1 : -1, offset: m.a.y === m.b.y ? 0.25 : 0.32 });
    for (const m of C.gapMarks) s += measure(F, m.a, m.b, m.label, th, { side: -1, offset: 0.34, size: 14 });
  }
  if (legend) s += moduleLegend(F, th, area) + scaleBar(F, th, area);
  return g('尺寸链', s);
}

function moduleLegend(F, th, area) {
  const u = area.u0 + 0.7, h = area.h0 + 0.55;
  let s = el('rect', { x: F.X(u), y: F.Y(h + 1), width: F.L(1), height: F.L(1), fill: th.dim, 'fill-opacity': 0.06, stroke: th.dim, 'stroke-width': 1.4 });
  for (let i = 1; i < 4; i++) {
    s += ln([F.X(u + i / 4), F.Y(h)], [F.X(u + i / 4), F.Y(h + 1)], th.dim, 0.7, { opacity: 0.7 });
    s += ln([F.X(u), F.Y(h + i / 4)], [F.X(u + 1), F.Y(h + i / 4)], th.dim, 0.7, { opacity: 0.7 });
  }
  s += text(F.X(u + 1.22), F.Y(h + 0.66), '网格模数 1x', { size: 17, anchor: 'start', fill: th.ink, weight: 600 });
  s += text(F.X(u + 1.22), F.Y(h + 0.3), '细分 0.25x · 1x = 线宽', { size: 14, anchor: 'start', fill: th.soft });
  return g('网格模数', s);
}

function scaleBar(F, th, area) {
  const u = area.u1 - 2.45, h = area.h0 + 0.9;
  let s = '';
  for (let i = 0; i < 4; i++) s += el('rect', { x: F.X(u + i * 0.25), y: F.Y(h) - 7, width: F.L(0.25), height: 7, fill: i % 2 ? th.bg : th.ink, stroke: th.ink, 'stroke-width': 1 });
  s += text(F.X(u), F.Y(h) + 19, '0', { size: 12, fill: th.soft });
  s += text(F.X(u + 0.5), F.Y(h) + 19, '0.5x', { size: 12, fill: th.soft });
  s += text(F.X(u + 1), F.Y(h) + 19, '1x', { size: 12, fill: th.soft });
  s += text(F.X(u + 1.25), F.Y(h) - 1, '比例尺 1x', { size: 15, anchor: 'start', fill: th.ink, weight: 600 });
  return g('比例尺', s);
}

// ---------------- 原稿对照 ----------------

export const HEAT_BINS = [
  { max: 2, color: '#1FA971', label: '< 2px' },
  { max: 4, color: '#9BCB3C', label: '2–4px' },
  { max: 6, color: '#F2B233', label: '4–6px' },
  { max: 9, color: '#EE7A2F', label: '6–9px' },
  { max: Infinity, color: '#D63A2F', label: '≥ 9px' },
];

let ORIGINAL = null; // { href, T, heat }
export function setOriginal(o) { ORIGINAL = o; }
export const getOriginal = () => ORIGINAL;

function overlayLayer(F, th, opacity, heat) {
  if (!ORIGINAL) return '';
  const { T, href } = ORIGINAL;
  const k = F.S / T.s;
  let s = el('image', {
    href, 'xlink:href': href, x: 0, y: 0, width: 1024, height: 1024, opacity,
    transform: `translate(${fmt(F.ox - T.ox * k)} ${fmt(F.oy - T.oy * k)}) scale(${fmt(k, 6)})`,
  });
  s += cons().model.shapes.map((sh) => el('path', { d: pathD(sh.segs, F), fill: 'none', stroke: th.accent, 'stroke-width': 1.1 })).join('');
  if (heat && ORIGINAL.heat) {
    for (const seg of ORIGINAL.heat) {
      const d = seg.pts.map(([u, h], i) => `${i ? 'L' : 'M'}${fmt(F.X(u), 2)} ${fmt(F.Y(h), 2)}`).join('');
      s += el('path', { d, fill: 'none', stroke: HEAT_BINS[seg.bin].color, 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    }
  }
  return g('原稿对照', s);
}

function heatLegend(F, th) {
  const y = F.Y(MAIN.h0 + 0.42);
  let x = F.X(-3.6);
  let s = text(x, y + 5, '原稿轮廓偏差', { size: 15, anchor: 'start', fill: th.ink, weight: 600 });
  x += 112;
  for (const b of HEAT_BINS) {
    s += el('rect', { x, y: y - 3, width: 26, height: 6, rx: 3, fill: b.color });
    s += text(x + 32, y + 5, b.label, { size: 13, anchor: 'start', fill: th.soft });
    x += 32 + textWidth(b.label, 13) + 16;
  }
  return g('偏差图例', s);
}

// ---------------- 细节放大 ----------------

function detailLayer(F, th, layers, o) {
  const C = cons();
  const col = { u0: MAIN.u1, u1: MAIN.u1 + DETAIL_W };
  const n = C.details.length;
  const cellH = (MAIN.h1 - MAIN.h0) / n;
  let marks = '', cells = '', defs = '';
  const badge = (P, id) => ci(P, 13, { fill: th.accent }) + text(P[0], P[1] + 5, `${id}`, { size: 15, fill: th.badgeText, weight: 700 });
  C.details.forEach((d, i) => {
    marks += ci(F.P(d.c), F.L(d.r), { fill: 'none', stroke: th.accent, 'stroke-width': 1.4, 'stroke-dasharray': '5 4' });
    marks += badge(F.P(polar(d.c, d.r + 0.2, d.badge)), d.id);

    const top = MAIN.h1 - i * cellH;
    const R = (cellH - 0.5) / 2;
    const cu = col.u0 + 0.35 + R, ch = top - cellH / 2;
    const k = R / d.r;
    const Fi = makeFrame(F.S * k, F.X(cu) - d.c.x * F.S * k, F.Y(ch) + d.c.y * F.S * k);
    const clipId = `clip-detail-${d.id}`;
    defs += el('clipPath', { id: clipId }, ci(F.P(pt(cu, ch)), F.L(R)));
    const box = { u0: d.c.x - d.r - 0.05, u1: d.c.x + d.r + 0.05, h0: d.c.y - d.r - 0.05, h1: d.c.y + d.r + 0.05 };
    let inner = el('rect', { x: F.X(cu - R), y: F.Y(ch + R), width: F.L(2 * R), height: F.L(2 * R), fill: th.detailBg });
    if (layers.grid) inner += gridLayer(Fi, th, box, { labels: false });
    inner += logoPaths(Fi, C.model, o.logo, th);
    if (layers.overlay) inner += overlayLayer(Fi, th, o.overlayOpacity, o.heat);
    if (layers.base) inner += baseLayer(Fi, th);
    inner += circlesLayer(Fi, th);
    inner += pointsLayer(Fi, th, { size: 1.2 });
    for (const lb of d.labels) { const q = Fi.P(lb.p); inner += chip(q[0], q[1], lb.t, th, { size: 15, fill: th.accent }); }
    cells += el('g', { id: `细节${d.id}`, 'clip-path': `url(#${clipId})` }, inner);
    cells += ci(F.P(pt(cu, ch)), F.L(R), { fill: 'none', stroke: th.ink, 'stroke-width': 1.4 });
    const tx = F.X(cu + R + 0.22);
    cells += badge([tx + 13, F.Y(ch + R - 0.25)], d.id);
    cells += text(tx + 34, F.Y(ch + R - 0.25) + 6, d.title, { size: 18, anchor: 'start', fill: th.ink, weight: 700 });
    cells += text(tx, F.Y(ch + R - 0.68), `放大 ${k.toFixed(1)}×`, { size: 14, anchor: 'start', fill: th.soft });
    d.notes.forEach((t, j) => { cells += text(tx, F.Y(ch + 0.12) + j * 23, t, { size: 14, anchor: 'start', fill: th.ink }); });
  });
  const sep = ln([F.X(col.u0), F.Y(MAIN.h1 - 0.25)], [F.X(col.u0), F.Y(MAIN.h0 + 0.25)], th.grid1, 1.4);
  return g('细节放大', el('defs', {}, defs) + g('放大圈', marks) + sep + g('放大图', cells));
}

// ---------------- 构建视图 ----------------

export function frameFor(withDetail) {
  const W = (MAIN.u1 - MAIN.u0 + (withDetail ? DETAIL_W : 0)) * S;
  const H = (MAIN.h1 - MAIN.h0) * S;
  return { W, H, F: makeFrame(S, -MAIN.u0 * S, MAIN.h1 * S) };
}

export function constructionSVG(opts) {
  const { theme = 'light', logo = 'color', layers = {}, overlayOpacity = 0.5, heat = false, title, subtitle, step = null, keys = false } = opts;
  const th = THEMES[theme];
  const withDetail = !!layers.detail && step === null;
  const { W, H, F } = frameFor(withDetail);
  const C = cons();
  let body = el('rect', { id: '背景', x: 0, y: 0, width: W, height: H, fill: th.bg });
  if (step !== null) body += stepContent(F, th, step);
  else {
    if (layers.grid) body += gridLayer(F, th, MAIN, { keys });
    body += g('标志', logoPaths(F, C.model, logo, th));
    if (layers.overlay) body += overlayLayer(F, th, overlayOpacity, heat);
    if (layers.overlay && heat) body += heatLegend(F, th);
    if (layers.base) body += baseLayer(F, th);
    if (layers.circles) body += circlesLayer(F, th, { dotted: theme === 'dark' });
    if (layers.points) body += pointsLayer(F, th);
    if (layers.labels) body += labelsLayer(F, th);
    if (layers.dims) body += dimsLayer(F, th, MAIN);
    if (withDetail) body += detailLayer(F, th, layers, { logo, overlayOpacity, heat });
  }
  body += titleBlock(F, th, title, subtitle);
  return svgDoc(W, H, body);
}

function titleBlock(F, th, title, subtitle) {
  if (!title) return '';
  let s = text(F.X(MAIN.u0 + 0.45), F.Y(MAIN.h1 - 0.62), title, { size: 30, anchor: 'start', fill: th.ink, weight: 700 });
  if (subtitle) s += text(F.X(MAIN.u0 + 0.45), F.Y(MAIN.h1 - 0.98), subtitle, { size: 15, anchor: 'start', fill: th.soft });
  return g('标题', s);
}

/** 同一文档内 id 唯一：重复出现的图层名依次加后缀（被引用的 clipPath id 本身唯一，不受影响）。 */
function uniqueIds(body) {
  const seen = new Map();
  return body.replace(/ id="([^"]*)"/g, (m, id) => {
    const n = (seen.get(id) || 0) + 1;
    seen.set(id, n);
    return n === 1 ? m : ` id="${id}-${n}"`;
  });
}

export function svgDoc(W, H, raw) {
  const body = uniqueIds(raw);
  const xlink = body.includes('xlink:href') ? ' xmlns:xlink="http://www.w3.org/1999/xlink"' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg"${xlink} width="${fmt(W)}" height="${fmt(H)}" viewBox="0 0 ${fmt(W)} ${fmt(H)}">${body}</svg>`;
}

// ---------------- 分步构建 ----------------

/** 第 2、3 步的云形底色：外圆并集（及挖去内圆并集），用精确轮廓生成。 */
function silhouette(F, C, withInner) {
  const p = C.params;
  const { LC, RC, TC, AC } = C.model.pts;
  const xL = closestTo(circleCircle(LC, p.L.R, TC, p.T.R), pt(-2.7, 6.2));
  const xR = closestTo(circleCircle(RC, p.Rt.R, TC, p.T.R), pt(2.7, 6.2));
  let d = pathD([line(pt(RC.x, 0), pt(LC.x, 0)), arc(LC, p.L.R, -90, xL, true), arc(TC, p.T.R, xL, xR, true), arc(RC, p.Rt.R, xR, -90, true)], F);
  if (withInner) {
    const li = p.L.R - p.w, ri = p.Rt.R - p.w;
    const iL = closestTo(circleCircle(LC, li, AC, p.T.inner.r), pt(-2.3, 5));
    const iR = closestTo(circleCircle(RC, ri, AC, p.T.inner.r), pt(2.3, 5));
    d += pathD([line(pt(LC.x, 1), pt(RC.x, 1)), arc(RC, ri, -90, iR, false), arc(AC, p.T.inner.r, iR, iL, false), arc(LC, li, iL, -90, false)], F);
  }
  return d;
}

function jointsOf(model) {
  const out = [];
  for (const sh of model.shapes) {
    const ang = jointAngles(sh.segs);
    sh.segs.forEach((s, i) => {
      const next = sh.segs[(i + 1) % sh.segs.length];
      if (Math.abs(ang[i]) < 0.01 && s.kind === 'line' && next.kind === 'line') return;
      out.push({ p: segEnd(s), kind: Math.abs(ang[i]) > 0.01 ? 'corner' : 'tangent', a: s.id });
    });
  }
  return out;
}

function stepContent(F, th, k, area = MAIN) {
  const C = cons();
  const bb = C.bb;
  let s = gridLayer(F, th, area, { keys: k === 1, accentAxes: k === 1 });
  if (k === 1) {
    s += el('rect', { x: F.X(bb.x0), y: F.Y(bb.y1), width: F.L(bb.x1 - bb.x0), height: F.L(bb.y1), fill: 'none', stroke: th.accent, 'stroke-width': 2, 'stroke-dasharray': '10 6' });
    s += chainLayer(F, th, { ...C.chains.find((c) => c.id === 'W'), at: -1.2 });
    s += chainLayer(F, th, { ...C.chains.find((c) => c.id === 'H'), at: bb.x1 + 1.0 });
    s += moduleLegend(F, th, area) + scaleBar(F, th, area);
    return s;
  }
  if (k === 2) s += el('path', { d: silhouette(F, C, false), fill: th.grayLight });
  else if (k === 3) s += el('path', { d: silhouette(F, C, true), fill: th.grayMid, 'fill-rule': 'evenodd' });
  else if (k === 4) s += logoPaths(F, { shapes: C.uncut.shapes.filter((x) => x.id === 'cloud') }, 'light', th);
  else if (k === 5) s += logoPaths(F, C.uncut, 'light', th);
  else s += g('标志', logoPaths(F, C.model, 'color', th));
  const cur = (c) => c.step === k;
  s += circlesLayer(F, th, { filter: (c) => c.step <= k, accent: cur });
  let joints = [];
  if (k === 4) joints = jointsOf({ shapes: C.uncut.shapes.filter((x) => x.id === 'cloud') });
  else if (k === 5) joints = jointsOf(C.uncut);
  else if (k === 6) joints = C.joints;
  s += pointsLayer(F, th, { circleFilter: (c) => c.step <= k, joints, accent: (kk) => kk.step === k });
  s += g('本步标注', circleLabels(F, th, { filter: cur, accent: cur }) + angleMarks(F, th, { filter: (a) => a.step === k, accent: () => true }));
  if (k === 3) for (const m of C.strokeMarks) s += measure(F, m.a, m.b, m.label, th, { side: m.a.y === m.b.y ? 1 : -1, offset: m.a.y === m.b.y ? 0.25 : 0.32 });
  if (k === 5) s += dimsLayer(F, th, area, { chains: ['gv', 'gh'], marks: false, legend: false });
  if (k === 6) {
    for (const m of C.gapMarks) s += measure(F, m.a, m.b, m.label, th, { side: -1, offset: 0.34, size: 14 });
    const d = C.derived;
    s += chip(F.X(d.notch.c.x - 0.62), F.Y(d.notch.c.y + 0.32), 'r 0.25x', th, { size: 15, fill: th.accent });
    s += chip(F.X(d.joint.c.x + 0.66), F.Y(d.joint.c.y - 0.24), 'r 0.25x', th, { size: 15, fill: th.accent });
  }
  return s;
}

export function stepSVG(k, theme = 'light') {
  const st = STEPS[k - 1];
  return constructionSVG({ theme, step: k, title: `第 ${k} 步 · ${st.title}`, subtitle: st.text });
}

const SHEET_AREA = { u0: -7.4, u1: 7.4, h0: -2.5, h1: 8.6 };

export function stepsSheetSVG() {
  const cols = 3, cellW = 800, pad = 30, head = 160;
  const th = THEMES.light;
  const A = SHEET_AREA;
  const inner = cellW - 2 * pad;
  const Sx = inner / (A.u1 - A.u0);
  const drawH = (A.h1 - A.h0) * Sx;
  const cellH = drawH + 150;
  const W = cols * cellW, H = head + 2 * cellH + 20;
  let body = el('rect', { x: 0, y: 0, width: W, height: H, fill: '#F3F5F7' });
  body += text(pad + 8, 84, '分步构建', { size: 42, anchor: 'start', fill: th.ink, weight: 700 });
  body += text(pad + 8, 126, '云朵 G 标志 · 网格 + 正圆参数化重建 · 单位 x = 线宽', { size: 21, anchor: 'start', fill: th.soft });
  let defs = '';
  STEPS.forEach((st, i) => {
    const x0 = (i % cols) * cellW + pad, y0 = head + Math.floor(i / cols) * cellH;
    body += el('rect', { x: x0, y: y0, width: inner, height: cellH - 24, rx: 14, fill: '#FFFFFF', stroke: '#DDE3E8' });
    const F = makeFrame(Sx, x0 - A.u0 * Sx, y0 + A.h1 * Sx);
    const clipId = `clip-step-${st.n}`;
    defs += el('clipPath', { id: clipId }, el('rect', { x: x0, y: y0, width: inner, height: drawH, rx: 14 }));
    body += el('g', { id: `第${st.n}步`, 'clip-path': `url(#${clipId})` }, stepContent(F, th, st.n, A));
    const ty = y0 + drawH + 40;
    body += ci([x0 + 30, ty - 8], 17, { fill: th.accent }) + text(x0 + 30, ty - 1, `${st.n}`, { size: 19, fill: '#FFFFFF', weight: 700 });
    body += text(x0 + 58, ty, st.title, { size: 25, anchor: 'start', fill: th.ink, weight: 700 });
    wrap(st.text, 17, inner - 36).forEach((t, j) => { body += text(x0 + 18, ty + 36 + j * 26, t, { size: 17, anchor: 'start', fill: th.soft }); });
  });
  return svgDoc(W, H, el('defs', {}, defs) + body);
}

export function wrap(str, size, width) {
  const out = [];
  let cur = '';
  for (const ch of str) {
    if (textWidth(cur + ch, size) > width && cur) {
      if ('，。、；：）'.includes(ch)) { out.push(cur + ch); cur = ''; continue; }
      out.push(cur);
      cur = ch;
    } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

// ---------------- 展示板 ----------------

export function boardSVG() {
  const W = 2400, H = 1350;
  const th = THEMES.light;
  const C = cons();
  let body = el('rect', { x: 0, y: 0, width: W, height: H, fill: '#FFFFFF' });
  body += el('rect', { x: 0, y: 0, width: 1200, height: H, fill: '#F3F5F7' });
  body += text(80, 108, '云朵 G 标志 · 构建规范', { size: 46, anchor: 'start', fill: th.ink, weight: 700 });
  body += text(80, 154, '网格 + 正圆参数化重建 · 基本单位 x = 线宽 · 所有尺寸取整到 0.25x', { size: 21, anchor: 'start', fill: th.soft });

  const Sb = 64;
  const area = { u0: -8.6, u1: 8.6, h0: -2.45, h1: 8.65 };
  const top = 196;
  const Fb = makeFrame(Sb, 600, top + area.h1 * Sb);
  const clipH = (area.h1 - area.h0) * Sb;
  let left = gridLayer(Fb, th, area, { labels: false });
  left += g('标志', logoPaths(Fb, C.model, 'gray', th));
  left += circlesLayer(Fb, th);
  left += pointsLayer(Fb, th, { size: 0.85 });
  left += g('标注', circleLabels(Fb, th, { filter: (c) => ['lobe', 'g', 'taper', 'cut'].includes(c.group), size: 15 }));
  left += chainLayer(Fb, th, { ...C.chains.find((c) => c.id === 'W'), at: -1.25 });
  left += chainLayer(Fb, th, { ...C.chains.find((c) => c.id === 'H'), at: C.bb.x1 + 1.05 });
  const clip = el('clipPath', { id: 'clip-board' }, el('rect', { x: 600 + area.u0 * Sb, y: top, width: (area.u1 - area.u0) * Sb, height: clipH, rx: 12 }));
  body += el('rect', { x: 600 + area.u0 * Sb, y: top, width: (area.u1 - area.u0) * Sb, height: clipH, rx: 12, fill: '#FFFFFF' });
  body += el('defs', {}, clip) + el('g', { id: '构建图', 'clip-path': 'url(#clip-board)' }, left);
  const ky = top + clipH + 70;
  body += text(80, ky, '构建要点', { size: 24, anchor: 'start', fill: th.ink, weight: 700 });
  const points = [
    '三个 φ6x 等圆构成云形，左右两瓣以中轴镜像对称',
    '同心内圆定 1x 线宽，顶瓣内圆下移 0.25x 形成渐细',
    'G 由 φ4x/φ2x、φ4.5x/φ2.5x 同心弧与 φ1x 圆头组成',
    '底带以 0.5x 等宽间隙让出 G，交角统一 r 0.25x 倒角',
  ];
  points.forEach((t, i) => {
    const x = 80 + (i % 2) * 540, y = ky + 52 + Math.floor(i / 2) * 44;
    body += ci([x + 12, y - 7], 12, { fill: th.accent }) + text(x + 12, y - 2, `${i + 1}`, { size: 14, fill: '#FFFFFF', weight: 700 });
    body += text(x + 34, y, t, { size: 18, anchor: 'start', fill: th.soft });
  });

  const Fr = makeFrame(62, 1800, 742);
  body += g('成品', logoPaths(Fr, C.model, 'color', th));
  const sw = [
    { x: 1270, name: '主色 · 云朵蓝', hex: COLORS.primary, rgb: '28 · 177 · 200', use: '云朵' },
    { x: 1640, name: '辅色 · 生长绿', hex: COLORS.secondary, rgb: '52 · 199 · 36', use: '字母 G' },
  ];
  for (const s of sw) {
    body += el('rect', { x: s.x, y: 830, width: 340, height: 220, rx: 16, fill: s.hex });
    body += text(s.x + 26, 880, s.name, { size: 22, anchor: 'start', fill: '#FFFFFF', weight: 700 });
    body += text(s.x + 314, 880, s.use, { size: 16, anchor: 'end', fill: '#FFFFFF', opacity: 0.85 });
    body += text(s.x + 26, 986, s.hex, { size: 36, anchor: 'start', fill: '#FFFFFF', weight: 700 });
    body += text(s.x + 26, 1026, `RGB ${s.rgb}`, { size: 18, anchor: 'start', fill: '#FFFFFF' });
  }
  body += el('rect', { x: 2010, y: 830, width: 330, height: 220, rx: 16, fill: THEMES.dark.bg });
  body += g('暗底成品', logoPaths(makeFrame(22, 2175, 978), C.model, 'color', th));
  body += text(2175, 1030, '深色背景', { size: 15, fill: '#8FA3AE' });
  const specs = [
    ['基本单位', 'x = 线宽'], ['外框', '11.5x × 7.75x'], ['三瓣外圆', 'φ6x · 左右镜像'], ['线宽', '1x · 顶瓣渐细'],
    ['G 字弧', 'φ4x/φ2x · φ4.5x/φ2.5x'], ['圆头 / 圆角', 'r 0.5x · r 0.25x'], ['间隙', '0.5x · 处处等宽'], ['网格', '1x 方格 · 0.25x 细分'],
  ];
  specs.forEach(([k, v], i) => {
    const x = 1270 + (i % 4) * 268, y = 1124 + Math.floor(i / 4) * 92;
    body += text(x, y, k, { size: 16, anchor: 'start', fill: th.soft });
    body += text(x, y + 36, v, { size: 21, anchor: 'start', fill: th.ink, weight: 600 });
  });
  body += ln([1200, 0], [1200, H], '#E1E6EA', 2);
  return svgDoc(W, H, body);
}

// ---------------- 纯净 Logo ----------------

export function logoSVG(margin = 0.5) {
  const C = cons();
  const bb = C.bb;
  const W = (bb.x1 - bb.x0 + 2 * margin) * S, H = (bb.y1 - bb.y0 + 2 * margin) * S;
  const F = makeFrame(S, (-bb.x0 + margin) * S, (bb.y1 + margin) * S);
  const paths = (c) => C.model.shapes.filter((s) => s.color === c).map((s) => el('path', { id: s.name.replace(/\s/g, ''), d: pathD(s.segs, F), fill: COLORS[c] })).join('');
  return svgDoc(W, H, el('g', { id: '云朵' }, paths('primary')) + el('g', { id: '字母G' }, paths('secondary')));
}

export const SUBTITLE = '基本单位 x = 线宽 · 网格模数 1x（0.25x 细分）· 所有尺寸以 x 计';

export function viewSVG(viewId, state = {}) {
  const v = VIEWS.find((x) => x.id === viewId);
  if (v.board) return boardSVG();
  if (v.pure) return logoSVG();
  if (state.step) return stepSVG(state.step, v.theme);
  return constructionSVG({
    theme: v.theme, logo: v.logo, layers: state.layers || v.layers, overlayOpacity: state.overlayOpacity ?? 0.5, heat: state.heat,
    title: `${v.name} · 构建图`, subtitle: SUBTITLE, keys: v.id === 'grid',
  });
}

export { STEPS };
