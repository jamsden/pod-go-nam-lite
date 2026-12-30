// Drag and drop in the preset list and the IR window: what a drag or a dropped file would do, with no unit and no page.
// live.js does the work; test/drop.test.js checks the rules. Nothing here ever puts something over what a slot holds.
(function (root) {
  'use strict';
  // a dragged IR over slot `to`. has(slot): is it in use. slots: how many the unit has. -> {act, say} or null (no drop here)
  function irOver(from, to, has) {
    if (from === null || from === to || to < 0) return null;
    return has(to) ? { act: 'swap', say: 'Swap' } : { act: 'move', say: 'Move here' };
  }
  // the first free slot from `start` on, then from the top of the list; -1: none below `top`
  function freeFrom(start, top, has) {
    for (var i = Math.max(0, start); i < top; i++) if (!has(i)) return i;
    for (i = 0; i < Math.min(start, top); i++) if (!has(i)) return i;
    return -1;
  }
  // where a file goes. A capture only plays from slots 1 to capTop (the NAM block's Model range)
  function fileSlot(isCapture, start, slots, capTop, has) {
    var top = isCapture ? capTop : slots;
    return freeFrom(start >= top ? 0 : start, top, has);
  }
  function fileKind(name) {
    return /\.nam$/i.test(name) ? 'nam' : /\.wav$/i.test(name) ? 'wav' : /\.(podgopreset|hxpreset|pgp|podgobackup)$/i.test(name) ? 'preset' : '';
  }
  // The writes that swap two IRs, in order, with every IR on the unit in at least one slot at every step: the second one is
  // kept in a free slot until both are in place. a, b, spare: slots
  function irSwapSteps(a, b, spare) {
    return [['put', 'b', spare], ['clear', b], ['put', 'a', b], ['clear', a], ['put', 'b', a], ['clear', spare]];
  }
  // a dragged preset over a slot. from, to: {setlist, slot}; free: the slot is a free one; copy: Option/Alt held
  function presetOver(from, to, free, copy) {
    if (!from || (from.setlist === to.setlist && from.slot === to.slot)) return null;
    if (copy) return { act: 'copy', say: free ? 'Copy here' : 'Replace with a copy' };
    return free ? { act: 'move', say: 'Move here' } : { act: 'swap', say: 'Swap' };
  }
  var api = { irOver: irOver, freeFrom: freeFrom, fileSlot: fileSlot, fileKind: fileKind, irSwapSteps: irSwapSteps, presetOver: presetOver };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PGDrop = api;
})(typeof window !== 'undefined' ? window : this);
