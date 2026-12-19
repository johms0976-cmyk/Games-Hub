'use strict';
/* The Long Ebb — the handset. No networking in here: a shell gives it send()
 * and calls receive(). The hub phone (controller.html) and the solo page
 * (solo.html) are the same handset; alone, it also carries the telly.
 *
 * NEVER HIDDEN (checklist F, written down before any layout): the map around
 * you, your hand, your Move and Talk, and the main button. In a fight: the
 * foe's Hull and Blow, what your plan makes of them, and the main button.
 * Laid out at 360 x 500 first.
 */
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const D = node ? require('./le-data.js') : root.LeData;
  const W = node ? require('./le-words.js') : root.LeWords;
  const cap1 = s => s[0].toUpperCase() + s.slice(1);
  const A = node ? require('./le-art.js') : root.LeArt;
  const Show = node ? require('./le-show.js') : root.LeShow;
  const VERSION = 1;
  const esc = W.esc;
  /* Anything that appears unasked ignores taps for this long. */
  const LOCK_MS = 450;
  const MAP_K = 0.62;

  const STYLES = `
.le{display:flex;flex-direction:column;gap:6px}
.le .btn,#bar .btn,.lesheet .btn{display:block;width:100%;border:0;border-radius:12px;background:#f3c25d;color:#1c1406;font-weight:800;font-size:16px;padding:12px;margin-top:8px;text-align:center}
.le .btn:disabled,#bar .btn:disabled,.lesheet .btn:disabled{opacity:.45}
.btn.ghost{background:#1b3038 !important;color:#dbe7e6 !important;border:1px solid #35525c !important}
.btn.bad{background:#5a2420 !important;color:#ffe0d8 !important}
.lecard{background:#14252c;border:1px solid #2a444e;border-radius:14px;padding:11px 12px}
.lecard .t{font-weight:800;font-size:17px}.lecard .s{color:#a9bcc0;font-size:14px;margin-top:2px}
.letabs{display:flex;gap:6px;height:32px}.letabs button{flex:1;border:0;border-radius:9px;background:#14252c;color:#a9bcc0;font-weight:700;font-size:13px}.letabs .on{background:#2a4650;color:#fff}
.lenow{border-left:4px solid var(--c,#f3c25d);background:#14252c;border-radius:0 10px 10px 0;padding:5px 9px;font-size:13.5px;line-height:1.3;min-height:30px;text-align:left;border-top:0;border-right:0;border-bottom:0;color:#e8f0ee;width:100%;max-height:48px;overflow:hidden}
.lemap{position:relative;overflow:auto;border-radius:12px;background:#0b1b22;border:1px solid #2a444e;flex:1 1 0;min-height:92px;scrollbar-width:none;-webkit-overflow-scrolling:touch}
/* The walk is exactly the space between the header and the bar, and the map is
   what gives way: the hand and the main button never do. */
.le.fit{height:calc(100vh - 112px);height:calc(100dvh - 112px - var(--inset-top,env(safe-area-inset-top)) - var(--inset-bottom,env(safe-area-inset-bottom)));min-height:max-content}
.lepool,.lehand,.lemap{scrollbar-width:none}.lepool::-webkit-scrollbar,.lehand::-webkit-scrollbar,.lemap::-webkit-scrollbar{display:none}
.le.fit>*{flex-shrink:0}.le.fit>.lemap{flex-shrink:1}
.lemap .in{position:relative}.lemap .le-board{display:block;width:100%;height:100%}
.hx{position:absolute;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;border:0;background:transparent;color:#fff;font-weight:900;font-size:13px;padding:0;display:flex;align-items:flex-start;justify-content:flex-end}
.hx span{background:rgba(10,20,26,.82);border-radius:9px;min-width:19px;padding:0 4px;line-height:18px;color:#8fa3ab}
.hx.go{box-shadow:inset 0 0 0 3px #8fd18a}.hx.go span{background:#8fd18a;color:#0b2209}
.hx.fi{box-shadow:inset 0 0 0 3px #ff8a66}.hx.fi span{background:#ff8a66;color:#2a0f05}
.hx.ex{box-shadow:inset 0 0 0 3px #ffd76a;background:rgba(255,215,106,.16);align-items:center;justify-content:center;font-size:12px}.hx.ex.no{opacity:.6}
.lepool{display:flex;gap:9px;justify-content:space-between;align-items:center;font-size:14px;font-weight:800;min-height:24px;overflow-x:auto;white-space:nowrap}
.lepool .big{font-size:17px}.lepool .dim{color:#8fa3ab;font-weight:600}
.lehand{display:flex;gap:6px;overflow-x:auto;padding-bottom:2px;min-height:96px}
.lehand>button{flex:0 0 106px;font-size:11.5px;padding:0;border:0;background:none;text-align:left;display:flex}
.lehand .le-card{flex:1;min-height:92px}
.lehand .dead{opacity:.5}
.leacts{display:flex;gap:6px;flex-wrap:wrap}.leacts .btn{margin:0;flex:1;font-size:14px;padding:9px 8px;width:auto}
#bar .lerow{display:flex;gap:8px}#bar .lerow .btn{margin:0}#bar .lerow .sm{flex:0 0 auto;width:auto;padding:12px 13px;font-size:14px}
.lesheet{position:fixed;left:0;right:0;bottom:0;max-height:82vh;overflow:auto;background:#14252c;border-top:2px solid #3b5b66;border-radius:18px 18px 0 0;padding:14px 14px calc(16px + var(--inset-bottom,env(safe-area-inset-bottom)));z-index:60}
.leveil{position:fixed;inset:0;background:rgba(6,12,16,.62);z-index:55}
.lesheet .t{font-weight:900;font-size:19px}.lesheet .s{color:#b7c9cb;font-size:14.5px;margin:4px 0}
.leuse{display:flex !important;justify-content:space-between;align-items:center;gap:10px;font-size:16px}
.leuse small{font-weight:600;opacity:.75}.leuse .le-e{color:#1c1406}.btn.ghost .le-e{color:inherit}
.lefoe{display:grid;grid-template-columns:74px 1fr;gap:8px;align-items:center;padding:6px 10px}.lefoe .le-foe{width:74px;height:74px}
.lesums{position:sticky;top:36px;z-index:4;background:#0d1a20;display:flex;flex-direction:column;gap:5px;padding:2px 0 4px}
.lemeters{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;text-align:center}.lemeters div{background:#0f1d23;border-radius:10px;padding:4px 2px;font-size:12px;color:#a9bcc0}.lemeters b{display:block;font-size:20px;color:#fff;line-height:1.15}.lemeters .ok{background:#15342a}.lemeters .ok b{color:#9fe3b4}
.leverdict{font-weight:800;text-align:center;border-radius:10px;padding:7px;background:#3a1a18;color:#ffc4b4}.leverdict.win{background:#15342a;color:#b9ecc9}
.leitem{display:flex;gap:6px;align-items:center;background:#14252c;border:1px solid #2a444e;border-left:5px solid var(--c);border-radius:10px;padding:5px 7px}
.leitem.on{background:#22404a;border-color:var(--c)}.leitem .n{flex:1;font-size:13.5px;font-weight:700;min-width:0}.leitem .n small{display:block;color:#8fa3ab;font-weight:600}
.leitem button{border:1px solid #3b5b66;background:#0f1d23;color:#fff;border-radius:9px;padding:8px 9px;font-size:14px;font-weight:800;min-height:38px}.leitem button.sel{background:#f3c25d;color:#1c1406;border-color:#f3c25d}.leitem button.sel .le-e{color:#1c1406}
.lepick{display:grid;grid-template-columns:1fr 1fr;gap:8px}.lepick button{border:0;background:none;padding:0;text-align:left;font-size:14px;display:flex}.lepick .le-card{flex:1}.lepick .sel .le-card{box-shadow:0 0 0 3px #f3c25d}
.lewatch{display:flex;width:100%;gap:10px;align-items:center;background:#14252c;border:1px solid #2a444e;border-radius:12px;padding:9px 11px;color:#eef3ee;text-align:left;font-size:14px}.lewatch b{display:block;font-size:16px}.lewatch i{font-style:normal;font-weight:900;font-size:20px;color:#f3c25d;width:22px}.lewatch.sel{border-color:#f3c25d;background:#22404a}
.leseg{display:flex;gap:6px;margin-top:6px}.leseg button{flex:1;border:1px solid #35525c;background:#0f1d23;color:#dbe7e6;border-radius:10px;padding:9px 4px;font-weight:700;font-size:14px}.leseg .on{background:#f3c25d;color:#1c1406}
.lecaps{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}.lecaps button{border:2px solid #2a444e;background:#0f1d23;border-radius:12px;color:#eef3ee;padding:7px;text-align:left;font-size:12.5px}.lecaps .le-cap{display:block;width:79px;height:84px;margin:0 auto 5px}.lecaps b{display:block;font-size:14.5px}.lecaps .on{border-color:var(--c);background:#1b3038}.lecaps .gone{opacity:.45}
.lewho{display:flex;gap:9px;align-items:center}.lewho .le-cap{width:46px;height:50px;flex:none}.lewho b{font-size:17px}.lewho .r{margin-left:auto;text-align:right;font-size:13px;color:#a9bcc0}.lewho .r b{display:block;font-size:24px;color:#ffd76a;line-height:1}
.lewrap{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:14px;margin-top:5px}
.legrid{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;font-size:11.5px;margin-top:6px}
.lelog div{font-size:14px;padding:4px 0;border-bottom:1px solid #1d343d}.lelog .turn{color:#f3c25d;font-weight:800}
.letip{display:flex;gap:8px;align-items:center;background:#2c2a17;border:1px solid #6b6030;border-radius:10px;padding:6px 9px;font-size:13px;line-height:1.3}.letip button{border:0;background:#f3c25d;border-radius:8px;font-weight:800;padding:7px 9px;font-size:12.5px;flex:none;color:#1c1406}
.lefull{position:fixed;inset:0;background:#0d1a20;z-index:30;overflow:auto;padding:16px 14px calc(92px + var(--inset-bottom,env(safe-area-inset-bottom)))}
.leshow{position:fixed;inset:0;background:rgba(9,18,23,.97);z-index:50;display:flex;flex-direction:column;justify-content:center;align-items:center;padding:14px;font-size:min(4vw,16px)}.leshow .ls,.leshow .ls-body{gap:.4em}.leshow .ls-sw,.leshow .ls-hit{padding:.22em .7em}.leshow .ls-scene.le-pic{width:min(calc(100% + 28px),78vh);margin:0 -14px}.leshow .ls-stage+.le-drawn{font-size:.8em}.leshow .hint{color:#8fa3ab;font-size:13px;margin-top:7px}
.tc-h{font-size:27px;font-weight:900;color:#ffd76a}.tc-h small{font-size:14px;color:#a9bcc0}.tc-c{border-left:6px solid var(--c);padding:6px 10px;background:#14252c;border-radius:0 10px 10px 0;margin:8px 0}.tc-c b{color:var(--c)}.tc-l{margin:8px 0;color:#dbe7e6;font-size:15px}.tc-o{padding-left:20px;margin:8px 0;font-size:14.5px}.tc-o li{margin:6px 0}
.tc-t{width:100%;border-collapse:collapse;font-size:14px}.tc-t th{font-size:11.5px;color:#8fa3ab;text-align:right;font-weight:600}.tc-t td{padding:5px 3px;border-top:1px solid #21394a;text-align:right;vertical-align:top}.tc-t td:first-child,.tc-t th:first-child,.tc-w td,.tc-w th{text-align:left}.tc-t td:first-child{white-space:nowrap}.tc-w th{padding:0 3px}.tc-t i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px}
@media (max-height:560px){.lehand .le-card{min-height:84px}.lehand{min-height:86px}.lehand>button{flex-basis:98px;font-size:10.8px}}
`;

  function create(o) {
    const P = { msg: null, me: null, undo: null, coach: null, meId: null, name: '', hex: '#f3c25d', tab: 'play', sheet: null, plan: null, pick: null, sent: 0, lockUntil: 0, screenKey: '', mapAt: null, scroll: null, handX: 0, showN: 0, undoOk: false,
      tips: (() => { try { return JSON.parse(localStorage.getItem('le.tips') || '{}'); } catch (e) { return {}; } })(), lastTurnLog: 0, buzzed: 0 };
    const solo = !!o.solo;
    const root = o.root, bar = o.bar, zoom = o.zoomEl;
    let flashT = null;
    const now = () => Date.now();
    const q = s => esc(String(s));

    const API = { P, flash, receive, setMe, render };
    function setMe(id, name, hex) { P.meId = id; P.name = name; P.hex = hex || P.hex; render(); }
    function flash(text, tone) {
      const el = o.flashEl;
      el.textContent = text; el.className = tone === 'good' ? 'good' : '';
      clearTimeout(flashT); flashT = setTimeout(() => { el.className = 'hide'; }, 3800);
    }
    function receive(m) {
      if (m.t === 'le') {
        const was = P.msg;
        P.msg = m;
        if (m.screen === 'lobby') { P.me = null; P.sheet = null; P.plan = null; P.tab = 'play'; P.scroll = null; P.mapAt = null; P.lastTurnLog = 0; }
        if (was && was.game && m.game && was.game.active !== m.game.active && was.game.active === P.meId) P.lastTurnLog = m.game.logN;
      } else if (m.t === 'le-me') {
        const old = P.me && P.me.prompt ? P.me.prompt.n : 0;
        P.me = m.me; P.undo = m.undo; P.coach = m.coach; P.sent = 0;
        const n = m.me && m.me.prompt ? m.me.prompt.n : 0;
        if (n !== old) { P.plan = null; P.pick = null; if (P.sheet && P.sheet.k !== 'list') P.sheet = null; }
        if (o.onMe) o.onMe(m.me);
      } else return;
      render();
    }
    const G = () => P.msg && P.msg.game;
    /* The prompt, only when both halves agree about it (the two-message repaint). */
    function prompt() {
      const g = G(), pr = P.me && P.me.prompt;
      if (!g || !pr || P.sent === pr.n || P.msg.table || P.msg.show) return null;
      return g.prompts.some(x => x.n === pr.n) ? pr : null;
    }
    function send(a) { const pr = prompt(); if (!pr) return; P.sent = pr.n; P.sheet = null; o.send({ t: 'do', a: Object.assign({ n: pr.n }, a) }); render(); }

    /* ================================================================
       Painting
       ================================================================ */
    function render() {
      const m = P.msg;
      const mapEl = root.querySelector('.lemap'), handEl = root.querySelector('.lehand');
      /* by its middle, because the map's height changes with what is under it */
      if (mapEl) P.scroll = [mapEl.scrollLeft + mapEl.clientWidth / 2, mapEl.scrollTop + mapEl.clientHeight / 2];
      if (handEl) P.handX = handEl.scrollLeft;
      if (!m) { root.innerHTML = '<div class="lecard"><div class="t">The Long Ebb</div><div class="s">Waiting for the telly.</div></div>'; setBar(''); zoomTo(''); return; }
      const g = m.game, pr = prompt();
      const key = m.screen + (m.table ? m.table.id : '') + (m.show ? 's' + m.show.n : '') + (pr && pr.t !== 'turn' ? pr.n : '') + (m.finale ? m.finale.stage : '');
      if (key !== P.screenKey) { P.screenKey = key; P.lockUntil = now() + LOCK_MS; if (o.scrollTop && key) o.scrollTop(); }
      if (m.screen === 'lobby') { lobby(); zoomTo(''); return; }
      if (pr && pr.t === 'turn' && P.buzzed !== g.turnN) { P.buzzed = g.turnN; P.tab = 'play'; try { if (root.ownerDocument.defaultView.navigator.vibrate) root.ownerDocument.defaultView.navigator.vibrate(60); } catch (e) { /* no buzz */ } }
      if (m.screen === 'over') { over(); zoomTo(''); return; }
      if (m.table) { tableCard(); zoomTo(''); return; }
      let h = '<div class="le' + (P.tab === 'play' && !(pr && pr.t !== 'turn') ? ' fit' : '') + '">';
      if (m.paused) h += '<div class="lecard"><div class="t">Paused</div><div class="s">The house waits while your screen is away.</div></div>';
      if (pr && pr.t === 'fight') { root.innerHTML = h + fight(pr) + '</div>'; zoomTo(P.sheet ? sheetHtml(pr) : showHtml()); return; }
      if (pr && pr.t === 'pick') { root.innerHTML = h + picker(pr) + '</div>'; zoomTo(P.sheet ? sheetHtml(pr) : showHtml()); return; }
      h += '<div class="letabs">' + [['play', 'Walk'], ['caps', 'Captains'], ['log', 'Log']].map(t => '<button data-tab="' + t[0] + '" class="' + (P.tab === t[0] ? 'on' : '') + '">' + t[1] + '</button>').join('') + '</div>';
      h += P.tab === 'caps' ? captains() : P.tab === 'log' ? logTab() : walk(pr);
      root.innerHTML = h + '</div>';
      mainBar(pr);
      placeMap(); const hd = root.querySelector('.lehand'); if (hd) hd.scrollLeft = P.handX;
      zoomTo(P.sheet ? sheetHtml(pr) : showHtml());
    }
    function setBar(h) { bar.innerHTML = h; bar.classList.toggle('hide', !h); }
    /* The overlay is only rewritten when it changes, or a repaint would start
       its animation again. A hidden one keeps no markup. */
    function zoomTo(h) { if (P.zoomH === h) return; P.zoomH = h; zoom.innerHTML = h; zoom.classList.toggle('hide', !h); }
    function showHtml() {
      const s = P.msg.show;
      if (!s || !solo || s.k === 'chart') return '';
      const inner = Show.html(P.msg.game, s);
      const t = { slow: 1.3, relaxed: 1, brisk: 0.68 }[P.msg.opts.pace] || 1;
      return inner ? '<div class="leshow" id="skipShow" style="--t:' + t + '">' + inner + '<div class="hint">Tap to go on</div></div>' : '';
    }
    function nowLine() {
      const g = G(), ls = W.lines(g.log, g, g.logN - g.log.length).filter(l => !l.quiet);
      const l = ls[ls.length - 1];
      const p = l && g.players.find(x => x.id === l.by);
      return '<button class="lenow" data-sheet="since" style="--c:' + (p ? p.hex : '#f3c25d') + '">' + (P.msg.undone ? q(P.msg.undone) : l ? W.html(l, g) : 'The sea is going out.') + '</button>';
    }

    /* ---------------- the walk: map, what you have, your hand ---------------- */
    function walk(pr) {
      const g = G(), me = P.me;
      let h = nowLine();
      h += '<div class="lemap"><div class="in">' + mapInner(pr) + '</div></div>';
      if (!me) return h + '<div class="lecard"><div class="s">You are watching this one.</div></div>';
      const T = me.turn;
      h += '<div class="lepool">' + (T ? '<span class="big le-e-move">' + A.icon('move') + ' ' + T.move + '</span><span class="big le-e-talk">' + A.icon('talk') + ' ' + T.talk + '</span>' : '') +
        D.CK.map(c => A.glassChip(c, me.glass[c])).join('') + '<span class="dim">' + A.icon('brine', '', '#7cc4d4') + ' ' + me.brineN + '</span><span class="dim">' + A.icon('card') + ' ' + me.deckN + '</span><span class="dim">' + A.icon('grit') + ' ' + me.grit + '</span></div>';
      const acts = pr ? siteActs(pr) : '';
      if (acts) h += '<div class="leacts">' + acts + '</div>';
      const tip = tipNow(pr);
      if (tip) h += '<div class="letip"><span>' + q(tip.txt) + '</span><button data-tip="' + tip.id + '">Got it</button></div>';
      const items = useful();
      const col = { tide: g.tide, used: T ? T.used : {}, always: D.alwaysOf(me.traits) };
      h += '<div class="lehand">' + me.hand.map(c => { const K = D.CARDS[c.id]; return '<button data-item="h' + c.u + '">' + A.card(c.id, { surge: K.c ? D.surges(K.c, col) : undefined, cls: pr && !items['h' + c.u] ? 'dead' : '' }) + '</button>'; }).join('') +
        me.crew.map(x => '<button data-item="c' + x.u + '">' + A.crew(x, { surge: D.surges(D.CREW[x.id].c, col) }) + '</button>').join('') +
        me.traits.filter(x => D.TRAITS[x.id].e).map(x => '<button data-item="t' + x.id + '"><div class="le-card' + (x.used ? ' le-tired' : '') + '" style="--c:#c9b06a"><div class="le-cn">' + q(D.TRAITS[x.id].name) + '</div>' + A.eff(D.TRAITS[x.id].e) + '<div class="le-w">' + (x.used ? 'used' : 'once a ' + (D.TRAITS[x.id].when === 'turn' ? 'turn' : 'tide')) + '</div></div></button>').join('') + '</div>';
      return h;
    }
    const useful = () => { const out = {}, pr = prompt(); if (pr && pr.t === 'turn') for (const m of pr.menu) if (m.k === 'play') out[m.u] = 1; return out; };
    function tipNow(pr) {
      if (P.tips.off || !pr || !P.me) return null;
      return W.TIPS.find(t => !P.tips[t.id] && t.when(G(), P.me)) || null;
    }
    function siteActs(pr) {
      const g = G(), me = P.me, h = g.hexes[me.pos], out = [];
      if (pr.menu.some(m => m.id === 'down')) { const m = pr.menu.find(x => x.id === 'down'); out.push('<button class="btn bad" data-act="down"' + (m.ok ? '' : ' data-why="' + q(m.why) + '"') + '>Go down into the wreck</button>'); }
      if (pr.menu.some(m => m.id === 'on')) out.push('<button class="btn bad" data-act="on">Press on: ' + h.foeN + ' left</button>');
      const tr = pr.menu.filter(m => m.k === 'trade' || m.k === 'rob');
      if (tr.length) out.push('<button class="btn ghost" data-sheet="trade">Trade at the ' + q(D.SITES[h.site].name) + (tr.some(m => m.ok && m.k === 'trade') ? '' : ' · play Talk first') + '</button>');
      return out.join('');
    }
    function mapInner(pr) {
      const g = G(), me = P.me, b = A.bounds(g.slots), light = [];
      const from = g.logN - g.log.length, last = W.lines(g.log, g, from).filter(l => l.k && g.hexes[l.k]).slice(-1)[0];
      if (last && last.by !== P.meId) light.push(last.k);
      let h = A.board(g, { light });
      const btn = (k, cls, attr, inner) => { const [x, y] = A.pos(k); return '<button class="hx ' + cls + '" ' + attr + ' style="left:' + ((x - b.x) * MAP_K).toFixed(1) + 'px;top:' + ((y - b.y) * MAP_K).toFixed(1) + 'px">' + (inner || '') + '</button>'; };
      const done = {};
      if (pr && pr.t === 'turn' && me) {
        const T = me.turn;
        if (!T.landed) {
          const ways = D.paths(g.hexes, me.pos, D.walkOpts(g, me));
          for (const k of Object.keys(ways)) {
            if (k === me.pos) continue;
            const c = ways[k].cost, hx = g.hexes[k];
            if (c > T.move + 7) continue;
            const can = c <= T.move, rich = hx.site || hx.foeN;
            done[k] = 1;
            h += btn(k, can ? (D.blocks(hx) ? 'fi' : 'go') : '', rich ? 'data-hex="' + k + '"' : can ? 'data-act="go:' + k + '"' : 'data-far="' + (c - T.move) + '"', '<span>' + c + '</span>');
          }
        }
        for (const m of pr.menu) if (m.k === 'explore') {
          const s = g.slots.find(x => x.id === m.slot), near = D.slotHexes(s).filter(k => D.neighbours(me.pos).indexOf(k) >= 0)[0];
          h += btn(near, 'ex' + (m.ok ? '' : ' no'), 'data-act="' + m.id + '"' + (m.ok ? '' : ' data-why="' + q(m.why) + '"'), 'Open ' + m.cost);
        }
      }
      for (const k of Object.keys(g.hexes)) if (!done[k] && (g.hexes[k].site || g.hexes[k].foeN)) h += btn(k, '', 'data-hex="' + k + '"');
      return h;
    }
    function placeMap() {
      const el = root.querySelector('.lemap');
      if (!el) return;
      const g = G(), b = A.bounds(g.slots), inn = el.firstChild;
      inn.style.width = (b.w * MAP_K).toFixed(0) + 'px'; inn.style.height = (b.h * MAP_K).toFixed(0) + 'px';
      const who = P.me ? P.me.pos : '0,0', at = who + ':' + (g.active === P.meId);
      if (P.mapAt === at && P.scroll) { el.scrollLeft = P.scroll[0] - el.clientWidth / 2; el.scrollTop = P.scroll[1] - el.clientHeight / 2; return; }
      P.mapAt = at;
      const [x, y] = A.pos(who);
      el.scrollLeft = (x - b.x) * MAP_K - el.clientWidth / 2; el.scrollTop = (y - b.y) * MAP_K - el.clientHeight * 0.55;
    }
    function mainBar(pr) {
      const m = P.msg, g = m.game, me = P.me;
      if (!me) { setBar(''); return; }
      const undo = P.undo ? '<button class="btn ghost sm" id="undo">Take back</button>' : '';
      if (pr && pr.t === 'turn') {
        const rest = pr.menu.find(x => x.id === 'rest');
        setBar('<div class="lerow">' + undo + '<button class="btn ghost sm" data-sheet="coach">Coach</button>' + (rest && rest.ok ? '<button class="btn ghost sm" data-sheet="rest">Rest</button>' : '') + '<button class="btn" data-act="end" id="end">End turn</button></div>');
        return;
      }
      const a = g.players.find(p => p.id === g.active) || (g.prompts[0] && g.players.find(p => p.id === g.prompts[0].seat));
      const order = g.order, i = order.indexOf(g.active), next = i >= 0 && order[(i + 1) % order.length] === P.meId;
      const say = m.show && !solo ? 'Watch the telly' : a && a.id !== P.meId ? a.name + (g.fight ? ' is in a fight' : g.phase === 'watch' ? ' is choosing a watch' : ' is walking') + (next ? '. You’re up next.' : '') : 'One moment…';
      setBar('<div class="lerow">' + undo + (m.hurry && m.remote === P.meId ? '<button class="btn ghost sm" id="hurry">Play for ' + q(m.hurry.names.join(' and ')) + '</button>' : '') + '<button class="btn ghost" disabled>' + q(say) + '</button></div>');
    }

    /* ---------------- a fight ---------------- */
    function planOf(pr) { if (!P.plan || P.plan.n !== pr.n) P.plan = { n: pr.n, use: [], shield: null }; return P.plan; }
    function fight(pr) {
      const g = G(), me = P.me, ctx = pr.ctx, f = D.FOES[ctx.foe], plan = planOf(pr);
      const r = D.fightCalc(ctx, plan);
      let h = '<div class="lecard lefoe">' + A.foe(ctx.foe) + '<div><div class="t">' + q(f.name) + '</div><div class="s">' + A.icon('hull') + ' Hull <b style="color:#fff;font-size:19px">' + r.hull + '</b> &nbsp; ' + A.icon('blow') + ' Blow <b style="color:#fff;font-size:19px">' + r.blow + '</b> &nbsp; ' + A.icon('renown') + ' ' + (f.ren + (D.SWELL[ctx.swell].ren || 0)) + '</div></div></div>';
      for (const t of f.tr) h += '<div class="lecard" style="padding:6px 10px;font-size:13.5px"><b style="color:#ffb27a">' + D.TR[t].name + '</b> ' + q(D.TR[t].txt) + '</div>';
      if (Object.keys(D.SWELL[ctx.swell]).some(k => ['name', 'txt', 'n'].indexOf(k) < 0)) h += '<div class="lecard" style="padding:6px 10px;font-size:13.5px">' + A.icon('tide', '', '#7cc4d4') + ' <b>' + q(D.SWELL[ctx.swell].name) + '.</b> ' + q(D.SWELL[ctx.swell].txt) + '</div>';
      h += '<div class="lesums"><div class="lemeters"><div class="' + (r.first ? 'ok' : '') + '">' + A.icon('reach') + ' Reach<b>' + r.reach + '</b>' + r.hull + ' ends it first</div><div class="' + (r.guard >= r.blow || r.first ? 'ok' : '') + '">' + A.icon('guard') + ' Guard<b>' + r.guard + '</b>of ' + r.blow + '</div><div class="' + (r.win ? 'ok' : '') + '">' + A.icon('strike') + ' With Strike<b>' + (r.reach + r.strike) + '</b>of ' + r.hull + '</div></div>';
      h += '<div class="leverdict ' + (r.win ? 'win' : '') + '">' + (r.win ? (r.first ? 'Down before it strikes' : 'You beat it') : 'Not enough: ' + (r.hull - r.reach - r.strike) + ' short') + (r.brine ? ', for ' + W.pl(r.brine + r.venom, 'Brine', 'Brine') : ', and you stay dry') + (r.steal ? ', and it takes a glass' : '') + '</div></div>';
      const tip = tipNow(pr);
      if (tip) h += '<div class="letip"><span>' + q(tip.txt) + '</span><button data-tip="' + tip.id + '">Got it</button></div>';
      if (r.dmg > 0 || plan.shield != null) {
        const xs = me.crew.filter(x => !x.hurt);
        if (xs.length && f.tr.indexOf('lull') < 0) h += '<div class="leseg">' + xs.map(x => '<button data-shield="' + x.u + '" class="' + (String(plan.shield) === String(x.u) ? 'on' : '') + '">' + q(D.CREW[x.id].name) + ' take ' + D.CREW[x.id].tough + '</button>').join('') + '</div>';
      }
      /* What each choice would give right now, with everything already tapped. */
      const used = Object.assign({}, r.used || ctx.used), sw = D.SWELL[ctx.swell];
      for (const it of ctx.items) {
        if (it.kind === 'crew' && f.tr.indexOf('lull') >= 0) continue;
        const at = plan.use.findIndex(s => s.u === it.u), step = at >= 0 ? r.steps[at] : null;
        const sg = D.surges(it.c, { tide: ctx.tide, used, always: ctx.always, surge: sw.surge });
        const btns = D.modesOf(it).map(m => {
          const sel = step && step.m === m;
          const e = sel ? step.e : D.effect(it, m, sg);
          if (!e || !D.FIGHT.some(k => e[k] || (D.effect(it, m, true) || {})[k])) return '';
          return '<button data-use="' + q(it.u) + '" data-m="' + m + '" class="' + (sel ? 'sel' : '') + '">' + (m === 'b' ? 'Break ' : '') + A.eff(e) + '</button>';
        }).join('');
        if (!btns) continue;
        const gl = step && it.c && step.m !== 'w' && step.m !== 'b' && (step.g || (!step.surge && ctx.glass[it.c] - (r.spent[it.c] || 0) > 0)) ? '<button data-glass="' + q(it.u) + '" class="' + (step.g ? 'sel' : '') + '">' + A.icon('glass', '', step.g ? '#1c1406' : D.COLOURS[it.c].hex) + '</button>' : '';
        h += '<div class="leitem' + (at >= 0 ? ' on' : '') + '" style="--c:' + A.colHex(it.c) + '"><div class="n">' + (at >= 0 ? (at + 1) + '. ' : '') + q(it.name) + '<small>' + (step && step.surge ? 'surging' : it.kind === 'crew' ? 'crew' : it.kind === 'trait' ? 'trait' : it.c ? D.COLOURS[it.c].name : 'relic') + '</small></div>' + gl + btns + '</div>';
      }
      const grab = f.tr.indexOf('grab') >= 0 ? 2 : 1;
      setBar('<div class="lerow"><button class="btn ghost sm" id="back">Fall back · ' + grab + '</button><button class="btn ghost sm" data-sheet="coach">Coach</button><button class="btn' + (r.win ? '' : ' bad') + '" id="fight">' + (r.win ? 'Fight' : 'Fight anyway') + '</button></div>');
      return h;
    }

    /* ---------------- choosing ---------------- */
    function picker(pr) {
      const g = G();
      let h = nowLine() + '<div class="lecard"><div class="t">' + q(pr.why) + '</div>';
      if (pr.what === 'watch') h += '<div class="s">' + (g.flood ? 'Flood' : 'Ebb') + ' tide, and ' + D.COLOURS[g.tide].name + ' surges. The number is the order you walk in.</div></div>' +
        Object.keys(D.WATCHES).map(w => { const x = D.WATCHES[w], by = g.watches[w] && g.players.find(p => p.id === g.watches[w]); return by ? '<div class="lewatch" style="opacity:.5"><i>' + x.n + '</i><span><b>' + q(x.name) + '</b>' + q(by.name) + ' has it</span></div>' : '<button class="lewatch' + (P.pick === w ? ' sel' : '') + '" data-pick="' + w + '"><i>' + x.n + '</i><span><b>' + q(x.name) + '</b>' + q(x.txt) + '</span></button>'; }).join('');
      else if (pr.what === 'trait') h += '<div class="s">Level ' + P.me.lvl + '. It is yours for the rest of the game.</div></div>' + pr.ids.map(id => { const t = D.TRAITS[id]; return '<button class="lewatch' + (P.pick === id ? ' sel' : '') + '" data-pick="' + id + '"><span><b>' + q(t.name) + '</b>' + (t.e ? A.eff(t.e) + ' once a ' + (t.when === 'turn' ? 'turn' : 'tide') + '<small style="display:block">' + q(cap1(W.eff(t.e))) + '</small>' : 'Always on. ' + q(t.txt)) + '</span></button>'; }).join('');
      else h += '<div class="s">It goes on top of your deck, so you will draw it next. The left number is plain, the right is surging.</div></div><div class="lepick">' + pr.ids.map((id, k) => '<button data-pick="' + id + '" class="' + (P.pick === id ? 'sel' : '') + '">' + A.card(pr.cards[k]) + '</button>').join('') + '</div>';
      setBar('<div class="lerow"><button class="btn ghost sm" data-sheet="coach">Coach</button><button class="btn" id="pickGo"' + (P.pick ? '' : ' disabled') + '>' + (P.pick ? 'Take it' : 'Choose one') + '</button></div>');
      return h;
    }

    /* ---------------- sheets ---------------- */
    function sheetHtml(pr) {
      const s = P.sheet, g = G(), me = P.me;
      let h = '';
      if (s.k === 'item' && me) {
        const items = D.itemsOf(me), it = items.find(x => x.u === s.u);
        const nm = s.u[0] === 't' ? D.TRAITS[s.u.slice(1)].name : it ? it.name : 'Brine';
        h = '<div class="t">' + q(nm) + '</div>';
        if (!it) h += '<div class="s">' + (s.u[0] === 'h' ? 'You cannot play Brine. It drips out of your hand when your turn ends, but stays in your deck until you lose it: rest, a spring, a fire, or a card that dries you out.' : 'Used, or not fit to help just now.') + '</div>';
        else {
          const ms = pr && pr.t === 'turn' ? pr.menu.filter(m => m.k === 'play' && m.u === s.u) : [];
          h += it.c ? '<div class="s">' + D.COLOURS[it.c].name + '. ' + (D.surges(it.c, { tide: g.tide, used: me.turn ? me.turn.used : {}, always: D.alwaysOf(me.traits) }) ? 'It surges now.' : 'Plain now. It surges after another ' + D.COLOURS[it.c].name + ' card, or for a piece of glass.') + '</div>' : '';
          h += ms.map(m => '<button class="btn leuse' + (m.m === 'w' ? ' ghost' : '') + '" data-act="' + q(m.id) + '"><span>' + A.eff(m.e) + '</span><small>' + (m.m === 'b' ? 'break it for good' : m.m === 'w' ? 'its wake' : m.g ? 'spend 1 ' + D.COLOURS[it.c].name + ' glass' : m.surge && it.c ? 'surging' : '') + '</small></button>').join('');
          const fight = D.modesOf(it).map(m => D.effect(it, m, false)).filter(e => D.FIGHT.some(k => e[k]));
          if (fight.length) h += '<div class="s">In a fight: ' + D.modesOf(it).filter(m => D.FIGHT.some(k => D.effect(it, m, false)[k])).map(m => A.eff(D.effect(it, m, false)) + (m !== 'w' && m !== 'b' && it.c ? ' (' + A.eff(D.effect(it, m, true)) + ')' : '')).join(' or ') + '</div>';
          if (!ms.length) h += '<div class="s">' + (pr ? 'Nothing it does helps outside a fight.' : 'Hold it until your turn.') + '</div>';
        }
      } else if (s.k === 'hex') {
        const hx = g.hexes[s.id], S = hx.site && D.SITES[hx.site], T = D.TERRAIN[hx.t];
        const b = hx.bell != null ? g.bells[hx.bell] : null, own = hx.owner && g.players.find(p => p.id === hx.owner);
        h = '<div class="t">' + q(b ? b.name : S ? S.name : hx.foe ? D.FOES[hx.foe].name : T.name) + '</div>';
        if (S) h += '<div class="s">' + q(S.txt) + (hx.col ? ' This one is ' + D.COLOURS[hx.col].name + '.' : '') + (own ? ' ' + q(own.name) + ' holds it.' : '') + (hx.robbed ? ' Already robbed.' : '') + (hx.done && hx.site === 'wreck' ? ' Already cleared.' : '') + (b && b.rung ? ' It has been rung.' : '') + '</div>';
        if (hx.foeN) {
          const f = hx.foe && D.FOES[hx.foe], av = D.FAMAVG[hx.fam];
          h += '<div class="lecard lefoe" style="margin:6px 0">' + A.foe(hx.foe, hx.fam) + '<div>' + (f ? '<b>' + q(f.name) + '</b><div class="s">Hull <b>' + f.hull + '</b> · Blow <b>' + f.blow + '</b> · Renown ' + f.ren + '</div>' + f.tr.map(t => '<div class="s"><b>' + D.TR[t].name + '</b> ' + q(D.TR[t].txt) + '</div>').join('')
            : '<b>Nobody knows</b><div class="s">' + q(D.FAM[hx.fam].name) + 's here are usually about Hull ' + Math.round(av.hull) + ', Blow ' + Math.round(av.blow) + '.</div>') + (hx.foeN > 1 ? '<div class="s">' + hx.foeN + ' of them, one at a time.</div>' : '') + '</div></div>';
        }
        const go = pr && pr.t === 'turn' && pr.menu.find(m => m.id === 'go:' + s.id);
        if (go) h += '<button class="btn' + (go.fight ? ' bad' : '') + '" data-act="' + go.id + '">' + (go.fight ? 'Go and fight it' : 'Walk there') + ': ' + go.cost + ' Move</button>';
        else if (pr && pr.t === 'turn' && !me.turn.landed && s.id !== me.pos) { const w = D.paths(g.hexes, me.pos, D.walkOpts(g, me))[s.id]; if (w) h += '<div class="s"><b>' + (w.cost - me.turn.move) + ' more Move</b> to get there.</div>'; }
      } else if (s.k === 'trade' && pr && pr.t === 'turn') {
        const tr = pr.menu.filter(m => m.k === 'trade' || m.k === 'rob'), hx = g.hexes[me.pos];
        const stand = D.standingTalk(me.standing), known = me.traits.some(x => x.id === 'knownface') ? 2 : 0;
        h = '<div class="t">' + q(D.SITES[hx.site].name) + '</div><div class="s">You have <b>' + me.turn.talk + ' Talk</b>' + (me.turn.landed ? '' : ', and ' + (stand + known >= 0 ? '+' : '') + (stand + known) + ' for your Standing here') + '. Berths: ' + me.crew.length + ' of ' + me.berths + ' taken. Trading ends your walking for this turn.</div>';
        for (const m of tr) {
          const off = m.ok ? '' : ' data-why="' + q(m.why) + '"';
          if (m.k === 'rob') h += '<button class="btn bad" data-two="rob">Rob them: 2 glass and a card, 2 Standing lost</button>';
          else if (m.id === 'dry') h += '<button class="btn ghost leuse" data-act="dry"' + off + '><span>Dry out: lose 1 Brine</span><small>' + m.cost + ' Talk</small></button>';
          else h += '<div style="display:grid;grid-template-columns:1fr 104px;gap:8px;margin-top:8px;font-size:13.5px">' + (m.crew ? A.crew(m.crew) : A.card(m.card)) + '<button class="btn' + (m.ok ? '' : ' ghost') + '" style="margin:0;font-size:14px" data-act="' + q(m.id) + '"' + off + '>' + (m.crew ? 'Sign on' : 'Learn') + '<br><small>' + m.cost + ' Talk' + (m.full ? '<br>one must go' : '') + '</small></button></div>';
        }
      } else if (s.k === 'coach') {
        const c = P.coach && pr && P.coach.n === pr.n ? P.coach : null;
        h = '<div class="t">The coach</div><div class="s">' + (c ? q(c.text) : 'Thinking…') + '</div><div class="s" style="font-size:12.5px">A house captain, looking at what you can see and nothing more.</div>' + (c ? '<button class="btn" id="coachGo">Do that for me</button>' : '');
      } else if (s.k === 'rest') {
        h = '<div class="t">Rest</div><div class="s">Your whole turn. Lose up to ' + D.REST.heal + ' Brine, shuffle your discard into your deck, and draw ' + D.REST.extra + ' more than usual for next turn.</div><button class="btn" data-act="rest">Rest this turn</button>';
      } else if (s.k === 'since') {
        const ls = W.lines(g.log, g, g.logN - g.log.length).filter(l => !l.quiet), mine = P.lastTurnLog;
        const list = ls.filter(l => l.i >= mine).slice(-14);
        h = '<div class="t">Since your last turn</div><div class="lelog">' + (list.length ? list : ls.slice(-6)).map(l => '<div>' + W.html(l, g) + '</div>').join('') + '</div>';
      }
      return '<div class="leveil" data-close="1"></div><div class="lesheet">' + h + '<button class="btn ghost" data-close="1">Close</button></div>';
    }

    /* ---------------- the captains, the rows, the log ---------------- */
    function captains() {
      const g = G();
      const order = g.players.slice().sort((a, b) => (b.id === P.meId) - (a.id === P.meId));
      let h = '';
      for (const p of order) {
        const me = p.id === P.meId ? P.me : null;
        h += '<div class="lecard" style="border-left:5px solid ' + p.hex + '"><div class="lewho">' + A.captain(p.captain) + '<div><b>' + q(p.name) + '</b><div class="s">' + q(D.CAPTAINS[p.captain].name) + (p.bot ? ' · house ' + p.level : '') + (p.watch ? ' · watch ' + D.WATCHES[p.watch].n : '') + '</div></div><div class="r"><b>' + p.renown + '</b>level ' + p.lvl + (p.next ? ', next at ' + p.next : '') + '</div></div>' +
          '<div class="lewrap"><span>' + A.icon('card') + ' ' + p.handN + ' in hand of ' + p.handSize + '</span><span>' + A.icon('grit') + ' Grit ' + p.grit + '</span><span>' + A.icon('brine', '', '#7cc4d4') + ' ' + p.brineN + ' Brine</span><span>' + A.icon('standing') + ' Standing ' + (p.standing > 0 ? '+' : '') + p.standing + '</span><span>' + A.icon('pennant', '', p.hex) + ' ' + W.pl(p.forts, 'fort') + ', ' + W.pl(p.lamps, 'lamp') + '</span><span>' + A.icon('renown', '', '#ffd76a') + ' ' + p.guards + ' Bellguard</span>' + D.CK.map(c => A.glassChip(c, p.glass[c])).join('') + '</div>' +
          '<div class="s">Crew, ' + p.crew.length + ' of ' + W.pl(p.berths, 'berth') + '</div>' + (p.crew.length ? '<div class="legrid">' + p.crew.map(x => A.crew(x)).join('') + '</div>' : '') +
          (p.traits.length ? '<div class="s">' + p.traits.map(x => '<b>' + q(D.TRAITS[x.id].name) + '</b> ' + (D.TRAITS[x.id].e ? A.eff(D.TRAITS[x.id].e) + (x.used ? ' (used)' : '') : 'Always on. ' + q(D.TRAITS[x.id].txt))).join('<br>') + '</div>' : '') +
          (p.learnt.length + p.relics.length ? '<div class="s">Learnt: ' + q(p.learnt.concat(p.relics).map(W.CN).join(', ')) + '</div>' : '') +
          (me ? '<div class="s">Still in your deck: ' + q(tally(me.deckList)) + '</div>' : '') + '</div>';
      }
      h += '<div class="lecard"><div class="t">Bells</div><div class="s">' + (g.bells.length ? g.bells.map(b => q(b.name) + ': ' + (b.rung ? 'rung by ' + q(g.players.find(p => p.id === b.rung).name) : b.left + ' still on guard')).join('<br>') : 'None found yet.') + (g.bells.length < g.bellN ? '<br>' + (g.bellN - g.bells.length) + ' still to find, past the shelf.' : '') + '</div></div>';
      h += '<div class="lecard"><div class="t">Skills to learn</div><div class="legrid">' + g.row.map(s => A.card(s.id)).join('') + '</div></div><div class="lecard"><div class="t">Crew looking for work</div><div class="legrid">' + g.crewRow.map(s => '<div>' + A.crew(s.id, { cost: 1 }) + '<div class="s" style="font-size:11px">at ' + D.CREW[s.id].at.map(x => D.SITES[x].name).join(', ') + '</div></div>').join('') + '</div></div>';
      return h;
    }
    function tally(ids) { const n = {}; for (const i of ids) n[i] = (n[i] || 0) + 1; return Object.keys(n).map(i => D.CARDS[i].name + (n[i] > 1 ? ' ×' + n[i] : '')).join(', ') || 'nothing'; }
    function logTab() {
      const g = G();
      return '<div class="lecard lelog">' + W.lines(g.log, g, g.logN - g.log.length).filter(l => !l.quiet).slice(-40).reverse().map(l => '<div class="' + (l.turn ? 'turn' : '') + '">' + W.html(l, g) + '</div>').join('') + '</div>';
    }

    /* ---------------- the tide's cards, the lobby, the end ---------------- */
    function tableCard() {
      const m = P.msg, t = m.table, done = t.done.indexOf(P.meId) >= 0, mine = t.waiting.indexOf(P.meId) >= 0;
      root.innerHTML = '<div class="le"><div class="lecard">' + W.holdCard(m.game) + '</div></div>';
      const left = t.waiting.map(id => { const p = m.game.players.find(x => x.id === id); return p ? p.name : '?'; }).join(', ');
      setBar(mine ? '<button class="btn" id="cont" data-id="' + t.id + '">Continue</button>' : '<div class="lerow"><button class="btn ghost" disabled>Waiting for ' + q(left || 'the table') + '</button>' + (done && t.grace ? '<button class="btn sm" id="nowait">Don’t wait</button>' : '') + '</div>');
    }
    const seg = (key, list, cur) => '<div class="leseg">' + list.map(x => '<button data-opt="' + key + '" data-v="' + x[0] + '" class="' + (String(x[0]) === String(cur) ? 'on' : '') + '">' + x[1] + '</button>').join('') + '</div>';
    function lobby() {
      const m = P.msg, L = m.lobby, O = L.opts, host = m.remote === P.meId;
      const mine = L.seated.find(s => s.id === P.meId);
      let h = '<div class="le">' + (o.lobbyTop ? o.lobbyTop() : '');
      if (mine) h += '<div class="lecard"><div class="t">Your captain</div><div class="lecaps">' + D.CAPS.map(c => { const C = D.CAPTAINS[c], by = L.seated.find(s => s.captain === c && s.chose && s.id !== P.meId); return '<button data-cap="' + c + '" style="--c:' + C.hex + '" class="' + (mine.captain === c ? 'on' : '') + (by ? ' gone' : '') + '">' + A.captain(c) + '<b>' + q(C.name) + '</b>' + q(by ? 'Taken by ' + by.name : C.trade) + '</button>'; }).join('') + '</div><div class="s">' + q(D.CAPTAINS[mine.captain].line) + ' Brings ' + Object.values(D.CAPTAINS[mine.captain].swap).map(W.CN).join(' and ') + '.</div></div>';
      else h += '<div class="lecard"><div class="t">The table is full</div><div class="s">You can watch this one from here.</div></div>';
      if (host) {
        const hn = []; for (let k = L.minHouse; k <= Math.min(3, L.maxHouse); k++) hn.push([k, k === 0 ? 'None' : String(k)]);
        h += '<div class="lecard"><div class="t">How to play it</div>' + seg('mode', [['rivals', 'As rivals'], ['together', 'Together']], O.mode) + '<div class="s">' + (O.mode === 'together' ? 'Ring every bell before the last tide ends. Everyone wins, or nobody does.' : 'Most points when the sea comes back.') + '</div>' +
          '<div class="s">House captains</div>' + seg('house', hn, L.houseN) + (L.house.length ? '<div class="s">How well they play</div>' + seg('level', [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']], O.level) : '') +
          '<div class="s">Length</div>' + seg('tides', [[4, 'Four tides'], [6, 'Six tides']], O.tides) + '<div class="s">Pace</div>' + seg('pace', [['slow', 'Slow'], ['relaxed', 'Relaxed'], ['brisk', 'Brisk']], O.pace) + '</div>';
      } else h += '<div class="lecard"><div class="s">' + q((L.seated[0] || { name: 'The first phone' }).name) + ' sets up the game and starts it.</div></div>';
      if (!solo && o.soloUrl) h += '<div class="lecard"><div class="s">Telly busy? <a style="color:#f3c25d" href="' + o.soloUrl + '">Play on this phone alone</a>.</div></div>';
      root.innerHTML = h + '</div>';
      setBar(host ? '<button class="btn" id="go">' + (L.seated.length + L.house.length > 1 ? 'Climb down the sea wall' : 'Walk out alone') + '</button>' : '');
    }
    function over() {
      const m = P.msg, g = m.game, R = g.result, stage = m.finale ? m.finale.stage : 'table';
      if (!R || (stage !== 'table' && stage !== 'winner')) { root.innerHTML = '<div class="le"><div class="lecard"><div class="t">The sea comes back</div><div class="s">' + q(m.finale && m.finale.label ? m.finale.label : 'Counting what everyone brought home.') + '</div></div></div>'; setBar(''); return; }
      const me = R.rows.find(r => r.id === P.meId), rows = R.rows.slice().sort((a, b) => a.place - b.place);
      const head = R.mode === 'together' ? (R.all ? 'Every bell is rung' : 'The sea was quicker') : me && me.won ? 'You win' : R.name + ' wins';
      root.innerHTML = '<div class="le"><div class="lecard"' + (me && me.won ? ' style="border-color:#ffd76a"' : '') + '><div class="t" style="font-size:25px;color:#ffd76a">' + q(head) + '</div><div class="s">' + (R.mode === 'together' ? R.rung + ' of ' + R.bells + ' bells, and ' + R.total + ' points between you.' : 'After ' + W.pl(R.tide, 'tide') + ', with ' + R.rung + ' of ' + R.bells + ' bells rung.') + (R.tiebreak ? ' Level on points: the Bellguard beaten decided it.' : '') + '</div></div>' +
        rows.map(r => '<div class="lecard" style="border-left:5px solid ' + r.hex + '"><div class="lewho">' + A.captain(r.captain) + '<div><b>' + (R.mode === 'rivals' ? r.place + '. ' : '') + q(r.name) + '</b></div><div class="r"><b>' + r.total + '</b>points</div></div><div class="s">' + D.SCORE.filter(x => r.parts[x.key]).map(x => x.label + ' ' + r.parts[x.key]).join(' · ') + '</div></div>').join('') +
        (m.pay && !m.solo ? '<div class="lecard"><div class="s">' + m.pay.filter(p => !p.bot).map(p => q(p.name) + ' banks £' + p.winnings.toLocaleString('en-GB')).join('<br>') + '</div></div>' : '') + '</div>';
      setBar(m.remote === P.meId && stage === 'table' ? '<button class="btn" id="again">' + (solo ? 'Walk out again' : 'Back to the lobby') + '</button>' : '');
    }

    /* ================================================================
       Taps. One listener each on the page, the bar and the overlay.
       ================================================================ */
    function tap(ev) {
      const t = ev.target.closest ? ev.target.closest('button,a,[data-close],#skipShow') : ev.target;
      if (!t || t.tagName === 'A' || t.disabled) return;
      if (now() < P.lockUntil) return;
      const d = t.dataset, pr = prompt();
      if (t.id === 'skipShow') { o.send({ t: 'skip' }); return; }
      if (d.close) { P.sheet = null; render(); return; }
      if (d.why) { flash(d.why); return; }
      if (d.tab) { P.tab = d.tab; P.sheet = null; render(); if (o.scrollTop) o.scrollTop(); return; }
      if (d.sheet) { P.sheet = { k: d.sheet }; if (d.sheet === 'coach' && !(P.coach && pr && P.coach.n === pr.n)) o.send({ t: 'coach' }); render(); return; }
      if (d.item) { P.sheet = { k: 'item', u: d.item }; render(); return; }
      if (d.hex) { P.sheet = { k: 'hex', id: d.hex }; render(); return; }
      if (d.far) { flash('You need ' + d.far + ' more Move to get there. Tap a card to play it.'); return; }
      if (d.tip) { P.tips[d.tip] = 1; try { localStorage.setItem('le.tips', JSON.stringify(P.tips)); } catch (e) { /* private browsing */ } render(); return; }
      if (d.two) { if (d.armed !== '1') { d.armed = '1'; t.textContent = 'Tap again to rob them'; return; } send({ t: 'turn', id: d.two }); return; }
      if (d.act === 'end' && pr) {
        /* The step people forget: Move in hand and somewhere to go. */
        const T = P.me.turn;
        if (!T.landed && T.move >= 2 && d.armed !== '1') { d.armed = '1'; t.textContent = 'Waste ' + T.move + ' Move?'; return; }
        send({ t: 'turn', id: 'end' }); return;
      }
      if (d.act) { send({ t: 'turn', id: d.act }); return; }
      if (d.use && pr && pr.t === 'fight') {
        const plan = planOf(pr), i = plan.use.findIndex(s => s.u === d.use), m = d.m === 'w' || d.m === 'b' ? d.m : +d.m;
        if (i >= 0 && plan.use[i].m === m) plan.use.splice(i, 1); else if (i >= 0) plan.use[i] = { u: d.use, m, g: 0 }; else plan.use.push({ u: d.use, m, g: 0 });
        render(); return;
      }
      if (d.glass && pr) { const s = planOf(pr).use.find(x => x.u === d.glass); s.g = s.g ? 0 : 1; render(); return; }
      if (d.shield && pr) { const plan = planOf(pr); plan.shield = String(plan.shield) === d.shield ? null : d.shield; render(); return; }
      if (d.pick) { P.pick = d.pick; render(); return; }
      if (d.opt) { o.send({ t: 'opt', key: d.opt, value: d.v }); return; }
      if (d.cap) { o.send({ t: 'captain', id: d.cap }); return; }
      if (t.id === 'fight' && pr) { const p = planOf(pr); send({ t: 'fight', use: p.use, shield: p.shield }); return; }
      if (t.id === 'back' && pr) { if (d.armed !== '1') { d.armed = '1'; t.textContent = 'Sure?'; return; } send({ t: 'fight', back: true }); return; }
      if (t.id === 'pickGo' && P.pick) { const id = P.pick; P.pick = null; send({ t: 'pick', id }); return; }
      if (t.id === 'coachGo' && P.coach && pr) {
        const a = P.coach.a;
        P.sheet = null;
        if (a.t === 'fight' && !a.back) { P.plan = { n: pr.n, use: a.use.slice(), shield: a.shield }; render(); return; }
        if (a.t === 'pick') { P.pick = a.id; render(); return; }
        send(a.t === 'turn' ? { t: 'turn', id: a.id } : { t: 'fight', back: true }); return;
      }
      if (t.id === 'cont') { o.send({ t: 'cont', id: d.id }); return; }
      const bare = { undo: 'undo', hurry: 'hurry', nowait: 'nowait', go: 'start', again: 'again' }[t.id];
      if (bare) o.send({ t: bare });
    }
    for (const el of [root, bar, zoom]) el.addEventListener('click', tap);
    return API;
  }

  const Phone = { VERSION, STYLES, create };
  if (node) module.exports = Phone; else root.LePhone = Phone;
})(typeof window !== 'undefined' ? window : this);
