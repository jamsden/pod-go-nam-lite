/* Six snapshots on the HX Effects 3.80.0. tools/hxfx_snap6.py puts it at the end of the 0x29000000 segment (or in one of its own).
 * The stock code keeps four 0x26c-byte records in the snapshot manager. Slot 4 (index 3) is a window: `holder` says which of
 * snapshots 4, 5, 6 (index 3..5) it holds; the other two wait in `store`. Selecting 3..5 swaps the wanted one in and lets the
 * stock select apply it. Same design as podgo/snap6 on the POD Go.
 * SAVING: a preset written to the pedal's own store, and the companion app's read, carry 5 and 6 in front of the stock snapshot map:
 *   (0a) 87 0e c5 LL LL | 03 mask 00 play | records | 0a 86 06 ...     a valid map(7) {14: bin, 6: ..} whose last two bin bytes are a copy of
 * the key and of the stock map(6) header, so the stock reader is given `0a 86 06 ..` and never sees key 14. Same shape as the POD Go's; here
 * the stock part always holds the true snapshot 4 (03), mask bits 1 and 2 are snapshots 5 and 6, play = 4 or 5 when that one was playing (else 0).
 * Nothing in 5 and 6: nothing extra, stock bytes. HX Edit's reads never carry it.
 * Holding MODE in Snapshot mode turns six on and off: FS4 FS5 FS6 = 1 2 3, FS1 FS2 FS3 = 4 5 6. */
typedef unsigned char u8; typedef unsigned int u32; typedef unsigned short u16;
#define FN(t, a) ((t)((a) | 1))
#define LOCK(m)   FN(int (*)(u8 *), 0x281153b0)((m) + 4)
#define UNLOCK(m) FN(int (*)(u8 *), 0x281153b8)((m) + 4)
#define CPY(d, s, n) FN(void (*)(void *, const void *, u32), 0x28114e78)(d, s, n)
#define MGR() FN(u8 *(*)(void), 0x280a6500)()
enum { REC = 0x26c, R0 = 0xc, MSZ = 0xc94, NK = 0x9d3, NC = 0x9d4, CUR = 0x9d5, PREV = 0x9d6, LOCKED = 0xc45,
       KN = 0x2c, CC = 0x1ec, VALID = 0x258, NAMED = 0x259, COL = 0x260, NAME = 0x261 };
#define SLOT(m, i) ((m) + R0 + (i) * REC)
#define VIEW ((u8 *)0x2812f5e0)
/* stock routines, entered through their saved first instructions (tramp.s) */
int o_select(u8 *m, u32 i); int o_knob_add(u8 *m, u32 id, u32 v, u32 t); int o_knob_del(u8 *m, u32 id); int o_cc_add(u8 *m, u32 id, u32 v);
int o_cc_del(u8 *m, u32 id); void o_cc_save(u8 *m, u32 a, u32 b); void o_cc_swap(u8 *m, u32 a, u32 b); void o_bypass(u8 *m, u32 b, u32 f); int o_event(u8 *m, u8 *ev);
int o_switch(u8 *ev, u8 *view); void o_draw(u8 *view); void o_redraw(u8 *view);
typedef struct { void *ctx; int (*write)(void *, const void *, u32); } Out;
int o_read(u8 *m, const u8 *b, u32 n, u32 x);

__attribute__((section(".state"))) volatile struct { u8 six, holder, valid[3], lent, ask, pad; Out *out[2]; } st = { 0, 3, { 0, 0, 0 }, 0, 0, 0, { 0, 0 } };
__attribute__((section(".state"))) u8 store[3][REC] = { { 0 } };
__attribute__((section(".state"))) struct { int ok; u8 v[3][8]; } kept[2] = { { 0 } };
__attribute__((section(".state"))) u8 tmp[REC] = { 0 };
__attribute__((section(".state"))) struct { u8 m[MSZ], x[2][REC]; } snap[2] = { { { 0 }, { { 0 } } } };        /* what is being written: [0] to the store, [1] over USB */

static u32 holder(void) { u32 h = st.holder; if (h < 3 || h > 5) st.holder = h = 3; return h; }
static void label(u8 *p, u32 n) { static const char nm[] = "SNAPSHOT 5"; int k; for (k = 0; k < 11; k++) p[k] = nm[k]; p[9] = '1' + n; }

int c_select(u8 *m, u32 want) {
  u32 h, old, lent = 0; u8 *s4 = SLOT(m, 3), *s3 = SLOT(m, 2);
  if (want < 3 || want > 5 || m[LOCKED]) return o_select(m, want);
  h = holder(); if (h == want) return o_select(m, 3);
  LOCK(m);
  old = h - 3; CPY(store[old], s4, REC); st.valid[old] = 1;
  if (st.valid[want - 3]) CPY(s4, store[want - 3], REC);
  else {                                            /* new: a copy of the snapshot playing now, with its own name */
    if (m[CUR] != 3) CPY(s4, SLOT(m, m[CUR] & 3), REC);
    s4[VALID] = 1; s4[NAMED] = 0; label(s4 + NAME, want); st.valid[want - 3] = 1;
  }
  st.holder = want;
  if (m[CUR] == 3) {                                /* from one of 4-6 to another: lend slot 3 to the one we leave, so the stock select compares the right two */
    lent = 1; CPY(tmp, s3, REC); st.lent = 1; CPY(s3, store[old], REC); m[CUR] = 2;
  }
  UNLOCK(m);
  h = o_select(m, 3);
  if (lent) { LOCK(m); CPY(store[old], s3, REC); CPY(s3, tmp, REC); m[PREV] = 3; st.lent = 0; UNLOCK(m); }
  return h;
}
void c_reset(void) { st.holder = 3; st.valid[0] = st.valid[1] = st.valid[2] = 0; }
/* back to four: snapshot 4 returns to slot 4, unless slot 4 is playing 5 or 6 (its sound must not change) */
static void give_back(void) {
  u8 *m = MGR(); u32 h = holder();
  if (h == 3 || m[LOCKED] || m[CUR] == 3 || !st.valid[0]) return;
  LOCK(m); CPY(store[h - 3], SLOT(m, 3), REC); st.valid[h - 3] = 1; CPY(SLOT(m, 3), store[0], REC); st.holder = 3; UNLOCK(m);
}
/* in place of the bl to the stock snapshot writer: writes 5 and 6 when wanted, returns the manager to write: four stock snapshots, with 4 in its place */
u8 *c_serial(u8 *m, Out *o) {
  u32 w = o == st.out[0] ? 0 : 1, more = o == st.out[0] || o == st.out[1], h, i, n = 0, mask = 0; u8 hd[9], *s = snap[w].m;
  LOCK(m); h = holder();
  if (h == 3 && !st.valid[1] && !st.valid[2]) { UNLOCK(m); return m; }
  CPY(s, m, MSZ);
  if (st.lent) { CPY(SLOT(s, 2), tmp, REC); if (s[CUR] == 2) s[CUR] = 3; }              /* in the middle of a change between 4-6 */
  if (h != 3 && st.valid[0]) CPY(SLOT(s, 3), store[0], REC);
  for (i = 1; i < 3; i++) if (h == i + 3 || st.valid[i]) { mask |= 1 << i; CPY(snap[w].x[n++], h == i + 3 ? SLOT(m, 3) : store[i], REC); }
  hd[8] = h != 3 && s[CUR] == 3 ? h : 0; UNLOCK(m);
  if (more && mask) {
    u32 l = 4 + n * REC + 2; hd[0] = 0x87; hd[1] = 0x0e; hd[2] = 0xc5; hd[3] = l >> 8; hd[4] = l; hd[5] = 3; hd[6] = mask; hd[7] = 0;
    o->write(o->ctx, hd, 9); for (i = 0; i < n; i++) o->write(o->ctx, snap[w].x[i], REC);
    hd[0] = 0x0a; o->write(o->ctx, hd, 1);
  }
  return s;
}
/* the two callers of the preset writer 0x280c84cc: the store, and the editor read (command 0x16), which gets 5 and 6 only when asked with {0x7a: 1} */
#define PWRITE FN(int (*)(Out *, void *), 0x280c84cc)
int c_to_store(Out *o, void *at) { int r; st.out[0] = o; r = PWRITE(o, at); st.out[0] = 0; return r; }
int c_to_usb(Out *o, void *at) { int r; st.out[1] = st.ask ? o : 0; st.ask = 0; r = PWRITE(o, at); st.out[1] = 0; return r; }
int c_params(void *cmd, u32 *a) {                    /* stock: return 0, parameters ignored */
  const u8 *p = (const u8 *)a[0] + a[2]; (void)cmd;
  st.ask = a[2] + 3 <= a[1] && p[0] == 0x81 && p[1] == 0x7a && p[2] == 1; return 0;
}
/* the stock snapshot reader, for both loaders and every preset. It resets the manager first, so 5 and 6 are filled in after it */
int c_read(u8 *m, const u8 *b, u32 n, u32 x) {
  u32 l, i, k, cnt, mask, play; const u8 *p; int r;
  if (n < 12 || b[0] != 0x0a || b[1] != 0x87 || b[2] != 0x0e || b[3] != 0xc5) return o_read(m, b, n, x);
  l = b[4] << 8 | b[5]; if (l < 6 || l + 6 >= n || b[4 + l] != 0x0a || b[5 + l] != 0x86) return o_read(m, b, n, x);
  r = o_read(m, b + 4 + l, n - 4 - l, x); if (r < 0) return r;
  mask = b[7]; play = b[9]; cnt = (mask >> 1 & 1) + (mask >> 2 & 1);
  if (b[6] != 3 || b[8] || !mask || mask & ~6u || l != 6 + cnt * REC) return r;
  LOCK(m); p = b + 10;
  for (i = 1; i < 3; i++) if (mask >> i & 1) {
    CPY(store[i], p, REC); p += REC; store[i][NAME + 10] = 0; st.valid[i] = 1;
    for (k = 0; k < m[NK] && k < 64; k++) { u32 a = KN + 7 * k; if (store[i][a] != SLOT(m, 3)[a]) CPY(store[i] + a, SLOT(m, 3) + a, 7); }   /* the preset's lists rule */
    for (k = 0; k < m[NC] && k < 12; k++) { u32 a = CC + 9 * k; if (store[i][a] != SLOT(m, 3)[a]) CPY(store[i] + a, SLOT(m, 3) + a, 9); }
  }
  if ((play == 4 || play == 5) && st.valid[play - 3] && m[CUR] == 3) { CPY(store[0], SLOT(m, 3), REC); st.valid[0] = 1; CPY(SLOT(m, 3), store[play - 3], REC); st.holder = play; }
  st.six = 1; UNLOCK(m); return r;                  /* a preset that has 5 or 6 shows them */
}

/* edits that change every snapshot also change the stored ones */
static void shift(u32 base, u32 sz, u32 k, u32 n) { int s; u32 i; for (s = 0; s < 3; s++) { u8 *r = store[s] + base;
  for (i = k * sz; i < (n - 1) * sz; i++) r[i] = r[i + sz];
  r += (n - 1) * sz; r[0] = 0xe; if (sz == 7) r[6] = 0; else for (i = 1; i < 8; i++) r[i] = 0; } }
static void grow(u8 *m, u32 base, u32 sz, u32 k) { int s; LOCK(m); for (s = 0; s < 3; s++) CPY(store[s] + base + k * sz, SLOT(m, 0) + base + k * sz, sz); UNLOCK(m); }
static int find(u8 *m, u32 base, u32 sz, u32 n, u32 id) { u32 k; for (k = 0; k < n; k++) if (SLOT(m, 0)[base + k * sz] == id) return k; return -1; }
int c_knob_add(u8 *m, u32 id, u32 v, u32 t) { u32 n = m[NK]; int r = o_knob_add(m, id, v, t); if (m[NK] == n + 1 && n < 64) grow(m, KN, 7, n); return r; }
int c_cc_add(u8 *m, u32 id, u32 v) { u32 n = m[NC]; int r = o_cc_add(m, id, v); if (m[NC] == n + 1 && n < 12) grow(m, CC, 9, n); return r; }
int c_knob_del(u8 *m, u32 id) { u32 n = m[NK]; int k = find(m, KN, 7, n, id), r = o_knob_del(m, id); if (k >= 0 && m[NK] == n - 1) { LOCK(m); shift(KN, 7, k, n); UNLOCK(m); } return r; }
int c_cc_del(u8 *m, u32 id) { u32 n = m[NC]; int k = find(m, CC, 9, n, id), r = o_cc_del(m, id); if (k >= 0 && m[NC] == n - 1) { LOCK(m); shift(CC, 9, k, n); UNLOCK(m); } return r; }
/* swapping two footswitches: the stock code first saves both entries (0x280b91f4), clears and rebuilds the switches, then writes the values back crossed over (0x280b92e4) */
void c_cc_save(u8 *m, u32 a, u32 b) { int s, w; o_cc_save(m, a, b); LOCK(m);
  for (w = 0; w < 2; w++) { int x = find(m, CC, 9, m[NC], (w ? b : a) + 6); kept[w].ok = x >= 0; if (x >= 0) for (s = 0; s < 3; s++) CPY(kept[w].v[s], store[s] + CC + x * 9 + 1, 8); } UNLOCK(m); }
void c_cc_swap(u8 *m, u32 a, u32 b) { int s, w; o_cc_swap(m, a, b);
  for (w = 0; w < 2; w++) { int x = find(m, CC, 9, m[NC], (w ? b : a) + 6); if (x >= 0 && kept[!w].ok) for (s = 0; s < 3; s++) CPY(store[s] + CC + x * 9 + 1, kept[!w].v[s], 8); } }
void c_bypass(u8 *m, u32 b, u32 f) { int s; o_bypass(m, b, f); if (b < 22) for (s = 0; s < 3; s++) store[s][b] = SLOT(m, 0)[b]; }
int c_event(u8 *m, u8 *ev) {
  int r = o_event(m, ev), s; u32 i, *w = (u32 *)(ev + 8); u8 t[22];
  if (!ev || *(u16 *)(ev + 4) == 0xd3c8 || ev[4] != 5) return r;
  for (s = 0; s < 3; s++) { u8 *b = store[s]; if (!st.valid[s] && ev[5] != 0xe) continue;
    if (ev[5] == 0xd && w[0] < 22 && w[1] < 22) { t[0] = b[w[0]]; b[w[0]] = b[w[1]]; b[w[1]] = t[0]; }
    else if (ev[5] == 0xe && w[0] < 22) b[w[0]] = 0;
    else if (ev[5] == 0x27) { for (i = 0; i < 22; i++) t[i] = b[i]; for (i = 0; i < 22; i++) if (w[i] != i && w[i] < 22) b[w[i]] = t[i]; } }
  return r;
}

/* the screen and the switches, in Snapshot mode with six on */
#define SIX(v) (st.six && (v)[0x7e] == 1)
static const u8 strip[6] = { 3, 4, 5, 0, 1, 2 }, led[6] = { 4, 5, 6, 0, 1, 2 };
#define F3(a) FN(void (*)(u32, u32, u32), a)
#define F4(a) FN(void (*)(u32, u32, u32, u32), a)
static void draw(void) {
  u8 *m = MGR(), nb[12]; u32 h = holder(), i, now = m[CUR] == 3 ? h : m[CUR];
  FN(void (*)(void), 0x2808fc50)();
  FN(void (*)(u32, u32), 0x2808f174)(3, 0);
  for (i = 0; i < 6; i++) {
    u32 s = strip[i], on = i == now, c, rgb; u8 *r = i < 3 ? SLOT(m, i) : i == h ? SLOT(m, 3) : store[i - 3], *name;
    if (i > 3 && i != h && !st.valid[i - 3]) { r = 0; } else if (i == 3 && h != 3 && !st.valid[0]) r = 0;
    c = r ? r[COL] : 0; name = r ? r + NAME : 0; if (!name) { label(nb, i); name = nb; }
    FN(void (*)(u32), 0x2808f1e8)(s);
    FN(void (*)(u32, u32), 0x2808f174)(led[i], on || c);
    if (c) { rgb = FN(u32 (*)(u32, u32, u32), 0x280b4844)(FN(u32 (*)(void), 0x280a64e0)(), c, on); FN(void (*)(u32, u32), 0x2808f134)(led[i], rgb & 0xffffff); }
    else if (on) FN(void (*)(u32, u32), 0x2808f134)(led[i], *(u32 *)0x280a1d54);
    F4(0x2808f5b4)(s, 0, 0, 16); F3(0x2808f5f8)(s, 0, 3); F3(0x2808f638)(s, 0, 0);
    F4(0x2808f564)(s, 0, 7, i * 2 + on);            /* the camera: the stock set has 1-8 */
    F4(0x2808f344)(s, 0, 47, 16); F3(0x2808f384)(s, 0, 3); F3(0x2808f308)(s, 0, 3); FN(void (*)(u32, u32, u8 *), 0x2808f2a4)(s, 0, name);
  }
  FN(void (*)(void), 0x2808fc5c)(); FN(void (*)(void), 0x2808fc44)();
}
void c_draw(u8 *v) { if (SIX(v)) draw(); else o_draw(v); }
void c_redraw(u8 *v) { if (SIX(v)) draw(); else o_redraw(v); }
int c_switch(u8 *ev, u8 *v) {
  static const u8 who[8] = { 3, 4, 5, 255, 0, 1, 2, 255 };      /* FS1 FS2 FS3 MODE FS4 FS5 FS6 TAP */
  u32 id = ev[1], what = *(u32 *)(ev + 4), n;
  if (!SIX(v) || id < 10 || id > 25) return o_switch(ev, v);
  if (id < 18) return who[id - 10] == 255 ? o_switch(ev, v) : 0; /* touching one of the six does nothing here */
  n = who[id - 18]; if (n == 255) return o_switch(ev, v);
  if (what == 1) FN(void (*)(u8 *, u32), 0x280a1810)(v, n);
  return 0;
}
/* MODE held: 1 = done here, 0 = stock (Pedal Edit). The stock release does nothing once view+0x93 is clear. */
int c_mode_hold(void) {
  u8 *v = VIEW; int i; if (*(u8 *)0x2812f184 != 0 || v[0x7e] != 1) return 0; /* only on the Preset screen (0), in Snapshot mode */
  if (!v[0x93]) return 1;                           /* the same hold, reported again */
  st.six ^= 1; v[0x93] = v[0x81] = v[0x82] = v[0x90] = v[0x94] = 0; for (i = 0x98; i < 0xa0; i++) v[i] = 0; *(u32 *)(v + 0x70) = 50;
  if (!st.six) give_back();
  c_redraw(v); return 1;
}
