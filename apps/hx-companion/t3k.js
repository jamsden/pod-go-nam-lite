// TONE3000 (https://www.tone3000.com/api, v1): pick a tone on TONE3000 and bring its NAM A2 Lite captures into the
// app. Everything with a key or token stays in this (main) process: the page gets tone details, model names and
// the downloaded .nam text, never the client ID or a token.
//
// Sign-in: OAuth 2.0 + PKCE as a public client, with the publishable client ID the owner typed into Settings
// (tone3000.json, safeStorage). Never the t3k_cs_ secret key. Each pick opens TONE3000's own tone picker
// (prompt=select_tone) in a small window inside the app (its own session, persist:t3k, so the sign-in is kept;
// sandboxed, no preload, no Node). TONE3000 sends it back to podgocompanion://t3k-callback with code, state and
// tone_id: the window catches that before it loads and closes. Google sign-in refuses embedded windows, so the app
// offers the system browser instead, with the same callback (the OS hands the link to the app: open-url, or
// second-instance on Windows). Tokens are kept with safeStorage (tone3000-session.json) for the downloads.
//
// TONE3000's terms (independent developer, free app): download only what the user asks for, no caching or bundling
// of captures, keep the creator and licence with each capture (tone3000-credits.json), show "Powered by TONE3000".
const { app, shell, safeStorage, net, BrowserWindow, dialog } = require('electron');
const crypto = require('crypto');
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

const BASE = 'https://www.tone3000.com';
const SCHEME = 'podgocompanion';
const REDIRECT = SCHEME + '://t3k-callback';
const WAIT_MS = 10 * 60 * 1000;
const MAX_NAM = 8 * 1024 * 1024;          // an A2 Lite .nam is a few hundred KB
const MAX_AVATAR = 512 * 1024;

const file = n => path.join(app.getPath('userData'), n);
function readEnc(n) {
  try {
    const j = JSON.parse(fs.readFileSync(file(n), 'utf8'));
    return j.enc ? safeStorage.decryptString(Buffer.from(j.enc, 'base64')) : null;
  } catch (e) { return null; }
}
function writeEnc(n, s) {
  fs.mkdirSync(path.dirname(file(n)), { recursive: true });
  fs.writeFileSync(file(n), JSON.stringify({ enc: safeStorage.encryptString(s).toString('base64') }), { mode: 0o600 });
}
// The app's TONE3000 client ID (publishable, never the t3k_cs_ secret). A release build carries it in
// t3k-client.json next to this file ({"clientId": "..."}, filled in by the owner, not in git); it wins. In a
// development copy (not packaged) the one typed into Settings is the fallback. Users only ever sign in.
const BUNDLED = path.join(__dirname, 't3k-client.json');
function bundledId() {
  try {
    const id = String(JSON.parse(fs.readFileSync(BUNDLED, 'utf8')).clientId || '').trim();
    return id && !/^t3k_cs_/i.test(id) ? id : null;
  } catch (e) { return null; }
}
const clientId = () => bundledId() || (app.isPackaged ? null : readEnc('tone3000.json'));
function status() {
  return { hasKey: !!clientId(), bundled: !!bundledId(), dev: !app.isPackaged, signedIn: !!session() };
}
function session() { try { return JSON.parse(readEnc('tone3000-session.json')); } catch (e) { return null; } }
function saveSession(t, old) {
  writeEnc('tone3000-session.json', JSON.stringify({
    access: t.access_token, refresh: t.refresh_token || (old && old.refresh) || null,
    expires: Date.now() + (Number(t.expires_in) > 0 ? Number(t.expires_in) : 3600) * 1000
  }));
}
function signOut() { try { fs.unlinkSync(file('tone3000-session.json')); } catch (e) { /* none */ } }
const b64url = b => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function tokenPost(body) {
  const r = await net.fetch(BASE + '/api/v1/oauth/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString()
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) {
    const e = new Error('TONE3000 sign-in failed (' + (j.error || ('HTTP ' + r.status)) + ').');
    e.code = j.error; throw e;
  }
  return j;
}
async function accessToken(force) {
  const s = session();
  if (!s || !s.access) throw new Error('Not signed in to TONE3000. Pick a tone again to sign in.');
  if (!force && Date.now() < s.expires - 60000) return s.access;
  if (!s.refresh) { signOut(); throw new Error('Your TONE3000 sign-in has expired. Pick a tone again to sign in.'); }
  try {
    const t = await tokenPost({ grant_type: 'refresh_token', refresh_token: s.refresh, client_id: clientId() || '' });
    saveSession(t, s); return t.access_token;
  } catch (e) {
    if (e.code === 'invalid_grant') signOut();
    throw new Error('Your TONE3000 sign-in has expired. Pick a tone again to sign in.');
  }
}
// GET with the Bearer token; one refresh and retry on 401
async function authed(url) {
  let r = await net.fetch(url, { headers: { Authorization: 'Bearer ' + await accessToken(false) } });
  if (r.status === 401) r = await net.fetch(url, { headers: { Authorization: 'Bearer ' + await accessToken(true) } });
  return r;
}
async function apiJson(p) {
  const r = await authed(BASE + p);
  if (r.status === 404) throw new Error('TONE3000 couldn\'t find that tone (deleted?).');
  if (r.status === 403) throw new Error('That tone is private on TONE3000.');
  if (r.status === 429) throw new Error('TONE3000 is busy (too many requests). Wait a minute and try again.');
  if (!r.ok) throw new Error('TONE3000 answered HTTP ' + r.status + '.');
  return r.json();
}

// ---- the deep link back from the browser
let pending = null;
function callback(url) {
  let u;
  try { u = new URL(url); } catch (e) { return; }
  if (u.protocol !== SCHEME + ':' || !pending) return;
  const q = Object.fromEntries(u.searchParams.entries());
  if (q.state !== pending.state) return;                // not ours: ignore it
  const p = pending; pending = null; clearTimeout(p.timer);
  p.resolve(q);
}
function register() {
  if (process.defaultApp) {                             // `electron .` while developing
    if (process.argv.length >= 2) app.setAsDefaultProtocolClient(SCHEME, process.execPath, [path.resolve(process.argv[1])]);
  } else app.setAsDefaultProtocolClient(SCHEME);
}

// Pictures (avatars, tone images) as data: URLs for the page (its CSP allows no remote images). Held in memory for
// this run only, never written to disk. Only URLs TONE3000 itself gave us (this run, or kept with a slot's credit).
const MAX_IMAGE = 2 * 1024 * 1024;
const pics = new Map(), seen = new Set();
async function imageData(url, max) {
  try {
    if (!url || !/^https:\/\//.test(url)) return null;
    if (pics.has(url)) return pics.get(url);
    const r = await net.fetch(url);
    const type = (r.headers.get('content-type') || '').split(';')[0];
    if (!r.ok || !/^image\/(png|jpeg|gif|webp)$/.test(type)) return null;
    const b = Buffer.from(await r.arrayBuffer());
    const d = b.length > (max || MAX_IMAGE) ? null : 'data:' + type + ';base64,' + b.toString('base64');
    if (pics.size > 300) pics.delete(pics.keys().next().value);
    pics.set(url, d);
    return d;
  } catch (e) { return null; }
}
const avatarData = url => imageData(url, MAX_AVATAR);
const firstImage = t => (Array.isArray(t.images) ? t.images.find(u => typeof u === 'string' && /^https:\/\//.test(u)) : null) || null;
// a page asks for a picture by URL: only one TONE3000 gave us
async function image(url) {
  url = String(url || '');
  if (!seen.has(url) && !Object.values(credits()).some(c => c.image === url)) return null;
  return imageData(url);
}
// a tone as the page sees it (no token in its link)
async function toneOut(tone, withImage) {
  const u = tone.user || {}, img = firstImage(tone);
  if (img) seen.add(img);
  return {
    id: tone.id, title: tone.title || '', gear: tone.gear || '', format: tone.format || '', license: tone.license || '',
    description: typeof tone.description === 'string' ? tone.description.slice(0, 2000) : '',
    url: typeof tone.url === 'string' ? tone.url.replace(/\?token=.*$/, '') : BASE,
    creator: u.display_name || u.username || '', username: u.username || '', creatorUrl: u.url || null,
    avatar: await avatarData(u.avatar_url), imageUrl: img, image: withImage && img ? await imageData(img) : null
  };
}
// a tone's details and its A2 models (for the tone card)
async function toneDetails(toneId) {
  if (!/^\d+$/.test(String(toneId))) throw new Error('Bad tone id.');
  const tone = await apiJson('/api/v1/tones/' + toneId);
  const list = await apiJson('/api/v1/models?tone_id=' + toneId + '&architecture=2&page_size=100');
  return {
    tone: await toneOut(tone, true),
    models: (list.data || []).map(m => ({ id: m.id, name: m.name || ('Model ' + m.id), size: m.size || '' }))
  };
}
// the signed-in TONE3000 user (name and avatar, shown on the tone list)
async function me() {
  const u = await apiJson('/api/v1/user');
  return { username: u.username || '', name: u.display_name || u.username || '', avatar: await avatarData(u.avatar_url), url: u.url || null };
}
// the user's own lists: favorited, created or downloaded; NAM tones only
async function list(kind, page) {
  if (!/^(favorited|created|downloaded)$/.test(kind)) throw new Error('Bad list.');
  page = Math.max(1, Math.min(1000, parseInt(page, 10) || 1));
  const j = await apiJson('/api/v1/tones/' + kind + '?page=' + page + '&page_size=24');
  const all = (j.data || []).filter(t => /^nam$/i.test(String(t.format || '')));
  const tones = [];
  for (let i = 0; i < all.length; i += 6) tones.push(...await Promise.all(all.slice(i, i + 6).map(t => toneOut(t, true))));
  return { tones, page: j.page || page, pages: j.total_pages || 1, total: j.total || tones.length };
}

// The pick in a window inside the app. Resolves through callback(); closing the window cancels; a Google sign-in
// (or a page that won't load) offers the system browser with the same pending request.
function pickWindow(parent, authUrl) {
  const w = new BrowserWindow({
    parent: parent || undefined, modal: !!parent, width: 900, height: 700, title: 'TONE3000: pick a tone',
    autoHideMenuBar: true, backgroundColor: '#111216',
    webPreferences: { partition: 'persist:t3k', contextIsolation: true, sandbox: true, nodeIntegration: false }
  });
  const mine = pending;
  let offered = false;
  const catchBack = (e, url) => { if (String(url).startsWith(REDIRECT)) { e.preventDefault(); callback(url); if (!w.isDestroyed()) w.close(); } };
  w.webContents.on('will-redirect', catchBack);
  w.webContents.on('will-navigate', catchBack);
  w.webContents.on('will-frame-navigate', e => catchBack(e, e.url));
  // TONE3000 pages may open links in new windows: TONE3000 ones stay in this window, others go to the browser
  w.webContents.setWindowOpenHandler(({ url }) => {
    try { const u = new URL(url); if (/(^|\.)tone3000\.com$/.test(u.hostname)) w.loadURL(url); else if (u.protocol === 'https:') shell.openExternal(url); } catch (e) { /* bad */ }
    return { action: 'deny' };
  });
  const toBrowser = async why => {
    if (offered || pending !== mine) return;
    offered = true;
    if (app.getName && /Test Pilot/.test(app.getName())) {      // the browser's way back (podgocompanion://) belongs to the release
      await dialog.showMessageBox(w, { type: 'info', message: why, detail: 'Test Pilot can\'t sign in through your browser: that link opens the released HX-Companion. Sign in here with your email instead.' });
      offered = false; return;
    }
    const r = await dialog.showMessageBox(w, {
      type: 'question', buttons: ['Open in your browser instead', 'Stay here'], defaultId: 0, cancelId: 1,
      message: why, detail: 'TONE3000 opens in your normal browser; after you pick a tone it brings you back to the Companion.'
    });
    if (r.response !== 0 || pending !== mine) { offered = false; return; }
    mine.browser = true;
    if (!w.isDestroyed()) w.close();
    shell.openExternal(authUrl);
  };
  w.webContents.on('did-navigate', (_e, url) => {
    if (/^https:\/\/accounts\.google\.com\//.test(url)) toBrowser('Google sign-in doesn\'t work inside apps.');
  });
  w.webContents.on('did-fail-load', (_e, code, desc, url, isMain) => {
    if (isMain && code !== -3 && !String(url).startsWith(REDIRECT)) toBrowser('The TONE3000 page didn\'t load (' + desc + ').');
  });
  w.on('closed', () => {
    if (pending === mine && !mine.browser) { pending = null; clearTimeout(mine.timer); mine.resolve({ closed: true }); }
  });
  w.loadURL(authUrl);
  return w;
}

// Open TONE3000's tone picker and wait for the pick. -> {canceled} or {tone, models}
async function selectTone(parent, inBrowser) {
  const id = clientId();
  if (!id) throw new Error('Connect TONE3000: add your key in Settings.');
  if (pending) { const p = pending; pending = null; clearTimeout(p.timer); p.reject(new Error('Replaced by a new TONE3000 window.')); }
  const verifier = crypto.randomBytes(32).toString('hex');
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const state = crypto.randomBytes(16).toString('hex');
  const q = new URLSearchParams({
    client_id: id, redirect_uri: REDIRECT, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256',
    state, prompt: 'select_tone', format: 'nam', architecture: '2', gears: 'amp_amp-cab_pedal', menubar: 'true'
  });
  const back = await new Promise((resolve, reject) => {
    pending = { state, resolve, reject, timer: setTimeout(() => { pending = null; reject(new Error('No answer from TONE3000 within 10 minutes. Try again.')); }, WAIT_MS) };
    const authUrl = BASE + '/api/v1/oauth/authorize?' + q.toString();
    if (inBrowser || !BrowserWindow) {
      pending.browser = true;
      shell.openExternal(authUrl).catch(e => { if (pending) { clearTimeout(pending.timer); pending = null; } reject(e); });
    } else pickWindow(parent, authUrl);
  });
  if (back.closed) return { canceled: true };
  if (back.error) throw new Error(back.error === 'access_denied' ? 'TONE3000 access wasn\'t allowed.' : 'TONE3000 said: ' + back.error);
  if (back.code) saveSession(await tokenPost({ grant_type: 'authorization_code', code: back.code, code_verifier: verifier, redirect_uri: REDIRECT, client_id: id }), session());
  if (!back.tone_id) return { canceled: true };
  return toneDetails(String(back.tone_id));
}

// A .zip download, read in memory: its .nam entries -> [{name, text}] (stored or deflated; central directory).
function unzipNams(b) {
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (b.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('The download is a damaged ZIP.');
  const n = b.readUInt16LE(eocd + 10), out = [];
  let p = b.readUInt32LE(eocd + 16), total = 0;
  for (let k = 0; k < n; k++) {
    if (b.readUInt32LE(p) !== 0x02014b50) throw new Error('The download is a damaged ZIP.');
    const method = b.readUInt16LE(p + 10), csize = b.readUInt32LE(p + 20), usize = b.readUInt32LE(p + 24);
    const nl = b.readUInt16LE(p + 28), el = b.readUInt16LE(p + 30), cl = b.readUInt16LE(p + 32), lho = b.readUInt32LE(p + 42);
    const name = b.slice(p + 46, p + 46 + nl).toString('utf8');
    p += 46 + nl + el + cl;
    if (!/\.nam$/i.test(name) || /(^|\/)__MACOSX\//.test(name)) continue;
    if (usize > MAX_NAM || (total += usize) > 4 * MAX_NAM) throw new Error('The ZIP is too big to hold A2 Lite captures.');
    const start = lho + 30 + b.readUInt16LE(lho + 26) + b.readUInt16LE(lho + 28), data = b.slice(start, start + csize);
    const raw = method === 0 ? data : method === 8 ? zlib.inflateRawSync(data, { maxOutputLength: MAX_NAM }) : null;
    if (raw) out.push({ name: name.split('/').pop(), text: raw.toString('utf8') });
  }
  return out;
}
// The best .nam of several: one named "lite", else a SlimmableContainer (has every size), else the first.
function bestNam(list) {
  return list.find(e => /lite/i.test(e.name)) || list.find(e => /"architecture"\s*:\s*"SlimmableContainer"/.test(e.text)) || list[0];
}
let loggedOnce = false;

// One model's .nam, into memory only (nothing is written to disk). A ZIP is opened in memory.
async function download(modelId) {
  if (!/^\d+$/.test(String(modelId))) throw new Error('Bad model id.');
  const m = await apiJson('/api/v1/models/' + modelId);
  if (!m.model_url || !/^https:\/\//.test(m.model_url)) throw new Error('TONE3000 gave no download for that model.');
  const r = await authed(m.model_url);
  if (!r.ok) throw new Error('The download failed (HTTP ' + r.status + ').');
  const b = Buffer.from(await r.arrayBuffer());
  if (!loggedOnce) {                                    // what TONE3000 sends (no URL query, no token)
    loggedOnce = true;
    let host = ''; try { host = new URL(m.model_url).host; } catch (e) { /* none */ }
    console.log('[t3k] model download from ' + host + ': content-type ' + (r.headers.get('content-type') || '?') +
      ', ' + b.length + ' bytes, first bytes ' + b.slice(0, 8).toString('hex'));
  }
  const name = m.name || ('Model ' + m.id);
  if (b.length >= 4 && b.readUInt32LE(0) === 0x04034b50) {       // PK\x03\x04: a ZIP
    if (b.length > 4 * MAX_NAM) throw new Error('That ZIP is too big to hold A2 Lite captures.');
    const nams = unzipNams(b);
    if (!nams.length) throw new Error('The download is a ZIP with no .nam file in it.');
    return { name, text: bestNam(nams).text, zip: nams.length };
  }
  if (b.length > MAX_NAM) throw new Error('That file is too big to be an A2 Lite capture.');
  return { name, text: b.toString('utf8') };
}

// Who made the capture in each IR slot, as TONE3000's terms ask (kept, never the capture itself).
function credit(rec) {
  const f = file('tone3000-credits.json');
  let all = {};
  try { all = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { /* first one */ }
  const keep = ['toneId', 'modelId', 'model', 'title', 'creator', 'username', 'license', 'url', 'gear', 'format', 'image'];
  const r = {}; keep.forEach(k => { if (rec[k] !== undefined) r[k] = rec[k]; });
  r.added = new Date().toISOString();
  all[String(rec.slot)] = r;
  fs.writeFileSync(f, JSON.stringify(all, null, 1));
  return true;
}
function clearCredits() { try { fs.unlinkSync(file('tone3000-credits.json')); } catch (e) { /* none */ } return true; }
function credits() { try { return JSON.parse(fs.readFileSync(file('tone3000-credits.json'), 'utf8')); } catch (e) { return {}; } }

// only tone3000.com pages open from the app (tone pages, creator pages, the catalogue)
function openPage(url) {
  try { const u = new URL(url); if (u.protocol === 'https:' && /(^|\.)tone3000\.com$/.test(u.hostname)) return shell.openExternal(u.toString()); } catch (e) { /* bad */ }
  return Promise.resolve();
}

module.exports = { SCHEME, register, callback, selectTone, toneDetails, me, list, image, download, credit, credits, clearCredits, signOut, openPage, status,
  signedIn: () => !!session() };
