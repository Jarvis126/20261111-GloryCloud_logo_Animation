// 构建目录：把几何模型整理成可绘制的辅助元素（正圆、圆心、切点、角度、关键线、尺寸链、细节）。

import { buildModel, PARAMS } from './model.js';
import { pt, polar, dist, angleAt, segEnd, jointAngles, segStart } from './geom.js';

export const STEPS = [
  { n: 1, title: '网格与基准', text: '建立 1x 方格网格（0.25x 细分），以底边为基线、竖直中轴为对称轴，外框定为 11.5x × 7.75x。' },
  { n: 2, title: '三圆定云形', text: '三个 φ6x 等圆构成云形：左右两圆圆心 (±2.75x, 3x) 镜像对称并与基线相切，顶圆圆心在中轴 4.75x 处。' },
  { n: 3, title: '内圆定线宽', text: '左右两瓣作同心内圆 φ4x 得到 1x 线宽，顶瓣内圆 φ4.5x 圆心下移 0.25x，让顶部保持 1x、向右逐渐变细。' },
  { n: 4, title: '起笔与收笔', text: '顶瓣在内圆 15° 处相切换成 φ6x 弧并以 φ0.5x 圆头收笔，右瓣外沿在 45° 处内切 φ3x 弧、内沿在 15° 处换成 φ7x 弧，两弧交成尖角起笔。' },
  { n: 5, title: 'G 的骨架', text: '上钩为 φ4x / φ2x 同心弧，下碗为 φ4.5x / φ2.5x 同心弧并扫掠至 −120°，笔端统一为 φ1x 圆头。' },
  { n: 6, title: '间隙、倒角与上色', text: '底带以 0.5x 等宽间隙绕开 G，左瓣与顶瓣交角统一 r 0.25x 倒角，最后填入主色 #1CB1C8 与辅色 #34C724。' },
];

const fmtX = (v) => {
  const s = String(+v.toFixed(3));
  return s === '1' ? '1x' : `${s}x`;
};
export const phi = (r) => `φ${fmtX(2 * r)}`;
export const xv = fmtX;

export function buildConstruction(params = PARAMS) {
  const model = buildModel(params);
  const base = buildModel(params, { fillets: false, caps: false });
  const uncut = buildModel(params, { cuts: false, junction: false });
  const p = model.params;
  const P = model.pts;
  const Q = model.parts;
  const G = p.G;
  const mid = Q.bowlMid;

  // ---------- 正圆 ----------
  // la：φ 标注所在角度；lr：标注离圆周的径向偏移（x）；group：分类
  // la / lr：φ 标注放在该圆实际用到的弧段旁（角度、径向偏移，单位 x）
  const circles = [
    { id: 'L', step: 2, group: 'lobe', c: P.LC, r: p.L.R, name: '左瓣外圆', la: 200, lr: 0.32 },
    { id: 'R', step: 2, group: 'lobe', c: P.RC, r: p.Rt.R, name: '右瓣外圆', la: -20, lr: 0.32 },
    { id: 'T', step: 2, group: 'lobe', c: P.TC, r: p.T.R, name: '顶瓣外圆', la: 118, lr: 0.3 },
    { id: 'Li', step: 3, group: 'inner', c: P.LC, r: p.L.R - p.w, name: '左瓣内圆', la: 228, lr: -0.34 },
    { id: 'Ri', step: 3, group: 'inner', c: P.RC, r: p.Rt.R - p.w, name: '右瓣内圆', la: -48, lr: -0.34 },
    { id: 'Ti', step: 3, group: 'inner', c: P.AC, r: p.T.inner.r, name: '顶瓣内圆（下移 0.25x）', la: 118, lr: -0.32 },
    { id: 'Tt', step: 4, group: 'taper', c: Q.tipArc.c, r: Q.tipArc.r, name: '顶瓣收笔弧', la: -9, lr: -0.36 },
    { id: 'Tc', step: 4, group: 'cap', c: Q.tipCap.c, r: Q.tipCap.r, name: '顶瓣收笔圆头', la: -70, lr: 0.24 },
    { id: 'Rs', step: 4, group: 'taper', c: Q.roll.c, r: Q.roll.r, name: '右瓣起笔外弧', la: 58, lr: 0.3 },
    { id: 'Rt', step: 4, group: 'taper', c: Q.taper.c, r: Q.taper.r, name: '右瓣起笔内弧', la: 33, lr: -0.36 },
    { id: 'Ho', step: 5, group: 'g', c: P.hookC, r: G.hook.R, name: 'G 上钩外弧', la: 150, lr: 0.32 },
    { id: 'Hi', step: 5, group: 'g', c: P.hookC, r: G.hook.r, name: 'G 上钩内弧', la: 128, lr: -0.36 },
    { id: 'Bo', step: 5, group: 'g', c: P.bowlC, r: G.bowl.R, name: 'G 下碗外弧', la: -16, lr: 0.34 },
    { id: 'Bi', step: 5, group: 'g', c: P.bowlC, r: G.bowl.r, name: 'G 下碗内弧', la: -112, lr: -0.28 },
    { id: 'Bm', step: 5, group: 'guide', c: P.bowlC, r: mid, name: 'G 下碗中线（圆头圆心轨迹）', noLabel: true },
    { id: 'Ct', step: 5, group: 'cap', c: P.topCapC, r: G.cap, name: '顶横圆头', noLabel: true },
    { id: 'Cs', step: 5, group: 'cap', c: P.stubCapC, r: G.cap, name: '左竖圆头', noLabel: true },
    { id: 'Cm', step: 5, group: 'cap', c: P.midCapC, r: G.cap, name: '中横圆头', noLabel: true },
    { id: 'Ce', step: 5, group: 'cap', c: P.termC, r: G.cap, name: '下碗末端圆头', noLabel: true },
    { id: 'Ck', step: 5, group: 'cap', c: P.cornerC, r: G.corner, name: '中横右上圆角', noLabel: true },
    { id: 'Kl', step: 6, group: 'cut', c: Q.cutL.c, r: Q.cutL.r, name: '左切口（末端圆头外扩 0.5x）', la: 150, lr: 0.28 },
    { id: 'Kr', step: 6, group: 'cut', c: Q.cutR.c, r: Q.cutR.r, name: '右切口（碗外弧外扩 0.5x）', la: -21, lr: 0.3 },
    { id: 'Fn', step: 6, group: 'fillet', c: Q.notch.c, r: Q.notch.r, name: '外凹角倒角', noLabel: true },
    { id: 'Fj', step: 6, group: 'fillet', c: Q.joint.c, r: Q.joint.r, name: '内折角倒角', noLabel: true },
  ].map((o) => ({ ...o, label: o.noLabel ? null : phi(o.r) }));

  // ---------- 圆心 ----------
  const centers = [];
  for (const c of circles) {
    const hit = centers.find((k) => dist(k.p, c.c) < 1e-6);
    if (hit) { hit.of.push(c.id); hit.step = Math.min(hit.step, c.step); }
    else centers.push({ p: c.c, of: [c.id], step: c.step, onGrid: onGrid(c.c) });
  }

  // ---------- 切点与尖角交点（由轮廓自动得出） ----------
  const joints = [];
  for (const sh of model.shapes) {
    const ang = jointAngles(sh.segs);
    sh.segs.forEach((s, i) => {
      const next = sh.segs[(i + 1) % sh.segs.length];
      const q = segEnd(s);
      const sharp = Math.abs(ang[i]) > 0.01;
      if (!sharp && s.kind === 'line' && next.kind === 'line') return;
      joints.push({ p: q, kind: sharp ? 'corner' : 'tangent', shape: sh.id, a: s.id, b: next.id, turn: ang[i], step: jointStep(s.id, next.id) });
    });
  }

  // ---------- 角度标注 ----------
  // rays：两条边线的长度（x）；lr / lm：标注位置
  const angles = [
    { id: 'bowl', step: 5, c: P.bowlC, r: 0.62, a0: 0, a1: G.bowl.end, label: `${-G.bowl.end}°`, rays: [G.bowl.R, mid], lr: 0.86, lm: -64 },
    { id: 'tTip', step: 4, c: P.AC, r: 1.62, a0: 0, a1: p.T.tip.at, label: `${p.T.tip.at}°`, rays: [p.T.inner.r, p.T.inner.r], lr: 1.88, lm: 6 },
    { id: 'rRoll', step: 4, c: P.RC, r: 0.72, a0: 0, a1: p.Rt.roll.at, label: `${p.Rt.roll.at}°`, rays: [p.Rt.R, p.Rt.R], lr: 0.98, lm: 30 },
    { id: 'rTaper', step: 4, c: P.RC, r: 1.3, a0: 0, a1: p.Rt.taper.at, label: `${p.Rt.taper.at}°`, rays: [0, p.Rt.R - p.w], lr: 1.55, lm: 7 },
  ];
  const capAng = angleAt(P.TC, Q.tipCap.c);
  const tipJoint = joints.find((j) => j.a === 'C.R.roll');
  const tipAngle = 180 - Math.abs(tipJoint.turn);
  const innerJoint = joints.find((j) => j.a === 'G.bowl.r');
  const innerAngle = 180 - Math.abs(innerJoint.turn);

  // ---------- 关键线（网格法中加深显示） ----------
  const hLines = [
    { h: 0, name: '基线' }, { h: 1, name: '底带内沿' }, { h: G.midCap[1] - G.cap, name: '中横下沿' },
    { h: G.midCap[1], name: '下碗圆心 / 中横中线' }, { h: G.midCap[1] + G.cap, name: '中横上沿' },
    { h: p.L.c[1], name: '左右瓣圆心' }, { h: G.topCap[1] - G.cap, name: '顶横下沿' }, { h: G.topCap[1] + G.cap, name: '顶横上沿' },
    { h: p.T.c[1], name: '顶瓣圆心' }, { h: p.L.c[1] + p.L.R, name: '左右瓣顶点' }, { h: p.T.c[1] + p.T.R, name: '顶点' },
  ];
  const vLines = [
    { u: 0, name: '中轴' }, { u: p.L.c[0], name: '左瓣圆心' }, { u: p.Rt.c[0], name: '右瓣圆心' },
    { u: p.L.c[0] - p.L.R, name: '左端' }, { u: p.Rt.c[0] + p.Rt.R, name: '右端' },
    { u: G.stubCap[0] - G.cap, name: '左竖外沿' }, { u: G.stubCap[0] + G.cap, name: '左竖内沿' },
    { u: G.hook.c[0], name: '上钩圆心' }, { u: G.topCap[0], name: '顶横圆头圆心' }, { u: G.topCap[0] + G.cap, name: '顶横末端' },
    { u: G.bowl.c[0] + G.bowl.R, name: '下碗右缘' },
  ];

  // ---------- 尺寸链 ----------
  const bb = { x0: p.L.c[0] - p.L.R, x1: p.Rt.c[0] + p.Rt.R, y0: 0, y1: p.T.c[1] + p.T.R };
  const chains = [
    { id: 'w', dir: 'h', at: -1.0, ticks: [bb.x0, p.L.c[0], 0, p.Rt.c[0], bb.x1], from: 0 },
    { id: 'W', dir: 'h', at: -1.75, ticks: [bb.x0, bb.x1], from: 0, total: true },
    { id: 'h', dir: 'v', at: bb.x1 + 1.0, ticks: [0, 1, p.L.c[1], p.T.c[1], bb.y1], from: bb.x1 },
    { id: 'H', dir: 'v', at: bb.x1 + 1.75, ticks: [0, bb.y1], from: bb.x1, total: true },
    { id: 'gv', dir: 'v', at: -3.05, ticks: [0, G.midCap[1] - G.cap, G.midCap[1] + G.cap, G.topCap[1] - G.cap, G.topCap[1] + G.cap], from: null, side: -1 },
    { id: 'gh', dir: 'h', at: 5.02, ticks: [G.stubCap[0] - G.cap, G.stubCap[0] + G.cap, G.hook.c[0], G.topCap[0], G.topCap[0] + G.cap, G.bowl.c[0] + G.bowl.R], from: null, side: 1 },
  ];
  const strokeMarks = [
    { a: pt(bb.x0, p.L.c[1]), b: pt(bb.x0 + p.w, p.L.c[1]), label: '线宽 1x' },
    { a: pt(0, bb.y1 - p.w), b: pt(0, bb.y1), label: '1x' },
    { a: pt(-2.32, 0), b: pt(-2.32, 1), label: '1x' },
  ];
  // 间隙：沿切口圆心方向量取
  const gapDir = (c, toward) => angleAt(c, toward);
  const gapL = gapDir(Q.cutL.c, pt(P.cutL0.x * 0.5 + P.cutL1.x * 0.5, 0.5));
  const gapR = gapDir(Q.cutR.c, pt(P.cutR0.x * 0.5 + P.cutR1.x * 0.5, 0.5));
  const gapMarks = [
    { a: polar(Q.cutL.c, G.cap, gapL), b: polar(Q.cutL.c, Q.cutL.r, gapL), label: `间隙 ${xv(p.gap)}` },
    { a: polar(Q.cutR.c, G.bowl.R, gapR), b: polar(Q.cutR.c, Q.cutR.r, gapR), label: `间隙 ${xv(p.gap)}` },
  ];

  // ---------- 细节放大 ----------
  const tc = Q.tipCap.c;
  const gapMid = polar(Q.cutL.c, G.cap + p.gap / 2, gapL);
  const details = [
    {
      id: 1, title: '交接倒角', c: pt(-2.6, 5.66), r: 0.86, badge: 165,
      notes: ['外凹角 r 0.25x', '内折角 r 0.25x', '倒角圆与两圆外切'],
      labels: [{ p: add2(Q.notch.c, 0.47, 0.06), t: 'r 0.25x' }, { p: add2(Q.joint.c, -0.5, -0.04), t: 'r 0.25x' }],
    },
    {
      id: 2, title: '顶瓣收笔', c: pt(2.42, 3.5), r: 0.6, badge: -25,
      notes: ['圆头 r 0.25x', `圆心位于 −${Math.abs(capAng).toFixed(1)}°`, '与外圆内切、收笔弧外切'],
      labels: [{ p: add2(tc, 0.0, -0.36), t: 'r 0.25x' }],
    },
    {
      id: 3, title: '右瓣起笔', c: pt(3.62, 5.3), r: 0.6, badge: -40,
      notes: ['φ3x 外弧 × φ7x 内弧', `尖角 ${tipAngle.toFixed(1)}°`, '有意保留的尖角交点'],
      labels: [{ p: add2(P.tipR, 0.42, -0.06), t: `${tipAngle.toFixed(1)}°` }],
    },
    {
      id: 4, title: '等宽间隙', c: pt(-1.42, 0.62), r: 0.76, badge: 250,
      notes: ['间隙恒为 0.5x', '切口 φ2x 与圆头同心', '切口两角为有意尖角'],
      labels: [{ p: add2(gapMid, -0.05, 0.22), t: '0.5x' }],
    },
  ];

  return {
    model, base, uncut, params: p, circles, centers, joints, angles, hLines, vLines, chains,
    strokeMarks, gapMarks, details, bb,
    derived: { capAng, tipAngle, innerAngle, tipPoint: P.tipR, joint: Q.joint, notch: Q.notch },
  };
}

const add2 = (p, dx, dy) => pt(p.x + dx, p.y + dy);

function onGrid(c) {
  const q = (v) => Math.abs(v * 4 - Math.round(v * 4)) < 1e-9;
  return q(c.x) && q(c.y);
}

function jointStep(a, b) {
  const s = a + ' ' + b;
  if (/cut|band|base/.test(s)) return 6;
  if (/notch|joint/.test(s)) return 6;
  if (/^G\.|\sG\./.test(s)) return 5;
  if (/cap|tip|roll|taper/.test(s)) return 4;
  return 3;
}

export { segStart };
