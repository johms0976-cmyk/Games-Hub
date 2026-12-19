'use strict';
/* The Long Ebb — the rules.
 *
 * One state object, one seeded rng, one generator. A question is
 * `yield* ask(...)`, something the room must see is `yield* hold(...)`, and
 * there are no timers in here. The same options, seed and answers always give
 * the same game, so undo, save and resume are all by replay.
 *
 *   const g = E.create({ players: [{id, name, captain, bot, level}], seed, mode, tides, show })
 *   g.prompts           [{n, seat, t, what, why, ...}]   who is being asked
 *   g.act(seat, a)      → {ok, why}
 *   g.hold              something being shown; g.release(n) lets the game go on
 *   g.publicView()      the room's view    g.seatView(id)   one phone's
 *
 * Private (checklist C): every hand, the order of every deck, what a captain
 * may be offered when they grow, the foes behind walls and down in wrecks
 * until they are met, and the charts nobody has opened.
 */
(function (root) {
  const D = (typeof module !== 'undefined' && module.exports) ? require('./le-data.js') : root.LeData;
  const VERSION = 1;
  const LEVELS = ['easy', 'medium', 'hard'];
  const MODES = ['rivals', 'together'];

  function create(opts) {
    /* ---------------- rng ---------------- */
    let seed = (opts.seed >>> 0) || 1;
    const g = {
      opts: { mode: MODES.indexOf(opts.mode) >= 0 ? opts.mode : 'rivals', tides: opts.tides === 4 ? 4 : 6, show: !!opts.show },
      rngN: 0, drawN: 0, revealN: 0, fightN: 0, turnN: 0, round: 0, lap: 0, phase: 'setup', flood: false, tide: null,
      players: [], order: [], active: null, prompts: [], hold: null, holdN: 0, log: [], hexes: {}, slots: [], bells: [],
      row: [], crewRow: [], watches: {}, fight: null, result: null, lastLap: false
    };
    const rnd = () => { g.rngN++; seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const roll = n => Math.floor(rnd() * n);
    const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = roll(i + 1); const x = a[i]; a[i] = a[j]; a[j] = x; } return a; };
    let uid = 1, promptN = 0;
    const log = e => { g.log.push(Object.assign({}, e, { tideN: g.round })); };
    const seatOf = id => g.players.find(p => p.id === id) || null;

    /* ---------------- decks nobody may see into ---------------- */
    const foeBags = {}, deck = { skill: [], relic: [], crew: [], swell: [] };
    const bagOf = fam => { const out = []; for (const f of Object.values(D.FOES)) if (f.fam === fam) for (let k = 0; k < f.n; k++) out.push(f.id); return shuffle(out); };
    const drawFoe = fam => { if (!foeBags[fam] || !foeBags[fam].length) foeBags[fam] = bagOf(fam); return foeBags[fam].pop(); };
    const drawSwell = () => { if (!deck.swell.length) { for (const k of Object.keys(D.SWELL)) for (let i = 0; i < D.SWELL[k].n; i++) deck.swell.push(k); shuffle(deck.swell); } return deck.swell.pop(); };
    const drawSkill = () => { if (!deck.skill.length) return null; return deck.skill.pop(); };
    const drawRelic = () => { if (!deck.relic.length) return null; return deck.relic.pop(); };

    /* ================================================================
       Setting up
       ================================================================ */
    function setup() {
      const n = opts.players.length;
      deck.skill = shuffle(D.SKILLS.slice());
      deck.relic = shuffle(D.RELICS.slice());
      for (const c of Object.values(D.CREW)) for (let k = 0; k < c.n; k++) deck.crew.push(c.id);
      shuffle(deck.crew);
      const free = D.CAPS.filter(c => !opts.players.some(p => p.captain === c));
      for (const o of opts.players) {
        const cap = D.CAPTAINS[o.captain] ? o.captain : free.shift();
        const C = D.CAPTAINS[cap];
        const cards = D.BASE.slice();
        for (const k of Object.keys(C.swap)) cards[cards.indexOf(k)] = C.swap[k];
        g.players.push({ id: o.id, name: o.name, hex: o.hex || C.hex, captain: cap, bot: !!o.bot, level: LEVELS.indexOf(o.level) >= 0 ? o.level : 'medium',
          renown: 0, lvl: 1, handSize: D.START.hand, gritN: D.START.grit, berthN: D.START.berths, standing: 0, pos: '0,0', back: '0,0',
          deck: shuffle(cards.map(id => ({ u: uid++, id }))), hand: [], discard: [], played: [], crew: [], traits: [], traitBag: shuffle(C.traits.slice()),
          glass: { ember: 0, kelp: 0, pearl: 0, ink: 0 }, learnt: [], relics: [], forts: 0, lamps: 0, charts: 0, guards: 0, beaten: 0, watch: null, turn: null });
      }
      /* the map: the sea wall, then shallows, then the deep with the bells in it */
      g.slots = D.slotsFor(n).map(s => Object.assign({}, s, { open: false }));
      const shallow = shuffle(Object.keys(D.CHARTS).filter(k => D.CHARTS[k].zone === 'shallow'));
      const deep = shuffle(Object.keys(D.CHARTS).filter(k => D.CHARTS[k].zone === 'deep'));
      const bells = shuffle(Object.keys(D.CHARTS).filter(k => D.CHARTS[k].zone === 'bell')).slice(0, D.bellsFor(n));
      const deepN = g.slots.filter(s => s.zone === 'deep').length;
      const deepDeck = shuffle(bells.concat(deep.slice(0, Math.max(0, deepN - bells.length))));
      let spare = deep.slice(Math.max(0, deepN - bells.length)).concat(shallow.slice(g.slots.filter(s => s.zone === 'shallow').length));
      for (const s of g.slots) {
        const zone = s.zone;
        s.chart = zone === 'shore' ? 'shore' : zone === 'shallow' ? shallow.shift() : (deepDeck.shift() || spare.shift());
        s.turn = zone === 'shore' ? 0 : roll(6);
      }
      openChart(g.slots[0], null);
      refillRow(); dealCrew();
      const cols = shuffle(D.CK.slice());
      g.tideCols = [];
      for (let k = 0; k < 8; k++) g.tideCols.push(cols[k % 4]);
      log({ t: 'setup', mode: g.opts.mode });
    }
    const rowSize = () => (g.players.length <= 2 ? 4 : 5);
    function refillRow() { while (g.row.length < rowSize()) { const s = drawSkill(); if (!s) break; g.row.push({ u: uid++, id: s }); } }
    function dealCrew() {
      for (const x of g.crewRow) deck.crew.unshift(x.id);
      g.crewRow = [];
      const n = g.players.length + 3;
      for (let k = 0; k < n && deck.crew.length; k++) g.crewRow.push({ u: uid++, id: deck.crew.pop() });
    }
    function openChart(slot, by) {
      const ch = D.CHARTS[slot.chart];
      slot.open = true;
      const hs = D.slotHexes(slot);
      ch.h.forEach((spec, i) => {
        const at = i === 0 ? 0 : 1 + ((i - 1 + slot.turn) % 6);
        const m = spec.split(/\s+/);
        const h = { k: hs[at], slot: slot.id, t: m[0], site: null, col: null, foes: [], seen: true, owner: null, robbed: false, done: false };
        const s = m[1] || '';
        if (s[0] === '*') h.foes = [drawFoe(s.slice(1))];
        else if (s) {
          const [site, col] = s.split(':');
          h.site = site; h.col = col || null;
          if (site === 'fort' || site === 'lamp') { h.foes = [drawFoe('garrison')]; h.seen = false; }
          if (site === 'wreck') { h.foes = [drawFoe('thing')]; h.seen = false; }
          if (site === 'bell') { for (let k = 0; k < D.guardsFor(g.opts.mode, g.players.length); k++) h.foes.push(drawFoe('bellguard')); h.seen = false; h.bell = g.bells.length; g.bells.push({ k: h.k, name: D.BELL_NAMES[g.bells.length], rung: null, by: [] }); }
        }
        g.hexes[h.k] = h;
      });
      g.revealN++;
      if (by) look(by);
    }
    /* A captain within one hex sees who is behind a wall (not down a wreck). */
    function look(p) {
      for (const k of [p.pos].concat(D.neighbours(p.pos))) {
        const h = g.hexes[k];
        if (h && !h.seen && h.foes.length && h.site !== 'wreck') { h.seen = true; g.revealN++; log({ t: 'spot', who: p.id, k, foe: h.foes[h.foes.length - 1], site: h.site }); }
      }
    }

    /* ================================================================
       Small moves everyone shares
       ================================================================ */
    const brineAll = p => ['deck', 'hand', 'discard', 'played'].reduce((a, z) => a + p[z].filter(c => c.id === 'brine').length, 0);
    const hasTrait = (p, id) => p.traits.some(x => x.id === id);
    const grit = p => p.gritN + (hasTrait(p, 'scars') ? 1 : 0);
    const berths = p => p.berthN + (hasTrait(p, 'respect') ? 1 : 0);
    function draw(p, n) {
      let k = 0;
      while (k < n && p.deck.length) { p.hand.push(p.deck.pop()); k++; g.drawN++; }
      return k;
    }
    function gainGlass(p, c, n) {
      let k = 0;
      while (k < n && p.glass[c] < D.GLASS_MAX) { p.glass[c]++; k++; }
      return k;
    }
    function healN(p, n) {
      let k = 0;
      for (const z of ['hand', 'discard']) while (k < n) { const i = p[z].findIndex(c => c.id === 'brine'); if (i < 0) break; p[z].splice(i, 1); k++; }
      return k;
    }
    function addRenown(p, n) { p.renown += n; }
    function addStanding(p, n) { p.standing = Math.max(D.STAND.min, Math.min(D.STAND.max, p.standing + n)); }
    function soak(p, n, where) { for (let k = 0; k < n; k++) { const c = { u: uid++, id: 'brine' }; if (where === 'discard') p.discard.push(c); else p.deck.push(c); } }
    function ready(p, n) { let k = 0; for (const x of p.crew.slice().sort((a, b) => D.CREW[b.id].cost - D.CREW[a.id].cost)) if (k < n && !x.ready && !x.hurt) { x.ready = true; k++; } return k; }
    /* The parts of a card that work outside a fight (or after one). */
    function applyEffect(p, e, it, inFight) {
      const T = p.turn, got = {};
      if (e.cheap && !inFight) { T.cheap = Math.max(T.cheap, e.cheap); got.cheap = 1; }
      if (e.move && !inFight) { T.move += e.move; got.move = e.move; }
      if (e.talk) { T.talk += e.talk; got.talk = e.talk; }
      if (e.heal) { const k = healN(p, e.heal); if (k) got.heal = k; }
      if (e.glass) { const k = gainGlass(p, (it && it.c) || g.tide, e.glass); if (k) { got.glass = k; got.col = (it && it.c) || g.tide; } }
      if (e.standing) { addStanding(p, e.standing); got.standing = e.standing; }
      if (e.renown) { addRenown(p, e.renown); got.renown = e.renown; }
      if (e.ready) { const k = ready(p, e.ready); if (k) got.ready = k; }
      if (e.draw) { const k = draw(p, e.draw); if (k) got.draw = k; }
      return got;
    }
    /* Take an item out of its place once it has been used. */
    function spend(p, u, mode) {
      if (u[0] === 'h') {
        const i = p.hand.findIndex(c => 'h' + c.u === u), c = p.hand.splice(i, 1)[0];
        if (mode === 'b') p.relics = p.relics.filter((x, k) => k !== p.relics.indexOf(c.id)); else p.played.push(c);
      } else if (u[0] === 'c') p.crew.find(x => 'c' + x.u === u).ready = false;
      else p.traits.find(x => 't' + x.id === u).used = true;
    }

    /* ================================================================
       The turn menu: one pure function. The phone draws it, the house
       scores it, and the answer is checked against it.
       ================================================================ */
    const talkAt = (p, h) => D.standingTalk(p.standing) + (hasTrait(p, 'knownface') && (h.site === 'camp' || h.site === 'chapel') ? 2 : 0);
    const friendly = h => h && (h.site === 'camp' || h.site === 'chapel' || (h.site === 'fort' && !h.foes.length) || (h.site === 'bell' && !h.foes.length));
    function menu(p) {
      const T = p.turn, out = [], h = g.hexes[p.pos];
      const add = (id, o) => out.push(Object.assign({ id, ok: true }, o));
      const me = seatCore(p);
      const always = D.alwaysOf(p.traits);
      for (const it of D.itemsOf(me)) for (const m of D.modesOf(it)) {
        const small = m === 'w' || m === 'b';
        const sg = !small && D.surges(it.c, { tide: g.tide, used: T.used, always });
        const e = D.effect(it, m, sg);
        const useful = x => Object.keys(x).some(k => !D.RES[k].fight);
        if (useful(e)) add('p:' + it.u + ':' + m + ':0', { k: 'play', u: it.u, m, e, surge: sg });
        if (!small && !sg && it.c && p.glass[it.c] > 0) { const e2 = D.effect(it, m, true); if (useful(e2)) add('p:' + it.u + ':' + m + ':1', { k: 'play', u: it.u, m, e: e2, surge: true, g: 1 }); }
      }
      if (!T.landed) {
        const best = D.paths(hexView(), p.pos, D.walkOpts({ flood: g.flood }, me));
        for (const k of Object.keys(best)) if (k !== p.pos && best[k].cost <= T.move) add('go:' + k, { k: 'go', to: k, cost: best[k].cost, fight: D.blocks(hexOut(g.hexes[k])) });
        const ec = D.exploreCost(me);
        for (const s of D.openable(g.slots, p.pos)) add('ex:' + s.id, { k: 'explore', slot: s.id, cost: ec, ok: T.move >= ec, why: 'Opening a chart costs ' + ec + ' Move. You have ' + T.move + '.' });
      }
      if (h.foes.length && h.site === 'wreck') add('down', { k: 'fight', ok: !T.landed, why: 'You have already made your landfall this turn.' });
      if (h.foes.length && h.site === 'bell' && T.beat) add('on', { k: 'fight', ok: true });
      if (friendly(h)) {
        const bonus = T.bonusAt === h.k ? 0 : talkAt(p, h);
        const talk = T.talk + bonus;
        const healC = D.COST.heal[h.site];
        if (brineAll(p) > 0) {
          const can = p.hand.concat(p.discard).some(c => c.id === 'brine');
          add('dry', { k: 'trade', cost: healC, ok: talk >= healC && can, why: can ? 'Costs ' + healC + ' Talk; you have ' + talk + '.' : 'Your Brine is still in your deck.' });
        }
        if (h.site === 'chapel' || h.site === 'bell') for (const s of g.row) add('learn:' + s.u, { k: 'trade', card: s.id, cost: D.COST.skill, ok: talk >= D.COST.skill, why: 'Costs ' + D.COST.skill + ' Talk; you have ' + talk + '.' });
        for (const x of g.crewRow) {
          const c = D.CREW[x.id];
          if (c.at.indexOf(h.site) < 0) continue;
          const cost = Math.max(1, c.cost - (hasTrait(p, 'respect') ? 1 : 0) - (h.site === 'fort' && h.owner === p.id ? 1 : 0));
          const full = p.crew.length >= berths(p);
          add('hire:' + x.u, { k: 'trade', crew: x.id, cost, ok: talk >= cost, full, why: 'Costs ' + cost + ' Talk; you have ' + talk + '.' });
        }
        if (h.site === 'camp' && !h.robbed) add('rob', { k: 'rob', ok: true });
      }
      add('rest', { k: 'rest', ok: T.fresh, why: 'Resting takes the whole turn: only before you have done anything else.' });
      add('end', { k: 'end' });
      return out;
    }

    /* ================================================================
       Asking and showing
       ================================================================ */
    function* ask(p, t, what, why, data) {
      const pr = Object.assign({}, data, { t, what, why, seat: p.id, n: ++promptN });
      g.prompts = [pr];
      const a = yield pr;
      g.prompts = [];
      return a;
    }
    function* show(k, data) {
      if (!g.opts.show) return;
      g.hold = Object.assign({}, data, { k, n: ++g.holdN });
      yield null;
      g.hold = null;
    }
    /* A question accepts only its own answers, and gets back the clean one. */
    function check(pr, a) {
      if (!a || a.n !== pr.n) return { why: 'That question has gone.' };
      const p = seatOf(pr.seat);
      if (pr.t === 'turn') {
        const m = menu(p).find(x => x.id === a.id);
        if (!m) return { why: 'You cannot do that now.' };
        if (!m.ok) return { why: m.why };
        return { a: m };
      }
      if (pr.t === 'pick') return pr.ids.indexOf(a.id) >= 0 ? { a: a.id } : { why: 'Choose one of those.' };
      if (pr.t === 'fight') {
        if (a.back) return { a: { back: true } };
        const plan = { use: (Array.isArray(a.use) ? a.use : []).map(s => ({ u: String(s.u), m: s.m === 'w' || s.m === 'b' ? s.m : +s.m || 0, g: s.g ? 1 : 0 })), shield: a.shield == null ? null : a.shield };
        const r = D.fightCalc(fightCtx(p), plan);
        return r.ok ? { a: { plan, r } } : { why: r.why };
      }
      return { why: 'That is not an answer.' };
    }
    function fightCtx(p) {
      const me = seatCore(p), f = g.fight;
      return { foe: f.foe, swell: f.swell, flood: g.flood, tide: g.tide, grit: grit(p), used: p.turn.used, always: D.alwaysOf(p.traits), glass: p.glass,
        items: D.itemsOf(me), crew: me.crew, wreck: f.site === 'wreck', lungs: hasTrait(p, 'lungs') };
    }

    /* ================================================================
       The game
       ================================================================ */
    function* main() {
      setup();
      for (g.round = 1; g.round <= g.opts.tides; g.round++) {
        yield* startTide();
        for (g.lap = 1; g.lap <= D.LAPS; g.lap++) {
          for (const id of g.order.slice()) yield* turn(seatOf(id));
          if (g.lastLap) break;
        }
        yield* endTide();
        if (g.lastLap) break;
      }
      g.round = Math.min(g.round, g.opts.tides);
      finish();
    }

    function* startTide() {
      g.flood = g.round % 2 === 0;
      g.tide = g.tideCols[g.round - 1];
      g.phase = 'watch'; g.lap = 0; g.watches = {}; g.active = null;
      if (g.round > 1) {
        const gone = g.row.shift();
        if (gone) deck.skill.unshift(gone.id);
        refillRow(); dealCrew();
      }
      for (const p of g.players) {
        p.watch = null;
        p.traits = p.traits.filter(x => x.id !== 'favour');
        for (const x of p.traits) x.used = false;
        for (const x of p.crew) { if (x.hurt) { x.hurt = false; x.ready = false; } else x.ready = true; }
        p.deck = shuffle(p.deck.concat(p.hand, p.discard, p.played)); p.hand = []; p.discard = []; p.played = [];
        draw(p, p.handSize + p.forts);
      }
      log({ t: 'tide', n: g.round, flood: g.flood, col: g.tide, last: g.round === g.opts.tides });
      yield* show('tide', { round: g.round });
      /* Fewest Renown picks first; the watches left over are for nobody. */
      const pick = g.players.slice().sort((a, b) => a.renown - b.renown || g.players.indexOf(b) - g.players.indexOf(a));
      for (const p of pick) {
        const ids = Object.keys(D.WATCHES).filter(w => !g.watches[w]);
        const w = yield* ask(p, 'pick', 'watch', 'Choose your watch for this tide', { ids });
        g.watches[w] = p.id; p.watch = w;
        const W = D.WATCHES[w], got = {};
        if (W.draw) got.draw = draw(p, W.draw);
        if (W.glass) { got.glass = gainGlass(p, g.tide, W.glass); got.col = g.tide; }
        if (W.heal) got.heal = healN(p, W.heal);
        if (W.favour) p.traits.push({ id: 'favour', used: false });
        log({ t: 'watch', who: p.id, w, got });
      }
      g.order = g.players.slice().sort((a, b) => D.WATCHES[a.watch].n - D.WATCHES[b.watch].n).map(p => p.id);
      g.phase = 'walk';
    }

    function* turn(p) {
      g.active = p.id; g.turnN++;
      const lead = g.lap === 1 ? (D.WATCHES[p.watch].move || 0) : 0;
      p.turn = { move: lead, talk: 0, cheap: 0, used: {}, landed: false, beat: false, fresh: true, bonusAt: null, from: p.pos };
      for (const x of p.traits) if (D.TRAITS[x.id].when === 'turn') x.used = false;
      p.back = p.pos;
      log({ t: 'turn', who: p.id, lap: g.lap });
      const T = p.turn;
      for (;;) {
        const a = yield* ask(p, 'turn', 'turn', T.fresh ? 'Your turn' : 'What next?');
        if (a.k !== 'end') T.fresh = false;
        if (a.k === 'play') {
          const it = D.itemsOf(seatCore(p)).find(x => x.u === a.u);
          if (a.g) p.glass[it.c]--;
          spend(p, a.u, a.m);
          if (it.c && a.m !== 'w' && a.m !== 'b') T.used[it.c] = true; else if (it.c && a.m === 'w') T.used[it.c] = true;
          const got = applyEffect(p, a.e, it, false);
          log({ t: 'play', who: p.id, kind: it.kind, id: it.id, m: a.m, surge: a.surge, g: a.g ? it.c : null, got });
        } else if (a.k === 'go') {
          T.move -= a.cost;
          const from = p.pos, h = g.hexes[a.to];
          if (D.blocks(hexOut(h))) {
            const trail = route(p, a.to);
            p.back = trail.length > 1 ? trail[trail.length - 2] : from;
            p.pos = p.back;
            log({ t: 'go', who: p.id, from, to: p.back, path: trail.slice(0, -1), cost: a.cost, onto: a.to });
            look(p);
            T.landed = true;
            yield* fight(p, h);
          } else {
            const trail = route(p, a.to);
            p.pos = a.to; p.back = a.to;
            log({ t: 'go', who: p.id, from, to: a.to, path: trail, cost: a.cost, site: h.site });
            look(p);
          }
        } else if (a.k === 'explore') {
          T.move -= a.cost;
          const s = g.slots.find(x => x.id === a.slot);
          openChart(s, null);
          const pay = s.zone === 'deep' ? 2 : 1;
          addRenown(p, pay); p.charts++;
          log({ t: 'explore', who: p.id, slot: s.id, zone: s.zone, ren: pay, sites: D.slotHexes(s).map(k => g.hexes[k].site).filter(Boolean), foes: D.slotHexes(s).map(k => g.hexes[k]).filter(h => h.seen && h.foes.length).map(h => h.foes[0]), bell: g.bells.filter(b => g.hexes[b.k].slot === s.id).map(b => b.name)[0] || null });
          look(p);
          yield* show('chart', { slot: s.id, by: p.id });
        } else if (a.k === 'fight') {
          T.landed = true;
          yield* fight(p, g.hexes[p.pos]);
        } else if (a.k === 'trade') trade(p, a);
        else if (a.k === 'rob') {
          const h = g.hexes[p.pos];
          T.landed = true; h.robbed = true;
          const c = g.tide, k = gainGlass(p, c, 2), d = draw(p, 1);
          addStanding(p, -2);
          log({ t: 'rob', who: p.id, k: h.k, glass: k, col: c, draw: d });
        } else if (a.k === 'rest') {
          const k = healN(p, D.REST.heal);
          p.rested = true;
          p.deck = shuffle(p.deck.concat(p.discard)); p.discard = [];
          log({ t: 'rest', who: p.id, heal: k });
          break;
        } else if (a.k === 'end') break;
      }
      yield* endTurn(p);
    }
    function route(p, to) {
      const best = D.paths(hexView(), p.pos, D.walkOpts({ flood: g.flood }, seatCore(p)));
      const out = [];
      for (let k = to; k && k !== p.pos; k = best[k].via) out.unshift(k);
      return out;
    }

    function trade(p, a) {
      const T = p.turn, h = g.hexes[p.pos];
      if (T.bonusAt !== h.k) { T.talk += talkAt(p, h); T.bonusAt = h.k; }
      T.landed = true;
      T.talk -= a.cost;
      if (a.id === 'dry') { const k = healN(p, 1); log({ t: 'dry', who: p.id, site: h.site, heal: k, cost: a.cost }); return; }
      if (a.card) {
        const i = g.row.findIndex(s => 'learn:' + s.u === a.id);
        const s = g.row.splice(i, 1)[0];
        learn(p, s.id, 'chapel', a.cost);
        refillRow();
        return;
      }
      const i = g.crewRow.findIndex(x => 'hire:' + x.u === a.id);
      const x = g.crewRow.splice(i, 1)[0];
      let gone = null;
      if (p.crew.length >= berths(p)) { p.crew.sort((m, n) => (m.hurt ? -1 : 0) - (n.hurt ? -1 : 0) || D.CREW[m.id].cost - D.CREW[n.id].cost); gone = p.crew.shift().id; }
      p.crew.push({ u: x.u, id: x.id, ready: true, hurt: false });
      log({ t: 'hire', who: p.id, crew: x.id, site: h.site, cost: a.cost, gone });
    }
    function learn(p, id, how, cost) {
      p.learnt.push(id);
      p.deck.push({ u: uid++, id });
      log({ t: 'learn', who: p.id, card: id, how, cost: cost || 0 });
    }
    function findRelic(p, how) {
      const id = drawRelic();
      if (!id) { gainGlass(p, g.tide, 2); log({ t: 'norelic', who: p.id }); return; }
      p.relics.push(id); p.deck.push({ u: uid++, id });
      log({ t: 'relic', who: p.id, card: id, how });
    }

    /* ================================================================
       A fight: one foe, the swell turned first, one plan.
       Reach lands first; then its blow against your Guard; then Strike.
       ================================================================ */
    function* fight(p, h) {
      const T = p.turn;
      const foe = h.foes[h.foes.length - 1];
      const F = D.FOES[foe];
      h.seen = true; g.revealN++; g.fightN++;
      const swell = drawSwell();
      g.fight = { by: p.id, k: h.k, site: h.site, foe, swell, left: h.foes.length, stage: 'meet', plan: null, r: null };
      log({ t: 'meet', who: p.id, foe, k: h.k, site: h.site, swell });
      yield* show('meet', {});
      g.fight.stage = 'plan';
      const a = yield* ask(p, 'fight', 'fight', F.name + (h.site ? ' at the ' + D.SITES[h.site].name : ''), {});
      if (a.back) {
        const n = F.tr.indexOf('grab') >= 0 ? 2 : 1;
        soak(p, n);
        /* falling back ends the fighting for this turn, or a captain could turn
           swell after swell at a bell until a kind one came */
        T.beat = false;
        g.fight = null;
        log({ t: 'fallback', who: p.id, foe, brine: n });
        return;
      }
      const r = a.r;
      for (const c of Object.keys(r.spent)) p.glass[c] -= r.spent[c];
      const its = D.itemsOf(seatCore(p));
      for (const s of r.steps) { const it = its.find(x => x.u === s.u); spend(p, s.u, s.m); if (it.c) T.used[it.c] = true; }
      if (r.shield != null) { const x = p.crew.find(c => String(c.u) === String(r.shield)); x.hurt = true; x.ready = false; }
      g.fight.stage = 'clash'; g.fight.r = r;
      g.revealN++;
      yield* show('clash', {});
      if (r.brine) soak(p, r.brine);
      if (r.venom) soak(p, 1, 'discard');
      let stolen = null;
      if (r.steal) { stolen = D.CK.slice().sort((m, n) => p.glass[n] - p.glass[m])[0]; if (p.glass[stolen] > 0) p.glass[stolen]--; else stolen = null; }
      /* the rest of what those cards do */
      for (const s of r.steps) { const it = its.find(x => x.u === s.u); applyEffect(p, s.e, it, true); }
      log({ t: 'clash', who: p.id, foe, k: h.k, site: h.site, win: r.win, first: r.first, hull: r.hull, blow: r.blow, reach: r.reach, strike: r.strike, guard: r.guard, brine: r.brine, venom: r.venom, stolen,
        shield: r.shield != null ? p.crew.find(c => String(c.u) === String(r.shield)).id : null, ren: r.ren, use: r.steps.map(s => s.id), broke: r.steps.filter(s => s.m === 'b').map(s => s.id) });
      if (r.win) yield* won(p, h, F, r); else T.beat = false;
      g.fight = null;
    }
    function* won(p, h, F, r) {
      h.foes.pop();
      p.beaten++;
      p.pos = h.k; p.back = h.k;
      addRenown(p, r.ren);
      if (r.glassWon) gainGlass(p, g.tide, r.glassWon);
      if (!h.site) { if (hasTrait(p, 'warstory')) addRenown(p, 1); addStanding(p, 1); }
      if (h.site === 'fort') { h.owner = p.id; p.forts++; log({ t: 'fort', who: p.id, k: h.k }); }
      if (h.site === 'lamp') { h.owner = p.id; h.done = true; p.lamps++; log({ t: 'lamp', who: p.id, k: h.k }); yield* chooseSkill(p, 'lamp'); }
      if (h.site === 'wreck') {
        h.done = true;
        if (hasTrait(p, 'trinkets')) gainGlass(p, g.tide, 2);
        if (roll(2) === 0) findRelic(p, 'wreck'); else yield* chooseSkill(p, 'wreck');
      }
      if (h.site === 'bell') {
        p.guards++; p.turn.beat = true;
        const b = g.bells[h.bell];
        b.by.push(p.id);
        h.seen = h.foes.length > 0 ? false : true;
        if (!h.foes.length) {
          b.rung = p.id; h.done = true;
          addRenown(p, 5);
          /* Everyone who beat a guard here is heard in it. */
          const helped = g.players.filter(x => x.id !== p.id && b.by.indexOf(x.id) >= 0);
          for (const x of helped) addRenown(x, 2);
          log({ t: 'bell', who: p.id, k: h.k, name: b.name, helped: helped.map(x => x.id) });
          yield* show('bell', { by: p.id, name: b.name });
          if (g.bells.length === D.bellsFor(g.players.length) && g.bells.every(x => x.rung)) { g.lastLap = true; log({ t: 'allbells' }); }
        } else look(p);
      }
    }
    function* chooseSkill(p, how) {
      if (!g.row.length) return;
      const id = yield* ask(p, 'pick', 'skill', 'Learn a skill from the row', { ids: g.row.map(s => String(s.u)), cards: g.row.map(s => s.id) });
      const s = g.row.splice(g.row.findIndex(x => String(x.u) === id), 1)[0];
      learn(p, s.id, how);
      refillRow();
    }

    function* endTurn(p) {
      const h = g.hexes[p.pos];
      if (h.site === 'bed') { const k = gainGlass(p, h.col, g.flood ? 2 : 1); if (k) log({ t: 'bed', who: p.id, glass: k, col: h.col }); }
      if (h.site === 'spring') { const k = healN(p, 1); if (k) log({ t: 'spring', who: p.id, heal: k }); }
      const near = D.neighbours(p.pos).map(k => g.hexes[k]).find(x => x && !x.site && x.foes.length);
      if (near) { soak(p, 1, 'discard'); log({ t: 'harried', who: p.id, foe: near.foes[0] }); }
      /* grow */
      const want = D.levelOf(p.renown);
      while (p.lvl < want) {
        p.lvl++;
        const how = D.GROWTH[p.lvl];
        p.berthN += how === 'learn' ? 0 : 1;
        if (how === 'grit') p.gritN++;
        if (how === 'hand') p.handSize++;
        log({ t: 'level', who: p.id, lvl: p.lvl, how });
        if (how === 'learn') {
          const two = p.traitBag.splice(-2);
          if (two.length) {
            const id = two.length === 1 ? two[0] : yield* ask(p, 'pick', 'trait', 'You have grown: choose a trait', { ids: two, secret: true });
            p.traits.push({ id, used: false });
            p.traitBag = two.filter(x => x !== id).concat(p.traitBag);
            log({ t: 'trait', who: p.id, id });
          }
          yield* chooseSkill(p, 'level');
        }
      }
      /* Brine in the hand drips into the discard; everything else is kept. */
      p.discard = p.discard.concat(p.played, p.hand.filter(c => c.id === 'brine'));
      p.played = []; p.hand = p.hand.filter(c => c.id !== 'brine');
      draw(p, p.handSize + (p.rested ? D.REST.extra : 0) - p.hand.length);
      p.rested = false;
      p.turn = null;
      g.active = null;
    }

    function* endTide() {
      g.phase = 'ebb'; g.active = null;
      const last = g.lastLap || g.round >= g.opts.tides;
      log({ t: 'tideend', n: g.round, last });
      if (!last) yield* show('tideend', { round: g.round });
    }

    function finish() {
      g.phase = 'over'; g.active = null;
      for (const p of g.players) p.brineN = brineAll(p);
      const all = g.bells.length === D.bellsFor(g.players.length) && g.bells.every(b => b.rung);
      const rows = g.players.map(p => { const s = D.scoreOf(p); return { id: p.id, name: p.name, hex: p.hex, captain: p.captain, bot: p.bot, level: p.level, parts: s.parts, total: s.total, guards: p.guards, lvl: p.lvl, watchN: D.WATCHES[p.watch].n, brine: p.brineN }; });
      const ord = rows.slice().sort((a, b) => b.total - a.total || b.guards - a.guards || b.parts.renown - a.parts.renown || a.watchN - b.watchN);
      ord.forEach((r, k) => { r.place = k + 1; r.won = g.opts.mode === 'together' ? all : k === 0; });
      const tie = g.opts.mode === 'rivals' && ord.length > 1 && ord[0].total === ord[1].total;
      const rung = g.bells.filter(b => b.rung).length;
      g.result = { mode: g.opts.mode, rows, all, rung, bells: D.bellsFor(g.players.length), won: g.opts.mode === 'together' ? all : true, name: ord[0].name, id: ord[0].id, tiebreak: tie, tide: g.round, total: rows.reduce((a, r) => a + r.total, 0) };
      log({ t: 'over', rung, all });
    }

    /* ================================================================
       Views
       ================================================================ */
    const hexOut = h => ({ k: h.k, slot: h.slot, t: h.t, site: h.site, col: h.col, foeN: h.foes.length, foe: h.seen && h.foes.length ? h.foes[h.foes.length - 1] : null,
      fam: !h.foes.length ? null : D.FOES[h.foes[0]].fam, owner: h.owner, robbed: h.robbed, done: h.done, bell: h.bell == null ? null : h.bell });
    const hexView = () => { const o = {}; for (const k of Object.keys(g.hexes)) o[k] = hexOut(g.hexes[k]); return o; };
    const seatCore = p => ({ hand: p.hand.map(c => ({ u: c.u, id: c.id })), crew: p.crew.map(x => Object.assign({}, x)), traits: p.traits.map(x => Object.assign({}, x)), turn: p.turn });
    function publicPlayer(p) {
      return { id: p.id, name: p.name, hex: p.hex, captain: p.captain, bot: p.bot, level: p.bot ? p.level : null, renown: p.renown, lvl: p.lvl, next: D.LEVELS[p.lvl] == null ? null : D.LEVELS[p.lvl],
        handN: p.hand.length, deckN: p.deck.length, discardN: p.discard.length, handSize: p.handSize, grit: grit(p), berths: berths(p), standing: p.standing, pos: p.pos,
        brineN: brineAll(p), crew: p.crew.map(x => Object.assign({}, x)), traits: p.traits.map(x => Object.assign({}, x)), glass: Object.assign({}, p.glass),
        learnt: p.learnt.slice(), relics: p.relics.slice(), forts: p.forts, lamps: p.lamps, charts: p.charts, guards: p.guards, beaten: p.beaten, watch: p.watch,
        turn: p.turn ? { move: p.turn.move, talk: p.turn.talk, cheap: p.turn.cheap, landed: p.turn.landed, beat: p.turn.beat, fresh: p.turn.fresh, bonusAt: p.turn.bonusAt, used: Object.assign({}, p.turn.used) } : null };
    }
    g.publicView = function () {
      const f = g.fight;
      return {
        mode: g.opts.mode, tides: g.opts.tides, round: g.round, lap: g.lap, laps: D.LAPS, flood: g.flood, tide: g.tide, next: g.round < g.opts.tides ? g.tideCols[g.round] : null, phase: g.phase, n: g.players.length,
        players: g.players.map(publicPlayer), order: g.order.slice(), active: g.active, turnN: g.turnN,
        slots: g.slots.map(s => ({ id: s.id, i: s.i, j: s.j, row: s.row, c: s.c, zone: s.zone, open: s.open })), hexes: hexView(),
        bells: g.bells.map(b => Object.assign({}, b, { by: b.by.slice(), left: g.hexes[b.k].foes.length })), bellN: D.bellsFor(g.players.length),
        row: g.row.map(s => Object.assign({}, s)), crewRow: g.crewRow.map(s => Object.assign({}, s)), watches: Object.assign({}, g.watches),
        prompts: g.prompts.map(pr => ({ n: pr.n, seat: pr.seat, t: pr.t, what: pr.what, why: pr.why, secret: !!pr.secret })),
        fight: f ? { by: f.by, k: f.k, site: f.site, foe: f.foe, swell: f.swell, left: f.left, stage: f.stage, r: f.r ? { hull: f.r.hull, blow: f.r.blow, reach: f.r.reach, guard: f.r.guard, strike: f.r.strike, first: f.r.first, win: f.r.win, dmg: f.r.dmg, brine: f.r.brine, shield: f.r.shield, steps: f.r.steps.map(s => ({ id: s.id, kind: s.kind, m: s.m, surge: s.surge, e: s.e })) } : null } : null,
        hold: g.hold ? Object.assign({}, g.hold) : null, log: g.log.slice(-70).map(e => Object.assign({}, e)), logN: g.log.length, lastLap: g.lastLap, result: g.result
      };
    };
    g.seatView = function (id) {
      const p = seatOf(id);
      if (!p) return null;
      const pr = g.prompts.find(x => x.seat === id) || null;
      const o = publicPlayer(p);
      o.hand = p.hand.map(c => ({ u: c.u, id: c.id }));
      o.discard = p.discard.map(c => c.id);
      /* what is left to draw, as a list in no order: you know your own deck */
      o.deckList = p.deck.map(c => c.id).sort();
      o.prompt = pr ? Object.assign({}, pr, pr.t === 'turn' ? { menu: menu(p) } : {}, pr.t === 'fight' ? { ctx: fightCtx(p) } : {}) : null;
      return o;
    };

    /* ================================================================
       Driving the generator
       ================================================================ */
    const it = main();
    function step(v) { const r = it.next(v); if (r.done) g.prompts = []; }
    g.act = function (seat, a) {
      if (g.hold) return { ok: false, why: 'One moment: something is being shown.' };
      const pr = g.prompts.find(x => x.seat === seat);
      if (!pr) return { ok: false, why: 'It is not your turn.' };
      const c = check(pr, a);
      if (c.a === undefined) return { ok: false, why: c.why };
      step(c.a);
      return { ok: true };
    };
    g.release = function (n) { if (!g.hold || (n != null && g.hold.n !== n)) return false; step(); return true; };
    g.note = e => log(e);
    g.seat = seatOf;
    g.idx = id => g.players.findIndex(p => p.id === id);
    g.X = { menu, score: p => { p.brineN = brineAll(p); return D.scoreOf(p); }, brineAll };
    /* for the census in the tests, and the guard's sabotage: never for the house */
    g.innards = { deck, foeBags };
    step();
    return g;
  }

  const Engine = { VERSION, create, LEVELS, MODES };
  if (typeof module !== 'undefined' && module.exports) module.exports = Engine;
  else root.LeEngine = Engine;
})(typeof window !== 'undefined' ? window : this);
