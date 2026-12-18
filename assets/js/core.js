/* core.js — namespace, loop, smooth scroll, reveals, cursor, sound, transitions */
(function () {
  'use strict';
  const QF = (window.QF = window.QF || {});
  const D = document, H = D.documentElement, q = new URLSearchParams(location.search);
  QF.q = q;
  QF.rm = H.classList.contains('is-rm');
  QF.touch = matchMedia('(hover: none), (pointer: coarse)').matches;
  QF.ts = +(q.get('ts') || 1);
  QF.mobile = () => innerWidth <= 820;
  QF.lite = /[?&]lite\b/.test(location.search) || (navigator.hardwareConcurrency || 8) <= 4 || QF.touch;
  const gl = (() => { try { const c = D.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } })();
  QF.nogl = H.classList.contains('no-gl') || !gl || !window.THREE;
  if (QF.nogl) { H.classList.add('no-gl'); H.classList.remove('is-intro', 'intro-hold'); }

  // ---------------------------------------------------------------- utils
  const U = (QF.u = {
    clamp: (x, a, b) => (x < a ? a : x > b ? b : x),
    lerp: (a, b, t) => a + (b - a) * t,
    inv: (a, b, x) => U.clamp((x - a) / (b - a), 0, 1),
    smooth: (t) => t * t * (3 - 2 * t),
    io: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    out: (t) => 1 - Math.pow(1 - t, 3),
    out5: (t) => 1 - Math.pow(1 - t, 5),
    in2: (t) => t * t,
    back: (t) => { const c = 1.6; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
    damp: (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt),
    $: (s, r) => (r || D).querySelector(s),
    $$: (s, r) => Array.from((r || D).querySelectorAll(s)),
    wait: (ms) => new Promise((r) => setTimeout(r, ms / QF.ts)),
  });

  // ---------------------------------------------------------------- events
  const ev = {};
  QF.on = (n, f) => (ev[n] = ev[n] || []).push(f);
  QF.emit = (n, a, b, c) => (ev[n] || []).forEach((f) => f(a, b, c));

  // ---------------------------------------------------------------- smooth scroll + loop
  QF.sy = scrollY; QF.vy = 0;
  if (!QF.rm && window.Lenis && !q.has('nolenis')) {
    QF.lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.95, touchMultiplier: 1.4, smoothWheel: true });
    QF.lenis.on('scroll', (l) => { QF.vy = l.velocity || 0; });
  }
  QF.scrollTo = (y, o) => {
    o = o || {};
    if (QF.lenis) QF.lenis.scrollTo(y, { immediate: !!o.immediate, duration: o.duration || 1.4, easing: (t) => 1 - Math.pow(1 - t, 4), force: true });
    else scrollTo({ top: typeof y === 'number' ? y : (y.getBoundingClientRect().top + scrollY), behavior: o.immediate || QF.rm ? 'auto' : 'smooth' });
  };
  let last = performance.now();
  QF.time = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000) * QF.ts;
    last = now;
    QF.time += dt;
    if (QF.lenis) QF.lenis.raf(now);
    const y = scrollY;
    if (!QF.lenis) QF.vy = (y - QF.sy) / Math.max(dt, 1e-3) / 60;
    QF.sy = y;
    QF.emit('tick', QF.time, dt);
    QF.emit('render', QF.time, dt);
    requestAnimationFrame(frame);
  }
  QF.start = () => requestAnimationFrame((t) => { last = t; frame(t); });

  // ---------------------------------------------------------------- reveals: fold-in lines and fades
  function revealGroup(el) {
    const lines = el.classList.contains('fl') ? [el] : U.$$('.fl', el);
    lines.forEach((l, i) => setTimeout(() => l.classList.add('is-in'), i * 110));
  }
  QF.reveal = revealGroup;
  QF.revealAll = () => { U.$$('.fl').forEach((l) => l.classList.add('is-in')); U.$$('[data-rv]').forEach((l) => l.classList.add('is-in')); };
  function initReveals() {
    if (QF.rm) { QF.revealAll(); return; }
    const io = new IntersectionObserver((es) => {
      for (const e of es) {
        if (!e.isIntersecting) continue;
        const t = e.target;
        io.unobserve(t);
        if (t.hasAttribute('data-rv')) { setTimeout(() => t.classList.add('is-in'), (+t.dataset.rvd || 0) * 1000); continue; }
        revealGroup(t);
      }
    }, { rootMargin: '0px 0px -12% 0px' });
    // group consecutive .fl siblings so they stagger together
    const parents = new Set(U.$$('.fl').map((l) => l.parentElement));
    parents.forEach((p) => { if (!p.closest('.hero__copy')) io.observe(p); });
    U.$$('[data-rv]').forEach((e) => { if (!e.closest('.hero')) io.observe(e); });
  }

  // words that light up as they cross the reading line
  function initWords() {
    U.$$('[data-words]').forEach((el) => {
      if (QF.rm) return;
      const CJK = '　-〿一-鿿＀-￯';
      const re = new RegExp(`[${CJK}]|[^\\s${CJK}]+|\\s+`, 'g');
      const walk = (n) => {
        for (const c of Array.from(n.childNodes)) {
          if (c.nodeType === 3) {
            const f = D.createDocumentFragment();
            (c.textContent.match(re) || []).forEach((s) => { if (/^\s+$/.test(s)) f.appendChild(D.createTextNode(s)); else { const w = D.createElement('span'); w.className = 'w'; w.textContent = s; f.appendChild(w); } });
            c.replaceWith(f);
          } else if (c.nodeType === 1 && c.classList.contains('about__photo')) c.classList.add('w');
          else if (c.nodeType === 1) walk(c);
        }
      };
      walk(el);
      const ws = U.$$('.w', el);
      let lastHead = -1;
      QF.on('tick', () => {
        const r = el.getBoundingClientRect();
        if (r.bottom < -50 || r.top > innerHeight + 50) return;
        // the reading line sweeps the paragraph while it travels from 88% to 30% of the viewport
        const p = U.clamp((innerHeight * 0.88 - r.top) / (r.height + innerHeight * 0.3), 0, 1);
        const head = Math.round(p * ws.length * 1.08);
        if (head === lastHead) return;
        lastHead = head;
        for (let i = 0; i < ws.length; i++) ws[i].classList.toggle('is-on', i < head);
      });
    });
  }

  // ---------------------------------------------------------------- cursor
  function initCursor() {
    if (QF.touch) return;
    const c = U.$('.cursor'); if (!c) return;
    const plane = U.$('.cursor__plane', c), lab = U.$('.cursor__label', c);
    let x = innerWidth / 2, y = innerHeight / 2, tx = x, ty = y, ang = -0.4, shown = false;
    QF.mouse = { x, y, nx: 0, ny: 0, down: false };
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      tx = e.clientX; ty = e.clientY; QF.mouse.x = tx; QF.mouse.y = ty;
      QF.mouse.nx = (tx / innerWidth) * 2 - 1; QF.mouse.ny = (ty / innerHeight) * 2 - 1;
      if (!shown) { shown = true; H.classList.add('has-cursor'); x = tx; y = ty; }
      const t = e.target.closest && e.target.closest('[data-cursor]');
      const l = t ? t.getAttribute('data-cursor') : '';
      if (l !== lab.textContent) lab.textContent = l;
      c.classList.toggle('is-label', !!l);
    }, { passive: true });
    addEventListener('pointerdown', () => { c.classList.add('is-down'); QF.mouse.down = true; });
    addEventListener('pointerup', () => { c.classList.remove('is-down'); QF.mouse.down = false; });
    D.addEventListener('mouseleave', () => { H.classList.remove('has-cursor'); shown = false; });
    QF.on('tick', (t, dt) => {
      const k = 1 - Math.exp(-dt * 22);
      const vx = (tx - x), vy = (ty - y);
      x += vx * k; y += vy * k;
      if (Math.hypot(vx, vy) > 2) ang = U.lerp(ang, Math.atan2(vy, vx) + 0.42, 1 - Math.exp(-dt * 9));
      c.style.transform = `translate3d(${x}px,${y}px,0)`;
      if (!c.classList.contains('is-label')) plane.style.transform = `rotate(${(ang * 180) / Math.PI}deg)`;
    });
  }

  // ---------------------------------------------------------------- sound: synthesised paper
  const SFX = (QF.sfx = { on: false, ctx: null });
  try { SFX.on = localStorage.getItem('qf:snd') === '1'; } catch (e) {}
  function actx() {
    if (!SFX.on) return null;
    if (!SFX.ctx) {
      const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
      SFX.ctx = new C();
      const n = SFX.ctx.sampleRate * 1.5, b = SFX.ctx.createBuffer(1, n, SFX.ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      SFX.noise = b;
      SFX.out = SFX.ctx.createGain(); SFX.out.gain.value = 0.55; SFX.out.connect(SFX.ctx.destination);
    }
    if (SFX.ctx.state === 'suspended') SFX.ctx.resume();
    return SFX.ctx;
  }
  function burst(o) {
    const c = actx(); if (!c || c.state !== 'running') return;
    const t = c.currentTime + (o.delay || 0), s = c.createBufferSource(); s.buffer = SFX.noise; s.playbackRate.value = o.rate || 1;
    const f = c.createBiquadFilter(); f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f0 || 3000, t); if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + o.dur); f.Q.value = o.q || 0.8;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.vol || 0.3, t + (o.att || 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    s.connect(f); f.connect(g); g.connect(SFX.out); s.start(t, Math.random() * 0.8); s.stop(t + o.dur + 0.05);
  }
  function tone(o) {
    const c = actx(); if (!c || c.state !== 'running') return;
    const t = c.currentTime + (o.delay || 0), osc = c.createOscillator(), g = c.createGain();
    osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(o.f0, t); if (o.f1) osc.frequency.exponentialRampToValueAtTime(o.f1, t + o.dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.vol || 0.1, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    osc.connect(g); g.connect(SFX.out); osc.start(t); osc.stop(t + o.dur + 0.05);
  }
  let lastCrease = 0;
  SFX.crease = (k) => { // the crisp press of a crease: paper rub + a dull tap
    const n = performance.now(); if (n - lastCrease < 60) return; lastCrease = n; k = k || 1;
    burst({ f0: 2400 + Math.random() * 1200, f1: 900, dur: 0.12, vol: 0.22 * k, q: 0.7 });
    burst({ f0: 5200, dur: 0.05, vol: 0.12 * k, type: 'highpass', delay: 0.06 });
    tone({ f0: 180, f1: 90, dur: 0.07, vol: 0.06 * k, delay: 0.07 });
  };
  SFX.rustle = (k) => burst({ f0: 1800 + Math.random() * 2000, f1: 4200, dur: 0.22 + Math.random() * 0.1, vol: 0.08 * (k || 1), q: 0.5 });
  SFX.whoosh = (k) => burst({ f0: 380, f1: 2400, dur: 0.55, vol: 0.2 * (k || 1), q: 1.4, att: 0.2, rate: 0.6 });
  SFX.tick = () => tone({ f0: 1900, dur: 0.035, vol: 0.04, type: 'triangle' });
  SFX.pop = () => { tone({ f0: 520, f1: 980, dur: 0.12, vol: 0.09, type: 'triangle' }); burst({ f0: 3000, dur: 0.05, vol: 0.08 }); };
  SFX.thud = (k) => { tone({ f0: 140, f1: 60, dur: 0.16, vol: 0.14 * (k || 1) }); burst({ f0: 900, f1: 300, dur: 0.12, vol: 0.12 * (k || 1), type: 'lowpass' }); };
  SFX.chime = () => { [880, 1318.5, 1760].forEach((f, i) => tone({ f0: f, dur: 0.6, vol: 0.05, delay: i * 0.07, type: 'sine' })); };
  function initSound() {
    const b = U.$('[data-sound]'); if (!b) return;
    const sync = () => b.setAttribute('aria-pressed', SFX.on ? 'true' : 'false');
    sync();
    b.addEventListener('click', () => { SFX.on = !SFX.on; try { localStorage.setItem('qf:snd', SFX.on ? '1' : '0'); } catch (e) {} sync(); if (SFX.on) { actx(); SFX.pop(); } });
    const unlock = () => { actx(); };
    addEventListener('pointerdown', unlock, { passive: true });
    addEventListener('keydown', unlock);
  }

  // ---------------------------------------------------------------- page transitions
  QF.go = (href, slug) => {
    if (H.classList.contains('is-leaving')) return;
    try { sessionStorage.setItem('qf:to', slug || '1'); } catch (e) {}
    QF.emit('leave', href, slug);
    H.classList.add('is-leaving');
    SFX.whoosh(0.8);
    setTimeout(() => { location.href = href; }, QF.rm ? 0 : 620);
  };
  function initLinks() {
    D.addEventListener('click', (e) => {
      const a = e.target.closest('a');
      if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || a.target === '_blank') return;
      const href = a.getAttribute('href') || '';
      if (href.startsWith('#')) {
        const t = href === '#top' ? D.body : D.getElementById(href.slice(1));
        if (t) { e.preventDefault(); QF.scrollTo(href === '#top' ? 0 : t, { duration: 1.6 }); history.replaceState(null, '', href === '#top' ? location.pathname + location.search : href); }
        return;
      }
      if (/^(mailto:|tel:|https?:)/.test(href) || a.hasAttribute('data-copy')) return;
      if (/\.html(#.*)?$/.test(href) || href.endsWith('/')) { e.preventDefault(); QF.go(a.href, a.getAttribute('data-go') || ''); }
    });
    addEventListener('pageshow', (e) => { if (e.persisted) H.classList.remove('is-leaving', 'is-arrive'); });
  }
  QF.arrived = () => {
    if (!H.classList.contains('is-arrive')) return;
    requestAnimationFrame(() => { H.classList.add('is-arrived'); setTimeout(() => H.classList.remove('is-arrive', 'is-arrived'), 900); });
  };

  // ---------------------------------------------------------------- copy + toast
  QF.toast = (m) => { const t = U.$('.toast'); if (!t) return; t.textContent = m; t.classList.add('is-on'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('is-on'), 2400); };
  function initCopy() {
    D.addEventListener('click', (e) => {
      const a = e.target.closest('[data-copy]'); if (!a) return;
      e.preventDefault();
      const v = a.getAttribute('data-copy');
      const done = () => { QF.toast(a.getAttribute('data-copy-msg') || '已复制 ✓'); QF.emit('copied', a); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(v).then(done, done); else done();
    });
  }

  // ---------------------------------------------------------------- header colour + nav + counters
  function initChrome() {
    const secs = U.$$('[data-theme]');
    const navs = U.$$('[data-nav]');
    QF.on('tick', () => {
      const y = 30;
      let light = false;
      for (const s of secs) { const r = s.getBoundingClientRect(); if (r.top <= y && r.bottom > y) { light = true; break; } }
      const v = light ? 'light' : 'dark';
      if (H.getAttribute('data-hd') !== v) H.setAttribute('data-hd', v);
    });
    if (navs.length) {
      const map = { work: 'work', exp: 'exp', ability: 'ability', play: 'play', contact: 'contact' };
      QF.on('tick', () => {
        let on = '';
        for (const k in map) { const el = D.getElementById(k); if (!el) continue; const r = el.getBoundingClientRect(); if (r.top < innerHeight * 0.4 && r.bottom > innerHeight * 0.4) on = k; }
        navs.forEach((n) => n.classList.toggle('is-on', n.dataset.nav === on));
      });
    }
    const counts = U.$$('[data-count]');
    if (counts.length && !QF.rm) {
      const io = new IntersectionObserver((es) => es.forEach((e) => {
        if (!e.isIntersecting) return; io.unobserve(e.target);
        QF.countUp(e.target);
      }), { rootMargin: '0px 0px -15% 0px' });
      counts.forEach((c) => { if (!c.closest('.impact__stats')) { c.textContent = '0.00'; io.observe(c); } });
    }
    U.$$('[data-year]').forEach((y) => (y.textContent = new Date().getFullYear()));
  }
  QF.countUp = (el, dur) => {
    const to = parseFloat(el.dataset.count), dec = (el.dataset.count.split('.')[1] || '').length, t0 = performance.now();
    dur = dur || 1400;
    const step = (n) => { const p = U.clamp((n - t0) / dur, 0, 1), v = to * U.out5(p); el.textContent = v.toFixed(dec); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  };

  // ---------------------------------------------------------------- fonts
  QF.fontsReady = (async () => {
    const want = ["300 40px 'KeKe'", "700 40px 'KeKe'", "300 40px Geologica", "500 40px Geologica", "800 40px Geologica", "500 40px 'Spline Sans Mono'", "400 40px 'Noto Sans SC'", "500 40px 'Noto Sans SC'", "700 40px 'Noto Sans SC'"];
    try { await Promise.race([Promise.all(want.map((f) => D.fonts.load(f, '李婉宁作品集折纸飞机投递AaBb0123'))), new Promise((r) => setTimeout(r, 4000))]); } catch (e) {}
    return true;
  })();

  // ---------------------------------------------------------------- texture images
  // cat_home 版：纸上印的图直接同源读共享图库（http 下可以上传 WebGL 贴图），不再用 assets/js/tex/*.js 的 base64 副本
  QF.loadImg = (id) => new Promise((res) => {
    const im = new Image(); im.decoding = 'async';
    im.onload = () => res(im); im.onerror = () => res(null);
    im.src = 'assets/img/' + id + '-1000.webp';
  });

  // ---------------------------------------------------------------- boot
  function boot() {
    initReveals(); initWords(); initCursor(); initSound(); initLinks(); initCopy(); initChrome();
    QF.emit('boot');
    QF.start();
  }
  // deferred scripts all run before DOMContentLoaded, so every module has registered by then
  if (D.readyState === 'complete') setTimeout(boot); else D.addEventListener('DOMContentLoaded', boot);
  addEventListener('load', () => { QF.loaded = true; QF.emit('load'); });
})();
