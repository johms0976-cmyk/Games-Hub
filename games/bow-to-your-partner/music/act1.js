/* music/act1.js: Act I, ESCAPE FROM EUCHRE-KA!. A prison town in the west, scored like a 1981 synth thriller:
 * a pulsing analogue bass, cold pads, a drum machine and a slow synth lead, with the west laid over it (whistle,
 * twang guitar, harmonica, saloon piano, whip and anvil). All in E minor, the twang guitar's bottom string.
 * The film is a mood and a toolkit only: every note here is original (docs/music/CUE-SHEET.md, "Originality").
 *
 *   act1-map       Stay Forever           the town map (loop)
 *   act1-shop      Company Store          store and hotel (loop)
 *   act1-event     Something in the Road  events and '?' stops (loop)
 *   act1-fight     Draw Means a Card      a card fight (loop)
 *   act1-boss      Two of a Kind          the Twins' Showdown (loop)
 *   act1-standoff  Nobody Blinks          the standoff before NOW DRAW! (loop, held as long as the scene needs)
 *   sting-draw     NOW DRAW!              one hit
 *   sting-win      Bounty Paid            a won fight
 *   sting-lose     Boot Hill              the graveyard
 *
 * Motifs: the Partner theme's call (a rising fifth, held) is you. The Twins are two harmonicas that argue (TW, below:
 * rewritten 2026-12-08, when the script made them two people). The Sheriff is his brass band, which knows one tune:
 * his name. The 900 is the call left hanging, never answered.
 */
(function () {
'use strict';
const M = DPMusic, T = M.theme;
const mn = key => tok => M.deg(tok, key, 'minor');

// chords held on an instrument, from t0 up to t1
const pads = (S, ch, key, t0, t1, inst, low, v) => { for (const c of ch) if (c.t >= t0 && c.t < t1) T.voicing(c.sym, key, low).forEach(n => S.note(inst, c.t, n, c.d, v)); };
// the pulse: eighth notes on the root, the engine of the whole act. pat = semitones added on each eighth of the bar
const pulse = (S, ch, key, t0, t1, v, pat) => {
  for (let u = t0; u < t1; u += 2) { const i = (u % 16) / 2; S.note('synbass', u, T.rootAt(T.at(ch, u), key, 36) + (pat ? pat[i] : 0), 1.7, v * (i % 2 ? 0.8 : 1)); }
};
// a sequenced sixteenth-note arpeggio over the chords
const arps = (S, ch, key, t0, t1, v) => {
  for (let u = t0; u < t1; u++) { const c = T.voicing(T.at(ch, u), key, 64), seq = [c[0], c[2], c[1] + 12, c[2], c[0] + 12, c[2], c[1] + 12, c[2]]; S.note('arp', u, seq[u % 8], 1, v * (u % 4 === 0 ? 1 : 0.7)); }
};
const drums = (S, inst, t0, bars, pat, v, m) => S.drum(inst, t0, bars, pat, m, v);
const fill = (S, t, v) => [50, 47, 45, 43].forEach((m, i) => S.note('tom', t + i, m, 1, (v || 0.6) * (0.8 + 0.07 * i)));

// The Twins (rewritten 2026-12-08): two people, not one man seen double (STORY-PLAN, "Who's who": the Elder says "we"
// and smiles, the Younger says "I", scowls and keeps score). So the motif is an argument. The Elder plays a smooth
// line that climbs and scoops up into its notes, from the left (he's the West figure); the Younger cuts in before
// he's finished, low, clipped and counting, falling into his notes, from the right. Each pair is { e, y, lag }: the
// Younger comes in `lag` sixteenths after the Elder (12 = on his last beat; the short ones 6). `split` and `end`
// start together and part: "Depends what's trumps."
const TW = {
  A:  { e: '1:2 3:2 5:6 6:2 5:4',           y: '4:1 -:1 4:1 -:1 3:2 2:2 ^7,:4 1:4' },           // on i
  B:  { e: "3:2 5:2 1':6 2':2 1':4",        y: '6:1 -:1 6:1 -:1 5:2 4:2 3:4 1:4' },             // on i
  C:  { e: "6:2 1':2 3':6 2':2 1':4",       y: '3:1 -:1 3:1 -:1 2:2 1:2 7,:4 6,:4' },           // on bVI
  D:  { e: "5:2 ^7:2 2':6 3':2 2':4",       y: '4:1 -:1 4:1 -:1 3:2 2:2 ^7,:4 5,:4' },          // on V
  split: { e: '3:2 4:2 5:12', y: '3:2 2:2 1:12', lag: 0 },                                       // on i: in unison, then apart
  end:   { e: "5:4 ^7:4 2':8", y: '5:4 4:4 ^7,:8', lag: 0 },                                      // on V
  // a bar each, for answering you in the duel
  si:  { e: '1:2 3:2 5:4',   y: '4:1 -:1 3:2 1:4',   lag: 6 },   // i
  svi: { e: "6:2 1':2 3':4", y: '3:1 -:1 2:2 6,:4',  lag: 6 },   // bVI
  siv: { e: "4:2 6:2 1':4",  y: '6:1 -:1 4:2 1:4',   lag: 6 },   // iv
  sv:  { e: "5:2 ^7:2 2':4", y: '4:1 -:1 3:2 ^7,:4', lag: 6 },   // V
};
// o: { only: 'e' | 'y', lag, far } (far: from behind a wall, softer and wetter)
const twins = (S, t, f, v, o) => {
  o = o || {};
  const h = mn('E4'), lag = o.lag != null ? o.lag : f.lag != null ? f.lag : 12, k = o.far ? 0.55 : 1;
  if (o.only !== 'y') S.line('harmonica', t, f.e, h, v * k, { bend: 0.93, pan: -0.35 });
  if (o.only !== 'e') S.line('harmonica', t + (o.only === 'y' ? 0 : lag), f.y, h, v * 0.9 * k, { bend: 1.07, pan: 0.35 });
};

/* ---------- the map: "Stay Forever" ---------- */
M.add({
  id: 'act1-map', title: 'Stay Forever', style: 'Act I map · Euchre-ka! after dark',
  blurb: 'The prison town. A synth bass pulses like a searchlight under cold pads and wind. A lone whistle tries the Partner theme and a twang guitar answers from the dark. A slow synth lead takes over, then everything drops to the pulse and you hear the Twins\' harmonicas somewhere inside the walls.',
  bpm: 76, bars: 28, chipGain: 1.25, loopFrom: 4, gain: 1.15,
  sections: [[0, 'Inside the wall at dusk'], [4, 'The whistle and the twang'], [12, 'The walls'], [20, 'Up the street, the Twins']],
  build(S) {
    const key = 'E4', w = mn('E5'), ld = mn('E4'), tw = mn('E3'), deep = mn('E2');
    const ch = [...T.segs('i:64', 0), ...T.segs('i:32 bVI:32 iv:32 i:16 bVII:16', 64),
      ...T.segs('bVI:16 bVII:16 i:32 bVI:16 bVII:16 iv:16 V:16', 192), ...T.segs('i:32 iv:32 i:32 bVII:16 V:16', 320)];
    // the gate at dusk
    S.note('wind', 0, 60, 48, 0.9); S.note('bell', 0, 52, 1, 0.7);
    S.line('twang', 44, '1:12 7,:4 1:4', deep, 1, { ring: 1.2 });
    pads(S, ch, key, 0, 64, 'pad', 52, 0.6);
    for (let u = 16; u < 64; u += 2) S.note('synbass', u, 40, 1.7, (0.2 + 0.3 * (u - 16) / 48) * ((u / 2) % 2 ? 0.8 : 1));
    // the pulse, the whole way
    pulse(S, ch, key, 64, 448, 0.42, [0, 0, 0, 0, 0, 0, 12, 0]);
    for (let b = 64; b < 448; b += 16) { S.note('kick', b, 60, 1, 0.55); S.note('kick', b + 10, 60, 1, 0.4); }
    // A: the whistle tries the tune, the twang answers
    pads(S, ch, key, 64, 192, 'pad', 52, 0.7);
    S.line('whistle', 64, "1:6 5:2 5:8 | -:16 | 3:6 1':2 1':8 | 7:4 6:4 5:8 | 6:6 5:2 4:4 3:4 | 4:8 -:8 | 1:4 3:4 2:4 7,:4 | 2:16", w, 0.8);
    S.line('twang', 80, '-:6 5,:2 7,:2 1:6', tw, 1, { ring: 0.8 });
    S.line('twang', 144, '-:8 1:2 3:2 4:4', tw, 1, { ring: 0.8 });
    // B: the walls
    S.note('bell', 192, 52, 1, 0.5);
    pads(S, ch, key, 192, 320, 'pad', 52, 0.65); pads(S, ch, key, 192, 320, 'choir', 59, 0.45);
    S.line('lead', 192, "1':12 7:4 | 2':8 7:4 4:4 | 5:12 3:4 | 3:4 2:4 1:8 | 6:4 1':4 3':8 | 2':6 1':2 7:8 | 1':8 6:8 | 5:8 ^7:8", ld, 1);
    drums(S, 'hat', 192, 8, '..x...x...x...x.', 0.7);
    // C: inside, the Twins
    S.note('wind', 320, 60, 40, 0.7); S.note('wind', 384, 60, 40, 0.7);
    arps(S, ch, key, 320, 448, 0.75);
    twins(S, 336, TW.B, 0.5); twins(S, 384, TW.A, 0.5);
    S.line('twang', 368, '4,:8', tw, 0.9, { ring: 1.2 });
    S.line('twang', 432, '-:8 5,:4 ^7,:4', tw, 1, { ring: 0.6 });
  },
});

/* ---------- store and hotel: "Company Store" ---------- */
M.add({
  id: 'act1-shop', title: 'Company Store', style: 'Act I shop · store and hotel',
  blurb: 'The one honest business in a town of crooks. A slightly out-of-tune saloon piano plays a lazy, friendly tune with a drum machine ticking under it. Second time round the synth takes the tune, as if the town outside were leaning in at the window.',
  bpm: 96, swing: 0.5, bars: 16, chipGain: 1.12, loopFrom: 0, gain: 1.5,
  sections: [[0, 'The piano'], [8, 'The synth leans in']],
  build(S) {
    const key = 'E4', dor = tok => M.deg(tok, key, 'dorian');
    const P8 = 'i:16 IV:16 i:16 IV:16 bVI:16 bVII:16 i:8 IV:8 i:16';
    const ch = [...T.segs(P8, 0), ...T.segs(P8, 128)];
    const tune = "5:3 3:1 5:2 1':4 7:2 5:4 | 6:3 4:1 6:2 1':4 6:2 4:4 | 5:3 3:1 5:2 1':4 2':2 1':4 | 6:6 5:2 4:8 | 1':4 3':2 1':2 b6:4 3:4 | 2':4 4':2 2':2 7:4 4:4 | 5:2 1':2 3':4 1':2 6:2 4:4 | 5:4 3:4 1:8";
    S.note('bell', 0, 88, 1, 0.45); S.note('bell', 1, 93, 1, 0.3);        // the door
    S.line('tack', 0, tune, dor, 1.25);
    S.line('lead', 128, tune, dor, 0.75);
    S.line('tack', 128, "-:16 | -:12 1':2 6:2 | -:16 | -:8 4:2 6:2 1':4 | -:16 | -:12 2':2 7:2 | -:16 | -:16", dor, 0.9);   // the piano fills the gaps
    for (let t = 0; t < 256; t += 4) {                                     // stride left hand
      const sym = T.at(ch, t), beat = (t / 4) % 4, r = T.rootAt(sym, key, 40);
      if (beat === 0) S.note('tack', t, r, 2, 0.85);
      else if (beat === 2) S.note('tack', t, T.fifthOf(sym, key, r) - 12 >= 38 ? T.fifthOf(sym, key, r) - 12 : T.fifthOf(sym, key, r), 2, 0.7);
      else T.voicing(sym, key, 55).forEach(n => S.note('tack', t, n, 1.5, 0.42));
    }
    pads(S, ch, key, 128, 256, 'pad', 52, 0.45);
    drums(S, 'hat', 0, 16, 'x.o.x.o.x.o.x.o.', 0.7);
    for (let t = 4; t < 256; t += 8) S.note('block', t, 72, 1, 0.45);
    for (let t = 0; t < 256; t += 16) S.note('kick', t, 60, 1, 0.35);
  },
});

/* ---------- events and '?' stops: "Something in the Road" ---------- */
M.add({
  id: 'act1-event', title: 'Something in the Road', style: 'Act I event · a stranger, a choice',
  blurb: 'Something has turned up and you don\'t know yet whether it\'s good. A synth arpeggio turns over and over, a clock ticks, and the whistle asks a question that ends on the wrong note. The twang guitar and a harmonica ask it again, lower. A jaw harp says what you\'re thinking.',
  bpm: 84, bars: 16, chipGain: 1.4, loopFrom: 0, gain: 1.1,
  sections: [[0, 'The question'], [8, 'Asked again, lower']],
  build(S) {
    const key = 'E4', w = mn('E5'), tw = mn('E3'), h = mn('E4');
    const P8 = 'i:64 bVI:32 iv:16 V:16', ch = [...T.segs(P8, 0), ...T.segs(P8, 128)];
    arps(S, ch, key, 0, 256, 0.8);
    pads(S, ch, key, 0, 256, 'pad', 52, 0.6);
    for (let b = 0; b < 256; b += 16) { const r = T.rootAt(T.at(ch, b), key, 36); S.note('synbass', b, r, 3, 0.45); S.note('synbass', b + 10, r, 3, 0.35); }
    for (let t = 0; t < 256; t += 4) S.note('block', t, (t / 4) % 2 ? 77 : 84, 1, 0.3);       // tick, tock
    S.line('whistle', 32, '-:8 1:2 2:2 3:4 | 5:6 #4:2 5:8', w, 0.8);
    S.note('jawharp', 62, 40, 2, 0.8);
    S.line('whistle', 96, '-:8 6:2 5:2 4:4 | 2:6 3:2 ^7:8', w, 0.8);
    S.note('jawharp', 124, 40, 2, 0.7); S.note('jawharp', 126, 43, 2, 0.8);
    S.line('twang', 160, '-:8 1:2 2:2 3:4 | 5:6 #4:2 5:8', tw, 1, { ring: 0.6 });
    S.line('harmonica', 224, '-:8 6:2 5:2 4:4 | 2:6 3:2 ^7:8', h, 0.8);
    for (let b = 128; b < 256; b += 16) { S.note('timp', b, 40, 1, 0.3); S.note('timp', b + 3, 40, 1, 0.2); }
    S.note('rattle', 242, 60, 12, 0.5);
  },
});

/* ---------- a card fight: "Draw Means a Card" ---------- */
M.add({
  id: 'act1-fight', title: 'Draw Means a Card', style: 'Act I card fight',
  blurb: 'In here, when a man says draw, he means a card. A drum machine, a sixteenth-note synth bass and a low twang-guitar riff with a mean flat fifth. The synth lead climbs over it, then a trumpet takes the Partner theme\'s call into a brighter key, and it drops back to the riff.',
  bpm: 112, bars: 22, loopFrom: 2,
  sections: [[0, 'Deal'], [2, 'The riff'], [10, 'The call'], [18, 'Down to the riff']],
  build(S) {
    const key = 'E4', e = mn('E4'), lowE = mn('E3'), lowA = mn('A3');
    const ch = [...T.segs('i:32', 0), ...T.segs('i:64 iv:32 i:32', 32), ...T.segs('bVI:16 bVII:16 i:32 bVI:16 bVII:16 V:32', 160), ...T.segs('i:64', 288)];
    const Ra = '1:3 1:1 3:2 4:2 5:3 4:1 3:2 1:2', Rb = '1:3 1:1 3:2 4:2 b5:2 4:2 3:2 7,:2';
    // drums
    drums(S, 'kick', 0, 18, 'X.....x.X.x.....', 0.62); drums(S, 'kick', 288, 4, 'X.......X.......', 0.62);
    drums(S, 'snare', 32, 16, '....X.......X...', 1); drums(S, 'snare', 320, 2, '....X.......X...', 1);
    drums(S, 'clap', 160, 8, '....X.......X...', 0.7);
    drums(S, 'hat', 0, 10, 'x.x.x.x.x.x.x.x.', 0.8); drums(S, 'hat', 160, 8, 'xoxoxoxoxoxoxoxo', 0.8); drums(S, 'hat', 288, 4, 'x.x.x.x.x.x.x.x.', 0.8);
    fill(S, 28); fill(S, 156); fill(S, 284); fill(S, 348);
    // bass: eighths in the intro and the breakdown, sixteenths with the octave when it's moving
    pulse(S, ch, key, 0, 32, 0.45); pulse(S, ch, key, 288, 352, 0.45);
    for (let u = 32; u < 288; u++) S.note('synbass', u, T.rootAt(T.at(ch, u), key, 36) + (u % 4 === 2 ? 12 : 0), 0.9, u % 4 === 0 ? 0.36 : 0.26);
    // the riff
    const riff = (t, map, v) => { S.line('twang', t, Ra, map, v, { ring: 0.1 }); S.line('twang', t + 16, Rb, map, v, { ring: 0.1 }); };
    riff(32, lowE, 1); riff(64, lowE, 1); riff(96, lowA, 1); riff(128, lowE, 1);
    riff(288, lowE, 0.8); riff(320, lowE, 0.9);
    S.note('anvil', 288, 88, 1, 0.6); S.note('anvil', 320, 88, 1, 0.6);
    // the lead climbs over the second half of the riff
    S.line('lead', 96, "6:16 | 1':8 6:8 | 5:16 | 3:8 2:8", e, 1.15);
    arps(S, ch, key, 96, 160, 0.5);
    // the call
    S.note('anvil', 160, 88, 1, 0.8); S.note('crash', 160, 60, 1, 0.7);
    S.line('trumpet', 160, "1':6 3':2 3':8 | 2':4 1':2 7:2 4:8 | 5:6 1':2 1':8 | 7:4 5:4 3:8 | 1':6 3':2 3':8 | 4':6 2':2 2':8 | 2':6 ^7:2 5:8 | -:16", e, 1.35);
    pads(S, ch, key, 160, 288, 'choir', 59, 0.6);
    for (let u = 160; u < 288; u += 2) S.note('twang', u, T.rootAt(T.at(ch, u), key, 40), 1, u % 4 === 0 ? 0.6 : 0.4, { ring: 0.04 });
    S.note('whip', 280, 60, 1, 0.9); S.note('whip', 344, 60, 1, 0.9);
  },
});

/* ---------- the Twins' Showdown: "Two of a Kind" ---------- */
M.add({
  id: 'act1-boss', title: 'Two of a Kind', style: 'Act I boss · the Twins',
  blurb: 'The Twins run this town, and agree on nothing. The Elder\'s harmonica climbs, smooth and pleased with itself, from the left; the Younger\'s cuts in before he\'s done, low and clipped, from the right. They start a phrase in unison and split apart. The Partner theme fights back on trumpet over a gallop, and then it\'s a duel: you take a bar, they take a bar between them, until all three play at once.',
  bpm: 126, bars: 28, loopFrom: 4,
  sections: [[0, 'Two of them'], [4, 'The argument'], [12, 'You answer'], [20, 'The duel']],
  build(S) {
    const key = 'E4', e = mn('E4'), lo = mn('E3');
    const ch = [...T.segs('i:64', 0), ...T.segs('i:64 bVI:32 V:32', 64),
      ...T.segs('iv:16 bVII:16 bIII:16 bVI:16 iv:16 bVII:16 V:32', 192), ...T.segs('i:32 bVI:32 iv:32 V:32', 320)];
    // two shadows
    S.note('bell', 0, 52, 1, 0.8); S.note('wind', 0, 60, 56, 0.9);
    for (let b = 0; b < 64; b += 16) { S.note('kick', b, 60, 1, 0.6); S.note('kick', b + 3, 60, 1, 0.4); }
    S.note('rattle', 4, 60, 10, 0.7);
    twins(S, 16, TW.A, 0.85, { only: 'e' }); twins(S, 32, TW.A, 0.85, { only: 'y' }); twins(S, 48, TW.split, 0.9);
    for (let u = 32; u < 64; u += 2) S.note('synbass', u, 40, 1.7, 0.2 + 0.3 * (u - 32) / 32);
    for (let r = 48; r < 64; r++) S.note('timp', r, 40, 1, 0.12 + 0.3 * (r - 48) / 16);
    S.note('whip', 60, 60, 1, 1);
    // the machine, from the Twins on
    drums(S, 'kick', 64, 24, 'X...X...X...X...', 0.6);
    drums(S, 'clap', 64, 24, '....X.......X...', 0.75);
    drums(S, 'hat', 64, 24, '..x...x...x...x.', 0.9);
    for (const t of [124, 188, 252, 316, 380, 444]) fill(S, t, 0.55);
    pulse(S, ch, key, 64, 448, 0.42, [0, 12, 0, 12, 0, 12, 0, 12]);
    for (const t of [64, 192, 320]) S.note('crash', t, 60, 1, 0.7);
    // A: the Twins
    [TW.A, TW.B, TW.C, TW.D].forEach((f, i) => twins(S, 64 + i * 32, f, 0.95));
    pads(S, ch, key, 64, 192, 'pad', 52, 0.55);
    for (const c of ch) if (c.t >= 64 && c.t < 192) for (let b = c.t; b < c.t + c.d; b += 16) S.note('twang', b, T.rootAt(c.sym, key, 40), 8, 0.9, { ring: 0.6 });
    // B: you answer
    S.note('anvil', 192, 88, 1, 0.9);
    const you = "4:6 1':2 1':8 | 2':2 1':2 7:2 1':2 4:8 | 3:6 7:2 7:8 | 1':4 7:4 5:4 3:4 | 4:6 5:2 6:4 1':4 | 7:16 | 5:6 6:2 5:4 4:4 | ^7,:4 2:4 5:8";
    S.line('trumpet', 192, you, e, 1.15); S.line('horns', 192, you, lo, 0.6);
    pads(S, ch, key, 192, 320, 'choir', 59, 0.6);
    for (let u = 192; u < 320; u += 4) {                                    // The Long Draw's gallop
      const r = T.rootAt(T.at(ch, u), key, 40);
      S.note('twang', u, r, 2, 0.6, { ring: 0.04 }); S.note('twang', u + 2, r, 1, 0.32, { ring: 0.03 }); S.note('twang', u + 3, r, 1, 0.38, { ring: 0.03 });
    }
    for (let b = 192; b < 448; b += 16) S.note('timp', b, T.rootAt(T.at(ch, b), key, 38), 1, 0.4);
    // C: the duel. You take a bar, they take a bar, then both at once
    S.note('anvil', 320, 88, 1, 0.9);
    pads(S, ch, key, 320, 448, 'choir', 59, 0.5);
    S.line('trumpet', 320, '1:6 5:2 5:8', e, 1.2); twins(S, 336, TW.si, 1);
    S.line('trumpet', 352, "3:6 1':2 1':8", e, 1.2); twins(S, 368, TW.svi, 1);
    S.line('trumpet', 384, "4:6 1':2 1':8", e, 1.2); twins(S, 400, TW.siv, 1);
    S.line('trumpet', 416, "5:4 ^7:4 2':8 | 5':16", e, 1.25); S.line('horns', 416, '5:16 | 5:16', lo, 0.7);
    twins(S, 416, TW.sv, 0.9); twins(S, 432, TW.end, 0.95);
    for (let r = 432; r < 448; r++) S.note('timp', r, 47, 1, 0.12 + 0.3 * (r - 432) / 16);
    S.note('whip', 444, 60, 1, 1);
  },
});

/* ---------- the standoff: "Nobody Blinks" (held until NOW DRAW!) ---------- */
M.add({
  id: 'act1-standoff', title: 'Nobody Blinks', style: 'Standoff · the table, before NOW DRAW!',
  blurb: 'The table before the first deal: the gang across the felt, their say, your partner\'s answer, a hand that goes to a hip and finds nothing there. A low drone, a heartbeat, the wind, a rattlesnake, and a twang guitar that leans up a half step and back down. It loops for as long as the talk lasts.',
  bpm: 60, bars: 4, chipGain: 1.6, loopFrom: 0, gain: 1.2,
  build(S) {
    const deep = tok => M.deg(tok, 'E2', 'phryg');   // Phrygian: the half step above the root is the menace
    S.note('pad', 0, 40, 64, 1); S.note('pad', 0, 47, 64, 0.8); S.note('pad', 0, 52, 64, 0.5);
    S.note('wind', 0, 60, 28, 0.8); S.note('wind', 32, 60, 28, 0.8);
    for (let b = 0; b < 64; b += 8) { S.note('kick', b, 60, 1, 0.55); S.note('kick', b + 1.5, 60, 1, 0.35); }
    S.line('twang', 4, "1:16 | 2:16 | 1:16 | 7,:8 2:8", deep, 1, { ring: 1.5 });
    S.note('rattle', 22, 60, 9, 0.6); S.note('rattle', 54, 60, 9, 0.7);
    S.note('whistle', 40, 83, 8, 0.4);
    S.note('bell', 0, 52, 1, 0.5);
  },
});

/* ---------- NOW DRAW! ---------- */
M.add({
  id: 'sting-draw', title: 'NOW DRAW!', style: 'Sting · one hit',
  blurb: 'The whip, the anvil, a timpani and one brass chord. Then the fight music starts.',
  bpm: 120, bars: 1, loopFrom: null,
  build(S) {
    S.note('whip', 0, 60, 1, 1); S.note('anvil', 1, 88, 1, 1); S.note('timp', 1, 40, 1, 0.8); S.note('crash', 1, 60, 1, 0.8);
    for (const n of [52, 59, 64]) S.note('horns', 1, n, 5, 1); for (const n of [71, 76]) S.note('trumpet', 1, n, 5, 1);
    S.note('twang', 1, 40, 8, 1, { ring: 1.5 });
  },
});

/* ---------- a won fight: "Bounty Paid" ---------- */
M.add({
  id: 'sting-win', title: 'Bounty Paid', style: 'Sting · a won fight',
  blurb: 'The Partner theme\'s call, answered at last, and in the major key for the only time in the act.',
  bpm: 120, bars: 2, loopFrom: null,
  build(S) {
    const key = 'E4', mj = tok => M.deg(tok, key, 'major'), ch = T.segs('I:8 IV:4 V:4 I:16', 0);
    const tune = "5,:2 1:2 3:2 5:2 6:4 ^7:4 | 1':16";
    S.line('trumpet', 0, tune, mj, 1.2); S.line('horns', 0, tune, tok => M.deg(tok, 'E3', 'major'), 0.7);
    pads(S, ch, key, 0, 32, 'horns', 52, 0.5); pads(S, ch, key, 16, 32, 'choir', 59, 0.7);
    for (let r = 8; r < 16; r++) S.note('timp', r, 47, 1, 0.2 + 0.4 * (r - 8) / 8);
    S.note('timp', 16, 40, 1, 0.8); S.note('crash', 16, 60, 1, 0.9); S.note('anvil', 16, 88, 1, 0.9);
    T.strum(S, 'twang', 16, [40, 47, 52, 56, 59, 64], 12, 0.7);
  },
});

/* ---------- the graveyard: "Boot Hill" ---------- */
M.add({
  id: 'sting-lose', title: 'Boot Hill', style: 'Sting · the graveyard',
  blurb: 'A lone harmonica walks down the scale to the bottom, over a tolling bell and the wind. The run is over.',
  bpm: 66, bars: 4, chipGain: 1.7, loopFrom: null, gain: 1.15,
  build(S) {
    const key = 'E4', h = mn('E4'), ch = T.segs('i:16 iv:16 V:16 i:16', 0);
    S.note('wind', 0, 60, 60, 0.8);
    S.line('harmonica', 0, '5:8 4:4 3:4 | 4:8 1:8 | 2:8 ^7,:8 | 1:16', h, 0.95);
    pads(S, ch, key, 0, 64, 'pad', 52, 0.6);
    for (const c of ch) { S.note('bell', c.t, 52, 1, 0.6); T.strum(S, 'guitar', c.t, T.voicing(c.sym, key, 52), 10, 0.8); S.note('synbass', c.t, T.rootAt(c.sym, key, 36), 6, 0.35); }
  },
});

/* ========== Written 2026-12-08: the cues Act I's script grew after the first nine ==========
 * The gate became a long comic scene with a brass band on screen, the town an escape by ore cart, and the act's end
 * a jail photo, a stolen fanfare and an IOU. docs/music/CUE-SHEET.md, "2026-12-08", has the brief for each.
 *
 *   act1-camp     His Name             the siege camp's brass band, as you ride up to the gate (loop)
 *   sting-sheriff Ah! A Voter!         the band, on the Sheriff's cue (one hit)
 *   act1-gate     Nobody Goes In       under the gate's talk (loop, sparse: it sits under four minutes of lines)
 *   sting-twins   Behind the Wall      the Twins, arguing, somewhere up the street (one phrase)
 *   act1-escape   Chandeliers          the ore cart and the handcar (loop)
 *   act1-jail     Sun-Up               the morning: the gate, the photo, the Gazette, the box (loop)
 *   sting-foomp   Single-Handed        the flash, and the band's fanfare for the Sheriff (one hit)
 *   sting-iou     Nine Hundred         the IOU stamp: the Partner call, left hanging (one phrase)
 *   sting-strike  Eureka!              the gold strike (one hit)
 */

// The Sheriff: his brass band, the one the campaign money went on ("We know one tune. It's his name."). The tune is
// the name: HARD-cas-tle, a falling triad, long-short-long, moved about the chords. A tuba on the beat, the cornets
// on the off-beat, a bass drum, a march snare, and a second cornet a shade flat. In E major, the act's E minor
// turned bright: nothing else in Euchre-ka! is, except money.
const SH = tok => M.deg(tok, 'E4', 'major'), SH_LO = tok => M.deg(tok, 'E3', 'major');
const SHARP_FLAT = tok => SH(tok) - 0.15;                       // the second cornet: fifteen cents flat, every note
const oompah = (S, ch, t0, t1, v) => {
  for (let t = t0; t < t1; t += 4) {
    const sym = T.at(ch, t), beat = (t / 4) % 4, r = T.rootAt(sym, 'E4', 33);
    if (beat === 0) { S.note('horns', t, r, 2, 0.9 * v); S.note('bass', t, r, 2, 0.8 * v); }
    else if (beat === 2) { const f = T.fifthOf(sym, 'E4', r); S.note('horns', t, f > 45 ? f - 12 : f, 2, 0.8 * v); S.note('bass', t, f > 45 ? f - 12 : f, 2, 0.7 * v); }
    else T.voicing(sym, 'E4', 56).forEach(n => S.note('horns', t, n, 1.5, 0.55 * v));
  }
};
const band = (S, t, mel, v) => {
  S.line('trumpet', t, mel, SH, 1.05 * v);
  S.line('trumpet', t, mel, SHARP_FLAT, 0.55 * v);
  S.line('horns', t, mel, SH_LO, 0.45 * v);
};

/* ---------- the siege camp's brass band: "His Name" ---------- */
M.add({
  id: 'act1-camp', title: 'His Name', style: 'Act I · the siege camp\'s brass band',
  blurb: 'Thirty-one deputies, a cannon full of confetti, and a brass band that knows one tune: his name. HARD-cas-tle, round and round the chords, the second cornet a shade flat. It gets to the big finish a beat early, and then stands about not knowing what to do.',
  bpm: 104, bars: 8, loopFrom: 0, gain: 1.05, chipGain: 0.8,
  sections: [[0, 'HARD-cas-tle'], [4, 'Re-elect'], [7, 'A beat early']],
  build(S) {
    const ch = T.segs('I:16 ii:16 V7:16 I:16 IV:16 I:16 V:12 I:4 I:16', 0);
    band(S, 0, "5:6 3:2 1:4 -:4 | 6:6 4:2 2:4 -:4 | 7:6 5:2 2:4 4:4 | 3:6 1:2 5,:4 -:4 | 1':6 6:2 4:4 -:4 | 5:6 3:2 1:4 -:4 | 2:4 5:4 7:4 1':4", 1);
    oompah(S, ch, 0, 112, 1);
    // the finish lands a beat early (bar 7, beat 4): everyone hits it, then bar 8 is a bass drum, one embarrassed
    // tuba note and the snare finding its way back in
    for (const n of [52, 56, 59, 64]) S.note('horns', 108, n, 4, 0.8);
    S.note('crash', 108, 60, 1, 0.6); S.note('kick', 108, 60, 1, 0.7);
    S.note('kick', 112, 60, 1, 0.5); S.note('horns', 120, 40, 2, 0.6); S.note('bass', 120, 40, 2, 0.5);
    S.drum('kick', 0, 7, 'X.......x.......', 60, 0.55);
    S.drum('snare', 0, 7, '....X..o....X.o.', 60, 0.45);
    [0.25, 0.3, 0.4, 0.5].forEach((v, i) => S.note('snare', 124 + i, 60, 1, v));   // a roll back to the top
    S.note('crash', 0, 60, 1, 0.45); S.note('crash', 64, 60, 1, 0.35);
  },
});

/* ---------- the Sheriff's cue: "Ah! A Voter!" ---------- */
M.add({
  id: 'sting-sheriff', title: 'Ah! A Voter!', style: 'Sting · the Sheriff',
  blurb: 'The band sees the Sheriff turn round. A crash, a bass drum and HARD-cas-tle, once, with the big chord a beat early.',
  bpm: 104, bars: 1, loopFrom: null, gain: 1.05,
  build(S) {
    S.note('crash', 0, 60, 1, 0.6); S.note('kick', 0, 60, 1, 0.8); S.note('horns', 0, 40, 3, 0.9); S.note('bass', 0, 40, 3, 0.8);
    band(S, 0, '5:6 3:2 1:8', 1.05);
    for (const n of [52, 56, 59, 64]) S.note('horns', 8, n, 7, 0.75);      // the chord comes in on "tle", early
    S.note('kick', 8, 60, 1, 0.6); S.note('horns', 8, 40, 7, 0.8);
  },
});

/* ---------- the gate: "Nobody Goes In" ---------- */
M.add({
  id: 'act1-gate', title: 'Nobody Goes In', style: 'Act I · the gate, under the talk',
  blurb: 'Under four minutes of the Sheriff, Pettibone and the small print. Almost nothing: a slow heartbeat on the synth bass, a cold pad turning between four chords, the wind, the gate\'s bell. Twice a pass a far whistle tries the Partner call and gets no answer. When Pettibone is right, it stops.',
  bpm: 66, bars: 16, loopFrom: 0, gain: 1.35, chipGain: 1.1,
  sections: [[0, 'The gate'], [8, 'The small print']],
  build(S) {
    const key = 'E4', w = mn('E5'), tw = mn('E3');
    const ch = T.segs('i:32 bVI:32 iv:32 V:32 i:32 bVI:32 bVII:32 V:32', 0);
    pads(S, ch, key, 0, 256, 'pad', 52, 0.55);
    for (let b = 0; b < 256; b += 8) { const r = T.rootAt(T.at(ch, b), key, 36); S.note('synbass', b, r, 1.5, 0.3); S.note('synbass', b + 1.5, r, 1, 0.18); }
    S.note('wind', 0, 60, 60, 0.6); S.note('wind', 128, 60, 60, 0.6);
    S.note('bell', 0, 52, 1, 0.45); S.note('bell', 128, 52, 1, 0.35);
    // the 900: the Partner call, unanswered
    S.line('whistle', 64, '1:8 5:8 | 5:16', w, 0.5);
    S.line('twang', 192, '1:8 5:8 | 5:12', tw, 0.8, { ring: 1.2 });
    S.line('twang', 40, '1:16', mn('E2'), 0.6, { ring: 1.5 }); S.line('twang', 168, '6,:16', mn('E3'), 0.6, { ring: 1.5 });
  },
});

/* ---------- the Twins, up the street: "Behind the Wall" ---------- */
M.add({
  id: 'sting-twins', title: 'Behind the Wall', style: 'Sting · the Twins, far off',
  blurb: 'Somewhere up the street, the two harmonicas: the Elder starts, the Younger cuts in. Far off and wet with echo.',
  bpm: 126, bars: 2, loopFrom: null, gain: 1.6,
  build(S) {
    twins(S, 0, TW.A, 0.9, { far: true });
    S.note('wind', 0, 60, 32, 0.4);
  },
});

/* ---------- the escape: "Chandeliers" ---------- */
M.add({
  id: 'act1-escape', title: 'Chandeliers', style: 'Act I · the escape',
  blurb: 'The Twins\' ore cart, two chandeliers bolted on the front, and you on a handcar behind. The handcar\'s lever is the beat, the rail joints click under it, the drum machine and a bubbling synth bass drive it, and a mean little twang riff goes round. Up ahead the Twins argue on harmonica. The trumpet takes the Partner call and gains a length; then a breakdown with the chandeliers jangling over every bump.',
  bpm: 138, bars: 26, loopFrom: 2, gain: 1.0, chipGain: 0.9,
  sections: [[0, 'The lever'], [2, 'Up ahead'], [10, 'A length'], [18, 'The chandeliers']],
  build(S) {
    const key = 'E4', e = mn('E4'), lo = mn('E3'), lowE = mn('E3');
    const ch = [...T.segs('i:32', 0), ...T.segs('i:32 bVI:16 bVII:16 i:32 iv:16 V:16', 32), ...T.segs('bVI:32 bVII:32 i:32 V:32', 160), ...T.segs('i:64 iv:32 V:32', 288)];
    const R1 = '1:2 -:1 1:1 5,:2 1:2 3:2 1:2 4:2 3:2', R2 = '1:2 -:1 1:1 5,:2 1:2 3:2 4:2 b5:2 5:2';
    // the handcar: the lever on 1 and 3, the rail joints; from the top
    for (let t = 0; t < 416; t += 8) S.note('stomp', t, 60, 1, t % 16 ? 0.45 : 0.6);
    for (let b = 0; b < 416; b += 16) { S.note('clack', b + 6, 60, 1, 0.55); S.note('clack', b + 14, 60, 1, 0.45); }
    // the machine
    S.drum('kick', 32, 16, 'X...X...X...X...', 60, 0.5); S.drum('kick', 288, 6, 'X.......X.......', 60, 0.5); S.drum('kick', 384, 2, 'X...X...X...X...', 60, 0.5);
    S.drum('clap', 32, 16, '....X.......X...', 60, 0.6); S.drum('clap', 384, 2, '....X.......X...', 60, 0.6);
    S.drum('hat', 32, 24, 'x.x.x.x.x.x.x.x.', 60, 0.7);
    for (const t of [156, 284, 412]) fill(S, t, 0.55);
    S.note('crash', 32, 60, 1, 0.6); S.note('crash', 160, 60, 1, 0.6); S.note('crash', 288, 60, 1, 0.5);
    // the bass bubbles: sixteenths, every other one up the octave
    for (let u = 0; u < 416; u++) S.note('synbass', u, T.rootAt(T.at(ch, u), key, 36) + (u % 2 ? 12 : 0), 0.8, u % 4 === 0 ? 0.32 : 0.22);
    // the riff, on every i
    const riff = t => { S.line('twang', t, R1, lowE, 0.9, { ring: 0.1 }); S.line('twang', t + 16, R2, lowE, 0.9, { ring: 0.1 }); };
    riff(32); riff(96); riff(288); riff(320);
    for (const [a, b] of [[64, 96], [128, 160], [352, 416]]) for (let u = a; u < b; u += 2) S.note('twang', u, T.rootAt(T.at(ch, u), key, 40), 1, u % 4 === 0 ? 0.55 : 0.35, { ring: 0.04 });
    // up ahead: the Twins
    twins(S, 64, TW.C, 0.7); twins(S, 112, TW.B, 0.7, { lag: 8 }); twins(S, 144, TW.sv, 0.7);
    S.note('whip', 156, 60, 1, 0.8);
    // a length: the Partner call on trumpet
    S.line('trumpet', 160, "6:6 3':2 3':8 | 2':4 1':2 7:2 1':8 | 7:6 4':2 4':8 | 3':4 2':2 1':2 2':8 | 1':6 5':2 5':8 | 4':4 3':4 2':4 1':4 | ^7:6 2':2 2':8 | 5':16", e, 1.1);
    S.line('horns', 160, "6:6 3':2 3':8 | 2':4 1':2 7:2 1':8 | 7:6 4':2 4':8 | 3':4 2':2 1':2 2':8 | 1':6 5':2 5':8 | 4':4 3':4 2':4 1':4 | ^7:6 2':2 2':8 | 5':16", lo, 0.45);
    pads(S, ch, key, 160, 288, 'pad', 52, 0.5);
    for (let u = 160; u < 288; u += 2) S.note('twang', u, T.rootAt(T.at(ch, u), key, 40), 1, u % 4 === 0 ? 0.55 : 0.35, { ring: 0.04 });
    // the chandeliers: crystal over every bump (the lever's beats), the Twins in unison and apart
    const glass = [88, 95, 91, 100, 93, 88, 96, 91];
    for (let t = 288, i = 0; t < 384; t += 8, i++) { S.note('bell', t + 0.5, glass[i % 8], 1, 0.22); if (i % 3 === 0) S.note('bell', t + 1, glass[(i + 3) % 8], 1, 0.16); }
    twins(S, 320, TW.split, 0.8); twins(S, 352, TW.siv, 0.75);
    for (let r = 400; r < 416; r++) S.note('timp', r, 47, 1, 0.12 + 0.3 * (r - 400) / 16);
    S.note('whip', 412, 60, 1, 0.9);
  },
});

/* ---------- sun-up and the jail photo: "Sun-Up" ---------- */
M.add({
  id: 'act1-jail', title: 'Sun-Up', style: 'Act I · the morning: the photo, the Gazette, the box',
  blurb: 'The night is over and so are the synths. An acoustic guitar picks in the morning light, an upright bass walks, a clock ticks in the jail. A whistle calls the Partner call and nobody answers. Halfway round, a muted trumpet does the Sheriff\'s name, small, posing for the camera, moving it about the chords.',
  bpm: 84, bars: 16, loopFrom: 0, gain: 1.15, chipGain: 0.85,
  sections: [[0, 'Morning'], [8, 'Mostly me']],
  build(S) {
    const key = 'E4', w = mn('E5'), tp = mn('E4');
    const ch = T.segs('i:16 IV:16 i:16 bVII:16 i:16 IV:16 bVII:16 i:16 bVI:16 bVII:16 i:16 IV:16 bVI:16 bVII:16 V:32', 0);
    S.note('bell', 0, 64, 1, 0.4);
    for (let t = 0; t < 256; t += 2) {
      const c = T.voicing(T.at(ch, t), key, 52), seq = [c[0], c[2], c[1] + 12, c[2], c[0] + 12, c[2], c[1] + 12, c[2]], i = (t / 2) % 8;
      S.note('guitar', t, seq[i], 2, i === 0 ? 0.7 : 0.5);
    }
    for (let t = 0; t < 256; t += 8) { const sym = T.at(ch, t), r = T.rootAt(sym, key, 40); S.note('bass', t, (t / 8) % 2 ? (T.fifthOf(sym, key, r) - 12 >= 38 ? T.fifthOf(sym, key, r) - 12 : T.fifthOf(sym, key, r)) : r, 3, 0.75); }
    pads(S, ch, key, 0, 256, 'strings', 59, 0.5);
    for (let t = 0; t < 256; t += 4) S.note('block', t, (t / 4) % 2 ? 79 : 84, 1, 0.16);
    // the 900: the call, twice, nobody answering
    S.line('whistle', 0, '1:8 5:8 | 5:16', w, 0.7);
    S.line('whistle', 64, '1:8 5:8 | 5:12', w, 0.6);
    // mostly me: the Sheriff's name, small, on a muted trumpet, moved about the chords
    S.line('trumpet', 128, "3':6 1':2 6:4", tp, 0.5); S.line('trumpet', 160, '5:6 3:2 1:4', tp, 0.5); S.line('trumpet', 208, '4:6 2:2 7,:4', tp, 0.5);
    S.line('whistle', 224, '2:8 ^7,:8 | 2:16', w, 0.55);
  },
});

/* ---------- the flash: "Single-Handed" ---------- */
M.add({
  id: 'sting-foomp', title: 'Single-Handed', style: 'Sting · the flash',
  blurb: 'FOOMP: a timpani and a crash. Then the brass band, who were waiting for this, give the Sheriff his name in full, with a flourish up to the top.',
  bpm: 104, bars: 2, loopFrom: null, gain: 1.05,
  build(S) {
    S.note('crash', 0, 60, 1, 0.9); S.note('timp', 0, 40, 1, 0.9); S.note('kick', 0, 60, 1, 0.8);
    S.note('crash', 4, 60, 1, 0.5); S.note('kick', 4, 60, 1, 0.7);
    band(S, 4, "5:6 3:2 1:4 | 5,:2 1:2 3:2 5:2 1':8", 1.1);
    for (const t of [4, 8, 12, 16, 20]) { S.note('horns', t, 40, 2, 0.8); S.note('bass', t, 40, 2, 0.7); }
    for (const n of [52, 56, 59, 64]) S.note('horns', 24, n, 8, 0.8);
    S.note('crash', 24, 60, 1, 0.8); S.note('kick', 24, 60, 1, 0.8); S.note('horns', 24, 40, 8, 0.9);
    S.drum('snare', 4, 1, '....x.o.x.o.xxxx', 60, 0.45);
  },
});

/* ---------- the IOU: "Nine Hundred" ---------- */
M.add({
  id: 'sting-iou', title: 'Nine Hundred', style: 'Sting · the IOU',
  blurb: 'The stamp comes down: IOU. A lone harmonica plays the Partner call, the rising fifth, and holds it. Nobody answers. A last low twang.',
  bpm: 66, bars: 2, loopFrom: null, gain: 1.2,
  build(S) {
    const h = mn('E4');
    S.note('bell', 0, 52, 1, 0.45);
    S.line('harmonica', 1, '1:7 5:22', h, 0.95);
    T.voicing('i', 'E4', 52).forEach(n => S.note('pad', 0, n, 28, 0.5));
    S.note('twang', 20, 40, 10, 0.7, { ring: 1.5 });
  },
});

/* ---------- the gold strike: "Eureka!" ---------- */
M.add({
  id: 'sting-strike', title: 'Eureka!', style: 'Sting · the gold strike',
  blurb: 'Three blows of a pick on rock, then gold: a crash, a timpani, a bright trumpet arpeggio in the major, and the glitter on top.',
  bpm: 120, bars: 2, loopFrom: null, gain: 1.05,
  build(S) {
    S.note('anvil', 0, 86, 1, 0.6); S.note('anvil', 3, 86, 1, 0.65); S.note('anvil', 6, 91, 1, 0.8);
    S.note('crash', 8, 60, 1, 0.8); S.note('timp', 8, 40, 1, 0.8);
    S.line('trumpet', 8, "1:2 3:2 5:2 1':10", SH, 1.1);
    for (const n of [52, 56, 59]) S.note('horns', 8, n, 12, 0.7);
    [88, 92, 95, 100].forEach((m, i) => S.note('bell', 10 + i, m, 1, 0.3));
    T.strum(S, 'twang', 8, [40, 47, 52, 56, 59, 64], 12, 0.6);
  },
});

// for the later acts: the Twins and the Sheriff travel (Act II has both)
M.act1 = { TW, twins, oompah, band, SH, mn };
})();
