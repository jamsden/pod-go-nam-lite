// Is there a newer HX-Companion? Asks GitHub's public release list for this project; nothing about the user, their unit or
// their presets is sent. It only looks: the user downloads and installs the new version from the release page themselves
// (the app isn't signed, so it can't replace itself safely).
// By itself it asks at most once a day, when the app opens, and only while the Settings switch is on. "Check now" always asks.
const fs = require('fs');

const REPO = 'tavishrox/pod-go-nam-lite', TAG = /^hx-companion-v(\d+)\.(\d+)\.(\d+)$/;   // the repo's other releases (firmware, MORF-X) don't count
const FEED = 'https://api.github.com/repos/' + REPO + '/releases?per_page=50';
const DAY = 24 * 60 * 60 * 1000, WAIT_MS = 10000;

const parts = v => { const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(v || '')); return m ? m.slice(1).map(Number) : null; };
function newer(a, b) {                      // is version a newer than b? A version it can't read is never newer
  const x = parts(a), y = parts(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}
// The newest published HX-Companion in GitHub's list: {version, title}, or null. Drafts and pre-releases are left out, and
// so is a release with no download for this system yet.
function newest(list, platform) {
  const ext = platform === 'win32' ? /\.exe$/i : platform === 'darwin' ? /\.dmg$/i : null;
  let best = null;
  for (const r of Array.isArray(list) ? list : []) {
    const m = r && !r.draft && !r.prerelease && TAG.exec(String(r.tag_name || ''));
    if (!m) continue;
    if (ext && !(r.assets || []).some(a => ext.test(String(a && a.name || '')))) continue;
    const version = m.slice(1).join('.');
    if (best && !newer(version, best.version)) continue;
    const title = String(r.name || ''), at = title.indexOf(': ');
    best = { version, title: (at < 0 ? '' : title.slice(at + 2)).replace(/\s*\(Mac and Windows\)\s*$/i, '').slice(0, 120) };
  }
  return best;
}
const pageOf = version => parts(version) ? 'https://github.com/' + REPO + '/releases/tag/hx-companion-v' + version : null;

// file: where the switch and the last answer are kept. fetch, now, platform: passed in so the tests can stand in for them.
function create({ file, version, fetch, platform = process.platform, now = Date.now }) {
  let st = {};
  try { st = JSON.parse(fs.readFileSync(file(), 'utf8')) || {}; } catch (e) { /* first run */ }
  const keep = () => { try { fs.writeFileSync(file(), JSON.stringify({ auto: st.auto !== false, last: st.last || 0, latest: st.latest || null })); } catch (e) { /* not remembered */ } };
  const status = extra => {
    const l = st.latest && parts(st.latest.version) ? st.latest : null, is = !!l && newer(l.version, version);
    return Object.assign({ version, auto: st.auto !== false, last: st.last || 0, update: is ? { version: l.version, title: String(l.title || '') } : null }, extra);
  };
  let busy = null;
  function ask() {
    return busy || (busy = (async () => {
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), WAIT_MS);
      try {
        const r = await fetch(FEED, { headers: { Accept: 'application/vnd.github+json' }, signal: stop.signal, credentials: 'omit', cache: 'no-store' });
        if (!r.ok) throw new Error('GitHub answered ' + r.status);
        const list = await r.json();
        if (!Array.isArray(list)) throw new Error('GitHub sent something unexpected');
        st.latest = newest(list, platform); st.last = now(); keep();
        return status({ checked: true });
      } catch (e) {
        return status({ error: stop.signal.aborted ? 'GitHub didn\'t answer in time' : /^net::|fetch failed/i.test(String(e && e.message)) ? 'GitHub can\'t be reached, so check you\'re online' : String(e && e.message || e) });
      } finally { clearTimeout(timer); busy = null; }
    })());
  }
  return {
    status: () => status(),
    check: () => ask(),
    // when the app opens: the last answer if it is less than a day old (a clock set back counts as old)
    daily: () => { const age = now() - (st.last || 0); return st.auto === false || (age >= 0 && age < DAY) ? Promise.resolve(status()) : ask(); },
    setAuto: on => { st.auto = !!on; keep(); return status(); },
    page: () => { const s = status(); return s.update ? pageOf(s.update.version) : null; }
  };
}
module.exports = { create, newest, newer, pageOf, FEED };
