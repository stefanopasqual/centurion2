#!/usr/bin/env python3
"""Stage the lightweight map for both unarmed Italy modes, without new network services."""
from pathlib import Path
import sys

root = Path(sys.argv[1])
p = root / "js" / "volo.js"
s = p.read_text(encoding="utf-8")
if "// ITALIA_NATIVE_BEGIN" not in s or "// ITALIA_ARCADE_BEGIN" not in s:
    raise RuntimeError("Run after Italy native and arcade patches")
if "// ITALIA_MINIMAP_BEGIN" in s:
    raise RuntimeError("Italy minimap already installed")

def patch(old, new):
    global s
    if s.count(old) != 1:
        raise RuntimeError("Italy minimap anchor mismatch: " + old)
    s = s.replace(old, new, 1)

helper = '''
  // ITALIA_MINIMAP_BEGIN
  let italyMinimap = null;
  function syncItalyMinimap() {
    // Shared by both unarmed recreational Italy modes; never use device location.
    if (!italyScenario || !S || !S.pl || S.menu || S.fine || !S.pl.vivo) {
      if (italyMinimap) italyMinimap.update(null);
      return;
    }
    const M = window.CENTURION_ITALY_MINIMAP;
    if (!M) return;
    const P = S.pl, geo = M.worldToGeo(P.pos.x, P.pos.z, TERRA.lat0, TERRA.lon0);
    if (!geo) { if (italyMinimap) italyMinimap.update(null); return; }
    if (!italyMinimap) italyMinimap = M.makeMap(ov);
    const fwd = V3(0,0,1).applyQuaternion(P.Q);
    italyMinimap.update({...geo,heading:Math.atan2(fwd.x,-fwd.z)*R2D});
  }
  // ITALIA_MINIMAP_END
'''
patch("  function disegnaHud() { disegnaHudBase(); arcadeHud(); }",
      helper + "  function disegnaHud() { syncItalyMinimap(); disegnaHudBase(); arcadeHud(); }")
patch("function distruggiScena() {", "function distruggiScena() { if (italyMinimap) { italyMinimap.remove(); italyMinimap = null; }")
p.write_text(s, encoding="utf-8")
(root / "js" / "italy_minimap.js").write_text(Path(__file__).with_name("italy_minimap.js").read_text(encoding="utf-8"), encoding="utf-8")
index = root / "index.html"
html = index.read_text(encoding="utf-8")
if html.count("</head>") != 1:
    raise RuntimeError("Missing HTML head")
style = """<style id="italy-minimap-style">
#volo #vl-italy-minimap{position:absolute;top:56px;right:max(8px,env(safe-area-inset-right));z-index:10000;width:clamp(132px,23vw,180px);color:#eaf4f5;background:rgba(12,26,34,.93);border:1px solid #718894;border-radius:8px;overflow:hidden;font:11px system-ui,sans-serif;pointer-events:auto!important;box-shadow:0 3px 14px #0006;touch-action:manipulation!important;cursor:pointer}
#volo #vl-italy-minimap[hidden],#volo:has(#vl-menu:not(.hidden)) #vl-italy-minimap,#volo.verticale #vl-italy-minimap{display:none!important}
#volo #vl-italy-minimap.expanded{width:min(310px,40vw)}
#volo #vl-italy-minimap button{display:flex!important;position:relative!important;justify-content:space-between;width:100%;border:0;background:#172e3b;color:white;padding:7px 8px;min-height:32px;font:700 10px system-ui;cursor:pointer;pointer-events:auto!important;touch-action:manipulation!important}
#volo #vl-italy-minimap canvas{display:block!important;position:relative!important;inset:auto!important;width:100%!important;height:108px!important;max-width:100%;pointer-events:none!important}
#volo #vl-italy-minimap.expanded canvas{height:min(240px,42vh)!important}
#vl-italy-minimap .im-location{font-weight:700;padding:4px 6px 1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#vl-italy-minimap .im-coords{padding:1px 6px;font-size:10px;font-variant-numeric:tabular-nums;white-space:nowrap}
#vl-italy-minimap .im-credit{display:block;text-align:right;color:#bbcbd1;font-size:9px;padding:1px 6px 4px}
@media (max-height:430px){#volo #vl-italy-minimap{top:48px;width:clamp(124px,23vw,148px)}#volo #vl-italy-minimap canvas{height:84px!important}#volo #vl-italy-minimap.expanded canvas{height:min(180px,42vh)!important}#volo #vl-italy-minimap.expanded{width:min(248px,38vw)}#volo #vl-italy-minimap button{padding:5px 6px}}
</style>
<script src="js/italy_minimap.js"></script>
"""
index.write_text(html.replace("</head>",style + "</head>",1),encoding="utf-8")
print("PASS: shared Italy minimap staged; simulated coordinates only")
