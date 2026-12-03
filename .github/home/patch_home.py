#!/usr/bin/env python3
"""Install streamlined four-choice landing screen and Trainer tool hub."""
from pathlib import Path
import sys
import subprocess
import json
import os
import re
from html import escape
root=Path(sys.argv[1] if len(sys.argv)>1 else "extracted/site")
source=Path(__file__).parent
subprocess.run(["node", str(source/"ai_academy.js")], check=True)
academy=root/"ai-academy"
academy.mkdir(exist_ok=True)
subprocess.run(["python3", str(source/"test_science_reference.py")], check=True)
report_path=academy/"science-reference.json"
cmd=["python3", str(source/"science_reference.py"), "--output", str(report_path)]
if len(sys.argv)>2:
    cmd.extend(["--telemetry", sys.argv[2]])
subprocess.run(cmd, check=True)
replay_cmd=["python3", str(source/"build_civil_replay.py"), "--output", str(academy/"civil-replay.html")]
if len(sys.argv)>2:
    replay_cmd.extend(["--telemetry", sys.argv[2]])
subprocess.run(replay_cmd, check=True)
report=json.loads(report_path.read_text(encoding="utf-8"))
assert report["production_aircraft_validated"] is False
revision=os.environ.get("GITHUB_SHA","")
assert not revision or re.fullmatch(r"[a-f0-9]{40}",revision), "Invalid release revision"
report["build_revision"]=revision or None
report_path.write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8")
civil=report["civil_data"]
if len(sys.argv)>2:
    assert civil["status"]=="PASS_WITH_DATA_WARNING", "Pinned civil data not verified"
    summary=f"Fonte civile verificata: {civil['complete_rows']} righe strutturalmente complete; {civil['malformed_rows_excluded']} riga esclusa. Validazione dinamica non eseguita."
else:
    summary="Fonte civile: controllo non eseguito in questa build."
academy_html=(source/"ai_academy.html").read_text(encoding="utf-8")
marker='<p id="science-data-status" class="metrics">Report della build non ancora generato.</p>'
assert academy_html.count(marker)==1, "Science status anchor"
academy_html=academy_html.replace(marker, '<p id="science-data-status" class="metrics">'+escape(summary)+'</p>',1)
(academy/"index.html").write_text(academy_html, encoding="utf-8")
(academy/"academy.js").write_bytes((source/"ai_academy.js").read_bytes())
(root/"js"/"home_hub.js").write_bytes((source/"home_hub.js").read_bytes())
(root/"css"/"home_hub.css").write_bytes((source/"home_hub.css").read_bytes())
test_center=(source/"test_center.js").read_text(encoding="utf-8")
release_marker="const release = null;"
assert test_center.count(release_marker)==1, "Release report marker"
release=json.dumps({"revision":revision[:12] or "locale","summary":summary},ensure_ascii=True)
(root/"js"/"test_center.js").write_text(test_center.replace(release_marker,"const release = "+release+";",1),encoding="utf-8")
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
