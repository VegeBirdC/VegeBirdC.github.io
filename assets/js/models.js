/* models.js — every paper object of the site: fold programs for PAPER.Sheet and analytic PAPER.Deform models */
(function () {
  'use strict';
  const G = PAPER.geo;
  const M = (window.MODELS = {});
  const PI = Math.PI;

  // ---------------------------------------------------------------- helpers
  // fold lines given on the *flat* sheet along a strip-like chain: converts each to the state frame by
  // reflecting through the earlier (completed) folds, and picks the side holding `far` (a flat point)
  M.chain = function (list, far) {
    const steps = [], done = [];
    for (const f of list) {
      let a = [f.line[0], f.line[1]], b = [f.line[2], f.line[3]], p = far.slice();
      for (const L of done) {
        if (G.sideOf(L.L, a[0], a[1]) * L.s > -1e-6) a = G.reflect(L.L, a);
        if (G.sideOf(L.L, b[0], b[1]) * L.s > -1e-6) b = G.reflect(L.L, b);
        if (G.sideOf(L.L, p[0], p[1]) * L.s > 0) p = G.reflect(L.L, p);
      }
      const L = G.lineOf([a[0], a[1], b[0], b[1]]);
      const s = G.sideOf(L, p[0], p[1]) > 0 ? 1 : -1;
      steps.push({ folds: [{ line: [a[0], a[1], b[0], b[1]], move: s > 0 ? 'left' : 'right', dir: f.dir || 'v', angle: f.angle }] });
      if (f.angle == null || Math.abs(f.angle - PI) < 1e-6) done.push({ L, s });
    }
    return steps;
  };

  // ---------------------------------------------------------------- fold programs (landscape sheet w×h centred)
  // classic dart, nose → +x, the print stays on top of the wings
  M.plane = function (w, h) {
    const hw = w / 2, hh = h / 2, x2 = hw - hh / Math.tan(PI / 8);
    const top = (f) => G.centroid(f.poly)[1] > 0, bot = (f) => G.centroid(f.poly)[1] < 0;
    const wing = [hw, -hh * 0.03, -hw, -hh * 0.27];
    return [
      { folds: [{ line: [hw, 0, hw - hh, hh], move: 'right', dir: 'm' }, { line: [hw, 0, hw - hh, -hh], move: 'left', dir: 'm' }] },
      { folds: [{ line: [hw, 0, x2, hh], move: 'right', dir: 'm' }, { line: [hw, 0, x2, -hh], move: 'left', dir: 'm' }] },
      { folds: [{ line: [-hw, 0, hw, 0], move: 'left', dir: 'v' }] },
      { folds: [{ line: wing, move: 'left', dir: 'v', angle: PI / 2, only: top }, { line: wing, move: 'left', dir: 'm', angle: PI / 2, only: bot }] },
    ];
  };
  // pose that turns the folded plane (lying on its side) into flight attitude: keel down, nose +x
  M.planePose = { rx: -PI / 2 };

  // letter fold: right panel in, then left panel over it (brochure cover = back of the left panel)
  M.trifold = function (w, h) {
    const a = w / 6;
    return [
      { folds: [{ line: [a, -h, a, h], move: 'right', dir: 'v' }] },
      { folds: [{ line: [-a, h, -a, -h], move: 'right', dir: 'v' }] },
    ];
  };
  // zig-zag in three panels, both creases at angle ang
  M.zfold = function (w, h, ang) {
    const a = w / 6;
    return [{ folds: [{ line: [a, -h, a, h], move: 'right', dir: 'm', angle: ang }, { line: [-a, h, -a, -h], move: 'right', dir: 'v', angle: ang }] }];
  };
  // tent card: folded along the horizontal middle
  M.tent = function (w, h, ang) { return [{ folds: [{ line: [-w, 0, w, 0], move: 'left', dir: 'm', angle: ang }] }]; };
  // envelope from a diamond (polys supplied by M.envelopePolys): sides, bottom, then the top flap
  M.envelopePolys = (r) => [[[0, -r], [r, 0], [0, r], [-r, 0]]];
  M.envelope = function (r) {
    const s = 0.5 * r, b = 0.44 * r, t = 0.42 * r;
    return [
      { folds: [{ line: [-s, -r, -s, r], move: 'left', dir: 'v' }, { line: [s, r, s, -r], move: 'left', dir: 'v' }] },
      { folds: [{ line: [r, -b, -r, -b], move: 'left', dir: 'v' }] },
      { folds: [{ line: [-r, t, r, t], move: 'left', dir: 'v' }] },
    ];
  };
  // lightning bolt from a strip (two flat folds that zig-zag it in the plane)
  M.bolt = function (w, h) {
    const hw = w / 2;
    const ln = (x, deg) => { const a = (deg * PI) / 180, d = h; return [x - Math.cos(a) * d, -Math.sin(a) * d, x + Math.cos(a) * d, Math.sin(a) * d]; };
    return M.chain([{ line: ln(-hw * 0.3, 66), dir: 'v' }, { line: ln(hw * 0.22, 66), dir: 'm' }], [hw, 0]);
  };
  // closed triangle loop from a strip: three folds at 60°
  M.loop = function (w, h, seg) {
    const hw = w / 2, out = [];
    for (let i = 0; i < 3; i++) {
      const x = -hw + seg * (i + 1), a = (i % 2 ? -1 : 1) * PI / 3;
      out.push({ line: [x - Math.cos(a) * h, -Math.sin(a) * h, x + Math.cos(a) * h, Math.sin(a) * h], dir: i % 2 ? 'v' : 'v' });
    }
    return M.chain(out, [hw, 0]);
  };

  // random generative folds (AIGC): every step folds through the middle of whatever paper is there
  M.random = function (w, h, seed, n) {
    const R = PAPER.rng(seed), steps = [];
    for (let k = 0; k < n; k++) {
      const s = new PAPER.Sheet({ w, h, steps, noMesh: true });
      let cx = 0, cy = 0, A = 0;
      for (const f of s.facets) { const p = s.statePoly(f), a = Math.abs(G.area(p)), c = G.centroid(p); cx += c[0] * a; cy += c[1] * a; A += a; }
      cx /= A; cy /= A;
      const ang = R() * PI, off = (R() - 0.5) * Math.min(w, h) * 0.18;
      const dx = Math.cos(ang), dy = Math.sin(ang), px = cx - dy * off, py = cy + dx * off;
      const last = k === n - 1;
      steps.push({ folds: [{ line: [px - dx * w, py - dy * w, px + dx * w, py + dy * w], move: R() < 0.5 ? 'left' : 'right', dir: R() < 0.5 ? 'v' : 'm', angle: last ? PI * (0.55 + R() * 0.25) : PI }] });
    }
    return steps;
  };

  // ================================================================ paper planes — seven real designs
  // Written the way a tutorial reads. The folder looks at the sheet from above: fold() is a valley toward the
  // viewer, back() goes behind (mountain), turn() turns the sheet over (about its long axis), so after a turn
  // the model's −z side faces up and a valley seen by the viewer is a mountain in model space.
  // The print (project image) is on +z: it is what you see before the first turn.
  // Sheet: x across (−w/2…w/2), y along (−h/2 tail … +h/2 nose). Motions are grouped into tutorial steps.
  function Kit(w, h) { this.w = w; this.h = h; this.steps = []; this.groups = []; this.flip = 0; this.pose = { tips: [] }; }
  Kit.prototype = {
    step(zh, en) { this.g = { zh, en, mv: [] }; this.groups.push(this.g); return this; },
    _mv(m) { this.g.mv.push(m); return m; },
    turn(o) { o = o || {}; this.flip ^= 1; this._mv({ t: 'turn', dur: o.dur || 1.7, lag: o.lag, flip: this.flip }); return this; },
    _fold(line, move, o, back) {
      o = o || {};
      const up = back ? this.flip === 1 : this.flip === 0;
      const k = this.steps.length;
      this.steps.push({ folds: [{ line, move, dir: up ? 'v' : 'm', angle: o.angle, only: o.only, pre: !!o.pre }] });
      this._mv({ t: o.pre ? 'pre' : 'fold', k, dur: o.dur || (o.pre ? 3.2 : 2.1), lag: o.lag, back: !!back, bend: o.bend });
      return k;
    },
    fold(line, move, o) { return this._fold(line, move, o, false); },
    back(line, move, o) { return this._fold(line, move, o, true); },
    // a fold that is only opened during take-off (wing tips): partial angle, never part of the folding film
    tip(line, move, dir, only, angle) { const k = this.steps.length; this.steps.push({ folds: [{ line, move, dir, angle: angle || PI / 2, only }] }); this.pose.tips.push(k); return k; },
    fly() { this._mv({ t: 'fly', dur: 6.2 }); return this; },
  };
  const flatX = (sgn) => (f) => G.centroid(f.poly)[0] * sgn > 0; // facet came from the left (−1) / right (+1) half
  const above = (y) => (f) => G.centroid(f.poly)[1] > y;           // facet came from the sheet above y (flat frame)
  const T22 = Math.tan(PI / 8), T11 = Math.tan(PI / 16);

  // the shared opening moves of most darts
  function center(K, o) { const hh = K.h / 2; return K.fold([0, -hh, 0, hh], K.flip ? 'right' : 'left', o); } // the half away from the camera comes over
  function corners(K, y0) { // top corners to the centre line (y0 = top edge)
    const hw = K.w / 2;
    const far = K.flip ? 1 : -1;
    const R = () => K.fold([0, y0, hw, y0 - hw], 'left', { dur: 1.9 }), L = () => K.fold([0, y0, -hw, y0 - hw], 'right', { dur: 1.9, lag: 0.42 });
    if (far > 0) { R(); L(); } else { const a = K.fold([0, y0, -hw, y0 - hw], 'right', { dur: 1.9 }); K.fold([0, y0, hw, y0 - hw], 'left', { dur: 1.9, lag: 0.42 }); }
  }
  function edges(K, x0, y0, y1) { // slanted edges to the centre: crease from (±x0, y0) down to the side at y1
    const hw = K.w / 2, far = K.flip ? 1 : -1;
    const R = (lag) => K.fold([x0, y0, hw, y1], 'left', { dur: 2, lag }), L = (lag) => K.fold([-x0, y0, -hw, y1], 'right', { dur: 2, lag });
    if (far > 0) { R(); L(0.42); } else { L(); R(0.42); }
  }
  function body(K) { // turn over if needed so the print ends up inside the fuselage = on top of the wings
    const hh = K.h / 2;
    if (K.flip) K.turn();
    K.pose.body = K.fold([0, -hh, 0, hh], 'left', { dur: 2.6, bend: 0.22 });
    K.pose.keel = 0;
  }
  function wings(K, line, o) { // first wing on top, turn over, second wing; `line` in the folded state (stack on x ≥ 0)
    o = o || {};
    const L = G.lineOf(line), sd = G.sideOf(L, K.w / 2, line[1] * 0.5 + line[3] * 0.5) > 0 ? 'left' : 'right';
    K.pose.wings = [K.fold(line, sd, { only: flatX(-1), dur: 2.1, bend: 0.2 })];
    K.turn({ dur: 1.6 });
    K.pose.wings.push(K.fold(line, sd, { only: flatX(1), dur: 2.1, bend: 0.2 }));
    K.pose.wingLine = line;
  }

  M.designs = {};
  // 01 · 中村锁 Nakamura Lock (CSIRO version: the tip goes down, the corners meet 3 cm above it, the tip locks them)
  M.designs.nakamura = function (w, h) {
    const K = new Kit(w, h), hw = w / 2, hh = h / 2, yb = hh - hw, cm = w / 21;
    K.step('印面朝下', 'Print side down').turn();
    K.step('对折，再打开', 'Fold in half and unfold'); center(K, { pre: true });
    K.step('两个上角折向中线', 'Top corners to the centre line'); corners(K, hh);
    K.step('上方三角向下折', 'Fold the triangle down'); K.fold([-hw, yb, hw, yb], 'left', { dur: 2.4, bend: 0.2 });
    // corners to a spot 3 cm above the tip (tip is now at yb − hw)
    const spot = yb - hw + 3 * cm, mx = hw / 2, my = (yb + spot) / 2, vx = -hw, vy = spot - yb, l = Math.hypot(vx, vy), px = -vy / l, py = vx / l;
    const tTop = (yb - my) / py, xTop = mx + px * tTop, tSide = (hw - mx) / px, ySide = my + py * tSide;
    K.step('两角折到尖角上方 3cm', 'Corners to 3 cm above the tip');
    K.fold([xTop, yb, hw, ySide], 'left', { dur: 2 }); K.fold([-xTop, yb, -hw, ySide], 'right', { dur: 2, lag: 0.42 });
    K.step('小尖角向上折，锁住', 'Fold the little tip up — the lock'); K.fold([-hw, spot, hw, spot], 'right', { only: above(yb), dur: 1.8, bend: 0.08 });
    K.step('翻面，沿中线对折', 'Turn over, fold in half'); body(K);
    K.step('折下两侧机翼', 'Fold both wings down'); wings(K, [2 * cm, -hh, 2 * cm, hh]);
    K.step('展开机翼，飞五边航线', 'Wings open — fly the traffic pattern').fly();
    K.pose.open = { body: 0.9, wing: 0.42 };
    return K;
  };
  // 02 · 经典飞镖 Basic Dart (foldnfly #1)
  M.designs.dart = function (w, h) {
    const K = new Kit(w, h), hw = w / 2, hh = h / 2;
    K.step('印面朝下', 'Print side down').turn();
    K.step('对折，再打开', 'Fold in half and unfold'); center(K, { pre: true });
    K.step('两个上角折向中线', 'Top corners to the centre line'); corners(K, hh);
    K.step('两条斜边再折向中线', 'Slanted edges to the centre again'); edges(K, 0, hh, hh - hw / T22);
    K.step('翻面，沿中线对折', 'Turn over, fold in half'); body(K);
    K.step('折下两侧机翼', 'Fold both wings down'); wings(K, [0, hh, h * T11, -hh]);
    K.step('展开机翼，从 0 飞到 1 再折返', 'Wings open — out to 1 and back').fly();
    K.pose.open = { body: 0.9, wing: 0.42 };
    return K;
  };
  // 03 · 起飞 Lift Off (foldnfly #38): the point folds back 3 cm before the edges come in
  M.designs.liftoff = function (w, h) {
    const K = new Kit(w, h), hw = w / 2, hh = h / 2, cm = w / 21, yt = hh - 3 * cm, xt = 3 * cm * T22;
    K.step('印面朝下', 'Print side down').turn();
    K.step('对折，再打开', 'Fold in half and unfold'); center(K, { pre: true });
    K.step('两个上角折向中线', 'Top corners to the centre line'); corners(K, hh);
    K.step('尖角向后折 3cm', 'Fold the point back 3 cm'); K.back([-hw, yt, hw, yt], 'left', { dur: 2.2, bend: 0.1 });
    K.step('两条斜边折向中线', 'Upper edges to the centre line'); edges(K, xt, yt, hh - hw / T22);
    K.step('翻面，沿中线对折', 'Turn over, fold in half'); body(K);
    K.step('折下两侧机翼', 'Fold both wings down'); wings(K, [(hh - yt) * T11, yt, h * T11, -hh]);
    K.step('展开机翼，像火箭一样直冲上天', 'Wings open — straight up like a rocket').fly();
    K.pose.open = { body: 0.9, wing: 0.42 };
    return K;
  };
  // 04 · 猎鹰滑翔机 Hunting Flight (foldnfly #6): three rolls make a heavy leading edge, corners go behind
  M.designs.hunting = function (w, h) {
    const K = new Kit(w, h), hw = w / 2, hh = h / 2, cm = w / 21, s = 4.5 * cm, y3 = hh - 3 * s;
    K.step('对折，再打开', 'Fold in half and unfold'); center(K, { pre: true });
    K.step('上边向下折 4.5cm', 'Fold the top edge down 4.5 cm'); K.fold([-hw, hh - s, hw, hh - s], 'left', { dur: 2.2, bend: 0.25 });
    K.step('再卷一次', 'Roll it down again'); K.fold([-hw, hh - 2 * s, hw, hh - 2 * s], 'left', { dur: 2.2, bend: 0.25 });
    K.step('第三次卷边', 'And a third time'); K.fold([-hw, y3, hw, y3], 'left', { dur: 2.2, bend: 0.25 });
    K.step('两角向后折到中线', 'Corners behind, to the centre line');
    K.back([0, y3, hw, y3 - hw], 'left', { dur: 2 }); K.back([0, y3, -hw, y3 - hw], 'right', { dur: 2, lag: 0.42 });
    K.step('沿中线对折', 'Fold in half, toward you'); body(K);
    K.step('折下机翼', 'Fold the wings down'); wings(K, [1.5 * cm, -hh, 1.5 * cm, hh]);
    // wing tips (opened in flight)
    const tx = 1.5 * cm * 2 - (hw - 2 * cm);
    K.tip([tx, -hh, tx, hh], 'left', 'v', (f) => G.centroid(f.poly)[0] < -(hw - 2 * cm), PI / 2);
    K.tip([tx, -hh, tx, hh], 'left', 'm', (f) => G.centroid(f.poly)[0] > hw - 2 * cm, PI / 2);
    K.step('翼尖上翘，盘旋、俯冲、掠地', 'Tips up — soar, stoop, skim').fly();
    K.pose.open = { body: 0.9, wing: 0.42 };
    return K;
  };
  // 05 · 斗牛犬 Bulldog Dart (Art of Manliness): corners, turn over, corners again, the point down — a snub nose
  M.designs.bulldog = function (w, h) {
    const K = new Kit(w, h), hw = w / 2, hh = h / 2, yn = hh / 2;
    K.step('对折，再打开', 'Fold in half and unfold'); center(K, { pre: true });
    K.step('两个上角折向中线', 'Top corners to the centre line'); corners(K, hh);
    K.step('翻面，两角再折向中线', 'Turn over, corners in again'); K.turn(); edges(K, 0, hh, hh - hw / T22);
    K.step('尖角向下折', 'Fold the point down'); K.fold([-hw, yn, hw, yn], 'left', { dur: 2.3, bend: 0.18 });
    K.step('翻面，沿中线对折', 'Turn over, fold in half'); body(K);
    const xn = (hh - yn) * T22;
    K.step('折下两侧机翼', 'Fold both wings down'); wings(K, [xn * 0.8, yn, xn * 0.8, -hh]);
    K.step('展开机翼，绕一圈卫星轨道', 'Wings open — into orbit').fly();
    K.pose.open = { body: 0.9, wing: 0.42 };
    return K;
  };
  // 06 · V 翼 V-Wing (foldnfly #39): square sheet, a wide V
  M.designs.vwing = function (w) {
    const h = w, K = new Kit(w, h), hw = w / 2, hh = h / 2;
    K.step('印面朝下', 'Print side down').turn();
    K.step('对折，再打开', 'Fold in half and unfold'); center(K, { pre: true });
    K.step('两个上角折向中线', 'Top corners to the centre line'); corners(K, hh);
    K.step('尖角向下，对齐两角', 'Point down to meet the corners'); K.fold([-hw, hh / 2, hw, hh / 2], 'left', { dur: 2.2, bend: 0.2 });
    K.step('两个上角再折向中线', 'Upper corners to the centre again'); edges(K, 0, hh / 2, hh / 2 - hw);
    K.step('翻面，沿中线对折', 'Turn over, fold in half'); body(K);
    K.step('展开机翼：前尖后宽', 'Wings: a point in front, wider behind'); wings(K, [0, hh / 2, hw * 0.24, -hh]);
    K.step('起飞，滑一个 ∞', 'Fly — a figure eight, on and on').fly();
    K.pose.open = { body: 0.9, wing: 0.4 };
    return K;
  };
  // 07 · 重鼻飞镖 Heavy-Nosed Plane (foldnfly #7): a dart whose point goes down, up and down again
  M.designs.heavy = function (w, h) {
    const K = new Kit(w, h), hw = w / 2, hh = h / 2, cm = w / 21, ylow = (-hh + 5.5 * cm) / 2, ytop = (5.5 * cm + ylow) / 2;
    K.step('印面朝下', 'Print side down').turn();
    K.step('对折，再打开', 'Fold in half and unfold'); center(K, { pre: true });
    K.step('两个上角折向中线', 'Top corners to the centre line'); corners(K, hh);
    K.step('两条斜边再折向中线', 'Slanted edges to the centre again'); edges(K, 0, hh, hh - hw / T22);
    K.step('尖角向下折到底边', 'Point down to the bottom edge'); K.fold([-hw, 0, hw, 0], 'left', { dur: 2.5, bend: 0.2 });
    K.step('尖角向上翻出 5.5cm', 'Point back up, 5.5 cm past the top'); K.fold([-hw, ylow, hw, ylow], 'right', { only: above(0), dur: 2.2, bend: 0.14 });
    K.step('再向下折一次', 'And down once more'); K.fold([-hw, ytop, hw, ytop], 'left', { only: above(0), dur: 1.8, bend: 0.1 });
    K.step('翻面，沿中线对折', 'Turn over, fold in half'); body(K);
    const xn = hh * T22;
    K.step('折下两侧机翼', 'Fold both wings down'); wings(K, [xn * 0.42, ytop, xn * 0.75, -hh]);
    K.step('展开机翼，连翻三个筋斗', 'Wings open — three loops').fly();
    K.pose.open = { body: 0.9, wing: 0.42 };
    return K;
  };

  // ---------------------------------------------------------------- analytic models (PAPER.Deform)
  // crumpled ball → smooth sheet. p.k = 1 crumpled, 0 flat. Print faces inward when balled up.
  M.crumple = function (w, h, seed) {
    const R = PAPER.rng(seed || 11), lines = [], S = Math.max(w, h);
    for (let i = 0; i < 120; i++) {
      const a = R() * PI;
      lines.push({ px: (R() - 0.5) * w * 1.1, py: (R() - 0.5) * h * 1.1, nx: -Math.sin(a), ny: Math.cos(a), amp: (R() < 0.5 ? -1 : 1) * (0.3 + R() * 0.7), wid: (0.02 + R() * 0.09) * S });
    }
    const ht = (x, y) => { let s = 0; for (const L of lines) { const d = Math.abs((x - L.px) * L.nx + (y - L.py) * L.ny); if (d < L.wid) s += L.amp * (L.wid - d); } return s; };
    let mx = 1e-6;
    for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) mx = Math.max(mx, Math.abs(ht((i / 20 - 0.5) * w, (j / 20 - 0.5) * h)));
    const amp = 0.15 * w / mx, cmax = (0.62 * PI) / (w / 2);
    return new PAPER.Deform({
      w, h, grid: S / 90, params: { k: 0 },
      fn(x, y, r, o, self) {
        const k = self.p.k, c = cmax * Math.min(1, self.p.wr != null ? self.p.wr : k);
        const d = amp * Math.pow(k, 0.8) * ht(x, y);
        if (c < 1e-6) { o[0] = x; o[1] = y; o[2] = d; return; }
        const Rr = 1 / c, th = c * x, ph = c * y, ct = Math.cos(th), st = Math.sin(th), cp = Math.cos(ph), sp = Math.sin(ph);
        const sx = Rr * st * cp, sy = Rr * sp, sz = Rr * (1 - ct * cp);
        o[0] = sx - st * cp * d; o[1] = sy - sp * d; o[2] = sz + ct * cp * d;
      },
    });
  };

  // pinwheel: square, four diagonal cuts, every quarter rolls one corner up to the pin. p.k 0 flat → 1 rolled
  M.pinwheel = function (s) {
    const polys = [[[0, 0], [s, s], [-s, s]], [[0, 0], [s, -s], [s, s]], [[0, 0], [-s, -s], [s, -s]], [[0, 0], [-s, s], [-s, -s]]];
    const rf = (s * Math.SQRT2) / PI, m = Math.SQRT1_2;
    return new PAPER.Deform({
      w: 2 * s, h: 2 * s, polys, grid: s / 34, params: { k: 0 },
      fn(x, y, r, o, self) {
        let qx = x, qy = y;
        for (let i = 0; i < r; i++) { const t = qx; qx = -qy; qy = t; } // into the top quarter's frame
        const k = self.p.k, e = (qx + qy) * m;
        let z = 0;
        if (e > 0 && k > 1e-4) {
          const rho = rf / k, ph = e / rho, along = rho * Math.sin(ph) - e;
          qx += m * along; qy += m * along; z = rho * (1 - Math.cos(ph));
        }
        for (let i = 0; i < r; i++) { const t = qx; qx = qy; qy = -t; } // back
        o[0] = qx; o[1] = qy; o[2] = z;
      },
    });
  };

  // pop-up card: spine along y, left half lies flat, right half turns by p.psi (0 open flat … π closed);
  // strips = [{y0, y1, a}] are cut across the spine and pop out as steps.
  M.popcard = function (w, h, strips) {
    const hw = w / 2, hh = h / 2, polys = [], kinds = [];
    const ys = [-hh];
    strips.slice().sort((p, q) => p.y0 - q.y0).forEach((s) => ys.push(s.y0, s.y1));
    ys.push(hh);
    const rect = (x0, x1, y0, y1, kind, a) => { if (x1 - x0 > 1e-3 && y1 - y0 > 1e-3) { polys.push([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]); kinds.push({ kind, a }); } };
    for (let i = 0; i < ys.length - 1; i++) {
      const y0 = ys[i], y1 = ys[i + 1], st = strips.find((s) => Math.abs(s.y0 - y0) < 1e-6 && Math.abs(s.y1 - y1) < 1e-6);
      if (!st) { rect(-hw, 0, y0, y1, 'L'); rect(0, hw, y0, y1, 'R'); }
      else { rect(-hw, -st.a, y0, y1, 'L'); rect(-st.a, 0, y0, y1, 'A', st.a); rect(0, st.a, y0, y1, 'B', st.a); rect(st.a, hw, y0, y1, 'R'); }
    }
    return new PAPER.Deform({
      w, h, polys, grid: Math.max(w, h) / 40, params: { psi: 0 },
      fn(x, y, r, o, self) {
        const ps = Math.min(PI - 0.02, self.p.psi), Rx = Math.cos(ps), Rz = Math.sin(ps), K = kinds[r];
        let px, pz;
        if (K.kind === 'L') { px = x; pz = 0; }
        else if (K.kind === 'R') { px = x * Rx; pz = x * Rz; }
        else if (K.kind === 'A') { px = -K.a + (x + K.a) * Rx; pz = (x + K.a) * Rz; }
        else { px = K.a * Rx - (K.a - x); pz = K.a * Rz; }
        o[0] = px; o[1] = y; o[2] = pz;
      },
      ao(x, y, r, self) { // inside corner of the spine and the steps darken as the card closes
        const ps = Math.min(PI, self.p.psi), cl = Math.sin(Math.min(PI / 2, ps)) * 0.55, K = kinds[r];
        const d = K.kind === 'A' || K.kind === 'B' ? Math.min(Math.abs(x + K.a), Math.abs(x - K.a)) : Math.abs(x);
        const f = Math.max(0, 1 - d / (w * 0.16));
        return [cl * f * f, 0];
      },
    });
  };

  // ring: strip bent into a loop (p.k 0 flat … 1 closed), standing in the xz plane
  M.ring = function (w, h) {
    return new PAPER.Deform({
      w, h, grid: Math.max(w, h) / 60, params: { k: 0 },
      fn(x, y, r, o, self) {
        const k = Math.max(1e-4, self.p.k), Rr = w / (2 * PI * k), a = (x / w) * 2 * PI * k;
        o[0] = Rr * Math.sin(a); o[1] = y; o[2] = Rr * (1 - Math.cos(a));
      },
    });
  };

  // a single flip-book page: turns about its left edge by p.a (0 … π) with a paper bend
  M.page = function (w, h, lift) {
    return new PAPER.Deform({
      w, h, grid: Math.max(w, h) / 26, params: { a: 0, z: 0, bend: 0 },
      fn(x, y, r, o, self) {
        const t = (x + w / 2) / w, a0 = self.p.a, b = self.p.bend;
        // bent page: angle grows along the page while turning (lag at the free edge)
        const a = a0 - b * Math.sin(PI * Math.min(1, a0 / PI)) * t * t * 0.9;
        const rr = (x + w / 2);
        o[0] = -w / 2 + rr * Math.cos(a); o[1] = y; o[2] = self.p.z + rr * Math.sin(a) + (lift || 0) * Math.sin(Math.min(PI, a0));
      },
    });
  };
})();
