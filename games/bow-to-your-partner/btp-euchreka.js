/* Euchre-ka!, Act I's map, in the opening's and the cards' look (2026-11-09: the film crew's concept C, the user's
   pick; docs/film-crew/round2/map-concepts/). One phone wide, every stop in view across it (the user: "like the
   Inscryption map"), scrolling up only. bakery/euchreka_px.py bakes the fixed plate (the opening's sky, the Saloon
   and the Twins, the street, the stockade, the siege camp outside it) and the sprites; this places the rest from the
   run's own map:
     - each of the generator's rows is ONE line of stops along the shop fronts, its five columns five lanes across;
     - a shop at each side of every row: a shop stop (the hotel, the store, the bank) takes its column's side, and the
       other sides a backdrop that fits the row (the CARDS hall, the BARBER, the GOLD office), never twice running,
       or a plain house;
     - every gang stands at its stop as their portraits (the generator's foe.look), behind a prop that suits them; a
       duel is its pair face to face; a mystery stop its gang in silhouette; gossip the bench; the gold strike the
       prospectors at work;
     - the Sheriff and Pettibone at the gate, and a watchtower each side of it (2026-11-10: sprites, so whoever stands
       inside the stockade is drawn behind them).
   Art pixels throughout: x across (0 at the left), y down the plate, a sprite placed by its ground point. */
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  // the same numbers as bakery/euchreka_px.py's GEO (tests/page.js checks them against art/euchreka/sprites.js)
  /* (2026-12-01, the user's way in: "the player's horse goes through the gate, the gate shuts behind them, the player
     walks off screen through the ruins ... And then the player walks on screen and you have the ability to choose
     your path") RUINS: a stretch of empty ruins, no stops, between the stockade and the first row. Without it the first
     stops stood just inside the gate, and a rider leaving the top of the screen had ridden past his own first choice.
     GATE is everything below the first row: the stretch, the stockade, the camp. START, the crossroads, is where it
     always was under the first row; the stockade and everything outside it moved down RUINS. */
  const GEO = { W: 187, SKY: 70, BOSS: 150, FS: 132, GATE: 660, RUINS: 220, FLOORS: 7, LANES: [24, 59, 94, 129, 164], ROAD: [80, 108] };
  GEO.H = GEO.SKY + GEO.BOSS + GEO.FLOORS * GEO.FS + GEO.GATE;
  GEO.GATE_Y = GEO.H - GEO.GATE + GEO.RUINS + 100;        // the stockade's ground line
  GEO.START = [94, GEO.GATE_Y - GEO.RUINS - 46];           // the crossroads: through the ruins, under the first row
  /* The gate scene's marks (2026-11-10: scenes/gate.js plays on this map), a person's or a rider's ground point each.
     The Sheriff and Pettibone stand at `sher` and `pet` on the map too, so the scene's last frame is the map. `sign`
     is the gate's sign as the plate draws it: the page lays it over the plate again so riders pass behind it. */
  const gy = GEO.GATE_Y;
  const MARKS = { gy, foot: GEO.H, sher: [128, gy + 24], pet: [62, gy + 26], block: [94, gy + 12], talk: [124, gy + 40], stamp: [117, gy + 60],
    halt: [94, gy + 56], pal: [96, gy + 90], start: GEO.START, palStart: [GEO.START[0] - 24, GEO.START[1] - 7.5],
    lookout: [20, gy + 166], sleeper: [34, gy + 150], sign: { x: 63, y: gy - 38, w: 60, h: 40, z: gy + 2 },
    // the siege camp, as the plate draws it (2026-11-13): the brass band under VOTE HARDCASTLE, and a deputy by the road
    band: [140, gy + 166], camp: [44, gy + 236],
    // the gate's two doors (bakery/gate_leaves_px.py -> art/euchreka/gate_l, gate_r), their left edges shut and slid
    // open along the wall; `y` sorts them under the sign and the towers, `top` is where the page draws them
    gates: { w: 23, h: 35, y: gy + 1, top: gy - 33, shut: [71, 94], open: [48, 117] },
    // the gate's watchtowers: clear of the road, the sign, the lanes' markers above and your partner standing inside
    towers: [{ key: 'sg_tower_l', x: 36, y: gy + 2 }, { key: 'sg_tower_r', x: 151, y: gy + 2 }] };
  /* The siege camp's lines (STORY-PLAN.md "The siege outside the stockade": "Map lines (tap a deputy)", built
     2026-11-28): tap one of these on the map and they say theirs. `hit` is where a tap lands, in art pixels: the
     sprites' own boxes as bakery/euchreka_px.py places them (sg_cards, sg_cannon and the deputy beside it, sg_band,
     sg_lookout, sg_sleeper, sg_fire, and the deputy by the road at spot 12), never overlapping. `head` is where the
     balloon's tail points. Each line is the plan's, 40 characters or fewer, and describes the camp, so it lasts all
     act. Two of them are also said as you ride up (scenes/gate.js, at MARKS.camp and MARKS.lookout). */
  const CAMP = [
    // (a lone deputy's area is 22 art pixels wide: 44 CSS pixels on a phone, a thumb's width)
    { id: 'road', who: 'A deputy by the road', hit: [[55, gy + 219, 77, gy + 249]], head: [66, gy + 221], text: 'Day four hundred. Siege is going great.' },
    { id: 'cards', who: 'The deputies at cards', hit: [[131, gy + 120, 171, gy + 154]], head: [148, gy + 122], text: 'Not now. I’ve bid ten no trumps.' },
    { id: 'cannon', who: 'The deputy at the cannon', hit: [[131, gy + 61, 163, gy + 88], [109, gy + 86, 131, gy + 116]], head: [124, gy + 88], text: 'It’s loaded. With confetti.' },
    { id: 'band', who: 'The brass band', hit: [[125, gy + 169, 157, gy + 199]], head: [141, gy + 171], text: 'We know one tune. It’s his name.' },
    { id: 'lookout', who: 'The lookout', hit: [[0, gy + 152, 22, gy + 223]], head: [12, gy + 155], text: 'Got eyes on a suspect. It’s you.' },
    { id: 'sleeper', who: 'The deputy asleep', hit: [[23, gy + 145, 48, gy + 166]], head: [30, gy + 150], text: 'Mm… nobody’s got in… I’d have seen…' },
    { id: 'fire', who: 'The deputies at the fire', hit: [[16, gy + 96, 56, gy + 133]], head: [36, gy + 99], text: 'Siege pay’s by the day. No rush.' }
  ];
  /* The town after four hundred days behind the wall (2026-12-01, the user's: "the part of the town you can see is all
     run down and broken", then "the town slowly improves as you get through the disrepair, maybe 2-3 fights, and it's
     a fully functional wild west town"). The place carries it, as the sunset does: a row's buildings are baked at its
     stage (bakery/derelict.py), row 1 the ruin, row 2 worn, row 3 being mended, the working town from row 4. HIDDEN:
     in the first two rows nobody is in the street and every stop is a ? until you've been there (ekBox). */
  const STAGES = ['ru_', 'wo_', 'me_'];
  const HIDDEN = 2;
  /* The stretch of ruins (RUINS) as the gate shot sees it over the stockade: the worst four buildings in town, the
     street's litter, two tumbleweeds lying still. Ground points, from the stockade's line up. */
  const RUIN_DECOR = [['ru_house1', 34, 164], ['ru_house2', 153, 164], ['ru_camp2', 34, 59], ['ru_store2', 153, 59],
    ['l_skull', 116, 93], ['l_planks', 86, 203], ['l_barrel', 172, 227], ['l_weeds', 76, 47], ['l_weeds', 112, 53],
    ['l_weeds', 104, 221], ['l_planks', 102, 133], ['l_tumble', 92, 111], ['l_barrel', 20, 268], ['l_planks', 156, 262]];
  const SHOPS = { camp: ['camp', 'The hotel'], store: ['store', 'The general store'], bank: ['bank', 'The bank of Euchre-ka!'] };
  const BACKDROP = { dance: 'dance', event: 'event', raffle: 'raffle' };
  const PLAIN = ['house1', 'house3', 'store2', 'house2', 'camp2'];
  const rowY = f => GEO.H - GEO.GATE - f * GEO.FS;           // a row's front line: the stops stand along it
  const laneX = n => { const [a, b] = n.span || [n.c, n.c]; return (GEO.LANES[a] + GEO.LANES[b]) / 2; };
  // what a gang stands behind, by who they are
  function propFor(name) {
    const n = String(name || '').toLowerCase();
    if (/miller|blacksmith/.test(n)) return 'p_sacks';
    if (/prospector/.test(n)) return 'p_gold';
    if (/drifter|mule|saddle|thie/.test(n)) return 'p_fire';
    if (/barber|widow/.test(n)) return 'p_barrel';
    return 'p_cards';
  }
  const look = n => (n.foe && n.foe.look ? n.foe.look : ['gJcp1', 'gJcp2']).map(k => k.replace(/^g/, ''));

  function layout(map) {
    const stops = [], shops = [];
    let flavI = 0, plainI = 0, last = new Set();
    map.floors.forEach((row, f) => {
      const Y = rowY(f), sides = {};
      for (const n of row) {
        if (!SHOPS[n.kind]) continue;
        const cpos = n.span ? (n.span[0] + n.span[1]) / 2 : n.c;
        let want = cpos <= 2 ? 0 : 1;
        if (want in sides) want = 1 - want;
        if (!(want in sides)) sides[want] = SHOPS[n.kind][0];
      }
      const flav = row.filter(n => BACKDROP[n.kind]).map(n => BACKDROP[n.kind]);
      if (!flav.length) flav.push('house1');
      for (const side of [0, 1]) {
        if (!(side in sides)) {
          let pick = flav[flavI++ % flav.length];
          if (Object.values(sides).includes(pick) || last.has(pick)) pick = PLAIN[plainI++ % PLAIN.length];
          sides[side] = pick;
        }
        shops.push({ key: (STAGES[f] || '') + sides[side], x: side ? GEO.W - 34 : 34, y: Y - 16 });
      }
      last = new Set(Object.values(sides));
      for (const n of row) {
        const x = laneX(n), draws = [];
        if (n.kind === 'dance' || n.kind === 'mystery') {
          const [a, b] = look(n), cls = n.kind === 'mystery' ? 'sil' : '';
          draws.push({ key: 'm_' + a, x: x - 8, y: Y - 3, cls }, { key: 'm_' + b, x: x + 8, y: Y - 4, cls },
                     { key: propFor(n.foe && n.foe.name), x, y: Y + 2, cls });
        } else if (n.kind === 'elite') {
          const [a, b] = look(n);
          draws.push({ key: 'mr_' + a, x: x - 13, y: Y - 2 }, { key: 'ml_' + b, x: x + 13, y: Y - 2 });
        } else if (n.kind === 'event') draws.push({ key: 'gossip', x, y: Y + 1 });
        else if (n.kind === 'raffle') draws.push({ key: n.c % 2 ? 'strike' : 'strike2', x, y: Y + 1 });
        stops.push({ id: n.id, kind: n.kind, f, c: n.c, marker: [x, Y + 10], place: SHOPS[n.kind] ? SHOPS[n.kind][1] : null, draws });
      }
    });
    const by = GEO.SKY + GEO.BOSS - 30;                     // the Saloon's front (baked into the plate)
    const boss = { id: 'boss', kind: 'boss', marker: [GEO.W / 2, by + 32] };
    const decor = [{ key: 'm_Ksher', x: MARKS.sher[0], y: MARKS.sher[1] }, { key: 'm_Jpet', x: MARKS.pet[0], y: MARKS.pet[1] }];
    const ruins = RUIN_DECOR.map(([key, x, up]) => ({ key, x, y: gy - up }));
    return { stops, shops, boss, decor, towers: MARKS.towers, start: GEO.START, ruins };
  }

  const api = { GEO, MARKS, CAMP, SHOPS, BACKDROP, PLAIN, STAGES, HIDDEN, RUIN_DECOR, rowY, laneX, propFor, layout };
  if (node) module.exports = api;
  else root.BtpEuchreka = api;
})(typeof window !== 'undefined' ? window : this);
