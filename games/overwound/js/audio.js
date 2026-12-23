/* =====================================================================
   OVERWOUND'S SOUND. New for this game: nothing here is a recording.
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
    const K = tok => M.deg(tok, 'C5', 'major'), LOW = tok => M.deg(tok, 'C4', 'major');
    const PLAIN = 'I:16 V:16 VI:16 IV:16', HOME = 'I:16 IV:16 V:16 I:16';
    const band = (S, at, harm, march) => {
      for (const c of M.prog(harm)) {
        const tones = M.chord(c.sym === 'VI' ? 'vi' : c.sym, 'C4');
        for (let h = 0; h < c.d; h += 8) {
          S.note('bass', at + c.t + h, tones[0] - 12, 4, 0.8);
          S.note('bass', at + c.t + h + 4, tones[2] - 24, 3, 0.6);
          for (const off of march ? [2, 6] : [4]) for (const m of tones) S.note('guitar', at + c.t + h + off, m, 2, 0.22);
        }
      }
      const bars = 4;
      S.drum('block', at, bars, 'x...o...x...o...', 84, 0.35);         // tick, tock
      S.drum('block', at, bars, '..o...o...o...o.', 79, 0.22);
      if (march) { S.drum('kick', at, bars, 'x.......x.......', null, 0.5); S.drum('snare', at, bars, '....x.......x..o', null, 0.3); S.drum('shaker', at, bars, 'x.o.x.o.x.o.x.o.', null, 0.5); }
    };
    const A = "5:2 6:2 5:2 3:2 1':4 5:4 4:2 5:2 4:2 2:2 7:4 5:4 3:2 4:2 5:2 6:2 1':4 6:4 5:2 4:2 3:2 2:2 4:8";
    const B = "3:2 5:2 1':2 5:2 3':4 1':4 2':2 1':2 6:2 4:2 1':4 6:4 7:2 6:2 5:2 4:2 2':4 7:4 1':4 5:4 1':8";
    const tune = (S, at, lead, v, march) => {
      S.line(lead, at, A, K, v); band(S, at, PLAIN, march);
      S.line(lead, at + 64, B, K, v); band(S, at + 64, HOME, march);
    };
    const CUE = {
      /* a music box on a dark shelf */
      opening: { id: 'ow-box', title: 'Somebody Found the Key', bpm: 84, bars: 16, loopFrom: 0, swing: 0.15, gain: 0.55, humanize: 0.6,
        build(S) { tune(S, 0, 'bell', 0.5, false);
          S.line('bell', 128, A, LOW, 0.4); band(S, 128, PLAIN, false); S.line('calliope', 192, B, K, 0.35); band(S, 192, HOME, false); } },
      /* the same tune, wound right up */
      race: { id: 'ow-race', title: 'Overwound', bpm: 126, bars: 32, loopFrom: 0, swing: 0.12, gain: 0.5, humanize: 0.5,
        build(S) { tune(S, 0, 'calliope', 0.7, true); tune(S, 128, 'piano', 0.9, true);
          tune(S, 256, 'whistle', 0.45, true); tune(S, 384, 'calliope', 0.7, true); S.drum('bell', 384, 8, 'x...............', 96, 0.25); } },
      win: { id: 'ow-win', title: 'Best Toy in the Shop', bpm: 120, bars: 5, loopFrom: null, gain: 0.75,
        build(S) { S.note('crash', 0, 60, 4, 0.5); S.line('trumpet', 0, "5:2 5:2 5:2 1':6 5:2 1':2 3':8 2':4 3':4 4':4 2':4 1':14", LOW, 0.8);
          S.line('bell', 0, "1:6 3:6 5:4 1':8 5:4 6:4 7:4 2':4 1':12", K, 0.4); band(S, 0, HOME, true); S.note('crash', 48, 60, 4, 0.5); } }
    };
    cues = CUE;
    if (M.armUnlock) M.armUnlock();
    if (FX) {
      FX.armUnlock();
      /* a car leaves the track: a spring lets go, and tin hits the floor */
      FX.define('tumble', (t, o, k) => {
        const g = k.out(0); k.env(g, t, 0.01, 0.5 * o.gain, 0.55);
        const s = k.osc('triangle', 180, t, 0.6, g);
        for (let i = 0; i < 9; i++) s.frequency.linearRampToValueAtTime(i % 2 ? 190 + i * 22 : 420 - i * 14, t + 0.06 * (i + 1));
        [0.5, 0.68, 0.79, 0.86].forEach((dt, i) => {
          const c = k.out(0.2 * i - 0.3); k.env(c, t + dt, 0.002, (0.34 - i * 0.07) * o.gain, 0.16);
          k.osc('square', 1150 + i * 170, t + dt, 0.18, k.filt('bandpass', 2300 + i * 200, 5, c)); k.burst(t + dt, 0.05, k.filt('bandpass', 3000, 2, c));
        });
      });
      /* the car on the title is let go: a buzz that climbs and passes you */
      FX.define('zoom', (t, o, k) => {
        const g = k.out(-0.2), f = k.filt('lowpass', 1500, 1, g), s = k.osc('sawtooth', 90, t, 0.7, f);
        k.env(g, t, 0.12, 0.26 * o.gain, 0.6); s.frequency.linearRampToValueAtTime(330, t + 0.45); s.frequency.linearRampToValueAtTime(190, t + 0.72);
      });
      /* three clicks of the key */
      FX.define('wind', (t, o, k) => { for (let i = 0; i < 7; i++) {
        const g = k.out(0); k.env(g, t + i * 0.055, 0.001, 0.2 * o.gain, 0.03); k.burst(t + i * 0.055, 0.04, k.filt('bandpass', 1900 + i * 130, 6, g)); } });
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
    race() { phase = 'race'; noise('wind'); music('race'); },
    toRace() { this.race(); },
    win() { if (phase === 'win') return; phase = 'win'; music('win'); noise('cheer'); },
    toOpening() { phase = 'opening'; music('opening'); },
    crash() { noise('tumble'); },
    wind() { noise('wind'); },
    letGo() { noise('zoom'); },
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
