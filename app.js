import { spotify, connect, finishLogin, isConnected, disconnect } from './spotify.js';
import { demo } from './demo.js';

const $ = id => document.getElementById(id);
const stage = $('stage');
const preview = window.self !== window.top || /claude/.test(location.hostname); // hosted preview: Spotify login can't run there

/* ---------- Settings ---------- */
const defaults = { view: 'cover', color: 'cover', progress: 'bar', corner: 'clock', hours: '12', size: 'medium', side: 'left', paused: 'stay', dim: 'on' };
let set = { ...defaults };
try { const old = JSON.parse(localStorage.getItem('desk.look2')) || {}; for (const k in defaults) if (typeof old[k] === 'string') set[k] = old[k]; } catch {}
const saveSet = () => { try { localStorage.setItem('desk.look2', JSON.stringify(set)); } catch {} };

/* ---------- State ---------- */
let source = isConnected() ? spotify : demo;
let now = null;          // the song on screen
let stamp = 0;           // when now.pos was true
let saved = false, touchedSave = 0, pausedSince = 0, resting = false, awakeUntil = 0;
let version = 0, timer = 0;

const position = () => !now ? 0 : Math.min(now.dur, now.pos + (now.playing ? Date.now() - stamp : 0));
const clockText = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

/* ---------- Asking what's playing ---------- */
let asked = 0, misses = 0, blocked = false;
let expected = null; // what the last button press should lead to. Spotify often reports it a second late.
async function poll() {
  clearTimeout(timer);
  const mine = ++asked, at = version;
  const stale = () => mine !== asked || at !== version; // a newer check or button press has taken over
  let wait = 5000;
  try {
    const next = await source.state();
    if (stale()) return;
    misses = 0; blocked = false;
    if (expected && Date.now() < expected.until && !(next && expected.done(next))) wait = 700;
    else {
      expected = null;
      accept(next);
      if (!next?.playing) wait = 8000;
      else wait = Math.min(5000, Math.max(800, next.dur - next.pos + 600));
    }
  } catch (e) {
    if (stale()) return;
    wait = e.code === 'WAIT' ? 15000 : 8000;
    if (e.code === 'LOGIN') return fail(e);
    if (e.status === 403 && !blocked) { blocked = true; toast('Spotify blocked this account. Add its email under User Management in your Spotify developer app.', 9000); }
    if (e.code !== 'WAIT' && e.status !== 403 && ++misses % 8 === 2) toast("Can't reach Spotify. Trying again by itself.");
  }
  clearTimeout(timer);
  if (!document.hidden) timer = setTimeout(poll, wait);
}

const canSave = () => !!now && !now.uri.startsWith('spotify:local:'); // Spotify can't save files from your own computer
function accept(next) {
  const changed = next?.uri !== now?.uri;
  if (next?.playing) pausedSince = 0; else pausedSince ||= Date.now();
  now = next; stamp = Date.now();
  if (changed) {
    saved = false; showSong();
    if (now) {
      const uri = now.uri, before = touchedSave;
      if (canSave()) source.isSaved(uri).then(v => { if (now?.uri === uri && before === touchedSave) { saved = v; showButtons(); } }).catch(() => {});
    }
  }
  showButtons(); rest(); draw();
}

// Show the result right away, tell Spotify, then check what really happened.
async function command(fn, guess, done) {
  const mine = ++version; awakeUntil = Date.now() + 15000;
  clearTimeout(timer);
  expected = done ? { done, until: Date.now() + 6000 } : null;
  if (guess) { guess(); showButtons(); rest(); draw(); }
  try { await fn(); } catch (e) { if (mine === version) expected = null; fail(e); }
  if (mine !== version) return; // another button was pressed meanwhile; it will do the checking
  clearTimeout(timer); timer = setTimeout(poll, source.live ? 400 : 0);
}

function fail(e) {
  if (e.code === 'LOGIN') { source = isConnected() ? spotify : demo; now = null; expected = null; version++; toast(e.message + ' Connect again in settings.'); poll(); }
  else if (e.code === 'DEVICE') { toast(e.message); openDevices(); }
  else toast(/TypeError|TimeoutError|AbortError/.test(e.name) ? "Can't reach Spotify. Check your internet." : e.message);
}

let toastTimer;
function toast(text, ms = 3800) {
  const t = $('toast');
  t.textContent = text;
  if (t.showPopover) { if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); } // keeps it above open menus
  t.classList.add('on'); clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.remove('on'); t.hidePopover?.(); }, ms);
}

/* ---------- Drawing the screen ---------- */
function showSong() {
  $('title').textContent = now?.title || 'Nothing playing';
  $('artist').textContent = now ? now.artist : 'Start a song in Spotify';
  $('art').crossOrigin = 'anonymous';
  for (const id of ['art', 'mini']) {
    if (now?.art) $(id).src = now.art; else $(id).removeAttribute('src');
  }
  $('art').hidden = !now?.art;
  if (!now) paint(null);
  fit();
}
const isTalk = () => !!now?.uri.startsWith('spotify:episode:');
const shelf = () => isTalk() ? 'New Episodes' : 'Liked Songs';
function showButtons() {
  const on = !!now?.playing, no = now?.no || {};
  stage.toggleAttribute('data-paused', !on);
  $('b-play').querySelector('use').setAttribute('href', on ? '#i-pause' : '#i-play');
  $('b-play').setAttribute('aria-label', on ? 'Pause' : 'Play');
  $('b-save').setAttribute('aria-pressed', saved);
  $('b-save').setAttribute('aria-label', saved ? `Remove from ${shelf()}` : `Add to ${shelf()}`);
  $('b-save').querySelector('use').setAttribute('href', saved ? '#i-added' : '#i-add');
  $('b-save').disabled = !canSave(); $('b-shuffle').disabled = !now || no.toggling_shuffle;
  // Buttons Spotify doesn't allow right now are switched off
  const talk = isTalk();
  $('b-play').disabled = !!(on ? no.pausing : no.resuming);
  $('b-prev').disabled = !!(talk ? no.seeking : no.skipping_prev);
  $('b-next').disabled = !!(talk ? no.seeking : no.skipping_next);
  for (const [id, song, jumpBy] of [['prev', 'Previous song', 'Back 15 seconds'], ['next', 'Next song', 'Forward 15 seconds']]) {
    $('b-' + id).setAttribute('aria-label', talk ? jumpBy : song);
    $('b-' + id).querySelector('use').setAttribute('href', !talk ? '#i-' + id : id === 'prev' ? '#i-back15' : '#i-fwd15');
  }
  const page = now?.uri.match(/^spotify:(track|episode):(\w+)$/); // opens the song in Spotify
  $('b-spotify').href = !source.live ? 'https://open.spotify.com/' : /iPhone|iPad/.test(navigator.userAgent) ? (page ? now.uri : 'spotify:') : 'https://open.spotify.com/' + (page ? page[1] + '/' + page[2] : '');
  $('b-shuffle').setAttribute('aria-pressed', !!now?.shuffle);
}

function fit() { // one line if it nearly fits, otherwise shrink until it fits two
  const h = $('title'), scale = { small: .82, medium: 1, large: 1.2 }[set.size];
  document.documentElement.style.setProperty('--scale', scale);
  h.style.webkitLineClamp = 'unset';
  const used = $('scrub').offsetHeight + $('controls').offsetHeight + $('artist').offsetHeight;
  const box = getComputedStyle(stage), upright = matchMedia('(orientation:portrait)').matches;
  const room = upright // height left for the title once everything else has its minimum space
    ? stage.clientHeight - parseFloat(box.paddingTop) - parseFloat(box.paddingBottom) - $('panel').offsetHeight - document.querySelector('#info header').offsetHeight - used - 36
    : $('mid').clientHeight - used - 42;
  const full = Math.round((view() === 'clock' ? 27 : 38) * scale), lines = (px, n) => {
    h.style.setProperty('--title', px + 'px');
    return h.scrollHeight <= Math.min(room, px * (n * 1.12 + .16));
  };
  let px = full;
  while (px > full * .72 && !lines(px, 1)) px -= 1;
  if (!lines(px, 1)) px = full; else { h.style.webkitLineClamp = ''; return; }
  for (; px > 15; px -= 1) {
    if (lines(px, 2)) break;
  }
  h.style.webkitLineClamp = '';
}

const view = () => resting && set.paused === 'clock' ? 'clock' : set.view;
let shownView;
function rest() { // clock and dimming while the music is paused
  const quiet = !now?.playing && pausedSince && Date.now() > awakeUntil && !$('sheet').open;
  resting = !!quiet && Date.now() - pausedSince > 20000;
  $('dim').hidden = !(quiet && set.dim === 'on' && Date.now() - pausedSince > 90000);
  if (shownView !== view()) { shownView = stage.dataset.view = view(); showClock(); fit(); }
}

function showClock() {
  const d = new Date(), h = set.hours === '24' ? String(d.getHours()).padStart(2, '0') : String(d.getHours() % 12 || 12), m = String(d.getMinutes()).padStart(2, '0');
  $('hh').textContent = h; $('mm').textContent = m;
  $('face').style.translate = `${d.getMinutes() % 5 - 2}px ${d.getMinutes() % 3 - 1}px`; // tiny shift protects the screen from burn-in
  const date = d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  $('corner').textContent = set.corner === 'none' ? '' : set.corner === 'device' ? now?.device || '' : view() === 'clock' ? date : `${h}:${m}`;
}

const canvas = $('tuner'), pen = canvas.getContext('2d');
const PX = 7; // width of one second on the tuner
let needle = '#ffd27a';
function draw() {
  const ms = position(), dur = now?.dur || 0;
  $('t-now').textContent = clockText(ms); $('scrub').style.visibility = now ? '' : 'hidden';
  $('t-end').textContent = '-' + clockText(dur - Math.floor(ms / 1000) * 1000);
  $('scrub').setAttribute('aria-valuemax', Math.round(dur / 1000));
  $('scrub').setAttribute('aria-valuenow', Math.round(ms / 1000));
  $('scrub').setAttribute('aria-valuetext', `${clockText(ms)} of ${clockText(dur)}`);
  $('bar').querySelector('i').style.width = dur ? ms / dur * 100 + '%' : 0;
  if (set.progress !== 'tuner') return;
  const w = canvas.clientWidth, h = canvas.clientHeight, dpr = devicePixelRatio || 1;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  pen.setTransform(dpr, 0, 0, dpr, 0, 0); pen.clearRect(0, 0, w, h);
  const mid = w / 2, sec = ms / 1000, last = dur / 1000;
  pen.font = '600 13px ui-rounded, system-ui, sans-serif'; pen.textAlign = 'center'; pen.textBaseline = 'top';
  for (let s = Math.max(0, Math.ceil(sec - mid / PX)); s <= Math.min(last, sec + mid / PX); s++) {
    const x = mid + (s - sec) * PX, ten = s % 10 === 0;
    pen.fillStyle = s <= sec ? '#fff' : 'rgba(255,255,255,.42)';
    pen.fillRect(x - 1, h - (ten ? 28 : s % 5 ? 13 : 19), 2, ten ? 28 : s % 5 ? 13 : 19);
    if (s % 30 === 0 && Math.abs(x - mid) > 26 && x > 16 && x < w - 16) { pen.fillStyle = 'rgba(255,255,255,.78)'; pen.fillText(clockText(s * 1000), x, h - 48); }
  }
  pen.fillStyle = needle; pen.beginPath(); pen.roundRect(mid - 2, 0, 4, h, 2); pen.fill();
}

/* ---------- Colors from the cover ---------- */
const hsl = (r, g, b) => {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  if (!d) return [0, 0, l];
  const h = max === r ? (g - b) / d % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, d / (1 - Math.abs(2 * l - 1)), l];
};
const light = (h, s, l) => { // brightness as the eye sees it
  const f = n => { const k = (n + h / 30) % 12, c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
  return .2126 * f(0) + .7152 * f(8) + .0722 * f(4);
};
const css = (h, s, l) => `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;

function paint(img) {
  let main = [0, .1, .09], other = null;
  const fixed = { black: [0, 0, 0], red: [8, .75, .4], blue: [222, .7, .4], green: [160, .75, .3], purple: [275, .55, .4] }[set.color];
  if (img) try {
    const c = document.createElement('canvas'); c.width = c.height = 40;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, 40, 40);
    const data = x.getImageData(0, 0, 40, 40).data, bins = Array.from({ length: 24 }, () => [0, 0, 0, 0]);
    let color = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [h, s, l] = hsl(data[i], data[i + 1], data[i + 2]), weight = s * (1 - Math.abs(2 * l - 1)) + .0001;
      const b = bins[Math.floor(h / 15) % 24]; b[0] += weight; b[1] += h * weight; b[2] += s * weight; b[3] += l * weight; color += weight;
    }
    const avg = b => [b[1] / b[0], b[2] / b[0], b[3] / b[0]], fits = b => b[0] * (light(...avg(b)) < .3 ? 1 : .4), // bright colors turn muddy as a background
      order = bins.filter(b => b[0]).sort((a, b) => fits(b) - fits(a));
    if (color / 1600 > .06) {
      main = avg(order[0]);
      const far = order.slice(1).find(b => { const g = Math.abs(avg(b)[0] - main[0]); return Math.min(g, 360 - g) > 28 && b[0] > color * .05; });
      if (far) other = avg(far);
    }
  } catch {}
  let [h, s, l] = fixed || main;
  s = Math.min(s, .78); l = Math.min(l, .46);
  while (l > 0 && 1.05 / (light(h, s, l) + .05) < 6) l -= .01; // keep white text easy to read
  const back = light(h, s, l);
  let [nh, ns, nl] = other || [42, .95, .72];
  ns = Math.max(ns, .7); nl = Math.max(nl, .6);
  while (nl < .97 && (light(nh, ns, nl) + .05) / (back + .05) < 4) nl += .01;
  needle = css(nh, ns, nl);
  const root = document.documentElement.style;
  root.setProperty('--field', css(h, s, l));
  // The far corner leans a little toward the cover's second color, kept dark so it never turns muddy
  const lean = other ? Math.max(-22, Math.min(22, (other[0] - h + 540) % 360 - 180)) : 0;
  root.setProperty('--field2', fixed ? css(h, s, l * .45) : css((h + lean + 360) % 360, s * .85, l * .48));
  root.setProperty('--deep', css(h, s, set.color === 'black' ? .09 : l * .62));
  root.setProperty('--needle', needle);
  document.querySelector('meta[name=theme-color]').content = css(h, s, l);
  draw();
}
const repaint = () => paint($('art').hasAttribute('src') && $('art').naturalWidth ? $('art') : null);
$('art').addEventListener('load', repaint);
$('art').addEventListener('error', () => { // try once more in the simplest way; colors then stay neutral
  if ($('art').crossOrigin !== null && now?.art) { $('art').crossOrigin = null; $('art').src = now.art; } else { $('art').hidden = true; paint(null); }
});

/* ---------- Buttons and gestures ---------- */
const togglePlay = () => $('b-play').disabled ? 0 : now?.playing
  ? command(() => source.pause(), () => { now.pos = position(); stamp = Date.now(); now.no = {}; now.playing = false; pausedSince = Date.now(); }, n => !n.playing)
  : command(() => source.play(), () => { if (now) { now.no = {}; stamp = Date.now(); now.playing = true; pausedSince = 0; } }, n => n.playing);
const skip = d => { if (now?.no[d > 0 ? 'skipping_next' : 'skipping_prev']) return; const from = now?.uri, pos = position(); command(() => d > 0 ? source.next() : source.prev(), null, n => n.uri !== from || n.pos < Math.min(pos, 4000)); };
$('b-play').onclick = togglePlay;
$('b-next').onclick = () => isTalk() ? jump(15000) : skip(1);
$('b-prev').onclick = () => isTalk() ? jump(-15000) : skip(-1);
$('b-shuffle').onclick = () => {
  if (!now) return;
  const on = !now.shuffle;
  command(() => source.shuffle(on), () => { now.shuffle = on; }, n => n.shuffle === on);
};
$('b-save').onclick = async () => {
  if (!canSave()) return;
  const uri = now.uri, on = !saved;
  touchedSave++; saved = on; showButtons();
  try { await source.save(uri, on); toast(`${on ? 'Added to' : 'Removed from'} ${shelf()}`); }
  catch (e) { if (now?.uri === uri) { saved = !on; showButtons(); } fail(e); }
};

// Songs can't be scrubbed, per Spotify's design guidelines. Podcasts get 15-second jumps instead.
const jump = d => {
  if (!now || now.no.seeking) return;
  const ms = Math.max(0, Math.min(now.dur - 1000, position() + d));
  command(() => source.seek(ms), () => { now.pos = ms; stamp = Date.now(); }, n => Math.abs(n.pos - ms) < 7000);
};

let swipe = null;
$('panel').onpointerdown = e => { swipe = [e.clientX, e.clientY]; $('panel').setPointerCapture(e.pointerId); };
$('panel').onpointerup = e => {
  if (!swipe) return;
  const dx = e.clientX - swipe[0], dy = e.clientY - swipe[1]; swipe = null;
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) skip(dx < 0 ? 1 : -1);
  else if (Math.abs(dy) > 50) change('view', set.view === 'cover' ? 'clock' : 'cover');
};
$('panel').onpointercancel = () => { swipe = null; };
addEventListener('pointerdown', () => { awakeUntil = Date.now() + 15000; rest(); stayAwake(); }, true);

addEventListener('keydown', e => {
  if ($('sheet').open || e.target.tagName === 'INPUT') return;
  if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); togglePlay(); }
  if (e.key === 'ArrowRight') skip(1);
  if (e.key === 'ArrowLeft') skip(-1);
});

/* ---------- Panels: queue, playlists, devices, settings ---------- */
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
let sheetId = 0;
function openSheet(title, ...content) {
  $('sheet').classList.remove('wide');
  $('sheet-title').textContent = title; $('sheet-body').replaceChildren(...content); $('sheet-body').scrollTop = 0;
  if (!$('sheet').open) $('sheet').showModal();
  return ++sheetId;
}
const closeSheet = () => $('sheet').close();
$('b-close').onclick = closeSheet;
$('sheet').addEventListener('click', e => { if (e.target === $('sheet')) { const r = $('sheet').getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeSheet(); } });
const note = text => el('p', { className: 'note', textContent: text });
const row = (x, onclick) => {
  const pic = x.thumb ? el('img', { src: x.thumb, alt: '', loading: 'lazy' }) : x.id ? '' : el('span', { className: 'blank' });
  return el(onclick ? 'button' : 'div', { className: 'row', ...(onclick && { onclick }) }, pic, el('div', {}, el('b', { textContent: x.title }), el('small', { textContent: x.sub ?? x.artist })));
};
async function listSheet(title, load, empty, make) {
  const id = openSheet(title, note('Loading…'));
  try {
    const items = await load();
    if (id === sheetId) $('sheet-body').replaceChildren(...(items.length ? items.map(make) : [note(empty)]));
  } catch (e) { if (id === sheetId) $('sheet-body').replaceChildren(note(e.message)); }
}
$('b-queue').onclick = () => listSheet('Up next', () => source.queue(), 'Nothing is queued. Add songs in Spotify.', x => row(x));
const tile = p => {
  const on = now?.context === p.uri;
  const t = el('button', { className: 'tile', onclick: () => { closeSheet(); if (!on) startList(p); } },
    p.art ? el('img', { src: p.art, alt: '', loading: 'lazy' }) : el('span', { className: 'blank' }),
    el('b', { textContent: p.title }), el('small', { textContent: on ? 'Now playing' : p.sub }));
  t.setAttribute('aria-current', on);
  return t;
};
$('b-lists').onclick = async () => {
  const loading = listSheet('Playlists', () => source.playlists(), 'No playlists yet. Make one in Spotify.', tile);
  $('sheet').classList.add('wide');
  await loading;
};
function startList(p) {
  command(async () => {
    try { await source.playList(p.uri); }
    catch (e) { // nothing active: let him choose where to play it
      if (e.code !== 'DEVICE') throw e;
      openDevices(d => source.playList(p.uri, d.id));
    }
  }, null, n => n.context === p.uri);
}
function openDevices(action = d => source.moveTo(d.id)) {
  listSheet('Play on', () => source.devices(), 'No devices found. Open Spotify on your phone or computer, then try again.',
    d => row(d, () => { closeSheet(); command(() => action(d)); }));
}

const choices = [
  ['view', 'Main screen', [['cover', 'Album cover'], ['clock', 'Big clock']]],
  ['color', 'Color', [['cover', 'Cover'], ['black', 'Black'], ['red', '', '#a32a18'], ['blue', '', '#1f42ad'], ['green', '', '#138a5f'], ['purple', '', '#6b2e9e']]],
  ['progress', 'Song position', [['bar', 'Bar'], ['tuner', 'Radio tuner']]],
  ['size', 'Text size', [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']]],
  ['side', 'Cover side when horizontal', [['left', 'Left'], ['right', 'Right']]],
  ['corner', 'Corner', [['clock', 'Time'], ['device', 'Device name'], ['none', 'Nothing']]],
  ['hours', 'Clock', [['12', '12-hour'], ['24', '24-hour']]],
  ['paused', 'When music is paused', [['clock', 'Show big clock'], ['stay', 'Stay the same']]],
  ['dim', 'Dim after a while paused', [['on', 'On'], ['off', 'Off']]],
];
function change(key, value) { set[key] = value; saveSet(); apply(); }
function apply() {
  stage.dataset.progress = set.progress; stage.dataset.corner = set.corner;
  stage.toggleAttribute('data-flip', set.side === 'right');
  shownView = null; rest(); showClock(); repaint(); fit(); draw();
}
function settings() {
  const groups = choices.map(([key, name, opts]) => {
    const box = el('div', { className: 'opts' });
    for (const [value, label, swatch] of opts) {
      const b = el('button', { textContent: label, className: swatch ? 'sw' : '', onclick: () => { change(key, value); for (const o of box.children) o.setAttribute('aria-pressed', o === b); } });
      if (swatch) { b.style.background = swatch; b.setAttribute('aria-label', value); }
      b.setAttribute('aria-pressed', set[key] === value); box.append(b);
    }
    return el('fieldset', { className: 'set' }, el('legend', { textContent: name }), box);
  });
  openSheet('Settings', ...(source.live ? [...groups, account()] : [account(), ...groups]));
}
function account() {
  const box = el('fieldset', { className: 'set' }, el('legend', { textContent: 'Spotify' }));
  if (source.live) {
    box.append(
      el('button', { className: 'act', textContent: 'Choose device', onclick: () => openDevices() }),
      el('button', { className: 'act', textContent: 'Disconnect', onclick: () => { disconnect(); source = demo; version++; expected = null; now = null; closeSheet(); poll(); } }));
    return box;
  }
  if (preview) { box.append(el('button', { className: 'act', textContent: 'Copy my settings', onclick: () => {
    const text = 'My Desk player settings: ' + Object.entries(set).map(([k, v]) => `${k}=${v}`).join(', ');
    navigator.clipboard.writeText(text).then(() => toast('Copied. Paste it in the chat.'), () => box.append(el('code', { textContent: text })));
  } }), note('This is a preview with demo songs. Spotify connects once the app is on its own web address.')); return box; }
  box.append(
    note('Log in to see and control what you are playing.'),
    el('button', { className: 'act main', textContent: 'Connect Spotify', onclick: () => connect().catch(() => toast("Couldn't open the Spotify login. Try again.")) }));
  return box;
}
$('b-look').onclick = settings;

/* ---------- Keep the screen on ---------- */
let lock = null, asking = false;
async function stayAwake() {
  if (lock || asking || document.hidden || !navigator.wakeLock) return;
  asking = true;
  try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch {}
  asking = false;
}
document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(timer); else { stayAwake(); showClock(); poll(); } });

/* ---------- Start ---------- */
// An iPhone Home Screen app can be told its page is shorter than the screen it fills, which leaves a bar
// at the bottom. So the page is stretched to the real screen, and the icons sit just above its bottom edge.
function measure() {
  const root = document.documentElement, app = navigator.standalone || matchMedia('(display-mode:standalone)').matches;
  const tall = matchMedia('(orientation:portrait)').matches, phone = app && /iPhone|iPad/.test(navigator.userAgent);
  const full = phone ? Math.max(innerHeight, tall ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height)) : innerHeight;
  const strip = full - root.clientHeight;
  root.style.setProperty('--full', full + 'px');
  if (strip > 8) root.style.setProperty('--sab', Math.max(34, strip - 14) + 'px'); else root.style.removeProperty('--sab');
}
measure();
addEventListener('resize', () => { measure(); fit(); draw(); });
for (const ms of [300, 1200]) setTimeout(() => { measure(); fit(); }, ms); // iOS settles its sizes a moment after launch
setInterval(() => { if (!document.hidden && now?.playing) draw(); }, 100);
setInterval(() => { showClock(); rest(); }, 1000);
setInterval(stayAwake, 30000); // iOS can drop the request by itself
$('sheet-body').addEventListener('wheel', e => { // a mouse wheel moves the playlist shelf sideways
  const s = $('sheet-body');
  if (s.scrollWidth > s.clientWidth + 1 && !e.deltaX) { e.preventDefault(); s.scrollBy({ left: e.deltaY }); }
}, { passive: false });
document.fonts?.ready.then(() => { fit(); draw(); });
if ('serviceWorker' in navigator && !preview) navigator.serviceWorker.register('sw.js').catch(() => {});

apply(); showSong(); showButtons(); stayAwake();
const login = await finishLogin();
if (login) { source = isConnected() ? spotify : demo; toast(login.message); }
poll();
