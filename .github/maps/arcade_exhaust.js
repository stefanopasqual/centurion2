// Italia Arcade only. Nozzle groups point down local -Z.
// Sample the already rendered scene in a small tile, never render the world twice.
function makeArcadeExhaust(T, mobile=false) {
  const screen = new T.Vector2(), origin = new T.Vector2();
  const centre = new T.Vector3(), scratch = new T.Vector3();
  const jets = [];
  let model, light;
  function clear() {
    for (const mesh of jets) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.uniforms.frame.value?.dispose();
      mesh.material.dispose();
    }
    jets.length = 0;
    if (light) { light.removeFromParent(); light.dispose?.(); }
    light = model = null;
  }

  function makeTile(size) {
    const tile = new T.FramebufferTexture(size, size);
    tile.minFilter = tile.magFilter = T.LinearFilter;
    tile.generateMipmaps = false;
    return tile;
  }

  function attach(nozzle) {
    const uniforms = {
      tileSize:{value:0},
      frame: {value:null}, offsetPx:{value:new T.Vector2()},
      time:{value:0}, strength:{value:0}, ready:{value:0}
    };
    const material = new T.ShaderMaterial({
      uniforms, transparent:true, depthWrite:false, toneMapped:false,
      vertexShader:`
        #include <common>
        #include <logdepthbuf_pars_vertex>
        varying vec3 local;
        void main(){
          local = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader:`
        #include <logdepthbuf_pars_fragment>
        varying vec3 local;
        uniform sampler2D frame;
        uniform vec2 offsetPx;
        uniform float time, strength, ready, tileSize;
        void main(){
          #include <logdepthbuf_fragment>
          vec2 uv = (gl_FragCoord.xy-offsetPx)/tileSize;
          vec2 border = min(uv, 1.-uv);
          float fade = smoothstep(.015,.16,min(border.x,border.y));
          if (ready<.5 || fade<=0.) discard;
          float d = -local.z;
          float wave = d*38. - time*13.;
          vec2 shift = vec2(sin(wave+local.y*6.), cos(wave*.73+local.x*7.));
          shift += .48*sin(local.yx*12.+wave*1.83);
          float mask = smoothstep(0.,.09,d)*(1.-smoothstep(.21,1.,d));
          vec3 rgb = texture2D(frame,uv+shift*(2.1/tileSize)*strength).rgb;
          gl_FragColor = vec4(rgb,fade*mask*.82);
        }`
    });
    const geometry = new T.CylinderGeometry(.34,1,1,16,1,true);
    geometry.translate(0,-.5,0);
    geometry.rotateX(Math.PI/2);
    const mesh = new T.Mesh(geometry,material);
    mesh.name = 'arcade_heat';
    mesh.renderOrder = 20;
    mesh.onBeforeRender = (renderer, scene, camera) => {
      uniforms.ready.value = 0;
      material.uniformsNeedUpdate = true;
      const size = uniforms.tileSize.value;
      if (!mesh.visible || !size || renderer.getRenderTarget() || renderer.xr?.isPresenting) return;
      renderer.getDrawingBufferSize(screen);
      if (Math.min(screen.x,screen.y)<size) return;
      centre.set(0,0,-.32).applyMatrix4(mesh.matrixWorld).project(camera);
      if (Math.abs(centre.z)>1 || Math.abs(centre.x)>1.2 || Math.abs(centre.y)>1.2) return;
      // Skip the framebuffer read when even the widest section is subpixel.
      scratch.set(1,0,-.32).applyMatrix4(mesh.matrixWorld).project(camera);
      const dx=(scratch.x-centre.x)*screen.x, dy=(scratch.y-centre.y)*screen.y;
      scratch.set(0,1,-.32).applyMatrix4(mesh.matrixWorld).project(camera);
      const ex=(scratch.x-centre.x)*screen.x, ey=(scratch.y-centre.y)*screen.y;
      if (Math.max(dx*dx+dy*dy,ex*ex+ey*ey)<4) return;
      if (uniforms.frame.value?.image.width !== size) {
        uniforms.frame.value?.dispose();
        uniforms.frame.value = makeTile(size);
      }
      const tile = uniforms.frame.value;
      origin.set((centre.x+1)*screen.x/2-size/2,(centre.y+1)*screen.y/2-size/2);
      origin.x = Math.max(0,Math.min(screen.x-size,Math.floor(origin.x)));
      origin.y = Math.max(0,Math.min(screen.y-size,Math.floor(origin.y)));
      uniforms.offsetPx.value.copy(origin);
      if (Number(T.REVISION)>=165) renderer.copyFramebufferToTexture(tile,origin);
      else renderer.copyFramebufferToTexture(origin,tile);
      uniforms.ready.value = 1;
    };
    nozzle.add(mesh);
    jets.push(mesh);
  }

  function update(scene, state) {
    const p = state?.pl;
    const next = p?.obj?.userData.mdl || p?.obj?.children[0]?.children[0];
    if (model !== next) clear();
    if (!next || p.A?.rotorcraft || !T.FramebufferTexture) return;
    if (!model) {
      model = next;
      const nozzles = [];
      model.traverse(o => { if (o.userData.postbruciatore) nozzles.push(o); });
      if (!nozzles.length) return;
      nozzles.slice(0,4).forEach(attach);
      light = new T.PointLight(0xff823e,0,24,2);
      scene.add(light);
    }
    if (!light) return;
    const active = p.vivo && p.fuel>0 && state.cam!=='cockpit' && p.obj.visible;
    // Reuse the terrain governor's hysteresis. Keep engine glow at every tier.
    const level = state.italyGov?.lvl || 0;
    const size = level >= 3 ? 0 : level >= 2 ? 128 : mobile || level === 1 ? 192 : 256;
    const ab = Math.min(1,Math.max(0,p.ab||0));
    const power = .45*Math.min(1,Math.max(0,p.spinta||0))+.55*ab;
    light.intensity = active ? ab*ab*(state.cfg?.ora==='notte'?4:1.6) : 0;
    light.position.set(0,0,0);
    for (const mesh of jets) {
      const nozzle = mesh.parent;
      const radius = nozzle.userData.pb_rx || .4;
      mesh.visible = !!active && power>.06 && size>0;
      mesh.material.uniforms.tileSize.value = size;
      mesh.scale.set(radius*2.7,radius*2.7,radius*(10+14*power));
      mesh.material.uniforms.time.value = state.t%1000;
      mesh.material.uniforms.strength.value = power;
      if (light.intensity) light.position.add(nozzle.localToWorld(scratch.set(0,0,-radius*4)));
    }
    if (light.intensity) light.position.multiplyScalar(1/jets.length);
  }
  return {update, clear};
}
