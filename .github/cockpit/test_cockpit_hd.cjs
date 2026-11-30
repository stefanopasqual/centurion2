// Static checks for cockpit_hd.js: syntax, fleet coverage, overlay pass, safety switch.
const fs = require("fs"), path = require("path"), assert = require("assert/strict");
const site = process.argv[2];
const hd = fs.readFileSync(path.join(__dirname, "cockpit_hd.js"), "utf8");
new Function(hd); // syntax
const layouts = [...hd.matchAll(/^\s{4}([A-Z0-9]+):\s*\{[^\n]*label:/gm)].map(m => m[1]);
for (const t of ["F16", "F15", "F2000", "F22", "SU35", "SU57", "EA18", "F14", "A10", "C130J", "A380", "KC30", "E7", "UH60"]) assert.ok(layouts.includes(t), "missing layout " + t);
assert.match(hd, /const SKIP = \/\^\(MQ9\|GERAN2\|UAV\|QUAD\)\/i/, "drones must keep their own camera");
assert.match(hd, /renderer\.clearDepth\(\); renderer\.render\(hdScene, hdCam\)/, "cockpit must render in its own pass");
assert.match(hd, /centurion_cockpit_hd/, "runtime switch missing");
assert.match(hd, /convertSRGBToLinear/, "colour management missing");
if (site) {
  const volo = fs.readFileSync(path.join(site, "js", "volo.js"), "utf8");
  const fleet = [...volo.matchAll(/^\s{4}([A-Z0-9]+):\s*\{\s*nome/gm)].map(m => m[1]).filter(k => !/^(AIM|AGM|GUN|R7|SA)/.test(k));
  const uncovered = fleet.filter(k => !layouts.includes(k) && !/^(MQ9|GERAN2|UAV|QUAD)/.test(k));
  assert.deepEqual(uncovered, [], "aircraft without HD cockpit: " + uncovered.join(","));
  assert.match(volo, /get camera\(\) \{ return camera; \}/, "VOLO._int.camera required");
  const idx = fs.readFileSync(path.join(site, "index.html"), "utf8");
  assert.ok(idx.indexOf('js/cockpit_hd.js"') > idx.indexOf('js/volo.js"'), "load order");
}
console.log("PASS cockpit HD: " + layouts.length + " cockpit layouts, overlay pass, colour management, drones excluded");
