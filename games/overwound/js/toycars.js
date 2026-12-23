/* =====================================================================
   TOYCARS: where a wind-up car sits on a toy track, and how it is drawn.
   ---------------------------------------------------------------------
   New for Overwound (it is not part of the game this was forked from).
   Loaded by index.html, the telly and the phones, so all three put the
   same toy in the same place. It knows no rules.

   THE BOARDS ARE PHOTOGRAPHS AT AN ANGLE. bakery/bake.py renders each room
   and writes, for every space, what the flat board did not need:
     lanes[i]  [nx, ny]   screen pixels per lane unit (a lane is 9 units out)
     pose[i]   [scale, heading]   how big a car is there, and which way it
                          points in the ROOM: degrees, anticlockwise, 0 = right
   The heading picks a rendered frame. Turning a picture of a car on the
   screen would show its roof tipping over; a frame per heading does not.

   THE SHEETS (bakery/cars.py): 12 x 9 cells of 128 px. Cell = key turn
   (0..2) x 36 + heading / 10. <kind>.webp is the whole toy in bare tin and
   <kind>-paint.webp is only its painted panels, which get multiplied by the
   driver's colour. If the pictures cannot load, a drawn toy stands in.
   ===================================================================== */
(function (root) {
'use strict';

const VER = '2';
const DIR = 'assets/toys/';
const KIND = { ghost: 'racer', v8: 'lorry', bike: 'bubble', buggy: 'beetle' };
const CELL = 128, COLS = 12, ROWS = 9;
const SIZE = 72;                 // board pixels a cell covers at scale 1 (the car is two thirds of it)
const GROUND = 0.587;            // how far down its cell a car touches the track
const NS = 'http://www.w3.org/2000/svg';

const kindOf = cls => KIND[cls] || 'racer';
const svg = (n, at, parent) => {
  const e = document.createElementNS(NS, n);
  for (const k in at) e.setAttribute(k, at[k]);
  if (parent) parent.appendChild(e);
  return e;
};
const turn = d => ((d % 360) + 540) % 360 - 180;       // the short way round

/* ---------- where a car is ---------- */

/* total may be fractional (a car between two spaces) or negative (the grid). */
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
    under: !!(t.under && (t.under.includes(a) || t.under.includes(b)))
  };
}

/* ---------- paint ---------- */

const pics = new Map();
function pic(file) {
  let p = pics.get(file);
  if (!p) {
    p = new Promise(res => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => res(null);
      im.src = DIR + file + '?v=' + VER;
    });
    pics.set(file, p);
  }
  return p;
}

const okColour = c => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(c || ''));

/* The driver's colour over the painted panels, with a rim round the toy so it
   reads on any colour of track. Resolves to a URL, or null when this browser will
   not hand the pixels back (a page opened straight off the disk). */
const sheets = new Map();
function sheet(kind, colour, edge) {
  const key = kind + colour + edge;
  let s = sheets.get(key);
  if (s) return s;
  s = Promise.all([pic(kind + '.webp'), pic(kind + '-paint.webp')]).then(([base, paint]) => {
    if (!base || !paint) return null;
    const W = COLS * CELL, H = ROWS * CELL;
    const make = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
    try {
      const tint = make(), g = tint.getContext('2d');
      g.drawImage(paint, 0, 0);
      g.globalCompositeOperation = 'multiply'; g.fillStyle = colour; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'destination-in'; g.drawImage(paint, 0, 0);

      /* The rim: the players' own cars a broad pale one, the rest a thin pale line outside a dark one. The track is painted in the
         same colours as the cars, so without it a blue car goes missing on a blue stretch. */
      const rim = (w, c) => {
        const ring = make(), r = ring.getContext('2d');
        for (let k = 0; k < 12; k++) r.drawImage(base, Math.cos(k * Math.PI / 6) * w, Math.sin(k * Math.PI / 6) * w);
        r.globalCompositeOperation = 'source-in'; r.fillStyle = c; r.fillRect(0, 0, W, H);
        return ring;
      };
      const rims = edge === 'light' ? [rim(5, '#fff8e6')] : [rim(3.6, '#ffe9bf'), rim(2, '#2a1a12')];

      const out = make(), o = out.getContext('2d');
      for (const m of rims) o.drawImage(m, 0, 0); o.drawImage(base, 0, 0); o.drawImage(tint, 0, 0);
      return new Promise(res => out.toBlob(b => res(b ? URL.createObjectURL(b) : null), 'image/png'));
    } catch (e) { return null; }
  }).catch(() => null);
  sheets.set(key, s);
  return s;
}

/* ---------- one car on the board ---------- */

/* Builds the toy inside g. Everything that moves goes through place(). */
function build(g, car) {
  const human = !car.isBot, colour = okColour(car.color) ? car.color : '#c8a86b';
  const shadow = svg('g', { class: 'toy-shadow' }, g);
  svg('ellipse', { rx: 25, ry: 12, fill: '#120a06', opacity: .38 }, shadow);
  const body = svg('g', { class: 'toy-body' }, g);

  /* The stand-in: a tin box on wheels with a key in it. */
  const drawn = svg('g', { class: 'toy-drawn' }, body);
  for (const [x, y] of [[-15, -12], [7, -12], [-15, 7], [7, 7]])
    svg('rect', { x, y, width: 9, height: 5, rx: 1.5, fill: '#1c1a20' }, drawn);
  svg('path', { d: 'M22 0 L15 -8 L-20 -9 L-20 9 L15 8 Z', fill: colour, 'stroke-linejoin': 'round',
                stroke: human ? '#fff8e6' : '#2a1a12', 'stroke-width': 2 }, drawn);
  svg('circle', { cx: 2, cy: 0, r: 4.5, fill: '#fff0d0' }, drawn);
  for (const cy of [-4, 4]) svg('circle', { cx: -14, cy, r: 3, fill: 'none', stroke: '#e0a93a', 'stroke-width': 2 }, drawn);

  const toy = { g, shadow, body, drawn, cell: null, frame: -1, y: 0 };
  if (human && car.carNum != null) {
    toy.tag = svg('g', { class: 'toy-tag' }, g);
    svg('circle', { r: 8, fill: '#fff8e6', stroke: '#2a1a12', 'stroke-width': 1.5 }, toy.tag);
    svg('text', { y: 3.6, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 800, fill: '#2a1a12' }, toy.tag)
      .textContent = car.carNum;
  }

  const kind = kindOf(car.cls);
  const show = parts => {
    toy.cell = svg('svg', { width: SIZE, height: SIZE, x: -SIZE / 2, y: -SIZE * GROUND,
                            viewBox: '0 0 ' + CELL + ' ' + CELL }, body);
    for (const p of parts)
      svg('image', Object.assign({ width: COLS * CELL, height: ROWS * CELL }, p), toy.cell);
    drawn.style.display = 'none';
    toy.frame = -1;
    if (toy.at) place(toy, toy.at);
  };
  sheet(kind, colour, human ? 'light' : 'dark').then(async url => {
    if (url) return show([{ href: url }]);
    /* No canvas (a file:// page). Same two pictures, tinted by the browser. */
    if (!(await pic(kind + '.webp'))) return;
    const id = 'toytint' + colour.slice(1);
    if (!document.getElementById(id)) {
      const f = svg('filter', { id, 'color-interpolation-filters': 'sRGB' }, svg('defs', {}, g.ownerSVGElement || g));
      const h = colour.length === 4 ? colour.replace(/[0-9a-f]/gi, '$&$&') : colour;
      const c = [1, 3, 5].map(k => (parseInt(h.slice(k, k + 2), 16) / 255).toFixed(3));
      svg('feColorMatrix', { type: 'matrix',
        values: c[0] + ' 0 0 0 0 0 ' + c[1] + ' 0 0 0 0 0 ' + c[2] + ' 0 0 0 0 0 1 0' }, f);
    }
    show([{ href: DIR + kind + '.webp?v=' + VER },
          { href: DIR + kind + '-paint.webp?v=' + VER, filter: 'url(#' + id + ')' }]);
  });
  return toy;
}

/* at: { x, y, s, h } from pose(), plus
     key   how far the car has rolled, in spaces: turns its key
     lift  0..1 while it is in the air, falling off and being put back
     big   makes it larger than life (a phone showing the whole track)     */
function place(toy, at) {
  toy.at = at;
  const s = at.s * (at.big || 1), deg = ((at.h % 360) + 360) % 360;
  toy.g.setAttribute('transform', 'translate(' + at.x.toFixed(1) + ' ' + at.y.toFixed(1) + ') scale(' + s.toFixed(3) + ')');
  toy.shadow.setAttribute('transform', 'scale(1 .84) rotate(' + (-deg).toFixed(1) + ')');
  const col = Math.round(deg / 10) % 36, key = ((Math.floor((at.key || 0) * 3) % 3) + 3) % 3;
  const lean = turn(col * 10 - deg);                  // the few degrees between two frames
  toy.body.setAttribute('transform', 'translate(0 ' + (-34 * (at.lift || 0)).toFixed(1) + ')' +
                                     (toy.cell ? ' rotate(' + lean.toFixed(1) + ')' : ''));
  if (toy.cell) {
    const f = key * 36 + col;
    if (f !== toy.frame) {
      toy.frame = f;
      toy.cell.setAttribute('viewBox', (f % COLS) * CELL + ' ' + Math.floor(f / COLS) * CELL + ' ' + CELL + ' ' + CELL);
    }
  } else toy.drawn.setAttribute('transform', 'scale(1 .84) rotate(' + (-deg).toFixed(1) + ')');
  if (toy.tag) toy.tag.setAttribute('transform', 'translate(0 ' + (-36 - 34 * (at.lift || 0)).toFixed(1) + ')');
  toy.g._y = at.y;
}

/* ---------- the layer they all stand in ---------- */

/* Two groups: cars under a bridge, cut away where the bridge crosses them,
   and everything else. */
let made = 0;
function layer(parent, t) {
  const low = svg('g', { class: 'toys-low' }, parent), high = svg('g', { class: 'toys' }, parent);
  if (t.deck && t.deck.length) {
    const id = 'underdeck' + (++made);
    const cp = svg('clipPath', { id }, svg('defs', {}, parent));
    svg('path', { 'clip-rule': 'evenodd', d: 'M0 0H' + t.imgW + 'V' + t.imgH + 'H0Z M' +
      t.deck.map(p => p[0] + ' ' + p[1]).join('L') + 'Z' }, cp);
    low.setAttribute('clip-path', 'url(#' + id + ')');
  }
  return { low, high };
}
/* Nearer the camera is lower on the picture, and drawn later. */
function stack(lay, toy, under) {
  const home = under ? lay.low : lay.high, g = toy.g;
  if (g.parentNode !== home) home.appendChild(g);
  while (g.nextSibling && g.nextSibling._y < g._y) home.insertBefore(g.nextSibling, g);
  while (g.previousSibling && g.previousSibling._y > g._y) home.insertBefore(g, g.previousSibling);
}

/* ---------- the big picture on a card ---------- */

/* Plain HTML, because the telly sends some of these sheets to the phones. */
function portrait(cls, colour) {
  const k = DIR + kindOf(cls) + '-big', c = okColour(colour) ? colour : '#d2452f';
  const paint = location.protocol === 'file:' ? '' :
    '<i style="background:' + c + ';-webkit-mask:url(' + k + '-paint.webp?v=' + VER + ') center/contain no-repeat;mask:url(' +
    k + '-paint.webp?v=' + VER + ') center/contain no-repeat"></i>';
  return '<div class="toypic"><img src="' + k + '.webp?v=' + VER + '" alt="">' + paint + '</div>';
}

root.ToyCars = { pose, build, place, layer, stack, portrait, turn, kindOf, SIZE };
})(typeof window !== 'undefined' ? window : globalThis);
