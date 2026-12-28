// Made-up songs and drawn covers, so the app can be tried before Spotify is connected.
const svg = body => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">${body}</svg>`);
const rings = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');

const songs = [
  ['Low Tide Radio', 'Harbor Static', 214, svg(
    `<rect width="640" height="640" fill="#d8472b"/><circle cx="320" cy="300" r="170" fill="#ffd27a"/>` +
    rings(7, i => `<rect y="${330 + i * 46}" width="640" height="${12 + i * 5}" fill="#7a1f1a"/>`))],
  ['Ferry Lights at Midnight', 'Nora Quill & the Ropewalkers', 187, svg(
    `<rect width="640" height="640" fill="#17357d"/>` +
    rings(9, i => `<rect x="${40 + i * 64}" y="${90 + (i % 3) * 40}" width="26" height="${420 - (i % 4) * 70}" fill="${i % 2 ? '#f4b6c8' : '#3f74e0'}"/>`))],
  ['Evergreen', 'Switchback', 243, svg(
    `<rect width="640" height="640" fill="#0f6b4f"/>` +
    rings(5, i => `<path d="M320 ${40 + i * 90} L${540 - i * 10} ${260 + i * 90} H${100 + i * 10} Z" fill="${['#0a4635', '#17946b', '#0a4635', '#17946b', '#f1e36b'][i]}"/>`))],
  ['A Very Long Drive Home Through the Rain', 'Glovebox', 268, svg(
    `<rect width="640" height="640" fill="#5a2a82"/>` +
    rings(8, i => `<circle cx="320" cy="320" r="${300 - i * 38}" fill="${i % 2 ? '#5a2a82' : '#ff9d5c'}"/>`))],
  ['Gravel', 'Dial Tone Club', 156, svg(
    `<rect width="640" height="640" fill="#e9e4da"/>` +
    rings(36, i => `<rect x="${50 + (i % 6) * 92}" y="${50 + Math.floor(i / 6) * 92}" width="${30 + (i * 7) % 46}" height="${30 + (i * 11) % 46}" fill="#26241f"/>`))],
].map(([title, artist, s, art], i) => ({ uri: 'demo:' + i, title, artist, dur: s * 1000, art, thumb: art }));

let i = 0, base = 72000, since = Date.now(), playing = true, device = 'Desk speaker', context = '0', mixed = false;
const saved = new Set(['demo:0']);
const pos = () => base + (playing ? Date.now() - since : 0);
const at = ms => { base = ms; since = Date.now(); };
const go = n => { i = (n + songs.length) % songs.length; at(0); playing = true; };

export const demo = {
  live: false,
  async state() { if (pos() >= songs[i].dur) go(i + 1); return { ...songs[i], pos: pos(), playing, device, context, shuffle: mixed, no: {} }; },
  async play() { if (!playing) { since = Date.now(); playing = true; } },
  async pause() { base = pos(); playing = false; },
  async next() { go(i + (mixed ? 1 + Math.floor(Math.random() * (songs.length - 1)) : 1)); },
  async shuffle(on) { mixed = on; },
  async prev() { pos() > 3000 ? at(0) : go(i - 1); },
  async seek(ms) { at(ms); },
  async isSaved(uri) { return saved.has(uri); },
  async save(uri, on) { on ? saved.add(uri) : saved.delete(uri); },
  async queue() { return songs.map((_, k) => songs[(i + 1 + k) % songs.length]).slice(0, -1); },
  async playlists() {
    return [['Morning shift', 1], ['Weight room', 3], ['Highway 101', 2], ['Homework, no words', 4], ['Everything loud', 0]]
      .map(([title, k]) => ({ uri: String(k), title, sub: 'Demo playlist', art: songs[k].art }));
  },
  async playList(uri) { context = uri; go(Number(uri)); },
  async devices() { return ['Desk speaker', 'iPhone', 'MacBook'].map(d => ({ id: d, title: d, sub: d === device ? 'Playing here' : 'Demo device' })); },
  async moveTo(id) { device = id; },
};
