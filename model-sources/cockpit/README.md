# Optional Sketchfab arcade cockpit

Source collection: https://sketchfab.com/lm9241221/collections/cockpit-1a287f4ffeb54bcaa2e9180807a75e7e

No model has been downloaded or licensed in this change. A public collection link does not grant redistribution rights. Inspect each model's actual download/license status and obtain the original via the authorized download flow.

This feature is restricted to decorative rendering in unarmed Arcade, with generic game indicators only. It does not import operational avionics, training systems or weapon controls.

After obtaining a suitable licensed decorative asset, export a self-contained glTF 2.0 binary, with the origin at the virtual viewing point, aligned to the existing decorative shell, and remove unrelated geometry. Test the view and optimize textures and meshes before publication.

Place the approved asset at:
- model-sources/cockpit/f16-arcade.glb (maximum 20 MiB)
- model-sources/cockpit/f16-arcade.json (author, source model URL, license identifier CC0-1.0 or CC-BY-4.0, decorative: true)

Record attribution and modifications; verify the license manually before committing. The staging check validates metadata format, not legal ownership or actual permission. Missing both files leaves the existing shell unchanged. Invalid or partial input stops the build. Runtime load failure leaves the existing shell in place.

Run `python .github/cockpit/test_stage_arcade_asset.py`. A browser/mobile visual test with the actual asset and production build is mandatory before merging.

## Installed asset

`f16-arcade.glb` is the unmodified Sketchfab export "F-16 Block 50/52 + Cockpit_Progress_Preview"
by rukh (CC BY 4.0, https://sketchfab.com/3d-models/f-16-block-5052-cockpit-progress-preview-d4e750b685d14a7a977f83a99b41e979):
2,267,648 bytes, 170 meshes, 39,710 triangles, 10 embedded images, KHR_materials_specular.
Source axes: nose toward -X, +Y up, about 0.5 units wide. `.github/cockpit/arcade_asset.js` rotates it
to the engine (+Z forward), scales x2 to metres, places the pilot eye at the origin and retains the original lit materials with reduced metallic reflectance, and keeps the decorative side frame visible.
The viewing point is moved back from the partial dashboard to avoid clipping. The credit link is shown while it is in view.
