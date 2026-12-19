'use strict';
/* The Long Ebb — the words. One line a move, with what it earned, shared by
 * the telly and every phone, the cards that open and close each tide, and the
 * first-time tips. Every line is built from the public log, so the crier can
 * never say more than the room may know. The last event never names a winner:
 * the reveal does that.
 */
(function (root) {
  const D = (typeof module !== 'undefined' && module.exports) ? require('./le-data.js') : root.LeData;
  const VERSION = 1;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const pl = (n, w, ws) => n + ' ' + (n === 1 ? w : ws || w + 's');
  const CN = id => (D.CARDS[id] ? D.CARDS[id].name : D.CREW[id] ? D.CREW[id].name : D.TRAITS[id] ? D.TRAITS[id].name : id);
  const COL = c => (D.COLOURS[c] ? D.COLOURS[c].name.toLowerCase() : '');
  const FN = id => D.FOES[id].name;
  /* "the Pike Wall", but "The Toll Captain" keeps its own article */
  const cap = s => s[0].toUpperCase() + s.slice(1);
  const the = id => { const n = FN(id); return /^(The|Old|Echo)\b/.test(n) ? n.replace(/^The /, 'the ') : 'the ' + n; };
  const SN = s => (D.SITES[s] ? (s === 'landing' ? 'the Landing' : (/^[AEIOU]/.test(D.SITES[s].name) ? 'an ' : 'a ') + D.SITES[s].name) : 'the open seabed');

  /* What a card gives, in words: "Strike 4, Draw 1". */
  function eff(e) {
    if (!e) return '';
    return Object.keys(e).map(k => k === 'cheap' ? 'every hex 1 cheaper' : k === 'pierce' ? 'through any armour' : k === 'heal' ? 'lose ' + e[k] + ' Brine' : k === 'ready' ? 'rouse ' + pl(e[k], 'crew', 'crews') : k === 'draw' ? 'draw ' + e[k]
      : k === 'glass' ? e[k] + ' glass' : D.RES[k].name + ' ' + (k === 'standing' ? '+' : '') + e[k]).join(', ');
  }
  function gotText(got, col) {
    if (!got) return '';
    const out = [];
    if (got.move) out.push('+' + got.move + ' Move');
    if (got.talk) out.push('+' + got.talk + ' Talk');
    if (got.cheap) out.push('easy going this turn');
    if (got.heal) out.push('loses ' + got.heal + ' Brine');
    if (got.glass) out.push('+' + got.glass + ' ' + COL(got.col || col) + ' glass');
    if (got.draw) out.push('draws ' + got.draw);
    if (got.standing) out.push('+' + got.standing + ' Standing');
    if (got.renown) out.push('+' + got.renown + ' Renown');
    if (got.ready) out.push(pl(got.ready, 'crew', 'crews') + ' roused');
    return out.join(', ');
  }
  /* The events that are a seat's own choice: "since your last turn" counts back to these. */
  const CHOSE = { turn: 1 };

  function lines(log, pub, base) {
    base = base || 0;
    const P = id => (pub.players || []).find(p => p.id === id);
    const N = id => { const p = P(id); return p ? p.name : '?'; };
    const out = [];
    for (let k = 0; k < log.length; k++) {
      const e = log[k], n = e.who ? N(e.who) : '';
      let text = null, quiet = false, turn = false;
      switch (e.t) {
        case 'setup': text = e.mode === 'together' ? 'The sea goes out from Orrow. The captains walk together.' : 'The sea goes out from Orrow. The captains look at each other.'; turn = true; break;
        case 'tide': text = (e.flood ? 'Flood tide' : 'Ebb tide') + ', the ' + ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth'][e.n] + '. ' + D.COLOURS[e.col].name + ' runs in the water.' + (e.last ? ' The last one.' : ''); turn = true; break;
        case 'watch': text = n + ' takes ' + D.WATCHES[e.w].name + (gotText(e.got) ? ': ' + gotText(e.got) : ''); break;
        case 'turn': text = n + ' is up'; quiet = true; turn = true; break;
        case 'play': { const g = gotText(e.got, e.g); text = n + ' plays ' + CN(e.id) + (e.surge ? ', surging' : '') + (g ? ': ' + g : ''); quiet = true; break; }
        case 'go': if (e.onto) { text = null; break; } text = n + ' walks to ' + (e.site ? SN(e.site) : 'the ' + D.TERRAIN[(pub.hexes[e.to] || { t: 'sand' }).t].name.toLowerCase()); quiet = !e.site; break;
        case 'explore': text = n + ' opens a chart (+' + e.ren + ' Renown)' + (e.bell ? ': a bell, ' + e.bell + '!' : e.sites.length ? ': ' + e.sites.map(SN).join(' and ') : ': bare seabed') + (e.foes.length ? (e.bell ? ' ' + cap(e.foes.map(the).join(' and ')) + (e.foes.length > 1 ? ' are' : ' is') + ' there too.' : ', and ' + e.foes.map(the).join(' and ')) : ''); break;
        case 'spot': text = n + ' sees who keeps ' + SN(e.site).replace(/^an? /, 'the ') + ': ' + the(e.foe); break;
        case 'meet': text = n + ' meets ' + the(e.foe) + (e.site ? ' at ' + SN(e.site) : '') + '. ' + D.SWELL[e.swell].name + '.'; break;
        case 'fallback': text = n + ' falls back from ' + the(e.foe) + ' with ' + e.brine + ' Brine'; break;
        case 'clash': text = e.win ? n + (e.first ? ' beats ' + the(e.foe) + ' before it can strike' : ' beats ' + the(e.foe)) + ' (+' + e.ren + ' Renown)' + (e.brine ? ', at the cost of ' + e.brine + ' Brine' : ', dry-footed')
          : n + ' is thrown back by ' + the(e.foe) + ': ' + (e.reach + e.strike) + ' against Hull ' + e.hull + (e.brine ? ', and ' + e.brine + ' Brine' : '');
          if (e.shield) text += '. The ' + CN(e.shield).replace(/^The /, '') + ' took the blow'; if (e.stolen) text += '. A piece of ' + COL(e.stolen) + ' glass is gone'; if (e.broke.length) text += '. ' + CN(e.broke[0]) + ' is broken for good'; break;
        case 'fort': text = n + '’s pennant goes up over the Tide-fort'; break;
        case 'lamp': text = n + ' lights the Drowned Lamp'; break;
        case 'bell': text = n + ' rings ' + e.name + '! +5 Renown' + (e.helped.length ? ', and 2 for ' + e.helped.map(N).join(' and ') : ''); break;
        case 'allbells': text = 'Every bell is rung. The sea has heard: this is the last lap.'; turn = true; break;
        case 'learn': text = n + ' learns ' + CN(e.card) + (e.cost ? ' for ' + e.cost + ' Talk' : ''); break;
        case 'relic': text = n + ' brings up ' + CN(e.card).replace(/^The /, 'the '); break;
        case 'norelic': text = n + ' finds the wreck picked clean, and takes 2 glass'; break;
        case 'hire': text = n + ' signs on the ' + CN(e.crew).replace(/^The /, '') + ' for ' + e.cost + ' Talk' + (e.gone ? ', and lets the ' + CN(e.gone).replace(/^The /, '') + ' go' : ''); break;
        case 'dry': text = n + ' dries out by the fire for ' + e.cost + ' Talk'; break;
        case 'rob': text = n + ' robs the Hulk Camp: ' + pl(e.glass, 'glass', 'glass') + (e.draw ? ' and a card' : '') + ', and 2 Standing lost'; break;
        case 'rest': text = n + ' rests' + (e.heal ? ' and loses ' + e.heal + ' Brine' : ''); break;
        case 'bed': text = n + ' gathers ' + e.glass + ' ' + COL(e.col) + ' glass'; break;
        case 'spring': text = n + ' washes off a Brine at the spring'; break;
        case 'harried': text = n + ' ends the turn beside ' + the(e.foe) + ': 1 Brine'; break;
        case 'level': text = n + ' grows to level ' + e.lvl + (e.how === 'grit' ? ': tougher, and another berth' : e.how === 'hand' ? ': a bigger hand, and another berth' : ''); break;
        case 'trait': text = n + ' is now known for it: ' + CN(e.id); break;
        case 'tideend': text = e.last ? 'The water is coming back.' : 'The tide turns.'; turn = true; break;
        case 'over': text = 'The sea closes over Orrow.'; turn = true; break;
        case 'nowait': text = 'The table went on without ' + (e.ids || []).map(N).join(', '); break;
        case 'hurried': text = 'The remote played for ' + (e.ids || []).map(N).join(', '); break;
        default: text = null;
      }
      if (text == null) continue;
      out.push({ i: base + k, by: e.who || null, t: e.t, text, quiet, turn, k: e.to || e.k || null });
    }
    return out;
  }
  /* Names in their captain's colour. */
  function html(l, pub) {
    let h = esc(l.text);
    for (const p of (pub.players || [])) {
      const nm = esc(p.name);
      if (nm) h = h.split(nm).join('<b style="color:' + esc(p.hex) + '">' + nm + '</b>');
    }
    return h;
  }

  /* ---------------- the cards between the tides ---------------- */
  const TURN = ['Play cards for Move, then walk. Opening a new chart costs 2 Move and pays Renown.',
    'One landfall a turn: trade at a camp or chapel, or fight. After that your walking is done.',
    'The second card of a colour you play in a turn surges and gives its bigger number. So does any card of the tide’s own colour, or one you spend glass on.',
    'What you do not play, you keep. Then you draw back up to your hand.'];
  function tideCard(pub) {
    const last = pub.round === pub.tides, c = D.COLOURS[pub.tide];
    const P = pub.players.slice().sort((a, b) => b.renown - a.renown);
    let h = '<div class="tc-h">' + (pub.flood ? 'Flood tide' : 'Ebb tide') + ' <small>' + pub.round + ' of ' + pub.tides + '</small></div>' +
      '<div class="tc-c" style="--c:' + c.hex + '"><b>' + c.name + '</b> runs in the water: every ' + c.name + ' card surges.</div>' +
      '<div class="tc-l">' + (pub.flood ? 'Pools are deep and the causeways are awash. Glass beds give 2. Tidebound foes hit harder.' : 'The causeways are dry and the pools are shallow. A good tide for walking.') + '</div>';
    if (pub.round === 1) h += '<ol class="tc-o">' + TURN.map(x => '<li>' + x + '</li>').join('') + '</ol>';
    else h += '<table class="tc-t"><tr><th></th><th>Renown</th><th>Level</th><th>Bellguard</th><th>Brine</th></tr>' + P.map(p => '<tr><td><i style="background:' + esc(p.hex) + '"></i>' + esc(p.name) + '</td><td><b>' + p.renown + '</b></td><td>' + p.lvl + '</td><td>' + p.guards + '</td><td>' + p.brineN + '</td></tr>').join('') + '</table>';
    h += '<div class="tc-l">' + (pub.mode === 'together' ? 'Ring ' + (pub.bellN === 2 ? 'both bells' : 'all ' + pub.bellN + ' bells') + ' before the water comes back.' : 'Most points when the water comes back wins.') + ' Bells rung: <b>' + pub.bells.filter(b => b.rung).length + ' of ' + pub.bellN + '</b>.' + (last ? ' <b>This is the last tide.</b>' : '') + '</div>';
    return h;
  }
  function tideEndCard(pub) {
    /* What this tide paid each captain, from the log of it. */
    const from = pub.log.map(e => e.t).lastIndexOf('tide');
    const es = from < 0 ? pub.log : pub.log.slice(from);
    const rows = pub.players.map(p => {
      const mine = es.filter(e => e.who === p.id);
      const beat = mine.filter(e => e.t === 'clash' && e.win).map(e => FN(e.foe)), got = mine.filter(e => e.t === 'learn' || e.t === 'relic' || e.t === 'hire').map(e => CN(e.card || e.crew));
      return '<tr><td><i style="background:' + esc(p.hex) + '"></i>' + esc(p.name) + '</td><td><b>' + p.renown + '</b></td><td>' + (beat.length ? 'Beat ' + esc(beat.join(', ')) + '. ' : '') + (got.length ? 'Gained ' + esc(got.join(', ')) + '.' : '') + (!beat.length && !got.length ? 'Walked.' : '') + '</td></tr>';
    }).join('');
    const nx = pub.next ? D.COLOURS[pub.next] : null;
    return '<div class="tc-h">The tide turns</div><table class="tc-t tc-w"><tr><th></th><th>Renown</th><th>This tide</th></tr>' + rows + '</table>' +
      '<div class="tc-l">Everyone shuffles everything back into their deck. Crew who were hurt come back tired.</div>' +
      (nx ? '<div class="tc-c" style="--c:' + nx.hex + '">Next: ' + (pub.flood ? 'ebb' : 'flood') + ', and <b>' + nx.name + '</b> runs in the water.</div>' : '');
  }
  const holdCard = pub => (pub.hold && pub.hold.k === 'tideend' ? tideEndCard(pub) : tideCard(pub));

  /* ---------------- first-time tips ----------------
     One at a time, the first time each thing is in front of you (checklist A,
     "count what a newcomer meets, and rank it"). when(pub, me) is pure. */
  const TIPS = [
    { id: 'move', when: (g, me) => me.prompt && me.prompt.t === 'turn' && me.prompt.menu.some(m => m.k === 'play' && m.e.move) && !me.turn.landed, txt: 'Tap a card, then how to use it. Move lights up the hexes you can reach; tap one to walk there.' },
    { id: 'edge', when: (g, me) => me.prompt && me.prompt.t === 'turn' && me.prompt.menu.some(m => m.k === 'explore'), txt: 'You are at the edge of the chart. 2 Move opens the next one and pays Renown.' },
    { id: 'fight', when: (g, me) => me.prompt && me.prompt.t === 'fight', txt: 'Reach lands first. Then it hits you: Blow less your Guard, and every ' + '2 that gets through (your Grit) is a Brine. Then your Strike lands. Reach and Strike together must match its Hull.' },
    { id: 'trade', when: (g, me) => me.prompt && me.prompt.t === 'turn' && me.prompt.menu.some(m => m.k === 'trade'), txt: 'They will deal. Play cards for Talk, then pay for crew, a skill or a dry pair of boots. Your Standing is added once.' },
    { id: 'brine', when: (g, me) => me.hand.some(c => c.id === 'brine'), txt: 'Brine is a card you cannot play. It drips out of your hand at the end of your turn, but it stays in your deck until you dry out.' },
    { id: 'wreck', when: (g, me) => me.prompt && me.prompt.t === 'turn' && me.prompt.menu.some(m => m.id === 'down'), txt: 'Nobody knows what is down there until you go. You can always fall back, for 1 Brine.' },
    { id: 'flood', when: (g) => g.flood, txt: 'Flood tide: pools cost 5 to cross and the causeways 2. Plan the long walks for the ebb.' },
    { id: 'bell', when: (g) => g.bells.length > 0, txt: 'A bell. Beat one of its guard and you may press on to the next in the same turn. Everyone who helped is paid when it rings.' }
  ];

  const Words = { VERSION, esc, pl, lines, html, eff, gotText, CN, FN, the, SN, COL, tideCard, tideEndCard, holdCard, TIPS, CHOSE, TURN };
  if (typeof module !== 'undefined' && module.exports) module.exports = Words;
  else root.LeWords = Words;
})(typeof window !== 'undefined' ? window : this);
