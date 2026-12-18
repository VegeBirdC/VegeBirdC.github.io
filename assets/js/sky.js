/* sky.js — flight patterns. Every plane flies its own figure, written the way a pilot's card reads: straight legs,
 * turns, pull-ups, a pivot at the top… (each one picked from how that design really flies). A figure is baked once
 * into a table of poses: the speed trades height for pace (slow over the top, fast in a dive), and the attitude comes
 * from coordinated flight — lift = turn + gravity — so a plane banks into a turn and hangs upside down at the top of a
 * loop. Where that says nothing (straight up, straight down, a pivot), the pilot's own attitude is held, and rolls
 * written into the figure are added there. Units: the plane's length = 1, seconds. The table plane is z = 0, the
 * camera looks from −y, so x runs left → right and y away from the viewer. */
(function () {
  'use strict';
  const QF = window.QF, T = window.THREE, PI = Math.PI, D2R = PI / 180;
  if (!T || QF.nogl) return;
  const SKY = (QF.sky = {});
  const v3 = (x, y, z) => new T.Vector3(x, y, z);
  const ZUP = v3(0, 0, 1);
  const sstep = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  const sm5 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10));
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const lerp = (a, b, t) => a + (b - a) * t;
  const wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI));

  // ================================================================ the pilot: a figure as legs, arcs and curves
  class Pilot {
    constructor(p, f, u) {
      this.p = p.clone(); this.f = f.clone().normalize();
      this.u = (u || ZUP).clone().addScaledVector(this.f, -(u || ZUP).dot(this.f)).normalize();
      this.pts = []; this.k = 1; this.len = 0; this.marks = []; this.sfx = [];
      this._push(this.p, 0, 0);
    }
    _push(p, hold, roll) {
      const L = this.pts[this.pts.length - 1];
      if (L) this.len += Math.hypot(p.x - L.x, p.y - L.y, p.z - L.z);
      this.pts.push({ x: p.x, y: p.y, z: p.z, k: this.k, hold: hold ? 1 : 0, roll: roll || 0, s: this.len });
    }
    // annotations: o.mark = [zh, en, side, at] (at = 0…1 along the segment), o.snd = name | [name, k, at]
    _note(o, d) {
      if (o.mark) { const m = o.mark; this.marks.push({ s: this.len + d * (m[3] != null ? m[3] : 0.5), zh: m[0], en: m[1] || '', side: m[2] || 't' }); }
      if (o.snd) { const a = Array.isArray(o.snd) ? o.snd : [o.snd]; this.sfx.push({ s: this.len + d * (a[2] || 0), name: a[0], k: a[1] != null ? a[1] : 1 }); }
    }
    spd(k) { this.k = k; return this; }
    // straight leg along the heading; o.dz bends it into a smooth climb/descent, o.roll (degrees) rolls about the nose
    go(d, o) {
      o = o || {};
      this._note(o, d);
      const n = Math.max(2, Math.ceil(d / 0.01)), p0 = this.p.clone(), dz = o.dz || 0, r = (o.roll || 0) * D2R, p = v3();
      for (let i = 1; i <= n; i++) {
        const u = i / n;
        p.copy(p0).addScaledVector(this.f, d * u); p.z += dz * sstep(u);
        this._push(p, o.hold, r ? r / n : 0);
      }
      this.p.copy(p);
      if (r) this.u.applyAxisAngle(this.f, r);
      return this;
    }
    // the heading turns about `axis` by deg on a circle of radius r (centre on the side the nose turns to)
    arc(axis, deg, r, o) {
      o = o || {};
      const a = axis.clone().normalize(), th = deg * D2R, d = Math.abs(th) * r;
      this._note(o, d);
      const side = v3().crossVectors(a, this.f).normalize().multiplyScalar(Math.sign(th));
      const c = this.p.clone().addScaledVector(side, r), rel = this.p.clone().sub(c), f0 = this.f.clone(), u0 = this.u.clone(), dz = o.dz || 0;
      const n = Math.max(3, Math.ceil(d / 0.01)), q = new T.Quaternion(), p = v3();
      for (let i = 1; i <= n; i++) {
        const u = i / n;
        q.setFromAxisAngle(a, th * u);
        p.copy(rel).applyQuaternion(q).add(c); p.z += dz * (o.lin ? u : sstep(u));
        this._push(p, o.hold, 0);
      }
      q.setFromAxisAngle(a, th);
      this.f.copy(f0).applyQuaternion(q); this.u.copy(u0).applyQuaternion(q);
      this.p.copy(p);
      return this;
    }
    left(deg, r, o) { return this.arc(ZUP, deg, r, o); }
    right(deg, r, o) { return this.arc(ZUP, -deg, r, o); }
    pull(deg, r, o) { return this.arc(v3().crossVectors(this.f, this.u), deg, r, o); } // nose toward the pilot's head
    push(deg, r, o) { return this.arc(v3().crossVectors(this.u, this.f), deg, r, o); }
    yaw(deg, r, o) { return this.arc(this.u.clone(), deg, r, Object.assign({ hold: 1 }, o)); } // a pivot: the nose swings round the plane's up axis
    // smooth curve (cubic Hermite) to a point and a heading
    to(P, F, o) {
      o = o || {};
      const p0 = this.p.clone(), f1 = F.clone().normalize(), ch = p0.distanceTo(P), h = ch * (o.h || 1);
      this._note(o, ch);
      const m0 = this.f.clone().multiplyScalar(h), m1 = f1.clone().multiplyScalar(h), n = Math.max(4, Math.ceil(ch / 0.006)), p = v3();
      for (let i = 1; i <= n; i++) {
        const t = i / n, t2 = t * t, t3 = t2 * t;
        const a = 2 * t3 - 3 * t2 + 1, b = t3 - 2 * t2 + t, c = -2 * t3 + 3 * t2, e = t3 - t2;
        p.set(a * p0.x + b * m0.x + c * P.x + e * m1.x, a * p0.y + b * m0.y + c * P.y + e * m1.y, a * p0.z + b * m0.z + c * P.z + e * m1.z);
        this._push(p, o.hold, 0);
      }
      this.p.copy(P); this.f.copy(f1);
      this.u.copy(ZUP).addScaledVector(f1, -f1.z).normalize();
      return this;
    }
    // any parametric piece fn(t) (absolute positions); o.k(t) sets the speed along it, o.marks = [[t, zh, en, side]]
    curve(fn, t0, t1, o) {
      o = o || {};
      const N = o.n || 1600, p = v3(), q = v3();
      const at = (t) => fn(t, p);
      let prev = this.p.clone();
      const mk = (o.marks || []).slice().sort((a, b) => a[0] - b[0]);
      for (let i = 1; i <= N; i++) {
        const t = lerp(t0, t1, i / N);
        while (mk.length && (mk[0][0] - t0) / (t1 - t0) <= i / N) { const m = mk.shift(); this.marks.push({ s: this.len, zh: m[1], en: m[2] || '', side: m[3] || 't' }); }
        while (o.snds && o.snds.length && (o.snds[0][0] - t0) / (t1 - t0) <= i / N) { const m = o.snds.shift(); this.sfx.push({ s: this.len, name: m[1], k: m[2] != null ? m[2] : 1 }); }
        if (o.k) this.k = o.k(t);
        at(t);
        if (p.distanceToSquared(prev) < 1e-10) continue;
        this._push(p, o.hold, 0); prev.copy(p);
      }
      fn(t1 - (t1 - t0) * 1e-3, q);
      this.f.copy(p).sub(q).normalize();
      this.p.copy(p);
      this.u.copy(ZUP).addScaledVector(this.f, -this.f.z).normalize();
      return this;
    }
  }
  SKY.Pilot = Pilot;

  // ================================================================ bake: speed, time, attitude
  // o: { V cruise speed, ek height→speed (per unit of height), emin, g (in this slow motion), launch, v0, a0 }
  function gauss(arr, sig, keepEnds) {
    const n = arr.length, out = new Float64Array(n), W = Math.ceil(sig * 3);
    if (sig < 0.5) { out.set(arr); return out; }
    const w = []; for (let j = -W; j <= W; j++) w.push(Math.exp(-(j * j) / (2 * sig * sig)));
    for (let i = 0; i < n; i++) {
      let s = 0, ws = 0;
      for (let j = -W; j <= W; j++) {
        let k = i + j, v;
        if (k < 0) v = keepEnds ? 2 * arr[0] - arr[-k] : arr[0];
        else if (k > n - 1) v = keepEnds ? 2 * arr[n - 1] - arr[2 * (n - 1) - k] : arr[n - 1];
        else v = arr[k];
        if (!isFinite(v)) v = arr[clamp(k, 0, n - 1)];
        s += v * w[j + W]; ws += w[j + W];
      }
      out[i] = s / ws;
    }
    return out;
  }
  function bake(P, o) {
    const raw = P.pts, L = raw[raw.length - 1].s, h0 = 0.008, n = Math.max(3, Math.round(L / h0) + 1), h = L / (n - 1);
    const px = new Float64Array(n), py = new Float64Array(n), pz = new Float64Array(n), kk = new Float64Array(n), hold = new Uint8Array(n), droll = new Float64Array(n);
    // 1 · resample evenly along the length (roll increments are summed into the samples they fall in)
    let j = 0;
    for (let i = 0; i < n; i++) {
      const s = i * h;
      while (j < raw.length - 2 && raw[j + 1].s < s) j++;
      const a = raw[j], b = raw[j + 1] || a, u = b.s > a.s ? clamp((s - a.s) / (b.s - a.s), 0, 1) : 0;
      px[i] = lerp(a.x, b.x, u); py[i] = lerp(a.y, b.y, u); pz[i] = lerp(a.z, b.z, u);
      kk[i] = lerp(a.k, b.k, u); hold[i] = u < 0.5 ? a.hold : b.hold;
    }
    for (let r = 1; r < raw.length; r++) if (raw[r].roll) droll[clamp(Math.round(raw[r].s / h), 0, n - 1)] += raw[r].roll;
    // 2 · soften the joints between pieces (curvature steps become a roll-in)
    const sx = gauss(px, 3.5, true), sy = gauss(py, 3.5, true), sz = gauss(pz, 3.5, true);
    // 3 · speed: cruise × the figure's own pace × height traded for speed × the launch
    const V = o.V || 1.4, ek = o.ek != null ? o.ek : 0.35, emin = o.emin || 0.16, zr = sz[0], launch = o.launch || 0.7, v0 = o.v0 != null ? o.v0 : 0.38;
    let v = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const e = Math.sqrt(Math.max(emin, 1 + ek * (zr - sz[i])));
      v[i] = V * kk[i] * e * lerp(v0, 1, sstep((i * h) / launch));
    }
    v = gauss(v, 0.14 / h, false);
    // 4 · time
    const t = new Float64Array(n);
    for (let i = 1; i < n; i++) t[i] = t[i - 1] + h / Math.max(0.02, 0.5 * (v[i] + v[i - 1]));
    // 5 · velocity and acceleration (central differences in time)
    const vx = new Float64Array(n), vy = new Float64Array(n), vz = new Float64Array(n), ax = new Float64Array(n), ay = new Float64Array(n), az = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dt = t[b] - t[a] || 1e-6;
      vx[i] = (sx[b] - sx[a]) / dt; vy[i] = (sy[b] - sy[a]) / dt; vz[i] = (sz[b] - sz[a]) / dt;
    }
    const svx = gauss(vx, 2, false), svy = gauss(vy, 2, false), svz = gauss(vz, 2, false);
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dt = t[b] - t[a] || 1e-6;
      ax[i] = (svx[b] - svx[a]) / dt; ay[i] = (svy[b] - svy[a]) / dt; az[i] = (svz[b] - svz[a]) / dt;
    }
    const sax = gauss(ax, 4, false), say = gauss(ay, 4, false), saz = gauss(az, 4, false);
    // 6 · roll angle about the path, measured against a frame that is carried along without twisting
    const g = o.g || 4, Tn = [], Rf = [], phi = new Float64Array(n);
    const Tv = v3(), R = v3(), B = v3(), W = v3();
    let phH = 0, ph = 0;
    for (let i = 0; i < n; i++) {
      Tv.set(svx[i], svy[i], svz[i]);
      if (Tv.lengthSq() < 1e-12) Tv.copy(i ? Tn[i - 1] : P.f); Tv.normalize();
      if (i === 0) R.copy(ZUP).addScaledVector(Tv, -Tv.z); else R.copy(Rf[i - 1]).addScaledVector(Tv, -R.copy(Rf[i - 1]).dot(Tv));
      if (R.lengthSq() < 1e-9) R.set(0, 0, 1).cross(Tv); R.normalize();
      B.crossVectors(Tv, R);
      Tn.push(Tv.clone()); Rf.push(R.clone());
      // coordinated flight: lift points along (turning acceleration + gravity), perpendicular to the path
      W.set(sax[i], say[i], saz[i] + g); W.addScaledVector(Tv, -W.dot(Tv));
      const w = W.length() / g, physics = Math.atan2(W.dot(B), W.dot(R));
      const held = i ? phH + droll[i] : 0;
      if (hold[i] || i === 0) { ph = hold[i] ? held : physics; }
      else {
        const k = sstep((w - 0.32) / 0.3);
        ph = held + wrap(physics - held) * k;
      }
      phi[i] = ph; phH = ph;
    }
    for (let i = 1; i < n; i++) phi[i] = phi[i - 1] + wrap(phi[i] - phi[i - 1]); // unwrap
    // smooth the roll in time (a plane rolls into a turn, it does not snap)
    const sig = o.rollT || 0.12, sp = new Float64Array(n);
    for (let i = 0, a = 0, b = 0; i < n; i++) {
      while (t[a] < t[i] - 3 * sig) a++;
      while (b < n - 1 && t[b + 1] <= t[i] + 3 * sig) b++;
      let s = 0, ws = 0;
      for (let k = a; k <= b; k++) { const d = (t[k] - t[i]) / sig, wk = Math.exp(-0.5 * d * d); s += phi[k] * wk; ws += wk; }
      sp[i] = s / ws;
    }
    // 7 · attitude: forward, left, up (+ a little angle of attack when slow)
    const pos = new Float32Array(n * 3), quat = new Float32Array(n * 4), lft = new Float32Array(n * 3), tt = new Float32Array(n);
    const F = v3(), Uu = v3(), Lw = v3(), M = new T.Matrix4(), Q = new T.Quaternion();
    const a0 = o.a0 != null ? o.a0 : 0.045;
    const box = new T.Box3();
    for (let i = 0; i < n; i++) {
      F.copy(Tn[i]); Uu.copy(Rf[i]).multiplyScalar(Math.cos(sp[i])); B.crossVectors(F, Rf[i]); Uu.addScaledVector(B, Math.sin(sp[i])).normalize();
      const al = clamp(a0 * Math.pow(V / Math.max(0.05, v[i]), 2), 0, 0.2);
      if (al > 1e-4) { const c = Math.cos(al), s = Math.sin(al), fx = F.x, fy = F.y, fz = F.z; F.set(fx * c + Uu.x * s, fy * c + Uu.y * s, fz * c + Uu.z * s); Uu.set(Uu.x * c - fx * s, Uu.y * c - fy * s, Uu.z * c - fz * s); }
      Lw.crossVectors(Uu, F).normalize();
      M.makeBasis(F, Lw, Uu); Q.setFromRotationMatrix(M);
      if (i && Q.x * quat[i * 4 - 4] + Q.y * quat[i * 4 - 3] + Q.z * quat[i * 4 - 2] + Q.w * quat[i * 4 - 1] < 0) { Q.x *= -1; Q.y *= -1; Q.z *= -1; Q.w *= -1; }
      pos[i * 3] = sx[i]; pos[i * 3 + 1] = sy[i]; pos[i * 3 + 2] = sz[i];
      quat[i * 4] = Q.x; quat[i * 4 + 1] = Q.y; quat[i * 4 + 2] = Q.z; quat[i * 4 + 3] = Q.w;
      lft[i * 3] = Lw.x; lft[i * 3 + 1] = Lw.y; lft[i * 3 + 2] = Lw.z;
      tt[i] = t[i];
      box.expandByPoint(v3(sx[i], sy[i], sz[i]));
    }
    const at = (s) => t[clamp(Math.round(s / h), 0, n - 1)];
    const idx = (s) => clamp(Math.round(s / h), 0, n - 1);
    return {
      n, h, L, T: t[n - 1], t: tt, p: pos, q: quat, lf: lft, v: Float32Array.from(v), box,
      marks: P.marks.map((m) => { const i = idx(m.s); return { t: at(m.s), s: i * h, i, p: v3(sx[i], sy[i], sz[i]), zh: m.zh, en: m.en, side: m.side }; }),
      sfx: P.sfx.map((e) => ({ t: at(e.s), name: e.name, k: e.k })),
      endP: v3(sx[n - 1], sy[n - 1], sz[n - 1]), endF: Tn[n - 1].clone().setZ(0).normalize(), endV: v[n - 1],
    };
  }
  // pose at time ft along a baked table → position p (plane lengths) and attitude q
  function sampler(B) {
    const q0 = new T.Quaternion(), q1 = new T.Quaternion();
    return (ft, p, q) => {
      const t = B.t, n = B.n;
      let i;
      if (ft <= 0) i = 0; else if (ft >= t[n - 1]) i = n - 2;
      else { let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t[m] <= ft) lo = m; else hi = m; } i = lo; }
      const u = clamp((ft - t[i]) / Math.max(1e-6, t[i + 1] - t[i]), 0, 1), P = B.p, Q = B.q;
      p.set(lerp(P[i * 3], P[i * 3 + 3], u), lerp(P[i * 3 + 1], P[i * 3 + 4], u), lerp(P[i * 3 + 2], P[i * 3 + 5], u));
      q0.set(Q[i * 4], Q[i * 4 + 1], Q[i * 4 + 2], Q[i * 4 + 3]); q1.set(Q[i * 4 + 4], Q[i * 4 + 5], Q[i * 4 + 6], Q[i * 4 + 7]);
      q.slerpQuaternions(q0, q1, u);
      return (i + u) * B.h; // distance flown
    };
  }

  // ================================================================ idling after the figure
  const _f = v3(), _l = v3(), _u = v3(), _m = new T.Matrix4(), _a = v3(), _b = v3(), _c = v3();
  function attitude(F, bank, pitch, q) { // heading F (any), bank about it, nose up by pitch → quaternion
    _f.copy(F).normalize(); _u.copy(ZUP).addScaledVector(_f, -_f.z);
    if (_u.lengthSq() < 1e-6) _u.set(1, 0, 0); _u.normalize();
    if (bank) _u.applyAxisAngle(_f, bank);
    _l.crossVectors(_u, _f).normalize();
    if (pitch) { _f.applyAxisAngle(_l, -pitch); _u.applyAxisAngle(_l, -pitch); }
    _m.makeBasis(_f, _l, _u); return q.setFromRotationMatrix(_m);
  }
  // hovering in place: the end of the figure, breathing; s = how still, o.up = nose up, o.nod = the heavy nose dips
  function hover(o) {
    o = o || {};
    return (B, ti, mx, p, q) => {
      const r = sstep(ti / 1.8), s = o.still ? 0.35 : 1;
      p.copy(B.endP);
      p.x += Math.sin(ti * 0.55) * 0.032 * r * s; p.y += (Math.cos(ti * 0.43) - 1) * 0.026 * r * s; p.z += Math.sin(ti * 1.05) * 0.028 * r * s;
      if (o.kite) { p.x += Math.sin(ti * 0.31) * 0.06 * r; p.y += Math.sin(ti * 0.23) * 0.05 * r; }
      let yaw = (Math.sin(ti * 0.33) * 0.1 * s + mx * 0.18) * r;
      if (o.eager) yaw += Math.sin(ti * 2.7) * Math.sin(ti * 0.61) * 0.06 * r;
      let pitch = (o.up || 0) * r + Math.sin(ti * 0.8) * 0.02 * s;
      if (o.nod) pitch -= Math.pow(Math.max(0, Math.sin(ti * 0.9 - 1)), 8) * 0.38 * r;
      const bank = (Math.sin(ti * 0.7) * 0.07 * s - mx * 0.12) * r + (o.kite ? Math.sin(ti * 0.31 + 1.2) * 0.12 * r : 0);
      _a.copy(B.endF).applyAxisAngle(ZUP, yaw);
      return attitude(_a, bank, pitch, q);
    };
  }
  // circling on: a small copy of the figure's own curve, continued from where the figure ended
  function circling(fn, g) {
    return (B, ti, mx, p, q) => {
      const w = B.idleW, t0 = B.idleT0;
      fn(t0 + w * ti, p); fn(t0 + w * (ti - 0.04), _a); fn(t0 + w * (ti + 0.04), _b);
      _c.copy(_b).sub(_a).divideScalar(0.08);               // velocity
      const ac = _b.clone().add(_a).addScaledVector(p, -2).divideScalar(0.0016); // acceleration
      ac.z += g; ac.addScaledVector(_c.clone().normalize(), -ac.dot(_c.clone().normalize()));
      _f.copy(_c).normalize(); _u.copy(ac).normalize(); _l.crossVectors(_u, _f).normalize(); _u.crossVectors(_f, _l);
      _m.makeBasis(_f, _l, _u); return q.setFromRotationMatrix(_m);
    };
  }

  // ================================================================ the seven figures
  const P0 = () => v3(0, 0, 0.21), F0 = () => v3(1, 0, 0);
  const HOV = -35.5; // degrees: the heading that shows a plane three-quarters toward the camera
  const DES = (SKY.designs = {});

  // 01 · Nakamura Lock — a sailplane: the standard five-leg traffic pattern, flown by the book, then locked in place
  DES.nakamura = () => {
    const P = new Pilot(P0(), F0());
    P.go(1.9, { dz: 0.5, mark: ['一边', 'UPWIND', 'b', 0.42], snd: 'whoosh' });
    P.left(90, 0.42, { dz: 0.09, snd: ['tick', 1, 0.5] });
    P.go(1.0, { mark: ['二边', 'CROSSWIND', 'r'] });
    P.left(90, 0.42, { snd: ['tick', 1, 0.5] });
    P.go(2.4, { mark: ['三边', 'DOWNWIND', 't'] });
    P.left(90, 0.42, { dz: -0.08, snd: ['tick', 1, 0.5] });
    P.go(1.0, { dz: -0.16, mark: ['四边', 'BASE', 'l'] });
    P.left(90 + HOV, 0.42, { dz: -0.06, snd: ['tick', 1, 0.5] });
    P.spd(0.62).go(0.55, { dz: -0.08, mark: ['五边', 'FINAL', 'b'] });
    P.spd(0.1).go(0.34, { dz: -0.04, mark: ['锁定', 'LOCKED', 'r', 1], snd: ['lock', 1, 0.85] });
    return { P, o: { V: 1.45, ek: 0.25, g: 4.2 }, cam: { el: 1.0, az: 0 }, idle: hover({ still: 1 }), leave: 'climb', name: ['五边航线', 'Traffic pattern'] };
  };
  // 02 · Basic Dart — fast and straight: a dash from 0 to 1, an Immelmann turn (half loop, half roll), and back
  DES.dart = () => {
    const P = new Pilot(P0(), F0());
    P.go(2.5, { dz: 0.14, mark: ['0', '', 'b', 0.04], snd: 'whoosh' });
    P.pull(180, 0.48, { mark: ['1', 'IMMELMANN', 't', 0.5], snd: ['whoosh', 0.7, 0.2] });
    P.go(0.6, { hold: 1, roll: 180, snd: ['rustle', 0.7, 0.3] });
    P.go(2.3, { dz: -0.3, mark: ['从 0 到 1', 'PHOTOS CAN FLY', 't', 0.45] });
    P.left(180 + HOV, 0.55, { dz: -0.42 });
    P.spd(0.5).go(0.38, { dz: -0.05 });
    P.spd(0.1).go(0.26, { dz: -0.02 });
    return { P, o: { V: 2.35, ek: 0.45, g: 4.2, v0: 0.3, launch: 0.9 }, cam: { el: 0.74, az: -0.06 }, idle: hover({ eager: 1 }), leave: 'dash', name: ['直线往返', 'Out and back'] };
  };
  // 03 · Lift Off — "straight up like a rocket": climb with a quarter roll, stall turn at the top, dive, pull out toward you
  DES.liftoff = () => {
    const P = new Pilot(P0(), F0());
    P.go(0.5, { snd: 'whoosh' });
    P.pull(90, 0.36, { snd: ['whoosh', 0.8, 0.6] });
    P.go(1.5, { hold: 1, roll: 90, mark: ['升空', 'LIFT OFF', 'r', 0.55] });
    P.spd(0.42).yaw(180, 0.12, { mark: ['失速倒转', 'STALL TURN', 't', 0.5], snd: ['rustle', 0.9, 0.3] });
    P.spd(1).go(1.32, { hold: 1 });
    P.pull(90, 0.4, { snd: ['whoosh', 1, 0.1], mark: ['即刻出发', 'LAUNCH YOUR JOURNEY', 'b', 0.7] });
    P.left(90 + HOV, 0.5, { dz: 0.07 });
    P.spd(0.45).go(0.32);
    P.spd(0.1).go(0.24);
    return { P, o: { V: 2.15, ek: 0.42, emin: 0.1, g: 4.2, v0: 0.34 }, cam: { el: 0.5, az: 0 }, idle: hover({ up: 0.1 }), leave: 'rocket', name: ['火箭升空', 'Straight up like a rocket'] };
  };
  // 04 · Hunting Flight — the hawk: soar up in a thermal (before), stoop (during), skim fast and far (after)
  DES.hunting = () => {
    const P = new Pilot(P0(), F0());
    P.go(0.32, { snd: 'whoosh' });
    P.left(360, 0.55, { dz: 1.38, lin: 1, mark: ['招聘前 · 盘旋', 'SOAR', 'l', 0.52] });
    P.push(40, 0.32, { snd: ['whoosh', 1, 0.6] });
    P.go(1.98, { mark: ['招聘中 · 俯冲', 'STOOP', 'r', 0.45] });
    P.pull(40, 0.5);
    P.go(1.05, { mark: ['招聘后 · 掠远', 'SKIM', 'b', 0.5], snd: ['rustle', 0.6, 0.3] });
    P.right(-HOV, 0.62, { dz: 0.27 });
    P.spd(0.45).go(0.3, { dz: 0.02 });
    P.spd(0.1).go(0.24);
    return { P, o: { V: 1.55, ek: 0.5, g: 4.2 }, cam: { el: 0.5, az: 0 }, idle: hover({ kite: 1 }), leave: 'climb', name: ['盘旋 · 俯冲 · 掠地', 'Soar, stoop, skim'] };
  };
  // 05 · Bulldog Dart — slow and loyal: an inclined orbit (quick at perigee, lazy at apogee) that settles into a small one
  DES.bulldog = () => {
    const P = new Pilot(P0(), F0());
    const O = v3(0.62, 0.62, 0.64), A = v3(0.18, -0.52, 0.48), a = 1.2, b = 0.8, inc = 0.34, ci = Math.cos(inc), si = Math.sin(inc), s1 = 0.24;
    const th0 = -PI / 2, th1 = th0 + 2 * PI, th2 = th1 + 1.15 * PI;
    const E = (th, sc, C, p) => p.set(C.x + sc * a * Math.cos(th), C.y + sc * b * Math.sin(th) * ci, C.z + sc * b * Math.sin(th) * si);
    const _C = v3();
    const fn = (th, p) => {
      const d = sm5((th - th1) / (th2 - th1));
      _C.copy(O).lerp(A, d);
      return E(th, lerp(1, s1, d), _C, p);
    };
    P.to(fn(th0, v3()), v3(1, 0, 0), { h: 0.9, snd: 'whoosh' });
    P.curve(fn, th0, th2, {
      k: (th) => (1 + 0.3 * Math.cos(th)) * lerp(1, 0.3, sm5((th - th1) / (th2 - th1))),
      marks: [[th0 + 0.02, '入轨', 'ORBIT', 'b'], [0, '近地点', 'PERIGEE', 'r'], [PI, '远地点', 'APOGEE', 'l'], [th1 + 0.5, '陪伴', 'COMPANION', 'r']],
      snds: [[0, 'whoosh', 0.6], [2 * PI, 'whoosh', 0.5]],
    });
    const idleFn = (th, p) => E(th, s1, A, p);
    return { P, o: { V: 1.5, ek: 0.2, g: 4.2, launch: 0.5 }, cam: { el: 0.84, az: 0 }, idle: circling(idleFn, 1.2), idleFn, idleTh: th2, idleR: s1 * a, idleC: A, leave: 'spiral', name: ['卫星轨道', 'Into orbit'] };
  };
  // 06 · V-Wing — "flies quietly", a steady glider: one smooth figure eight (∞), then a small one, on and on
  DES.vwing = () => {
    const P = new Pilot(P0(), F0());
    const a = 1.32, sy = 1.3, hz = 0.14, tj = -Math.asin(Math.sqrt(1 / 3)), t1 = tj + 2 * PI, t2 = t1 + 0.85 * PI, s1 = 0.24;
    const lem = (t, sc, C, p) => { const s = Math.sin(t), c = Math.cos(t), d = 1 + s * s; return p.set(C.x + sc * a * c / d, C.y + sc * a * sy * s * c / d, C.z + sc * hz * Math.sin(t)); };
    const J = v3(0.78, -0.16, 0.4), off = lem(tj, 1, v3(), v3()), C = J.clone().sub(off), A = v3(0.42, -0.62, 0.46);
    const _C = v3();
    const fn = (t, p) => { const d = sm5((t - t1) / (t2 - t1)); _C.copy(C).lerp(A, d); return lem(t, lerp(1, s1, d), _C, p); };
    P.to(J, v3(1, 0, 0), { h: 0.8, snd: 'whoosh' });
    P.curve(fn, tj, t2, {
      k: (t) => lerp(1, 0.34, sm5((t - t1) / (t2 - t1))),
      marks: [[tj + 0.05, 'PROMPT', '', 'b'], [PI / 2, '∞', '', 't'], [PI, '生成', 'GENERATE', 'l'], [t1 + 0.35, '无限生成', 'ENDLESS', 'r']],
    });
    const idleFn = (t, p) => lem(t, s1, A, p);
    return { P, o: { V: 1.45, ek: 0.15, g: 4.2, launch: 0.5 }, cam: { el: 1.02, az: 0 }, idle: circling(idleFn, 1.4), idleFn, idleTh: t2, idleR: s1 * a, idleC: A, leave: 'glide', quiet: 1, name: ['无限滑翔', 'An endless glide'] };
  };
  // 07 · Heavy-Nosed Dart — "make the nose very heavy and it flies loops": three of them, rolling on like a reel
  DES.heavy = () => {
    const P = new Pilot(P0(), F0());
    P.go(0.45, { dz: 0.1, snd: 'whoosh' });
    const x0 = P.p.x, y0 = P.p.y, z0 = P.p.z, adv = 0.76, beta = 0.26, N = 3, r0 = 0.6, r1 = 0.4;
    const rad = (th) => lerp(r0, r1, sstep(th / (2 * PI * N)));
    const fn = (th, p) => { const r = rad(th), w = r * (1 - Math.cos(th)); return p.set(x0 + (adv * th) / (2 * PI) + r * Math.sin(th), y0 + w * Math.sin(beta), z0 + w * Math.cos(beta)); };
    P.curve(fn, 0, 2 * PI * N, {
      marks: [[PI, '01', '', 't'], [3 * PI, '02', '', 't'], [5 * PI, '03', '', 't']],
      snds: [[0.2, 'whoosh', 0.8], [2 * PI, 'whoosh', 0.7], [4 * PI, 'whoosh', 0.6]],
    });
    P.go(0.3);
    P.right(-HOV, 0.55, { dz: 0.12, mark: ['停不下来', 'ON REPEAT', 'b', 0.6] });
    P.spd(0.45).go(0.28);
    P.spd(0.1).go(0.22);
    return { P, o: { V: 2.25, ek: 0.4, g: 2.6, v0: 0.32 }, cam: { el: 0.52, az: -0.05 }, idle: hover({ nod: 1 }), leave: 'loop', name: ['连翻三个筋斗', 'Three loops'] };
  };

  // ---------------------------------------------------------------- approaches (case pages): fly in, end where the figure starts
  const APP = (SKY.approaches = {});
  APP.nakamura = () => { const P = new Pilot(v3(-5.4, -1.6, 1.9), v3(1, 0.28, -0.32)); P.go(3.2); P.spd(0.7).to(P0(), F0(), { h: 0.9 }); return { P, o: { V: 2.5, ek: 0, v0: 1, g: 4.2 } }; };
  APP.dart = () => { const P = new Pilot(v3(-7.2, 0.7, 0.95), v3(1, -0.1, -0.08)); P.go(4.8); P.spd(0.5).to(P0(), F0(), { h: 0.8 }); return { P, o: { V: 3.4, ek: 0, v0: 1, g: 4.2 } }; };
  APP.liftoff = () => { const P = new Pilot(v3(-0.55, 0.15, 5.2), v3(0, 0, -1), v3(1, 0, 0)); P.go(3.9, { hold: 1 }); P.pull(90, 0.38); P.spd(0.6).to(P0(), F0(), { h: 0.8 }); return { P, o: { V: 2.4, ek: 0, v0: 1, g: 4.2 } }; };
  APP.hunting = () => { const P = new Pilot(v3(-4.2, 2.2, 3.4), v3(1, -0.5, -0.75)); P.go(3.1); P.pull(30, 0.6); P.spd(0.6).to(P0(), F0(), { h: 0.9 }); return { P, o: { V: 2.6, ek: 0, v0: 1, g: 4.2 } }; };
  APP.bulldog = () => {
    const P = new Pilot(v3(0, 0, 0), F0()), C = v3(0, 0.8, 0), N = 0.85 * 2 * PI;
    const fn = (th, p) => { const u = (th + N) / N, r = lerp(2.4, 0.8, sm5(u)); return p.set(C.x + r * Math.cos(th - PI / 2), C.y + r * Math.sin(th - PI / 2) + (0.8 - r) * 0, lerp(2.6, 0.21, sm5(u))); };
    const st = fn(-N, v3()); P.p.copy(st); P.pts.length = 0; P.len = 0; P._push(st, 0, 0);
    P.curve(fn, -N, 0, { k: (th) => lerp(1, 0.6, sm5((th + N) / N)) });
    return { P, o: { V: 3.4, ek: 0, v0: 1, g: 4.2 } };
  };
  APP.vwing = () => { const P = new Pilot(v3(-5.2, 2.2, 1.6), v3(1, -0.2, -0.1)); P.right(55, 1.3, { dz: -0.5 }); P.left(70, 1.1, { dz: -0.5 }); P.spd(0.7).to(P0(), F0(), { h: 1 }); return { P, o: { V: 2.7, ek: 0, v0: 1, g: 4.2 } }; };
  APP.heavy = () => { const P = new Pilot(v3(-5.6, 0.1, 0.7), v3(1, 0, -0.06)); P.go(2.1); P.pull(360, 0.5); P.go(0.3); P.spd(0.6).to(P0(), F0(), { h: 0.9 }); return { P, o: { V: 3.2, ek: 0.35, v0: 1, g: 2.6 } }; };

  // ================================================================ public: baked flights, cached per design
  const cache = {};
  SKY.get = (name) => {
    if (cache[name]) return cache[name];
    const D = (DES[name] || DES.dart)();
    const B = bake(D.P, D.o);
    B.sample = sampler(B);
    B.cam = D.cam; B.leave = D.leave; B.name = D.name; B.quiet = !!D.quiet;
    B.idle = D.idle;
    if (D.idleFn) { // the circling idle continues at the speed the figure ended with
      const e = v3(), f = v3(); D.idleFn(D.idleTh, e); D.idleFn(D.idleTh + 1e-3, f);
      B.idleT0 = D.idleTh; B.idleW = B.endV / Math.max(1e-4, f.distanceTo(e) / 1e-3);
      B.idleC = D.idleC.clone(); B.idleR = D.idleR;
    } else { B.idleC = B.endP.clone(); B.idleR = 0.06; }
    // a light copy of the path for framing the camera
    const step = Math.max(1, Math.floor(B.n / 160)), fp = [];
    for (let i = 0; i < B.n; i += step) fp.push(B.p[i * 3], B.p[i * 3 + 1], B.p[i * 3 + 2]);
    fp.push(B.p[B.n * 3 - 3], B.p[B.n * 3 - 2], B.p[B.n * 3 - 1]);
    B.frameP = Float32Array.from(fp);
    const A = (APP[name] || APP.dart)();
    const AB = bake(A.P, A.o);
    AB.sample = sampler(AB);
    B.app = AB;
    return (cache[name] = B);
  };
})();
