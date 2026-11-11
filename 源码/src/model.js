// 标志的参数化构建。所有尺寸以 x（线宽）为单位，取整到 0.25x；角度取整到 15° 的约数。
// 坐标原点：云朵底边与中轴的交点；y 向上。

import {
  RAD, pt, add, sub, scale, unit, dist, polar, angleAt,
  circleCircle, hLineCircle, closestTo,
  filletExternal, capInOut, tangentCircleAt,
  line, arc,
} from './geom.js';

export const PARAMS = {
  w: 1, // 线宽
  gap: 0.5, // G 与云朵底带之间的间隙
  // 云朵三瓣（外圆），内圆 = 外圆 − 1x
  L: { c: [-2.75, 3], R: 3 },
  T: {
    c: [0, 4.75], R: 3,
    inner: { c: [0, 4.5], r: 2.25 }, // 内圆下移 0.25x → 顶部 1x、右侧渐细
    tip: { at: 15, r: 3 }, // 收笔内弧：在内圆 15° 处相切换成 φ6x 弧
    cap: 0.25, // 收笔圆头
  },
  Rt: {
    c: [2.75, 3], R: 3, // 与左瓣以中轴镜像对称
    roll: { at: 45, r: 1.5 }, // 起笔外沿：在外圆 45° 处内切 φ3x 弧，向下收向笔尖
    taper: { at: 15, r: 3.5 }, // 起笔内沿：在内圆 15° 处相切换成 φ7x 弧
  },
  notch: 0.25, // 左瓣与顶瓣外侧凹角倒角
  joint: 0.25, // 左瓣与顶瓣内侧折角倒角（与外凹角同为 r 0.25x）
  G: {
    hook: { c: [-0.25, 2.5], R: 2, r: 1 }, // 上钩同心弧 φ4x / φ2x
    topCap: [1, 4], // 顶横圆头圆心
    stubCap: [-1.75, 2.25], // 左竖圆头圆心
    bowl: { c: [0, 2.25], R: 2.25, r: 1.25, end: -120 }, // 下碗同心弧 φ4.5x / φ2.5x，扫掠至 −120°
    midCap: [0, 2.25], // 中横圆头圆心
    corner: 0.5, // 中横右上圆角
    cap: 0.5, // 圆头半径
  },
};

const P2 = (a) => pt(a[0], a[1]);

export function buildModel(params = PARAMS, opts = {}) {
  // junction：左瓣 / 顶瓣交角倒角；corner：G 中横右上圆角；caps：圆头（否则为方头）；cuts：底带切口
  const { fillets = true, caps = true, cuts = true } = opts;
  const junction = opts.junction ?? fillets;
  const cornerOn = opts.corner ?? fillets;
  const p = params;
  const w = p.w;
  const base = 0;
  const band = base + w;

  // ---------- G ----------
  const G = p.G;
  const rc = G.cap;
  const hookC = P2(G.hook.c);
  const bowlC = P2(G.bowl.c);
  const bowlMid = (G.bowl.R + G.bowl.r) / 2;
  const termC = polar(bowlC, bowlMid, G.bowl.end); // 碗形末端圆头圆心
  const topCapC = P2(G.topCap);
  const stubCapC = P2(G.stubCap);
  const midCapC = P2(G.midCap);

  const gTop = [];
  {
    const stubOut = stubCapC.x - rc;
    const stubIn = stubCapC.x + rc;
    const topY = topCapC.y + rc;
    const botY = topCapC.y - rc;
    const hookStartOut = pt(stubOut, hookC.y);
    gTop.push(line(pt(stubOut, stubCapC.y), hookStartOut, { id: 'G.stub.out' }));
    gTop.push(arc(hookC, G.hook.R, 180, 90, true, { id: 'G.hook.R' }));
    gTop.push(line(pt(hookC.x, topY), pt(topCapC.x, topY), { id: 'G.top.top' }));
    if (caps) gTop.push(arc(topCapC, rc, 90, -90, true, { id: 'G.top.cap' }));
    else {
      gTop.push(line(pt(topCapC.x, topY), pt(topCapC.x + rc, topY), { id: 'G.top.butt1' }));
      gTop.push(line(pt(topCapC.x + rc, topY), pt(topCapC.x + rc, botY), { id: 'G.top.butt2' }));
      gTop.push(line(pt(topCapC.x + rc, botY), pt(topCapC.x, botY), { id: 'G.top.butt3' }));
    }
    gTop.push(line(pt(topCapC.x, botY), pt(hookC.x, botY), { id: 'G.top.bot' }));
    gTop.push(arc(hookC, G.hook.r, 90, 180, false, { id: 'G.hook.r' }));
    gTop.push(line(pt(stubIn, hookC.y), pt(stubIn, stubCapC.y), { id: 'G.stub.in' }));
    if (caps) gTop.push(arc(stubCapC, rc, 0, -180, true, { id: 'G.stub.cap' }));
    else {
      gTop.push(line(pt(stubIn, stubCapC.y), pt(stubIn, stubCapC.y - rc), { id: 'G.stub.butt1' }));
      gTop.push(line(pt(stubIn, stubCapC.y - rc), pt(stubOut, stubCapC.y - rc), { id: 'G.stub.butt2' }));
      gTop.push(line(pt(stubOut, stubCapC.y - rc), pt(stubOut, stubCapC.y), { id: 'G.stub.butt3' }));
    }
  }

  const gBowl = [];
  const midTop = midCapC.y + rc;
  const midBot = midCapC.y - rc;
  const cornerR = cornerOn ? G.corner : 0;
  const cornerC = pt(bowlC.x + G.bowl.R - G.corner, midTop - G.corner);
  const innerHit = hLineCircle(midBot, bowlC, G.bowl.r)[1]; // 中横下沿与碗内圆的尖角交点
  const outerEnd = polar(bowlC, G.bowl.R, G.bowl.end);
  const innerEnd = polar(bowlC, G.bowl.r, G.bowl.end);
  {
    if (cornerR > 0) {
      gBowl.push(line(pt(midCapC.x, midTop), pt(cornerC.x, midTop), { id: 'G.mid.top' }));
      gBowl.push(arc(cornerC, G.corner, 90, 0, true, { id: 'G.mid.corner' }));
      gBowl.push(arc(bowlC, G.bowl.R, 0, G.bowl.end, true, { id: 'G.bowl.R' }));
    } else {
      const sharp = hLineCircle(midTop, bowlC, G.bowl.R)[1];
      gBowl.push(line(pt(midCapC.x, midTop), sharp, { id: 'G.mid.top' }));
      gBowl.push(arc(bowlC, G.bowl.R, sharp, G.bowl.end, true, { id: 'G.bowl.R' }));
    }
    if (caps) {
      gBowl.push(arc(termC, rc, outerEnd, innerEnd, true, { id: 'G.bowl.cap' }));
    } else {
      // 方头：沿笔画前进方向延长 r
      const t = pt(Math.sin(G.bowl.end * RAD), -Math.cos(G.bowl.end * RAD));
      const o2 = add(outerEnd, scale(t, rc));
      const i2 = add(innerEnd, scale(t, rc));
      gBowl.push(line(outerEnd, o2, { id: 'G.bowl.butt1' }));
      gBowl.push(line(o2, i2, { id: 'G.bowl.butt2' }));
      gBowl.push(line(i2, innerEnd, { id: 'G.bowl.butt3' }));
    }
    gBowl.push(arc(bowlC, G.bowl.r, G.bowl.end, innerHit, false, { id: 'G.bowl.r' }));
    gBowl.push(line(innerHit, pt(midCapC.x, midBot), { id: 'G.mid.bot' }));
    if (caps) gBowl.push(arc(midCapC, rc, -90, -270, true, { id: 'G.mid.cap' }));
    else {
      gBowl.push(line(pt(midCapC.x, midBot), pt(midCapC.x - rc, midBot), { id: 'G.mid.butt1' }));
      gBowl.push(line(pt(midCapC.x - rc, midBot), pt(midCapC.x - rc, midTop), { id: 'G.mid.butt2' }));
      gBowl.push(line(pt(midCapC.x - rc, midTop), pt(midCapC.x, midTop), { id: 'G.mid.butt3' }));
    }
  }

  // ---------- 云朵 ----------
  const LC = P2(p.L.c), LR = p.L.R, Lr = p.L.R - w;
  const TC = P2(p.T.c), TR = p.T.R;
  const AC = P2(p.T.inner.c), Ar = p.T.inner.r;
  const RC = P2(p.Rt.c), RR = p.Rt.R, Rr = p.Rt.R - w;

  // 切口：G 轮廓向外等距 gap
  const cutL = { c: termC, r: rc + p.gap };
  const cutR = { c: bowlC, r: G.bowl.R + p.gap };
  const cutL0 = hLineCircle(base, cutL.c, cutL.r)[0];
  const cutL1 = hLineCircle(band, cutL.c, cutL.r)[0];
  const cutR0 = hLineCircle(base, cutR.c, cutR.r)[1];
  const cutR1 = hLineCircle(band, cutR.c, cutR.r)[1];

  // 左瓣 ∩ 顶瓣（外 / 内）
  const outerX = closestTo(circleCircle(LC, LR, TC, TR), pt(-2.7, 6.2));
  const innerX = closestTo(circleCircle(LC, Lr, AC, Ar), pt(-2.4, 5));
  const notch = filletExternal(LC, LR, TC, TR, p.notch, outerX);
  const joint = filletExternal(LC, Lr, AC, Ar, p.joint, innerX);

  // 顶瓣收笔
  const tipArc = tangentCircleAt(AC, Ar, p.T.tip.at, p.T.tip.r);
  const tipCap = capInOut(TC, TR, tipArc.c, tipArc.r, p.T.cap, polar(TC, TR - p.T.cap, -32));

  // 右瓣起笔
  const roll = tangentCircleAt(RC, RR, p.Rt.roll.at, p.Rt.roll.r);
  const taper = tangentCircleAt(RC, Rr, p.Rt.taper.at, p.Rt.taper.r);
  const tipR = closestTo(circleCircle(roll.c, roll.r, taper.c, taper.r), pt(3.3, 5.45));

  const cloud = [];
  cloud.push(line(cutL0, pt(LC.x, base), { id: 'C.base.L' }));
  if (junction) {
    cloud.push(arc(LC, LR, -90, notch.t1, true, { id: 'C.L.R' }));
    cloud.push(arc(notch.c, notch.r, notch.t1, notch.t2, false, { id: 'C.notch' }));
    cloud.push(arc(TC, TR, notch.t2, tipCap.tOut, true, { id: 'C.T.R' }));
  } else {
    cloud.push(arc(LC, LR, -90, outerX, true, { id: 'C.L.R' }));
    cloud.push(arc(TC, TR, outerX, tipCap.tOut, true, { id: 'C.T.R' }));
  }
  if (caps) {
    cloud.push(arc(tipCap.c, tipCap.r, tipCap.tOut, tipCap.tIn, true, { id: 'C.T.cap' }));
    cloud.push(arc(tipArc.c, tipArc.r, tipCap.tIn, tipArc.t, false, { id: 'C.T.tip' }));
  } else {
    cloud.push(line(tipCap.tOut, tipCap.tIn, { id: 'C.T.butt' }));
    cloud.push(arc(tipArc.c, tipArc.r, tipCap.tIn, tipArc.t, false, { id: 'C.T.tip' }));
  }
  if (junction) {
    cloud.push(arc(AC, Ar, tipArc.t, joint.t2, false, { id: 'C.T.r' }));
    cloud.push(arc(joint.c, joint.r, joint.t2, joint.t1, true, { id: 'C.joint' }));
    cloud.push(arc(LC, Lr, joint.t1, -90, false, { id: 'C.L.r' }));
  } else {
    cloud.push(arc(AC, Ar, tipArc.t, innerX, false, { id: 'C.T.r' }));
    cloud.push(arc(LC, Lr, innerX, -90, false, { id: 'C.L.r' }));
  }
  cloud.push(line(pt(LC.x, band), cutL1, { id: 'C.band.L' }));
  cloud.push(arc(cutL.c, cutL.r, cutL1, cutL0, false, { id: 'C.cut.L' }));

  const right = [];
  right.push(line(cutR0, pt(RC.x, base), { id: 'C.base.R' }));
  right.push(arc(RC, RR, -90, p.Rt.roll.at, false, { id: 'C.R.R' }));
  right.push(arc(roll.c, roll.r, roll.t, tipR, false, { id: 'C.R.roll' }));
  right.push(arc(taper.c, taper.r, tipR, taper.t, true, { id: 'C.R.taper' }));
  right.push(arc(RC, Rr, p.Rt.taper.at, -90, true, { id: 'C.R.r' }));
  right.push(line(pt(RC.x, band), cutR1, { id: 'C.band.R' }));
  right.push(arc(cutR.c, cutR.r, cutR1, cutR0, true, { id: 'C.cut.R' }));

  let cloudShapes = [
    { id: 'cloud', name: '云朵主体', color: 'primary', segs: cloud },
    { id: 'right', name: '云朵右瓣', color: 'primary', segs: right },
  ];
  if (!cuts) {
    // 切口之前：底带连通，云朵是一条完整笔画
    const idx = cloud.findIndex((s) => s.id === 'C.band.L');
    const full = cloud.slice(1, idx);
    full.push(line(pt(LC.x, band), pt(RC.x, band), { id: 'C.band' }));
    full.push(arc(RC, Rr, -90, p.Rt.taper.at, false, { id: 'C.R.r' }));
    full.push(arc(taper.c, taper.r, taper.t, tipR, false, { id: 'C.R.taper' }));
    full.push(arc(roll.c, roll.r, tipR, roll.t, true, { id: 'C.R.roll' }));
    full.push(arc(RC, RR, p.Rt.roll.at, -90, true, { id: 'C.R.R' }));
    full.push(line(pt(RC.x, base), pt(LC.x, base), { id: 'C.base' }));
    cloudShapes = [{ id: 'cloud', name: '云朵', color: 'primary', segs: full }];
  }

  return {
    params: p,
    shapes: [
      ...cloudShapes,
      { id: 'gTop', name: 'G 上钩', color: 'secondary', segs: gTop },
      { id: 'gBowl', name: 'G 下碗', color: 'secondary', segs: gBowl },
    ],
    pts: {
      LC, TC, AC, RC, hookC, bowlC, termC, topCapC, stubCapC, midCapC, cornerC,
      outerX, innerX, tipR, innerHit, cutL0, cutL1, cutR0, cutR1,
    },
    parts: { notch, joint, tipArc, tipCap, roll, taper, cutL, cutR, bowlMid, outerEnd, innerEnd },
    dims: { LR, Lr, TR, Ar, RR, Rr, base, band },
  };
}
