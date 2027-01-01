// POD Go Companion (prototype): edits POD Go preset files, and the connected POD Go's edit buffer live (knobs only;
// nothing is ever saved on the unit from here).
// The window loads ./web over app://companion/ (a secure origin, as MORF-X does); file access goes through
// preload.js. Line 6's model data is read from the user's own POD Go Edit install and never copied.
const { app, BrowserWindow, protocol, net, ipcMain, dialog, nativeTheme, powerMonitor, shell, session, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

// The look-only HX Stomp test version (stomp-test.config.js sets stompTest in its package.json): its own data folder, so it
// never touches the real app's favourites or backups, and it connects to an HX Stomp or Stomp XL only.
const STOMP = require('./package.json').stompTest === true || process.env.COMPANION_STOMP === '1';
// with HXtra on it: knobs and block on/off may be changed too. Only when asked for, and never saved by the app
const STOMP_EDIT = STOMP && process.env.COMPANION_STOMP_EDIT === '1';
// Test Pilot (package.json testPilot): the development copy. Its own name, id and data folder, no podgocompanion:// link
// and no update check, so it runs beside the release and never touches the release's data.
const PILOT = !STOMP && require('./package.json').testPilot === true;
// the level meters, Match levels and moving needles: they need POD Go firmware with VU meters. "meters": true turns them on in any copy
const METERS = !STOMP && (PILOT || require('./package.json').meters === true);
const TITLE = STOMP ? 'HX-Companion Stomp Test' : PILOT ? 'HX-Companion Test Pilot' : 'HX-Companion';
app.setName(STOMP || PILOT ? TITLE : 'POD Go Companion');   // kept: the data folder (favourites, backups) stays where it is after the HX-Companion rename
const t3k = require('./t3k.js');
const updates = require('./update.js');
const backup = require('./backup.js');

// TONE3000's sign-in comes back on podgocompanion://t3k-callback: macOS delivers it as open-url, Windows and Linux
// start a second copy with the link in its arguments (second-instance). Test runs (COMPANION_SCRIPT) stay out of it.
if (!process.env.COMPANION_SCRIPT) {
  if (!app.requestSingleInstanceLock()) app.exit(0);
  if (!STOMP && !PILOT) t3k.register();                         // the sign-in link stays with the real app
  app.on('open-url', (e, url) => { e.preventDefault(); t3k.callback(url); bringToFront(); });
  app.on('second-instance', (_e, argv) => {
    const url = argv.find(a => String(a).startsWith(t3k.SCHEME + '://'));
    if (url) t3k.callback(url);
    bringToFront();
  });
}
function bringToFront() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
  if (process.platform === 'darwin') app.focus({ steal: true });
}
nativeTheme.themeSource = 'dark';
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }
]);
const WEB = path.join(__dirname, 'web');
const TEMPLATES = path.join(__dirname, 'templates');

// Where POD Go Edit keeps PodGo.sym and the *.models files. On Windows both editors keep them in "res"
// (C:\Program Files (x86)\Line6\HX Edit\res); other layouts are tried too, then a shallow search under Line6 / Line 6.
const hasSym = d => { try { return fs.existsSync(path.join(d, 'PodGo.sym')); } catch (e) { return false; } };
function findSym(dir, depth, has = hasSym) {                         // breadth-first, a few levels down
  let level = [dir];
  for (let i = 0; i <= depth && level.length; i++) {
    const hit = level.find(has);
    if (hit) return hit;
    const next = [];
    for (const d of level) {
      try { for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) next.push(path.join(d, e.name)); }
      catch (e) { /* unreadable folder */ }
    }
    level = next;
  }
  return null;
}
function locateEditor(name, has) {                     // name: 'POD Go Edit' or 'HX Edit'
  if (process.platform !== 'win32')
    return ['/Applications/Line6/' + name + '.app/Contents/Resources', '/Applications/' + name + '.app/Contents/Resources'].find(has) || null;
  const bases = [...new Set([process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramW6432,
    'C:\\Program Files', 'C:\\Program Files (x86)'].filter(Boolean))];
  for (const b of bases) for (const v of ['Line6', 'Line 6', '']) for (const r of ['res', '', 'Resources']) {
    const d = path.join(b, v, name, r);
    if (has(d)) return d;
  }
  for (const b of bases) for (const v of ['Line6', 'Line 6']) {
    const hit = findSym(path.join(b, v), 3, has);
    if (hit) return hit;
  }
  return null;
}
const locateLine6 = () => locateEditor('POD Go Edit', hasSym);
// A folder the user picked earlier is remembered (only its path, never the files).
const LINE6_DIR_FILE = () => path.join(app.getPath('userData'), 'line6-dir.json');
const HXEDIT_DIR_FILE = () => path.join(app.getPath('userData'), 'hxedit-dir.json');
let resDir = null;
function initResDir() {
  try { const d = JSON.parse(fs.readFileSync(LINE6_DIR_FILE(), 'utf8')).dir; if (hasSym(d)) { resDir = d; return; } } catch (e) { /* none */ }
  resDir = locateLine6();
}

function readLine6(dir) {
  const sym = JSON.parse(fs.readFileSync(path.join(dir, 'PodGo.sym'), 'utf8'));
  const models = {};
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.models'))) {
    const group = f.replace(/\.models$/, '');
    try { for (const m of JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))) models[m.symbolicID] = Object.assign({ group }, m); }
    catch (e) { /* a file we can't read: its models show by symbol */ }
  }
  // PGControls.json: each display type's control, with the labels of discrete ones ("volume_curve": Linear,
  // Logarithmic). Optional: without it those settings show as checkboxes and numbers.
  let controls = null;
  try { controls = JSON.parse(fs.readFileSync(path.join(dir, 'PGControls.json'), 'utf8')); } catch (e) { /* older install */ }
  return { dir, sym, models, controls };
}

// HX Edit (Helix family): the same kind of files, Helix.sym and *.models, read the same way and never copied.
// Its .models list each model once with mono/stereo flags and two loads; presets name the Mono or Stereo symbol.
const hasHxSym = d => { try { return fs.existsSync(path.join(d, 'Helix.sym')); } catch (e) { return false; } };
const locateHxEdit = () => locateEditor('HX Edit', hasHxSym);
function readHxEdit(dir) {
  const sym = JSON.parse(fs.readFileSync(path.join(dir, 'Helix.sym'), 'utf8'));
  const models = {};
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.models'))) {
    const group = f.replace(/\.models$/, '');
    try {
      for (const m of JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))) {
        models[m.symbolicID] = Object.assign({ group }, m);
        if (m.mono && !models[m.symbolicID + 'Mono']) models[m.symbolicID + 'Mono'] = Object.assign({ group }, m, { symbolicID: m.symbolicID + 'Mono' });
        if (m.stereo && !models[m.symbolicID + 'Stereo'])
          models[m.symbolicID + 'Stereo'] = Object.assign({ group }, m, { symbolicID: m.symbolicID + 'Stereo', load: m.load_stereo || m.load });
      }
    } catch (e) { /* a file we can't read: its models show by symbol */ }
  }
  let controls = null;
  try { controls = JSON.parse(fs.readFileSync(path.join(dir, 'HelixControls.json'), 'utf8')); } catch (e) { /* older install */ }
  return { dir, sym, models, controls, family: 'helix' };
}
let hxDir;
function initHxDir() {
  try { const d = JSON.parse(fs.readFileSync(HXEDIT_DIR_FILE(), 'utf8')).dir; if (hasHxSym(d)) { hxDir = d; return; } } catch (e) { /* none */ }
  hxDir = locateHxEdit();
}

let win; const pops = {};        // the popped-out windows, by name: the MORF-X pad, the EQ panel, the Global EQ and the level meter
function createWindow() {
  const devSize = process.env.COMPANION_SCRIPT && /^(\d+)x(\d+)$/.exec(process.env.COMPANION_SIZE || '');   // dev: test window size
  win = new BrowserWindow({
    width: devSize ? +devSize[1] : 1360, height: devSize ? +devSize[2] : 900, minWidth: 1000, minHeight: 720, title: TITLE, backgroundColor: '#100e1f',
    // hidden or covered, the page must go on reading the pedal: Chromium slows a hidden page's timers to one a minute
    webPreferences: { backgroundThrottling: false, contextIsolation: true, sandbox: true, nodeIntegration: false, preload: path.join(__dirname, 'preload.js'), additionalArguments: STOMP ? ['--hx-stomp-test'].concat(STOMP_EDIT ? ['--hx-stomp-edit'] : []) : (PILOT ? ['--hx-test-pilot'] : []).concat(METERS ? ['--hx-meters'] : []) }
  });
  win.webContents.setWindowOpenHandler(({ url, frameName, features }) => {
    if (/^eqpanel-\d+$/.test(frameName) && url === 'about:blank') {   // an effect, popped out: size and place come with the request; a pedal can be small
      const small = +(/width=(\d+)/.exec(features || '') || [0, 1000])[1] < 600;
      return { action: 'allow', overrideBrowserWindowOptions: { minWidth: small ? 320 : 520, minHeight: 240, title: 'Effect', backgroundColor: '#100e1f', webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } } };
    }
    if (frameName === 'levelmeter' && url === 'about:blank') return { action: 'allow', overrideBrowserWindowOptions: {   // the level meter, popped out
      width: 760, height: 400, minWidth: 300, minHeight: 170, title: 'VU meters', backgroundColor: '#100e1f',
      webPreferences: { backgroundThrottling: false, contextIsolation: true, sandbox: true, nodeIntegration: false } } };
    if ((frameName === 'morfpad' || frameName === 'geqpanel') && url === 'about:blank') {   // the MORF-X pad or the Global EQ, popped out: a page of this app's own
      const eq = frameName !== 'morfpad';
      return { action: 'allow', overrideBrowserWindowOptions: {
        width: eq ? 1000 : 460, height: eq ? 640 : 560, minWidth: eq ? 560 : 240, minHeight: eq ? 380 : 300, title: eq ? 'Global EQ' : 'MORF-X pad', backgroundColor: '#100e1f',
        webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } } };
    }
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('did-create-window', (w, d) => { pops[d.frameName] = w; w.on('closed', () => { if (pops[d.frameName] === w) delete pops[d.frameName]; }); });
  win.on('closed', () => { BrowserWindow.getAllWindows().forEach(w => { if (!w.isDestroyed()) w.destroy(); }); });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://companion/')) e.preventDefault(); });
  // The page blocks unloading while it has unsaved edits; Electron shows nothing, so ask here.
  win.on('close', e => {                   // closing the window: close the USB session first
    if (usbClosed) return;
    e.preventDefault();
    closeUsb().then(() => {
      if (win.isDestroyed()) return;
      win.close();
      setTimeout(() => { if (!win.isDestroyed()) usbClosed = false; }, 1000);   // close was cancelled: watch again
    });
  });
  // a reload would drop the page without closing the session: close it first
  win.webContents.on('before-input-event', (e, input) => {
    if ((input.meta || input.control) && input.key.toLowerCase() === 'r') e.preventDefault();
  });
  win.webContents.on('will-prevent-unload', e => {
    if (process.env.COMPANION_QUIT) { e.preventDefault(); return; }
    const r = dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Discard changes', 'Cancel'], defaultId: 1, cancelId: 1,
      message: 'This preset has unsaved changes.', detail: 'Close it and lose them?' });
    if (r === 0) e.preventDefault();      // preventDefault here lets the close go ahead
  });
  win.webContents.on('console-message', (ev, level, msg) => {   // USB link losses go to the log (stdout), for diagnosis
    const m = typeof msg === 'string' ? msg : ev && ev.message;
    if (m && /^\[(usb|notify)/.test(m)) {               // with the last messages each way ([usb trace]), numbers only
      const line = new Date().toISOString() + ' ' + m.slice(0, 6000) + '\n';
      console.error(line.trim());
      try {                                    // and to connection.log in the app's data folder (kept under 200 KB)
        const f = path.join(app.getPath('userData'), 'connection.log');
        if (fs.existsSync(f) && fs.statSync(f).size > 200 * 1024) fs.renameSync(f, f + '.old');
        fs.appendFileSync(f, line);
      } catch (e) { /* no log then */ }
    }
  });
  win.loadURL('app://companion/index.html');
  if (process.env.COMPANION_SHOT) {      // dev: save a screenshot of the window after it settles
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      if (process.env.COMPANION_SCRIPT) {
        try { const r = await win.webContents.executeJavaScript(fs.readFileSync(process.env.COMPANION_SCRIPT, 'utf8')); if (r !== undefined) console.log('script result:', typeof r === 'string' ? r : JSON.stringify(r)); }
        catch (e) { console.error('script:', e.message); }
      }
      setTimeout(async () => {
        win.webContents.invalidate(); await new Promise(r => setTimeout(r, 400));   // dev: repaint first (a background window can hand back an old frame)
        const img = await win.webContents.capturePage();
        fs.writeFileSync(process.env.COMPANION_SHOT, img.toPNG());
        if (process.env.COMPANION_QUIT) app.quit();
      }, 700);
    }, 900));
  }
}

app.whenReady().then(() => {
  protocol.handle('app', req => {
    const rel = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, '');
    const file = path.normalize(path.join(WEB, rel));
    if (!file.startsWith(WEB)) return new Response('not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });

  // WebUSB: a browser would show a device chooser; the app picks the POD Go itself (POD Go only).
  const isPodGo = d => !STOMP && d && d.vendorId === 0x0e41 && (d.productId === 0x424b || d.productId === 0x4247);   // POD Go Wireless, POD Go
  // the Helix Floor (Read/Send/Save to Helix and Connect) and the HX Effects (Connect, read-only for now: live.js)
  const isHelix = d => d && d.vendorId === 0x0e41 && (STOMP ? [0x4246, 0x4253] : [0x4248, 0x4245]).includes(d.productId);
  // Line 6 units the app can't use yet, by USB id: named in the message when one is plugged in instead
  const OTHER_UNITS = STOMP ? {} : { 0x4246: 'HX Stomp', 0x4253: 'HX Stomp XL', 0x424a: 'Helix LT', 0x4249: 'Helix Rack' };
  let otherUnit = null;
  ipcMain.handle('otherUnit', () => otherUnit);
  const ses = session.defaultSession;
  ses.on('select-usb-device', (event, details, callback) => {
    event.preventDefault();
    const unit = details.deviceList.find(isPodGo) || details.deviceList.find(isHelix);
    const other = unit ? null : details.deviceList.find(d => d.vendorId === 0x0e41 && OTHER_UNITS[d.productId]);   // never picked: only named
    otherUnit = other ? OTHER_UNITS[other.productId] : null;
    callback(unit ? unit.deviceId : '');
  });
  ses.setPermissionCheckHandler((_wc, permission, _o, d) => permission === 'usb' || (METERS && permission === 'speaker-selection') || (METERS && permission === 'media' && !(d && d.mediaType === 'video')));
  ses.setPermissionRequestHandler((_wc, permission, done) => done(['usb', 'clipboard-sanitized-write', 'fullscreen'].concat(METERS ? ['speaker-selection'] : []).includes(permission)));   // 'media' above: names of sound outputs only; the microphone is never opened
  ses.setDevicePermissionHandler(details => details.deviceType === 'usb' && (isPodGo(details.device) || isHelix(details.device)));

  ipcMain.handle('line6', async (_e, pick) => {
    if (pick) {
      const r = await dialog.showOpenDialog(win, { title: 'Find POD Go Edit\'s Resources folder', properties: ['openDirectory'] });
      if (r.canceled) return null;
      const d = r.filePaths[0];
      const cand = [d, path.join(d, 'Contents', 'Resources'), path.join(d, 'Resources')].find(hasSym) || findSym(d, 3);
      if (!cand) return { error: 'No PodGo.sym in that folder.' };
      resDir = cand;
      try { fs.writeFileSync(LINE6_DIR_FILE(), JSON.stringify({ dir: cand })); } catch (e) { /* not remembered */ }
    }
    if (resDir === null) initResDir();
    if (!resDir) return null;
    try { return readLine6(resDir); } catch (e) { return { error: e.message }; }
  });

  ipcMain.handle('line6hx', async (_e, pick) => {
    if (pick) {
      const r = await dialog.showOpenDialog(win, { title: 'Find the HX Edit folder', properties: ['openDirectory'] });
      if (r.canceled) return null;
      const d = r.filePaths[0];
      const cand = [d, path.join(d, 'res'), path.join(d, 'Contents', 'Resources'), path.join(d, 'Resources')].find(hasHxSym) || findSym(d, 3, hasHxSym);
      if (!cand) return { error: 'No Helix.sym in that folder.' };
      hxDir = cand;
      try { fs.writeFileSync(HXEDIT_DIR_FILE(), JSON.stringify({ dir: cand })); } catch (e) { /* not remembered */ }
    }
    if (hxDir === undefined) initHxDir();
    if (!hxDir) return null;
    try { return readHxEdit(hxDir); } catch (e) { return { error: e.message }; }
  });

  ipcMain.handle('open', async (_e, file) => {
    if (!file) {
      const r = await dialog.showOpenDialog(win, {
        title: 'Open a preset', properties: ['openFile'],
        filters: [{ name: 'Presets and backups', extensions: ['podgopreset', 'podgobackup', 'hxpreset', 'pgp'] }]
      });
      if (r.canceled) return null;
      file = r.filePaths[0];
    }
    return { path: file, name: path.basename(file), bytes: new Uint8Array(fs.readFileSync(file)) };
  });

  ipcMain.handle('save', async (_e, { file, suggested, bytes, pgp }) => {      // pgp: the same preset as a POD Go Edit file, offered beside ours
    if (!file) {
      const hx = /\.hxpreset$/.test(suggested || '');
      const r = await dialog.showSaveDialog(win, {
        title: 'Save preset', defaultPath: suggested || 'Preset.podgopreset',
        filters: [hx ? { name: 'Helix preset', extensions: ['hxpreset'] } : { name: 'POD Go preset', extensions: ['podgopreset'] }].concat(pgp ? [{ name: 'POD Go Edit preset', extensions: ['pgp'] }] : [])
      });
      if (r.canceled) return null;
      file = r.filePath;
    }
    const edit = !!pgp && /\.pgp$/i.test(file);
    fs.writeFileSync(file, edit ? pgp : Buffer.from(bytes));
    return { path: file, name: path.basename(file), pgp: edit };
  });

  ipcMain.handle('padOnTop', async (_e, on, which) => { const w = pops[/^eqpanel-\d+$/.test(which) || which === 'geqpanel' || which === 'levelmeter' ? which : 'morfpad']; if (!w || w.isDestroyed()) return false; w.setAlwaysOnTop(!!on); return w.isAlwaysOnTop(); });
  ipcMain.handle('templates', async () => {
    if (!fs.existsSync(TEMPLATES)) return [];
    return fs.readdirSync(TEMPLATES).filter(f => f.endsWith('.podgopreset')).sort()
      .map(f => ({ name: f.replace(/\.podgopreset$/, ''), bytes: new Uint8Array(fs.readFileSync(path.join(TEMPLATES, f))) }));
  });

  // Before any save to the unit, the slot's current preset is kept here (never overwritten: each gets a timestamp).
  // Where: backup.js. Of the copies of single presets, the newest 200 stay and older ones go to the bin.
  const copies = () => backup.usualPlace({ documents: app.getPath('documents'), home: app.getPath('home'), pilot: PILOT });
  let copiesIn = null;                                     // the app's data folder, once the usual place was refused
  ipcMain.handle('unitBackup', async (_e, { label, bytes, whole }) => {       // whole: everything read from the pedal in one file
    const r = backup.keep({ usual: copies(), own: app.getPath('userData'), label, bytes, whole });
    copiesIn = r.moved ? path.dirname(r.dir) : null;
    if (!whole) backup.tidy(r.dir, f => shell.trashItem(f)).catch(() => {});
    return r;
  });
  ipcMain.handle('backupPlace', async () => copiesIn || copies());
  ipcMain.handle('backupOpen', async () => {
    const dir = copiesIn || copies();
    fs.mkdirSync(dir, { recursive: true });
    const no = await shell.openPath(dir); if (no) throw new Error(no);
    return dir;
  });

  // TONE3000: the owner types their publishable client ID into Settings. It is kept here, encrypted with the system
  // keychain (safeStorage) in the app's own folder, and read only by this process when it talks to TONE3000.
  // The page can save or remove it and ask whether one is set; it never gets the value back.
  // Never the t3k_cs_ secret key: the app signs in with OAuth 2.0 + PKCE and the public client ID only.
  const T3K_FILE = path.join(app.getPath('userData'), 'tone3000.json');
  const t3kKey = () => {                                // runtime only; null if none
    try {
      const j = JSON.parse(fs.readFileSync(T3K_FILE, 'utf8'));
      return j.enc ? safeStorage.decryptString(Buffer.from(j.enc, 'base64')) : null;
    } catch (e) { return null; }
  };
  ipcMain.handle('t3kStatus', async () => Object.assign(t3k.status(), { saved: !!t3kKey(), secure: safeStorage.isEncryptionAvailable() }));
  ipcMain.handle('t3kSetKey', async (_e, key) => {
    if (app.isPackaged) throw new Error('This build signs in with its own TONE3000 app ID; there is no key to enter.');
    key = String(key || '').trim();
    if (!key) throw new Error('No key entered.');
    if (/^t3k_cs_/i.test(key)) throw new Error('That is the secret key. Use the publishable client ID: the secret must never go in an app.');
    if (key.length > 200 || /\s/.test(key)) throw new Error('That doesn\'t look like a TONE3000 client ID.');
    if (!safeStorage.isEncryptionAvailable()) throw new Error('This Mac\'s keychain isn\'t available, so the key can\'t be stored safely.');
    fs.mkdirSync(path.dirname(T3K_FILE), { recursive: true });
    fs.writeFileSync(T3K_FILE, JSON.stringify({ enc: safeStorage.encryptString(key).toString('base64') }), { mode: 0o600 });
    return { hasKey: true };
  });
  ipcMain.handle('t3kClearKey', async () => { try { fs.unlinkSync(T3K_FILE); } catch (e) {} t3k.signOut(); return { hasKey: false }; });
  // the pick, the downloads and the credits (t3k.js): tokens never leave this process
  ipcMain.handle('t3kSelect', async (e, inBrowser) => t3k.selectTone(BrowserWindow.fromWebContents(e.sender), !!inBrowser && !PILOT));
  ipcMain.handle('t3kDownload', async (_e, modelId) => t3k.download(modelId));
  ipcMain.handle('t3kTone', async (_e, id) => t3k.toneDetails(String(id)));
  ipcMain.handle('t3kMe', async () => t3k.me());
  ipcMain.handle('t3kList', async (_e, kind, page) => t3k.list(String(kind), page));
  ipcMain.handle('t3kImage', async (_e, url) => t3k.image(url));
  ipcMain.handle('t3kClearCredits', async () => t3k.clearCredits());
  ipcMain.handle('t3kCredit', async (_e, rec) => t3k.credit(rec || {}));
  ipcMain.handle('t3kCredits', async () => t3k.credits());
  ipcMain.handle('t3kOpen', async (_e, url) => { await t3k.openPage(String(url || '')); return true; });
  // the project's own pages (firmware, guides) open in the browser; nothing else
  ipcMain.handle('openSite', async (_e, url) => {
    try { const u = new URL(String(url || '')); if (u.protocol === 'https:' && u.hostname === 'tavishrox.github.io' && u.pathname.startsWith('/pod-go-nam-lite/')) await shell.openExternal(u.toString()); } catch (e) { /* bad */ }
    return true;
  });
  // sign out: the tokens, and the TONE3000 window's own sign-in (its persist:t3k session)
  ipcMain.handle('t3kSignOut', async () => { t3k.signOut(); await session.fromPartition('persist:t3k').clearStorageData(); return true; });

  // Is there a newer version? (update.js) The page asks when it opens and from Settings; the main process does the asking,
  // and only ever opens this project's own release page. Test runs never ask by themselves.
  const upd = updates.create({ file: () => path.join(app.getPath('userData'), 'update.json'), version: app.getVersion(), fetch: (u, o) => net.fetch(u, o) });
  ipcMain.handle('updateDaily', async () => process.env.COMPANION_SCRIPT || STOMP || PILOT ? upd.status() : upd.daily());
  ipcMain.handle('updateStatus', async () => upd.status());
  ipcMain.handle('updateCheck', async () => PILOT ? upd.status() : upd.check());
  ipcMain.handle('updateAuto', async (_e, on) => upd.setAuto(!!on));
  ipcMain.handle('updateOpen', async () => { const u = upd.page(); if (u) await shell.openExternal(u); return !!u; });

  createWindow();
  // The computer goes to sleep or shuts down: end the USB session first, or the pedal is left talking to nobody and can
  // stop responding (its messages pile up unread). After sleep, click Connect again.
  const letGo = () => { if (win && !win.isDestroyed()) win.webContents.executeJavaScript('window.__live ? window.__live.shutdown("The computer went to sleep, so the pedal was disconnected. Click Connect to carry on.") : null').catch(() => {}); };
  powerMonitor.on('suspend', letGo);
  win.on('query-session-end', letGo);                  // Windows: signing out or shutting down
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => app.quit());

// Never leave the POD Go with an open USB session: before the window closes or the app quits, the page closes it.
let usbClosed = false;
async function closeUsb() {
  if (usbClosed || !win || win.isDestroyed()) { usbClosed = true; return; }
  try {
    const r = await Promise.race([
      win.webContents.executeJavaScript('Promise.all([window.__live ? window.__live.shutdown() : "no live", window.__hxread ? window.__hxread.shutdown() : "no helix"]).then(r => r.join(", "))'),
      new Promise(res => setTimeout(() => res('timed out'), 7000))]);
    if (process.env.COMPANION_SCRIPT) console.log('usb close:', r);
  } catch (e) { /* the page is gone */ }
  usbClosed = true;
}
app.on('before-quit', e => {
  if (usbClosed) return;
  e.preventDefault();
  closeUsb().then(() => app.quit());
});
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { closeUsb().then(() => app.exit(0)); });
