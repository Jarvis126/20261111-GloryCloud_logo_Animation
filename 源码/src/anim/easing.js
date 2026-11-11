// 三次贝塞尔缓动（与 CSS cubic-bezier 相同的求解方式）

export function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t) => ((ax * t + bx) * t + cx) * t;
  const sy = (t) => ((ay * t + by) * t + cy) * t;
  const dx = (t) => (3 * ax * t + 2 * bx) * t + cx;
  const solve = (x) => {
    let t = x;
    for (let i = 0; i < 8; i++) {
      const e = sx(t) - x;
      if (Math.abs(e) < 1e-7) return t;
      const d = dx(t);
      if (Math.abs(d) < 1e-7) break;
      t -= e / d;
    }
    let lo = 0, hi = 1;
    t = x;
    while (lo < hi) {
      const v = sx(t);
      if (Math.abs(v - x) < 1e-7) return t;
      if (x > v) lo = t; else hi = t;
      t = (lo + hi) / 2;
      if (hi - lo < 1e-7) break;
    }
    return t;
  };
  return (x) => (x <= 0 ? 0 : x >= 1 ? 1 : sy(solve(x)));
}

export const EASE = {
  draw: bezier(0.5, 0, 0.12, 1), // 画圆：利落起笔、长尾收笔
  trace: bezier(0.65, 0, 0.35, 1), // 描轮廓：匀称的慢起慢收
  shoot: bezier(0.16, 1, 0.3, 1), // 辅助线射入：快出慢收
  fill: bezier(0.55, 0.05, 0.25, 1), // 填色生长
  fade: bezier(0.4, 0, 0.2, 1),
  pop: bezier(0.34, 1.56, 0.64, 1), // 圆心与切点弹出：轻微回弹
};

export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** 时间 t 在区间 [t0, t0 + dur] 内的缓动进度。 */
export const prog = (t, t0, dur, ease = EASE.draw) => ease(clamp01((t - t0) / dur));

export function mixColor(a, b, k) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (s) => Math.round(((pa >> s) & 255) * (1 - k) + ((pb >> s) & 255) * k);
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1).toUpperCase()}`;
}
