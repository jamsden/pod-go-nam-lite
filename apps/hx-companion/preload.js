// The page's only way to the file system: open and save preset files, read the user's POD Go Edit model data,
// and keep a backup of a unit slot before the app saves over it.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('companion', {
  stompTest: process.argv.includes('--hx-stomp-test'),   // the look-only HX Stomp test version (main.js)
  stompEdit: process.argv.includes('--hx-stomp-edit'),   // and may change knobs and block on/off on one with HXtra (main.js STOMP_EDIT)
  meters: process.argv.includes('--hx-meters'),            // meters and moving needles (main.js METERS)
  testPilot: process.argv.includes('--hx-test-pilot'),    // the development copy (main.js PILOT)
  line6: pick => ipcRenderer.invoke('line6', !!pick),
  line6hx: pick => ipcRenderer.invoke('line6hx', !!pick),
  open: file => ipcRenderer.invoke('open', file || null),
  save: (file, suggested, bytes, pgp) => ipcRenderer.invoke('save', { file, suggested, bytes, pgp }),
  templates: () => ipcRenderer.invoke('templates'),
  unitBackup: (label, bytes, whole) => ipcRenderer.invoke('unitBackup', { label, bytes, whole: !!whole }),
  // TONE3000 client ID: set or remove it, or ask whether one is set. The value never comes back to the page.
  t3kStatus: () => ipcRenderer.invoke('t3kStatus'),
  t3kSetKey: key => ipcRenderer.invoke('t3kSetKey', key),
  t3kClearKey: () => ipcRenderer.invoke('t3kClearKey'),
  // TONE3000: pick a tone (system browser), download one model's .nam into memory, record who made it
  t3kSelect: inBrowser => ipcRenderer.invoke('t3kSelect', !!inBrowser),
  t3kDownload: modelId => ipcRenderer.invoke('t3kDownload', modelId),
  t3kTone: id => ipcRenderer.invoke('t3kTone', id),
  t3kMe: () => ipcRenderer.invoke('t3kMe'),
  t3kList: (kind, page) => ipcRenderer.invoke('t3kList', kind, page),
  t3kImage: url => ipcRenderer.invoke('t3kImage', url),
  t3kClearCredits: () => ipcRenderer.invoke('t3kClearCredits'),
  t3kCredit: rec => ipcRenderer.invoke('t3kCredit', rec),
  t3kCredits: () => ipcRenderer.invoke('t3kCredits'),
  t3kOpen: url => ipcRenderer.invoke('t3kOpen', url),
  padOnTop: (on, which) => ipcRenderer.invoke('padOnTop', !!on, which),   // the popped-out MORF-X pad: in front of other windows
  otherUnit: () => ipcRenderer.invoke('otherUnit'),   // a Line 6 unit found by the last connect that the app can't use yet
  openSite: url => ipcRenderer.invoke('openSite', url),
  backupPlace: () => ipcRenderer.invoke('backupPlace'),     // where the copies kept before each save are, and to open that folder
  backupOpen: () => ipcRenderer.invoke('backupOpen'),
  t3kSignOut: () => ipcRenderer.invoke('t3kSignOut'),
  // a newer version? The main process asks GitHub and opens the release page; the page only shows the answer
  updateDaily: () => ipcRenderer.invoke('updateDaily'),
  updateStatus: () => ipcRenderer.invoke('updateStatus'),
  updateCheck: () => ipcRenderer.invoke('updateCheck'),
  updateAuto: on => ipcRenderer.invoke('updateAuto', !!on),
  updateOpen: () => ipcRenderer.invoke('updateOpen')
});
