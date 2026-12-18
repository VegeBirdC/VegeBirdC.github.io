/* fly.js — the paper-plane act. A project sheet folds itself into its plane on a little table, one tutorial step at
 * a time: the crease is drawn first (dashed line + arrow, like a folding diagram), then the paper rolls over on a soft
 * bend and is pressed flat into a crease. Then the plane opens its wings, takes off and flies its own figure (sky.js),
 * drawing it as a dashed line with a few notes, like the flight diagram in a paper-plane book — and then idles.
 * Every pose is a pure function of the film time τ (seconds), so the film can play, wait, or run backwards. */
(function () {
  'use strict';
  const QF = window.QF, T = window.THREE, U = QF.u, PI = Math.PI;
  if (!T || QF.nogl) return;
  const SFX = QF.sfx, PR = QF.print;
  const FL = (QF.flight = {});
  const io = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const sine = (t) => 0.5 - 0.5 * Math.cos(PI * U.clamp(t, 0, 1));
  const sm = (a, b, x) => U.smooth(U.inv(a, b, x));
  const RES = 0.045; // a fold that was opened again does not lie quite flat
  const BLUE = 0x1d3cf4;

  FL.size = (name) => (name === 'vwing' ? [420, 420] : [420, 594]);
  FL.design = (name) => { const s = FL.size(name); return MODELS.designs[name](s[0], s[1]); };

  // ---------------------------------------------------------------- the film: motions laid out in time
  function film(K, fdur) {
    let t = 1.1, prev = null;
    const list = [];
    K.groups.forEach((g, gi) => {
      g.i = gi; g.t0 = Infinity; g.t1 = 0;
      g.mv.forEach((m) => {
        m.g = gi;
        if (m.t === 'fly' && fdur) m.dur = fdur;
        m.s = prev && m.lag != null ? prev.s + prev.dur * m.lag : t;
        m.e = m.s + m.dur;
        t = Math.max(t, m.e + (m.t === 'turn' ? 0.35 : 0.55));
        g.t0 = Math.min(g.t0, m.s); g.t1 = Math.max(g.t1, m.e);
        prev = m; list.push(m);
      });
      t += 0.45;
    });
    const fly = list.find((m) => m.t === 'fly');
    return { list, fly, total: fly ? fly.s + fly.dur : t };
  }
  const STAND = 1.5; // seconds after take-off spent standing up (wings open, the plane lifts off the table)
  const IDLE_IN = 1.4; // seconds to ease from the end of the figure into idling

  // fold progress → [angle fraction u, bend fraction]: lift and roll over, lay down, press the crease
  function foldCurve(p) {
    const a = U.inv(0.2, 1, p);
    return [io(U.inv(0, 0.76, a)), sm(0, 0.18, a) * (1 - sm(0.5, 1, a))];
  }
  function preCurve(p) { // fold over, press, open again (leaves a crease)
    const a = U.inv(0.2, 1, p);
    if (a < 0.56) { const q = a / 0.56; return [io(U.inv(0, 0.74, q)), sm(0, 0.2, q) * (1 - sm(0.5, 1, q))]; }
    const q = U.inv(0.62, 1, a);
    return [1 - io(q) * (1 - RES), 0.22 * Math.sin(PI * q)];
  }

  // ---------------------------------------------------------------- indicator meshes (diagram lines and arrows)
  function dashMat(color) {
    const m = new T.MeshBasicMaterial({ color, transparent: true, depthWrite: false, opacity: 1, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    m.userData.U = { uDraw: { value: 0 } };
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uDraw = m.userData.U.uDraw;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aT; varying float vT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT = aT;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uDraw; varying float vT;').replace('#include <clipping_planes_fragment>', 'if (vT > uDraw) discard;\n#include <clipping_planes_fragment>');
    };
    m.customProgramCacheKey = () => 'dash';
    return m;
  }
  // a dashed (valley) or dash-dot (mountain) ribbon from a to b at height z, width wd
  function dashGeo(a, b, z, wd, mountain) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, nx = -uy * wd / 2, ny = ux * wd / 2;
    const pat = mountain ? [[11, 1], [4, 0], [2.6, 1], [4, 0]] : [[11, 1], [7, 0]];
    const pos = [], at = [], idx = [];
    let s = 0, i = 0;
    while (s < L) {
      const [len, on] = pat[i++ % pat.length];
      const e = Math.min(L, s + len);
      if (on) {
        const v = pos.length / 3;
        const x0 = a[0] + ux * s, y0 = a[1] + uy * s, x1 = a[0] + ux * e, y1 = a[1] + uy * e;
        pos.push(x0 + nx, y0 + ny, z, x0 - nx, y0 - ny, z, x1 - nx, y1 - ny, z, x1 + nx, y1 + ny, z);
        at.push(s / L, s / L, e / L, e / L);
        idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
      }
      s = e;
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('aT', new T.Float32BufferAttribute(at, 1));
    g.setIndex(idx);
    return g;
  }
  // the flight line: a dashed ribbon of constant screen width along the path, drawn up to the plane
  function lineMat(color, wPx, dash, gap) {
    return new T.ShaderMaterial({
      uniforms: { uColor: { value: new T.Color(color) }, uRes: { value: new T.Vector2(500, 500) }, uW: { value: wPx }, uDraw: { value: 0 }, uA: { value: 0 }, uDash: { value: new T.Vector2(dash, gap) } },
      vertexShader: `attribute vec3 aNext; attribute float aSide; attribute float aS; uniform vec2 uRes; uniform float uW; varying float vS;
        void main() {
          vS = aS;
          vec4 a = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          vec4 b = projectionMatrix * modelViewMatrix * vec4(aNext, 1.0);
          vec2 d = (b.xy / b.w - a.xy / a.w) * uRes; float l = length(d);
          d = l > 1e-5 ? d / l : vec2(1.0, 0.0);
          a.xy += vec2(-d.y, d.x) * aSide * uW / uRes * a.w;
          gl_Position = a;
        }`,
      fragmentShader: `uniform vec3 uColor; uniform float uDraw, uA; uniform vec2 uDash; varying float vS;
        void main() {
          if (vS > uDraw) discard;
          if (mod(vS, uDash.x + uDash.y) > uDash.x) discard;
          gl_FragColor = vec4(uColor, uA);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false,
    });
  }
  function lineGeo(P, n, k) { // P: Float32Array of xyz (plane lengths), scaled by k
    const pos = new Float32Array(n * 6), nxt = new Float32Array(n * 6), side = new Float32Array(n * 2), as = new Float32Array(n * 2), idx = [];
    let s = 0;
    for (let i = 0; i < n; i++) {
      const j = Math.min(n - 1, i + 1), x = P[i * 3] * k, y = P[i * 3 + 1] * k, z = P[i * 3 + 2] * k;
      let X = P[j * 3] * k, Y = P[j * 3 + 1] * k, Z = P[j * 3 + 2] * k;
      if (j === i) { X = 2 * x - P[i * 3 - 3] * k; Y = 2 * y - P[i * 3 - 2] * k; Z = 2 * z - P[i * 3 - 1] * k; }
      if (i) s += Math.hypot(x - P[i * 3 - 3] * k, y - P[i * 3 - 2] * k, z - P[i * 3 - 1] * k);
      for (let e = 0; e < 2; e++) {
        const v = i * 2 + e;
        pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
        nxt[v * 3] = X; nxt[v * 3 + 1] = Y; nxt[v * 3 + 2] = Z;
        side[v] = e ? -1 : 1; as[v] = s;
      }
      if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('aNext', new T.BufferAttribute(nxt, 3));
    g.setAttribute('aSide', new T.BufferAttribute(side, 1));
    g.setAttribute('aS', new T.BufferAttribute(as, 1));
    g.setIndex(idx);
    return g;
  }
  FL.lineMat = lineMat; FL.lineGeo = lineGeo;

  // ================================================================ the act
  class Act {
    /* S: stage, view: studio view (S.view), p: project, name: design, o: { front, back, ink, yaw, noMarks, noLine, fx (element for notes) } */
    constructor(S, view, p, name, o) {
      this.S = S; this.view = view; this.p = p; this.name = name; this.o = o = o || {};
      const K = (this.K = FL.design(name));
      this.F = QF.sky ? QF.sky.get(name) : null;
      const fm = film(K, this.F ? STAND + this.F.T : 6.6);
      this.mv = fm.list; this.flyM = fm.fly; this.total = fm.total; this.groups = K.groups;
      const sheet = (this.sheet = new PAPER.Sheet({ w: K.w, h: K.h, steps: K.steps, eps: 0.9, curl: 0, grid: Math.max(K.w, K.h) / 66 }));
      this.made = new Float32Array(sheet.n);
      this.madeKey = '';
      this.bumpC = sheet.bumpCanvas(1024, { made: this.made });
      this.bumpT = PR.tex(this.bumpC); this.bumpT.colorSpace = T.NoColorSpace;
      this.mat = PAPER.material({ map: o.front || null, backMap: o.back || null, back: 0xf6f3ee, bump: this.bumpT, bumpScale: 1.15, rough: 0.84, see: 0.07, trans: 0.32 });
      const mesh = (this.mesh = new T.Mesh(sheet.geo, this.mat));
      mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
      this.root = new T.Group(); view.set.add(this.root);
      this.root.add(mesh);
      this.annot = new T.Group(); this.annot.matrixAutoUpdate = false; this.root.add(this.annot);
      this.M = new T.Matrix4();
      this.cam = { tx: 0, ty: 0, tz: 0, dist: 1400, el: 1.5, az: -PI / 2, init: false };
      this.precompute();
      this.buildIndicators();
      this.buildLine();
      this.buildNotes();
      this.tau = -1; this.lastTau = -1; this.hoverT = 0;
      this.apply(0);
    }
    setPrints(front, back) {
      if (front) { this.mat.map = front; }
      if (back) { this.mat.userData.U.uBackMap.value = back; this.mat.userData.U.uHasBack.value = 1; }
      this.mat.needsUpdate = true;
    }

    // ---------------------------------------------------------------- folds at time τ (engine angles + bends)
    folds(tau) {
      const S = this.sheet, mv = this.mv;
      for (let i = 0; i < mv.length; i++) {
        const m = mv[i];
        if (m.t !== 'fold' && m.t !== 'pre') continue;
        const p = (tau - m.s) / m.dur;
        let u = 0, b = 0;
        if (p >= 1) {
          u = 1;
          if (m.t === 'pre') u = RES * (1 - sm(m.e, m.e + 3.5, tau));
        } else if (p > 0) {
          const c = m.t === 'pre' ? preCurve(p) : foldCurve(p);
          u = c[0]; b = c[1] * (m.bend != null ? m.bend : 0.17) * S.reach[m.k];
        }
        S.set(m.k, u);
        if (S.bx[m.k] !== b) { S.bx[m.k] = b; S.dirty = true; }
      }
      // take-off: the body and the wings open up, the tips stand
      const P = this.K.pose, fm = this.flyM;
      if (fm && P.body != null) {
        const k = io(U.inv(fm.s + 0.15, fm.s + STAND, tau)), ok = P.open || {};
        if (k > 0) {
          S.set(P.body, 1 - (1 - (ok.body != null ? ok.body : 0.9)) * k);
          (P.wings || []).forEach((w) => S.set(w, 1 - (1 - (ok.wing != null ? ok.wing : 0.5)) * k));
        }
        (P.tips || []).forEach((w) => S.set(w, k));
      }
    }
    // creases appear on the paper once they have been made (bump map), redrawn only when that changes
    creases(tau) {
      const mv = this.mv;
      let key = '';
      for (const m of mv) {
        if (m.t !== 'fold' && m.t !== 'pre') continue;
        const p = (tau - m.s) / m.dur;
        const v = this.o.allCreases ? 1 : p <= 0.55 ? 0 : p >= 0.95 ? 1 : Math.round(U.inv(0.55, 0.95, p) * 4) / 4;
        this.made[m.k] = v; key += v;
      }
      if (key !== this.madeKey) { this.madeKey = key; this.sheet.bumpCanvas(1024, { made: this.made, into: this.bumpC }); this.bumpT.needsUpdate = true; }
    }

    // ---------------------------------------------------------------- where the paper lies (turns) at time τ
    precompute() {
      const S = this.sheet;
      let R = new T.Matrix4().makeRotationZ(-PI / 2 + (this.o.yaw || 0));
      for (const m of this.mv) {
        m.R0 = R.clone();
        if (m.t !== 'turn') continue;
        this.folds(m.s - 1e-4); S.update();
        const bb = this.bounds(R);
        const pivot = new T.Vector3((bb[0] + bb[3]) / 2, (bb[1] + bb[4]) / 2, 0);
        const axis = new T.Vector3(0, 1, 0).transformDirection(R).normalize();
        m.pivot = pivot; m.axis = axis;
        R = new T.Matrix4().makeTranslation(pivot.x, pivot.y, 0).multiply(new T.Matrix4().makeRotationAxis(axis, PI)).multiply(new T.Matrix4().makeTranslation(-pivot.x, -pivot.y, 0)).multiply(R);
        m.R1 = R.clone();
      }
      this.Rend = R;
      // the finished plane: open pose, keel reference, size
      if (this.flyM) {
        this.folds(this.flyM.s + STAND + 0.01); S.update();
        const bb = this.bounds(new T.Matrix4());
        this.planeLen = bb[4] - bb[1];
        this.keel = new T.Vector3(0, (bb[1] + bb[4]) / 2 + this.planeLen * 0.06, 0);
        // model → plane frame: y = nose, x = up (from keel to the walls), z = left wing; then centre the open V of the body
        const open = (1 - ((this.K.pose.open || {}).body || 0.9)) * PI;
        this.Mpm = new T.Matrix4().makeBasis(new T.Vector3(0, 0, 1), new T.Vector3(1, 0, 0), new T.Vector3(0, 1, 0)).multiply(new T.Matrix4().makeRotationY(open / 2));
      }
      this.folds(0); S.update();
    }
    bounds(M) { // [minx, miny, minz, maxx, maxy, maxz] of the paper under matrix M
      const P = this.sheet.pos.array, e = M.elements;
      let a = Infinity, b = Infinity, c = Infinity, d = -Infinity, f = -Infinity, g = -Infinity;
      for (let i = 0; i < P.length; i += 3) {
        const x = P[i], y = P[i + 1], z = P[i + 2];
        const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14];
        if (X < a) a = X; if (Y < b) b = Y; if (Z < c) c = Z; if (X > d) d = X; if (Y > f) f = Y; if (Z > g) g = Z;
      }
      return [a, b, c, d, f, g];
    }
    restAt(tau, out) {
      let R = this.mv.length ? this.mv[0].R0 : new T.Matrix4(), lift = 0;
      for (const m of this.mv) {
        if (m.t !== 'turn') continue;
        if (tau >= m.e) { R = m.R1; continue; }
        if (tau > m.s) {
          const p = (tau - m.s) / m.dur, a = io(p);
          out.makeTranslation(m.pivot.x, m.pivot.y, 0).multiply(_m1.makeRotationAxis(m.axis, PI * a)).multiply(_m2.makeTranslation(-m.pivot.x, -m.pivot.y, 0)).multiply(m.R0);
          out.premultiply(_m1.makeTranslation(0, 0, this.K.w * 0.2 * Math.sin(PI * p)));
          return out;
        }
        break;
      }
      return out.copy(R);
    }

    // ---------------------------------------------------------------- flight (plane frame → table)
    // position p (plane lengths) and attitude q (columns: nose, left wing, up) → matrix of the folded paper
    poseMatrix(p, q, out) {
      const s = this.planeLen;
      return out.compose(_pa.set(p.x * s, p.y * s, p.z * s), q, _sa.set(1, 1, 1)).multiply(this.Mpm).multiply(_m2.makeTranslation(-this.keel.x, -this.keel.y, -this.keel.z));
    }
    pathPose(ft, out) { this.flown = this.F.sample(ft, _p, _q); return this.poseMatrix(_p, _q, out); }
    idlePose(ti, out) {
      const mx = QF.mouse && !QF.touch ? QF.mouse.nx : 0;
      this.F.idle(this.F, ti, mx, _p, _q);
      return this.poseMatrix(_p, _q, out);
    }
    flightAt(tau, t, out) {
      const fm = this.flyM, tf = tau - fm.s, F = this.F;
      if (tf <= STAND) {
        // stand up: from lying on the table to the launch attitude just above it
        const k = io(U.inv(0.1, STAND, tf));
        this.restAt(fm.s, _mA);
        this.pathPose(0, _mB);
        blend(_mA, _mB, k, out);
        out.premultiply(_m1.makeTranslation(0, 0, Math.sin(PI * k) * this.planeLen * 0.08));
        this.flown = 0;
        return out;
      }
      const ft = tf - STAND;
      if (ft <= F.T) return this.pathPose(ft, out);
      const ti = ft - F.T;
      this.flown = F.L;
      this.idlePose(ti, out);
      const k = sine(ti / IDLE_IN);
      if (k < 1) { this.pathPose(F.T, _mA); blend(_mA, out, k, out); }
      return out;
    }

    // ---------------------------------------------------------------- the flight line and its notes
    buildLine() {
      const F = this.F;
      if (!F || this.o.noLine || this.o.noMarks) return;
      const s = this.planeLen;
      this.lmat = lineMat(this.o.ink != null ? this.o.ink : BLUE, QF.mobile() ? 0.75 : 0.85, 0.045 * s, 0.032 * s);
      this.line = new T.Mesh(lineGeo(F.p, F.n, s), this.lmat);
      this.line.frustumCulled = false; this.line.renderOrder = 4; this.line.visible = false;
      this.root.add(this.line);
    }
    buildNotes() {
      const F = this.F, box = this.o.fx;
      if (!F || !box || this.o.noMarks) return;
      this.notes = F.marks.map((m) => {
        const el = document.createElement('span');
        const big = /^[0-9∞]+$/.test(m.zh);
        el.className = 'fx' + (big ? ' fx--big' : '');
        el.setAttribute('data-side', m.side);
        el.innerHTML = '<i></i><span><b>' + m.zh + '</b>' + (m.en ? '<em>' + m.en + '</em>' : '') + '</span>';
        box.appendChild(el);
        return { m, el, a: -1 };
      });
    }
    // how visible the line and the notes are at τ (the diagram fades once the plane idles)
    diagramAt(tau) {
      const F = this.F, fm = this.flyM;
      if (!F || !fm) return 0;
      const ft = tau - fm.s - STAND;
      return sm(-0.4, 0.2, ft) * (1 - sm(F.T - 0.5, F.T + 1.6, ft));
    }
    lineAt(tau) {
      if (!this.line) return;
      const a = this.leaving ? 0 : this.diagramAt(tau);
      this.line.visible = a > 0.004;
      if (!this.line.visible) return;
      const U2 = this.lmat.uniforms;
      U2.uA.value = 0.92 * a;
      U2.uDraw.value = Math.max(0, (this.flown || 0) - 0.45) * this.planeLen;
    }
    notesAt() {
      if (!this.notes) return;
      const v = this.view, R = v.rect, F = this.F, ft = this.tau - this.flyM.s - STAND, a0 = this.leaving ? 0 : this.diagramAt(this.tau);
      if (!R) return;
      const s = this.planeLen, cam = v.cam;
      for (const n of this.notes) {
        const a = a0 * sm(n.m.t - 0.15, n.m.t + 0.3, ft);
        if (a < 0.01) { if (n.a !== 0) { n.a = 0; n.el.style.opacity = '0'; n.el.style.visibility = 'hidden'; } continue; }
        _v.set(n.m.p.x * s, n.m.p.y * s, n.m.p.z * s).project(cam);
        if (_v.z > 1) continue;
        const st = v.stage, x = (_v.x * 0.5 + 0.5) * R.w - (st.cx - st.w / 2), y = (-_v.y * 0.5 + 0.5) * R.h - (st.cy - st.h / 2);
        n.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
        if (Math.abs(a - n.a) > 0.01) { n.a = a; n.el.style.opacity = a.toFixed(3); n.el.style.visibility = 'visible'; }
      }
    }

    // ---------------------------------------------------------------- diagram marks for every fold
    buildIndicators() {
      const ink = this.o.ink != null ? this.o.ink : BLUE;
      this.marks = [];
      for (const m of this.mv) {
        if (m.t !== 'fold' && m.t !== 'pre') continue;
        const info = (this.sheet.ind[m.k] || [])[0];
        if (!info || !isFinite(info.t0)) continue;
        const zUp = _v.set(0, 0, 1).transformDirection(m.R0).z > 0 ? 1 : -1;
        const z = zUp > 0 ? info.zTop + 1.4 : info.zBot - 1.4;
        const ext = 9, a = [info.px + info.dx * (info.t0 - ext), info.py + info.dy * (info.t0 - ext)], b = [info.px + info.dx * (info.t1 + ext), info.py + info.dy * (info.t1 + ext)];
        const lm = dashMat(ink);
        const line = new T.Mesh(dashGeo(a, b, z, 2.6, m.back), lm);
        line.renderOrder = 3;
        // the arrow: from the flap over the crease to where it lands
        const c = info.c, fp = info.fp, s0 = [c[0] + (fp[0] - c[0]) * 0.42, c[1] + (fp[1] - c[1]) * 0.42];
        const L = { px: info.px, py: info.py, dx: info.dx, dy: info.dy };
        const e0 = PAPER.geo.reflect(L, s0);
        const span = Math.hypot(e0[0] - s0[0], e0[1] - s0[1]);
        const H = (span * 0.42 + 14) * zUp * (m.back ? -1 : 1);
        const pts = [];
        for (let i = 0; i <= 24; i++) {
          const s = 0.06 + (i / 24) * 0.84;
          pts.push(new T.Vector3(U.lerp(s0[0], e0[0], s), U.lerp(s0[1], e0[1], s), z + H * Math.sin(PI * s) + zUp * 2));
        }
        const curve = new T.CatmullRomCurve3(pts);
        const tg = new T.TubeGeometry(curve, 48, 1.7, 6, false);
        const am = new T.MeshBasicMaterial({ color: ink, transparent: true, depthWrite: false });
        const arrow = new T.Mesh(tg, am); arrow.renderOrder = 3;
        const head = new T.Mesh(new T.ConeGeometry(5.5, 15, 14), am); head.renderOrder = 3;
        const end = curve.getPointAt(1), dir = curve.getTangentAt(1);
        head.position.copy(end).addScaledVector(dir, 5);
        head.quaternion.setFromUnitVectors(_v.set(0, 1, 0), dir);
        const g = new T.Group(); g.add(line, arrow, head); g.visible = false;
        this.annot.add(g);
        this.marks.push({ m, g, lm, am, arrow, head, n: tg.index.count });
      }
    }
    marksAt(tau) {
      for (const k of this.marks) {
        const m = k.m, p = (tau - m.s) / m.dur;
        const on = p > 0 && p < 0.6 && !this.o.noMarks;
        if (k.g.visible !== on) k.g.visible = on;
        if (!on) continue;
        const fade = 1 - sm(0.34, 0.55, p);
        k.lm.userData.U.uDraw.value = sm(0, 0.16, p) * 1.02;
        k.lm.opacity = 0.92 * fade;
        const ad = sm(0.07, 0.24, p);
        k.arrow.geometry.setDrawRange(0, Math.floor(k.n * ad / 6) * 6);
        k.am.opacity = 0.95 * fade;
        k.head.visible = ad > 0.97;
        k.head.scale.setScalar(sm(0.2, 0.27, p) * 1);
      }
    }

    // ---------------------------------------------------------------- everything at time τ
    apply(tau, t) {
      t = t || 0;
      const S = this.sheet;
      this.arriving = false;
      this.folds(tau); this.creases(tau);
      S.update();
      const fm = this.flyM;
      if (fm && this.F && tau > fm.s) this.flightAt(tau, t, this.M);
      else {
        this.flown = 0;
        this.restAt(tau, this.M);
        // the paper rests on its lowest layer (a flap that goes behind lifts the sheet off the table)
        const bb = this.bounds(this.M);
        if (bb[2] < 0) this.M.premultiply(_m1.makeTranslation(0, 0, -bb[2] + 0.2));
      }
      this.commit(tau);
    }
    commit(tau) {
      if (this.leaving) this.leaveAt(this.M);
      this.mesh.matrix.copy(this.M); this.mesh.matrixWorldNeedsUpdate = true;
      this.annot.matrix.copy(this.M); this.annot.matrixWorldNeedsUpdate = true;
      this.marksAt(tau);
      this.tau = tau;
      this.lineAt(tau);
      this.sounds(tau);
    }
    // a plane arriving from far away (case pages): k 0 → 1 flies the design's approach, ending where its figure begins
    arrive(k) {
      const fm = this.flyM, A = this.F.app;
      this.folds(fm.s + STAND + 0.001); this.creases(fm.s + STAND); this.sheet.update();
      A.sample(U.clamp(k, 0, 1) * A.T, _p, _q);
      this.poseMatrix(_p, _q, this.M);
      this.lastTau = -1;
      this.commit(fm.s + STAND);
      this.arriving = true;
    }
    get arriveT() { return this.F ? this.F.app.T : 2.4; }
    sounds(tau) {
      const a = this.lastTau;
      this.lastTau = tau;
      if (a < 0 || tau === a || Math.abs(tau - a) > 0.7 || this.o.silent) return;
      const fwd = tau > a;
      const x = (c) => (fwd ? a < c && tau >= c : a > c && tau <= c);
      for (const m of this.mv) {
        const xm = (q) => x(m.s + m.dur * q);
        if (m.t === 'fold' && xm(0.86)) SFX.crease(0.75);
        if (m.t === 'pre' && (xm(0.5) || xm(0.98))) SFX.crease(0.6);
        if (m.t === 'turn' && xm(0.15)) SFX.rustle(0.7);
      }
      const fm = this.flyM, F = this.F;
      if (fm && F && fwd) for (const e of F.sfx) if (x(fm.s + STAND + e.t)) play(e.name, e.k);
    }
    // the step of the tutorial that is playing at τ (and its progress)
    stepAt(tau) {
      const G = this.groups;
      let i = 0;
      for (let j = 0; j < G.length; j++) if (tau >= G[j].t0 - 0.05) i = j;
      const g = G[i];
      return { i, p: U.clamp((tau - g.t0) / Math.max(0.1, g.t1 - g.t0), 0, 1), done: tau >= this.total };
    }
    // fly away (click), each design in its own way
    leave() { if (!this.leaving) { this.leaving = { t0: QF.time }; SFX.whoosh(1); } }
    leaveAt(M) {
      const k = Math.min(1.4, QF.time - this.leaving.t0), s = (this.planeLen || 330) / 330, st = this.F ? this.F.leave : 'climb';
      _d.set(M.elements[4], M.elements[5], M.elements[6]).normalize(); // model y = nose
      _u.set(M.elements[0], M.elements[1], M.elements[2]).normalize(); // model x = up
      _pa.setFromMatrixPosition(M);
      let turn = null;
      _off.set(0, 0, 0);
      if (st === 'dash') _off.copy(_d).multiplyScalar(k * k * 1700 * s);
      else if (st === 'rocket') { // nose up, then straight up
        const w = sm(0, 0.28, k);
        _f.copy(_d).lerp(_z.set(0, 0, 1), w).normalize();
        turn = _qa.setFromUnitVectors(_d, _f);
        _off.copy(_f).multiplyScalar(k * k * 1500 * s).addScaledVector(_d, 40 * s * w);
      } else if (st === 'loop') { // half a loop up and over, then gone
        const th = Math.min(PI, k * 5.4), R = 120 * s;
        _l.crossVectors(_u, _d).normalize();
        turn = _qa.setFromAxisAngle(_l, -th);
        _off.copy(_d).multiplyScalar(Math.sin(th) * R).addScaledVector(_u, (1 - Math.cos(th)) * R);
        if (k * 5.4 > PI) _off.addScaledVector(_d, -(k - PI / 5.4) * (k - PI / 5.4) * 2400 * s);
      } else if (st === 'spiral') { // a widening orbit, up and away
        const th = k * 7, r = k * k * 260 * s;
        _off.set(Math.sin(th) * r, (1 - Math.cos(th)) * r, k * k * 900 * s);
        turn = _qa.setFromAxisAngle(_z.set(0, 0, 1), th * 0.6);
      } else if (st === 'glide') { // slides away sideways, quietly
        _l.crossVectors(_u, _d).normalize();
        _off.copy(_d).multiplyScalar(k * k * 900 * s).addScaledVector(_l, k * k * 700 * s); _off.z += k * k * 300 * s;
        turn = _qa.setFromAxisAngle(_z.set(0, 0, 1), k * 0.9);
      } else { _off.copy(_d).multiplyScalar(k * k * 900 * s); _off.z += (k * k * 350 + k * 60) * s; }
      if (turn) M.premultiply(_m1.makeTranslation(-_pa.x, -_pa.y, -_pa.z)).premultiply(_m2.makeRotationFromQuaternion(turn)).premultiply(_m1.makeTranslation(_pa.x, _pa.y, _pa.z));
      M.premultiply(_m1.makeTranslation(_off.x, _off.y, _off.z));
    }

    // ---------------------------------------------------------------- camera: three-quarter view that frames what matters
    // folding: the paper; flying: the whole figure, so it reads like a diagram; idling: the plane, close up
    fitFigure(az, el, want, tanH, R, st, out) {
      const P = this.F.frameP, s = this.planeLen, ce = Math.cos(el);
      const dx = ce * Math.cos(az), dy = ce * Math.sin(az), dz = Math.sin(el), rl = Math.hypot(dx, dy) || 1;
      const rx = -dy / rl, ry = dx / rl; // right (horizontal)
      const ux = -ry * dz, uy = rx * dz, uz = -(rx * dy - ry * dx); // camera up = right × forward
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < P.length; i += 3) {
        const x = P[i] * s, y = P[i + 1] * s, z = P[i + 2] * s;
        const a = x * rx + y * ry, b = x * ux + y * uy + z * uz, c = x * dx + y * dy + z * dz;
        if (a < x0) x0 = a; if (a > x1) x1 = a; if (b < y0) y0 = b; if (b > y1) y1 = b; if (c < z0) z0 = c; if (c > z1) z1 = c;
      }
      const ca = (x0 + x1) / 2, cb = (y0 + y1) / 2, cc = (z0 + z1) / 2;
      out.x = rx * ca + ux * cb + dx * cc; out.y = ry * ca + uy * cb + dy * cc; out.z = ux * 0 + uz * cb + dz * cc;
      const m = 0.5 * s, kx = R.h / (tanH * want * st.w), ky = R.h / (tanH * want * st.h);
      let dist = 0;
      for (let i = 0; i < P.length; i += 3) {
        const x = P[i] * s - out.x, y = P[i + 1] * s - out.y, z = P[i + 2] * s - out.z;
        const a = x * rx + y * ry, b = x * ux + y * uy + z * uz, c = x * dx + y * dy + z * dz;
        dist = Math.max(dist, c + (Math.abs(a) + m) * kx, c + (Math.abs(b) + m) * ky);
      }
      out.dist = dist;
      out.ext = Math.max(x1 - x0, z1 - z0, y1 - y0) * 0.62 + s;
      return out;
    }
    frame(dt, snap) {
      const v = this.view, c = this.cam, R = v.rect;
      if (!R) return;
      const fm = this.flyM, F = this.F, s = this.planeLen || 330, tau = this.tau;
      const tf = fm ? tau - fm.s : -1, ft = tf - STAND;
      const tanH = Math.tan((v.cam.fov * PI) / 360), want = v.fit || 0.62, flat = !!this.o.flatFit;
      let mode = 'paper';
      if (this.arriving) mode = 'land';
      else if (fm && F && tf > 0.5) mode = ft < F.T - 0.9 ? 'flight' : 'idle';
      // the figure's own camera height while it flies
      const intro = this.o.fixedEl != null ? 0 : sm(0, 1.4, tau);
      let el = this.o.fixedEl != null ? this.o.fixedEl : U.lerp(1.53, this.o.el || 0.9, intro), azo = 0;
      if (F && fm && !this.arriving && this.o.fixedEl == null) {
        const w = sm(0.2, 1.5, tf) * (1 - sm(F.T - 0.4, F.T + 1.6, ft));
        el = U.lerp(el, F.cam.el + (QF.mobile() ? 0.12 : 0), w); azo = (F.cam.az || 0) * w;
      }
      const azT = -PI / 2 + (flat ? 0 : this.o.az != null ? this.o.az : -0.16) + azo + (flat ? 0 : 0.035 * Math.sin(QF.time * 0.11)) + (!flat && QF.mouse && !QF.touch ? QF.mouse.nx * 0.05 : 0);
      if (!c.init || snap) { c.az = azT; c.el = el; }
      c.az = U.damp(c.az, azT, 2.4, dt); c.el = U.damp(c.el, el, mode === 'flight' ? 1.6 : 3, dt);
      let cx, cy, cz, dist, ext;
      if (mode === 'flight') {
        const f = this.fitFigure(c.az, c.el, want, tanH, R, v.stage, _fit);
        cx = f.x; cy = f.y; cz = f.z; dist = f.dist; ext = f.ext;
      } else {
        let size;
        if (mode === 'idle') { const C = F.idleC; cx = C.x * s; cy = C.y * s; cz = C.z * s; size = s * (1.18 + 2 * F.idleR); }
        else if (mode === 'land') { cx = 0.3 * s; cy = 0; cz = 0.12 * s; size = s * 1.25; }
        else {
          const bb = this.bounds(this.M);
          cx = (bb[0] + bb[3]) / 2; cy = (bb[1] + bb[4]) / 2; cz = Math.max(0, (bb[2] + bb[5]) / 2);
          size = Math.max(bb[3] - bb[0], bb[4] - bb[1], 160);
          if (flat) dist = Math.max((bb[3] - bb[0]) * R.h / (2 * tanH * 0.97 * v.stage.w), (bb[4] - bb[1]) * R.h / (2 * tanH * 0.97 * v.stage.h)) + (bb[5] - bb[2]);
        }
        if (dist == null) dist = (size * R.h) / (2 * tanH * want * Math.min(v.stage.w, v.stage.h));
        ext = Math.max(size * 1.1, 420);
      }
      if (!c.init || snap) { c.tx = cx; c.ty = cy; c.tz = cz; c.dist = dist; c.init = true; }
      const kk = mode === 'flight' ? 1.25 : 1.8;
      c.tx = U.damp(c.tx, cx, kk, dt); c.ty = U.damp(c.ty, cy, kk, dt); c.tz = U.damp(c.tz, cz, kk, dt);
      c.dist = U.damp(c.dist, dist, mode === 'flight' ? 1.5 : 1.3, dt);
      const cam = v.cam, ce = Math.cos(c.el), az = c.az;
      cam.position.set(c.tx + c.dist * ce * Math.cos(az), c.ty + c.dist * ce * Math.sin(az), c.tz + c.dist * Math.sin(c.el));
      cam.up.set(0, 0, 1);
      cam.lookAt(c.tx, c.ty, c.tz);
      cam.near = c.dist * 0.05; cam.far = c.dist * 6;
      cam.aspect = R.w / R.h;
      cam.setViewOffset(R.w, R.h, R.w / 2 - v.stage.cx, R.h / 2 - v.stage.cy, R.w, R.h);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      v.focus.set(c.tx, c.ty, 0); v.extent = ext;
      if (this.lmat) this.lmat.uniforms.uRes.value.set(R.w / 2, R.h / 2);
      this.notesAt();
    }
    dispose() {
      this.view.set.remove(this.root);
      this.sheet.geo.dispose();
      const U2 = this.mat.userData.U;
      if (this.mat.map) this.mat.map.dispose();
      if (U2 && U2.uHasBack.value) U2.uBackMap.value.dispose();
      this.mat.dispose(); this.bumpT.dispose();
      (this.marks || []).forEach((k) => { k.g.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); k.lm.dispose(); k.am.dispose(); });
      if (this.line) { this.line.geometry.dispose(); this.lmat.dispose(); }
      (this.notes || []).forEach((n) => n.el.remove());
    }
  }
  function play(name, k) {
    if (name === 'lock') { SFX.tick(); SFX.crease(0.5); return; }
    if (SFX[name]) SFX[name](k);
  }
  const _m1 = new T.Matrix4(), _m2 = new T.Matrix4(), _mA = new T.Matrix4(), _mB = new T.Matrix4();
  const _v = new T.Vector3(), _f = new T.Vector3(), _u = new T.Vector3(), _l = new T.Vector3(), _p = new T.Vector3(), _d = new T.Vector3(), _z = new T.Vector3(), _off = new T.Vector3();
  const _q = new T.Quaternion(), _fit = {};
  const _pa = new T.Vector3(), _pb = new T.Vector3(), _qa = new T.Quaternion(), _qb = new T.Quaternion(), _sa = new T.Vector3(), _sb = new T.Vector3();
  function blend(A, B, k, out) {
    A.decompose(_pa, _qa, _sa); B.decompose(_pb, _qb, _sb);
    _pa.lerp(_pb, k); _qa.slerp(_qb, k);
    return out.compose(_pa, _qa, _sa.set(1, 1, 1));
  }
  FL.Act = Act;
  FL.film = film;
  FL.STAND = STAND;
})();
