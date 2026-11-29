#!/usr/bin/env python3
"""Install the procedural HD cockpit (cockpit_hd.js) in the mobile site.

The script tag goes right after js/volo.js: the module wraps CENTURION_COCKPIT
(cockpit.js, cockpit3d.js) and reads the Free Flight state at runtime."""
from pathlib import Path
import shutil
import sys

site = Path(sys.argv[1])
src = Path(__file__).with_name("cockpit_hd.js")
shutil.copyfile(src, site / "js" / "cockpit_hd.js")
index = site / "index.html"
html = index.read_text(encoding="utf-8")
for need in ('<script src="js/cockpit.js"></script>', '<script src="js/cockpit3d.js"></script>', '<script src="js/volo.js"></script>'):
    assert need in html, f"{need} missing from index.html"
tag = '<script src="js/cockpit_hd.js"></script>'
if tag not in html:
    anchor = '<script src="js/volo.js"></script>'
    html = html.replace(anchor, anchor + "\n" + tag, 1)
    index.write_text(html, encoding="utf-8")
order = [html.index(s) for s in ('js/cockpit.js"', 'js/cockpit3d.js"', 'js/volo.js"', 'js/cockpit_hd.js"')]
assert order == sorted(order), "cockpit_hd.js must load after cockpit.js, cockpit3d.js and volo.js"
print("COCKPIT HD: procedural cockpit installed after volo.js")
