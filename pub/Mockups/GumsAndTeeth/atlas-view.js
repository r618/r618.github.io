/* A photograph mapped onto a shallow relief. Keep target locations in plate coordinates. */
class AtlasView {
  constructor(plate,image) {
    this.plate=plate;
    this.renderer=new THREE.WebGLRenderer({alpha:true,antialias:false,powerPreference:'low-power'});
    this.renderer.setClearColor(0x0d1921,0);
    this.canvas=this.renderer.domElement;
    this.canvas.className='relief';
    const sample=document.createElement('canvas');
    sample.width=144;sample.height=96;
    const context=sample.getContext('2d');
    context.drawImage(image,0,0,144,96);
    const pixels=context.getImageData(0,0,144,96).data;
    const surface=new THREE.PlaneGeometry(3,2,143,95);
    surface.vertices.forEach((v,i)=>{
      const r=pixels[i*4], g=pixels[i*4+1], b=pixels[i*4+2];
      const foreground=Math.min(1,Math.max(0,(r-b+3)/35));
      v.z=foreground*(.09+.18*Math.sqrt(Math.max(0,1-v.x*v.x/2.5))+.04*g/255);
    });
    const map=new THREE.Texture(image);
    map.minFilter=THREE.LinearFilter;map.generateMipmaps=false;map.needsUpdate=true;
    this.mesh=new THREE.Mesh(surface,new THREE.MeshBasicMaterial({map}));
    this.scene=new THREE.Scene();this.scene.add(this.mesh);
    this.camera=new THREE.OrthographicCamera(-1.5,1.5,1,-1,.1,10);
    this.camera.position.z=3;
    this.x=0;this.y=0;
    plate.addEventListener('pointermove',event=>{
      const rect=plate.getBoundingClientRect();
      this.x=(event.clientX-rect.left)/rect.width-.5;this.y=(event.clientY-rect.top)/rect.height-.5;
    });
    plate.addEventListener('pointerleave',()=>{this.x=0;this.y=0;});
    plate.insertBefore(this.canvas,plate.querySelector('#targets'));
    this.reduced=matchMedia('(prefers-reduced-motion: reduce)');
    this.configure();
    this.observer=new ResizeObserver(()=>this.refresh());
    this.observer.observe(plate);
    document.addEventListener('visibilitychange',()=>this.refresh());
  }
  configure() {
    this.level=document.getElementById('quality').value;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,{low:.75,balanced:1.25,high:2}[this.level]));
    this.refresh();
  }
  refresh(){
    cancelAnimationFrame(this.frame);
    if(this.plate.hidden||!this.plate.clientWidth||document.hidden)return;
    this.renderer.setSize(this.plate.clientWidth,this.plate.clientHeight,false);
    const interval={low:100,balanced:40,high:1000/60}[this.level];
    let last=-Infinity;
    const draw=time=>{
      if(this.plate.hidden||document.hidden)return;
      if(time-last>=interval-1){
        const moving=!this.reduced.matches && document.body.dataset.screen==='intro';
        const yaw=moving?.025*Math.sin(time*.0003)+this.x*.10:0;
        const pitch=moving?this.y*.06:0;
        this.mesh.rotation.y+=(yaw-this.mesh.rotation.y)*.15;
        this.mesh.rotation.x+=(pitch-this.mesh.rotation.x)*.15;
        this.renderer.render(this.scene,this.camera);last=time;
      }
      if(document.body.dataset.screen==='intro'&&!this.reduced.matches)this.frame=requestAnimationFrame(draw);
    };
    this.frame=requestAnimationFrame(draw);
  }
}
