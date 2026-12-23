/* The title: the shop floor at night, and one key to turn. Rewritten for
   Overwound. It sits over the mode menu, which is already drawn behind it. */
(function () {
  'use strict';
  const stage = document.getElementById('stage');
  if (!stage) return;
  let gone = false;
  const go = () => {
    if (gone) return;
    gone = true;
    if (window.HeatAudio) window.HeatAudio.ensureOpening();      // a browser is silent until somebody taps
    stage.classList.add('hide');
    setTimeout(() => stage.remove(), 700);
  };
  stage.addEventListener('click', go);
  stage.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
})();
