import * as T from 'three';

const satin = (color, roughness, metalness=0, extra={}) =>
  new T.MeshStandardMaterial({color,roughness,metalness,...extra});
const steel=satin(0x8c867c,.26,.68), bronze=satin(0x756047,.37,.53);
const glass=new T.MeshPhysicalMaterial({
  color:0xc2dedc,roughness:.09,metalness:.12,clearcoat:1,transparent:true,
  opacity:.135,depthWrite:false,side:T.DoubleSide
});
// At grazing angles a curved pane reflects the window much more strongly.
glass.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
    float incidence=1.0-abs(dot(normalize(normal),normalize(vViewPosition)));
    float fresnel=pow(clamp(incidence,0.0,1.0),2.6);
    vec3 reflection=reflect(-normalize(vViewPosition),normal);
    float skyBand=smoothstep(.35,.52,reflection.y)*(1.0-smoothstep(.62,.85,reflection.y));
    diffuseColor.a+=fresnel*.23+skyBand*.075;
    outgoingLight+=vec3(.20,.26,.28)*(fresnel+skyBand*.4);
    #include <opaque_fragment>
  `);
};
const shelf=satin(0x8f9288,.31,.36,{side:T.DoubleSide});
const glassEdge=satin(0x80a5a4,.16,.22),tray=satin(0xb5aa98,.32,.6);
const hidden=new T.MeshBasicMaterial({visible:false});
const kickFinishes=new WeakMap();
const glow=new T.MeshBasicMaterial({color:0xf5c990});
const dough=satin(0xb3742f,.65),toasted=satin(0x984b1d,.57),
  cream=satin(0xe6bf8c,.46),chocolate=satin(0x47261b,.32),
  berry=satin(0xa41f32,.34),strawberry=satin(0xb52d27,.42);
const box=new T.BoxGeometry(1,1,1),sphere=new T.SphereGeometry(1,16,12),
  cylinder=new T.CylinderGeometry(1,1,1,20);
const scratch=new T.Object3D();

// Batch the product display by geometry and material within each refrigeration module.
function batches(parent){
  const grouped=new Map();
  return {
    put(shape,material,position,scale,yaw=0) {
      const key=shape.uuid+material.uuid;
      if(!grouped.has(key))grouped.set(key,{shape,material,matrices:[]});
      scratch.position.copy(position);scratch.scale.fromArray(scale);scratch.rotation.set(0,yaw,0);
      scratch.updateMatrix();grouped.get(key).matrices.push(scratch.matrix.clone());
    },
    finish(){
      for(const {shape,material,matrices} of grouped.values()){
        const mesh=new T.InstancedMesh(shape,material,matrices.length);
        matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.receiveShadow=true;
        mesh.computeBoundingSphere();parent.add(mesh);
      }
    }
  };
}
// One curved, tapered laminated roll; ridges and browning follow the folds.
function croissantGeometry(){
  const vertices=[],colors=[],indices=[],length=40,ring=16;
  const baked=new T.Color(0x9f4f1d),butter=new T.Color(0xe5a34d);
  for(let i=0;i<=length;i++){
    const t=i/length,u=t*2-1;
    const envelope=.18+.82*Math.pow(Math.sin(Math.PI*t),.68);
    const ridge=.5+.5*Math.cos(t*2*Math.PI*7);
    const r=envelope*(.026+.009*ridge);
    for(let j=0;j<=ring;j++){
      const a=2*Math.PI*j/ring;
      vertices.push(u*.085,.011+envelope*.024+r*.76*Math.sin(a),u*u*.050+r*1.1*Math.cos(a));
      const c=baked.clone().lerp(butter,.19+.67*ridge);
      colors.push(c.r,c.g,c.b);
      if(i<length&&j<ring){const k=i*(ring+1)+j;indices.push(k,k+1,k+ring+1,k+1,k+ring+2,k+ring+1);}
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals();return g;
}
const flakyRoll=croissantGeometry(),flakyCrust=satin(0xffffff,.52,0,{vertexColors:true,side:T.DoubleSide});

function bakedGoods(batch,center,yaw,kind,factor){
  const point=(x,y,z)=>new T.Vector3(center.x+x*Math.cos(yaw)+z*Math.sin(yaw),
    center.y+y,center.z-x*Math.sin(yaw)+z*Math.cos(yaw));
  const put=(shape,m,x,y,z,scale,turn=0)=>batch.put(shape,m,point(x*factor,y*factor,z*factor),scale.map(k=>k*factor),yaw+turn);
  if(kind===0){
    put(flakyRoll,flakyCrust,0,0,-.013,[1,1,1]);
  }else if(kind===1){
    put(cylinder,dough,0,.021,0,[.063,.041,.059]);
    put(sphere,cream,0,.045,0,[.059,.014,.056]);
    for(let i=0;i<8;i++){
      const a=i*2.4;put(sphere,i%3?berry:strawberry,Math.cos(a)*.035,.059,Math.sin(a)*.031,[.016,.019,.015]);
    }
  }else if(kind===2){
    put(sphere,dough,0,.021,0,[.067,.023,.027]);
    put(sphere,chocolate,0,.037,0,[.063,.012,.024]);
    for(let i=-2;i<=2;i++)put(sphere,cream,i*.018,.047,0,[.002,.002,.013],-.26);
  }else{
    put(box,chocolate,0,.032,0,[.105,.056,.075]);
    put(box,cream,0,.031,0,[.106,.010,.076]);
    put(box,cream,0,.066,0,[.105,.014,.075]);
    put(box,chocolate,0,.082,0,[.105,.019,.075]);
    for(let i=0;i<3;i++)put(sphere,i===0?strawberry:berry,.014*(1-i),.10,.011*Math.sin(i),[.012,.014,.011]);
  }
}

function strip(group,a,b,radius,material){
  const direction=new T.Vector3().subVectors(b,a);
  const m=new T.Mesh(cylinder,material);
  m.position.addVectors(a,b).multiplyScalar(.5);
  m.scale.set(radius,direction.length(),radius);
  m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),direction.normalize());
  group.add(m);
}
function surface(group,rows,material){
  const positions=[],indices=[];
  rows.forEach(([a,b],i)=>{
    positions.push(...a.toArray(),...b.toArray());
    if(i>0){const j=i*2;indices.push(j-2,j-1,j,j,j-1,j+1);}
  });
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setIndex(indices);geo.computeVertexNormals();
  const m=new T.Mesh(geo,material);m.receiveShadow=true;group.add(m);
  return m;
}

export function styleCase(e,root,{extras,replace,add,walnut,brass}){
  const s=e.geometry,[w,h,d]=s.size,base=root.children[0],source=root.children.slice();
  const group=extras(root);
  replace(base,walnut);
  if(e.catalogId==='equipment.D4'){
    const carcass=add(group,new T.BoxGeometry(w*.988,h-.047,d*.99),walnut,0,-.02,0);
    replace(carcass,walnut);
    add(group,new T.BoxGeometry(w,.043,d),brass,0,-h/2+.028,0);
    add(group,new T.BoxGeometry(w,.007,d),bronze,0,h/2-.039,0);
    return;
  }
  const corner=s.kind==='corner_display';
  const y0=corner?s.base:-h/2;
  const front=s.rotation>1?1:-1;
  const p=corner?s.footprint:[
    [w/2,-front*d/2],[-w/2,-front*d/2],[-w/2,front*d/2],[w/2,front*d/2]
  ];
  // Both angular modules use their issued four-sided footprint in source coordinates.
  const point=(u,v,y)=>{
    const x0=T.MathUtils.lerp(p[1][0],p[0][0],u),z0=T.MathUtils.lerp(p[1][1],p[0][1],u);
    const x1=T.MathUtils.lerp(p[2][0],p[3][0],u),z1=T.MathUtils.lerp(p[2][1],p[3][1],u);
    return new T.Vector3(T.MathUtils.lerp(x0,x1,v),y0+y,T.MathUtils.lerp(z0,z1,v));
  };
  source.slice(1).forEach(m=>replace(m,hidden));
  if(!kickFinishes.has(brass)){
    const finish=brass.clone();
    finish.polygonOffset=true;finish.polygonOffsetFactor=-2;finish.polygonOffsetUnits=-2;
    kickFinishes.set(brass,finish);
  }
  const kick=base.clone();kick.material=kickFinishes.get(brass);
  if(corner)kick.scale.y=.052/(h*.55);
  else{kick.scale.y=.052/(h*.55);kick.position.y=y0+.026;}
  group.add(kick);
  const profile=[[.993,.55],[.993,.73],[.983,.79],[.952,.85],[.901,.903],
    [.828,.944],[.74,.973],[.637,.991],[.52,.998],[.045,.998]];
  const rails=profile.map(([v,y])=>[point(.022,v*.975,h*y-.012),point(.978,v*.975,h*y-.012)]);
  surface(group,rails,glass);
  for(const end of [0,1]){
    for(let i=1;i<rails.length;i++)strip(group,rails[i-1][end],rails[i][end],.008,steel);
    strip(group,rails.at(-1)[end],point(end ? .978 : .022,.045,h*.55),.008,steel);
  }
  for(const i of [0,rails.length-1])strip(group,...rails[i],.009,steel);
  strip(group,...rails[7],.0025,glassEdge);
  const batch=batches(group);
  const variant=Number(e.catalogId.slice(-1));
  for(const [tier,y,vFront] of [[0,.562,.946],[1,.711,.84],[2,.855,.68]]){
    const left=point(.024,vFront,h*y),right=point(.976,vFront,h*y);
    surface(group,[[point(.024,.068,h*y),point(.976,.068,h*y)],[left,right]],shelf);
    strip(group,left,right,.007,bronze);
    strip(group,point(.03,vFront-.012,h*y-.008),point(.97,vFront-.012,h*y-.008),.004,glow);
    const rows=tier===0?2:1;
    for(let row=0;row<rows;row++){
      const v=rows===2 ? .29+row*.43 : (.07+vFront)/2;
      const start=point(0,v,0),end=point(1,v,0),axis=end.clone().sub(start);
      const count=Math.max(2,Math.floor(axis.length()/.245));
      const yaw=-Math.atan2(axis.z,axis.x);
      const mid=point(.5,v,h*y+.007);
      batch.put(box,tray,mid,[axis.length()*.925,.014,rows===2?.165:.19],yaw);
      for(let n=0;n<count;n++){
        const type=(variant+tier+row+Math.floor(n/2))%4;
        const maxWidth=axis.length()/count*.86;
        const factor=Math.min(1.46,maxWidth/(type===0?.17:.14))*(.94+.06*Math.sin(variant+n));
        bakedGoods(batch,point((n+.5)/count,v+.012*Math.sin(n),h*y+.017),
          yaw+.13*Math.sin(n+row+tier),type,factor);
      }
    }
  }
  batch.finish();
}
