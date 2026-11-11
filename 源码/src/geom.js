// 平面几何基础：所有构建都只用直线与正圆。
// 坐标单位为 x，数学坐标系（y 向上），角度单位为度、逆时针为正。

export const RAD = Math.PI / 180;
export const EPS = 1e-9;

export const pt = (x, y) => ({ x, y });
export const add = (a, b) => pt(a.x + b.x, a.y + b.y);
export const sub = (a, b) => pt(a.x - b.x, a.y - b.y);
export const scale = (a, k) => pt(a.x * k, a.y * k);
export const dot = (a, b) => a.x * b.x + a.y * b.y;
export const cross = (a, b) => a.x * b.y - a.y * b.x;
export const len = (a) => Math.hypot(a.x, a.y);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const unit = (a) => scale(a, 1 / len(a));
export const lerp = (a, b, t) => pt(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
export const polar = (c, r, deg) => pt(c.x + r * Math.cos(deg * RAD), c.y + r * Math.sin(deg * RAD));
export const angleAt = (c, p) => Math.atan2(p.y - c.y, p.x - c.x) / RAD;
export const norm360 = (a) => ((a % 360) + 360) % 360;

/** 两圆交点（0–2 个）。 */
export function circleCircle(c1, r1, c2, r2) {
  const d = dist(c1, c2);
  if (d < EPS) return [];
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const h2 = r1 * r1 - a * a;
  if (h2 < -1e-9) return [];
  const h = Math.sqrt(Math.max(0, h2));
  const u = scale(sub(c2, c1), 1 / d);
  const m = add(c1, scale(u, a));
  const n = pt(-u.y, u.x);
  return [add(m, scale(n, h)), sub(m, scale(n, h))];
}

/** 水平线 y = k 与圆的交点，按 x 从小到大。 */
export function hLineCircle(k, c, r) {
  const dy = k - c.y;
  const s = r * r - dy * dy;
  if (s < -1e-12) return [];
  const dx = Math.sqrt(Math.max(0, s));
  return [pt(c.x - dx, k), pt(c.x + dx, k)];
}

/** 竖直线 x = k 与圆的交点，按 y 从小到大。 */
export function vLineCircle(k, c, r) {
  const dx = k - c.x;
  const s = r * r - dx * dx;
  if (s < -1e-12) return [];
  const dy = Math.sqrt(Math.max(0, s));
  return [pt(k, c.y - dy), pt(k, c.y + dy)];
}

export const closestTo = (list, ref) =>
  list.reduce((best, p) => (best === null || dist(p, ref) < dist(best, ref) ? p : best), null);

/**
 * 两圆之间的倒角圆：与两圆都外切，半径 rf，取最靠近 near 的解。
 * 返回倒角圆心与两个切点。
 */
export function filletExternal(c1, r1, c2, r2, rf, near) {
  const f = closestTo(circleCircle(c1, r1 + rf, c2, r2 + rf), near);
  return {
    c: f,
    r: rf,
    t1: add(c1, scale(unit(sub(f, c1)), r1)),
    t2: add(c2, scale(unit(sub(f, c2)), r2)),
  };
}

/** 端头圆：与外圆内切、与内圆外切，半径 rc，取最靠近 near 的解。 */
export function capInOut(cOut, rOut, cIn, rIn, rc, near) {
  const f = closestTo(circleCircle(cOut, rOut - rc, cIn, rIn + rc), near);
  return {
    c: f,
    r: rc,
    tOut: add(cOut, scale(unit(sub(f, cOut)), rOut)),
    tIn: add(cIn, scale(unit(sub(f, cIn)), rIn)),
  };
}

/**
 * 在圆 (c, r) 上角度 at 处作内切圆，新半径 r2。
 * r2 > r 时新圆包住原圆，r2 < r 时新圆在原圆内侧；两圆在切点处共用切线。
 */
export function tangentCircleAt(c, r, at, r2) {
  const dir = polar(pt(0, 0), 1, at);
  return { c: add(c, scale(dir, r - r2)), r: r2, t: add(c, scale(dir, r)) };
}

// ---------- 轮廓段 ----------
// 直线段 { kind:'line', a, b }
// 圆弧段 { kind:'arc', c, r, a0, a1, cw }  cw = 顺时针（数学坐标系中角度递减）

export const line = (a, b, meta = {}) => ({ kind: 'line', a, b, ...meta });

export function arc(c, r, from, to, cw, meta = {}) {
  const a0 = typeof from === 'number' ? from : angleAt(c, from);
  const a1 = typeof to === 'number' ? to : angleAt(c, to);
  return { kind: 'arc', c, r, a0, a1, cw, ...meta };
}

export function arcSweep(s) {
  const raw = s.cw ? s.a0 - s.a1 : s.a1 - s.a0;
  const sw = norm360(raw);
  return sw < 1e-9 ? 360 : sw;
}

export const segStart = (s) => (s.kind === 'line' ? s.a : polar(s.c, s.r, s.a0));
export const segEnd = (s) => (s.kind === 'line' ? s.b : polar(s.c, s.r, s.a1));

export function segPointAt(s, t) {
  if (s.kind === 'line') return lerp(s.a, s.b, t);
  const sw = arcSweep(s);
  return polar(s.c, s.r, s.a0 + (s.cw ? -1 : 1) * sw * t);
}

export function segLength(s) {
  return s.kind === 'line' ? dist(s.a, s.b) : (arcSweep(s) * RAD) * s.r;
}

/** 点到轮廓段的最短距离。 */
export function distToSeg(p, s) {
  if (s.kind === 'line') {
    const d = sub(s.b, s.a);
    const L2 = dot(d, d);
    const t = L2 < EPS ? 0 : Math.max(0, Math.min(1, dot(sub(p, s.a), d) / L2));
    return dist(p, add(s.a, scale(d, t)));
  }
  const sw = arcSweep(s);
  const ang = angleAt(s.c, p);
  const rel = s.cw ? norm360(s.a0 - ang) : norm360(ang - s.a0);
  if (rel <= sw) return Math.abs(dist(p, s.c) - s.r);
  return Math.min(dist(p, segStart(s)), dist(p, segEnd(s)));
}

/** 按弧长采样整条闭合轮廓。 */
export function sampleLoop(segs, step = 0.01) {
  const out = [];
  for (const s of segs) {
    const n = Math.max(2, Math.ceil(segLength(s) / step));
    for (let i = 0; i < n; i++) out.push(segPointAt(s, i / n));
  }
  return out;
}

/** 检查闭合轮廓首尾相接（返回最大断口）。 */
export function loopGap(segs) {
  let worst = 0;
  for (let i = 0; i < segs.length; i++) {
    const a = segEnd(segs[i]);
    const b = segStart(segs[(i + 1) % segs.length]);
    worst = Math.max(worst, dist(a, b));
  }
  return worst;
}

/** 相邻段在接点处的切线夹角（度），0 表示相切平滑。 */
export function segTangent(s, atEnd) {
  if (s.kind === 'line') return unit(sub(s.b, s.a));
  const ang = atEnd ? s.a1 : s.a0;
  const r = polar(pt(0, 0), 1, ang);
  return s.cw ? pt(r.y, -r.x) : pt(-r.y, r.x);
}

export function jointAngles(segs) {
  return segs.map((s, i) => {
    const n = segs[(i + 1) % segs.length];
    const t1 = segTangent(s, true);
    const t2 = segTangent(n, false);
    return Math.atan2(cross(t1, t2), dot(t1, t2)) / RAD;
  });
}

/** 多边形有符号面积（采样近似）。 */
export function loopArea(segs) {
  const p = sampleLoop(segs, 0.005);
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length];
    a += p[i].x * q.y - q.x * p[i].y;
  }
  return a / 2;
}
