/* The title: the shop after closing, and one key to turn. Rewritten for
   Overwound. It sits over the mode menu, which is already drawn behind it.
   A tap winds the key, the car shoots off past you, and the menu is there.
   A second tap skips the rest. The pictures are laid out in css/toys.css. */
(function () {
  'use strict';
  const stage = document.getElementById('stage');
  if (!stage) return;
  const still = window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches;
  const A = () => window.HeatAudio, timers = [];
  let state = 0;
  const at = (ms, f) => timers.push(setTimeout(f, ms));
  const leave = () => {
    if (state === 2) return;
    state = 2; timers.forEach(clearTimeout);
    stage.classList.add('hide');
    setTimeout(() => stage.remove(), 420);
  };
  const go = () => {
    if (state) return leave();
    state = 1;
    if (A()) A().ensureOpening();                      // a browser is silent until somebody taps
    if (still) return leave();
    stage.classList.add('wind');
    if (A() && A().wind) { A().wind(); at(420, () => A().wind()); at(840, () => A().wind()); }
    at(1200, () => { stage.classList.add('off'); if (A() && A().letGo) A().letGo(); });
    at(1700, leave);
  };
  stage.addEventListener('click', go);
  stage.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) go(); } });
})();
