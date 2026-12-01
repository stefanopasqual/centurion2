// Unit test for the Italia terrain platform tiers and runtime governor (extracted from patch_italia_terrain.py).
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "patch_italia_terrain.py"), "utf8");
const a = src.indexOf("  function italyTerrainTier() {"), b = src.indexOf("  function elevBase(x, z) {");
assert.ok(a > 0 && b > a, "terrain helpers not found in patch");
const js = src.slice(a, b);

function sandbox(profile, connection) {
  let now = 0;
  const calls = [];
  const ctx = {
    CENTURION_TERRAIN: { profile }, navigator: { connection }, performance: { now: () => now },
    S: { pausa: false, fine: false, hdTerrain: { setQuality: q => calls.push(q) } },
  };
  vm.createContext(ctx); vm.runInContext(js + "\nthis.api={italyTerrainTier,italyTerrainLevels,italyTerrainBudget,italyGovernor};", ctx);
  return { ctx, calls, tick(seconds, fps) { const n = Math.round(seconds * fps); for (let i = 0; i < n; i++) { now += 1000 / fps; ctx.api.italyGovernor(); } } };
}

const tiers = [
  [{ budget: "low", mobile: true }, undefined, "low", 30],
  [{ budget: "balanced", mobile: true }, undefined, "mobile", 44],
  [{ budget: "ultra", mobile: true }, undefined, "mobile-high", 58],
  [{ budget: "balanced", mobile: false }, undefined, "desktop", 80],
  [{ budget: "ultra", mobile: false }, { saveData: true }, "data-saver", 24],
  [{ budget: "ultra", mobile: false }, { effectiveType: "3g" }, "desktop+3g", 56],
];
for (const [profile, con, name, budget] of tiers) {
  const t = sandbox(profile, con).ctx.api.italyTerrainTier();
  assert.equal(t.name, name); assert.equal(t.budget, budget);
}

{ // levels follow the tier and every LOD keeps a sane mesh density
  const s = sandbox({ budget: "balanced", mobile: false });
  const levels = s.ctx.api.italyTerrainLevels();
  assert.equal(levels.map(l => l[0]).join(","), "9,11,13,15,17");
  assert.ok(levels.every(l => l[2] >= 24));
  assert.equal(s.ctx.api.italyTerrainBudget(), 80);
  assert.ok(Math.abs(levels.reduce((x, l) => x + l[4], 0) - 1) < 1e-9);
}

{ // sustained slow frames step quality down to the floor; the tile-loading burst after start is ignored
  const s = sandbox({ budget: "ultra", mobile: false }); s.ctx.api.italyTerrainLevels();
  s.tick(7, 10); assert.equal(s.calls.length, 0, "first 8 s must not adapt");
  s.tick(40, 10);
  assert.ok(s.calls.length >= 3, "slow device should degrade");
  const last = s.calls.at(-1); assert.equal(last.scale, 0.4); assert.equal(last.noFinest, true);
  assert.equal(s.ctx.S.italyGov.lvl, 3);
}

{ // smooth 60 fps never degrades; recovery restores quality step by step after the cooldown
  const s = sandbox({ budget: "ultra", mobile: false }); s.ctx.api.italyTerrainLevels();
  s.tick(30, 60); assert.equal(s.calls.length, 0);
  s.tick(30, 10); assert.equal(s.ctx.S.italyGov.lvl, 3);
  const downs = s.calls.length;
  s.tick(120, 60);
  assert.equal(s.ctx.S.italyGov.lvl, 0, "quality should recover at 60 fps");
  assert.ok(s.calls.length > downs); assert.equal(s.calls.at(-1).scale, 1);
}

{ // paused or finished flights never touch quality
  const s = sandbox({ budget: "ultra", mobile: false }); s.ctx.api.italyTerrainLevels();
  s.ctx.S.pausa = true; s.tick(60, 5); assert.equal(s.calls.length, 0);
}
console.log("PASS: Italia terrain platform tiers and runtime governor");
