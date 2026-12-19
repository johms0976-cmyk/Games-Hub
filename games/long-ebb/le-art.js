'use strict';
/* The Long Ebb — every picture in the game. Everything is drawn here as SVG:
 * the map, the cards, the icons, and a drawing of each captain and foe. The
 * captains and the foes also have a baked picture (art/, made in bakery/ and
 * listed in art-list.js). Where there is one it stands in front; where there is
 * none, or it will not load, the drawing is shown. So nothing can be missing.
 *
 * Every class this file makes starts `le-` (checklist B, "names collide").
 */
(function (root) {
  const D = (typeof module !== 'undefined' && module.exports) ? require('./le-data.js') : root.LeData;
  const W = (typeof module !== 'undefined' && module.exports) ? require('./le-words.js') : root.LeWords;
  const VERSION = 1;
  const esc = W.esc;
  const OUT = '#0c1418';

  /* ---------------- icons, 24 x 24, in the text's own colour ---------------- */
  const I = {
    move: '<path d="M7 3h5v9l7 3.5c1.4.7 2 1.800 2 3.500H7z"/><path d="M6 21h15v1.800H6z"/>',
    talk: '<path d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-5.500 5v-5H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/>',
    reach: '<path d="M21.500 2.500 20 10l-2.300-2.300L5.500 20 2.500 21.500 4 18.500 16.300 6.300 14 4z"/>',
    guard: '<path d="M12 2l9 3v6.500c0 5.200-3.600 8.800-9 10.500-5.400-1.700-9-5.300-9-10.500V5z"/>',
    strike: '<path d="M13.500 2h4v10.500a6 6 0 0 1-12 0V11l-2.500 2L5.500 6.500l5 4.500-2 .3v1.200a2.500 2.500 0 0 0 5 0z"/>',
    heal: '<path d="M12 2c1 4-4 6-4 10 0 1 .4 2 1 2.600C9 12 11 11 11.500 9c2 2 4.500 4 4.500 7a4.500 4.500 0 0 1-1 2.800c2.500-1 4-3.300 4-6C19 8 14 6.500 12 2zM5 20h14v2H5z"/>',
    draw: '<path d="M8 2h11a1.500 1.500 0 0 1 1.500 1.500V17H8z"/><path d="M3.500 6H6v13h11v1.500A1.500 1.500 0 0 1 15.500 22h-12A1.500 1.500 0 0 1 2 20.500v-13A1.500 1.500 0 0 1 3.500 6z"/>',
    glass: '<path d="M12 2l6.500 6-3 13H8.500l-3-13z"/>',
    renown: '<path d="M12 2a6 6 0 0 1 6 6c0 5 1.500 7 3 8.500H3C4.500 15 6 13 6 8a6 6 0 0 1 6-6zM9.500 18h5a2.500 2.500 0 0 1-5 0z"/>',
    standing: '<path d="M2 12l5-5 4 2 3-2 8 6-2.500 3L14 12l-3 2 6 5-2 2z"/>',
    ready: '<path d="M4 4h3v18H4z"/><path d="M8 5c5-3 7 3 13 0v9c-6 3-8-3-13 0z"/>',
    cheap: '<path d="M2 17c3-3 5-3 7 0s4 3 6 0 4-3 7 0v3c-3-3-5-3-7 0s-4 3-6 0-4-3-7 0z"/><path d="M12 2l6 7h-4v5h-4V9H6z"/>',
    pierce: '<path d="M12 1l3 8h7l-5.500 5L19 22l-7-4.500L5 22l2.500-8L2 9h7z"/>',
    brine: '<path d="M12 2c4.500 5.500 7 8.700 7 12.500a7 7 0 0 1-14 0C5 10.700 7.500 7.500 12 2z"/>',
    crew: '<path d="M8 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8zM1 21c0-5 3-8 7-8s7 3 7 8zM16.500 11a3.300 3.300 0 1 0-1.500-6.300 5.500 5.500 0 0 1 0 5.900c.5.300 1 .4 1.500.4zM15 13.300c1.700 1.600 2.500 4.200 2.500 7.700H23c0-4.500-2.500-7.700-6.500-7.700z"/>',
    card: '<path d="M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z"/>',
    grit: '<path d="M3 9l9-6 9 6-3 11H6z"/>',
    hull: '<path d="M2 11h20c-1 6-5 10-10 10S3 17 2 11zM11 2h2v8h-2z"/>',
    blow: '<path d="M3 21C3 11 8 4 17 3c-3 3-3 6 0 8 2 1.300 4 1 5 0-1 6-6 10-12 10z"/>',
    tide: '<path d="M1 8c3-3 5-3 7.300 0s4.400 3 7.300 0 4.400-3 7.400 0v4c-3-3-5-3-7.400 0s-4.900 3-7.300 0S4 9 1 12z"/><path d="M1 16c3-3 5-3 7.300 0s4.400 3 7.300 0 4.400-3 7.400 0v4c-3-3-5-3-7.400 0s-4.900 3-7.300 0S4 17 1 20z"/>',
    pennant: '<path d="M4 2h2.500v20H4z"/><path d="M8 3l14 5-14 5z"/>'
  };
  const icon = (k, cls, col) => '<svg class="le-i ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true"' + (col ? ' style="color:' + col + '"' : '') + '><g fill="currentColor">' + (I[k] || '') + '</g></svg>';
  /* A whole effect as icons and numbers; the words go in the title. */
  function eff(e) {
    if (!e) return '';
    return '<span class="le-eff" title="' + esc(W.eff(e)) + '">' + Object.keys(e).map(k => '<span class="le-e le-e-' + k + '">' + icon(k) + (k === 'cheap' ? '<b>−1</b>' : k === 'pierce' ? '' : '<b>' + (k === 'standing' ? '+' : '') + e[k] + '</b>') + '</span>').join('') + '</span>';
  }
  const glassChip = (c, n) => '<span class="le-gl" style="--c:' + D.COLOURS[c].hex + '">' + icon('glass') + '<b>' + n + '</b></span>';

  /* ================================================================
     The board. A hex of size 1 is S units on the picture.
     ================================================================ */
  const S = 50;
  const pos = k => { const a = D.xy(k); return [a[0] * S, a[1] * S]; };
  const corner = (x, y, r) => [0, 1, 2, 3, 4, 5].map(i => { const a = Math.PI / 180 * (60 * i - 30); return (x + r * Math.cos(a)).toFixed(1) + ',' + (y + r * Math.sin(a)).toFixed(1); }).join(' ');
  const TC = { road: ['#b79a6b', '#8e744c'], sand: ['#d9bd85', '#c2a36a'], kelp: ['#4d7a4b', '#3a5f3b'], reef: ['#b8695f', '#8f4b48'], mire: ['#6e6250', '#54493b'], pool: ['#4f97a6', '#3a7786'], trench: ['#16242c', '#0c161c'], wall: ['#777d80', '#5a6164'] };
  const rnd = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h ^= h >>> 13; return (h >>> 0) / 4294967296; }; };
  /* Each kind of ground has its own marks, scattered by the hex's own name. */
  function ground(h, flood) {
    const [x, y] = pos(h.k), R = rnd(h.k + h.t), c = TC[h.t], out = [];
    const at = (spread) => { const a = R() * 6.283, d = Math.sqrt(R()) * spread; return [x + Math.cos(a) * d, y + Math.sin(a) * d]; };
    const f = n => n.toFixed(1);
    out.push('<polygon points="' + corner(x, y, S - 0.6) + '" fill="' + c[0] + '" stroke="' + OUT + '" stroke-width="2"/>');
    out.push('<polygon points="' + corner(x, y, S - 6) + '" fill="none" stroke="' + c[1] + '" stroke-width="5" opacity=".55"/>');
    if (h.t === 'sand') for (let k = 0; k < 4; k++) { const [a, b] = at(30); out.push('<path d="M' + f(a - 9) + ' ' + f(b) + 'q4.500-4 9 0t9 0" fill="none" stroke="' + c[1] + '" stroke-width="2"/>'); }
    if (h.t === 'kelp') for (let k = 0; k < 7; k++) { const [a, b] = at(34); out.push('<path d="M' + f(a) + ' ' + f(b + 10) + 'c-7-7 7-12 0-20c9 5 0 13 5 20z" fill="' + (k % 2 ? '#6ea35c' : '#2d4c2f') + '"/>'); }
    if (h.t === 'reef') for (let k = 0; k < 5; k++) { const [a, b] = at(32); out.push('<path d="M' + f(a) + ' ' + f(b + 8) + 'v-9m0 4l-6-7m6 4l6-8" stroke="' + (k % 2 ? '#e79a83' : '#7c3c3d') + '" stroke-width="3.500" stroke-linecap="round" fill="none"/>'); }
    if (h.t === 'mire') for (let k = 0; k < 5; k++) { const [a, b] = at(30); out.push('<ellipse cx="' + f(a) + '" cy="' + f(b) + '" rx="' + f(5 + R() * 6) + '" ry="3" fill="' + (k % 2 ? '#8a7b63' : '#463c30') + '"/>'); }
    if (h.t === 'pool') out.push('<ellipse cx="' + f(x) + '" cy="' + f(y) + '" rx="' + (flood ? 41 : 32) + '" ry="' + (flood ? 36 : 25) + '" fill="#2f6f83"/><path d="M' + f(x - 18) + ' ' + f(y - 6) + 'q9-6 18 0t18 0M' + f(x - 20) + ' ' + f(y + 7) + 'q9-6 18 0t18 0" fill="none" stroke="#9fd3da" stroke-width="2.500" stroke-linecap="round"/>');
    if (h.t === 'road') for (let k = 0; k < 6; k++) out.push('<rect x="' + f(x - 34 + (k % 3) * 24) + '" y="' + f(y - 15 + Math.floor(k / 3) * 17) + '" width="20" height="13" rx="3" fill="' + (k % 2 ? '#cfb688' : '#a3875a') + '"/>');
    if (h.t === 'trench') out.push('<path d="M' + f(x - 34) + ' ' + f(y + 6) + 'l14-14 12 10 14-18 12 14 14-6" fill="none" stroke="#33505c" stroke-width="3"/>');
    if (h.t === 'wall') for (let k = 0; k < 9; k++) out.push('<rect x="' + f(x - 36 + (k % 3) * 25 + (Math.floor(k / 3) % 2) * 6) + '" y="' + f(y - 24 + Math.floor(k / 3) * 17) + '" width="21" height="13" rx="2" fill="' + (k % 2 ? '#8d9396' : '#646b6e') + '"/>');
    if (flood && (h.t === 'road' || h.t === 'sand')) out.push('<polygon points="' + corner(x, y, S - 2) + '" fill="#2f6f83" opacity="' + (h.t === 'road' ? '.34' : '.14') + '"/>');
    return out.join('');
  }

  /* ---------------- what stands on it, about 60 across, feet at 0,20 ---------------- */
  const P = (d, f, w) => '<path d="' + d + '" fill="' + f + '" stroke="' + OUT + '" stroke-width="' + (w == null ? 2.5 : w) + '" stroke-linejoin="round"/>';
  const SITE = {
    landing: () => P('M-16 20L-10-22h4L-2 20zM2 20L-2-22h4L16 20z', '#a87f4e') + '<path d="M-12-10H8M-13 0H10M-14 10H12" stroke="' + OUT + '" stroke-width="3"/>',
    camp: () => P('M-28 18C-24-12-8-22 2-22s24 12 27 40z', '#8a5b3a') + P('M-28 18C-20 0-6-8 2-8s20 8 27 26', 'none', 2) + P('M-7 18V4a7 7 0 0 1 14 0v14z', '#f3c25d') + P('M16-18v-12h5v16z', '#5d5f61'),
    chapel: () => P('M-18 20V-2L0-18 18-2v22z', '#cfc6ae') + P('M-22 0L0-22 22 0l-4 4L0-14-18 4z', '#6b4a52') + P('M-6 20V8a6 6 0 0 1 12 0v12z', '#3b3030') + P('M-5-26a5 5 0 0 1 10 0l2 7H-7z', '#e2b64d'),
    fort: own => P('M-24 20V-12h8v6h8v-6h8v6h8v-6h8v32z', own ? '#a9a294' : '#6f7476') + P('M-7 20V7a7 7 0 0 1 14 0v13z', '#22282b') + (own ? P('M10-12V-36l18 7-15 6v11z', own) : ''),
    lamp: own => P('M-11 20l4-32H7l4 32z', own ? '#d8cfb6' : '#7d8385') + P('M-10-12h20v-5h-20z', '#4c5254') + P('M-7-17v-12H7v12z', own ? '#ffd76a' : '#2b3336') + P('M-9-29L0-38l9 9z', '#6b4a52') + (own ? '<path d="M9-24L34-32V-14z M-9-24L-34-32V-14z" fill="#ffd76a" opacity=".45"/>' : ''),
    wreck: (own, done) => '<g' + (done ? ' opacity=".5"' : '') + '>' + P('M-30 4l12 16h34L30-6 12 2-8-2z', '#6a4a33') + P('M-2 0L-8-34l5-1L6 1z', '#8a6a48') + '<path d="M-8-26l16 10M-16 8l28 4" stroke="' + OUT + '" stroke-width="3"/>' + '</g>',
    bed: (own, done, col) => { const c = D.COLOURS[col || 'ink'].hex; return P('M-20 18l-6-18 9-8 8 26z', c) + P('M-8 18l-4-32 12-8 8 40z', c) + P('M8 18l4-20 11 3-3 17z', c) + '<path d="M-2-14l3 26M-19 0l5 14" stroke="#fff" stroke-width="2" opacity=".6"/>'; },
    spring: () => P('M-24 14c0-10 48-10 48 0S-24 24-24 14z', '#9a9484') + P('M-16 12c0-6 32-6 32 0s-32 6-32 0z', '#8fdbe0') + '<path d="M0 8V-16M0-16c-10-6-14 2-14 8M0-16c10-6 14 2 14 8" fill="none" stroke="#c8f3f4" stroke-width="4" stroke-linecap="round"/>',
    bell: (own, done) => P('M-28 20v-40h6v34h44v-34h6v40z', '#575f63') + P('M-30-20h60v-7h-60z', '#7a5a3c') + P('M0-20c12 0 14 10 15 20l5 7h-40l5-7c1-10 3-20 15-20z', done ? '#ffd76a' : '#8f8a5a') + P('M-4 7a4 4 0 0 0 8 0z', '#3a3426') + (done ? '<path d="M-26-6c-5 5-5 11 0 16M26-6c5 5 5 11 0 16" fill="none" stroke="#ffd76a" stroke-width="3" stroke-linecap="round"/>' : '')
  };
  /* ---------------- foes: one drawn shape a family, marked by its traits ---------------- */
  const EYE = (x, y, r) => '<circle cx="' + x + '" cy="' + y + '" r="' + (r || 3.4) + '" fill="#ffe08a" stroke="' + OUT + '" stroke-width="1.500"/><circle cx="' + x + '" cy="' + y + '" r="1.300" fill="' + OUT + '"/>';
  const BODY = {
    reaver: c => P('M-15 22c0-16 3-24 15-24s15 8 15 24z', c) + P('M-9-4c0-14 18-14 18 0 0 6-4 9-9 9s-9-3-9-9z', '#e2bb93') + P('M-12-5C-10-20 10-20 12-5 6-9-6-9-12-5z', '#3d3430') + EYE(-3.500, -2, 2.4) + EYE(3.500, -2, 2.4) + P('M16 20L22-18l5 1-5 38z', '#8c6b45'),
    garrison: c => P('M-16 22V2c0-8 32-8 32 0v20z', c) + P('M-11 0v-12a11 11 0 0 1 22 0V0z', '#8e979b') + '<path d="M-8-9H8" stroke="' + OUT + '" stroke-width="5"/>' + EYE(-4, -9, 2.2) + EYE(4, -9, 2.2) + P('M-24 2h15v12c0 5-4 8-7.500 10C-20 22-24 19-24 14z', '#b5533f'),
    thing: c => P('M-20 22c-4-30 4-40 20-40s24 10 20 40c-5-6-8-6-10 0-4-7-7-7-10 0-3-7-6-7-10 0-2-6-5-6-10 0z', c) + EYE(-7, -4, 5) + EYE(7, -4, 5) + '<path d="M-7 8q7 6 14 0" fill="none" stroke="' + OUT + '" stroke-width="3" stroke-linecap="round"/>',
    leviathan: c => P('M-34 18C-36-14-14-26 6-24 24-22 36-8 34 6c6-2 8-8 6-14 8 8 4 24-8 26z', c) + '<path d="M-28 12q14-6 30-2t26-2" fill="none" stroke="' + OUT + '" stroke-width="2.500"/>' + P('M-20-12l4-12 7 8zM-2-22l6-10 5 11z', '#26343a', 2) + EYE(-18, -1, 5.5) + P('M-32 10l4 7 4-6 4 7 4-6 4 6 3-6z', '#f2ead2', 1.5),
    bellguard: c => P('M-17 22l3-26h28l3 26z', c) + P('M0-30c9 0 11 8 11 16l4 6h-30l4-6c0-8 2-16 11-16z', '#b99a4a') + EYE(-4, -13, 2.6) + EYE(4, -13, 2.6) + P('M18 24V-22l7-9 7 9-7 5v41z', '#a6b0b3') + '<path d="M-9 4v12M0 4v12M9 4v12" stroke="' + OUT + '" stroke-width="2"/>'
  };
  const FC = { reaver: ['#7a4f3a', '#5c6b45', '#8c5a6b'], garrison: ['#5c6f7a', '#7a6a4f', '#4d5a52'], thing: ['#5f7f86', '#6b5f86', '#5a8068'], leviathan: ['#3f7f7a', '#70507f', '#4f6a96'], bellguard: ['#4a5a50', '#5a4a50', '#46566a'] };
  const ids = Object.keys(D.FOES);
  function foeBody(id, fam) {
    if (!id) return '<g opacity=".9">' + P('M-18 22c-3-28 5-38 18-38s21 10 18 38z', '#1f2a30') + '<text x="0" y="12" text-anchor="middle" font-size="26" font-weight="900" fill="#8fa3ab">?</text></g>';
    const f = D.FOES[id], tr = f.tr, c = FC[f.fam][ids.indexOf(id) % 3];
    return BODY[f.fam](c) + (tr.indexOf('armoured') >= 0 ? '<path d="M-13 10h26M-13 16h26" stroke="#d5dde0" stroke-width="3.500"/>' : '') + (tr.indexOf('venom') >= 0 ? '<circle cx="-12" cy="-18" r="4" fill="#a6dc5a" stroke="' + OUT + '"/><circle cx="-18" cy="-10" r="2.800" fill="#a6dc5a" stroke="' + OUT + '"/>' : '') +
      (tr.indexOf('swift') >= 0 ? '<path d="M-36-8h11M-38 1h10M-36 10h11" stroke="#f2ead2" stroke-width="3" stroke-linecap="round"/>' : '') + (tr.indexOf('tidebound') >= 0 ? '<path d="M-24 25q6-6 12 0t12 0 12 0 12 0" fill="none" stroke="#7cc4d4" stroke-width="4"/>' : '');
  }
  const foeSvg = (id, fam, cls) => '<svg class="' + cls + '" viewBox="-44 -42 88 72" aria-hidden="true">' + foeBody(id, fam) + '</svg>';

  /* ---------------- the captains ---------------- */
  const FACE = {
    maren: h => P('M-26 34c0-20 10-28 26-28s26 8 26 28z', '#3f5a63') + P('M-15-6C-15-26 15-26 15-6 15 8 8 15 0 15S-15 8-15-6z', '#c98f63') + P('M-18-6C-22-30 22-32 18-6 12-16-10-18-18-6z', '#7b3a22') + P('M-16-16h32v7h-32z', '#4c5254') + P('M-12-19h10v10h-10zM2-19h10v10H2z', '#9fd3da', 2) + '<path d="M-5 7q5 4 10 0" stroke="' + OUT + '" stroke-width="2.500" fill="none"/><circle cx="-5" cy="-1" r="1.800"/><circle cx="5" cy="-1" r="1.800"/>' + P('M-10 14h20l3 8h-26z', h),
    osk: h => P('M-30 34c0-22 12-28 30-28s30 6 30 28z', '#4a3b33') + P('M-16-6C-16-24 16-24 16-6 16 8 9 14 0 14S-16 8-16-6z', '#dba57e') + P('M-17-2C-14 10-12 24 0 24S14 10 17-2C10 6-10 6-17-2z', '#d9d4c6') + P('M-19-11c2-16 36-16 38 0z', h) + P('M-20-12h40v5h-40z', '#2e3436') + '<circle cx="-6" cy="-2" r="1.800"/><path d="M3-4l7 4" stroke="' + OUT + '" stroke-width="2.500"/><path d="M6-8L11 4" stroke="#a3624a" stroke-width="2"/>',
    iven: h => P('M-26 34c0-22 8-30 26-30s26 8 26 30z', h) + P('M-20 10C-28-34 28-34 20 10 14-2-14-2-20 10z', '#2d4d57') + P('M-12-5C-12-20 12-20 12-5 12 7 7 13 0 13S-12 7-12-5z', '#8a5d42') + '<path d="M-8-4q3 3 6 0M2-4q3 3 6 0M-4 6h8" stroke="' + OUT + '" stroke-width="2" fill="none"/>' + P('M-5 22a5 5 0 0 1 10 0l2 7H-7z', '#e2b64d', 2),
    pell: h => P('M-25 34c0-20 9-28 25-28s25 8 25 28z', '#3a2f47') + P('M-13-5C-13-22 13-22 13-5 13 8 7 14 0 14S-13 8-13-5z', '#eac09a') + P('M-27-11c10 4 44 4 54 0-6-6-10-6-12-8-2-10-28-10-30 0-2 2-6 2-12 8z', h) + '<circle cx="-5" cy="-3" r="1.800"/><circle cx="5" cy="-3" r="1.800"/><path d="M-3 7q6 3 8-2" stroke="' + OUT + '" stroke-width="2.500" fill="none"/>' + P('M-9 8c3-2 6-1 9 0 3-1 6-2 9 0-3 2-6 2-9 1-3 1-6 1-9-1z', '#5b3a29', 1) + P('M-14 14L0 22l14-8v9L0 30l-14-7z', '#e8dcc0', 2)
  };
  const capSvg = (id, cls) => '<svg class="' + cls + '" viewBox="-32 -34 64 68" aria-hidden="true">' + FACE[id](D.CAPTAINS[id].hex) + '</svg>';

  /* ---------------- the baked pictures ----------------
   * art-list.js says which there are. The drawing travels in the same box as
   * the picture, hidden, and steps forward if the picture fails. A picture that
   * has failed once is not asked for again. */
  let LIST = null;
  try { LIST = (typeof module !== 'undefined' && module.exports) ? require('./art-list.js') : root.LeArtList || null; } catch (e) { /* drawings only */ }
  const gone = {}, kept = {};
  const has = (kind, id) => !!(LIST && LIST.v && id && !gone[kind + '-' + id] && LIST[kind] && (Array.isArray(LIST[kind]) ? LIST[kind].indexOf(id) >= 0 : LIST[kind][id]));
  const src = n => kept[n] || 'art/' + n + '.webp?v=' + LIST.v;
  const img = (n, cls, style) => '<img class="' + cls + '" src="' + src(n) + '" data-art="' + n + '"' + (style ? ' style="' + style + '"' : '') + ' alt="" draggable="false" decoding="sync" onerror="LeArt.miss(this)">';
  function miss(el) {
    gone[el.dataset.art] = 1;
    const box = el.closest('.le-pic');
    if (el.dataset.art.indexOf('place-') === 0) el.remove(); else if (box) box.classList.add('le-gone');
  }
  const captain = (id, cls) => (has('cap', id) ? '<span class="le-pic le-cap ' + (cls || '') + '" style="--pc:' + D.CAPTAINS[id].hex + '" aria-hidden="true">' + img('cap-' + id, 'le-img') + capSvg(id, 'le-drawn') + '</span>' : capSvg(id, 'le-cap ' + (cls || '')));
  /* A standing figure is cut off at the waist on a card; a wide beast is shown whole. */
  const foe = (id, fam, cls) => {
    if (!has('foe', id)) return foeSvg(id, fam, 'le-foe ' + (cls || ''));
    const b = LIST.foe[id], tall = b[3] * 9 > b[2] * 16 * 1.2;
    return '<span class="le-pic le-foe ' + (cls || '') + '" aria-hidden="true">' + img('foe-' + id, 'le-img' + (tall ? ' le-tall' : '')) + foeSvg(id, fam, 'le-drawn') + '</span>';
  };
  /* Fetched ahead and held, so a scene never opens on an empty stage and a
     repaint never blinks (the hub tells browsers to store nothing). */
  function preload(kinds) {
    if (!LIST || !root.fetch || !root.URL || !root.URL.createObjectURL) return;
    const q = [];
    for (const k of kinds) if (LIST[k]) for (const id of (Array.isArray(LIST[k]) ? LIST[k] : Object.keys(LIST[k]))) q.push(k + '-' + id);
    const next = () => {
      const n = q.shift();
      if (!n) return;
      if (kept[n]) { next(); return; }
      root.fetch(src(n)).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); }).then(b => { kept[n] = root.URL.createObjectURL(b); }).catch(() => { /* asked for again when it is needed */ }).then(next);
    };
    for (let i = 0; i < 3; i++) next();
  }
  /* the piece on the board: a lantern-bearer in the captain's colour */
  const piece = (hex, up) => '<g' + (up ? ' class="le-up"' : '') + '><ellipse cx="0" cy="16" rx="13" ry="5" fill="#000" opacity=".45"/>' + P('M-11 15c0-18 4-22 11-22s11 4 11 22z', hex) + '<circle cx="0" cy="-12" r="7" fill="#f1cfa8" stroke="' + OUT + '" stroke-width="2.500"/>' + P('M-9-13c1-10 17-10 18 0z', hex) + P('M12-2v-12h2v12z', '#8c6b45', 1.5) + '<circle cx="13" cy="2" r="5" fill="#ffd76a" stroke="' + OUT + '" stroke-width="2"/></g>';

  /* The whole map. o: {light: [hexes], active, names} */
  function bounds(slots) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const s of slots) for (const k of D.slotHexes(s)) { const [x, y] = pos(k); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return { x: x0 - S, y: y0 - S - 6, w: x1 - x0 + 2 * S, h: y1 - y0 + 2 * S + 12 };
  }
  function board(pub, o) {
    o = o || {};
    const b = bounds(pub.slots), under = [], over = [], light = {};
    for (const k of (o.light || [])) if (k) light[k] = 1;
    for (const s of pub.slots) if (!s.open) {
      const R = rnd('fog' + s.id);
      under.push('<g class="le-fog">' + D.slotHexes(s).map(k => { const [x, y] = pos(k); return '<polygon points="' + corner(x, y, S - 0.6) + '" fill="' + (s.zone === 'deep' ? '#122831' : '#1b3841') + '" stroke="#0b1b22" stroke-width="2"/><path d="M' + (x - 14) + ' ' + (y - 4 + R() * 8).toFixed(1) + 'q7-6 14 0t14 0" fill="none" stroke="' + (s.zone === 'deep' ? '#1f4350' : '#2a525f') + '" stroke-width="3"/>'; }).join('') + '</g>');
    }
    for (const k of Object.keys(pub.hexes)) {
      const h = pub.hexes[k], [x, y] = pos(k);
      under.push(ground(h, pub.flood));
      const own = h.owner ? pub.players.find(p => p.id === h.owner).hex : null;
      if (light[k]) over.push('<polygon class="le-light" points="' + corner(x, y, S - 4) + '" fill="none" stroke="#ffd76a" stroke-width="6"/>');
      const t = [];
      if (h.site) t.push('<g transform="translate(' + x.toFixed(1) + ' ' + (y - 2).toFixed(1) + ') scale(' + (h.site === 'bell' ? 1.12 : 0.92) + ')">' + SITE[h.site](h.site === 'fort' || h.site === 'lamp' ? own : null, h.done, h.col) + '</g>');
      if (h.foeN && !h.site) t.push('<g transform="translate(' + x.toFixed(1) + ' ' + (y + 1).toFixed(1) + ') scale(.95)">' + foeBody(h.foe, h.fam) + '</g>');
      else if (h.foeN) {
        t.push('<g transform="translate(' + (x + 25).toFixed(1) + ' ' + (y + 17).toFixed(1) + ') scale(.5)">' + foeBody(h.foe, h.fam) + '</g>');
        if (h.foeN > 1) t.push('<circle cx="' + (x - 27).toFixed(1) + '" cy="' + (y + 22).toFixed(1) + '" r="11" fill="#2a1410" stroke="#e8703f" stroke-width="2.500"/><text x="' + (x - 27).toFixed(1) + '" y="' + (y + 27.500).toFixed(1) + '" text-anchor="middle" font-size="16" font-weight="900" fill="#ffd9c2">' + h.foeN + '</text>');
      }
      if (h.robbed) t.push('<path d="M' + (x - 22) + ' ' + (y - 20) + 'l44 40M' + (x + 22) + ' ' + (y - 20) + 'l-44 40" stroke="#b5533f" stroke-width="4" opacity=".8"/>');
      over.push(t.join(''));
    }
    const by = {};
    for (const p of pub.players) (by[p.pos] = by[p.pos] || []).push(p);
    for (const k of Object.keys(by)) by[k].forEach((p, i, a) => {
      const [x, y] = pos(k), dx = (i - (a.length - 1) / 2) * 21;
      over.push('<g transform="translate(' + (x + dx - 8).toFixed(1) + ' ' + (y + 14).toFixed(1) + ') scale(1.05)">' + piece(p.hex, p.id === pub.active) + '</g>');
    });
    return '<svg class="le-board" viewBox="' + [b.x, b.y, b.w, b.h].map(n => n.toFixed(1)).join(' ') + '" preserveAspectRatio="xMidYMid meet">' + under.join('') + over.join('') + '</svg>';
  }

  /* ================================================================
     Cards
     ================================================================ */
  const colHex = c => (c ? D.COLOURS[c].hex : '#c9b06a');
  function modeRow(c, k, surging) {
    const m = c.m[k];
    if (!c.c) return '<div class="le-m">' + eff(m[0]) + '</div>';
    return '<div class="le-m"><span class="' + (surging === true ? 'le-off' : '') + '">' + eff(m[0]) + '</span><span class="le-sg' + (surging === false ? ' le-off' : '') + '">' + eff(m[1]) + '</span></div>';
  }
  function card(id, o) {
    o = o || {};
    const c = D.CARDS[id];
    if (c.brine) return '<div class="le-card le-brine ' + (o.cls || '') + '"><div class="le-cn">Brine</div><div class="le-bd">' + icon('brine') + '</div></div>';
    return '<div class="le-card ' + (o.cls || '') + '" style="--c:' + colHex(c.c) + '"><div class="le-cn">' + esc(c.name) + '</div>' + c.m.map((x, k) => modeRow(c, k, o.surge)).join('') +
      (c.w ? '<div class="le-w">or ' + eff(c.w) + '</div>' : '') + (c.brk ? '<div class="le-w">break ' + eff(c.brk) + '</div>' : '') + '</div>';
  }
  function crew(x, o) {
    o = o || {};
    const c = D.CREW[x.id || x];
    return '<div class="le-card le-crew ' + (o.cls || '') + (x.hurt ? ' le-hurt' : x.ready === false ? ' le-tired' : '') + '" style="--c:' + colHex(c.c) + '"><div class="le-cn">' + esc(c.name) + '</div>' + c.m.map((m, k) => modeRow(c, k, o.surge)).join('') +
      '<div class="le-w">' + icon('guard') + (o.cost ? ' ' : ' takes ') + c.tough + (o.cost ? ' · <b>' + c.cost + '</b> ' + icon('talk') : x.hurt ? ' · hurt' : x.ready === false ? ' · tired' : '') + '</div></div>';
  }
  function styles() {
    return '<style>.le-i{width:1em;height:1em;vertical-align:-.13em;flex:none}.le-eff{display:inline-flex;gap:.45em;align-items:center;flex-wrap:wrap}.le-e{display:inline-flex;gap:.14em;align-items:center;white-space:nowrap}' +
      '.le-e-move{color:#8fd18a}.le-e-talk{color:#f0e4c4}.le-e-reach{color:#ffb27a}.le-e-guard{color:#a9b4ff}.le-e-strike{color:#ff8a66}.le-e-heal{color:#ffd76a}.le-e-draw{color:#d6e4ea}.le-e-glass{color:#8fdbe0}.le-e-renown,.le-e-standing{color:#ffd76a}.le-e-ready,.le-e-cheap,.le-e-pierce{color:#d6e4ea}' +
      '.le-gl{display:inline-flex;align-items:center;gap:.15em;color:var(--c)}.le-card{background:linear-gradient(170deg,color-mix(in srgb,var(--c) 20%,#14222a),#101b21 70%);border:.12em solid var(--c);border-radius:.6em;padding:.4em .5em .4em;color:#eef3ee;display:flex;flex-direction:column;gap:.22em;min-width:0;text-align:left}' +
      '.le-cn{font-weight:800;line-height:1.12;border-bottom:.1em solid color-mix(in srgb,var(--c) 60%,transparent);padding-bottom:.22em}.le-m{display:flex;justify-content:space-between;gap:.5em;font-size:1.04em}.le-sg{background:color-mix(in srgb,var(--c) 26%,transparent);border-radius:.4em;padding:0 .35em}.le-off{opacity:.38}' +
      '.le-w{margin-top:auto;font-size:.84em;color:#a9bcc0;display:flex;gap:.3em;align-items:center;flex-wrap:wrap}.le-brine{--c:#4f97a6;align-items:center;background:#12303a}.le-bd{font-size:2.4em;color:#4f97a6}.le-tired{opacity:.55}.le-hurt{opacity:.55;border-style:dashed}' +
      '.le-pic{display:inline-block;overflow:hidden;position:relative}.le-pic>.le-img{display:block;width:100%;height:100%;object-fit:contain;object-position:50% 100%}.le-pic>.le-img.le-tall{object-fit:cover;object-position:50% 0}.le-pic>.le-drawn{display:none;width:100%;height:100%}.le-gone>.le-img{display:none !important}.le-gone>.le-drawn{display:block}' +
      '.le-cap.le-pic{aspect-ratio:.94;border-radius:18%;background:radial-gradient(circle at 50% 30%,color-mix(in srgb,var(--pc) 42%,#16323b),#0c1b21 85%)}.le-foe.le-pic{border-radius:.5em;background:radial-gradient(circle at 50% 40%,#2b4c56,#0f2027 88%)}' +
      '.le-up{animation:leUp 1.6s ease-in-out infinite}@keyframes leUp{50%{transform:translateY(-5px)}}.le-light{animation:leLt 1.8s ease-in-out infinite}@keyframes leLt{50%{opacity:.35}}@media (prefers-reduced-motion:reduce){.le-up,.le-light{animation:none}}</style>';
  }

  const Art = { VERSION, esc, icon, eff, glassChip, board, bounds, pos, S, card, crew, foe, foeBody, foeSvg, captain, capSvg, has, img, miss, preload, list: () => LIST, piece, colHex, styles };
  if (typeof module !== 'undefined' && module.exports) module.exports = Art;
  else root.LeArt = Art;
})(typeof window !== 'undefined' ? window : this);
