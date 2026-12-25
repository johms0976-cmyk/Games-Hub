/* =====================================================================
   RUSTWAKE'S SOUND. New for this game: nothing here is a recording.
   ---------------------------------------------------------------------
   Two tunes and a few noises, written as notes and played by the hub's
   own synth (shared/music.js, shared/sound.js). It keeps the shape the
   game calls, window.HeatAudio, and does nothing at all where there is
   no Web Audio, so a muted telly and the tests play the same race.
   ===================================================================== */
(function () {
  'use strict';
  const M = window.HubMusic, FX = window.HubSound;
  const on = !!(M && (window.AudioContext || window.webkitAudioContext));
  let sfx = 0.8, phase = "opening", wanted = null, cues = null;

  if (on) {
    const K = tok => M.deg(tok, 'D4', 'minor'), HI = tok => M.deg(tok, 'D5', 'minor'), LOW = tok => M.deg(tok, 'D3', 'minor');
    const riff = (S, at, root, v) => [0, 0, 7, 0, 10, 0, 7, 5].forEach((d, i) => S.note('twang', at + i * 2, M.midi ? M.midi(root) + d : 38 + d, 2, v * (i % 4 ? 0.7 : 1)));
    const low = { i: 38, VI: 34, VII: 36, iv: 43, V: 45 };
    const ride = (S, at, harm, full) => {
      for (const c of M.prog(harm)) for (let h = 0; h < c.d; h += 16) {
        riff(S, at + c.t + h, low[c.sym], 0.62);
        for (let b = 0; b < 16; b += 4) S.note('bass', at + c.t + h + b, low[c.sym] - (low[c.sym] > 40 ? 12 : 0), 3, 0.8);
      }
      S.drum('stomp', at, 4, 'X...x...X...x...', null, 0.8);
      S.drum('tom', at, 4, '..x..x....x.xx..', 41, 0.55);
      S.drum('clap', at, 4, '....x.......x...', null, 0.45);
      if (full) { S.drum('anvil', at, 4, '....o..o....o..x', 86, 0.35); S.drum('shaker', at, 4, 'o.xoo.xoo.xoo.xo', null, 0.7); }
    };
    const A = "1:4 5:2 4:2 3:4 4:4 5:6 7:2 5:8 4:4 3:2 4:2 1:4 7,:4 1:12 -:4";
    const B = "1':4 7:2 5:2 7:4 1':4 2':4 3':2 2':2 1':8 7:4 5:2 4:2 5:4 7:4 5:12 -:4";
    const CUE = {
      /* nobody about: wind, a gate, and one guitar a long way off */
      opening: { id: 'rw-title', title: 'Where the Sea Was', bpm: 78, bars: 16, loopFrom: 0, swing: 0.1, gain: 0.6, humanize: 0.7,
        build(S) {
          for (let b = 0; b < 16; b += 4) { S.note('wind', b * 16, 60, 60, 0.35); S.note('pad', b * 16, 50, 62, 0.35); S.note('pad', b * 16, 57, 62, 0.28); }
          S.line('twang', 0, A, K, 0.75); S.line('whistle', 64, B, K, 0.4); S.line('twang', 128, A, K, 0.75); S.line('harmonica', 128, "1:32 7,:16 1:16", K, 0.22); S.line('whistle', 192, B, K, 0.4); S.line('twang', 192, "1:16 6,:16 7,:16 1:16", K, 0.5);
          for (let b = 0; b < 16; b++) { S.note('bass', b * 16, b % 4 === 2 ? 34 : b % 4 === 3 ? 36 : 38, 10, 0.6); S.note('tom', b * 16 + 8, 41, 2, 0.25); }
          S.drum('rattle', 0, 16, 'x...............', 60, 0.25); [40, 168].forEach(t => S.note('creak', t, 50, 20, 0.25)); } },
      /* drums on the back of a lorry */
      race: { id: 'rw-race', title: 'Rustwake', bpm: 138, bars: 40, loopFrom: 4, swing: 0, gain: 0.5, humanize: 0.4,
        build(S) {
          const H = 'i:16 i:16 VI:16 VII:16', G = 'iv:16 i:16 VI:16 V:16';
          ride(S, 0, H, false); S.drum('timp', 0, 4, 'X.......X.....x.', 38, 0.5);
          [[64, A, H, 'trumpet', 0.5], [128, B, H, 'trumpet', 0.5], [192, A, G, 'harmonica', 0.42], [256, B, H, 'harmonica', 0.42], [384, A, H, 'trumpet', 0.5], [448, B, G, 'trumpet', 0.5]].forEach(q => { S.line(q[3], q[0], q[1], K, q[4]); ride(S, q[0], q[2], true); });
          ride(S, 320, H, true); S.drum('gang', 320, 4, 'X.......X...x...', 50, 0.55); S.drum('anvil', 320, 4, 'x.xx.xx.x.xx.xx.', 81, 0.3); S.line('twang', 320, "1':8 7:8 5:8 4:8 1':8 7:8 2':16", K, 0.7);
          ride(S, 512, H, true); S.line('fiddle', 512, B, HI, 0.3); S.line('trumpet', 512, A, K, 0.45); ride(S, 576, G, true); S.line('fiddle', 576, A, HI, 0.3); S.drum('gang', 576, 4, 'X...............', 50, 0.5);
          [64, 192, 320, 384, 512].forEach(t => S.note('crash', t, 60, 6, 0.4)); } },
      win: { id: 'rw-win', title: 'First to the Water', bpm: 132, bars: 6, loopFrom: null, gain: 0.75,
        build(S) { const D = t => M.deg(t, 'D4', 'major');
          S.note('crash', 0, 60, 6, 0.5); S.line('trumpet', 0, "5:2 5:2 5:4 1':8 5:4 1':4 3':8 2':4 1':4 2':4 4':4 3':20", D, 0.75); S.line('horns', 0, "1:16 4:16 5:16 1:20", D, 0.5); S.line('bell', 32, "1':4 3':4 5':4 3':4 1':12", D, 0.35);
          S.drum('stomp', 0, 4, 'X...x...X...x...', null, 0.8); S.drum('clap', 0, 4, '....x.......x.x.', null, 0.5); S.drum('gang', 64, 1, 'X...X...X.......', 57, 0.7); S.note('crash', 64, 60, 8, 0.5); S.note('timp', 64, 38, 10, 0.7); } }
    };
    cues = CUE; if (M.add) Object.keys(CUE).forEach(k => M.add(CUE[k]));   // by name, so HubMusic.check('rw-race') can measure them
    if (M.armUnlock) M.armUnlock();
    if (FX) {
      FX.armUnlock();
      /* a wipeout: rubber, then metal, then one hubcap that keeps going */
      FX.define('wipeout', (t, o, k) => {
        const g = k.out(-0.1); k.env(g, t, 0.02, 0.3 * o.gain, 0.42);
        const q = k.filt('bandpass', 1500, 7, g); const s = k.osc('sawtooth', 760, t, 0.45, q); s.frequency.linearRampToValueAtTime(430, t + 0.4);
        const b = k.out(0); k.env(b, t + 0.36, 0.003, 0.8 * o.gain, 0.5); k.burst(t + 0.36, 0.5, k.filt('lowpass', 900, 1, b));
        [0.38, 0.5, 0.57, 0.7].forEach((dt, i) => { const c = k.out(0.25 * i - 0.4); k.env(c, t + dt, 0.002, (0.32 - i * 0.05) * o.gain, 0.24);
          k.osc('square', 310 + i * 137, t + dt, 0.26, k.filt('bandpass', 1400 + i * 420, 4, c)); k.burst(t + dt, 0.07, k.filt('bandpass', 2600, 2, c)); });
        for (let i = 0; i < 9; i++) { const dt = 0.95 + 0.9 * (1 - Math.pow(0.78, i)), c = k.out(0.5); k.env(c, t + dt, 0.002, 0.1 * o.gain, 0.05); k.osc('triangle', 1900 + i * 45, t + dt, 0.07, c); }
      });
      /* an engine that starts on the third go */
      FX.define('ignite', (t, o, k) => {
        [0, 0.16, 0.32].forEach(dt => { const g = k.out(0); k.env(g, t + dt, 0.02, 0.22 * o.gain, 0.11); const s = k.osc('sawtooth', 70, t + dt, 0.13, k.filt('lowpass', 700, 2, g)); s.frequency.linearRampToValueAtTime(48, t + dt + 0.12); });
        const g = k.out(0), f = k.filt('lowpass', 520, 2, g), s = k.osc('sawtooth', 42, t + 0.5, 1.1, f), u = k.osc('square', 63, t + 0.5, 1.1, f); k.env(g, t + 0.5, 0.05, 0.5 * o.gain, 1.0);
        [s, u].forEach((x, i) => { const a = i ? 63 : 42; x.frequency.linearRampToValueAtTime(a * 3, t + 0.8); x.frequency.linearRampToValueAtTime(a * 1.4, t + 1.2); x.frequency.linearRampToValueAtTime(a * 2.6, t + 1.5); });
        k.burst(t + 0.5, 0.12, k.filt('lowpass', 600, 1, (() => { const c = k.out(0.2); k.env(c, t + 0.5, 0.004, 0.6 * o.gain, 0.14); return c; })()));
      });
      /* and goes past you */
      FX.define('goby', (t, o, k) => {
        const g = k.out(-0.2), f = k.filt('lowpass', 1300, 1, g), s = k.osc('sawtooth', 84, t, 0.8, f); k.env(g, t, 0.14, 0.34 * o.gain, 0.65); s.frequency.linearRampToValueAtTime(270, t + 0.42); s.frequency.linearRampToValueAtTime(130, t + 0.78);
        const w = k.out(0.3); k.env(w, t + 0.2, 0.15, 0.2 * o.gain, 0.4); k.burst(t + 0.2, 0.6, k.filt('bandpass', 900, 1, w));
      });
    }
  }

  const noise = name => { if (on && FX && sfx > 0) FX.play(name, { gain: sfx }); };
  const music = (which, o) => {
    if (!on) return;
    if (wanted === which && o !== 'again') return;
    wanted = which;
    if (cues) M.play(cues[which], { loop: which !== 'win', fade: 0.8 });
  };

  const HeatAudio = window.HeatAudio = {
    race() { phase = 'race'; noise('ignite'); music('race'); },
    toRace() { this.race(); },
    win() { if (phase === 'win') return; phase = 'win'; music('win'); noise('cheer'); },
    toOpening() { phase = 'opening'; music('opening'); },
    crash() { noise('wipeout'); },
    rev() { noise('ignite'); },
    letGo() { noise('goby'); },
    ensureOpening() { if (phase === 'opening') music('opening'); return Promise.resolve(); },
    isOpeningPlaying() { return phase === 'opening' && wanted === 'opening'; },
    setMusicVolume(v) { if (on) M.setVolume(v); },
    setMusicMuted(m) { if (on) { M.setEnabled(!m); if (!m && wanted) { const w = wanted; wanted = null; music(w); } } },
    setSfxVolume(v) { sfx = v; }
  };

  /* The buttons that start a race. */
  document.addEventListener('click', e => {
    if (e.target.closest && e.target.closest('#sumGo, #csGo, #hsstart')) HeatAudio.race();
  }, true);

  /* You have come off the track: say so, and wait for the driver. */
  window.showSpinOut = function (sub) {
    const m = document.getElementById('spinModal'), s = document.getElementById('spinSub');
    if (sub && s) s.textContent = sub;
    if (m) m.style.display = 'flex';
    HeatAudio.crash();
  };
  const shut = document.getElementById('spinClose');
  if (shut) shut.onclick = () => { document.getElementById('spinModal').style.display = 'none'; };
})();
