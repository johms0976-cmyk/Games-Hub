'use strict';
/* The Long Ebb — the data and the arithmetic everyone shares.
 *
 * An original game for the hub: once in a hundred years the sea goes out from
 * the drowned kingdom of Orrow. Captains walk out over the seabed with a hand
 * of cards, and come home with Renown before the water does.
 *
 * THE CENTRAL TENSION: the hand you spend getting there is the hand you do not
 * have when you arrive. Judge every new card or rule by whether it keeps that.
 *
 * Everything here is pure: the engine, the house and the phone all use the same
 * paths(), effect() and fightCalc(), so a preview can never disagree with what
 * happens (checklist B, "keep the board arithmetic in pure functions").
 */
(function (root) {
  const VERSION = 1;

  /* ---------------- the four currents ---------------- */
  const COLOURS = {
    ember: { id: 'ember', name: 'Ember', hex: '#e8703f', ink: '#2a0f05' },
    kelp: { id: 'kelp', name: 'Kelp', hex: '#63b25c', ink: '#0b2209' },
    pearl: { id: 'pearl', name: 'Pearl', hex: '#e8dcc0', ink: '#2a2415' },
    ink: { id: 'ink', name: 'Ink', hex: '#7f8cf0', ink: '#0b0f2e' }
  };
  const CK = Object.keys(COLOURS);

  /* What a card can give. `fight` marks the ones that only count in a fight. */
  const RES = {
    move: { name: 'Move' }, talk: { name: 'Talk' },
    reach: { name: 'Reach', fight: 1 }, guard: { name: 'Guard', fight: 1 }, strike: { name: 'Strike', fight: 1 },
    heal: { name: 'Dry out' }, draw: { name: 'Draw' }, glass: { name: 'Glass' },
    standing: { name: 'Standing' }, renown: { name: 'Renown' }, ready: { name: 'Rouse crew' },
    cheap: { name: 'Easy going' }, pierce: { name: 'Pierce', fight: 1 }
  };

  /* ---------------- cards ----------------
     m: the ways to play it, each [plain, surging]; w: its wake, the small use
     every card has; brk: what a relic gives when you break it for good. */
  const CARDS = {};
  const card = (id, c, name, m, w, x) => { CARDS[id] = Object.assign({ id, c, name, m, w }, x || {}); };
  card('brine', null, 'Brine', [], null, { brine: true, set: 'brine' });

  /* the fourteen everybody starts with (two are swapped for the captain's own) */
  card('boathook', 'ember', 'Boathook', [[{ strike: 2 }, { strike: 4 }]], { guard: 1 }, { set: 'base' });
  card('flare', 'ember', 'Flare', [[{ reach: 2 }, { reach: 3 }]], { move: 1 }, { set: 'base' });
  card('gritteeth', 'ember', 'Grit Your Teeth', [[{ strike: 2 }, { strike: 3 }], [{ guard: 2 }, { guard: 4 }]], { move: 1 }, { set: 'base' });
  card('stride', 'kelp', 'Long Stride', [[{ move: 2 }, { move: 4 }]], { strike: 1 }, { set: 'base' });
  card('channel', 'kelp', 'Find the Channel', [[{ move: 3 }, { move: 5 }]], { talk: 1 }, { set: 'base' });
  card('fairword', 'pearl', 'Fair Word', [[{ talk: 2 }, { talk: 4 }]], { move: 1 }, { set: 'base' });
  card('dryclothes', 'pearl', 'Dry Clothes', [[{ heal: 1 }, { heal: 2 }], [{ draw: 1 }, { draw: 2 }]], { guard: 1 }, { set: 'base' });
  card('holdfast', 'ink', 'Hold Fast', [[{ guard: 3 }, { guard: 5 }]], { move: 1 }, { set: 'base' });
  card('quickhands', 'ink', 'Quick Hands', [[{ draw: 1, move: 1 }, { draw: 2, move: 1 }]], { strike: 1 }, { set: 'base' });
  card('readwater', 'ink', 'Read the Water', [[{ glass: 1 }, { glass: 1, draw: 1 }]], { talk: 1 }, { set: 'base' });
  const BASE = ['boathook', 'boathook', 'flare', 'gritteeth', 'stride', 'stride', 'channel', 'fairword', 'fairword', 'dryclothes', 'holdfast', 'holdfast', 'quickhands', 'readwater'];

  /* the captains' own */
  card('downrope', 'kelp', 'Down the Rope', [[{ move: 3 }, { move: 4, cheap: 1 }]], { guard: 1 }, { set: 'captain' });
  card('heldbreath', 'ink', 'Held Breath', [[{ guard: 3 }, { guard: 5, draw: 1 }]], { move: 1 }, { set: 'captain' });
  card('harpoon', 'ember', 'Harpoon', [[{ reach: 3 }, { reach: 5 }]], { move: 2 }, { set: 'captain' });
  card('roar', 'ember', 'Roar', [[{ strike: 3 }, { strike: 6 }], [{ talk: 2 }, { talk: 3 }]], { move: 1 }, { set: 'captain' });
  card('smallbell', 'pearl', 'Small Bell', [[{ talk: 3 }, { talk: 5 }], [{ reach: 2 }, { reach: 4 }]], { move: 2 }, { set: 'captain' });
  card('vigil', 'pearl', 'Lantern Vigil', [[{ heal: 1, guard: 2 }, { heal: 2, guard: 5 }]], { strike: 2 }, { set: 'captain' });
  card('falsechart', 'ink', 'False Chart', [[{ move: 2 }, { move: 4 }], [{ talk: 2 }, { talk: 4 }]], { guard: 1 }, { set: 'captain' });
  card('powder', 'ember', 'Powder Twist', [[{ reach: 2 }, { reach: 3, glass: 1 }]], { move: 1 }, { set: 'captain' });

  /* skills: learnt at chapels and lamps, and when you grow */
  const skill = (id, c, name, m, w) => card(id, c, name, m, w, { set: 'skill' });
  skill('gutting', 'ember', 'Gutting Stroke', [[{ strike: 4 }, { strike: 7 }]], { guard: 1 });
  skill('lampwall', 'ember', 'Wall of Lamps', [[{ guard: 3, reach: 1 }, { guard: 4, reach: 3 }]], { move: 1 });
  skill('chainshot', 'ember', 'Chain Shot', [[{ reach: 3 }, { reach: 5 }]], { strike: 2 });
  skill('burnnets', 'ember', 'Burn the Nets', [[{ strike: 3 }, { strike: 5, pierce: 1 }]], { move: 1 });
  skill('bloodup', 'ember', 'Blood Up', [[{ strike: 2, draw: 1 }, { strike: 4, draw: 1 }]], { move: 1 });
  skill('signalfire', 'ember', 'Signal Fire', [[{ talk: 3 }, { talk: 5 }], [{ reach: 2 }, { reach: 4 }]], { move: 1 });
  skill('breachhull', 'ember', 'Breach the Hull', [[{ strike: 5 }, { strike: 9 }]], { move: 1 });
  skill('sandbar', 'kelp', 'Run the Sandbar', [[{ move: 4 }, { move: 6 }]], { guard: 1 });
  skill('weedwalk', 'kelp', 'Weed-walker', [[{ move: 3, cheap: 1 }, { move: 5, cheap: 1 }]], { strike: 1 });
  skill('ambush', 'kelp', 'Ambush in the Weed', [[{ move: 2 }, { move: 4 }], [{ strike: 3 }, { strike: 6 }]], { guard: 1 });
  skill('greenstores', 'kelp', 'Green Stores', [[{ heal: 2 }, { heal: 3, draw: 1 }], [{ move: 2 }, { move: 4 }]], { talk: 1 });
  skill('driftnet', 'kelp', 'Drift Net', [[{ guard: 3 }, { guard: 6 }], [{ strike: 2 }, { strike: 5 }]], { move: 1 });
  skill('tidereader', 'kelp', 'Tide Reader', [[{ move: 2, draw: 1 }, { move: 3, draw: 2 }]], { talk: 1 });
  skill('beachcomb', 'kelp', 'Beachcomb', [[{ move: 2, glass: 1 }, { move: 3, glass: 2 }]], { guard: 1 });
  skill('silvertongue', 'pearl', 'Silver Tongue', [[{ talk: 4 }, { talk: 7 }]], { move: 1 });
  skill('commontable', 'pearl', 'Common Table', [[{ talk: 3, standing: 1 }, { talk: 4, standing: 2 }]], { move: 1 });
  skill('menderskit', 'pearl', 'Mender’s Kit', [[{ heal: 2, draw: 1 }, { heal: 3, draw: 2 }]], { guard: 2 });
  skill('whiteflag', 'pearl', 'White Flag', [[{ guard: 4 }, { guard: 7 }], [{ talk: 3 }, { talk: 5 }]], { move: 1 });
  skill('drownedhymn', 'pearl', 'Hymn for the Drowned', [[{ heal: 1, strike: 2 }, { heal: 2, strike: 4 }]], { talk: 2 });
  skill('olddebt', 'pearl', 'Call In a Debt', [[{ talk: 2, ready: 1 }, { talk: 4, ready: 1 }]], { guard: 1 });
  skill('gullerrand', 'pearl', 'Gull’s Errand', [[{ move: 2, talk: 2 }, { move: 4, talk: 3 }]], { strike: 1 });
  skill('pikestand', 'ink', 'Stand of Pikes', [[{ guard: 5 }, { guard: 9 }]], { strike: 1 });
  skill('reckoning', 'ink', 'Cold Reckoning', [[{ draw: 2 }, { draw: 3 }]], { guard: 1 });
  skill('soundinglead', 'ink', 'Sounding Lead', [[{ move: 2, guard: 2 }, { move: 4, guard: 4 }]], { talk: 1 });
  skill('darklantern', 'ink', 'Dark Lantern', [[{ reach: 2, guard: 2 }, { reach: 3, guard: 4 }]], { move: 1 });
  skill('pocketglass', 'ink', 'Pocketful of Glass', [[{ glass: 2 }, { glass: 3, draw: 1 }]], { talk: 1 });
  skill('undertow', 'ink', 'Undertow', [[{ guard: 3, strike: 2 }, { guard: 4, strike: 4 }]], { move: 1 });
  skill('mapeye', 'ink', 'Chart-maker’s Eye', [[{ move: 2, cheap: 1 }, { move: 3, cheap: 1, draw: 1 }]], { guard: 1 });

  /* relics: no colour, never surge, and each can be broken once for much more */
  const relic = (id, name, e, brk) => card(id, null, name, [[e, e]], null, { set: 'relic', brk });
  relic('admiralstooth', 'The Admiral’s Tooth', { strike: 5 }, { strike: 12 });
  relic('bellshield', 'Bell-metal Shield', { guard: 6 }, { guard: 14 });
  relic('ferryboots', 'Boots of the Last Ferry', { move: 5 }, { move: 8, cheap: 1 });
  relic('everwick', 'The Everburning Wick', { reach: 4 }, { reach: 9 });
  relic('whistle', 'Choirmaster’s Whistle', { talk: 5 }, { talk: 9, standing: 2 });
  relic('sunjar', 'Jar of Old Sunlight', { heal: 2, draw: 1 }, { heal: 6, draw: 3 });
  relic('loupe', 'Glasswright’s Loupe', { glass: 2, draw: 1 }, { glass: 6 });
  relic('unfinished', 'The Unfinished Map', { draw: 3 }, { draw: 5, move: 3 });
  relic('bonecrown', 'Whalebone Crown', { talk: 3, renown: 1 }, { renown: 6 });
  relic('hournet', 'Net of Hours', { ready: 2 }, { ready: 5, draw: 2 });
  relic('twinanchors', 'Twin Anchors', { strike: 3, guard: 3 }, { strike: 7, guard: 7 });
  relic('lodestone', 'Lodestone Heart', { move: 3, cheap: 1 }, { move: 6, draw: 2 });
  const SKILLS = Object.keys(CARDS).filter(k => CARDS[k].set === 'skill');
  const RELICS = Object.keys(CARDS).filter(k => CARDS[k].set === 'relic');

  /* ---------------- the captains ---------------- */
  const CAPTAINS = {
    maren: { id: 'maren', name: 'Maren Tolley', trade: 'salvage diver', hex: '#f0a13c', swap: { stride: 'downrope', holdfast: 'heldbreath' },
      line: 'Has been down every wreck on this coast but one.', traits: ['surefoot', 'lungs', 'secondwind', 'pulley', 'trinkets', 'knife'] },
    osk: { id: 'osk', name: 'Osk Harrowgate', trade: 'retired whaler', hex: '#e05a5a', swap: { flare: 'harpoon', boathook: 'roar' },
      line: 'Promised to stay ashore. Promised several people.', traits: ['scars', 'front', 'longthrow', 'blubber', 'respect', 'warstory'] },
    iven: { id: 'iven', name: 'Iven Sallow', trade: 'bell-keeper', hex: '#59b8c9', swap: { fairword: 'smallbell', dryclothes: 'vigil' },
      line: 'Can hear the bells from here, and has not slept well.', traits: ['knownface', 'bellhymn', 'saltprayer', 'quietwater', 'choir', 'pearllight'] },
    pell: { id: 'pell', name: 'Pell Quillon', trade: 'smuggler and forger of charts', hex: '#b07be0', swap: { readwater: 'falsechart', flare: 'powder' },
      line: 'Drew half the maps the others are using.', traits: ['sleight', 'inkruns', 'shortcut', 'fence', 'smokepot', 'loadedcoin'] }
  };
  const CAPS = Object.keys(CAPTAINS);

  /* Traits. when: 'turn' and 'tide' are used once in that time, 'always' is on. */
  const TRAITS = {
    surefoot: { name: 'Sure-footed', when: 'always', txt: 'Kelp and reef cost you 1 less Move.' },
    lungs: { name: 'Deep Lungs', when: 'always', txt: 'Down in a wreck you have 3 extra Guard.' },
    secondwind: { name: 'Second Wind', when: 'tide', e: { draw: 2 } },
    pulley: { name: 'Line and Pulley', when: 'turn', e: { move: 1 } },
    trinkets: { name: 'Trinket Hunter', when: 'always', txt: 'Every wreck you clear also gives you 2 glass.' },
    knife: { name: 'Diver’s Knife', when: 'turn', e: { strike: 2 } },
    scars: { name: 'Old Scars', when: 'always', txt: 'Your Grit is 1 higher.' },
    front: { name: 'First Over the Side', when: 'turn', e: { strike: 2 } },
    longthrow: { name: 'Long Throw', when: 'tide', e: { reach: 4 } },
    blubber: { name: 'Blubber Coat', when: 'turn', e: { guard: 2 } },
    respect: { name: 'They’d Follow You', when: 'always', txt: 'One more berth, and crew cost you 1 less Talk.' },
    warstory: { name: 'War Stories', when: 'always', txt: '1 more Renown for every roaming foe you beat.' },
    knownface: { name: 'Known Face', when: 'always', txt: '2 extra Talk at every camp and chapel.' },
    bellhymn: { name: 'Bell Hymn', when: 'tide', e: { talk: 3, heal: 1 } },
    saltprayer: { name: 'Salt Prayer', when: 'tide', e: { heal: 2 } },
    quietwater: { name: 'Quiet the Water', when: 'tide', e: { guard: 5 } },
    choir: { name: 'The Choir Answers', when: 'tide', e: { ready: 1, talk: 1 } },
    pearllight: { name: 'Pearl Light', when: 'always', txt: 'Your Pearl cards always surge.' },
    sleight: { name: 'Sleight of Hand', when: 'tide', e: { draw: 2, glass: 1 } },
    inkruns: { name: 'Ink Runs', when: 'always', txt: 'Your Ink cards always surge.' },
    shortcut: { name: 'I Know a Way', when: 'always', txt: 'Opening a chart costs you 1 less Move.' },
    fence: { name: 'A Friend in Trade', when: 'turn', e: { talk: 1 } },
    smokepot: { name: 'Smoke Pot', when: 'tide', e: { guard: 5 } },
    loadedcoin: { name: 'Loaded Coin', when: 'tide', e: { glass: 2 } },
    favour: { name: 'A Favour Owed', when: 'watch', e: { talk: 3 } }
  };

  /* ---------------- crew ----------------
     at: where they will sign on; tough: how much of a blow they can take for you */
  const CREW = {};
  const crew = (id, c, name, cost, at, tough, m, n) => { CREW[id] = { id, c, name, cost, at, tough, m, n: n || 2 }; };
  crew('cockle', 'kelp', 'Cockle-pickers', 3, ['camp'], 2, [[{ move: 2 }, { move: 3 }]]);
  crew('lamplight', 'ember', 'Lamplighters', 4, ['camp'], 2, [[{ reach: 2 }, { reach: 3 }]]);
  crew('ballast', 'ink', 'Ballast Men', 4, ['camp'], 3, [[{ guard: 3 }, { guard: 5 }]]);
  crew('netmend', 'pearl', 'Net-menders', 4, ['camp', 'chapel'], 2, [[{ heal: 1 }, { heal: 2 }], [{ talk: 2 }, { talk: 3 }]]);
  crew('wreckboys', 'ember', 'Wreck-boys', 5, ['camp'], 2, [[{ strike: 3 }, { strike: 5 }]]);
  crew('laybrothers', 'pearl', 'Lay Brothers', 5, ['chapel'], 3, [[{ heal: 2 }, { heal: 3 }], [{ guard: 3 }, { guard: 4 }]]);
  crew('novices', 'ink', 'Glass Novices', 6, ['chapel'], 2, [[{ glass: 1, draw: 1 }, { glass: 2, draw: 1 }]]);
  crew('ninevoices', 'pearl', 'Nine Voices', 7, ['chapel', 'bell'], 3, [[{ talk: 4 }, { talk: 6 }], [{ draw: 2 }, { draw: 3 }]]);
  crew('breakwater', 'ink', 'Breakwater Guard', 6, ['fort'], 4, [[{ guard: 4 }, { guard: 6 }], [{ strike: 3 }, { strike: 5 }]]);
  crew('harpooners', 'ember', 'Harpoon Company', 7, ['fort', 'bell'], 3, [[{ reach: 4 }, { reach: 6 }]]);
  crew('outriders', 'kelp', 'Mire Outriders', 6, ['fort', 'camp'], 3, [[{ move: 4 }, { move: 6 }], [{ strike: 3 }, { strike: 4 }]]);
  crew('engineers', 'ember', 'Bell Engineers', 9, ['bell', 'fort'], 5, [[{ strike: 6 }, { strike: 9 }], [{ guard: 6 }, { guard: 8 }]]);
  crew('regiment', 'ink', 'The Lost Regiment', 10, ['bell'], 6, [[{ strike: 6 }, { strike: 8 }], [{ reach: 4 }, { reach: 6 }]]);
  crew('ferrywoman', 'kelp', 'The Last Ferrywoman', 8, ['bell', 'chapel'], 4, [[{ move: 4, draw: 1 }, { move: 6, draw: 2 }]], 1);

  /* ---------------- foes ---------------- */
  const TR = {
    wall: { name: 'Shield-wall', txt: 'Reach does nothing to it.' },
    armoured: { name: 'Armoured', txt: '3 more Hull, unless an Ember card surges in the fight.' },
    swift: { name: 'Swift', txt: 'Your first 2 Guard are wasted.' },
    venom: { name: 'Venom', txt: 'If it hurts you, 1 extra Brine goes in your discard.' },
    steal: { name: 'Light-fingered', txt: 'If it hurts you, you lose a piece of glass.' },
    lull: { name: 'Lulling', txt: 'Your crew cannot help.' },
    tidebound: { name: 'Tidebound', txt: '2 more Blow at flood.' },
    grab: { name: 'Grabbing', txt: 'Falling back costs 2 Brine, not 1.' }
  };
  const FOES = {};
  const foe = (id, fam, name, hull, blow, ren, tr, n) => { FOES[id] = { id, fam, name, hull, blow, ren, tr: tr || [], n: n || 2 }; };
  /* reavers: people and beasts roaming the shallows */
  foe('crabriders', 'reaver', 'Crab-riders', 3, 3, 2, [], 3);
  foe('gang', 'reaver', 'Wreckers’ Gang', 3, 4, 2, [], 3);
  foe('netters', 'reaver', 'Net-throwers', 4, 3, 3, ['grab']);
  foe('lampthieves', 'reaver', 'Lamp Thieves', 3, 3, 2, ['steal']);
  foe('gullcaller', 'reaver', 'Gull-caller', 4, 4, 3, ['lull']);
  foe('salthounds', 'reaver', 'Salt Hounds', 3, 5, 3, ['swift']);
  /* garrisons: whoever holds the tide-forts and the drowned lamps */
  foe('watch', 'garrison', 'Barnacle Watch', 4, 4, 3, [], 3);
  foe('pikewall', 'garrison', 'Pike Wall', 5, 5, 4, ['wall']);
  foe('gunners', 'garrison', 'Fort Gunners', 4, 6, 4, []);
  foe('keelbreak', 'garrison', 'Keel-breakers', 4, 5, 4, ['armoured']);
  foe('tollcaptain', 'garrison', 'The Toll Captain', 6, 5, 5, ['grab'], 1);
  foe('rustguard', 'garrison', 'Rust Guard', 5, 5, 5, ['armoured'], 1);
  /* things: down in the wrecks, in the dark */
  foe('bilgerats', 'thing', 'Bilge Rats', 3, 4, 3, ['venom'], 3);
  foe('purser', 'thing', 'The Drowned Purser', 4, 5, 4, ['steal']);
  foe('cabinhaunt', 'thing', 'Cabin Haunt', 5, 4, 4, ['wall']);
  foe('anchorgolem', 'thing', 'Anchor Golem', 5, 6, 6, ['armoured'], 1);
  foe('sirenecho', 'thing', 'Echo of a Song', 4, 6, 5, ['lull']);
  foe('eelnest', 'thing', 'Eel Nest', 5, 5, 5, ['swift']);
  /* leviathans: what lives past the shelf */
  foe('reefback', 'leviathan', 'Reefback', 8, 7, 8, ['armoured']);
  foe('manyarms', 'leviathan', 'Old Many-arms', 9, 9, 9, ['grab']);
  foe('lanternmaw', 'leviathan', 'Lantern Maw', 8, 9, 9, ['swift']);
  foe('saltserpent', 'leviathan', 'Salt Serpent', 11, 8, 10, ['tidebound']);
  foe('trenchwidow', 'leviathan', 'Trench Widow', 9, 8, 9, ['venom']);
  /* bellguard: the drowned city's own, still on duty */
  foe('rustchoir', 'bellguard', 'Choir of Rust', 8, 8, 6, [], 3);
  foe('halberds', 'bellguard', 'Drowned Halberds', 9, 8, 7, ['wall']);
  foe('sexton', 'bellguard', 'The Brass Sexton', 8, 9, 8, ['armoured']);
  foe('ringers', 'bellguard', 'Bell-ringers', 8, 10, 8, ['swift']);
  foe('weedabbot', 'bellguard', 'Abbot of Weeds', 9, 9, 8, ['venom', 'tidebound']);
  foe('tidewarden', 'bellguard', 'Warden of the Tide', 12, 10, 10, [], 1);
  const FAM = {
    reaver: { name: 'Reaver', at: 'roaming the shallows' }, garrison: { name: 'Garrison', at: 'behind the wall' },
    thing: { name: 'Thing in the dark', at: 'down in the wreck' }, leviathan: { name: 'Leviathan', at: 'past the shelf' },
    bellguard: { name: 'Bellguard', at: 'still on duty' }
  };
  /* What a hidden foe of this kind is like on average: all anyone may assume. */
  const FAMAVG = {};
  for (const f of Object.keys(FAM)) {
    let n = 0, h = 0, b = 0, r = 0, mh = 0, mb = 0;
    for (const x of Object.values(FOES)) if (x.fam === f) {
      n += x.n; h += x.n * (x.hull + (x.tr.indexOf('armoured') >= 0 ? 2 : 0)); b += x.n * x.blow; r += x.n * x.ren;
      mh = Math.max(mh, x.hull); mb = Math.max(mb, x.blow);
    }
    FAMAVG[f] = { hull: h / n, blow: b / n, ren: r / n, maxHull: mh, maxBlow: mb };
  }

  /* The swell: one is turned as you meet a foe, BEFORE you choose anything. */
  const SWELL = {
    slack: { name: 'Slack water', txt: 'Nothing stirs.', n: 4 },
    following: { name: 'Following sea', txt: 'Your Strike is 1 higher.', strike: 1, n: 2 },
    chop: { name: 'Cross-chop', txt: 'Its Blow is 1 higher.', blow: 1, n: 2 },
    fog: { name: 'Fog bank', txt: 'Your Reach is 1 lower.', reach: -1, n: 1 },
    sun: { name: 'Sun on the water', txt: 'Ember cards surge in this fight.', surge: 'ember', n: 1 },
    roller: { name: 'Big roller', txt: 'Its Blow is 2 higher, and beating it pays 2 more Renown.', blow: 2, ren: 2, n: 1 },
    rip: { name: 'Rip current', txt: 'Your Guard is 1 lower.', guard: -1, n: 1 },
    wrack: { name: 'Wrack line', txt: 'Beat it and pick up 1 glass.', glass: 1, n: 1 },
    farbell: { name: 'A bell, far off', txt: 'Beat it for 1 more Renown.', ren: 1, n: 1 }
  };

  /* The watches: pick one each tide. The number is the turn order. */
  const WATCHES = {
    first: { n: 1, name: 'First Light', txt: 'Walk first, with 2 Move already in hand.', move: 2 },
    packed: { n: 2, name: 'Packed Last Night', txt: 'Draw 1 card now.', draw: 1 },
    gleaner: { n: 3, name: 'Gleaner’s Hour', txt: 'Pick up 1 glass of the tide’s colour.', glass: 1 },
    dryboots: { n: 4, name: 'Dry Boots', txt: 'Lose up to 2 Brine.', heal: 2 },
    favour: { n: 5, name: 'A Favour Owed', txt: '3 Talk, once this tide.', favour: 1 },
    lastboat: { n: 6, name: 'Last Boat Out', txt: 'Walk last. Draw 2 cards now.', draw: 2 }
  };

  /* ---------------- the seabed ----------------
     cost is [ebb, flood]; null is never. */
  const TERRAIN = {
    road: { name: 'Old causeway', cost: [1, 2] },
    sand: { name: 'Sand flats', cost: [2, 2] },
    kelp: { name: 'Standing kelp', cost: [3, 3] },
    reef: { name: 'Reef', cost: [3, 4] },
    mire: { name: 'Silt mire', cost: [4, 4] },
    pool: { name: 'Tide pool', cost: [2, 5] },
    trench: { name: 'Trench', cost: null },
    wall: { name: 'Sea wall', cost: null }
  };
  const SITES = {
    landing: { name: 'The Landing', txt: 'Where everyone climbs down the sea wall.' },
    camp: { name: 'Hulk Camp', txt: 'Salvagers living in an upturned hull. Hire crew, or dry out for 3 Talk a Brine. Or rob them, once.' },
    chapel: { name: 'Bell Chapel', txt: 'Learn a skill for 6 Talk, hire crew, or dry out for 2 Talk a Brine.' },
    fort: { name: 'Tide-fort', txt: 'Beat the garrison to raise your pennant: 1 more card at the start of every tide. Then crew will sign on here.' },
    lamp: { name: 'Drowned Lamp', txt: 'Beat whoever keeps it dark, and learn a skill from the row.' },
    wreck: { name: 'Wreck', txt: 'Something is down there. Clear it and bring up a relic or a skill.' },
    bed: { name: 'Glass Bed', txt: 'End your turn here for 1 glass, or 2 at flood.' },
    spring: { name: 'Sweetwater Spring', txt: 'End your turn here to lose 1 Brine.' },
    bell: { name: 'Drowned Bell', txt: 'The Bellguard, beaten one at a time. Whoever beats the last one rings the bell.' }
  };
  const BELL_NAMES = ['Old Margery', 'The Widow Anne', 'Great Dorrin', 'Little Hob'];

  /* A chart is seven hexes: the middle, then six around it from due east,
     anticlockwise. "terrain site", a roaming family after an asterisk. */
  const t = s => s.split('|').map(x => x.trim());
  const CHARTS = {
    shore: { zone: 'shore', h: t('sand landing|sand|road|sand|wall|wall|wall') },
    s1: { zone: 'shallow', h: t('sand camp|road|kelp|reef *reaver|sand|sand|road') },
    s2: { zone: 'shallow', h: t('kelp wreck|sand|sand|kelp|pool|sand bed:kelp|road') },
    s3: { zone: 'shallow', h: t('sand chapel|road|sand|kelp *reaver|reef|pool|road') },
    s4: { zone: 'shallow', h: t('reef fort|sand|road|sand|trench|kelp|sand') },
    s5: { zone: 'shallow', h: t('pool spring|sand|sand camp|kelp|sand|reef *reaver|sand') },
    s6: { zone: 'shallow', h: t('sand lamp|kelp|sand|reef|pool bed:ink|sand|road') },
    s7: { zone: 'shallow', h: t('mire *reaver|sand|kelp wreck|sand|sand bed:pearl|road|sand') },
    s8: { zone: 'shallow', h: t('sand bed:ember|kelp fort|sand|sand|reef|sand camp|pool') },
    s9: { zone: 'shallow', h: t('kelp chapel|sand|sand|pool *reaver|sand|reef lamp|sand') },
    d1: { zone: 'deep', h: t('reef wreck|mire|sand|kelp *leviathan|sand|sand|trench') },
    d2: { zone: 'deep', h: t('sand fort|road|reef|sand wreck|mire|kelp|road') },
    d3: { zone: 'deep', h: t('mire *leviathan|sand|reef chapel|sand|pool|sand bed:ember|kelp') },
    d4: { zone: 'deep', h: t('kelp lamp|sand|mire|reef *leviathan|sand|sand camp|road') },
    d5: { zone: 'deep', h: t('trench|reef wreck|sand|kelp|sand spring|reef wreck|sand') },
    d6: { zone: 'deep', h: t('pool bed:pearl|reef fort|sand|mire *leviathan|sand|sand|kelp') },
    b1: { zone: 'bell', h: t('road bell|road|sand|mire|sand|road|reef') },
    b2: { zone: 'bell', h: t('road bell|sand|kelp|road|pool|sand|road') },
    b3: { zone: 'bell', h: t('road bell|road|reef|sand *leviathan|road|mire|sand') },
    b4: { zone: 'bell', h: t('road bell|sand|road|sand|kelp|road|trench') }
  };
  /* due east, then anticlockwise on the screen (pointy-top, r grows downwards) */
  const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
  const key = (q, r) => q + ',' + r;
  /* Charts tile the plane on this lattice; the sea wall is at the bottom left. */
  const LA = [1, -3], LB = [3, -2];
  const slotCentre = (i, j) => [i * LA[0] + j * LB[0], i * LA[1] + j * LB[1]];
  function slotsFor(n) {
    const depth = n <= 2 ? 3 : 4;
    const out = [];
    for (let row = 0; row <= depth; row++) for (let j = 0; j <= row; j++) {
      const i = row - j;
      out.push({ id: i + '.' + j, i, j, row, c: slotCentre(i, j), zone: row === 0 ? 'shore' : row <= 2 ? 'shallow' : 'deep' });
    }
    return out;
  }
  const slotHexes = s => [s.c].concat(DIRS.map(d => [s.c[0] + d[0], s.c[1] + d[1]])).map(a => key(a[0], a[1]));
  const bellsFor = n => Math.max(2, Math.min(4, n));
  const neighbours = k => { const a = k.split(',').map(Number); return DIRS.map(d => key(a[0] + d[0], a[1] + d[1])); };
  const dist = (a, b) => { const x = a.split(',').map(Number), y = b.split(',').map(Number); return (Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[0] + x[1] - y[0] - y[1])) / 2; };
  /* where a hex sits on the picture, for a hex of size 1 */
  const xy = k => { const a = k.split(',').map(Number); return [Math.sqrt(3) * (a[0] + a[1] / 2), 1.5 * a[1]]; };

  /* ---------------- growing ---------------- */
  const LEVELS = [0, 5, 11, 18, 27, 37, 49, 62, 77, 94];
  const levelOf = ren => { let n = 0; while (n < LEVELS.length && ren >= LEVELS[n]) n++; return n; };
  const GROWTH = { 2: 'learn', 3: 'grit', 4: 'learn', 5: 'hand', 6: 'learn', 7: 'grit', 8: 'learn', 9: 'hand', 10: 'learn' };
  const START = { hand: 5, grit: 2, berths: 1 };
  const LAPS = 4;
  const REST = { heal: 2, extra: 2 };
  /* Together the sea is meaner: every bell has one more of its guard (but not
     for one captain on their own). */
  const guardsFor = (mode, n) => (n < 2 ? 3 : mode === 'together' ? 5 : 4);
  const GLASS_MAX = 3;
  const EXPLORE = 2;
  const COST = { skill: 6, heal: { camp: 3, chapel: 2, bell: 2, fort: 3 } };
  const STAND = { min: -4, max: 5 };
  const standingTalk = s => (s <= -4 ? -3 : s <= -2 ? -2 : s < 0 ? -1 : s === 0 ? 0 : s <= 2 ? 1 : s <= 4 ? 2 : 3);

  /* ---------------- the shared arithmetic ---------------- */
  /* Does something of colour c surge?  ctx: {tide, used, always, surge} */
  function surges(c, ctx) {
    if (!c) return false;
    return ctx.tide === c || !!(ctx.used && ctx.used[c]) || !!(ctx.always && ctx.always[c]) || ctx.surge === c;
  }
  /* What an item gives: it = {c, m, w, brk}; mode is 0, 1, 'w' or 'b'. */
  function effect(it, mode, surging) {
    if (mode === 'w') return it.w || null;
    if (mode === 'b') return it.brk || null;
    const m = it.m && it.m[+mode];
    return m ? m[surging ? 1 : 0] : null;
  }
  /* Everything a seat could use: hand cards, rested crew, unspent traits. */
  function itemsOf(me) {
    const out = [];
    for (const h of me.hand) { const c = CARDS[h.id]; if (!c.brine) out.push({ u: 'h' + h.u, kind: 'card', id: h.id, name: c.name, c: c.c, m: c.m, w: c.w, brk: c.brk }); }
    for (const x of me.crew) if (x.ready && !x.hurt) { const c = CREW[x.id]; out.push({ u: 'c' + x.u, kind: 'crew', id: x.id, name: c.name, c: c.c, m: c.m }); }
    for (const x of me.traits) { const d = TRAITS[x.id]; if (d.e && !x.used) out.push({ u: 't' + x.id, kind: 'trait', id: x.id, name: d.name, c: null, m: [[d.e, d.e]] }); }
    return out;
  }
  const modesOf = it => it.m.map((x, k) => k).concat(it.w ? ['w'] : [], it.brk ? ['b'] : []);
  const alwaysOf = traits => {
    const a = {};
    if (traits.some(x => x.id === 'pearllight')) a.pearl = true;
    if (traits.some(x => x.id === 'inkruns')) a.ink = true;
    return a;
  };
  const FIGHT = ['reach', 'guard', 'strike'];

  /* The whole fight from a plan.  plan: {use: [{u, m, g}], shield: crewU}
     ctx: {foe, swell, flood, tide, grit, used, always, glass, items, crew, wreck, lungs} */
  function fightCalc(ctx, plan) {
    const f = FOES[ctx.foe], sw = SWELL[ctx.swell] || {};
    const has = x => f.tr.indexOf(x) >= 0;
    const used = Object.assign({}, ctx.used), glass = Object.assign({}, ctx.glass);
    const P = { reach: 0, guard: 0, strike: 0, pierce: 0 };
    const steps = [], seen = {}, spent = {};
    let emberSurge = false;
    for (const s of (plan.use || [])) {
      const it = ctx.items.find(x => x.u === s.u);
      if (!it || seen[s.u]) return { ok: false, why: 'That is not yours to use.' };
      if (it.kind === 'crew' && has('lull')) return { ok: false, why: 'Your crew cannot help against this one.' };
      seen[s.u] = 1;
      const small = s.m === 'w' || s.m === 'b';
      let sg = !small && surges(it.c, { tide: ctx.tide, used, always: ctx.always, surge: sw.surge });
      let g = 0;
      if (!small && !sg && s.g && it.c && glass[it.c] > 0) { glass[it.c]--; spent[it.c] = (spent[it.c] || 0) + 1; sg = true; g = 1; }
      const e = effect(it, s.m, sg);
      if (!e || !FIGHT.some(k => e[k])) return { ok: false, why: it.name + ' is no help in a fight like that.' };
      if (it.c) used[it.c] = true;
      if (sg && it.c === 'ember') emberSurge = true;
      for (const k of Object.keys(P)) P[k] += e[k] || 0;
      steps.push({ u: s.u, id: it.id, kind: it.kind, m: s.m, surge: sg, g, e });
    }
    if (ctx.wreck && ctx.lungs) P.guard += 3;
    const hull = f.hull + (has('armoured') && !emberSurge && !P.pierce ? 3 : 0);
    const blow = f.blow + (has('tidebound') && ctx.flood ? 2 : 0) + (sw.blow || 0);
    const reach = has('wall') && !P.pierce ? 0 : (P.reach ? Math.max(0, P.reach + (sw.reach || 0)) : 0);
    const strike = P.strike ? P.strike + (sw.strike || 0) : 0;
    let guard = P.guard ? Math.max(0, P.guard + (sw.guard || 0)) : 0;
    if (has('swift')) guard = Math.max(0, guard - 2);
    const first = reach >= hull;
    const win = first || reach + strike >= hull;
    let dmg = first ? 0 : Math.max(0, blow - guard);
    let shield = null;
    if (dmg > 0 && plan.shield != null && !has('lull')) {
      const x = ctx.crew.find(c => String(c.u) === String(plan.shield) && !c.hurt);
      if (x) { shield = x.u; dmg = Math.max(0, dmg - CREW[x.id].tough); }
    }
    const brine = Math.ceil(dmg / ctx.grit);
    return { ok: true, foe: ctx.foe, swell: ctx.swell, hull, blow, reach, strike, guard, first, win, dmg, brine, shield, steps, spent, used,
      venom: brine > 0 && has('venom') ? 1 : 0, steal: brine > 0 && has('steal') ? 1 : 0,
      ren: win ? f.ren + (sw.ren || 0) : 0, glassWon: win ? (sw.glass || 0) : 0 };
  }

  /* What one hex costs this captain to step into. */
  function stepCost(h, o) {
    const c = TERRAIN[h.t].cost;
    if (!c) return null;
    let n = c[o.flood ? 1 : 0] - (o.cheap || 0);
    if (o.surefoot && (h.t === 'kelp' || h.t === 'reef')) n--;
    return Math.max(1, n);
  }
  /* A foe stands in the way, unless it is down in a wreck. */
  const blocks = h => h.foeN > 0 && h.site !== 'wreck';
  /* Cheapest way from `from` to everywhere on the open charts. A hex with a
     foe on it can be walked into, never through. */
  function paths(hexes, from, o) {
    const best = {}; best[from] = { cost: 0, via: null };
    const open = [from], done = {};
    while (open.length) {
      let bi = 0;
      for (let k = 1; k < open.length; k++) if (best[open[k]].cost < best[open[bi]].cost) bi = k;
      const k = open.splice(bi, 1)[0];
      if (done[k]) continue;
      done[k] = 1;
      if (k !== from && blocks(hexes[k])) continue;
      for (const n of neighbours(k)) {
        const h = hexes[n];
        if (!h || done[n]) continue;
        const c = stepCost(h, o);
        if (c == null) continue;
        const tot = best[k].cost + c;
        if (!best[n] || tot < best[n].cost) { best[n] = { cost: tot, via: k }; open.push(n); }
      }
    }
    return best;
  }
  const walkOpts = (pub, me) => ({ flood: pub.flood, cheap: me.turn ? me.turn.cheap : 0, surefoot: me.traits.some(x => x.id === 'surefoot') });
  /* Charts that could be opened from this hex. */
  function openable(slots, k) {
    const ns = neighbours(k);
    return slots.filter(s => !s.open && slotHexes(s).some(x => ns.indexOf(x) >= 0));
  }
  const exploreCost = me => EXPLORE - (me.traits.some(x => x.id === 'shortcut') ? 1 : 0);

  /* ---------------- the score at the end ---------------- */
  const SCORE = [
    { key: 'renown', label: 'Renown won' }, { key: 'sites', label: 'Pennants and lamps' }, { key: 'cards', label: 'Skills and relics' },
    { key: 'crew', label: 'The crew brought home' }, { key: 'glass', label: 'Glass in the pockets' }, { key: 'boots', label: 'Dry boots' }
  ];
  function scoreOf(p) {
    const parts = {
      renown: p.renown, sites: 2 * p.forts + 2 * p.lamps, cards: p.learnt.length + 2 * p.relics.length,
      crew: p.crew.reduce((a, x) => a + (x.hurt ? 1 : Math.ceil(CREW[x.id].cost / 3)), 0),
      glass: Math.floor(CK.reduce((a, c) => a + p.glass[c], 0) / 2), boots: Math.max(0, 5 - p.brineN)
    };
    return { parts, total: Object.values(parts).reduce((a, b) => a + b, 0) };
  }

  const MANIFEST = {
    built: ['One to four captains, with house captains in any empty chair, as rivals or together against the tide.',
      'Four captains with two cards and six traits of their own, ' + SKILLS.length + ' skills, ' + RELICS.length + ' relics, ' + Object.keys(CREW).length + ' kinds of crew and ' + Object.keys(FOES).length + ' kinds of foe.',
      'Ten charts for one or two captains, fifteen for three or four, turned and shuffled every game.',
      'Six tides, or a short evening of four.', 'A coach on every phone: what the house would do in your place, from your own view.'],
    notBuilt: ['Captains cannot fight each other. They race, and they share the bells.', 'Painted cards or map: the captains, the foes, the fights and the bells have pictures, and the rest is drawn by the page.'],
    decisions: ['In a fight the order you tap the cards is the order they are played, so the second card of a colour surges.',
      'Cards drawn or Brine lost by a card used in a fight happen after the blow has landed.',
      'New cards go on top of your deck, and so does Brine from a fight.',
      'A piece of glass that finds your pouch full of its colour is left on the sand.',
      'When the last bell rings, everyone finishes the lap, so all captains have had the same number of turns.',
      'Level on points: the most Bellguard beaten, then the most Renown, then the earlier watch.']
  };

  const Data = { VERSION, COLOURS, CK, RES, CARDS, BASE, SKILLS, RELICS, CAPTAINS, CAPS, TRAITS, CREW, TR, FOES, FAM, FAMAVG, SWELL, WATCHES, TERRAIN, SITES, BELL_NAMES, CHARTS,
    DIRS, key, slotCentre, slotsFor, slotHexes, bellsFor, neighbours, dist, xy, LEVELS, levelOf, GROWTH, START, LAPS, REST, guardsFor, GLASS_MAX, EXPLORE, COST, STAND, standingTalk,
    surges, effect, itemsOf, modesOf, alwaysOf, FIGHT, fightCalc, stepCost, blocks, paths, walkOpts, openable, exploreCost, SCORE, scoreOf, MANIFEST };
  if (typeof module !== 'undefined' && module.exports) module.exports = Data;
  else root.LeData = Data;
})(typeof window !== 'undefined' ? window : this);
