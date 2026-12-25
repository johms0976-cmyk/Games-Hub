/* =====================================================================
   THE CUPS. Changed for Rustwake. A cup is four track keys, in the order
   they are raced (tracks/*.js). A cup with no tracks lets the player choose.
   Loads before js/game.js.
   ===================================================================== */
"use strict";
const CUP_RACES = 4;
const CUPS = [
  { key:"sundown", name:"Sun-Up to Lights Out", icon:"☀️",
    blurb:"Two tracks by day, then two more after dark.",
    tracks:["keelharbour","plughole","lastlaugh-night","longhaul-night"] },
  { key:"nightfirst", name:"The Night Haul", icon:"🌙",
    blurb:"Four tracks, and nobody has seen the sun.",
    tracks:["longhaul-night","lastlaugh-night","plughole-night","keelharbour-night"] },
  { key:"towel", name:"Bring a Towel", icon:"♨️",
    blurb:"The spa and the oil rig, by day and then by night.",
    tracks:["hotwater","highdry","hotwater-night","highdry-night"] },
  { key:"custom", name:"Your Own Cup", icon:"🏴",
    blurb:"Any four races, day or night, in the order you like.",
    tracks:null }
];
