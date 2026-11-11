// SVG 输出工具：把 x 单位的几何转成画布坐标，生成可在 Figma / Illustrator 中编辑的路径。

import { arcSweep, polar, segStart, segEnd } from './geom.js';

export const fmt = (n, d = 3) => {
  const v = Math.abs(n) < 1e-9 ? 0 : n;
  return String(+v.toFixed(d));
};

/** 画布坐标系：S = 每 x 的画布单位，(ox, oy) = 原点（中轴 × 底边）在画布中的位置。 */
export const makeFrame = (S, ox, oy) => ({
  S, ox, oy,
  X: (u) => ox + u * S,
  Y: (h) => oy - h * S,
  P: (p) => [ox + p.x * S, oy - p.y * S],
  L: (v) => v * S,
});

/** 闭合轮廓 → SVG path data。圆弧拆成不大于 90° 的片段，导入设计软件时最稳定。 */
export function pathD(segs, F, d = 3) {
  const out = [];
  const s0 = F.P(segStart(segs[0]));
  out.push(`M${fmt(s0[0], d)} ${fmt(s0[1], d)}`);
  for (const s of segs) {
    if (s.kind === 'line') {
      const e = F.P(s.b);
      out.push(`L${fmt(e[0], d)} ${fmt(e[1], d)}`);
      continue;
    }
    const sw = arcSweep(s);
    const n = Math.max(1, Math.ceil(sw / 90 - 1e-9));
    const r = fmt(F.L(s.r), d);
    // y 轴翻转后视觉旋转方向不变：数学坐标顺时针 = 屏幕顺时针 = SVG sweep 1
    const sweepFlag = s.cw ? 1 : 0;
    for (let i = 1; i <= n; i++) {
      const ang = s.a0 + (s.cw ? -1 : 1) * (sw * i) / n;
      const e = F.P(i === n ? segEnd(s) : polar(s.c, s.r, ang));
      out.push(`A${r} ${r} 0 0 ${sweepFlag} ${fmt(e[0], d)} ${fmt(e[1], d)}`);
    }
  }
  out.push('Z');
  return out.join('');
}

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function attrs(o) {
  return Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== null && v !== false)
    .map(([k, v]) => `${k}="${esc(typeof v === 'number' ? fmt(v) : v)}"`)
    .join(' ');
}

export const el = (tag, a = {}, body = null) =>
  body === null ? `<${tag} ${attrs(a)}/>` : `<${tag} ${attrs(a)}>${body}</${tag}>`;
