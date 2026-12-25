/* =====================================================================
   SEAT-SOLO: the driver's seat on the one-screen page.
   ---------------------------------------------------------------------
   A button on the board swaps it for the road from the seat (js/seat.js)
   and back. It follows whoever is playing: in a passed-round race that is
   the driver whose turn it is. Loaded after js/game.js and only reads it.
   ===================================================================== */
(function () {
  'use strict';
  const wrap = document.getElementById('trackwrap');
  if (!wrap || !window.Seat || typeof G === 'undefined') return;
  const seat = Seat.mount(wrap);
  if (!seat) return;
  const KEY = 'rustwake.view', btn = document.createElement('button');
  btn.id = 'seatbtn'; btn.type = 'button';
  wrap.appendChild(btn);
  let seated = false, key = '', limits = '', who = null;
  try { seated = localStorage.getItem(KEY) === 'seat'; } catch (e) {}

  /* Whose seat: the driver whose turn it is if a person is driving it, or else the last person who was. */
  function driver() {
    const ps = G.players || [], now = typeof curHuman === 'function' ? curHuman() : null;
    if (now && ps.includes(now)) who = now;
    if (!ps.includes(who)) who = ps.find(p => !p.isBot) || ps[0] || null;
    return who;
  }
  const car = p => {
    const at = REPLAY.active && p._rigpic && p._rigpic.at;           // watching it again: the cars are moved by hand
    return { t2: at ? at.key : p._v ? p._v.total : p.total, o: at && at.off != null ? at.off : p._v ? p._v.off : spotOffOf(p.spot),
             f: !REPLAY.active && !!p.finished, b: !!p.isBot, c: p.color, n: p.carNum, nm: p.name, cl: p.cls, rg: p.rig, g: p.gear, h: p.engine, hc: heatCapFor(p) };
  };
  function feed() {
    const ps = G.players || [], me = driver();
    btn.hidden = !me;
    if (!seated || !me) return;
    const corners = TRACK.corners.map((c, i) => ({ at: c.at, limit: limitOfCorner(i), was: c.limit })), sig = corners.map(c => c.limit).join();
    if (key !== TRACK.key || limits !== sig) { key = TRACK.key; limits = sig; seat.track(TRACK, corners); }
    seat.cars(ps.map(car), ps.indexOf(me));
  }
  function look() {
    const svg = document.getElementById('tracksvg');
    btn.textContent = seated ? 'See the track' : 'Driver’s seat';
    btn.setAttribute('aria-pressed', String(seated));
    if (svg) svg.style.visibility = seated ? 'hidden' : '';
    seat.show(seated);
    feed();
  }
  btn.addEventListener('click', () => {
    seated = !seated;
    try { localStorage.setItem(KEY, seated ? 'seat' : 'track'); } catch (e) {}
    look();
  });
  look();
  (function loop() { feed(); (window.requestAnimationFrame || setTimeout)(loop, 50); })();
  window.SeatSolo = { seat, get on() { return seated; } };
})();
