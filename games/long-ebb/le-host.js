'use strict';
/* The Long Ebb — the host. Everything the display does that is not paint.
 *
 * LESSONS-CHECKLIST F1 ("a mode, not a fork"): this file runs inside the telly
 * page on the hub (longebb.html) and inside the phone page when one person
 * plays alone (solo.html). The shape is the hub's own (Glory to Rome, Kemet):
 *
 *   the lobby          captains, house captains and level, mode, tides, pace
 *   the game           E.create and every answer through play()
 *   the house          thinks at a fraction of the pace, never before the room
 *                      has had time to read its last move
 *   the holds          a tide's cards (Continue on every phone); a foe met, a
 *                      clash, a chart, a bell (timed, or Skip)
 *   the coach          the house brain on your own view, when you ask for it
 *   undo               by replay, back through your own moves this turn
 *   save and resume    the list of answers (solo)
 *   the finale         the display plays it and reports each stage back
 *
 * It talks through `env`: toAll / toSeat / flash / humans / remote, a timer,
 * and optional hooks (onChange, bank, save, menu, onFinale, skipFinale).
 */
(function (root) {
  const req = n => (typeof module !== 'undefined' && module.exports) ? require('./' + n) : null;
  const D = req('le-data.js') || root.LeData;
  const E = req('le-engine.js') || root.LeEngine;
  const B = req('le-bots.js') || root.LeBots;
  const W = req('le-words.js') || root.LeWords;
  const VERSION = 1;
  /* A save is {createOpts, moves}: an engine change replays it somewhere else,
     so bump this with any rule change and old saves are set aside, not lost. */
  const SAVE_V = 1;

  function defaultT() {
    return {
      paceMs: { slow: 2000, relaxed: 1200, brisk: 600 },
      thinkMin: 0.45, thinkMax: 1.05,
      /* A house turn may not start until its last move could be read. */
      houseShowMs: { slow: 3200, relaxed: 2400, brisk: 1400 },
      /* and each step inside a house turn waits this long */
      houseActMs: { slow: 1400, relaxed: 900, brisk: 480 },
      showMs: {
        meet: { slow: 3600, relaxed: 2600, brisk: 1500 },
        clash: { slow: 6800, relaxed: 5200, brisk: 3400 },
        chart: { slow: 2400, relaxed: 1700, brisk: 900 },
        bell: { slow: 6000, relaxed: 4600, brisk: 3000 }
      },
      hurryMs: 90000, holdGraceMs: 20000, lookMs: 6000, undoMs: 5000, saveMs: 400,
      finaleScale: { slow: 1.3, relaxed: 1, brisk: 0.7 }, finaleMul: 1
    };
  }
  const HOUSE = ['Wren', 'Corrick', 'Dunmore', 'Asta'];
  const TABLE_HOLDS = { tide: 1, tideend: 1 };

  function create(env) {
    const T = Object.assign(defaultT(), env.solo ? { undoMs: 2500 } : {}, env.T || {});
    const solo = !!env.solo;
    const now = () => (env.now ? env.now() : Date.now());
    const later = (fn, ms) => (env.timer ? env.timer(fn, ms) : setTimeout(fn, ms));
    const S = {
      screen: 'lobby', g: null,
      opts: { house: 1, level: 'medium', mode: 'rivals', tides: 6, pace: solo ? 'brisk' : 'relaxed', sound: !solo },
      picks: {}, gameOpts: null, createOpts: null, moves: [], undoFloor: 0, lastHumanAt: 0, undone: null,
      thinking: {}, stateKey: '', hurryAt: 0, hurryShown: false,
      table: null, show: null, heldTo: 0, reelAt: 0, coach: {},
      finale: null, finaleN: 0, pay: null, banked: false, hidden: false, houseAt: [], fallbacks: 0
    };
    const H = { S, T, solo, HOUSE, SAVE_V };
    const humans = () => env.humans().slice(0, 4);
    const remote = () => (env.remote ? env.remote() : (env.humans()[0] ? env.humans()[0].id : null));
    const pace = () => (S.gameOpts || S.opts).pace;
    const paceMs = () => T.paceMs[pace()] || T.paceMs.relaxed;
    /* 0 is a real answer (the tests use it), not "unset". */
    const pick = (tab, dflt) => { const v = tab ? tab[pace()] : null; return v != null ? v : dflt; };
    const nameOf = id => { const p = S.g && S.g.seat(id); if (p) return p.name; const h = env.humans().find(x => x.id === id); return h ? h.name : '?'; };

    /* ================================================================
       The lobby
       ================================================================ */
    const minHouse = n => (n >= 2 || S.opts.mode === 'together' ? 0 : 1);
    H.lobbyView = function () {
      const hs = humans(), room = 4 - hs.length;
      const want = Math.max(hs.length ? minHouse(hs.length) : 1, Math.min(room, S.opts.house));
      const taken = {}, seats = hs.map(h => ({ id: h.id, name: h.name }));
      for (const s of seats) { const c = S.picks[s.id]; if (D.CAPTAINS[c] && !taken[c]) { s.captain = c; taken[c] = 1; s.chose = true; } }
      const free = () => { const c = D.CAPS.find(x => !taken[x]); taken[c] = 1; return c; };
      for (const s of seats) if (!s.captain) s.captain = free();
      const names = HOUSE.filter(n => !hs.some(h => h.name === n));
      const house = [];
      for (let k = 0; k < want; k++) house.push({ name: names[k], house: true, level: S.opts.level, captain: free() });
      for (const s of seats.concat(house)) s.hex = D.CAPTAINS[s.captain].hex;
      return { seated: seats, house, opts: Object.assign({}, S.opts), houseN: want, minHouse: hs.length ? minHouse(hs.length) : 0, maxHouse: room,
        watching: env.humans().slice(4).map(s => ({ id: s.id, name: s.name })) };
    };
    H.canStart = () => humans().length >= 1 && !(env.evicted && env.evicted());
    const OPTS = { house: v => (+v >= 0 && +v <= 3 ? +v : null), level: v => (E.LEVELS.indexOf(v) >= 0 ? v : null), mode: v => (E.MODES.indexOf(v) >= 0 ? v : null),
      tides: v => (+v === 4 || +v === 6 ? +v : null), pace: v => (T.paceMs[v] ? v : null), sound: v => v === true || v === 'on' };
    H.setOpt = function (key, value) {
      if (S.screen !== 'lobby' || !Object.prototype.hasOwnProperty.call(OPTS, key)) return false;
      const v = OPTS[key](value);
      if (v == null) return false;
      S.opts[key] = v;
      changed();
      return true;
    };
    H.pickCaptain = function (id, cap) {
      if (S.screen !== 'lobby' || !D.CAPTAINS[cap]) return false;
      const other = humans().find(h => h.id !== id && S.picks[h.id] === cap);
      if (other) { env.flash(id, other.name + ' has already chosen ' + D.CAPTAINS[cap].name + '.', 'bad'); return false; }
      S.picks[id] = cap;
      changed();
      return true;
    };

    /* ================================================================
       Starting and finishing
       ================================================================ */
    H.start = function (seed) {
      if (!H.canStart() || S.screen !== 'lobby') return false;
      const lv = H.lobbyView();
      const players = lv.seated.map(p => ({ id: p.id, name: p.name, captain: p.captain }))
        .concat(lv.house.map((b, k) => ({ id: 'house' + (k + 1), name: b.name, captain: b.captain, bot: true, level: S.opts.level })));
      begin({ players, seed: seed == null ? ((Date.now() ^ (Math.random() * 1e9)) >>> 0) : seed, mode: S.opts.mode, tides: S.opts.tides, show: true }, []);
      return true;
    };
    function begin(createOpts, moves, check) {
      S.createOpts = createOpts;
      S.g = E.create(createOpts);
      Object.assign(S, { moves: [], undoFloor: 0, undone: null, thinking: {}, stateKey: '', finale: null, pay: null, banked: false, table: null, show: null, heldTo: 0, reelAt: 0, coach: {} });
      S.gameOpts = Object.assign({}, S.opts);
      S.screen = 'play';
      if (moves.length) replayInto(S.g, moves);
      if (check && !check(S.g)) throw new Error('the replay came out different');
      H.afterChange();
    }
    H.resetToLobby = function () {
      bankNow();
      Object.assign(S, { g: null, screen: 'lobby', pay: null, gameOpts: null, createOpts: null, moves: [], table: null, show: null, finale: null, coach: {} });
      if (env.save) env.save(null);
      changed();
    };
    /* The season (hub only): £500 a point, and £5,000 to the winner — or to
       everyone, if they rang the bells together. */
    function settle() {
      const g = S.g;
      if (!g || g.phase !== 'over' || S.pay) return;
      S.pay = g.result.rows.map(r => ({ id: r.id, name: r.name, bot: r.bot, place: r.place, winnings: 500 * r.total + (r.won ? 5000 : 0),
        detail: r.total + ' points' + (r.won ? (g.result.mode === 'together' ? ' — every bell rung' : ' — the winner') : '') }));
    }
    function bankNow() {
      if (!S.pay || S.banked || solo) return;
      S.banked = true;
      const real = S.pay.filter(p => !p.bot);
      if (real.length && env.bank) env.bank(real.map(p => ({ name: p.name, winnings: p.winnings, place: p.place, detail: p.detail })));
    }
    H.bank = bankNow;

    /* ================================================================
       Talking to the room
       ================================================================ */
    const revealed = () => !S.finale || S.finale.stage === 'winner' || S.finale.stage === 'table';
    H.revealed = revealed;
    /* What every phone is sent. The telly asks with `telly` set: while it is
       showing a clash only it knows how the clash came out, or the phones tell
       the room before the picture does. */
    H.publicMsg = function (telly) {
      const g = S.g, game = g ? g.publicView() : null;
      if (game && !revealed()) game.result = null;
      if (game && game.fight && game.fight.r && !solo && !telly) game.fight.r = null;
      return { t: 'le', screen: S.screen, remote: remote(), solo, opts: S.gameOpts || S.opts, lobby: S.screen === 'lobby' ? H.lobbyView() : null,
        game, table: tableView(), show: S.show ? Object.assign({}, S.show) : null, hurry: hurryView(), undone: S.undone ? S.undone.text : null,
        finale: S.finale ? { n: S.finale.n, stage: S.finale.stage, label: S.finale.label || '' } : null,
        pay: S.pay && revealed() ? S.pay.map(p => ({ name: p.name, winnings: p.winnings, detail: p.detail, bot: p.bot })) : null,
        paused: solo && S.hidden };
    };
    H.publish = function () {
      env.toAll(H.publicMsg());
      if (S.g) for (const p of S.g.players) if (!p.bot) H.sendSeat(p.id);
    };
    H.sendSeat = function (id) {
      const g = S.g;
      if (!g || g.idx(id) < 0) return;
      const c = S.coach[id], me = g.seatView(id);
      env.toSeat(id, { t: 'le-me', me, undo: undoInfo(id), coach: c && me.prompt && c.n === me.prompt.n ? c : null });
    };
    function changed() { if (env.onChange) env.onChange(); H.publish(); }

    /* ================================================================
       Orders from a phone
       ================================================================ */
    H.input = function (from, msg) {
      if (!msg || typeof msg !== 'object') return;
      const holder = remote();
      if (msg.t === 'menu') { if (from === holder && env.menu) env.menu(); return; }
      if (msg.t === 'vis') {
        S.hidden = !!msg.hidden;
        if (S.hidden) { flushSave(); changed(); } else { S.thinking = {}; if (S.show) armShow(); H.afterChange(); }
        return;
      }
      if (S.screen === 'lobby') {
        if (msg.t === 'captain') { H.pickCaptain(from, String(msg.id)); return; }
        if (from !== holder) return;
        if (msg.t === 'opt') H.setOpt(String(msg.key), msg.value);
        else if (msg.t === 'start') H.start();
        return;
      }
      if (msg.t === 'again') { if (S.screen === 'over' && from === holder) H.resetToLobby(); return; }
      if (msg.t === 'skip') {
        const mine = S.g && S.g.fight && S.g.fight.by === from;
        if (from !== holder && !mine) return;
        if (S.finale && from === holder && env.skipFinale) env.skipFinale();
        else if (S.show) showDone(S.show.n);
        return;
      }
      if (msg.t === 'quit') { if (from === holder) H.resetToLobby(); return; }
      const g = S.g;
      if (!g) return;
      if (msg.t === 'hurry') { if (from === holder) hurry(); return; }
      if (msg.t === 'cont') { tableContinue(from, msg.id); return; }
      if (msg.t === 'nowait') { tableNoWait(from); return; }
      if (msg.t === 'undo') { doUndo(from); return; }
      if (msg.t === 'coach') { coach(from); return; }
      if (msg.t === 'do' && msg.a && typeof msg.a === 'object') {
        if (S.table) { env.flash(from, 'Everyone is reading the tide card first. Tap Continue.', 'bad'); H.sendSeat(from); return; }
        if (g.hold) { env.flash(from, solo ? 'One moment: it is being shown.' : 'Watch the telly first.', 'bad'); H.sendSeat(from); return; }
        const r = play(g, from, clean(msg.a));
        if (!r.ok) { env.flash(from, r.why, 'bad'); H.sendSeat(from); return; }
        H.afterChange();
      }
    };
    /* Nothing off the wire is trusted past here. */
    function clean(a) {
      const out = { t: String(a.t || '').slice(0, 8) };
      if (a.id != null) out.id = String(a.id).slice(0, 40);
      if (a.n != null && isFinite(+a.n)) out.n = Math.max(0, Math.min(1e9, +a.n | 0));
      if (a.back) out.back = true;
      if (a.shield != null) out.shield = String(a.shield).slice(0, 12);
      if (Array.isArray(a.use)) out.use = a.use.slice(0, 24).map(s => ({ u: String(s && s.u).slice(0, 24), m: s && (s.m === 'w' || s.m === 'b') ? s.m : (+(s && s.m) | 0), g: s && s.g ? 1 : 0 }));
      return out;
    }

    /* Everything that follows a change of state, in one place. */
    H.afterChange = function () {
      const g = S.g;
      if (!g) { changed(); return; }
      const key = g.prompts.map(p => p.n + p.seat).join(',') + ':' + g.log.length;
      if (key !== S.stateKey) { S.stateKey = key; S.hurryAt = now() + T.hurryMs; S.hurryShown = false; }
      holdWatch();
      if (g.phase === 'over' && S.screen !== 'over') { S.screen = 'over'; settle(); startFinale(); }
      houseThinks();
      if (env.save && S.createOpts && S.screen !== 'lobby') queueSave();
      changed();
    };
    let saveTimer = null;
    function queueSave() { if (!saveTimer) saveTimer = later(flushSave, T.saveMs); }
    function flushSave() {
      saveTimer = null;
      if (!env.save || !S.createOpts || S.screen === 'lobby') return;
      env.save(S.screen === 'over' && S.finale && S.finale.stage === 'table' ? null : H.saveData());
    }
    H.flushSave = flushSave;

    /* ---------------- the coach: the house brain on your own view ---------------- */
    function coach(id) {
      const g = S.g, me = g && !g.hold && !S.table ? g.seatView(id) : null;
      if (!me || !me.prompt) return;
      const pub = g.publicView();
      const a = B.answer(pub, me, me.prompt, 'hard');
      S.coach[id] = { n: me.prompt.n, a, text: coachText(pub, me, a) };
      H.sendSeat(id);
    }
    function coachText(pub, me, a) {
      const pr = me.prompt;
      if (a.t === 'pick') return pr.what === 'watch' ? 'Take ' + D.WATCHES[a.id].name + '.' : pr.what === 'trait' ? 'Take ' + D.TRAITS[a.id].name + '.' : 'Learn ' + W.CN(pr.cards[pr.ids.indexOf(a.id)]) + '.';
      if (a.t === 'fight') {
        if (a.back) return 'Fall back. This one costs more than it pays today.';
        const items = pr.ctx.items, r = D.fightCalc(pr.ctx, a);
        return 'Use ' + a.use.map(s => items.find(x => x.u === s.u).name).join(', ') + ': ' + (r.win ? 'it falls' : 'you soften the blow') + (r.brine ? ', for ' + r.brine + ' Brine.' : ', and you stay dry.');
      }
      const m = pr.menu.find(x => x.id === a.id);
      const goal = a.plan || '';
      const h = goal.split(' ')[1] && pub.hexes[goal.split(' ')[1]];
      const aim = /^fight/.test(goal) && h ? ', to take on ' + (h.foe ? W.the(h.foe) : 'whoever is there') : /^trade/.test(goal) && h ? ', to trade at ' + W.SN(h.site) : /^open/.test(goal) ? ', to open a chart' : /^down/.test(goal) ? ', to try the wreck' : '';
      if (m.k === 'play') return 'Play ' + W.CN(itemId(me, m.u)) + ' for ' + W.eff(m.e) + aim + '.';
      if (m.k === 'go') return 'Walk on' + aim + '.';
      if (m.k === 'explore') return 'Open the next chart.';
      if (m.k === 'fight') return pub.hexes[me.pos].site === 'bell' ? 'Press on to the next of the guard.' : 'Go down.';
      if (m.k === 'trade') return m.crew ? 'Sign on the ' + W.CN(m.crew).replace(/^The /, '') + '.' : m.card ? 'Learn ' + W.CN(m.card) + '.' : 'Dry out.';
      if (m.k === 'rob') return 'Rob them. It is late, and you will not be back.';
      if (m.k === 'rest') return 'Rest: lose Brine, shuffle, and start the next turn with a bigger hand.';
      return 'End the turn. The cards you hold are worth more next time.';
    }
    const itemId = (me, u) => (u[0] === 'h' ? me.hand.find(c => 'h' + c.u === u).id : u[0] === 'c' ? me.crew.find(c => 'c' + c.u === u).id : u.slice(1));

    /* ---------------- a quiet phone ---------------- */
    function hurryView() {
      const g = S.g;
      if (solo || !g || S.screen !== 'play' || g.phase === 'over' || S.table || g.hold) return null;
      const w = g.prompts.map(pr => g.seat(pr.seat)).filter(p => p && !p.bot);
      if (!w.length || now() < S.hurryAt) return null;
      return { ids: w.map(p => p.id), names: w.map(p => p.name) };
    }
    function hurry() {
      const h = hurryView();
      if (!h) return;
      const g = S.g;
      note({ t: 'hurried', ids: h.ids.slice() });
      for (let k = 0; k < 60; k++) {
        const pr = g.prompts.find(x => h.ids.indexOf(x.seat) >= 0);
        if (!pr || g.hold || g.phase === 'over') break;
        houseAnswer(g, pr.seat, pr.n, true);
      }
      H.afterChange();
    }
    H.tick = function () {
      if (!S.g || S.screen !== 'play') return;
      if (S.table && !S.table.grace && !solo && now() - S.table.at >= T.holdGraceMs) { S.table.grace = true; changed(); }
      const show = !!hurryView();
      if (show !== S.hurryShown) { S.hurryShown = show; changed(); }
    };

    /* ================================================================
       The house: from its own seat's view only.
       ================================================================ */
    function houseThinks() {
      const g = S.g;
      if (!g || g.phase === 'over' || S.table || g.hold || S.hidden) return;
      const pr = g.prompts[0], p = pr && g.seat(pr.seat);
      if (!p || !p.bot) return;
      const key = 'p' + pr.n;
      if (S.thinking[key]) return;
      S.thinking[key] = true;
      const starts = pr.t === 'turn' && p.turn && p.turn.fresh;
      let ms = paceMs() * (pr.t === 'pick' ? 0.5 : 0.6) * (T.thinkMin + Math.random() * (T.thinkMax - T.thinkMin));
      const gap = starts ? pick(T.houseShowMs, 2400) : pick(T.houseActMs, 900);
      ms = Math.max(ms, S.reelAt + gap - now());
      const last = S.moves[S.moves.length - 1];
      if (last && last.human && undoInfo(last.seat)) ms = Math.max(ms, S.lastHumanAt + T.undoMs - now());
      later(() => {
        if (S.g !== g || g.phase === 'over') return;
        if (S.table || g.hold || S.hidden) { S.thinking[key] = false; return; }
        if (!g.prompts.find(x => x.n === pr.n)) return;
        houseAnswer(g, pr.seat, pr.n);
        S.houseAt.push({ at: now(), starts, since: now() - S.reelAt });
        if (S.houseAt.length > 600) S.houseAt.shift();
        S.reelAt = now();
        H.afterChange();
      }, Math.max(0, ms));
    }
    function houseAnswer(g, id, n, forPhone) {
      const me = g.seatView(id);
      if (!me.prompt || me.prompt.n !== n) return null;
      const pub = g.publicView();
      const a = B.answer(pub, me, me.prompt); delete a.plan;
      let r = play(g, id, a, forPhone);
      if (!r.ok) { S.fallbacks++; r = play(g, id, B.fallback(pub, me, me.prompt), forPhone); }
      return r;
    }
    H.houseAnswer = houseAnswer;

    /* ================================================================
       Taking a move back, by replay. Barriers: anyone else has moved, a card
       came off a deck, a chart opened, a foe was met or turned up, the swell
       was turned. All of those move one of the engine's own counters.
       ================================================================ */
    const markOf = g => ({ turnN: g.turnN, hidden: g.drawN + ',' + g.rngN + ',' + g.revealN + ',' + g.fightN, logN: g.log.length });
    H.markOf = markOf;
    function play(g, seat, a, forPhone) {
      const mark = markOf(g), r = g.act(seat, a);
      if (r.ok && g === S.g) { const p = g.seat(seat); record({ seat, a: JSON.parse(JSON.stringify(a)), human: !p.bot && !forPhone, mark }); }
      return r;
    }
    H.play = play;
    function note(e) { S.g.note(e); S.moves.push({ note: e }); S.undoFloor = S.moves.length; }
    function record(m) {
      const prev = S.moves[S.moves.length - 1];
      S.moves.push(m);
      if (!(prev && prev.mark && prev.seat === m.seat && prev.mark.turnN === m.mark.turnN)) S.undoFloor = S.moves.length - 1;
      if (m.human) S.lastHumanAt = now();
    }
    function undoInfo(id) {
      const g = S.g;
      if (!g || S.screen !== 'play' || S.table || g.hold || g.phase === 'over') return null;
      const k = S.moves.length - 1, m = S.moves[k];
      if (!m || !m.mark || m.seat !== id || !m.human || k < S.undoFloor) return null;
      if (markOf(g).hidden !== m.mark.hidden) return null;
      const ls = W.lines(g.log.slice(m.mark.logN), g.publicView(), m.mark.logN).filter(l => l.by === id && l.t !== 'turn');
      return { what: ls.length ? ls[0].text : 'your last choice' };
    }
    H.undoInfo = undoInfo;
    function feed(ng, moves) {
      for (const m of moves) {
        if (m.note) ng.note(m.note);
        else if (m.rel) { if (ng.hold) ng.release(); }
        else {
          const r = ng.act(m.seat, m.a);
          if (!r.ok) throw new Error(r.why);
        }
        S.moves.push(m);
      }
    }
    function replayInto(ng, moves) { feed(ng, moves); S.undoFloor = S.moves.length; }
    function doUndo(from) {
      const info = undoInfo(from);
      if (!info) { env.flash(from, 'That cannot be taken back: something has been turned over, or somebody else has moved.', 'bad'); H.sendSeat(from); return; }
      const keep = S.moves.slice(0, -1), want = S.moves[S.moves.length - 1].mark.logN, saved = S.moves;
      let ng;
      try {
        ng = E.create(S.createOpts);
        S.moves = [];
        feed(ng, keep);
        if (ng.log.length !== want) throw new Error('the replay came out different');
      } catch (e) { S.moves = saved; env.flash(from, 'Could not take that back (' + e.message + ').', 'bad'); return; }
      let floor = S.moves.length;
      while (floor > 0) { const m = S.moves[floor - 1]; if (!m.mark || m.seat !== from || m.mark.turnN !== ng.turnN) break; floor--; }
      S.undoFloor = floor;
      S.g = ng;
      S.thinking = {}; S.stateKey = ''; S.show = null; S.table = null; S.coach = {};
      const undone = S.undone = { text: nameOf(from) + ' takes it back: ' + info.what + '.' };
      later(() => { if (S.undone === undone) { S.undone = null; changed(); } }, T.undoMs);
      for (const p of ng.players) if (!p.bot && p.id !== from) env.flash(p.id, nameOf(from) + ' took back a move.', 'bad');
      H.afterChange();
    }
    H.doUndo = doUndo;

    /* ================================================================
       Save and resume: the game is its options and its answers. A hold the
       display released is a move too ({rel}), or a resumed game replays to a
       different place.
       ================================================================ */
    H.saveData = function () {
      const g = S.g;
      return { v: SAVE_V, createOpts: S.createOpts, moves: S.moves, opts: S.gameOpts || S.opts, at: Date.now(), logN: g ? g.log.length : 0, round: g ? g.round : 0, tides: g ? g.opts.tides : 6, mode: g ? g.opts.mode : 'rivals',
        rows: g ? g.players.map(p => ({ name: p.name, renown: p.renown, captain: p.captain })) : [] };
    };
    /* The replay must land where the save was made: same log, same Renown. */
    const lands = data => g => data.logN == null || (g.log.length === data.logN && g.round === data.round && g.players.every((p, k) => p.renown === (data.rows[k] || {}).renown));
    H.resume = function (data) {
      if (!data || !data.createOpts || data.v !== SAVE_V) return false;
      const was = S.opts;
      try { S.opts = Object.assign({}, S.opts, data.opts || {}); begin(data.createOpts, data.moves || [], lands(data)); return true; }
      catch (e) { S.opts = was; S.g = null; S.gameOpts = null; S.screen = 'lobby'; S.moves = []; S.createOpts = null; changed(); return false; }
    };

    /* ================================================================
       The engine's holds: a tide's card waits for Continue on every phone; a
       show is timed. Alone, the timers also stop while the phone is away.
       ================================================================ */
    function holdWatch() {
      const g = S.g;
      if (!g || !g.hold) return;
      const h = g.hold;
      if (TABLE_HOLDS[h.k]) {
        if (S.table && S.table.n === h.n) return;
        const waiting = g.players.filter(p => !p.bot).map(p => p.id);
        S.table = { n: h.n, k: h.k, id: h.k + h.n, waiting, done: [], at: now(), grace: false };
        if (!waiting.length) { const tb = S.table; later(() => { if (S.table === tb) releaseTable(); }, T.lookMs); }
        return;
      }
      if (S.show && S.show.n === h.n) return;
      S.show = Object.assign({}, h);
      armShow();
    }
    function armShow() {
      const s = S.show, n = s.n, ms = pick(T.showMs[s.k], 2000);
      later(() => { if (!(solo && S.hidden)) showDone(n); }, ms);
    }
    function showDone(n) {
      const g = S.g;
      if (!g || !S.show || S.show.n !== n) return;
      S.show = null;
      if (g.hold && g.hold.n === n) { g.release(n); S.moves.push({ rel: n }); S.undoFloor = S.moves.length; }
      S.reelAt = now();
      H.afterChange();
    }
    H.showDone = showDone;
    const tableView = () => { const h = S.table; return h ? { n: h.n, k: h.k, id: h.id, waiting: h.waiting.slice(), done: h.done.slice(), grace: h.grace } : null; };
    function tableContinue(from, id) {
      const h = S.table;
      /* Continue names the card it was pressed on, or a late tap dismisses the next. */
      if (!h || id !== h.id) return;
      const i = h.waiting.indexOf(from);
      if (i < 0) return;
      h.waiting.splice(i, 1); h.done.push(from);
      if (!h.waiting.length) releaseTable(); else changed();
    }
    function tableNoWait(from) {
      const h = S.table;
      if (!h || !h.grace || h.done.indexOf(from) < 0 || !h.waiting.length) return;
      note({ t: 'nowait', ids: h.waiting.slice() });
      releaseTable();
    }
    function releaseTable() {
      const g = S.g, h = S.table;
      S.table = null;
      if (g && h && g.hold && g.hold.n === h.n) { g.release(h.n); S.moves.push({ rel: h.n }); S.undoFloor = S.moves.length; }
      S.stateKey = ''; S.reelAt = now();
      H.afterChange();
    }

    /* ================================================================
       The finale: data for shared/finale.js.
       ================================================================ */
    H.finaleData = function () {
      const R = S.g.result, together = R.mode === 'together';
      const data = {
        title: 'The sea comes back',
        sub: together ? (R.all ? 'Every bell in Orrow is ringing under it.' : R.rung + ' of ' + R.bells + ' bells were rung. It was not enough.') : 'The captains climb the sea wall and turn out their pockets.',
        tone: 'temple', categories: D.SCORE.map(x => ({ key: x.key, label: x.label })),
        decider: 'boots', deciderLine: 'And who kept their boots dry',
        players: R.rows.map(r => ({ id: r.id, name: r.name, hex: r.hex, parts: r.parts, total: r.total, place: r.place, won: r.won, tag: D.CAPTAINS[r.captain].name + (r.bot ? ' · house ' + r.level : '') })),
        tiebreak: R.tiebreak ? 'Level on points: the most Bellguard beaten decides it, then the most Renown.' : null,
        scale: T.finaleMul * (T.finaleScale[pace()] || 1)
      };
      if (together) { data.places = false; data.winSmall = 'rang every bell in Orrow'; }
      return data;
    };
    function startFinale() {
      const fin = S.finale = { n: ++S.finaleN, stage: 'title', label: '' };
      /* Together and beaten by the sea: nobody to crown, so straight to the table. */
      if (env.onFinale && S.g.result.won) env.onFinale(fin, H.finaleData());
      else later(() => H.finaleStage(fin.n, 'table'), 0);
    }
    H.finaleStage = function (n, stage, label) {
      const fin = S.finale;
      if (!fin || fin.n !== n) return;
      fin.stage = stage; fin.label = label || '';
      if (stage === 'winner' || stage === 'table') bankNow();
      if (stage === 'table' && env.save) env.save(null);
      changed();
    };
    H.note = note;
    return H;
  }

  const Host = { VERSION, SAVE_V, create, defaultT, HOUSE };
  if (typeof module !== 'undefined' && module.exports) module.exports = Host;
  else root.LeHost = Host;
})(typeof window !== 'undefined' ? window : this);
