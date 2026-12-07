/* Optional licensed, decorative GLB for unarmed F16 Arcade. */
(() => {
  const C = window.CENTURION_COCKPIT, asset = window.CENTURION_ARCADE_ASSET;
  if (!asset || !C?.arcadeShell || !C.disposeArcadeShell) return;
  const fallback = C.arcadeShell, disposeFallback = C.disposeArcadeShell;
  const states = new WeakMap();
  function dispose(model) {
    const geometries = new Set(), materials = new Set(), textures = new Set();
    model.traverse(o => {
      if (o.geometry) geometries.add(o.geometry);
      if (o.material) for (const m of [].concat(o.material)) materials.add(m);
    });
    for (const m of materials) {
      for (const v of Object.values(m)) if (v?.isTexture) textures.add(v);
      m.dispose();
    }
    for (const t of textures) t.dispose();
    for (const g of geometries) g.dispose();
  }
  // Sketchfab F-16 cockpit: nose toward -X, +Y up, ~0.5 units wide, pilot eye near (1.30,1.12,0.857).
  // Engine: forward +Z, up +Y, metres. Rotate, scale to metres and put the pilot eye at the origin.
  // Move the virtual viewing point back from the decorative panel to avoid intersecting its meshes.
  const SCALE = 2, EYE = [1.48, 1.23, 0.857];
  function fit(model) {
    if (model.scale?.setScalar) model.scale.setScalar(SCALE);
    if (model.rotation) model.rotation.y = Math.PI / 2;
    if (model.position?.set) model.position.set(-SCALE * EYE[2], -SCALE * EYE[1], SCALE * EYE[0]);
    // Retain the source normals, textures, and lighting response. The scene
    // has no environment map, so limit metallic reflectance and lift pure black.
    const seen = new Set();
    model.traverse(o => {
      for (const m of [].concat(o.material || [])) {
        if (seen.has(m)) continue;
        seen.add(m);
        if (typeof m.metalness === 'number') m.metalness = Math.min(m.metalness, 0.18);
        if (!m.transparent && typeof m.roughness === 'number') m.roughness = Math.max(m.roughness, 0.48);
        if (!m.transparent && !m.map && m.color) {
          m.color.r = Math.max(m.color.r, 0.018);
          m.color.g = Math.max(m.color.g, 0.018);
          m.color.b = Math.max(m.color.b, 0.018);
        }
        if (m.transparent) m.depthWrite = false;
        m.needsUpdate = true;
      }
    });
  }
  C.arcadeShell = function(world, active, eye, attitude, readings) {
    if (!world) return;
    let state = states.get(world);
    if (!active) {
      if (state) { if (state.model) state.model.visible = false; if (state.credit) state.credit.hidden = true; }
      return fallback.call(C, world, false);
    }
    if (!state && typeof THREE.GLTFLoader === 'function') {
      state = {}; states.set(world, state);
      try { new THREE.GLTFLoader().load(asset.file, gltf => {
        const model = gltf?.scene;
        if (!model || typeof model.traverse !== 'function') return;
        let hasGeometry = false;
        model.traverse(o => { if (o.geometry) hasGeometry = true; });
        if (!hasGeometry) { dispose(model); return; }
        if (states.get(world) !== state) { dispose(model); return; }
        fit(model);
        state.model = new THREE.Group(); state.model.add(model);
        state.model.visible = false; world.add(state.model);
        const credit = document.createElement('a');
        credit.textContent = asset.author + ' / ' + asset.license + ' / Sketchfab';
        credit.href = asset.source; credit.target = '_blank'; credit.rel = 'noopener noreferrer';
        credit.style.cssText = 'position:fixed;bottom:2px;left:50%;transform:translateX(-50%);z-index:10000;font:10px sans-serif;color:white;background:#202020;padding:2px 6px;max-width:90%;text-align:center';
        credit.hidden = true; document.body.appendChild(credit); state.credit = credit;
      }, undefined, () => { /* Keep the existing cabin if loading fails. */ });
      } catch (_) { /* Synchronous loader failure: keep the existing cabin. */ }
    }
    if (!state?.model) return fallback.call(C, world, true, eye, attitude, readings);
    // The source is a partial panel, not a full cabin: retain only the surrounding frame.
    fallback.call(C, world, true, eye, attitude, readings, true);
    state.model.position.copy(eye); state.model.quaternion.copy(attitude);
    state.model.visible = true; state.credit.hidden = false;
  };
  C.disposeArcadeShell = function(world) {
    const state = states.get(world); states.delete(world);
    if (state?.model) { world.remove(state.model); dispose(state.model); }
    if (state?.credit) state.credit.remove();
    return disposeFallback.call(C, world);
  };
})();
