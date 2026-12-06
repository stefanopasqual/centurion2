#!/usr/bin/env python3
"""Install cockpit3d.js after cockpit.js; stage optional licensed decorative Arcade asset."""
from pathlib import Path
import sys
import json
from stage_arcade_asset import stage

root = Path(sys.argv[1] if len(sys.argv) > 1 else "extracted/site")
script = Path(__file__).with_name("cockpit3d.js").read_text(encoding="utf-8")
asset = stage(root, Path(__file__).resolve().parents[2] / "model-sources" / "cockpit")
if asset:
    script += "\nwindow.CENTURION_ARCADE_ASSET = " + json.dumps(asset) + ";\n"
    script += Path(__file__).with_name("arcade_asset.js").read_text(encoding="utf-8")
(root / "js" / "cockpit3d.js").write_text(script, encoding="utf-8")
index = root / "index.html"
html = index.read_text(encoding="utf-8")
anchor, tag = '<script src="js/cockpit.js"></script>', '<script src="js/cockpit3d.js"></script>'
if tag not in html:
    if anchor not in html:
        raise RuntimeError("cockpit.js script tag missing: run patch_cockpit.py first")
    html = html.replace(anchor, anchor + "\n" + tag, 1)
    index.write_text(html, encoding="utf-8")
print("CENTURION2 cockpit3d: clean cockpit and helmet overlays")
