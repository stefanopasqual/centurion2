#!/usr/bin/env python3
"""Italia HD/Arcade: maximum terrain detail and relief.

Runs after patch_italia_native.py / patch_italia_arcade.py. Uses the existing
streaming terrain (real Terrarium DEM + Esri imagery) with a five-level
pyramid (zoom 9/11/13/15/17) instead of the 3-level one meant for 100 km maps,
makes the country-wide base mesh finer and slightly sunk under the streamed
tiles, and lets flight collisions/AGL read the streamed high-resolution
elevation instead of the 1.2 km base grid.
"""
from pathlib import Path
import sys

root = Path(sys.argv[1])
p = root / "js" / "volo.js"
s = p.read_text(encoding="utf-8")
if "italyTerrainLevels" in s:
    raise RuntimeError("Italy terrain patch already applied")
if "// ITALIA_NATIVE_BEGIN" not in s:
    raise RuntimeError("Italy native patch must be applied first")


def patch(old, new):
    global s
    if s.count(old) != 1:
        raise RuntimeError("Italy terrain anchor mismatch (%d): %s" % (s.count(old), old[:120]))
    s = s.replace(old, new, 1)


patch("  function elev(x, z) {\n",
      r'''  // Italia: streamed high-resolution elevation wins over the 1.2 km country-wide base grid.
  function elev(x, z) {
    if (italyScenario && S && S.hdTerrain) { const h = S.hdTerrain.heightAt(x, z); if (Number.isFinite(h)) return Math.max(0, h); }
    return elevBase(x, z);
  }
  // The coarse base mesh only shows beyond the streamed tiles; keep it just under them.
  function italyBaseHeight(h) { return italyScenario ? h - Math.min(120, h * 0.25) : h; }
  // [zoom, tile radius, segments, lift m, tile budget share, max AGL m]
  function italyTerrainLevels() {
    const k = CENTURION_TERRAIN.profile.mobile ? 0.6 : 1, sg = n => Math.max(24, Math.round(n * k));
    return [[9, 2, sg(56), -50, 0.16], [11, 2, sg(64), -22, 0.2], [13, 2, sg(80), -9, 0.22],
            [15, 2, sg(80), 1.2, 0.26], [17, 2, sg(48), 2.2, 0.16, 2200]];
  }
  function italyTerrainBudget() {
    const c = CENTURION_TERRAIN.profile;
    return c.budget === "low" ? 30 : c.mobile ? (c.budget === "ultra" ? 58 : 44) : 80;
  }
  function elevBase(x, z) {
''')
patch("p.setY(i, elev(p.getX(i) + m.position.x, p.getZ(i) + m.position.z));",
      "p.setY(i, italyBaseHeight(elevBase(p.getX(i) + m.position.x, p.getZ(i) + m.position.z)));")
patch("italyScenario ? (mobile() ? 16 : 24)", "italyScenario ? (mobile() ? 32 : 56)")
patch("altitudeAGL:()=>S&&S.pl?Math.max(0,S.pl.agl||0):10000,",
      "altitudeAGL:()=>S&&S.pl?Math.max(0,S.pl.agl||0):10000,\n      levels:italyScenario?italyTerrainLevels():undefined,\n      maxTiles:italyScenario?italyTerrainBudget():undefined,")
p.write_text(s, encoding="utf-8")
print("PASS: Italy terrain pyramid z9-z17, finer base mesh, streamed elevation for collisions")
