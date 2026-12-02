#!/usr/bin/env python3
"""Install streamlined four-choice landing screen and Trainer tool hub."""
from pathlib import Path
import sys
import subprocess
root=Path(sys.argv[1] if len(sys.argv)>1 else "extracted/site")
source=Path(__file__).parent
subprocess.run(["node", str(source/"ai_academy.js")], check=True)
academy=root/"ai-academy"
academy.mkdir(exist_ok=True)
(academy/"index.html").write_bytes((source/"ai_academy.html").read_bytes())
(academy/"academy.js").write_bytes((source/"ai_academy.js").read_bytes())
subprocess.run(["python3", str(source/"science_reference.py"), "--output", str(academy/"science-reference.json")], check=True)
(root/"js"/"home_hub.js").write_bytes((source/"home_hub.js").read_bytes())
(root/"css"/"home_hub.css").write_bytes((source/"home_hub.css").read_bytes())
(root/"js"/"test_center.js").write_bytes((source/"test_center.js").read_bytes())
(root/"js"/"italia_fleet.js").write_bytes((source/"italia_fleet.js").read_bytes())
(root/"js"/"italia_hd.js").write_bytes((source/"italia_hd.js").read_bytes())
(root/"css"/"test_center.css").write_bytes((source/"test_center.css").read_bytes())
subprocess.run(["node", "--test", str(source/"test_center.test.cjs"), str(source/"italia_hd.test.cjs")], check=True)
index=root/"index.html"
html=index.read_text(encoding="utf-8")
css='<link rel="stylesheet" href="css/home_hub.css">'
js='<script src="js/home_hub.js"></script>'
if css not in html:
    assert '</head>' in html, "Missing document head"
    html=html.replace('</head>',css+'\n</head>',1)
if js not in html:
    assert '</body>' in html, "Missing closing body"
    html=html.replace('</body>',js+'\n</body>',1)
for marker, anchor in (
    ('<link rel="stylesheet" href="css/test_center.css">','</head>'),
    ('<script src="js/test_center.js"></script>','</body>'),
    ('<script src="js/italia_fleet.js"></script>','</body>'),
    ('<script src="js/italia_hd.js"></script>','</body>'),
):
    if marker not in html:
        assert html.count(anchor)==1, anchor
        html=html.replace(anchor,marker+'\n'+anchor,1)
for role in ('data-role="TRAINER"','data-role="BLUE"','data-role="RED"'):
    assert role in html,role
for button in ('btn-volo-splash','btn-demo-splash','btn-tour-splash','btn-missioni-splash','btn-installa','splash-multi'):
    assert button in html,button
index.write_text(html,encoding="utf-8")
print("CENTURION HOME: four home choices; remaining functions in Trainer")
