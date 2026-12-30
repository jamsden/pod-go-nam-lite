// Keeps a copy of what's on the pedal before the app saves over it. On the Mac the copies go in Documents. On Windows they go in a folder of
// their own in the user's folder: Windows' "Controlled folder access" stops apps it doesn't know writing in Documents and shows a
// warning each time (a user's report, 2026-12-29). If the usual place can't be written, they go in the app's own data folder, so the save can
// go on. If neither works it throws, and nothing is saved to the pedal without a copy.
const fs = require('fs');
const path = require('path');

// name: a file name as it may be on Windows and the Mac
const safe = label => String(label).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_');

function put(io, dir, stem, ext, bytes) {
  io.mkdirSync(dir, { recursive: true });
  for (let n = 1; ; n++) {                                 // never overwritten: a second copy in the same second gets a number
    const file = path.join(dir, stem + (n > 1 ? ' (' + n + ')' : '') + ext);
    try { io.writeFileSync(file, bytes, { flag: 'wx' }); }
    catch (e) { if (e.code === 'EEXIST' && n < 100) continue; throw e; }
    if (!io.readFileSync(file).equals(bytes)) throw new Error('the copy doesn\'t read back');
    return file;
  }
}

const KEEP = 200, OURS = /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d .*\.podgopreset$/;

function usualPlace({ platform = process.platform, documents, home, pilot }) {
  if (platform === 'win32') return path.join(home, pilot ? 'HX-Companion Test Pilot backups' : 'HX-Companion backups');
  return path.join(documents, pilot ? 'HX-Companion Test Pilot' : 'POD Go Companion');
}

// The copies this file made of single presets, but for the newest 200: to the bin (toBin), never whole pedal backups or anything else
async function tidy(dir, toBin, io = fs, most = KEEP) {
  let old = [];
  try { old = io.readdirSync(dir).filter(f => OURS.test(f)).sort().slice(0, -most); } catch (e) { return 0; }
  let n = 0;
  for (const f of old) try { await toBin(path.join(dir, f)); n++; } catch (e) { return n; }      // no bin: they stay
  return n;
}

// usual: usualPlace; own: the app's data folder. -> { path, dir, moved }; moved: it had to go in the app's data folder
function keep({ usual, own, label, bytes, whole, now = new Date(), io = fs }) {
  const sub = whole ? 'Whole pedal backups' : 'Unit backups', ext = whole ? '.podgobackup' : '.podgopreset';
  const stem = now.toISOString().replace(/[:.]/g, '-').slice(0, 19) + ' ' + safe(label), data = Buffer.from(bytes);
  let first;
  try { return { path: put(io, path.join(usual, sub), stem, ext, data), dir: path.join(usual, sub), moved: false }; }
  catch (e) { first = e; }
  try { return { path: put(io, path.join(own, sub), stem, ext, data), dir: path.join(own, sub), moved: true }; }
  catch (e) { throw new Error('no copy of what\'s on the pedal could be kept, so nothing was saved (the usual folder: ' + (first.code || first.message) + ', the app\'s folder: ' + (e.code || e.message) + ')'); }
}

module.exports = { keep, safe, usualPlace, tidy, KEEP };
