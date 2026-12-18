// One transient ground impact. All positions are relative to the contact point.
function makeArcadeImpact(T, scene, pos, scale, height, mobile) {
  const root = new T.Group();
  root.name = 'arcade_impact';
  root.position.copy(pos);
  const age = {value:0};
  const vertexShader = `
    #include <common>
    #include <logdepthbuf_pars_vertex>
    varying vec3 local;
    void main() {
      local = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      #include <logdepthbuf_vertex>
    }`;
  const header = `
    #include <logdepthbuf_pars_fragment>
    varying vec3 local;
    uniform float t;
    float hash3(vec3 p){
      p = fract(p*.1031);
      p += dot(p,p.yzx+33.33);
      return fract((p.x+p.y)*p.z);
    }
    float noise3(vec3 p){
      vec3 i=floor(p), f=fract(p);
      f=f*f*(3.-2.*f);
      vec3 a=vec3(1.,0.,0.);
      return mix(mix(mix(hash3(i),hash3(i+a),f.x),
                     mix(hash3(i+a.yxz),hash3(i+a+a.yxz),f.x),f.y),
                 mix(mix(hash3(i+a.yzx),hash3(i+a+a.yzx),f.x),
                     mix(hash3(i+a.yxz+a.yzx),hash3(i+1.),f.x),f.y),f.z);
    }`;
  function mesh(geometry, fragment, extra) {
    const material = new T.ShaderMaterial({
      vertexShader, fragmentShader:header+fragment, uniforms:{t:age,...extra},
      transparent:true, depthWrite:false, toneMapped:false
    });
    const m = new T.Mesh(geometry,material);
    root.add(m);
    return m;
  }

  // Pre-sample the terrain once. The expanding front travels over this fixed mesh.
  const radius = 105*scale, n = mobile ? 16 : 28;
  const ground = new T.PlaneGeometry(radius*2,radius*2,n,n);
  ground.rotateX(-Math.PI/2);
  const xyz = ground.attributes.position;
  for (let i=0;i<xyz.count;i++) {
    const y = height(pos.x+xyz.getX(i),pos.z+xyz.getZ(i));
    xyz.setY(i,Number.isFinite(y) ? y-pos.y+1.6 : 1.6);
  }
  ground.computeBoundingSphere();
  const dust = mesh(ground,`
    uniform float radius;
    void main(){
      #include <logdepthbuf_fragment>
      vec2 p=local.xz/radius;
      float r=length(p);
      float front=.84*(1.-exp(-1.85*t));
      if(r>front+.16) discard;
      float cloud=noise3(vec3(p*12.,t*.82));
      float edge=r-front+.12*(cloud-.5);
      float opacity=smoothstep(-.35,0.,edge)*(1.-smoothstep(0.,.10,edge));
      opacity*=smoothstep(0.,.18,t)*(1.-smoothstep(.75,2.7,t));
      gl_FragColor=vec4(mix(vec3(.39,.30,.23),vec3(.86,.78,.64),cloud),
                        opacity*(.25+.49*cloud));
    }`,{radius:{value:radius}});
  dust.material.side=T.DoubleSide;
  dust.material.forceSinglePass=true;

  // Analytic ray/sphere interval, accumulated front to back in one draw.
  const eye = new T.Vector3();
  const smoke = mesh(new T.SphereGeometry(1,24,16),`
    uniform vec3 eye;
    void main(){
      #include <logdepthbuf_fragment>
      vec3 ray=normalize(local-eye);
      float b=dot(eye,ray);
      float h=sqrt(max(0.,b*b-dot(eye,eye)+1.));
      float start=max(0.,-b-h);
      const int count=${mobile?12:24};
      float stepLen=(-b+h-start)/float(count);
      vec4 sum=vec4(0.);
      for(int i=0;i<count;i++){
        vec3 p=eye+ray*(start+(float(i)+.5)*stepLen);
        vec3 q=p*3.6-vec3(.35,1.3,0.)*t;
        float turb=.70*noise3(q)+.30*noise3(2.4*q+3.);
        float d=length(p*vec3(1.,1.13,1.))+.55*(turb-.5);
        float density=1.-smoothstep(.47,.78,d);
        float hot=(1.-smoothstep(.12,1.55,t+.6*p.y))*(1.-smoothstep(.24,.74,d));
        vec3 ash=mix(vec3(.12,.11,.115),vec3(.74,.73,.71),
                     clamp(.35+.56*p.y+.4*turb-.25*p.x,0.,1.));
        vec3 fire=mix(vec3(1.,.22,.025),vec3(1.,.96,.68),smoothstep(.18,.93,hot));
        vec3 col=mix(ash,fire,smoothstep(.01,.32,hot));
        float a=1.-exp(-density*stepLen*5.);
        sum+=(1.-sum.a)*vec4(col*a,a);
        if(sum.a>.985) break;
      }
      gl_FragColor=vec4(sum.rgb/max(sum.a,.001),sum.a*(1.-smoothstep(1.7,2.8,t)));
    }`,{eye:{value:eye}});
  smoke.renderOrder=2;
  smoke.onBeforeRender=(_,world,camera)=>{
    camera.getWorldPosition(eye);
    smoke.worldToLocal(eye);
    smoke.material.uniformsNeedUpdate=true;
  };
  let done=false;
  function clear(){
    if(done) return;
    done=true;
    root.removeFromParent();
    for(const m of root.children){m.geometry.dispose();m.material.dispose();}
  }
  function tick(dt){
    if(done) return false;
    const t=age.value+=dt;
    if(t>=2.8){clear();return false;}
    const r=scale*(9+35*(1.-Math.exp(-3.8*t))+6*t);
    smoke.position.set(3*t, .34*r+scale*13*t, 0);
    smoke.scale.setScalar(r);
    return true;
  }
  tick(0);
  scene.add(root);
  return {tick,clear};
}
