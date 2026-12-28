/* Screens and editor. Drawing, templates and storage live in engine.js. */
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const ICON = {
  back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', undo: 'M8 5L4 9l4 4M4 9h10a5 5 0 010 10h-3', redo: 'M16 5l4 4-4 4M20 9H10a5 5 0 000 10h3', more: 'M5 12h.01M12 12h.01M19 12h.01',
  photo: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.500 9h.01', text: 'M5 7V5h14v2M12 5v14M9 19h6', sticker: 'M20 12a8 8 0 10-8 8c0-4 4-8 8-8zM12 20l8-8', bg: 'M4 4h16v16H4zM4 14L14 4M4 20L20 4M12 20l8-8', slides: 'M8 5h8v14H8zM4 7v10M20 7v10', layers: 'M12 4l9 5-9 5-9-5zM3 14l9 5 9-5',
  swap: 'M4 8h14l-4-4M20 16H6l4 4', crop: 'M7 2v15h15M2 7h15v15', look: 'M4 4h16v16H4zM7.500 7.500h9v7h-9z', adjust: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.500v5M8 14.500v5', replace: 'M20 11a8 8 0 00-14-4L4 9M4 4v5h5M4 13a8 8 0 0014 4l2-2M20 20v-5h-5',
  del: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', dup: 'M8 8h12v12H8zM4 16V4h12', up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6', lock: 'M6 11h12v9H6zM9 11V8a3 3 0 016 0v3', unlock: 'M6 11h12v9H6zM9 11V8a3 3 0 015.800-1', eye: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12zM12 10v4', off: 'M4 4l16 16M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z',
  pen: 'M4 20l1-5L16 4l4 4L9 19z', color: 'M12 3s7 7 7 12a7 7 0 01-14 0c0-5 7-12 7-12z', size: 'M3 19l5-13 5 13M5 15h6M15 19l3-8 3 8M16 17h4', x: 'M6 6l12 12M18 6L6 18',
};
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[n]}"${n === 'more' ? ' stroke-width="3"' : ''}/></svg>`;
$('brand').textContent = APP;
$('back').innerHTML = ic('back'); $('undo').innerHTML = ic('undo'); $('redo').innerHTML = ic('redo');
document.querySelectorAll('[data-close]').forEach(b => { b.innerHTML = ic('back'); b.onclick = () => { $(b.dataset.close).hidden = true; outRun++; }; });
document.querySelectorAll('[data-step]').forEach(b => { b.innerHTML = ic(b.dataset.step < 0 ? 'back' : 'next'); b.onclick = () => { const s = b.closest('.view').querySelector('.swipe'); s.scrollBy({ left: b.dataset.step * s.clientWidth, behavior: 'smooth' }); }; });
const pips = v => { const s = v.querySelector('.swipe'), at = Math.round(s.scrollLeft / (s.clientWidth || 1)); v.querySelector('.pips').innerHTML = [...s.children].map((_, i) => `<i class="${i === at ? 'on' : ''}"></i>`).join(''); };
for (const v of ['peek', 'out']) $(v).querySelector('.swipe').addEventListener('scroll', () => pips($(v)), { passive: true });

let toastT; const toast = (m, ms = 2600) => { $('toast').textContent = m; $('toast').hidden = !m; clearTimeout(toastT); if (ms) toastT = setTimeout(() => $('toast').hidden = true, ms); };
const closeSheet = () => { $('shade').hidden = true; };
$('shade').onclick = e => { if (e.target === $('shade')) closeSheet(); };
function sheet(title, body, acts = [], html = '') {
  $('sheet').innerHTML = `<h2>${esc(title)}</h2>${body ? `<p>${esc(body)}</p>` : ''}${html}<div class="acts">${acts.map((a, i) => `<button class="pill ${i ? 'two' : ''}" data-i="${i}">${esc(a[0])}</button>`).join('')}</div>`;
  $('sheet').querySelectorAll('.acts button').forEach(b => b.onclick = () => { if (acts[b.dataset.i][1]?.() !== false) closeSheet(); });
  $('shade').hidden = false;
}

/* ---------- choosing photos ---------- */
let onPick = null;
function pick(cb, multiple = true) { onPick = cb; $('files').multiple = multiple; $('files').value = ''; $('files').click(); }
$('files').onchange = async () => {
  const cb = onPick, fs = [...$('files').files].slice(0, 100), out = []; let bad = 0; if (!fs.length || !cb) return;
  for (const [i, f] of fs.entries()) {
    toast(`Adding photo ${i + 1} of ${fs.length}`, 0);
    try { out.push(await importPhoto(f)); } catch (e) { if (e?.name === 'QuotaExceededError') { toast('This device has no space for more photos', 5000); break; } bad++; }
  }
  if (bad) toast(`${bad} ${bad > 1 ? 'files' : 'file'} did not open. Try JPG or PNG files.`, 4500); else toast('');
  if (out.length) cb(out);
};

/* ---------- home ---------- */
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const lazy = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { lazy.unobserve(e.target); e.target.replaceWith(e.target.make()); } }), { root: $('home'), rootMargin: '500px' });
const later = (ratio, make) => { const d = document.createElement('div'); d.className = 'ph'; d.style.aspectRatio = ratio; d.make = make; lazy.observe(d); return d; };
const ratio = f => `${SW}/${FORMATS[f].h}`;
let cat = 'All', mine = [];
function drawTemplates() {
  $('cats').innerHTML = ['All', ...(mine.length ? ['Mine'] : []), ...new Set(TEMPLATES.map(t => t.cat))].map(c => `<button class="chip" aria-pressed="${c === cat}">${c}</button>`).join('');
  $('cats').querySelectorAll('button').forEach(b => b.onclick = () => { cat = b.textContent; drawTemplates(); });
  $('grid').replaceChildren(...[...mine, ...TEMPLATES].filter(t => cat === 'All' || t.cat === cat).map(t => {
    const p = t.own || sampleProject(t), b = document.createElement('button'); b.className = 'card';
    b.append(later(ratio(t.f), () => thumb(p, 0, 190)));
    b.insertAdjacentHTML('beforeend', `<strong>${esc(t.n)}</strong><small>${plural(p.els.filter(e => e.type === 'frame').length, 'photo')}, ${plural(p.slides.length, 'slide')}</small>`);
    b.onclick = () => peek(t, p); return b;
  }));
}
function peek(t, p) {
  $('peekName').textContent = t.n; $('peekInfo').textContent = `${t.f}, ${plural(p.els.filter(e => e.type === 'frame').length, 'photo')}, ${plural(p.slides.length, 'slide')}`;
  $('peek').hidden = false;
  $('peekS').replaceChildren(...p.slides.map((_, i) => { const d = document.createElement('div'); d.append(thumb(p, i, 380)); return d; }));
  $('peekS').scrollLeft = 0; pips($('peek'));
  $('use').onclick = () => { openEditor(t.own ? fromOwn(t.own) : buildTemplate(t)); $('peek').hidden = true; pick(imgs => place(imgs)); };
  $('drop').hidden = !t.own; $('drop').onclick = () => sheet(`Delete "${t.n}"?`, 'Projects you made from this template stay.', [['Delete template', async () => { await store.del('projects', t.own.id); $('peek').hidden = true; cat = 'All'; drawRecent(); }], ['Keep it']]);
}
const fromOwn = o => { const p = structuredClone(o); delete p.tpl; p.els.forEach(e => { e.id = uid(); }); return Object.assign(p, { id: uid(), made: Date.now(), at: Date.now() }); };
async function saveAsTemplate(p) {
  const t = structuredClone(p); delete t.auto; t.els.forEach(e => { delete e.img; delete e.crop; }); Object.assign(t, { id: uid(), tpl: 1, at: Date.now() });
  try { await store.put('projects', t); toast('Saved to Templates, under Mine'); } catch { toast('The template did not save. This device may be out of space.', 5000); } drawRecent();
}
async function backUp(p) { toast('Making the backup', 0); try { await give((p.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'project') + '-backup.json', await packProject(p)); toast('Backup saved'); } catch (e) { failed(e); } }
async function drawRecent() {
  let ps = []; try { ps = (await store.all('projects')).sort((a, b) => b.at - a.at); } catch {}
  mine = ps.filter(p => p.tpl).map(p => ({ n: p.name, cat: 'Mine', f: p.format, own: p })); ps = ps.filter(p => !p.tpl); drawTemplates();
  $('recentBox').hidden = !ps.length;
  await ready(ps.slice(0, 12).flatMap(p => p.els.filter(e => e.img && e.x < SW).map(e => e.img)));
  $('recent').replaceChildren(...ps.map(p => {
    const d = document.createElement('div'); d.className = 'card';
    d.innerHTML = `<button style="width:100%;text-align:left" aria-label="Open ${esc(p.name)}"></button><button class="dots" aria-label="Options for ${esc(p.name)}"><i>${ic('more')}</i></button><strong>${esc(p.name)}</strong><small>${plural(p.slides.length, 'slide')}</small>`;
    d.firstChild.append(later(ratio(p.format), () => thumb(p, 0, 132)));
    d.firstChild.onclick = () => openEditor(p);
    d.children[1].onclick = () => sheet(p.name, '', [
      ['Rename', () => { rename(p); return false; }],
      ['Duplicate', async () => { await store.put('projects', { ...structuredClone(p), id: uid(), name: p.name + ' copy', at: Date.now() }); drawRecent(); }],
      ['Save as template', () => { saveAsTemplate(p); }], ['Save a backup file', () => { backUp(p); }],
      ['Delete', () => { sheet(`Delete "${p.name}"?`, 'You cannot undo this.', [['Delete project', async () => { await store.del('projects', p.id); drawRecent(); }], ['Keep it']]); return false; }],
    ]);
    return d;
  }));
}
function rename(p) {
  sheet('Rename project', '', [['Save name', async () => { p.name = $('newname').value.trim() || p.name; await store.put('projects', p); drawRecent(); }]], `<input type="text" id="newname" aria-label="Project name" maxlength="60" value="${esc(p.name)}">`);
}
const fmtHtml = on => `<div class="fmt">${Object.entries(FORMATS).map(([k, f]) => `<button data-f="${k}" aria-pressed="${k === on}"><i style="aspect-ratio:${SW}/${f.h}">${k}</i>${f.name}</button>`).join('')}</div>`;
$('blank').onclick = () => { sheet('Choose a shape', '', [], fmtHtml()); $('sheet').querySelectorAll('.fmt button').forEach(b => b.onclick = () => { closeSheet(); openEditor(newProject(b.dataset.f, bgs(3, '#ffffff'))); }); };
$('restore').onclick = () => { $('backup').value = ''; $('backup').click(); };
$('backup').onchange = async () => { const f = $('backup').files[0]; if (!f) return; toast('Opening the backup', 0); try { const p = await unpackProject(f); toast(''); openEditor(p); } catch { toast('That file is not a Swipely backup.', 4500); } };
$('go').onclick = () => pick(imgs => {
  let f = '4:5', st = 'Clean'; const seed = uid();
  const show = () => {
    sheet(plural(imgs.length, 'photo') + ' ready', 'Pick a shape and a style. You can switch layouts in the editor.', [['Make my carousel', () => { const p = autoCarousel(imgs, f, st, seed); p.auto = { imgs, style: st }; openEditor(p); }]],
      fmtHtml(f) + `<div class="sty">${Object.keys(STYLES).map(s => `<button data-s="${s}" aria-pressed="${s === st}"></button>`).join('')}</div>`);
    $('sheet').querySelectorAll('.fmt button').forEach(b => b.onclick = () => { f = b.dataset.f; show(); });
    $('sheet').querySelectorAll('.sty button').forEach(b => { b.append(thumb(autoCarousel(imgs, f, b.dataset.s, seed), 0, 96), b.dataset.s); b.onclick = () => { st = b.dataset.s; const x = b.parentNode.scrollLeft; show(); $('sheet').querySelector('.sty').scrollLeft = x; }; });
  };
  show();
});

/* ---------- editor state ---------- */
let P = null, sel = null, crop = false, swap = null, tool = null, bgAll = true, hist = [], fut = [], saveT = 0, V = { x: 0, y: 0, z: 1 }, cw = 1, ch = 1, guides = [], glide = 0;
const cv = $('cv'), cx = cv.getContext('2d'), HH = () => FORMATS[P.format].h, total = () => P.slides.length * SW;
const get = id => P?.els.find(e => e.id === id), S = () => get(sel);
const scale = () => Math.min((cw - 44) / SW, (ch - 36) / HH()) * V.z;
const here = () => clamp(Math.floor(V.x / SW), 0, P.slides.length - 1);
const snap = () => JSON.stringify({ format: P.format, slides: P.slides, els: P.els, auto: P.auto });
function commit(keepAuto) {
  if (!keepAuto) delete P.auto;
  const s = snap(); if (s === hist[hist.length - 1]) return; hist.push(s); if (hist.length > 61) hist.shift(); fut = []; P.at = Date.now();
  clearTimeout(saveT); saveT = setTimeout(save, 500); sync();
}
async function save() { clearTimeout(saveT); saveT = 0; if (!P) return; try { await store.put('projects', structuredClone(P)); } catch { toast('The project did not save. This device may be out of space. Export your slides before you close it.', 7000); } }
function restore(s) { cancelAnimationFrame(glide); Object.assign(P, { auto: undefined }, JSON.parse(s)); if (!P.auto) delete P.auto; if (!S()) sel = null; crop = false; swap = null; V.x = clamp(V.x, 0, total()); clearTimeout(saveT); saveT = setTimeout(save, 500); if (tool) openTool(tool, true); sync(); }
$('undo').onclick = () => { if (hist.length > 1) { fut.push(hist.pop()); restore(hist[hist.length - 1]); } };
$('redo').onclick = () => { if (fut.length) { const s = fut.pop(); hist.push(s); restore(s); } };
function openEditor(p) {
  P = p; sel = null; crop = false; swap = null; tool = null; hist = [snap()]; fut = []; $('panel').hidden = true; $('write').hidden = true;
  $('ed').hidden = false; V = { x: SW / 2, y: HH() / 2, z: 1 }; resize(); sync(); save();
  layFonts();
}
const layFonts = () => loadFonts().then(() => { P?.els.forEach(e => e.type === 'text' && layoutText(e)); paint(); });
$('back').onclick = async () => { await save(); P = null; $('ed').hidden = true; drawRecent(); };
addEventListener('visibilitychange', () => { if (document.hidden && P && saveT) save(); });

/* ---------- editor painting ---------- */
let raf = 0; const paint = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (P) render(); }); };
onImage = paint;
function resize() { const r = $('stage').getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); if (!r.width) return; cw = r.width; ch = r.height; cv.width = cw * d; cv.height = ch * d; paint(); }
const stageRO = new ResizeObserver(resize); stageRO.observe($('stage'));
const toS = (x, y) => [(x - V.x) * scale() + cw / 2, (y - V.y) * scale() + ch / 2];
const toW = (x, y) => [(x - cw / 2) / scale() + V.x, (y - ch / 2) / scale() + V.y];
const rot = (x, y, a) => { const c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c]; };
const rad = e => (e.r || 0) * Math.PI / 180;
function handles(e) {
  const s = scale(), a = rad(e), [mx, my] = toS(e.x + e.w / 2, e.y + e.h / 2), at = (hx, hy, ex = 0) => { const [x, y] = rot(hx * e.w / 2 * s, hy * e.h / 2 * s + ex, a); return { hx, hy, x: mx + x, y: my + y }; };
  const L = [at(-1, -1), at(1, -1), at(-1, 1), at(1, 1)];
  if (e.w * s > 60) L.push(at(0, 1, 34)), L[4].spin = true; else { const q = at(0, 1, 40); q.spin = true; L.push(q); }
  if (e.h * s > 56) L.push(at(-1, 0), at(1, 0));
  if (e.w * s > 56 && e.type !== 'text') L.push(at(0, -1), at(0, 1));
  return L;
}
function render() {
  const d = cv.width / cw, s = scale(), H = HH(), g = cx;
  V.y = V.z <= 1 ? H / 2 : clamp(V.y, 0, H);
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
  const [ox, oy] = toS(0, 0); g.setTransform(d * s, 0, 0, d * s, d * ox, d * oy);
  draw(g, P, { k: d * s, image: editorImage, x0: toW(0, 0)[0], x1: toW(cw, 0)[0] });
  g.setTransform(d, 0, 0, d, 0, 0);
  for (let i = 1; i < P.slides.length; i++) { const x = Math.round(toS(i * SW, 0)[0]); g.setLineDash([5, 5]); g.lineWidth = 1; for (const [c, o] of [['#000a', 0], ['#fffc', 5]]) { g.strokeStyle = c; g.lineDashOffset = o; g.beginPath(); g.moveTo(x + .5, oy); g.lineTo(x + .5, oy + H * s); g.stroke(); } g.setLineDash([]); }
  g.fillStyle = '#131313'; g.font = '600 13px "Hanken Grotesk", sans-serif'; g.textBaseline = 'alphabetic'; g.textAlign = 'left'; for (let i = 0; i < P.slides.length; i++) g.fillText(i + 1, toS(i * SW, 0)[0] + 1, oy - 5);
  if (P.slides.length < MAX_SLIDES) { const [x] = toS(total(), 0), y = oy + H * s / 2; g.fillStyle = '#131313'; g.beginPath(); g.arc(x + 34, y, 22, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 26, y); g.lineTo(x + 42, y); g.moveTo(x + 34, y - 8); g.lineTo(x + 34, y + 8); g.stroke(); }
  if (P.format === '9:16' && sel) for (const [a, b, up] of [[0, SAFE, 1], [H - SAFE, H, 0]]) { const y0 = toS(0, a)[1], y1 = toS(0, b)[1], X0 = Math.max(0, ox), X1 = Math.min(cw, toS(total(), 0)[0]); g.fillStyle = 'rgba(43,60,255,.13)'; g.fillRect(X0, y0, X1 - X0, y1 - y0); g.fillStyle = '#2b3cff'; g.fillRect(X0, up ? y1 : y0, X1 - X0, 1.5); }
  g.strokeStyle = '#2b3cff'; g.lineWidth = 1.5; for (const q of guides) { g.beginPath(); if (q.x != null) { const x = toS(q.x, 0)[0]; g.moveTo(x, oy); g.lineTo(x, oy + H * s); } else { const y = toS(0, q.y)[1]; g.moveTo(0, y); g.lineTo(cw, y); } g.stroke(); }
  const e = S(); $('mini').hidden = !e || crop || !!swap || mode === 'move' || mode === 'pinch' || mode === 'handle';
  if (e) {
    const [mx, my] = toS(e.x + e.w / 2, e.y + e.h / 2);
    g.save(); g.translate(mx, my); g.rotate(rad(e)); g.strokeStyle = '#2b3cff'; g.lineWidth = crop ? 4 : 2; g.strokeRect(-e.w * s / 2, -e.h * s / 2, e.w * s, e.h * s); g.restore();
    if (!crop && !swap && !e.lock) for (const h of handles(e)) {
      g.shadowColor = '#0006'; g.shadowBlur = 5; g.fillStyle = '#fff'; g.beginPath();
      if (h.spin) { g.arc(h.x, h.y, 13, 0, 7); g.fill(); g.shadowBlur = 0; g.strokeStyle = '#171717'; g.lineWidth = 1.8; g.beginPath(); g.arc(h.x, h.y, 6, .6, 5.6); g.stroke(); }
      else { g.arc(h.x, h.y, h.hx && h.hy ? 7.5 : 5.5, 0, 7); g.fill(); }
      g.shadowBlur = 0;
    }
    if (!$('mini').hidden) { const R = Math.max(...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => -rot(a * e.w / 2, b * e.h / 2, rad(e))[1])) * s, w = 222; let y = my - R - 60; if (y < 6) y = my + R + 58 < ch - 50 ? my + R + 58 : 6; $('mini').style.cssText = `left:${clamp(mx - w / 2, 6, Math.max(6, cw - w - 6))}px;top:${Math.max(6, y)}px`; }
  }
  $('where').textContent = swap ? 'Tap the photo to swap with' : `Slide ${here() + 1} of ${P.slides.length}`;
}

/* ---------- touch ---------- */
const pts = new Map(); let mode = null, st0 = null, lastTap = { t: 0 }, holdT = 0, vel = 0, lastX = 0;
function elAt(x, y) {
  const inside = e => {
    const s = scale(), [wx, wy] = toW(x, y), [lx, ly] = rot(wx - e.x - e.w / 2, wy - e.y - e.h / 2, -rad(e)), pad = Math.max(0, 16 / s - Math.min(e.w, e.h) / 2);
    if (Math.abs(lx) > e.w / 2 + pad || Math.abs(ly) > e.h / 2 + pad) return false;
    if (e.type === 'shape' && SHAPES[e.kind]?.s && e.kind !== 'line' && e.id !== sel) { mctx.lineWidth = 20; return mctx.isPointInStroke(SHAPES[e.kind].path, (lx / e.w + .5) * 100, (ly / e.h + .5) * 100); }
    return true;
  };
  const cur = S(); if (cur && !cur.lock && inside(cur)) return cur;
  for (let i = P.els.length - 1; i >= 0; i--) { const e = P.els[i]; if (!e.hide && !e.lock && inside(e)) return e; }
  return null;
}
const pos = ev => { const r = cv.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
const two = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, a: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
function resizeEl(e, b, k) { const X = b.x + b.w / 2, Y = b.y + b.h / 2; e.w = b.w * k; e.h = b.h * k; if (e.type === 'text') { e.size = b.size * k; layoutText(e); } e.x = X - e.w / 2; e.y = Y - e.h / 2; }
function panCrop(e, b, dx, dy, k = 1) {
  const im = preview(e.img); if (!im) return; const iw = im.width, ih = im.height, z = clamp((b.s || 1) * k, 1, 6), s = Math.max(e.w / iw, e.h / ih) * z, [lx, ly] = rot(dx, dy, -rad(e)), sx = iw * s - e.w, sy = ih * s - e.h;
  e.crop = { s: z, x: sx > 1 ? clamp((b.x || 0) + 2 * lx / sx, -1, 1) : 0, y: sy > 1 ? clamp((b.y || 0) + 2 * ly / sy, -1, 1) : 0 };
}
cv.addEventListener('pointerdown', ev => {
  if (!P) return; ev.preventDefault(); if (!$('write').hidden) return finishText(); cancelAnimationFrame(glide); try { cv.setPointerCapture(ev.pointerId); } catch {}
  const p = pos(ev); pts.set(ev.pointerId, p); clearTimeout(holdT); const e = S();
  if (pts.size === 2) { const t = two(); mode = crop ? 'croppinch' : e && !e.lock && !swap ? 'pinch' : 'zoom'; st0 = { ...t, el: e && structuredClone(e), v: { ...V }, w: toW(t.x, t.y) }; guides = []; return; }
  if (pts.size > 2) return;
  const h = e && !crop && !swap && !e.lock && handles(e).map(q => ({ ...q, d: Math.hypot(q.x - p.x, q.y - p.y) })).filter(q => q.d < 21).sort((a, b) => a.d - b.d)[0];
  const hit = elAt(p.x, p.y);
  st0 = { ...p, el: e && structuredClone(e), v: { ...V }, hit, h, moved: false }; vel = 0; lastX = p.x;
  mode = h ? 'handle' : 'wait';
  if (!h && hit && !crop) holdT = setTimeout(() => { if (mode === 'wait') { sel = hit.id; st0.el = structuredClone(hit); st0.held = true; sync(); } }, 420);
});
cv.addEventListener('pointermove', ev => {
  if (!P || !pts.has(ev.pointerId)) return; const p = pos(ev); pts.set(ev.pointerId, p); const s = scale(), e = S(), b = st0.el;
  if (mode === 'zoom') { const t = two(); V.z = clamp(st0.v.z * t.d / st0.d, .45, 5); const n = scale(); V.x = clamp(st0.w[0] - (t.x - cw / 2) / n, 0, total()); V.y = st0.w[1] - (t.y - ch / 2) / n; return paint(); }
  if (mode === 'croppinch' && e) { const t = two(); panCrop(e, b.crop || {}, (t.x - st0.x) / s, (t.y - st0.y) / s, t.d / st0.d); return paint(); }
  if (mode === 'pinch' && e) {
    const t = two(); resizeEl(e, b, clamp(t.d / st0.d, 40 / Math.min(b.w, b.h), 12)); e.x += (t.x - st0.x) / s; e.y += (t.y - st0.y) / s;
    let r = (b.r || 0) + (t.a - st0.a) * 180 / Math.PI; const q = Math.round(r / 90) * 90; if (Math.abs(r - q) < 4) r = q; e.r = ((r + 540) % 360) - 180; return paint();
  }
  if (pts.size > 1) return;
  const dx = p.x - st0.x, dy = p.y - st0.y;
  if (mode === 'wait' && Math.hypot(dx, dy) > 6) { clearTimeout(holdT); mode = crop && st0.hit?.id === sel ? 'crop' : e && st0.hit?.id === sel && !swap ? 'move' : 'pan'; }
  if (mode === 'pan') { V.x = clamp(st0.v.x - dx / s, 0, total()); if (V.z > 1) V.y = st0.v.y - dy / s; vel = vel * .6 + (p.x - lastX) * .4; lastX = p.x; paint(); }
  if (mode === 'crop') { panCrop(e, b.crop || {}, dx / s, dy / s); paint(); }
  if (mode === 'move') { e.x = b.x + dx / s; e.y = b.y + dy / s; snapTo(e, 7 / s); paint(); }
  if (mode === 'handle') {
    const { hx, hy, spin } = st0.h, a = rad(b), X = b.x + b.w / 2, Y = b.y + b.h / 2, [wx, wy] = toW(p.x, p.y);
    if (spin) { let r = Math.atan2(wy - Y, wx - X) * 180 / Math.PI - 90; const q = Math.round(r / 45) * 45; if (Math.abs(r - q) < 4) r = q; e.r = ((r + 540) % 360) - 180; return paint(); }
    const [ax, ay] = rot(-hx * b.w / 2, -hy * b.h / 2, a), A = [X + ax, Y + ay], [vx, vy] = rot(wx - A[0], wy - A[1], -a);
    let w = b.w, h = b.h;
    if (hx && hy) { const ddx = hx * b.w, ddy = hy * b.h, k = Math.max(.05, (vx * ddx + vy * ddy) / (ddx * ddx + ddy * ddy), 40 / Math.min(b.w, b.h, 40)  * .3); w *= k; h *= k; if (e.type === 'text') e.size = Math.max(10, b.size * k); }
    else if (hx) w = Math.max(40, vx * hx); else h = Math.max(e.kind === 'line' ? 20 : 40, vy * hy);
    e.w = w; e.h = h; if (e.type === 'text') layoutText(e);
    const [ox, oy] = rot(hx * e.w / 2, hy ? hy * e.h / 2 : 0, a); e.x = A[0] + ox - e.w / 2; e.y = A[1] + oy - e.h / 2; paint();
  }
});
const up = ev => {
  if (!pts.has(ev.pointerId)) return; pts.delete(ev.pointerId); clearTimeout(holdT); if (!P) { mode = null; return; }
  const m = mode; if (pts.size) { mode = 'idle'; if (m !== 'zoom') commit(); return; }
  mode = null; guides = [];
  if (ev.type === 'pointercancel') { paint(); return; }
  if (m === 'wait' && !st0.held) tap(st0.hit, st0); else if (m === 'pan') coast(); else if (m && m !== 'idle' && m !== 'zoom' && m !== 'wait') commit();
  paint();
};
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
function coast() { if (matchMedia('(prefers-reduced-motion:reduce)').matches) return; const f = () => { if (!P || Math.abs(vel) < .4) return; V.x = clamp(V.x - vel / scale(), 0, total()); vel *= .94; paint(); glide = requestAnimationFrame(f); }; f(); }
function goTo(i) { cancelAnimationFrame(glide); const x = (i + .5) * SW, f = () => { if (!P) return; V.x += (x - V.x) * .25; if (Math.abs(x - V.x) < 2) V.x = x; else glide = requestAnimationFrame(f); paint(); }; f(); }
function snapTo(e, t) {
  guides = []; const xs = [], ys = [0, HH() / 2, HH()];
  for (let i = 0; i <= P.slides.length; i++) xs.push(i * SW, i * SW + SW / 2);
  for (const o of P.els) if (o !== e && !o.hide && !o.r && Math.abs(o.x - e.x) < 1500) { xs.push(o.x, o.x + o.w / 2, o.x + o.w); ys.push(o.y, o.y + o.h / 2, o.y + o.h); }
  const best = (at, c) => { let r = null; for (const a of at) for (const q of c) if (Math.abs(q - a) < (r ? Math.abs(r.d) : t)) r = { d: q - a, q }; return r; };
  const X = best(e.r ? [e.x + e.w / 2] : [e.x, e.x + e.w / 2, e.x + e.w], xs), Y = best(e.r ? [e.y + e.h / 2] : [e.y, e.y + e.h / 2, e.y + e.h], ys);
  if (X) { e.x += X.d; guides.push({ x: X.q }); } if (Y) { e.y += Y.d; guides.push({ y: Y.q }); }
}
function tap(hit, p) {
  const [ex] = toS(total(), 0), ey = toS(0, HH() / 2)[1];
  if (P.slides.length < MAX_SLIDES && Math.hypot(p.x - ex - 34, p.y - ey) < 28) { reorder([...P.slides.keys(), null]); goTo(P.slides.length - 1); return; }
  if (swap) { const a = get(swap); if (a && hit?.type === 'frame' && hit !== a) { for (const k of ['img', 'crop', 'adj']) { const t = a[k]; a[k] = hit[k]; hit[k] = t; } sel = hit.id; swap = null; commit(); } swap = null; sync(); return; }
  if (crop) { if (hit?.id !== sel) { crop = false; openTool(null); } return; }
  const twice = hit && lastTap.id === hit.id && Date.now() - lastTap.t < 340; lastTap = { id: hit?.id, t: Date.now() };
  if (hit?.type === 'frame' && !hit.img) { pick(imgs => place(imgs, hit.id)); return; }
  const was = sel; sel = hit?.id || null;
  if (was !== sel) openTool(null); if (twice && hit.type === 'frame') openTool('crop'); if (twice && hit.type === 'text') editText();
  sync();
}
cv.addEventListener('wheel', e => { e.preventDefault(); if (!P) return; if (e.ctrlKey || e.metaKey) V.z = clamp(V.z * Math.exp(-e.deltaY / 300), .45, 5); else V.x = clamp(V.x + (e.deltaX + e.deltaY) / scale(), 0, total()); paint(); }, { passive: false });
addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (!$('shade').hidden) return closeSheet(); if (P && !crop) { sel = null; openTool(null); sync(); } }
  if (!P || !$('out').hidden || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); $(e.shiftKey ? 'redo' : 'undo').click(); return; }
  const o = S(), n = e.shiftKey ? 20 : 4, m = { ArrowLeft: [-n, 0], ArrowRight: [n, 0], ArrowUp: [0, -n], ArrowDown: [0, n] }[e.key];
  if (o && m) { e.preventDefault(); o.x += m[0]; o.y += m[1]; commit(); } else if (m && m[0]) goTo(clamp(here() + Math.sign(m[0]), 0, P.slides.length - 1));
  if (o && (e.key === 'Delete' || e.key === 'Backspace')) remove();
});

/* ---------- photos into frames ---------- */
const empties = () => readingOrder(P).filter(e => !e.img && !e.hide);
function place(imgs, first) {
  if (!P) return; const all = readingOrder(P), i = Math.max(0, all.findIndex(e => e.id === first)), slots = [...all.slice(i), ...all.slice(0, i)].filter(e => (!e.img && !e.hide) || e.id === first), n = imgs.length;
  const rest = fillFrames(slots, imgs); sel = null; commit();
  if (!rest.length) return; if (!slots.length) return loose(rest);
  const room = MAX_SLIDES - P.slides.length;
  sheet(`${plural(rest.length, 'photo')} left over`, `${n - rest.length} of ${n} photos went into frames.`, [...(room ? [['Add slides for them', () => extend(rest)]] : []), ['Place them loose', () => loose(rest)], ['Leave them out']]);
}
function extend(rest) {
  const n0 = P.slides.length, base = P.els.filter(e => e.type === 'frame' && slideOf(e, n0) === n0 - 1).map(e => ({ ...structuredClone(e), x: e.x - (n0 - 1) * SW }));
  while (rest.length && P.slides.length < MAX_SLIDES) {
    const x = P.slides.length * SW; P.slides.push({ ...P.slides[n0 - 1] });
    const fr = (base.length ? base : split(60, 60, SW - 120, HH() - 120, Math.min(4, rest.length), 20, Math.random).map(c => frame(...c))).map(b => ({ ...structuredClone(b), id: uid(), x: b.x + x, img: undefined, crop: undefined }));
    P.els.push(...fr); rest = fillFrames(fr, rest);
  }
  commit(); goTo(n0); if (rest.length) toast(`${plural(rest.length, 'photo')} did not fit. A project holds ${MAX_SLIDES} slides.`, 4000);
}
function loose(imgs) {
  const s = here(); imgs.forEach((im, i) => { const k = Math.min(640 / im.w, 700 / im.h), w = im.w * k, h = im.h * k; P.els.push(frame(s * SW + (SW - w) / 2 + (i % 6) * 40, (HH() - h) / 2 + (i % 6) * 40, w, h, { img: im.id })); });
  sel = P.els[P.els.length - 1].id; openTool(null); commit();
}
function shuffle() { const f = readingOrder(P).filter(e => e.img), im = f.map(e => [e.img, e.adj]); for (let i = im.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [im[i], im[j]] = [im[j], im[i]]; } f.forEach((e, i) => { [e.img, e.adj] = im[i]; delete e.crop; }); commit(); }
$('again').onclick = () => { const a = P.auto, n = autoCarousel(a.imgs, P.format, a.style, uid()); P.slides = n.slides; P.els = n.els; sel = null; V.x = clamp(V.x, 0, total()); commit(true); };

/* order lists old slide numbers, null for a new blank slide */
function reorder(order) {
  const n = P.slides.length, by = P.slides.map(() => []), seen = new Set(); P.els.forEach((e, z) => by[slideOf(e, n)].push([z, e]));
  const last = P.slides[n - 1], out = [];
  order.forEach((o, i) => { if (o == null) return; for (const [z, e] of by[o]) out.push([z, { ...(seen.has(o) ? { ...structuredClone(e), id: uid() } : e), x: e.x + (i - o) * SW }]); seen.add(o); });
  P.slides = order.map(o => ({ ...(o == null ? last : P.slides[o]) })); P.els = out.sort((a, b) => a[0] - b[0]).map(q => q[1]);
  if (!S()) sel = null; V.x = clamp(V.x, 0, total()); commit(); if (tool === 'slides') openTool('slides', true);
}

/* ---------- selected element ---------- */
function remove() { P.els = P.els.filter(e => e.id !== sel); sel = null; openTool(null); commit(); }
const shift = (id, d) => { const i = P.els.findIndex(e => e.id === id), j = clamp(i + d, 0, P.els.length - 1); if (i !== j) { P.els.splice(j, 0, P.els.splice(i, 1)[0]); commit(); } };
const MINI = [['del', 'Delete', remove], ['dup', 'Duplicate', () => { const e = structuredClone(S()); e.id = uid(); e.x += 50; e.y += 50; P.els.push(e); sel = e.id; commit(); }], ['up', 'Bring forward', () => shift(sel, 1)], ['down', 'Send back', () => shift(sel, -1)], ['lock', 'Lock', () => { S().lock = true; sel = null; openTool(null); commit(); toast('Locked. You can unlock it in Layers.'); }]];
$('mini').innerHTML = MINI.map(([i, n]) => `<button aria-label="${n}">${ic(i)}</button>`).join('');
[...$('mini').children].forEach((b, i) => b.onclick = () => S() && MINI[i][2]());

let fresh = false;
function editText() { $('write').hidden = false; $('words').value = S().t; $('words').focus(); if (fresh) $('words').select(); }
$('words').oninput = () => { const e = S(); if (e) { e.t = $('words').value; layoutText(e); paint(); } };
function finishText() { $('write').hidden = true; $('words').blur(); fresh = false; const e = S(); if (e && !e.t.trim()) remove(); else commit(); }
$('wrote').onclick = finishText;
function addText() { const e = text('Your words', here() * SW + 140, HH() / 2 - 80, 800, 120, { font: 'Instrument Serif', align: 'center', c: lum(P.slides[here()].c) > .5 ? '#1b1a19' : '#ffffff' }); P.els.push(e); sel = e.id; fresh = true; openTool(null); sync(); editText(); }

/* ---------- toolbars and panels ---------- */
const MAIN = [['photos', 'photo', 'Photos'], ['text', 'text', 'Text'], ['stickers', 'sticker', 'Stickers'], ['bg', 'bg', 'Background'], ['slides', 'slides', 'Slides'], ['layers', 'layers', 'Layers']];
const FOR = {
  frame: [['replace', 'replace', 'Replace'], ['crop', 'crop', 'Crop'], ['swap', 'swap', 'Swap'], ['look', 'look', 'Frame'], ['filters', 'photo', 'Filters'], ['adjust', 'adjust', 'Adjust'], ['off', 'x', 'Done']],
  text: [['edit', 'pen', 'Edit'], ['font', 'text', 'Font'], ['effect', 'look', 'Effect'], ['color', 'color', 'Colour'], ['spacing', 'size', 'Spacing'], ['off', 'x', 'Done']],
  shape: [['color', 'color', 'Colour'], ['spacing', 'adjust', 'Opacity'], ['off', 'x', 'Done']],
};
function sync() {
  if (!P) return; $('undo').disabled = hist.length < 2; $('redo').disabled = !fut.length; $('again').hidden = !P.auto || !!sel || !!tool;
  const e = S(), list = (e ? FOR[e.type] : MAIN).filter(([k]) => !e || e.img || !['crop', 'swap', 'filters', 'adjust'].includes(k));
  $('bar').innerHTML = list.map(([k, i, n]) => `<button data-k="${k}" aria-pressed="${tool === k}">${ic(i)}${n}</button>`).join('');
  $('bar').querySelectorAll('button').forEach(b => b.onclick = () => act(b.dataset.k)); paint();
}
function act(k) {
  if (k === 'off') { sel = null; crop = false; openTool(null); return sync(); }
  if (k === 'replace') { const id = sel; return pick(([im]) => { const e = get(id); if (e) { e.img = im.id; delete e.crop; commit(); } }, false); }
  if (k === 'swap') { swap = sel; openTool(null); return paint(); }
  if (k === 'edit') return editText(); if (k === 'text') return addText();
  openTool(tool === k ? null : k);
}
const PAL = ['#ffffff', '#f4f2ee', '#cfc6b4', '#b99873', '#141212', '#5b1220', '#d9482b', '#e5486d', '#f5a3b5', '#f1e04b', '#e9a13b', '#1f3d36', '#8fae8b', '#23506b', '#9fc6e8', '#cfd9f2'];
const swatches = (cur, clear) => `<div class="row pal">${clear ? `<button class="chip" data-c="" aria-pressed="${!cur}">None</button>` : ''}<input type="color" class="sw" aria-label="Custom colour" value="${/^#\w{6}$/.test(cur) ? cur : '#d9482b'}">${PAL.map(c => `<button class="sw" data-c="${c}" style="background:${c}" aria-label="${c}" aria-pressed="${c === cur}"></button>`).join('')}</div>`;
const slider = (k, n, v, a, b, st = 1) => `<label class="sl">${n}<input type="range" id="r-${k}" data-k="${k}" min="${a}" max="${b}" step="${st}" value="${v}"><output>${v}</output></label>`;
const chips = (cls, list, cur) => `<div class="row ${cls}">${list.map(([v, n]) => `<button class="chip" data-v="${v}" aria-pressed="${v === cur}">${n}</button>`).join('')}</div>`;
function openTool(k, keep) {
  const el = $('panel'), top = keep ? el.scrollTop : 0, lefts = keep ? [...el.querySelectorAll('.row')].map(r => r.scrollLeft) : []; tool = k; crop = k === 'crop'; const e = S(); el.hidden = !k; if (!k) { el.innerHTML = ''; return sync(); }
  const again = () => openTool(k, true), all = (q, f) => el.querySelectorAll(q).forEach(b => b.onclick = () => f(b));
  const ranges = f => el.querySelectorAll('input[type=range]').forEach(r => { r.oninput = () => { r.nextElementSibling.textContent = r.value; f(r.dataset.k, +r.value); paint(); }; r.onchange = () => commit(); });
  const colours = (i, f) => { const p = el.querySelectorAll('.pal')[i]; p.querySelectorAll('button').forEach(b => b.onclick = () => { f(b.dataset.c); commit(); again(); }); const c = p.querySelector('input'); c.oninput = () => { f(c.value); paint(); }; c.onchange = () => { commit(); again(); }; };

  if (k === 'photos') {
    const n = empties().length, has = P.els.some(x => x.img);
    el.innerHTML = `<div class="row">${n ? `<button class="chip" data-v="fill">Fill ${plural(n, 'empty frame')}</button>` : ''}<button class="chip" data-v="loose">Add photos</button><button class="chip" data-v="frame">Add empty frame</button>${has ? '<button class="chip" data-v="shuffle">Shuffle photos</button>' : ''}</div>`;
    all('button', b => ({ fill: () => { openTool(null); pick(i => place(i)); }, loose: () => { openTool(null); pick(loose); }, shuffle, frame: () => { const f = frame(here() * SW + 290, HH() / 2 - 300, 500, 600); P.els.push(f); sel = f.id; openTool(null); commit(); } })[b.dataset.v]());
  }
  if (k === 'stickers') {
    const mk = c => Object.entries(SHAPES).map(([id, s]) => `<button data-v="${id}" aria-label="${s.n}"><svg viewBox="-4 -4 108 108" ${s.r ? 'preserveAspectRatio="none" style="height:16px"' : ''}><path d="${s.p}" ${s.s ? `fill="none" stroke="${c}" stroke-width="${s.s + 2}" stroke-linecap="round" stroke-linejoin="round"` : `fill="${c}"`}/></svg></button>`).join('');
    el.innerHTML = `<div class="stk">${mk('#131313')}</div>`;
    all('button', b => { const s = SHAPES[b.dataset.v], [w, h] = s.r || (b.dataset.v === 'line' ? [500, 40] : [260, 260]); const z = shape(b.dataset.v, here() * SW + (SW - w) / 2, (HH() - h) / 2, w, h, b.dataset.v === 'tape' ? '#e6d6a8' : '#d9482b'); P.els.push(z); sel = z.id; openTool(null); commit(); });
  }
  if (k === 'bg') {
    const i = here(), b = P.slides[i], set = o => (bgAll ? P.slides : [P.slides[here()]]).forEach(s => Object.assign(s, o));
    el.innerHTML = chips('who', [['all', 'All slides'], ['one', 'This slide']], bgAll ? 'all' : 'one') + `<h3>Colour</h3>${swatches(b.c)}<h3>Pattern</h3>` + chips('pat', [['', 'Plain'], ['paper', 'Paper'], ['grid', 'Grid'], ['lines', 'Lines'], ['dots', 'Dots'], ['blur', 'Blurred photo']], b.p || '') + `<h3>Fade to a second colour</h3>${swatches(b.c2 || '', true)}`;
    all('.who button', x => { bgAll = x.dataset.v === 'all'; again(); }); colours(0, c => set({ c, pc: lum(c) > .5 ? 'rgba(60,70,90,.18)' : 'rgba(255,255,255,.16)' })); colours(1, c => set({ c2: c })); all('.pat button', x => { set({ p: x.dataset.v }); commit(); again(); });
  }
  if (k === 'slides') {
    const n = P.slides.length, i = here(), ks = [...P.slides.keys()], full = n >= MAX_SLIDES; el.innerHTML = `<div class="row" id="strip"></div><div class="row" style="margin-top:10px">${[['add', 'Add', full], ['dup', 'Duplicate', full], ['left', 'Move left', !i], ['right', 'Move right', i === n - 1], ['del', 'Delete', n < 2]].map(([v, t, d]) => `<button class="chip" data-v="${v}" ${d ? 'disabled style="opacity:.4"' : ''}>${t}</button>`).join('')}</div><h3 style="margin-top:14px">Shape</h3>${chips('shp', Object.entries(FORMATS).map(([f, x]) => [f, `${x.name} ${f}`]), P.format)}`;
    ks.forEach(j => { const b = document.createElement('button'); b.className = 'sld'; b.setAttribute('aria-pressed', j === i); b.setAttribute('aria-label', `Slide ${j + 1}`); const c = thumb(P, j, 58); c.style.width = '58px'; b.append(c); b.onclick = () => { V.x = (j + .5) * SW; again(); paint(); }; $('strip').append(b); });
    all('.shp .chip', b => { if (b.dataset.v === P.format) return; reshape(P, b.dataset.v); V.z = 1; commit(); again(); });
    el.querySelectorAll('.row:not(.shp) > .chip').forEach(b => b.onclick = () => { const v = b.dataset.v, a = [...ks]; if (v === 'add') a.splice(i + 1, 0, null); if (v === 'dup') a.splice(i + 1, 0, i); if (v === 'del') a.splice(i, 1); const to = v === 'left' ? i - 1 : v === 'right' ? i + 1 : v === 'del' ? Math.max(0, i - 1) : i + 1; if (v === 'left' || v === 'right') a.splice(to, 0, a.splice(i, 1)[0]); V.x = (to + .5) * SW; reorder(a); });
  }
  if (k === 'layers') {
    const a = here() * SW, L = P.els.filter(x => x.x < a + SW && x.x + x.w > a).reverse();
    el.innerHTML = `<h3>On slide ${here() + 1}, front to back</h3>` + (L.map(x => `<div class="lay ${x.id === sel ? 'on' : ''}" data-id="${x.id}"><button>${esc(x.type === 'text' ? x.t.slice(0, 40) : x.type === 'frame' ? (x.img ? 'Photo' : 'Empty frame') : SHAPES[x.kind]?.n || 'Film strip')}</button><button class="ib" aria-label="Forward">${ic('up')}</button><button class="ib" aria-label="Back">${ic('down')}</button><button class="ib" aria-label="${x.hide ? 'Show' : 'Hide'}">${ic(x.hide ? 'off' : 'eye')}</button><button class="ib" aria-label="${x.lock ? 'Unlock' : 'Lock'}" ${x.lock ? 'style="color:var(--mark)"' : ''}>${ic(x.lock ? 'lock' : 'unlock')}</button></div>`).join('') || '<h3>Nothing here yet</h3>');
    el.querySelectorAll('.lay').forEach(r => { const x = get(r.dataset.id), [s, u, d, h, l] = r.children; s.onclick = () => { if (x.lock || x.hide) return toast(x.lock ? 'Unlock it first' : 'Show it first'); sel = x.id; openTool(null); }; u.onclick = () => { shift(x.id, 1); again(); }; d.onclick = () => { shift(x.id, -1); again(); }; h.onclick = () => { x.hide = !x.hide; commit(); again(); }; l.onclick = () => { x.lock = !x.lock; commit(); again(); }; });
  }
  if (k === 'crop' && e) {
    el.innerHTML = '<h3>Drag the photo to move it, pinch to zoom</h3>' + slider('s', 'Zoom', e.crop?.s || 1, 1, 6, .05) + '<div class="row"><button class="chip" data-v="reset">Reset</button><button class="chip" data-v="ok" aria-pressed="true">Done</button></div>';
    const base = () => e.crop || {}; ranges((_, v) => { const c = base(); panCrop(e, { ...c, s: 1 }, 0, 0, v); });
    all('.chip', b => { if (b.dataset.v === 'reset') { delete e.crop; commit(); again(); } else { crop = false; openTool(null); } });
  }
  if (k === 'look' && e) {
    el.innerHTML = chips('lk', [['', 'Plain'], ['instant', 'Instant'], ['print', 'Print'], ['torn', 'Torn'], ['stamp', 'Stamp'], ['film', 'Film']], e.look || '') + '<h3>Shape</h3>' + chips('mk', [['', 'Rectangle'], ['arch', 'Arch'], ['oval', 'Oval'], ['tape', e.tape ? 'Remove tape' : 'Add tape'], ['fill', 'Fill the slide']], e.mask || '') + slider('rad', 'Corners', e.rad || 0, 0, 200) + slider('bw', 'Border', e.bw || 0, 0, 60) + slider('sh', 'Shadow', e.sh || 0, 0, 100) + '<h3>Border colour</h3>' + swatches(e.bc || '#ffffff');
    all('.lk button', b => { e.look = b.dataset.v; commit(); again(); }); all('.mk button', b => { if (b.dataset.v === 'tape') e.tape = e.tape ? 0 : 1; else if (b.dataset.v === 'fill') Object.assign(e, { x: slideOf(e, P.slides.length) * SW, y: 0, w: SW, h: HH(), r: 0 }); else e.mask = b.dataset.v; commit(); again(); }); ranges((q, v) => { e[q] = v; }); colours(0, c => { e.bc = c; });
  }
  if (k === 'filters' && e) {
    const cur = e.flt?.n || 'None', mix = (n, k) => Object.fromEntries(Object.keys(ADJ).map(q => [q, Math.round((FILTERS[n][q] || 0) * k / 100)])), im = preview(e.img), sm = im && fit(im, 200);
    el.innerHTML = '<div class="sty" style="padding-bottom:6px"></div>' + (cur !== 'None' ? slider('k', 'Strength', e.flt.k, 10, 150) : '') + '<div class="row"><button class="chip">Use on every photo</button></div>';
    for (const n of Object.keys(FILTERS)) { const b = document.createElement('button'); b.setAttribute('aria-pressed', n === cur); if (sm) { const c = applyAdj(sm, mix(n, 100)), q = mkCanvas(144, 144), z = Math.max(144 / c.width, 144 / c.height); q.getContext('2d').drawImage(c, 72 - c.width * z / 2, 72 - c.height * z / 2, c.width * z, c.height * z); b.append(q); } b.append(n); b.onclick = () => { e.flt = { n, k: 100 }; e.adj = mix(n, 100); commit(); const x = b.parentNode.scrollLeft; again(); el.querySelector('.sty').scrollLeft = x; }; el.firstChild.append(b); }
    ranges((_, v) => { e.flt = { n: cur, k: v }; e.adj = mix(cur, v); }); all('.row .chip', () => { P.els.forEach(o => { if (o.type === 'frame') { o.adj = { ...ADJ, ...e.adj }; o.flt = e.flt && { ...e.flt }; } }); commit(); toast('Every photo now matches this one'); });
  }
  if (k === 'adjust' && e) {
    const a = { ...ADJ, ...e.adj }; el.innerHTML = [['bright', 'Brightness', -60, 60], ['contrast', 'Contrast', -60, 60], ['sat', 'Colour', -100, 100], ['warm', 'Warmth', -60, 60], ['fade', 'Fade', 0, 70], ['vig', 'Vignette', 0, 100], ['grain', 'Grain', 0, 100]].map(([q, n, x, y]) => slider(q, n, a[q], x, y)).join('') + '<div class="row"><button class="chip" data-v="reset">Reset</button><button class="chip" data-v="all">Use on every photo</button></div>';
    ranges((q, v) => { e.adj = { ...ADJ, ...e.adj, [q]: v }; }); all('.chip', b => { if (b.dataset.v === 'all') { P.els.forEach(o => { if (o.type === 'frame') o.adj = { ...ADJ, ...e.adj }; }); toast('Every photo now matches this one'); } else { delete e.adj; delete e.flt; } commit(); again(); });
  }
  if (k === 'font' && e) { el.innerHTML = `<div class="row fn">${FONTS.map(([f, w]) => `<button class="chip" data-v="${f}" aria-pressed="${f === e.font}" style="font:${w} 21px '${f}',sans-serif">${f}</button>`).join('')}</div>`; all('button', b => { e.font = b.dataset.v; layoutText(e); commit(); again(); }); }
  if (k === 'color' && e) { el.innerHTML = '<h3>Colour</h3>' + swatches(e.c) + (e.type === 'text' ? '<h3>Highlight</h3>' + swatches(e.bg || '', true) : ''); colours(0, c => { e.c = c; }); if (e.type === 'text') colours(1, c => { e.bg = c; }); }
  if (k === 'effect' && e) { el.innerHTML = chips('fx', Object.entries(TEXT_FX), e.fx || ''); all('.fx button', b => { e.fx = b.dataset.v; commit(); again(); }); }
  if (k === 'spacing' && e) {
    const t = e.type === 'text'; el.innerHTML = (t ? chips('al', [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']], e.align) + slider('size', 'Size', Math.round(e.size), 16, 600) + slider('ls', 'Letters', e.ls || 0, -.1, .5, .01) + slider('lh', 'Lines', e.lh || 1.1, .7, 2, .05) : '') + slider('o', 'Opacity', e.o ?? 1, .1, 1, .05);
    ranges((q, v) => { e[q] = v; if (t) layoutText(e); }); all('.al button', b => { e.align = b.dataset.v; commit(); again(); });
  }
  el.scrollTop = top; el.querySelectorAll('.row').forEach((r, i) => { if (lefts[i]) r.scrollLeft = lefts[i]; }); sync();
}

/* ---------- export ---------- */
let outRun = 0, slidesOut = [], type = 'image/jpeg', dl = null;
window.claude?.use?.('downloads').then(d => { dl = d; }).catch(() => {});
$('done').onclick = () => { const n = empties().length; sel = null; openTool(null); if (n) sheet(`${plural(n, 'empty frame')} left`, 'Exported slides leave empty frames out.', [['Export anyway', () => { where(); return false; }], ['Fill them', () => pick(i => place(i))]]); else where(); };
const where = () => sheet('Where is it going?', 'A Story shows one picture or video at a time, so Swipely can scroll the carousel for you.', [['Story video', () => { openStory('video'); }], ['Story pictures', () => { openStory('pictures'); }], ['Carousel post', () => { exportAll(); }]]);
async function exportAll() {
  const run = ++outRun, p = structuredClone(P), H = FORMATS[p.format].h; slidesOut = []; save();
  $('out').hidden = false; $('save').disabled = $('zip').disabled = true; $('outName').textContent = p.name;
  $('outS').replaceChildren(...p.slides.map(() => document.createElement('div'))); $('outS').scrollLeft = 0; pips($('out'));
  try {
    await loadFonts(); p.els.forEach(e => e.type === 'text' && layoutText(e));
    for (let i = 0; i < p.slides.length; i++) {
      $('outInfo').textContent = `Making slide ${i + 1} of ${p.slides.length}`;
      const blob = await renderSlide(p, i, type); if (run !== outRun) return; const o = { blob, on: true, name: `${p.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'carousel'}-${String(i + 1).padStart(2, '0')}.${type === 'image/png' ? 'png' : 'jpg'}` }; slidesOut.push(o);
      const d = $('outS').children[i], im = new Image(); im.decoding = 'async'; im.alt = `Slide ${i + 1}`; im.src = URL.createObjectURL(blob);
      const b = document.createElement('button'); b.className = 'pickd'; const lab = () => { b.textContent = o.on ? 'Included' : 'Left out'; b.setAttribute('aria-pressed', o.on); b.style.opacity = o.on ? 1 : .7; ask(); }; b.onclick = () => { o.on = !o.on; lab(); }; d.append(im, b); b.textContent = 'Included';
    }
    $('outInfo').textContent = `${SW} × ${H}. On a phone, you can hold a slide to save it.`; ask();
  } catch (e) { if (run === outRun) $('outInfo').textContent = `The export stopped. ${e.message || 'One slide did not draw'}. Go back and try again.`; }
  finally { full.clear(); }
}
const chosen = () => slidesOut.filter(o => o.on);
function ask() { const n = chosen().length, busy = !P || slidesOut.length < P.slides.length; $('save').textContent = n ? `Export ${plural(n, 'slide')}` : 'Export slides'; $('save').disabled = $('zip').disabled = !n || busy; }
for (const [id, t] of [['jpg', 'image/jpeg'], ['png', 'image/png']]) $(id).onclick = () => { if (type === t) return; type = t; $('jpg').setAttribute('aria-pressed', t === 'image/jpeg'); $('png').setAttribute('aria-pressed', t === 'image/png'); exportAll(); };
async function give(name, blob) {
  if (dl) return dl.save({ filename: name, data: blob });
  if (window.top !== window) throw { code: 'unavailable' };
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000);
}
const failed = e => { const c = e?.code; toast(c === 'declined' ? 'You stopped the export' : c === 'rate_limited' ? 'Too many exports at once. Wait a few seconds, then try again.' : 'This app cannot export files here. Hold a slide to save it.', 5000); };
$('save').onclick = () => handOver(chosen(), $('save'), ask);
async function handOver(L, btn, after) {
  const files = L.map(o => new File([o.blob], o.name, { type: o.blob.type }));
  if (window.top === window && navigator.canShare?.({ files })) { try { await navigator.share({ files }); } catch (e) { if (e.name !== 'AbortError') toast('The share menu did not open. Hold a slide to save it.', 4500); } return; }
  btn.disabled = true; let i = 0;
  try { for (const o of L) { if (L.length > 1) toast(`Exporting ${++i} of ${L.length}`, 0); await give(o.name, o.blob); } toast('Exported'); } catch (e) { failed(e); } after();
}
$('zip').onclick = async () => { $('zip').disabled = true; try { await give(chosen()[0].name.replace(/-\d+\.\w+$/, '') + '.zip', await zip(chosen())); toast('Exported'); } catch (e) { failed(e); } ask(); };
async function zip(list) { // photos are already compressed, so files are stored as they are
  const T = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }), parts = [], dir = []; let at = 0;
  for (const o of list) {
    const d = new Uint8Array(await o.blob.arrayBuffer()), nm = new TextEncoder().encode(o.name); let c = ~0; for (const b of d) c = T[(c ^ b) & 255] ^ (c >>> 8); c = ~c >>> 0;
    const head = [20, 0x800, 0, 0, 0x21], u16 = (v, p, n) => v.setUint16(p, n, true), u32 = (v, p, n) => v.setUint32(p, n, true);
    const l = new DataView(new ArrayBuffer(30)); u32(l, 0, 0x04034b50); head.forEach((n, i) => u16(l, 4 + i * 2, n)); u32(l, 14, c); u32(l, 18, d.length); u32(l, 22, d.length); u16(l, 26, nm.length);
    const e = new DataView(new ArrayBuffer(46)); u32(e, 0, 0x02014b50); u16(e, 4, 20); head.forEach((n, i) => u16(e, 6 + i * 2, n)); u32(e, 16, c); u32(e, 20, d.length); u32(e, 24, d.length); u16(e, 28, nm.length); u32(e, 42, at);
    parts.push(l, nm, d); dir.push(e, nm); at += 30 + nm.length + d.length;
  }
  const size = dir.reduce((a, x) => a + x.byteLength, 0), z = new DataView(new ArrayBuffer(22)); z.setUint32(0, 0x06054b50, true); z.setUint16(8, list.length, true); z.setUint16(10, list.length, true); z.setUint32(12, size, true); z.setUint32(16, at, true);
  return new Blob([...parts, ...dir, z], { type: 'application/zip' });
}

/* ---------- story screen ---------- */
let SO = { ...STORY0 }, storyKind = 'video', SP = null, storyRaf = 0, storyRun = 0, paused = false, clock = 0, lows = [], lowSofts = [], made = null;
try { SO = { ...STORY0, ...JSON.parse(localStorage.getItem('swipely-story') || '{}') }; if (!MOTIONS[SO.motion]) SO.motion = 'swipe'; } catch {}
const sg = $('sv').getContext('2d');
function openStory(kind) {
  storyKind = kind; SP = structuredClone(P); save(); storyRun++; paused = matchMedia('(prefers-reduced-motion:reduce)').matches; clock = 0;
  lows = SP.slides.map((_, i) => thumb({ ...SP, els: SP.els.filter(e => e.type !== 'frame' || e.img) }, i, 270)); lowSofts = lows.map(soften);
  $('story').hidden = false; $('storyName').textContent = kind === 'video' ? 'Story video' : 'Story pictures'; dropMade(); storyPanel(); let last = 0;
  const tick = now => { if ($('story').hidden || made) return; if (!paused && last) clock += (now - last) / 1000; last = now; const n = SP.slides.length, len = storyLength(n, SO), c = $('sv'); sg.setTransform(c.width / SX, 0, 0, c.width / SX, 0, 0);
    drawStory(sg, SP, SO, (clock % (len + .7)) / len > 1 ? 1 : (clock % (len + .7)) / len, i => lows[i], i => lowSofts[i], storyKind === 'video' ? null : Math.floor(clock / 1.4) % n); storyRaf = requestAnimationFrame(tick); };
  cancelAnimationFrame(storyRaf); storyRaf = requestAnimationFrame(tick);
}
$('sv').onclick = () => { paused = !paused; };
$('storyBack').innerHTML = ic('back'); $('storyBack').onclick = () => { storyRun++; if (made) { dropMade(); openStory(storyKind); } else { $('story').hidden = true; } };
function dropMade() { made?.forEach(m => URL.revokeObjectURL(m.url)); made = null; $('storyOut').replaceChildren(); $('storyOut').hidden = true; $('sv').hidden = false; $('storyOpts').hidden = false; $('storyDo').disabled = false; }
function storyPanel() {
  const vid = storyKind === 'video', el = $('storyOpts'), n = SP.slides.length, keep = [...el.querySelectorAll('.row')].map(r => r.scrollLeft), top = el.scrollTop;
  el.innerHTML = (vid ? '<h3>Scroll</h3>' + chips('mo', Object.entries(MOTIONS).filter(([k]) => n > 1 || k === 'fade' || k === SO.motion), SO.motion) + slider('sec', 'Per slide', SO.sec, .5, 5, .1) : '') + slider('size', 'Size', SO.size, 50, 100) + slider('rad', 'Corners', SO.rad, 0, 120)
    + '<h3>Behind the slides</h3>' + chips('ba', [['blur', 'Blurred slide'], ['slide', 'Slide colour'], ['color', 'My colour']], SO.back) + (SO.back === 'color' ? '<div style="height:10px"></div>' + swatches(SO.color) : '')
    + '<div class="row tg" style="margin-top:12px">' + [['card', 'Keep inside a card'], ['dots', 'Show dots']].map(([k, t]) => `<button class="chip" data-v="${k}" aria-pressed="${!!SO[k]}">${t}</button>`).join('') + '</div>';
  const kept = () => { try { localStorage.setItem('swipely-story', JSON.stringify(SO)); } catch {} label(); }, on = (q, f) => el.querySelectorAll(q).forEach(b => b.onclick = () => { f(b); kept(); storyPanel(); });
  const label = () => { const s = storyLength(n, SO), t = vid && n * SO.sec * (SO.motion === 'back' ? 2 : 1) > MAX_SECONDS; $('storyDo').textContent = vid ? `Make ${Math.round(s)} second video` : `Make ${plural(n, 'picture')}`; $('storyNote').textContent = t ? 'Stories stop at 60 seconds, so this one scrolls faster to fit.' : vid ? 'Tap the preview to pause it.' : 'Each slide becomes one Story picture.'; };
  on('.mo button', b => { SO.motion = b.dataset.v; clock = 0; }); on('.ba button', b => { SO.back = b.dataset.v; }); on('.tg button', b => { SO[b.dataset.v] = !SO[b.dataset.v]; }); on('.pal button', b => { SO.color = b.dataset.c; });
  const pc = el.querySelector('.pal input'); if (pc) { pc.oninput = () => { SO.color = pc.value; }; pc.onchange = kept; }
  el.querySelectorAll('input[type=range]').forEach(r => { r.oninput = () => { SO[r.dataset.k] = +r.value; r.nextElementSibling.textContent = r.value; label(); }; r.onchange = kept; }); label();
  el.scrollTop = top; el.querySelectorAll('.row').forEach((r, i) => { if (keep[i]) r.scrollLeft = keep[i]; });
}
$('storyDo').onclick = async () => {
  if (made) return handOver(made, $('storyDo'), () => { $('storyDo').disabled = false; });
  const run = ++storyRun, stopped = () => run !== storyRun, base = SP.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'story', vid = storyKind === 'video', wasPaused = paused, tell = v => { if (!stopped()) $('storyDo').textContent = `Making it, ${Math.round(v * 100)}%`; };
  $('storyDo').disabled = true; $('storyOpts').hidden = true; paused = true; $('storyNote').textContent = 'Keep Swipely open until this finishes.'; let lock = null; try { lock = await navigator.wakeLock?.request('screen'); } catch {}
  try {
    await loadFonts(); SP.els.forEach(e => e.type === 'text' && layoutText(e)); const r = await (vid ? storyVideo : storyPictures)(SP, { ...SO }, tell, stopped); if (!r || stopped()) return;
    made = [r].flat().map((blob, i, a) => ({ blob, url: URL.createObjectURL(blob), name: `${base}-story${a.length > 1 ? '-' + String(i + 1).padStart(2, '0') : ''}.${{ 'video/mp4': 'mp4', 'video/webm': 'webm' }[blob.type] || 'jpg'}` }));
    $('storyOut').replaceChildren(...made.map(m => { const d = document.createElement('div'), x = document.createElement(vid ? 'video' : 'img'); x.src = m.url; if (vid) Object.assign(x, { controls: true, loop: true, muted: true, playsInline: true, autoplay: !wasPaused }); else x.alt = 'Story picture'; d.append(x); return d; }));
    $('sv').hidden = true; $('storyOut').hidden = false; $('storyDo').textContent = vid ? 'Share or save video' : `Share or save ${plural(made.length, 'picture')}`; $('storyNote').textContent = 'Pick Instagram in the share menu, or save it and add it to your Story.';
  } catch (e) { if (!stopped()) { $('storyOpts').hidden = false; storyPanel(); $('storyNote').textContent = `The ${vid ? 'video' : 'export'} stopped. ${e.message || 'Try fewer slides'}.`; } }
  finally { full.clear(); lock?.release?.().catch(() => {}); if (!stopped()) $('storyDo').disabled = false; paused = wasPaused; }
};

/* ---------- installed app and offline use, only outside Claude ---------- */
if (window.top === window && location.protocol.startsWith('http')) {
  document.head.insertAdjacentHTML('beforeend', '<link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icon-180.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Swipely">');
  navigator.serviceWorker?.register('sw.js').catch(() => {});
  let hid = false; try { hid = localStorage.getItem('swipely-tip'); } catch {}
  if (!hid && !matchMedia('(display-mode:standalone)').matches && !navigator.standalone && /iPhone|iPad/.test(navigator.userAgent)) { $('tip').hidden = false; $('tipX').onclick = () => { $('tip').hidden = true; try { localStorage.setItem('swipely-tip', 1); } catch {} }; }
}

/* ---------- start ---------- */
async function start(d) {
  const reel = () => { const p = sampleProject(TEMPLATES.find(t => t.n === 'Taped in')), n = p.slides.length, w = innerWidth < 700 ? 330 : 420; const s = document.createElement('div'); s.id = 'strip0'; s.append(thumb(p, 0, w, n)); // the strip, with its cut lines and slide numbers
    s.insertAdjacentHTML('beforeend', p.slides.map((_, i) => i ? `<i style="left:${i / n * 100}%"></i>` : '').join('') + `<ol>${p.slides.map((_, i) => `<li>Slide ${i + 1}</li>`).join('')}</ol>`); $('reel').replaceChildren(s); };
  reel(); drawTemplates();
  loadFonts().then(() => { reel(); drawTemplates(); });
  await store.open(); if (store.broken) toast('This browser will not store projects. Export your slides before you close it.', 6000);
  if (d?.p) openEditor(d.p);
  await drawRecent();
  if (!P) try { const used = new Set((await store.all('projects')).flatMap(p => [...p.els.map(e => e.img), ...(p.auto?.imgs || []).map(i => i.id)])); for (const id of await store.keys('images')) if (!used.has(id) && !previews.has(id)) await store.del('images', id); } catch {}
}
window.claude?.hot?.snapshot(() => ({ p: P }));
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start({});
}
