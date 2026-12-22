// Spotify login (PKCE, so no secret is needed) and picking covers from your listening.
export const REDIRECT = 'com.lucas.albumhands://callback';
const ACCOUNTS = 'https://accounts.spotify.com', API = 'https://api.spotify.com/v1';
const SCOPES = 'user-top-read user-read-recently-played';
const WEEK = 7 * 24 * 60 * 60 * 1000;

/**
 * Your most played artists of the last 7 days, one album each, most played first.
 * Spotify only shares your last 50 plays, so gaps are filled from your top songs of the last 4 weeks.
 */
export function pickCovers(recent, top, now, max = 8) {
  const artists = new Map();
  const count = (track, from) => {
    const artist = track?.artists?.[0], album = track?.album;
    if (!artist?.id || !album?.id || !album.images?.length) return;
    let a = artists.get(artist.id);
    if (!a) artists.set(artist.id, a = { name: artist.name, plays: 0, from, albums: new Map() });
    if (a.from !== from) return;
    a.plays++;
    const b = a.albums.get(album.id) ?? { album, plays: 0 };
    b.plays++; a.albums.set(album.id, b);
  };
  for (const item of recent) if (now - Date.parse(item.played_at) <= WEEK) count(item.track, 'week');
  for (const track of top) count(track, 'month');

  const rank = from => [...artists.values()].filter(a => a.from === from).sort((a, b) => b.plays - a.plays);
  const seen = new Set(), out = [];
  // Weekly artists go by plays; the fill-ins keep Spotify's own top-song order.
  const month = [...artists.values()].filter(a => a.from === 'month');
  for (const a of [...rank('week'), ...month]) {
    const best = [...a.albums.values()].sort((x, y) => y.plays - x.plays).find(x => !seen.has(x.album.id));
    if (!best) continue;
    seen.add(best.album.id);
    out.push({
      artist: a.name, album: best.album.name, image: best.album.images[0].url,
      link: best.album.external_urls?.spotify ?? 'https://open.spotify.com/album/' + best.album.id, from: a.from,
    });
    if (out.length === max) break;
  }
  return out;
}

const get = k => localStorage.getItem('spotify.' + k);
const put = (k, v) => v == null ? localStorage.removeItem('spotify.' + k) : localStorage.setItem('spotify.' + k, v);
const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = n => b64(crypto.getRandomValues(new Uint8Array(n)));

export const clientId = () => get('client');
export const connected = () => !!get('refresh');

export function signOut() { for (const k of ['refresh', 'access', 'expires', 'verifier', 'state']) put(k, null); }

/** Returns the Spotify page to send the person to. */
export async function loginUrl(id) {
  if (!/^[0-9a-f]{32}$/i.test(id)) throw new Error('That doesn\'t look like a Client ID. It should be 32 letters and numbers.');
  const verifier = random(64), state = random(16);
  put('client', id); put('verifier', verifier); put('state', state);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return ACCOUNTS + '/authorize?' + new URLSearchParams({
    client_id: id, response_type: 'code', redirect_uri: REDIRECT, scope: SCOPES, state,
    code_challenge_method: 'S256', code_challenge: b64(new Uint8Array(hash)),
  });
}

async function requestToken(body) {
  const r = await fetch(ACCOUNTS + '/api/token', { method: 'POST', body: new URLSearchParams({ client_id: get('client'), ...body }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (j.error === 'invalid_grant') { signOut(); throw new Error('Spotify ended the session. Connect again.'); }
    throw new Error('Spotify login failed: ' + (j.error_description ?? j.error ?? r.status));
  }
  put('access', j.access_token); put('expires', Date.now() + (j.expires_in - 60) * 1000);
  if (j.refresh_token) put('refresh', j.refresh_token);
}

/** Handles the link Spotify opens when login finishes. */
export async function finishLogin(link) {
  const q = new URLSearchParams(link.split('?')[1]?.split('#')[0]);
  const expected = get('state'), verifier = get('verifier');
  if (!expected || q.get('state') !== expected) throw new Error('That login link has expired. Connect again.');
  put('state', null); put('verifier', null);
  if (q.get('error')) throw new Error(q.get('error') === 'access_denied' ? 'Spotify access was cancelled.' : 'Spotify said: ' + q.get('error'));
  await requestToken({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: REDIRECT, code_verifier: verifier });
}

async function api(path) {
  if (!get('access') || Date.now() > Number(get('expires')))
    await requestToken({ grant_type: 'refresh_token', refresh_token: get('refresh') });
  const r = await fetch(API + path, { headers: { Authorization: 'Bearer ' + get('access') } });
  if (r.ok) return r.json();
  if (r.status === 401) { put('access', null); throw new Error('Spotify needs you to try again.'); }
  if (r.status === 403) throw new Error('Spotify refused. Check that your account is listed under User Management in your Spotify app.');
  if (r.status === 429) throw new Error('Too many requests to Spotify. Wait a minute, then refresh.');
  throw new Error('Spotify had a problem (' + r.status + ').');
}

export async function weeklyCovers() {
  const recent = await api('/me/player/recently-played?limit=50');
  const top = await api('/me/top/tracks?time_range=short_term&limit=50');
  return pickCovers(recent.items ?? [], top.items ?? [], Date.now());
}
