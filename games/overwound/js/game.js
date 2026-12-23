"use strict";
/* =====================================================================
   OVERWOUND: clockwork cars, racing through a toy shop after closing.

   CHANGED FROM THE ORIGINAL. This file started as js/game.js of the HEAT
   fan build in "games/Car Racing" (Apache License 2.0, see LICENSE). The
   rules, the numbers and the rival drivers are the same; the name, every
   word a player reads, the boards, the cars and the drawing code are new,
   and the first-person view and career mode are gone. The code still says
   heat, stress, engine and weather where the screen says Strain, Wobble,
   Spring and the room: see ARCHITECTURE.md for the whole list.
   ===================================================================== */


  


  
/* (TRACKS is declared above; every board registers itself via defineTrack.) */
let TRACK = TRACKS.shopfloor;   // selected track (chosen on the track-select screen)
let S = TRACK.spaces;

/* =====================================================================
   TRACK FEATURES — gravel Spots and tunnel Spaces (Heavy Rain expansion
   boards, exported straight from the HEAT track builder / checker).

   gravel : { inner:[…space indices…], outer:[…] }
            A Space has two Spots. Gravel can cover the Spot nearest the
            Race Line (inner = spot 0), the outside one (outer = spot 1),
            or both. Rule: at the end of your turn (step 9), if your car
            sits on a gravel Spot you pay 1 Heat if you have any in the
            Engine — with an empty engine the effect is simply ignored.

   tunnels: [ {from, to} … ]  inclusive runs of Spaces, wrap-aware
            (from > to means the run crosses the start line). Rule: while
            a car is on a tunnel Space its player cannot discard from
            hand — this beats any effect that would otherwise let them
            (step 8, Reduce Stress upgrades, etc). Cooldown (the card
            goes to the Engine) and Scrap (cards come off the top of the
            draw deck) are NOT discards, so both stay legal in a tunnel.
   ===================================================================== */
/* tolerate the two shapes the builder has used: {inner,outer} or a bare list */
function gravelLists(t){
  const g = (t||TRACK).gravel;
  if(!g) return {inner:[], outer:[]};
  if(Array.isArray(g)) return {inner:g, outer:[]};
  return {inner:Array.isArray(g.inner)?g.inner:[], outer:Array.isArray(g.outer)?g.outer:[]};
}
function trackHasGravel(t){ const g=gravelLists(t); return g.inner.length>0 || g.outer.length>0; }
function trackHasTunnels(t){ const r=(t||TRACK).tunnels; return Array.isArray(r) && r.length>0; }
/* is board space i inside any tunnel run? (runs may wrap past space 0) */
function inTunnelSpace(i, t){
  for(const r of (t||TRACK).tunnels||[]){
    if(r===null || r===undefined) continue;
    if(runSpaces(r, t).indexOf(i) >= 0) return true;
  }
  return false;
}
/* live-position checks for a car (only meaningful before it crosses the flag) */
function inTunnelNow(p){ return !p.finished && !finishedLine(p) && inTunnelSpace(phys(p.total)); }
function onGravel(p){
  if(p.finished || finishedLine(p)) return false;
  const g=gravelLists(), i=phys(p.total);
  return (p.spot===0 ? g.inner : g.outer).includes(i);
}
/* step 9: the gravel toll — shared by the human and the simulated drivers */
function applyGravel(p){
  if(!trackHasGravel(TRACK) || !onGravel(p)) return;
  const who = p.isBot ? p.name : (G.hotseat ? p.name : "You");
  if(p.engine>0){
    payHeat(p,1);
    log(`${who} end${p.isBot||G.hotseat?"s":""} the turn on crumbs — 1 Strain rattles out of the Spring.`,"warn");
    if(!p.isBot) toast("Crumbs! −1 Strain","hot");
  }else{
    log(`${who} end${p.isBot||G.hotseat?"s":""} the turn on crumbs, but the Spring is empty — no Strain to pay, effect ignored.`);
  }
}

/* ---------------- game state */
/* Fixed race rules — no longer player-selectable on the Race Rules sheet.
   RIVAL_CARS: every single race runs a full 10-car grid (you + 9 rivals);
   BOT_POOL below holds exactly 9 drivers, so the pack is always the same.
   How they drive is always the simulated "Like you do" model — the Legends module
   code below is kept intact (used by the Legend pace profile and championship). */
const RIVAL_CARS = 9;
const RIVAL_AI   = "sim";
/* laps for the Grand Prix option come from the circuit's own metadata */
/* Grand Prix distance = the circuit's own lap count. A point-to-point board
   is a single run, so there is only ever 1 "lap" to offer. */
const gpLaps = () => layoutOf(TRACK)==="open" ? 1 : Math.max(1, (TRACK && TRACK.defaultLaps) || 2);

const G = {
  laps:2, difficulty:0, aiMode:"sim", players:[], round:0,
  legendDeck:[], legendCard:null, legendRevealed:false,
  queue:[], active:null, stage:"setup",
  finishOrder:[], adrenalineIds:[],
  garage:"none", upgLevel:"reg",     // garage module settings
  mode:"single", champ:null,         // "single" | "champ"; champ holds season state
  event:null, pressCorners:[],       // Championship: this race's Event card & Press Corner indices
  hotseat:false, activeHuman:null, hotseatCfg:null   // pass & play: local drivers on one device
};

/* Simulated-driver profiles (used when aiMode==="sim").
   Rivals run a full deck/hand/engine and drive a whole round like a human;
   the difficulty index picks a skill profile. Fields shape *how well* they drive:
     aggression   – general willingness to push high cards / big gears
     heatFloor    – engine-heat reserve they try to protect (lower = tighter/braver)
     boostChance  – how often they Boost when it's sensible
     riskTolerance– how far over a corner limit they'll knowingly run (0–2)
     upshiftBias  – tendency to sit in higher gears
     cornerMargin – braking caution approaching corners (1 = brakes earlier) */
const SIM_PROFILES = [
  /* skill  – turns on the judgement code in simShift / simChooseCards
     rescue – how early the driver bails into a cooling gear (2 timid, 1 balanced, 0 last resort) */
  { key:0, name:"Sleepy", aggression:0.15, heatFloor:5, boostChance:0.05, riskTolerance:0, upshiftBias:0.05, cornerMargin:1, skill:1, rescue:2 },
  { key:1, name:"New in Box",   aggression:0.45, heatFloor:2, boostChance:0.30, riskTolerance:0, upshiftBias:0.40, cornerMargin:0, skill:1, rescue:2 },
  { key:2, name:"Well Oiled",      aggression:0.58, heatFloor:1, boostChance:0.45, riskTolerance:1, upshiftBias:0.55, cornerMargin:0, skill:1, rescue:1 },
  { key:3, name:"Overwound",   aggression:0.72, heatFloor:0, boostChance:0.60, riskTolerance:1, upshiftBias:0.55, cornerMargin:0, skill:1, rescue:1 } 
];
const simProfile = () => SIM_PROFILES[Math.max(0, Math.min(SIM_PROFILES.length-1, G.difficulty))];
/* Per-driver profile. Every rival normally uses the chosen difficulty profile,
   but an "ace" (Captain Sprocket) drives a profile that is never weaker than the field on
   any dimension — pushes harder, hits Boost more, upshifts sooner and protects a bit
   less Heat — so he's reliably one of the two fastest bots at any difficulty.
   Heat management stays sane (heatFloor kept ≥1, riskTolerance not forced to the
   spin-happy max) so the edge doesn't turn into self-inflicted spin-outs. */
function profileForBot(p){
  const base = simProfile();
  if(!(p && p.ace)) return base;
  /* Nudged toward the optimum, NOT toward recklessness: the old rule forced
     aggression .97 / upshiftBias .95, which measured as the SLOWEST car on the
     grid. Same gearing discipline and corner judgement as the tier he rides on. */
  return Object.assign({}, base, {
    aggression : Math.min(0.80, base.aggression  + 0.12),
    heatFloor  : Math.max(0,    base.heatFloor   - 1),
    boostChance: Math.min(0.75, base.boostChance + 0.15),
    rescue     : Math.min(base.rescue === undefined ? 1 : base.rescue, 1)
  });
}
const botDelay   = () => 220;
/* choose all combinations of k items from arr (small hands only) */
function kcombos(arr,k){
  const out=[];
  (function rec(start,acc){
    if(acc.length===k){ out.push(acc.slice()); return; }
    for(let i=start;i<arr.length;i++){ acc.push(arr[i]); rec(i+1,acc); acc.pop(); }
  })(0,[]);
  return out;
}

const BOT_POOL = [
  {name:"Captain Sprocket", color:"#2f9e4f"},
  {name:"Pepperpot",        color:"#ff7a1a"},
  {name:"Lady Ratchet",     color:"#ffd21f"},
  {name:"Midnight Tin",     color:"#3f4560"},
  {name:"Duchess Cog",      color:"#e0322c"},
  {name:"Button",           color:"#2477d4"},
  {name:"Old Whirr",        color:"#b4bac6"},
  {name:"Snowdrop",         color:"#ffffff"},
  {name:"Tumbledown Ted",   color:"#ff7fb0"}
];

/* Legend cards: top speed + diamond value (approximating the module deck) */
const LEGEND_CARDS = [
  {ts:11,d:1},{ts:12,d:0},{ts:12,d:3},{ts:13,d:2},{ts:14,d:1},
  {ts:15,d:3},{ts:16,d:2},{ts:17,d:0},{ts:10,d:2},{ts:18,d:1}
];

/* ============================================================
   GARAGE MODULE — the 60 Upgrade cards (the Garage module, retooled;
   transcribed from the
   "Heat - Garage Module, Regular and Advanced Upgrade Cards 2025"
   sheet). Cards 1–17 are the Regular tier, 18–60 the Advanced tier
   (49–60 are the Blower Scoop / Ram Prow designs added later —
   they introduce the Super Cool and Draft symbols).
   Fields:
     v        fixed speed value
     choice   pick-one speed values (e.g. Brakes)
     plus     number of ＋ flips added to the speed
     heat     mandatory: pay # Heat when revealed (can't pay → card is
              discarded and replaced by a flipped Basic card)
     scrap    mandatory: flip # cards from draw deck to discard
     limit    mandatory: your corner speed limits are adjusted by # this turn
     cool     optional: +# Cooldown available in React
     stress   optional: discard up to # Stress cards from hand
     slip     optional: +# spaces if you slipstream this turn
     salvage  optional: shuffle up to # discard cards back into the deck
     refresh  optional: put this card on top of the deck in step 9
     direct   optional: may be played from hand during React
     accel    optional: +1 speed per ＋ symbol used this turn
     supercool optional (React): pull up to # Heat cards straight out of
              the DISCARD pile and return them to the Engine
     draft    optional (React): move up to # spaces forward. Every space
              moved into/through must be completely free of cars, and the
              space in front of the landing space must hold at least one
              car. Adds no speed, but crossed corner lines still get
              checked. It is NOT slipstream — it may cross the finish
              line. Multiple Draft symbols pool their values.
     xslip    optional (step 6): Extra Slipstream — after a slipstream that
              leaves the car in a NEW slipstream position, the car may
              slipstream again (full move; all round slipstream bonuses
              re-apply, evaluated at the new position). One extra
              slipstream per symbol. Never across the Finish Line, and
              every corner line crossed still triggers Check Corner.
              (Heavy Rain expansion symbol.)
     xheat    this is an Extra Heat card (rides in the deck, +1 heat pool)
   If any icon on your printed cards differs, fix it here — one line per card. */
const UPGRADE_CARDS = [
  {id:1,  name:"Rubber Tyres",  plus:4},
  {id:2,  name:"Rubber Tyres",  plus:3},
  {id:3,  name:"Rubber Tyres",  plus:1, cool:3},
  {id:4,  name:"Tin Body",           v:3, stress:2},
  {id:5,  name:"Tin Body",           v:5, stress:1},
  {id:6,  name:"Tin Body",           v:1, stress:3},
  {id:7,  name:"Felt Brakes",         choice:[1,2,3,4]},
  {id:8,  name:"Felt Brakes",         choice:[1,3]},
  {id:9,  name:"Felt Brakes",         choice:[2,4]},
  {id:10, name:"Felt Brakes",         choice:[1,5]},
  {id:11, name:"Oil Can", v:6, heat:2, cool:3},
  {id:12, name:"Oil Can", v:1, cool:2},
  {id:13, name:"Oil Can", v:3, cool:3},
  {id:14, name:"Tow String",         v:1, slip:2},
  {id:15, name:"Tow String",         v:2, slip:2},
  {id:16, name:"Tow String",         v:3, slip:2},
  {id:17, name:"Extra Strain",     xheat:true},
  {id:18, name:"Tin Body",           v:6, stress:3, heat:1, adv:true},
  {id:19, name:"Tin Body",           v:2, stress:1, cool:1, scrap:2, adv:true},
  {id:20, name:"Tin Body",           v:2, stress:1, slip:1, adv:true},
  {id:21, name:"Oil Can", v:4, scrap:2, cool:1, adv:true},
  {id:22, name:"Magnet",           v:2, salvage:2, adv:true},
  {id:23, name:"Magnet",           plus:1, salvage:2, adv:true},
  {id:24, name:"Loose Flywheel",      v:1, direct:true, adv:true},
  {id:25, name:"Loose Flywheel",      v:2, direct:true, scrap:1, adv:true},
  {id:26, name:"Loose Flywheel",      v:3, direct:true, scrap:2, adv:true},
  {id:27, name:"Loose Flywheel",      v:4, heat:1, direct:true, cool:1, adv:true},
  {id:28, name:"Loose Flywheel",      v:1, plus:1, direct:true, accel:true, adv:true},
  {id:29, name:"Tow String",         plus:1, slip:3, adv:true},
  {id:30, name:"Tow String",         v:1, heat:1, slip:3, adv:true},
  {id:31, name:"Tow String",         choice:[1,2], slip:1, adv:true},
  {id:32, name:"Bedspring",     v:2, refresh:true, stress:1, adv:true},
  {id:33, name:"Bedspring",     v:2, refresh:true, cool:1, adv:true},
  {id:34, name:"Bedspring",     v:4, refresh:true, scrap:1, adv:true},
  {id:35, name:"Bedspring",     v:1, refresh:true, slip:1, adv:true},
  {id:36, name:"Sticky Wheels",          v:2, limit:-1, cool:3, adv:true},
  {id:37, name:"Sticky Wheels",          v:1, limit:1, adv:true},
  {id:38, name:"Sticky Wheels",          v:2, limit:1, adv:true},
  {id:39, name:"Sticky Wheels",          v:3, limit:-1, cool:2, adv:true},
  {id:40, name:"Sticky Wheels",          plus:1, limit:1, slip:1, cool:1, adv:true},
  {id:41, name:"Sticky Wheels",          plus:2, limit:2, adv:true},
  {id:42, name:"Bottle Rocket",  v:7, heat:2, cool:3, adv:true},
  {id:43, name:"Bottle Rocket",  v:8, heat:1, scrap:6, adv:true},
  {id:44, name:"Paper Wings",          v:4, heat:1, limit:2, adv:true},
  {id:45, name:"Paper Wings",          v:3, heat:1, limit:2, adv:true},
  {id:46, name:"Paper Wings",          v:6, heat:2, limit:3, adv:true},
  {id:47, name:"Rubber Tyres",  plus:2, accel:true, adv:true},
  {id:48, name:"Extra Strain",     xheat:true, adv:true},
  {id:49, name:"Bellows",     v:1, supercool:1, salvage:4, limit:-1, adv:true},
  {id:50, name:"Bellows",     v:0, stress:1, supercool:1, slip:1, adv:true},
  {id:51, name:"Bellows",     v:1, scrap:1, cool:1, supercool:1, adv:true},
  {id:52, name:"Bellows",     v:3, scrap:3, supercool:1, adv:true},
  {id:53, name:"Bellows",     v:4, scrap:4, supercool:1, adv:true},
  {id:54, name:"Bellows",     plus:1, supercool:1, limit:-1, refresh:true, adv:true},
  {id:55, name:"Fish Hook",     plus:1, draft:3, adv:true},
  {id:56, name:"Fish Hook",     v:0, direct:true, draft:1, refresh:true, adv:true},
  {id:57, name:"Fish Hook",     v:2, draft:2, salvage:2, scrap:5, adv:true},
  {id:58, name:"Fish Hook",     v:3, draft:1, scrap:3, limit:1, adv:true},
  {id:59, name:"Fish Hook",     v:4, draft:1, refresh:true, scrap:4, adv:true},
  {id:60, name:"Fish Hook",     v:6, draft:2, heat:1, adv:true},
  {id:61, name:"Roller Skate", plus:1, xslip:1, limit:1, stress:1, adv:true},
  {id:62, name:"Roller Skate", v:1, xslip:1, slip:1, adv:true},
  {id:63, name:"Roller Skate", v:2, xslip:1, direct:true, adv:true},
  {id:64, name:"Roller Skate", choice:[2,3], xslip:1, adv:true},
  {id:65, name:"Roller Skate", v:1, xslip:1, refresh:true, adv:true},
  {id:66, name:"Roller Skate", choice:[4,6], xslip:1, heat:1, adv:true},
];
const upgradeById = id => UPGRADE_CARDS.find(u=>u.id===id);
/* expected speed of an upgrade (for bot valuation & previews) */
function upgExpected(def){
  let e = def.v||0;
  if(def.choice) e = Math.max(...def.choice);
  if(def.plus) e += 2.5*def.plus;
  return e;
}
/* min/max possible speed of an upgrade */
function upgSpan(def){
  let lo = def.v||0, hi = def.v||0;
  if(def.choice){ lo = Math.min(...def.choice); hi = Math.max(...def.choice); }
  if(def.plus){ lo += def.plus*1; hi += def.plus*4; }
  return [lo,hi];
}
/* bot draft valuation: expected speed + symbol worth − costs */
function upgScore(def, prof){
  if(def.xheat) return 0.5;                 // extra heat: mostly a dead pick for bots
  let s = upgExpected(def);
  s += (def.cool||0)*0.8 + (def.stress||0)*0.6 + (def.slip||0)*0.35
     + (def.salvage||0)*0.5 + (def.refresh?0.9:0) + (def.direct?1.1:0)
     + (def.accel?0.6:0) + (def.limit||0)*1.1
     + (def.supercool||0)*0.9 + (def.draft||0)*0.4    // Air Intake / Front Wing symbols
     + (def.xslip||0)*0.4;                             // Sliding Skirts — Extra Slipstream
  s -= (def.heat||0)*(prof ? (1.4-prof.aggression) : 0.9);
  s -= (def.scrap||0)*0.15;
  return s;
}
/* short symbol chips for card rendering / draft market */
function upgChips(def){
  const c=[];
  if(def.heat)   c.push(`<span class="chip m">🔥${def.heat}</span>`);
  if(def.scrap)  c.push(`<span class="chip m">🗑${def.scrap}</span>`);
  if(def.limit)  c.push(`<span class="chip m">⌀${def.limit>0?"+":""}${def.limit}</span>`);
  if(def.cool)   c.push(`<span class="chip c">❄${def.cool}</span>`);
  if(def.stress) c.push(`<span class="chip s">＋↓${def.stress}</span>`);
  if(def.slip)   c.push(`<span class="chip g">≫+${def.slip}</span>`);
  if(def.xslip)  c.push(`<span class="chip g">≫≫${def.xslip>1?def.xslip:""}</span>`);
  if(def.supercool)c.push(`<span class="chip c">🧲${def.supercool}</span>`);
  if(def.draft)  c.push(`<span class="chip g">⇥${def.draft}</span>`);
  if(def.salvage)c.push(`<span class="chip">👁${def.salvage}</span>`);
  if(def.refresh)c.push(`<span class="chip">⟳</span>`);
  if(def.direct) c.push(`<span class="chip">☞</span>`);
  if(def.accel)  c.push(`<span class="chip">⚡＋</span>`);
  return c.join("");
}
function upgValueLabel(def){
  if(def.xheat) return "🔥";
  const parts=[];
  if(def.choice) parts.push(def.choice.join("|"));
  else if(def.v!==undefined) parts.push(String(def.v));
  if(def.plus) parts.push("＋".repeat(def.plus));
  return parts.join("") || "＋";
}

/* ============================================================
   CHAMPIONSHIP SYSTEM — Sponsorship cards, Event cards, Press Corner
   (Advanced Play & Championship System booklet, pp. 8–10.)

   SPONSORSHIP CARDS — one-time-use upgrades. Drawn straight into the HAND
   (event grant / Press Corner), never shuffled into the deck — except cards
   carried over from a previous race, which the rulebook shuffles into the
   draw deck at setup. Played like any upgrade; if one is in your Play Area
   at end of turn it is REMOVED FROM THE GAME instead of discarded. You may
   also discard one from hand (then it lives in your discard pile like any
   card). Unused cards carry over between races; worthless when the season
   ends. The real deck is 7 copies each of 8 sponsors; the two Heavy Rain
   sponsors (E.Mercury, Eole Wings) are included too since this build already
   supports their Super Cool / Draft symbols. Turn SPONSOR_HEAVY_RAIN off for
   the strict base-game deck. */
const SPONSOR_HEAVY_RAIN = true;
const SPONSOR_CARDS = [
  {id:101, name:"Tagalong String Co.", v:1, slip:2,      sponsor:true},
  {id:102, name:"Stickwell Glue",      v:3, limit:1,     sponsor:true},
  {id:103, name:"Featherfoot Felt",    choice:[1,2,3,4], sponsor:true},
  {id:104, name:"Glugg's Fine Oil",    v:4, cool:2,      sponsor:true},
  {id:105, name:"Boomer & Daughter",   v:6,              sponsor:true},
  {id:106, name:"Puffin Bellows",      v:0, supercool:2, sponsor:true},
  {id:107, name:"Hook, Line & Co.",    v:5, draft:2,     sponsor:true},
  {id:108, name:"Rollabout Skates",    choice:[0,4], xslip:1, sponsor:true},
  {id:109, name:"Whizzbang Works",     v:2, direct:true, sponsor:true},
  /* The original gives these two the same id and misspells "sponsor", so the
     second is never dealt and the first is not used up. Put right here. */
  {id:110, name:"Second-Hand Sue",     v:4, salvage:2,   sponsor:true},
  {id:111, name:"Rocket Royale",       v:7, limit:-1,    sponsor:true},
];
const sponsorById = id => SPONSOR_CARDS.find(s=>s.id===id);
function makeSponsorCard(def){ return Object.assign(makeCard("upg"), {def}); }
function buildSponsorDeck(){
  const pool=[];
  for(const s of SPONSOR_CARDS){
    if(s.hr && !SPONSOR_HEAVY_RAIN) continue;
    for(let i=0;i<7;i++) pool.push(s.id);
  }
  return shuffle(pool);
}

/* EVENT CARDS — one per race: sponsorship cards dealt at the start, where the
   press is camped (corner indices, wrapped to the track's corner count), and a
   special rule. Texts follow the 10 base-game events; the 1963 USA opener's
   rule text isn't documented anywhere I trust, so it ships as the one
   fan-flavoured stand-in (marked). Hooks:
     sponsor      cards dealt into the starting hand
     press        corner indices (A=0, B=1 …) for the Press standees
     laps         ±1 race distance
     hand         hand size for this race (default 7)
     setupHeat    heat-pool change, rides WEATHER_HEAT_MOD (+1 = extra in Engine)
     setupStress  stress cards in/out of the deck, rides WEATHER_STRESS_MOD
     lap1sponsor  first 3 drivers to complete lap 1 gain a Sponsorship
     speed15      reaching Speed 15+ in a turn gains a Sponsorship
     overtake3    passing 3+ cars in one turn gains a Sponsorship
     top3bonus    podium finishers bank +1 championship point
     spinDQ       any spin-out disqualifies: out of the race, no points */
const EVENT_CARDS = [
  {key:"grandstand", name:"Opening Night", flavor:"Everyone is on the shelves to watch",
   text:"The first three drivers to finish lap 1 each get a Gift card.",
   sponsor:2, press:[0], lap1sponsor:true},
  {key:"speedrun",   name:"The Need for Whizz", flavor:"The little rocket dared you",
   text:"Every turn you reach a Speed of 15 or more, you get a Gift card.",
   sponsor:1, press:[1], speed15:true},
  {key:"shortrace",  name:"Early Delivery", flavor:"The milk van is at the corner",
   text:"Tonight's race is one lap shorter than usual.",
   sponsor:1, press:[2], laps:-1},
  {key:"hotengines", name:"Fresh Springs", flavor:"Straight out of the box",
   text:"Every spring can take 1 extra Strain tonight.",
   sponsor:2, press:[4], setupHeat:1},
  {key:"endurance",  name:"The Long Night", flavor:"Bank holiday. Nobody is opening up",
   text:"One lap longer than usual, and everyone holds 8 cards.",
   sponsor:1, press:[2,4], laps:1, hand:8},
  {key:"bigpurse",   name:"The Top Shelf", flavor:"Winners sit where the good toys sit",
   text:"The first 3 drivers home get 1 extra cup point.",
   sponsor:1, press:[2], top3bonus:true},
  {key:"showcase",   name:"Somebody's Birthday", flavor:"The wrapping paper is everywhere",
   text:"Presents all round: everyone starts with 3 Gift cards.",
   sponsor:3, press:[0]},
  {key:"overtakes",  name:"Mind Your Paint", flavor:"It is going to be close racing",
   text:"Overtake 3 or more cars in one turn and you get a Gift card.",
   sponsor:1, press:[1], overtake3:true},
  {key:"austerity",  name:"Half Wound", flavor:"Somebody has hidden the big key",
   text:"Every spring takes 2 less Strain, every deck has 1 less Wobble, and everyone holds 6 cards.",
   sponsor:1, press:[3], setupHeat:-2, setupStress:-1, hand:6},
  {key:"suddendeath",name:"Fragile", flavor:"This way up. Handle with care",
   text:"Everyone shuffles in 1 extra Wobble. If you tumble off the track, that is it: you are out of the race and score nothing.",
   sponsor:0, press:[3], setupStress:1, spinDQ:true},
];

/* hand size for the current race (Event cards can raise/lower it) */
function handSize(){ return (G.event && G.event.hand) || 7; }
/* is this corner-line total a Press Corner line? (any lap) */
function isPressLine(ct){
  if(!G.pressCorners || !G.pressCorners.length) return false;
  const at = phys(ct);                       // line's physical space
  return G.pressCorners.some(i=>TRACK.corners[i] && phys(TRACK.corners[i].at)===at);
}
/* deal n Sponsorship cards straight into a driver's hand (champ only).
   Deck empty → reshuffle the cards PLAYED since the race start (rulebook);
   still empty → nothing. Legend pace-bots never hold cards. */
function gainSponsor(p, n, why){
  const ch=G.champ; if(!ch || !ch.sponsorDeck) return 0;
  if(p.isBot && !p.sim) return 0;
  let got=0;
  for(let i=0;i<n;i++){
    if(!ch.sponsorDeck.length && ch.sponsorUsed.length){
      ch.sponsorDeck=shuffle(ch.sponsorUsed.splice(0));
      log("Gift card deck reshuffled from this race's used cards.");
    }
    const id=ch.sponsorDeck.pop(); if(id===undefined) break;
    p.hand.push(makeSponsorCard(sponsorById(id))); got++;
  }
  if(got){
    const who = p.isBot||G.hotseat ? p.name : "You";
    log(`🤝 ${who} gain${p.isBot?"s":""} ${got} Gift card${got>1?"s":""}${why?` — ${why}`:""}.`, p.isBot?"":"me");
    if(!p.isBot){ toast(`🤝 Gift card${got>1?"s":""}!`); renderGauges(); }
  }
  return got;
}
/* end-of-turn sponsorship awards: Press Corner passes logged during the turn,
   plus the per-turn Event bonuses. Nothing pays out on a spin-out turn. */
function resolveTurnSponsors(p){
  if(!G.champ) return;
  const ev=G.event||{};
  if(p.spunOut){ p.pressPending && p.pressPending.clear(); return; }
  let n=0, whys=[];
  if(p.pressPending && p.pressPending.size){
    n += p.pressPending.size * (ev.press2x?2:1);
    whys.push("Crowd Corner"); p.pressPending.clear();
  }
  if(ev.speed15 && p.speed>=15){ n++; whys.push(`speed ${p.speed}`); }
  if(ev.overtake3 && p._aheadBefore){
    const passed=[...p._aheadBefore].filter(id=>{
      const q=G.players.find(x=>x.id===id);
      return q && !q.finished && (p.total>q.total || (p.total===q.total && p.spot<q.spot));
    }).length;
    if(passed>=3) { n++; whys.push(`${passed} overtakes`); }
  }
  if(ev.lap1sponsor && !p._lap1Paid && p.total>=S){
    p._lap1Paid=true;
    if((G._lap1Count=(G._lap1Count||0)+1)<=3){ n++; whys.push("lap-1 sprint"); }
  }
  if(n) gainSponsor(p, n, whys.join(" · "));
}

/* ---------------- helpers */
const $ = s => document.querySelector(s);
/* html-escape for anything dropped into innerHTML (screens are built as strings) */
const esc = s => String(s==null?"":s).replace(/[<>&"]/g, ch=>({"<":"&lt;",">":"&gt;","&":"&amp;",'"':"&quot;"}[ch]));
const shuffle = a => { for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];} return a; };
/* =====================================================================
   TRACK LAYOUT — how the strip of Spaces is wired up. Set per circuit with
   `layout:` (default "loop" when the field is absent, so every existing
   board keeps behaving exactly as before).

     "loop"    a normal circuit. The last Space joins back to Space 0 and the
               start/finish chequer sits on that join. Race = laps × spaces.

     "open"    point-to-point. Space 0 is the START, the last Space is the
               FINISH, and the two ends NEVER join: nothing wraps, tunnels
               can't run past the end, and no car crosses the flag and
               carries on. Always a single run (laps forced to 1).
               Race distance = spaces. Drag strips, sprints, hillclimbs.

     "leadin"  a one-off run-up joined to a lap. Spaces 0 … lapStart-1 are
               driven ONCE off the start line; the cars then join the circuit
               at Space lapStart and go round lapStart … spaces-1 for `laps`
               laps — the last Space joins back to lapStart (NOT to Space 0),
               and the start/finish chequer sits on THAT join.
               Race distance = lapStart + laps × (spaces − lapStart).

   Everything downstream works in `total` (spaces travelled since the start
   line, negative on the grid); phys() is the one place that maps a total to
   a physical Space, so getting it right here fixes movement, blocking,
   corner checks, sectors, tunnels and the car sprites in one go.
   ===================================================================== */
function layoutOf(t){
  const L = ((t||TRACK).layout || "loop");
  return (L==="open" || L==="leadin") ? L : "loop";
}
/* first Space of the repeating lap — 0 for anything that isn't a lead-in.
   A nonsense lapStart (0, negative, past the end) degrades to a plain loop. */
function lapStartOf(t){
  t = t || TRACK;
  if(layoutOf(t) !== "leadin") return 0;
  const ls = Math.round(+t.lapStart || 0);
  return (ls > 0 && ls < t.spaces) ? ls : 0;
}
function lapLenOf(t){ t = t || TRACK; return t.spaces - lapStartOf(t); }
/* live shorthands for the circuit currently loaded (kept in step by syncLayout) */
let LAYOUT = "loop", LAP_START = 0, LAP_LEN = 0;
function syncLayout(){
  LAYOUT    = layoutOf(TRACK);
  LAP_START = lapStartOf(TRACK);
  if(LAYOUT === "leadin" && LAP_START === 0) LAYOUT = "loop";   // bad data → plain circuit
  LAP_LEN   = S - LAP_START;
}
/* the total at which lap `k` has been completed — used by anything that asks
   "who led at the end of lap 1?" */
function lapEndTotal(k){
  if(LAYOUT==="open")   return raceDist();
  if(LAYOUT==="leadin") return LAP_START + Math.min(k, raceLaps())*LAP_LEN;
  return Math.min(k, raceLaps())*S;
}
/* laps actually raced (a point-to-point board is always a single run) */
const raceLaps = () => LAYOUT==="open" ? 1 : Math.max(1, (typeof G!=="undefined" && G.laps) || 1);
/* the total at which a car has taken the chequered flag */
function raceDist(){
  if(LAYOUT==="open")   return S;                            // start line → past the last Space
  if(LAYOUT==="leadin") return LAP_START + raceLaps()*LAP_LEN;
  return raceLaps()*S;
}
/* which lap a total sits on (1-based); an open board is always lap 1 */
function lapOfTotal(total){
  if(LAYOUT==="open") return 1;
  const t = Math.max(total, 0);
  if(LAYOUT==="leadin")
    return t < LAP_START ? 1 : Math.min(raceLaps(), Math.floor((t-LAP_START)/LAP_LEN)+1);
  return Math.min(raceLaps(), Math.floor(t/S)+1);
}
/* total → physical Space. Negative totals are the starting grid: on a loop
   they wrap round to the tail of the board (which is where the printed grid
   boxes are), on open / lead-in boards there is no road back there, so they
   stay negative and are drawn as virtual Spaces off the front of the strip. */
const phys = t => {
  if(LAYOUT==="open") return t;                              // never wraps, either end
  if(t < 0) return LAYOUT==="loop" ? ((t % S) + S) % S : t;
  if(LAYOUT==="leadin") return t < LAP_START ? t : LAP_START + ((t-LAP_START) % LAP_LEN);
  return t % S;
};
/* physical neighbours, layout aware. nextSpace returns -1 for "there is no
   next Space" (the end of an open board) so drawing walks can just stop. */
function nextSpace(i){
  if(i < 0) return i+1;                                      // grid run-up onto the board
  if(i < S-1) return i+1;
  if(LAYOUT==="open")   return -1;
  if(LAYOUT==="leadin") return LAP_START;
  return 0;
}
function prevSpace(i){
  if(LAYOUT==="leadin" && i===LAP_START) return S-1;         // the lap's join, not the lead-in
  if(i > 0) return i-1;
  return LAYOUT==="loop" ? ((i-1) % S + S) % S : i-1;         // open/lead-in: off the front
}
/* the traced board point for a Space index, with virtual points extrapolated
   off either end so the grid boxes, the start line and any run-off past the
   flag have somewhere to be drawn on open / lead-in boards. */
function tracePt(i, t){
  t = t || TRACK;
  const P = t.spacePts, n = t.spaces, L = layoutOf(t), ls = lapStartOf(t), ll = n - ls;
  if(i >= 0 && i < n) return P[i];
  if(L === "loop") return P[((i % n) + n) % n];
  if(i >= n) return L==="leadin" ? P[ls + ((i-n) % ll)]
                                 : [P[n-1][0] + (P[n-1][0]-P[n-2][0])*(i-(n-1)),
                                    P[n-1][1] + (P[n-1][1]-P[n-2][1])*(i-(n-1))];
  return [P[0][0] + (P[1][0]-P[0][0])*i, P[0][1] + (P[1][1]-P[0][1])*i];
}
/* the run of Spaces a tunnel entry covers, walked in track order so it stops
   dead at the end of an open board and rejoins at lapStart on a lead-in */
function runSpaces(r, t){
  t = t || TRACK;
  const n = t.spaces, L = layoutOf(t), ls = lapStartOf(t);
  const norm = v => ((v % n) + n) % n;
  const from = norm(typeof r === "number" ? r : r.from);
  const to   = norm(typeof r === "number" ? r : (r.to===undefined ? r.from : r.to));
  const out = [];
  let i = from;
  for(let k=0; k<n; k++){
    out.push(i);
    if(i === to) break;
    if(i >= n-1){
      if(L === "open") break;                                // no wrap: the run just ends
      i = (L === "leadin") ? ls : 0;
    } else i++;
  }
  return out;
}
syncLayout();
function log(msg, cls){
  const el = document.createElement("div"); if(cls) el.className = cls;
  el.textContent = msg;
  $("#logbody").prepend(el);
  $("#logtoggle").textContent = "▸ " + msg;
}
let toastTimer=null;
function toast(msg, hot){
  const t=$("#toast"); t.textContent=msg; t.className = hot ? "show hot" : "show";
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.classList.remove("show"), 2100);
}
const wait = ms => new Promise(r=>setTimeout(r,ms));
window.G = G; // exposed for debugging/tests
/* stale-tap guard: every interactive stage arms a token; handlers from a
   previous render (detached panels, double-taps) become no-ops */
let uiToken=0;
const arm = () => ++uiToken;
const live = tk => tk===uiToken;

/* ---------------- cards */
function makeCard(t,v){ return {t, v:(v===undefined?null:v), id:Math.random().toString(36).slice(2)}; }
function cardLabel(c){
  switch(c.t){
    case "speed": return {cv:c.v, ct:"Speed", cls:"speed pic p"+c.v};
    case "up0":   return {cv:0,  ct:"Starting Part", cls:"up pic p0"};
    case "up5":   return {cv:5,  ct:"Starting Part", cls:"up pic p5"};
    case "upheat":return {cv:"!", ct:"Extra Strain", cls:"heatc pic pstrain"};
    case "heat":  return {cv:"!", ct:"Strain", cls:"heatc pic pstrain"};
    case "stress":return {cv:"+", ct:"Wobble", cls:"stressc pic pwobble"};
    case "upg":   return {cv:upgValueLabel(c.def), ct:c.def.name, cls:"garage"+(c.def.curse?" curse":"")+(c.def.sponsor?" sponsor":""), def:c.def};
  }
}
/* build a playable card from a garage upgrade definition. Extra Heat upgrades
   are literal Heat cards that start in the draw deck (the "upheat" type). */
function makeUpgCard(def){
  if(def.xheat) return Object.assign(makeCard("upheat"), {xheat:true});
  return Object.assign(makeCard("upg"), {def});
}
const isHeat   = c => c.t==="heat" || c.t==="upheat";
const isStress = c => c.t==="stress";
const isUpg    = c => c.t==="upg";
const isSpeed14= c => c.t==="speed";           // "original 1–4" cards only
const isCurse    = c => c.t==="upg" && c.def && c.def.curse;
const discardable = c => !isHeat(c) && !isStress(c) && !isCurse(c);

/* ---------------- heat conservation
   The map defines the total pool of Heat per car (Pukekohe: 6). Weather /
   road-condition modifiers would adjust heatCap(), never the invariant:
   engine + Heat cards in deck/discard/hand/play must NEVER exceed the cap.
   The starting "upgrade Heat" card counts as one of those 6 — it starts in
   the deck, so the Engine starts with cap−1. cooling it back down (hand→Engine)
   is a transfer, not creation. */
let WEATHER_HEAT_MOD = 0;   // weather car-setup: pool size change (+1 / −1 heat in/out of the game)
let WEATHER_STRESS_MOD = 0; // weather car-setup: stress cards added to / removed from the deck
function heatCap(){ return TRACK.heat + WEATHER_HEAT_MOD; }
/* per-driver pool cap: Extra Heat garage upgrades ride in the deck and grow
   the pool by 1 each (they ARE additional heat cards, by design) */
function heatCapFor(p){ return Math.max(1, heatCap() + (p ? (classOf(p).tank||0) + (p.xheat||0) : 0)); }
function totalHeat(p){
  const n = a => a.filter(isHeat).length;
  return p.engine + n(p.deck) + n(p.discard) + n(p.hand) + n(p.play);
}
/* defensive check after every heat mutation: clamp + shout if the pool grew */
function auditHeat(p, ctx){
  if(p.isBot && !p.sim) return;          // Legend bots have no heat pool; sim drivers do
  const t = totalHeat(p), cap = heatCapFor(p);
  if(t > cap){
    const over = t - cap;
    p.engine = Math.max(0, p.engine - over);
    if(!p.isBot) log(`Strain audit (${ctx}): pool hit ${t}/${cap} — Spring clamped by ${over}.`, "warn");
  }
}

/* ---------------- vehicle classes (wasteland garages)
   Each class trades on three axes that must roughly cancel out:
     deck total   — sum of the 12 speed cards (baseline 30)
     Engine         — Heat-pool delta vs the track's printed pool (baseline 6)
     cornering    — permanent corner-limit adjustment, Cooldown rates,
                    slipstream base distance and spin-out severity.
   deck[]   = how many 1s / 2s / 3s / 4s ride in the deck (always 12 cards)
   cool{}   = Cooldown available per gear in React
   starters = the 3 class cards that replace the classic 0 / 5 / Heat trio
              (each keeps one Heat card riding in the deck, like the core game) */
const VEHICLE_CLASSES = [
  { key:"ghost", icon:"🏎️", name:"The Tin Racer", art:"assets/toys/racer-big.webp?v=2",
    tag:"The one on the box lid",
    deck:[3,3,3,3], tank:0, stress:0, limitAdj:0, slipBase:2, spinStress:0,
    cool:{1:3, 2:1},
    starters:[ {name:"Freewheel", v:0}, {name:"Full Wind", v:5}, {xheat:true} ],
    blurb:"A bit of everything. An even deck (three each of 1 to 4), a spring that takes 6 Strain, and the corner limits as painted. In gears 1 and 2 it eases 3 and 1. Start with this one." },
  { key:"v8", icon:"🛻", name:"The Big Lorry", art:"assets/toys/lorry-big.webp?v=2",
    tag:"Terrific in a straight line",
    deck:[2,2,4,4], tank:+2, stress:0, limitAdj:-1, slipBase:2, spinStress:0,
    cool:{1:2},
    starters:[ {name:"Downhill Run", v:5, scrap:1}, {name:"Drop of Oil", v:0, cool:1}, {xheat:true} ],
    blurb:"A fast deck (2, 2, 4 and 4 cards of 1 to 4) and a huge spring that takes 8 Strain. But every corner limit is 1 LOWER for you, and it only eases in gear 1. Lean on that spring." },
  { key:"bike", icon:"🫧", name:"The Bubble", art:"assets/toys/bubble-big.webp?v=2",
    tag:"Three wheels, no fear of corners",
    deck:[4,3,3,2], tank:-2, stress:0, limitAdj:+1, slipBase:3, spinStress:1,
    cool:{1:3, 2:1},
    starters:[ {name:"Tiptoe", v:0, limit:1}, {name:"Bounce", v:4, heat:1}, {xheat:true} ],
    blurb:"A slow deck (4, 3, 3 and 2 cards of 1 to 4) and a tiny spring that takes 4 Strain. But every corner limit is 1 HIGHER for you, and you tag along 3 spaces instead of 2. Tumbling gives you 1 extra Wobble." },
  { key:"buggy", icon:"🐞", name:"The Beetle", art:"assets/toys/beetle-big.webp?v=2",
    tag:"Never the fastest. Never stuck, either",
    deck:[3,3,3,3], tank:-1, stress:+1, limitAdj:0, slipBase:2, spinStress:0,
    cool:{1:3, 2:1, 3:1, 4:1},
    starters:[ {name:"Bit of Tape", v:0, salvage:2}, {name:"Flap of Wings", v:5, heat:1}, {xheat:true} ],
    blurb:"An even deck, a spring that takes 5 Strain, and 1 extra Wobble in the deck. It can ease in EVERY gear, and its own cards bring used ones back. The steady choice." },
];
const classByKey = k => VEHICLE_CLASSES.find(c=>c.key===k) || VEHICLE_CLASSES[0];
const classOf    = p => classByKey(p && p.cls);
const randomClassKey = () => VEHICLE_CLASSES[Math.floor(Math.random()*VEHICLE_CLASSES.length)].key;
const classChip  = p => { const c=classOf(p); return `${c.icon} ${c.name}`; };

/* ---------------- players */
/* a fresh, shuffled starting deck.
   Core game:      12 class speed cards + the class's 3 starter cards + stress.
   Garage / champ: 12 class speed cards + the driver's drafted Upgrade cards
                   + stress (starter cards go back in the box, per the rules). */
function buildDeck(upgrades, clsKey){
  const cls = classByKey(clsKey);
  const deck = [];
  cls.deck.forEach((n,i)=>{ for(let k=0;k<n;k++) deck.push(makeCard("speed", i+1)); });
  if(upgrades) upgrades.forEach(id => deck.push(makeUpgCard(upgradeById(id))));
  else cls.starters.forEach(def => deck.push(makeUpgCard(def)));
  const nStress = Math.max(0, TRACK.stress + WEATHER_STRESS_MOD + (cls.stress||0));
  for(let i=0;i<nStress;i++) deck.push(makeCard("stress"));
  return shuffle(deck);
}
/* per-round upgrade scratch fields, reset every round */
function resetRoundScratch(p){
  p.speed=0; p.crossings=[]; p.boostUsed=false; p.cooldownLeft=0;
  p.adrenaline=false; p.adrSpeedUsed=false; p.cluttered=false; p.spunOut=false;
  if(p.pressPending) p.pressPending.clear();
  p.limitAdj=(classOf(p).limitAdj||0); p.plusUsed=0; p.slipBonus=0; p.accelUsed=false;   // class cornering baked in — upgrade symbols stack on top
  p.draftUsed=0; p._xslipLeft=0;
  p.refreshIds=new Set(); p.usedSym=new Set();
}
/* ---- hotseat helpers: every human-turn function asks "whose turn is it?"
   instead of assuming the single human at G.players[0]. Solo play resolves
   to the same driver it always did. */
function humans(){ return G.players.filter(p=>!p.isBot); }
function curHuman(){
  if(G.activeHuman && !G.activeHuman.isBot && !G.activeHuman._gone) return G.activeHuman;
  return humans()[0] || G.players[0];
}
/* The header sub-line under "HEAT · <track>". Before the lights go out it's the
   circuit's subtitle; once racing it carries what used to sit on the board as the
   Lap flag — lap, round, and (in pass & play) whose hands are on the wheel. */
function updateRoundLabel(){
  const rl=$("#roundlbl"); if(!rl) return;
  if(!G.players || !G.players.length){ rl.textContent = TRACK.subtitle; return; }
  const you=curHuman();
  const rd=`Round ${Math.max(G.round,1)}`;
  if(!you){ rl.textContent = rd; return; }
  const lap=lapOfTotal(you.total);
  // an open (point-to-point) board has no laps to count — just the run
  const where = LAYOUT==="open" ? rd
    : (LAYOUT==="leadin" && you.total < LAP_START) ? `Run-up · ${rd}`
    : `Lap ${lap}/${raceLaps()} · ${rd}`;
  rl.textContent = (G.hotseat ? you.name+" · " : "") + (you.finished ? `🏁 Finished · ${rd}` : where);
}
/* small name chip appended to phase titles in pass & play, so there's never
   any doubt whose hand is on screen */
function phaseWho(you){
  if(!G.hotseat) return "";
  return ` <span style="color:${you.color};text-shadow:0 0 6px rgba(0,0,0,.6)">· ${you.name}</span>`;
}
function makeHuman(upgrades, who, clsKey){
  const cls = clsKey || (who && who.cls) || G.playerCls || "ghost";
  const deck = buildDeck(upgrades, cls);
  const p = {
    id: who ? who.id : "you",
    name: who ? who.name : "You",
    color: who ? who.color : "#e2513a",
    carNum: who && who.carNum ? who.carNum : 17,
    isBot:false, cls,
    upgrades: upgrades ? upgrades.slice() : null,
    xheat: upgrades ? upgrades.filter(id=>upgradeById(id).xheat).length : 0,
    total:0, spot:0, gear:1, engine:0,
    deck, discard:[], hand:[], play:[],
    finished:false, finishRound:null
  };
  // core game: Engine holds classCap−1 (the class Extra Heat card rides in the deck).
  // Garage/champ: no starter cards, so the Engine starts full; Extra Heat
  // upgrades ride in the deck on top.
  p.engine = upgrades ? heatCapFor(p) : heatCapFor(p)-1;
  resetRoundScratch(p);
  return p;
}
function makeBot(i, upgrades, clsKey){
  const b = BOT_POOL[i];
  const base = { id:"bot"+i, name:b.name, color:b.color, isBot:true,
    ace:b.name==="Captain Sprocket",   // the class of the field
    total:0, spot:0, finished:false, finishRound:null };
  base.cls = clsKey || b.cls || randomClassKey();   // every rival rolls a wasteland garage
  if(G.aiMode==="sim"){
    // full "human-like" driver: its own deck, hand, Engine and gear
    base.sim = true;
    base.upgrades = upgrades ? upgrades.slice() : null;
    base.xheat = upgrades ? upgrades.filter(id=>upgradeById(id).xheat).length : 0;
    base.deck = buildDeck(upgrades, base.cls); base.discard=[]; base.hand=[]; base.play=[];
    base.gear = 1; base.engine = upgrades ? heatCapFor(base) : heatCapFor(base)-1;
    resetRoundScratch(base);
  }
  return base;
}

/* ---------------- deck ops */
function draw(p){
  if(p.deck.length===0){
    if(p.discard.length===0) return null;
    p.deck = shuffle(p.discard); p.discard = [];
    log("You reshuffle your discard into a new draw deck.");
  }
  return p.deck.pop();
}
function drawToHand(p,n){
  for(let i=0;i<n;i++){ const c=draw(p); if(!c) break; p.hand.push(c); }
}
/* flip from deck until an original 1–4 Speed card appears (stress / Boost) */
function flipForSpeed(p){
  const junk=[];
  let tries = p.deck.length + p.discard.length + 2; // one full cycle max
  while(tries-- > 0){
    const c = draw(p);
    if(!c) break;
    if(isSpeed14(c)) return {v:c.v, card:c, junk};
    junk.push(c); p.discard.push(c);
  }
  return {v:0, junk}; // no speed cards reachable — treat as 0
}

/* ---------------- occupancy & movement */
function carsAt(space, exclude){
  return G.players.filter(p => !p.finished && p!==exclude && phys(p.total)===space);
}
function spaceFull(space, exclude){ return carsAt(space, exclude).length >= 2; }
function takeSpot(p){
  const others = carsAt(phys(p.total), p);
  p.spot = others.some(o=>o.spot===0) ? 1 : 0;
}
/* move exactly dist; if landing space full, fall back to nearest free space behind.
   Records corner-line crossings on the car for the corner check step. */
function moveCar(p, dist, opts={}){
  if(dist<=0) return 0;
  const from = p.total;
  let target = from + dist;
  while(target>from && spaceFull(phys(target), p)) target--;
  if(target===from) return 0;
  p.total = target; takeSpot(p);
  if(opts.trackCrossings!==false && p.crossings){   // human + simulated drivers track corner lines; Legend bots don't
    for(const c of cornerTotals()){
      if(from < c && target >= c && c <= raceDist()) p.crossings.push(c);
    }
  }
  renderCars();
  return target-from;
}
/* ---------------- Draft symbol (Front Wing upgrades)
   Move up to `pool` spaces in React. Every space moved into/through must be
   COMPLETELY free (both spots), and the space in front of where the car stops
   must hold at least one car. Adds no speed; crossed corner lines still get
   checked. Not slipstream — it may cross the finish line. Returns the list of
   legal draft distances from the car's current position. */
function draftTargets(p, pool){
  const out=[];
  for(let d=1; d<=pool; d++){
    let free=true;
    for(let t=p.total+1; t<=p.total+d; t++){
      if(carsAt(phys(t),p).length>0){ free=false; break; }
    }
    if(!free) break;                                   // a car in the path blocks all longer drafts too
    if(carsAt(phys(p.total+d+1),p).length>0) out.push(d); // must stop right behind a car
  }
  return out;
}
/* perform a legal draft move: teleport-style (path already verified free),
   record corner-line crossings for the Check Corner step, spend the pool */
function doDraft(p, d){
  const from=p.total;
  p.total=from+d; takeSpot(p);
  if(p.crossings){
    for(const c of cornerTotals()){
      if(from < c && p.total >= c && c <= raceDist()) p.crossings.push(c);
    }
  }
  p.draftUsed=(p.draftUsed||0)+d;
  renderCars();
  return d;
}
/* every Corner Line the race will cross, as a total. On a lead-in board the
   corners that sit in the run-up (at < lapStart) are crossed ONCE; the ones on
   the lap repeat every lap. An open board crosses each corner exactly once. */
function cornerTotals(){
  const out=[];
  if(LAYOUT==="open"){
    for(const c of TRACK.corners) out.push(c.at);
  } else if(LAYOUT==="leadin"){
    const laps=raceLaps();
    for(const c of TRACK.corners){
      if(c.at < LAP_START) out.push(c.at);                       // run-up: driven once
      else for(let lap=0; lap<laps; lap++) out.push(LAP_START + lap*LAP_LEN + (c.at-LAP_START));
    }
  } else {
    for(let lap=0; lap<raceLaps(); lap++) for(const c of TRACK.corners) out.push(lap*S + c.at);
  }
  return out.sort((a,b)=>a-b);
}
function cornerIdxOf(cornerTotal){
  const at = phys(cornerTotal);
  return TRACK.corners.findIndex(c=>c.at===at);
}

/* ============================================================
   CHICANES  (Tunnel Vision / Rocky Roads feature)
   A chicane is 2 (or more) consecutive Corner Lines with the SAME speed
   limit and a space or two between them. On the board they're marked with
   blue kerbs on both sides. Rules that matter here:
     · Only ONE Road Condition token is drawn for the whole chicane.
     · A corner-type token modifies EVERY Corner Line in the chicane.
     · A sector-type token modifies the sector AFTER the chicane (i.e. the
       stretch running on from its last Corner Line, not the short bit of
       road between the two lines).
     · Everything else is unchanged: each Corner Line is still checked
       separately at Check Corner, in the order you crossed it.
   Data: a corner carries `chicane:<n>` — corners sharing the same n are one
   chicane. No `chicane` (or 0) = an ordinary standalone corner.
   ============================================================ */
const chicaneIdOf = idx => {
  const c = TRACK.corners[idx];
  return (c && c.chicane) ? c.chicane : 0;
};
/* every corner index, bundled into the units that share a road-condition
   token: an ordinary corner is a group of one, a chicane is a group of all
   its Corner Lines (in track order). */
function tokenGroups(){
  const groups=[], byId=new Map();
  TRACK.corners.forEach((c,i)=>{
    const id = c.chicane || 0;
    if(!id){ groups.push([i]); return; }
    if(byId.has(id)){ byId.get(id).push(i); return; }
    const grp=[i]; byId.set(id, grp); groups.push(grp);
  });
  return groups;
}
/* the group (chicane or lone corner) that corner #idx belongs to */
function groupOfCorner(idx){
  const id = chicaneIdOf(idx);
  if(!id) return [idx];
  const out=[];
  TRACK.corners.forEach((c,i)=>{ if((c.chicane||0)===id) out.push(i); });
  return out;
}
const isChicaneCorner = idx => chicaneIdOf(idx) > 0;
/* how many chicanes a track has — works on any track object, not just the live one */
function chicaneCount(t){
  const ids=new Set();
  ((t&&t.corners)||[]).forEach(c=>{ if(c.chicane) ids.add(c.chicane); });
  return ids.size;
}
/* how a group reads in the log / tooltips */
function groupLabel(grp){
  return grp.length>1 ? `Double corner ( ${grp.map(i=>i+1).join("+")})` : `Corner ${grp[0]+1}`;
}

/* the road-condition token sitting on corner #idx (null when none / dry) */
function cornerTokOf(idx){
  return (G.weather && G.weather.cornerTok) ? (G.weather.cornerTok[idx] || null) : null;
}
/* EFFECTIVE speed limit of corner #idx: the printed value with its Adjust Speed
   Limit road-condition token already folded in. This is the number the board
   shows on the corner badge — there is no separate token to read off the board. */
function limitOfCorner(idx){
  let lim = TRACK.corners[idx].limit;
  const tok = cornerTokOf(idx);
  if(tok==="lim+1") lim += 1; else if(tok==="lim-1") lim -= 1;
  return Math.max(0, lim);
}
function limitAt(cornerTotal){
  return limitOfCorner(cornerIdxOf(cornerTotal));
}
function cornerHasOverheat(cornerTotal){
  return cornerTokOf(cornerIdxOf(cornerTotal))==="overheat";
}
function nextCornerTotal(total){
  for(const c of cornerTotals()) if(c > total) return c;
  return Infinity; // past all corners → run to the flag
}
const finishedLine = p => p.total >= raceDist();

/* ---------------- corner-heat forecasting
   Speed for the check = all card values + Boost + adrenaline. Distance moved
   equals speed pre-blocking, so projecting "move d from here" doubles as
   "check corners at speed d" for the pre-Boost estimate. */
function crossingsForMove(from, dist){
  const out=[];
  for(const c of cornerTotals()) if(from < c && from+dist >= c && c <= raceDist()) out.push(c);
  return out;
}
/* deterministic wind shift on a corner whose approach is a weather sector
   (Strong Wind): tailwind +1 / headwind −1 effective speed — mirrors the real
   Check Corner so the spin-out forecast & confirm gate stay accurate in wind. */
function windAdjAt(ct){
  const wDef = (G.weather && G.weather.def) ? G.weather.def.sector : {};
  if(!(wDef.wind && approachIsWeatherSector(ct))) return 0;
  const cls = windClassAt(sectorBefore(ct));
  return cls==='tail' ? 1 : cls==='head' ? -1 : 0;
}
/* Weather effects that PULL AN EXTRA CARD as you cross a corner. Both are
   random draws off the top of your deck, so — unlike steady wind (windAdjAt),
   which shifts the corner speed by a known ±1 — they CANNOT honestly be folded
   into the Heat bill as a fixed number. (An earlier build baked in a flat +1
   for gusts; that was wrong, because a gust can add anywhere from 0 to 4.)
   Instead the planner surfaces them as explicit warnings so you leave Heat
   headroom or brake earlier. The conditions below mirror runCornerCheck exactly.

     · GUST  — flips the top card; a Speed card (1–4) is added to your corner
               speed, anything else adds 0. Fires whenever the corner borders a
               weather sector, regardless of your speed.
     · AQUA  — only bites above speed 10: flips the top card and a Stress card
               spins you out. Fires on a corner whose approach is a weather sector. */
function gustAtCorner(ct){
  const wDef = (G.weather && G.weather.def) ? G.weather.def.sector : {};
  return !!(wDef.gust && cornerBordersWeatherSector(cornerIdxOf(ct)));
}
function aquaAtCorner(ct){
  const wDef = (G.weather && G.weather.def) ? G.weather.def.sector : {};
  return !!(wDef.aqua && approachIsWeatherSector(ct));
}
/* short HTML warning bits for the corner line(s) a move crosses (or the next
   corner, while planning). `speed`, when known, sharpens the aquaplaning note
   (it only triggers above speed 10); pass it null/undefined to show aqua as a
   standing caution before a speed is chosen. Returns [] when nothing applies. */
function cornerWeatherWarnings(crossTotals, speed){
  const bits=[];
  const uniq=[...new Set(crossTotals)].filter(ct=>ct!=null && ct!==Infinity);
  if(uniq.some(gustAtCorner))
    bits.push(`<b style="color:#8fd0ff">🐈 The tail</b> swishes as you cross: flip the top card of your deck, and a Speed card adds <b>1 to 4</b> to your corner speed. Any other card adds nothing.`);
  if(uniq.some(aquaAtCorner) && (speed==null || speed>10))
    bits.push(`<b style="color:#7fd0ff">⚠ Slippery</b>: cross at more than <b>10</b> and you flip a card. A Wobble <b style="color:#ff5a3c">knocks you off</b>.`);
  return bits;
}
function cornerHeatCost(speed, crossTotals, limAdj=0){
  let n=0;
  for(const ct of [...new Set(crossTotals)]){
    const eff = speed + windAdjAt(ct);                 // steady wind shifts corner speed by a known ±1; gusts are random → warned, not billed
    const over = Math.max(0, eff - (limitAt(ct) + limAdj)); // limAdj: Tires/Wings "adjust speed limit" symbols
    if(over>0) n += over + (cornerHasOverheat(ct)?1:0); // Overheat token adds 1 to the bill when you're over
  }
  return n;
}
/* always-on "how far to the next corner" strip, shown while shifting / picking cards */
function cornerDistanceHTML(you){
  const nc = nextCornerTotal(you.total);
  if(nc===Infinity)
    return `<div class="forecast">🏁 <b>No corner before the finish</b> — let it rip.</div>`;
  const dc = nc - you.total;
  const la = you.limitAdj||0;   // driver's persistent corner-limit shift (class cornering + career mods)
  const lim = limitAt(nc) + la;
  const oh = cornerHasOverheat(nc) ? ' · <b style="color:var(--heat)">🔥 rough join</b>' : "";
  const wWarn = cornerWeatherWarnings([nc]);   // gust / aquaplane at the next corner (speed not chosen yet)
  const gustHere = wWarn.length ? ` · ${wWarn.join(" · ")}` : "";
  const nc2 = nextCornerTotal(nc);
  let second = "";
  if(nc2!==Infinity && (nc2 - you.total) <= dc + 9)
    second = ` · then another in <b>${nc2-you.total}</b> (limit ${limitAt(nc2)+la})`;
  // a chicane is two lines at the same limit in quick succession — worth saying so,
  // because one speed is checked against both of them
  const chic = isChicaneCorner(cornerIdxOf(nc))
    ? ` <b style="color:#4fb3ff">Double corner</b> — both lines are checked at this speed.` : "";
  return `<div class="forecast">🏁 <b>Next corner line: ${dc} space${dc===1?"":"s"} ahead</b> — speed limit <b style="color:var(--purple-glow)">${lim}</b>${oh}${gustHere}${second}.${chic} Cross it faster than that and your spring takes the Strain.</div>`;
}
/* "what the weather is doing to you right here" — a short strip shown while you
   plan, but only when your car is currently sitting in a weather sector (that
   stretch of the track). Explains the effect that applies to your play this turn. */
function weatherHereHTML(you){
  if(!G.weather || G.weather.key==='none') return "";
  const sec = curSector(you);
  if(!isWeatherSector(sec)) return "";
  const wDef = G.weather.def.sector || {};
  const bits=[];
  if(wDef.noCool)   bits.push(`<b>no easing</b> allowed on this stretch`);
  if(wDef.cool)     bits.push(`<b style="color:var(--cool)">+${wDef.cool} Ease</b> available here`);
  if(wDef.slip)     bits.push(`<b style="color:#9fe08a">tag-along +${wDef.slip}</b> from here`);
  if(wDef.noSlip)   bits.push(`can't tag along <b>out</b> of this stretch`);
  if(wDef.lowSun)   bits.push(`you can't see: you must play a <b style="color:var(--stress)">Wobble ＋</b>`);
  if(wDef.aqua)     bits.push(`<b style="color:var(--heat)">slippery</b>: more than 10 into the next corner risks a tumble`);
  if(wDef.wind){
    const cls = windClassAt(sec);
    if(cls==='tail')      bits.push(`<b>fan behind you</b>: +1 corner speed, and no tag-along bonus`);
    else if(cls==='head') bits.push(`<b>fan against you</b>: −1 corner speed, and tag along 2 further`);
    else                  bits.push(`the fan blows across you: no change`);
  }
  if(wDef.gust)     bits.push(`<b>the cat's tail</b>: flip a card at the next corner, and a Speed card adds <b>1 to 4</b> to your corner speed`);
  if(!bits.length) return "";
  return `<div class="forecast"><b>${G.weather.def.icon} ${G.weather.def.name} here:</b> ${bits.join(" · ")}.</div>`;
}
/* strip shown in Reveal/React: what the Check Corner step will bill you */
function heatForecastHTML(you, speed, crossings, label){
  const pre = label || "Corner check";
  const uniq = [...new Set(crossings)].sort((a,b)=>a-b);
  if(uniq.length===0){
    const nc = nextCornerTotal(you.total);
    const nxt = nc===Infinity ? "no corners left before the flag"
      : `next corner line in ${nc-you.total} space${nc-you.total===1?"":"s"}, limit ${limitAt(nc)+(you.limitAdj||0)}`;
    return `<div class="forecast">${pre}: no corner line crossed yet — ${nxt}.</div>`;
  }
  const cost = cornerHeatCost(speed, uniq, you.limitAdj||0);
  const lims = uniq.map(ct=>limitAt(ct)+(you.limitAdj||0)).join(" & ");
  const wx = cornerWeatherWarnings(uniq, speed);
  const wxTxt = wx.length ? ` · ${wx.join(" · ")}` : "";
  if(cost===0)
    return `<div class="forecast">${pre}: limit-${lims} corner${uniq.length>1?"s":""} crossed at speed ${speed} — clean, <b>no Strain</b>.${wxTxt}</div>`;
  if(cost<=you.engine)
    return `<div class="forecast warn">${pre}: speed ${speed} vs limit ${lims} — your spring takes <b>${cost} Strain</b> (it has room for ${you.engine}).${wxTxt}</div>`;
  return `<div class="forecast spin">${pre}: ${cost} Strain, and your spring only has room for ${you.engine}. ⚠ TUMBLE!${wxTxt}</div>`;
}

/* "Are you sure?" spin-out gate — resolves true if the player commits anyway.
   Only shown when an action (Boost / slipstream) would actually spin the car out.
   Hardened so it can't get wedged: only one prompt is ever live, every open wires
   fresh handlers, tapping the dark backdrop counts as "back off", and any pending
   prompt is safely resolved (false) before a new one opens. */
let _confirmPending=false;
function confirmSpin(bodyHTML, {tag="Corner check", yes="Do it anyway"}={}){
  const m=$("#confirmModal");
  // if a prompt is somehow already open, cancel it cleanly first
  if(_confirmPending && m._resolve){ m._resolve(false); }
  return new Promise(resolve=>{
    _confirmPending=true;
    $("#cfTag").textContent=tag;
    $("#cfBody").innerHTML=bodyHTML;
    $("#cfYes").textContent=yes;
    m.style.display="flex";
    let done=false;
    const finish=v=>{
      if(done) return; done=true; _confirmPending=false; m._resolve=null;
      m.style.display="none";
      $("#cfYes").onclick=null; $("#cfNo").onclick=null; m.onclick=null;
      resolve(v);
    };
    m._resolve=()=>finish(false);       // used if a newer prompt supersedes this one
    $("#cfYes").onclick=e=>{ e.stopPropagation(); finish(true); };
    $("#cfNo").onclick =e=>{ e.stopPropagation(); finish(false); };
    // tap on the backdrop (outside the sheet) = back off
    m.onclick=e=>{ if(e.target===m) finish(false); };
  });
}

/* ---------------- track selection
   Switches the active track, re-labels the chrome, and rebuilds the board.
   Called from the track-select screen before the garage (setup) screen. */
function selectTrack(key){
  TRACK = TRACKS[key] || TRACKS.shopfloor;
  S = TRACK.spaces;
  syncLayout();     // layout / lapStart shorthands follow the loaded circuit
  // re-label all the Pukekohe-specific chrome for the chosen circuit
  const h1=$("#topbar h1"); if(h1) h1.innerHTML = `<b class="ttl">OVERWOUND <span style="color:var(--purple-glow)">·</span> </b>${TRACK.name}`;
  const rl=$("#roundlbl"); if(rl) rl.textContent = TRACK.subtitle;
  const eb=$("#stage .eyebrow"); if(eb) eb.textContent = TRACK.eyebrow;
  const wc=$("#wchip"); if(wc){ wc.textContent=""; wc.hidden=true; }   // weather chip fills in once it's rolled
  buildTrack();     // rebuild geometry + art board for the new track
  renderCars({snap:true});     // clear any stale car layer
}

/* ---------------- deck (car) artwork preloader
   The car-select carousel used to paint the emoji fallback first and swap in
   the PNG whenever it happened to land, which read as a flash of the wrong art.
   Now every deck PNG is fetched once, up front (during the intro loader), and
   the carousel only draws an <img> for a class whose art is known-good. If a
   PNG genuinely isn't there, its status is "fail" and the emoji stands in — the
   original behaviour, just without the flicker. */
const DECK_ART = {};                 // class key -> "ok" | "fail"
let _deckArtPromise = null;
function preloadDeckArt(){
  if(_deckArtPromise) return _deckArtPromise;
  _deckArtPromise = Promise.all(VEHICLE_CLASSES.map(c => new Promise(res => {
    if(!c.art){ DECK_ART[c.key]="fail"; return res(); }
    const im = new Image();
    im.onload  = ()=>{ DECK_ART[c.key]="ok";   res(); };   // decoded + in cache
    im.onerror = ()=>{ DECK_ART[c.key]="fail"; res(); };   // no PNG → emoji fallback
    im.src = c.art;
  })));
  return _deckArtPromise;
}
const deckArtSettled = () => VEHICLE_CLASSES.every(c => DECK_ART[c.key]);
/* resolve after ms even if an image is still hanging, so the UI can't stall */
function withTimeout(p, ms){ return Promise.race([p, new Promise(r=>setTimeout(r, ms))]); }
preloadDeckArt();                    // kick it off as soon as the script runs

/* ---------------- pre-race loading screen
   Sits between the setup summary and lights-out, and between championship
   races. `done` fires as the bar completes, so anything the race start throws
   up (the garage draft, for instance) is already painted underneath when the
   screen lifts. */
function showRaceLoading(title, sub, done){
  const el = $("#raceload");
  if(!el){ done(); return; }
  const lamps = [...el.querySelectorAll(".lamp")];
  const fill = $("#rlFill"), status = $("#rlStatus");
  $("#rlTitle").textContent = title || TRACK.name;
  $("#rlSub").textContent   = sub || "";
  lamps.forEach(l=>l.classList.remove("on"));
  fill.style.width = "0%";
  el.classList.remove("done");
  el.style.display = "flex";
  const LINES = ["Lifting it off the shelf…","Winding the key…",
                 "Wiping the wheels…","Clicking the track together…","Checking on the cat…"];
  const t0 = performance.now(), DUR = 1900;
  let fired = false;
  const frame = (now)=>{
    const p = Math.min(1, (now - t0) / DUR);
    fill.style.width = (p*100).toFixed(1) + "%";
    lamps.forEach((l,i)=> l.classList.toggle("on", p >= (i+1)/5 - 0.001));
    status.textContent = LINES[Math.min(LINES.length-1, Math.floor(p*LINES.length))];
    if(p < 1){ requestAnimationFrame(frame); return; }
    status.textContent = "Let go!";
    setTimeout(()=>{
      lamps.forEach(l=>l.classList.remove("on"));      // gantry blacks out = go
      if(!fired){ fired = true; done(); }              // build the race behind the screen
      el.classList.add("done");
      setTimeout(()=>{ el.style.display="none"; el.classList.remove("done"); }, 520);
    }, 420);
  };
  requestAnimationFrame(frame);
}

/* ---------------- mode select (first screen) */
const CHAMP_POINTS = [9,6,4,3,2,1,0,0];   // podium points by finishing position
function showModeSelect(){
  const el=$("#setup"); el.onclick=null; el.style.display="flex"; el.scrollTop=0;
  el.innerHTML=`<div class="sheet tspicker">
    <h1>Over<span>wound</span></h1>
    <div class="tag">The shop is shut, the track is down, and somebody has found the key.</div>
    <div class="tracklist" style="margin-top:6px">
      <button class="trackcard" id="mode-single">
        <div class="tc-art tc-icon">🏁</div>
        <div class="tc-body"><div class="tc-name">Single Race</div>
          <div class="tc-meta">One track, from the off to the flag. Add spare parts, or let the room join in.</div></div>
        <div class="tc-go">Go ▸</div>
      </button>
      <button class="trackcard" id="mode-champ">
        <div class="tc-art tc-icon">🏆</div>
        <div class="tc-body"><div class="tc-name">Toybox Cup</div>
          <div class="tc-meta">Four races for one trophy. Fit a new part to your car before each one.</div></div>
        <div class="tc-go">Cup ▸</div>
      </button>
      <button class="trackcard" id="mode-hotseat">
        <div class="tc-art tc-icon">🤝</div>
        <div class="tc-body"><div class="tc-name">Pass &amp; Play</div>
          <div class="tc-meta">2 to 4 of you round this one screen, handing it on each turn.</div></div>
        <div class="tc-go">Local ▸</div>
      </button>
    </div>
    <div class="btnrow" style="margin-top:14px;justify-content:center">
      <button class="act secondary" id="mode-settings">⚙ Settings</button>
    </div>
    <details class="howto"><summary>How to play</summary>
      <p><b>Pick a gear, then play that many cards.</b> Gear 3 means three cards. Add them up: that is how far you go, and how fast you are going.</p>
      <p><b>Corners have a limit.</b> Cross the striped line faster than the number on its stand and your spring takes 1 Strain for each 1 you are over.</p>
      <p><b>Your spring can only take so much.</b> If it cannot take the Strain, you tumble off the track, go back behind the corner and drop to gear 1.</p>
      <p><b>Used Strain comes back as cards.</b> They fill your hand and cannot be played. Drive in gear 1 or 2 to ease them back into the spring.</p>
      <p><b>Finish next to or just behind another car</b> and you can tag along: 2 more spaces, free.</p>
      <p><b>Short of speed?</b> Overwind: take 1 Strain and flip a card for extra. A Wobble card does the same when you play it, at no cost, but you cannot throw one away.</p>
    </details>
  </div>`;
  $("#mode-settings").onclick=()=>openSettings(showModeSelect);
  $("#mode-single").onclick=()=>{ G.mode="single"; G.hotseat=false; G.champ=null; showTrackSelect(); };
  $("#mode-champ").onclick=()=>{ G.mode="champ"; G.hotseat=false; showCupSelect(); };
  $("#mode-hotseat").onclick=()=>{ G.mode="single"; G.hotseat=true; G.champ=null; showTrackSelect(); };
}

/* pretty name for a track key, even one that has no board built yet */
function trackName(key){
  const t=TRACKS[key];
  if(t) return t.name.replace(/\s*—.*/,"");
  return key.charAt(0).toUpperCase()+key.slice(1);
}
function cupMissing(cup){ return (cup.tracks||[]).filter(k=>!TRACKS[k]); }

/* Cup picker — sits between the title screen and the championship options. */
function showCupSelect(){
  const el=$("#setup"); el.onclick=null; el.style.display="flex"; el.scrollTop=0;
  const card=(cup)=>{
    const missing=cupMissing(cup);
    const rounds = cup.tracks
      ? cup.tracks.map((k,i)=>`<div>R${i+1} · <b class="${TRACKS[k]?"":"missing"}">${trackName(k)}</b>${TRACKS[k]?"":" — not built yet"}</div>`).join("")
      : `<div>Race 1–4 · your pick</div>`;
    return `<button class="trackcard cupcard" data-cup="${cup.key}">
      <div class="tc-art">${cup.icon}</div>
      <div class="tc-body">
        <div class="tc-name">${cup.name}</div>
        <div class="tc-meta">${CUP_RACES} races · ${cup.blurb}</div>
        <div class="tc-rounds">${rounds}</div>
      </div>
      <div class="tc-go">${cup.tracks && !missing.length ? "Cup ▸" : "Build ▸"}</div>
    </button>`;
  };
  el.innerHTML=`<div class="sheet tspicker">
    <h1>OVERWOUND <span>· choose your cup</span></h1>
    <div class="tag">Every cup is four races. Most points at the end takes the trophy.</div>
    
    <div class="tracklist">${CUPS.map(card).join("")}</div>
    <div class="btnrow" style="margin-top:14px"><button class="act secondary" id="cupback">◂ Back</button></div>
  </div>`;
  $("#cupback").onclick=()=>{ el.style.display="none"; showModeSelect(); };
  el.querySelectorAll(".cupcard").forEach(b=>{
    b.onclick=()=>{
      const cup=CUPS.find(c=>c.key===b.dataset.cup);
      if(cup.tracks && !cupMissing(cup).length){
        G.cup={ key:cup.key, name:cup.name, order:cup.tracks.slice() };
        showChampSetup();          // cup (4 tracks) → rules → car → summary
      } else {
        showCupBuilder(cup);   // Custom Cup, or a cup with a circuit still to come
      }
    };
  });
}

/* Custom cup builder — tap four circuits; the tap order is the race order.
   Also used by any fixed cup that names a track this build doesn't have yet:
   its existing circuits come in pre-locked and only the gap is chosen. */
function showCupBuilder(cup){
  const el=$("#setup"); el.onclick=null; el.style.display="flex"; el.scrollTop=0;
  const missing = cupMissing(cup);
  // one slot per race: a fixed cup keeps its published order and only the
  // un-built rounds come up empty; the Custom Cup starts with four empties.
  const slots = cup.tracks
    ? cup.tracks.map(k=>TRACKS[k] ? k : null)
    : Array.from({length:CUP_RACES}, ()=>null);
  const locked = slots.filter(Boolean);
  const draw=()=>{
    const rail = slots.map((k,i)=>
      `<div class="${k?"set":""}">R${i+1}${k?" · "+trackName(k):""}</div>`).join("");
    const cards = Object.values(TRACKS).map(t=>{
      const i = slots.indexOf(t.key);
      const isLocked = locked.includes(t.key);
      return `<button class="trackcard pick ${i>=0?"on":""} ${isLocked?"locked":""}" data-key="${t.key}">
        <div class="pickbadge">${i>=0?"R"+(i+1):"+"}</div>
        <div class="tc-art">${trackThumb(t)}</div>
        <div class="tc-body">
          <div class="tc-name">${t.name}</div>
          <div class="tc-meta">${t.spaces} spaces · ${t.corners.length} corners${isLocked?" · locked in":""}</div>
        </div>
      </button>`;
    }).join("");
    el.innerHTML=`<div class="sheet tspicker">
      <h1>OVERWOUND <span>· ${cup.name.toLowerCase()}</span></h1>
      <div class="tag">${missing.length
        ? `${missing.map(trackName).join(" & ")} is not laid yet. Pick another to complete the cup.`
        : "Tap four tracks. You race them in the order you tap them."}</div>
      <div class="cuprail">${rail}</div>
      <div class="tracklist" style="margin-top:12px">${cards}</div>
      <div class="btnrow" style="margin-top:16px">
        <button class="act" id="cupgo" ${slots.every(Boolean)?"":"disabled style=\"opacity:.45\""}>Cup ▸</button>
        <button class="act secondary" id="cupbld-back">◂ Back</button>
      </div>
      <div class="phase-hint" style="margin-top:12px">Tap a chosen track again to drop it.</div>
    </div>`;
    el.querySelectorAll(".trackcard.pick").forEach(b=>{
      b.onclick=()=>{
        const k=b.dataset.key;
        if(locked.includes(k)) return;                        // fixed rounds can't be dropped
        const at=slots.indexOf(k);
        if(at>=0) slots[at]=null;                             // tap again = drop it
        else {
          const free=slots.indexOf(null);
          if(free<0) return toast("You have picked four. Drop one first");
          slots[free]=k;                                      // fills the earliest empty race
        }
        draw();
      };
    });
    $("#cupbld-back").onclick=()=>showCupSelect();
    $("#cupgo").onclick=()=>{
      if(!slots.every(Boolean)) return;
      G.cup={ key:cup.key, name:cup.name, order:slots.slice() };
      showChampSetup();          // cup (4 tracks) → rules → car → summary
    };
  };
  draw();
}

/* ---------------- championship setup */
function showChampSetup(){
  const el=$("#setup"); el.onclick=null; el.style.display="flex"; el.scrollTop=0;
  const cup = G.cup || { key:"og", name:"Base Game", order:CUPS[0].tracks.slice() };
  G.cup = cup;
  // last-used picks come back with you if you step back from the car screen
  const ch0 = G.champ || {};
  const D = {
    bots:    ch0.botCount  != null ? ch0.botCount  : 5,
    laps:    G.laps        != null ? G.laps        : 1,
    ai:      G.aiMode      || "sim",
    diff:    G.difficulty  != null ? G.difficulty  : 1,
    upglvl:  G.upgLevel    || "reg",
    weather: ch0.weatherOn === false ? "off" : "on"
  };
  const sel = (a,b) => a===b ? ' class="sel"' : '';
  el.innerHTML=`<div class="sheet rules">
    <h1>OVERWOUND <span>· cup rules</span></h1>
    <div class="tag">${cup.name} — ${cup.order.map(trackName).join(" → ")}. Most points at the end takes the trophy.</div>
    <div class="racerules">
    <div class="optgroup"><div class="olbl">Other toys, up to 7</div>
      <div class="seg" id="segbots" style="gap:5px">
        ${[1,2,3,4,5,6,7].map(v=>`<button data-v="${v}"${sel(v,D.bots)}>${v}</button>`).join("")}
      </div></div>
    <div class="optgroup"><div class="olbl">Laps per race</div>
      <div class="seg" id="seglaps">
        <button data-v="1"${sel(1,D.laps)}>1 · Sprint</button><button data-v="2"${sel(2,D.laps)}>2 · Full</button>
      </div></div>
    <div class="optgroup"><div class="olbl">How they drive</div>
      <div class="seg" id="segai">
        <button data-v="sim"${sel("sim",D.ai)}>Like you do</button><button data-v="legend"${sel("legend",D.ai)}>By the clock</button>
      </div></div>
    <div class="optgroup"><div class="olbl">How good they are</div>
      <div class="seg" id="segdiff">
        <button data-v="0"${sel(0,D.diff)}>Sleepy</button><button data-v="1"${sel(1,D.diff)}>New in Box</button><button data-v="2"${sel(2,D.diff)}>Well Oiled</button><button data-v="3"${sel(3,D.diff)}>Overwound</button>
      </div></div>
    <div class="optgroup"><div class="olbl">Parts to choose from (1 before each race)</div>
      <div class="seg" id="segupglvl">
        <button data-v="reg"${sel("reg",D.upglvl)}>Everyday</button><button data-v="all"${sel("all",D.upglvl)}>Everyday and fancy</button>
      </div></div>
    <div class="optgroup"><div class="olbl">The room</div>
      <div class="seg" id="segweather">
        <button data-v="on"${sel("on",D.weather)}>Something new each race</button><button data-v="off"${sel("off",D.weather)}>All quiet</button>
      </div></div>
    <div class="btnrow"><button class="act" id="champstart">Pick your car ▸</button></div>
    <div class="btnrow" style="margin-top:8px"><button class="act secondary" id="champback">◂ Change cup</button></div>
  </div>`;
  for(const seg of ["segbots","seglaps","segai","segdiff","segupglvl","segweather"]){
    $("#"+seg).addEventListener("click",e=>{
      if(e.target.tagName!=="BUTTON") return;
      [...$("#"+seg).children].forEach(b=>b.classList.remove("sel"));
      e.target.classList.add("sel");
    });
  }
  $("#champback").onclick=()=>{ showCupSelect(); };
  $("#champstart").onclick=()=>{
    G.hotseat=false;
    const botCount=+$("#segbots .sel").dataset.v;
    G.laps=+$("#seglaps .sel").dataset.v;
    G.aiMode=$("#segai .sel").dataset.v;
    G.difficulty=+$("#segdiff .sel").dataset.v;
    G.upgLevel=$("#segupglvl .sel").dataset.v;
    G.garage="draft";                         // championship always drafts (1 card/race)
    const weatherOn=$("#segweather .sel").dataset.v==="on";
    // build the persistent roster (survives across races: upgrades + points)
    const roster=[{name:"You",color:"#e2513a",isBot:false,upgrades:[],points:0,lastPos:0,sponsors:[]}];
    for(let i=0;i<botCount;i++){
      const b=BOT_POOL[i];
      roster.push({name:b.name,color:b.color,isBot:true,botIndex:i,upgrades:[],points:0,lastPos:0,sponsors:[]});
    }
    G.champ={
      cupKey:cup.key, cupName:cup.name,
      order:cup.order.slice(),                 // four track keys, in race order
      raceIdx:0, roster, weatherOn, botCount,
      baseLaps:G.laps,                         // Event cards nudge laps per race off this base
      sponsorDeck:buildSponsorDeck(),          // 7 copies of each sponsor, shuffled (rulebook p.8)
      sponsorUsed:[],                          // played-this-race pile; reshuffled in when the deck runs dry
      eventOrder:shuffle(EVENT_CARDS.map(e=>e.key)) // custom season: random Event per race (rulebook p.10)
    };
    showDeckSelect(showChampSummary, showChampSetup);   // car select → season summary
  };
}

/* ---------------- championship summary — the last card before race 1 */
function showChampSummary(){
  const ch=G.champ, cup=G.cup;
  const el=$("#setup"); el.onclick=null; el.style.display="flex"; el.scrollTop=0;
  const c = classByKey(G.playerCls||"ghost");
  const carArt = DECK_ART[c.key]==="ok"
    ? `<img src="${c.art}" alt="${esc(c.name)}">`
    : classCarSVG(c.key);
  const rounds = ch.order.map((k,i)=>{
    const t=TRACKS[k];
    return `<div class="standrow"><div class="p">R${i+1}</div>
      <div>${trackName(k)}</div>
      <div style="margin-left:auto;color:var(--cream-dim);font-size:12px">${t?`${t.spaces} spaces · ${t.corners.length} corners`:""}</div>
    </div>`;
  }).join("");
  el.innerHTML=`<div class="sheet">
    <h1>OVERWOUND <span>· ${esc(cup.name.toLowerCase())}</span></h1>
    <div class="tag">Four races, one trophy. Most points at the end takes it.</div>
    <div class="optgroup"><div class="olbl">The races</div>${rounds}</div>
    <div class="optgroup"><div class="olbl">Your car. It keeps its parts all cup</div>
      <div class="deckcard" style="padding:12px">
        <div class="dk-art" style="height:150px">${carArt}</div>
        <div class="dk-name">${esc(c.name)}</div>
        <div class="dk-tag">${esc(c.tag)}</div>
        <div class="dk-stats">${deckStatPills(c).map(p=>`<span class="${p.k||""}">${p.t}</span>`).join("")}</div>
      </div>
    </div>
    <div class="optgroup"><div class="olbl">Rules</div>
      ${summaryRow("Grid", `${ch.botCount+1} cars — you + ${ch.botCount} rival${ch.botCount>1?"s":""}`)}
      ${summaryRow("Laps per race", `${G.laps} lap${G.laps>1?"s":""}`)}
      ${summaryRow("How they drive", G.aiMode==="sim" ? "Like you do" : "By the clock")}
      ${summaryRow("How good they are", DIFF_NAMES[G.difficulty]||"New in Box")}
      ${summaryRow("Toolbox", `Pick 1 part per race (${G.upgLevel==="all"?"Everyday and fancy":"Everyday"})`)}
      ${summaryRow("The room", ch.weatherOn ? "🎲 Something new each race" : "All quiet")}
      ${summaryRow("Points", CHAMP_POINTS.slice(0,6).join(" / ")+" …")}
    </div>
    <div class="btnrow" style="margin-top:14px"><button class="act" id="csGo">Start the cup ▸</button></div>
    <div class="btnrow" style="margin-top:8px"><button class="act secondary" id="csCar">◂ Change car</button></div>
    <div class="btnrow" style="margin-top:8px"><button class="act secondary" id="csRules">◂ Change rules</button></div>
  </div>`;
  $("#csCar").onclick   = ()=>showDeckSelect(showChampSummary, showChampSetup);
  $("#csRules").onclick = ()=>showChampSetup();
  $("#csGo").onclick    = ()=>{
    el.style.display="none";
    showRaceLoading(trackName(ch.order[0]),
      `${cup.name} · Race 1 of ${ch.order.length}`, ()=>startChampRace());
  };
}

function startChampRace(){
  const ch=G.champ;
  // snapshot each driver's upgrades before this race's draft (for a clean restart)
  ch.roster.forEach(r=>{ r.upgradesBeforeRace=(r.upgrades||[]).slice(); r._draftedThisRace=false; });
  selectTrack(ch.order[ch.raceIdx]);   // sets TRACK + rebuilds board
  // ---- Event card for this race (custom season: pre-shuffled order) ----
  G.event = EVENT_CARDS.find(e=>e.key===ch.eventOrder[ch.raceIdx % ch.eventOrder.length]) || null;
  const ev = G.event || {};
  G.laps = Math.max(1, (ch.baseLaps!=null?ch.baseLaps:G.laps) + (ev.laps||0));
  G._lap1Count = 0;
  // Press Corner standee(s): event letters wrap to this track's corner count
  G.pressCorners = (ev.press||[]).map(i=>i % TRACK.corners.length)
                                 .filter((v,i,a)=>a.indexOf(v)===i);
  // weather for this race
  if(ch.weatherOn){ const keys=Object.keys(WEATHER_TYPES).filter(k=>k!=="none"); G.weatherKey=keys[Math.floor(Math.random()*keys.length)]; }
  else G.weatherKey="none";
  setupWeather(G.weatherKey);
  // Event car-setup rides the same pool modifiers as weather, so the heat
  // audit and deck builder pick it up for every driver automatically.
  WEATHER_HEAT_MOD   += ev.setupHeat   || 0;
  WEATHER_STRESS_MOD += ev.setupStress || 0;
  drawCornerBadges();   // repaint so the Press standees show right away
  // rebuild players from the roster; keep their accumulated upgrades
  G.players=[];
  ch.roster.forEach(r=>{
    r.cls = r.cls || (r.isBot ? randomClassKey() : (G.playerCls||"ghost"));  // garage sticks for the season
    let p;
    if(!r.isBot){ p=makeHuman(r.upgrades.slice(), null, r.cls); }
    else { p=makeBot(r.botIndex, G.aiMode==="sim"? r.upgrades.slice() : undefined, r.cls); }
    p._roster=r; G.players.push(p);
  });
  // grid: race 1 random; later races by standings (most points = pole), tiebreak last race pos
  let grid;
  if(ch.raceIdx===0){ grid=shuffle([...G.players]); }
  else {
    grid=[...G.players].sort((a,b)=>
      (b._roster.points-a._roster.points) || (a._roster.lastPos-b._roster.lastPos) || (Math.random()-0.5));
  }
  const slots=[]; for(let i=0;i<8;i++) slots.push({t:-(1+Math.floor(i/2)), s:i%2});
  grid.forEach((p,i)=>{ p.total=slots[i].t; p.spot=slots[i].s; p.gridPos=i; });
  G.legendDeck=shuffle([...LEGEND_CARDS]);
  G.round=0; G.finishOrder=[]; G.replay=[];
  rollRoadConditions();
  renderCars({snap:true});
  // draft one upgrade (championship rules), then start
  runDraft(()=>{
    for(const p of G.players){
      const ids = p.upgrades || [];
      if(!p.isBot || p.sim) equipDriver(p, ids);
      // Sponsorship cards carried over from earlier races are shuffled into
      // the draw deck with everything else (rulebook p.9, race setup).
      const carried = (p._roster.sponsors||[]).splice(0);
      if(carried.length && (!p.isBot || p.sim)){
        carried.forEach(id=>p.deck.push(makeSponsorCard(sponsorById(id))));
        shuffle(p.deck);
        if(!p.isBot) log(`${carried.length} carried-over Gift card${carried.length>1?"s":""} shuffled into your deck.`,"me");
      }
      p._roster.upgrades = ids.slice();   // persist newly drafted card
      p._roster._draftedThisRace = true;
    }
    finishChampRaceStart();
  }, {champ:true});
}
/* ---------------- pre-race briefing
   Modal shown at lights-out with this race's Event card (Championship) and
   the Weather card, so the driver can actually read them before the first
   gear shift. The race is held until it's dismissed. Card scans come from
   assets/cards/events/ and assets/cards/weather/; if a scan is missing the
   card is drawn as a styled text face instead. */
function showRaceBriefing(done){
  const ev=G.event;
  const wx=(G.weather && G.weather.key!=="none") ? G.weather : null;
  if(!ev && !wx){ done(); return; }
  const el=$("#setup"); el.onclick=null; el.style.display="flex"; el.scrollTop=0;
  el.innerHTML=`<div class="sheet" style="max-width:480px; text-align:center">
    <h2>Tonight's <span>race</span></h2>
    <div class="tag">${esc(TRACK.name)} · read this first</div>
    <div style="display:flex; gap:14px; justify-content:center; align-items:flex-start; flex-wrap:wrap; margin:4px 0">
      ${ev?`<div class="brief-card" id="briefEvent"><div class="bc-face bc-event">
          <div class="bc-kind">📋 Tonight</div>
          <div class="bc-name">${esc(ev.name)}</div>
          ${ev.flavor?`<div class="bc-flavor">${esc(ev.flavor)}</div>`:""}
          <div class="bc-text">${esc(ev.text)}</div>
          <div class="bc-foot">${ev.sponsor?`🤝 ${ev.sponsor} Gift card${ev.sponsor===1?"":"s"} dealt`:""}${
            ev.press&&ev.press.length?`${ev.sponsor?"<br>":""}👀 Crowd at corner ${ev.press.map(i=>i+1).join(" & ")}`:""}</div>
        </div></div>`:""}
      ${wx?`<div class="brief-card" id="briefWx"><div class="bc-face bc-wx">
          <div class="bc-kind">${wx.def.icon} The room</div>
          <div class="bc-name">${esc(wx.def.name)}</div>
          <div class="bc-text">${esc(wx.def.blurb)}</div>
        </div></div>`:""}
    </div>
    <div class="btnrow" style="margin-top:16px; justify-content:center">
      <button class="act" id="briefGo">Start race ▸</button>
    </div></div>`;
  // swap the text faces for scans where they exist
  if(ev) firstArt(eventArtCandidates(ev)).then(u=>{
    const h=$("#briefEvent");
    if(u && h){ h.innerHTML=`<img src="${u}" alt="${esc(ev.name)}">`; h.classList.add("hasart"); }
  });
  if(wx) firstArt(weatherArtCandidates(wx.key)).then(u=>{
    const h=$("#briefWx");
    if(u && h){ h.innerHTML=`<img src="${u}" alt="${esc(wx.def.name)}">`; h.classList.add("hasart"); }
  });
  $("#briefGo").onclick=()=>{ el.style.display="none"; done(); };
}

function finishChampRaceStart(){
  const you=curHuman();
  applyWeatherCarSetup(you);
  for(const p of G.players) if(p.sim) applyWeatherCarSetup(p);
  // Event sponsorships are dealt straight into the starting hand, then the
  // draw tops everyone up to the hand size (which the Event can change).
  const ev=G.event;
  if(ev && ev.sponsor){
    gainSponsor(you, ev.sponsor, "a present before the race");
    if(G.aiMode==="sim") for(const p of G.players) if(p.sim) gainSponsor(p, ev.sponsor);
  }
  drawToHand(you, handSize()-you.hand.length);
  if(G.aiMode==="sim") for(const p of G.players) if(p.sim) drawToHand(p, handSize()-p.hand.length);
  const ch=G.champ;
  log(`═══ ${ch.cupName||"Toybox Cup"} · Race ${ch.raceIdx+1} of ${ch.order.length} · ${TRACK.name} ═══`,"me");
  if(ev){
    log(`📋 TONIGHT: ${ev.name}: ${ev.text}`,"warn");
    if(G.pressCorners.length) log(`👀 Crowd Corner${G.pressCorners.length>1?"s":""}: ${G.pressCorners.map(i=>`corner ${i+1} (limit ${TRACK.corners[i].limit})`).join(" & ")} — tag along over the line, or cross it 2 or more under the limit, and you get a Gift card. Not if you tumble.`);
    toast(`📋 ${ev.name}`);
  }
  logWeatherSetup();
  renderCars(); renderGauges(); updateWeatherNote();
  showRaceBriefing(()=>startRound());   // Event card must be read & closed first
}

/* championship standings screen after a race */
function champRaceOver(order){
  const ch=G.champ;
  const ev=G.event||{};
  // DQ'd drivers rank behind everyone who wasn't black-flagged
  order=[...order].sort((a,b)=> (a.dq?1:0)-(b.dq?1:0));
  order.forEach((p,i)=>{
    let pts = p.dq ? 0 : (CHAMP_POINTS[i]||0);
    if(ev.top3bonus && !p.dq && i<3) pts += 1;             // Double Points Purse
    p._roster.points += pts; p._roster.lastPos=i;
  });
  if(ev.top3bonus) log("📋 The Top Shelf: the first three home get 1 extra point each.","me");
  // Sponsorship housekeeping (rulebook p.9): unused cards travel with the
  // driver to the next race; cards played this race go back into the deck.
  for(const p of G.players){
    const r=p._roster; if(!r) continue;
    const mine=[];
    for(const pile of [p.hand,p.deck,p.discard,p.play])
      for(const c of (pile||[])) if(isUpg(c)&&c.def.sponsor) mine.push(c.def.id);
    r.sponsors=mine;
    if(!p.isBot && mine.length) log(`You carry ${mine.length} unused Gift card${mine.length>1?"s":""} to the next race.`,"me");
  }
  ch.sponsorDeck.push(...ch.sponsorUsed.splice(0)); shuffle(ch.sponsorDeck);
  const isFinale = ch.raceIdx >= ch.order.length-1;
  const standings=[...ch.roster].sort((a,b)=> b.points-a.points || a.lastPos-b.lastPos);
  const nameOf = r => r.isBot ? r.name : "You";
  const raceRows=order.map((p,i)=>`
    <div class="standrow"><div class="p">P${i+1}</div>
      <div class="dot" style="background:${p.color}"></div>
      <div>${nameOf(p)}</div>
      <div style="margin-left:auto;color:var(--purple-glow);font-weight:800">+${CHAMP_POINTS[i]||0}</div>
    </div>`).join("");
  const tableRows=standings.map((r,i)=>`
    <div class="standrow"><div class="p">${i+1}</div>
      <div class="dot" style="background:${r.color}"></div>
      <div>${nameOf(r)}</div>
      <div style="margin-left:auto;font-weight:800">${r.points} pts</div>
    </div>`).join("");
  const el=$("#setup"); el.style.display="flex"; el.onclick=null;
  if(isFinale){
    const champ=standings[0];
    el.innerHTML=`<div class="sheet">
      <h2>${champ.isBot?"Cup over":"🏆 CHAMPION!"}</h2>
      <div class="tag">${champ.isBot?`${champ.name} wins the ${ch.cupName||"championship"}`:`You win the ${ch.cupName||"championship"}!`} · after ${ch.order.length} races</div>
      <div class="olbl" style="margin:10px 0 2px">Final standings</div>
      ${tableRows}
      <div class="btnrow" style="margin-top:18px">
        ${replayBtnHTML()}
        <button class="act" id="champNew">New cup</button>
        <button class="act secondary" id="champMenu">Main menu</button>
      </div></div>`;
    wireReplayBtn();
    $("#champNew").onclick=()=>{ el.style.display="none"; showCupSelect(); };
    $("#champMenu").onclick=()=>{ el.style.display="none"; showModeSelect(); };
  } else {
    el.innerHTML=`<div class="sheet">
      <h2>Race ${ch.raceIdx+1} of ${ch.order.length}</h2>
      <div class="tag">${ch.cupName||"Toybox Cup"} · ${TRACK.name}</div>
      ${raceRows}
      <div class="olbl" style="margin:12px 0 2px">Toybox Cup standings</div>
      ${tableRows}
      ${(()=>{ const ne=EVENT_CARDS.find(e=>e.key===ch.eventOrder[(ch.raceIdx+1)%ch.eventOrder.length]);
        return ne?`<div class="olbl" style="margin:12px 0 2px">Next race</div>
        <div class="phase-hint" style="margin:0">📋 <b>${esc(ne.name)}</b> — ${esc(ne.text)} <span style="color:#557299">(${ne.sponsor} Gift card${ne.sponsor===1?"":"s"} dealt${ne.press&&ne.press.length?", crowd at corner "+ne.press.map(i=>i+1).join(" & "):""})</span></div>`:""; })()}
      <div class="btnrow" style="margin-top:16px">
        ${replayBtnHTML()}
        <button class="act" id="champNext">Next race — ${trackName(ch.order[ch.raceIdx+1])} ▸</button>
      </div></div>`;
    wireReplayBtn();
    $("#champNext").onclick=()=>{
      ch.raceIdx++;
      if(window.HeatAudio && window.HeatAudio.race) window.HeatAudio.race();
      el.style.display="none";
      showRaceLoading(trackName(ch.order[ch.raceIdx]),
        `${ch.cupName||"Toybox Cup"} · Race ${ch.raceIdx+1} of ${ch.order.length}`,
        ()=>startChampRace());
    };
  }
}
/* kept for any older call sites — trackName() handles every registered circuit */
function TRACKS_NAME(key){ return trackName(key); }

/* ---------------- deck select (the garage carousel)
   Sits between "which circuit / which cup" and the setup sheet. One deck on
   screen at a time; swipe the card or tap the arrows (or the dots, or the
   keyboard) to rotate through the garages. Locking one in just sets
   G.playerCls — every later screen (setup, championship) already reads it.

   Avatar artwork per deck lives at VEHICLE_CLASSES[].art; if the PNG is
   missing the class emoji shows through instead, so nothing breaks. */
function deckStatPills(c){
  const tot  = c.deck.reduce((s,n,i)=>s+n*(i+1),0);   // 30 = baseline
  const heatPool = 6 + (c.tank||0);                   // 6 Heat = baseline pool
  const la   = c.limitAdj||0;
  const sign = v => (v>0?"+":"")+v;
  const pills = [
    {t:`Deck ${c.deck.map((n,i)=>n+"\u00d7"+(i+1)).join(" ")}`},
    {t:`Speed total ${tot}`,  k: tot>30 ? "up" : tot<30 ? "dn" : ""},
    {t:`${heatPool}-Strain`,    k: (c.tank||0)>0 ? "up" : (c.tank||0)<0 ? "dn" : ""},
    {t: la ? `Corner limits ${sign(la)}` : "Standard corner limits", k: la>0?"up" : la<0?"dn" : ""},
    {t:`Tag-along ${c.slipBase}`, k: c.slipBase>2 ? "up" : ""},
    {t:`Cool ${Object.entries(c.cool||{}).map(([g,v])=>"G"+g+"\u00b7"+v).join(" ")||"\u2014"}`}
  ];
  if(c.stress)     pills.push({t:`${sign(c.stress)} wobble card`,      k: c.stress>0 ? "dn":"up"});
  if(c.spinStress) pills.push({t:`Tumble +${c.spinStress} wobble`,    k:"dn"});
  return pills;
}
/* ---------------- CAR SELECT
   The deck carousel, restyled as a console-game car-select screen: dark
   studio stage, number roundel, purple accent, five spec bars derived from
   the class data, and a bottom action bar. Behaviour is unchanged — swipe,
   arrows, dots, arrow keys and Enter all still rotate / lock in.       */

/* map a class value onto a 1–5 bar */
function csBar(v, lo, hi){
  if(hi===lo) return 3;
  const t=(v-lo)/(hi-lo);
  return Math.max(1, Math.min(5, Math.round(t*4)+1));
}
/* the five axes shown as bars. Every one is read straight off the class
   definition, so a new garage in VEHICLE_CLASSES needs no work here. */
function deckStatBars(c){
  const tot  = c.deck.reduce((s,n,i)=>s+n*(i+1),0);      // 30 = baseline
  const heat = 6 + (c.tank||0);
  const cool = Object.values(c.cool||{}).reduce((a,b)=>a+b,0);
  const la   = c.limitAdj||0;
  const slip = c.slipBase||2;
  return [
    {label:"Top speed",  n:csBar(tot,26,35),  note:`${tot} deck total`},
    {label:"Spring",     n:csBar(heat,4,9),   note:`${heat} Strain`},
    {label:"Cornering",  n:csBar(la,-1,1),    note: la ? `limits ${la>0?"+":""}${la}` : "standard limits"},
    {label:"Easing",    n:csBar(cool,1,7),   note:`${cool} Ease`},
    {label:"Tag-along", n:csBar(slip,1,4),   note:`${slip} spaces`}
  ];
}
/* one stylesheet, injected the first time the screen opens */
function ensureCarSelectCSS(){
  if(document.getElementById("carselcss")) return;
  const s=document.createElement("style"); s.id="carselcss";
  s.textContent = `
  .carsel{--cs:#f1bf43;--cs-dim:#9aa0ad;color:#e8e9ee;max-width:960px}
  .carsel .cs-top{display:flex;align-items:flex-start;justify-content:space-between;gap:14px}
  .carsel .cs-h1{margin:0;font-style:italic;font-weight:900;letter-spacing:.10em;
    font-size:clamp(22px,6vw,40px);line-height:1;color:#fff;text-transform:uppercase}
  .carsel .cs-rule{width:150px;max-width:60%;height:2px;background:var(--cs);margin:10px 0 8px;border-radius:2px}
  .carsel .cs-where{font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:var(--cs-dim)}
  .carsel .cs-num{flex:0 0 auto;width:72px;height:72px;border-radius:50%;
    display:grid;place-items:center;font-weight:900;font-size:30px;font-style:italic;
    color:var(--cs);background:rgba(240,190,74,.10);border:1px solid rgba(240,190,74,.35)}

  .carsel .cs-body{display:grid;gap:16px;margin-top:14px}
  @media(min-width:820px){.carsel .cs-body{grid-template-columns:320px 1fr;align-items:center}}

  .carsel .cs-stagewrap{position:relative;order:-1}
  @media(min-width:820px){.carsel .cs-stagewrap{order:0}}
  .carsel .cs-stage{position:relative;aspect-ratio:16/10;border-radius:16px;overflow:hidden;
    background:radial-gradient(120% 80% at 50% 78%,rgba(240,190,74,.20),transparent 62%),
               radial-gradient(90% 60% at 50% 40%,#161f2a,#090d13 72%);
    border:1px solid rgba(255,255,255,.07);display:grid;place-items:center}
  .carsel .cs-stage::after{content:"";position:absolute;left:12%;right:12%;bottom:12%;height:16%;
    border-radius:50%;background:radial-gradient(50% 50% at 50% 50%,rgba(240,190,74,.30),transparent 70%);
    filter:blur(6px);pointer-events:none}
  .carsel .cs-stage img{position:relative;z-index:1;max-width:88%;max-height:88%;object-fit:contain;
    filter:drop-shadow(0 18px 26px rgba(0,0,0,.65))}
  .carsel .cs-stage .dk-model{position:relative;z-index:1;width:84%}
  .carsel .cs-stage .dk-fallback{font-size:54px;opacity:.5}
  .carsel .cs-plate{position:absolute;left:0;right:0;bottom:0;height:38%;z-index:0;
    background:radial-gradient(60% 100% at 50% 100%,rgba(255,255,255,.055),transparent 70%)}

  .carsel .csarrow{position:absolute;top:50%;transform:translateY(-50%);z-index:3;
    width:38px;height:64px;border-radius:12px;cursor:pointer;
    background:rgba(12,12,18,.72);border:1px solid rgba(255,255,255,.12);
    color:var(--cs);font-size:24px;line-height:1;display:grid;place-items:center}
  .carsel .csarrow:hover{background:rgba(240,190,74,.22);border-color:rgba(240,190,74,.5)}
  .carsel #deckprev{left:6px}.carsel #decknext{right:6px}

  .carsel .cs-name{margin:0;font-style:italic;font-weight:900;text-transform:uppercase;
    letter-spacing:.06em;font-size:clamp(19px,4.6vw,27px);color:var(--cs);line-height:1.05}
  .carsel .cs-era{margin-top:3px;font-style:italic;font-weight:700;text-transform:uppercase;
    letter-spacing:.13em;font-size:11px;color:var(--cs-dim)}
  .carsel .cs-blurb{margin-top:10px;font-size:13px;line-height:1.5;color:#c7cad4}

  .carsel .cs-bars{margin-top:14px;display:grid;gap:9px}
  .carsel .cs-bar .lbl{display:flex;justify-content:space-between;gap:8px;
    font-size:10px;letter-spacing:.15em;text-transform:uppercase;color:var(--cs-dim);margin-bottom:4px}
  .carsel .cs-bar .lbl em{font-style:normal;letter-spacing:.04em;opacity:.75}
  .carsel .cs-bar .trk{height:7px;border-radius:4px;background:rgba(255,255,255,.10);overflow:hidden}
  .carsel .cs-bar .fil{height:100%;border-radius:4px;background:var(--cs);
    transition:width .32s cubic-bezier(.3,.9,.3,1);
    box-shadow:0 0 10px rgba(240,190,74,.45)}

  .carsel .cs-specs{margin-top:12px;display:none}
  .carsel .cs-specs.on{display:block}
  .carsel .cs-specs .dk-stats span{display:inline-block;margin:0 5px 5px 0;padding:3px 8px;
    border-radius:999px;font-size:11px;background:rgba(255,255,255,.06);
    border:1px solid rgba(255,255,255,.10);color:#d6d9e2}
  .carsel .cs-specs .dk-stats span.up{color:#7ee2a8;border-color:rgba(126,226,168,.35)}
  .carsel .cs-specs .dk-stats span.dn{color:#ff9d8a;border-color:rgba(255,157,138,.35)}

  .carsel .deckdots{display:flex;gap:8px;justify-content:center;margin:14px 0 2px}
  .carsel .deckdots button{width:9px;height:9px;padding:0;border-radius:50%;cursor:pointer;
    background:rgba(255,255,255,.20);border:0}
  .carsel .deckdots button.on{background:var(--cs);box-shadow:0 0 10px rgba(240,190,74,.8)}

  .carsel .cs-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px}
  @media(min-width:560px){.carsel .cs-actions{grid-template-columns:1fr 1fr 1.4fr}}
  .carsel .cs-actions button{padding:13px 10px;border-radius:12px;cursor:pointer;
    font-weight:800;font-size:12px;letter-spacing:.13em;text-transform:uppercase;
    background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);color:#dfe2ea}
  .carsel .cs-actions button:hover{background:rgba(255,255,255,.10)}
  .carsel .cs-actions #deckgo{grid-column:1/-1;background:var(--cs);border-color:var(--cs);color:#fff;
    box-shadow:0 8px 22px rgba(240,190,74,.35)}
  @media(min-width:560px){.carsel .cs-actions #deckgo{grid-column:auto}}
  .carsel .cs-actions #deckspecs.on{background:rgba(240,190,74,.20);border-color:rgba(240,190,74,.5);color:#fff}

  .carsel .cs-slide-r{animation:csInR .30s cubic-bezier(.2,.8,.3,1)}
  .carsel .cs-slide-l{animation:csInL .30s cubic-bezier(.2,.8,.3,1)}
  @keyframes csInR{from{opacity:0;transform:translateX(26px)}to{opacity:1;transform:none}}
  @keyframes csInL{from{opacity:0;transform:translateX(-26px)}to{opacity:1;transform:none}}
  @media(prefers-reduced-motion:reduce){.carsel .cs-slide-r,.carsel .cs-slide-l{animation:none}}
  `;
  document.head.appendChild(s);
}

function showDeckSelect(next, back){
  ensureCarSelectCSS();
  const el=$("#setup"); el.onclick=null; el.style.display="flex"; el.scrollTop=0;
  const N=VEHICLE_CLASSES.length;
  let idx=VEHICLE_CLASSES.findIndex(c=>c.key===(G.playerCls||"ghost"));
  if(idx<0) idx=0;
  let specsOpen=false;
  const where = (G.mode==="champ" && G.cup)
    ? `${G.cup.name} \u00b7 ${CUP_RACES} races` : TRACK.name;

  el.innerHTML=`<div class="sheet carsel">
    <div class="cs-top">
      <div class="cs-titles">
        <h1 class="cs-h1">Car select</h1>
        <div class="cs-rule"></div>
        <div class="cs-where">${esc(where)}</div>
      </div>
      <div class="cs-num">17</div>
    </div>

    <div class="cs-body">
      <div class="cs-panel" id="deckpanel"></div>
      <div class="cs-stagewrap">
        <div class="cs-stage" id="deckstage"></div>
        <button class="csarrow" id="deckprev" aria-label="Previous deck">\u2039</button>
        <button class="csarrow" id="decknext" aria-label="Next deck">\u203a</button>
      </div>
    </div>

    <div class="deckdots" id="deckdots"></div>

    <div class="cs-actions">
      <button id="deckback">\u2039 Back</button>
      <button id="deckspecs">Specs</button>
      <button id="deckgo">\u2713 Select</button>
    </div>

    <div class="phase-hint" style="margin-top:12px">Each toy is good at something and bad at something else, and it comes out even. Pick the one you like.</div>
  </div>`;

  const stage=$("#deckstage"), panel=$("#deckpanel"), dots=$("#deckdots");
  let ready=false;                        // true once every deck PNG has resolved

  const paint=(dir)=>{
    const c=VEHICLE_CLASSES[idx];
    const anim = dir==="r" ? "cs-slide-r" : dir==="l" ? "cs-slide-l" : "";
    // only draw the <img> for art we've already fetched — a class whose PNG is
    // missing keeps the car sprite, everything else goes straight to the picture.
    const ok = DECK_ART[c.key]==="ok";
    stage.innerHTML=`<div class="cs-plate"></div>
      ${ok ? `<img class="${anim}" src="${c.art}" alt="${esc(c.name)}">`
           : `<div class="${anim}" style="width:84%">${classCarSVG(c.key)}</div>`}`;

    panel.className="cs-panel "+anim;
    panel.innerHTML=`
      <h2 class="cs-name">${esc(c.name)}</h2>
      <div class="cs-era">${esc(c.tag)}</div>
      <div class="cs-blurb">${esc(c.blurb)}</div>
      <div class="cs-bars">${deckStatBars(c).map(b=>`
        <div class="cs-bar">
          <div class="lbl"><span>${b.label}</span><em>${esc(b.note)}</em></div>
          <div class="trk"><div class="fil" style="width:${b.n*20}%"></div></div>
        </div>`).join("")}</div>
      <div class="cs-specs${specsOpen?" on":""}">
        <div class="dk-stats">${deckStatPills(c).map(p=>`<span class="${p.k||""}">${p.t}</span>`).join("")}</div>
      </div>`;

    dots.innerHTML=VEHICLE_CLASSES.map((_,i)=>
      `<button data-i="${i}" class="${i===idx?"on":""}" aria-label="Deck ${i+1}"></button>`).join("");
    dots.querySelectorAll("button").forEach(b=>b.onclick=()=>{
      const i=+b.dataset.i; if(i===idx) return;
      const d=i>idx?"r":"l"; idx=i; paint(d);
    });
  };
  const rotate=(step)=>{ if(!ready) return; idx=(idx+step+N)%N; paint(step>0?"r":"l"); };

  // hold the carousel on a quiet placeholder until the art is in (it usually
  // already is — the preload starts on the loading screen); 4s hard cap so a
  // stalled request can never trap the player here.
  if(deckArtSettled()){ ready=true; paint(); }
  else {
    stage.innerHTML=`<div class="dk-fallback">\u{1F527}</div>`;
    panel.innerHTML=`<h2 class="cs-name">Opening the box\u2026</h2>
      <div class="cs-era">Unwrapping the cars</div>`;
    withTimeout(preloadDeckArt(), 4000).then(()=>{
      VEHICLE_CLASSES.forEach(c=>{ if(!DECK_ART[c.key]) DECK_ART[c.key]="fail"; });
      ready=true; paint();
    });
  }

  $("#deckprev").onclick=()=>rotate(-1);
  $("#decknext").onclick=()=>rotate(+1);
  $("#deckspecs").onclick=e=>{
    specsOpen=!specsOpen;
    e.currentTarget.classList.toggle("on", specsOpen);
    const box=panel.querySelector(".cs-specs"); if(box) box.classList.toggle("on", specsOpen);
  };

  // swipe / drag across the stage (mouse and touch, via pointer events)
  let x0=null, y0=null;
  stage.addEventListener("pointerdown", e=>{ x0=e.clientX; y0=e.clientY; });
  stage.addEventListener("pointerup", e=>{
    if(x0===null) return;
    const dx=e.clientX-x0, dy=e.clientY-y0;
    x0=null;
    if(Math.abs(dx)>36 && Math.abs(dx)>Math.abs(dy)) rotate(dx<0 ? +1 : -1);   // drag left = next
  });
  stage.addEventListener("pointercancel", ()=>{ x0=null; });

  // arrow keys, while this screen is the one on show
  const onKey=e=>{
    if(e.key==="ArrowLeft")  rotate(-1);
    else if(e.key==="ArrowRight") rotate(+1);
    else if(e.key==="Enter") lockIn();
  };
  window.addEventListener("keydown", onKey);
  const leave=fn=>{ window.removeEventListener("keydown", onKey); fn(); };
  const lockIn=()=>leave(()=>{ G.playerCls=VEHICLE_CLASSES[idx].key; next(); });

  $("#deckgo").onclick=lockIn;
  $("#deckback").onclick=()=>leave(back);
}

function trackBrief(t){
  return t.brief || t.tagline || t.eyebrow || t.subtitle || "A track laid out by hand.";
}

/* Track picker — sits between the title screen and the garage/setup sheet.
   The sheet is pinned to the viewport: only the list of circuits scrolls.
   Tapping a circuit opens a brief (outline + a line or two) with Cancel / Next,
   so nothing is locked in until the driver actually confirms it. */
function showTrackSelect(){
  const el = $("#setup");
  el.onclick=null; el.style.display="flex"; el.scrollTop=0;   // always open on the first card
  const card = (t)=>{
    const ch = chicaneCount(t);
    return `
    <button class="trackcard" data-key="${t.key}">
      <div class="tc-art">${trackThumb(t)}</div>
      <div class="tc-body">
        <div class="tc-name">${t.name}</div>
        <div class="tc-meta">${t.spaces} spaces · ${t.corners.length} corners${ch?` · ${ch} chicane${ch>1?"s":""}`:""} · ${t.subtitle}</div>
      </div>
      <div class="tc-go">Brief ▸</div>
    </button>`;
  };
  el.innerHTML = `
    <div class="sheet tspicker">
      <h1>OVERWOUND <span>· choose your track</span></h1>
      <div class="tag">${Object.keys(TRACKS).length} tracks, laid out in the rooms of the shop. Tap one to read about it.</div>
      <div class="tracklist">
        ${Object.values(TRACKS).map(card).join("")}
      </div>
      <div class="btnrow" style="margin-top:14px"><button class="act secondary" id="tsback">◂ Back</button></div>
    </div>`;
  $("#tsback").onclick = ()=>{ closeTrackModal(); el.style.display="none"; showModeSelect(); };
  el.querySelectorAll(".trackcard").forEach(b=>{
    b.onclick = ()=> openTrackModal(b.dataset.key);
  });
}

/* the circuit brief — outline, stats, a sentence or two, then cancel / next */
function closeTrackModal(){
  const m=$("#trackModal");
  if(m._onkey) window.removeEventListener("keydown", m._onkey);
  m._onkey=null; m.style.display="none"; m.onclick=null;
  $("#tmCancel").onclick=null; $("#tmNext").onclick=null;
}
function openTrackModal(key){
  const t = TRACKS[key]; if(!t) return;
  const m = $("#trackModal");
  const ch = chicaneCount(t);
  const tightest = t.corners.length ? Math.min(...t.corners.map(c=>c.limit)) : null;
  $("#tmEyebrow").textContent = t.eyebrow || t.subtitle || "";
  $("#tmName").textContent    = t.name;
  $("#tmArt").innerHTML       = trackThumb(t);
  $("#tmMeta").textContent    =
    `${t.spaces} spaces · ${t.corners.length} corners${ch?` · ${ch} chicane${ch>1?"s":""}`:""}`
    + (tightest!==null?` · tightest limit ${tightest}`:"")
    + ` · full race ${t.defaultLaps} lap${t.defaultLaps>1?"s":""}`;
  $("#tmBrief").textContent   = trackBrief(t);
  m.style.display="flex";

  const go = ()=>{
    closeTrackModal();
    selectTrack(key);
    // Pass & Play picks a garage per driver on its own sheet; solo racers set
    // the race rules first, then choose a car, then confirm on the summary.
    if(G.hotseat) showHotseatSetup();
    else showSetup();
  };
  $("#tmCancel").onclick = e=>{ e.stopPropagation(); closeTrackModal(); };
  $("#tmNext").onclick   = e=>{ e.stopPropagation(); go(); };
  m.onclick = e=>{ if(e.target===m) closeTrackModal(); };          // backdrop = cancel
  m._onkey = e=>{ if(e.key==="Escape") closeTrackModal(); else if(e.key==="Enter") go(); };
  window.addEventListener("keydown", m._onkey);
}

/* ---------------- Pass & Play setup — 2–4 local drivers on one device */
const HOTSEAT_COLORS=[
  {name:"Plum", hex:"#8a5cf6"}, {name:"Green",  hex:"#009E3B"},
  {name:"Orange", hex:"#FF6B00"}, {name:"Yellow", hex:"#FFED00"},
  {name:"Red",    hex:"#FF0033"}, {name:"Blue",   hex:"#0076C0"},
  {name:"White",   hex:"#FFFFFF"}, {name:"Pink", hex:"#FF70A6"}
];
const HOTSEAT_NUMS=[17,5,22,8];
function showHotseatSetup(){
  const el=$("#setup"); el.onclick=null; el.style.display="flex";
  // sticky state so re-renders (player-count change) keep typed names & colours
  const st = G._hsDraft || (G._hsDraft = {
    count:2,
    players:[0,1,2,3].map(i=>({name:"", color:HOTSEAT_COLORS[i].hex, cls:"ghost"})),
    laps:1, bots:0, diff:1, garage:"none", weather:"none"
  });
  const esc = s => s.replace(/[<>&"]/g, ch=>({"<":"&lt;",">":"&gt;","&":"&amp;",'"':"&quot;"}[ch]));
  const draw=()=>{
    if(st.laps!==1) st.laps = gpLaps();     // GP distance follows whichever circuit is loaded
    const takenBy = i => st.players.slice(0,st.count).findIndex((p,j)=>j!==i && p.color===st.players[i].color);
    el.innerHTML=`<div class="sheet rules">
      <h1>OVERWOUND <span>· pass &amp; play — ${TRACK.name}</span></h1>
      <div class="tag">2 to 4 drivers on this screen. Put your names in and pick a colour each. The game says when to pass it on.</div>
      <div class="racerules">
      <div class="optgroup"><div class="olbl">Drivers</div>
        <div class="seg" id="hscount">${[2,3,4].map(v=>`<button data-v="${v}"${v===st.count?' class="sel"':''}>${v}</button>`).join("")}</div></div>
      <div id="hsplayers"></div>
      <div class="optgroup"><div class="olbl">Race distance</div>
        <div class="seg" id="hslaps">
          <button data-v="1"${st.laps===1?' class="sel"':''}>1 · Sprint</button>
          <button data-v="${gpLaps()}"${st.laps!==1?' class="sel"':''}>${gpLaps()} · Full race</button>
        </div></div>
      <div class="optgroup"><div class="olbl">Other toys on the track</div>
        <div class="seg" id="hsbots" style="gap:5px">${[0,1,2,3,4].map(v=>`<button data-v="${v}"${v===st.bots?' class="sel"':''}>${v}</button>`).join("")}</div></div>
      <div class="optgroup" id="hsdiffgroup" style="${st.bots?'':'display:none'}"><div class="olbl">How good they are</div>
        <div class="seg" id="hsdiff">
          ${["Sleepy","New in Box","Well Oiled","Overwound"].map((n,i)=>`<button data-v="${i}"${i===st.diff?' class="sel"':''}>${n}</button>`).join("")}
        </div></div>
      <div class="optgroup"><div class="olbl">Toolbox</div>
        <div class="seg" id="hsgarage">
          <button data-v="none"${st.garage==="none"?' class="sel"':''}>As it came</button>
          <button data-v="random"${st.garage==="random"?' class="sel"':''}>Lucky dip: 3 parts</button>
        </div></div>
      <div class="optgroup"><div class="olbl">What is happening in the room</div>
        <select id="hsweather" style="width:100%;padding:11px 10px;border-radius:8px;border:2px solid #304e76;background:#0d1827;color:var(--cream);font-family:var(--disp);font-weight:700;font-size:15px;letter-spacing:.5px">
          <option value="none"${st.weather==="none"?" selected":""}>🌙 All quiet</option>
          <option value="random"${st.weather==="random"?" selected":""}>🎲 Surprise me</option>
          ${Object.keys(WEATHER_TYPES).filter(k=>k!=="none").map(k=>`<option value="${k}"${st.weather===k?" selected":""}>${WEATHER_TYPES[k].icon} ${WEATHER_TYPES[k].name}</option>`).join("")}
        </select></div>
      <div class="btnrow"><button class="act" id="hsstart">Start the race</button></div>
      <div class="btnrow" style="margin-top:8px"><button class="act secondary" id="hsback">◂ Change track</button></div>
      <div class="phase-hint" style="margin-top:14px">Everyone picks gears and cards first, then drives in track order. Your cards stay hidden while you pass the screen on.</div>
    </div>`;
    // player rows: name input + colour swatches
    const wrap=el.querySelector("#hsplayers");
    for(let i=0;i<st.count;i++){
      const row=document.createElement("div");
      row.className="optgroup";
      row.innerHTML=`<div class="olbl">Driver ${i+1} — No. ${HOTSEAT_NUMS[i]}</div>
        <input class="hsname" data-i="${i}" maxlength="14" placeholder="Player ${i+1}" value="${esc(st.players[i].name)}"
          style="width:100%;padding:10px;border-radius:8px;border:2px solid #304e76;background:#0d1827;color:var(--cream);font-family:var(--disp);font-weight:700;font-size:15px;letter-spacing:.5px">
        <div class="seg" style="margin-top:7px;gap:6px">${HOTSEAT_COLORS.map(cl=>{
          const mine = st.players[i].color===cl.hex;
          const taken = st.players.slice(0,st.count).some((p,j)=>j!==i && p.color===cl.hex);
          return `<button class="hscol" data-i="${i}" data-hex="${cl.hex}" title="${cl.name}" ${taken?"disabled":""}
            style="min-width:40px;background:${cl.hex};border:3px solid ${mine?"#fff":"rgba(0,0,0,.55)"};height:34px;border-radius:8px;${taken?"opacity:.22":""}${mine?";box-shadow:0 0 10px "+cl.hex:""}"></button>`;
        }).join("")}</div>
        <div class="seg" style="margin-top:7px;gap:5px;flex-wrap:wrap">${VEHICLE_CLASSES.map(cl=>`
          <button class="hscls" data-i="${i}" data-k="${cl.key}"${st.players[i].cls===cl.key?' style="border-color:#fff"':''}>${cl.icon} ${cl.name}</button>`).join("")}</div>
        <div class="phase-hint hsclsblurb" data-i="${i}" style="margin:6px 0 0;min-height:14px">${classByKey(st.players[i].cls).blurb}</div>`;
      wrap.appendChild(row);
    }
    // wire it
    el.querySelector("#hscount").addEventListener("click",e=>{
      if(e.target.tagName!=="BUTTON") return;
      st.count=+e.target.dataset.v; saveNames(); draw();
    });
    el.querySelectorAll(".hscol").forEach(b=>b.onclick=()=>{
      saveNames(); st.players[+b.dataset.i].color=b.dataset.hex; draw();
    });
    el.querySelectorAll(".hscls").forEach(b=>b.onclick=()=>{
      saveNames(); st.players[+b.dataset.i].cls=b.dataset.k; draw();
    });
    for(const [seg,key] of [["hslaps","laps"],["hsbots","bots"],["hsdiff","diff"]]){
      const s=el.querySelector("#"+seg); if(!s) continue;
      s.addEventListener("click",e=>{
        if(e.target.tagName!=="BUTTON") return;
        [...s.children].forEach(x=>x.classList.remove("sel")); e.target.classList.add("sel");
        st[key]=+e.target.dataset.v;
        if(seg==="hsbots") el.querySelector("#hsdiffgroup").style.display = st.bots ? "block":"none";
      });
    }
    el.querySelector("#hsgarage").addEventListener("click",e=>{
      if(e.target.tagName!=="BUTTON") return;
      [...el.querySelector("#hsgarage").children].forEach(x=>x.classList.remove("sel"));
      e.target.classList.add("sel"); st.garage=e.target.dataset.v;
    });
    el.querySelector("#hsweather").addEventListener("change",e=>{ st.weather=e.target.value; });
    el.querySelector("#hsback").onclick=()=>{ saveNames(); el.style.display="none"; showTrackSelect(); };
    el.querySelector("#hsstart").onclick=()=>{
      saveNames();
      // unique colours are enforced by the disabled swatches, but double-check
      const cols=st.players.slice(0,st.count).map(p=>p.color);
      if(new Set(cols).size!==cols.length){ toast("Each driver needs their own colour","hot"); return; }
      G.hotseat=true; G.mode="single"; G.champ=null;
      G.laps=st.laps; G.aiMode="sim"; G.difficulty=st.diff;
      G.garage=st.garage; G.upgLevel="reg";
      let wk=st.weather;
      if(wk==="random"){ const keys=Object.keys(WEATHER_TYPES).filter(k=>k!=="none"); wk=keys[Math.floor(Math.random()*keys.length)]; }
      G.weatherKey=wk;
      G.hotseatCfg={
        players: st.players.slice(0,st.count).map((p,i)=>({
          name: (p.name.replace(/[<>&"']/g,"").trim()||`Player ${i+1}`).slice(0,14),
          color: p.color, carNum: HOTSEAT_NUMS[i], cls: p.cls||"ghost"
        })),
        botCount: st.bots
      };
      el.style.display="none";
      showRaceLoading(TRACK.name,
        `${st.count} local drivers · ${st.laps} lap${st.laps>1?"s":""}`,
        ()=>startRace(st.bots));
    };
    function saveNames(){ el.querySelectorAll(".hsname").forEach(inp=>{ st.players[+inp.dataset.i].name=inp.value; }); }
  };
  draw();
}

/* the board's own picture, small, for the circuit cards */
function trackThumb(t){
  return `<img class="boardthumb" src="${t.thumb||t.image}" alt="">`;
}

/* ---------------- rules screen (single race)
   Step 2 of the single-race flow: circuit → RULES → car → summary → lights out.
   Nothing starts here any more; the picks are parked on G (which also means the
   sheet re-opens with your last choices if you come back from the car screen). */
function showSetup(){
  const el = $("#setup");
  el.onclick=null;                 // drop any lingering menu backdrop handler
  el.style.display="flex"; el.scrollTop=0;
  // the grid and the AI model are fixed now: 9 rivals, full simulated drivers
  G.setupBots = RIVAL_CARS;
  G.aiMode    = RIVAL_AI;
  const GP = gpLaps();             // Grand Prix distance = the circuit's own lap count
  // remembered picks (or first-run defaults) so Back never wipes the sheet
  const D = {
    laps:     (G.laps === 1) ? 1 : GP,
    diff:     G.difficulty != null ? G.difficulty : 0,
    garage:   G.garage     || "none",
    upglvl:   G.upgLevel   || "reg",
    weather:  G.weatherPick|| "random"
  };
  const sel = (a,b) => a===b ? ' class="sel"' : '';
  el.innerHTML = `
    <div class="sheet rules">
      <h1>OVERWOUND <span>· the race</span></h1>
      <div class="tag">${TRACK.name} — ${TRACK.tagline}</div>
    <div class="racerules">
      <div class="optgroup"><div class="olbl">Who is racing</div>
        <div class="standrow"><div>Grid</div><div style="margin-left:auto;font-weight:800">${RIVAL_CARS+1} cars — you + ${RIVAL_CARS} rivals</div></div>
        <div class="standrow"><div>How they drive</div><div style="margin-left:auto;font-weight:800">Like you do</div></div>
        <div class="phase-hint" style="margin:7px 0 0">Every race is a full ${RIVAL_CARS+1} cars. The other toys play by your rules, with their own cards and their own springs.</div>
      </div>
      <div class="optgroup"><div class="olbl">Race distance</div>
        <div class="seg" id="seglaps">
          <button data-v="1"${sel(1,D.laps)}>1 · Sprint</button><button data-v="${GP}"${sel(GP,D.laps)}>${GP} · Full race</button>
        </div>
        <div class="phase-hint" style="margin:7px 0 0">Full race runs ${TRACK.name}'s full distance — ${GP} lap${GP>1?"s":""}.</div>
      </div>
      <div class="optgroup"><div class="olbl">How good they are</div>
        <div class="seg" id="segdiff">
          <button data-v="0"${sel(0,D.diff)}>Sleepy</button><button data-v="1"${sel(1,D.diff)}>New in Box</button><button data-v="2"${sel(2,D.diff)}>Well Oiled</button><button data-v="3"${sel(3,D.diff)}>Overwound</button>
        </div></div>
      <div class="optgroup"><div class="olbl">The toolbox</div>
        <div class="seg" id="seggarage">
          <button data-v="none"${sel("none",D.garage)}>As it came</button><button data-v="draft"${sel("draft",D.garage)}>Pick 3</button><button data-v="random"${sel("random",D.garage)}>Lucky dip</button>
        </div>
        <div id="garageblurb" class="phase-hint" style="margin:7px 0 0;min-height:14px">As it came: your car keeps its own 3 parts. Pick: everyone takes turns choosing 3 from the same pile. Lucky dip: 3 parts each at random.</div>
      </div>
      <div class="optgroup" id="upglvlgroup" style="display:${D.garage==="none"?"none":"block"}"><div class="olbl">Parts</div>
        <div class="seg" id="segupglvl">
          <button data-v="reg"${sel("reg",D.upglvl)}>Everyday</button><button data-v="all"${sel("all",D.upglvl)}>Everyday and fancy</button>
        </div></div>
      <div class="optgroup"><div class="olbl">What is happening in the room</div>
        <select id="selweather" style="width:100%;padding:11px 10px;border-radius:8px;border:2px solid #304e76;background:#0d1827;color:var(--cream);font-family:var(--disp);font-weight:700;font-size:15px;letter-spacing:.5px">
          <option value="none"${D.weather==="none"?" selected":""}>🌙 All quiet</option>
          <option value="random"${D.weather==="random"?" selected":""}>🎲 Surprise me</option>
          ${Object.keys(WEATHER_TYPES).filter(k=>k!=="random").map(k=>`<option value="${k}"${D.weather===k?" selected":""}>${WEATHER_TYPES[k].icon} ${WEATHER_TYPES[k].name}</option>`).join("")}
        </select>
        <div id="weatherblurb" class="phase-hint" style="margin:8px 0 0;min-height:16px"></div>
      </div>
      <div class="btnrow"><button class="act" id="startbtn">Pick your car ▸</button></div>
      <div class="btnrow" style="margin-top:8px"><button class="act secondary" id="changetrack">◂ Change track</button></div>
      <div class="phase-hint" style="margin-top:14px">Set the race up here, then choose your car. You can check it all before the off.</div>
    </div>`;
  $("#changetrack").onclick = ()=>{ el.style.display="none"; showTrackSelect(); };
  for(const seg of ["seglaps","segdiff","seggarage","segupglvl"]){
    $("#"+seg).addEventListener("click", e=>{
      if(e.target.tagName!=="BUTTON") return;
      [...$("#"+seg).children].forEach(b=>b.classList.remove("sel"));
      e.target.classList.add("sel");
      if(seg==="seggarage"){
        const g=e.target.dataset.v;
        $("#upglvlgroup").style.display = g==="none" ? "none" : "block";
        $("#garageblurb").textContent = g==="none"
          ? "You race with the 3 parts your car came with."
          : g==="draft"
          ? "Before the race, everyone takes turns choosing 3 parts from the same pile."
          : "Every car gets 3 parts at random.";
      }
    });
  }
  const selW=$("#selweather");
  const showBlurb=()=>{ const k=selW.value;
    $("#weatherblurb").textContent = k==="random" ? "You will find out what the room is doing when the race starts."
      : (WEATHER_TYPES[k] ? WEATHER_TYPES[k].blurb : ""); };
  selW.addEventListener("change", showBlurb); showBlurb();
  $("#startbtn").onclick = ()=>{
    G.hotseat=false;
    G.setupBots  = RIVAL_CARS;                               // always a full pack
    G.aiMode     = RIVAL_AI;                                 // always full simulated drivers
    G.laps       = +$("#seglaps .sel").dataset.v;
    G.difficulty = +$("#segdiff .sel").dataset.v;
    G.garage     = $("#seggarage .sel").dataset.v;           // none | draft | random
    G.upgLevel   = $("#segupglvl .sel").dataset.v;           // reg | all
    G.weatherPick= selW.value;                              // none | random | a key
    let wk = G.weatherPick;
    if(wk==="random"){ const keys=Object.keys(WEATHER_TYPES).filter(k=>k!=="none"); wk=keys[Math.floor(Math.random()*keys.length)]; }
    G.weatherKey = wk;                                      // rolled now, revealed at lights-out
    showDeckSelect(showRaceSummary, showSetup);             // car select → summary

  };
}

/* ---------------- race setup summary (single race)
   Last stop before the loading screen: circuit, car and every rule on one card,
   so nothing is a surprise once the lights go out. */
function summaryRow(k, v){
  return `<div class="standrow"><div style="color:var(--cream-dim);font-size:11px;letter-spacing:1.6px;text-transform:uppercase;min-width:112px">${k}</div>
    <div style="margin-left:auto;font-weight:800;text-align:right">${v}</div></div>`;
}
const DIFF_NAMES = ["Sleepy","New in Box","Well Oiled","Overwound"];
function weatherLabel(){
  if(G.weatherPick==="random") return "🎲 Surprise me";
  const w = WEATHER_TYPES[G.weatherKey];
  return w && G.weatherKey!=="random" ? `${w.icon} ${w.name}` : "🌙 All quiet";
}
function garageLabel(){
  const tier = G.upgLevel==="all" ? "Everyday and fancy" : "Everyday";
  return G.garage==="draft"  ? `Pick 3 (${tier})`
       : G.garage==="random" ? `Lucky dip, 3 parts (${tier})`
       : "As it came";
}
function showRaceSummary(){
  const el=$("#setup"); el.onclick=null; el.style.display="flex"; el.scrollTop=0;
  const c = classByKey(G.playerCls||"ghost");
  const bots = RIVAL_CARS;
  const carArt = DECK_ART[c.key]==="ok"
    ? `<img src="${c.art}" alt="${esc(c.name)}">`
    : classCarSVG(c.key);
  el.innerHTML=`<div class="sheet">
    <h1>OVERWOUND <span>· ready?</span></h1>
    <div class="tag">Check it over, then wind it up.</div>
    <div class="optgroup"><div class="olbl">Track</div>
      <div class="trackcard" style="cursor:default">
        <div class="tc-art">${trackThumb(TRACK)}</div>
        <div class="tc-body">
          <div class="tc-name">${TRACK.name}</div>
          <div class="tc-meta">${TRACK.spaces} spaces · ${TRACK.corners.length} corners · ${G.laps} lap${G.laps>1?"s":""}</div>
        </div>
      </div>
    </div>
    <div class="optgroup"><div class="olbl">Your car</div>
      <div class="deckcard" style="padding:12px">
        <div class="dk-art" style="height:150px">${carArt}</div>
        <div class="dk-name">${esc(c.name)}</div>
        <div class="dk-tag">${esc(c.tag)}</div>
        <div class="dk-stats">${deckStatPills(c).map(p=>`<span class="${p.k||""}">${p.t}</span>`).join("")}</div>
      </div>
    </div>
    <div class="optgroup"><div class="olbl">Rules</div>
      ${summaryRow("Grid", `${bots+1} cars — you + ${bots} rivals`)}
      ${summaryRow("Distance", `${G.laps} lap${G.laps>1?"s":""} — ${G.laps===1?"Sprint":"Full race"}`)}
      ${summaryRow("How they drive", "Like you do")}
      ${summaryRow("How good they are", DIFF_NAMES[G.difficulty]||"New in Box")}
      ${summaryRow("Toolbox", garageLabel())}
      ${summaryRow("The room", weatherLabel())}
    </div>
    <div class="btnrow" style="margin-top:14px"><button class="act" id="sumGo">Wind it up ▸</button></div>
    <div class="btnrow" style="margin-top:8px"><button class="act secondary" id="sumCar">◂ Change car</button></div>
    <div class="btnrow" style="margin-top:8px"><button class="act secondary" id="sumRules">◂ Change rules</button></div>
  </div>`;
  $("#sumCar").onclick   = ()=>showDeckSelect(showRaceSummary, showSetup);
  $("#sumRules").onclick = ()=>showSetup();
  $("#sumGo").onclick    = ()=>{
    el.style.display="none";
    showRaceLoading(TRACK.name, `${G.laps} lap${G.laps>1?"s":""} · ${bots+1}-car grid · ${esc(c.name)}`,
      ()=>startRace(bots));
  };
}

/* ---------------- race start */
function upgradePool(){
  return UPGRADE_CARDS.filter(u => G.upgLevel==="all" ? true : !u.adv).map(u=>u.id);
}
function startRace(botCount){
  G.botCount = botCount;   // remembered so "Restart race" can rebuild the same grid
  if(G.mode!=="champ"){ G.event=null; G.pressCorners=[]; }   // Events & Press are Championship-only
  // Weather is prepared BEFORE the car is built, so its car-setup modifiers
  // (extra/removed Heat & Stress) shape the deck the player draws from.
  setupWeather(G.weatherKey || "none");
  // Draft/random garage cars are built AFTER the grid is placed (draft order
  // depends on grid position), so defer deck construction until then.
  const garage = G.garage && G.garage!=="none";
  G.activeHuman=null;
  if(G.hotseat && G.hotseatCfg){
    // pass & play: one human per local driver, in setup order
    G.players = G.hotseatCfg.players.map((hp,i)=>
      makeHuman(garage ? [] : undefined, {id:"p"+i, name:hp.name, color:hp.color, carNum:hp.carNum, cls:hp.cls}));
  } else {
    G.players = [ garage ? makeHuman([]) : makeHuman() ];  // temp empty upgrades; deck rebuilt post-draft
  }
  // bots: in hotseat, skip pool entries whose colour a local driver already took
  let botIdxs=[...Array(botCount).keys()];
  if(G.hotseat){
    const used=new Set(G.players.map(p=>p.color.toLowerCase()));
    botIdxs=[];
    for(let i=0;i<BOT_POOL.length && botIdxs.length<botCount;i++)
      if(!used.has(BOT_POOL[i].color.toLowerCase())) botIdxs.push(i);
  }
  for(const i of botIdxs){
    const b = makeBot(i, garage ? [] : undefined); G.players.push(b);
  }
  // starting grid: staggered spots just past the finish line
  const grid = shuffle([...G.players]);
  // as many rows as the field needs (2 cars per row, pole first) — a 10-car
  // pack simply stacks five rows back behind the flag
  const slots = [];
  for(let i=0;i<grid.length;i++) slots.push({t:-(1+Math.floor(i/2)), s:i%2});
  grid.forEach((p,i)=>{ p.total=slots[i].t; p.spot=slots[i].s; p.gridPos=i; });
  if(LAYOUT==="open") G.laps = 1;      // point-to-point: one run, whatever the setup screen said
  G.legendDeck = shuffle([...LEGEND_CARDS]);
  G.round=0; G.finishOrder=[]; G.replay=[];
  rollRoadConditions();           // draw one token per corner (needs the legend deck for wind direction)
  renderCars({snap:true});
  if(garage){
    // hand each drafting driver its final deck after picks are locked in
    runDraft(()=>finishRaceStart());
  } else {
    finishRaceStart();
  }
}
/* rebuild a driver's deck/engine from a finalized upgrade list (post-draft) */
function equipDriver(p, ids){
  p.upgrades = ids.slice();
  p.xheat = ids.filter(id=>upgradeById(id).xheat).length;
  p.deck = buildDeck(ids, p.cls); p.discard=[]; p.hand=[]; p.play=[];
  p.engine = heatCapFor(p);                   // full Engine; no starter Extra Heat card rides the deck
  resetRoundScratch(p);
}
function finishRaceStart(){
  for(const h of humans()){ applyWeatherCarSetup(h); drawToHand(h,handSize()); }
  for(const p of G.players) if(p.sim) applyWeatherCarSetup(p);
  if(G.aiMode==="sim") for(const p of G.players) if(p.sim) drawToHand(p,handSize());   // rivals hold a hand too
  const gtxt = (G.garage&&G.garage!=="none") ? ", all with new parts" : "";
  const field = G.hotseat
    ? `${humans().length} drivers${G.botCount?` and ${G.botCount} other toy${G.botCount>1?"s":""}`:""}`
    : `${G.botCount} ${G.aiMode==="sim"?simProfile().name+" toy":"other toy"}${G.botCount>1?"s":""}`;
  log(`And they are off at ${TRACK.name}! ${G.laps} lap${G.laps>1?"s":""}, ${field}${gtxt}.`,"me");
  for(const h of humans()) log(`${h.name} rolls out in a ${classChip(h)}.`,"me");
  if(G.aiMode==="sim") for(const p of G.players) if(p.isBot) log(`${p.name} — ${classChip(p)}.`);
  logWeatherSetup();
  renderCars(); renderGauges(); updateWeatherNote();
  showRaceBriefing(()=>startRound());   // no Event/weather in play → starts immediately
}

/* ---------------- Garage draft
   Single race: 3 rounds, market = drivers+3, snake order by grid
     (back→front, front→back, back→front). Leftovers discarded each round.
   Random:      each driver simply gets 3 random upgrades, no UI.
   Championship: one round, 1 card each, market = drivers+3, back→front,
     then last-on-grid may swap; leftovers reshuffled. (handled via champDraft flag) */
function draftOrderByGrid(reverse){
  // only human + sim drivers draft; Legend bots are ignored (rules)
  const drafters = G.players.filter(p=>!p.isBot || p.sim);
  drafters.sort((a,b)=> reverse ? b.gridPos-a.gridPos : a.gridPos-b.gridPos);
  return drafters;
}
function runDraft(done, opts={}){
  const champ = !!opts.champ;                 // championship: 1 card each, single round
  const pool = shuffle(upgradePool().map(id=>id));   // ids
  const drafters = G.players.filter(p=>!p.isBot || p.sim);
  drafters.forEach(p=> p._draft = (champ && p.upgrades) ? p.upgrades.slice() : []);
  /* The pool must never run dry mid-draft, or a human whose turn lands on an
     empty market has no card to click and the draft freezes. A solo Grand Prix
     fields a 10-car pack, so 10 drivers drafting 3 rounds need far more than the
     17 Regular-tier ids can supply. takeCard() refills from cards nobody has
     drafted yet, and only if even those are exhausted does it recycle the whole
     tier (allowing a repeat) — so it always returns a card and every market fills. */
  function refillPool(){
    const have = new Set(drafters.flatMap(p=>p._draft));
    let refill = shuffle(upgradePool().filter(id=>!have.has(id)));
    if(!refill.length) refill = shuffle(upgradePool());   // everything drafted → allow repeats
    pool.push(...refill);
  }
  function takeCard(){
    if(!pool.length) refillPool();
    return pool.length ? pool.pop() : null;
  }
  if(G.garage==="random" && !champ){
    // deal 3 random upgrades to each, no UI
    drafters.forEach(p=>{ for(let i=0;i<3;i++){ const id=takeCard(); if(id!=null) p._draft.push(id); } });
    finalizeDraft(drafters, champ, done);
    return;
  }
  const rounds = champ ? 1 : 3;
  let round = 0;
  function playRound(){
    const reverse = champ ? true : (round%2===0);  // r1 & r3 back→front, r2 front→back
    const order = draftOrderByGrid(reverse);
    const marketSize = drafters.length + 3;
    // build a full market — takeCard() keeps the pool topped up, so it can never
    // come up short and strand a drafter on an empty market
    const market = [];
    for(let i=0;i<marketSize;i++){ const id=takeCard(); if(id==null) break; market.push(id); }
    let idx = 0;
    function nextPick(){
      if(idx>=order.length){
        // leftovers: single race discards them; champ reshuffles into the pool
        if(champ) pool.push(...market.filter(m=>m!==null));
        round++;
        if(round<rounds) playRound();
        else finishDraftRounds();
        return;
      }
      const p = order[idx];
      if(p.isBot){
        // bot auto-picks best-scoring available card
        const prof = profileForBot(p);
        let best=-1, bi=-1;
        market.forEach((id,i)=>{ if(id===null) return; const sc=upgScore(upgradeById(id),prof); if(sc>best){best=sc;bi=i;} });
        if(bi>=0){ p._draft.push(market[bi]); market[bi]=null; }
        idx++; setTimeout(nextPick, 260);
        renderDraft(order, idx, market, round, rounds, champ);
      } else {
        // safety net: if there's somehow nothing left to pick, don't strand the
        // player on a dead screen — advance the draft instead of freezing
        if(!market.some(id=>id!==null)){ idx++; nextPick(); return; }
        renderDraft(order, idx, market, round, rounds, champ, (i)=>{
          p._draft.push(market[i]); market[i]=null; idx++; nextPick();
        });
      }
    }
    nextPick();
  }
  function finishDraftRounds(){
    // championship: last-on-grid driver may swap one held card for a leftover
    if(champ){
      const last = draftOrderByGrid(false).slice(-1)[0]; // highest gridPos among drafters
      if(last && !last.isBot && pool.length){
        offerChampSwap(last, pool, ()=> finalizeDraft(drafters, champ, done));
        return;
      }
    }
    finalizeDraft(drafters, champ, done);
  }
  playRound();
}
function finalizeDraft(drafters, champ, done){
  drafters.forEach(p=>{
    if(champ){ p.upgrades = p._draft.slice(); }  // champ deck rebuilt in champStartRace
    else equipDriver(p, p._draft);
    delete p._draft;
  });
  const el=$("#setup"); el.style.display="none"; el.innerHTML="";
  done();
}

/* draft market UI */
function renderDraft(order, idx, market, round, rounds, champ, onPick){
  const el=$("#setup"); el.onclick=null; el.style.display="flex";
  const p = order[idx];
  const you = curHuman();
  const title = champ ? "Build your car — 1 Part" : `Pick a part · round ${round+1} of ${rounds}`;
  const whose = p ? (p.isBot ? `${p.name} is picking…` : "Your pick") : "";
  const yourCards = (you._draft||[]).map(id=>upgradeById(id));
  el.innerHTML = `<div class="sheet">
    <h1>OVERWOUND <span>· the toolbox</span></h1>
    <div class="tag">${title} · ${market.length} to choose from</div>
    <div class="olbl" style="margin:6px 0 2px">${whose}</div>
    <div class="draftmkt" id="mkt"></div>
    <div class="olbl" style="margin:10px 0 2px">Your Parts (${yourCards.length})</div>
    <div class="draftmkt" id="mine" style="max-height:22vh"></div>
  </div>`;
  const mkt=el.querySelector("#mkt");
  market.forEach((id,i)=>{
    if(id===null){ return; }
    const cd=renderCard(makeUpgCard(upgradeById(id)));
    if(p && !p.isBot && onPick){ cd.onclick=()=>onPick(i); }
    else cd.classList.add("taken");
    mkt.appendChild(cd);
  });
  const mine=el.querySelector("#mine");
  yourCards.forEach(def=>{ const cd=renderCard(makeUpgCard(def)); cd.classList.add("taken"); mine.appendChild(cd); });
}

/* championship: last-place driver's optional swap of a held card for a leftover */
function offerChampSwap(p, pool, done){
  const el=$("#setup"); el.style.display="flex"; el.onclick=null;
  const held = p._draft.map(id=>upgradeById(id));
  const leftovers = pool.map(id=>upgradeById(id));
  let pickHeld=null, pickPool=null;
  const draw=()=>{
    el.innerHTML=`<div class="sheet">
      <h1>OVERWOUND <span>· last-place swap</span></h1>
      <div class="tag">You start at the back, so you may swap one of your parts for one nobody wanted.</div>
      <div class="olbl" style="margin:6px 0 2px">Your Parts — tap one to give up</div>
      <div class="draftmkt" id="held"></div>
      <div class="olbl" style="margin:10px 0 2px">Leftovers — tap one to take</div>
      <div class="draftmkt" id="pool" style="max-height:24vh"></div>
      <div class="btnrow" style="margin-top:10px">
        <button class="act" id="doswap" ${pickHeld==null||pickPool==null?"disabled":""}>Swap</button>
        <button class="act secondary" id="skipswap">Keep my cards</button>
      </div></div>`;
    const h=el.querySelector("#held");
    held.forEach((def,i)=>{ const cd=renderCard(makeUpgCard(def)); if(i===pickHeld)cd.classList.add("sel");
      cd.onclick=()=>{ pickHeld=i; draw(); }; h.appendChild(cd); });
    const pl=el.querySelector("#pool");
    leftovers.forEach((def,i)=>{ const cd=renderCard(makeUpgCard(def)); if(i===pickPool)cd.classList.add("sel");
      cd.onclick=()=>{ pickPool=i; draw(); }; pl.appendChild(cd); });
    el.querySelector("#skipswap").onclick=done;
    el.querySelector("#doswap").onclick=()=>{
      if(pickHeld==null||pickPool==null) return;
      const gave = p._draft[pickHeld]; p._draft[pickHeld]=pool[pickPool];
      pool[pickPool]=gave;  // (returns to pool, reshuffled next race)
      done();
    };
  };
  draw();
}

/* ---------------- restart / new game
   Restart = same setup (rivals, laps, difficulty, weather), but the whole race
   is rebuilt from the grid: fresh decks, fresh 7-card hands, Heat reset to full.
   startRace() already rebuilds every player from scratch, so replaying it with
   the stored config is a clean restart. New game returns to the setup sheet. */
function restartRace(){
  closeMenu();
  if(window.HeatAudio && window.HeatAudio.race) window.HeatAudio.race();
  if(G.mode==="champ" && G.champ){
    // restart the current championship race, keeping standings/points intact.
    // Roll back this race's drafted upgrade so the draft isn't stacked twice.
    const ch=G.champ;
    ch.roster.forEach(r=>{ if(r._draftedThisRace){ r.upgrades = r.upgradesBeforeRace.slice(); } });
    showRaceLoading(TRACK.name, `${ch.cupName||"Toybox Cup"} · Race ${ch.raceIdx+1} — restart`,
      ()=>startChampRace());
    return;
  }
  const bots = G.botCount != null ? G.botCount : RIVAL_CARS;
  showRaceLoading(TRACK.name, `${G.laps} lap${G.laps>1?"s":""} · restart`, ()=>startRace(bots));
}
function newGame(){
  const el=$("#setup"); el.onclick=null;         // drop the menu's backdrop handler
  if(window.HeatAudio && window.HeatAudio.toOpening) window.HeatAudio.toOpening();
  showModeSelect();
}

/* ---------------- audio settings (music + SFX volume / mute)
   Playback itself lives in the host page's window.HeatAudio object — this file
   only ever *calls* it (.race()/.win()/.toOpening()). What we own here is the
   player's preference: persist it and push it into HeatAudio through a small,
   defensive contract so it takes effect whether the host exposes an apply hook,
   individual setters, or just reads plain properties at play time. */
const AUDIO_LS = "overwound.audio.v1";
function defAudioPrefs(){ return {musicVol:70, sfxVol:80, musicMuted:false, sfxMuted:false}; }
function loadAudioPrefs(){
  try{ const j=JSON.parse(localStorage.getItem(AUDIO_LS));
       if(j && typeof j==="object") return Object.assign(defAudioPrefs(), j); }catch(e){}
  return defAudioPrefs();
}
const audioPrefs = loadAudioPrefs();
function saveAudioPrefs(){ try{ localStorage.setItem(AUDIO_LS, JSON.stringify(audioPrefs)); }catch(e){} }
/* effective 0..1 gains — an explicit mute always wins over the slider value */
function musicGain(){ return audioPrefs.musicMuted ? 0 : audioPrefs.musicVol/100; }
function sfxGain(){   return audioPrefs.sfxMuted   ? 0 : audioPrefs.sfxVol/100; }
/* push the current prefs into the host audio engine, however it happens to be
   shaped. Safe to call any time (e.g. after HeatAudio loads late). */
function applyAudioPrefs(){
  saveAudioPrefs();
  const A = window.HeatAudio; if(!A) return;
  const mg = musicGain(), sg = sfxGain();
  // 1) preferred single hook
  if(typeof A.applySettings==="function"){
    try{ A.applySettings({musicVol:mg, sfxVol:sg,
                          musicMuted:audioPrefs.musicMuted, sfxMuted:audioPrefs.sfxMuted}); }catch(e){}
  }
  // 2) common individual setters, called only if the host provides them
  const call=(fn,v)=>{ if(typeof A[fn]==="function"){ try{ A[fn](v); }catch(e){} } };
  call("setMusicVolume", mg);  call("setSfxVolume", sg);
  call("setMusicMuted", audioPrefs.musicMuted);  call("setSfxMuted", audioPrefs.sfxMuted);
  call("setMuted", audioPrefs.musicMuted && audioPrefs.sfxMuted);
  // 3) plain-property fallback the host can read whenever it starts a sound
  A.prefs = {musicVol:mg, sfxVol:sg,
             musicMuted:audioPrefs.musicMuted, sfxMuted:audioPrefs.sfxMuted};
}

/* Settings sheet. `back` is the screen to return to (in-race menu or title). */
function openSettings(back){
  back = back || showModeSelect;
  const el=$("#setup"); el.style.display="flex"; el.scrollTop=0;
  const row=(id,label,vol,muted)=>`
    <div class="setrow">
      <div class="setrow-top">
        <span class="setlbl">${label}</span>
        <label class="mutebox"><input type="checkbox" id="${id}Mute" ${muted?"checked":""}> Mute</label>
      </div>
      <div class="setrow-bar">
        <input type="range" class="volbar" min="0" max="100" step="1" value="${vol}" id="${id}Vol" ${muted?"disabled":""}>
        <span class="setval" id="${id}Val">${muted?"Muted":vol+"%"}</span>
      </div>
    </div>`;
  el.innerHTML=`<div class="sheet">
    <h2>⚙ Settings</h2>
    <div class="tag">Audio</div>
    ${row("music","🎵 Music", audioPrefs.musicVol, audioPrefs.musicMuted)}
    ${row("sfx","🔊 Sound effects", audioPrefs.sfxVol, audioPrefs.sfxMuted)}
    <div class="phase-hint" style="margin-top:12px">Changes save on this device and apply straight away.</div>
    <div class="btnrow" style="margin-top:12px">
      <button class="act" id="setBack">Done</button>
    </div>
  </div>`;
  const wire=(id)=>{
    const vol=$("#"+id+"Vol"), mute=$("#"+id+"Mute"), val=$("#"+id+"Val");
    const paint=()=>{ val.textContent = mute.checked ? "Muted" : vol.value+"%"; vol.disabled=mute.checked; };
    vol.oninput  =()=>{ audioPrefs[id+"Vol"]  = +vol.value;   paint(); applyAudioPrefs(); };
    mute.onchange=()=>{ audioPrefs[id+"Muted"] = mute.checked; paint(); applyAudioPrefs(); };
  };
  wire("music"); wire("sfx");
  const done=()=>back();
  $("#setBack").onclick=done;
  el.onclick=e=>{ if(e.target===el) done(); };
}

/* ---------------- in-race menu (accessible any time from the ☰ button) */
function openMenu(){
  const el=$("#setup"); el.style.display="flex";
  el.innerHTML=`<div class="sheet">
    <h2>Menu</h2>
    <div class="tag">${TRACK.name} · Round ${G.round}</div>
    <div class="btnrow" style="flex-direction:column;align-items:stretch">
      <button class="act" id="mResume">Resume race</button>
      <button class="act secondary" id="mSettings">⚙ Settings</button>
      <button class="act secondary" id="mRestart">↻ Restart race — same setup</button>
      <button class="act secondary" id="mNew">New game — change setup</button>
    </div>
    <div class="phase-hint" style="margin-top:12px">Restart keeps the same toys, laps and room, and deals new cards. New game lets you change them.</div>
  </div>`;
  $("#mResume").onclick=closeMenu;
  $("#mSettings").onclick=()=>openSettings(openMenu);
  $("#mRestart").onclick=()=>menuConfirm("Restart this race?",
    "Same toys, laps and room. New cards, fresh springs, and everyone back at the start.","↻ Restart",restartRace);
  $("#mNew").onclick=()=>menuConfirm("Start a new game?",
    "Go back and change the toys, the laps or the room.","New game",newGame);
  el.onclick=e=>{ if(e.target===el) closeMenu(); };   // tap backdrop = resume
}
function menuConfirm(title, body, yes, onYes){
  const el=$("#setup");
  el.innerHTML=`<div class="sheet">
    <h2>${title}</h2>
    <div class="tag">Confirm</div>
    <div class="phase-hint" style="margin:0 0 16px;font-size:13px;min-height:0">${body}</div>
    <div class="btnrow">
      <button class="act hot" id="mYes">${yes}</button>
      <button class="act secondary" id="mBack">Cancel</button>
    </div>
  </div>`;
  $("#mYes").onclick=onYes;
  $("#mBack").onclick=openMenu;
  el.onclick=e=>{ if(e.target===el) openMenu(); };
}
function closeMenu(){ const el=$("#setup"); el.style.display="none"; el.innerHTML=""; el.onclick=null; }

/* ---------------- round flow */
function startRound(){
  pushReplaySnap();                 // record where every car starts this round
  G.round++;
  G.legendCard=null; G.legendRevealed=false;
  updateRoundLabel();
  const alive = humans().filter(h=>!h.finished);
  alive.forEach(h=>{ resetRoundScratch(h); h.play=[]; });
  renderGauges();
  if(alive.length===0){ // every local driver home: sim remaining bots quickly
    runBotsOnly();
    return;
  }
  // steps 1 & 2 go round the table, one local driver at a time
  G._spQueue = alive.slice();
  nextShiftPlay();
}
function nextShiftPlay(){
  const h = G._spQueue && G._spQueue.shift();
  if(!h){ G.activeHuman=null; beginMovementPhase(); return; }
  G.activeHuman = h;
  renderGauges();
  hotseatHandoff(h, "shift gears &amp; play your cards face-down", stageShift);
}
/* privacy screen between local drivers — nothing of the outgoing hand stays visible */
function hotseatHandoff(p, what, go){
  if(!G.hotseat || humans().length<2){ go(); return; }
  clearHighlights(); hideCardTip();
  const panel=$("#panel");
  panel.innerHTML = `
    <div class="phase-title">Pass the device</div>
    <div style="display:flex;align-items:center;gap:12px;margin:14px 0 4px">
      <div style="width:44px;height:44px;border-radius:50%;flex:none;background:${p.color};border:3px solid #fff;box-shadow:0 0 14px ${p.color}"></div>
      <div>
        <div style="font-size:20px;font-weight:800;letter-spacing:1px">${p.name}</div>
        <div class="phase-hint" style="margin:2px 0 0">No. ${p.carNum||17} · ${what}</div>
      </div>
    </div>
    <div class="phase-hint" style="margin-top:6px">Other drivers, eyes on the track — the next screen shows ${p.name}'s hand.</div>
    <div class="btnrow"><button class="act" id="hogo">I'm ${p.name} — show my cards</button></div>`;
  const tk=arm();
  $("#hogo").onclick=()=>{ if(live(tk)) go(); };
}

/* ---- 1. Shift Gears */
function stageShift(){
  const tk=arm();
  const you=curHuman();
  let pick=you.gear;
  const opts=[];
  for(let g=Math.max(1,you.gear-2); g<=Math.min(4,you.gear+2); g++) opts.push(g);
  const playableN = you.hand.filter(c=>!isHeat(c)).length;
  const heatN = you.hand.length - playableN;
  const panel=$("#panel");
  panel.innerHTML = `
    <div class="phase-title">1 · Shift gears${phaseWho(you)}</div>
    <div class="phase-hint">One step is free. Two gears at once costs <b style="color:var(--heat)">1 Strain</b>, paid now. Your gear is how many cards you play.</div>
    ${cornerDistanceHTML(you)}
    ${weatherHereHTML(you)}
    <div id="geargate"></div>
    ${engineBarHTML(you)}
    <div class="phase-hint" style="margin:4px 0 0">Your hand — <b>${playableN}</b> playable${heatN?`, <b style="color:var(--heat)">${heatN}🔥</b> stuck (you cannot play Strain)`:""} <span style="color:var(--cream-dim)">· hold a card for help</span>:</div>
    ${drawPileSlotHTML()}
    <div id="hand"></div>
    <div class="btnrow"><button class="act" id="confirmgear">Engage gear <span id="gpick">${pick}</span></button></div>`;
  mountDrawPile(you);
  /* read-only hand preview so gear choice is informed, like holding your cards at the table */
  const handEl=$("#hand");
  you.hand.forEach(c=>{
    const el=renderCard(c);
    if(isHeat(c)) el.classList.add("dim");
    handEl.appendChild(el);
  });
  const wetSec = weatherShiftPenaltyHere(you);   // Wet Asphalt weather sector: shifting DOWN costs +1 Heat per gear
  if(wetSec) panel.querySelector(".phase-hint").innerHTML +=
    ` <b style="color:var(--cool)">Fresh polish:</b> shifting down costs <b style="color:var(--heat)">1 Strain per gear</b> here.`;
  const gate=$("#geargate");
  for(const g of opts){
    const two = Math.abs(g-you.gear)===2;
    const clut = g > playableN;
    const cost = shiftHeatCost(you.gear, g, wetSec);
    const b=document.createElement("button");
    b.className="gearopt"+(cost>0?" heatcost":"")+(g===pick?" sel":"");
    b.innerHTML = `${g}<small>${clut?'<span style="color:var(--heat)">clutter!</span>':g===you.gear?"stay":g>you.gear?"↑":"↓"}${cost>0?` <span style="color:var(--heat)">${cost}🔥</span>`:""}</small>${cost>0?'<span class="flame">🔥</span>':""}`;
    b.disabled = cost>you.engine;
    b.onclick=()=>{ pick=g; [...gate.children].forEach(x=>x.classList.remove("sel")); b.classList.add("sel"); $("#gpick").textContent=g; };
    gate.appendChild(b);
  }
  $("#confirmgear").onclick=()=>{
    if(!live(tk)) return;
    const cost = shiftHeatCost(you.gear, pick, wetSec);
    if(cost>you.engine){ toast("Your spring cannot take that shift","hot"); return; }
    if(cost>0){
      payHeat(you,cost);
      const dn = pick<you.gear;
      log(`Shift ${you.gear}→${pick} costs ${cost} Strain${wetSec&&dn?" (fresh polish)":""}.`,"me");
      toast(`Shift · ${cost} Strain`,"hot");
    }
    you.gear=pick; renderGauges();
    stagePlay();
  };
}

/* ---- 2. Play Cards */
function stagePlay(){
  const tk=arm();
  const you=curHuman();
  const playable = you.hand.filter(c=>!isHeat(c));
  const cluttered = playable.length < you.gear;
  // Low Sun weather sector: you must play at least one Stress card if you hold one (blinded — no brake points).
  const mustStress = !cluttered && isWeatherSector(curSector(you)) && !!(G.weather && G.weather.def.sector.lowSun) && you.hand.some(isStress);
  const stressSatisfied = () => !mustStress || you.hand.some(c=>sel.has(c.id) && isStress(c));
  const sel=new Set();
  const panel=$("#panel");
  panel.innerHTML = `
    <div class="phase-title">2 · Play cards${phaseWho(you)}</div>
    <div class="phase-hint">${cluttered
      ? `<b style="color:var(--heat)">Hand full of Strain!</b> You do not have enough other cards for gear ${you.gear}. You throw away what you can, stay put, and drop to gear 1.`
      : `Gear ${you.gear}: choose exactly <b>${you.gear}</b> card${you.gear>1?"s":""}. You cannot play Strain: ease it back instead. A Wobble ＋ gives a random speed. <span style="color:var(--cream-dim)">Hold (or hover) any card to see what it does.</span>`}</div>
    ${cornerDistanceHTML(you)}
    ${mustStress?`<div class="forecast warn" style="margin-bottom:8px">🔦 <b>Torch in your eyes</b>: you must play at least one <b>Wobble ＋</b> card this round.</div>`:""}
    ${drawPileSlotHTML()}
    <div id="hand"></div>
    <div class="phase-hint" id="landnote" style="min-height:18px;margin-bottom:6px"></div>
    <div class="btnrow"><button class="act" id="playbtn" disabled>Reveal &amp; drive</button></div>`;
  mountDrawPile(you);
  const handEl=$("#hand");
  /* preview where the selected cards would land the car (before Boost /
     slipstream / blocking). Stress ＋ shows the possible band instead. */
  function updateLanding(){
    const note=$("#landnote"); if(!note) return;
    const chosen=you.hand.filter(c=>sel.has(c.id));
    let known=0, loX=0, hiX=0, heatDue=0, limAdj=0;
    for(const c of chosen){
      if(c.t==="speed") known+=c.v;
      else if(c.t==="up5") known+=5;
      else if(isUpg(c)){
        const [lo,hi]=upgSpan(c.def);
        if(lo===hi) known+=lo; else { loX+=lo; hiX+=hi; }
        heatDue += c.def.heat||0;
        limAdj  += c.def.limit||0;
      }
    }
    const nS=chosen.filter(isStress).length;
    if(chosen.length===0){ clearHighlights(); note.textContent=""; return; }
    /* projected Check Corner bill if this were the final speed (pre-Boost/slipstream).
       The persistent limitAdj (class cornering + career mods) is baked into the
       driver every round; the chosen Upgrade cards' limit symbols stack on top.
       Both must be in the bill or the Heat forecast won't match the real check. */
    const totalLimAdj = limAdj + (you.limitAdj||0);
    const bill = d => cornerHeatCost(d, crossingsForMove(you.total, d), totalLimAdj);
    const costNote = heatDue ? ` · Part cost <b style="color:var(--heat)">${heatDue}🔥</b> on reveal` : "";
    const limNote  = limAdj ? ` · these Parts: corner limits <b>${limAdj>0?"+":""}${limAdj}</b>` : "";
    if(nS===0 && loX===0 && hiX===0){
      if(known===0){ clearHighlights(); note.textContent="These cards give 0 speed — no movement."; return; }
      highlightSpaces([{total:you.total+known, kind:"exact"}]);
      const cost=bill(known);
      const engAfter = Math.max(0, you.engine - heatDue);   // upgrade heat costs are paid before the corner check
      let heatTxt="";
      if(cost>0){
        heatTxt = cost<=engAfter
          ? ` · At the corner: <b style="color:var(--heat)">≈${cost} Strain</b> (room for ${engAfter})`
          : ` · <b style="color:#ff5a3c">⚠ TUMBLE</b> — ${cost} Strain, and your spring only has room for ${engAfter}`;
      } else if(crossingsForMove(you.total,known).length){
        heatTxt = ` · crosses a corner <b style="color:#9fe08a">clean</b>`;
      }
      const wx = cornerWeatherWarnings(crossingsForMove(you.total,known), known);
      const wxTxt = wx.length ? `<div style="margin-top:4px">${wx.join(" · ")}</div>` : "";
      note.innerHTML=`Landing: <b style="color:var(--purple-glow)">+${known}</b> — highlighted on the track (before any overwind or tag-along, if nobody is in the way).${heatTxt}${costNote}${limNote}${wxTxt}`;
    }else{
      const min=known+nS+loX, max=known+nS*4+hiX;
      const items=[]; for(let d=min; d<=max; d++) items.push({total:you.total+d, kind:"range"});
      highlightSpaces(items);
      let cMin=Infinity, cMax=0;
      for(let d=min; d<=max; d++){ const c=bill(d); cMin=Math.min(cMin,c); cMax=Math.max(cMax,c); }
      let heatTxt="";
      const engAfter = Math.max(0, you.engine - heatDue);   // upgrade heat costs are paid before the corner check
      if(cMax>0){
        if(cMin>engAfter) heatTxt = ` · <b style="color:#ff5a3c">⚠ TUMBLE guaranteed</b> (${cMin}or more Strain, room for ${engAfter})`;
        else if(cMax>engAfter) heatTxt = ` · at the corner ≈${cMin}–${cMax} Strain — <b style="color:#ff5a3c">tumble risk</b> (room for ${engAfter})`;
        else if(cMax>0) heatTxt = ` · at the corner <b style="color:var(--heat)">≈${cMin}–${cMax} Strain</b> (room for ${engAfter})`;
      }
      const why=[];
      if(nS) why.push(`${nS} wobble ＋`);
      if(loX||hiX) why.push(`Part ＋/choice values`);
      const crossUnion=new Set();
      for(let d=min; d<=max; d++) for(const c of crossingsForMove(you.total,d)) crossUnion.add(c);
      const wx = cornerWeatherWarnings([...crossUnion], max);   // max speed → aqua caution shown if it could bite
      const wxTxt = wx.length ? `<div style="margin-top:4px">${wx.join(" · ")}</div>` : "";
      note.innerHTML=`Landing range: <b style="color:var(--stress)">+${min} to +${max}</b> — ${why.join(" · ")}.${heatTxt}${costNote}${limNote}${wxTxt}`;
    }
  }
  you.hand.forEach(c=>{
    const el=renderCard(c);
    if(isHeat(c)) el.classList.add("dim");
    else el.onclick=()=>{
      if(cluttered) return;
      if(sel.has(c.id)) sel.delete(c.id); else if(sel.size<you.gear) sel.add(c.id);
      el.classList.toggle("sel", sel.has(c.id));
      $("#playbtn").disabled = sel.size!==you.gear || !stressSatisfied();
      updateLanding();
    };
    handEl.appendChild(el);
  });
  updateLanding();
  const btn=$("#playbtn");
  if(cluttered){ btn.disabled=false; btn.textContent="Stay put this round"; btn.classList.add("hot"); }
  btn.onclick=async ()=>{
    if(!live(tk)) return;
    if(cluttered){
      you.cluttered=true;
      // rule: play every playable card, cover the difference with Heat; car doesn't move
      const down = you.hand.filter(c=>!isHeat(c));
      let need = you.gear - down.length;
      for(const c of you.hand){ if(need>0 && isHeat(c)){ down.push(c); need--; } }
      you.play = down;
      you.hand = you.hand.filter(c=>!down.includes(c));
      log("Too much Strain in your hand: you stay put and drop to gear 1.","warn");
      toast("Hand full of Strain. No move","hot");
      you.gear=1;
    }else{
      const chosen = you.hand.filter(c=>sel.has(c.id));
      /* RED WEATHER GATE — if this move would cross a gust / aquaplane corner,
         make the driver acknowledge it before committing (hard to miss). It's a
         heads-up, not a block: the random flip still resolves when you drive. */
      let k=0, lo=0, hi=0;
      for(const c of chosen){
        if(c.t==="speed") k+=c.v;
        else if(c.t==="up5") k+=5;
        else if(isUpg(c)){ const [a,b]=upgSpan(c.def); if(a===b) k+=a; else { lo+=a; hi+=b; } }
      }
      const ns=chosen.filter(isStress).length;
      const dMin=k+ns+lo, dMax=k+ns*4+hi;
      const crossU=new Set();
      for(let d=dMin; d<=dMax; d++) for(const c of crossingsForMove(you.total,d)) crossU.add(c);
      const wx = cornerWeatherWarnings([...crossU], dMax);
      if(wx.length){
        const body =
          `<div style="background:#3a0f0f;border:2px solid #ff5a3c;border-radius:10px;padding:10px 12px;margin:-2px 0 10px">`
          + `<div style="color:#ff6a4d;font-weight:800;letter-spacing:.5px;text-transform:uppercase;font-size:13px;margin-bottom:6px">⚠ Watch this corner</div>`
          + `<div style="color:#ffd9cf;line-height:1.5">${wx.join("<br>")}</div></div>`
          + `<div style="color:var(--cream-dim,#a4bee0)">Your cards take you over it. You flip the card as you cross.</div>`;
        const ok = await confirmSpin(body, {tag:"The room", yes:"Cross anyway"});
        if(!ok || !live(tk)) return;   // back off → stay on the card-selection screen
      }
      you.play = chosen;
      you.hand = you.hand.filter(c=>!sel.has(c.id));
    }
    renderGauges();
    nextShiftPlay();   // next local driver's steps 1–2, or on to movement
  };
}

/* ---- turn order & per-car resolution (steps 3–9) */
function beginMovementPhase(){
  clearHighlights();
  const racers = G.players.filter(p=>!p.finished);
  racers.sort((a,b)=> b.total-a.total || a.spot-b.spot);
  G.queue = racers;
  // adrenaline: last car this round; last TWO if 5+ cars started the race
  const adrN = G.players.length >= 5 ? 2 : 1;
  G.adrenalineIds = racers.slice(-adrN).map(p=>p.id);
  nextInQueue();
}
function waitingPanel(msg){
  $("#panel").innerHTML = `
    <div class="phase-title">On track</div>
    <div class="phase-hint">${msg}</div>
    <div class="phase-hint" style="color:#557299">Open the shelf gossip below to follow the action.</div>`;
}
async function nextInQueue(){
  if(G.weather && G.weather.aborted){ raceOver(); return; }   // thunderstorm red flag
  const p = G.queue.shift();
  if(!p){ endRound(); return; }
  if(G.champ && G.event && G.event.overtake3)
    p._aheadBefore = new Set(G.players.filter(q=>q!==p && !q.finished &&
      (q.total>p.total || (q.total===p.total && q.spot<p.spot))).map(q=>q.id));
  pointTurn(p);
  if(p.isBot){ waitingPanel(`${p.name} is driving…`); await (p.sim ? simBotTurn(p) : botTurn(p)); nextInQueue(); }
  else {
    G.activeHuman = p;
    renderGauges();
    hotseatHandoff(p, "drive your turn", playerReveal);
  }
}

/* ---------------- shared upgrade resolution (reveal-time, player & bots)
   Handles the mandatory side of a played upgrade: Scrap flips, the Heat cost
   (unpayable → the card is discarded and replaced by a flipped Basic card,
   per the rulebook), ＋ flips, and the adjust-limit registration. Returns
   human-readable notes. Choice values are handled separately (UI / heuristic). */
function resolveUpgradeMandatory(p, c, notes){
  const d=c.def;
  if(d.scrap){
    for(let i=0;i<d.scrap;i++){ const s=draw(p); if(s) p.discard.push(s); }
    notes.push(`${d.name}: scrapped ${d.scrap} card${d.scrap>1?"s":""} off the deck`);
  }
  if(d.heat){
    if(p.engine>=d.heat){ payHeat(p,d.heat); notes.push(`${d.name}: paid ${d.heat} Strain`); }
    else{
      // can't pay → discard the upgrade and replace it with a flipped Basic card
      p.play.splice(p.play.indexOf(c),1); p.discard.push(c);
      const r=flipForSpeed(p);
      if(r.card) p.play.push(Object.assign(r.card,{fromStress:true}));
      notes.push(`${d.name}: couldn't pay ${d.heat} Strain, so it became a flipped ${r.v}`);
      return false;                     // card is gone; skip its other effects
    }
  }
  if(d.plus){
    let sum=0;
    for(let i=0;i<d.plus;i++){
      const r=flipForSpeed(p); sum+=r.v;
      if(r.card) p.play.push(Object.assign(r.card,{fromStress:true}));
      p.plusUsed=(p.plusUsed||0)+1;
    }
    c.plusResolved=sum;
    notes.push(`${d.name}: ＋ flipped ${sum}`);
  }
  if(d.limit){ p.limitAdj=(p.limitAdj||0)+d.limit; }
  return true;
}
/* total speed of a play area (choice cards must carry .chosen by now) */
function playSpeed(play){
  return play.reduce((s,c)=>{
    if(c.t==="speed") return s+c.v;
    if(c.t==="up5") return s+5;
    if(isUpg(c)){
      // ＋ flips were pushed into the play area as real Speed cards — the
      // shell only contributes its printed / chosen value here.
      return s + (c.def.choice ? (c.chosen ?? Math.min(...c.def.choice)) : (c.def.v||0));
    }
    return s; // up0, stress shells, junk
  },0);
}

/* ---- 3. Reveal & Move (player) */
function playerReveal(){
  const you=curHuman();
  if(you.cluttered){ playerReplenish(); return; }
  // resolve stress (＋) and mandatory upgrade effects now
  const notes=[];
  for(const c of you.play.slice()){
    if(isStress(c)){
      const r=flipForSpeed(you);
      c.resolved=r.v;
      you.plusUsed=(you.plusUsed||0)+1;
      if(r.card) you.play.push(Object.assign(r.card,{fromStress:true}));
      if(r.junk.length) notes.push(`Wobble flip burned ${r.junk.length} card${r.junk.length>1?"s":""} off your deck`);
    }else if(isUpg(c)){
      resolveUpgradeMandatory(you, c, notes);
    }
  }
  // multi-value upgrades (Brakes etc.): let the player pick before the car moves
  const choicers = you.play.filter(c=>isUpg(c) && c.def.choice && c.chosen===undefined);
  if(choicers.length){ playerChooseValues(choicers, notes); return; }
  finishReveal(notes);
}

/* value picker for played choice cards (e.g. Brakes 1|2|3|4) */
function playerChooseValues(choicers, notes){
  const tk=arm();
  const you=curHuman();
  const panel=$("#panel");
  const fixed = playSpeed(you.play.filter(c=>!(isUpg(c)&&c.def.choice)));
  panel.innerHTML = `
    <div class="phase-title">3 · Reveal — choose values${phaseWho(you)}</div>
    <div class="phase-hint">Pick a speed for each multi-value Part, then drive. Other cards give <b>+${fixed}</b>.</div>
    ${cornerDistanceHTML(you)}
    <div id="choicerows"></div>
    <div class="phase-hint" id="landnote" style="min-height:18px;margin-bottom:6px"></div>
    <div class="btnrow"><button class="act" id="chosen">Lock it in &amp; drive</button></div>`;
  const rows=$("#choicerows");
  choicers.forEach(c=>{
    c.chosen = Math.max(...c.def.choice);      // default: flat out
    const row=document.createElement("div");
    row.style.cssText="margin:6px 0";
    row.innerHTML=`<div class="olbl">${c.def.name} ${upgValueLabel(c.def)}</div>
      <div class="seg">${c.def.choice.map(v=>`<button data-v="${v}"${v===c.chosen?' class="sel"':''}>${v}</button>`).join("")}</div>`;
    row.querySelector(".seg").addEventListener("click",e=>{
      if(e.target.tagName!=="BUTTON") return;
      [...e.target.parentNode.children].forEach(b=>b.classList.remove("sel"));
      e.target.classList.add("sel"); c.chosen=+e.target.dataset.v; preview();
    });
    rows.appendChild(row);
  });
  function preview(){
    const total = playSpeed(you.play);
    highlightSpaces([{total:you.total+total, kind:"exact"}]);
    const bill = cornerHeatCost(total, crossingsForMove(you.total,total), you.limitAdj||0);
    $("#landnote").innerHTML = `Speed <b style="color:var(--purple-glow)">${total}</b>`+
      (bill>0 ? (bill<=you.engine
        ? ` · at the corner ≈<b style="color:var(--heat)">${bill} Strain</b> (room for ${you.engine})`
        : ` · <b style="color:#ff5a3c">⚠ TUMBLE</b> — ${bill} Strain, room for ${you.engine}`) : "");
  }
  preview();
  $("#chosen").onclick=()=>{ if(live(tk)) finishReveal(notes); };
}

function finishReveal(notes){
  const you=curHuman();
  const cardSpeed = playSpeed(you.play);
  you.speed = cardSpeed;
  const moved = moveCar(you, cardSpeed);
  const blocked = moved<cardSpeed;
  renderGauges();
  if(G.adrenalineIds.includes(you.id)){ you.adrenaline=true; }
  const panel=$("#panel");
  panel.innerHTML = `
    <div class="phase-title">3 · Reveal &amp; move${phaseWho(you)}</div>
    <div class="phase-hint">Speed <b style="color:var(--purple-glow)">${cardSpeed}</b>${blocked?` — blocked, only moved ${moved}`:""}. ${notes.join(". ")}${you.adrenaline?` <b style="color:var(--purple-glow)">Second Wind!</b> You are near the back: take +1 speed and +1 Ease if you want them.`:""}</div>
    ${heatForecastHTML(you, you.speed, you.crossings)}
    <div id="played"></div>
    <div class="btnrow"><button class="act" id="toreact">On to React</button></div>`;
  const pl=$("#played");
  you.play.forEach(c=>{ pl.appendChild(renderCard(c)); });
  log(`${G.hotseat?you.name+" reveals":"You reveal"} ${cardSpeed} speed${blocked?` (blocked at ${moved})`:""}.`,"me");
  const tk=arm();
  $("#toreact").onclick = ()=>{ if(live(tk)) playerReact(); };
}

/* ---- 5. React (Cooldown / Boost / adrenaline) */
function playerReact(){
  const tk=arm();
  const you=curHuman();
  // weather at the car's current resting position
  const sec = curSector(you);
  const wSec = isWeatherSector(sec);
  const wDef = G.weather ? G.weather.def.sector : {};
  const noCool  = wSec && !!wDef.noCool;                 // Extreme Heat weather sector
  const coolBonus = (wSec && wDef.cool) ? wDef.cool : 0; // Cold / Light Rain weather sector
  const heatCtrl = sectorTokOf(sec)==="heatctrl";        // Heat-control road-condition sector: Boost is free
  const upgCool = you.play.filter(isUpg).reduce((s,c)=>s+(c.def.cool||0),0);   // ❄ symbols on played upgrades
  let baseCool = (classOf(you).cool[you.gear]||0);   // class Cooldown table per gear
  baseCool += coolBonus + upgCool;
  if(you.cooldownLeft===undefined || !you._coolInit){
    you.cooldownLeft = noCool ? 0 : baseCool + (you.adrenaline?1:0);
    you._coolInit=true;
  }
  const heatInHand = you.hand.filter(isHeat).length;
  /* tunnel: Reduce Stress moves a card from HAND to the discard — that's a
     discard, so it's barred inside a tunnel (Cooldown & Scrap stay legal) */
  const tunnelHere = inTunnelNow(you);
  /* optional upgrade symbols available this turn */
  const stressAllow = tunnelHere ? 0 : you.play.filter(isUpg).reduce((s,c)=>s+(c.def.stress||0),0) - (you.stressShed||0);
  const stressInHand = you.hand.filter(isStress).length;
  const salvCards  = you.play.filter(c=>isUpg(c)&&c.def.salvage&&!you.usedSym.has(c.id));
  const refrCards  = you.play.filter(c=>isUpg(c)&&c.def.refresh);
  const directCards= you.hand.filter(c=>isUpg(c)&&c.def.direct);
  const canAccel   = you.play.some(c=>isUpg(c)&&c.def.accel) && (you.plusUsed||0)>0 && !you.accelUsed;
  /* Super Cool (Air Intake): pull Heat out of the DISCARD back into the Engine */
  const superCards = you.play.filter(c=>isUpg(c)&&c.def.supercool&&!you.usedSym.has(c.id));
  const heatInDiscard = you.discard.filter(isHeat).length;
  const capRoom = heatCapFor(you)-you.engine;
  /* Draft (Front Wing): pooled spaces still unspent this round, legal landings */
  const draftPool = you.play.filter(isUpg).reduce((s,c)=>s+(c.def.draft||0),0) - (you.draftUsed||0);
  const draftOpts = draftPool>0 ? draftTargets(you, draftPool) : [];
  let wNote="";
  if(noCool) wNote=`<div class="forecast warn" style="margin-bottom:8px">🌡 <b>Radiator on</b>: you cannot ease here.</div>`;
  else if(coolBonus) wNote=`<div class="forecast" style="margin-bottom:8px">❄ <b>+${coolBonus} easing</b> available here.</div>`;
  if(heatCtrl) wNote+=`<div class="forecast" style="margin-bottom:8px">🗝 <b>Free overwind</b>: it costs no Strain here.</div>`;
  if(tunnelHere) wNote+=`<div class="forecast warn" style="margin-bottom:8px">🕳 <b>Tunnel</b> — no discarding from hand in here (Steady is off, and step 8 will be skipped). Ease and Scrap are still fine.</div>`;
  const panel=$("#panel");
  panel.innerHTML = `
    <div class="phase-title">5 · React${phaseWho(you)}</div>
    <div class="phase-hint">Use these in any order. Ease puts Strain from your hand back into the spring. Overwind takes 1 Strain and flips a card for extra speed, <b>which counts at the corner too</b>.</div>
    ${wNote}
    ${heatForecastHTML(you, you.speed, you.crossings, "At the corner")}
    ${engineBarHTML(you)}
    <div class="btnrow">
      <button class="act cool" id="coolbtn" ${you.cooldownLeft<1||heatInHand<1?"disabled":""}>Ease ×${you.cooldownLeft} <small>(${heatInHand}🔥 in hand)</small></button>
      <button class="act hot" id="boostbtn" ${you.boostUsed||(you.engine<1&&!heatCtrl)?"disabled":""}>Overwind · ${heatCtrl?"free":"1 Strain"}</button>
    </div>
    ${(stressAllow>0&&stressInHand>0)||salvCards.length||directCards.length||canAccel||refrCards.length||superCards.length||draftOpts.length||draftPool>0 ? `
    <div class="olbl" style="margin:8px 0 2px">On your cards</div>
    <div class="btnrow" style="flex-wrap:wrap">
      ${stressAllow>0&&stressInHand>0?`<button class="act secondary" id="shedstress">＋↓ Discard a Wobble <small>(×${Math.min(stressAllow,stressInHand)})</small></button>`:""}
      ${superCards.map(c=>`<button class="act secondary scool" data-cid="${c.id}" ${heatInDiscard<1||capRoom<1?"disabled":""}>🧲 Unwind ${c.def.supercool} <small>(${heatInDiscard}🔥 in discard)</small></button>`).join("")}
      ${draftOpts.map(d=>`<button class="act secondary drft" data-d="${d}">⇥ Draft +${d} <small>(free move, no speed)</small></button>`).join("")}
      ${draftPool>0&&!draftOpts.length?`<button class="act secondary" disabled>⇥ Draft ×${draftPool} <small>(no car to tuck in behind)</small></button>`:""}
      ${salvCards.map(c=>`<button class="act secondary salv" data-cid="${c.id}">👁 Salvage ${c.def.salvage} <small>(${c.def.name})</small></button>`).join("")}
      ${directCards.map(c=>`<button class="act secondary dirp" data-cid="${c.id}">☞ Direct play ${c.def.name} ${upgValueLabel(c.def)}</button>`).join("")}
      ${canAccel?`<button class="act" id="accelbtn">⚡ Accelerate +${you.plusUsed}</button>`:""}
      ${refrCards.map(c=>`<button class="act secondary refr ${you.refreshIds.has(c.id)?"":"off"}" data-cid="${c.id}" style="${you.refreshIds.has(c.id)?"":"opacity:.65"}">⟳ ${c.def.name} → deck top: <b>${you.refreshIds.has(c.id)?"ON":"off"}</b></button>`).join("")}
    </div>`:""}
    <div class="btnrow">
      ${you.adrenaline && !you.adrSpeedUsed ? `<button class="act" id="adrbtn">Second Wind +1 space</button>`:""}
      <button class="act secondary" id="donereact">Done</button>
    </div>`;
  $("#coolbtn") && ($("#coolbtn").onclick=()=>{
    if(!live(tk)) return;
    const idx = you.hand.findIndex(isHeat);
    if(idx<0) return; // no Heat card in hand — nothing to cool (never mint heat)
    if(you.engine >= heatCapFor(you)){ toast("Your spring is already fresh","hot"); return; }
    const c = you.hand.splice(idx,1)[0];   // the card leaves circulation…
    you.engine++;                          // …and becomes 1 Heat: net zero
    you.cooldownLeft--;
    auditHeat(you,"cooling");
    log(`Ease: 1 ${c.t==="upheat"?"Extra ":""}Strain back into the Spring.`,"me");
    renderGauges(); playerReact();
  });
  $("#boostbtn") && ($("#boostbtn").onclick=async ()=>{
    if(!live(tk)) return;
    // Look ahead: a Boost flips a random 1–4 and may push the car over a corner
    // limit. Check every possible flip so we can warn before committing the Heat.
    const engineAfter = you.engine - (heatCtrl?0:1);
    let anySpin=false, allSpin=true, worst=0;
    for(let v=1; v<=4; v++){
      const nc=crossingsForMove(you.total, v);
      const bill=cornerHeatCost(you.speed+v, [...you.crossings, ...nc], you.limitAdj||0);
      if(bill>worst) worst=bill;
      if(bill>engineAfter) anySpin=true; else allSpin=false;
    }
    if(anySpin){
      const body = allSpin
        ? `Whatever you flip, this takes you over the next corner too fast. Your spring will only have room for <b>${engineAfter}</b> more Strain. You will <b>tumble off</b>, drop to gear 1 and pick up Wobble cards.`
        : `This could take you over the next corner too fast. A high card means <b>${worst} Strain</b>, and your spring will only have room for <b>${engineAfter}</b>. That would <b>knock you off</b>.`;
      const ok = await confirmSpin(body, {tag:"Overwind", yes:"Overwind anyway"});
      if(!ok || !live(tk)) return;
    }
    if(!heatCtrl){ if(you.engine<1) return; payHeat(you,1); }  // Heat control: Boost costs no Heat
    you.boostUsed=true;
    const r=flipForSpeed(you);
    if(r.card) you.discard.push(r.card);
    you.speed += r.v;
    const m=moveCar(you,r.v);
    log(`Overwind! Flipped a ${r.v}${m<r.v?` (blocked at ${m})`:""}.`,"me");
    toast(`Overwind +${r.v}`,"hot"); renderGauges(); playerReact();
  });
  $("#adrbtn") && ($("#adrbtn").onclick=async ()=>{
    if(!live(tk)) return;
    // +1 speed can itself push you over the next corner — warn before committing.
    const nc=crossingsForMove(you.total, 1);
    const bill=cornerHeatCost(you.speed+1, [...you.crossings, ...nc], you.limitAdj||0);
    if(bill>you.engine){
      const body = `Second Wind's +1 speed pushes you over a limit-${[...new Set([...you.crossings,...nc])].map(limitAt).join(" & ")} corner. That is <b>${bill} Strain</b>, and your spring only has room for <b>${you.engine}</b>. You will <b>tumble off</b>, drop to gear 1 and pick up Wobble cards.`;
      const ok = await confirmSpin(body, {tag:"Second Wind", yes:"Push anyway"});
      if(!ok || !live(tk)) return;
    }
    you.adrSpeedUsed=true; you.speed+=1;
    const m=moveCar(you,1);
    log(`Second Wind: +1 speed${m<1?" (blocked)":""}.`,"me");
    renderGauges(); playerReact();
  });
  $("#shedstress") && ($("#shedstress").onclick=()=>{
    if(!live(tk)) return;
    if(inTunnelNow(you)){ toast("Tunnel — no discarding","hot"); return; }
    const idx=you.hand.findIndex(isStress);
    if(idx<0) return;
    you.discard.push(you.hand.splice(idx,1)[0]);
    you.stressShed=(you.stressShed||0)+1;
    log("Steady: a Wobble card goes to the discard.","me");
    renderGauges(); playerReact();
  });
  panel.querySelectorAll(".salv").forEach(b=>b.onclick=()=>{
    if(!live(tk)) return;
    const card=you.play.find(c=>c.id===b.dataset.cid);
    if(card) openSalvage(card);
  });
  /* Super Cool: up to # Heat cards jump from the discard straight to the Engine */
  panel.querySelectorAll(".scool").forEach(b=>b.onclick=()=>{
    if(!live(tk)) return;
    const card=you.play.find(c=>c.id===b.dataset.cid);
    if(!card) return;
    let n=card.def.supercool, moved=0;
    while(n>0 && you.engine<heatCapFor(you)){
      const i=you.discard.findIndex(isHeat); if(i<0) break;
      you.discard.splice(i,1); you.engine++; n--; moved++;
    }
    if(!moved){ toast("No Strain to unwind","hot"); return; }
    you.usedSym.add(card.id);
    auditHeat(you,"reclaim");
    log(`Unwind: ${moved} Strain pulled from the discard straight back into the Spring.`,"me");
    renderGauges(); playerReact();
  });
  /* Draft: free spaces up to the car ahead — no speed, but corner lines count */
  panel.querySelectorAll(".drft").forEach(b=>b.onclick=async ()=>{
    if(!live(tk)) return;
    const d=+b.dataset.d;
    const nc=crossingsForMove(you.total,d);
    const costNow=cornerHeatCost(you.speed,you.crossings,you.limitAdj||0);
    const cost=cornerHeatCost(you.speed,[...you.crossings,...nc],you.limitAdj||0);
    if(nc.length && cost>you.engine && cost>costNow){
      const ok=await confirmSpin(`Drafting +${d} crosses a limit-${nc.map(limitAt).join(" & ")} corner at speed ${you.speed}. That is <b>${cost} Strain</b>, and your spring only has room for <b>${you.engine}</b>. You will <b>tumble off</b>.`,{tag:"Draft",yes:"Draft anyway"});
      if(!ok||!live(tk)) return;
    }
    doDraft(you,d);
    log(`Draft: +${d} space${d>1?"s":""}, tucking in behind the car ahead (no speed added).`,"me");
    renderGauges(); playerReact();
  });
  panel.querySelectorAll(".dirp").forEach(b=>b.onclick=()=>{
    if(!live(tk)) return;
    const card=you.hand.find(c=>c.id===b.dataset.cid);
    if(card) directPlayCard(card);
  });
  $("#accelbtn") && ($("#accelbtn").onclick=async ()=>{
    if(!live(tk)) return;
    const n=you.plusUsed;
    const nc=crossingsForMove(you.total, n);
    const bill=cornerHeatCost(you.speed+n, [...you.crossings, ...nc], you.limitAdj||0);
    if(bill>you.engine){
      const ok=await confirmSpin(`Accelerating +${n} pushes you over a corner limit — that is <b>${bill} Strain</b> against <b>${you.engine}</b> in the tank: <b>tumble off</b>.`,{tag:"Accelerate",yes:"Do it"});
      if(!ok||!live(tk)) return;
    }
    you.accelUsed=true; you.speed+=n;
    const m=moveCar(you,n);
    log(`Accelerate: +${n} speed (one per ＋ used)${m<n?` (blocked at ${m})`:""}.`,"me");
    renderGauges(); playerReact();
  });
  panel.querySelectorAll(".refr").forEach(b=>b.onclick=()=>{
    if(!live(tk)) return;
    const id=b.dataset.cid;
    you.refreshIds.has(id) ? you.refreshIds.delete(id) : you.refreshIds.add(id);
    playerReact();
  });
  $("#donereact").onclick=()=>{ if(!live(tk)) return; you._coolInit=false; playerSlipstream(); };
}

/* Salvage picker: choose up to # cards from the discard, shuffle them into the deck */
function openSalvage(card){
  const you=curHuman();
  const n=card.def.salvage;
  const opts=you.discard.slice();
  const el=$("#setup"); el.style.display="flex";
  const sel=new Set();
  el.innerHTML=`<div class="sheet">
    <h2>👁 Salvage ${n}</h2>
    <div class="tag">${card.def.name} · pick up to ${n} discard cards to shuffle back into your deck</div>
    <div id="salvhand" style="display:flex;flex-wrap:wrap;gap:8px;max-height:44vh;overflow-y:auto;padding:6px 0"></div>
    <div class="btnrow" style="margin-top:12px">
      <button class="act" id="salvgo" disabled>Shuffle into deck</button>
      <button class="act secondary" id="salvskip">Cancel</button>
    </div></div>`;
  const wrap=el.querySelector("#salvhand");
  if(!opts.length) wrap.innerHTML=`<div class="phase-hint">Your discard pile is empty.</div>`;
  opts.forEach(c=>{
    const cd=renderCard(c);
    cd.onclick=()=>{
      if(sel.has(c.id)) sel.delete(c.id);
      else if(sel.size<n) sel.add(c.id);
      cd.classList.toggle("sel",sel.has(c.id));
      el.querySelector("#salvgo").disabled=sel.size===0;
    };
    wrap.appendChild(cd);
  });
  el.querySelector("#salvskip").onclick=()=>{ el.style.display="none"; el.innerHTML=""; };
  el.querySelector("#salvgo").onclick=()=>{
    const going=you.discard.filter(c=>sel.has(c.id));
    you.discard=you.discard.filter(c=>!sel.has(c.id));
    you.deck.push(...going); shuffle(you.deck);
    you.usedSym.add(card.id);
    log(`Salvage: ${going.length} card${going.length>1?"s":""} shuffled back into your deck.`,"me");
    el.style.display="none"; el.innerHTML="";
    renderGauges(); playerReact();
  };
}

/* Direct Play: play an upgrade from hand during React — it applies as if it
   had been revealed in step 3 (speed moves the car now, symbols become live). */
function directPlayCard(card){
  const you=curHuman();
  you.hand.splice(you.hand.indexOf(card),1);
  you.play.push(card);
  const notes=[];
  const kept = resolveUpgradeMandatory(you, card, notes);
  const applyMove=()=>{
    const newSpeed=playSpeed(you.play);
    const delta=newSpeed-you.speed;
    if(delta>0){ const m=moveCar(you,delta); you.speed=newSpeed;
      log(`Direct play ${card.def?card.def.name:""}: +${delta} speed${m<delta?` (blocked at ${m})`:""}. ${notes.join(". ")}`,"me"); }
    else log(`Direct play resolved. ${notes.join(". ")}`,"me");
    renderGauges(); you._coolInit=false; playerReact();   // re-init Cooldown to include its ❄ symbols
  };
  if(kept && card.def.choice && card.chosen===undefined){
    // quick value picker for a direct-played Brakes-style card
    const el=$("#setup"); el.style.display="flex";
    el.innerHTML=`<div class="sheet"><h2>${card.def.name} ${upgValueLabel(card.def)}</h2>
      <div class="tag">Choose the speed to apply now</div>
      <div class="seg" id="dpseg">${card.def.choice.map(v=>`<button data-v="${v}">${v}</button>`).join("")}</div></div>`;
    el.querySelector("#dpseg").addEventListener("click",e=>{
      if(e.target.tagName!=="BUTTON") return;
      card.chosen=+e.target.dataset.v;
      el.style.display="none"; el.innerHTML="";
      applyMove();
    });
  } else applyMove();
}

/* ---- 6. Slipstream */
function playerSlipstream(chain){
  const you=curHuman();
  /* ≫≫ Extra Slipstream (Heavy Rain): count the symbols on played cards once,
     at the start of the step. Each successful slipstream may chain into one
     more if a symbol is left AND the car ended in a new slipstream position. */
  if(!chain) you._xslipLeft = you.play.filter(isUpg).reduce((s,c)=>s+(c.def.xslip||0),0);
  const here=phys(you.total), ahead=phys(you.total+1);
  const eligible = carsAt(here,you).length>0 || carsAt(ahead,you).length>0;
  // sector / weather slipstream modifiers (car must be in the sector to benefit)
  const sec = curSector(you);
  const wSec = isWeatherSector(sec);
  const wDef = G.weather ? G.weather.def.sector : {};
  let bonus = 0, blocked = false, why = [];
  const upSlip = you.play.filter(isUpg).reduce((s,c)=>s+(c.def.slip||0),0);   // ≫ symbols on played upgrades
  if(upSlip){ bonus += upSlip; why.push(`longer string +${upSlip}`); }
  if(sectorTokOf(sec)==="slip"){ bonus += 1; why.push("smooth boards +1"); } // RC Slipstream Boost token
  if(wSec){
    if(wDef.slip){ bonus += wDef.slip; why.push(`${G.weather.def.name.toLowerCase()} +${wDef.slip}`); } // Sunny +2 / Cloudy +1
    if(wDef.noSlip){ blocked = true; why.push("talcum powder: no tagging along"); }                            // Mist
    if(wDef.wind){                                                                                     // Strong Wind
      const cls = windClassAt(sec);
      if(cls==="head"){ bonus += 2; why.push("fan +2"); }
      else if(cls==="tail"){ blocked = true; why.push("the fan cancels it"); }
    }
  }
  const slipDist = classOf(you).slipBase + bonus;
  const wouldFinish = (you.total < raceDist()) && (you.total+slipDist >= raceDist());
  if(!eligible || blocked || wouldFinish || finishedLine(you) || (chain && you._xslipLeft<1)){
    if(eligible && blocked) log(`Tag-along unavailable here (${why.join(", ")}).`);
    playerCornerCheck(); return;
  }
  /* what slipping would add to the at the corner (speed itself doesn't change) */
  const newCross = crossingsForMove(you.total, slipDist);
  const costNow  = cornerHeatCost(you.speed, you.crossings, you.limitAdj||0);
  const costSlip = cornerHeatCost(you.speed, [...you.crossings, ...newCross], you.limitAdj||0);
  const delta = costSlip - costNow;
  let slipNote = "";
  if(bonus) slipNote += `<div class="forecast">Tag-along lengthened to <b>+${slipDist}</b> spaces (${why.join(", ")}).</div>`;
  if(newCross.length){
    if(costSlip > you.engine && delta > 0)
      slipNote += `<div class="forecast spin">Tagging along crosses a limit-${newCross.map(limitAt).join(" & ")} corner at speed ${you.speed} — total bill ${costSlip} Strain, room for ${you.engine}. ⚠ TUMBLE!</div>`;
    else if(delta > 0)
      slipNote += `<div class="forecast warn">Tagging along crosses a limit-${newCross.map(limitAt).join(" & ")} corner line — adds <b>+${delta} Strain</b> (${costSlip} in all, room for ${you.engine}).</div>`;
    else
      slipNote += `<div class="forecast">Tagging along crosses a corner line, but speed ${you.speed} is under the limit — free.</div>`;
  }
  const panel=$("#panel");
  const xNote = (!chain && you._xslipLeft>0)
    ? `<div class="forecast">≫≫ <b>Extra Tag-along ×${you._xslipLeft}</b> on your cards: if you end up by another car, you can tag along again.</div>` : "";
  panel.innerHTML = `
    <div class="phase-title">6 · ${chain?"Extra Tag-along":"Tag-along"}${phaseWho(you)}</div>
    <div class="phase-hint">${chain
      ? `You are by <b>another car</b> now. Your ≫≫ lets you tag along ${slipDist} more spaces (${you._xslipLeft} symbol${you._xslipLeft>1?"s":""} left). It doesn't add speed, but any corner line you cross still gets checked.`
      : `You are right by another car. Tag along for ${slipDist} free spaces? It doesn't add speed, but any corner line you cross still gets checked.`}</div>
    ${xNote}${slipNote}
    <div class="btnrow">
      <button class="act" id="slipyes">${chain?"Extra Tag-along":"Tag-along"} +${slipDist}</button>
      <button class="act secondary" id="slipno">Stay put</button>
    </div>`;
  const tk=arm();
  $("#slipyes").onclick=async ()=>{
    if(!live(tk)) return;
    // The slipstream is deterministic, so we know exactly whether it spins the car out.
    const willSpin = newCross.length>0 && costSlip > you.engine && delta > 0;
    if(willSpin){
      const body = `Tagging along crosses a limit-${newCross.map(limitAt).join(" & ")} corner at speed ${you.speed}. That is <b>${costSlip} Strain</b>, and your spring only has room for <b>${you.engine}</b>. You will <b>tumble off</b>, drop to gear 1 and pick up Wobble cards.`;
      const ok = await confirmSpin(body, {tag:"Tag-along", yes:"Tag along anyway"});
      if(!ok || !live(tk)) return;
    }
    arm();   // spend this prompt: its button stays up while the car moves, and a double-tap slipstreamed twice
    if(chain) you._xslipLeft--;                        // an ≫≫ symbol is spent per extra slipstream
    const nb=you.crossings.length;
    const m=moveCar(you,slipDist);
    if(G.champ) for(const ct of you.crossings.slice(nb))
      if(isPressLine(ct)) (you.pressPending||(you.pressPending=new Set())).add(phys(ct));
    log(m>0?`${G.hotseat?you.name+" tags along":"You tag along"} ${m} space${m>1?"s":""}${chain?" (Extra Tag-along)":""}.`:"Tag-along blocked — no move.","me");
    await carSettle(you);
    /* Extra Slipstream: chain another offer only if the move actually landed
       somewhere new — the chained call re-checks eligibility (new slipstream
       position), sector/weather bonuses and the finish-line ban from there. */
    if(m>0 && you._xslipLeft>0){ playerSlipstream(true); return; }
    playerCornerCheck();
  };
  $("#slipno").onclick=()=>{ if(live(tk)) playerCornerCheck(); };
}

/* ---- 7. Check Corner — shared by the player and simulated drivers */
function runCornerCheck(p){
  const isYou = !p.isBot;
  const lines=[...new Set(p.crossings)].sort((a,b)=>a-b);
  const wDef = G.weather ? G.weather.def.sector : {};
  for(const ct of lines){
    const idx = cornerIdxOf(ct);

    /* Aquaplaning (Heavy Rain / Thunderstorm): passing a weather-governed corner
       approach above speed 10 flips the top card — a Stress card spins you off. */
    if(wDef.aqua && approachIsWeatherSector(ct) && p.speed>10){
      const c = draw(p);
      if(c){
        const stress = isStress(c);
        p.discard.push(c);
        if(stress){ weatherSpinOut(p, ct, p.isBot?`${p.name} SLIPS OFF`:"SLIPPED", true); return; }
        if(isYou) log(`Slippery at speed ${p.speed} — you held it together.`);
      }
    }

    /* effective corner speed = card+Boost speed, adjusted by wind + a wind-gust flip */
    let eff = p.speed;
    if(wDef.wind && approachIsWeatherSector(ct)){
      const cls = windClassAt(sectorBefore(ct));
      if(cls==="tail"){ eff+=1; } else if(cls==="head"){ eff-=1; }
    }
    if(wDef.gust && cornerBordersWeatherSector(idx)){
      const c = draw(p);
      if(c){ if(isSpeed14(c)){ eff += c.v; if(isYou) log(`The tail swishes at the corner: +${c.v} to corner speed (now ${eff}).`,"warn"); } p.discard.push(c); }
    }

    const lim = limitAt(ct) + (p.limitAdj||0);   // Tires/Wings adjust-limit symbols (this player, this turn)
    const excess = eff - lim;
    /* Press Corner (Championship): beating this line's limit by 2+ (after
       tokens) earns a Sponsorship card — one per pass, paid out at the end of
       the turn and cancelled if the turn ends in a spin-out. The slipstream
       route into the same set lives in the Slipstream step. */
    if(G.champ && isPressLine(ct)){
      const pv=G.event||{};
      if(pv.pressUnder ? (eff<lim) : (excess>=2))
        (p.pressPending || (p.pressPending=new Set())).add(phys(ct));
    }
    if(excess<=0){ if(isYou) log(`Corner (limit ${lim}) taken clean at speed ${eff}.`); continue; }
    const cost = excess + (cornerHasOverheat(ct)?1:0);
    if(p.engine>=cost){
      payHeat(p,cost);
      if(isYou){
        log(`Corner limit ${lim}, speed ${eff}: your spring takes ${cost} Strain${cornerHasOverheat(ct)?" (rough join +1)":""}.`,"warn");
        toast(`Over the limit · ${cost} Strain`,"hot");
      } else log(`${p.name} runs the limit-${lim} corner at ${eff} — pays ${cost} Strain.`);
    }else{
      const induced = wDef.gust && cornerBordersWeatherSector(idx); // gust-forced over-speed counts toward a red flag
      weatherSpinOut(p, ct, p.isBot?`${p.name} TUMBLES OFF`:"TUMBLE", induced);
      return;
    }
  }
}
function playerCornerCheck(){
  const you=curHuman();
  runCornerCheck(you);
  resolveTurnSponsors(you);        // Press Corner / Event sponsorships pay out now
  you.crossings=[];
  renderGauges();
  if(G.weather && G.weather.aborted){ raceOver(); return; }
  playerDiscard();
}

/* shared spin-out: dump Engine Heat, drop back before the corner, take Stress,
   reset to 1st gear. `induced` marks weather-caused spin-outs for the storm red flag. */
function weatherSpinOut(p, cornerTotal, tag, induced){
  /* ---- rival spin-loop breaker -----------------------------------------
     A bot with a dry Engine facing a tight corner (limit 1–2) could spin on
     the same Corner Line forever: each spin dumps its Heat and stuffs its
     hand with Stress, so the next attempt spins too. Real drivers don't do
     that — the SECOND consecutive spin at the same Corner Line is therefore
     downgraded to a "gather": the bot sheds whatever Heat it has, limps to
     the first free Space past the line, takes just 1 Stress and drops to 1st
     gear, and the race moves on. Humans are never touched by this. */
  if(p.isBot){
    if(p._spinLoop && p._spinLoop.ct === cornerTotal) p._spinLoop.n++;
    else p._spinLoop = { ct: cornerTotal, n: 1 };
    if(p._spinLoop.n >= 2){
      const shed = p.engine;
      p.discard.push(...Array(shed).fill().map(()=>makeCard("heat")));
      p.engine = 0;
      let t = cornerTotal; while(spaceFull(phys(t), p)) t++;
      p.total = t; takeSpot(p); renderCars();
      p.hand.push(makeCard("stress"));
      p.gear = 1; p.spunOut = true;
      if(p.pressPending) p.pressPending.clear();
      p._spinLoop = null;
      auditHeat(p, "spin gathered");
      log(`${p.name} nearly loses it at the limit-${limitAt(cornerTotal)} corner AGAIN, and creeps round. 1 Wobble, back to gear 1.`, "warn");
      registerWeatherSpin(!!induced);
      return;
    }
  }
  const paid=p.engine;
  p.discard.push(...Array(paid).fill().map(()=>makeCard("heat")));
  p.engine=0;
  let t=cornerTotal-1; while(spaceFull(phys(t),p)) t--;
  p.total=t; takeSpot(p); renderCars();
  const extra = (p.gear<=2?1:2) + (classOf(p).spinStress||0);
  for(let i=0;i<extra;i++) p.hand.push(makeCard("stress"));
  p.gear=1; p.spunOut=true;
  if(p.pressPending) p.pressPending.clear();      // no sponsorship on a spin-out turn
  auditHeat(p,"tumble off");
  /* Event "No Second Chances": any spin-out is disqualifying */
  if(G.champ && G.event && G.event.spinDQ && !p.dq){
    p.dq=true; p.finished=true; p.finishRound=G.round;
    G.finishOrder.push(p); sortFinishOrder && sortFinishOrder();
    log(`📦 ${p.isBot?p.name+" is":"You are"} out of the race: too fragile. No points tonight.`,"warn");
    if(!p.isBot) toast("📦 BACK IN THE BOX","hot");
    renderCars(); renderStandings && renderStandings();
  }
  log(`${tag} before the limit-${limitAt(cornerTotal)} corner! ${paid} Strain, ${extra} Wobble, back to gear 1.`,"warn");
  if(!p.isBot){
    toast(tag+"!","hot");
    // image modal + crash sting for the human driver's spin-out
    if(window.HeatAudio) window.showSpinOut(`Your spring took ${paid} Strain. You pick up ${extra} Wobble and start again from gear 1.`);
  }
  registerWeatherSpin(!!induced);
}

/* ---- 8. Discard */
function playerDiscard(){
  const you=curHuman();
  if(inTunnelNow(you)){
    // tunnel rule: no discarding from hand while inside — beats everything
    log("Tunnel — no discarding from hand while your car is inside.","warn");
    toast("Tunnel — no discarding","hot");
    playerReplenish(); return;
  }
  const options = you.hand.filter(discardable);
  if(options.length===0){ playerReplenish(); return; }
  const sel=new Set();
  const panel=$("#panel");
  panel.innerHTML = `
    <div class="phase-title">8 · Discard${phaseWho(you)} <span style="color:var(--cream-dim)">(optional)</span></div>
    <div class="phase-hint">Throw away cards you do not want, and you draw back up. You cannot throw away Strain or Wobble.</div>
    <div id="hand"></div>
    <div class="btnrow">
      <button class="act secondary" id="skipdisc">Keep hand</button>
      <button class="act" id="dodisc" disabled>Discard selected</button>
    </div>`;
  const handEl=$("#hand");
  you.hand.forEach(c=>{
    const el=renderCard(c);
    if(!discardable(c)) el.classList.add("dim");
    else el.onclick=()=>{ sel.has(c.id)?sel.delete(c.id):sel.add(c.id);
      el.classList.toggle("sel",sel.has(c.id)); $("#dodisc").disabled=sel.size===0; };
    handEl.appendChild(el);
  });
  const tk=arm();
  $("#skipdisc").onclick=()=>{ if(live(tk)) playerReplenish(); };
  $("#dodisc").onclick=()=>{
    if(!live(tk)) return;
    const going=you.hand.filter(c=>sel.has(c.id));
    you.hand=you.hand.filter(c=>!sel.has(c.id));
    you.discard.push(...going);
    log(`${G.hotseat?you.name+" discards":"You discard"} ${going.length} card${going.length>1?"s":""}.`,"me");
    playerReplenish();
  };
}

/* ---- 9. Replenish */
function playerReplenish(){
  const you=curHuman();
  // Sponsorship cards are one-time use: played ones leave the game entirely
  // (they feed the Sponsorship deck's mid-race reshuffle instead).
  const burnt = you.play.filter(c=>isUpg(c)&&c.def.sponsor);
  if(burnt.length){
    you.play = you.play.filter(c=>!burnt.includes(c));
    if(G.champ) G.champ.sponsorUsed.push(...burnt.map(c=>c.def.id));
    log(`🤝 ${burnt.map(c=>c.def.name).join(", ")} — one-time use, removed from the game.`,"me");
  }
  // Refresh symbols: chosen cards ride back on top of the draw deck
  const keep = you.play.filter(c=>you.refreshIds && you.refreshIds.has(c.id));
  you.play.forEach(c=>{ if(isUpg(c)){ c.chosen=undefined; c.plusResolved=undefined; } });
  you.discard.push(...you.play.filter(c=>!keep.includes(c))); you.play=[];
  keep.forEach(c=>{ c.chosen=undefined; c.plusResolved=undefined; you.deck.push(c); });
  if(keep.length) log(`Refresh: ${keep.map(c=>c.def.name).join(", ")} back on top of your deck.`,"me");
  you.stressShed=0;
  applyGravel(you);                          // gravel spot: 1 Heat out of the Engine (if any)
  drawToHand(you, handSize()-you.hand.length);
  renderGauges();
  checkFinish(you);
  nextInQueue();
}

/* ---------------- Legend (bot) turns — Legends module logic */
async function botTurn(p){
  if(!G.legendRevealed){
    G.legendRevealed=true;
    if(G.legendDeck.length===0) G.legendDeck=shuffle([...LEGEND_CARDS]);
    const c=G.legendDeck.pop();
    G.legendCard={ts:c.ts+G.difficulty, d:c.d};
    log(`The clock says: top speed ${G.legendCard.ts}, diamond ${G.legendCard.d}.`);
  }
  // Legend bots all share one pace card, so they'd otherwise move identically.
  // The ace (Captain Sprocket) gets a small top-speed + diamond bump every round so he
  // consistently runs a touch quicker than the rest of the field — keeping him
  // among the two fastest bots. The "never two corners in one move" clamp below
  // still applies, so the bonus never breaks the cornering rule.
  let {ts,d}=G.legendCard;
  if(p.ace){ ts+=2; d+=1; }
  const nc=nextCornerTotal(p.total);
  let move, why;
  if(nc===Infinity){ move=ts; why="flat out to the flag"; }
  else if(nc - p.total <= TRACK.legendsLine){
    // clearing the corner
    move = limitAt(nc)+d; why=`clears the corner (${limitAt(nc)}+${d})`;
    const nc2=nextCornerTotal(nc);
    if(p.total+move >= nc2) move = nc2 - 1 - p.total; // never 2 corners in one move
  }else if(p.total+ts < nc){ move=ts; why=`runs top speed ${ts}`; }
  else { move = (nc-1-d) - p.total; why=`brakes to ${d} before the corner`; }
  const startTotal=p.total;
  if(move>0){
    const m=moveCar(p,move,{trackCrossings:false});
    log(`${p.name} ${why} → ${m} space${m===1?"":"s"}${m<move?" (blocked)":""}.`);
    botWeatherCheck(p, startTotal, m);
  }else log(`${p.name} holds position.`);
  checkFinish(p);
  await carSettle(p);              // let the car finish driving before the next turn
  await wait(220);
}

/* ============================================================
   SIMULATED DRIVERS — rivals that play a full human-style round
   (own deck, hand, engine & gears) instead of the Legends deck.
   Skill comes from SIM_PROFILES: gear choice, card choice, Boost,
   Cooldown, slipstream and how much corner risk they'll accept.
   ============================================================ */
async function simBotTurn(p){
  const prof = profileForBot(p);
  // reset per-round scratch
  resetRoundScratch(p); p.play=[];

  simShift(p, prof);                                  // 1. shift gears

  // 2. play cards
  const playableN = p.hand.filter(c=>!isHeat(c)).length;
  if(playableN < p.gear){
    // cluttered: dump what we can, cover with Heat, don't move, drop to 1st
    p.cluttered=true;
    const down = p.hand.filter(c=>!isHeat(c));
    let need = p.gear - down.length;
    for(const c of p.hand){ if(need>0 && isHeat(c)){ down.push(c); need--; } }
    p.play = down; p.hand = p.hand.filter(c=>!down.includes(c));
    p.gear = 1;
    log(`${p.name} has a hand full of Strain. Stays put, drops to gear 1.`);
    p.discard.push(...p.play); p.play=[];
    applyGravel(p);                          // still the end of the turn — gravel applies
    drawToHand(p, 7-p.hand.length);
    checkFinish(p); renderCars(); renderGauges();
    await wait(botDelay()); return;
  }
  const chosen = simChooseCards(p, prof);
  p.play = chosen;
  p.hand = p.hand.filter(c=>!chosen.includes(c));

  // 3. reveal & move (resolve stress ＋ and upgrade mandatory effects first)
  const upNotes=[];
  for(const c of p.play.slice()){
    if(isStress(c)){
      const r = flipForSpeed(p); c.resolved=r.v; p.plusUsed=(p.plusUsed||0)+1;
      if(r.card) p.play.push(Object.assign(r.card,{fromStress:true}));
    }else if(isUpg(c)){
      resolveUpgradeMandatory(p, c, upNotes);
    }
  }
  // choice cards: run as fast as the next corner allows
  for(const c of p.play){
    if(isUpg(c) && c.def.choice && c.chosen===undefined){
      const others = playSpeed(p.play.filter(x=>x!==c));
      let best=Math.min(...c.def.choice);
      for(const v of [...c.def.choice].sort((a,b)=>a-b)){
        const spd=others+v;
        const bill=cornerHeatCost(spd, crossingsForMove(p.total,spd), p.limitAdj||0);
        if(bill<=Math.max(0,p.engine-prof.heatFloor) || (bill<=p.engine && prof.riskTolerance>=1)) best=v;
      }
      c.chosen=best;
    }
  }
  const cardSpeed = playSpeed(p.play);
  p.speed = cardSpeed;
  const moved = moveCar(p, cardSpeed);
  log(`${p.name} · gear ${p.gear} · speed ${cardSpeed}${moved<cardSpeed?` (blocked at ${moved})`:""}.`);
  if(G.adrenalineIds.includes(p.id)) p.adrenaline=true;
  renderGauges();
  await carSettle(p);              // watch the move land before Boost/slipstream resolve
  await wait(120);

  simReact(p, prof);        // 5. Cooldown (top up the Engine) → Boost → adrenaline
  simDraft(p);              // 5b. Front Wing Draft: free spaces up to the car ahead
  simSlip(p, prof);         // 6. slipstream if it helps and is safe
  runCornerCheck(p);        // 7. corner check (may spin out)
  resolveTurnSponsors(p);   // Press Corner / Event sponsorships pay out now
  p.crossings=[];
  if(!(G.weather && G.weather.aborted)) simDiscard(p, prof);   // 8. light hand cycling

  // 9. replenish — bots refresh any card worth 3+ back onto the deck
  const burnt = p.play.filter(c=>isUpg(c)&&c.def.sponsor);
  if(burnt.length){
    p.play = p.play.filter(c=>!burnt.includes(c));
    if(G.champ) G.champ.sponsorUsed.push(...burnt.map(c=>c.def.id));
    log(`${p.name} cashes in ${burnt.map(c=>c.def.name).join(", ")} — removed from the game.`);
  }
  const keep = p.play.filter(c=>isUpg(c) && c.def.refresh && upgExpected(c.def)>=3);
  p.play.forEach(c=>{ if(isUpg(c)){ c.chosen=undefined; c.plusResolved=undefined; } });
  p.discard.push(...p.play.filter(c=>!keep.includes(c))); p.play=[];
  p.deck.push(...keep);
  applyGravel(p);                            // gravel spot: 1 Heat out of the Engine (if any)
  drawToHand(p, handSize()-p.hand.length);
  checkFinish(p);
  renderCars(); renderGauges();
  await wait(botDelay());
}

/* 1 · gear: match gear to the distance to the next corner, tempered by profile */
function simShift(p, prof){
  const nc = nextCornerTotal(p.total);
  const dc = nc===Infinity ? 99 : nc - p.total;
  const lim = nc===Infinity ? 99 : limitAt(nc);
  let want;
  if(dc>12) want=4;
  else if(dc>8) want=3;
  else if(dc>4) want=(lim>=5?3:2);
  else if(dc>2) want=2;
  else want=1;
  if(prof.upshiftBias>=0.7 && want<4 && dc>3) want++;          // brave drivers carry a taller gear
  if(prof.cornerMargin>=1 && want>1 && dc<=6) want--;          // cautious drivers gear down early
  /* skill: protect the Heat cycle. Gears 1 and 2 are the ONLY source of Cooldown,
     so a driver whose Engine is running dry gears down to refill rather than
     coasting into a corner it cannot pay for. */
  if(prof.skill){
    const heatInHand = p.hand.filter(c=>isHeat(c)).length;
    const rescue = (prof.rescue === undefined) ? 1 : prof.rescue;
    if(rescue >= 2){
      if(p.engine<=2 && heatInHand>0 && dc<=10) want = Math.min(want,1);
      else if(p.engine<=2 && dc<=6)             want = Math.min(want,2);
    } else if(rescue >= 1){
      if(p.engine<=1 && heatInHand>0 && dc<=6)  want = Math.min(want,1);
      else if(p.engine<=1 && dc<=4)             want = Math.min(want,2);
    }
    if(p.engine===0 && dc<=3) want = 1;      // nothing to pay with: crawl the corner
  }
  want = Math.max(1, Math.min(4, want));
  // reachable this shift: ±1 free, ±2 costs 1 Heat
  let g = want, diff = want - p.gear;
  if(Math.abs(diff)>2) g = p.gear + Math.sign(diff)*2;
  // rookies avoid paying Heat for a 2-gear jump unless braking hard into a corner
  if(Math.abs(g-p.gear)===2 && prof.aggression<0.4 && dc>2) g = p.gear + Math.sign(g-p.gear);
  let cost = shiftHeatCost(p.gear, g, weatherShiftPenaltyHere(p));
  if(cost>p.engine){ g = p.gear + Math.sign(g-p.gear); cost = shiftHeatCost(p.gear,g,weatherShiftPenaltyHere(p)); }
  // don't gear into a certain clutter if a lower gear is playable
  const playable = p.hand.filter(c=>!isHeat(c)).length;
  if(g>playable && playable>=1){ g=Math.min(g,playable); cost=shiftHeatCost(p.gear,g,weatherShiftPenaltyHere(p)); }
  if(cost>0 && cost<=p.engine){ payHeat(p,cost); }
  p.gear = Math.max(1, Math.min(4, g));
}

/* 2 · cards: pick exactly `gear` non-Heat cards that best fit the situation */
function simChooseCards(p, prof){
  const playable = p.hand.filter(c=>!isHeat(c));
  const g = p.gear;
  const nc = nextCornerTotal(p.total);
  const lim = nc===Infinity ? 99 : limitAt(nc);
  const val = c => c.t==="speed" ? c.v : c.t==="up5" ? 5 : isStress(c) ? 2.5
    : isUpg(c) ? Math.max(0.5, upgExpected(c.def) - (c.def.heat && p.engine<=(c.def.heat+prof.heatFloor) ? 3 : 0) + (c.def.limit||0)*0.8)
    : 0; // stress ≈ expected flip; upgrades ≈ expected speed, discounted when the heat cost bites
  const combos = kcombos(playable, g);
  let best=null, bestScore=-1e9;
  for(const combo of combos){
    const sum = combo.reduce((s,c)=>s+val(c),0);
    const stressN = combo.filter(isStress).length;
    let score;
    const crosses = nc!==Infinity && (p.total + Math.round(sum) >= nc);
    if(crosses){
      const excess = Math.max(0, Math.round(sum) - lim);
      const heatCost = excess>0 ? excess + (cornerHasOverheat(nc)?1:0) : 0;
      const reserve = p.engine - prof.heatFloor;
      const leftover = p.engine - heatCost;             // engine after paying this corner
      if(heatCost > p.engine)              score = -100 - heatCost - stressN*8;               // would spin: avoid — and if unavoidable, prefer the smallest deterministic overshoot (a Stress flip could land a 4)
      else if(heatCost > Math.max(0,reserve)) score = sum - heatCost*3 - (prof.riskTolerance<1?18:4);
      else                                 score = sum - heatCost*(2-prof.aggression);
      score -= Math.max(0, prof.heatFloor - leftover)*3;// keep Heat banked for the corner after this one
      score -= stressN*(2*(1-prof.aggression)+1);      // random stress into a braking zone is scary
      /* skill: a Stress card is a 1-4 gamble, not its 2.5 average. When the
         Engine is thin the WORST case is what decides whether the car spins. */
      if(prof.skill){
        const wsum  = combo.reduce((s,c)=>s + (isStress(c) ? 4 : val(c)), 0);
        const wExc  = Math.max(0, Math.round(wsum) - lim);
        const wCost = wExc>0 ? wExc + (cornerHasOverheat(nc)?1:0) : 0;
        if(wCost > p.engine) score -= 14*prof.skill*(1+stressN);
        score -= stressN*(1 + 2*prof.skill*Math.max(0, 1 - p.engine/3));
      }
    } else {
      score = sum + stressN*0.6;                        // straight: run hard, happily shed stress
    }
    score += sum*prof.aggression*0.3;                   // overall push
    if(score>bestScore){ bestScore=score; best=combo; }
  }
  return best || playable.slice(0,g);
}

/* 5 · react: Cooldown to refill the Engine before the corner, then maybe Boost / adrenaline */
function simReact(p, prof){
  const sec = curSector(p), wSec = isWeatherSector(sec);
  const wDef = G.weather ? G.weather.def.sector : {};
  const noCool   = wSec && !!wDef.noCool;
  const coolBonus= (wSec && wDef.cool) ? wDef.cool : 0;
  const heatCtrl = sectorTokOf(sec)==="heatctrl";
  const upgCool = p.play.filter(isUpg).reduce((s,c)=>s+(c.def.cool||0),0);
  let cool = (classOf(p).cool[p.gear]||0) + coolBonus + upgCool + (p.adrenaline?1:0);
  if(noCool) cool=0;
  // Reduce Stress symbols: bots always shed what they can — unless they're in
  // a tunnel, where discarding from hand is barred (Cooldown below stays legal)
  let shed = inTunnelNow(p) ? 0 : p.play.filter(isUpg).reduce((s,c)=>s+(c.def.stress||0),0);
  while(shed>0){
    const i=p.hand.findIndex(isStress); if(i<0) break;
    p.discard.push(p.hand.splice(i,1)[0]); shed--;
  }
  while(cool>0 && p.engine<heatCapFor(p)){                  // top the Engine up (Heat pays corners in step 7)
    const idx = p.hand.findIndex(isHeat); if(idx<0) break;
    p.hand.splice(idx,1); p.engine++; cool--; auditHeat(p,"other toy eases");
  }
  // Super Cool symbols (Air Intake): Heat comes back from the DISCARD — always worth it
  let sc = p.play.filter(isUpg).reduce((s,c)=>s+(c.def.supercool||0),0), scMoved=0;
  while(sc>0 && p.engine<heatCapFor(p)){
    const i=p.discard.findIndex(isHeat); if(i<0) break;
    p.discard.splice(i,1); p.engine++; sc--; scMoved++; auditHeat(p,"bot reclaim");
  }
  if(scMoved) log(`${p.name} unwinds ${scMoved} Strain.`);
  // Boost — only when it can't spin the car out. A Boost adds a random 1–4 to
  // the round speed, which also raises the Check-Corner bill for EVERY corner
  // line crossed this turn — including ones already crossed back in step 3. The
  // old check only looked at the corner ahead, so a bot could Boost after
  // already clipping a corner, owe more Heat than its Engine held, and spin out
  // (then respawn before the same corner and do it again — stuck forever).
  // Now we test all four possible flips against the Heat left after paying for
  // the Boost, exactly like the human's Boost gate, and refuse if any flip spins.
  if(!p.boostUsed && Math.random()<prof.boostChance){
    const engineAfter = p.engine - (heatCtrl?0:1);        // Heat left to cover corners after the Boost's own cost
    let worstSpin = false;
    for(let v=1; v<=4; v++){
      const nc   = crossingsForMove(p.total, v);           // corners this Boost's extra move would cross
      const bill = cornerHeatCost(p.speed+v, [...p.crossings, ...nc], p.limitAdj||0);
      if(bill > engineAfter){ worstSpin = true; break; }   // some flip can't be paid → skip the Boost
    }
    const canPay = heatCtrl || p.engine>prof.heatFloor+1;   // still keep the profile's Heat reserve
    if(canPay && engineAfter>=0 && !worstSpin){
      if(!heatCtrl) payHeat(p,1);
      p.boostUsed=true;
      const r=flipForSpeed(p); if(r.card) p.discard.push(r.card);
      p.speed+=r.v; const m=moveCar(p,r.v);
      log(`${p.name} overwinds: +${r.v}${m<r.v?" (blocked)":""}.`);
    }
  }
  // adrenaline extra space — skip if the extra speed would owe more corner Heat
  // than the Engine holds (counting corners already crossed this turn, not just
  // the one ahead), so the free space can't quietly spin the bot out either.
  if(p.adrenaline && !p.adrSpeedUsed){
    const nc   = crossingsForMove(p.total, 1);
    const bill = cornerHeatCost(p.speed+1, [...p.crossings, ...nc], p.limitAdj||0);
    if(bill <= p.engine){ p.adrSpeedUsed=true; p.speed+=1; moveCar(p,1); }
  }
  renderGauges();
}

/* 5b · Draft (Front Wing): take the longest legal draft that doesn't
   push the at the corner past the Engine. No speed is added, so the check
   runs at the bot's existing round speed. */
function simDraft(p){
  const pool = p.play.filter(isUpg).reduce((s,c)=>s+(c.def.draft||0),0) - (p.draftUsed||0);
  if(pool<=0) return;
  const opts = draftTargets(p, pool);
  for(const d of opts.slice().sort((a,b)=>b-a)){       // longest draft first
    const nc  = crossingsForMove(p.total, d);
    const bill= cornerHeatCost(p.speed, [...p.crossings, ...nc], p.limitAdj||0);
    if(bill<=p.engine){
      doDraft(p,d);
      log(`${p.name} drafts +${d} space${d>1?"s":""} up to the car ahead.`);
      break;
    }
  }
}

/* 6 · slipstream when eligible and it won't cause an unaffordable corner.
   ≫≫ Extra Slipstream (Sliding Skirts): each symbol on a played card lets the
   bot chain one more full slipstream if the previous one ended in a new
   slipstream position — bonuses re-evaluated at the new spot each time. */
function simSlip(p, prof){
  let xleft = p.play.filter(isUpg).reduce((s,c)=>s+(c.def.xslip||0),0);
  let chain = false;
  while(true){
    const here=phys(p.total), ahead=phys(p.total+1);
    const eligible = carsAt(here,p).length>0 || carsAt(ahead,p).length>0;
    if(!eligible) return;
    if(chain && xleft<1) return;
    const sec=curSector(p), wSec=isWeatherSector(sec), wDef=G.weather?G.weather.def.sector:{};
    let bonus=0, blocked=false;
    bonus += p.play.filter(isUpg).reduce((s,c)=>s+(c.def.slip||0),0);
    if(sectorTokOf(sec)==="slip") bonus+=1;
    if(wSec){
      if(wDef.slip) bonus+=wDef.slip;
      if(wDef.noSlip) blocked=true;
      if(wDef.wind){ const cls=windClassAt(sec); if(cls==="head") bonus+=2; else if(cls==="tail") blocked=true; }
    }
    if(blocked) return;
    const dist=classOf(p).slipBase+bonus;
    const wouldFinish=(p.total<raceDist())&&(p.total+dist>=raceDist());
    if(wouldFinish||finishedLine(p)) return;              // can't slip across / after the flag
    const newCross=crossingsForMove(p.total,dist);
    const addCost=cornerHeatCost(p.speed,[...p.crossings,...newCross],p.limitAdj||0) - cornerHeatCost(p.speed,p.crossings,p.limitAdj||0);
    if(addCost>p.engine) return;   // cannot pay the at the corner — never take a certain spin
    if(chain) xleft--;
    const nb=p.crossings.length;
    const m=moveCar(p,dist);
    if(G.champ) for(const ct of p.crossings.slice(nb))
      if(isPressLine(ct)) (p.pressPending||(p.pressPending=new Set())).add(phys(ct));
    if(m>0) log(`${p.name} tags along ${m} space${m>1?"s":""}${chain?" (Extra Tag-along)":""}.`);
    if(m<=0 || xleft<1) return;                           // blocked / no symbols → stop chaining
    chain=true;
  }
}

/* 8 · discard: light cycling — bin a dead 0-upgrade, and (if aggressive) a spare 1 */
function simDiscard(p, prof){
  if(inTunnelNow(p)) return;   // tunnel: no discarding from hand
  const opts=p.hand.filter(discardable);
  if(!opts.length) return;
  const toGo=[];
  // a "dead zero" is a 0-value card with no symbols worth holding (Coast; the
  // classic up0). Quick Fix / Lean In / Grease Monkey keep their utility symbols.
  const deadZero = c => c.t==="up0" ||
    (isUpg(c) && !c.def.v && !c.def.choice && !c.def.plus &&
     !c.def.salvage && !c.def.limit && !c.def.cool && !c.def.slip && !c.def.stress &&
     !c.def.refresh && !c.def.direct && !c.def.draft && !c.def.supercool && !c.def.accel && !c.def.xslip);
  for(const c of opts) if(deadZero(c)) toGo.push(c);
  if(prof.aggression>0.6){
    // Never bin low cards while the Engine can't buy the car out of a tight
    // corner ahead — a 1 in hand can be the only clean way through a limit-1/2
    // apex, and shedding it is exactly how Pro/Legend rivals used to strand
    // themselves spinning on the same Corner Line forever.
    const nc = nextCornerTotal(p.total);
    const tightAhead = nc!==Infinity && (limitAt(nc)+(p.limitAdj||0)) <= 2 && p.engine < 2;
    if(!tightAhead){
      const ones=opts.filter(c=>c.t==="speed"&&c.v===1&&!toGo.includes(c));
      if(ones.length>1) toGo.push(ones[0]);
    }
  }
  if(!toGo.length) return;
  p.hand=p.hand.filter(c=>!toGo.includes(c));
  p.discard.push(...toGo);
}

/* player finished earlier: keep simulating bot rounds till race complete */
async function runBotsOnly(){
  waitingPanel(G.hotseat?"Everyone here is home. The rest race on.":"You are home. The rest race on.");
  const racers=G.players.filter(p=>!p.finished);
  if(racers.length===0){ raceOver(); return; }
  racers.sort((a,b)=>b.total-a.total||a.spot-b.spot);
  G.legendRevealed=false;
  for(const p of racers){ pointTurn(p); await (p.sim ? simBotTurn(p) : botTurn(p)); }
  endRound();
}

/* ---------------- round end / finish */
/* Finishing order (per the rules):
     1. an earlier round always beats a later one;
     2. cars that take the flag in the SAME round are ranked by how far past the
        finish line they travelled that round — furthest ahead finishes first,
        NOT whoever happened to move first in turn order;
     3. side by side on the same space, the spot closest to the racing line wins.
   (A car may not slipstream across, or after, the finish line — so slipstream
   can never buy a place here. That is already enforced in slipOffer/botSlip.)
   The list is re-sorted on every finish so standings, the podium bays and the
   championship points all read from the same, correct order. */
function sortFinishOrder(){
  G.finishOrder.sort((a,b)=>
      ((a.dq?1:0) - (b.dq?1:0))         // black-flagged cars always classify last
   || (a.finishRound - b.finishRound)   // earlier round first
   || (b.total - a.total)               // then furthest past the flag
   || (a.spot - b.spot));               // then closest to the racing line
}
function checkFinish(p){
  if(!p.finished && finishedLine(p)){
    p.finished=true; p.finishRound=G.round;
    G.finishOrder.push(p);
    sortFinishOrder();
    const past = p.total - raceDist();                     // spaces beyond the line
    const shared = G.finishOrder.some(q=>q!==p && q.finishRound===p.finishRound);
    const tag = shared ? ` — ${past} past the line, P${G.finishOrder.indexOf(p)+1}` : "";
    log(`${p.isBot||G.hotseat?p.name:"YOU"} cross${p.isBot||G.hotseat?"es":""} the line!${tag}`, p.isBot?"":"me");
    if(!p.isBot) toast(G.hotseat?`🏁 ${p.name} is home!`:"🏁 Home!");
    renderCars();
    renderStandings();
  }
}
function endRound(){
  pushReplaySnap();                 // record where every car ended this round
  renderStandings();
  const stillRacing=G.players.filter(p=>!p.finished);
  if(stillRacing.length===0){ raceOver(); return; }
  if(humans().every(h=>h.finished)){
    // every local driver is home — let the remaining rivals race to the flag
    setTimeout(()=>{ G.round++; updateRoundLabel(); runBotsOnly(); }, 500);
    return;
  }
  startRound();
}
function raceOver(){
  pushReplaySnap();
  if(window.HeatAudio) window.HeatAudio.win();   // stop race loop, play win sting once
  sortFinishOrder();   // (defensive) same-round finishers ranked by distance past the flag
  const order=[...G.finishOrder,
               ...G.players.filter(p=>!p.finished).sort((a,b)=>b.total-a.total||a.spot-b.spot)];
  if(G.mode==="champ" && G.champ){ champRaceOver(order); return; }
  const rows=order.map((p,i)=>`
    <div class="standrow"><div class="p">P${i+1}</div>
      <div class="dot" style="background:${p.color}"></div>
      <div>${p.isBot||G.hotseat?p.name:"You"}</div>
      <div style="margin-left:auto;color:var(--cream-dim);font-size:12px">${p.finishRound?("R"+p.finishRound):"DNF"}</div>
    </div>`).join("");
  const winner=order[0];
  const youP = order.indexOf(curHuman())+1;
  const h2 = G.hotseat
    ? (winner.isBot ? "Race over" : `🏆 ${winner.name} wins!`)
    : (youP===1 ? "🏆 Victory!" : "Race over");
  const tag = G.hotseat
    ? `${TRACK.name} · ${G.laps} lap${G.laps>1?"s":""} · pass &amp; play`
    : `${TRACK.name} · ${G.laps} lap${G.laps>1?"s":""} · you finished P${youP}`;
  const el=$("#setup"); el.style.display="flex";
  el.innerHTML=`<div class="sheet">
    <h2>${h2}</h2>
    <div class="tag">${tag}</div>
    ${rows}
    <div class="btnrow" style="margin-top:18px">
      ${replayBtnHTML()}
      <button class="act" id="goAgain">↻ Race again — same setup</button>
      <button class="act secondary" id="goNew">New game — change setup</button>
    </div>
  </div>`;
  wireReplayBtn();
  $("#goAgain").onclick=restartRace;
  $("#goNew").onclick=newGame;
}

/* ---------------- heat helper */
function payHeat(p,n){
  const pay=Math.min(n,p.engine);
  p.engine-=pay;
  for(let i=0;i<pay;i++) p.discard.push(makeCard("heat"));
  auditHeat(p,"pay strain");
  renderGauges();
  return pay;
}

/* ---------------- rendering: cards, gauges, standings */
/* ---------------- card artwork
   The pictures are assets/cards/*.webp (bakery/cards.py), laid on by css/toys.css
   through the class cardLabel() gives: "pic p4", "pic pstrain". Spare parts are
   drawn in css. If a picture will not load, the colour and the number still show.
   The probing below is the original's, for scanned cards; nothing asks for it now. */
const CARD_ART_DIR = "assets/cards/";
const _artCache = new Map();                      // url -> "ok" | "bad" | Promise
const artSlug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_+|_+$/g,"");
const cardArtCandidates=()=>[], eventArtCandidates=()=>[], weatherArtCandidates=()=>[];   // cards are drawn (css/toys.css)
function loadArt(url){
  const hit=_artCache.get(url);
  if(hit==="ok")  return Promise.resolve(true);
  if(hit==="bad") return Promise.resolve(false);
  if(hit) return hit;                              // in-flight probe
  const p=new Promise(res=>{
    const im=new Image();
    im.onload =()=>{ _artCache.set(url,"ok");  res(true);  };
    im.onerror=()=>{ _artCache.set(url,"bad"); res(false); };
    im.src=url;
  });
  _artCache.set(url,p);
  return p;
}
async function firstArt(cands){
  for(const u of cands) if(await loadArt(u)) return u;
  return null;
}
function attachCardArt(el, c){
  const cands=cardArtCandidates(c); if(!cands.length) return;
  const apply=url=>{
    const im=document.createElement("img");
    im.className="cart"; im.alt=""; im.draggable=false; im.src=url;
    el.prepend(im); el.classList.add("hasart");
  };
  const known=cands.find(u=>_artCache.get(u)==="ok");
  if(known){ apply(known); return; }                // no flicker on cached hits
  firstArt(cands).then(url=>{ if(url) apply(url); });
}

function renderCard(c){
  const d=cardLabel(c);
  const el=document.createElement("div");
  el.className="card "+d.cls;
  if(c.t==="upg"){
    el.innerHTML=`<div class="cv" style="font-size:${String(d.cv).length>3?18:24}px">${String(d.cv).replace(/＋/g,"+")}</div>
      <div class="ct">${d.ct}</div>
      <div class="chips">${upgChips(c.def)}</div>`;
    attachCardArt(el, c);
    attachCardHelp(el, c);
    return el;
  }
  // Cards stay clean: no "→ drew N" on stress cards, no "from stress" on the drawn speed card.
  el.innerHTML=`<div class="cv">${d.cv}</div><div class="ct">${d.ct}</div>`;
  attachCardArt(el, c);
  attachCardHelp(el, c);
  return el;
}

/* ---------------- draw pile (play-area widget + deck-info sheet)
   Shows the face-down draw deck with a live count. Because a Stress ＋ (and a
   Boost) flips off the top of this deck until an original 1–4 Speed card shows
   up, seeing what's left — and the resulting odds — is exactly the info the
   physical player has by knowing their own deck. */
const DRAW_ART = null;      // the face-down pile is drawn in css
function deckStats(p){
  const D=p.deck||[], Dis=p.discard||[];
  const sp=[0,0,0,0,0];                       // speed 1–4 counts in the draw deck
  D.forEach(c=>{ if(isSpeed14(c)) sp[c.v]++; });
  const speedTotal=sp[1]+sp[2]+sp[3]+sp[4];
  const heat   = D.filter(isHeat).length;
  const stress = D.filter(isStress).length;
  const upg    = D.filter(c=>isUpg(c)&&!(c.def&&c.def.sponsor)).length;
  const spon   = D.filter(c=>isUpg(c)&&c.def&&c.def.sponsor).length;
  const up0    = D.filter(c=>c.t==="up0").length;
  const up5    = D.filter(c=>c.t==="up5").length;
  // Stress/Boost flip: the first 1–4 Speed card reached is a uniformly random
  // one among the deck's Speed cards. If the deck holds none, the discard would
  // reshuffle in — so fall back to the discard's Speed cards for the odds.
  let pool=sp.slice(), poolTotal=speedTotal;
  if(poolTotal===0){ Dis.forEach(c=>{ if(isSpeed14(c)) pool[c.v]++; }); poolTotal=pool[1]+pool[2]+pool[3]+pool[4]; }
  const ev = poolTotal ? (pool[1]+pool[2]*2+pool[3]*3+pool[4]*4)/poolTotal : 0;
  return {total:D.length, discard:Dis.length, sp, speedTotal, heat, stress, upg, spon, up0, up5,
          flip:{pool, poolTotal, ev, fromDiscard:speedTotal===0&&poolTotal>0}};
}
/* a face-down pile element for the play area; tap → showDeckSheet */
function drawPileEl(p){
  p = p || curHuman();
  const el=document.createElement("div");
  el.className="drawpile";
  el.title="Draw deck — tap to see what's left";
  el.innerHTML=`<div class="dp-face">Draw<br>Deck</div><div class="dp-cnt">${p.deck.length}</div>`;
  (DRAW_ART?loadArt(DRAW_ART):Promise.resolve(false)).then(ok=>{
    if(!ok) return;                            // keep the vector face if the scan is missing
    const im=document.createElement("img");
    im.className="dp-art"; im.alt=""; im.draggable=false; im.src=DRAW_ART;
    el.prepend(im);
  });
  el.onclick=()=>showDeckSheet(p);
  return el;
}
/* a pile + one-line odds hint, dropped into the play area above the hand */
function drawPileSlotHTML(){ return `<div id="drawpileslot" class="pileslot"></div>`; }
function mountDrawPile(p){
  const slot=$("#drawpileslot"); if(!slot) return;
  p = p || curHuman();
  if(!p || !p.deck) return;
  const s=deckStats(p);
  slot.innerHTML="";
  slot.appendChild(drawPileEl(p));
  const hint=document.createElement("div");
  hint.className="pilehint";
  hint.innerHTML = s.flip.poolTotal
    ? `<b>${p.deck.length}</b> in the draw deck${s.discard?` · ${s.discard} in discard`:""}.<br>`+
      `A <b>Wobble ＋</b>or overwind would give about <span class="ev">${s.flip.ev.toFixed(1)}</span>`+
      `${s.flip.fromDiscard?" (from a reshuffle)":""}. Tap the pile for the full odds.`
    : `<b>${p.deck.length}</b> in the draw deck. No Speed cards left to flip — a Wobble ＋ or overwind would give <b>0</b>. Tap for details.`;
  slot.appendChild(hint);
}
function showDeckSheet(p){
  p = p || curHuman();
  if(!p || !p.deck) return;                    // no driver yet (e.g. tapped before a race) — nothing to show
  const s=deckStats(p);
  const el=$("#setup"); el.style.display="flex"; el.onclick=null;
  const row=(label,val)=>`<div class="dkrow"><span>${label}</span><b>${val}</b></div>`;
  const odds = s.flip.poolTotal
    ? [1,2,3,4].map(v=>{
        const c=s.flip.pool[v], pct=Math.round(100*c/s.flip.poolTotal);
        return `<div class="oddrow"><span>Speed ${v}</span><div class="oddbar"><i style="width:${pct}%"></i></div><b>${pct}%</b></div>`;
      }).join("")
    : `<div class="phase-hint" style="margin:0">No Speed cards remain to be flipped — a Wobble ＋ or Overwind would resolve to 0.</div>`;
  el.innerHTML=`<div class="sheet">
    <h2>Draw deck</h2>
    <div class="tag">${s.total} card${s.total===1?"":"s"} face-down${s.discard?` · ${s.discard} in discard`:""}</div>
    <div class="dklist">
      ${s.speedTotal?row("Speed 1–4", s.speedTotal):""}
      ${[1,2,3,4].map(v=>s.sp[v]?row(`&nbsp;&nbsp;&middot; Speed ${v}`, s.sp[v]):"").join("")}
      ${s.up5?row("Speed 5 (Part)", s.up5):""}
      ${s.up0?row("Speed 0 (Part)", s.up0):""}
      ${s.upg?row("Parts", s.upg):""}
      ${s.spon?row("🤝 Gift card", s.spon):""}
      ${s.stress?row("Wobble ＋", s.stress):""}
      ${s.heat?row("Strain 🔥 (stuck in deck)", s.heat):""}
      ${s.total===0?`<div class="phase-hint" style="margin:0">The draw deck is empty — it reshuffles from your discard when you next need a card.</div>`:""}
    </div>
    <div class="olbl" style="margin:16px 0 4px">If you play a Wobble ＋ or Overwind</div>
    <div class="phase-hint" style="margin:0 0 10px">It flips off the top until a Speed 1–4 appears. Given what's left${s.flip.fromDiscard?" (deck empty of Speed, so from a reshuffle of your discard)":""}, the value lands:</div>
    <div class="odds">${odds}</div>
    ${s.flip.poolTotal?`<div class="dkev">Average flip &asymp; <b>${s.flip.ev.toFixed(1)}</b></div>`:""}
    <div class="btnrow" style="margin-top:18px"><button class="act" id="dkclose">Close</button></div>
  </div>`;
  const close=()=>{ el.style.display="none"; el.innerHTML=""; el.onclick=null; };
  $("#dkclose").onclick=close;
  el.onclick=e=>{ if(e.target===el) close(); };
}

/* ---------------- in-context card help (hold on touch, hover on desktop)
   Every rendered card explains itself — especially the Garage Upgrade
   cards whose symbols aren't obvious. Long-press peeks at the help without
   selecting the card; hovering with a mouse shows it after a short delay. */
function cardHelp(c){
  switch(c.t){
    case "speed": return {title:`Speed ${c.v}`, body:
      `Adds <b>${c.v}</b> to your speed when revealed. You carry three copies of each value 1–4.`};
    case "up0": return {title:"Starting Part · 0", body:
      `A speed <b>0</b> card. It counts as one of your cards but adds no speed. Perfect for creeping round a tight corner.`};
    case "up5": return {title:"Starting Part · 5", body:
      `A speed <b>5</b> card : faster than any plain card. Save it for the straights.`};
    case "heat": case "upheat": return {title: c.t==="upheat"?"Extra Strain":"Strain", body:
      `Used Strain. You <b>cannot play it or throw it away</b>, so it takes up room in your hand. <b>Ease</b> it back into your spring: do that in gears 1 and 2, with a Second Wind, or with a ❄ on a card.`+
      (c.t==="upheat"?`<br><br>This one came off an <b>Extra Strain</b> part. Ease it into your spring and the spring can take 1 more for the rest of the race.`:"")};
    case "stress": return {title:"Wobble ＋", body:
      `The car has a wobble. Play it like any card: you flip cards from your deck until a Speed card (1 to 4) turns up, and that is its <b>speed</b>. You cannot throw it away. Play it, or lose it with a ＋↓ Steady.`};
    case "upg":
      if(c.def.sponsor) return {title:`${c.def.name} · 🤝 Gift card`, body:
        `<b>One use only.</b> Play it like any part, and then it is <b>gone</b>. Any you have not used come with you to the next race.`+
        `<ul>${upgHelpLines(c.def).map(l=>`<li>${l}</li>`).join("")}</ul>`};
      return {title:`${c.def.name} · Part`, body:
      `<ul>${upgHelpLines(c.def).map(l=>`<li>${l}</li>`).join("")}</ul>`};
  }
  return null;
}
function upgHelpLines(def){
  const L=[];
  if(def.xheat){
    L.push(`<b>Extra Strain</b> — an extra Strain card that starts in your <b>draw deck</b>. Ease it into your spring and the spring can take 1 more for the rest of the race.`);
    return L;
  }
  if(def.choice) L.push(`<b>Speed ${def.choice.join(" | ")}</b> — pick <b>one</b> of these values when you reveal it. Perfect for braking to exactly a corner's limit.`);
  else if(def.v!==undefined) L.push(`<b>Speed ${def.v}</b> — adds ${def.v} to your speed when revealed.`);
  if(def.plus) L.push(`<b>＋${def.plus>1?" ×"+def.plus:""} Overwind symbol</b> — on reveal, flip cards off your draw deck until a Speed card (1–4) shows; add its value to your speed. Random, like a Wobble card${def.plus>1?", done "+def.plus+" times":""}.`);
  if(def.heat) L.push(`<b>🔥${def.heat} Strain cost — mandatory</b> — on reveal, move ${def.heat} Strain from your Spring to the discard. If you can't pay, the card is discarded and replaced by a flipped Speed card.`);
  if(def.scrap) L.push(`<b>🗑${def.scrap} Scrap — mandatory</b> — flip ${def.scrap} card${def.scrap>1?"s":""} from your draw deck straight to the discard. Thins the deck toward a reshuffle (often useful!).`);
  if(def.limit) L.push(`<b>⌀${def.limit>0?"+":""}${def.limit} Adjust speed limit — mandatory</b> — every corner you cross <b>this turn</b> has its speed limit ${def.limit>0?"raised":"lowered"} by ${Math.abs(def.limit)}, just for you.`);
  if(def.cool) L.push(`<b>❄${def.cool} Ease — optional</b> — in React, return up to ${def.cool} Strain card${def.cool>1?"s":""} from your hand to the Spring.`);
  if(def.stress) L.push(`<b>＋↓${def.stress} Steady — optional</b> — discard up to ${def.stress} Wobble card${def.stress>1?"s":""} from your hand.`);
  if(def.slip) L.push(`<b>≫+${def.slip} Longer String — optional</b> — if you tag along this turn, your usual tag-along grows by ${def.slip}.`);
  if(def.xslip) L.push(`<b>≫≫${def.xslip>1?" ×"+def.xslip:""} Extra Tag-along — optional</b> — in step 6, if a tag-along leaves you in a <b>new tag-along position</b>, you may tag along again (the full move, with any Longer String bonuses re-applied at your new position). One extra tag-along per symbol. Never across the Finish Line, and every corner line crossed still triggers Check Corner.`);
  if(def.supercool) L.push(`<b>🧲${def.supercool} Unwind — optional</b> — in React, pull up to ${def.supercool} Strain card${def.supercool>1?"s":""} from your <b>discard pile</b> straight back into the Spring.`);
  if(def.draft) L.push(`<b>⇥${def.draft} Draft — optional</b> — in React, move up to ${def.draft} space${def.draft>1?"s":""} to tuck in right behind a car ahead. The path must be fully free. Adds no speed, but crossed corner lines still get checked — and unlike tag-along it <b>can</b> cross the finish line.`);
  if(def.salvage) L.push(`<b>👁${def.salvage} Salvage — optional</b> — in React, pick up to ${def.salvage} card${def.salvage>1?"s":""} from your discard and shuffle them back into your draw deck.`);
  if(def.refresh) L.push(`<b>⟳ Refresh — optional</b> — instead of discarding it at the end of the turn, place this card back on <b>top of your draw deck</b>, so you draw it again next round.`);
  if(def.direct) L.push(`<b>☞ Direct play — optional</b> — you may play this card from your hand during the <b>React</b> step (on top of your gear's cards), applying its speed and symbols as if revealed normally.`);
  if(def.accel) L.push(`<b>⚡ Accelerate — optional</b> — +1 speed for <b>every ＋ symbol</b> you used this turn (Wobble, Overwind, Parts). All or nothing: if you use it, count every ＋.`);
  if(def.adv) L.push(`<i style="color:var(--cream-dim)">Advanced Part.</i>`);
  return L;
}
let _tipEl=null;
function tipEl(){
  if(!_tipEl){ _tipEl=document.createElement("div"); _tipEl.id="cardtip"; document.body.appendChild(_tipEl); }
  return _tipEl;
}
function showCardTip(el,c){
  const h=cardHelp(c); if(!h) return false;
  const t=tipEl();
  t.innerHTML=`<h4>${h.title}</h4>${h.body}`;
  t.style.display="block"; t.style.left="0px"; t.style.top="0px";
  const r=el.getBoundingClientRect(), tw=t.offsetWidth, th=t.offsetHeight;
  let x=Math.max(8, Math.min(r.left + r.width/2 - tw/2, innerWidth - tw - 8));
  let y=r.top - th - 12;
  if(y<8) y=r.bottom+12;
  if(y+th>innerHeight-8) y=Math.max(8, innerHeight-th-8);
  t.style.left=x+"px"; t.style.top=y+"px";
  return true;
}
function hideCardTip(){ if(_tipEl) _tipEl.style.display="none"; }
function attachCardHelp(el,c){
  if(!cardHelp(c)) return;
  let timer=null, sx=0, sy=0, held=false;
  const cancel=()=>{ clearTimeout(timer); timer=null; };
  el.addEventListener("pointerdown",e=>{
    sx=e.clientX; sy=e.clientY; held=false; cancel();
    timer=setTimeout(()=>{ held=showCardTip(el,c); }, 420);   // long-press to peek
  });
  el.addEventListener("pointermove",e=>{
    if(timer && Math.hypot(e.clientX-sx,e.clientY-sy)>12) cancel();  // scroll/drag ≠ hold
  });
  const end=()=>{
    cancel(); hideCardTip();
    if(held){ el._tipSwallow=true; setTimeout(()=>el._tipSwallow=false, 350); held=false; }
  };
  el.addEventListener("pointerup",end);
  el.addEventListener("pointercancel",end);
  el.addEventListener("pointerleave",end);
  // desktop hover
  el.addEventListener("pointerenter",e=>{
    if(e.pointerType!=="mouse" || e.buttons) return;
    cancel(); timer=setTimeout(()=>showCardTip(el,c), 420);
  });
  // a long-press is a peek, not a pick: swallow the click it would trigger
  el.addEventListener("click",e=>{
    if(el._tipSwallow){ e.stopImmediatePropagation(); e.preventDefault(); el._tipSwallow=false; }
  }, true);
  el.addEventListener("contextmenu",e=>e.preventDefault());  // no browser menu on long-press
}
function engineBarHTML(p){
  let pips="";
  for(let i=0;i<heatCapFor(p);i++) pips+=`<div class="hpip ${i<p.engine?"":"empty"}"></div>`;
  return `<div id="enginebar"><span class="elbl">${classChip(p)} · Spring</span>${pips}<span class="elbl" style="margin-left:6px">${p.engine} of ${heatCapFor(p)} left</span></div>`;
}
function renderGauges(){
  const you=curHuman();
  $("#g-gear").textContent=you.gear;
  $("#g-heat").textContent=you.engine;
  $("#g-speed").textContent=you.speed||"–";
  $("#g-hand").textContent=you.hand.length;
  const gd=$("#g-deck"); if(gd) gd.textContent=you.deck.length;
  const gdt=$("#g-deck-tile"); if(gdt) gdt.onclick=()=>showDeckSheet();
  const order=[...G.players].sort((a,b)=>{
    if(a.finished&&b.finished) return G.finishOrder.indexOf(a)-G.finishOrder.indexOf(b);
    if(a.finished)return -1; if(b.finished)return 1;
    return b.total-a.total||a.spot-b.spot;
  });
  $("#g-pos").textContent="P"+(order.indexOf(you)+1);
  updateRoundLabel();   // lap / round now live in the header, not on the board
  renderStandings(order);
}
function renderStandings(order){
  order = order || [...G.players].sort((a,b)=>{
    if(a.finished&&b.finished) return G.finishOrder.indexOf(a)-G.finishOrder.indexOf(b);
    if(a.finished)return -1; if(b.finished)return 1;
    return b.total-a.total||a.spot-b.spot;});
  $("#standings").innerHTML = order.map((p,i)=>`<div class="pos-chip" style="background:${p.color}" title="${p.name}">${i+1}</div>`).join("");
}

/* ---------------- track drawing */
let PTS=[];          // per-space {x,y,nx,ny} (n = unit normal toward racing line)
/* per-space geometry by index, layout aware. Off-board indices (the starting
   grid behind Space 0, a car cruising past the flag on an open board) get a
   virtual point extrapolated straight off the end of the strip, so nothing has
   to special-case "there is no road there". */
function PT(i){
  if(i >= 0 && i < S) return PTS[i];
  if(!PTS.length) return null;
  if(LAYOUT === "loop") return PTS[((i % S) + S) % S];
  if(LAYOUT === "leadin" && i >= S) return PTS[LAP_START + ((i-S) % LAP_LEN)];
  const b = i < 0 ? PTS[0] : PTS[S-1], k = i < 0 ? i : i-(S-1);
  return {x:b.x + b.tx*SPACING*k, y:b.y + b.ty*SPACING*k,
          tx:b.tx, ty:b.ty, nx:b.nx, ny:b.ny};
}
let carLayer, ptrEl, hlLayer, rcLayer, featLayer=null, SPACING=12;
let panelLayer=null;      // what the room is doing tonight (a token in the corner of the board)
let CORNERPOS=[];         // per-corner badge anchors {bx,by,cx,cy,nx,ny,s} — set with the art board
let cornerLayer=null;     // corner speed-limit badges: drawn ABOVE any board photo, and they
                          // already carry the weather's Adjust Speed Limit / Overheat token,
                          // so there is nothing to place on the board by hand
let toyLayers=null;       // { low, high }: cars under a bridge, and the rest (js/toycars.js)

/* ----- landing highlights (card-selection preview) */
function clearHighlights(){ if(hlLayer) hlLayer.innerHTML=""; }
/* items: [{total, kind:"exact"|"range"}] — kind sets colour/intensity */
function highlightSpaces(items){
  clearHighlights();
  if(!hlLayer) return;
  const NS="http://www.w3.org/2000/svg";
  for(const it of items){
    const p=PT(phys(it.total)); if(!p) continue;
    const half=Math.max(3, p.sp/2 - 2);
    const ln=document.createElementNS(NS,"line");
    ln.setAttribute("x1",p.x-p.tx*half); ln.setAttribute("y1",p.y-p.ty*half);
    ln.setAttribute("x2",p.x+p.tx*half); ln.setAttribute("y2",p.y+p.ty*half);
    ln.setAttribute("stroke", it.kind==="exact" ? "#3fa7ff" : "#ffd23f");
    ln.setAttribute("stroke-width",(44*p.s).toFixed(1));
    ln.setAttribute("class","landhl "+it.kind);
    if(toyLayers && (TRACK.under||[]).includes(phys(it.total))) ln.setAttribute("clip-path", toyLayers.low.getAttribute("clip-path"));
    hlLayer.appendChild(ln);
  }
}
function buildTrack(){
  const svg=$("#tracksvg");
  const NS="http://www.w3.org/2000/svg";
  svg.innerHTML="";
  svg.setAttribute("viewBox",`0 0 ${TRACK.imgW} ${TRACK.imgH}`);
  // per-space geometry from the traced board points (tangents/normals from neighbours)
  const P = TRACK.spacePts;
  PTS=[]; let total=0;
  for(let i=0;i<S;i++){
    const a=tracePt(i-1), b=P[i], c=tracePt(i+1);
    const dx=c[0]-a[0], dy=c[1]-a[1], len=Math.hypot(dx,dy)||1;
    const lane=TRACK.lanes[i], sc=TRACK.pose[i][0];   // the board is seen at an angle: lanes and sizes come from the bake
    PTS.push({x:b[0], y:b[1], tx:dx/len, ty:dy/len, nx:lane[0], ny:lane[1], s:sc, sp:len/2});
    total += Math.hypot(c[0]-b[0], c[1]-b[1]);
  }
  SPACING = total/S;
  drawBoard(svg);
  panelLayer=document.createElementNS(NS,"g");
  svg.appendChild(panelLayer);
  featLayer=document.createElementNS(NS,"g");  // gravel & tunnels — ride above a board photo
  svg.appendChild(featLayer);
  drawFeatures();
  rcLayer=document.createElementNS(NS,"g");   // road-condition / weather-sector overlay
  svg.appendChild(rcLayer);
  hlLayer=document.createElementNS(NS,"g");   // landing previews sit under the cars
  svg.appendChild(hlLayer);
  carLayer=document.createElementNS(NS,"g");
  svg.appendChild(carLayer);
  toyLayers=ToyCars.layer(carLayer, TRACK);
  // the hand of the shop clock, hanging over whoever's turn it is
  ptrEl=document.createElementNS(NS,"path");
  ptrEl.setAttribute("d","M0 9 L-9 -5 L-3 -5 L-3 -15 L3 -15 L3 -5 L9 -5 Z");
  ptrEl.setAttribute("fill","#ffd23f"); ptrEl.setAttribute("stroke","#2a1a12"); ptrEl.setAttribute("stroke-width","2");
  ptrEl.setAttribute("id","turnptr"); ptrEl.style.opacity="0";
  svg.appendChild(ptrEl);
  drawWeatherPanel();   // empty until the room has been rolled
}

/* ---------------- gravel Spots & tunnel roofs (Heavy Rain features)
   Drawn into featLayer, which sits above a loaded board photo — the features
   are part of the playing surface the game enforces, so they must stay
   visible whether the board is the SVG art or a scanned photo. Cars render
   above the roofs so a car "in" a tunnel is always visible. */
function drawFeatures(){
  if(!featLayer) return;
  while(featLayer.firstChild) featLayer.removeChild(featLayer.firstChild);
  if(!trackHasGravel(TRACK) && !trackHasTunnels(TRACK)) return;
  const NS="http://www.w3.org/2000/svg";
  const el=(n,at,txt)=>{ const e=document.createElementNS(NS,n); for(const k in at) e.setAttribute(k,at[k]); if(txt!==undefined) e.textContent=txt; return e; };
  const P=TRACK.spacePts;

  /* -- tunnels first: the roof goes over the tarmac, gravel reads on top -- */
  for(const r of TRACK.tunnels||[]){
    if(r===null || r===undefined) continue;
    const idx=runSpaces(r);                       // wrap-aware, and stops dead on an open board
    if(!idx.length) continue;
    const from=idx[0], to=idx[idx.length-1];
    const mid=(a,b)=>{ const pa=tracePt(a), pb=tracePt(b); return [(pa[0]+pb[0])/2,(pa[1]+pb[1])/2]; };
    // roof runs mouth-to-mouth: from the boundary before the first space to
    // the boundary after the last
    const pathPts=[mid(prevSpace(from),from), ...idx.map(j=>P[j]), mid(to,nextSpace(to)<0?to:nextSpace(to))];
    const d="M "+pathPts.map(p=>p[0]+" "+p[1]).join(" L ");
    featLayer.appendChild(el("path",{d,fill:"none",stroke:"#04070b","stroke-width":54,
      "stroke-linejoin":"round","stroke-linecap":"butt",opacity:.82}));
    featLayer.appendChild(el("path",{d,fill:"none",stroke:"#9ad0f0","stroke-width":54,
      "stroke-linejoin":"round","stroke-linecap":"butt",opacity:.08}));
    featLayer.appendChild(el("path",{d,fill:"none",stroke:"#9ad0f0","stroke-width":2,
      "stroke-dasharray":"11 9",opacity:.5}));
    // portal bars at each mouth
    for(const [a,b] of [[tracePt(prevSpace(from)),P[from]],[P[to],tracePt(nextSpace(to)<0?to+1:nextSpace(to))]]){
      let dx=b[0]-a[0], dy=b[1]-a[1]; const L=Math.hypot(dx,dy)||1; dx/=L; dy/=L;
      const mx=(a[0]+b[0])/2, my=(a[1]+b[1])/2, px=-dy, py=dx, h=28;
      featLayer.appendChild(el("line",{x1:mx-px*h,y1:my-py*h,x2:mx+px*h,y2:my+py*h,
        stroke:"#9ad0f0","stroke-width":3.5,opacity:.9}));
    }
    // label laid along the road at the middle of the run
    const m=idx[Math.floor(idx.length/2)];
    const a2=tracePt(prevSpace(m)), b2=tracePt(nextSpace(m)<0?m+1:nextSpace(m));
    let ang=Math.atan2(b2[1]-a2[1],b2[0]-a2[0])*180/Math.PI;
    if(ang>90||ang<-90) ang+=180;                      // keep it the right way up
    featLayer.appendChild(el("text",{x:P[m][0],y:P[m][1]+4,fill:"#bfe6f7","font-size":"13",
      "font-weight":"800","text-anchor":"middle","letter-spacing":"2.5",
      transform:`rotate(${ang.toFixed(1)} ${P[m][0]} ${P[m][1]})`,
      "paint-order":"stroke",stroke:"#000","stroke-width":"3"},"TUNNEL"));
  }

  /* -- gravel: one textured patch per marked Spot, in the car's exact lane -- */
  const g=gravelLists(TRACK);
  if(g.inner.length||g.outer.length){
    // stone-speckle pattern, defined once inside this layer
    const defs=el("defs",{});
    const pat=el("pattern",{id:"gvlpat",width:9,height:9,patternUnits:"userSpaceOnUse"});
    pat.appendChild(el("rect",{width:9,height:9,fill:"#d9b06a"}));
    pat.appendChild(el("circle",{cx:2,cy:2.4,r:1.2,fill:"#8a6f3c"}));
    pat.appendChild(el("circle",{cx:6.6,cy:5,r:1.4,fill:"#a98d55"}));
    pat.appendChild(el("circle",{cx:4,cy:7.6,r:1,fill:"#7a6132"}));
    pat.appendChild(el("circle",{cx:8,cy:1.2,r:.8,fill:"#7a6132"}));
    defs.appendChild(pat);
    featLayer.appendChild(defs);
    // spot offsets match spotXY(): spot 0 (inner / race line) = -9, spot 1 = +9
    for(const [list,off] of [[g.inner,-9],[g.outer,9]]){
      for(const i of list){
        if(i<0||i>=S) continue;
        const p=PTS[i], x=p.x+p.nx*off, y=p.y+p.ny*off;
        // toast crumbs: a scatter that is the same every time the board is drawn
        for(let k=0;k<11;k++){
          const a=k*2.4+i, r=(2+(k*5)%13)*p.s, c=(1.6+(k*7)%3)*p.s;
          featLayer.appendChild(el("path",{d:`M${(x+Math.cos(a)*r*1.5).toFixed(1)} ${(y+Math.sin(a)*r*.8).toFixed(1)}m${-c} 0l${c} ${-c}l${c} ${c*.7}l${-c*.8} ${c}z`,
            fill:["#e6bd78","#c98f45","#a86c2c"][k%3],stroke:"#5a3413","stroke-width":.7}));
        }
      }
    }
  }
}

/* ---------------- the board: the baked picture, over a plain wooden
   track that is all you see if the picture has not arrived. The corner
   badges are live (the room can change a limit), so they are drawn on the
   little wooden stands the picture leaves for them. */
function drawBoard(svg){
  const NS="http://www.w3.org/2000/svg", W=TRACK.imgW, H=TRACK.imgH;
  const el=(n,at)=>{ const e=document.createElementNS(NS,n); for(const k in at) e.setAttribute(k,at[k]); return e; };
  const g=el("g",{id:"artboard"});
  g.appendChild(el("rect",{x:0,y:0,width:W,height:H,fill:"#26334f"}));
  const d="M "+TRACK.spacePts.map(p=>p[0]+" "+p[1]).join(" L ")+" Z";
  for(const [stroke,w] of [["#5a3413",58],["#d9a05b",50]])
    g.appendChild(el("path",{d,fill:"none",stroke,"stroke-width":w,"stroke-linejoin":"round"}));
  for(const c of [{at:0},...TRACK.corners]){                       // finish line, then the corner lines
    const a=PTS[(c.at-1+S)%S], b=PTS[c.at], x=(a.x+b.x)/2, y=(a.y+b.y)/2;
    g.appendChild(el("line",{x1:x-b.nx*18,y1:y-b.ny*18,x2:x+b.nx*18,y2:y+b.ny*18,
      stroke:c.limit?"#c8372b":"#fff8e6","stroke-width":6}));
  }
  svg.appendChild(g);
  if(TRACK.image){
    const img=el("image",{href:TRACK.image,x:0,y:0,width:W,height:H});
    img.addEventListener("error",()=>img.remove());
    svg.appendChild(img);
  }
  CORNERPOS=TRACK.corners.map(c=>{ const p=PTS[c.at]; return {cx:c.bx,cy:c.by,bx:c.bx,by:c.by,nx:p.nx,ny:p.ny,s:1}; });
  cornerLayer=el("g",{id:"cornerlayer"});
  svg.appendChild(cornerLayer);
  drawCornerBadges();
}

/* ---------------- corner speed-limit badges
   The number shown is the EFFECTIVE limit: printed value ± the Adjust Speed
   Limit road-condition token this weather dealt to the corner. A small chip on
   the badge says what changed (+1 / −1 / 🔥 Overheat), so the board never needs
   a physical token parked next to it. Redrawn whenever weather is rolled. */
function drawCornerBadges(){
  if(!cornerLayer) return;
  while(cornerLayer.firstChild) cornerLayer.removeChild(cornerLayer.firstChild);
  const NS="http://www.w3.org/2000/svg";
  const el=(n,at,txt)=>{ const e=document.createElementNS(NS,n); for(const k in at) e.setAttribute(k,at[k]); if(txt!==undefined) e.textContent=txt; return e; };
  const named=[];   // keep corner names from stacking on tight circuits

  // ---- chicanes: a blue-kerbed tie-band joining the Corner Lines that share a
  // token. Drawn in this live layer (not the board art) so it reads over a
  // scanned board photo too, and repainted whenever the weather is rolled.
  for(const grp of tokenGroups()){
    if(grp.length<2 || !PTS.length) continue;
    const a=TRACK.corners[grp[0]].at, b=TRACK.corners[grp[grp.length-1]].at;
    const pts=[]; for(let sp=prevSpace(a), k=0; k<S+1; k++){ const q=PT(sp); if(!q) break; pts.push(q); if(sp===b) break; sp=nextSpace(sp); if(sp<0) break; }
    if(pts.length<2) continue;
    const d="M "+pts.map(p=>p.x.toFixed(1)+" "+p.y.toFixed(1)).join(" L ");
    cornerLayer.appendChild(el("path",{d,fill:"none",stroke:"#0b2233","stroke-width":46,
      opacity:.22,"stroke-linecap":"round","stroke-linejoin":"round"}));
    cornerLayer.appendChild(el("path",{d,fill:"none",stroke:"#4fb3ff","stroke-width":44,
      opacity:.18,"stroke-linecap":"round","stroke-linejoin":"round"}));
    cornerLayer.appendChild(el("path",{d,fill:"none",stroke:"#4fb3ff","stroke-width":3,
      "stroke-dasharray":"9 7",opacity:.85,"stroke-linecap":"round"}));
    // a small "DOUBLE" tab on the verge, halfway between the two lines.
    // CORNERPOS already worked out which side of the road is "outside" at each
    // corner line, so borrow that rather than re-deriving it here.
    const m=pts[Math.floor(pts.length/2)];
    const s=(CORNERPOS[grp[0]] ? CORNERPOS[grp[0]].s : 1);
    const lx=m.x+m.nx*s*44, ly=m.y+m.ny*s*44;
    cornerLayer.appendChild(el("rect",{x:lx-27,y:ly-8,width:54,height:16,rx:5,
      fill:"#0e2c42",stroke:"#4fb3ff","stroke-width":1.6,opacity:.94}));
    cornerLayer.appendChild(el("text",{x:lx,y:ly+4.4,"text-anchor":"middle","font-size":"8.5",
      "font-weight":"800","letter-spacing":"1",fill:"#bfe6f7"},"DOUBLE"));
  }

  TRACK.corners.forEach((c,i)=>{
    const pos=CORNERPOS[i]; if(!pos) return;
    const {cx,cy}=pos;
    const tok=cornerTokOf(i);
    const lim=limitOfCorner(i);
    const chic=isChicaneCorner(i);
    const changed = (tok==="lim+1"||tok==="lim-1");
    const ring = chic && !tok ? "#2f7fd6"
               : tok==="lim+1" ? "#2f7d32"
               : tok==="lim-1" ? "#c98a1a"
               : tok==="overheat" ? "#c0392b"
               : "#b23227";

    const badge=el("g",{class:"cornerbadge"});
    // a hover/long-press explainer — useful once the printed value and the
    // played value disagree
    const grp = chic ? groupOfCorner(i) : null;
    const title=el("title");
    title.textContent = (c.name ? c.name+" — " : `Corner ${i+1} — `)
      + `speed limit ${lim}`
      + (changed ? ` (printed ${c.limit}, ${RC_DEF[tok].name})` : "")
      + (tok==="overheat" ? ` · Rough join: +1 Strain if you cross it over the limit` : "")
      + (chic ? ` · Double corner with${grp.length>2?"s":""} ${grp.filter(x=>x!==i).map(x=>x+1).join(", ")}`
                + ` — what is on the track there covers both lines, and each line is checked` : "");
    badge.appendChild(title);

    badge.appendChild(el("circle",{cx,cy,r:19,class:"disc"}));          // a painted tin disc on its stand
    badge.appendChild(el("circle",{cx,cy,r:15.5,fill:"none",stroke:ring,
      "stroke-width":changed?3.4:2.4}));
    badge.appendChild(el("text",{x:cx,y:cy+7.6,"font-size":"22",class:"num"}, lim));

    // the token, folded into the badge: a chip on the shoulder
    if(tok){
      const kx=cx+15, ky=cy-15;
      const chipCol = tok==="lim+1" ? "#2f7d32" : tok==="lim-1" ? "#e3c34a" : "#e3492b";
      const chipTxt = tok==="lim+1" ? "+1" : tok==="lim-1" ? "−1" : "🔥";
      const chipFg  = tok==="lim-1" ? "#12100c" : "#fff";
      badge.appendChild(el("circle",{cx:kx,cy:ky,r:9,fill:"#f5efe0",opacity:.95}));
      badge.appendChild(el("circle",{cx:kx,cy:ky,r:7.5,fill:chipCol,stroke:"#12100c","stroke-width":1.4}));
      badge.appendChild(el("text",{x:kx,y:ky+3.2,"font-size":"8.5","font-weight":"800",
        fill:chipFg,"text-anchor":"middle"}, chipTxt));
      // struck-through printed value, so you can still read the board underneath
      if(changed){
        const px=cx-18, py=cy+16;
        badge.appendChild(el("text",{x:px,y:py+3,"font-size":"8.5","font-weight":"800",
          fill:"#f2ead6","text-anchor":"middle",stroke:"#1c1812","stroke-width":2.2,
          "paint-order":"stroke",opacity:.9}, c.limit));
        badge.appendChild(el("line",{x1:px-4.5,y1:py+3,x2:px+4.5,y2:py-3,
          stroke:"#e3492b","stroke-width":1.6,opacity:.95}));
      }
    }
    /* Press Corner standee (Championship): a camera tab pinned to the badge */
    if(G.pressCorners && G.pressCorners.includes(i)){
      const kx=cx-16, ky=cy+15;
      badge.appendChild(el("circle",{cx:kx,cy:ky,r:9.5,fill:"#f5efe0",opacity:.95}));
      badge.appendChild(el("circle",{cx:kx,cy:ky,r:8,fill:"#192f4c",stroke:"#c9973a","stroke-width":1.6}));
      badge.appendChild(el("text",{x:kx,y:ky+3.4,"font-size":"9","text-anchor":"middle"},"👀"));
      title.textContent += " · CROWD CORNER — tag along across, or beat the limit by 2+, to earn a Gift card";
    }
    cornerLayer.appendChild(badge);

  });
}

/* ---------------- what the room is doing: a token in the corner of the board */
function drawWeatherPanel(){
  if(!panelLayer) return;
  while(panelLayer.firstChild) panelLayer.removeChild(panelLayer.firstChild);
  const w = (typeof G!=="undefined" && G.weather && G.weather.key!=="none") ? G.weather.def : null;
  if(!w) return;
  const NS="http://www.w3.org/2000/svg";
  const mk=(nn,at,txt)=>{ const e=document.createElementNS(NS,nn); for(const k in at) e.setAttribute(k,at[k]);
    if(txt) e.textContent=txt; panelLayer.appendChild(e); return e; };
  const label=w.name.toUpperCase(), W=label.length*10+64;
  mk("rect",{x:14,y:14,width:W,height:44,rx:22,fill:"#1b2440",stroke:"#f2b33d","stroke-width":3,opacity:.94});
  mk("text",{x:38,y:45,"text-anchor":"middle","font-size":25},w.icon);
  mk("text",{x:58,y:42,"font-size":16,"font-weight":800,"letter-spacing":1,fill:"#fff4dd"},label);
}
function spotXY(total,spot){
  const p=PT(phys(total));
  const off = spotOffOf(spot);
  return {x:p.x+p.nx*off, y:p.y+p.ny*off, s:p.s};
}
/* the toy on its own, as a big picture (car select, summary sheets) */
const classCarSVG=(clsKey, color)=>ToyCars.portrait(clsKey, color);
/* where a car parks on the podium, by finishing position */
const podiumSlot=k=>{ const b=TRACK.bays; return {x:b[Math.min(k,b.length-1)][0], y:b[Math.min(k,b.length-1)][1]}; };

/* ============================================================
   SMOOTH CAR MOTION
   Cars no longer teleport between spaces: each car keeps a *visual*
   position (a fractional space count) that chases its true game
   position along the traced track centreline, space by space, at a
   racing pace. Play 9 speed and you watch the car drive through
   0-1-2-3-4-5-6-7 and pull up on 8. Knock-backs (spin-outs, blocked
   moves) reverse the car with a quick 360° spin. Finished cars cruise
   over the line, then peel off and park on the Hall of Fame podium.
   ============================================================ */
const ANIM={raf:0,last:0};
const REPLAY={active:false,raf:0,last:0,t:0,speed:1,rps:0.85};   // rps = rounds per second at 1×
const REDUCED_MOTION = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
const spotOffOf = s => s===0? -9 : 9;      // racing line = inner printed lane
const CAR_REV=14, CAR_TELEPORT=40;         // reverse speed · snap threshold (restarts/grid resets)

/* pose at a fractional space count, pushed out to its lane */
const carPose=(totF, off)=>ToyCars.pose(TRACK, totF, off);
function applyCarTransform(p, at){
  const toy=p._toy; if(!toy) return;
  ToyCars.place(toy, Object.assign({key:p._v ? p._v.total : 0, big:window.innerWidth<700 ? 1.35 : 1}, at));   // a small screen gets bigger toys
  ToyCars.stack(toyLayers, toy, at.under);
  followTurn(p, at);
}
function snapCarVis(p){
  p._v={total:p.total, off:spotOffOf(p.spot), blend:p.finished?1:0, spin:0, pfrom:null, _tgt:null, _top:0};
}
/* advance one car's visual state by dt seconds; returns true while still moving */
function stepCar(p,dt){
  if(!PTS.length || !document.getElementById("car-"+p.id)) return false;
  if(!p._v) snapCarVis(p);
  const v=p._v;
  const T=p.total, O=spotOffOf(p.spot);
  if(REDUCED_MOTION || Math.abs(T-v.total)>CAR_TELEPORT){       // restarts, grid resets
    v.total=T; v.off=O; v.spin=0; v.pfrom=null; if(p.finished) v.blend=1;
  }
  // lateral drift into the target lane
  v.off += (O-v.off)*Math.min(1, dt*7);
  if(Math.abs(O-v.off)<.15) v.off=O;
  // longitudinal chase: cruise pace scales with the length of the move,
  // with an ease-out so the car visibly brakes into its landing space
  if(v.total<T){
    if(v._tgt!==T) { v._tgt=T; v._top=Math.max(v._top||0, Math.min(15, 5+(T-v.total)*0.5)); }
    const rem=T-v.total;
    v.total=Math.min(T, v.total + Math.min(v._top, 2.4+rem*3.4)*dt);
    v.revving=false;
  }else if(v.total>T){
    if(!v.revving){ v.revving=true; v.spin=360; }               // knocked back — spin the car
    v.total=Math.max(T, v.total - CAR_REV*dt);
  }else{ v.revving=false; v._top=0; }
  if(v.spin>0) v.spin=Math.max(0, v.spin - dt*560);
  const arrived = v.total===T;
  let moving = !arrived || v.off!==O || v.spin>0;

  if(p.finished && arrived){
    // over the line: peel off and park in the Hall of Fame bay
    if(!v.pfrom) v.pfrom=carPose(v.total,v.off);
    v.blend=Math.min(1,(v.blend||0)+dt*1.1);
    const e=v.blend*v.blend*(3-2*v.blend);
    const k=Math.max(0,G.finishOrder.indexOf(p)), sl=podiumSlot(k);
    // picked up, carried over and set down facing the camera
    applyCarTransform(p, {x:v.pfrom.x+(sl.x-v.pfrom.x)*e, y:v.pfrom.y+(sl.y-v.pfrom.y)*e,
      s:v.pfrom.s+((k<3?.95:.62)-v.pfrom.s)*e, h:v.pfrom.h+ToyCars.turn(270-v.pfrom.h)*e,
      lift:Math.sin(Math.PI*e)*1.6, under:false});
    moving = v.blend<1;
  }else{
    v.pfrom=null; v.blend=0;
    const ps=carPose(v.total, v.off);
    ps.h+=v.spin; ps.lift=v.spin>0 ? Math.sin(Math.PI*v.spin/360) : 0;   // off the track, and put back
    applyCarTransform(p, ps);
  }
  if(!moving && p._settle){ const w=p._settle; p._settle=null; w.forEach(r=>r()); }
  return moving;
}
/* promise that resolves once a car has visually caught up with its true
   position — used to pace bot turns and corner checks with the animation */
function carSettle(p, maxMs=3000){
  const v=p._v;
  if(!v || (v.total===p.total && Math.abs(v.off-spotOffOf(p.spot))<.2 && (!p.finished || v.blend>=1)))
    return Promise.resolve();
  return new Promise(res=>{
    (p._settle||(p._settle=[])).push(res);
    setTimeout(res, maxMs);               // safety net: never stall the game
    animKick();
  });
}
function animKick(){
  if(REPLAY.active) return;               // the replay drives the cars itself
  if(!ANIM.raf){ ANIM.last=performance.now(); ANIM.raf=requestAnimationFrame(animStep); }
}
function animStep(now){
  ANIM.raf=0;
  if(REPLAY.active) return;
  const dt=Math.min(.06, Math.max(0,(now-ANIM.last)/1000)); ANIM.last=now;
  let busy=false;
  if(typeof G!=="undefined" && G.players) for(const p of G.players){ if(stepCar(p,dt)) busy=true; }
  if(busy) ANIM.raf=requestAnimationFrame(animStep);
}
function renderCars(opts){
  const NS="http://www.w3.org/2000/svg";
  for(const p of G.players){
    let g=document.getElementById("car-"+p.id);
    if(!g){
      g=document.createElementNS(NS,"g"); g.setAttribute("id","car-"+p.id); g.setAttribute("class","car");
      p._toy = ToyCars.build(g,p);
      toyLayers.high.appendChild(g);
      snapCarVis(p);
    }
    g.style.opacity="1";
    if(opts && opts.snap) snapCarVis(p);
  }
  if(REPLAY.active) return;
  let busy=false;
  for(const p of G.players){ if(stepCar(p,0)) busy=true; }      // apply poses immediately
  if(busy) animKick();
}

/* ============================================================
   RACE REPLAY
   Every round the game stores a snapshot of where every car sits.
   After the chequered flag you can watch the whole race back as one
   continuous flow — every car rolling from lights-out to the flag
   with no card play, no pauses, just the racing.
   ============================================================ */
function pushReplaySnap(){
  if(!G.replay || !G.players.length) return;
  const snap=G.players.map(p=>({id:p.id, total:p.total, spot:p.spot, fin:!!p.finished}));
  const key=snap.map(s=>s.total+":"+s.spot).join("|");
  if(G.replay.length && G.replay._k===key) return;              // nobody moved — skip
  G.replay._k=key;
  G.replay.push(snap);
}
function replayBtnHTML(){
  return (G.replay && G.replay.length>1)
    ? `<button class="act secondary" id="watchReplay">🎬 Watch it again</button>` : "";
}
function wireReplayBtn(){ const b=$("#watchReplay"); if(b) b.onclick=startReplay; }
function startReplay(){
  if(!G.replay || G.replay.length<2 || REPLAY.active) return;
  REPLAY.active=true; REPLAY.t=0; REPLAY.speed=1;
  if(ANIM.raf){ cancelAnimationFrame(ANIM.raf); ANIM.raf=0; }
  $("#setup").style.display="none";                             // results sheet waits behind the replay
  clearHighlights(); if(ptrEl) ptrEl.style.opacity="0";
  buildReplayHUD();
  if(window.HeatAudio && window.HeatAudio.race) window.HeatAudio.race();   // race loop back on
  REPLAY.last=performance.now();
  REPLAY.raf=requestAnimationFrame(replayStep);
}
function replayStep(now){
  if(!REPLAY.active) return;
  const dt=Math.min(.06, Math.max(0,(now-REPLAY.last)/1000)); REPLAY.last=now;
  const R=G.replay, N=R.length-1;
  REPLAY.t=Math.min(N, REPLAY.t + dt*REPLAY.speed*REPLAY.rps);
  const i=Math.min(N-1, Math.floor(REPLAY.t)), f=Math.min(1, REPLAY.t - i);
  const A=R[i], B=R[i+1];
  for(let k=0;k<G.players.length;k++){
    const p=G.players[k];
    const a=(A[k]&&A[k].id===p.id)?A[k]:A.find(s=>s.id===p.id);
    const b=(B[k]&&B[k].id===p.id)?B[k]:B.find(s=>s.id===p.id);
    if(!a||!b) continue;
    const tot=a.total+(b.total-a.total)*f;
    const off=spotOffOf(a.spot)+(spotOffOf(b.spot)-spotOffOf(a.spot))*f;
    applyCarTransform(p, Object.assign(carPose(tot,off), {key:tot}));
  }
  const lbl=$("#rp_round"); if(lbl) lbl.textContent=`Round ${Math.min(N,Math.floor(REPLAY.t)+1)} / ${N}`;
  if(REPLAY.t>=N){ endReplay(); return; }
  REPLAY.raf=requestAnimationFrame(replayStep);
}
function endReplay(){
  if(!REPLAY.active) return;
  REPLAY.active=false;
  cancelAnimationFrame(REPLAY.raf); REPLAY.raf=0;
  const hud=$("#replayhud"); if(hud) hud.remove();
  // hand the cars back to the live engine — finishers cruise off to the podium
  const last=G.replay[G.replay.length-1];
  G.players.forEach((p,k)=>{
    const s=(last[k]&&last[k].id===p.id)?last[k]:last.find(x=>x.id===p.id);
    if(s) p._v={total:s.total, off:spotOffOf(s.spot), blend:0, spin:0, pfrom:null, _tgt:null, _top:0};
  });
  if(window.HeatAudio && window.HeatAudio.win){ try{ window.HeatAudio.win(); }catch(e){} }
  renderCars();
  $("#setup").style.display="flex";
}
function buildReplayHUD(){
  let hud=$("#replayhud"); if(hud) hud.remove();
  hud=document.createElement("div"); hud.id="replayhud";
  hud.innerHTML=`
    <span class="rp-title">🎬 THE RACE AGAIN</span>
    <span id="rp_round">Round 1 / ${G.replay.length-1}</span>
    <span class="rp-speeds">
      <button data-s="1" class="on">1×</button><button data-s="2">2×</button><button data-s="4">4×</button>
    </span>
    <button id="rp_exit">⏹ Skip</button>`;
  document.body.appendChild(hud);
  hud.querySelectorAll(".rp-speeds button").forEach(b=>{
    b.onclick=()=>{ REPLAY.speed=+b.dataset.s;
      hud.querySelectorAll(".rp-speeds button").forEach(x=>x.classList.toggle("on",x===b)); };
  });
  $("#rp_exit").onclick=endReplay;
}
let pointedAt=null;
function pointTurn(p){
  pointedAt=p;
  if(!ptrEl) return;
  if(p.finished){ ptrEl.style.opacity="0"; return; }
  ptrEl.style.opacity="1";
  followTurn(p, p._v ? carPose(p._v.total, p._v.off||0) : spotXY(p.total,p.spot));
}
/* the arrow rides over the car whose turn it is, all the way round */
function followTurn(p, at){
  if(!ptrEl || pointedAt!==p) return;
  ptrEl.setAttribute("transform",`translate(${at.x.toFixed(1)},${(at.y-(p.isBot?34:54)*(at.s||1)).toFixed(1)})`);
}

/* ============================================================
   WEATHER & ROAD CONDITIONS MODULE  (advanced rules)
   - Road-condition tokens: one drawn per corner. Corner-type tokens
     modify that corner; sector-type tokens modify the road AFTER it.
   - Weather deck uses the "refined weather effects" set: each weather
     applies a car-setup modifier before the race, may bar certain
     road-condition token types, and adds an effect on any sector that
     carries a "Weather" road-condition token.
   ============================================================ */

/* the 12 road-condition tokens (base module) */
const RC_POOL = ['lim+1','lim+1','lim-1','lim-1','overheat','overheat',
                 'slip','slip','heatctrl','heatctrl','weather','weather'];
const RC_DEF = {
  'lim+1':   {kind:'corner', name:'Swept Corner (limit +1)', short:'+1'},
  'lim-1':   {kind:'corner', name:'Dusty Corner (limit −1)', short:'−1'},
  'overheat':{kind:'corner', name:'Rough Join',              short:'🔥'},
  'slip':    {kind:'sector', name:'Smooth Boards',           short:'≫'},
  'heatctrl':{kind:'sector', name:'Free Overwind',           short:'🗝'},
  'weather': {kind:'sector', name:'The Room',                short:'★'}
};

/* refined weather deck.  setup: car-setup applied before the race.
     heatCap  = heat added(+)/removed(−) from the game (pool size)
     stress   = stress cards added(+)/removed(−) from the deck
     engineToDiscard / engineToDeck = reposition heat (pool unchanged)
   exclude: road-condition token types this weather bars.
   sector : effect applied on any sector carrying a Weather token. */
const WEATHER_TYPES = {
  extreme_heat:{ name:'Radiator On', icon:'🌡',
    setup:{engineToDiscard:3}, exclude:['heatctrl'], sector:{noCool:true},
    blurb:"The metal gets hot: 3 Strain starts in your discard pile. No free overwinds tonight. You cannot ease on a starred stretch." },
  sunny:{ name:'Moonlight', icon:'🌕',
    setup:{stress:-1}, sector:{slip:2},
    blurb:"Everyone feels calm: 1 Wobble leaves your deck. Tag along 2 further on a starred stretch." },
  cloudy:{ name:'Nobody About', icon:'🤫',
    setup:{}, sector:{slip:1},
    blurb:"Nothing changes in your deck. Tag along 1 further on a starred stretch." },
  cold:{ name:'Window Open', icon:'❄',
    setup:{heatCap:-1}, sector:{cool:1},
    blurb:"A chill in the metal: your spring takes 1 less Strain all race. Ease 1 more on a starred stretch." },
  mist:{ name:'Talcum Powder', icon:'🌫',
    setup:{heatCap:1}, exclude:['lim+1'], sector:{noSlip:true},
    blurb:"A cloud of it. Your spring takes 1 more Strain. No swept corners. You cannot tag along from a starred stretch." },
  light_rain:{ name:'Leaky Tap', icon:'💧',
    setup:{engineToDeck:3}, exclude:['lim+1','slip'], sector:{cool:1},
    blurb:"3 Strain gets shuffled into your deck. No swept corners or smooth boards. Ease 1 more on a starred stretch." },
  heavy_rain:{ name:'Spilt Milk', icon:'🥛',
    setup:{stress:1}, exclude:['lim+1','slip'], sector:{aqua:true},
    blurb:"Add 1 Wobble. No swept corners or smooth boards. Go into a corner from a starred stretch at more than 10 and you flip a card: a Wobble slides you off." },
  strong_wind:{ name:'Desk Fan', icon:'🌀',
    setup:{engineToDeck:3}, sector:{wind:true},
    blurb:"3 Strain gets shuffled into your deck. On a starred stretch the fan blows with you or against you: 1 on or off your corner speed, and it changes how far you tag along." },
  wind_gusts:{ name:"The Cat's Tail", icon:'🐈',
    setup:{stress:1}, sector:{gust:true},
    blurb:"Add 1 Wobble. At corners beside a starred stretch the tail swishes: flip a card, and a Speed card adds to your corner speed." },
  low_sun:{ name:'Torch in Your Eyes', icon:'🔦',
    setup:{stress:1}, sector:{lowSun:true},
    blurb:"Add 1 Wobble. On a starred stretch you cannot see: if you hold a Wobble you must play one." },
  wet_asphalt:{ name:'Fresh Polish', icon:'✨',
    setup:{heatCap:1, stress:1}, sector:{wetShift:true},
    blurb:"Your spring takes 1 more Strain, and add 1 Wobble. Shifting DOWN on a starred stretch costs 1 Strain per gear." },
  thunderstorm:{ name:'The Cat Wakes Up', icon:'😼',
    setup:{stress:1}, exclude:['lim+1','slip'], sector:{aqua:true, gust:true, storm:true},
    blurb:"Add 1 Wobble. No swept corners or smooth boards. Starred stretches get both the slippery paws and the swishing tail. If the cat knocks off three cars, the race stops." },
  none:{ name:'All Quiet', icon:'🌙', setup:{}, sector:{},
    blurb:"A plain race. Nothing in the room gets in the way." }
};

/* prepare weather state + car-setup pool modifiers (runs BEFORE the car is built) */
function setupWeather(key){
  const def = WEATHER_TYPES[key] || WEATHER_TYPES.none;
  G.weather = { key, def, cornerTok:[], sectorTok:[], sectorOfSpace:[],
                windClass:null, wind:null, weatherSpins:0, aborted:false };
  WEATHER_HEAT_MOD   = def.setup.heatCap || 0;
  WEATHER_STRESS_MOD = def.setup.stress  || 0;
}

/* car-setup that just repositions Heat cards (pool size already handled above) */
function applyWeatherCarSetup(you){
  const s = G.weather.def.setup;
  if(s.engineToDiscard){
    const k=Math.min(s.engineToDiscard, you.engine); you.engine-=k;
    for(let i=0;i<k;i++) you.discard.push(makeCard("heat"));
  }
  if(s.engineToDeck){
    const k=Math.min(s.engineToDeck, you.engine); you.engine-=k;
    for(let i=0;i<k;i++) you.deck.push(makeCard("heat"));
    shuffle(you.deck);
  }
  auditHeat(you,"the room setup");
}

/* Draw one road-condition token per corner — but a CHICANE counts as a single
   corner for this: it draws one token, and that token covers both of its Corner
   Lines. A corner-type token is stamped onto every line in the chicane; a
   sector-type token lands on the sector running on from the chicane's LAST line
   (the road after the chicane), never on the short stretch inside it. */
function rollRoadConditions(){
  const def=G.weather.def, n=TRACK.corners.length;
  G.weather.cornerTok=new Array(n).fill(null);
  G.weather.sectorTok=new Array(n).fill(null);
  if(G.weather.key!=='none'){
    let pool=RC_POOL.filter(t=>!(def.exclude||[]).includes(t));
    shuffle(pool);
    for(const grp of tokenGroups()){
      const tok = pool.length ? pool.pop() : null;
      if(!tok) continue;
      if(RC_DEF[tok].kind==='corner') for(const i of grp) G.weather.cornerTok[i]=tok;
      else                            G.weather.sectorTok[grp[grp.length-1]]=tok;
    }
  }
  buildSectorMap();       // maps every space to its sector; classifies wind if needed
  drawRoadConditions();   // paint the overlay
}

/* each corner "owns" the sector of road from itself up to the next corner */
function buildSectorMap(){
  const cs=TRACK.corners, n=cs.length;
  const map=new Array(S).fill(-1);
  for(let i=0;i<n;i++){
    const a=cs[i].at, b=cs[(i+1)%n].at;
    let sp=a;
    for(let g=0; g<S; g++){ map[sp]=i; sp=nextSpace(sp); if(sp<0 || sp===b) break; }
  }
  for(let sp=0;sp<S;sp++) if(map[sp]===-1) map[sp]=n-1;   // safety
  G.weather.sectorOfSpace=map;
  if(G.weather.def.sector.wind) classifyWind();
}

/* Strong Wind: a windsock direction (base "up", rotated 90° clockwise per pip
   on the first legend card's diamond) is compared with each sector's travel
   direction — aligned = tailwind, opposed = headwind, else sidewind.
   Digital adaptation of the physical windsock/board orientation. */
function classifyWind(){
  const top = G.legendDeck && G.legendDeck.length ? G.legendDeck[G.legendDeck.length-1] : null;
  const d = ((top?top.d:0)%4+4)%4;
  const dirs=[[0,-1],[1,0],[0,1],[-1,0]];   // up,right,down,left (image coords, y down)
  const w=dirs[d]; G.weather.wind=w;
  const n=TRACK.corners.length;
  const cls=new Array(n).fill('side');
  for(let i=0;i<n;i++){
    let ax=0,ay=0,c=0;
    for(let sp=0;sp<S;sp++) if(G.weather.sectorOfSpace[sp]===i){ ax+=PTS[sp].tx; ay+=PTS[sp].ty; c++; }
    if(c){ const L=Math.hypot(ax,ay)||1; ax/=L; ay/=L;
      const dot=ax*w[0]+ay*w[1];
      cls[i]= dot>0.5 ? 'tail' : dot<-0.5 ? 'head' : 'side';
    }
  }
  G.weather.windClass=cls;
}

/* ---- sector lookups ---- */
function curSector(p){
  if(!G.weather || !G.weather.sectorOfSpace.length) return -1;
  return G.weather.sectorOfSpace[phys(p.total)];
}
function sectorTokOf(sec){
  return (sec>=0 && G.weather && G.weather.sectorTok) ? G.weather.sectorTok[sec] : null;
}
function isWeatherSector(sec){ return sectorTokOf(sec)==='weather'; }
function windClassAt(sec){
  return (G.weather && G.weather.windClass && sec>=0) ? (G.weather.windClass[sec]||'side') : 'side';
}
function sectorBefore(cornerTotal){
  const before=prevSpace(phys(cornerTotal));
  return G.weather.sectorOfSpace[before<0 ? 0 : before];   // run-up onto an open board
}
function approachIsWeatherSector(cornerTotal){ return isWeatherSector(sectorBefore(cornerTotal)); }
function cornerBordersWeatherSector(idx){
  const n=TRACK.corners.length;
  const after  = G.weather.sectorTok[idx]==='weather';           // sector after this corner
  const before = G.weather.sectorTok[(idx-1+n)%n]==='weather';   // sector before this corner
  return after || before;
}

/* ---- shift-gear cost (Wet Asphalt down-shift penalty folds with the 2-gear cost) ---- */
function weatherShiftPenaltyHere(p){
  return isWeatherSector(curSector(p)) && !!(G.weather && G.weather.def.sector.wetShift);
}
function shiftHeatCost(fromGear, toGear, wet){
  const two  = Math.abs(toGear-fromGear)===2 ? 1 : 0;   // normal 2-gear shift = 1 Heat
  const down = Math.max(0, fromGear-toGear);
  return (wet && down>0) ? Math.max(two, down) : two;   // down1 wet=1, down2 wet=2
}

/* ---- thunderstorm red flag: three weather-induced spin-offs stop the race ---- */
function registerWeatherSpin(induced){
  if(!induced || !G.weather || !G.weather.def.sector.storm) return;
  G.weather.weatherSpins++;
  if(G.weather.weatherSpins>=3 && !G.weather.aborted){
    G.weather.aborted=true;
    log("😼 PLAY DEAD! — the cat has had three cars off the track. Everybody play dead! The race is stopped.","warn");
    toast("😼 PLAY DEAD!",true);
  }
}

/* ---- bots: only aquaplaning & wind gusts touch Legends (they never cool / slipstream /
   pay Heat), and in a simplified probabilistic form noted for the player. ---- */
function botWeatherCheck(p, fromTotal, moveDist){
  if(!G.weather) return;
  const wDef=G.weather.def.sector;
  if(!(wDef.aqua||wDef.gust)) return;
  for(const ct of cornerTotals()){
    if(fromTotal < ct && p.total >= ct){
      const idx=cornerIdxOf(ct);
      if(wDef.aqua && moveDist>10 && approachIsWeatherSector(ct) && Math.random()<0.20){ botSpin(p,ct,"slips"); return; }
      if(wDef.gust && cornerBordersWeatherSector(idx) && Math.random()<0.15){ botSpin(p,ct,"is caught by the cat's tail"); return; }
    }
  }
}
function botSpin(p, ct, tag){
  let t=ct-1; while(spaceFull(phys(t),p)) t--;
  p.total=t; takeSpot(p); renderCars();
  log(`${p.name} ${tag} and tumbles off before the corner!`,"warn");
  registerWeatherSpin(true);
}

/* ---- UI ---- */
/* Weather used to be a banner pasted over the top-right of the board, which ate a
   good chunk of the racing surface. It's now a small chip in the header beside the
   lap/round line; the full detail still lives on the board's weather panel and in
   the race log. */
function updateWeatherNote(){
  const el=$("#wchip"); if(!el) return;
  if(!G.weather || G.weather.key==='none'){ el.textContent=""; el.hidden=true; drawWeatherPanel(); return; }
  const w=G.weather.def;
  // a chicane's single token is stamped on both of its corner lines — count it once
  const n = tokenGroups().filter(g =>
    G.weather.cornerTok[g[0]] || G.weather.sectorTok[g[g.length-1]]).length;
  el.textContent = `${w.icon} ${w.name}${n?` · ${n} token${n===1?"":"s"}`:""}`;
  el.title = w.blurb;
  el.hidden = false;
  drawWeatherPanel();
}
function logWeatherSetup(){
  const w=G.weather;
  log(`The room: ${w.def.name}. ${w.def.blurb}`,"me");
  if(w.key!=='none'){
    const parts=[];
    for(const grp of tokenGroups()){
      const head=grp[0], tail=grp[grp.length-1], lbl=groupLabel(grp);
      if(w.cornerTok[head])
        parts.push(`${lbl}: ${RC_DEF[w.cornerTok[head]].name}${grp.length>1?" (both lines)":""}`);
      if(w.sectorTok[tail]) parts.push(`After ${lbl}: ${RC_DEF[w.sectorTok[tail]].name}`);
    }
    if(parts.length) log("On the track: "+parts.join(" · "));
    if(w.def.sector.wind && w.windClass){
      const names=w.windClass.map((c,i)=> w.sectorTok[i]==='weather'?`S${i+1}:${c}wind`:null).filter(Boolean);
      if(names.length) log("The fan: "+names.join(", "));
    }
  }
}

/* overlay: tinted bands for sector tokens, offset badges for corner tokens */
function drawRoadConditions(){
  if(!rcLayer) return;
  while(rcLayer.firstChild) rcLayer.removeChild(rcLayer.firstChild);
  drawCornerBadges();   // corner tokens live in the corner values now — repaint them first
  const w=G.weather; if(!w || w.key==='none') return;
  const NS="http://www.w3.org/2000/svg";
  const mk=(nn,at)=>{ const e=document.createElementNS(NS,nn); for(const k in at) e.setAttribute(k,at[k]); return e; };
  const n=TRACK.corners.length;
  // a token badge with a bright halo so it stays legible on top of the busy
  // satellite board photo as well as the flat art board.
  const badge=(cx,cy,r,col,txt,fs)=>{
    rcLayer.appendChild(mk("circle",{cx, cy, r:r+2.5, fill:"#f5efe0", opacity:.95})); // halo
    rcLayer.appendChild(mk("circle",{cx, cy, r, fill:col, opacity:1, stroke:"#12100c", "stroke-width":2}));
    const t=mk("text",{x:cx, y:cy+fs*0.34, "text-anchor":"middle", "font-size":fs, "font-weight":"800", fill:"#12100c"});
    t.textContent=txt; rcLayer.appendChild(t);
  };
  // sector tokens (bands)
  for(let i=0;i<n;i++){
    const tok=w.sectorTok[i]; if(!tok) continue;
    // Gather this sector's spaces IN TRACK ORDER. A sector can wrap across the
    // start/finish line (e.g. corner 4 → corner 1), so collecting by ascending
    // index would split the run into two chunks and the path below would draw a
    // straight line across the infield joining them. Instead, find where the run
    // begins (a space whose previous space is outside the sector) and walk
    // forward around the loop, so the band follows the road from one corner to
    // the next and simply stops at each end.
    const set=new Set(); for(let sp=0;sp<S;sp++) if(w.sectorOfSpace[sp]===i) set.add(sp);
    if(!set.size) continue;
    let start=-1;
    for(const sp of set){ const pv=prevSpace(sp); if(pv<0 || !set.has(pv)){ start=sp; break; } }
    if(start<0) start=set.values().next().value;   // full-loop sector: any start works
    const ordered=[]; let cur=start;
    for(let g=0; g<S && cur>=0 && set.has(cur); g++){ ordered.push(cur); cur=nextSpace(cur); }
    const pts=ordered.map(sp=>PTS[sp]);
    if(!pts.length) continue;
    const clip=(TRACK.under||[]).some(u=>set.has(u)) && toyLayers && toyLayers.low.getAttribute("clip-path");
    const col = tok==='weather' ? '#3fa7d6' : tok==='slip' ? '#6fce6f' : '#e3c34a';
    const d = "M "+pts.map(p=>p.x.toFixed(1)+" "+p.y.toFixed(1)).join(" L ");
    // dark under-stroke widens the band's edge for contrast, then the colour on top
    rcLayer.appendChild(mk("path",{d, fill:"none", stroke:"#12100c", "stroke-width":44*pts[pts.length>>1].s,
      opacity:.28, "clip-path":clip||"none", "stroke-linecap":"round", "stroke-linejoin":"round"}));
    rcLayer.appendChild(mk("path",{d, fill:"none", stroke:col, "stroke-width":38*pts[pts.length>>1].s,
      opacity:.42, "clip-path":clip||"none", "stroke-linecap":"round", "stroke-linejoin":"round"}));
    // the band is the token: mark it at the head of the sector (just after the
    // corner it belongs to) and again mid-run, so it reads at a glance
    const head=pts[Math.min(1, pts.length-1)];
    badge(head.x, head.y, 12, col, RC_DEF[tok].short, 13);
    if(pts.length>4){
      const mid=pts[Math.floor(pts.length/2)];
      badge(mid.x, mid.y, 9, col, RC_DEF[tok].short, 10);
    }
  }
  // corner tokens are NOT drawn as separate pieces any more — they're folded
  // straight into the corner's speed-limit badge (see drawCornerBadges), so the
  // number on the board is always the number you actually race to.
  drawWeatherPanel();   // panel reflects the weather now in play
}

/* ---------------- boot */
buildTrack();
renderCars({snap:true});
$("#menubtn").onclick=openMenu;
applyAudioPrefs();                 // push saved volume/mute into HeatAudio if it's ready…
setTimeout(applyAudioPrefs, 800);  // …and once more in case the host audio loads late
showModeSelect();
