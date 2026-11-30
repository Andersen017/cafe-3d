import * as T from 'three';

// Procedural finishes repeat in model metres, including on the surveyed polygonal tops.
function finishTexture(wood) {
  const size=256, bytes=new Uint8Array(size*size*4);
  let seed=87317;
  const random=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
  function pixel(x,y,c,delta){
    const i=4*((y%size)*size+x%size);
    for(let k=0;k<3;k++)bytes[i+k]=Math.max(0,Math.min(255,c[k]+delta));
    bytes[i+3]=255;
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const grain=Math.sin(y*.56+2*Math.sin(x*2*Math.PI/size)+Math.sin(y*.09));
    pixel(x,y,wood?[96,55,35]:[125,91,72],wood?grain*12+random()*8:random()*16);
  }
  if(!wood)for(let n=0;n<3600;n++){
    const x=Math.floor(random()*size),y=Math.floor(random()*size),r=1+Math.floor(random()*3);
    const color=[[205,184,158],[83,60,48],[164,127,99],[228,212,182]][n%4];
    for(let i=0;i<r;i++)for(let j=0;j<r-i;j++)pixel(x+i,y+j,color,random()*12);
  }
  const map=new T.DataTexture(bytes,size,size);
  map.wrapS=map.wrapT=T.RepeatWrapping;map.colorSpace=T.SRGBColorSpace;
  map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;
  map.needsUpdate=true;return map;
}
function mappedGeometry(mesh) {
  const geometry=mesh.geometry.clone(),p=geometry.attributes.position,n=geometry.attributes.normal;
  const uv=[];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    if(Math.abs(n.getY(i))>.65)uv.push(x,z);
    else uv.push(y,Math.abs(n.getX(i))>.65?z:x);
  }
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));return geometry;
}
export function theatreInterior(elements,objects) {
  const mat=(color,roughness,metalness=0,extra={})=>new T.MeshStandardMaterial({color,roughness,metalness,...extra});
  const walnut=mat(0xffffff,.38,0,{map:finishTexture(true)}),terrazzo=mat(0xffffff,.32,0,{map:finishTexture(false)});
  const brass=mat(0xb59355,.3,.58),leather=mat(0xa16039,.54),ivory=mat(0xf1dfc8,.78);
  const opal=mat(0xffefd7,.35,0,{emissive:0xffd5a0,emissiveIntensity:.7});
  const switches=[];
  function replace(mesh,material){
    const source=mesh.material,geometry=mesh.geometry,styled=material.map?mappedGeometry(mesh):geometry;
    switches.push(on=>{mesh.material=on?material:source;mesh.geometry=on?styled:geometry;});
  }
  function extras(parent){
    const group=new T.Group();parent.add(group);group.visible=false;
    switches.push(on=>group.visible=on);return group;
  }
  function add(parent,geo,m,x,y,z){
    const mesh=new T.Mesh(geo,m);mesh.position.set(x,y,z);parent.add(mesh);mesh.receiveShadow=true;return mesh;
  }
  const floorId='design.interior-001';
  for(const e of elements){
    const root=objects.get(e.id),s=e.geometry,first=root.children[0];
    if(e.id===floorId){
      replace(first,terrazzo);
      const group=extras(root);
      for(const [x0,x1,z] of [[1.1,8.9,-8.7],[1.1,5.6,-6.8]]){
        add(group,new T.CylinderGeometry(.016,.016,x1-x0,12),brass,(x1+x0)/2,3.01,z).rotation.z=Math.PI/2;
        for(let i=0;i<4;i++){
          const x=x0+(x1-x0)*i/3;
          if(i===0||i===3)add(group,new T.CylinderGeometry(.012,.012,.29,12),brass,x,3.155,z);
          add(group,new T.CylinderGeometry(.014,.014,.16,12),brass,x,2.93,z);
          add(group,new T.SphereGeometry(.12,24,16),opal,x,2.74,z);
        }
      }
      // A room-sized ceiling finish follows the exact hall boundary.
      const ceiling=first.clone();ceiling.geometry=first.geometry;ceiling.material=ivory;
      ceiling.position.y+=3.29;group.add(ceiling);
    }else if(e.layer==='ar.walls.inner'&&s.center?.[2]<-3.75&&first?.isMesh)replace(first,ivory);
    else if(e.id.startsWith('tx-dining-'))replace(first,walnut);
    else if(s.kind==='chair'&&s.center[2]<-3.75&&s.center[2]>-10.535&&s.center[0]>0&&s.center[0]<10.535){
      const [w,h,d]=s.size,group=extras(root),seat=Math.min(.46,h*.55)-h/2;
      const cushion=add(group,new T.SphereGeometry(1,32,16),leather,0,seat,0);
      cushion.scale.set(w*.49,.052,d*.46);
      const shell=new T.Shape();
      shell.absellipse(0,0,w*.5,d*.48,0,Math.PI,false);
      shell.absellipse(0,0,w*.5-.035,d*.48-.035,Math.PI,0,true);shell.closePath();
      const back=add(group,new T.ExtrudeGeometry(shell,{depth:h/2-seat-.10,bevelSize:.014,bevelThickness:.014,bevelSegments:3,curveSegments:20}),leather,0,h/2-.022,0);
      back.rotation.x=Math.PI/2;
      const originals=root.children.slice(0,2);switches.push(on=>originals.forEach(m=>m.visible=!on));
    }else if(/^equipment\.D[1-6]$/.test(e.catalogId)){
      replace(first,walnut);
      const group=extras(root),[w,h,d]=s.size;
      if(s.kind==='corner_display'){
        const band=first.clone();band.material=brass;band.scale.y=.1;group.add(band);
      }else{
        if(e.catalogId==='equipment.D4')add(group,new T.BoxGeometry(w*.99,h*.92,d*.97),walnut,0,-h*.035,0);
        add(group,new T.BoxGeometry(w+.002,.059,d+.002),brass,0,-h/2+.033,0);
      }
    }
  }
  return enabled=>switches.forEach(fn=>fn(enabled));
}
