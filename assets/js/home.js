/* home.js — the director: intro film, hero, and one paper performance per section */
(function () {
  'use strict';
  const QF = window.QF, T = window.THREE, U = QF.u, D = document, H = D.documentElement, PI = Math.PI;
  if (H.getAttribute('data-page') !== 'home') return;
  const DATA = window.QF_DATA, PR = QF.print, SFX = QF.sfx;
  const $ = U.$, $$ = U.$$;
  let S = null;
  const C = (QF.home = { list: [] });
  const bySlug = {};
  DATA.projects.forEach((p) => (bySlug[p.slug] = p));
  const texCache = {};
  const imgTex = (id) => (texCache[id] = texCache[id] || QF.loadImg(id));
  const ease = PAPER.ease;
  const QID = new T.Quaternion();

  // ---------------------------------------------------------------- helpers
  function group(parent) { const g = new T.Group(); (parent || S.scene).add(g); return g; }
  // orient an object along a direction with a bank angle (plane flight); local frame: x = nose, y = left wing, z = up
  const _f = new T.Vector3(), _u = new T.Vector3(), _l = new T.Vector3(), _m = new T.Matrix4();
  function aim(obj, dir, bank, pitchUp) {
    _f.copy(dir).normalize();
    _u.set(0, 0, 1);
    if (pitchUp) _u.addScaledVector(_f, -pitchUp).normalize();
    _l.crossVectors(_u, _f).normalize();
    _u.crossVectors(_f, _l).normalize();
    _m.makeBasis(_f, _l, _u);
    obj.quaternion.setFromRotationMatrix(_m);
    if (bank) obj.rotateX(bank);
  }
  function creaseWatch(model) { // play a crease sound when any step finishes or starts while scrubbing
    const prev = Float32Array.from(model.u || []);
    return () => {
      if (!model.u) return;
      for (let k = 0; k < model.u.length; k++) {
        const a = prev[k], b = model.u[k];
        if ((a < 0.97 && b >= 0.97) || (a > 0.03 && b <= 0.03)) SFX.crease(0.7);
        prev[k] = b;
      }
    };
  }
  function vis(g, on) { if (g && g.visible !== on) g.visible = on; }
  // soft bends for folds that are on their way (the engine rolls the paper over a radius that closes into a crease)
  function soft(s, a) { for (let k = 0; k < s.n; k++) { const u = s.u[k], b = u > 0.002 && u < 0.998 ? a * s.reach[k] * Math.sin(Math.PI * u) : 0; if (s.bx[k] !== b) { s.bx[k] = b; s.dirty = true; } } }

  // ================================================================= HERO + INTRO
  const hero = (C.hero = {
    el: $('.hero'), anchor: $('[data-anchor="hero"]'),
    sw: 600, sh: 400, st: 1, zu: 1, intro: null, orbit: [],
    init() {
      const sw = this.sw, sh = this.sh;
      this.plane = new PAPER.Sheet({ w: sw, h: sh, steps: MODELS.plane(sw, sh), eps: 1.1, curl: 0.28 });
      this.zs = new PAPER.Sheet({ w: sw, h: sh, steps: MODELS.zfold(sw, sh, 0.84), eps: 1.1, grid: sw / 46 });
      const front = PR.tex(PR.name()), back = PR.tex(PR.nameBack());
      this.mPlane = S.paper(this.plane, { map: front, backMap: back, rough: 0.68, see: 0.06 });
      this.mZ = S.paper(this.zs, { map: front, backMap: back, rough: 0.68, see: 0.06, bumpOpt: { extra: [{ sheet: this.plane, k: 0.5 }] } });
      this.root = group();
      this.stand = group(this.root); this.stand.add(this.mZ);
      this.fly = group(this.root); this.pose = group(this.fly); this.pose.add(this.mPlane);
      this.watchP = creaseWatch(this.plane);
      this.watchZ = creaseWatch(this.zs);
      // three small planes orbit the name, each printed with a project
      (DATA.orbit || DATA.projects.slice(0, 3).map((p) => p.slug)).forEach((slug, i) => {
        const s = new PAPER.Sheet({ w: 300, h: 200, steps: MODELS.plane(300, 200), eps: 0.7, curl: 0 });
        s.seq(1); s.update();
        const m = S.paper(s, { map: PR.tex(PR.photo(null, { w: 600 })), backMap: PR.tex(PR.back(bySlug[slug], { w: 512 })), bumpPx: 512 });
        m.rotation.x = -PI / 2;
        const g = group(this.root); g.add(m); g.visible = false;
        g.scale.setScalar(0.5);
        this.orbit.push({ g, m, slug, ph: (i * 2 * PI) / 3, r: [760 - i * 60, 460 + i * 40], z: 640 + i * 90, sp: 0.28 + i * 0.05, k: 0 });
        imgTex(bySlug[slug].tex).then((im) => { if (im) m.material.map = PR.tex(PR.photo(im, { w: 1024, caption: [DATA.me.en, bySlug[slug].no + ' / ' + String(DATA.projects.length).padStart(2, '0')] })); m.material.needsUpdate = true; });
      });
      this.path = new T.CatmullRomCurve3([
        [0, 0, 120], [380, 110, 250], [640, 520, 430], [120, 860, 560], [-640, 600, 520], [-860, -160, 470],
        [-420, -700, 380], [260, -620, 250], [380, -140, 150], [120, 0, 70], [0, 0, 36],
      ].map((p) => new T.Vector3(p[0] * 0.66, p[1] * 0.62, p[2] * 0.8)), false, 'centripetal', 0.5);
      this.ready = true;
    },
    layout() {
      const r = S.rect(this.anchor);
      const s = (QF.mobile() ? Math.min(r.w * 0.9, r.h * 1.15) : Math.min(r.w * 0.7, r.h * 1.02)) / this.sw;
      this.s = s; this.ax = r.x; this.ay = r.y;
      this.root.position.set(r.x, r.y, 0);
      this.root.scale.setScalar(s);
      return r;
    },
    // pose of the standing name sheet: st = 0 lying flat … 1 standing, zu = zig-zag amount
    setStand(st, zu) {
      this.stand.rotation.x = (PI / 2) * st;
      this.stand.position.set(0, 40 * st, (this.sh / 2 + 2) * st + 2);
      this.zs.set(0, zu);
      this.zs.update();
    },
    cineRig(out) {
      const m = QF.mobile();
      out.tx = this.ax - S.W * (m ? 0 : 0.11); out.ty = this.ay + (m ? -40 : 60) * this.s; out.tz = (m ? -150 : 150) * this.s;
      out.tilt = m ? 0.86 : 1.02; out.yaw = m ? 0 : -0.14; out.dist = m ? 1.08 : 1.04; out.roll = 0;
      return out;
    },
    startIntro() {
      this.intro = { t: 0, step: -1 };
      vis(this.mZ, false); vis(this.mPlane, true);
      this.plane.seq(0); this.plane.update();
      this.fly.position.set(0, 0, 4); this.fly.rotation.set(0, 0, -0.16); this.pose.rotation.set(0, 0, 0);
      QF.introOn = true;
    },
    endIntro(fast) {
      if (!this.intro) return;
      this.intro = null; QF.introOn = false;
      vis(this.mPlane, false); vis(this.mZ, true);
      this.setStand(1, 1);
      H.classList.remove('is-intro');
      QF.reveal($('.hero__copy'));
      $$('.hero [data-rv]').forEach((e, i) => setTimeout(() => e.classList.add('is-in'), 300 + i * 120));
      this.orbit.forEach((o, i) => { o.g.visible = true; o.k = fast ? 1 : -i * 0.5; });
      QF.emit('intro-done');
    },
    tickIntro(dt) {
      const I = this.intro, t = (I.t += dt);
      const pct = $('[data-pct]'), steps = $$('.intro__step');
      // A · fold (0 → 2.3 s)
      const fa = U.inv(0.15, 2.05, t);
      this.plane.seq(Math.min(fa, 0.999) < 0.75 ? fa : U.lerp(0.75, 1, U.inv(0.75, 1, fa)), 0.12, ease.fold);
      if (t > 2.05) this.plane.seq(1);
      const lift = U.io(U.inv(1.45, 2.35, t));
      // B · flight (2.3 → 4.5 s)
      const fb = U.inv(2.3, 4.5, t);
      // C · land + unfold (4.5 → 5.5 s)
      const fc = U.inv(4.55, 5.45, t);
      if (t < 2.3) {
        this.fly.position.set(0, 0, 4 + 116 * lift);
        this.fly.rotation.set(0, 0, -0.16 * (1 - lift));
        this.pose.rotation.set(-PI / 2 * U.io(U.inv(1.55, 2.3, t)), 0, 0);
        if (fa > 0 && I.step < 0) I.step = 0;
      } else if (t < 4.5) {
        const e = ease.io(fb), p = this.path.getPointAt(e), tg = this.path.getTangentAt(Math.min(0.999, e + 0.002));
        this.fly.position.copy(p);
        const ahead = this.path.getTangentAt(Math.min(0.999, e + 0.04));
        const turn = tg.x * ahead.y - tg.y * ahead.x;
        aim(this.fly, tg, U.clamp(-turn * 9, -0.9, 0.9), 0);
        this.fly.quaternion.normalize();
        this.pose.rotation.set(-PI / 2, 0, 0);
        if (!I.whoosh) { I.whoosh = 1; SFX.whoosh(1); }
        if (fb > 0.55 && I.whoosh === 1) { I.whoosh = 2; SFX.whoosh(0.7); }
      } else {
        const e = ease.io(fc);
        const end = this.path.getPointAt(1);
        this.fly.position.set(end.x * (1 - e), end.y * (1 - e), U.lerp(end.z, 4, e));
        if (!I.q0) I.q0 = this.fly.quaternion.clone();
        this.fly.quaternion.slerpQuaternions(I.q0, QID, U.io(U.inv(0, 0.55, fc)));
        this.pose.rotation.set(-PI / 2 * (1 - U.io(U.inv(0, 0.45, fc))), 0, 0);
        this.plane.seq(1 - U.inv(0.1, 1, fc), 0.2, ease.fold);
      }
      soft(this.plane, 0.16); // the paper rolls over instead of hinging
      this.plane.update();
      this.watchP();
      // D · stand up (5.5 → 6.3 s)
      if (t >= 5.45 && !I.swapped) { I.swapped = 1; vis(this.mPlane, false); vis(this.mZ, true); this.setStand(0, 0); H.classList.add('intro-out'); QF.reveal($('.hero__copy')); }
      if (I.swapped) {
        const fd = U.inv(5.45, 6.35, t);
        this.setStand(U.back(U.clamp(fd, 0, 1)) * 0.999 + 0.001, U.io(U.inv(0.1, 1, fd)));
        this.watchZ();
      }
      // overlay text
      const k = Math.min(100, Math.round(U.inv(0, 2.3, t) * 100));
      if (pct) pct.textContent = String(k).padStart(3, '0');
      const si = t < 0.4 ? 0 : t < 0.95 ? 1 : t < 1.55 ? 2 : t < 2.3 ? 3 : 4;
      steps.forEach((s, i) => s.classList.toggle('is-on', i <= si));
      if (t > 6.4) this.endIntro();
    },
    update(t, dt) {
      if (!this.ready) return;
      if (QF.rm) t = 0; // reduced motion: no breathing, no orbiting
      const r = this.layout();
      if (this.intro) { this.tickIntro(dt); return; }
      // hero scroll progress: 0 at the top … 1 once the hero has left
      const hp = (this.hp = U.clamp(-r.top / (S.H * 0.5) * 0 + scrollY / Math.max(1, this.el.offsetHeight), 0, 1));
      // breathing zig-zag that lies down as you scroll away
      const tap = this.tap ? this.tap(dt) : 0;
      const lay = U.io(U.inv(0.04, 0.6, hp));
      const zu = (1 - lay) * (0.94 + 0.06 * Math.sin(t * 1.3)) * (1 - tap);
      this.setStand(Math.max(0.001, 1 - lay), Math.max(0, zu));
      this.watchZ();
      vis(this.root, hp < 0.995);
      // orbiting planes
      this.orbit.forEach((o, i) => {
        o.k = Math.min(1, o.k + dt * 0.7);
        const kk = U.out(U.clamp(o.k, 0, 1));
        vis(o.g, kk > 0 && hp < 0.9);
        const a = o.ph + t * o.sp, away = U.io(U.inv(0, 0.55, hp));
        const x = Math.cos(a) * o.r[0] * (1 + away * 0.8), y = 60 + Math.sin(a) * o.r[1] + away * 900, z = o.z + Math.sin(a * 2 + i) * 40 + away * 400 + (1 - kk) * 900;
        o.g.position.set(x, y, z);
        _l.set(-Math.sin(a) * o.r[0], Math.cos(a) * o.r[1], Math.cos(a * 2 + i) * 40);
        aim(o.g, _l, 0.35 + 0.1 * Math.sin(t + i), 0);
      });
    },
    click(x, y) {
      if (this.intro || !this.mZ.visible || (this.hp || 0) > 0.2) return false;
      const hit = S.ray(x, y).intersectObject(this.mZ, false)[0];
      if (!hit) return false;
      // fold the screen shut and let it spring back open
      let k = 0;
      this.tap = (dt) => { k += dt / 1.25; if (k >= 1) { this.tap = null; return 0; } return Math.sin(Math.min(1, k * 1.6) * PI) * (k < 0.6 ? 0.85 : 0.85 * (1 - (k - 0.6) / 0.4)); };
      SFX.crease(1); setTimeout(() => SFX.crease(0.8), 360);
      return true;
    },
  });

  // ================================================================= ABOUT · Miura-ori map
  const about = (C.about = {
    anchor: $('[data-anchor="miura"]'),
    init() {
      const mi = (this.mi = new PAPER.Miura({ nx: 15, ny: 12, a: 40, b: 38, gamma: 1.24 }));
      this.mesh = S.paper(mi, { map: PR.tex(PR.miura(mi.w / mi.h)), back: 0xe9e5dc, see: 0.05, bump: false });
      this.g = group(); this.g.add(this.mesh);
      this.ready = true;
    },
    update(t, dt) {
      const r = S.rect(this.anchor);
      vis(this.g, r.vis);
      if (!r.vis) return;
      const p = U.inv(S.H * 0.98, S.H * 0.22, r.top);
      const a = U.lerp(this.mi.max * 0.93, 0.035, U.io(p)) + Math.sin(t * 1.7) * 0.006 * (1 - p);
      this.mi.set(a);
      const s = (r.w * 0.97) / this.mi.w;
      this.g.scale.setScalar(s);
      this.g.position.set(r.x, r.y, (this.mi.size[2] / 2) * s + 3);
      this.g.rotation.z = -0.045 + (1 - p) * 0.25;
      if (p > 0.02 && p < 0.98 && Math.abs(p - (this._lp || 0)) > 0.06) { this._lp = p; SFX.rustle(0.5); }
    },
  });

  // ================================================================= PROJECT CHAPTERS
  // each project sheet folds itself into its own paper plane (fly.js), one tutorial step at a time, on a
  // three-quarter table drawn into the pinned chapter. The film plays while the chapter holds the screen;
  // scrolling on only makes it hurry (it never skips a step).
  function chapter(el, idx) {
    const slug = el.dataset.slug, model = el.dataset.model, p = bySlug[slug];
    const c = { el, idx, slug, model, p, pin: $('.ch__pin', el), stage: $('.ch__stage', el), list: $('.ch__steps', el), prog: $('.ch__prog', el), count: $('.ch__count', el), tau: 0, on: false, step: -1 };
    c.K = QF.flight ? QF.flight.design(model) : null;
    steps(c);
    c.init = async () => {
      c.view = c.view || S.view(c.pin);
      const even = idx % 2 === 1;
      if (!c.fx) { c.fx = document.createElement("div"); c.fx.className = "ch__fx"; c.fx.setAttribute("aria-hidden", "true"); c.stage.appendChild(c.fx); }
      c.act = new QF.flight.Act(S, c.view, p, model, { el: QF.mobile() ? 0.98 : 0.86, az: even ? 0.22 : -0.2, fx: c.fx });
      const K = c.act.K, lite = QF.lite;
      const im = await imgTex(p.tex);
      c.act.setPrints(PR.tex(PR.sheetFront(im, K.w, K.h, { px: lite ? 1024 : 1536 })), PR.tex(PR.sheetBack(p, { zh: p.verb, en: p.verbEn, steps: K.groups.length, folds: K.steps.length - K.pose.tips.length }, K.w, K.h, { px: lite ? 900 : 1240 })));
      c.ready = true;
    };
    c.update = (t, dt) => {
      const r = el.getBoundingClientRect();
      const near = r.bottom > -S.H * 0.4 && r.top < S.H * 1.4;
      // far away: give the GPU memory back (the film time is kept, it resumes where it was)
      if (c.ready && (r.top > S.H * 3 || r.bottom < -S.H * 2.5)) { c.act.dispose(); c.act = null; c.ready = false; c.loading = false; c.view.on = false; c.framed = false; return; }
      if (!c.ready) { if (near && !c.loading) { c.loading = true; c.init(); } return; }
      const pr = c.pin.getBoundingClientRect();
      const vis = pr.bottom > 1 && pr.top < S.H - 1;
      c.view.on = vis;
      const on = r.top < S.H * 0.5 && r.bottom > S.H * 0.5;
      if (on !== c.on) { c.on = on; el.classList.toggle('is-on', on); }
      if (!vis) return;
      c.view.rect = { x: pr.left, y: pr.top, w: pr.width, h: pr.height };
      const sr = c.stage.getBoundingClientRect();
      c.view.stage = { cx: sr.left + sr.width / 2 - pr.left, cy: sr.top + sr.height / 2 - pr.top, w: sr.width, h: sr.height };
      c.view.fit = QF.mobile() ? 0.8 : 0.7;
      const A = c.act;
      if (QF.rm) { c.tau = c.seekEnd != null ? c.seekEnd : A.total + 2; c.seek = null; }
      else if (c.seek != null) { // a step was clicked: rewind (fast) or skip ahead to its start
        const d = c.seek - c.tau, sp = (d < 0 ? 7 : 3.5) * (Math.abs(d) > 6 ? 2 : 1);
        c.tau += Math.sign(d) * Math.min(Math.abs(d), dt * sp);
        if (Math.abs(c.seek - c.tau) < 1e-3) c.seek = null;
      } else if (r.top < S.H * 0.2 && r.bottom > S.H * 0.8) {
        const prog = U.clamp(-r.top / Math.max(1, r.height - S.H), 0, 1), want = prog * A.total * 1.12;
        c.tau += dt * (1 + U.clamp((want - c.tau) * 0.3, 0, 2.2));
      }
      A.apply(c.tau, QF.rm ? 0 : t);
      A.frame(dt, !c.framed || QF.q.has("snap")); c.framed = true;
      const s = A.stepAt(c.tau);
      if (s.i !== c.step || s.done !== c.done) {
        c.step = s.i; c.done = s.done;
        (c.items || []).forEach((li, i) => { li.classList.toggle('is-done', i < s.i || s.done); li.classList.toggle('is-on', i === s.i && !s.done); });
        if (c.count) c.count.textContent = s.done ? 'READY · 起飞' : s.i === c.items.length - 1 && A.F ? 'FLIGHT · ' + A.F.name[0] + ' · ' + A.F.name[1].toUpperCase() : 'STEP ' + String(s.i + 1).padStart(2, '0') + ' / ' + String(c.items.length).padStart(2, '0');
      }
      if (c.items && c.items[s.i]) c.items[s.i].style.setProperty('--p', s.p.toFixed(3));
      if (c.prog) c.prog.style.setProperty('--p', U.clamp(c.tau / A.total, 0, 1).toFixed(4));
    };
    // the plane leaves for its case page when it is ready to fly
    el.addEventListener('click', (e) => {
      const a = e.target.closest('a[data-go]');
      if (!a || !c.act || QF.rm || e.metaKey || e.ctrlKey || c.tau < c.act.total - 0.5) return;
      e.preventDefault(); e.stopPropagation();
      c.act.leave();
      setTimeout(() => QF.go(a.href, a.getAttribute('data-go')), 560);
    }, true);
    const rp = $('[data-replay]', el);
    if (rp) rp.addEventListener('click', () => { c.tau = 0; if (c.act) { c.act.leaving = null; c.act.lastTau = -1; } c.step = -1; SFX.rustle(0.6); });
    return c;
  }
  function steps(c) {
    if (!c.list || !c.K) return;
    c.list.innerHTML = c.K.groups.map((g, i) => `<li class="ch__step"><span class="n">${String(i + 1).padStart(2, '0')}</span><span class="t">${g.zh}</span><span class="e">${g.en}</span><i></i></li>`).join('');
    c.items = $$('.ch__step', c.list);
    c.items.forEach((li, i) => li.addEventListener('click', () => {
      if (!c.act) return;
      c.seek = Math.max(0, c.act.groups[i].t0 - 0.4); c.seekEnd = c.act.groups[i].t1 + 0.3; c.act.leaving = null; SFX.tick();
    }));
  }
  // ================================================================= IMPACT · four planes climb to their numbers
  const impact = (C.impact = {
    sky: $('[data-anchor="impact"]'), svg: $('.impact__paths'), stats: $$('.impact__stats .st'),
    init() {
      this.planes = DATA.impact.map((d, i) => {
        const s = new PAPER.Sheet({ w: 300, h: 200, steps: MODELS.plane(300, 200), eps: 0.7, curl: 0 });
        s.seq(1); s.update();
        const m = S.paper(s, { map: null, back: 0xffffff, bumpPx: 512, color: 0xffffff });
        m.rotation.x = -PI / 2;
        const g = group(); g.add(m); g.scale.setScalar(QF.mobile() ? 0.22 : 0.34);
        return { s, g, m, v: parseFloat(d[0]), h: d[3] != null ? d[3] : 0.25 + i * 0.2, done: false };
      });
            this.layout();
      QF.on('resize', () => this.layout());
      this.ready = true;
    },
    layout() {
      const r = this.sky.getBoundingClientRect(), W = r.width, Hh = r.height, m = QF.mobile();
      this.svg.setAttribute('viewBox', `0 0 ${W} ${Hh}`);
      const pad = parseFloat(getComputedStyle(D.documentElement).getPropertyValue('--pad')) || 40;
      const vmax = 1;
      this.curves = this.planes.map((p, i) => {
        const x0 = pad + i * (m ? 10 : 26), y0 = Hh - 10;
        const xe = m ? ((i % 2) ? W * 0.5 + 6 : pad + 16) : W * (0.22 + i * 0.2), ye = Hh - (p.h / vmax) * Hh * 0.84;
        const xr = m ? x0 + 20 : xe - W * 0.16;
        return [[x0, y0], [xr, y0], [xr + (xe - xr) * 0.45, y0], [xe, ye]];
      });
      const lift = (c) => `M${c[0][0]},${c[0][1]} L${c[1][0]},${c[1][1]} C${c[2][0]},${c[2][1]} ${c[2][0] + (c[3][0] - c[2][0]) * 0.4},${c[3][1]} ${c[3][0]},${c[3][1]}`;
      this.svg.innerHTML = this.curves.map((c, i) => `<path class="lift" d="${lift(c)}"/><path id="ip${i}" d="${lift(c)}" mask="url(#im${i})"/><mask id="im${i}"><path d="${lift(c)}" stroke="#fff" stroke-width="12" fill="none" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1" class="imk"/></mask>`).join('');
      this.paths = this.curves.map((c, i) => $('#ip' + i, this.svg));
      this.masks = $$('.imk', this.svg);
      this.lens = this.paths.map((p) => p.getTotalLength());
      this.stats.forEach((st, i) => { const c = this.curves[i][3]; st.style.setProperty('--x', `${c[0] + (m ? 4 : -20)}px`); st.style.setProperty('--y', `${c[1] - (m ? 104 : 140)}px`); });
    },
    update(t, dt) {
      const r = S.rect(this.sky);
      const near = r.bottom > -S.H * 0.3 && r.top < S.H * 1.3;
      this.planes.forEach((p) => vis(p.g, near));
      if (!near) return;
      const sp = U.clamp((S.H * 0.9 - r.top) / (r.h + S.H * 0.05), 0, 1);
      const left = r.x - r.w / 2, top = r.y + r.h / 2;
      this.planes.forEach((p, i) => {
        const f = U.io(U.inv(0.05 + i * 0.07, 0.62 + i * 0.07, sp));
        const L = this.lens[i], d = f * L, path = this.paths[i];
        if (this.masks[i]) this.masks[i].style.strokeDashoffset = String(1 - f);
        const a = path.getPointAtLength(d), b = path.getPointAtLength(Math.min(L, d + 4));
        const climb = U.inv(0.18, 1, f), z = 4 + climb * 150;
        const lx = left + a.x, ly = top - a.y;
        const [wx, wy] = S.lift(lx, ly, z);
        p.g.position.set(wx, wy, z);
        _f.set(b.x - a.x, -(b.y - a.y), 0); if (_f.lengthSq() < 1e-6) _f.set(1, 0.2, 0);
        aim(p.g, _f, Math.sin(t * 2 + i) * 0.08 * climb, 0);
        p.g.rotateY(-0.25 * climb * (1 - f));
        const on = f > 0.96;
        if (on && !p.done) { p.done = true; this.stats[i].classList.add('is-on'); QF.countUp($('[data-count]', this.stats[i]), 1200); SFX.tick(); }
        if (!on && f < 0.6 && p.done) { p.done = false; this.stats[i].classList.remove('is-on'); }
      });
    },
  });

  // ================================================================= EXPERIENCE · one blue plane flies the route
  const route = (C.route = {
    box: $('[data-anchor="route"]'), svg: $('.route__line'), jobs: $$('.job'),
    init() {
      const s = new PAPER.Sheet({ w: 300, h: 200, steps: MODELS.plane(300, 200), eps: 0.7, curl: 0 });
      s.seq(1); s.update();
      this.m = S.paper(s, { map: null, color: 0x1d3cf4, back: 0x1d3cf4, bumpPx: 512 });
      this.m.rotation.x = -PI / 2;
      this.g = group(); this.g.add(this.m); this.g.scale.setScalar(0.3);
      this.layout(); QF.on('resize', () => this.layout());
      this.ready = true;
    },
    layout() {
      const b = this.box.getBoundingClientRect(), W = b.width, Hh = b.height, m = QF.mobile();
      this.svg.setAttribute('viewBox', `0 0 ${W} ${Hh}`);
      const x = m ? 14 : parseFloat(getComputedStyle(this.box).paddingLeft) * 0.5;
      const stops = this.jobs.map((j) => j.offsetTop + 30).concat([Hh - 40]);
      let d = `M${x},0`;
      let y0 = 0;
      stops.forEach((y, i) => { const dx = (i % 2 ? -1 : 1) * (m ? 8 : 36); d += ` C${x + dx},${y0 + (y - y0) * 0.4} ${x - dx},${y0 + (y - y0) * 0.6} ${x},${y}`; y0 = y; });
      this.svg.innerHTML = `<path d="${d}"/>` + stops.map((y) => `<circle cx="${x}" cy="${y}" r="5"/>`).join('');
      this.path = $('path', this.svg); this.len = this.path.getTotalLength();
    },
    update(t, dt) {
      const r = S.rect(this.box);
      const near = r.bottom > -100 && r.top < S.H + 100;
      vis(this.g, near);
      if (!near) return;
      // the plane sits at ~42% of the viewport height while you read
      const target = S.H * 0.42 - (r.top);
      const L = this.len;
      let lo = 0, hi = L;
      for (let k = 0; k < 18; k++) { const mid = (lo + hi) / 2; if (this.path.getPointAtLength(mid).y < target) lo = mid; else hi = mid; }
      const d = U.clamp(lo, 0, L), a = this.path.getPointAtLength(d), b = this.path.getPointAtLength(Math.min(L, d + 6));
      const left = r.x - r.w / 2, top = r.y + r.h / 2, z = 60;
      const [wx, wy] = S.lift(left + a.x, top - a.y, z);
      this.g.position.set(wx, wy, z + Math.sin(t * 2.2) * 6);
      _f.set(b.x - a.x, -(b.y - a.y), 0); if (_f.lengthSq() < 1e-6) _f.set(0, -1, 0);
      aim(this.g, _f, Math.sin(t * 1.7) * 0.25, 0);
    },
  });

  // ================================================================= ABILITIES · three strip sculptures
  const abil = (C.abil = {
    items: $$('.ab'),
    init() {
      this.sc = this.items.map((el, i) => {
        const kind = ['bolt', 'loop', 'chain'][i];
        const fig = $('.ab__fig', el), g = group(), inner = group(g);
        const o = { el, fig, g, inner, kind };
        if (kind === 'bolt') {
          const s = new PAPER.Sheet({ w: 640, h: 92, steps: MODELS.bolt(640, 92), eps: 1, curl: 0.15, grid: 10 });
          const m = S.paper(s, { map: PR.tex(PR.strip(DATA.strips[0], { bg: '#1d3cf4', fg: '#fff', h: 160, w: 2400 })), back: 0xffd23f, bumpPx: 1024 });
          inner.add(m); o.s = s; o.watch = creaseWatch(s);
          inner.rotation.z = -1.05;
        } else if (kind === 'loop') {
          const s = new PAPER.Sheet({ w: 780, h: 80, steps: MODELS.loop(780, 80, 230), eps: 1, curl: 0.12, grid: 10 });
          const m = S.paper(s, { map: PR.tex(PR.strip(DATA.strips[1], { bg: '#f7f5f0', fg: '#141414', h: 140, w: 2400, font: PR.F.dis, weight: 700 })), back: 0x1d3cf4, bumpPx: 1024 });
          inner.add(m); o.s = s; o.watch = creaseWatch(s);
        } else {
          const a = MODELS.ring(560, 64), b = MODELS.ring(560, 64);
          const ma = S.paper(a, { map: PR.tex(PR.strip(DATA.strips[2], { bg: '#1d3cf4', fg: '#fff', h: 160, w: 2400 })), back: 0x1d3cf4, bump: false });
          const mb = S.paper(b, { map: PR.tex(PR.strip(DATA.strips[3], { bg: '#f7f5f0', fg: '#141414', h: 160, w: 2400 })), back: 0xf7f5f0, bump: false });
          const ga = group(inner), gb = group(inner); ga.add(ma); gb.add(mb);
          o.rings = [a, b]; o.ga = ga; o.gb = gb;
        }
        return o;
      });
      this.ready = true;
    },
    update(t, dt) {
      this.sc.forEach((o, i) => {
        const r = S.rect(o.fig);
        vis(o.g, r.vis);
        if (!r.vis) return;
        const p = U.inv(S.H * 0.95, S.H * 0.38, r.top);
        const s = Math.min(r.w, r.h * 1.5) / 760;
        o.g.position.set(r.x, r.y, 0); o.g.scale.setScalar(s);
        if (o.s) {
          o.s.seq(p, 0.25, ease.fold); o.s.update(); o.watch();
          o.inner.position.z = 30 + Math.sin(t * 1.3 + i) * 6;
          if (o.kind === 'loop') { o.inner.rotation.set(0.5 * p, -0.25 * p, t * 0.15 * p - 0.8); o.inner.position.set(-170 * p, 30 * p, 60 * p + 20); }
        } else {
          const k = U.io(p);
          o.rings.forEach((rg) => { rg.set('k', k); rg.update(); });
          const R = 560 / (2 * PI);
          o.ga.position.set(-R * 0.55 * k, 0, 0);
          o.gb.rotation.set(PI / 2, 0, 0); o.gb.position.set(R * 0.55 * k, R * k, 0);
          o.inner.rotation.set(0.35, 0, t * 0.25);
          o.inner.position.set(0, -R * 0.5 * k, 40 + 30 * k);
        }
      });
    },
  });

  // ================================================================= VISION · three tent cards stand up
  const vision = (C.vision = {
    box: $('[data-anchor="tents"]'), keys: $$('.vision .key'),
    init() {
      const words = DATA.tents;
      this.tents = words.map((w, i) => {
        const s = new PAPER.Sheet({ w: 420, h: 300, steps: MODELS.tent(420, 300, 1.25), eps: 1 });
        const m = S.paper(s, { map: PR.tex(PR.tent(w[0], w[1], i)), back: [0xe9e5dc, 0x1a33d8, 0x222222][i], bumpPx: 512 });
        const g = group(), pivot = group(g); pivot.add(m);
        return { s, g, pivot, m, on: false };
      });
      this.ready = true;
    },
    update(t, dt) {
      const r = S.rect(this.box);
      this.tents.forEach((o) => vis(o.g, r.vis));
      if (!r.vis) return;
      const n = this.tents.length, cw = r.w / n, s = Math.min(cw * 0.78, r.h * 1.2) / 420;
      const p0 = U.inv(S.H * 0.95, S.H * 0.3, r.top);
      this.tents.forEach((o, i) => {
        const p = U.inv(i * 0.18, 0.55 + i * 0.18, p0), e = ease.fold(p);
        o.s.set(0, e); o.s.update();
        // stand symmetric about the crease: tilt by half the fold so both halves lean on the table
        const a = 1.25 * e;
        o.g.position.set(r.x - r.w / 2 + cw * (i + 0.5), r.y + 20, 0);
        o.g.scale.setScalar(s);
        o.pivot.rotation.set(a / 2, 0, 0);
        o.pivot.position.set(0, 0, Math.sin(a / 2) * 150 + 2);
        o.g.rotation.z = (i - 1) * 0.12;
        const on = e > 0.6;
        if (on !== o.on) { o.on = on; if (this.keys[i]) this.keys[i].classList.toggle('is-on', on); if (on) SFX.crease(0.8); }
      });
    },
  });

  // ================================================================= CONTACT · an airmail envelope and a letter that flies
  const contact = (C.contact = {
    box: $('[data-anchor="envelope"]'),
    init() {
      const R = 300;
      this.env = new PAPER.Sheet({ w: 2 * R, h: 2 * R, polys: MODELS.envelopePolys(R), steps: MODELS.envelope(R), eps: 1.2, curl: 0.15 });
      this.env.seq(1); this.env.update();
      this.mEnv = S.paper(this.env, { map: PR.tex(PR.envIn()), backMap: PR.tex(PR.envOut()), bumpPx: 1024, see: 0 });
      this.letter = new PAPER.Sheet({ w: 450, h: 300, steps: MODELS.trifold(450, 300), eps: 1, curl: 0.15 });
      const lt = PR.tex(PR.letter());
      this.mLet = S.paper(this.letter, { map: lt, back: 0xfbfaf6 });
      this.fp = new PAPER.Sheet({ w: 450, h: 300, steps: MODELS.plane(450, 300), eps: 1, curl: 0.25 });
      this.mFly = S.paper(this.fp, { map: lt, back: 0xfbfaf6 });
      this.g = group(); this.eg = group(this.g); this.eg.add(this.mEnv);
      this.lg = group(this.g); this.lg.add(this.mLet);
      this.fg = group(); this.fpose = group(this.fg); this.fpose.add(this.mFly); this.fg.visible = false;
      this.watch = creaseWatch(this.env);
      QF.on('copied', () => this.send());
      this.ready = true;
    },
    send() {
      if (this.flying || !this.ready) return;
      this.flying = { t: 0 };
      SFX.crease(1);
    },
    update(t, dt) {
      const r = S.rect(this.box);
      vis(this.g, r.vis);
      if (!r.vis && !this.flying) return;
      const p = U.inv(S.H * 0.95, S.H * 0.25, r.top);
      const s = Math.min(r.w * 0.75, r.h * 1.0) / 520;
      const mob = QF.mobile();
      this.g.position.set(r.x, r.y - r.h * (mob ? 0.2 : 0.06), 0); this.g.scale.setScalar(s * (mob ? 0.86 : 1));
      this.g.rotation.z = 0.08;
      // flap opens, letter slides out and opens up
      this.env.set(2, 1 - ease.fold(U.inv(0.1, 0.35, p))); this.env.update(); this.watch();
      const out = U.io(U.inv(0.32, 0.62, p)), open = U.inv(0.6, 0.92, p);
      this.letter.set(1, 1 - ease.fold(U.inv(0, 0.55, open))); this.letter.set(0, 1 - ease.fold(U.inv(0.45, 1, open)));
      this.letter.update();
      this.lg.position.set(50 * out, 30 + (QF.mobile() ? 170 : 210) * out, 6 + 40 * Math.sin(out * PI) + 4);
      this.lg.rotation.z = -0.12 * out;
      const F = this.flying;
      if (F) {
        F.t += dt;
        vis(this.mLet, false); this.fg.visible = true;
        const ft = F.t;
        this.fp.seq(U.inv(0, 0.9, ft), 0.15, ease.fold); this.fp.update();
        const base = this.lg.getWorldPosition(new T.Vector3());
        const go = U.in2(U.inv(0.9, 2.4, ft));
        this.fg.position.set(base.x + go * 1400, base.y + go * 700, base.z + 20 + U.io(U.inv(0.6, 1, ft)) * 80 + go * 500);
        this.fg.scale.setScalar(s);
        this.fpose.rotation.set(-PI / 2 * U.io(U.inv(0.6, 1, ft)), 0, 0);
        _f.set(1, 0.5, 0.3 * go); aim(this.fg, _f.lerp(new T.Vector3(1, 0, 0), 1 - U.io(U.inv(0.8, 1.2, ft))), 0.3 * go, 0);
        if (ft > 0.95 && !F.w) { F.w = 1; SFX.whoosh(1); }
        if (ft > 2.6) { this.flying = null; this.fg.visible = false; vis(this.mLet, true); this.fp.seq(0); this.fp.update(); }
      }
      const th = $('.contact__thanks');
      if (th) th.classList.toggle('is-fold', p < 0.5);
    },
  });

  // ================================================================= director
  function camera(t, dt) {
    const R = S.rig, h = hero;
    const cine = h.cineRig({});
    if (h.intro) {
      // follow the plane a little during the flight
      const fp = h.fly.getWorldPosition(new T.Vector3());
      const k = h.intro.t > 2.3 && h.intro.t < 4.6 ? 0.22 : 0;
      cine.tx = U.lerp(cine.tx, fp.x, k); cine.ty = U.lerp(cine.ty, fp.y, k * 0.6);
      cine.yaw += Math.sin(h.intro.t * 0.9) * 0.04;
      const it = h.intro.t, close = 1 - U.io(U.inv(1.8, 2.9, it)) + U.io(U.inv(4.6, 6.0, it)) * 0.6;
      const mob = QF.mobile();
      cine.dist *= 1 + (mob ? 0.18 : -0.16) * close;
      cine.tz *= 1 - (mob ? 0 : 0.35) * close;
    }
    const hp = h.intro ? 0 : U.io(U.inv(0, 0.8, h.hp || 0));
    const page = { tx: 0, ty: 0, tz: 0, tilt: 0, yaw: 0, dist: 1, roll: 0 };
    const k = h.intro ? 1 : 1 - hp;
    // a touch of parallax from the mouse while the camera is still a film camera
    const mx = QF.mouse ? QF.mouse.nx : 0, my = QF.mouse ? QF.mouse.ny : 0;
    for (const key in page) {
      let v = U.lerp(page[key], cine[key], k);
      if (key === 'yaw') v += mx * 0.03 * k;
      if (key === 'tilt') v += my * 0.02 * k;
      R[key] = h.intro || R._snap ? v : U.damp(R[key], v, 9, dt);
    }
    R._snap = false;
    // sun: front-left for the film camera, top-left for the page; the mouse moves it in the hero
    const baz = U.lerp((146 * PI) / 180, (228 * PI) / 180, k), bel = U.lerp((50 * PI) / 180, (34 * PI) / 180, k);
    const taz = baz + (h.intro ? 0 : mx * 0.7 * k), tel = bel - (h.intro ? 0 : my * 0.12 * k);
    S.sun.az = U.damp(S.sun.az, taz, 4, dt); S.sun.el = U.damp(S.sun.el, tel, 4, dt);
  }
  function themeShadow() {
    const mid = S.H * 0.5;
    let theme = 'paper';
    for (const el of $$('[data-sec]')) { const r = el.getBoundingClientRect(); if (r.top <= mid && r.bottom > mid) { theme = el.dataset.theme || 'paper'; break; } }
    if (theme === 'blue') S.shadowTo(0x061670, 0.38);
    else if (theme === 'ink') S.shadowTo(0x000000, 0.6);
    else S.shadowTo(0x2b2216, 0.2);
  }

  function tick(t, dt) {
    if (!S || !hero.ready) return;
    hero.update(t, dt);
    camera(t, dt);
    if (hero.intro) return;
    about.ready ? about.update(t, dt) : near(about.anchor, 2.5) && about.init();
    C.chapters.forEach((c) => c.update(t, dt));
    impact.ready ? impact.update(t, dt) : near(impact.sky, 2) && impact.init();
    route.ready ? route.update(t, dt) : near(route.box, 2) && route.init();
    abil.ready ? abil.update(t, dt) : near($('#ability'), 2) && abil.init();
    vision.ready ? vision.update(t, dt) : near(vision.box, 2) && vision.init();
    if (QF.play) QF.play.ready ? QF.play.update(t, dt) : near($('.play__field'), 2) && QF.play.init(S);
    contact.ready ? contact.update(t, dt) : near(contact.box, 2) && contact.init();
    themeShadow();
  }
  function near(el, k) { if (!el) return false; const r = el.getBoundingClientRect(); return r.top < S.H * k && r.bottom > -S.H * (k - 1); }

  QF.on('boot', () => {
    if (QF.nogl || !QF.stage || !QF.stage.init()) { fallback(); return; }
    S = QF.stage;
    C.chapters = $$('.ch').map(chapter);
    QF.fontsReady.then(() => {
      hero.init();
      hero.layout();
      if (H.classList.contains('is-intro')) {
        hero.startIntro();
        const skip = () => { if (hero.intro) { hero.intro.t = Math.max(hero.intro.t, 6.3); } };
        $('[data-skip]') && $('[data-skip]').addEventListener('click', skip);
        addEventListener('wheel', skip, { passive: true, once: true });
        addEventListener('keydown', (e) => { if (['ArrowDown', 'PageDown', ' ', 'Escape', 'Enter'].includes(e.key)) skip(); });
        addEventListener('touchmove', skip, { passive: true, once: true });
      } else {
        hero.setStand(1, 1); vis(hero.mPlane, false);
        hero.orbit.forEach((o) => { o.g.visible = true; o.k = 1; });
        QF.reveal($('.hero__copy'));
        $$('.hero [data-rv]').forEach((e) => e.classList.add('is-in'));
        S.rig._snap = true;
      }
      QF.on('tick', tick);
      QF.arrived();
      // warm up every chapter in the background (texture + geometry), one at a time
      const preload = async () => { const c = C.chapters[0]; if (c && !c.loading) { c.loading = true; await c.init(); } };
      if (hero.intro) QF.on('intro-done', () => setTimeout(preload, 500)); else setTimeout(preload, 900);
    });
    // hero clicks + chapter buttons
    addEventListener('click', (e) => {
      if (e.target.closest('a,button')) return;
      hero.ready && hero.click(e.clientX, e.clientY);
    });
  });
  QF.on('load', () => {
    if (H.classList.contains('intro-hold')) {
      H.classList.remove('intro-hold');
      if ('scrollRestoration' in history) history.scrollRestoration = 'auto';
    }
  });
  QF.on('intro-done', () => { H.classList.remove('intro-hold', 'intro-out'); if ('scrollRestoration' in history) history.scrollRestoration = 'auto'; if (QF.lenis) QF.lenis.start(); });
  function fallback() {
    H.classList.remove('is-intro', 'intro-hold');
    QF.revealAll();
    // still list how each plane is folded
    $$('.ch').forEach((el, i) => { const c = { list: $('.ch__steps', el), K: window.MODELS && MODELS.designs[el.dataset.model] ? MODELS.designs[el.dataset.model](420, 594) : null }; steps(c); el.classList.add('is-on'); });
  }
  // track mouse speed for the pinwheel's wind
  let lmx = 0, lmy = 0;
  addEventListener('pointermove', (e) => { if (!QF.mouse) return; QF.mouse.vx = (e.clientX - lmx) * 60; QF.mouse.vy = (e.clientY - lmy) * 60; lmx = e.clientX; lmy = e.clientY; }, { passive: true });
  // back from a case page (bfcache): the plane that flew off is home again
  addEventListener('pageshow', (e) => { if (e.persisted && C.chapters) C.chapters.forEach((c) => { if (c.act) c.act.leaving = null; }); });
  window.__qf = { C, hero: () => hero, stage: () => S };
})();
