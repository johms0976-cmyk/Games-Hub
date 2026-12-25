/* The title: a stranded ship with the name on its side, one small car under it,
   and one button. It sits over the mode menu, which is already drawn behind it.
   The car drives in and waits; a tap starts the engine, the car goes, and the
   menu is there. A second tap skips the rest. Laid out in css/rigs.css. */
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
    stage.classList.add('rev');
    if (A() && A().rev) A().rev();
    at(900, () => { stage.classList.add('off'); if (A() && A().letGo) A().letGo(); });
    at(1450, leave);
  };
  stage.addEventListener('click', go);
  stage.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) go(); } });
})();
