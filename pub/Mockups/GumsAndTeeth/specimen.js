/* Local Three.js r87. The tissue envelopes share a longitudinal axis. */
class ToothStudy {
  constructor(host) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({alpha:true, antialias:true});
    host.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, .1, 100);
    this.camera.position.set(0, .1, 8.6);
    this.tooth = new THREE.Group();
    this.scene.add(this.tooth);
    this.tooth.rotation.set(.05, -.24, -.13);
    this.scene.add(new THREE.HemisphereLight(0xfff9e9, 0x5d727d, 1.1));
    [[-4,5,6,0xffe6ce,1.1],[4,2,-3,0x9fe5ec,.8]].forEach(([x,y,z,color,intensity]) => {
      const light = new THREE.DirectionalLight(color,intensity);
      light.position.set(x,y,z);
      this.scene.add(light);
    });
    this.layers = [
      {color:0xf1dfbc, shine:90, profile:[[-.12,.63],[.12,.76],[.55,.88],[1,.87],[1.30,.73],[1.39,.38],[1.34,.01]]},
      {color:0xd9ac72, shine:26, profile:[[-2.15,.015],[-1.85,.13],[-1.25,.25],[-.65,.42],[-.12,.63],[.32,.68],[.8,.72],[1.08,.61],[1.16,.27],[1.10,.01]]},
      {color:0xac4c50, shine:55, profile:[[-2.08,.012],[-1.5,.04],[-.8,.085],[-.1,.14],[.33,.25],[.64,.32],[.80,.18],[.79,.01]]}
    ];
    this.yaw = -.24;
    let lastX;
    host.onpointerdown = e => { lastX=e.clientX;host.setPointerCapture(e.pointerId); };
    host.onpointermove = e => { if(lastX!==undefined){this.yaw+=(e.clientX-lastX)*.013;lastX=e.clientX;} };
    host.onlostpointercapture = () => {lastX=undefined;};
    this.resize = () => {
      if(host.hidden || !host.clientHeight) return;
      this.camera.aspect=host.clientWidth/host.clientHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(host.clientWidth,host.clientHeight,false);
    };
    window.addEventListener('resize',this.resize);
  }
  configure(level) {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,{low:1,balanced:1.5,high:2}[level]));
    this.fps={low:20,balanced:30,high:60}[level];
    while(this.tooth.children.length) {
      const mesh=this.tooth.children[0];
      this.tooth.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();
    }
    const slices={low:24,balanced:48,high:80}[level];
    this.layers.forEach(({color,shine,profile},layer) => {
      const path=new THREE.SplineCurve(profile.map(([y,r])=>new THREE.Vector2(r,y)));
      const rings=path.getPoints(slices);
      const geometry=new THREE.Geometry();
      const width=slices+2;
      rings.forEach(({x:r,y},row)=>{
        geometry.vertices.push(new THREE.Vector3(0,y,.009*layer));
        for(let i=0;i<=slices;i++){
          const a=Math.PI*i/slices;
          const bump=Math.max(0,y-.8)*.16*Math.cos(4*a);
          geometry.vertices.push(new THREE.Vector3(r*Math.cos(a),y+bump,-r*.82*Math.sin(a)+.009*layer));
        }
        if(row===0)return;
        for(let i=0;i<width;i++){
          const p=(row-1)*width+i, q=(row-1)*width+(i+1)%width;
          geometry.faces.push(new THREE.Face3(p,q,p+width),new THREE.Face3(q,q+width,p+width));
        }
      });
      // Close the section with a flat face slightly forward of the outer tissue.
      const shape=new THREE.Shape();
      rings.forEach(({x,y},i)=>i?shape.lineTo(x,y):shape.moveTo(x,y));
      rings.slice().reverse().forEach(({x,y})=>shape.lineTo(-x,y));
      geometry.merge(new THREE.ShapeGeometry(shape),new THREE.Matrix4().makeTranslation(0,0,.012*(layer+1)));
      geometry.faceVertexUvs[0]=[];
      geometry.computeFaceNormals();geometry.computeVertexNormals();
      const mesh=new THREE.Mesh(geometry,new THREE.MeshPhongMaterial({color,shininess:shine,side:THREE.DoubleSide}));
      mesh.position.y=.35;this.tooth.add(mesh);
    });
    this.resize();
  }
  show() {
    this.host.hidden=false;this.resize();cancelAnimationFrame(this.frame);
    let previous=-Infinity;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const draw=time=>{
      if(time-previous>=1000/this.fps-1) {
        this.tooth.rotation.y=this.yaw+(reduced?0:.14*Math.sin(time*.00045));
        this.renderer.render(this.scene,this.camera);previous=time;
      }
      this.frame=requestAnimationFrame(draw);
    };
    this.frame=requestAnimationFrame(draw);
  }
  hide(){cancelAnimationFrame(this.frame);this.host.hidden=true;}
}
