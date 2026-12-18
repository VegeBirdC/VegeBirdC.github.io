/* print.js — everything printed on the paper (canvas textures) */
(function () {
  'use strict';
  const QF = window.QF, T = window.THREE;
  if (!T) return;
  const P = (QF.print = {});
  const DATA = window.QF_DATA || { projects: [] };
  const ME = DATA.me || {};
  P.aniso = 8;
  const F = (P.F = { dis: "'KeKe', Geologica, 'Noto Sans SC', sans-serif", lat: "Geologica, 'Noto Sans SC', sans-serif", mono: "'Spline Sans Mono', 'Noto Sans SC', monospace" });
  const BLUE = '#1d3cf4', INK = '#141414', PAPER = '#f6f4ef';
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  P.canvas = canvas;
  P.tex = (c, o) => {
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace; t.anisotropy = P.aniso;
    if (o && o.repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; }
    return t;
  };
  function cover(g, img, x, y, w, h, fx, fy) {
    const ir = img.width / img.height, r = w / h;
    let sw, sh, sx, sy;
    if (ir > r) { sh = img.height; sw = sh * r; sx = (img.width - sw) * (fx == null ? 0.5 : fx); sy = 0; }
    else { sw = img.width; sh = sw / r; sx = 0; sy = (img.height - sh) * (fy == null ? 0.5 : fy); }
    g.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }
  P.cover = cover;
  function spaced(g, text, x, y, sp) { // letter-spaced text (canvas letterSpacing is not everywhere)
    if ('letterSpacing' in g) { g.letterSpacing = sp + 'px'; g.fillText(text, x, y); g.letterSpacing = '0px'; return; }
    let cx = x; const al = g.textAlign; g.textAlign = 'left';
    if (al === 'right') { let w = 0; for (const ch of text) w += g.measureText(ch).width + sp; cx = x - w + sp; }
    if (al === 'center') { let w = 0; for (const ch of text) w += g.measureText(ch).width + sp; cx = x - (w - sp) / 2; }
    for (const ch of text) { g.fillText(ch, cx, y); cx += g.measureText(ch).width + sp; }
    g.textAlign = al;
  }
  P.spaced = spaced;
  // registration ticks where the creases will be (printed fold guides, like a real dieline)
  function ticks(g, xs, W, H, col, len) {
    g.strokeStyle = col; g.lineWidth = Math.max(1, W / 1400);
    for (const x of xs) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, len); g.moveTo(x, H - len); g.lineTo(x, H); g.stroke(); }
  }

  // ---------------------------------------------------------------- photo print: image + paper border + caption band
  P.photo = (img, o) => {
    o = o || {};
    const W = o.w || 2048, H = Math.round(W / (o.aspect || 1.5)), c = canvas(W, H), g = c.getContext('2d');
    g.fillStyle = o.paper || PAPER; g.fillRect(0, 0, W, H);
    const m = Math.round(W * (o.margin != null ? o.margin : 0.026)), mb = o.caption ? Math.round(W * 0.05) : m;
    if (img) cover(g, img, m, m, W - 2 * m, H - m - mb, o.fx, o.fy);
    else { g.fillStyle = '#d9d5cc'; g.fillRect(m, m, W - 2 * m, H - m - mb); }
    if (o.caption) {
      g.fillStyle = 'rgba(20,20,20,.72)'; g.textBaseline = 'middle';
      g.font = `500 ${Math.round(W * 0.0118)}px ${F.mono}`;
      spaced(g, o.caption[0], m, H - mb / 2, W * 0.0016);
      g.textAlign = 'right'; spaced(g, o.caption[1], W - m, H - mb / 2, W * 0.0016); g.textAlign = 'left';
      if (o.caption[2]) { g.font = `700 ${Math.round(W * 0.016)}px ${F.dis}`; g.textAlign = 'center'; g.fillText(o.caption[2], W / 2, H - mb / 2); g.textAlign = 'left'; }
    }
    return c;
  };
  // the side you see when a project sheet is folded: its accent colour, number and name
  P.back = (p, o) => {
    o = o || {};
    const W = o.w || 1024, H = Math.round(W / (o.aspect || 1.5)), c = canvas(W, H), g = c.getContext('2d');
    g.fillStyle = o.bg || p.accent || BLUE; g.fillRect(0, 0, W, H);
    const fg = o.fg || p.fg || '#fff';
    // fine diagonal paper pattern
    g.globalAlpha = 0.07; g.strokeStyle = fg; g.lineWidth = 1;
    for (let x = -H; x < W; x += 14) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + H, H); g.stroke(); }
    g.globalAlpha = 1; g.fillStyle = fg; g.textBaseline = 'alphabetic';
    g.font = `200 ${Math.round(H * 0.62)}px ${F.lat}`; g.globalAlpha = 0.22; g.fillText(p.no || '00', W * 0.04, H * 0.92); g.globalAlpha = 1;
    g.font = `700 ${Math.round(H * 0.11)}px ${F.dis}`; g.textAlign = 'right'; g.fillText(p.plain || '', W * 0.95, H * 0.2);
    g.font = `500 ${Math.round(H * 0.04)}px ${F.mono}`; spaced(g, (p.verbEn || '').toUpperCase(), W * 0.95, H * 0.29, 3);
    g.textAlign = 'left'; spaced(g, ME.en + ' · FOLD & FLY', W * 0.05, H * 0.1, 3);
    return c;
  };

  // ---------------------------------------------------------------- hero: the blue sheet with her name (three panels)
  P.name = () => {
    const W = 2400, H = 1600, c = canvas(W, H), g = c.getContext('2d');
    g.fillStyle = BLUE; g.fillRect(0, 0, W, H);
    // faint paper fibres
    g.globalAlpha = 0.05; g.fillStyle = '#fff';
    for (let i = 0; i < 2600; i++) g.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 2, 1);
    g.globalAlpha = 1;
    g.fillStyle = '#fff'; g.textBaseline = 'alphabetic'; g.textAlign = 'center';
    g.font = `700 ${Math.round(H * 0.42)}px ${F.dis}`;
    ME.chars.forEach((ch, i) => g.fillText(ch, W / 6 + (i * W) / 3, H * 0.66));
    g.textAlign = 'left'; g.font = `500 ${Math.round(H * 0.026)}px ${F.mono}`;
    spaced(g, ME.en + ' — ' + ME.roleEn, W * 0.035, H * 0.94, 6);
    g.textAlign = 'right'; spaced(g, 'PORTFOLIO ' + ME.years, W * 0.965, H * 0.94, 6);
    g.textAlign = 'left'; spaced(g, '001 / FOLD & FLY', W * 0.035, H * 0.075, 6);
    g.textAlign = 'right'; g.font = `300 ${Math.round(H * 0.04)}px ${F.dis}`; g.fillText(ME.slogan, W * 0.965, H * 0.08);
    g.textAlign = 'left';
    ticks(g, [W / 3, (2 * W) / 3], W, H, 'rgba(255,255,255,.55)', H * 0.035);
    return c;
  };
  P.nameBack = () => {
    const W = 1200, H = 800, c = canvas(W, H), g = c.getContext('2d');
    g.fillStyle = '#f3f1ec'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(29,60,244,.13)'; g.lineWidth = 1;
    for (let x = 0; x <= W; x += 40) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); g.stroke(); }
    for (let y = 0; y <= H; y += 40) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); g.stroke(); }
    g.fillStyle = BLUE; g.font = `500 ${Math.round(H * 0.03)}px ${F.mono}`; g.textAlign = 'center';
    spaced(g, 'PAR AVION · 航空 · 投递中', W / 2, H * 0.52, 5);
    g.textAlign = 'left';
    return c;
  };

  // ---------------------------------------------------------------- about: the Miura map poster
  P.miura = (aspect) => {
    const W = 2048, H = Math.round(W / (aspect || 1.3)), c = canvas(W, H), g = c.getContext('2d');
    g.fillStyle = '#f7f5f0'; g.fillRect(0, 0, W, H);
    const m = W * 0.05, col = (W - 2 * m) / 3;
    g.fillStyle = INK; g.textBaseline = 'alphabetic';
    g.font = `500 ${Math.round(W * 0.014)}px ${F.mono}`;
    spaced(g, 'ABOUT · 关于我', m, m + W * 0.01, 4);
    g.textAlign = 'right'; spaced(g, ME.en + ' / ' + ME.years, W - m, m + W * 0.01, 4); g.textAlign = 'left';
    g.fillRect(m, m + W * 0.024, W - 2 * m, 3);
    const facts = ME.facts;
    facts.forEach((f, i) => {
      const x = m + i * col, y = H * 0.56;
      g.font = `200 100px ${F.lat}`;
      const fs = Math.min(H * 0.34, (col * 0.72) / (g.measureText(f[0]).width / 100));
      g.font = `200 ${Math.round(fs)}px ${F.lat}`; g.fillStyle = i === 1 ? BLUE : INK; g.fillText(f[0], x - W * 0.008, y);
      const w = g.measureText(f[0]).width;
      g.font = `700 ${Math.round(H * 0.06)}px ${F.dis}`; g.fillText(f[1], x + w + W * 0.006, y - fs * 0.62);
      g.fillStyle = INK; g.font = `500 ${Math.round(W * 0.016)}px ${F.lat}`; g.fillText(f[2], x, y + H * 0.07);
      if (i) { g.fillStyle = 'rgba(20,20,20,.16)'; g.fillRect(x - W * 0.02, H * 0.2, 2, H * 0.48); }
    });
    g.fillStyle = INK; g.fillRect(m, H * 0.75, W - 2 * m, 2);
    const tools = ME.tools;
    g.font = `500 ${Math.round(W * 0.017)}px ${F.lat}`;
    let x = m, y = H * 0.83;
    tools.forEach((t) => {
      const w = g.measureText(t).width + W * 0.026;
      if (x + w > W - m) { x = m; y += H * 0.075; }
      g.strokeStyle = INK; g.lineWidth = 2; const h = H * 0.055;
      g.beginPath(); g.roundRect ? g.roundRect(x, y - h * 0.7, w, h, h / 2) : g.rect(x, y - h * 0.7, w, h); g.stroke();
      g.fillText(t, x + W * 0.013, y - h * 0.7 + h * 0.68);
      x += w + W * 0.01;
    });
    return c;
  };

  // ---------------------------------------------------------------- ability strips
  P.strip = (text, o) => {
    o = o || {};
    const W = o.w || 2400, H = o.h || 160, c = canvas(W, H), g = c.getContext('2d');
    g.fillStyle = o.bg || '#f7f5f0'; g.fillRect(0, 0, W, H);
    g.fillStyle = o.fg || INK; g.textBaseline = 'middle';
    g.font = `${o.weight || 500} ${Math.round(H * 0.4)}px ${o.font || F.lat}`;
    let x = H * 0.4; const gap = H * 0.6;
    while (x < W) { g.fillText(text, x, H * 0.54); x += g.measureText(text).width + gap; g.fillText('✳', x - gap * 0.72, H * 0.54); }
    g.fillStyle = o.fg || INK; g.globalAlpha = 0.5; g.fillRect(0, H * 0.08, W, 2); g.fillRect(0, H * 0.92 - 2, W, 2); g.globalAlpha = 1;
    return c;
  };

  // ---------------------------------------------------------------- vision tents
  P.tent = (word, en, i) => { // seen from above: the near slope carries the word, the far slope its English and number
    const W = 1400, H = 1000, c = canvas(W, H), g = c.getContext('2d');
    const bg = ['#f7f5f0', BLUE, INK][i % 3], fg = i % 3 ? '#fff' : INK;
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.font = `700 ${Math.round(H * 0.22)}px ${F.dis}`; g.fillText(word, W / 2, H * 0.84);
    g.font = `500 ${Math.round(H * 0.045)}px ${F.mono}`; spaced(g, en, W / 2, H * 0.3, 8);
    g.font = `200 ${Math.round(H * 0.16)}px ${F.lat}`; g.globalAlpha = 0.5; g.fillText(`0${i + 1}`, W / 2, H * 0.2); g.globalAlpha = 1;
    g.strokeStyle = fg; g.globalAlpha = 0.35; g.setLineDash([10, 12]); g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    return c;
  };

  // ---------------------------------------------------------------- contact: letter + envelope
  P.letter = () => {
    const W = 1500, H = 1000, c = canvas(W, H), g = c.getContext('2d');
    g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(29,60,244,.12)'; g.lineWidth = 2;
    for (let y = H * 0.3; y < H * 0.86; y += H * 0.075) { g.beginPath(); g.moveTo(W * 0.07, y); g.lineTo(W * 0.93, y); g.stroke(); }
    g.fillStyle = BLUE; g.font = `500 ${Math.round(H * 0.026)}px ${F.mono}`;
    spaced(g, 'TO: 你 · FROM: ' + ME.zh, W * 0.07, H * 0.1, 4);
    g.textAlign = 'right'; spaced(g, 'PAR AVION', W * 0.93, H * 0.1, 4); g.textAlign = 'left';
    g.fillStyle = INK; g.font = `300 ${Math.round(H * 0.075)}px ${F.dis}`;
    g.fillText('感兴趣请联系我，', W * 0.07, H * 0.27);
    g.fillText('一起做点好东西。', W * 0.07, H * 0.37);
    g.font = `400 ${Math.round(H * 0.036)}px ${F.lat}`;
    g.fillText('Email  ' + (DATA.email || ''), W * 0.07, H * 0.55);
    g.fillText('WeChat  ' + (DATA.wechat || ''), W * 0.07, H * 0.63);
    g.font = `300 ${Math.round(H * 0.05)}px ${F.dis}`; g.textAlign = 'right'; g.fillText('—— ' + ME.zh, W * 0.93, H * 0.84); g.textAlign = 'left';
    return c;
  };
  P.envOut = () => { // airmail paper: blue, red/white chevron border
    const W = 1024, H = 1024, c = canvas(W, H), g = c.getContext('2d');
    g.fillStyle = BLUE; g.fillRect(0, 0, W, H);
    g.save(); g.translate(W / 2, H / 2); g.rotate(Math.PI / 4);
    const s = W * 0.7071, b = W * 0.04;
    for (let k = -s; k < s; k += b * 2) {
      for (const [x0, y0, horiz] of [[-s, -s, 1], [-s, s - b, 1], [-s, -s, 0], [s - b, -s, 0]]) {
        g.fillStyle = (Math.round(k / b / 2) % 2 === 0) ? '#e8423b' : '#fff';
        if (horiz) g.fillRect(k, y0, b, b); else g.fillRect(x0, k, b, b);
      }
    }
    g.restore();
    g.fillStyle = 'rgba(255,255,255,.85)'; g.font = `500 ${Math.round(W * 0.024)}px ${F.mono}`; g.textAlign = 'center';
    spaced(g, ME.en + ' · 投递中', W / 2, H * 0.5, 5);
    return c;
  };
  P.envIn = () => { // security tint inside the envelope
    const W = 512, H = 512, c = canvas(W, H), g = c.getContext('2d');
    g.fillStyle = '#e9edff'; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(29,60,244,.16)'; g.font = `700 22px ${F.dis}`;
    for (let y = 0; y < H + 30; y += 26) for (let x = (y / 26) % 2 ? -20 : 0; x < W; x += 74) g.fillText(ME.zh, x, y);
    return c;
  };

  // ---------------------------------------------------------------- toys: cards and flip-book frames
  const TOYBG = ['#f7f5f0', '#dfe5ff', '#ffe3ea', '#e2f7ee', '#fff1c9', '#e9e4ff'];
  P.toyCard = (img, i, o) => {
    o = o || {};
    const W = o.w || 512, H = o.h || 640, c = canvas(W, H), g = c.getContext('2d');
    g.fillStyle = o.bg || TOYBG[i % TOYBG.length]; g.fillRect(0, 0, W, H);
    if (img) { const s = Math.min(W, H) * 0.74; g.drawImage(img, (W - s) / 2, (H - s) / 2 - H * 0.04, s, s); }
    g.fillStyle = 'rgba(20,20,20,.55)'; g.font = `500 ${Math.round(W * 0.04)}px ${F.mono}`;
    spaced(g, (o.label || '').toUpperCase(), W * 0.07, H * 0.93, 3);
    g.textAlign = 'right'; spaced(g, String(i + 1).padStart(2, '0'), W * 0.93, H * 0.93, 3); g.textAlign = 'left';
    return c;
  };
  P.atlas = (imgs, labels, cols, rows, cw, ch) => {
    const c = canvas(cols * cw, rows * ch), g = c.getContext('2d');
    imgs.forEach((im, i) => {
      const x = (i % cols) * cw, y = Math.floor(i / cols) * ch;
      const card = P.toyCard(im, i, { w: cw, h: ch, label: labels[i], bg: TOYBG[(i * 5) % TOYBG.length] });
      g.drawImage(card, x, y);
    });
    return c;
  };

  // ---------------------------------------------------------------- paper-plane sheets
  // On the table the sheet lies with its nose to the right, so both faces are laid out in a landscape frame
  // (width = the sheet's length) and turned onto the portrait canvas: frame top → canvas left, frame right → canvas top.
  function landscape(g, W, H) { g.translate(0, H); g.rotate(-Math.PI / 2); return [H, W]; }
  // the print side: the project, full bleed with a hairline of paper round it
  P.sheetFront = (img, w, h, o) => {
    o = o || {};
    const W = o.px || 1536, H = Math.round(W * h / w), c = canvas(W, H), g = c.getContext('2d');
    g.fillStyle = PAPER; g.fillRect(0, 0, W, H);
    g.save();
    const [LW, LH] = landscape(g, W, H), m = Math.round(LH * 0.016);
    if (img) cover(g, img, m, m, LW - 2 * m, LH - 2 * m, o.fx, o.fy);
    else { g.fillStyle = '#d9d5cc'; g.fillRect(m, m, LW - 2 * m, LH - 2 * m); }
    g.restore();
    return c;
  };
  // the folding side, as seen from that side: pale paper with a dot grid, the plane's name and number
  P.sheetBack = (p, plane, w, h, o) => {
    o = o || {};
    const W = o.px || 1240, H = Math.round(W * h / w), c = canvas(W, H), g = c.getContext('2d');
    const ink = p.accentInk || BLUE;
    g.fillStyle = '#f6f4ef'; g.fillRect(0, 0, W, H);
    g.save();
    const [LW, LH] = landscape(g, W, H);
    g.fillStyle = 'rgba(20,20,20,.08)';
    const st = LH / 24;
    for (let x = st / 2; x < LW; x += st) for (let y = st / 2; y < LH; y += st) g.fillRect(x - 1.2, y - 1.2, 2.4, 2.4);
    const m = LH * 0.06, u = LH / 100;
    g.fillStyle = ink; g.textBaseline = 'alphabetic';
    g.font = `500 ${Math.round(u * 2.3)}px ${F.mono}`;
    spaced(g, ME.en + ' · FOLD & FLY', m, m + u * 2, 4);
    g.textAlign = 'right'; spaced(g, 'No.' + p.no + ' / 07', LW - m, m + u * 2, 4); g.textAlign = 'left';
    const y0 = LH - m - u * 16;
    g.font = `700 ${Math.round(u * 10)}px ${F.dis}`; g.fillText(plane.zh, m, y0);
    g.font = `500 ${Math.round(u * 2.6)}px ${F.mono}`; spaced(g, plane.en.toUpperCase(), m, y0 + u * 6.5, 4);
    g.font = `800 ${Math.round(u * 4)}px ${F.lat}`; g.fillText(p.plain || '', m, y0 + u * 14);
    g.textAlign = 'right'; g.font = `500 ${Math.round(u * 2.3)}px ${F.mono}`;
    spaced(g, plane.steps + ' STEPS · ' + plane.folds + ' FOLDS', LW - m, LH - m + u * 1.5, 4); g.textAlign = 'left';
    g.restore();
    return c;
  };
})();
