// Everything that talks to Spotify. demo.js has the same methods with made-up songs,
// so the screen code in app.js never needs to know which one it is using.

// Tells Spotify which app is asking. This is public by design; the Client Secret is the private one and is never used here.
const CLIENT_ID = 'c121caf9af0d4ac6b89be4e401c11f81';
const API = 'https://api.spotify.com/v1';
const AUTH = 'https://accounts.spotify.com';
const SCOPES = [
  'user-read-playback-state', 'user-read-currently-playing', 'user-modify-playback-state',
  'user-library-read', 'user-library-modify', 'playlist-read-private', 'playlist-read-collaborative',
].join(' ');

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('desk.' + k)); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem('desk.' + k) : localStorage.setItem('desk.' + k, JSON.stringify(v)); } catch {} },
};

export const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, '');
export const isConnected = () => !!store.get('token');
export const disconnect = () => store.set('token', null);

const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = n => b64(crypto.getRandomValues(new Uint8Array(n)));

export async function connect() {
  const verifier = random(64), state = random(16);
  store.set('login', { verifier, state });
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  location.assign(AUTH + '/authorize?' + new URLSearchParams({
    client_id: CLIENT_ID, response_type: 'code', redirect_uri: redirectUri(), scope: SCOPES,
    state, code_challenge_method: 'S256', code_challenge: b64(new Uint8Array(hash)),
  }));
}

// Runs at startup. Returns null if this isn't a return from Spotify's login page.
export async function finishLogin() {
  const q = new URLSearchParams(location.search);
  if (!q.has('state') || !(q.has('code') || q.has('error'))) return null;
  const login = store.get('login');
  store.set('login', null);
  history.replaceState(null, '', redirectUri());
  if (q.has('error')) return { ok: false, message: 'Spotify login was cancelled.' };
  if (!login || login.state !== q.get('state')) return { ok: false, message: "Login didn't match this app. Tap Connect again." };
  try {
    await tokenRequest({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: redirectUri(), code_verifier: login.verifier });
    return { ok: true, message: 'Connected to Spotify.' };
  } catch { return { ok: false, message: "Spotify didn't finish the login. Try again." }; }
}

async function tokenRequest(fields) {
  const res = await fetch(AUTH + '/api/token', { method: 'POST', signal: AbortSignal.timeout?.(10000), body: new URLSearchParams({ client_id: CLIENT_ID, ...fields }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'token'), { status: res.status, reason: data.error });
  const old = store.get('token') || {};
  store.set('token', { access: data.access_token, refresh: data.refresh_token || old.refresh, until: Date.now() + data.expires_in * 1000 });
}

let refreshing = null;
async function accessToken(force) {
  const t = store.get('token');
  if (!t) throw Object.assign(new Error('Not connected'), { code: 'LOGIN' });
  if (!force && t.until - Date.now() > 60000) return t.access;
  refreshing ??= tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh }).finally(() => { refreshing = null; });
  try { await refreshing; } catch (e) {
    if (e.reason === 'invalid_grant') { disconnect(); throw Object.assign(new Error('Your Spotify login expired.'), { code: 'LOGIN' }); }
    throw e;
  }
  return store.get('token').access;
}

let waitUntil = 0, pause = 30; // set when Spotify says we're asking too often
async function call(method, path, body, retry = true) {
  if (Date.now() < waitUntil) throw Object.assign(new Error('Spotify asked for a short break. It will catch up by itself.'), { code: 'WAIT' });
  const res = await fetch(API + path, {
    method, signal: AbortSignal.timeout?.(10000), // never hang on a bad connection
    headers: { Authorization: 'Bearer ' + await accessToken(), ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  if (res.status === 401 && retry) { await accessToken(true); return call(method, path, body, false); }
  if (res.status === 429) {
    waitUntil = Date.now() + (Number(res.headers.get('Retry-After')) || pause) * 1000;
    pause = Math.min(pause * 2, 600); // wait longer each time it happens in a row
    throw Object.assign(new Error('Spotify asked for a short break. It will catch up by itself.'), { code: 'WAIT' });
  }
  if (res.ok) pause = 30;
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch {}
  if (!res.ok) {
    const e = data?.error || {};
    let message = e.message || 'Spotify error ' + res.status;
    if (res.status === 404 && path.startsWith('/me/player')) message = 'Pick a device to play on.';
    else if (e.reason === 'PREMIUM_REQUIRED') message = 'This needs Spotify Premium.';
    else if (res.status === 403 && path.startsWith('/me/player')) message = "Spotify doesn't allow that right now.";
    throw Object.assign(new Error(message), { status: res.status, code: res.status === 404 && path.startsWith('/me/player') ? 'DEVICE' : undefined });
  }
  return data;
}

const biggest = images => images?.[0]?.url || '';
const smallest = images => images?.at(-1)?.url || '';
const track = t => ({
  uri: t.uri, title: t.name, dur: t.duration_ms,
  artist: t.artists ? t.artists.map(a => a.name).join(', ') : t.show?.name || '',
  art: biggest(t.album?.images || t.images), thumb: smallest(t.album?.images || t.images),
});

export const spotify = {
  live: true,
  async state() {
    const p = await call('GET', '/me/player?additional_types=track,episode');
    if (!p?.item) return null;
    return { ...track(p.item), pos: p.progress_ms || 0, playing: p.is_playing, device: p.device?.name || '', context: p.context?.uri || '', shuffle: !!p.shuffle_state, no: p.actions?.disallows || {} };
  },
  play: () => call('PUT', '/me/player/play'),
  pause: () => call('PUT', '/me/player/pause'),
  next: () => call('POST', '/me/player/next'),
  prev: () => call('POST', '/me/player/previous'),
  shuffle: on => call('PUT', '/me/player/shuffle?state=' + on),
  seek: ms => call('PUT', '/me/player/seek?position_ms=' + Math.round(ms)),
  isSaved: async uri => !!(await call('GET', '/me/library/contains?uris=' + encodeURIComponent(uri)))?.[0],
  save: (uri, on) => call(on ? 'PUT' : 'DELETE', '/me/library?uris=' + encodeURIComponent(uri)),
  queue: async () => ((await call('GET', '/me/player/queue'))?.queue || []).filter(Boolean).map(track),
  async playlists() {
    const out = [];
    for (let offset = 0; offset < 200; offset += 50) {
      const page = await call('GET', `/me/playlists?limit=50&offset=${offset}`);
      out.push(...page.items.filter(Boolean).map(p => ({
        uri: p.uri, title: p.name, sub: p.owner?.display_name || '', art: biggest(p.images),
      })));
      if (!page.next) break;
    }
    return out;
  },
  playList: (uri, device) => call('PUT', '/me/player/play' + (device ? '?device_id=' + encodeURIComponent(device) : ''), { context_uri: uri }),
  devices: async () => ((await call('GET', '/me/player/devices'))?.devices || []).filter(d => d.id && !d.is_restricted)
    .map(d => ({ id: d.id, title: d.name, sub: d.is_active ? 'Playing here' : d.type })),
  moveTo: id => call('PUT', '/me/player', { device_ids: [id], play: true }),
};
