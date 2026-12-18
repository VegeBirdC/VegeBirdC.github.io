/* stage.js — renderer, the table, one sun, and a camera that is either a film camera or the page itself.
 * Page mode: camera straight above the table at distance D, so the table plane z = 0 maps 1:1 to CSS pixels
 * (origin = viewport centre, +y up). Cine mode: same rig tilted/yawed around a target. Everything in between blends. */
(function () {
  'use strict';
  const QF = window.QF, T = window.THREE;
  if (!T || QF.nogl) return;
  const U = QF.u;
  const S = (QF.stage = {});
  S.fov = 26;
  S.rig = { tx: 0, ty: 0, tz: 0, tilt: 0, yaw: 0, dist: 1, roll: 0 };
  S.sun = { az: (146 * Math.PI) / 180, el: (50 * Math.PI) / 180 };
  S.W = innerWidth; S.H = innerHeight;
  const tmpV = new T.Vector3();

  S.init = () => {
    if (S.renderer) return S;
    const canvas = document.querySelector('canvas.gl');
    let r;
    try { r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); }
    catch (e) { QF.nogl = true; document.documentElement.classList.add('no-gl'); return null; }
    S.renderer = r;
    r.setClearColor(0x000000, 0);
    r.outputColorSpace = T.SRGBColorSpace;
    r.toneMapping = T.NeutralToneMapping; r.toneMappingExposure = 1.1;
    r.shadowMap.enabled = true; r.shadowMap.type = T.VSMShadowMap;
    QF.print.aniso = Math.min(8, r.capabilities.getMaxAnisotropy());
    const sc = (S.scene = new T.Scene());
    S.cam = new T.PerspectiveCamera(S.fov, 1, 4, 30000);
    // soft studio light for the facets (no files: a little room baked into a PMREM)
    const pm = new T.PMREMGenerator(r), es = new T.Scene();
    es.add(new T.Mesh(new T.BoxGeometry(10, 10, 10), new T.MeshBasicMaterial({ color: 0x6d6a64, side: T.BackSide })));
    const panel = (c, x, y, z, sx, sy) => { const m = new T.Mesh(new T.PlaneGeometry(sx, sy), new T.MeshBasicMaterial({ color: c, side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m); };
    panel(0xffffff, -3, 2, 4.5, 6, 4); panel(0xfff3e0, 4, -1, 3, 3, 5); panel(0xdfe6ff, 0, 4.8, 1, 8, 2);
    sc.environment = pm.fromScene(es, 0.04).texture; sc.environmentIntensity = 0.75;
    pm.dispose();
    S.hemi = new T.HemisphereLight(0xffffff, 0xd8cfbf, 1.0); S.hemi.position.set(0, 0.25, 1); sc.add(S.hemi);
    const sun = (S.sunLight = new T.DirectionalLight(0xfff1de, 2.75));
    sun.castShadow = true;
    const sm = QF.lite ? 1024 : 2048; sun.shadow.mapSize.set(sm, sm);
    sun.shadow.bias = -0.0003; sun.shadow.normalBias = 1.2; sun.shadow.radius = 7; sun.shadow.blurSamples = 14;
    sc.add(sun, sun.target);
    S.groundMat = new T.ShadowMaterial({ color: 0x2b2216, opacity: 0.2, transparent: true, depthWrite: false });
    S.ground = new T.Mesh(new T.PlaneGeometry(1, 1), S.groundMat);
    S.ground.receiveShadow = true; S.ground.renderOrder = -1; sc.add(S.ground);
    S.dprMax = +(QF.q.get('dpr') || 0) || Math.min(devicePixelRatio || 1, QF.lite ? 1.5 : 2);
    S.dpr = S.dprMax;
    S.resize();
    addEventListener('resize', () => { clearTimeout(S._rt); S._rt = setTimeout(S.resize, 60); });
    QF.on('render', S.render);
    return S;
  };

  S.resize = () => {
    S.W = innerWidth; S.H = innerHeight;
    S.renderer.setPixelRatio(S.dpr);
    S.renderer.setSize(S.W, S.H, false);
    S.cam.aspect = S.W / S.H;
    S.cam.updateProjectionMatrix();
    S.D = S.H / 2 / Math.tan((S.fov * Math.PI) / 360);
    S.dirty = true;
    QF.emit('resize', S.W, S.H);
  };

  // ---------------------------------------------------------------- mapping
  S.px = (x, y, out) => { out = out || {}; out.x = x - S.W / 2; out.y = S.H / 2 - y; return out; };
  S.rect = (el, out) => {
    const r = el.getBoundingClientRect(); out = out || {};
    out.x = r.left + r.width / 2 - S.W / 2; out.y = S.H / 2 - (r.top + r.height / 2); out.w = r.width; out.h = r.height; out.top = r.top; out.bottom = r.bottom;
    out.vis = r.bottom > -S.H * 0.6 && r.top < S.H * 1.6;
    return out;
  };
  // a point at height z appears exactly over screen point (x, y) in page mode when its xy is scaled toward the centre
  S.lift = (x, y, z) => { const k = (S.D - z) / S.D; return [x * k, y * k]; };
  S.toScreen = (v, out) => { tmpV.copy(v).project(S.cam); out = out || {}; out.x = (tmpV.x * 0.5 + 0.5) * S.W; out.y = (-tmpV.y * 0.5 + 0.5) * S.H; out.z = tmpV.z; return out; };
  const ray = new T.Raycaster(), ndc = new T.Vector2(), plane = new T.Plane(new T.Vector3(0, 0, 1), 0);
  S.ray = (x, y) => { ndc.set((x / S.W) * 2 - 1, -(y / S.H) * 2 + 1); ray.setFromCamera(ndc, S.cam); return ray; };
  S.onTable = (x, y, z, out) => { plane.constant = -(z || 0); out = out || new T.Vector3(); return S.ray(x, y).ray.intersectPlane(plane, out); };

  // ---------------------------------------------------------------- camera + sun + shadow frustum
  const eul = new T.Euler(0, 0, 0, 'ZXY'), quat = new T.Quaternion();
  S.applyCam = () => {
    const R = S.rig, D = S.D * R.dist;
    eul.set(R.tilt, 0, R.yaw, 'ZXY'); quat.setFromEuler(eul);
    const c = S.cam;
    c.position.set(0, 0, D).applyQuaternion(quat).add(tmpV.set(R.tx, R.ty, R.tz));
    c.quaternion.copy(quat);
    if (R.roll) c.rotateZ(R.roll);
    c.updateMatrixWorld();
    // ground point under the view centre
    const gx = R.tx - Math.sin(R.yaw) * Math.tan(R.tilt) * R.tz * 0, gy = R.ty;
    const span = Math.max(S.W, S.H) * R.dist * (1 + 2.2 * Math.sin(R.tilt));
    S.ground.position.set(gx, gy + Math.sin(R.tilt) * span * 0.35, 0);
    S.ground.scale.set(span * 3, span * 3, 1);
    const sun = S.sunLight, a = S.sun.az, e = S.sun.el;
    const cx = gx, cy = gy + Math.sin(R.tilt) * span * 0.3;
    sun.target.position.set(cx, cy, 0);
    sun.position.set(cx + Math.cos(e) * Math.cos(a) * 3000, cy + Math.cos(e) * Math.sin(a) * 3000, Math.sin(e) * 3000);
    sun.target.updateMatrixWorld();
    const sc = sun.shadow.camera, hw = (S.W / 2) * R.dist * (1.25 + 1.6 * Math.sin(R.tilt)), hh = (S.H / 2) * R.dist * (1.3 + 2.4 * Math.sin(R.tilt));
    const ext = Math.max(hw, hh);
    if (sc.right !== ext) { sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 200; sc.far = 6500; sc.updateProjectionMatrix(); }
  };

  // ---------------------------------------------------------------- shadows that suit the colour of the table
  const sCol = new T.Color(), sTo = new T.Color(0x2b2216);
  let sOp = 0.2;
  S.shadowTo = (hex, op) => { sTo.set(hex); sOp = op; };
  // ---------------------------------------------------------------- render (adaptive resolution)
  let slow = 0, fast = 0, lastT = performance.now();
  S.render = () => {
    const now = performance.now(), ft = now - lastT; lastT = now;
    S.groundMat.color.lerp(sTo, 0.08); S.groundMat.opacity += (sOp - S.groundMat.opacity) * 0.08;
    S.applyCam();
    QF.emit('prerender');
    S.renderer.render(S.scene, S.cam);
    renderStudio();
    if (QF.q.has('dpr') || document.hidden) return;
    if (ft > 30) slow++; else slow = Math.max(0, slow - 1);
    if (ft < 18) fast++; else fast = 0;
    if (slow > 40 && S.dpr > 1) { S.dpr = Math.max(1, S.dpr - 0.25); slow = 0; S.renderer.setPixelRatio(S.dpr); S.renderer.setSize(S.W, S.H, false); }
    if (fast > 240 && S.dpr < S.dprMax) { S.dpr = Math.min(S.dprMax, S.dpr + 0.25); fast = 0; S.renderer.setPixelRatio(S.dpr); S.renderer.setSize(S.W, S.H, false); }
  };

  // ---------------------------------------------------------------- studio: little folding tables seen at three-quarters
  // A view is a DOM rectangle (a pinned chapter, a case cover) with its own camera; the studio scene holds every
  // view's set and draws only the one in front, into that rectangle of the same canvas, after the page scene.
  const ST = (S.studio = { views: [] });
  function initStudio() {
    if (ST.scene) return;
    const sc = (ST.scene = new T.Scene());
    sc.environment = S.scene.environment; sc.environmentIntensity = 0.5;
    const hemi = new T.HemisphereLight(0xffffff, 0xd8d0c2, 0.72); hemi.position.set(0, 0, 1); sc.add(hemi);
    const sun = (ST.sun = new T.DirectionalLight(0xfff5e8, 3.1));
    sun.castShadow = true;
    const sm = QF.lite ? 1024 : 2048; sun.shadow.mapSize.set(sm, sm);
    sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.35; sun.shadow.radius = 4; sun.shadow.blurSamples = 12;
    sc.add(sun, sun.target);
    ST.groundMat = new T.ShadowMaterial({ color: 0x2b2216, opacity: 0.24, transparent: true, depthWrite: false });
    ST.ground = new T.Mesh(new T.PlaneGeometry(1, 1), ST.groundMat);
    ST.ground.scale.set(20000, 20000, 1); ST.ground.receiveShadow = true; ST.ground.renderOrder = -1; sc.add(ST.ground);
    ST.sunDir = new T.Vector3(-0.55, 0.62, 0.78).normalize(); // from behind-left: long soft shadows toward the viewer
  }
  S.view = (el) => {
    initStudio();
    const v = { el, cam: new T.PerspectiveCamera(30, 1, 10, 20000), set: new T.Group(), on: false, rect: null, stage: { cx: 0, cy: 0, w: 1, h: 1 }, focus: new T.Vector3(), extent: 600 };
    ST.scene.add(v.set); ST.views.push(v);
    return v;
  };
  function renderStudio() {
    if (!ST.scene) return;
    const r = S.renderer, list = ST.views.filter((v) => v.on && v.rect);
    if (!list.length) return;
    r.autoClear = false;
    for (const v of list) {
      const R = v.rect, x0 = Math.max(0, R.x), y0 = Math.max(0, R.y), x1 = Math.min(S.W, R.x + R.w), y1 = Math.min(S.H, R.y + R.h);
      if (x1 - x0 < 1 || y1 - y0 < 1) continue;
      ST.views.forEach((o) => { o.set.visible = o === v; });
      const sun = ST.sun, f = v.focus, ex = v.extent;
      sun.target.position.copy(f); sun.position.copy(f).addScaledVector(v.sunDir || ST.sunDir, v.sunDist || 3000);
      sun.target.updateMatrixWorld();
      const sc = sun.shadow.camera;
      const nr = v.sunNear || 1000, fr = v.sunFar || 5200;
      if (sc.right !== ex || sc.near !== nr || sc.far !== fr) { sc.left = -ex; sc.right = ex; sc.top = ex; sc.bottom = -ex; sc.near = nr; sc.far = fr; sc.updateProjectionMatrix(); }
      ST.ground.position.set(f.x, f.y, 0); ST.ground.visible = v.ground !== false;
      r.setViewport(R.x, S.H - R.y - R.h, R.w, R.h);
      r.setScissor(x0, S.H - y1, x1 - x0, y1 - y0);
      r.setScissorTest(true);
      r.clearDepth();
      r.render(ST.scene, v.cam);
    }
    r.setScissorTest(false);
    r.setViewport(0, 0, S.W, S.H);
    r.autoClear = true;
  }

  // ---------------------------------------------------------------- paper meshes
  S.paper = (model, o) => {
    o = o || {};
    const bump = o.bump !== false && model.bumpCanvas ? QF.print.tex(model.bumpCanvas(o.bumpPx || 1024, o.bumpOpt), {}) : null;
    if (bump) bump.colorSpace = T.NoColorSpace;
    const mat = PAPER.material(Object.assign({ bump, bumpScale: o.bumpScale != null ? o.bumpScale : 1.4 }, o));
    const m = new T.Mesh(model.geo, mat);
    m.castShadow = o.cast !== false; m.receiveShadow = o.receive !== false; m.frustumCulled = false;
    return m;
  };
  S.tex = (canvas) => QF.print.tex(canvas);
  S.imageTex = (img) => { const t = new T.Texture(img); t.colorSpace = T.SRGBColorSpace; t.anisotropy = QF.print.aniso; t.needsUpdate = true; return t; };
})();
