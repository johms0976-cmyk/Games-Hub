'use strict';
/* The Long Ebb — the house captains.
 *
 * Honest: everything is decided from (publicView, seatView) and nothing else.
 * A hidden foe is judged by its family's average, a chart nobody has opened by
 * what charts are like. tests/engine.js greps this file for reaches into the
 * game.
 *
 * How it thinks: a turn is one target (a foe, a camp, an edge to open, a step
 * towards something). For each target the hand is split between the walk and
 * the arrival by a small exact search, colour by colour, because surging is a
 * per-colour rule. The target with the best (what it pays + where it leaves
 * you - what it costs) wins, and the first step of it is played. The next
 * question is thought through afresh, so nothing is remembered.
 *
 * Levels (checklist G1): hard is the brain; medium misjudges a little; easy
 * also has no plan beyond this turn and forgets its glass. Noise is a hash of
 * what is being judged, so seeded games stay reproducible.
 */
(function (root) {
  const D = (typeof module !== 'undefined' && module.exports) ? require('./le-data.js') : root.LeData;
  const VERSION = 1;
  /* far: how much the house values where a turn leaves it. See ARCHITECTURE
     "Levels" for the numbers these were measured at. */
  const LV = {
    easy: { noise: 4.5, far: 0.6, glass: false, slip: 0.3 },
    medium: { noise: 2.2, far: 1, glass: true, slip: 0.08 },
    hard: { noise: 0, far: 1, glass: true, slip: 0 }
  };
  const W = { brine: 1.25, card: 0.22, crew: 0.25, trait: 0.02, glass: 0.45, brk: 2.6 };

  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; }

  /* ---------------- what a card is worth to own ---------------- */
  const RW = { move: 0.6, strike: 0.62, reach: 0.8, guard: 0.5, talk: 0.38, heal: 0.6, draw: 1, glass: 0.5, standing: 0.5, renown: 1, ready: 0.8, cheap: 0.9, pierce: 0.8 };
  const eWorth = e => Object.keys(e).reduce((a, k) => a + (RW[k] || 0) * e[k], 0);
  function cardWorth(id) {
    const c = D.CARDS[id];
    if (c.set === 'relic') return eWorth(c.m[0][0]) + 0.3 * eWorth(c.brk);
    const best = Math.max.apply(null, c.m.map(m => 0.45 * eWorth(m[0]) + 0.55 * eWorth(m[1])));
    return best + (c.m.length > 1 ? 0.5 : 0);
  }
  const TRAITW = { surefoot: 2.6, lungs: 1.8, secondwind: 2.8, pulley: 2.6, trinkets: 1.6, knife: 4, scars: 3.2, front: 4, longthrow: 2.6, blubber: 3.4, respect: 2.8, warstory: 2.2,
    knownface: 2.6, bellhymn: 2, saltprayer: 1.8, quietwater: 2.2, choir: 1.8, pearllight: 2.4, sleight: 3.2, inkruns: 3.2, shortcut: 2.4, fence: 2, smokepot: 2.2, loadedcoin: 1.6 };

  /* ---------------- splitting a hand, colour by colour ----------------
     A vector is what one colour's cards give under one way of using them:
     [move, talk, reach, strike, guard, flag, cost, picks]. Stage 0 is the
     walk, 1 the talking, 2 the fight: things happen in that order, so a card
     played for the walk is what makes the next of its colour surge. */
  function optionsOf(it, o) {
    const out = [null];
    for (const m of D.modesOf(it)) {
      if (m === 'b' && !o.brk) continue;
      const small = m === 'w' || m === 'b';
      const a = D.effect(it, m, false), b = small ? a : D.effect(it, m, true);
      if (b.move) out.push({ m, st: 0, a, b, small });
      if (b.talk) out.push({ m, st: 1, a, b, small });
      if (b.reach || b.guard || b.strike) out.push({ m, st: 2, a, b, small });
    }
    return out;
  }
  const useCost = (it, m) => (it.kind === 'trait' ? W.trait : it.kind === 'crew' ? W.crew : W.card) + (m === 'b' ? W.brk : 0);
  function vectors(items, o) {
    const opts = items.map(it => optionsOf(it, o));
    const seen = new Map();
    const pick = new Array(items.length).fill(null);
    const eval1 = () => {
      const on = [];
      for (let i = 0; i < items.length; i++) if (pick[i]) on.push(i);
      on.sort((x, y) => pick[x].st - pick[y].st || (pick[y].small ? 1 : 0) - (pick[x].small ? 1 : 0) || gainOf(pick[x]) - gainOf(pick[y]));
      for (let useG = 0; useG < (o.glassN > 0 ? 2 : 1); useG++) {
        let lit = o.sg0, spentG = false;
        const v = [0, 0, 0, 0, 0, 0, 0, null], picks = [];
        for (const i of on) {
          const p = pick[i], it = items[i];
          let sg = !p.small && !!it.c && lit, g = 0;
          if (!sg && !p.small && it.c && useG && !spentG) { sg = true; g = 1; spentG = true; v[6] += W.glass; }
          const e = sg ? p.b : p.a;
          if (p.st === 0) v[0] += e.move || 0;
          else if (p.st === 1) v[1] += e.talk || 0;
          else { v[2] += e.reach || 0; v[3] += e.strike || 0; v[4] += e.guard || 0; if (e.pierce) v[5] |= 2; if (sg && it.c === 'ember') v[5] |= 1; }
          v[6] += useCost(it, p.m);
          if (it.c) lit = true;
          picks.push({ u: it.u, m: p.m, g, st: p.st });
        }
        if (useG && !spentG) continue;
        v[7] = picks;
        const k = v[0] + ',' + v[1] + ',' + v[2] + ',' + v[3] + ',' + v[4] + ',' + v[5];
        const was = seen.get(k);
        if (!was || was[6] > v[6]) seen.set(k, v);
      }
    };
    const gainOf = p => eWorth(p.b) - eWorth(p.a);
    (function rec(i) {
      if (i === items.length) { eval1(); return; }
      for (const x of opts[i]) { pick[i] = x; rec(i + 1); }
      pick[i] = null;
    })(0);
    return Array.from(seen.values());
  }
  function groups(pub, me, L, brk, extra) {
    const T = me.turn || { used: {} };
    const always = D.alwaysOf(me.traits);
    const by = {};
    for (const it of D.itemsOf(me)) (by[it.c || '-'] = by[it.c || '-'] || []).push(it);
    const out = [];
    for (const c of Object.keys(by)) {
      let its = by[c];
      if (its.length > 4) its = its.slice().sort((a, b) => bestUse(b) - bestUse(a)).slice(0, 4);
      out.push(vectors(its, { brk, glassN: L.glass && c !== '-' ? me.glass[c] : 0,
        sg0: c !== '-' && D.surges(c, { tide: pub.tide, used: T.used, always, surge: extra }) }));
    }
    return out;
  }
  const bestUse = it => Math.max.apply(null, D.modesOf(it).map(m => eWorth(D.effect(it, m, true))));
  /* Put the colours together, keeping only the cheapest way to each useful total. */
  function combine(gs, caps) {
    let cur = [[0, 0, 0, 0, 0, 0, 0, []]];
    for (const vs of gs) {
      const seen = new Map();
      for (const a of cur) for (const v of vs) {
        const x = [0, 0, 0, 0, 0, a[5] | v[5], a[6] + v[6], null];
        let key = '' + x[5];
        for (let i = 0; i < 5; i++) { x[i] = caps[i] ? Math.min(caps[i], a[i] + v[i]) : 0; key += ',' + x[i]; }
        const was = seen.get(key);
        if (!was || was[6] > x[6]) { x[7] = v[7].length ? a[7].concat(v[7]) : a[7]; seen.set(key, x); }
      }
      cur = Array.from(seen.values());
    }
    return cur;
  }

  /* ---------------- a foe, known or guessed ---------------- */
  function foeOf(h) {
    if (h.foe) { const f = D.FOES[h.foe]; return { hull: f.hull, blow: f.blow, ren: f.ren, tr: f.tr }; }
    const a = D.FAMAVG[h.fam];
    return { hull: Math.ceil(a.hull + 0.4), blow: Math.ceil(a.blow + 0.4), ren: a.ren, tr: [], guess: true };
  }
  /* The best a state can do against it: brine taken, and whether it falls. */
  function outcome(v, f, o) {
    const wall = f.tr.indexOf('wall') >= 0 && !(v[5] & 2);
    const hull = f.hull + (f.tr.indexOf('armoured') >= 0 && !v[5] ? 3 : 0);
    const blow = f.blow + (f.tr.indexOf('tidebound') >= 0 && o.flood ? 2 : 0) + (o.swell.blow || 0);
    const reach = wall ? 0 : v[2] ? Math.max(0, v[2] + (o.swell.reach || 0)) : 0;
    const strike = v[3] ? v[3] + (o.swell.strike || 0) : 0;
    let guard = v[4] + (o.lungs || 0);
    if (guard) guard = Math.max(0, guard + (o.swell.guard || 0));
    if (f.tr.indexOf('swift') >= 0) guard = Math.max(0, guard - 2);
    const first = reach >= hull, win = first || reach + strike >= hull;
    const dmg = first ? 0 : Math.max(0, blow - guard);
    return { win, dmg, brine: Math.ceil(dmg / o.grit) + (dmg > 0 && f.tr.indexOf('venom') >= 0 ? 1 : 0) };
  }
  const CAPS = f => [0, 0, f.hull + 4, f.hull + 4, f.blow + 6];
  const siteBonus = (h, left) => (h.site === 'fort' ? 2 + 0.5 * left : h.site === 'lamp' ? 2 + 0.45 * left : h.site === 'wreck' ? 2 + 0.5 * left : 0);

  /* ================================================================
     Where is worth being
     ================================================================ */
  function power(me) {
    /* What a hand of this deck can throw at something, from cards it knows. */
    const ids = me.hand.map(c => c.id).concat(me.deckList || [], me.discard || []);
    let t = 0;
    for (const id of ids) {
      const c = D.CARDS[id];
      if (c.brine) continue;
      let b = 0;
      for (const m of c.m) for (const e of m) b = Math.max(b, (e.strike || 0) + (e.reach || 0) * 1.1 + (e.guard || 0) * 0.8);
      t += b * 0.78;
    }
    const perCard = t / Math.max(1, ids.length);
    let p = perCard * me.handSize;
    for (const x of me.crew) if (!x.hurt) { const c = D.CREW[x.id]; p += 0.6 * Math.max.apply(null, c.m.map(m => (m[0].strike || 0) + (m[0].reach || 0) + (m[0].guard || 0))); }
    for (const x of me.traits) { const e = D.TRAITS[x.id].e; if (e) p += ((e.strike || 0) + (e.guard || 0) + (e.reach || 0)) * (D.TRAITS[x.id].when === 'turn' ? 0.8 : 0.3); }
    return p;
  }
  function objectives(pub, me, L, pw) {
    const out = [];
    const lapsLeft = (pub.tides - pub.round) * pub.laps + (pub.laps - pub.lap);
    const tidesLeft = pub.tides - pub.round + 1;
    const ready = f => Math.max(0.04, Math.min(1, (pw - (f.hull + f.blow - 2 * me.grit - 1)) / 7 + 0.55));
    for (const k of Object.keys(pub.hexes)) {
      const h = pub.hexes[k];
      let v = 0;
      if (h.foeN) {
        const f = foeOf(h);
        v = (f.ren + siteBonus(h, tidesLeft)) * ready(f);
        if (h.site === 'bell') v = (f.ren + 2 + (h.foeN === 1 ? 5 : 1.5)) * ready(f) * 1.15;
      } else if (h.site === 'camp') v = me.crew.length < me.berths ? 2 + 0.35 * tidesLeft : 0.4;
      else if (h.site === 'chapel') v = 1.6 + 0.45 * tidesLeft;
      else if (h.site === 'spring') v = me.brineN ? 0.8 : 0;
      if (v > 0.3) out.push({ k, v: v * (1 + L.noise * 0.12 * (hash(pub.round + me.id + k) - 0.5)) });
    }
    for (const s of pub.slots) if (!s.open && D.slotHexes(s).some(x => D.neighbours(x).some(n => pub.hexes[n] && D.TERRAIN[pub.hexes[n].t].cost))) {
      const bellsOut = pub.bellN - pub.bells.length;
      out.push({ k: D.key(s.c[0], s.c[1]), edge: 1, v: s.zone === 'deep' ? 2.6 + 1.6 * bellsOut : 2 + 0.4 * tidesLeft });
    }
    out.laps = lapsLeft;
    return out;
  }
  function potential(objs, k, skip, L) {
    let best = 0, second = 0;
    for (const o of objs) {
      if (o.k === skip) continue;
      const d = Math.max(0, D.dist(k, o.k) - (o.edge ? 1.6 : 0));
      if (d * 2.3 / 5 > objs.laps + 0.3) continue;
      const v = o.v * Math.pow(0.86, d);
      if (v > best) { second = best; best = v; } else if (v > second) second = v;
    }
    return (0.7 * best + 0.3 * second) * L.far;
  }

  /* ================================================================
     A turn
     ================================================================ */
  function trades(pub, me, h, talk, tidesLeft) {
    /* The best things to buy with this much Talk, one after another. */
    const out = [];
    let berth = me.berths - me.crew.length, brine = me.hand.filter(c => c.id === 'brine').length + me.discard.filter(x => x === 'brine').length;
    const row = pub.row.slice(), crew = pub.crewRow.filter(x => D.CREW[x.id].at.indexOf(h.site) >= 0);
    const worst = me.crew.length ? Math.min.apply(null, me.crew.map(x => (x.hurt ? 0.5 : 1) * D.CREW[x.id].cost)) : 0;
    const off = (me.traits.some(x => x.id === 'respect') ? 1 : 0) + (h.site === 'fort' && h.owner === me.id ? 1 : 0);
    let t = talk, val = 0;
    for (let guard = 0; guard < 6; guard++) {
      let best = null;
      const use = Math.min(1, tidesLeft / 4);
      for (const x of crew) {
        const c = D.CREW[x.id], cost = Math.max(1, c.cost - off);
        if (cost > t) continue;
        const v = (berth > 0 ? c.cost * 0.62 : (c.cost - worst) * 0.5) * (0.35 + 0.65 * use) + c.cost / 6;
        if (v > 0.6 && (!best || v > best.v)) best = { v, cost, id: 'hire:' + x.u, crew: x };
      }
      if (h.site === 'chapel' || h.site === 'bell') for (const s of row) {
        if (D.COST.skill > t) break;
        const v = 1 + cardWorth(s.id) * 0.85 * (0.15 + 0.85 * use);
        if (!best || v > best.v) best = { v, cost: D.COST.skill, id: 'learn:' + s.u, skill: s };
      }
      const hc = D.COST.heal[h.site];
      if (brine > 0 && hc <= t && (!best || 1.1 > best.v)) best = { v: 1.1, cost: hc, id: 'dry', dry: 1 };
      if (!best) break;
      out.push(best); t -= best.cost; val += best.v;
      if (best.crew) { crew.splice(crew.indexOf(best.crew), 1); berth--; }
      if (best.skill) row.splice(row.indexOf(best.skill), 1);
      if (best.dry) brine--;
      if (h.site === 'camp' && best.crew && berth <= 0) break;
    }
    return { val, list: out };
  }
  const talkAt = (me, h) => D.standingTalk(me.standing) + (me.traits.some(x => x.id === 'knownface') && (h.site === 'camp' || h.site === 'chapel') ? 2 : 0);
  const friendly = h => h.site === 'camp' || h.site === 'chapel' || ((h.site === 'fort' || h.site === 'bell') && !h.foeN);

  function turnAnswer(pub, me, pr, L) {
    const menu = pr.menu, T = me.turn, can = id => menu.find(x => x.id === id && x.ok);
    const tidesLeft = pub.tides - pub.round + 1;
    const here = pub.hexes[me.pos];
    const id0 = pub.turnN + me.id;
    const fuzz = k => (L.noise ? (hash(id0 + k) - 0.5) * 2 * L.noise : 0);
    const ans = (id, plan) => ({ t: 'turn', n: pr.n, id, plan });

    /* Things that only ever help, first: a trait or crew that draws or finds glass. */
    if (!T.landed) for (const x of menu) {
      if (x.k !== 'play' || x.u[0] === 'h' || x.g) continue;
      if ((x.e.draw && me.deckN) || (x.e.glass && Object.values(me.glass).reduce((a, b) => a + b, 0) < 9 && !x.e.move)) return ans(x.id, 'free');
    }

    const pw = power(me);
    const objs = objectives(pub, me, L, pw);
    const gs = groups(pub, me, L, pub.round === pub.tides || pw > 16);
    const base = potential(objs, me.pos, null, L);
    let best = { v: 0.02, act: null, why: 'end' };
    const offer = (v, o) => { const x = v + fuzz(o.why); if (x > best.v) best = Object.assign({ v: x }, o); };
    const harry = (k, skip) => (D.neighbours(k).some(n => { const x = pub.hexes[n]; return x && n !== skip && !x.site && x.foeN; }) ? W.brine * 0.8 : 0);
    const endBonus = (h) => (h.site === 'bed' ? Math.min(D.GLASS_MAX - me.glass[h.col], pub.flood ? 2 : 1) * 0.55 : 0) + (h.site === 'spring' && me.brineN ? 0.9 : 0);
    const levelUp = r => (me.next != null && me.renown + r >= me.next ? 2.2 * Math.min(1, tidesLeft / 2.5) : 0);
    const fightVal = (h, gsX, need, guessSwell) => {
      const f = foeOf(h);
      const o = { flood: pub.flood, grit: me.grit, swell: guessSwell || {}, lungs: h.site === 'wreck' && me.traits.some(x => x.id === 'lungs') ? 3 : 0 };
      const caps = CAPS(f); caps[0] = need;
      let top = null;
      for (const v of combine(gsX, caps)) {
        if (v[0] < need) continue;
        const r = outcome(v, f, o);
        if (!r.win) continue;
        const spare = f.guess ? 0.6 : 0;
        const val = f.ren + siteBonus(h, tidesLeft) + (h.site === 'bell' ? (h.foeN === 1 ? 6.5 : 2) : 0) + levelUp(f.ren) - W.brine * r.brine * (me.brineN > 5 ? 1.25 : 1) - v[6] - spare;
        if (!top || val > top.val) top = { val, v, r };
      }
      return top;
    };

    if (T.landed) {
      /* Already there: press on at a bell, buy, then tidy up. */
      if (can('on')) { const f = fightVal(here, gs, 0); if (f && f.val > 1) return ans('on', 'press on'); }
    } else {
      const ways = D.paths(pub.hexes, me.pos, D.walkOpts(pub, me));
      const allMove = combine(gs, [40, 0, 0, 0, 0]);
      let maxMove = 0;
      for (const v of allMove) maxMove = Math.max(maxMove, v[0]);
      const reach = T.move + maxMove;
      const cheapest = {};
      for (const v of allMove) for (let m = v[0]; m >= 0; m--) if (!cheapest[m] || cheapest[m][6] > v[6]) cheapest[m] = v; else break;
      const wayFor = need => cheapest[Math.max(0, need)] || null;
      for (const k of Object.keys(ways)) {
        const c = ways[k].cost;
        if (c > reach) continue;
        const need = Math.max(0, c - T.move), h = pub.hexes[k];
        const stay = k === me.pos;
        if (D.blocks(h) && !stay) {
          const f = fightVal(h, gs, need);
          if (f) offer(f.val + potential(objs, k, k, L) - base - harry(k, k), { why: 'fight ' + k, to: k, need, v7: f.v[7], then: 'fight' });
          continue;
        }
        if (h.site === 'wreck' && h.foeN) {
          const f = fightVal(h, gs, need);
          if (f) offer(f.val + potential(objs, k, k, L) - base - harry(k), { why: 'down ' + k, to: k, need, v7: f.v[7], then: 'down' });
        }
        if (friendly(h)) {
          const bonus = talkAt(me, h);
          let top = null;
          for (const v of combine(gs, [need, 18, 0, 0, 0])) {
            if (v[0] < need) continue;
            const t = trades(pub, me, h, T.talk + v[1] + bonus, tidesLeft);
            if (!t.list.length) continue;
            const val = t.val - v[6];
            if (!top || val > top.val) top = { val, v, t };
          }
          if (top) offer(top.val + potential(objs, k, k, L) - base - harry(k), { why: 'trade ' + k, to: k, need, v7: top.v[7], then: 'trade' });
          if (h.site === 'camp' && !h.robbed && me.standing >= 2 && tidesLeft <= 2) { const w = wayFor(need); if (w) offer(1.4 - w[6], { why: 'rob ' + k, to: k, need, v7: w[7], then: 'rob' }); }
        }
        const ec = D.exploreCost(me);
        const w2 = wayFor(need + (c - T.move < 0 ? Math.max(0, ec - (T.move - c)) : ec));
        if (w2) for (const s of D.openable(pub.slots, k)) {
          const o = objs.find(x => x.edge && x.k === D.key(s.c[0], s.c[1]));
          offer((s.zone === 'deep' ? 2 : 1) + 0.75 * (o ? o.v : 1) + levelUp(2) - w2[6] + (potential(objs, k, null, L) - base) * 0.5 - 0.5 * harry(k), { why: 'open ' + s.id + k, to: k, need: Math.max(0, c + ec - T.move), v7: w2[7], then: 'open', slot: s.id });
        }
        if (!stay) {
          const w = wayFor(need);
          if (w) offer(potential(objs, k, null, L) - base + endBonus(h) - harry(k) - w[6] * 0.55, { why: 'walk ' + k, to: k, need, v7: w[7], then: 'stop' });
        }
      }
      if (T.fresh && can('rest')) {
        const br = me.hand.filter(c => c.id === 'brine').length + me.discard.filter(x => x === 'brine').length;
        const short = Math.max(0, me.handSize - (me.hand.length - me.hand.filter(c => c.id === 'brine').length) - me.deckN);
        const left = (pub.laps - pub.lap) > 0 ? 1 : 0.3;
        offer(1.1 * Math.min(D.REST.heal, br) + 0.75 * (short + Math.min(D.REST.extra, me.discard.length)) * left + endBonus(here) - 1.4, { why: 'rest', act: 'rest' });
      }
    }
    if (best.act) return ans(best.act, best.why);
    if (best.to) {
      if (best.need > 0) { const s = best.v7.find(x => x.st === 0); if (s && can(playId(s))) return ans(playId(s), best.why); }
      if (best.to !== me.pos && can('go:' + best.to)) return ans('go:' + best.to, best.why);
      if (best.to === me.pos) {
        if (best.then === 'down' && can('down')) return ans('down', best.why);
        if (best.then === 'open' && can('ex:' + best.slot)) return ans('ex:' + best.slot, best.why);
        if (best.then === 'rob' && can('rob')) return ans('rob', best.why);
      }
    }
    /* At a counter: talk, then buy. */
    if (friendly(here) && (T.landed || best.then === 'trade')) {
      const bonus = T.bonusAt === here.k ? 0 : talkAt(me, here);
      const now = trades(pub, me, here, T.talk + bonus, tidesLeft);
      let top = { val: now.val, v: null };
      for (const v of combine(gs, [0, 18, 0, 0, 0])) { const t = trades(pub, me, here, T.talk + v[1] + bonus, tidesLeft); if (t.val - v[6] > top.val + 0.05) top = { val: t.val - v[6], v }; }
      if (top.v) { const s = top.v[7].find(x => x.st === 1); if (s && can(playId(s))) return ans(playId(s), 'talk'); }
      for (const x of now.list) if (can(x.id)) return ans(x.id, 'buy');
    }
    /* Nothing more to do: use what will not keep. */
    const loose = me.hand.filter(c => c.id === 'brine').length + me.discard.filter(x => x === 'brine').length;
    for (const x of menu) {
      if (x.k !== 'play' || x.g || x.m === 'w' || x.m === 'b') continue;
      if (x.e.heal && loose > 0 && !(x.e.heal > loose && x.u[0] === 'h' && x.e.heal > 2)) return ans(x.id, 'dry out');
      if (x.e.glass && D.CK.some(c => me.glass[c] < D.GLASS_MAX) && x.u[0] === 'h' && !x.e.move) return ans(x.id, 'glass');
    }
    return ans('end', best.why);
  }
  const playId = s => 'p:' + s.u + ':' + s.m + ':' + (s.g ? 1 : 0);

  /* ================================================================
     A fight: the same split, then the real arithmetic to finish.
     ================================================================ */
  function fightAnswer(pub, me, pr, L) {
    const ctx = pr.ctx, h = pub.hexes[pub.fight.k], F = D.FOES[ctx.foe];
    const swell = D.SWELL[ctx.swell];
    const seat = F.tr.indexOf('lull') >= 0 ? Object.assign({}, me, { crew: [] }) : me;
    const big = F.ren >= 7 || pub.round === pub.tides;
    const gs = groups(pub, seat, L, big, swell.surge);
    const caps = CAPS({ hull: F.hull, blow: F.blow + 2 });
    const o = { flood: pub.flood, grit: me.grit, swell, lungs: ctx.wreck && ctx.lungs ? 3 : 0 };
    let best = null;
    const score = r => {
      const worth = r.win ? r.ren + siteBonus(h, pub.tides - pub.round + 1) + (h.site === 'bell' ? (pub.fight.left === 1 ? 6.5 : 2) : 0) + 1 : -1;
      return worth - W.brine * (r.brine + r.venom) - 0.5 * r.steal;
    };
    for (const v of combine(gs, caps)) {
      const r = outcome(v, F, o);
      const val = (r.win ? F.ren + 6 : -1) - W.brine * r.brine - v[6] + (L.slip && !r.win && hash(pub.turnN + me.id + 'slip') < L.slip ? 1 : 0);
      if (!best || val > best.val) best = { val, v };
    }
    const use = best.v[7].filter(s => s.st === 2).map(s => ({ u: s.u, m: s.m, g: s.g }));
    const shields = [null].concat(me.crew.filter(x => !x.hurt && !use.some(s => s.u === 'c' + x.u)).map(x => x.u), me.crew.filter(x => !x.hurt && use.some(s => s.u === 'c' + x.u)).map(x => x.u));
    let top = null;
    for (const sh of shields) {
      const r = D.fightCalc(ctx, { use, shield: sh });
      if (!r.ok) continue;
      const val = score(r) - (r.shield != null ? 0.14 * D.CREW[me.crew.find(x => x.u === r.shield).id].cost : 0);
      if (!top || val > top.val) top = { val, sh, r };
    }
    const back = -W.brine * (F.tr.indexOf('grab') >= 0 ? 2 : 1) - 0.1;
    if (!top || (!top.r.win && top.val + 1 < back) || top.val < back) return { t: 'fight', n: pr.n, back: true };
    return { t: 'fight', n: pr.n, use, shield: top.sh };
  }

  function pickAnswer(pub, me, pr, L) {
    const jog = k => (L.noise ? (hash(pub.turnN + pub.round + me.id + k) - 0.5) * L.noise * 0.8 : 0);
    let val;
    if (pr.what === 'watch') {
      const w = { first: pub.flood ? 1 : 1.5, packed: 1.4, gleaner: 1, dryboots: 0.9 * Math.min(2, me.brineN), favour: 1.1, lastboat: 2.3 };
      val = id => w[id];
    } else if (pr.what === 'trait') val = id => TRAITW[id] || 1;
    else {
      const own = me.learnt.map(id => D.CARDS[id].c);
      val = id => { const c = pr.cards[pr.ids.indexOf(id)]; return cardWorth(c) + 0.3 * own.filter(x => x === D.CARDS[c].c).length; };
    }
    let best = null;
    for (const id of pr.ids) { const v = val(id) + jog(id); if (!best || v > best.v) best = { id, v }; }
    return { t: 'pick', n: pr.n, id: best.id };
  }

  function answer(pub, me, pr, level) {
    const L = LV[level || me.level] || LV.medium;
    if (pr.t === 'turn') return turnAnswer(pub, me, pr, L);
    if (pr.t === 'fight') return fightAnswer(pub, me, pr, L);
    return pickAnswer(pub, me, pr, L);
  }
  /* Always legal, never clever: what is played when an answer is refused. */
  function fallback(pub, me, pr) {
    if (pr.t === 'turn') return { t: 'turn', n: pr.n, id: 'end' };
    if (pr.t === 'fight') return { t: 'fight', n: pr.n, back: true };
    return { t: 'pick', n: pr.n, id: pr.ids[0] };
  }

  const Bots = { VERSION, answer, fallback, cardWorth, LV, W, TRAITW };
  if (typeof module !== 'undefined' && module.exports) module.exports = Bots;
  else root.LeBots = Bots;
})(typeof window !== 'undefined' ? window : this);
