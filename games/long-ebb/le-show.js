'use strict';
/* The Long Ebb — the moments that are shown: a foe met, a clash, a bell rung.
 * One drawing for the telly and for a phone playing alone. The fight was
 * settled before any of this starts: it is told in the order the rules take it
 * (Reach, the Blow against your Guard, then Strike) and the verdict lands last.
 *
 * Sizes are in em, so the page that shows it sets one font size. The beats are
 * CSS delays multiplied by --t (1 = the relaxed pace), so nothing in the
 * markup depends on the clock.
 *
 * The scene is a 16:9 stage. From the back, the layers are: the place, the
 * haze, the foe, the captain, the sparks, the water, the verdict. Every figure
 * stands in a layer the size of the whole stage, so a move is a fraction of the
 * stage and one move can be put inside another. All of it was baked through one
 * camera (bakery/stage.py); art-list.js holds where each figure stands. If a
 * figure's picture will not load, the drawn pair take the stage instead.
 */
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const D = node ? require('./le-data.js') : root.LeData;
  const W = node ? require('./le-words.js') : root.LeWords;
  const A = node ? require('./le-art.js') : root.LeArt;
  const VERSION = 1;
  const esc = W.esc;
  const beat = s => ' style="animation-delay:calc(var(--t,1)*' + s + 's)"';

  const traits = f => (f.tr.length ? '<div class="ls-tr">' + f.tr.map(t => '<span><b>' + D.TR[t].name + '</b> ' + esc(D.TR[t].txt) + '</span>').join('') + '</div>' : '');
  const stats = (hull, blow) => '<div class="ls-st"><span>' + A.icon('hull') + ' Hull <b>' + hull + '</b></span><span>' + A.icon('blow') + ' Blow <b>' + blow + '</b></span></div>';

  /* ---------------- the stage ---------------- */
  const PLACE = { fort: 'fort', lamp: 'lamp', wreck: 'wreck', bell: 'bell' };
  const BELL_ART = ['margery', 'anne', 'dorrin', 'hob'];
  const pct = r => 'left:' + r[0] + '%;top:' + r[1] + '%;width:' + r[2] + '%;height:' + r[3] + '%';
  /* moves: [keyframes, seconds it takes, when (in beats)], the last one innermost */
  const nest = (inner, moves) => moves.reduceRight((h, m) => '<i class="ls-ly" style="animation:' + m[0] + ' ' + m[1] + 's ease-out calc(var(--t,1)*' + m[2] + 's) both">' + h + '</i>', inner);
  function figure(kind, id, moves) {
    const r = A.list()[kind][id], w = Math.min(38, r[2] * 0.92), cx = r[0] + r[2] / 2;
    return nest('<i class="ls-shadow" style="' + pct([(cx - w / 2).toFixed(2), (r[1] + r[3] - 4.2).toFixed(2), w.toFixed(2), 6.5]) + '"></i><i class="ls-ly ls-breath">' + A.img(kind + '-' + id, 'ls-im', pct(r)) + '</i>', moves);
  }
  const spark = (at, side) => '<i class="ls-spark ls-' + side + '"' + beat(at) + '></i>';
  function scene(pub, cap, foeId, site, o) {
    const drawn = '<div class="ls-vs ls-ly' + '"><div class="ls-me">' + A.capSvg(cap, 'le-cap') + '</div><div class="ls-foe">' + A.foeSvg(foeId, null, 'le-foe') + '</div></div>';
    if (!A.has('me', cap) || !A.has('foe', foeId)) return '<div class="ls-scene le-pic le-gone"><div class="le-drawn">' + drawn + '</div>' + (o.over || '') + '</div>';
    const pl = PLACE[site] || 'open';
    return '<div class="ls-scene le-pic' + (pub.flood ? ' ls-flood' : '') + '"><div class="ls-stage le-img">' + (A.has('place', pl) ? A.img('place-' + pl, 'ls-bg') : '') + '<i class="ls-haze ls-ly"></i>' +
      figure('foe', foeId, o.foe || []) + figure('me', cap, o.me || []) + (o.sparks || '') + (pub.flood ? '<i class="ls-water"></i>' : '') + '</div><div class="le-drawn">' + drawn + '</div>' + (o.over || '') + '</div>';
  }
  const BELL_SVG = '<svg class="ls-bell" viewBox="-40 -44 80 80"><g class="ls-swing"><path d="M0-34c20 0 24 18 26 34l8 13h-68l8-13c2-16 6-34 26-34z" fill="#ffd76a" stroke="#0c1418" stroke-width="3"/><circle cx="0" cy="19" r="7" fill="#5a4a26" stroke="#0c1418" stroke-width="2"/></g></svg>';
  function bellScene(name) {
    const id = BELL_ART[D.BELL_NAMES.indexOf(name)], drawn = '<div class="ls-vs ls-ly">' + BELL_SVG + '</div>';
    if (!A.has('bell', id) || !A.has('place', 'bellframe')) return '<div class="ls-scene le-pic le-gone"><div class="le-drawn">' + drawn + '</div></div>';
    const L = A.list(), r = L.bell[id], mid = (r[1] + r[3] * 0.62).toFixed(1);
    const ring = k => '<i class="ls-ring" style="top:' + mid + '%;animation-delay:' + k * 0.75 + 's"></i>';
    return '<div class="ls-scene le-pic"><div class="ls-stage le-img">' + A.img('place-bellframe', 'ls-bg') + '<i class="ls-glow" style="top:' + mid + '%"></i>' + ring(0) + ring(1) + ring(2) +
      '<i class="ls-ly ls-toll" style="transform-origin:' + L.hang[0] + '% ' + L.hang[1] + '%">' + A.img('bell-' + id, 'ls-im', pct(r)) + '</i></div><div class="le-drawn">' + drawn + '</div></div>';
  }
  const swell = id => '<div class="ls-sw">' + A.icon('tide') + ' <b>' + esc(D.SWELL[id].name) + '</b> ' + esc(D.SWELL[id].txt) + '</div>';
  function html(pub, show) {
    const F = pub.fight;
    if (show.k === 'bell') {
      const p = pub.players.find(x => x.id === show.by);
      return '<div class="ls ls-bellbox">' + bellScene(show.name) +
        '<div class="ls-body"><div class="ls-big">' + esc(show.name) + '</div><div class="ls-sub"><b style="color:' + esc(p.hex) + '">' + esc(p.name) + '</b> rings a bell nobody living has heard.</div><div class="ls-sub">' + pub.bells.filter(b => b.rung).length + ' of ' + pub.bellN + ' rung</div></div></div>';
    }
    if (!F) return '';
    const p = pub.players.find(x => x.id === F.by), f = D.FOES[F.foe], sw = D.SWELL[F.swell];
    const where = F.site ? D.SITES[F.site].name : 'Open seabed';
    if (show.k === 'meet') return '<div class="ls">' + scene(pub, p.captain, F.foe, F.site, { me: [['lsEnterL', 0.6, 0]], foe: [['lsEnterR', 0.8, 0.15]] }) +
      '<div class="ls-body"><div class="ls-top"><b style="color:' + esc(p.hex) + '">' + esc(p.name) + '</b> meets <b>' + esc(W.the(F.foe)) + '</b><small>' + esc(where) + (F.left > 1 ? ' · ' + F.left + ' to beat here' : '') + '</small></div>' + stats(f.hull, f.blow) + traits(f) + swell(F.swell) + '</div></div>';
    if (show.k !== 'clash' || !F.r) return '';
    const r = F.r, half = n => Math.max(4, Math.min(100, Math.round(100 * n / Math.max(r.hull, 1))));
    const used = k => r.steps.filter(s => s.e[k]).map(s => '<em class="' + (s.surge ? 'sg' : '') + '">' + esc(W.CN(s.id)) + '</em>').join('');
    const row = (k, label, n, at, w) => '<div class="ls-row ls-' + k + '"' + beat(at) + '><span class="ls-l">' + A.icon(k) + label + '</span><span class="ls-bar"><i style="width:' + w + '%;animation-delay:calc(var(--t,1)*' + (at + 0.2) + 's)"></i></span><b class="ls-n">' + n + '</b><span class="ls-used">' + used(k) + '</span></div>';
    const hit = r.first ? '<div class="ls-hit ok"' + beat(1.5) + '>Down before it can strike.</div>'
      : '<div class="ls-hit ' + (r.brine ? 'bad' : 'ok') + '"' + beat(2.1) + '>Blow ' + r.blow + ' against Guard ' + r.guard + ': ' + (r.brine ? '<b>' + r.brine + ' Brine</b>' : r.shield != null ? 'the crew take it' : '<b>dry</b>') + '</div>';
    /* Who moves, and when: the same beats as the bars underneath. */
    const end = r.first ? 2.2 : 3.8, me = [], foe = [];
    let sparks = '';
    if (r.reach > 0) { me.push(['lsLungeR', 0.6, 0.35]); foe.push(['lsFlinchR', 0.5, 0.6]); sparks += spark(0.6, 'foe'); }
    if (!r.first) {
      foe.push(['lsLungeL', 0.6, 1.85]); sparks += spark(2.1, r.brine ? 'me' : 'dry');
      if (r.brine) me.push(['lsFlinchL', 0.5, 2.1]);
      if (r.strike > 0) { me.push(['lsLungeR', 0.6, 2.95]); foe.push(['lsFlinchR', 0.5, 3.2]); sparks += spark(3.2, 'foe'); }
    }
    if (r.win) foe.unshift(['lsFall', 0.9, end]); else me.unshift(['lsBack', 0.8, end]);
    return '<div class="ls ls-clash ' + (r.win ? 'won' : 'lost') + '">' +
      scene(pub, p.captain, F.foe, F.site, { me, foe, sparks, over: '<div class="ls-verdict"' + beat(end) + '>' + (r.win ? 'Beaten' : 'Thrown back') + '</div>' }) +
      '<div class="ls-body"><div class="ls-names"><div class="ls-nm" style="color:' + esc(p.hex) + '">' + esc(p.name) + '</div><div><div class="ls-nm">' + esc(f.name) + '</div>' + stats(r.hull, r.blow) + '</div></div><div class="ls-rows">' +
      row('reach', 'Reach', r.reach, 0.3, half(r.reach)) + (r.first ? '' : row('guard', 'Guard', r.guard, 1.3, Math.max(4, Math.min(100, Math.round(100 * r.guard / Math.max(1, r.blow)))))) +
      (r.first ? '' : row('strike', 'Strike', r.strike, 2.9, half(r.strike))) + '</div>' + hit + (sw.n === 4 ? '' : swell(F.swell)) + '</div></div>';
  }
  const STYLES = `
.ls{text-align:center;color:#eef3ee;display:flex;flex-direction:column;align-items:center;gap:.55em;width:100%}
.ls-body{display:flex;flex-direction:column;align-items:center;gap:.5em;width:100%}
.ls-scene.le-pic{display:block;position:relative;width:100%;aspect-ratio:16/9;overflow:hidden;background:linear-gradient(#123340,#5d7f80 58%,#4a4234 60%,#1d1a16);flex:none}
.ls-scene.le-gone{background:radial-gradient(circle at 50% 40%,#2b4c56,#0f2027 88%)}.ls-scene>.le-img{position:absolute;inset:0}
.ls-ly{position:absolute;inset:0;display:block}.ls-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.ls-im{position:absolute;display:block}
.ls-haze{background:linear-gradient(0deg,rgba(8,20,26,.45),transparent 34%)}.ls-flood .ls-haze{background:linear-gradient(0deg,rgba(14,52,66,.75),rgba(20,66,82,.24) 70%)}
.ls-shadow{position:absolute;border-radius:50%;background:radial-gradient(closest-side,rgba(2,9,12,.72),transparent)}
.ls-breath{transform-origin:50% 91%;animation:lsBreath 1.9s ease-in-out infinite alternate}
.ls-water{position:absolute;left:-4%;right:-4%;bottom:-4%;height:17%;border-radius:50%/9%;border-top:.14em solid rgba(196,238,242,.5);background:linear-gradient(0deg,rgba(24,92,110,.9),rgba(70,150,162,.42));animation:lsWater 2.6s ease-in-out infinite alternate}
.ls-spark{position:absolute;width:26%;aspect-ratio:1;margin:-13% 0 0 -13%;opacity:0;border-radius:50%;background:radial-gradient(closest-side,#fffbe6,#ffc252 26%,rgba(255,122,52,.7) 48%,transparent);animation:lsSpark .5s ease-out both}
.ls-spark.ls-foe{left:63%;top:47%}.ls-spark.ls-me,.ls-spark.ls-dry{left:27%;top:46%}.ls-spark.ls-me{background:radial-gradient(closest-side,#f2ffff,#7fdcea 28%,rgba(44,134,160,.75) 52%,transparent)}.ls-spark.ls-dry{width:17%;margin:-8.5% 0 0 -8.5%;background:radial-gradient(closest-side,#fff,#b9c2ff 34%,transparent)}
.ls-toll{animation:lsToll 1.5s ease-in-out infinite}
.ls-ring{position:absolute;left:50%;width:30%;aspect-ratio:1;margin:-15% 0 0 -15%;border:.2em solid #ffd987;border-radius:50%;opacity:0;animation:lsRing 2.25s ease-out infinite}
.ls-glow{position:absolute;left:50%;width:62%;aspect-ratio:1;margin:-31% 0 0 -31%;border-radius:50%;background:radial-gradient(closest-side,rgba(255,206,120,.55),rgba(255,180,90,.16) 55%,transparent);animation:lsGlow 1.5s ease-in-out infinite}
.ls-names{display:flex;justify-content:space-between;align-items:flex-start;gap:1em;width:100%;text-align:left}.ls-names>div:last-child{text-align:right}
.ls-rows{display:flex;gap:.9em;width:100%}
.ls small{display:block;color:#a9bcc0;font-size:.72em;font-weight:600}
.ls-top{font-size:1.5em;font-weight:800}
.ls-foe .le-foe,.ls-me .le-cap{width:9em;height:7.6em;display:block;margin:0 auto}
.ls-nm{font-size:1.35em;font-weight:900}
.ls-st{display:flex;gap:1em;justify-content:center;color:#cfdcdd}.ls-st b{color:#fff;font-size:1.2em}
.ls-tr{display:flex;flex-direction:column;gap:.2em;color:#cfdcdd}.ls-tr b{color:#ffb27a}
.ls-sw{background:#17323c;border-radius:.6em;padding:.35em .8em;color:#bfe3ea}.ls-sw b{color:#fff}
.ls-vs{display:flex;justify-content:space-around;align-items:center}
.ls-row{display:grid;grid-template:"l n" auto "b b" auto "u u" auto/1fr auto;gap:.12em .4em;align-items:center;align-content:start;flex:1;min-width:0;opacity:0;animation:lsIn .3s ease-out forwards}
.ls-l{grid-area:l;display:flex;gap:.3em;align-items:center;font-weight:800}
.ls-bar{grid-area:b;height:.7em;background:#0a1419;border-radius:.5em;overflow:hidden}.ls-bar i{display:block;height:100%;border-radius:.5em;transform:scaleX(0);transform-origin:0 50%;animation:lsBar .5s cubic-bezier(.2,.9,.3,1.1) forwards}
.ls-reach i{background:#ffb27a}.ls-guard i{background:#8d9aff}.ls-strike i{background:#ff6f47}
.ls-reach .ls-l{color:#ffb27a}.ls-guard .ls-l{color:#a9b4ff}.ls-strike .ls-l{color:#ff8a66}
.ls-n{grid-area:n;font-size:1.4em;line-height:1;text-align:right}.ls-used{grid-area:u;text-align:left;display:flex;flex-direction:column;font-size:.8em;line-height:1.25;color:#a9bcc0}.ls-used em{font-style:normal;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ls-used .sg{color:#ffd76a}
.ls-hit{opacity:0;animation:lsHit .35s ease-out forwards;font-weight:700;border-radius:.6em;padding:.3em .9em}.ls-hit.bad{background:#3a1a18;color:#ffc4b4}.ls-hit.ok{background:#15342a;color:#b9ecc9}
.ls-verdict{opacity:0;animation:lsSlam .5s cubic-bezier(.2,1.6,.4,1) forwards;position:absolute;left:0;right:0;bottom:5%;font-size:3em;font-weight:900;line-height:1;text-shadow:0 .05em 0 #0a1419,0 0 .3em #0a1419,0 0 .7em #0a1419}
.won .ls-verdict{color:#ffd76a}.lost .ls-verdict{color:#ff8a78}
.ls-bell{height:92%}.ls-swing{transform-origin:0 -34px;animation:lsSwing 1.5s ease-in-out infinite}
.ls-big{font-size:2.5em;font-weight:900;color:#ffd76a}.ls-sub{font-size:1.15em}
@keyframes lsEnterR{from{transform:translateX(34%);opacity:0}}@keyframes lsEnterL{from{transform:translateX(-30%);opacity:0}}
@keyframes lsLungeR{0%,100%{transform:none}25%{transform:translateX(-2%)}48%{transform:translateX(11%)}}@keyframes lsLungeL{0%,100%{transform:none}22%{transform:translateX(2%)}45%{transform:translateX(-12%)}}
@keyframes lsFlinchR{0%,100%{transform:none}30%{transform:translateX(3.5%) rotate(1.6deg)}60%{transform:translateX(-1%)}}@keyframes lsFlinchL{0%,100%{transform:none}30%{transform:translateX(-4%) rotate(-1.8deg)}60%{transform:translateX(1%)}}
@keyframes lsFall{to{transform:translate(7%,16%) rotate(5deg);opacity:0}}@keyframes lsBack{to{transform:translateX(-9%);opacity:.5}}
@keyframes lsBreath{to{transform:scaleY(1.011)}}@keyframes lsWater{to{transform:translateY(7%) rotate(.5deg)}}
@keyframes lsSpark{0%{opacity:0;transform:scale(.2)}25%{opacity:1}100%{opacity:0;transform:scale(1.25)}}
@keyframes lsToll{0%,100%{transform:rotate(-8deg)}50%{transform:rotate(8deg)}}@keyframes lsRing{0%{opacity:.75;transform:scale(.6)}100%{opacity:0;transform:scale(2.9)}}@keyframes lsGlow{50%{opacity:.6}}
@keyframes lsIn{from{opacity:0;transform:translateX(-1em)}to{opacity:1;transform:none}}
@keyframes lsBar{to{transform:scaleX(1)}}
@keyframes lsHit{0%{opacity:0;transform:scale(1.4)}60%{transform:translateX(.4em)}100%{opacity:1;transform:none}}
@keyframes lsSlam{from{opacity:0;transform:scale(2.6) rotate(-5deg)}to{opacity:1;transform:rotate(-2deg)}}
@keyframes lsSwing{0%,100%{transform:rotate(-17deg)}50%{transform:rotate(17deg)}}
@media (prefers-reduced-motion:reduce){.ls-row,.ls-hit,.ls-verdict{animation-duration:.01s}.ls-bar i{animation-duration:.01s}.ls-swing,.ls-toll,.ls-ring,.ls-glow,.ls-breath,.ls-water,.ls-spark{animation:none}.ls-stage .ls-ly{animation-duration:.01s !important}}`;

  const Show = { VERSION, html, STYLES, traits, swell };
  if (node) module.exports = Show; else root.LeShow = Show;
})(typeof window !== 'undefined' ? window : this);
