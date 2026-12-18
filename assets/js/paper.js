/* paper.js — origami engine.
 * A Sheet is a flat rectangle (or a set of convex pieces) plus a list of fold steps.
 * Each step is one or more simple folds: a line in the *current flat state*, the side that moves,
 * valley (moving part comes up over the top) or mountain (goes underneath), and an angle (π = flat fold).
 * Build time simulates the steps (splitting facets, stacking layers) and stores, per facet, every fold
 * it takes part in as a hinge axis pulled back into the flat sheet frame. Run time places each vertex with
 * the product of those hinge rotations, so any mix of partial angles is a valid pose (fold, unfold, overlap).
 */
(function () {
  'use strict';
  const T = THREE;
  const PAPER = (window.PAPER = {});

  // ------------------------------------------------------------------ 2D helpers
  const EPS = 1e-7;
  function area(p) { let a = 0; for (let i = 0, n = p.length; i < n; i++) { const q = p[i], r = p[(i + 1) % n]; a += q[0] * r[1] - r[0] * q[1]; } return a / 2; }
  function ccw(p) { return area(p) < 0 ? p.slice().reverse() : p; }
  function centroid(p) { let x = 0, y = 0; for (const q of p) { x += q[0]; y += q[1]; } return [x / p.length, y / p.length]; }
  function lineOf(a) { const dx = a[2] - a[0], dy = a[3] - a[1], l = Math.hypot(dx, dy) || 1; return { px: a[0], py: a[1], dx: dx / l, dy: dy / l }; }
  function sideOf(L, x, y) { return L.dx * (y - L.py) - L.dy * (x - L.px); } // > 0: left of the direction
  function reflect(L, q) { const vx = q[0] - L.px, vy = q[1] - L.py, t = vx * L.dx + vy * L.dy; return [L.px + 2 * t * L.dx - vx, L.py + 2 * t * L.dy - vy]; }
  function split(poly, L) {
    const A = [], B = [];
    for (let i = 0, n = poly.length; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n], sa = sideOf(L, a[0], a[1]), sb = sideOf(L, b[0], b[1]);
      if (sa >= -EPS) A.push(a);
      if (sa <= EPS) B.push(a);
      if ((sa > EPS && sb < -EPS) || (sa < -EPS && sb > EPS)) { const t = sa / (sa - sb), p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; A.push(p); B.push(p); }
    }
    return [A.length > 2 && Math.abs(area(A)) > 1e-9 ? A : null, B.length > 2 && Math.abs(area(B)) > 1e-9 ? B : null];
  }
  // Sutherland–Hodgman: subject clipped by a convex counter-clockwise polygon
  function clip(subject, cp) {
    let out = subject;
    for (let i = 0, n = cp.length; i < n && out.length; i++) {
      const a = cp[i], b = cp[(i + 1) % n], ex = b[0] - a[0], ey = b[1] - a[1];
      const inp = out; out = [];
      for (let j = 0, m = inp.length; j < m; j++) {
        const p = inp[j], q = inp[(j + 1) % m];
        const sp = ex * (p[1] - a[1]) - ey * (p[0] - a[0]), sq = ex * (q[1] - a[1]) - ey * (q[0] - a[0]);
        if (sp >= 0) out.push(p);
        if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
      }
    }
    return out;
  }
  function overlap(a, b) { const c = clip(ccw(a), ccw(b)); return c.length > 2 ? Math.abs(area(c)) : 0; }
  // parameter interval [a, b] of the line L(t) = P + t·D that lies inside a convex ccw polygon (grown by tol)
  function lineInPoly(L, poly, tol) {
    let a = -Infinity, b = Infinity;
    for (let i = 0, n = poly.length; i < n; i++) {
      const p = poly[i], q = poly[(i + 1) % n], ex = q[0] - p[0], ey = q[1] - p[1], l = Math.hypot(ex, ey) || 1;
      const nx = -ey / l, ny = ex / l; // inward normal of a ccw edge
      const c = nx * (L.px - p[0]) + ny * (L.py - p[1]) + tol, k = nx * L.dx + ny * L.dy;
      if (Math.abs(k) < 1e-12) { if (c < 0) return null; continue; }
      const t = -c / k;
      if (k > 0) a = Math.max(a, t); else b = Math.min(b, t);
    }
    return a <= b ? [a, b] : null;
  }
  function rotAbout(P, D, ang) {
    const m = new T.Matrix4().makeRotationAxis(D, ang);
    return new T.Matrix4().makeTranslation(P.x, P.y, P.z).multiply(m).multiply(new T.Matrix4().makeTranslation(-P.x, -P.y, -P.z));
  }
  PAPER.geo = { area, ccw, centroid, lineOf, sideOf, reflect, split, clip, overlap, lineInPoly };

  const ease = {
    io: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    fold: (t) => { t = Math.min(1, Math.max(0, t)); return t < 0.42 ? 0.5 * Math.pow(t / 0.42, 2.2) : 1 - 0.5 * Math.pow((1 - t) / 0.58, 3.2); }, // lift slowly, press flat quickly
    out: (t) => 1 - Math.pow(1 - t, 3),
    inOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  };
  PAPER.ease = ease;

  // ------------------------------------------------------------------ Sheet
  class Sheet {
    /* o: { w, h, steps:[{folds:[{line:[x0,y0,x1,y1], move:'left'|'right', dir:'v'|'m', angle, only(f)}]} | fold],
            polys (optional convex pieces instead of the rectangle), grid, eps, curl } */
    constructor(o) {
      this.o = o;
      const w = (this.w = o.w), h = (this.h = o.h);
      this.eps = o.eps != null ? o.eps : Math.min(w, h) * 0.004;
      const hw = w / 2, hh = h / 2;
      let F = (o.polys || [[[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]]).map((p, i) => ({ poly: ccw(p), M: new T.Matrix4(), z: 0, hist: [], src: i }));
      this.n = o.steps.length;
      this.ind = [];
      for (let k = 0; k < this.n; k++) F = this._step(F, o.steps[k], k);
      this.facets = F;
      if (o.noMesh) return;
      this.u = new Float32Array(this.n);
      this.bx = new Float32Array(this.n); // extra bend radius of a fold while it is being made (paper rolls over, then is pressed flat)
      this.curl = o.curl != null ? o.curl : 0.22;
      this._mesh(o.grid || Math.max(w, h) / 34);
      this._creases();
      this.dirty = true;
      this.update();
    }
    statePoly(f) { const e = f.M.elements; return f.poly.map((p) => [e[0] * p[0] + e[4] * p[1] + e[12], e[1] * p[0] + e[5] * p[1] + e[13]]); }
    _step(F, st, k) {
      const folds = st.folds || [st];
      const mv = new Map();
      const side = (fd) => (fd.move === 'right' || fd.move === -1 ? -1 : 1);
      for (let i = 0; i < folds.length; i++) {
        const fd = folds[i], L = lineOf(fd.line), sg = side(fd), next = [];
        for (const f of F) {
          if (mv.has(f) || (fd.only && !fd.only(f, this))) { next.push(f); continue; }
          const sp = this.statePoly(f);
          let mn = Infinity, mx = -Infinity;
          for (const q of sp) { const s = sideOf(L, q[0], q[1]); if (s < mn) mn = s; if (s > mx) mx = s; }
          if (mn < -1e-6 && mx > 1e-6) {
            const inv = f.M.clone().invert();
            const a = new T.Vector3(L.px, L.py, f.z).applyMatrix4(inv), b = new T.Vector3(L.px + L.dx, L.py + L.dy, f.z).applyMatrix4(inv);
            const fl = lineOf([a.x, a.y, b.x, b.y]);
            for (const part of split(f.poly, fl)) {
              if (!part) continue;
              const g = { poly: ccw(part), M: f.M, z: f.z, hist: f.hist.slice(), src: f.src };
              const c = centroid(this.statePoly(g));
              next.push(g);
              if (sideOf(L, c[0], c[1]) * sg > 0) mv.set(g, i);
            }
          } else {
            next.push(f);
            const s = mx > 1e-6 ? 1 : mn < -1e-6 ? -1 : 0;
            if (s * sg > 0) mv.set(f, i);
          }
        }
        F = next;
        // what a diagram would draw for this fold: the crease on the paper, and where the flap goes
        const info = { k, i, px: L.px, py: L.py, dx: L.dx, dy: L.dy, t0: Infinity, t1: -Infinity, zTop: -Infinity, zBot: Infinity, up: (fd.dir || 'v') === 'v', far: 0, fp: [0, 0], c: [0, 0] };
        let ax = 0, ay = 0, aa = 0;
        const polys = F.map((f) => ccw(this.statePoly(f)));
        F.forEach((f, j) => {
          if (mv.get(f) !== i) return;
          const sp = polys[j], iv = lineInPoly(L, sp, 0.6);
          if (iv) { info.t0 = Math.min(info.t0, iv[0]); info.t1 = Math.max(info.t1, iv[1]); }
          const a = Math.abs(area(sp)), c = centroid(sp);
          ax += c[0] * a; ay += c[1] * a; aa += a;
          for (const q of sp) { const d = Math.abs(sideOf(L, q[0], q[1])); if (d > info.far) { info.far = d; info.fp = q.slice(); } }
        });
        if (aa > 0) {
          info.c = [ax / aa, ay / aa];
          F.forEach((f, j) => { const iv = lineInPoly(L, polys[j], 0.6); if (iv && iv[1] > info.t0 - 1 && iv[0] < info.t1 + 1) { info.zTop = Math.max(info.zTop, f.z); info.zBot = Math.min(info.zBot, f.z); } });
          info.r = reflect(L, info.c);
          (this.ind[k] = this.ind[k] || []).push(info);
        }
      }
      // every fold turns its movers as one rigid stack about a single hinge height, so the layer gaps
      // survive partial angles; for flat folds the hinge height is chosen so the flipped stack lands
      // exactly one gap above (valley) or below (mountain) whatever it covers.
      const tol = this.w * this.h * 2e-6;
      const placed = F.filter((f) => !mv.has(f)).map((f) => ({ poly: this.statePoly(f), z: f.z }));
      for (let i = 0; i < folds.length; i++) {
        const fd = folds[i], L = lineOf(fd.line), A = fd.angle != null ? fd.angle : Math.PI;
        const up = (fd.dir || 'v') === 'v', sgn = side(fd) * (up ? 1 : -1);
        const movers = F.filter((f) => mv.get(f) === i);
        if (!movers.length) continue;
        const full = Math.abs(A - Math.PI) < 1e-6;
        let zMin = Infinity, zMax = -Infinity;
        for (const f of movers) { if (f.z < zMin) zMin = f.z; if (f.z > zMax) zMax = f.z; }
        let hgt = up ? zMax : zMin;
        if (full) {
          const polys = movers.map((f) => this.statePoly(f).map((q) => reflect(L, q)));
          let best = null;
          for (const poly of polys) for (const o of placed) if (overlap(poly, o.poly) > tol) best = best == null ? o.z : up ? Math.max(best, o.z) : Math.min(best, o.z);
          // the old top (valley) / bottom (mountain) mover becomes the new bottom / top of the flipped stack
          hgt = best == null ? hgt : up ? (best + this.eps + zMax) / 2 : (best - this.eps + zMin) / 2;
          if (!fd.pre) movers.forEach((f, j) => placed.push({ poly: polys[j], z: 2 * hgt - f.z }));
        }
        for (const f of movers) {
          const zN = full ? 2 * hgt - f.z : f.z;
          const P = new T.Vector3(L.px, L.py, hgt), D = new T.Vector3(L.dx, L.dy, 0);
          const inv = f.M.clone().invert();
          const Pf = P.clone().applyMatrix4(inv), Df = D.clone().transformDirection(inv);
          f.hist.push({ k, px: Pf.x, py: Pf.y, pz: Pf.z, dx: Df.x, dy: Df.y, dz: Df.z, a: sgn * A });
          if (fd.pre) continue; // a pre-crease is folded and opened again: the paper stays as it was
          f.M = rotAbout(P, D, sgn * A).multiply(f.M);
          f.z = zN;
        }
      }
      return F;
    }
    _mesh(g) {
      const hw = this.w / 2, hh = this.h / 2;
      const flat = [], fid = [], idx = [];
      for (let fi = 0; fi < this.facets.length; fi++) {
        const P = this.facets[fi].poly, map = new Map();
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const q of P) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
        const vid = (x, y) => {
          const key = Math.round(x * 1e4) + ',' + Math.round(y * 1e4);
          let v = map.get(key);
          if (v == null) { v = flat.length / 2; flat.push(x, y); fid.push(fi); map.set(key, v); }
          return v;
        };
        const i0 = Math.floor((x0 + hw) / g), i1 = Math.ceil((x1 + hw) / g), j0 = Math.floor((y0 + hh) / g), j1 = Math.ceil((y1 + hh) / g);
        for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) {
          const cx = -hw + i * g, cy = -hh + j * g;
          const c = clip([[cx, cy], [cx + g, cy], [cx + g, cy + g], [cx, cy + g]], P);
          if (c.length < 3 || Math.abs(area(c)) < 1e-9) continue;
          const ids = c.map((q) => vid(q[0], q[1]));
          for (let t = 1; t < ids.length - 1; t++) idx.push(ids[0], ids[t], ids[t + 1]);
        }
      }
      const nv = flat.length / 2;
      this.flat = new Float32Array(flat);
      this.fid = new Uint16Array(fid);
      const geo = new T.BufferGeometry();
      const uv = new Float32Array(nv * 2);
      for (let v = 0; v < nv; v++) { uv[v * 2] = (flat[v * 2] + hw) / this.w; uv[v * 2 + 1] = (flat[v * 2 + 1] + hh) / this.h; }
      this.pos = new T.BufferAttribute(new Float32Array(nv * 3), 3);
      this.nor = new T.BufferAttribute(new Float32Array(nv * 3), 3);
      this.pos.setUsage(T.DynamicDrawUsage); this.nor.setUsage(T.DynamicDrawUsage);
      geo.setAttribute('position', this.pos);
      geo.setAttribute('normal', this.nor);
      geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
      this.aoc = new T.BufferAttribute(new Float32Array(nv * 2), 2); this.aoc.setUsage(T.DynamicDrawUsage);
      geo.setAttribute('aoc', this.aoc);
      geo.setIndex(nv > 65535 ? new T.Uint32BufferAttribute(idx, 1) : new T.Uint16BufferAttribute(idx, 1));
      geo.boundingSphere = new T.Sphere(new T.Vector3(), Math.hypot(this.w, this.h));
      this.geo = geo;
      this.nv = nv;
      // per-step reach (max distance of a moving vertex from its hinge) for the curl
      this.reach = new Float32Array(this.n).fill(1e-6);
      for (let v = 0; v < nv; v++) {
        const f = this.facets[this.fid[v]], x = this.flat[v * 2], y = this.flat[v * 2 + 1];
        for (const H of f.hist) { const d = Math.abs((x - H.px) * H.dy - (y - H.py) * H.dx); if (d > this.reach[H.k]) this.reach[H.k] = d; }
      }
    }
    _creases() {
      // crease segments in the flat frame, + = valley seen from the front (printed) side
      const segs = [];
      for (const f of this.facets) {
        const c = centroid(f.poly);
        for (const H of f.hist) {
          const L = { px: H.px, py: H.py, dx: H.dx, dy: H.dy };
          const s = Math.sign(H.a) * sideOf(L, c[0], c[1]); // dz of the facet under a small positive turn
          for (let i = 0, n = f.poly.length; i < n; i++) {
            const a = f.poly[i], b = f.poly[(i + 1) % n];
            if (Math.abs(sideOf(L, a[0], a[1])) < 1e-4 && Math.abs(sideOf(L, b[0], b[1])) < 1e-4) segs.push([a[0], a[1], b[0], b[1], s > 0 ? 1 : -1, H.k, Math.abs(H.a)]);
          }
        }
      }
      this.segs = segs;
      this._aoTables();
    }
    // per-vertex list of nearby creases on its own facet's boundary: inner corners of folds get darker
    // as the fold closes (valley → front side, mountain → back side)
    _aoTables() {
      const r = (this.aoR = this.o.aoR || Math.min(this.w, this.h) * 0.11);
      const byFacet = this.facets.map(() => []);
      const onEdge = (P, x, y) => {
        for (let i = 0, n = P.length; i < n; i++) {
          const a = P[i], b = P[(i + 1) % n], ex = b[0] - a[0], ey = b[1] - a[1], l2 = ex * ex + ey * ey;
          const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (y - a[1]) * ey) / l2));
          if (Math.hypot(a[0] + ex * t - x, a[1] + ey * t - y) < 1e-3) return true;
        }
        return false;
      };
      this.facets.forEach((f, fi) => this.segs.forEach((s, si) => { if (onEdge(f.poly, s[0], s[1]) && onEdge(f.poly, s[2], s[3])) byFacet[fi].push(si); }));
      const off = new Uint32Array(this.nv + 1), list = [];
      for (let v = 0; v < this.nv; v++) {
        off[v] = list.length / 2;
        const x = this.flat[v * 2], y = this.flat[v * 2 + 1];
        for (const si of byFacet[this.fid[v]]) {
          const s = this.segs[si], ex = s[2] - s[0], ey = s[3] - s[1], l2 = ex * ex + ey * ey || 1;
          const t = Math.max(0, Math.min(1, ((x - s[0]) * ex + (y - s[1]) * ey) / l2));
          const d = Math.hypot(s[0] + ex * t - x, s[1] + ey * t - y);
          if (d < r) { const q = 1 - d / r; list.push(si, q * q); }
        }
      }
      off[this.nv] = list.length / 2;
      this.aoOff = off; this.aoList = new Float32Array(list);
    }
    set(k, u) { if (this.u[k] !== u) { this.u[k] = u; this.dirty = true; } }
    // global fold progress t ∈ [0,1] through all steps in order, ov = overlap between steps (0..0.9)
    seq(t, ov, easing) {
      ov = ov || 0; const e = easing || ease.io;
      const stepLen = 1, gap = 1 - ov, total = (this.n - 1) * gap + stepLen;
      const tau = Math.min(1, Math.max(0, t)) * total;
      for (let k = 0; k < this.n; k++) this.set(k, e(Math.min(1, Math.max(0, (tau - k * gap) / stepLen))));
    }
    update() {
      if (!this.dirty) return false;
      this.dirty = false;
      const u = this.u, bx = this.bx, P = this.pos.array, N = this.nor.array, AO = this.aoc.array, fl = this.flat, F = this.facets, curl = this.curl;
      const cw = new Float32Array(this.n);
      for (let k = 0; k < this.n; k++) cw[k] = u[k] > 0 && u[k] < 1 ? curl * Math.sin(Math.PI * u[k]) / this.reach[k] : 0;
      const A = [0, 0], B = [0, 0];
      // arc-length layout of a strip of paper rolled around a cylinder of radius rho by phi, then running straight on
      const roll = (dist, rho, phi, out) => {
        if (rho < 1e-6) { out[0] = dist * Math.cos(phi); out[1] = dist * Math.sin(phi); return; }
        const Lr = rho * phi;
        if (dist <= Lr) { const a = dist / rho; out[0] = rho * Math.sin(a); out[1] = rho * (1 - Math.cos(a)); }
        else { const c = Math.cos(phi), s = Math.sin(phi); out[0] = rho * s + (dist - Lr) * c; out[1] = rho * (1 - c) + (dist - Lr) * s; }
      };
      for (let v = 0, nv = this.nv; v < nv; v++) {
        const f = F[this.fid[v]], H = f.hist;
        const fx = fl[v * 2], fy = fl[v * 2 + 1];
        let x = fx, y = fy, z = 0, nx = 0, ny = 0, nz = 1, first = true;
        for (let e = H.length - 1; e >= 0; e--) {
          const h = H[e], uk = u[h.k];
          if (uk === 0) continue;
          let th = h.a * uk;
          if (first && bx[h.k] > 0) {
            // the fold being made right now: the flap does not hinge, it rolls over a soft bend that tightens
            // into a crease as it is pressed (bx → 0). Exact rigid hinge result when bx = 0.
            first = false;
            const dx = h.dx, dy = h.dy, rx = x - h.px, ry = y - h.py;
            const s = -dy * rx + dx * ry, sg = s < 0 ? -1 : 1, dist = Math.abs(s);
            const mx = -dy * sg, my = dx * sg, ta = rx * dx + ry * dy;
            const Fx = h.px + ta * dx, Fy = h.py + ta * dy;
            const phi = Math.abs(th), sth = th < 0 ? -1 : 1, Nz = sth * (dx * my - dy * mx);
            const rho0 = Math.max(0, h.pz * Nz), rho = rho0 + bx[h.k];
            roll(dist, rho, phi, A); roll(dist, rho0, phi, B);
            // rigid hinge position (for the correction that makes the pressed state exact)
            const c = Math.cos(th), sn = Math.sin(th), ic = 1 - c, dz = h.dz;
            const qx = x - h.px, qy = y - h.py, qz = z - h.pz;
            const dot = dx * qx + dy * qy + dz * qz;
            const cx = dy * qz - dz * qy, cy = dz * qx - dx * qz, cz = dx * qy - dy * qx;
            const gx = h.px + qx * c + cx * sn + dx * dot * ic, gy = h.py + qy * c + cy * sn + dy * dot * ic, gz = h.pz + qz * c + cz * sn + dz * dot * ic;
            const da = A[0] - B[0], db = A[1] - B[1];
            x = gx + da * mx; y = gy + da * my; z = gz + db * Nz;
            const pl = Math.min(phi, rho > 1e-6 ? dist / rho : phi) * sth, cpl = Math.cos(pl), spl = Math.sin(pl);
            nx = spl * dy; ny = -spl * dx; nz = cpl;
            continue;
          }
          first = false;
          if (cw[h.k] !== 0) { const d = Math.abs((fx - h.px) * h.dy - (fy - h.py) * h.dx); th *= 1 - cw[h.k] * d; }
          const c = Math.cos(th), s = Math.sin(th), ic = 1 - c, dx = h.dx, dy = h.dy, dz = h.dz;
          // point
          let rx = x - h.px, ry = y - h.py, rz = z - h.pz;
          let dot = dx * rx + dy * ry + dz * rz;
          let cx = dy * rz - dz * ry, cy = dz * rx - dx * rz, cz = dx * ry - dy * rx;
          x = h.px + rx * c + cx * s + dx * dot * ic;
          y = h.py + ry * c + cy * s + dy * dot * ic;
          z = h.pz + rz * c + cz * s + dz * dot * ic;
          // normal
          dot = dx * nx + dy * ny + dz * nz;
          cx = dy * nz - dz * ny; cy = dz * nx - dx * nz; cz = dx * ny - dy * nx;
          const mx = nx * c + cx * s + dx * dot * ic, my = ny * c + cy * s + dy * dot * ic, mz = nz * c + cz * s + dz * dot * ic;
          nx = mx; ny = my; nz = mz;
        }
        P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z;
        N[v * 3] = nx; N[v * 3 + 1] = ny; N[v * 3 + 2] = nz;
        let af = 0, ab = 0;
        for (let i = this.aoOff[v], e = this.aoOff[v + 1]; i < e; i++) {
          const s = this.segs[this.aoList[i * 2]], cl = Math.min(1, s[6] * u[s[5]] / Math.PI);
          if (cl <= 0) continue;
          const w = this.aoList[i * 2 + 1] * Math.pow(cl, 0.6) * (1 - 0.6 * cl * cl * cl);
          if (s[4] > 0) af += w; else ab += w;
        }
        AO[v * 2] = Math.min(0.8, af); AO[v * 2 + 1] = Math.min(0.8, ab);
      }
      this.pos.needsUpdate = true;
      this.nor.needsUpdate = true;
      this.aoc.needsUpdate = true;
      return true;
    }
    // crease relief canvas (bump map): mid-grey paper, grooves for valleys, ridges for mountains, plus fibre
    // opt.made: per-step crease strength 0…1 (creases appear only once they have been folded);
    // opt.into: redraw into an existing canvas (the paper grain is drawn once and cached)
    bumpCanvas(px, opt) {
      opt = opt || {};
      const W = px || 1024, H = Math.round(W * this.h / this.w), sx = W / this.w, sy = H / this.h;
      const c = opt.into || document.createElement('canvas');
      if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
      const g = c.getContext('2d');
      const gk = W + 'x' + H + ':' + (opt.grain != null ? opt.grain : 1);
      if (!this._grain || this._grainKey !== gk) {
        const gc = document.createElement('canvas'); gc.width = W; gc.height = H;
        const gg = gc.getContext('2d'); gg.fillStyle = '#808080'; gg.fillRect(0, 0, W, H);
        paperGrain(gg, W, H, opt.grain != null ? opt.grain : 1);
        this._grain = gc; this._grainKey = gk;
      }
      g.globalAlpha = 1; g.drawImage(this._grain, 0, 0);
      const toX = (x) => (x + this.w / 2) * sx, toY = (y) => (this.h / 2 - y) * sy;
      g.lineCap = 'round';
      const k = opt.creases != null ? opt.creases : 1, made = opt.made;
      for (const pass of [[6, 0.10], [2.2, 0.32]]) {
        g.lineWidth = pass[0] * W / 1024;
        const all = this.segs.map((s) => [s, 1]);
        (opt.extra || []).forEach((e) => e.sheet.segs.forEach((s) => all.push([s, e.k])));
        for (const [s, sk] of all) {
          if (opt.skip && opt.skip(s)) continue;
          const mk = made ? (made[s[5]] || 0) : 1;
          if (mk <= 0.001) continue;
          const v = s[4] > 0 ? 0 : 255;
          g.strokeStyle = `rgba(${v},${v},${v},${pass[1] * k * sk * mk})`;
          g.beginPath(); g.moveTo(toX(s[0]), toY(s[1])); g.lineTo(toX(s[2]), toY(s[3])); g.stroke();
        }
      }
      return c;
    }
  }
  PAPER.Sheet = Sheet;

  // ------------------------------------------------------------------ tessellation shared by the analytic models
  function tessellate(polys, g, hw, hh) {
    const flat = [], src = [], idx = [];
    polys.forEach((P, pi) => {
      const map = new Map();
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const q of P) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
      const vid = (x, y) => {
        const key = Math.round(x * 1e4) + ',' + Math.round(y * 1e4);
        let v = map.get(key);
        if (v == null) { v = flat.length / 2; flat.push(x, y); src.push(pi); map.set(key, v); }
        return v;
      };
      const i0 = Math.floor((x0 + hw) / g), i1 = Math.ceil((x1 + hw) / g), j0 = Math.floor((y0 + hh) / g), j1 = Math.ceil((y1 + hh) / g);
      for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) {
        const cx = -hw + i * g, cy = -hh + j * g;
        const c = clip([[cx, cy], [cx + g, cy], [cx + g, cy + g], [cx, cy + g]], P);
        if (c.length < 3 || Math.abs(area(c)) < 1e-9) continue;
        const ids = c.map((q) => vid(q[0], q[1]));
        for (let t = 1; t < ids.length - 1; t++) idx.push(ids[0], ids[t], ids[t + 1]);
      }
    });
    return { flat: new Float32Array(flat), src: new Uint16Array(src), idx };
  }
  function makeGeo(flat, idx, w, h, uvRect) {
    const nv = flat.length / 2, geo = new T.BufferGeometry(), uv = new Float32Array(nv * 2);
    const r = uvRect || [-w / 2, -h / 2, w, h];
    for (let v = 0; v < nv; v++) { uv[v * 2] = (flat[v * 2] - r[0]) / r[2]; uv[v * 2 + 1] = (flat[v * 2 + 1] - r[1]) / r[3]; }
    const pos = new T.BufferAttribute(new Float32Array(nv * 3), 3), nor = new T.BufferAttribute(new Float32Array(nv * 3), 3), aoc = new T.BufferAttribute(new Float32Array(nv * 2), 2);
    pos.setUsage(T.DynamicDrawUsage); nor.setUsage(T.DynamicDrawUsage); aoc.setUsage(T.DynamicDrawUsage);
    geo.setAttribute('position', pos); geo.setAttribute('normal', nor); geo.setAttribute('uv', new T.BufferAttribute(uv, 2)); geo.setAttribute('aoc', aoc);
    geo.setIndex(nv > 65535 ? new T.Uint32BufferAttribute(idx, 1) : new T.Uint16BufferAttribute(idx, 1));
    geo.boundingSphere = new T.Sphere(new T.Vector3(), Math.hypot(w, h) * 2);
    return { geo, pos, nor, aoc, nv };
  }
  PAPER.tessellate = tessellate;

  // ------------------------------------------------------------------ Deform: any analytic bend of a flat sheet
  // fn(x, y, region, out[3], self) writes the 3D point for flat (x, y); normals come from finite differences.
  // ao(x, y, region, self) → [front, back] optional crease darkening.
  class Deform {
    constructor(o) {
      this.o = o; this.w = o.w; this.h = o.h; this.fn = o.fn; this.aoFn = o.ao || null;
      const hw = o.w / 2, hh = o.h / 2;
      const polys = (o.polys || [[[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]]).map(ccw);
      const t = tessellate(polys, o.grid || Math.max(o.w, o.h) / 48, hw, hh);
      this.flat = t.flat; this.src = t.src;
      Object.assign(this, makeGeo(t.flat, t.idx, o.w, o.h, o.uvRect));
      this.fd = o.fd || Math.max(o.w, o.h) * 0.0015;
      this.p = Object.assign({}, o.params || {});
      this.dirty = true;
      this.update();
    }
    set(k, v) { if (this.p[k] !== v) { this.p[k] = v; this.dirty = true; } }
    update() {
      if (!this.dirty) return false;
      this.dirty = false;
      const P = this.pos.array, N = this.nor.array, A = this.aoc.array, fl = this.flat, h = this.fd, fn = this.fn;
      const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0];
      if (this.o.pre) this.o.pre(this);
      for (let v = 0, nv = this.nv; v < nv; v++) {
        const x = fl[v * 2], y = fl[v * 2 + 1], r = this.src[v];
        fn(x, y, r, a, this); fn(x + h, y, r, b, this); fn(x, y + h, r, c, this);
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
        let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
        const l = Math.hypot(nx, ny, nz) || 1;
        P[v * 3] = a[0]; P[v * 3 + 1] = a[1]; P[v * 3 + 2] = a[2];
        N[v * 3] = nx / l; N[v * 3 + 1] = ny / l; N[v * 3 + 2] = nz / l;
        if (this.aoFn) { const q = this.aoFn(x, y, r, this); A[v * 2] = q[0]; A[v * 2 + 1] = q[1]; }
      }
      this.pos.needsUpdate = this.nor.needsUpdate = true;
      if (this.aoFn) this.aoc.needsUpdate = true;
      return true;
    }
  }
  PAPER.Deform = Deform;

  // ------------------------------------------------------------------ Miura-ori map (rigid, one degree of freedom)
  // flat: rows of parallelograms, straight creases along x (segment b), zig-zag creases (segment a at angle γ).
  // Folded it is a translational surface: P(i,j) = Σ u(i) + Σ w(j), u = b(cos α, 0, ±sin α), w = (±c / cos α, √(a² − c²/cos²α), 0).
  class Miura {
    constructor(o) {
      const nx = (this.nx = o.nx), ny = (this.ny = o.ny), a = (this.a = o.a), b = (this.b = o.b), g = (this.gamma = o.gamma || 1.2);
      this.c = a * Math.cos(g); this.d = a * Math.sin(g);
      this.w = nx * b + this.c; this.h = ny * this.d;
      const nf = nx * ny, flat = new Float32Array(nf * 8), idx = [];
      let f = 0;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, f++) {
        const fx = (ii, jj) => ii * b + (jj % 2 ? this.c : 0) - this.w / 2, fy = (jj) => jj * this.d - this.h / 2;
        const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
        q.forEach((p, k) => { flat[f * 8 + k * 2] = fx(p[0], p[1]); flat[f * 8 + k * 2 + 1] = fy(p[1]); });
        idx.push(f * 4, f * 4 + 1, f * 4 + 2, f * 4, f * 4 + 2, f * 4 + 3);
      }
      Object.assign(this, makeGeo(flat, idx, this.w, this.h));
      this.alpha = -1; this.max = g - 0.015;
      this.set(0);
    }
    set(alpha) {
      alpha = Math.max(0, Math.min(this.max, alpha));
      if (alpha === this.alpha) return false;
      this.alpha = alpha;
      const { nx, ny, a, b, c } = this, ca = Math.cos(alpha), sa = Math.sin(alpha);
      const wx = c / ca, wy = Math.sqrt(Math.max(0, a * a - wx * wx));
      const X = new Float32Array(nx + 1), Z = new Float32Array(nx + 1), Yx = new Float32Array(ny + 1), Yy = new Float32Array(ny + 1);
      for (let i = 0; i < nx; i++) { X[i + 1] = X[i] + b * ca; Z[i + 1] = Z[i] + (i % 2 ? -1 : 1) * b * sa; }
      for (let j = 0; j < ny; j++) { Yx[j + 1] = Yx[j] + (j % 2 ? -1 : 1) * wx; Yy[j + 1] = Yy[j] + wy; }
      const cx = X[nx] / 2, cy = Yy[ny] / 2, cz = (b * sa) / 2;
      this.size = [X[nx] + wx, Yy[ny], b * sa];
      const P = this.pos.array, N = this.nor.array;
      let f = 0;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, f++) {
        const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
        // facet normal = u × w
        const ux = b * ca, uz = (i % 2 ? -1 : 1) * b * sa, vx = (j % 2 ? -1 : 1) * wx, vy = wy;
        let nx_ = -uz * vy, ny_ = uz * vx, nz_ = ux * vy; const l = Math.hypot(nx_, ny_, nz_) || 1;
        nx_ /= l; ny_ /= l; nz_ /= l;
        q.forEach((p, k) => {
          const o = (f * 4 + k) * 3;
          P[o] = X[p[0]] + Yx[p[1]] - cx; P[o + 1] = Yy[p[1]] - cy; P[o + 2] = Z[p[0]] - cz;
          N[o] = nx_; N[o + 1] = ny_; N[o + 2] = nz_;
        });
      }
      this.pos.needsUpdate = this.nor.needsUpdate = true;
      return true;
    }
  }
  PAPER.Miura = Miura;

  // seeded random
  PAPER.rng = function (seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };

  // fibre / tooth noise drawn into a grey canvas
  function paperGrain(g, W, H, amt) {
    if (!amt) return;
    const img = g.getImageData(0, 0, W, H), d = img.data;
    let seed = 1337;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < d.length; i += 4) { const n = (rnd() - 0.5) * 22 * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    g.putImageData(img, 0, 0);
    // long soft fibres
    g.globalAlpha = 0.05 * amt;
    for (let i = 0; i < W * H / 900; i++) {
      const x = rnd() * W, y = rnd() * H, a = rnd() * Math.PI, l = 4 + rnd() * 18;
      g.strokeStyle = rnd() < 0.5 ? '#000' : '#fff'; g.lineWidth = 0.6 + rnd();
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    g.globalAlpha = 1;
  }
  PAPER.paperGrain = paperGrain;

  // ------------------------------------------------------------------ material
  // front = printed texture, back = paper colour (or its own texture, drawn as seen from behind),
  // a little of the print shows through the back, and back-lit paper glows.
  PAPER.material = function (o) {
    o = o || {};
    const white = PAPER._white || (PAPER._white = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1));
    white.needsUpdate = true;
    const m = new T.MeshStandardMaterial({ map: o.map || white, color: o.color != null ? o.color : 0xffffff, roughness: o.rough != null ? o.rough : 0.8, metalness: 0, side: T.DoubleSide, bumpMap: o.bump || null, bumpScale: o.bumpScale != null ? o.bumpScale : 1.2 });
    const U = {
      uBack: { value: new T.Color(o.back != null ? o.back : 0xf3f0ea) },
      uBackMap: { value: o.backMap || white },
      uHasBack: { value: o.backMap ? 1 : 0 },
      uSee: { value: o.see != null ? o.see : 0.1 },
      uTrans: { value: o.trans != null ? o.trans : 0.3 },
      uFade: { value: 1 },
    };
    if (o.flat) m.flatShading = true;
    m.userData.U = U;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aoc; varying vec2 vAo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAo = aoc;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uBack; uniform sampler2D uBackMap; uniform float uHasBack, uSee, uTrans, uFade; varying vec2 vAo;')
        .replace('#include <map_fragment>', `
          vec4 fcol = texture2D( map, vMapUv );
          vec4 bcol = uHasBack > 0.5 ? texture2D( uBackMap, vec2( 1.0 - vMapUv.x, vMapUv.y ) ) : vec4( uBack, 1.0 );
          bcol.rgb *= mix( vec3( 1.0 ), 0.72 + 0.28 * fcol.rgb, uSee );
          diffuseColor *= gl_FrontFacing ? fcol : bcol;
          diffuseColor.rgb *= 1.0 - 0.75 * ( gl_FrontFacing ? vAo.x : vAo.y );`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
          { float bl = max( 0.0, -dot( normal, directionalLights[ 0 ].direction ) );
            reflectedLight.directDiffuse += uTrans * bl * diffuseColor.rgb * directionalLights[ 0 ].color * 0.45; }
          #endif`);
    };
    m.customProgramCacheKey = () => (o.flat ? 'paperF' : 'paper');
    return m;
  };
})();
