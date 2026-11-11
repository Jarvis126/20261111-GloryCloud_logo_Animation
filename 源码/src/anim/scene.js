// 光络云 Logo 生长动画：场景与时间轴。
// 每个元素由「静态属性 + 随时间变化的属性 dyn(t)」描述；网页播放、浏览器导出、离线渲染共用同一套函数，画面逐帧一致。

import { cons, COLORS } from '../render.js';
import { makeFrame, fmt } from '../svg.js';
import { pt, polar, lerp, segLength, segStart, arcSweep, angleAt } from '../geom.js';
import { EASE, prog, clamp01, mixColor } from './easing.js';

export const W = 1920;
export const H = 1080;
export const DURATION = 10;
const S = 64; // 每 x 的像素（1080p 画面），Logo 高约占画面 46%
export const F = makeFrame(S, W / 2, H / 2 + 3.875 * S);

export const PALETTE = {
  bg: '#F5F7F8',
  grid: '#DCE2E6', gridActive: '#BCC6CD',
  axis: '#B4BFC6', axisActive: '#7D8C97',
  key: '#B3BEC6', keyActive: '#6C7C88',
  circle: '#8796A1', circleActive: '#26353F',
  outline: '#1B272E',
  point: '#26353F', pointSettled: '#7A8994',
};

const FADE = { t0: 7.25, dur: 0.7 }; // 辅助线整体退场
const SETTLE = 0.8; // 画完后由深变浅的时长
const RECEDE = { delay: 0.6, dur: 1.2, to: 0.62 }; // 画完后整体退后，保持视觉层次
const OUTLINE_FOCUS = { t0: 4.1, dur: 0.6, construction: 0.6, grid: 0.75 }; // 描轮廓时构建线再退后一档

// ---------- 路径工具 ----------

const f2 = (v) => fmt(v, 2);

function arcChunks(c, r, a0, sweep) {
  const n = Math.max(1, Math.ceil(Math.abs(sweep) / 90 - 1e-9));
  const R = f2(F.L(r));
  let d = '';
  for (let i = 1; i <= n; i++) {
    const q = F.P(polar(c, r, a0 + (sweep * i) / n));
    d += `A${R} ${R} 0 0 ${sweep < 0 ? 1 : 0} ${f2(q[0])} ${f2(q[1])}`;
  }
  return d;
}

function arcD(c, r, a0, sweep) {
  if (Math.abs(sweep) < 1e-6) return 'M0 0';
  const s = F.P(polar(c, r, a0));
  return `M${f2(s[0])} ${f2(s[1])}${arcChunks(c, r, a0, sweep)}`;
}

/** 轮廓段列表按弧长取前 p（0–1）部分。 */
function partialD(segs, lens, p, closed) {
  if (p <= 0) return 'M0 0';
  const total = lens.reduce((a, b) => a + b, 0);
  let remain = p * total;
  const s0 = F.P(segStart(segs[0]));
  let d = `M${f2(s0[0])} ${f2(s0[1])}`;
  for (let i = 0; i < segs.length && remain > 1e-9; i++) {
    const s = segs[i];
    const k = Math.min(1, remain / lens[i]);
    if (s.kind === 'line') {
      const e = F.P(lerp(s.a, s.b, k));
      d += `L${f2(e[0])} ${f2(e[1])}`;
    } else {
      const sw = arcSweep(s) * k;
      d += arcChunks(s.c, s.r, s.a0, s.cw ? -sw : sw);
    }
    remain -= lens[i];
  }
  if (p >= 1 && closed) d += 'Z';
  return d;
}

const seg = {
  line: (a, b) => ({ kind: 'line', a, b }),
  arc: (c, r, a0, sweep) => ({ kind: 'arc', c, r, a0, a1: a0 + sweep, cw: sweep < 0 }),
};

/** 过点 p、方向 deg 的直线与画面边框的两个交点（画面坐标）。 */
function frameLine(p, deg) {
  const [x, y] = F.P(p);
  const a = (-deg * Math.PI) / 180;
  const dx = Math.cos(a), dy = Math.sin(a);
  const ts = [];
  if (Math.abs(dx) > 1e-9) ts.push((0 - x) / dx, (W - x) / dx);
  if (Math.abs(dy) > 1e-9) ts.push((0 - y) / dy, (H - y) / dy);
  const inside = ts.filter((t) => {
    const px = x + t * dx, py = y + t * dy;
    return px >= -0.5 && px <= W + 0.5 && py >= -0.5 && py <= H + 0.5;
  }).sort((m, n) => m - n);
  const t1 = inside[0], t2 = inside[inside.length - 1];
  return { o: [x, y], a: [x + t1 * dx, y + t1 * dy], b: [x + t2 * dx, y + t2 * dy] };
}

// ---------- 场景 ----------

let SCENE = null;
export const scene = () => (SCENE ||= buildScene());

function buildScene() {
  const C = cons();
  const P = C.model.pts, Q = C.model.parts, p = C.params;
  const actors = [];
  const masks = [];
  const add = (layer, tag, attrs, dyn) => actors.push({ layer, tag, attrs, dyn });

  // 视觉层次：新画的线深而粗；画完后变浅、再退后；描轮廓时所有构建线再退后一档
  const settle = (t, end, active, rest) => mixColor(active, rest, prog(t, end + 0.1, SETTLE, EASE.fade));
  const recede = (t, end) => 1 - (1 - RECEDE.to) * prog(t, end + RECEDE.delay, RECEDE.dur, EASE.fade);
  const focus = (t, kind) => {
    const k = prog(t, OUTLINE_FOCUS.t0, OUTLINE_FOCUS.dur, EASE.fade);
    return 1 - (1 - (kind === 'grid' ? OUTLINE_FOCUS.grid : OUTLINE_FOCUS.construction)) * k;
  };

  // 从原点向两端生长的直线
  const growLine = (layer, L, t0, dur, colors, width, kind = 'construction') => {
    add(layer, 'line', { 'stroke-width': width, 'stroke-linecap': 'round' }, (t) => {
      const k = prog(t, t0, dur, EASE.shoot);
      if (k <= 0) return { x1: 0, y1: 0, x2: 0, y2: 0, stroke: colors[0], opacity: 0 };
      const x1 = L.o[0] + (L.a[0] - L.o[0]) * k, y1 = L.o[1] + (L.a[1] - L.o[1]) * k;
      const x2 = L.o[0] + (L.b[0] - L.o[0]) * k, y2 = L.o[1] + (L.b[1] - L.o[1]) * k;
      const op = (kind === 'grid' ? 1 : recede(t, t0 + dur)) * focus(t, kind);
      return { x1: f2(x1), y1: f2(y1), x2: f2(x2), y2: f2(y2), stroke: settle(t, t0 + dur, colors[0], colors[1]), opacity: fmt(op, 3) };
    });
  };

  // 1. 网格（1x 模数）自中心展开，中轴与基线随后
  for (let k = -14; k <= 14; k++) {
    const x = F.X(k);
    growLine('grid', { o: [x, H / 2], a: [x, 0], b: [x, H] }, 0.05 + Math.abs(k) * 0.02, 0.7, [PALETTE.gridActive, PALETTE.grid], 1.1, 'grid');
  }
  for (let j = -4; j <= 12; j++) {
    const y = F.Y(j);
    growLine('grid', { o: [W / 2, y], a: [0, y], b: [W, y] }, 0.08 + Math.abs(j - 3.875) * 0.028, 0.75, [PALETTE.gridActive, PALETTE.grid], 1.1, 'grid');
  }
  growLine('grid', frameLine(pt(0, 0), 90), 0.28, 0.8, [PALETTE.axisActive, PALETTE.axis], 1.5, 'grid');
  growLine('grid', frameLine(pt(0, 0), 0), 0.34, 0.8, [PALETTE.axisActive, PALETTE.axis], 1.5, 'grid');

  // 2. 构建正圆：从与标志相切处起笔，左右镜像同时画
  const termA = angleAt(P.termC, Q.outerEnd);
  const cues = {
    L: [0.62, 1.05, -90, 'cw'], R: [0.62, 1.05, -90, 'ccw'], T: [0.86, 0.95, 90, 'split'],
    Li: [1.42, 0.85, -90, 'cw'], Ri: [1.42, 0.85, -90, 'ccw'], Ti: [1.6, 0.8, 90, 'split'],
    Tt: [2.16, 0.95, p.T.tip.at, 'cw'], Tc: [2.66, 0.4, angleAt(Q.tipCap.c, Q.tipCap.tOut), 'cw'],
    Rs: [2.24, 0.85, p.Rt.roll.at, 'ccw'], Rt: [2.36, 1.05, p.Rt.taper.at, 'ccw'],
    Ho: [2.86, 0.85, 90, 'ccw'], Hi: [2.98, 0.7, 90, 'ccw'], Bo: [3.06, 0.95, 0, 'cw'], Bi: [3.18, 0.75, 0, 'cw'], Bm: [3.3, 0.75, 0, 'cw'],
    Ct: [3.42, 0.45, 90, 'cw'], Cs: [3.5, 0.45, 0, 'cw'], Cm: [3.58, 0.45, 90, 'ccw'], Ce: [3.66, 0.45, termA, 'cw'], Ck: [3.74, 0.45, 90, 'cw'],
    Kl: [3.78, 0.65, 150, 'ccw'], Kr: [3.84, 0.95, -30, 'cw'], Fn: [3.94, 0.4, -90, 'ccw'], Fj: [4.0, 0.4, 90, 'cw'],
  };
  /** 正圆 id 画到进度 q（0–1）的时刻：切线在这一刻从切点射出 */
  const at = (id, q = 0) => invertProg(cues[id][0], cues[id][1], EASE.draw, q);
  const circleStart = {};
  for (const c of C.circles) {
    const [t0, dur, a0, dir] = cues[c.id];
    circleStart[c.id] = t0;
    const guide = c.group === 'guide';
    add('guides', 'path', { fill: 'none', 'stroke-linecap': 'round', 'stroke-dasharray': guide ? '6 8' : undefined }, (t) => {
      const k = prog(t, t0, dur, EASE.draw);
      if (k <= 0) return { d: 'M0 0', stroke: PALETTE.circleActive, 'stroke-width': 2, opacity: 0 };
      const d = dir === 'split' ? `${arcD(c.c, c.r, a0, 180 * k)}${arcD(c.c, c.r, a0, -180 * k)}` : arcD(c.c, c.r, a0, (dir === 'cw' ? -360 : 360) * k);
      const s = prog(t, t0 + dur + 0.1, SETTLE, EASE.fade);
      return {
        d, stroke: guide ? PALETTE.circle : mixColor(PALETTE.circleActive, PALETTE.circle, s),
        'stroke-width': f2(guide ? 1.3 : 2 - 0.5 * s), opacity: fmt(recede(t, t0 + dur) * focus(t), 3),
      };
    });
  }

  // 3. 关键辅助线：切线在圆画到切点时射出；圆心线、圆心连线随圆心出现；构建角度线随相切圆起笔
  const keyCol = [PALETTE.keyActive, PALETTE.key];
  const keys = [
    [pt(0, 3), 0, at('L')], [pt(-2.75, 3), 90, at('L') + 0.05], [pt(2.75, 3), 90, at('R') + 0.05],
    [pt(-5.75, 3), 90, at('L', 0.25)], [pt(5.75, 3), 90, at('R', 0.25)], [pt(0, 6), 0, at('L', 0.5)],
    [pt(0, 4.75), 0, at('T')], [pt(0, 7.75), 0, at('T') + 0.08],
    [P.LC, angleAt(P.LC, P.TC), at('T') + 0.2], [P.RC, angleAt(P.RC, P.TC), at('T') + 0.2],
    [pt(0, 1), 0, at('Li') + 0.05],
    [P.AC, p.T.tip.at, at('Tt')], [P.RC, p.Rt.roll.at, at('Rs')], [P.RC, p.Rt.taper.at, at('Rt')],
    [pt(-0.25, 2.5), 90, at('Ho')], [pt(-0.25, 4.5), 0, at('Ho') + 0.04], [pt(-2.25, 2.5), 90, at('Ho', 0.25)],
    [pt(-0.25, 3.5), 0, at('Hi')], [pt(-1.25, 2.5), 90, at('Hi', 0.25)],
    [pt(0, 2.25), 0, at('Bo')], [pt(2.25, 2.25), 90, at('Bo') + 0.04], [P.bowlC, p.G.bowl.end, at('Bo', 1 / 3)],
    [pt(1, 4), 90, at('Ct')], [pt(1.5, 4), 90, at('Ct', 0.25)],
    [pt(0, 2.75), 0, at('Cm')], [pt(0, 1.75), 0, at('Cm', 0.5)],
  ];
  for (const [o, deg, t0] of keys) growLine('guides', frameLine(o, deg), t0, 0.72, keyCol, 1.2);

  // 4. 圆心：随所属正圆起笔时弹出
  for (const k of C.centers) {
    const t0 = Math.min(...k.of.map((id) => circleStart[id]));
    const [x, y] = F.P(k.p);
    add('guides', 'g', { 'stroke-width': 1.3 }, (t) => {
      const s = prog(t, t0, 0.32, EASE.pop);
      const c = settle(t, t0 + 0.7, PALETTE.point, PALETTE.pointSettled);
      return { transform: `translate(${f2(x)} ${f2(y)}) scale(${fmt(s, 3)})`, stroke: c, fill: c, opacity: s > 0 ? fmt(recede(t, t0 + 0.7) * focus(t), 3) : 0 };
    });
  }

  // 5. 轮廓描线 + 切点 / 尖角点依次出现
  const outlineCue = { cloud: [4.2, 1.7], right: [4.42, 1.3], gTop: [4.62, 1.1], gBowl: [4.78, 1.15] };
  for (const sh of C.model.shapes) {
    const [t0, dur] = outlineCue[sh.id];
    const lens = sh.segs.map(segLength);
    add('guides', 'path', { fill: 'none', stroke: PALETTE.outline, 'stroke-width': 2.4, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, (t) => {
      const k = prog(t, t0, dur, EASE.trace);
      return { d: partialD(sh.segs, lens, k, true), opacity: k > 0 ? 1 : 0 };
    });
    const total = lens.reduce((a, b) => a + b, 0);
    let acc = 0;
    sh.segs.forEach((s, i) => {
      acc += lens[i];
      const j = C.joints.find((q) => q.shape === sh.id && q.a === s.id);
      if (!j) return;
      const tj = invertProg(t0, dur, EASE.trace, acc / total);
      const [x, y] = F.P(j.p);
      const tangent = j.kind === 'tangent';
      add('guides', tangent ? 'circle' : 'rect', tangent
        ? { cx: 0, cy: 0, r: 4, fill: PALETTE.bg, stroke: PALETTE.outline, 'stroke-width': 1.6 }
        : { x: -3.8, y: -3.8, width: 7.6, height: 7.6, fill: PALETTE.outline }, (t) => {
        const sc = prog(t, tj - 0.02, 0.28, EASE.pop);
        return { transform: `translate(${f2(x)} ${f2(y)})${tangent ? '' : ' rotate(45)'} scale(${fmt(sc, 3)})`, opacity: sc > 0 ? 1 : 0 };
      });
    });
  }

  // 6. 上色：沿笔画中线“生长”（宽笔刷遮罩），完成后切回完整填色
  const brushes = {
    cloud: { w: 1.6, parts: [
      { t0: 5.8, dur: 0.66, segs: [seg.line(pt(-1.45, 0.5), pt(-2.75, 0.5)), seg.arc(P.LC, 2.5, -90, -190)] },
      { t0: 6.14, dur: 0.66, segs: [seg.arc(pt(0, 4.625), 2.625, 165, -195)] },
    ] },
    right: { w: 1.6, parts: [{ t0: 6.0, dur: 0.8, segs: [seg.arc(P.RC, 2.5, 80, -170), seg.line(pt(2.75, 0.5), pt(1.75, 0.5))] }] },
    gTop: { w: 1.3, parts: [{ t0: 6.25, dur: 0.6, segs: [seg.line(P.topCapC, pt(P.hookC.x, 4)), seg.arc(P.hookC, 1.5, 90, 90), seg.line(pt(-1.75, 2.5), P.stubCapC)] }] },
    gBowl: { w: 1.3, parts: [{ t0: 6.45, dur: 0.7, segs: [seg.line(P.midCapC, pt(1.75, 2.25)), seg.arc(P.bowlC, 1.75, 0, p.G.bowl.end)] }] },
  };
  for (const sh of C.model.shapes) {
    const b = brushes[sh.id];
    const id = `brush-${sh.id}`;
    const end = Math.max(...b.parts.map((q) => q.t0 + q.dur));
    const items = b.parts.map((part) => {
      const lens = part.segs.map(segLength);
      return {
        tag: 'path', attrs: { fill: 'none', stroke: '#FFFFFF', 'stroke-width': f2(F.L(b.w)), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
        dyn: (t) => ({ d: partialD(part.segs, lens, prog(t, part.t0, part.dur, EASE.fill), false) }),
      };
    });
    masks.push({ id, items });
    const d = pathFrom(sh.segs);
    add('fill', 'path', { d, fill: COLORS[sh.color] }, (t) => {
      const started = t >= Math.min(...b.parts.map((q) => q.t0));
      return { mask: t >= end ? 'none' : `url(#${id})`, opacity: started ? 1 : 0 };
    });
  }

  return { actors, masks };
}

function pathFrom(segs) {
  return partialD(segs, segs.map(segLength), 1, true);
}

function invertProg(t0, dur, ease, frac) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (ease(m) < frac) lo = m; else hi = m;
  }
  return t0 + dur * hi;
}

// ---------- 输出 ----------

const groupOpacity = (t) => fmt(1 - prog(t, FADE.t0, FADE.dur, EASE.fade), 4);
const LAYERS = ['grid', 'fill', 'guides'];

const attrStr = (o) => Object.entries(o).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => `${k}="${v}"`).join(' ');

function centerBody() {
  return '<line x1="-6" y1="0" x2="6" y2="0"/><line x1="0" y1="-6" x2="0" y2="6"/><circle r="2.1" stroke="none"/>';
}

/** 时间 t 的完整画面（SVG 字符串）。width / height 为输出像素尺寸，viewBox 固定为 1920 × 1080。 */
export function frameSVG(t, { width = W, height = H } = {}) {
  const { actors, masks } = scene();
  const defs = masks.map((m) => `<mask id="${m.id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}">${m.items.map((it) => `<path ${attrStr({ ...it.attrs, ...it.dyn(t) })}/>`).join('')}</mask>`).join('');
  const groups = { grid: '', fill: '', guides: '' };
  for (const a of actors) {
    const at = attrStr({ ...a.attrs, ...a.dyn(t) });
    groups[a.layer] += a.tag === 'g' ? `<g ${at}>${centerBody()}</g>` : `<${a.tag} ${at}/>`;
  }
  const op = groupOpacity(t);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${W} ${H}">`
    + `<defs>${defs}</defs><rect width="${W}" height="${H}" fill="${PALETTE.bg}"/>`
    + `<g id="网格" opacity="${op}">${groups.grid}</g><g id="标志">${groups.fill}</g><g id="辅助线" opacity="${op}">${groups.guides}</g></svg>`;
}

/** 在页面中建立一次 DOM，之后每帧只更新属性（与 frameSVG 输出一致）。 */
export function mountScene(svgEl) {
  const NS = 'http://www.w3.org/2000/svg';
  const { actors, masks } = scene();
  svgEl.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svgEl.innerHTML = '';
  const mk = (tag, attrs) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, v);
    return e;
  };
  const defs = mk('defs', {});
  const maskEls = masks.map((m) => {
    const me = mk('mask', { id: m.id, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: W, height: H });
    const els = m.items.map((it) => { const e = mk(it.tag, it.attrs); me.append(e); return e; });
    defs.append(me);
    return els;
  });
  svgEl.append(defs, mk('rect', { width: W, height: H, fill: PALETTE.bg }));
  const gEls = { grid: mk('g', { id: '网格' }), fill: mk('g', { id: '标志' }), guides: mk('g', { id: '辅助线' }) };
  for (const l of LAYERS) svgEl.append(gEls[l]);
  const els = actors.map((a) => {
    const e = mk(a.tag, a.attrs);
    if (a.tag === 'g') e.innerHTML = centerBody();
    gEls[a.layer].append(e);
    return e;
  });
  return (t) => {
    masks.forEach((m, i) => m.items.forEach((it, j) => { for (const [k, v] of Object.entries(it.dyn(t))) maskEls[i][j].setAttribute(k, v); }));
    actors.forEach((a, i) => {
      for (const [k, v] of Object.entries(a.dyn(t))) {
        if (v === undefined || v === null) els[i].removeAttribute(k);
        else els[i].setAttribute(k, v);
      }
    });
    const op = groupOpacity(t);
    gEls.grid.setAttribute('opacity', op);
    gEls.guides.setAttribute('opacity', op);
  };
}

export { clamp01 };
