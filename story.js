/* Story export: puts the carousel on a 1080 x 1920 canvas and scrolls it, as a video or as pictures. */
const SX = 1080, SY = 1920, FPS = 30, MAX_SECONDS = 60, SAFE = 250;
const MOTIONS = {
  glide: 'Glide', swipe: 'Swipe', flick: 'Flick', zoom: 'Zoom swipe', fade: 'Fade and zoom', back: 'There and back', up: 'Scroll up', tilt: 'Tilted strip',
};
const STORY0 = { motion: 'swipe', sec: 1.6, size: 86, rad: 28, back: 'blur', color: '#131313', card: true, dots: true };
const inOut = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const flickEase = t => { const c = 1.4; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };
const softEnds = t => { const e = .1, v = 1 / (1 - e); return t < e ? v * t * t / (2 * e) : t > 1 - e ? 1 - v * (1 - t) ** 2 / (2 * e) : v * (t - e / 2); };
const storyLength = (n, o) => Math.min(MAX_SECONDS, Math.max(3, n * o.sec * (o.motion === 'back' ? 2 : 1)));

/* Where the strip is at time t (0 to 1): u is the slide position, z the zoom. */
function storyAt(n, o, t) {
  if (o.motion === 'glide' || o.motion === 'up' || o.motion === 'tilt') return { u: (n - 1) * softEnds(t), z: 1 };
  if (o.motion === 'back') return { u: (n - 1) * (1 - Math.cos(t * 2 * Math.PI)) / 2, z: 1 };
  const at = Math.min(n - 1e-6, t * n), i = Math.floor(at), f = at - i, move = { swipe: .4, flick: .3, zoom: .5, fade: .3 }[o.motion], m = i < n - 1 ? clamp((f - 1 + move) / move, 0, 1) : 0;
  if (o.motion === 'fade') return { u: i, z: 1, mix: m, f };
  return { u: i + (o.motion === 'flick' ? (m ? flickEase(m) : 0) : inOut(m)), z: o.motion === 'zoom' ? 1 - .2 * Math.sin(Math.PI * inOut(m)) : 1 };
}
/* Draws one story frame. slide(i) returns a picture of slide i, soft(i) a small blurred one. */
function drawStory(g, p, o, t, slide, soft, still) {
  const n = p.slides.length, H = FORMATS[p.format].h, s = still != null ? { u: still, z: 1 } : storyAt(n, o, t), near = clamp(Math.round(s.u + (s.mix || 0)), 0, n - 1);
  g.save(); g.fillStyle = o.back === 'slide' ? p.slides[near].c : o.color; g.fillRect(0, 0, SX, SY);
  if (o.back === 'blur') {
    const a = clamp(Math.floor(s.u), 0, n - 1), b = Math.min(n - 1, a + 1), mix = s.mix ?? s.u - a; g.imageSmoothingQuality = 'high';
    for (const [i, al] of [[a, 1], [b, mix]]) { const im = al > .001 && soft(i); if (im) { g.globalAlpha = clamp(al, 0, 1); g.drawImage(im, -60, -60, SX + 120, SY + 120); } }
    g.globalAlpha = 1; g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, 0, SX, SY);
  }
  const tilt = o.motion === 'tilt' && still == null, k = (tilt ? .62 : 1) * o.size / 100, sw = Math.min(SX * k, SY * k * SW / H), sh = sw * H / SW, rad = o.rad * (tilt ? .6 : 1);
  g.translate(SX / 2, SY / 2); if (tilt) g.rotate(-.12); g.scale(s.z, s.z);
  const card = o.card && !tilt && o.motion !== 'up';
  if (sw < SX - 2 && (card || s.mix != null)) { g.save(); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 50 * g.canvas.width / SX; g.shadowOffsetY = 16 * g.canvas.width / SX; g.fillStyle = p.slides[near].c; rr(g, -sw / 2, -sh / 2, sw, sh, rad); g.fill(); g.restore(); }
  const put = (i, x, y, w = sw, h = sh) => { const im = slide(i); if (im) g.drawImage(im, x, y, w, h); };
  if (s.mix != null) {
    rr(g, -sw / 2, -sh / 2, sw, sh, rad); g.clip();
    for (const [i, al, z] of [[s.u, 1, 1 + .07 * s.f], [s.u + 1, s.mix, 1]]) if (i < n && al > 0) { g.globalAlpha = al; put(i, -sw * z / 2, -sh * z / 2, sw * z, sh * z); }
    g.globalAlpha = 1;
  } else if (o.motion === 'up' && still == null) {
    const gap = 36; for (let i = 0; i < n; i++) { const y = (i - s.u) * (sh + gap) - sh / 2; if (y < SY && y + sh > -SY) { g.save(); rr(g, -sw / 2, y, sw, sh, rad); g.clip(); put(i, -sw / 2, y); g.restore(); } }
  } else {
    if (card) { rr(g, -sw / 2, -sh / 2, sw, sh, rad); g.clip(); } else { rr(g, -sw / 2 - s.u * sw, -sh / 2, sw * n, sh, rad); g.clip(); }
    const reach = card ? .5 : SX / sw / s.z / 2 + .6; for (let i = Math.max(0, Math.floor(s.u - reach)); i <= Math.min(n - 1, Math.ceil(s.u + reach)); i++) put(i, (i - s.u) * sw - sw / 2 - .5, -sh / 2, sw + 1, sh);
  }
  g.restore();
  if (o.dots && n > 1 && sh < SY - 2 * SAFE + 60 && o.motion !== 'up') {
    const gap = 26, y = SY / 2 + sh / 2 + 56, x0 = SX / 2 - (n - 1) * gap / 2, on = clamp(s.u + (s.mix || 0), 0, n - 1);
    for (let i = 0; i < n; i++) { const w = clamp(1 - Math.abs(i - on), 0, 1); g.globalAlpha = .45 + .55 * w; g.fillStyle = o.back !== 'blur' && lum(o.back === 'slide' ? p.slides[near].c : o.color) > .6 ? '#131313' : '#fff'; g.beginPath(); g.arc(x0 + i * gap, y, 6 + 2.5 * w, 0, 7); g.fill(); } g.globalAlpha = 1;
  }
}
/* Shrinking then growing a picture blurs it. Safari has no canvas blur filter. */
function soften(im) {
  let c = im; for (const [w, h] of [[90, 160], [28, 50], [12, 21], [40, 71], [160, 284]]) {
    const q = mkCanvas(w, h), g = q.getContext('2d'), iw = c.naturalWidth || c.width, ih = c.naturalHeight || c.height, z = Math.max(w / iw, h / ih); g.imageSmoothingQuality = 'high'; g.drawImage(c, (w - iw * z) / 2, (h - ih * z) / 2, iw * z, ih * z); c = q;
  } return c;
}
/* Full-size slides are kept as files and only a few are open at once, to stay inside phone memory. */
async function storySource(p, tell, stopped) {
  const blobs = [], softs = [], open = new Map();
  for (let i = 0; i < p.slides.length; i++) { if (stopped()) return null; tell(i / p.slides.length); const b = await renderSlide(p, i, 'image/jpeg'), im = await loadBlob(b); blobs.push(b); softs.push(soften(im)); }
  full.clear();
  return { slide: i => open.get(i), soft: i => softs[i], async want(list) { for (const i of [...open.keys()]) if (!list.includes(i)) open.delete(i); for (const i of list) if (!open.has(i)) open.set(i, await loadBlob(blobs[i])); } };
}
const around = (n, u, r) => { const L = []; for (let i = Math.max(0, Math.floor(u - r)); i <= Math.min(n - 1, Math.ceil(u + r)); i++) L.push(i); return L; };
const reachOf = o => o.motion === 'tilt' || (!o.card && o.size < 90) ? 2 : 1;
async function storyPictures(p, o, tell, stopped) {
  const src = await storySource(p, v => tell(v * .7), stopped), out = []; if (!src) return null;
  const c = mkCanvas(SX, SY), g = c.getContext('2d');
  for (let i = 0; i < p.slides.length; i++) { if (stopped()) return null; await src.want(around(p.slides.length, i, 1)); drawStory(g, p, o, 0, src.slide, src.soft, i); out.push(await toBlob(c, 'image/jpeg', .95)); tell(.7 + .3 * (i + 1) / p.slides.length); }
  c.width = 0; return out;
}
async function codec() {
  if (!('VideoEncoder' in window) || !window.Mp4Muxer) return null;
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.640032']) { const c = { codec, width: SX, height: SY, bitrate: 12e6, framerate: FPS, avc: { format: 'avc' } }; try { if ((await VideoEncoder.isConfigSupported(c)).supported) return c; } catch {} }
  return null;
}
async function storyVideo(p, o, tell, stopped) {
  const src = await storySource(p, v => tell(v * .3), stopped); if (!src) return null;
  const n = p.slides.length, frames = Math.round(storyLength(n, o) * FPS), c = mkCanvas(SX, SY), g = c.getContext('2d', { alpha: false }), conf = await codec();
  const paint = async i => { const t = i / Math.max(1, frames - 1); await src.want(around(n, storyAt(n, o, t).u, reachOf(o))); drawStory(g, p, o, t, src.slide, src.soft); };
  if (conf) {
    const target = new Mp4Muxer.ArrayBufferTarget(), mux = new Mp4Muxer.Muxer({ target, video: { codec: 'avc', width: SX, height: SY, frameRate: FPS }, fastStart: 'in-memory' }); let bad = null;
    const enc = new VideoEncoder({ output: (a, m) => mux.addVideoChunk(a, m), error: e => { bad = e; } }); enc.configure(conf);
    for (let i = 0; i < frames; i++) {
      if (stopped()) { enc.close(); return null; } if (bad) throw bad; await paint(i);
      const f = new VideoFrame(c, { timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS) }); enc.encode(f, { keyFrame: i % 60 === 0 }); f.close(); tell(.3 + .7 * i / frames);
      if (i % 5 === 0) await new Promise(r => setTimeout(r)); while (enc.encodeQueueSize > 6 && !bad) await new Promise(r => setTimeout(r, 4));
    }
    await enc.flush(); if (bad) throw bad; enc.close(); mux.finalize(); c.width = 0; return new Blob([target.buffer], { type: 'video/mp4' });
  }
  // Older browsers: record the canvas while it plays, in real time.
  const type = window.MediaRecorder && ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)); if (!type || !c.captureStream) throw new Error('This browser cannot make videos. Story pictures still work');
  await paint(0); const rec = new MediaRecorder(c.captureStream(FPS), { mimeType: type, videoBitsPerSecond: 12e6 }), parts = [], ended = new Promise(r => { rec.onstop = r; }); rec.ondataavailable = e => e.data.size && parts.push(e.data); rec.start(500);
  const t0 = performance.now(); for (;;) { const i = Math.floor((performance.now() - t0) / 1000 * FPS); if (i >= frames || stopped()) break; await paint(i); tell(.3 + .7 * i / frames); await new Promise(requestAnimationFrame); }
  rec.stop(); await ended; return stopped() ? null : new Blob(parts, { type: type.split(';')[0] });
}
