/* =====================================================================
   BAKED PROP PLATES — hands drawProp() a rendered image for the twelve
   kinds that have one, and gets out of the way for the other fifty.

   Load order:  fpview.js -> fpview-terrains.js -> fpview-plates-data.js
                -> this file.  Data first: this only registers a painter,
                the geometry all lives in the generated manifest.

   HOW IT HOOKS IN
   ---------------
   NOT by wrapping FPVIEW_EXT.prop. drawProp() lays a sun-directional contact
   shadow under every prop before it draws anything, and that shadow is the
   one piece of runtime lighting a flat plate genuinely needs — fpview's sun
   moves with the camera heading, so the plate itself is baked flat and the
   shadow is what grounds it. Intercepting above drawProp would throw the
   shadow away. So drawProp calls in here instead, after the shadow and
   before the vector body, and this returns false for anything unbaked.

   PLACEMENT
   ---------
   Every plate is rendered on one camera (tools/bake/rig.py) which records
   where the prop's contact point lands in the image. The game already hands
   drawProp the contact point (x, y) and u, the screen pixels per world unit
   at that depth, so placing a plate is one scale factor:

       s = u / k          k = the pixels per world unit it was baked at
       drawImage(img, x - ax*s, y - ay*s, w*s, h*s)

   and the plate lands on exactly the rectangle the vector prop occupied.

   WHAT IS LOST, AND WHAT IS KEPT
   ------------------------------
   The vector kinds vary with `r`, the per-instance hash. Where r changed the
   SIZE, that is kept: VARY below repeats drawProp's own arithmetic and scales
   the plate uniformly, so a row of houses is still a row of different houses.
   Where r changed the COLOUR (truck livery, house walls, keep stonework) it
   is lost — one plate, one colour. Set FPVIEW_PLATE.on = false in the console
   to put the vector props back for comparison.
   ===================================================================== */
(function(){
  "use strict";
  const DATA = window.FPVIEW_PLATES;
  if(!DATA || !DATA.props) return;                 // manifest missing — no-op

  /* how `r` scales each kind, straight out of drawProp's own arithmetic.
     The divisor is the value at r = 0.5, which is what was baked. */
  const VARY = {
    bank    : r => (4.5 + r*1.5) / 5.25,     // hgt=(4.5+r*1.5)
    flood   : r => (15  + r*3  ) / 16.5,     // lh =(15+r*3)
    tent    : r => (8   + r*2  ) / 9,        // tw =(8+r*2)
    house   : r => (8   + r*2  ) / 9,        // bw =(8+r*2)
    towerblk: r => (16  + r*12 ) / 22,       // bh =(16+r*12)
    villa   : r => (9   + r*3  ) / 10.5,     // bw =(9+r*3)
    keep    : r => (10  + r*5  ) / 12.5      // th =(10+r*5)
    /* stand, pitbox, hoard, wallseg, truck take no size from r */
  };

  const PLATE = {
    on    : true,
    base  : DATA.base || "assets/props/",
    rows  : DATA.props,
    _img  : Object.create(null),
    /* set true to see which props are plates and which are still vector */
    debug : false
  };

  function rec(kind){
    let r = PLATE._img[kind];
    if(r === undefined){
      if(!PLATE.rows[kind]){ PLATE._img[kind] = null; return null; }
      r = PLATE._img[kind] = { img:new Image(), ready:false, bad:false,
                               row:PLATE.rows[kind] };
      r.img.onload  = ()=>{ r.ready = true; };
      r.img.onerror = ()=>{ r.bad = true; };
      r.img.src = PLATE.base + kind + ".webp";
    }
    return (r && r.ready) ? r : null;                // loading or missing → vector
  }

  /* returns true if it drew; drawProp falls through to the vector otherwise */
  PLATE.draw = function(g, kind, x, y, u, r){
    if(!PLATE.on) return false;
    const it = rec(kind);
    if(!it) return false;
    const row = it.row;
    const vf = VARY[kind];
    const s = (u / row.k) * (vf ? vf(r == null ? 0.5 : r) : 1);
    if(!(s > 0) || !isFinite(s)) return false;
    g.drawImage(it.img, x - row.ax*s, y - row.ay*s, row.w*s, row.h*s);
    if(PLATE.debug){
      g.save();
      g.strokeStyle = "rgba(0,255,180,.9)"; g.lineWidth = 1;
      g.strokeRect(x - row.ax*s, y - row.ay*s, row.w*s, row.h*s);
      g.beginPath(); g.moveTo(x-6, y); g.lineTo(x+6, y); g.stroke();
      g.restore();
    }
    return true;
  };

  /* how many of the catalogue's kinds are baked — tests assert on this */
  PLATE.kinds = Object.keys(PLATE.rows);

  window.FPVIEW_PLATE = PLATE;
})();
