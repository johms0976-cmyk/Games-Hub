/* =====================================================================
   RIGS: the 24 vehicles, where one sits on a track, and how it is drawn.
   ---------------------------------------------------------------------
   New for Rustwake (it is not part of the game this was forked from).
   Loaded by index.html, the telly and the phones, so all three put the
   same rig in the same place. It knows no rules.

   THE BOARDS ARE PICTURES AT AN ANGLE. bakery/track.py renders each one
   and writes, for every space, what a flat board did not need:
     lanes[i]  [nx, ny]   screen pixels per lane unit (a lane is 9 units out)
     pose[i]   [scale, heading]   how big a rig is there, and which way it
                          points in the WORLD: degrees, anticlockwise, 0 = right
     under        [from, to]: the stretch of road that runs beneath the bridge,
     deck         [picture, x, y, w, h]: and what hangs over it. Only on a lap
                          that crosses itself. A rig in that stretch is drawn
                          first, then the deck, then all the others.
   The heading picks a rendered frame. Turning a picture of a rig on the
   screen would show its roof tipping over; a frame per heading does not.

   THE SHEETS (bakery/sheets.py), one per rig: 36 headings, 12 x 3 cells of
   160 px, three times over: painted white, painted black, and the shadow at
   half size. The player's colour is mixed from the first two:
       light = black + colour * (white - black)
   which is what Blender would have drawn in that colour, so the body is
   always mainly the colour the player picked. Both are stored half as
   bright as life. A pale colour takes the -pale sheet, with slate trim.
   ===================================================================== */
(function (root) {
'use strict';

const VER = '2';
const DIR = 'assets/rigs/';
/* Six styles for each of the four types. They look different and drive the same. The first word of each is a slot, not a description:
   the vehicles were all rebuilt once (bakery/rigs3.py) and kept the old ids, so what a player chose before still works. */
const STYLES = {
  ghost: [['needle', 'Swordfish'], ['torpedo', 'Dud'], ['manta', 'Manta'], ['duster', 'Crop Duster'], ['barrels', 'Drillhead'], ['vulture', 'Vulture']],
  v8:    [['tug', 'Icebreaker'], ['hammer', 'Hammerhead'], ['lifeboat', 'Beachhead'], ['loco', 'Off the Rails'], ['bus', 'School Run'], ['longhorn', 'Longhorn']],
  bike:  [['seahorse', 'Moray'], ['outboard', 'Outboard'], ['skiff', 'Storm Jib'], ['jerry', 'Drag Anchor'], ['mono', 'Paddlewheel'], ['trolley', 'Trolley Dash']],
  buggy: [['crab', 'Fiddler'], ['turtle', 'Snapper'], ['buoy', 'Bell Buoy'], ['scorpion', 'Scorpion'], ['tractor', 'Harrow'], ['sofa', 'Scoop']]
};
const NAMES = {};
for (const k in STYLES) for (const [id, name] of STYLES[k]) NAMES[id] = name;

const CELL = 160, COLS = 12, ROWS = 3, BRIGHT = 2;
const SIZE = 86;                 // board pixels a cell covers at scale 1
const GROUND = 0.62;             // how far down its cell a rig touches the ground
const NS = 'http://www.w3.org/2000/svg';

const stylesOf = cls => STYLES[cls] || STYLES.ghost;
/* The rig a car wears: its own if it belongs to the type it is driving, else the type's first. */
const rigOf = (cls, rig) => stylesOf(cls).some(s => s[0] === rig) ? rig : stylesOf(cls)[0][0];
const nameOf = rig => NAMES[rig] || '';
const anyRig = cls => { const s = stylesOf(cls); return s[Math.floor(Math.random() * s.length)][0]; };

const svg = (n, at, parent) => {
  const e = document.createElementNS(NS, n);
  for (const k in at) e.setAttribute(k, at[k]);
  if (parent) parent.appendChild(e);
  return e;
};
const turn = d => ((d % 360) + 540) % 360 - 180;       // the short way round

/* ---------- where a rig is ---------- */

/* total may be fractional (between two spaces) or negative (the grid). */
function pose(t, total, off) {
  const n = t.spaces, i = Math.floor(total), f = total - i;
  const a = ((i % n) + n) % n, b = (a + 1) % n;
  const P = t.spacePts, L = t.lanes, Q = t.pose;
  const mix = (u, v) => u + (v - u) * f;
  return {
    x: mix(P[a][0], P[b][0]) + mix(L[a][0], L[b][0]) * off,
    y: mix(P[a][1], P[b][1]) + mix(L[a][1], L[b][1]) * off,
    s: mix(Q[a][0], Q[b][0]),
    h: Q[a][1] + turn(Q[b][1] - Q[a][1]) * f,
    under: !!(t.under && t.under.length) && a + f >= t.under[0] && a + f <= t.under[1]
  };
}

/* ---------- paint ---------- */

const okColour = c => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(c || ''));
const rgb = c => { const h = c.length === 4 ? c.replace(/[0-9a-f]/gi, '$&$&') : c; return [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16)); };
const lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); };
const isPale = c => Math.min(...rgb(c)) > 200;
const fileOf = (rig, colour) => rig + (isPale(colour) ? '-pale' : '');

const pics = new Map();
function pic(file) {
  let p = pics.get(file);
  if (!p) {
    p = new Promise(res => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => res(null);
      im.src = DIR + file + '.webp?v=' + VER;
    });
    pics.set(file, p);
  }
  return p;
}

const LIN = new Float32Array(256), ENC = new Uint8ClampedArray(4097);
for (let i = 0; i < 256; i++) LIN[i] = lin(i);
for (let i = 0; i <= 4096; i++) { const v = i / 4096; ENC[i] = Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - .055)); }

/* A picture that was rendered painted white (the top half) and painted black (the bottom half), in the driver's colour.
   `gain` is the light it stands in, one figure for each of red, green and blue. Throws when the browser will not hand the pixels back.
   mixer() does it a strip at a time, so a big one can be painted without holding the page up: call next() until it gives false. */
function mixer(im, W, H, colour, gain) {
  const c = document.createElement('canvas'), t = document.createElement('canvas'), STRIP = 96; c.width = t.width = W; c.height = H; t.height = STRIP;
  const g = t.getContext('2d', { willReadFrequently: true }), out = c.getContext('2d'), p = rgb(colour).map(lin), l = (gain || [1, 1, 1]).map(v => v * BRIGHT);
  let y = 0;
  return { c, next() {
    const h = Math.min(STRIP, H - y);
    g.clearRect(0, 0, W, STRIP); g.drawImage(im, 0, H + y, W, h, 0, 0, W, h);
    const dark = g.getImageData(0, 0, W, h).data;
    g.clearRect(0, 0, W, STRIP); g.drawImage(im, 0, y, W, h, 0, 0, W, h);
    const px = g.getImageData(0, 0, W, h), d = px.data;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      for (let k = 0; k < 3; k++) {
        const b = LIN[dark[i + k]], v = l[k] * (b + p[k] * Math.max(0, LIN[d[i + k]] - b));
        d[i + k] = ENC[v >= 1 ? 4096 : (v * 4096) | 0];
      }
    }
    out.putImageData(px, 0, y);
    return (y += h) < H;
  } };
}
function mix(im, W, H, colour, gain) { const m = mixer(im, W, H, colour, gain); while (m.next()); return m.c; }

/* The rig in the driver's colour, with its shadow and a rim that keeps it clear of the road.
   Resolves to a URL, or null when this browser will not hand the pixels back (a page opened straight off the disk). */
const sheets = new Map();
function sheet(rig, colour, edge) {
  const key = rig + colour + edge;
  let s = sheets.get(key);
  if (s) return s;
  s = pic(fileOf(rig, colour)).then(im => {
    if (!im) return null;
    const W = COLS * CELL, H = ROWS * CELL;
    const make = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
    try {
      const lit = mix(im, W, H, colour);

      /* The rim: the players' own rigs a broad pale one, the rest a thin one. */
      const ring = make(), r = ring.getContext('2d'), w = edge === 'light' ? 4.4 : 2.4;
      for (let k = 0; k < 12; k++) r.drawImage(lit, Math.cos(k * Math.PI / 6) * w, Math.sin(k * Math.PI / 6) * w);
      r.globalCompositeOperation = 'source-in'; r.fillStyle = edge === 'light' ? '#fff6e0' : '#ffe3b0'; r.fillRect(0, 0, W, H);

      const out = make(), o = out.getContext('2d');
      o.drawImage(im, 0, H * 2, W / 2, H / 2, 0, 0, W, H);
      o.drawImage(ring, 0, 0); o.drawImage(lit, 0, 0);
      return new Promise(res => out.toBlob(b => res(b ? URL.createObjectURL(b) : null), 'image/png'));
    } catch (e) { return null; }
  }).catch(() => null);
  sheets.set(key, s);
  return s;
}

/* ---------- one rig on the board ---------- */

/* Builds the rig inside g. Everything that moves goes through place(). car: { cls, rig, color, carNum, isBot } */
function build(g, car) {
  const human = !car.isBot, colour = okColour(car.color) ? car.color : '#c8a86b', rig = rigOf(car.cls, car.rig);
  const body = svg('g', { class: 'rig-body' }, g);

  /* The stand-in while the picture loads: a crate on four wheels. */
  const drawn = svg('g', { class: 'rig-drawn' }, body);
  for (const [x, y] of [[-15, -12], [7, -12], [-15, 7], [7, 7]])
    svg('rect', { x, y, width: 9, height: 5, rx: 1.5, fill: '#1d1420' }, drawn);
  svg('path', { d: 'M22 0 L15 -8 L-20 -9 L-20 9 L15 8 Z', fill: colour, 'stroke-linejoin': 'round',
                stroke: human ? '#fff6e0' : '#1d1420', 'stroke-width': 2 }, drawn);
  svg('circle', { cx: 2, cy: 0, r: 4.5, fill: '#ffeccb' }, drawn);

  const it = { g, body, drawn, cell: null, frame: -1 };
  if (human && car.carNum != null) {
    it.tag = svg('g', { class: 'rig-tag' }, g);
    svg('circle', { r: 8, fill: '#fff6e0', stroke: '#1d1420', 'stroke-width': 1.5 }, it.tag);
    svg('text', { y: 3.6, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 800, fill: '#1d1420' }, it.tag)
      .textContent = car.carNum;
  }

  const show = make => {
    it.cell = svg('svg', { width: SIZE, height: SIZE, x: -SIZE / 2, y: -SIZE * GROUND,
                           viewBox: '0 0 ' + CELL + ' ' + CELL }, body);
    make(it.cell);
    drawn.style.display = 'none';
    it.frame = -1;
    if (it.at) place(it, it.at);
  };
  sheet(rig, colour, human ? 'light' : 'dark').then(async url => {
    const W = COLS * CELL, H = ROWS * CELL;
    if (url) return show(c => svg('image', { href: url, width: W, height: H }, c));
    /* No canvas (a file:// page). The same sum, done by the browser: the white picture times the colour,
       plus the black one times what the colour leaves over. */
    const im = await pic(fileOf(rig, colour));
    if (!im) return;
    const c = rgb(colour).map(lin), id = 'rigpaint' + colour.slice(1), top = g.ownerSVGElement || g;
    const gain = (name, v) => {
      if (document.getElementById(name)) return;
      const f = svg('filter', { id: name, 'color-interpolation-filters': 'linearRGB', x: 0, y: 0, width: 1, height: 1 }, svg('defs', {}, top));
      svg('feColorMatrix', { type: 'matrix', values: [0, 1, 2].map(k => [0, 1, 2, 3, 4].map(j => j === k ? (BRIGHT * v[k]).toFixed(3) : 0).join(' ')).join(' ') + ' 0 0 0 1 0' }, f);
    };
    gain(id, c); gain(id + 'k', c.map(v => 1 - v));
    const href = im.src;
    show(cell => {
      const part = (dy, dh, extra) => {
        const s = svg('svg', { width: W, height: H, viewBox: '0 ' + dy + ' ' + (dh === H ? W : W / 2) + ' ' + dh, preserveAspectRatio: 'none', overflow: 'hidden' }, cell);
        svg('image', Object.assign({ href, width: W, height: H * 2.5 }, extra), s);
        return s;
      };
      part(H * 2, H / 2, {});
      part(H, H, { filter: 'url(#' + id + 'k)' });
      part(0, H, { filter: 'url(#' + id + ')' }).style.mixBlendMode = 'plus-lighter';
    });
  });
  return it;
}

/* at: { x, y, s, h } from pose(), plus
     key   how far the rig has rolled, in spaces: it bounces on its springs
     lift  0..1 while it is in the air, wiping out and being put back
     big   makes it larger than life (a phone showing the whole track)     */
function place(it, at) {
  it.at = at;
  const s = at.s * (at.big || 1), deg = ((at.h % 360) + 360) % 360, moving = Math.abs((at.key || 0) % 1) > .001;
  it.g.setAttribute('transform', 'translate(' + at.x.toFixed(1) + ' ' + at.y.toFixed(1) + ') scale(' + s.toFixed(3) + ')');
  const col = Math.round(deg / 10) % 36, lean = turn(col * 10 - deg);     // the few degrees between two frames
  const hop = -40 * (at.lift || 0) - (moving ? Math.abs(Math.sin(at.key * Math.PI * 1.5)) * 1.6 : 0);
  it.body.setAttribute('transform', 'translate(0 ' + hop.toFixed(1) + ')' + (it.cell ? ' rotate(' + lean.toFixed(1) + ')' : ''));
  if (it.cell) {
    if (col !== it.frame) {
      it.frame = col;
      it.cell.setAttribute('viewBox', (col % COLS) * CELL + ' ' + Math.floor(col / COLS) * CELL + ' ' + CELL + ' ' + CELL);
    }
  } else it.drawn.setAttribute('transform', 'scale(1 .81) rotate(' + (-deg).toFixed(1) + ')');
  it.tagAt = 'translate(0 ' + (-40 + hop).toFixed(1) + ')'; tagTo(it);
  it.g._y = at.y;
}

/* The number over a driver's rig. Under the bridge it stands apart from the rig, over the deck: it is how you find yourself down there. */
function tagTo(it) {
  if (it.tag) it.tag.setAttribute('transform', (it.tag.parentNode === it.g ? '' : it.g.getAttribute('transform') + ' ') + it.tagAt);
}

/* ---------- the layer they all stand in ---------- */

function layer(parent, t) {
  const one = () => svg('g', { class: 'rigs' + (t && t.night ? ' night' : '') }, parent);
  if (!t || !t.deck || !t.deck.length) { const g = one(); return { low: g, high: g }; }
  const low = one(), [href, x, y, width, height] = t.deck;
  svg('image', { href, x, y, width, height, class: 'rig-deck' }, parent);
  return { low, high: one(), top: one() };
}
/* Nearer the camera is lower on the picture, and drawn later. */
function stack(lay, it) {
  const home = it.at && it.at.under ? lay.low : lay.high, g = it.g;
  if (g.parentNode !== home) home.appendChild(g);
  if (lay.top) {
    if (it.tag) { const to = home === lay.low ? lay.top : g; it.tag._g = g; if (it.tag.parentNode !== to) { to.appendChild(it.tag); tagTo(it); } }
    for (const x of [...lay.top.childNodes]) if (!x._g.isConnected) x.remove();         // its rig has gone
  }
  while (g.nextSibling && g.nextSibling._y < g._y) home.insertBefore(g.nextSibling, g);
  while (g.previousSibling && g.previousSibling._y > g._y) home.insertBefore(g, g.previousSibling);
}

/* ---------- the big picture on a card ---------- */

/* Plain HTML, because the telly sends some of these sheets to the phones. */
const BIG = '400 300';                  // how large a portrait is, for the svg
let cuts = 0;
function portrait(cls, colour, rig) {
  const c = okColour(colour) ? colour : '#d8322a', k = DIR + fileOf(rigOf(cls, rig), c) + '-big';
  /* A page opened straight off the disk may not use a picture as a css mask, so there the same shape is cut by an svg filter. */
  const cut = 'rk' + (++cuts);
  const paint = location.protocol === 'file:' ?
    '<svg viewBox="0 0 ' + BIG + '" style="position:absolute;inset:0;width:100%;height:100%;mix-blend-mode:multiply"><filter id="' + cut + '" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feFlood flood-color="' + c +
    '"/><feComposite in2="SourceAlpha" operator="in"/></filter><image href="' + k + '-paint.webp" width="' + BIG.split(' ')[0] + '" height="' + BIG.split(' ')[1] + '" filter="url(#' + cut + ')"/></svg>' :
    '<i style="background:' + c + ';-webkit-mask:url(' + k + '-paint.webp?v=' + VER + ') center/contain no-repeat;mask:url(' +
    k + '-paint.webp?v=' + VER + ') center/contain no-repeat"></i>';
  return '<div class="rigpic"><img src="' + k + '.webp?v=' + VER + '" alt="">' + paint + '</div>';
}

root.Rigs = { mix, mixer, fileOf, okColour, STYLES, stylesOf, rigOf, nameOf, anyRig, pose, build, place, layer, stack, portrait, turn, SIZE };
})(typeof window !== 'undefined' ? window : globalThis);
