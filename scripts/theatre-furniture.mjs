import * as T from 'three';

const TAU=Math.PI*2;
const vector=(x,y,z)=>new T.Vector3(x,y,z);
const surface=(color,roughness,metalness=0,options={})=>new T.MeshStandardMaterial({color,roughness,metalness,...options});
function seeded(seed){
  return ()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
}
function makeFinish(size,paint){
  const rgb=new Uint8Array(size*size*4),relief=new Uint8Array(size*size*4);
  function put(x,y,r,g,b,height){
    const i=4*(((y+size)%size)*size+(x+size)%size);
    rgb.set([r,g,b,255],i);
    relief.set([height,height,height,255],i);
  }
  paint(size,put,seeded(128893));
  function texture(bytes,color){
    const map=new T.DataTexture(bytes,size,size);
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.colorSpace=color?T.SRGBColorSpace:T.NoColorSpace;
    map.generateMipmaps=true;
    map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;
    map.anisotropy=4;map.needsUpdate=true;
    return map;
  }
  return {map:texture(rgb,true),bumpMap:texture(relief,false)};
}
// CC0 surface scans, locally graded and resized for the interactive model.
const theatreAsset=new URL('../assets/textures/',import.meta.url);
function photoTexture(file,color,repeat,fallback) {
  let map;
  if(typeof document==='undefined'){
    map=new T.DataTexture(new Uint8Array([...fallback,255]),1,1);
    map.needsUpdate=true;
  }else{
    map=new T.TextureLoader().load(new URL(file,theatreAsset).href);
  }
  map.colorSpace=color?T.SRGBColorSpace:T.NoColorSpace;
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.repeat.set(repeat,repeat);
  map.anisotropy=4;
  return map;
}
function aggregateTexture(n,put,random){
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const s=(random()-.5)*18+3*Math.sin(TAU*(x/n+y/n));
    put(x,y,114+s*.55,87+s*.55,72+s*.55,126+s*.15);
  }
  const chips=[[213,194,163],[171,147,118],[101,69,57],[215,203,177],[80,61,51],[169,116,82],[146,112,92]];
  for(let i=0;i<22000;i++){
    const cx=Math.floor(random()*n),cy=Math.floor(random()*n),a=random()*TAU,r=(.45+random()**3*3.1),aspect=.38+.58*random();
    const c=chips[Math.floor(random()*chips.length)],ca=Math.cos(a),sa=Math.sin(a);
    const radius=Math.ceil(r);
    for(let y=-radius;y<=radius;y++)for(let x=-radius;x<=radius;x++){
      const u=(ca*x+sa*y)/r,v=(-sa*x+ca*y)/(r*aspect);
      if(Math.abs(u)*.55+Math.abs(v)<1 && u*u+v*v<1.04){
        const shade=4*(u+v);put(cx+x,cy+y,c[0]+shade,c[1]+shade,c[2]+shade,130);
      }
    }
  }
}
function hideBase(root,switches){
  const originals=root.children.map(mesh=>[mesh,mesh.visible]);
  switches.push(on=>originals.forEach(([mesh,visible])=>mesh.visible=visible&&!on));
}
export function theatreMaterials(){
  // American Walnut Veneer — Jenelle van Heerden, https://polyhaven.com/a/american_walnut_veneer .
  // Mapped in metres. The scan grain runs along U: elevation Y for fronts, plan X for tops.
  const walnut=surface(0xffffff,.68,0,{
    map:photoTexture('theatre-walnut-diffuse.jpg',true,.83,[86,49,32]),
    roughnessMap:photoTexture('theatre-walnut-rough.jpg',false,.83,[141,141,141])
  });
  const terrazzo=surface(0xffffff,.32,0,{...makeFinish(512,aggregateTexture),bumpScale:.0003});
  // Brown Leather, https://polyhaven.com/a/brown_leather . Satin cognac stain over measured grain.
  const leather=surface(0xffffff,.80,0,{
    map:photoTexture('theatre-leather-diffuse.jpg',true,1.9,[128,77,52]),
    roughnessMap:photoTexture('theatre-leather-rough.jpg',false,1.9,[168,168,168]),
    normalMap:photoTexture('theatre-leather-nor_gl.jpg',false,1.9,[128,128,255]),
    normalScale:new T.Vector2(.29,.29)
  });
  return {walnut,leather,terrazzo,brass:surface(0xbc9456,.29,.62)};
}

const metal=surface(0x302a25,.42,.53),welt=surface(0x93542c,.54);
const leaf=surface(0x526447,.66),porcelain=surface(0xefe9d2,.54);
const vase=surface(0xa6c2b9,.12,.02,{transparent:true,opacity:.48,depthWrite:false,side:T.DoubleSide});
const VERTICAL=vector(0,1,0);
function rod(parent,a,b,top,bottom,material,add){
  const direction=b.clone().sub(a),center=a.clone().add(b).multiplyScalar(.5);
  const object=add(parent,new T.CylinderGeometry(top,bottom,direction.length(),10),material,center.x,center.y,center.z);
  object.quaternion.setFromUnitVectors(VERTICAL,direction.normalize());
}
function upholsteredChair(s,group,helpers){
  const {add,leather,brass}=helpers,[w,h,d]=s.size;
  const seat=Math.min(.46,h*.55)-h/2;
  for(const x of [-1,1])for(const z of [-1,1]){
    const foot=vector(w*x*.425,-h/2,d*z*.4),ankle=foot.clone().add(vector(0,.026,0));
    rod(group,foot,ankle,.010,.009,brass,add);
    rod(group,ankle,vector(w*x*.285,seat-.026,d*z*.27),.017,.010,metal,add);
  }
  const cushion=add(group,new T.SphereGeometry(1,36,16),leather,0,seat,-d*.025);
  cushion.scale.set(w*.478,.055,d*.455);
  const positions=[],indices=[],uv=[],points=[];
  const loops=40,ring=12;
  // Tub back with lowered arms. A rounded section closes continuously around the rim.
  for(let i=0;i<=loops;i++){
    const t=i/loops,a=(-.15+1.30*t)*Math.PI;
    const rx=w*.46,rz=d*.425,edge=Math.sin(Math.PI*t)**.75;
    const top=seat+.09+(h/2-seat-.096)*edge;
    const base=seat+.01,mid=(top+base)/2;
    const nx=Math.cos(a),nz=Math.sin(a);
    for(let k=0;k<ring;k++){
      const b=TAU*k/ring,cr=Math.cos(b),sr=Math.sin(b);
      const thickness=.018*Math.sign(cr)*Math.abs(cr)**.45;
      positions.push((rx+thickness)*nx,mid+(top-base)/2*Math.sign(sr)*Math.abs(sr)**.27,(rz+thickness)*nz);
      uv.push(t*1.6,k/ring*.6);
    }
    points.push(vector(rx*nx,top+.001,rz*nz));
  }
  for(let i=0;i<loops;i++)for(let k=0;k<ring;k++){
    const a=i*ring+k,b=i*ring+(k+1)%ring;
    indices.push(a,b,a+ring,b,b+ring,a+ring);
  }
  for(let j=1;j<ring-1;j++){
    indices.push(0,j+1,j,loops*ring,loops*ring+j,loops*ring+j+1);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);geo.computeVertexNormals();
  add(group,geo,leather,0,0,0);
  add(group,new T.TubeGeometry(new T.CatmullRomCurve3(points),42,.0022,6,false),welt,0,0,0);
}
function centerpiece(x,y,z,group,add){
  const shell=[new T.Vector2(.023,0),new T.Vector2(.036,.012),new T.Vector2(.035,.058),new T.Vector2(.018,.087),new T.Vector2(.019,.098)];
  add(group,new T.LatheGeometry(shell,20),vase,x,y,z);
  const buds=new T.InstancedMesh(new T.IcosahedronGeometry(.009,1),porcelain,18);
  const dummy=new T.Object3D();
  for(let i=0;i<6;i++){
    const a=i*2.39996,x2=x+.04*Math.cos(a),z2=z+.04*Math.sin(a),y2=y+.17+.05*(i%3)/2;
    rod(group,vector(x,y+.01,z),vector(x2,y2,z2),.0014,.0021,leaf,add);
    for(let j=0;j<3;j++){
      dummy.position.set(x2+.007*Math.cos(a+j*2.09),y2+.007*(j%2),z2+.007*Math.sin(a+j*2.09));
      dummy.updateMatrix();buds.setMatrixAt(i*3+j,dummy.matrix);
    }
  }
  group.add(buds);
}
function diningTable(e,root,helpers){
  const {extras,replace,add,switches,brass,walnut}=helpers;
  const s=e.geometry,[x,,z]=s.center,height=s.size[1],top=s.base+height;
  const baseLegs=root.children.slice(1).map(obj=>[obj,obj.visible]);
  switches.push(on=>baseLegs.forEach(([obj,visible])=>obj.visible=visible&&!on));
  replace(root.children[0],walnut);
  const group=extras(root);
  for(const [px,pz] of s.footprint){
    const foot=vector(x+(px-x)*.84,s.base,z+(pz-z)*.84),ankle=foot.clone().add(vector(0,.035,0));
    rod(group,foot,ankle,.015,.013,brass,add);
    rod(group,ankle,vector(x+(px-x)*.70,top-.035,z+(pz-z)*.70),.023,.015,metal,add);
  }
  centerpiece(x,top,z,group,add);
}
export function styleFurniture(e,root,helpers){
  const s=e.geometry;
  if(!s.center||s.center[2]>=-3.75||s.center[2]<=-10.535||s.center[0]<=0||s.center[0]>=10.535)return false;
  if(e.id.startsWith('tx-dining-')){diningTable(e,root,helpers);return true;}
  if(s.kind!=='chair')return false;
  hideBase(root,helpers.switches);
  upholsteredChair(s,helpers.extras(root),helpers);
  return true;
}
