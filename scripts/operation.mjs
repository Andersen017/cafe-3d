import * as THREE from 'three';
export const buildStages=[
 {name:'Подготовка площадки',layers:[]},
 {name:'Подземные сети и подготовка',layers:['nvk.water','nvk.sewer','nvk.storm','nvk.wells','kr.preparation.sand','kr.preparation.concrete']},
 {name:'Фундамент и плита',layers:['kr.slab','kr.sleeves','kr.footings','kr.outline','kr.rebar']},
 {name:'Каркас и кровля',layers:['lstk.walls','lstk.roof','lstk.canopy','ar.roof.core','ar.canopy']},
 {name:'Тёплый контур',layers:['ar.floors','ar.floor.build-up','ar.lstk.infill','ar.walls.core','ar.walls.inner','ar.walls.outer','ar.partitions','ar.glazing','ar.doors','ar.roof.outer','ar.roof.inner','ar.terrace']},
 {name:'Инженерные системы',layers:['vk.','ov.','aps.','soue.','em.','pilot.systems']},
 {name:'Готовый объект',layers:['*']}
];
export function stageIncludes(id,stage){return (id.startsWith('env.')&&(!['env.people','env.transport'].includes(id)||stage===6))||id.startsWith('nvk.context.')||buildStages.slice(0,stage+1).some(s=>s.layers.some(p=>p==='*'||(p.endsWith('.')?id.startsWith(p):id===p)));}
export function pointOnRoute(points,distance){
 let left=distance;for(let i=1;i<points.length;i++){const a=new THREE.Vector3(...points[i-1]),b=new THREE.Vector3(...points[i]),len=a.distanceTo(b);if(left<=len||i===points.length-1)return {position:a.lerp(b,Math.min(1,left/(len||1))),direction:b.sub(new THREE.Vector3(...points[i-1])).normalize()};left-=len;}return null;
}
export function createOperation({data,flows,scene,layers,elementObjects}){
 const group=new THREE.Group();group.name='operation-overlays';group.visible=false;scene.add(group);
 const plan=new THREE.Group();plan.name='floor-plan-reference';scene.add(plan);
 const lineMat=new THREE.LineBasicMaterial({color:0x53665d,transparent:true,opacity:.85,depthTest:false});
 for(const e of data.elements){const g=e.geometry;if(!['ar.partitions','ar.lstk.infill','ar.walls.core'].includes(e.layer)||g.type!=='box'||(g.center[1]-g.size[1]/2)>1.2||(g.center[1]+g.size[1]/2)<1.2)continue;
  const [x,,z]=g.center,[w,,h]=g.size;const p=[[x-w/2,.025,z-h/2],[x+w/2,.025,z-h/2],[x+w/2,.025,z+h/2],[x-w/2,.025,z+h/2],[x-w/2,.025,z-h/2]];
  const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(p.map(p=>new THREE.Vector3(...p))),lineMat);line.renderOrder=5;plan.add(line);
 }
 const triangle=new THREE.ConeGeometry(.045,.16,5),sphere=new THREE.SphereGeometry(.065,7,5),white=new THREE.MeshBasicMaterial({color:0xffffff,depthTest:false,transparent:true,opacity:.95});
 const moving=[];
 function addRoute(route,kind=route.kind){const p=route.points,length=p.slice(1).reduce((n,b,i)=>n+new THREE.Vector3(...b).distanceTo(new THREE.Vector3(...p[i])),0);if(length<.3)return;
  const objects=[];for(let i=0;i<Math.min(5,Math.max(1,Math.ceil(length/2.4)));i++){const m=new THREE.Mesh(kind==='signal'?sphere:triangle,white.clone());m.renderOrder=50;group.add(m);objects.push(m);}
  moving.push({...route,kind,length,objects,phase:(moving.length*.381)%1});
 }
 for(const r of flows.routes)addRoute(r);
 // Small local air jets at source diffusers/cassettes: illustrative, not a CFD volume.
 for(const e of data.elements.filter(e=>(e.id.startsWith('issue.cassette.')||e.name.includes('диффузор'))&&e.geometry.center)){
  const [x,y,z]=e.geometry.center;
  for(const dx of [-.22,.22])addRoute({elementId:e.id,layer:e.layer,kind:'air',points:[[x+dx,y-.12,z],[x+dx*2,y-.55,z+.15],[x+dx*2.8,y-.95,z+.35]]});
 }
 const fire=[];
 const detectors=data.elements.filter(e=>e.layer==='aps.devices'&&e.geometry.type==='box');
 const alarms=data.elements.filter(e=>e.layer==='soue.devices'&&e.geometry.type==='box');
 for(const e of [...detectors,...alarms]){const o=elementObjects.get(e.id);if(!o)continue;o.updateWorldMatrix(true,false);const p=new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());const m=new THREE.Mesh(new THREE.SphereGeometry(.12,8,6),new THREE.MeshBasicMaterial({color:e.layer==='aps.devices'?0xff5740:0xffbf45,depthTest:false,transparent:true}));m.position.copy(p);m.visible=false;m.renderOrder=51;group.add(m);fire.push({e,m});}
 let mode='normal',focus='all',clock=0,fireStart=0,lastAppearance='';
 const appearances=[];
 for(const e of data.elements){if(!/^(vk\.|nvk\.|ov\.|aps\.|soue\.|pilot\.)/.test(e.layer)&&e.layer!=='ar.floors')continue;
  elementObjects.get(e.id)?.traverse(o=>{if(!o.isMesh||Array.isArray(o.material))return;o.material=o.material.clone();appearances.push({material:o.material,layer:e.layer,kind:e.layer.startsWith('ov.')?'air':e.layer==='pilot.systems'?'signal':'',opacity:o.material.opacity,transparent:o.material.transparent,depthWrite:o.material.depthWrite});});
 }

 const belongs=r=>focus==='all'||focus==='water'&&['vk.cold','vk.hot','vk.warm','nvk.water'].includes(r.layer)||focus==='drain'&&['vk.drain','nvk.sewer','nvk.storm'].includes(r.layer)||focus==='air'&&r.kind==='air'||focus==='signal'&&r.kind==='signal';
 function update(dt,{active,animate,planVisible,hidden,networkView=active}){
  const appearanceKey=String(active)+'|'+focus+'|'+networkView;
  if(lastAppearance!==appearanceKey){lastAppearance=appearanceKey;for(const a of appearances){const floor=a.layer==='ar.floors'&&networkView,dim=active&&focus!=='all'&&!belongs(a)&&a.layer!=='ar.floors';a.material.opacity=floor?.18:dim?.12:a.opacity;a.material.transparent=floor||dim||a.transparent;a.material.depthWrite=floor||dim?false:a.depthWrite;}}

  group.visible=active;plan.visible=planVisible;if(active&&animate)clock+=dt;
  for(const r of moving){const show=active&&!!layers.get(r.layer)?.visible&&elementObjects.get(r.elementId)?.visible&&!hidden.has(r.elementId);
   r.objects.forEach((m,i)=>{m.visible=show;if(!show)return;const f=(clock*(r.kind==='signal'?.8:.55)/r.length+i/r.objects.length+r.phase)%1;const phase=r.kind==='signal'?(f<.5?2*f:2-2*f):f;
    const p=pointOnRoute(r.points,phase*r.length);m.position.copy(p.position);m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),p.direction);m.material.opacity=belongs(r)?.95:.12;
   });
  }
  for(const {e,m} of fire){const sensor=e.id===mode,alarm=e.layer==='soue.devices'&&clock-fireStart>1.5;m.visible=active&&mode!=='normal'&&(sensor||alarm)&&!!layers.get(e.layer)?.visible&&elementObjects.get(e.id)?.visible;m.scale.setScalar(.85+.3*Math.sin(clock*5));m.material.opacity=.55+.35*Math.sin(clock*5)**2;}
 }
 return {group,plan,detectors,update,setFocus(value){focus=value;},setEvent(value){mode=value;fireStart=clock;}};
}
