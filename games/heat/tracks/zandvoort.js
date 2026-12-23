/* =====================================================================
   TRACK · Zandvoort   (key: "zandvoort")
   Self-registering circuit. Loaded by index.html AFTER js/track-registry.js.
   Edit this file alone to change the board — nothing else needs touching.

   NOT DRAWN BY HAND. The centreline is OpenStreetMap's mapping of the real
   circuit — 24 raceway ways chained through their shared nodes, 4258 m against
   a real lap of 4259 m — and the board picture is a 3D model built from that
   same centreline (tools/zandvoort-build.py, tools/zandvoort.blend). The model
   is built in BOARD PIXEL SPACE under a straight-down orthographic camera over
   exactly 1200x800, so these spacePts ARE the centreline: nothing here was
   traced off the picture by eye, and re-rendering the art cannot make the two
   drift apart. Corner lines sit at the arc lengths of the real named bends.
   OSM data is ODbL.
   ===================================================================== */
const TRACK_ZANDVOORT = defineTrack({
  key:"zandvoort",
  brief:"Dunes, banking and no room to breathe. Tarzan rewards a late lunge, Hugenholtz and the Arie Luyendyk banking let you carry speed nobody expects, and the run from Scheivlak to the chicane never lets the engine cool.",
  name:"Zandvoort", spaces:65, defaultLaps:2, heat:7, stress:3,
  image:"tracks/Zandvoort.jpg", imgW:1200, imgH:800,
  eyebrow:"Dutch Grand Prix",
  subtitle:"Circuit Zandvoort",
  tagline:"Banked, blind and built on sand",
  terrain:"coast",
  plate:{ x:170, y:95, w:300, h:112, rot:-2, title:"GRAND PRIX", sub:"NEDERLAND",
          titleColor:"#ff6a00", subColor:"#1b3b6f" },
  panel:{x:556,y:654}, podium:{x:1074,y:140},
  weatherTok:{x:556,y:654,r:38},

  /* Corner lines, in lap order. Tarzan is the heavy one at the end of the main
     straight; Hugenholtz and the Arie Luyendykbocht are the two banked corners
     (OSM tags them "Helling 32% / 18 graden"), which is why the last of them
     carries a high limit — you are meant to be able to commit. */
  corners:[ {at:3, limit:3, bx:474, by:67}, {at:10, limit:3, bx:427, by:281}, {at:22, limit:7, bx:909, by:478}, {at:28, limit:5, bx:970, by:696}, {at:45, limit:3, chicane:1, bx:516, by:537}, {at:47, limit:3, chicane:1, bx:413, by:504}, {at:53, limit:6, bx:312, by:692} ],

  /* Gravel — Zandvoort's run-off is sand. These are the classic places to end up
     in it: the outside of Tarzan, and the fast plunge through Scheivlak. */
  gravel:{ inner:[], outer:[4,5,23,24,25] },

  tunnels:[ ],

  /* Road elevation for the cockpit view (js/fpview.js) — one height per space,
     in board-pixel units, straight off the same 3D model the board was rendered
     from. This is the real dune topography, not a generated rolling profile:
     Tarzan sits in the dip at space 4, the climb over Hunserug peaks at 20-22,
     and spaces 23-26 are Scheivlak, dropping the best part of 11 m in three
     spaces. elevScale:1 keeps it at true proportion instead of the coast
     terrain's default 0.7. */
  elev:[0,-0.35,-1.02,-1.59,-1.6,-0.89,-0.15,0.22,1.33,2.45,3.1,4.28,5.27,7.19,7.79,8.4,9.13,9.46,9.79,10.23,10.32,10.32,10.32,10.25,8.09,4.39,2.59,2.02,0.84,0.06,0.19,0.65,0.87,1.23,1.85,2.42,2.59,2.7,2.91,3.17,3.36,3.44,3.54,3.78,4.03,4.23,4.3,4.3,4.3,4.3,4.16,3.61,3.36,2.58,1.78,1.65,1.4,1.11,0.9,0.84,0.74,0.57,0.38,0.2,0.05],
  elevScale:1,

  legendsLine:7,
  spacePts:[[409,235],[442,189],[474,144],[508,98],[548,62],[586,95],[562,144],[528,189],[501,238],[486,293],[444,324],[388,332],[379,379],[433,388],[489,384],[545,389],[598,407],[648,432],[703,446],[758,437],[812,420],[867,419],[922,434],[975,451],[1021,483],[1037,536],[1018,588],[977,627],[936,665],[900,709],[855,735],[802,718],[757,685],[725,639],[761,604],[817,604],[873,602],[915,570],[895,523],[842,503],[787,489],[732,480],[675,476],[619,477],[563,483],[508,492],[453,502],[422,459],[384,489],[380,544],[376,601],[372,657],[365,713],[318,738],[263,726],[211,705],[175,663],[163,609],[178,555],[211,509],[244,464],[277,418],[309,373],[343,327],[375,281]]
});
