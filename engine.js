/* Storage, drawing, templates. The same draw() paints the editor, the previews and the exported slides. */
const APP = 'Swipely';
const SW = 1080; // slide width in export pixels
const FORMATS = {
  '4:5': { h: 1350, name: 'Portrait' }, '3:4': { h: 1440, name: 'Tall' },
  '9:16': { h: 1920, name: 'Story' }, '1:1': { h: 1080, name: 'Square' },
};
const MAX_SLIDES = 20;
const lum = c => { const n = parseInt(c.slice(1), 16); return ((n >> 16) * .3 + (n >> 8 & 255) * .59 + (n & 255) * .11) / 255; };
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rng = seed => { let s = 0; for (const c of String(seed)) s = (s * 31 + c.charCodeAt(0)) | 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/* ---------- storage: IndexedDB, or memory when the browser refuses it ---------- */
const store = {
  db: null, mem: { projects: new Map(), images: new Map() }, broken: false,
  async open() {
    try {
      this.db = await new Promise((ok, no) => {
        const r = indexedDB.open('swipely', 1);
        r.onupgradeneeded = () => { r.result.createObjectStore('projects', { keyPath: 'id' }); r.result.createObjectStore('images', { keyPath: 'id' }); };
        r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked'));
        setTimeout(() => no(new Error('timeout')), 4000);
      });
      navigator.storage?.persist?.().catch(() => {});
    } catch { this.broken = true; }
  },
  run(name, mode, fn) {
    return new Promise((ok, no) => {
      const t = this.db.transaction(name, mode), r = fn(t.objectStore(name));
      t.oncomplete = () => ok(r.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error);
    });
  },
  async put(name, v) { if (!this.db) { this.mem[name].set(v.id, v); return; } await this.run(name, 'readwrite', s => s.put(v)); },
  async get(name, id) { return this.db ? this.run(name, 'readonly', s => s.get(id)) : this.mem[name].get(id); },
  async all(name) { return this.db ? this.run(name, 'readonly', s => s.getAll()) : [...this.mem[name].values()]; },
  async keys(name) { return this.db ? this.run(name, 'readonly', s => s.getAllKeys()) : [...this.mem[name].keys()]; },
  async del(name, id) { if (!this.db) { this.mem[name].delete(id); return; } await this.run(name, 'readwrite', s => s.delete(id)); },
};

/* ---------- images ---------- */
const loadBlob = async blob => {
  const url = URL.createObjectURL(blob), im = new Image();
  try { im.src = url; await im.decode(); return im; }
  finally { setTimeout(() => URL.revokeObjectURL(url), 2000); }
};
const toBlob = (c, type, q) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('encode')), type, q));
const fit = (im, max) => {
  const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, k = Math.min(1, max / Math.max(iw, ih));
  const c = mkCanvas(Math.max(1, Math.round(iw * k)), Math.max(1, Math.round(ih * k)));
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height); return c;
};
const hasAlpha = c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 64) if (d[i] < 250) return true; return false; };
async function importPhoto(file) {
  const im = await loadBlob(file), full = fit(im, 2160), small = fit(full, 900);
  const alpha = /png|webp|gif/.test(file.type) && hasAlpha(small), type = alpha ? 'image/png' : 'image/jpeg';
  const rec = { id: uid(), w: full.width, h: full.height, full: await toBlob(full, type, .93), small: await toBlob(small, type, .86) };
  full.width = 0;
  await store.put('images', rec);
  previews.set(rec.id, small);
  return { id: rec.id, w: rec.w, h: rec.h };
}
const previews = new Map(), loading = new Map(), adjusted = new Map();
let onImage = () => {};
function preview(id) {
  if (previews.has(id)) return previews.get(id);
  if (id.startsWith('sample')) { const c = sample(+id.slice(6)); previews.set(id, c); return c; }
  if (!loading.has(id)) loading.set(id, (async () => {
    try { const r = await store.get('images', id); if (r) previews.set(id, fit(await loadBlob(r.small), 900)); } catch {}
    onImage();
  })());
  return null;
}
const ready = ids => Promise.all([...new Set(ids)].map(id => { preview(id); return loading.get(id); }));

/* ---------- photo adjustments, done per pixel because Safari lacks canvas filters ---------- */
const ADJ = { bright: 0, contrast: 0, sat: 0, warm: 0, fade: 0, vig: 0, grain: 0 };
const pixelAdj = a => { const { vig, grain, ...rest } = a || {}; return rest; };
const FILTERS = {
  None: {}, Dusk: { warm: 28, contrast: 8, fade: 12, sat: -8 }, Harbour: { warm: -24, contrast: 10, sat: -12 },
  Sunday: { bright: 10, warm: 16, fade: 22, contrast: -8 }, Mono: { sat: -100, contrast: 14 }, Newsprint: { sat: -100, contrast: 42, bright: 6 },
  Matte: { fade: 38, sat: -18, contrast: -6 }, Vivid: { sat: 34, contrast: 14 }, Kiosk: { warm: 36, sat: 18, vig: 40, contrast: 10 }, Overcast: { warm: -12, sat: -38, fade: 16 },
  Disposable: { warm: 18, contrast: 18, sat: 14, grain: 45, vig: 34 }, 'Super 8': { warm: 30, fade: 26, sat: -14, grain: 60, vig: 45 }, 'Silver print': { sat: -100, contrast: 24, grain: 40, vig: 22 },
  Minty: { warm: -30, bright: 8, sat: 10, fade: 10 }, Peach: { warm: 24, bright: 12, sat: 6, fade: 14, contrast: -6 }, 'Late show': { bright: -14, contrast: 26, sat: -10, warm: -16, vig: 50 },
};
const isAdj = a => a && Object.values(a).some(v => v);
function applyAdj(src, a) {
  const c = mkCanvas(src.naturalWidth || src.width, src.naturalHeight || src.height), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(src, 0, 0);
  const id = g.getImageData(0, 0, c.width, c.height), d = id.data;
  const lut = ch => { const t = new Uint8ClampedArray(256), k = 1 + (a.contrast || 0) / 100, w = (a.warm || 0) * .45 * ch, f = (a.fade || 0) / 100;
    for (let i = 0; i < 256; i++) { let v = (i - 128) * k + 128 + (a.bright || 0) * 1.1 + w; v = v * (1 - f * .3) + 62 * f; t[i] = v; } return t; };
  const R = lut(1), G = lut(.12), B = lut(-1), s = 1 + (a.sat || 0) / 100;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i], gg = d[i + 1], b = d[i + 2];
    if (s !== 1) { const l = r * .3 + gg * .59 + b * .11; r = clamp(l + (r - l) * s, 0, 255); gg = clamp(l + (gg - l) * s, 0, 255); b = clamp(l + (b - l) * s, 0, 255); }
    d[i] = R[r | 0]; d[i + 1] = G[gg | 0]; d[i + 2] = B[b | 0];
  }
  g.putImageData(id, 0, 0);
  return c;
}
function editorImage(el) {
  const im = preview(el.img); if (!im || !isAdj(el.adj)) return im;
  const rest = pixelAdj(el.adj); if (!isAdj(rest)) return im;
  const key = el.img + JSON.stringify(rest);
  if (!adjusted.has(key)) { if (adjusted.size > 40) adjusted.delete(adjusted.keys().next().value); adjusted.set(key, applyAdj(im, rest)); }
  return adjusted.get(key);
}

let noiseTile = null;
function noise() { if (!noiseTile) { noiseTile = mkCanvas(256, 256); const g = noiseTile.getContext('2d'), d = g.createImageData(256, 256), r = rng('grain'); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = r() > .5 ? 255 : 0; d.data[i + 3] = r() * 120; } g.putImageData(d, 0, 0); } return noiseTile; }
const blurred = new Map();
function blurOf(id) { // tiny copy of a photo, stretched over the background
  if (!blurred.has(id)) { const im = preview(id); if (!im) return null; let c = im; for (const w of [80, 24, 10, 40, 160]) c = (() => { const q = mkCanvas(w, w), g = q.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, w); return q; })(); blurred.set(id, c); } return blurred.get(id);
}
/* ---------- fonts ---------- */
const FONTS = [
  ['Instrument Sans', 600], ['Instrument Serif', 400], ['DM Serif Display', 400], ['Syne', 800], ['Bebas Neue', 400], ['Archivo Black', 400],
  ['Space Mono', 400], ['Special Elite', 400], ['Caveat', 600], ['Reenie Beanie', 400], ['Permanent Marker', 400], ['Pinyon Script', 400], ['Yeseva One', 400], ['Jost', 400],
];
const fontCss = (f, size) => `${(FONTS.find(x => x[0] === f) || FONTS[0])[1]} ${size}px "${f}", sans-serif`;
const loadFonts = () => Promise.race([Promise.allSettled(FONTS.map(([f]) => document.fonts.load(fontCss(f, 40), 'Aa2026'))), new Promise(r => setTimeout(r, 6000))]);

/* ---------- text layout ---------- */
const mctx = mkCanvas(1, 1).getContext('2d');
const lineW = (g, s, ls) => g.measureText(s).width + ls * Math.max(0, [...s].length - 1);
function layoutText(el) {
  mctx.font = fontCss(el.font, el.size);
  const ls = (el.ls || 0) * el.size, out = [];
  for (const para of String(el.t).split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const next = line ? line + ' ' + word : word;
      if (line && lineW(mctx, next, ls) > el.w) { out.push(line); line = word; } else line = next;
    }
    out.push(line);
  }
  el.h = Math.round(out.length * el.size * (el.lh || 1.1));
  return out;
}

/* ---------- shapes and stickers, in a 100 x 100 box ---------- */
const SHAPES = {
  rect: { n: 'Block', p: 'M0 0H100V100H0Z' },
  circle: { n: 'Circle', p: 'M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0Z' },
  ring: { n: 'Ring', p: 'M50 4A46 46 0 1 1 50 96A46 46 0 1 1 50 4Z', s: 5 },
  line: { n: 'Line', p: 'M0 50H100', s: 4 },
  star: { n: 'Star', p: 'M50 2L62 36L98 38L69 60L79 95L50 75L21 95L31 60L2 38L38 36Z' },
  sparkle: { n: 'Sparkle', p: 'M50 0C53 36 64 47 100 50C64 53 53 64 50 100C47 64 36 53 0 50C36 47 47 36 50 0Z' },
  heart: { n: 'Heart', p: 'M50 92C14 62 2 46 4 28C6 8 34 2 50 26C66 2 94 8 96 28C98 46 86 62 50 92Z' },
  tape: { n: 'Tape', p: 'M0 4L3 14L0 24L3 34L0 44L3 54L0 64L3 74L0 84L3 96H97L100 86L97 76L100 66L97 56L100 46L97 36L100 26L97 16L100 4Z', a: .72, r: [230, 82] },
  flower: { n: 'Flower', p: 'M50 50C30 40 32 4 50 4C68 4 70 40 50 50C60 30 96 32 96 50C96 68 60 70 50 50C70 60 68 96 50 96C32 96 30 60 50 50C40 70 4 68 4 50C4 32 40 30 50 50Z' },
  sun: { n: 'Sun', p: 'M50 28A22 22 0 1 1 50 72A22 22 0 1 1 50 28ZM50 2V18M50 82V98M2 50H18M82 50H98M16 16L27 27M73 73L84 84M84 16L73 27M27 73L16 84', s: 4 },
  arrow: { n: 'Arrow', p: 'M4 70C24 20 62 14 92 42M92 42L70 40M92 42L88 20', s: 5 },
  loop: { n: 'Loop', p: 'M2 66C22 30 44 24 50 44C56 66 30 74 32 52C35 24 74 22 98 50', s: 4 },
  under: { n: 'Underline', p: 'M2 46C30 34 66 32 98 38C66 42 36 50 16 62C44 56 66 55 84 58', s: 4, r: [320, 110] },
  circled: { n: 'Circled', p: 'M62 10C28 2 2 26 4 54C6 86 44 98 72 86C100 74 104 34 80 18C62 6 36 10 22 22', s: 3 },
  tick: { n: 'Cross', p: 'M14 14L86 86M86 14L14 86', s: 7 },
  burst: { n: 'Burst', p: 'M50 0L59 22L78 8L77 32L100 32L83 50L100 68L77 68L78 92L59 78L50 100L41 78L22 92L23 68L0 68L17 50L0 32L23 32L22 8L41 22Z' },
};
for (const s of Object.values(SHAPES)) s.path = new Path2D(s.p);

/* ---------- drawing ---------- */
function rr(g, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); g.beginPath(); if (r <= 0) { g.rect(x, y, w, h); return; } g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function maskPath(g, el) {
  const { w, h } = el, x = -w / 2, y = -h / 2;
  if (el.mask === 'oval') { g.beginPath(); g.ellipse(0, 0, w / 2, h / 2, 0, 0, 7); }
  else if (el.mask === 'arch') { const r = Math.min(w / 2, h); g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + r); g.ellipse(0, y + r, w / 2, r, 0, Math.PI, 0); g.lineTo(x + w, y + h); g.closePath(); }
  else rr(g, x, y, w, h, el.rad || 0);
}
const paperShadow = (g, k) => { g.shadowColor = 'rgba(0,0,0,.28)'; g.shadowBlur = 26 * k; g.shadowOffsetY = 9 * k; };
const noShadow = g => { g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetY = 0; };
function drawLook(g, el, k) {
  const { w, h } = el, m = Math.min(w, h), x = -w / 2, y = -h / 2;
  if (el.look === 'instant') { const p = m * .065; paperShadow(g, k); g.fillStyle = '#fbfaf6'; rr(g, x - p, y - p, w + 2 * p, h + p + m * .24, 4); g.fill(); noShadow(g); }
  if (el.look === 'print') { const p = m * .045; paperShadow(g, k); g.fillStyle = '#fff'; g.fillRect(x - p, y - p, w + 2 * p, h + 2 * p); noShadow(g); }
  if (el.look === 'torn') {
    const p = m * .06, rnd = rng(el.id), pts = [], n = 22, j = () => (rnd() - .5) * p * .8;
    for (let i = 0; i < n; i++) pts.push([x - p + (w + 2 * p) * i / n, y - p + j()]);
    for (let i = 0; i < n; i++) pts.push([x + w + p + j(), y - p + (h + 2 * p) * i / n]);
    for (let i = 0; i < n; i++) pts.push([x + w + p - (w + 2 * p) * i / n, y + h + p + j()]);
    for (let i = 0; i < n; i++) pts.push([x - p + j(), y + h + p - (h + 2 * p) * i / n]);
    paperShadow(g, k); g.fillStyle = '#f7f3ea'; g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(...q) : g.moveTo(...q)); g.closePath(); g.fill(); noShadow(g);
  }
  if (el.look === 'stamp') {
    const p = m * .07, r = p * .34, W = w + 2 * p, H = h + 2 * p, nx = Math.round(W / (r * 3)), ny = Math.round(H / (r * 3)), sx = W / nx, sy = H / ny;
    g.beginPath(); g.moveTo(x - p, y - p);
    for (let i = 0; i < nx; i++) { const c = x - p + sx * (i + .5); g.lineTo(c - r, y - p); g.arc(c, y - p, r, Math.PI, 0, true); }
    g.lineTo(x + w + p, y - p); for (let i = 0; i < ny; i++) { const c = y - p + sy * (i + .5); g.lineTo(x + w + p, c - r); g.arc(x + w + p, c, r, -Math.PI / 2, Math.PI / 2, true); }
    g.lineTo(x + w + p, y + h + p); for (let i = nx - 1; i >= 0; i--) { const c = x - p + sx * (i + .5); g.lineTo(c + r, y + h + p); g.arc(c, y + h + p, r, 0, Math.PI, true); }
    g.lineTo(x - p, y + h + p); for (let i = ny - 1; i >= 0; i--) { const c = y - p + sy * (i + .5); g.lineTo(x - p, c + r); g.arc(x - p, c, r, Math.PI / 2, -Math.PI / 2, true); }
    g.closePath(); paperShadow(g, k); g.fillStyle = '#fcfaf4'; g.fill(); noShadow(g);
  }
  if (el.look === 'film') {
    const p = h * .13; g.fillStyle = '#0d0b0a'; g.fillRect(x - p * .25, y - p, w + p * .5, h + 2 * p); g.fillStyle = '#efe9dc';
    const n = Math.max(3, Math.round(w / (p * .85))); for (let i = 0; i < n; i++) for (const yy of [y - p * .72, y + h + p * .28]) { rr(g, x + w * (i + .5) / n - p * .2, yy, p * .4, p * .44, p * .09); g.fill(); }
  }
}
const halves = new WeakMap(); // smaller copies, so scrolling stays quick when photos are drawn small
function drawFrame(g, el, o) {
  const { w, h } = el, k = o.k;
  drawLook(g, el, k);
  if (el.sh && (!el.look || el.look === 'none')) { g.shadowColor = `rgba(0,0,0,${.45 * el.sh / 100})`; g.shadowBlur = 60 * k * el.sh / 100; g.shadowOffsetY = 20 * k * el.sh / 100; g.fillStyle = '#888'; if (el.img) { maskPath(g, el); g.fill(); } noShadow(g); }
  g.save(); maskPath(g, el); g.clip();
  const im = el.img && o.image(el);
  if (im) {
    const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, c = el.crop || {}, s = Math.max(w / iw, h / ih) * (c.s || 1);
    const dw = iw * s, dh = ih * s;
    let pic = im; if (!o.final && Math.max(dw, dh) * k < 420 && Math.max(iw, ih) > 460) { if (!halves.has(im)) halves.set(im, fit(im, 420)); pic = halves.get(im); }
    g.imageSmoothingQuality = o.final ? 'high' : 'medium';
    g.drawImage(pic, -dw / 2 + (c.x || 0) * (dw - w) / 2, -dh / 2 + (c.y || 0) * (dh - h) / 2, dw, dh);
    if (el.adj?.vig) { const gr = g.createRadialGradient(0, 0, Math.min(w, h) * .3, 0, 0, Math.hypot(w, h) / 2); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(0,0,0,${el.adj.vig / 130})`); g.fillStyle = gr; g.fillRect(-w / 2, -h / 2, w, h); }
    if (el.adj?.grain) { g.save(); g.globalAlpha *= el.adj.grain / 240; g.fillStyle = g.createPattern(noise(), 'repeat'); g.scale(1.6, 1.6); g.fillRect(-w / 3.2, -h / 3.2, w / 1.6, h / 1.6); g.restore(); }
  } else if (!o.final) {
    g.fillStyle = '#c4c3c8'; g.fillRect(-w / 2, -h / 2, w, h);
    if (!el.img) {
      const r = Math.min(w, h, 420) * .17; g.fillStyle = '#3a3a3e'; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = r * .16; g.lineCap = 'round'; g.beginPath(); g.moveTo(-r * .42, 0); g.lineTo(r * .42, 0); g.moveTo(0, -r * .42); g.lineTo(0, r * .42); g.stroke();
    }
  }
  g.restore();
  if (el.bw) { maskPath(g, el); g.lineWidth = el.bw; g.strokeStyle = el.bc || '#fff'; g.stroke(); }
  if (el.tape) { g.save(); g.translate(0, -h / 2 - (el.look && el.look !== 'none' ? Math.min(w, h) * .06 : 0)); g.rotate(-.05); const tw = Math.min(w * .42, 230); g.globalAlpha *= .8; g.fillStyle = el.tc || '#e6d6a8'; g.scale(tw / 100, tw * .3 / 100); g.translate(-50, -50); g.fill(SHAPES.tape.path); g.restore(); }
}
const TEXT_FX = { '': 'Plain', shadow: 'Shadow', outline: 'Outline', hollow: 'Hollow', block: 'Block' };
function drawText(g, el, k = 1) {
  const lines = layoutText(el), lh = el.size * (el.lh || 1.1), ls = (el.ls || 0) * el.size;
  g.font = fontCss(el.font, el.size); g.textBaseline = 'middle'; g.textAlign = 'left';
  lines.forEach((s, i) => {
    const lw = lineW(g, s, ls), y = -el.h / 2 + lh * (i + .5);
    let x = el.align === 'left' ? -el.w / 2 : el.align === 'right' ? el.w / 2 - lw : -lw / 2;
    if (el.bg && s) { g.fillStyle = el.bg; rr(g, x - el.size * .28, y - lh / 2 - el.size * .06, lw + el.size * .56, lh + el.size * .12, el.size * .18); g.fill(); }
    const alt = lum(el.c) > .5 ? '#131313' : '#ffffff', run = (how, dx = 0) => { let q = x + dx; if (!ls) g[how](s, q, y + dx); else for (const ch of s) { g[how](ch, q, y + dx); q += g.measureText(ch).width + ls; } };
    g.lineJoin = 'round'; g.fillStyle = el.c;
    if (el.fx === 'hollow') { g.strokeStyle = el.c; g.lineWidth = Math.max(2, el.size * .025); run('strokeText'); return; }
    if (el.fx === 'outline') { g.strokeStyle = alt; g.lineWidth = el.size * .14; run('strokeText'); }
    if (el.fx === 'block') { g.fillStyle = alt; run('fillText', el.size * .055); g.fillStyle = el.c; }
    if (el.fx === 'shadow') { g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = el.size * .16 * k; g.shadowOffsetY = el.size * .05 * k; }
    run('fillText'); noShadow(g);
  });
}
function drawShape(g, el) {
  if (el.kind === 'strip') { // film with sprocket holes along both edges
    g.fillStyle = el.c; g.fillRect(-el.w / 2, -el.h / 2, el.w, el.h); g.fillStyle = '#efe9dc';
    for (let i = 0; i < Math.floor(el.w / 60); i++) for (const y of [-el.h / 2 + 11, el.h / 2 - 35]) { rr(g, -el.w / 2 + i * 60 + 18, y, 26, 24, 5); g.fill(); } return;
  }
  const s = SHAPES[el.kind]; if (!s) return;
  g.globalAlpha *= s.a || 1;
  if (s.s) {
    const m = new Path2D(); m.addPath(s.path, new DOMMatrix([el.w / 100, 0, 0, el.h / 100, -el.w / 2, -el.h / 2]));
    g.strokeStyle = el.c; g.lineWidth = el.sw || s.s * Math.min(el.w, el.kind === 'line' ? 200 : el.h) / 100; g.lineCap = g.lineJoin = 'round'; g.stroke(m);
  } else { g.scale(el.w / 100, el.h / 100); g.translate(-50, -50); g.fillStyle = el.c; g.fill(s.path); }
}
function drawBg(g, b, x, h, p, i) {
  g.fillStyle = b.c; g.fillRect(x, 0, SW, h);
  if (b.c2) { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, b.c); q.addColorStop(1, b.c2); g.fillStyle = q; g.fillRect(x, 0, SW, h); }
  if (b.p === 'blur') { // one photo runs behind every slide, or each slide uses its own
    const n = p.slides.length, whole = p.slides.every(s => s.p === 'blur'), f = p.els.find(e => e.img && !e.hide && (whole || slideOf(e, n) === i)), im = f && blurOf(f.img);
    if (im) { g.imageSmoothingQuality = 'high'; if (whole) { const w = im.width / n; g.drawImage(im, i * w, 0, w, im.height, x, 0, SW, h); } else g.drawImage(im, x, 0, SW, h); g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x, 0, SW, h); }
  }
  if (b.p === 'grid' || b.p === 'dots' || b.p === 'lines') {
    const n = 54; g.fillStyle = b.pc || 'rgba(60,70,90,.16)';
    if (b.p === 'dots') { g.beginPath(); for (let i = n / 2; i < SW; i += n) for (let j = n / 2; j < h; j += n) { g.moveTo(x + i + 3, j); g.arc(x + i, j, 3, 0, 7); } g.fill(); }
    else { for (let j = n; j < h; j += n) g.fillRect(x, j, SW, 2); if (b.p === 'grid') for (let i = 0; i < SW; i += n) g.fillRect(x + i, 0, 2, h); }
  }
  if (b.p === 'paper') { const r = rng('paper'); for (let i = 0; i < 260; i++) { g.fillStyle = r() > .5 ? 'rgba(255,255,255,.13)' : 'rgba(70,40,10,.1)'; g.fillRect(x + r() * (SW - 30), r() * h, 3 + r() * 24, 2); } }
}
/* k is export pixels to canvas pixels: shadows ignore the canvas transform, so they need it. */
function draw(g, p, o) {
  const H = FORMATS[p.format].h, x0 = o.x0 ?? 0, x1 = o.x1 ?? p.slides.length * SW;
  p.slides.forEach((b, i) => { if ((i + 1) * SW > x0 && i * SW < x1) drawBg(g, b, i * SW, H, p, i); });
  g.save(); g.beginPath(); g.rect(0, 0, p.slides.length * SW, H); g.clip();
  for (const el of p.els) {
    if (el.hide) continue;
    const R = Math.hypot(el.w, el.h) * .72 + 60, cx = el.x + el.w / 2, cy = el.y + el.h / 2;
    if (cx + R < x0 || cx - R > x1) continue;
    g.save(); g.translate(cx, cy); g.rotate((el.r || 0) * Math.PI / 180); g.globalAlpha = el.o ?? 1;
    if (el.type === 'frame') drawFrame(g, el, o); else if (el.type === 'text') drawText(g, el, o.k); else drawShape(g, el);
    g.restore();
  }
  g.restore();
}
function thumb(p, slide, width, n = 1) {
  const dpr = Math.min(2, devicePixelRatio || 1), k = width * dpr / SW, c = mkCanvas(Math.round(width * n * dpr), Math.round(FORMATS[p.format].h * k)), g = c.getContext('2d');
  g.scale(k, k); g.translate(-slide * SW, 0);
  draw(g, p, { k, image: editorImage, x0: slide * SW, x1: (slide + n) * SW, final: false });
  return c;
}
/* One slide at a time, so an iPhone never holds the whole carousel in memory. */
const full = new Map();
async function renderSlide(p, i, type) {
  const H = FORMATS[p.format].h, x0 = i * SW, need = new Map();
  for (const el of p.els) if (el.type === 'frame' && el.img && !el.hide) { const R = Math.hypot(el.w, el.h) / 2, cx = el.x + el.w / 2; if (cx + R > x0 && cx - R < x0 + SW) { const a = pixelAdj(el.adj); need.set(el.img + (isAdj(a) ? JSON.stringify(a) : ''), [el.img, a]); } }
  for (const key of [...full.keys()]) if (!need.has(key)) full.delete(key);
  for (const [key, [id, a]] of need) if (!full.has(key)) {
    let im; if (id.startsWith('sample')) im = preview(id); else { const r = await store.get('images', id); if (!r) throw new Error('A photo is missing from this device'); im = await loadBlob(r.full); }
    full.set(key, isAdj(a) ? applyAdj(im, a) : im);
  }
  if (p.slides.some(s => s.p === 'blur')) await ready(p.els.filter(e => e.img).map(e => e.img));
  const c = mkCanvas(SW, H), g = c.getContext('2d'); g.translate(-x0, 0);
  draw(g, p, { k: 1, final: true, x0, x1: x0 + SW, image: el => { const a = pixelAdj(el.adj); return full.get(el.img + (isAdj(a) ? JSON.stringify(a) : '')); } });
  const b = await toBlob(c, type, .95); c.width = 0; return b;
}

/* ---------- backup files ---------- */
const asData = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
async function packProject(p) {
  const images = {}; for (const id of new Set(p.els.filter(e => e.img && !e.img.startsWith('sample')).map(e => e.img))) { const r = await store.get('images', id); if (r) images[id] = { w: r.w, h: r.h, full: await asData(r.full) }; }
  const { auto, ...rest } = p; return new Blob([JSON.stringify({ app: 'swipely', version: 1, project: rest, images })], { type: 'application/json' });
}
async function unpackProject(file) {
  const d = JSON.parse(await file.text()), q = d.project; if (d.app !== 'swipely' || !FORMATS[q?.format] || !Array.isArray(q.slides) || !Array.isArray(q.els) || !q.slides.length || q.slides.length > MAX_SLIDES) throw new Error('not a backup');
  const ids = {}, hex = (c, f) => /^#[0-9a-f]{6}$/i.test(c) ? c : f;
  for (const [old, im] of Object.entries(d.images || {})) { if (!/^data:image\/(jpeg|png|webp);base64,/.test(im.full)) continue; const raw = atob(im.full.split(',')[1]), u = Uint8Array.from(raw, c => c.charCodeAt(0)); ids[old] = (await importPhoto(new Blob([u], { type: im.full.slice(5, im.full.indexOf(';')) }))).id; }
  const els = q.els.filter(e => ['frame', 'text', 'shape'].includes(e.type) && [e.x, e.y, e.w, e.h].every(Number.isFinite)).map(e => { const o = { ...e, id: uid() }; if (o.type === 'frame' && !String(o.img).startsWith('sample')) { if (ids[o.img]) o.img = ids[o.img]; else delete o.img; } if (o.type !== 'frame') o.c = hex(o.c, '#131313'); if (o.bg) o.bg = hex(o.bg, ''); return o; });
  return newProject(q.format, q.slides.map(s => ({ ...s, c: hex(s.c, '#ffffff'), c2: s.c2 && hex(s.c2, '') })), els, String(q.name || 'Restored').slice(0, 60));
}

/* ---------- project helpers ---------- */
const frame = (x, y, w, h, o) => ({ id: uid(), type: 'frame', x, y, w, h, r: 0, ...o });
const text = (t, x, y, w, size, o) => { const e = { id: uid(), type: 'text', t, x, y, w, h: size, size, r: 0, font: 'Instrument Sans', c: '#1b1a19', align: 'left', lh: 1.1, ...o }; layoutText(e); return e; };
const shape = (kind, x, y, w, h, c, o) => ({ id: uid(), type: 'shape', kind, x, y, w, h, c, r: 0, ...o });
const newProject = (format, slides, els = [], name = 'Untitled') => ({ id: uid(), name, format, slides, els, made: Date.now(), at: Date.now() });
const slideOf = (el, n) => clamp(Math.floor((el.x + el.w / 2) / SW), 0, n - 1);
function readingOrder(p) {
  const by = p.slides.map(() => []); p.els.forEach(e => e.type === 'frame' && by[slideOf(e, by.length)].push(e));
  return by.flatMap(a => {
    a.sort((m, n) => m.y - n.y); const rows = [];
    for (const e of a) { const r = rows[rows.length - 1]; if (r && e.y < r[0].y + r[0].h * .4) r.push(e); else rows.push([e]); }
    return rows.flatMap(r => r.sort((m, n) => m.x - n.x));
  });
}
function reshape(p, f) { // move everything to another slide shape without squashing text or stickers
  const r = FORMATS[f].h / FORMATS[p.format].h, was = FORMATS[p.format].h; p.format = f;
  for (const e of p.els) { const cy = (e.y + e.h / 2) * r; if (e.type === 'frame' && e.mask !== 'oval') e.h *= r; else if (r < 1 && e.type !== 'text' && e.h < was * .9) { const cx = e.x + e.w / 2; e.w *= r; e.h *= r; e.x = cx - e.w / 2; } else if (e.type === 'text' && r < 1) { const cx = e.x + e.w / 2; e.size *= r; e.w *= r; e.x = cx - e.w / 2; layoutText(e); } e.y = cy - e.h / 2; }
}
const fillFrames = (frames, imgs) => { frames.forEach((f, i) => { if (imgs[i]) { f.img = imgs[i].id; delete f.crop; } }); return imgs.slice(frames.length); };

/* ---------- sample pictures, painted so nothing needs licensing ---------- */
const SAMPLES = 12;
function sample(n) {
  const wide = n % 4 === 1, W = wide ? 900 : 675, H = wide ? 620 : 900, c = mkCanvas(W, H), g = c.getContext('2d'), r = rng('s' + n);
  const sky = (...s) => { const q = g.createLinearGradient(0, 0, 0, H); s.forEach((v, i) => q.addColorStop(i / (s.length - 1), v)); g.fillStyle = q; g.fillRect(0, 0, W, H); };
  const disc = (x, y, q, f) => { g.fillStyle = f; g.beginPath(); g.arc(x * W, y * H, q * W, 0, 7); g.fill(); };
  const hill = (y, a, f, ph) => { g.fillStyle = f; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 8) g.lineTo(x, H * (y + a * Math.sin(x / W * 4 + ph) + a * .4 * Math.sin(x / W * 11 + ph * 2))); g.lineTo(W, H); g.fill(); };
  const peak = (x, y, w, f) => { g.fillStyle = f; g.beginPath(); g.moveTo((x - w) * W, H); g.lineTo(x * W, y * H); g.lineTo((x + w) * W, H); g.fill(); };
  const paint = [
    () => { sky('#38366b', '#c75f73', '#f6b27a'); disc(.62, .56, .1, '#fff0c9'); hill(.68, .04, '#7b3f63', 1); hill(.8, .05, '#3d2747', 3); },
    () => { sky('#a9d6e8', '#dff0ee'); g.fillStyle = '#2b8fa8'; g.fillRect(0, H * .48, W, H); g.fillStyle = '#58b3bf'; g.fillRect(0, H * .66, W, H); hill(.84, .025, '#f0dcb4', 2); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(W * .3, H * .47); g.lineTo(W * .3, H * .22); g.lineTo(W * .4, H * .47); g.fill(); g.fillStyle = '#c8402f'; g.fillRect(W * .25, H * .48, W * .17, H * .03); },
    () => { sky('#0e1636', '#27305e'); disc(.75, .17, .07, '#f4ecd2'); for (let i = 0; i < 9; i++) { const x = i * W / 9, h = H * (.3 + r() * .4); g.fillStyle = i % 2 ? '#121a36' : '#1a2448'; g.fillRect(x, H - h, W / 9 + 2, h); g.fillStyle = '#ffc96b'; for (let y = H - h + 24; y < H - 20; y += 38) for (let k = 0; k < 2; k++) if (r() > .4) g.fillRect(x + 16 + k * 28, y, 14, 18); } },
    () => { sky('#e9d8c5', '#dcc4a8'); g.fillStyle = 'rgba(80,45,20,.22)'; g.beginPath(); g.arc(W * .55, H * .53, W * .35, 0, 7); g.fill(); disc(.5, .5, .35, '#fbf8f2'); disc(.5, .5, .24, '#eee7da'); disc(.5, .5, .2, '#6b3d22'); disc(.47, .49, .11, '#c69468'); disc(.44, .485, .05, '#ecd3b3'); },
    () => { sky('#87b6d8', '#dcebf0'); peak(.32, .3, .5, '#5e7490'); peak(.74, .2, .55, '#4a5f7c'); g.fillStyle = '#f7fafb'; g.beginPath(); g.moveTo(W * .74, H * .2); g.lineTo(W * .84, H * .345); g.lineTo(W * .76, H * .32); g.lineTo(W * .7, H * .37); g.lineTo(W * .64, H * .345); g.fill(); hill(.78, .03, '#56764b', 1); hill(.88, .03, '#34512f', 2); },
    () => { sky('#f5b7a2', '#f7d9b9'); hill(.62, .06, '#e58a66', 0); hill(.72, .05, '#bd5c47', 2); hill(.85, .04, '#7d3638', 4); disc(.25, .27, .07, '#fff6dd'); },
    () => { sky('#f3c6cd', '#eaa3b1'); for (const [x, y, q, f] of [[.5, .42, .24, '#c62f4b'], [.27, .62, .17, '#f2efe6'], [.72, .67, .19, '#e8795a']]) { g.fillStyle = '#3f6b46'; g.fillRect(x * W - 5, y * H, 10, H); for (let i = 0; i < 7; i++) disc(x + Math.cos(i * .9) * q * .55, y + Math.sin(i * .9) * q * .55 * W / H, q * .42, f); disc(x, y, q * .28, '#f6c552'); } },
    () => { sky('#24445a', '#4d7f86', '#d8c79a'); for (let i = 0; i < 9; i++) { const x = r(), h = .45 + r() * .3; for (let k = 0; k < 4; k++) { g.fillStyle = i < 5 ? '#2f5b56' : '#17352f'; g.beginPath(); g.moveTo(x * W, (1 - h + k * .11) * H); g.lineTo((x - .06 - k * .035) * W, (1 - h + .2 + k * .13) * H); g.lineTo((x + .06 + k * .035) * W, (1 - h + .2 + k * .13) * H); g.fill(); } } },
    () => { sky('#f2c230', '#eeb01c'); for (const [x, y, q] of [[.36, .36, .25], [.68, .66, .24]]) { disc(x + .03, y + .02, q, 'rgba(120,60,0,.25)'); disc(x, y, q, '#e2531f'); disc(x, y, q * .87, '#fbd9a5'); disc(x, y, q * .8, '#f2832f'); g.strokeStyle = '#fbd9a5'; g.lineWidth = 7; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(x * W, y * H); g.lineTo(x * W + Math.cos(i * .7) * q * W * .8, y * H + Math.sin(i * .7) * q * W * .8); g.stroke(); } } },
    () => { sky('#6fb0c4', '#f0e0c0'); g.fillStyle = '#c9a36c'; g.fillRect(0, H * .55, W, H); g.fillStyle = '#4b4a50'; g.beginPath(); g.moveTo(W * .48, H * .55); g.lineTo(W * .52, H * .55); g.lineTo(W * .82, H); g.lineTo(W * .18, H); g.fill(); g.fillStyle = '#f4efe2'; for (let i = 0; i < 6; i++) { const t = (i / 6) ** 2; g.fillRect(W * .5 - 2 - t * 9, H * (.57 + t * .43), 4 + t * 18, 10 + t * 55); } peak(.18, .4, .25, '#9c6b4c'); peak(.85, .44, .25, '#855842'); g.fillStyle = '#c9a36c'; g.fillRect(0, H * .55, W * .18, H * .45); g.fillRect(W * .82, H * .55, W * .18, H * .45); },
    () => { sky('#f4eee3', '#e6dccb'); g.fillStyle = '#8bb3a5'; g.fillRect(W * .2, H * .12, W * .6, H * .5); g.fillStyle = '#d7ebe7'; g.fillRect(W * .24, H * .15, W * .24, H * .44); g.fillRect(W * .52, H * .15, W * .24, H * .44); disc(.63, .27, .06, '#fff7d6'); g.fillStyle = '#c8653f'; g.beginPath(); g.moveTo(W * .37, H * .7); g.lineTo(W * .63, H * .7); g.lineTo(W * .59, H * .88); g.lineTo(W * .41, H * .88); g.fill(); g.strokeStyle = '#3e6d49'; g.lineWidth = 16; g.lineCap = 'round'; for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(W * .5, H * .7); g.quadraticCurveTo(W * (.5 + i * .06), H * .52, W * (.5 + i * .1), H * (.44 + Math.abs(i) * .04)); g.stroke(); } },
    () => { sky('#7cc0dd', '#cfe9ee'); disc(.2, .8, .16, '#fff'); disc(.36, .82, .13, '#fff'); disc(.8, .22, .1, '#fff'); disc(.9, .23, .08, '#fff'); disc(.52, .4, .27, '#d8452f'); g.save(); g.beginPath(); g.arc(W * .52, H * .4, W * .27, 0, 7); g.clip(); g.fillStyle = '#f5e6c5'; g.fillRect(W * .37, 0, W * .09, H); g.fillRect(W * .58, 0, W * .09, H); g.restore(); g.fillStyle = '#7a4a2b'; g.fillRect(W * .46, H * .67, W * .12, H * .06); g.strokeStyle = '#7a4a2b'; g.lineWidth = 3; g.beginPath(); g.moveTo(W * .36, H * .56); g.lineTo(W * .47, H * .67); g.moveTo(W * .68, H * .56); g.lineTo(W * .57, H * .67); g.stroke(); },
  ];
  paint[n % SAMPLES](); return c;
}

/* ---------- templates ---------- */
const YEAR = new Date().getFullYear();
const bgs = (n, c, p, pc) => Array.from({ length: n }, () => ({ c, ...(p && { p }), ...(pc && { pc }) }));
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const TEMPLATES = [
  { n: 'Four seasons', cat: 'Recaps', f: '4:5', make() {
    const cs = ['#dfe6ea', '#e3e8d2', '#f6dfb8', '#e2c3ae'], e = [];
    MONTHS.forEach((m, i) => { const s = i / 3 | 0, k = i % 3, x = s * SW, b = [[80, 90, 560, 900], [690, 90, 310, 420], [690, 570, 310, 420]][k]; e.push(frame(x + b[0], b[1], b[2], b[3]), text(m, x + b[0], b[1] + b[3] + 16, b[2], 30, { font: 'Instrument Serif' })); });
    ['Winter', 'Spring', 'Summer', 'Autumn'].forEach((t, s) => e.push(text(t, s * SW + 74, 1065, 960, 240, { font: 'Instrument Serif', ls: -.03, lh: 1 })));
    return [cs.map(c => ({ c })), e]; } },
  { n: 'The big number', cat: 'Recaps', f: '3:4', make() {
    const e = [], cols = ['#d9482b', '#f3ede2', '#1f3d36', '#f0b9c0'];
    [...String(YEAR)].forEach((d, s) => { const x = s * SW; e.push(text(d, x, 120, SW, 1260, { font: 'Bebas Neue', align: 'center', lh: .95, c: ['#f3ede2', '#d9482b', '#f0b9c0', '#1f3d36'][s] }));
      e.push(frame(x + 90, 120, 330, 430, { r: -4 }), frame(x + 640, 480, 360, 300, { r: 3 }), frame(x + 120, 930, 400, 320, { r: 2 })); if (s < 3) e.push(frame(x + 900, 960, 360, 380, { r: -3 })); });
    return [cols.map(c => ({ c })), e]; } },
  { n: 'Everything, all year', cat: 'Recaps', f: '4:5', make() {
    const e = []; for (let s = 0; s < 10; s++) { const x = s * SW; if (s % 3 === 0) { for (let i = 0; i < 6; i++) e.push(frame(x + (i % 2) * 544, (i / 2 | 0) * 453, 536, 444)); } else if (s % 3 === 1) e.push(frame(x, 0, 712, 897), frame(x + 720, 0, 360, 444), frame(x + 720, 453, 360, 444), frame(x, 906, 536, 444), frame(x + 544, 906, 536, 444)); else e.push(frame(x, 0, 1080, 670), frame(x, 678, 355, 672), frame(x + 363, 678, 354, 672), frame(x + 725, 678, 355, 672)); }
    e.push(text(`${YEAR}, in full`, 90, 604, 900, 130, { font: 'Instrument Serif', c: '#fff', bg: '#171717', align: 'center' })); return [bgs(10, '#ffffff'), e]; } },
  { n: 'Long weekend', cat: 'Film', f: '4:5', make() {
    const e = [], b = [[90, 150, 470, 470, -6], [600, 640, 400, 400, 5], [900, 120, 440, 440, 4], [1420, 610, 480, 480, -4], [1900, 170, 420, 420, 6], [2360, 640, 470, 470, -5], [2790, 130, 400, 400, 3], [3220, 560, 520, 520, 5]];
    b.forEach(([x, y, w, h, r]) => e.push(frame(x, y, w, h, { r, look: 'instant' })));
    e.push(text('friday', 110, 760, 420, 130, { font: 'Reenie Beanie', r: -5 }), text('to sunday', 3460, 230, 700, 130, { font: 'Reenie Beanie', r: 4 }), shape('loop', 560, 420, 260, 200, '#c8402f')); return [bgs(4, '#cfc6b4', 'paper'), e]; } },
  { n: 'Contact sheet', cat: 'Film', f: '4:5', make() {
    const e = []; for (let r = 0; r < 3; r++) { const y = 95 + r * 420, w = 590, off = [-90, -300, -190][r]; e.push(shape('strip', 0, y - 48, SW * 3, 416, '#0d0b0a', { lock: true })); for (let i = 0; i < 6; i++) { const x = off + i * (w + 22); if (x > -400 && x < SW * 3 - 80) e.push(frame(x, y, w, 320, {})); } }
    e.push(shape('circled', 640, 470, 660, 440, '#e0452c', { sw: 10 })); return [bgs(3, '#efe9dc'), e]; } },
  { n: 'Night roll', cat: 'Film', f: '4:5', make() {
    const e = [frame(0, 0, 1080, 1350), frame(1160, 150, 440, 600, { bw: 14 }), frame(1660, 480, 960, 700, { bw: 14 }), frame(2700, 130, 460, 460, { bw: 14 }), frame(2700, 660, 460, 560, { bw: 14 }), frame(3320, 0, 1000, 1350)];
    e.push(text('out late', 80, 1050, 920, 210, { font: 'Permanent Marker', c: '#fff' }), text(`frame 24a`, 1165, 800, 420, 38, { font: 'Space Mono', c: '#ff5a43' }), text(`frame 25`, 2705, 1238, 420, 38, { font: 'Space Mono', c: '#ff5a43' })); return [bgs(4, '#141212'), e]; } },
  { n: 'Quiet pages', cat: 'Clean', f: '4:5', make() {
    const e = [frame(300, 280, 480, 640), frame(1180, 100, 620, 820), frame(1900, 640, 760, 560), frame(2780, 120, 380, 500), frame(3340, 0, 980, 1350), frame(4500, 260, 300, 380), frame(4840, 260, 300, 380), frame(4500, 690, 640, 420)];
    e.push(text('A quiet few days', 300, 960, 480, 46, { font: 'Instrument Serif' }), text('Slow mornings, long walks and nothing in the calendar.', 1180, 960, 500, 34, { lh: 1.35, c: '#55524e' }), text('The end', 4500, 1140, 640, 46, { font: 'Instrument Serif', align: 'right' })); return [bgs(5, '#f4f2ee'), e]; } },
  { n: 'Arches', cat: 'Clean', f: '4:5', make() {
    const e = [[130, 220, 820, 1130], [1180, 480, 420, 870], [1690, 220, 900, 1130], [2700, 480, 420, 870]].map(b => frame(...b, { mask: 'arch' })); e.push(shape('circle', 1240, 150, 220, 220, '#e9a13b'), text('somewhere warm', 130, 80, 820, 92, { font: 'Yeseva One', c: '#fbeede', align: 'center' })); return [[{ c: '#b9472f' }, { c: '#e8c9a4' }, { c: '#b9472f' }], e]; } },
  { n: 'One long view', cat: 'Clean', f: '4:5', make() { return [bgs(3, '#111111'), [frame(0, 0, SW * 3, 1350), text('keep going', 90, 1080, 900, 150, { font: 'Instrument Serif', c: '#fff' })]]; } },
  { n: 'Zine', cat: 'Clean', f: '3:4', make() {
    const bw = { adj: { ...ADJ, ...FILTERS.Newsprint } }, e = [frame(80, 80, 920, 920, bw), frame(1160, 0, 700, 1440, bw), frame(1960, 300, 520, 640, bw), frame(2560, 80, 600, 780, bw), frame(3240, 0, 1080, 1440, bw)];
    e.push(text('ISSUE ONE', 72, 1010, 960, 260, { font: 'Archivo Black', ls: -.05, lh: .82 }), text('no plans, good photos', 1960, 980, 1000, 110, { font: 'Archivo Black', ls: -.03, lh: .95 })); return [[{ c: '#f1e04b' }, { c: '#ffffff' }, { c: '#ffffff' }, { c: '#f1e04b' }], e]; } },
  { n: 'Tight mosaic', cat: 'Grids', f: '4:5', make() {
    const e = [], g = 12; for (let s = 0; s < 3; s++) { const x = s * SW * 2; e.push(frame(x, 0, 534, 669), frame(x, 681, 534, 669), frame(x + 546, 0, 528 + 540, 895), frame(x + 546, 907, 528, 443), frame(x + 1086, 907, 528, 443), frame(x + 1626, 0, 534 - g, 443), frame(x + 1626, 455, 534 - g, 440), frame(x + 1626, 907, 534 - g, 443)); } return [bgs(6, '#ffffff'), e]; } },
  { n: 'Nine square', cat: 'Grids', f: '1:1', make() { const e = []; for (let i = 0; i < 9; i++) e.push(frame(60 + (i % 3) * 327, 60 + (i / 3 | 0) * 327, 306, 306)); return [bgs(1, '#ffffff'), e]; } },
  { n: 'Rounded tiles', cat: 'Grids', f: '4:5', make() {
    const e = [], o = { rad: 54 }; for (let s = 0; s < 2; s++) { const x = s * SW; e.push(frame(x + 60, 60, 620, 700, o), frame(x + 720, 60, 300, 330, o), frame(x + 720, 430, 300, 330, o), frame(x + 60, 800, 300, 490, o)); } e.push(frame(400, 800, 1000, 490, o), frame(1500, 800, 600, 490, o)); e.splice(e.findIndex(z => z.x === SW + 60 && z.y === 800), 1); return [bgs(2, '#cfd9f2'), e]; } },
  { n: 'Taped in', cat: 'Scrapbook', f: '4:5', make() {
    const b = [[90, 120, 500, 620, -4, 'print', 1], [560, 700, 420, 480, 5, 'torn'], [900, 170, 480, 400, -3, 'torn', 1], [1180, 660, 560, 500, 3, 'print', 1], [1840, 130, 560, 700, 4, 'torn'], [2020, 900, 420, 320, -5, 'print', 1], [2560, 160, 480, 480, -3, 'instant'], [2960, 760, 520, 440, 4, 'torn', 1], [3480, 130, 620, 760, -2, 'print', 1]];
    const e = b.map(([x, y, w, h, r, look, tape]) => frame(x, y, w, h, { r, look, ...(tape && { tape: 1 }) })); e.push(text('the good bits', 90, 960, 440, 120, { font: 'Caveat', r: -4, lh: .85 }), shape('under', 90, 1170, 340, 100, '#b8382a'), text('remember this', 3590, 1000, 520, 110, { font: 'Caveat', r: 3 }), shape('star', 1640, 90, 130, 130, '#e0a526', { r: 12 })); return [bgs(4, '#b99873', 'paper'), e]; } },
  { n: 'School notes', cat: 'Scrapbook', f: '4:5', make() {
    const e = [frame(120, 330, 840, 720, { r: -2, look: 'print', tape: 1, tc: '#f3a6b4' }), frame(1200, 120, 420, 520, { r: 3, look: 'print' }), frame(1690, 380, 420, 520, { r: -3, look: 'print', tape: 1, tc: '#9fc6e8' }), frame(1230, 800, 520, 400, { r: -2, look: 'instant' }), frame(2300, 150, 780, 560, { r: 2, look: 'print', tape: 1, tc: '#f3a6b4' }), frame(2380, 850, 380, 360, { r: -4, look: 'instant' })];
    e.push(text('things I liked', 120, 110, 840, 170, { font: 'Reenie Beanie', c: '#2746a8' }), shape('heart', 850, 1110, 130, 130, '#d83d54', { r: 10 }), text('more soon!', 2820, 960, 400, 120, { font: 'Reenie Beanie', c: '#2746a8', r: -4 }), shape('sparkle', 2130, 1030, 150, 150, '#f0b93a')); return [bgs(3, '#fdfbf4', 'grid', 'rgba(70,110,190,.2)'), e]; } },
  { n: 'Postage paid', cat: 'Travel', f: '4:5', make() {
    const e = [[170, 170, 740, 900, -2], [1180, 130, 460, 580, 3], [1200, 830, 560, 400, -2], [1880, 280, 560, 740, -3], [2560, 130, 520, 420, 2], [2520, 690, 560, 540, -2]].map(([x, y, w, h, r]) => frame(x, y, w, h, { r, look: 'stamp' })); e.push(text('wish you were here', 170, 1180, 800, 88, { font: 'Pinyon Script', c: '#f6ead2' }), shape('ring', 760, 880, 260, 260, '#f6ead2', { sw: 7 }), text(`PAR AVION\n${YEAR}`, 770, 966, 240, 34, { font: 'Space Mono', c: '#f6ead2', align: 'center', r: -14 })); return [bgs(3, '#23506b'), e]; } },
  { n: 'Road diary', cat: 'Travel', f: '4:5', make() {
    const e = [frame(0, 0, 1080, 860), frame(1160, 110, 600, 420), frame(1840, 110, 1000, 640), frame(1160, 620, 600, 620), frame(2920, 110, 240, 640), frame(1840, 830, 560, 410), frame(2480, 830, 680, 410), frame(3320, 0, 1000, 1350)]; e.push(text('Day one,\nno map', 80, 930, 960, 128, { font: 'Syne', c: '#23331f', lh: 1 }), shape('line', 0, 1290, SW * 3 + 80, 40, '#d2542c', { sw: 10 })); return [bgs(4, '#e9dfc4'), e]; } },
  { n: 'Birthday', cat: 'Party', f: '4:5', make() {
    const e = [frame(210, 430, 660, 660, { mask: 'oval', bw: 24, bc: '#fff' }), frame(1170, 120, 520, 640, { r: -4, look: 'print' }), frame(1640, 560, 1000, 660, { r: 2, look: 'print' }), frame(2580, 110, 480, 400, { r: 4, look: 'print' }), frame(1200, 890, 380, 340, { r: 4, look: 'print' }), frame(2720, 850, 380, 380, { mask: 'oval', bw: 20, bc: '#fff' })];
    e.push(text('Happy birthday', 60, 80, 960, 170, { font: 'DM Serif Display', c: '#fff', align: 'center', lh: .92 }), shape('burst', 770, 960, 250, 250, '#f7c93e', { r: 8 }), shape('heart', 90, 1120, 170, 170, '#fff', { r: -14 }), shape('sparkle', 1800, 170, 260, 260, '#f7c93e'), shape('flower', 2230, 190, 220, 220, '#fff')); return [[{ c: '#e5486d' }, { c: '#f5a3b5' }, { c: '#e5486d' }], e]; } },
  { n: 'Last orders', cat: 'Party', f: '4:5', make() {
    const e = [frame(90, 90, 900, 760), frame(1120, 90, 470, 1170), frame(1640, 90, 1000, 560), frame(1640, 700, 470, 560), frame(2160, 700, 990, 560), frame(2690, 90, 460, 560)]; e.push(text('one more song', 90, 890, 900, 190, { font: 'DM Serif Display', c: '#f1c7c9', lh: .95 })); return [bgs(3, '#5b1220'), e]; } },
  { n: 'Today, in four', cat: 'Stories', f: '9:16', make() {
    const e = [frame(80, 250, 440, 600), frame(560, 380, 440, 600), frame(80, 890, 440, 600), frame(560, 1020, 440, 600)]; ['8 am', 'noon', '5 pm', 'late'].forEach((t, i) => e.push(text(t, e[i].x, e[i].y + 610, 440, 44, { font: 'Instrument Serif', c: '#f5eee2' }))); e.splice(6, 0); return [bgs(1, '#354a3c'), e]; } },
  { n: 'Three on a wall', cat: 'Stories', f: '9:16', make() { return [bgs(1, '#d8cfc3', 'paper'), [frame(140, 270, 520, 480, { r: -5, look: 'instant', tape: 1 }), frame(450, 800, 500, 470, { r: 4, look: 'instant', tape: 1 }), frame(130, 1300, 420, 380, { r: -3, look: 'instant' }), text('lately', 600, 1480, 380, 170, { font: 'Reenie Beanie', r: -6 })]]; } },
  { n: 'Cinema', cat: 'Stories', f: '9:16', make() {
    const e = []; ['the night', 'the drive', 'the morning after'].forEach((t, s) => e.push(frame(s * SW, 560, 1080, 800, { adj: { ...ADJ, ...FILTERS['Super 8'] } }), text(t, s * SW + 90, 1420, 900, 62, { font: 'Instrument Serif', c: '#f3e9d2', align: 'center' }))); return [bgs(3, '#0b0a0a'), e]; } },
  { n: 'Big date', cat: 'Stories', f: '9:16', make() {
    const d = new Date(), e = [frame(120, 760, 840, 820)]; e.push(text(String(d.getDate()), 60, 230, 960, 640, { font: 'Bebas Neue', align: 'center', lh: .9, c: '#e9442e' }), text(MONTHS[d.getMonth()], 120, 1600, 840, 84, { font: 'DM Serif Display', c: '#e9442e', align: 'center' })); return [[{ c: '#f7c7d0' }], e]; } },
  { n: 'Soft card', cat: 'Stories', f: '9:16', make() { return [bgs(1, '#4a4a4a', 'blur'), [frame(110, 420, 860, 1000, { rad: 44, sh: 60 }), text('right now', 110, 1450, 860, 74, { font: 'Instrument Serif', c: '#ffffff', align: 'center', fx: 'shadow' })]]; } },
  { n: 'Top five', cat: 'Stories', f: '9:16', make() {
    const e = [text('Top five', 80, 260, 920, 150, { font: 'Archivo Black', c: '#1c2a6b', ls: -.04 })]; for (let i = 0; i < 5; i++) { const y = 470 + i * 226; e.push(text(String(i + 1), 80, y + 8, 180, 190, { font: 'Archivo Black', c: '#1c2a6b', lh: 1 }), frame(270, y, 730, 204, { rad: 14 })); } return [[{ c: '#a9d4f5', c2: '#f4f0c9' }], e]; } },
  { n: 'Film column', cat: 'Stories', f: '9:16', make() { const e = []; for (let i = 0; i < 4; i++) e.push(frame(250, 60 + i * 465, 580, 400, { look: 'film' })); return [bgs(1, '#e4572e'), e]; } },
  { n: 'Two of us', cat: 'Stories', f: '9:16', make() { return [[{ c: '#f0a5a0', c2: '#6d3f73' }], [frame(90, 270, 620, 720, { mask: 'arch' }), frame(400, 860, 590, 700, { mask: 'arch', bw: 18, bc: '#f7d9c9' }), text('us two', 90, 1300, 330, 130, { font: 'Pinyon Script', c: '#ffffff' })]]; } },
  { n: 'Before and after', cat: 'Grids', f: '4:5', make() { return [bgs(1, '#1f3d36'), [frame(50, 50, 480, 1130), frame(550, 50, 480, 1130), text('before', 50, 1210, 480, 60, { font: 'Syne', c: '#f3ede2', align: 'center' }), text('after', 550, 1210, 480, 60, { font: 'Syne', c: '#f3ede2', align: 'center' })]]; } },
  { n: 'Golden hour', cat: 'Clean', f: '4:5', make() {
    const e = [frame(150, 170, 780, 860, { rad: 390 }), frame(1000, 330, 640, 640, { mask: 'oval' }), frame(1760, 170, 900, 1010, { rad: 60 }), frame(2760, 250, 380, 380, { mask: 'oval' }), frame(2760, 720, 380, 460, { rad: 190 })]; e.push(text('golden hour', 150, 1080, 780, 120, { font: 'Yeseva One', c: '#7a2433', align: 'center' })); return [Array.from({ length: 3 }, () => ({ c: '#fbd37a', c2: '#f08a5d' })), e]; } },
  { n: 'Tickets', cat: 'Travel', f: '4:5', make() {
    const e = []; ['Out', 'About', 'Home'].forEach((t, s) => { const x = s * SW; e.push(shape('rect', x + 70, 130, 940, 1090, '#fffaf0'), frame(x + 110, 170, 860, 690), shape('line', x + 110, 890, 860, 24, '#b8a888', { sw: 5 }), text(t, x + 110, 930, 600, 190, { font: 'Bebas Neue', c: '#1d4d8f', lh: 1 }), text(`${YEAR}\nseat ${s + 1}A`, x + 720, 965, 250, 44, { font: 'Space Mono', c: '#1d4d8f', align: 'right', lh: 1.3 })); }); return [bgs(3, '#1d4d8f'), e]; } },
  { n: 'Loud weekend', cat: 'Party', f: '4:5', make() {
    const e = [frame(60, 60, 960, 760, { rad: 40 }), frame(1140, 200, 760, 950, { r: -3, look: 'print' }), frame(1800, 90, 560, 520, { r: 4, look: 'print' }), frame(1980, 660, 700, 560, { r: -2, look: 'print' }), frame(2700, 130, 470, 700, { r: 3, look: 'print' })]; e.push(text('LOUD', 40, 850, 1000, 420, { font: 'Bebas Neue', c: '#1b1035', align: 'center', lh: .95 }), shape('burst', 880, 720, 260, 260, '#ff4fa0', { r: 10 }), text('again?', 2690, 930, 500, 170, { font: 'Permanent Marker', c: '#1b1035', r: -6 })); return [[{ c: '#9be15d' }, { c: '#ff9f43' }, { c: '#9be15d' }], e]; } },
];
TEMPLATES.forEach((t, i) => { t.id = 't' + i; });
function buildTemplate(t) { const [s, e] = t.make(); return newProject(t.f, s, e, t.n); }
function sampleProject(t) { const p = buildTemplate(t), k = +t.id.slice(1); p.els.filter(e => e.type === 'frame').forEach((f, i) => { f.img = 'sample' + (i * 5 + k * 3) % SAMPLES; }); return p; }

/* ---------- auto carousel ---------- */
const STYLES = {
  Clean: { c: '#f4f2ee', m: 70, g: 28 }, Film: { c: '#161413', m: 90, g: 90, look: 'instant', tilt: 3 }, Scrapbook: { c: '#b99873', p: 'paper', m: 100, g: 80, tilt: 4, mix: 1 },
  Grid: { c: '#ffffff', m: 10, g: 10 }, 'Full bleed': { c: '#111111', m: 0, g: 0 },
};
function split(x, y, w, h, n, g, rnd) { // cut a rectangle into n tidy cells
  if (n <= 1) return [[x, y, w, h]];
  const a = n === 2 ? 1 : n === 3 ? (rnd() > .5 ? 1 : 2) : Math.floor(n / 2), t = n === 3 ? (a === 1 ? .56 : .44) : a === n - a ? .44 + rnd() * .12 : a / n;
  const vert = h / w > 1.05 ? 1 : w / h > 1.05 ? 0 : rnd() > .5;
  return vert ? [...split(x, y, w, (h - g) * t, a, g, rnd), ...split(x, y + (h - g) * t + g, w, (h - g) * (1 - t), n - a, g, rnd)]
    : [...split(x, y, (w - g) * t, h, a, g, rnd), ...split(x + (w - g) * t + g, y, (w - g) * (1 - t), h, n - a, g, rnd)];
}
function autoCarousel(imgs, format, style, seed) {
  const st = STYLES[style], H = FORMATS[format].h, rnd = rng(seed), n = Math.min(100, imgs.length), S = n < 2 ? 1 : clamp(Math.round(n / 2.4), 2, MAX_SLIDES);
  const els = []; let i = 0, s = 0, since = 1 + (rnd() * 2 | 0);
  while (s < S) {
    const left = S - s, r = n - i, bridge = left >= 2 && since >= 2 && r - (left - 2) >= 2, span = bridge ? 2 : 1, rest = left - span;
    const k = rest === 0 ? r : clamp(Math.round(r / left * span + (rnd() - .5) * 1.6), Math.max(bridge ? 2 : 1, r - 6 * rest), r - rest);
    const x = s * SW, m = st.m, g = st.g; let cells;
    if (bridge && k > 1) { // a middle photo sits across the join, the others fill in on both sides
      const mid = SW * (k > 6 ? .55 : .8 + rnd() * .25), off = k > 6 ? 0 : (rnd() - .5) * 160, L = SW - mid / 2 + off, a = Math.floor((k - 1) / 2) || (k === 2 ? 1 : 0), b = k - 1 - a;
      if (k === 2) cells = [[x + m, m, SW * .62 - m, H - 2 * m], [x + SW * .62 + g, m, SW * 1.38 - g - m, H - 2 * m]];
      else cells = [...split(x + m, m, L - g - m, H - 2 * m, a, g, rnd), [x + L, m, mid, H - 2 * m], ...split(x + L + mid + g, m, 2 * SW - m - (L + mid + g), H - 2 * m, b, g, rnd)];
      since = 0;
    } else { cells = split(x + m, m, SW - 2 * m, H - 2 * m, k, g, rnd); since++; }
    // Tall photos get the tallest cells. Within the tall group and the wide group, the picked order is kept.
    const mine = imgs.slice(i, i + cells.length), tall = mine.filter(p => p.w < p.h), wide = mine.filter(p => p.w >= p.h);
    const byShape = [...cells].sort((p, q) => p[2] / p[3] - q[2] / q[3]), inOrder = a => a.sort((p, q) => Math.round((p[0] - q[0]) / 60) || p[1] - q[1]);
    const placed = [...inOrder(byShape.slice(0, tall.length)), ...inOrder(byShape.slice(tall.length))], pics = [...tall, ...wide];
    placed.forEach((c, z) => {
      const o = {}; if (st.tilt) o.r = +((rnd() - .5) * 2 * st.tilt).toFixed(1); if (st.look) o.look = st.look; if (st.mix) { o.look = ['print', 'torn', 'instant'][rnd() * 3 | 0]; if (rnd() > .5) o.tape = 1; }
      if (o.look === 'instant') c = [c[0], c[1], c[2], c[3] - Math.min(c[2], c[3]) * .16];
      els.push(frame(...c.map(Math.round), { ...o, img: pics[z]?.id }));
    });
    i += cells.length; s += span;
  }
  return newProject(format, bgs(S, st.c, st.p), els, `${style} carousel`);
}
