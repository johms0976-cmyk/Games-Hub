/* =====================================================================
   SEAT: the race from the driver's seat.
   ---------------------------------------------------------------------
   New for Rustwake. Used by the phones (js/phone-board.js) and by the
   one-screen page (js/seat-solo.js). It knows no rules: it is told where
   the cars are and draws what this driver would see.

   THE ROAD IS A FILM. bakery/seat.py put a camera in the real 3D board, at
   eye height, and took four pictures a space down each of the two lanes.
   A car standing on a space sees one of them exactly; a moving one sees
   two blended, each slid and scaled to where the other is.

     assets/seat/<track>/<lane>-<space>.webp   four steps, two by two, 800 x 450 each
     assets/seat/<track>/back.webp             behind you, one a space, for the mirror
     assets/seat/<road>.js                     where the camera stood and looked, and which cars
                                               and signs further on it could see from there

   A road that crosses itself also says how high it is (z) and how far the
   nose tips (tip, backtip): the camera climbed the ramps, so this does.

   ON TOP OF IT, all with the same camera: the limit on each sign, the other
   vehicles (assets/seat/low), your own bonnet, the panel, the needles, and
   your hands (assets/seat/dash). Like the sheets in js/rigs.js these come
   painted white and painted black, and are mixed into the seat's colour.
   ===================================================================== */
(function (root) {
'use strict';

const VER = '3', DIR = 'assets/seat/';
const W = 800, H = 450, STEPS = 4;
const F = 400 / Math.tan(40 * Math.PI / 180);          // these five are bakery/seat.py's
const EYE = .40, TOP = .1, DROP = .11, LANE = .245;
const GAPZOOM = .06;                                    // how much the middle distance grows from one picture to the next
const REACH = 14;                                       // spaces ahead that the sight lines were worked out for

/* The other vehicles: 36 headings, 12 x 3. bakery/dash_pack.py prints these. */
const LOW = { cell: 200, high: 156, cols: 12, rows: 3, ground: 136 / 156, wide: 1.22 };
/* The same, large, and only from behind (headings 5 to 13 of the 36): for the one in front of your nose. */
const NEAR = { cell: 450, high: 351, cols: 3, rows: 3, from: 5 };
/* bakery/dash.py's panel: how far each dial is from the middle, how far down, how big; and how far down its face the figure goes, to be clear of the wheel or bars. */
const DIALS = { ghost: [76, 352, 41, .42], v8: [80, 350, 44, -.3], bike: [58, 350, 40, .24], buggy: [74, 354, 41, -.3] };
const WHEEL = { ghost: [400, 404], v8: [400, 412], bike: [400, 402], buggy: [400, 406] };
const HANDS = { top: 230, high: 220, angles: 9, step: 12 };
const NIGHT = [.40, .38, .74], NIGHTRIG = [.72, .66, 1];
const MIRROR = { x: 298, y: 7, w: 204, h: 67, cols: 8, pw: 256, ph: 84, f: 128 / Math.tan(29 * Math.PI / 180), eye: .5, drop: .12 };

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const turn = a => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI; };
const mod = (a, n) => ((a % n) + n) % n;
const CALM = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- pictures ---------- */

function picture(src) {
  const p = { im: new Image(), ok: false, bad: false };
  p.done = new Promise(res => {
    p.im.onload = () => { const go = () => { p.ok = true; res(p); }; p.im.decode ? p.im.decode().then(go, go) : go(); };
    p.im.onerror = () => { p.bad = true; res(p); };
  });
  p.im.src = DIR + src + '?v=' + VER;
  return p;
}

/* A white-and-black picture in this colour. The canvas way is exact. A page opened straight off the disk may
   not read pixels, so there the browser's own filters do the same sum. */
const painted = new Map();
function paint(file, w, h, colour, gain) {
  const key = file + colour + (gain || ''), had = painted.get(key);
  if (had) return had;
  const it = { c: null };
  painted.set(key, it);
  if (painted.size > 60) painted.delete(painted.keys().next().value);
  const p = picture(file + '.webp');
  p.done.then(() => {
    if (p.bad) return;
    let m = null;
    pots.push(() => {
      try { m = m || Rigs.mixer(p.im, w, h, colour, gain); if (m.next()) return true; it.c = m.c; } catch (e) { it.c = byFilter(p.im, w, h, colour, gain); }
      it.new = true;
      return false;
    });
    if (!stirring) stir();
  });
  return it;
}
/* A few strips of paint, then let the page draw: a whole field of vehicles would otherwise hold it up for a second. */
const pots = [];
let stirring = false;
function stir() {
  stirring = true;
  const t = performance.now();
  while (pots.length && performance.now() - t < 7) if (!pots[0]()) pots.shift();
  if (pots.length) setTimeout(stir, 9); else stirring = false;
}
let filters = 0;
function byFilter(im, w, h, colour, gain) {
  const NS = 'http://www.w3.org/2000/svg', id = 'seatpaint' + (++filters), s = document.createElementNS(NS, 'svg');
  const lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); };
  const hex = colour.length === 4 ? colour.replace(/[0-9a-f]/gi, '$&$&') : colour, p = [1, 3, 5].map(k => lin(parseInt(hex.slice(k, k + 2), 16)));
  const times = v => v.map((a, k) => [0, 1, 2, 3, 4].map(j => j === k ? (2 * a * (gain ? gain[k] : 1)).toFixed(3) : 0).join(' ')).join(' ') + ' 0 0 0 1 0';
  s.setAttribute('width', 0); s.setAttribute('height', 0); s.style.position = 'absolute';
  s.innerHTML = '<filter id="' + id + '" filterUnits="userSpaceOnUse" x="0" y="0" width="' + w + '" height="' + h * 2 + '" color-interpolation-filters="linearRGB">' +
    '<feOffset in="SourceGraphic" dy="' + -h + '" result="black"/><feColorMatrix in="black" type="matrix" values="' + times(p.map(v => 1 - v)) + '" result="rest"/>' +
    '<feColorMatrix in="SourceGraphic" type="matrix" values="' + times(p) + '" result="paint"/><feComposite in="paint" in2="rest" operator="arithmetic" k1="0" k2="1" k3="1" k4="0"/></filter>';
  document.body.appendChild(s);
  const tall = document.createElement('canvas'), c = document.createElement('canvas'), g = tall.getContext('2d');
  tall.width = c.width = w; tall.height = h * 2; c.height = h;
  g.filter = 'url(#' + id + ')'; g.drawImage(im, 0, 0);
  c.getContext('2d').drawImage(tall, 0, 0);
  s.remove();
  return c;
}

/* What the camera knew about each road. The file calls Seat.road(). */
const roads = {}, asked = {};
function road(key, d) { roads[key] = d; }
function fetchRoad(key) {
  if (asked[key]) return;
  asked[key] = true;
  const s = document.createElement('script');
  s.src = DIR + key + '.js?v=' + VER;
  s.onerror = () => { delete asked[key]; };
  document.head.appendChild(s);
}

/* ---------- one view, in one element ---------- */

function mount(box) {
  const cv = document.createElement('canvas');
  let g = cv.getContext && cv.getContext('2d');
  if (!g) return null;
  cv.className = 'seatview';
  cv.setAttribute('role', 'img');
  cv.setAttribute('aria-label', 'The road from your seat');
  box.appendChild(cv);

  let T = null, key = '', data = null, night = false, tiles = new Map(), back = null, frameP = picture('dash/mirror.webp'), limits = {};
  let cars = null, you = -1, on = false, raf = 0, last = 0, dirty = true;
  let at = 0, off = -9, speed = 0, steer = 0, shake = 0, clock = 0, lit = [], lastTile = null, head = null, turning = false;

  /* track: { key, spaces }, corners: [{ at, limit, was }]. fresh: a new race, so nobody is anywhere yet. */
  function track(t, corners, fresh) {
    if (fresh) { cars = null; lit = []; }
    if (!T || T.key !== t.key) {
      T = t; night = /-night$/.test(t.key); key = t.key.replace(/-night$/, ''); data = roads[key] || null;
      for (const p of tiles.values()) p.im.src = '';
      tiles = new Map(); lastTile = null; back = null; cars = null; lit = [];
      if (on) fetchRoad(key);
    }
    limits = {};
    for (const c of corners || []) limits[c.at] = c;
    wake();
  }

  /* list: [{ t2, o, c, n, nm, cl, rg, b, f, h, hc, g }], mine: which of them is this driver */
  function update(list, mine) {
    const fresh = !cars || mine !== you || !list[mine] || (cars[mine] && (list[mine].cl !== cars[mine].cl || Math.abs(list[mine].t2 - at) > 24));
    cars = list; you = mine;
    if (on) for (const c of list) if (c !== list[mine] && !c.f) paintOf(c);     // paint them on the grid, not in the first bend
    if (fresh && list[mine]) { at = list[mine].t2; off = list[mine].o; speed = 0; lit = []; head = null; }
    wake();
  }

  function show(v) {
    on = !!v; cv.style.display = on ? '' : 'none';
    if (on && T) { fetchRoad(key); size(); wake(); }
  }
  function wake() { dirty = true; if (on && !raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }

  /* ----- which pictures ----- */

  const name = (lane, i) => lane + '-' + (i < 10 ? '0' : '') + i;
  function tile(lane, i, want) {
    const k = name(lane, i);
    let p = tiles.get(k);
    if (p) { tiles.delete(k); tiles.set(k, p); return p.ok ? p : null; }       // most lately used goes to the end
    if (!want) return null;
    p = picture(T.key + '/' + k + '.webp');
    p.done.then(() => { if (p.bad) setTimeout(() => { if (tiles.get(k) === p) tiles.delete(k); wake(); }, 1500); else wake(); });   // out of reach: ask again, but not at once
    tiles.set(k, p);
    if (tiles.size > 44) { const old = tiles.keys().next().value, o = tiles.get(old); if (lastTile && lastTile.p === o) lastTile = null; o.im.src = ''; tiles.delete(old); }
    return null;
  }
  /* The road ahead first, then the other lane, four at a time. */
  function fetchAhead() {
    let busy = 0;
    for (const p of tiles.values()) if (!p.ok && !p.bad) busy++;
    const i = Math.floor(at), lane = off > 0 ? 1 : 0;
    const want = (l, a) => { const k = mod(a, T.spaces); if (busy < 4 && !tiles.has(name(l, k))) { tile(l, k, true); busy++; } };
    for (let k = 0; k < 4; k++) want(lane, i + k);
    want(1 - lane, i); want(1 - lane, i + 1);
    for (let k = 4; k < 18; k++) want(lane, i + k);
    for (let k = 2; k < 6; k++) want(1 - lane, i + k);
    if (!back) { back = picture(T.key + '/back.webp'); back.done.then(wake); }
  }

  /* ----- the camera ----- */

  const cam = { x: 0, y: 0, z: 0, yaw: 0, c: 1, s: 0, cp: 1, sp: 0 };
  /* A road with a bridge has a height (z) and a tilt (tip) for each picture; the others are flat and have neither. */
  const along = (list, d) => { if (!list) return 0; const n = list.length, i = Math.floor(d); return lerp(list[mod(i, n)], list[mod(i + 1, n)], d - i); };
  /* A point of the road, d pictures along and m to the left. */
  function ground(d, m) {
    const w = data.way, n = w.length, i = Math.floor(d), f = d - i, a = w[mod(i, n)], b = w[mod(i + 1, n)], z = w[mod(i - 1, n)], e = w[mod(i + 2, n)];
    const tx = lerp(b[0] - z[0], e[0] - a[0], f), ty = lerp(b[1] - z[1], e[1] - a[1], f), l = Math.hypot(tx, ty) || 1;
    return { x: lerp(a[0], b[0], f) - ty / l * m, y: lerp(a[1], b[1], f) + tx / l * m, z: along(data.z, d), q: Math.atan2(ty, tx) };
  }
  function lookAt(d, u) {
    const y = l => { const a = data.look[l], n = a.length, i = Math.floor(d), p = a[mod(i, n)]; return p + turn(a[mod(i + 1, n)] - p) * (d - i); };
    const p = ground(d, (u * 2 - 1) * LANE), a = y(0), b = y(1);
    const nose = Math.atan(DROP - along(data.tip, d)); cam.cp = Math.cos(nose); cam.sp = Math.sin(nose);
    cam.x = p.x; cam.y = p.y; cam.z = p.z; cam.yaw = a + turn(b - a) * u; cam.c = Math.cos(cam.yaw); cam.s = Math.sin(cam.yaw);
  }
  function project(x, y, z) {
    const dx = x - cam.x, dy = y - cam.y, dz = z - TOP - EYE - cam.z, f = dx * cam.c + dy * cam.s;
    const far = f * cam.cp - dz * cam.sp, up = f * cam.sp + dz * cam.cp;
    return { far, x: 400 + F * (dx * cam.s - dy * cam.c) / far, y: 225 - F * up / far };
  }

  /* ----- drawing ----- */

  function cell(p, step, dx, zoom, alpha, dy) {
    const z = zoom || 1, hx = 400, hy = 172;             // it grows about the place where the road meets the sky
    g.globalAlpha = alpha;
    g.drawImage(p.im, (step % 2) * W, (step >> 1) * H, W, H, hx - hx * z + dx, hy - hy * z + (dy || 0), W * z, H * z);
  }
  /* The same, but in a bend the side it has slid away from fades out, so there is no edge to see. */
  const pad = document.createElement('canvas'), pg = pad.getContext('2d'); pad.width = W; pad.height = H;
  function slid(p, step, dx, zoom, alpha, dy) {
    if (Math.abs(dx) < 2) return cell(p, step, dx, zoom, alpha, dy);
    const main = g, soft = Math.min(170, 40 + Math.abs(dx) * 2);
    pg.globalCompositeOperation = 'copy'; pg.fillStyle = 'rgba(0,0,0,0)'; pg.fillRect(0, 0, W, H); pg.globalCompositeOperation = 'source-over';
    g = pg; cell(p, step, dx, zoom, 1, dy); g = main;
    const x = dx > 0 ? dx - 400 * (zoom - 1) : W + dx + 400 * (zoom - 1), m = pg.createLinearGradient(x, 0, x + (dx > 0 ? soft : -soft), 0);
    m.addColorStop(0, '#000'); m.addColorStop(1, 'rgba(0,0,0,0)');
    pg.globalCompositeOperation = 'destination-out'; pg.fillStyle = m; pg.fillRect(0, 0, W, H); pg.globalCompositeOperation = 'source-over';
    g.globalAlpha = alpha; g.drawImage(pad, 0, 0);
  }
  function scenery(d, lane, alpha) {
    const n = T.spaces * STEPS, i = Math.floor(d), f = d - i, a = mod(i, n), b = mod(i + 1, n);
    const p = tile(lane, a >> 2, true), q = f > .002 ? tile(lane, b >> 2, true) : null;
    if (!p && !q) {
      /* not here yet: the last picture will do if it was taken close by, and otherwise there is only sky and sand */
      const by = lastTile ? Math.abs(mod(lastTile.i - a + n / 2, n) - n / 2) : 99;
      if (by > 6) return false;
      if (alpha === 1) { cell(lastTile.p, lastTile.s, 0, 1, 1); g.globalAlpha = 1; }
      return true;
    }
    if (!q || !p) { const s = p ? a & 3 : b & 3; cell(p || q, s, 0, 1, alpha); lastTile = { p: p || q, s, i: p ? a : b }; g.globalAlpha = 1; return true; }
    const slide = F * Math.tan(clamp(turn(data.look[lane][b] - data.look[lane][a]), -.5, .5));
    const dip = data.tip ? F * (data.tip[b] - data.tip[a]) : 0;          // on a ramp the nose goes up or down between the two
    cell(p, a & 3, 0, 1, alpha);                         // under the edges the other two leave bare
    slid(q, b & 3, -(1 - f) * slide, (1 + f * GAPZOOM) / (1 + GAPZOOM), alpha, -(1 - f) * dip);
    slid(p, a & 3, f * slide, 1 + f * GAPZOOM, alpha * (1 - f), f * dip);
    lastTile = { p: f < .5 ? p : q, s: f < .5 ? a & 3 : b & 3, i: f < .5 ? a : b };
    g.globalAlpha = 1;
    return true;
  }

  let boards = [];                                         // where they are, so that no name covers one
  function signs(d, u) {
    boards = [];
    const n = T.spaces * STEPS, i = mod(Math.round(d), n), see = data.signs[u < .5 ? 0 : 1][i], font = '"Rustwake Plate","Arial Black",Arial,sans-serif';
    const near = see.map(k => { const s = data.posts[k]; return { s, p: project(s[1], s[2], s[3]) }; }).filter(o => o.p.far > .55).sort((a, b) => b.p.far - a.p.far);
    for (const { s, p } of near) {
      const c = limits[s[0]]; if (!c) continue;
      const r = .172 * F / p.far, q = ground(s[0] * STEPS - 2, 0).q, wide = Math.cos(turn(q - Math.atan2(s[2] - cam.y, s[1] - cam.x)));
      if (wide < .15 || r < 3 || p.x < -90 || p.x > W + 90) continue;      // under .15 it is seen from behind, or edge on: nothing to read
      if (r < 45) boards.push({ x: p.x - r * wide, y: p.y - r, w: 2 * r * wide, h: 2 * r });
      g.save(); g.translate(p.x, p.y); g.scale(Math.max(.3, wide), 1);
      if (c.limit !== c.was) { g.beginPath(); g.arc(0, 0, r * 1.1, 0, 7); g.lineWidth = r * .22; g.strokeStyle = c.limit > c.was ? '#2f9a3a' : '#ffb01e'; g.stroke(); }
      g.font = '400 ' + (r * 1.5).toFixed(1) + 'px ' + font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#1d1420'; g.fillText(c.limit, 0, r * .07);
      g.restore();
    }
  }

  function rival(it, c, d, yawSeen, x, y, far, f, alpha) {
    const col = mod(Math.round((yawSeen * 180 / Math.PI) / 10), 36), w = LOW.wide * f / far, h = w * LOW.high / LOW.cell;
    g.globalAlpha = alpha * .42; g.fillStyle = '#2a1022';
    g.beginPath(); g.ellipse(x, y, w * .27, w * .042, 0, 0, 7); g.fill();
    g.globalAlpha = alpha;
    const big = far < 5 && w * view.k > LOW.cell * 1.15 && col >= NEAR.from && col < NEAR.from + 9 ? paintOf(c, true) : null;
    if (big && big.c) { const n = col - NEAR.from; g.drawImage(big.c, (n % 3) * NEAR.cell, Math.floor(n / 3) * NEAR.high, NEAR.cell, NEAR.high, x - w / 2, y - h * LOW.ground, w, h); }
    else if (it.c) g.drawImage(it.c, (col % LOW.cols) * LOW.cell, Math.floor(col / LOW.cols) * LOW.high, LOW.cell, LOW.high, x - w / 2, y - h * LOW.ground, w, h);
    g.globalAlpha = 1;
    return { w, top: y - h * LOW.ground };
  }
  const paintOf = (c, near) => {
    const col = Rigs.okColour(c.c) ? c.c : '#c8a86b', S = near ? NEAR : LOW;
    return paint('low/' + Rigs.fileOf(Rigs.rigOf(c.cl, c.rg), col) + (near ? '-near' : ''), S.cell * S.cols, S.high * S.rows, col, night ? NIGHTRIG : null);
  };

  function traffic(d, u, dt) {
    const n = T.spaces, i = mod(Math.round(d), n * STEPS), sees = data.cars[u < .5 ? 0 : 1][i], show = [];
    cars.forEach((c, k) => {
      if (k === you || c.f) { lit[k] = 0; return; }
      const gone = mod(c.t2 - at + n / 2, n) - n / 2;     // how far ahead on the road, whatever lap it is on
      const b = c.o > 0 ? 1 : 0, j = clamp(Math.round(gone) - 1, 0, REACH - 1), seen = gone > .05 && gone <= REACH && (sees >> (2 * j + b) & 1);
      lit[k] = clamp((lit[k] == null ? (seen ? 1 : 0) : lit[k]) + (seen ? 1 : -1) * dt * 7, 0, 1);
      if (gone <= .05 || gone > REACH || !lit[k]) return;
      const q = ground((at + gone + .55 * Math.min(1, gone)) * STEPS, c.o / 9 * LANE), p = project(q.x, q.y, TOP + q.z);   // pushed on a little: a vehicle is longer than a space
      if (p.far > .5) show.push({ c, k, p, q, gone });
    });
    show.sort((a, b) => b.p.far - a.p.far); tags = [];
    show.forEach((o, r) => {
      const p = o.p, line = Math.atan2(o.q.y - cam.y, o.q.x - cam.x), hop = o.c.t2 % 1 ? Math.abs(Math.sin(o.c.t2 * 4.7)) * 5 / p.far : 0;
      const box2 = rival(paintOf(o.c), o.c, o.gone, turn(o.q.q - line) + Math.PI / 2, p.x, p.y - hop, p.far, F, lit[o.k]);
      if (r >= show.length - 2 && o.gone < 8 && o.c.nm) tags.unshift({ c: o.c, x: p.x + head, y: box2.top + box2.w * .13, a: lit[o.k] });
    });
  }
  /* The names of the two nearest. The same size on any screen; clear of the mirror and of each other. */
  let tags = [];
  function labels() {
    const f = clamp(12.5 / view.css, 11, 26), h = f * 1.45, had = [{ x: MIRROR.x - 20, y: view.y, w: MIRROR.w + 40, h: MIRROR.h + 32 }, ...boards];
    g.font = '600 ' + f.toFixed(1) + 'px "Segoe UI",system-ui,sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
    for (const t of tags) {
      if (t.x < view.x || t.x > view.x + view.w) continue;      // hardly in the picture: its name would hang over nothing
      const w = g.measureText(t.c.nm).width + f * 1.75, b = { x: clamp(t.x - w / 2, view.x + 5, view.x + view.w - w - 5), y: Math.max(t.y - h, view.y + 4), w, h };
      for (let n = 0; n < 3; n++) for (const o of had) if (b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h + 2 && b.y + b.h + 2 > o.y) b.y = o.y + o.h + 3;
      had.push(b);
      g.globalAlpha = t.a * .86; g.fillStyle = '#1d1420'; g.beginPath(); pill(b.x, b.y, w, h, h * .28); g.fill();
      g.globalAlpha = t.a; g.fillStyle = t.c.c; g.beginPath(); g.arc(b.x + f * .8, b.y + h / 2, f * .32, 0, 7); g.fill(); g.lineWidth = 1.2; g.strokeStyle = '#fff4dd'; g.stroke();
      g.fillStyle = '#fff4dd'; g.fillText(t.c.nm, b.x + f * 1.35, b.y + h / 2 + .5);
    }
    g.globalAlpha = 1;
  }
  function pill(x, y, w, h, r) { g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

  /* Who is on your tail. */
  function mirror() {
    const M = MIRROR, x0 = M.x, y0 = view.y + M.y, n = T.spaces;
    g.save(); g.beginPath(); pill(x0, y0, M.w, M.h, 16); g.clip();
    g.fillStyle = night ? '#4a2f80' : '#f0a860'; g.fillRect(x0, y0, M.w, M.h);
    g.translate(x0 + M.w, y0); g.scale(-M.w / M.pw, M.w / M.pw);          // a mirror swaps left and right
    if (back && back.ok) {
      const i = Math.floor(at), f = at - i, one = (k, a) => { k = mod(k, n); g.globalAlpha = a; g.drawImage(back.im, (k % M.cols) * M.pw, Math.floor(k / M.cols) * M.ph, M.pw, M.ph, 0, 0, M.pw, M.ph); };
      one(i, 1); if (f > .01) one(i + 1, f);
      g.globalAlpha = 1;
    }
    const me = ground(at * STEPS, 0), yaw = (() => { const a = data.back, i = Math.floor(at), p = a[mod(i, n)]; return p + turn(a[mod(i + 1, n)] - p) * (at - i); })(), c = Math.cos(yaw), s = Math.sin(yaw), ph = Math.atan(M.drop - along(data.backtip, at)), show = [];
    cars.forEach((o, k) => {
      const gone = -(mod(o.t2 - at + n / 2, n) - n / 2);
      if (k === you || o.f || gone < .3 || gone > 7) return;
      const q = ground((at - gone - .5 * Math.min(1, gone)) * STEPS, o.o / 9 * LANE), dx = q.x - me.x, dy = q.y - me.y, f = dx * c + dy * s, eye = M.eye - q.z + me.z, far = f * Math.cos(ph) + eye * Math.sin(ph);
      if (far > .5) show.push({ o, q, far, x: M.pw / 2 + M.f * (dx * s - dy * c) / far, y: M.ph / 2 - M.f * (f * Math.sin(ph) - eye * Math.cos(ph)) / far, a: Math.atan2(dy, dx) });
    });
    show.sort((a, b) => b.far - a.far).forEach(v => rival(paintOf(v.o), v.o, 0, turn(v.q.q - v.a) + Math.PI / 2, v.x, v.y, v.far, M.f, 1));
    g.restore();
    if (frameP.ok) g.drawImage(frameP.im, x0 - 18, y0 - 14, M.w + 36, (M.w + 36) * frameP.im.height / frameP.im.width);
    else { g.lineWidth = 6; g.strokeStyle = '#2c1a24'; g.beginPath(); pill(x0, y0, M.w, M.h, 16); g.stroke(); }
  }

  /* The two dials: how fast you are going, and how much the engine has left. The gear is on the hub of the wheel, where nothing covers it. */
  function dial(x, y, r, low, v, zones, text, small, warn) {
    const A = -225 * Math.PI / 180, B = 45 * Math.PI / 180, dark = night;
    const face = g.createRadialGradient(x - r * .3, y - r * .4, r * .1, x, y, r); face.addColorStop(0, dark ? '#ffdf9c' : '#fff6e0'); face.addColorStop(1, dark ? '#c98a4c' : '#e2cba2');
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = face; g.fill();
    if (zones) for (const [a, b, c] of zones) { g.beginPath(); g.arc(x, y, r * .8, lerp(A, B, a), lerp(A, B, b)); g.lineWidth = r * .17; g.strokeStyle = c; g.stroke(); }
    g.lineCap = 'butt'; g.strokeStyle = '#2a1a22';
    for (let i = 0; i <= 12; i++) { const a = lerp(A, B, i / 12), big = i % 3 === 0; g.lineWidth = big ? 2.6 : 1.4; g.beginPath(); g.moveTo(x + Math.cos(a) * r * (big ? .7 : .78), y + Math.sin(a) * r * (big ? .7 : .78)); g.lineTo(x + Math.cos(a) * r * .9, y + Math.sin(a) * r * .9); g.stroke(); }
    g.fillStyle = warn ? '#c4231b' : '#2a1a22'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '400 ' + (r * .6).toFixed(1) + 'px "Rustwake Plate","Arial Black",Arial,sans-serif'; if (text !== '') g.fillText(text, x, y + r * low);     // where no wheel covers it
    if (text === '' || low > 0) { g.font = '700 ' + (r * .22).toFixed(1) + 'px "Segoe UI",system-ui,sans-serif'; g.fillText(small, x, y - r * .42); }
    const a = lerp(A, B, clamp(v, 0, 1));
    g.lineCap = 'round'; g.lineWidth = r * .1; g.strokeStyle = '#d8322a'; g.beginPath(); g.moveTo(x - Math.cos(a) * r * .18, y - Math.sin(a) * r * .18); g.lineTo(x + Math.cos(a) * r * .74, y + Math.sin(a) * r * .74); g.stroke();
    g.beginPath(); g.arc(x, y, r * .12, 0, 7); g.fillStyle = '#2a1a22'; g.fill();
  }

  /* What a tall window has above the picture: the edge of the roof. */
  function roof() {
    if (view.y >= -1) return;
    const y = view.y - 20, a = view.x - 20, b = view.x + view.w + 20, sag = 10;
    const c = g.createLinearGradient(0, view.y, 0, sag); c.addColorStop(0, night ? '#1a1020' : '#3a2028'); c.addColorStop(1, night ? '#2c1a34' : '#6b3a30');
    const edge = () => { g.moveTo(a, sag + 14); g.quadraticCurveTo(400, sag - 12, b, sag + 14); };
    g.beginPath(); edge(); g.lineTo(b, y); g.lineTo(a, y); g.closePath(); g.fillStyle = c; g.fill();
    g.beginPath(); edge(); g.lineWidth = 7; g.strokeStyle = night ? '#120a18' : '#2a161e'; g.stroke();
    g.fillStyle = night ? '#4a3452' : '#a8704e';
    for (let x = 400 - 270; x <= 400 + 270; x += 60) { g.beginPath(); g.arc(x, sag - 14 + 26 * Math.pow((x - 400) / (view.w / 2 + 20), 2) * .5, 3.2, 0, 7); g.fill(); }
  }

  function streaks() {
    const k = clamp((Math.abs(speed) - 3) / 9, 0, 1); if (!k || CALM) return;
    g.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      const s = i % 2 ? 1 : -1, life = mod(clock * (1.1 + (i * 37 % 10) / 12) + i * .618, 1), a = (i * 53 % 100) / 100, x = 400 + s * (150 + 420 * life * (.6 + a)), y = 190 + (a * 190 - 25) * (.25 + life * 1.2), l = 26 + 70 * life;
      g.globalAlpha = k * .42 * Math.sin(Math.PI * life); g.strokeStyle = night ? '#c9a2ff' : '#ffe2ac'; g.lineWidth = 1.5 + 3 * life;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + s * l, y + l * (a - .1) * .55); g.stroke();
    }
    g.globalAlpha = 1;
  }

  const view = { x: 0, y: 0, w: W, h: H, k: 1, css: 1 }, NARROW = 540;
  function size() {
    const w = cv.clientWidth || box.clientWidth || 375, h = cv.clientHeight || box.clientHeight || 211, d = clamp(root.devicePixelRatio || 1, 1, 3), q = Math.min(1, 1400 / (w * d));
    const cw = Math.round(w * d * q), ch = Math.round(h * d * q);
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    view.k = Math.min(Math.max(cw / W, ch / H), Math.max(cw / W, cw / NARROW)); view.css = view.k / (d * q); view.w = cw / view.k; view.h = ch / view.k;
    view.x = (W - view.w) / 2; view.y = H - view.h;      // a wide window loses sky, never the panel; a tall one gets a roof
  }

  function draw(dt) {
    size();
    const me = cars && cars[you];
    g.setTransform(1, 0, 0, 1, 0, 0);
    const sky = g.createLinearGradient(0, 0, 0, cv.height);        // sky and sand, until the pictures are here
    (night ? [[0, '#241a52'], [.42, '#8a4a92'], [.44, '#5a2f6e'], [1, '#2c1a44']] : [[0, '#62c9d2'], [.42, '#f6dcae'], [.44, '#f2a058'], [1, '#d9632c']]).forEach(([a, c]) => sky.addColorStop(a, c));
    g.fillStyle = sky; g.fillRect(0, 0, cv.width, cv.height);
    if (!me || !data) return;
    const d = at * STEPS, u = clamp((off + 9) / 18, 0, 1), moving = Math.abs(speed) > .3 && !CALM;
    const bob = moving ? Math.sin(clock * 21) * clamp(Math.abs(speed) / 9, 0, 1) * 1.7 : 0, sway = shake && !CALM ? Math.sin(clock * 34) * 13 * shake : 0;
    g.setTransform(view.k, 0, 0, view.k, -view.x * view.k, (-view.y + bob) * view.k);
    if (sway) { g.translate(400 + sway, 240); g.rotate(sway * .0045); g.scale(1.05, 1.05); g.translate(-400, -240); }
    const lane = u < .5 ? 0 : 1;
    /* A window narrower than the picture turns its head: towards where the road is going, as far as there is picture. */
    lookAt(d, u);
    const to = ground(d + 9, 0), go = project(to.x, to.y, TOP + to.z), room = Math.max(0, (W - view.w) / 2), aim = clamp(go.far > .3 ? 400 - go.x : 0, -room, room);
    head = head == null || CALM ? aim : head + (aim - head) * (1 - Math.exp(-dt * 5)); if (Math.abs(aim - head) < .4) head = aim;
    turning = head !== aim;
    g.save(); g.translate(head, 0);
    if (scenery(d, lane, 1)) {
      if (u > .02 && u < .98) scenery(d, 1 - lane, lane ? 1 - u : u);
      signs(d, u); traffic(d, u, dt); streaks();
    } else tags = [];
    g.restore();

    /* your own vehicle */
    const cls = DIALS[me.cl] ? me.cl : 'ghost', col = Rigs.okColour(me.c) ? me.c : '#c8a86b', pale = Rigs.fileOf('', col), gain = night ? NIGHT : null, rig = Rigs.rigOf(cls, me.rg);
    const body = paint('dash/body-' + rig + pale, W, H, col, gain), panel = paint('dash/panel-' + cls + pale, W, H, col, gain), hands = paint('dash/hands-' + cls + pale, W, HANDS.high * HANDS.angles, col, gain);
    const lx = -steer * 7, ly = -bob * .7;
    g.save(); g.translate(lx * .6, ly * 1.4); if (body.c) g.drawImage(body.c, 0, 0); g.restore();
    roof(); mirror(); labels();                          // a tall funnel goes up past the roof, not over it
    g.translate(lx, ly);
    if (panel.c) g.drawImage(panel.c, 0, 0);
    if (!panel.c) return;
    const [dx, y, r, low] = DIALS[cls], full = me.hc || 6, left = clamp(me.h == null ? full : me.h, 0, full);
    dial(400 - dx, y, r, low, .04 + Math.abs(speed) / 13, null, '', 'SPEED');
    dial(400 + dx, y, r, low, 1 - left / full, [[0, .5, '#3aa79c'], [.5, .78, '#f0b23a'], [.78, 1, '#d8322a']], left, 'ENGINE', left < 2);
    if (hands.c) {
      const deg = clamp(steer, -1, 1) * 40, k = clamp(Math.round(deg / HANDS.step) + 4, 0, HANDS.angles - 1), rest = (deg - (k - 4) * HANDS.step) * Math.PI / 180, [wx, wy] = WHEEL[cls];
      g.save(); g.translate(wx, wy); g.rotate(rest * (cls === 'bike' ? .16 : 1)); g.translate(-wx, -wy); g.drawImage(hands.c, 0, (k + 1) * HANDS.high - 4, W, 2, 0, HANDS.top + HANDS.high - 3, W, 34);      // the arms go on below, or a tilt shows where the picture ends
      g.drawImage(hands.c, 0, k * HANDS.high + 1, W, HANDS.high - 2, 0, HANDS.top + 1, W, HANDS.high - 2); g.restore();
    }
    if (!hands.c) return;
    const [hx, hy] = WHEEL[cls];
    g.beginPath(); g.arc(hx, hy, 19, 0, 7); g.fillStyle = night ? '#e0a868' : '#fff1d2'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#2a1a22'; g.stroke();
    g.font = '400 28px "Rustwake Plate","Arial Black",Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#2a1a22'; g.fillText(me.g || 1, hx, hy + 1.5);
  }

  function tick(now) {
    raf = 0;
    if (!on) return;
    const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now; clock += dt;
    if (!data && T) data = roads[key] || null;
    const me = cars && cars[you]; let busy = false;
    if (me && data) {
      /* The telly says where the car is twenty times a second. Ease towards it, so it rolls rather than steps. */
      const was = at, ease = 1 - Math.exp(-dt * 13);
      at += (me.t2 - at) * ease; if (Math.abs(me.t2 - at) < .004) at = me.t2;
      off += (me.o - off) * ease; if (Math.abs(me.o - off) < .06) off = me.o;
      const v = dt ? (at - was) / dt : 0;
      speed += (v - speed) * (1 - Math.exp(-dt * 9)); if (Math.abs(speed) < .02) speed = 0;
      if (v < -4) shake = 1; else shake = Math.max(0, shake - dt * 1.7);
      const d = at * STEPS, bend = turn(ground(d + 5, 0).q - ground(d, 0).q);
      const s = clamp(-bend * 1.15, -1, 1) * (speed ? 1 : .22);     // parked, the wheel is nearly straight and the dials are clear
       steer += (s - steer) * (1 - Math.exp(-dt * 7)); if (Math.abs(s - steer) < .004) steer = s;
      fetchAhead();
      busy = turning || at !== me.t2 || off !== me.o || speed || shake || steer !== s || cars.some((c, k) => lit[k] > 0 && lit[k] < 1);
    } else if (!data || !me) busy = !!T && !data;
    for (const it of painted.values()) if (it.new) { it.new = false; dirty = true; }
    if (dirty || busy) { dirty = false; draw(dt); }
    /* Asleep between turns: looking again now and then is enough to notice a picture that has arrived. */
    if (busy) raf = requestAnimationFrame(tick);
    else { clearTimeout(tick.t); tick.t = setTimeout(() => { if (on && !raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }, 220); }
  }

  root.addEventListener('resize', wake);
  show(false);
  return {
    el: cv, track, cars: update, show, wake,
    get on() { return on; },
    get state() { return { at, off, speed, steer, tiles: tiles.size, ready: !!(data && lastTile) }; }
  };
}

root.Seat = { mount, road };
})(typeof window !== 'undefined' ? window : globalThis);
