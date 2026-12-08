// Renderer, hall environment, lighting, post-processing (HDR bloom + grade), particles and swipe trail.
window.KFScene = (() => {
  const T = THREE;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const NOISE_GLSL = `
    float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
    float vnoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
    float fbm3(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vnoise(p);p*=2.03;a*=.5;}return s;}`;

  // ---------- Particles: CPU simulated camera-facing quads ----------
  class Particles {
    constructor(scene, max, additive) {
      this.max = max; this.list = [];
      const g = new T.BufferGeometry();
      this.pos = new Float32Array(max * 12); this.col = new Float32Array(max * 16);
      const uv = new Float32Array(max * 8), idx = new Uint32Array(max * 6);
      for (let i = 0; i < max; i++) {
        uv.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8);
        idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
      }
      g.setAttribute('position', new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage));
      g.setAttribute('col', new T.BufferAttribute(this.col, 4).setUsage(T.DynamicDrawUsage));
      g.setAttribute('uv', new T.BufferAttribute(uv, 2));
      g.setIndex(new T.BufferAttribute(idx, 1));
      this.geo = g;
      const m = new T.ShaderMaterial({
        vertexShader: `attribute vec4 col; varying vec4 vCol; varying vec2 vUv;
          void main(){vCol=col;vUv=uv;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec4 vCol; varying vec2 vUv;
          void main(){float d=length(vUv*2.-1.);float a=smoothstep(1.,0.,d);a*=a;
          ${additive ? 'gl_FragColor=vec4(vCol.rgb*vCol.a*a,1.);' : 'gl_FragColor=vec4(vCol.rgb,vCol.a*a);'}}`,
        transparent: true, depthWrite: false,
        blending: additive ? T.AdditiveBlending : T.NormalBlending
      });
      this.mesh = new T.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = additive ? 20 : 15;
      scene.add(this.mesh);
    }
    spawn(p) {
      if (this.list.length >= this.max) this.list.shift();
      p.age = 0; p.vel = p.vel || new T.Vector3();
      p.size1 = p.size1 ?? p.size; p.drag = p.drag ?? 0; p.grav = p.grav ?? 0; p.stretch = p.stretch ?? 0;
      p.alpha = p.alpha ?? 1; p.color1 = p.color1 || p.color; p.floor = p.floor ?? true; p.wobble = p.wobble ?? 0;
      p.seed = Math.random() * 100;
      this.list.push(p);
      return p;
    }
    update(dt, camera) {
      const right = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      const up = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      const fwd = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 2);
      const a = new T.Vector3(), b = new T.Vector3(), dir = new T.Vector3(), side = new T.Vector3();
      let n = 0;
      this.list = this.list.filter(p => (p.age += dt) < p.life);
      for (const p of this.list) {
        const k = p.age / p.life;
        p.vel.y -= p.grav * dt;
        p.vel.multiplyScalar(Math.max(0, 1 - p.drag * dt));
        if (p.wobble) { p.vel.x += Math.sin(p.age * 5 + p.seed) * p.wobble * dt; p.vel.z += Math.cos(p.age * 4 + p.seed) * p.wobble * dt; }
        p.pos.addScaledVector(p.vel, dt);
        if (p.floor && p.pos.y < .01) { p.pos.y = .01; p.vel.y *= -.35; p.vel.x *= .6; p.vel.z *= .6; }
        const size = p.size + (p.size1 - p.size) * k;
        const fade = p.fadeIn ? Math.min(1, p.age / p.fadeIn) : 1;
        const alpha = p.alpha * (1 - k) * (p.flicker ? .6 + .4 * Math.sin(p.age * 40 + p.seed) : 1) * fade;
        const c0 = p.color, c1 = p.color1;
        const r = c0[0] + (c1[0] - c0[0]) * k, g = c0[1] + (c1[1] - c0[1]) * k, bl = c0[2] + (c1[2] - c0[2]) * k;
        if (p.stretch > 0) {
          dir.copy(p.vel).addScaledVector(fwd, -p.vel.dot(fwd));
          const sp = dir.length();
          if (sp < 1e-4) dir.copy(up); else dir.multiplyScalar(1 / sp);
          side.crossVectors(dir, fwd).normalize().multiplyScalar(size);
          const len = size + sp * p.stretch;
          a.copy(p.pos).addScaledVector(dir, -len); b.copy(p.pos).addScaledVector(dir, size * .5);
          this.pos.set([a.x - side.x, a.y - side.y, a.z - side.z, a.x + side.x, a.y + side.y, a.z + side.z,
            b.x + side.x, b.y + side.y, b.z + side.z, b.x - side.x, b.y - side.y, b.z - side.z], n * 12);
        } else {
          const rx = right.x * size, ry = right.y * size, rz = right.z * size, ux = up.x * size, uy = up.y * size, uz = up.z * size, P = p.pos;
          this.pos.set([P.x - rx - ux, P.y - ry - uy, P.z - rz - uz, P.x + rx - ux, P.y + ry - uy, P.z + rz - uz,
            P.x + rx + ux, P.y + ry + uy, P.z + rz + uz, P.x - rx + ux, P.y - ry + uy, P.z - rz + uz], n * 12);
        }
        for (let v = 0; v < 4; v++) this.col.set([r, g, bl, alpha], n * 16 + v * 4);
        n++;
      }
      this.geo.attributes.position.needsUpdate = true; this.geo.attributes.col.needsUpdate = true;
      this.geo.setDrawRange(0, n * 6);
    }
    clear() { this.list.length = 0; }
  }

  // ---------- Swipe trail ribbon (world space, drawn on a plane in front of the knight) ----------
  class Trail {
    constructor(scene) {
      this.N = 48; this.points = [];
      const g = new T.BufferGeometry();
      this.pos = new Float32Array(this.N * 2 * 3); this.att = new Float32Array(this.N * 2 * 2);
      const idx = [];
      for (let i = 0; i < this.N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      g.setAttribute('position', new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage));
      g.setAttribute('att', new T.BufferAttribute(this.att, 2).setUsage(T.DynamicDrawUsage));
      g.setIndex(idx);
      this.geo = g;
      this.mat = new T.ShaderMaterial({
        uniforms: { color: { value: new T.Color(3.2, 2.3, 1.3) } },
        vertexShader: `attribute vec2 att; varying vec2 vA; void main(){vA=att;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
        fragmentShader: `uniform vec3 color; varying vec2 vA;
          void main(){float edge=1.-abs(vA.y);float core=pow(edge,6.);float glow=pow(edge,1.5);
          vec3 c=color*(glow*.55+core*1.6)*vA.x; gl_FragColor=vec4(c,1.);}`,
        transparent: true, depthTest: false, depthWrite: false, blending: T.AdditiveBlending
      });
      this.mesh = new T.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 30;
      scene.add(this.mesh);
    }
    add(world, t, power) { this.points.push({ p: world.clone(), t, power }); if (this.points.length > this.N) this.points.shift(); }
    update(now, camera) {
      const life = .16;
      this.points = this.points.filter(q => now - q.t < life);
      const pts = this.points, n = pts.length;
      const fwd = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 2);
      const tan = new T.Vector3(), side = new T.Vector3();
      for (let i = 0; i < n; i++) {
        const a = pts[Math.max(0, i - 1)].p, b = pts[Math.min(n - 1, i + 1)].p;
        tan.subVectors(b, a); if (tan.lengthSq() < 1e-10) tan.set(1, 0, 0);
        side.crossVectors(tan, fwd).normalize();
        const age = (now - pts[i].t) / life, along = n > 1 ? i / (n - 1) : 1;
        const w = .045 * (1 - age) * Math.sin(Math.min(1, along * 1.15) * Math.PI * .5 + .1) * (.5 + .5 * pts[i].power);
        const P = pts[i].p;
        this.pos.set([P.x + side.x * w, P.y + side.y * w, P.z + side.z * w, P.x - side.x * w, P.y - side.y * w, P.z - side.z * w], i * 6);
        const al = (1 - age) * (.25 + .75 * pts[i].power) * along;
        this.att.set([al, 1, al, -1], i * 4);
      }
      this.geo.attributes.position.needsUpdate = true; this.geo.attributes.att.needsUpdate = true;
      this.geo.setDrawRange(0, Math.max(0, n - 1) * 6);
    }
    clear() { this.points.length = 0; }
  }

  // ---------- Slash flash: crescent streak at impact ----------
  class Flashes {
    constructor(scene) {
      this.scene = scene; this.list = [];
      this.geo = new T.PlaneGeometry(1, 1);
    }
    spawn(pos, angle, color, size = 1.1, life = .22) {
      const mat = new T.ShaderMaterial({
        uniforms: { k: { value: 0 }, color: { value: new T.Color(...color) } },
        vertexShader: `varying vec2 vUv; void main(){vUv=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `uniform float k; uniform vec3 color; varying vec2 vUv;
          void main(){float u=vUv.x,v=vUv.y+.35*(1.-u*u);float w=(1.-u*u)*.12*(1.-k*.6);
          float s=exp(-abs(v)/max(w,.001)*2.)*(1.-u*u);float ring=exp(-pow(length(vUv*vec2(1.,2.2))-k*.9,2.)*90.)*(1.-k);
          gl_FragColor=vec4(color*(s*(1.-k)*2.5+ring*.8),1.);}`,
        transparent: true, depthTest: false, depthWrite: false, blending: T.AdditiveBlending
      });
      const m = new T.Mesh(this.geo, mat); m.renderOrder = 31; m.position.copy(pos);
      m.userData = { age: 0, life, angle, size };
      this.scene.add(m); this.list.push(m);
    }
    update(dt, camera) {
      this.list = this.list.filter(m => {
        m.userData.age += dt; const k = m.userData.age / m.userData.life;
        if (k >= 1) { this.scene.remove(m); m.material.dispose(); return false; }
        m.quaternion.copy(camera.quaternion); m.rotateZ(m.userData.angle);
        const s = m.userData.size * (.6 + .6 * Math.sqrt(k));
        m.scale.set(s, s * .55, 1); m.material.uniforms.k.value = k;
        return true;
      });
    }
  }

  // ---------- Post: HDR bloom (dual filter) + ACES + grade ----------
  function makePost(renderer) {
    const webgl2 = renderer.capabilities.isWebGL2;
    const opts = { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter };
    const sceneRT = new T.WebGLRenderTarget(4, 4, { ...opts, samples: webgl2 ? 4 : 0 });
    const mips = Array.from({ length: 5 }, () => new T.WebGLRenderTarget(4, 4, { ...opts, depthBuffer: false }));
    const cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), qs = new T.Scene();
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2)); quad.frustumCulled = false; qs.add(quad);
    const vs = `varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
    const mk = (fs, uniforms, extra = {}) => new T.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, ...extra });
    const prefilter = mk(`uniform sampler2D tex; uniform vec2 texel; uniform float threshold; varying vec2 vUv;
      void main(){vec2 h=texel;vec3 c=texture2D(tex,vUv).rgb*4.;c+=texture2D(tex,vUv+vec2(-h.x,-h.y)).rgb+texture2D(tex,vUv+vec2(h.x,-h.y)).rgb+texture2D(tex,vUv+vec2(-h.x,h.y)).rgb+texture2D(tex,vUv+vec2(h.x,h.y)).rgb;c/=8.;
      float br=max(c.r,max(c.g,c.b));float knee=.5;float soft=clamp(br-threshold+knee,0.,2.*knee);soft=soft*soft/(4.*knee+1e-4);
      float contrib=max(soft,br-threshold)/max(br,1e-4);gl_FragColor=vec4(min(c*contrib,vec3(40.)),1.);}`,
      { tex: { value: null }, texel: { value: new T.Vector2() }, threshold: { value: 1.0 } });
    const down = mk(`uniform sampler2D tex; uniform vec2 texel; varying vec2 vUv;
      void main(){vec2 h=texel*.5;vec3 c=texture2D(tex,vUv).rgb*4.;c+=texture2D(tex,vUv-h).rgb+texture2D(tex,vUv+h).rgb+texture2D(tex,vUv+vec2(h.x,-h.y)).rgb+texture2D(tex,vUv-vec2(h.x,-h.y)).rgb;gl_FragColor=vec4(c/8.,1.);}`,
      { tex: { value: null }, texel: { value: new T.Vector2() } });
    const up = mk(`uniform sampler2D tex; uniform vec2 texel; uniform float weight; varying vec2 vUv;
      void main(){vec2 h=texel*.5;vec3 c=texture2D(tex,vUv+vec2(-h.x*2.,0.)).rgb+texture2D(tex,vUv+vec2(-h.x,h.y)).rgb*2.+texture2D(tex,vUv+vec2(0.,h.y*2.)).rgb+texture2D(tex,vUv+vec2(h.x,h.y)).rgb*2.
      +texture2D(tex,vUv+vec2(h.x*2.,0.)).rgb+texture2D(tex,vUv+vec2(h.x,-h.y)).rgb*2.+texture2D(tex,vUv+vec2(0.,-h.y*2.)).rgb+texture2D(tex,vUv+vec2(-h.x,-h.y)).rgb*2.;gl_FragColor=vec4(c/12.*weight,1.);}`,
      { tex: { value: null }, texel: { value: new T.Vector2() }, weight: { value: 1 } }, { blending: T.AdditiveBlending, transparent: true });
    const composite = mk(`uniform sampler2D tScene,tBloom; uniform float bloom,exposure,time,flash,hurt,aberr,sat; uniform vec3 flashColor; uniform vec2 res; varying vec2 vUv;
      vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
      float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      void main(){vec2 uv=vUv,dc=uv-.5;vec3 col;
        if(aberr>.001){vec2 o=dc*aberr*.02;col=vec3(texture2D(tScene,uv+o).r,texture2D(tScene,uv).g,texture2D(tScene,uv-o).b);}else col=texture2D(tScene,uv).rgb;
        col+=texture2D(tBloom,uv).rgb*bloom;
        col*=exposure;
        col+=flashColor*flash;
        float l=dot(col,vec3(.2126,.7152,.0722));col=mix(vec3(l),col,sat);
        col=aces(col);
        col=pow(col,vec3(1./2.2));
        // split-tone: cool shadows, warm highlights
        float L=dot(col,vec3(.333));col+=vec3(-.012,.0,.022)*(1.-L)+vec3(.02,.008,-.015)*L;
        float r=length(dc*vec2(1.,.82));float vig=smoothstep(.95,.28,r);col*=mix(.42,1.,vig);
        col=mix(col,vec3(.55,.02,.02),hurt*smoothstep(.25,.9,r)*.85);
        col+=(hash(uv*res+fract(time)*61.)-.5)*(2.2/255.);
        gl_FragColor=vec4(col,1.);}`,
      { tScene: { value: null }, tBloom: { value: null }, bloom: { value: .22 }, exposure: { value: 1.0 }, time: { value: 0 }, flash: { value: 0 }, flashColor: { value: new T.Color(1, 1, 1) }, hurt: { value: 0 }, aberr: { value: 0 }, sat: { value: 1 }, res: { value: new T.Vector2() } });

    function pass(mat, target, clear = true) { quad.material = mat; renderer.setRenderTarget(target); if (clear) renderer.clear(); renderer.render(qs, cam); }
    let W = 4, H = 4;
    return {
      composite,
      setSize(w, h) {
        W = w; H = h; sceneRT.setSize(w, h);
        let mw = Math.max(1, w >> 1), mh = Math.max(1, h >> 1);
        for (const m of mips) { m.setSize(mw, mh); mw = Math.max(1, mw >> 1); mh = Math.max(1, mh >> 1); }
        composite.uniforms.res.value.set(w, h);
      },
      render(scene, camera) {
        renderer.setRenderTarget(sceneRT); renderer.clear(); renderer.render(scene, camera);
        prefilter.uniforms.tex.value = sceneRT.texture; prefilter.uniforms.texel.value.set(1 / W, 1 / H);
        pass(prefilter, mips[0]);
        for (let i = 1; i < mips.length; i++) {
          down.uniforms.tex.value = mips[i - 1].texture; down.uniforms.texel.value.set(1 / mips[i - 1].width, 1 / mips[i - 1].height);
          pass(down, mips[i]);
        }
        for (let i = mips.length - 2; i >= 0; i--) {
          up.uniforms.tex.value = mips[i + 1].texture; up.uniforms.texel.value.set(1 / mips[i + 1].width, 1 / mips[i + 1].height);
          up.uniforms.weight.value = 1;
          pass(up, mips[i], false);
        }
        composite.uniforms.tScene.value = sceneRT.texture; composite.uniforms.tBloom.value = mips[0].texture;
        pass(composite, null);
      }
    };
  }

  // ---------- Hall ----------
  function buildHall(scene, tex, renderer) {
    const hall = { update: [], torches: [], gates: [] };
    const WALL_Z = -3.2;

    const stoneMat = new T.MeshStandardMaterial({ map: tex.wall.map, normalMap: tex.wall.normal, roughnessMap: tex.wall.rough, roughness: 1, metalness: 0, envMapIntensity: .2, color: new T.Color(.72, .68, .64), normalScale: new T.Vector2(1.3, 1.3) });
    for (const t of [tex.wall.map, tex.wall.normal, tex.wall.rough]) t.repeat.set(1 / 3.6, 1 / 3.6);
    const trimMats = [0, 1, 2].map(i => new T.MeshStandardMaterial({ map: tex.trim.map, normalMap: tex.trim.normal, roughnessMap: tex.trim.rough, roughness: 1, color: new T.Color().setHSL(.08, .08, .62 + i * .06), envMapIntensity: .2 }));
    for (const t of [tex.trim.map, tex.trim.normal, tex.trim.rough]) t.repeat.set(1 / 1.6, 1 / 1.6);

    // floor
    const floorMat = new T.MeshStandardMaterial({ map: tex.floor.map, normalMap: tex.floor.normal, roughnessMap: tex.floor.rough, roughness: 1, metalness: 0, envMapIntensity: .25, color: new T.Color(.5, .48, .46) });
    for (const t of [tex.floor.map, tex.floor.normal, tex.floor.rough]) t.repeat.set(30 / 4.2, 26 / 4.2);
    const floor = new T.Mesh(new T.PlaneGeometry(30, 26), floorMat);
    floor.rotation.x = -Math.PI / 2; floor.position.z = 0; floor.receiveShadow = true; scene.add(floor);

    // back wall with three arched gates
    const arches = [{ x: 0, w: 2.3, h: 2.15 }, { x: -3.9, w: 1.55, h: 1.75 }, { x: 3.9, w: 1.55, h: 1.75 }];
    const shape = new T.Shape(); shape.moveTo(-14, -.5); shape.lineTo(14, -.5); shape.lineTo(14, 9); shape.lineTo(-14, 9); shape.closePath();
    const archPath = (a, P) => { P.moveTo(a.x - a.w / 2, -.3); P.lineTo(a.x - a.w / 2, a.h); P.absarc(a.x, a.h, a.w / 2, Math.PI, 0, true); P.lineTo(a.x + a.w / 2, -.3); P.closePath(); return P; };
    for (const a of arches) shape.holes.push(archPath(a, new T.Path()));
    const wallGeo = new T.ExtrudeGeometry(shape, { depth: .7, bevelEnabled: false, curveSegments: 28 });
    const wall = new T.Mesh(wallGeo, stoneMat); wall.position.z = WALL_Z - .7; wall.receiveShadow = true; wall.castShadow = true; scene.add(wall);

    for (const a of arches) {
      // tunnel interior
      const tShape = archPath(a, new T.Shape());
      const tunnel = new T.Mesh(new T.ExtrudeGeometry(tShape, { depth: 4, bevelEnabled: false, curveSegments: 28 }), stoneMat.clone());
      tunnel.material.side = T.BackSide; tunnel.material.color.setScalar(.6);
      tunnel.position.z = WALL_Z - .7 - 4; tunnel.receiveShadow = true; scene.add(tunnel);
      // portal mist deep inside
      const mist = new T.Mesh(new T.PlaneGeometry(a.w, a.h + a.w / 2 + .3), new T.ShaderMaterial({
        uniforms: { time: { value: 0 }, intensity: { value: 0 } },
        vertexShader: `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: NOISE_GLSL + `uniform float time,intensity; varying vec2 vUv;
          void main(){float n=fbm3(vec3(vUv*vec2(3.,4.),time*.25));float n2=fbm3(vec3(vUv*6.+n,time*.5));
          float m=smoothstep(0.,.5,vUv.y)*(1.-vUv.y*.5)*smoothstep(0.,.25,vUv.x)*smoothstep(1.,.75,vUv.x);
          vec3 c=mix(vec3(.05,.12,.2),vec3(.25,.5,.8),n2)*(.15+intensity*2.5)*m*(.6+.8*n);
          gl_FragColor=vec4(c,1.);}`,
        transparent: true, blending: T.AdditiveBlending, depthWrite: false
      }));
      mist.position.set(a.x, (a.h + a.w / 2) / 2 - .1, WALL_Z - 3.2);
      scene.add(mist);
      hall.gates.push({ ...a, mist, z: WALL_Z });
      hall.update.push((dt, t) => { mist.material.uniforms.time.value = t; mist.material.uniforms.intensity.value *= Math.pow(.25, dt); });

      // voussoirs
      const R = a.w / 2, n = a.w > 2 ? 15 : 11, thick = .34;
      for (let i = 0; i < n; i++) {
        const a0 = Math.PI - (i / n) * Math.PI + .004, a1 = Math.PI - ((i + 1) / n) * Math.PI - .004;
        const key = i === (n - 1) / 2, out = R + thick + (key ? .1 : 0);
        const s = new T.Shape(), steps = 4;
        for (let k = 0; k <= steps; k++) { const t = a0 + (a1 - a0) * k / steps; (k ? s.lineTo.bind(s) : s.moveTo.bind(s))(a.x + Math.cos(t) * R, a.h + Math.sin(t) * R); }
        for (let k = steps; k >= 0; k--) { const t = a0 + (a1 - a0) * k / steps; s.lineTo(a.x + Math.cos(t) * out, a.h + Math.sin(t) * out); }
        const m = new T.Mesh(new T.ExtrudeGeometry(s, { depth: .82, bevelEnabled: true, bevelSize: .015, bevelThickness: .015, bevelSegments: 1 }), trimMats[i % 3]);
        m.position.z = WALL_Z - .74; m.castShadow = m.receiveShadow = true; scene.add(m);
      }
      // jamb quoins
      for (const sgn of [-1, 1]) for (let j = 0, y = 0; y < a.h - .05; j++) {
        const hgt = Math.min(.42, a.h - y), wid = j % 2 ? .3 : .44;
        const m = new T.Mesh(new T.BoxGeometry(wid, hgt - .015, .82), trimMats[(j + (sgn > 0 ? 1 : 0)) % 3]);
        m.position.set(a.x + sgn * (R + wid / 2 - .02), y + hgt / 2, WALL_Z - .33);
        m.castShadow = m.receiveShadow = true; scene.add(m); y += hgt;
      }
    }

    // raised portcullis in central gate
    const iron = new T.MeshStandardMaterial({ color: 0x2a2826, metalness: .85, roughness: .55, roughnessMap: tex.metal.rough, envMapIntensity: .6 });
    {
      const a = arches[0], R = a.w / 2, bottom = a.h + .25;
      for (let x = -R + .16; x <= R - .15; x += .21) {
        const top = a.h + Math.sqrt(Math.max(0, R * R - x * x)) + .1;
        const bar = new T.Mesh(new T.BoxGeometry(.035, top - bottom, .035), iron);
        bar.position.set(a.x + x, (top + bottom) / 2, WALL_Z - .45); bar.castShadow = true; scene.add(bar);
        const spike = new T.Mesh(new T.ConeGeometry(.03, .14, 6), iron); spike.rotation.x = Math.PI; spike.position.set(a.x + x, bottom - .07, WALL_Z - .45); scene.add(spike);
      }
      for (const y of [bottom + .06, bottom + .45]) { const b = new T.Mesh(new T.BoxGeometry(a.w - .1, .04, .05), iron); b.position.set(a.x, y, WALL_Z - .45); scene.add(b); }
    }

    // plinth stones between gates
    const plinthSegs = [[-14, -3.9 - .78 - .45], [-3.9 + .78 + .45, -1.15 - .45], [1.15 + .45, 3.9 - .78 - .45], [3.9 + .78 + .45, 14]];
    for (const [x0, x1] of plinthSegs) {
      for (let x = x0; x < x1 - .05;) {
        const w = Math.min(x1 - x, .7 + Math.random() * .5);
        const m = new T.Mesh(new T.BoxGeometry(w - .02, .38, .16), trimMats[Math.floor(Math.random() * 3)]);
        m.position.set(x + w / 2, .19, WALL_Z + .08); m.castShadow = m.receiveShadow = true; scene.add(m); x += w;
      }
    }

    // torches
    const flameMat = () => new T.ShaderMaterial({
      uniforms: { time: { value: 0 }, seed: { value: Math.random() * 10 } },
      vertexShader: `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: NOISE_GLSL + `uniform float time,seed; varying vec2 vUv;
        void main(){vec2 uv=vUv;float n=fbm3(vec3(uv.x*4.,uv.y*3.-time*3.2,seed+time*.4));
        float w=(1.-uv.y)*.34+.03;float dx=abs(uv.x-.5+(n-.5)*.32*uv.y);
        float body=smoothstep(w,w*.15,dx)*smoothstep(0.,.1,uv.y)*smoothstep(1.,.45,uv.y+n*.35);
        float heat=body*(1.15-uv.y)*(.65+n*.8);
        vec3 c=mix(vec3(2.2,.35,.05),vec3(6.,3.4,1.2),smoothstep(.35,.95,heat));c=mix(c,vec3(9.,7.,4.),smoothstep(.9,1.3,heat));
        gl_FragColor=vec4(c*heat,1.);}`,
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide
    });
    const wood = new T.MeshStandardMaterial({ color: 0x3a2618, roughness: .85, map: tex.leather.map });
    for (const x of [-1.95, 1.95]) {
      const g = new T.Group(); g.position.set(x, 2.1, WALL_Z); scene.add(g);
      const plate = new T.Mesh(new T.BoxGeometry(.16, .3, .03), iron); plate.position.z = .02; g.add(plate);
      const arm = new T.Mesh(new T.CylinderGeometry(.018, .018, .32, 8), iron); arm.rotation.x = Math.PI / 2 - .5; arm.position.set(0, .03, .15); g.add(arm);
      const ring = new T.Mesh(new T.TorusGeometry(.05, .012, 6, 16), iron); ring.rotation.x = Math.PI / 2; ring.position.set(0, .1, .28); g.add(ring);
      const stick = new T.Mesh(new T.CylinderGeometry(.03, .022, .5, 8), wood); stick.position.set(0, .12, .28); stick.rotation.x = .12; g.add(stick);
      const cup = new T.Mesh(new T.LatheGeometry([[.02, 0], [.07, .06], [.085, .13], [.08, .15]].map(p => new T.Vector2(...p)), 12), iron);
      cup.position.set(0, .34, .3); g.add(cup);
      for (const m of [plate, arm, ring, stick, cup]) { m.castShadow = true; m.receiveShadow = true; }
      const flames = [];
      for (let k = 0; k < 3; k++) {
        const f = new T.Mesh(new T.PlaneGeometry(.34 - k * .06, .62 - k * .1), flameMat());
        f.position.set(0, .45 + .3 - k * .03, .31 + k * .005); g.add(f); flames.push(f);
      }
      const light = new T.PointLight(0xff8a3c, 5, 8, 1.8); light.position.set(x, 2.75, WALL_Z + .5); scene.add(light);
      // warm halo on the wall
      const halo = new T.Mesh(new T.PlaneGeometry(2.4, 2.4), new T.ShaderMaterial({
        vertexShader: `varying vec2 vUv; void main(){vUv=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec2 vUv; uniform float k; void main(){float d=length(vUv);gl_FragColor=vec4(vec3(1.,.42,.12)*pow(max(0.,1.-d),2.5)*.10*k,1.);}`,
        uniforms: { k: { value: 1 } }, transparent: true, blending: T.AdditiveBlending, depthWrite: false
      }));
      halo.position.set(x, 2.65, WALL_Z + .02); scene.add(halo);
      const torch = { x, light, flames, halo, base: light.intensity, tip: new T.Vector3(x, 2.75, WALL_Z + .31) };
      hall.torches.push(torch);
      hall.update.push((dt, t) => {
        const fl = 1 + .12 * Math.sin(t * 9.3 + x) + .08 * Math.sin(t * 17.1 + x * 3) + .06 * Math.sin(t * 31.7);
        light.intensity = torch.base * fl; halo.material.uniforms.k.value = fl;
        for (const f of flames) { f.material.uniforms.time.value = t; f.quaternion.copy(hall.camera.quaternion); }
      });
    }

    // banners at the far sides
    for (const [x, h] of [[-5.9, { field: '#5b1520', metal: '#c9a352', charge: 'chevron', device: '#e8cf8a', seed: 4 }], [5.9, { field: '#1d2c48', metal: '#c9a352', charge: 'cross', device: null, seed: 8 }]]) {
      const geo = new T.PlaneGeometry(1.2, 2.6, 12, 24);
      const mat = new T.MeshStandardMaterial({ map: tex.heraldry(h, { banner: true }), roughness: .85, alphaTest: .5, side: T.DoubleSide, normalMap: tex.cloth.normal, envMapIntensity: .3 });
      const u = { time: { value: 0 } };
      mat.onBeforeCompile = sh => {
        sh.uniforms.time = u.time;
        sh.vertexShader = 'uniform float time;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          float hang=(1.3-position.y)/2.6; transformed.z+=sin(position.x*7.+time*1.3)*.035*hang+sin(position.y*3.+time*.9)*.04*hang+cos(position.x*14.)*.012;`);
      };
      const m = new T.Mesh(geo, mat); m.position.set(x, 3.25, WALL_Z + .1); m.castShadow = true; m.receiveShadow = true; scene.add(m);
      const pole = new T.Mesh(new T.CylinderGeometry(.025, .025, 1.45, 8), iron); pole.rotation.z = Math.PI / 2; pole.position.set(x, 4.57, WALL_Z + .12); scene.add(pole);
      hall.update.push((dt, t) => { u.time.value = t; });
    }

    // fake volumetric moonbeam from a high window
    const beamDir = new T.Vector3(.42, -1, .2).normalize();
    const beamEnd = new T.Vector3(.2, 0, .55);
    const beamLen = 11, beamStart = beamEnd.clone().addScaledVector(beamDir, -beamLen);
    const beamGeo = new T.CylinderGeometry(1.25, .45, beamLen, 40, 1, true);
    const beam = new T.Mesh(beamGeo, new T.ShaderMaterial({
      uniforms: { time: { value: 0 } },
      vertexShader: `varying vec3 vN,vW; varying float vY; void main(){vY=uv.y;vN=normalize(normalMatrix*normal);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: NOISE_GLSL + `uniform float time; varying vec3 vN,vW; varying float vY;
        void main(){float f=abs(dot(normalize(vN),vec3(0.,0.,1.)));f=pow(f,2.2);float n=.6+.6*fbm3(vW*1.3+vec3(0.,-time*.08,time*.05));
        float fade=smoothstep(0.,.25,vY)*smoothstep(1.,.55,vY)*smoothstep(-.05,.6,vW.y);
        gl_FragColor=vec4(vec3(.45,.58,.85)*f*fade*n*.085,1.);}`,
      transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide
    }));
    beam.position.copy(beamStart).add(beamEnd).multiplyScalar(.5);
    beam.quaternion.setFromUnitVectors(new T.Vector3(0, -1, 0), beamDir);
    scene.add(beam);
    hall.update.push((dt, t) => { beam.material.uniforms.time.value = t; });

    // dust motes, brighter inside the beam
    const motes = 700, mp = new Float32Array(motes * 3), ms = new Float32Array(motes);
    for (let i = 0; i < motes; i++) { mp.set([(Math.random() - .5) * 9, Math.random() * 4.5, -2.8 + Math.random() * 5], i * 3); ms[i] = Math.random(); }
    const mg = new T.BufferGeometry(); mg.setAttribute('position', new T.BufferAttribute(mp, 3)); mg.setAttribute('seed', new T.BufferAttribute(ms, 1));
    const moteMat = new T.ShaderMaterial({
      uniforms: { time: { value: 0 }, bStart: { value: beamStart }, bDir: { value: beamDir }, scale: { value: 400 } },
      vertexShader: `uniform float time,scale; uniform vec3 bStart,bDir; attribute float seed; varying float vB;
        void main(){vec3 p=position;p.x+=sin(time*.13+seed*40.)*.4;p.y+=mod(time*.04*(seed+.3)+seed*7.,1.)*.8-.4;p.z+=cos(time*.11+seed*20.)*.3;
        vec3 d=p-bStart;float t=dot(d,bDir);float r=length(d-bDir*t);float rad=mix(1.25,.45,clamp(t/11.,0.,1.));
        vB=.06+smoothstep(rad,rad*.4,r)*1.4;vec4 mv=modelViewMatrix*vec4(p,1.);gl_PointSize=scale*(.006+.01*seed)/-mv.z;gl_Position=projectionMatrix*mv;}`,
      fragmentShader: `varying float vB; void main(){float d=length(gl_PointCoord-.5);float a=smoothstep(.5,0.,d);gl_FragColor=vec4(vec3(.75,.8,1.)*a*vB*.9,1.);}`,
      transparent: true, blending: T.AdditiveBlending, depthWrite: false
    });
    const mpts = new T.Points(mg, moteMat); mpts.frustumCulled = false; scene.add(mpts);
    hall.update.push((dt, t) => { moteMat.uniforms.time.value = t; moteMat.uniforms.scale.value = renderer.domElement.height * .9; });

    // ---------- lights ----------
    scene.add(new T.HemisphereLight(0x3a4660, 0x1c1610, .22));
    const moon = new T.SpotLight(0xb8ccff, 75, 0, .36, .75, 1.6);
    moon.position.copy(beamStart); moon.target.position.copy(beamEnd).add(new T.Vector3(-.2, 0, -.1));
    moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048); moon.shadow.bias = -.0004; moon.shadow.normalBias = .03;
    moon.shadow.camera.near = 4; moon.shadow.camera.far = 16;
    scene.add(moon, moon.target);
    const rim = new T.SpotLight(0x8fb4ff, 22, 0, .6, .8, 1.4); rim.position.set(.5, 4.6, -2.6); rim.target.position.set(0, 1.1, .6); scene.add(rim, rim.target);
    const rim2 = new T.SpotLight(0xffa060, 12, 0, .7, .9, 1.4); rim2.position.set(-3.4, 3, -2.4); rim2.target.position.set(0, 1.2, .5); scene.add(rim2, rim2.target);
    const fill = new T.DirectionalLight(0xffe2c0, .35); fill.position.set(1.5, 2.5, 6); scene.add(fill);
    hall.moon = moon;
    return hall;
  }

  function buildEnv(renderer) {
    const pm = new T.PMREMGenerator(renderer), env = new T.Scene();
    env.add(new T.Mesh(new T.BoxGeometry(24, 12, 24), new T.MeshBasicMaterial({ color: new T.Color(.025, .025, .03), side: T.BackSide })));
    const panel = (c, k, pos, size) => { const m = new T.Mesh(new T.PlaneGeometry(...size), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(...pos); m.lookAt(0, 1.5, 0); env.add(m); };
    panel(0xff8a3a, 7, [-3, 2.6, -6], [1, 1.4]); panel(0xff8a3a, 7, [3, 2.6, -6], [1, 1.4]);
    panel(0xa8c0ff, 4, [-5, 8, 3], [4, 3]);
    panel(0xffd8b0, .9, [0, 2.5, 10], [12, 3]);
    panel(0x8090b0, .5, [0, 9, 0], [10, 10]);
    panel(0x3a2c22, .9, [0, -5.5, 0], [24, 24]);
    panel(0xff9a50, 1.2, [-9, 2, 2], [2, 3]); panel(0x6080c0, 1.0, [9, 3, 1], [2, 4]);
    const rt = pm.fromScene(env, .035);
    pm.dispose();
    return rt.texture;
  }

  function create(canvas) {
    const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    if (!renderer.capabilities.isWebGL2) console.warn('WebGL1: no MSAA in post');
    renderer.autoClear = false;
    renderer.setClearColor(0x050608, 1);
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.outputColorSpace = T.LinearSRGBColorSpace;
    renderer.toneMapping = T.NoToneMapping;

    const tex = KFTex.init(renderer);
    const scene = new T.Scene();
    scene.background = new T.Color(0x040507);
    scene.fog = new T.FogExp2(0x07090d, .045);
    scene.environment = buildEnv(renderer);

    const camera = new T.PerspectiveCamera(36, 2, .1, 60);
    const camBase = new T.Vector3(0, 1.4, 4.55), camLook = new T.Vector3(0, 1.1, 0);
    camera.position.copy(camBase); camera.lookAt(camLook);

    const hall = buildHall(scene, tex, renderer); hall.camera = camera;
    const post = makePost(renderer);
    const sparks = new Particles(scene, 900, true), smoke = new Particles(scene, 300, false);
    const trail = new Trail(scene), flashes = new Flashes(scene);

    let trauma = 0, flash = 0, hurt = 0, aberr = 0, sway = 0, punch = 0;
    const flashColor = post.composite.uniforms.flashColor.value;

    function resize() {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(2, Math.round(canvas.clientWidth * ratio)), h = Math.max(2, Math.round(canvas.clientHeight * ratio));
      if (canvas.width === w && canvas.height === h) return;
      renderer.setSize(w, h, false); post.setSize(w, h);
      camera.aspect = w / h;
      // keep the fighting area framed on narrow screens
      camera.fov = camera.aspect < 1.3 ? 36 * Math.min(1.6, 1.3 / camera.aspect) : 36;
      camera.updateProjectionMatrix();
    }

    let emberClock = 0;
    function update(dt, t, focusX = 0) {
      resize();
      for (const f of hall.update) f(dt, t);
      // torch embers
      emberClock += dt;
      while (emberClock > .09) {
        emberClock -= .09;
        const tor = hall.torches[Math.random() < .5 ? 0 : 1];
        sparks.spawn({ pos: tor.tip.clone().add(new T.Vector3((Math.random() - .5) * .1, .1, 0)), vel: new T.Vector3((Math.random() - .5) * .2, .5 + Math.random() * .5, (Math.random() - .3) * .2), life: 1 + Math.random() * 1.4, size: .008 + Math.random() * .008, size1: .002, color: [4, 1.4, .3], color1: [1.5, .3, .05], wobble: 1.2, grav: -.1, floor: false, flicker: true });
      }
      // camera: slow breathing sway + trauma shake + punch-in
      trauma = Math.max(0, trauma - dt * 1.6); punch *= Math.pow(.02, dt);
      sway += dt;
      const sh = trauma * trauma;
      const nx = Math.sin(t * 37.1) * .6 + Math.sin(t * 23.3) * .4, ny = Math.sin(t * 41.7 + 1) * .6 + Math.sin(t * 19.9) * .4, nr = Math.sin(t * 29.3 + 2);
      if (this_.debugCam) { camera.position.copy(this_.debugCam.pos); camera.lookAt(this_.debugCam.look); } else {
      camera.position.set(camBase.x + Math.sin(sway * .23) * .06 + focusX * .08 + nx * sh * .09, camBase.y + Math.sin(sway * .31) * .025 + ny * sh * .07, camBase.z - punch * .35);
      camera.lookAt(camLook.x + focusX * .18, camLook.y, camLook.z);
      camera.rotateZ(nr * sh * .03); }
      camera.updateMatrixWorld();
      sparks.update(dt, camera); smoke.update(dt, camera); trail.update(t, camera); flashes.update(dt, camera);
      flash *= Math.pow(.0005, dt); hurt *= Math.pow(.08, dt); aberr *= Math.pow(.01, dt);
      const u = post.composite.uniforms;
      u.flash.value = flash; u.hurt.value = hurt; u.aberr.value = aberr; u.time.value = t;
      u.sat.value = 1 - Math.min(.6, hurt * .8);
    }

    const this_ = {
      renderer, scene, camera, tex, hall, sparks, smoke, trail, flashes, NOISE_GLSL,
      update, render: () => post.render(scene, camera),
      shake: a => { trauma = clamp(trauma + a, 0, 1); },
      flash: (c, a) => { flashColor.setRGB(...c); flash = Math.max(flash, a); },
      hurt: a => { hurt = Math.max(hurt, a); },
      aberration: a => { aberr = Math.max(aberr, a); },
      punch: a => { punch = Math.max(punch, a); },
      post
    };
    return this_;
  }
  return { create };
})();
