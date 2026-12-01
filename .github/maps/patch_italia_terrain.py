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
  // Platform tier from device class, memory/cores (profile) and network hints.
  function italyTerrainTier() {
    const c = CENTURION_TERRAIN.profile, con = navigator.connection || {};
    let t = c.budget === "low" ? { name: "low", budget: 30, k: 0.45 }
      : c.mobile ? (c.budget === "ultra" ? { name: "mobile-high", budget: 58, k: 0.75 } : { name: "mobile", budget: 44, k: 0.6 })
      : { name: "desktop", budget: 80, k: 1 };
    if (con.saveData || /^(slow-2g|2g)$/.test(con.effectiveType || "")) t = { name: "data-saver", budget: 24, k: 0.45 };
    else if (con.effectiveType === "3g") t = { name: t.name + "+3g", budget: Math.round(t.budget * 0.7), k: t.k };
    return t;
  }
  // [zoom, tile radius, segments, lift m, tile budget share, max AGL m]
  function italyTerrainLevels() {
    const tier = S.italyTier = italyTerrainTier(), sg = n => Math.max(24, Math.round(n * tier.k));
    S.italyGov = { t: 0, n: 0, lvl: 0, hi: 0, cool: 0, fps: 0, last: 0, start: performance.now() };
    return [[9, 2, sg(56), -50, 0.16], [11, 2, sg(64), -22, 0.2], [13, 2, sg(80), -9, 0.22],
            [15, 2, sg(80), 1.2, 0.26], [17, 2, sg(48), 2.2, 0.16, 2200]];
  }
  function italyTerrainBudget() { return (S.italyTier || italyTerrainTier()).budget; }
  // Runtime governor: measures frame rate and trades tile budget / mesh density for smoothness.
  const ITALY_STEPS = [{ scale: 1, segScale: 1, noFinest: false }, { scale: 0.75, segScale: 0.85, noFinest: false },
                       { scale: 0.55, segScale: 0.7, noFinest: true }, { scale: 0.4, segScale: 0.55, noFinest: true }];
  function italyGovernor() {
    const G = S && S.italyGov; if (!G || !S.hdTerrain || S.pausa || S.fine) { if (G) G.last = 0; return; }
    const now = performance.now(), raw = G.last ? (now - G.last) / 1000 : 0; G.last = now;
    if (!(raw > 0) || now - G.start < 8000) return;   // ignore the tile-loading burst after start
    const dt = Math.min(raw, 0.5);   // one long hitch (hidden tab) counts as a slow frame, not as the whole window
    G.t += dt; G.n++; G.cool = Math.max(0, G.cool - dt);
    if (G.t < 3) return;
    const fps = G.fps = G.n / G.t, prev = G.lvl; G.t = 0; G.n = 0;
    if (fps < 42) { if (G.lvl < ITALY_STEPS.length - 1) { G.lvl++; G.cool = 12; } G.hi = 0; }
    else if (fps > 57 && G.lvl > 0 && G.cool <= 0) { if (++G.hi >= 3) { G.lvl--; G.hi = 0; G.cool = 12; } }
    else G.hi = 0;
    if (G.lvl !== prev) S.hdTerrain.setQuality(ITALY_STEPS[G.lvl]);
  }
  function elevBase(x, z) {
''')
patch("p.setY(i, elev(p.getX(i) + m.position.x, p.getZ(i) + m.position.z));",
      "p.setY(i, italyBaseHeight(elevBase(p.getX(i) + m.position.x, p.getZ(i) + m.position.z)));")
patch("italyScenario ? (mobile() ? 16 : 24)", "italyScenario ? (CENTURION_TERRAIN.profile.budget === \"low\" ? 24 : mobile() ? 32 : 56)")
patch("altitudeAGL:()=>S&&S.pl?Math.max(0,S.pl.agl||0):10000,",
      "altitudeAGL:()=>S&&S.pl?Math.max(0,S.pl.agl||0):10000,\n      levels:italyScenario?italyTerrainLevels():undefined,\n      maxTiles:italyScenario?italyTerrainBudget():undefined,")
patch("S.t += dtR; arcadeTick(dtR);", "S.t += dtR; arcadeTick(dtR); italyGovernor();")
p.write_text(s, encoding="utf-8")
print("PASS: Italy terrain pyramid z9-z17, platform tiers, runtime governor, streamed elevation for collisions")
