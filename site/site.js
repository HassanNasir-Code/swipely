/* The page's own behaviour. The Story preview is drawn by drawStory() from the app. */
{
const $ = id => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion:reduce)');

/* The strip separates into slides as the reader scrolls. */
const strip = $('strip');
const cut = () => strip.style.setProperty('--cut', calm.matches ? 1 : Math.min(1, Math.max(0, (scrollY - 30) / (innerHeight * .32))).toFixed(3));
addEventListener('scroll', cut, { passive: true }); addEventListener('resize', cut); cut();
for (const s of [strip, ...document.querySelectorAll('.lane')]) { // drag with a mouse; touch already scrolls
  let from = null;
  s.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0) { from = [e.clientX, s.scrollLeft]; s.classList.add('held'); e.preventDefault(); s.focus({ preventScroll: true }); } });
  addEventListener('pointermove', e => { if (from) s.scrollLeft = from[1] - (e.clientX - from[0]); });
  addEventListener('pointerup', () => { from = null; s.classList.remove('held'); });
}

/* Templates */
const T = [['Golden hour', 1344, 5], ['Cinema', 945, 3], ['Long weekend', 1792, 8], ['Birthday', 1344, 6], ['Zine', 1680, 5], ['Postage paid', 1344, 6], ['The big number', 1680, 15],
  ['Four seasons', 1792, 12], ['Tickets', 1344, 3], ['Contact sheet', 1344, 18], ['Loud weekend', 1344, 5], ['Arches', 1344, 4], ['School notes', 1344, 6], ['Taped in', 1792, 9]];
const card = ([n, w, k]) => `<li><img loading="lazy" src="img/t-${n.toLowerCase().replace(/ /g, '-')}.webp" width="${w}" height="560" alt="${n} template with sample pictures">${n}<small>${k} photos</small></li>`;
$('lane1').innerHTML = T.slice(0, 7).map(card).join(''); $('lane2').innerHTML = T.slice(7).map(card).join('');

/* Guide */
const STEPS = [
  ['g-style', 'Choose your photos', 'Tap Start with photos and pick up to 100. Then pick a shape and one of five styles. Each style shows your own photos before you choose it.', 'Style picker with 12 photos ready'],
  ['g-layout', 'Find a layout you like', 'Swipely builds the whole carousel and puts tall photos in tall frames. Tap Try another layout until one looks right.', 'Editor with a finished scrapbook layout'],
  ['g-edit', 'Change what you want', 'Tap a photo to filter, crop, swap or frame it. Add text, stickers and backgrounds from the bottom bar. Undo takes back any step.', 'Editor with a filter on the selected photo'],
  ['g-export', 'Say where it is going', 'Tap Export. Choose Story video, Story pictures, or Carousel post for the separate slides.', 'Export choices'],
  ['g-story', 'Set the scroll and share', 'Pick a scroll style, then set its speed, size and background. When the video is ready, share it to Instagram or save it to your phone.', 'Story video settings with a preview'],
];
$('steps').innerHTML = STEPS.map(([f, h, p, a], i) => `<li><b>${i + 1}</b><div><h3>${h}</h3><p>${p}</p></div><img loading="lazy" src="img/${f}.webp" width="600" height="1298" alt="${a}"></li>`).join('');
$('held').innerHTML = STEPS.map(([f], i) => `<img ${i ? '' : 'class="on"'} src="img/${f}.webp" width="600" height="1298" alt="">`).join('');
const seen = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { const i = [...$('steps').children].indexOf(e.target); [...$('held').children].forEach((m, j) => m.classList.toggle('on', i === j)); } }), { rootMargin: '-49% 0px -49% 0px' });
[...$('steps').children].forEach(li => seen.observe(li));

/* Install */
const HOW = {
  iPhone: ['Open the GitHub page in Safari and tap the app link near the top.', 'Tap the Share button, then Add to Home Screen.', 'Open Swipely from your Home Screen. It now works without a connection.'],
  Android: ['Open the GitHub page in Chrome and tap the app link near the top.', 'Open the Chrome menu, then tap Add to Home screen.', 'Open Swipely from your Home screen. It now works without a connection.'],
  Computer: ['Open the GitHub page and click the app link near the top. The app runs in your browser.', 'In Chrome or Edge, click the install button in the address bar to give it its own window.', 'To run your own copy, download the code and start <code>python3 -m http.server 8000</code> in its folder.'],
};
const tabs = document.querySelector('.tabs'), show = k => { tabs.innerHTML = Object.keys(HOW).map(n => `<button role="tab" id="tab-${n}" aria-controls="how" aria-selected="${n === k}" tabindex="${n === k ? 0 : -1}">${n}</button>`).join(''); $('how').setAttribute('aria-labelledby', 'tab-' + k); $('how').innerHTML = HOW[k].map(s => `<li><span>${s}</span></li>`).join(''); };
tabs.onclick = e => { const k = e.target.id && e.target.textContent; if (k) { show(k); $('tab-' + k).focus(); } };
tabs.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; const L = Object.keys(HOW), k = L[(L.indexOf(e.target.textContent) + d + L.length) % L.length]; show(k); $('tab-' + k).focus(); };
show(/Android/.test(navigator.userAgent) ? 'Android' : /iPhone|iPad/.test(navigator.userAgent) || innerWidth < 700 ? 'iPhone' : 'Computer');

/* Story preview */
const cv = $('demo'), g = cv.getContext('2d'), N = 5, P = { format: '4:5', slides: Array.from({ length: N }, () => ({ c: '#b99873' })) };
const O = { ...STORY0, motion: 'swipe', sec: 1.8 }; let clock = 0, last = 0, going = !calm.matches, visible = false, pics = [], soft = [];
const pickMove = m => { O.motion = m; clock = 0; $('moves').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m)); paint(); };
$('moves').innerHTML = Object.entries(MOTIONS).map(([m, n]) => `<button data-m="${m}" aria-pressed="${m === O.motion}">${n}</button>`).join('');
$('moves').onclick = e => { if (e.target.dataset.m) { pickMove(e.target.dataset.m); if (!calm.matches) setGoing(true); } };
function paint() { if (!pics.length) return; const len = storyLength(N, O), t = Math.min(1, (clock % (len + .8)) / len); g.setTransform(.5, 0, 0, .5, 0, 0); drawStory(g, P, O, t, i => pics[i], i => soft[i]); }
function tick(now) { if (!going || !visible) { last = 0; return; } if (last) clock += Math.min(.1, (now - last) / 1000); last = now; paint(); requestAnimationFrame(tick); }
function setGoing(v) { const idle = !going || !visible; going = v; $('pause').textContent = v ? 'Pause' : 'Play'; if (v && visible && idle) requestAnimationFrame(tick); }
$('pause').onclick = () => setGoing(!going);
$('speed').oninput = e => { const f = clock / storyLength(N, O); O.sec = 3.6 - e.target.value; clock = f * storyLength(N, O); paint(); };
const near = new IntersectionObserver(([e]) => { const was = visible; visible = e.isIntersecting; if (visible && !was && going) requestAnimationFrame(tick); }); near.observe(cv);
Promise.all(Array.from({ length: N }, (_, i) => { const im = new Image(); im.src = `img/demo-${i + 1}.webp`; return im.decode().then(() => im); })).then(L => { pics = L; soft = L.map(soften); paint(); }).catch(() => {});
}
