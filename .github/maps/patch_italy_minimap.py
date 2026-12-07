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
    if (!italyScenario || !S || !S.pl || S.menu || S.fine || S.pausa || !S.pl.vivo) {
      if (italyMinimap) italyMinimap.update(null);
      return;
    }
    const M = window.CENTURION_ITALY_MINIMAP;
    if (!M) return;
    const P = S.pl, geo = M.worldToGeo(P.pos.x, P.pos.z, TERRA.lat0, TERRA.lon0);
    if (!geo) return;
    if (!italyMinimap) italyMinimap = M.makeMap(ov);
    const fwd = V3(0,0,1).applyQuaternion(P.Q);
    italyMinimap.update({...geo,heading:Math.atan2(fwd.x,-fwd.z)*R2D});
  }
  // ITALIA_MINIMAP_END
'''
patch("  function aggiornaUi() {", helper + "  function aggiornaUi() { syncItalyMinimap();")
patch("function distruggiScena() {", "function distruggiScena() { if (italyMinimap) { italyMinimap.remove(); italyMinimap = null; }")
p.write_text(s, encoding="utf-8")
(root / "js" / "italy_minimap.js").write_text(Path(__file__).with_name("italy_minimap.js").read_text(encoding="utf-8"), encoding="utf-8")
index = root / "index.html"
html = index.read_text(encoding="utf-8")
if html.count("</head>") != 1:
    raise RuntimeError("Missing HTML head")
style = """<style id="italy-minimap-style">
#vl-italy-minimap{position:absolute;top:56px;right:max(8px,env(safe-area-inset-right));z-index:12;width:min(180px,23vw);color:#eaf4f5;background:rgba(12,26,34,.93);border:1px solid #718894;border-radius:8px;overflow:hidden;font:11px system-ui,sans-serif;pointer-events:auto;box-shadow:0 3px 14px #0006;touch-action:manipulation}
#vl-italy-minimap[hidden],#volo:not(.vl-italia) #vl-italy-minimap,#volo.verticale #vl-italy-minimap{display:none!important}
#vl-italy-minimap.expanded{width:min(310px,40vw)}
#vl-italy-minimap button{display:flex;justify-content:space-between;width:100%;border:0;background:#172e3b;color:white;padding:7px 8px;font:700 10px system-ui;cursor:pointer}
#vl-italy-minimap canvas{display:block;width:100%;height:auto;aspect-ratio:1.55}
#vl-italy-minimap.expanded canvas{aspect-ratio:1.15;max-height:42vh}
#vl-italy-minimap .im-location{font-weight:700;padding:4px 6px 1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#vl-italy-minimap .im-coords{padding:1px 6px;font-size:10px;font-variant-numeric:tabular-nums;white-space:nowrap}
#vl-italy-minimap .im-credit{display:block;text-align:right;color:#bbcbd1;font-size:9px;padding:1px 6px 4px}
@media (max-height:430px){#vl-italy-minimap{top:48px;width:min(148px,23vw)}#vl-italy-minimap.expanded{width:min(248px,38vw)}#vl-italy-minimap button{padding:5px 6px}}
</style>
<script src="js/italy_minimap.js"></script>
"""
index.write_text(html.replace("</head>",style + "</head>",1),encoding="utf-8")
print("PASS: shared Italy minimap staged; simulated coordinates only")
