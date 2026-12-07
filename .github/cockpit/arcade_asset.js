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
  const SCALE = 2, EYE = [1.38, 1.20, 0.857], BRIGHT = 0.9;
  function fit(model) {
    if (model.scale?.setScalar) model.scale.setScalar(SCALE);
    if (model.rotation) model.rotation.y = Math.PI / 2;
    if (model.position?.set) model.position.set(-SCALE * EYE[2], -SCALE * EYE[1], SCALE * EYE[0]);
    // The game has no environment map: PBR metal renders black, so use lit-free albedo, dimmed to a cabin tone.
    if (typeof THREE.MeshBasicMaterial !== 'function') return;
    const swap = new Map();
    model.traverse(o => {
      if (!o.material) return;
      const list = [].concat(o.material).map(m => {
        if (!swap.has(m)) {
          const b = new THREE.MeshBasicMaterial({
            map: m.map || null, color: m.color ? m.color.clone().multiplyScalar(BRIGHT) : 0x999999,
            side: THREE.DoubleSide, transparent: !!m.transparent, opacity: m.opacity ?? 1,
            alphaTest: m.alphaTest || 0, depthWrite: m.depthWrite !== false });
          if (m.emissiveMap) { b.map = b.map || m.emissiveMap; }
          swap.set(m, b); m.dispose();
        }
        return swap.get(m);
      });
      o.material = Array.isArray(o.material) ? list : list[0];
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
    fallback.call(C, world, false);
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
