/* =====================================================================
   THE CUPS. Changed for Overwound. A cup is four track keys, in the order
   they are raced (tracks/*.js). A cup with no tracks lets the player choose.
   Loads before js/game.js.
   ===================================================================== */
"use strict";
const CUP_RACES = 4;
const CUPS = [
  { key:"night", name:"The Night Shift", icon:"🌙",
    blurb:"Once round the shop, easiest track first.",
    tracks:["shopfloor","bedroom","workbench","kitchen"] },
  { key:"backwards", name:"Before Opening Time", icon:"☕",
    blurb:"The hard ones first, while the springs are fresh.",
    tracks:["kitchen","workbench","bedroom","shopfloor"] },
  { key:"custom", name:"Your Own Cup", icon:"🗝",
    blurb:"All four tracks, in the order you like.",
    tracks:null }
];
