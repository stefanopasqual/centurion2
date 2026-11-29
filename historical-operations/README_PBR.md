# PBR preview build
Run from repo root. Requires Python 3 and Node/npm, plus network access to Poly Haven and npm.
```sh
python3 historical-operations/build_pbr.py --out /tmp/centurion-visual --quality 2k
npm install --prefix /tmp/centurion-visual --no-save --ignore-scripts three@0.180.0
mkdir -p /tmp/centurion-visual/vendor
mv /tmp/centurion-visual/node_modules/three /tmp/centurion-visual/vendor/three
rm -rf /tmp/centurion-visual/node_modules
python3 -m http.server 8080 --directory /tmp/centurion-visual
```
Open http://localhost:8080/pbr.html. This isolated build does not change live CENTURION, existing combat features, or flight physics. Build failure means no successful asset import. Check credits, model orientation/appearance, texture resolution and device performance before deployment.
