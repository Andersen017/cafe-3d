import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createDesignController,nextDesign} from './designs.mjs';
import {walkBlocked,moveWalker} from './walk.mjs';
import {routeConnectivity} from './connectivity.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=async p=>JSON.parse(await fs.readFile(path.join(root,p),'utf8'));
const data=await read('model/canonical.json'),coverage=await read('model/source-coverage.json'),checks=[];
const hash=b=>createHash('sha256').update(b).digest('hex');
const check=async(name,fn)=>{await fn();checks.push(name);};
const get=id=>{const e=data.elements.find(e=>e.id===id);assert(e,id);return e;};
await check('Unique IDs and complete references',()=>{
 assert.equal(new Set(data.elements.map(e=>e.id)).size,data.elements.length);
 assert.equal(new Set(data.layers.map(e=>e.id)).size,data.layers.length);
 for(const e of data.elements){assert(data.layers.some(l=>l.id===e.layer),e.id);assert(data.materials[e.material],e.id);for(const id of e.sources||[])assert(data.sources.some(s=>s.id===id),id);}
});
await check('All 12 issued PDF identities are bound to current r16 sources',()=>{
 assert.equal(coverage.sources.length,12);
 for(const s of coverage.sources){const source=data.sources.find(v=>v.id==='r16.'+s.section);assert.equal(source?.sha256?.pdf,s.sha256,s.section);}
});
await check('Physical source files still match all 24 frozen issued hashes',async()=>{
 const issued=process.env.CAFE_ISSUED_DIR;assert(issued,'CAFE_ISSUED_DIR must identify the accepted issue');
 const manifest=await read('model/issued-source-manifest.json');assert.equal(manifest.length,24);
 for(const entry of manifest)assert.equal(hash(await fs.readFile(path.join(issued,entry.name))),entry.sha256,entry.name);
});
await check('60 seats: 24 indoors and 36 on terrace; no source furniture hidden',()=>{
 const seats=data.elements.filter(e=>e.layer==='tx.furniture'&&(e.geometry.kind==='chair'||e.geometry.kind==='armchair'));
 assert.equal(seats.length,60);assert.equal(seats.filter(e=>e.geometry.center[2]<-10.7).length,36);
 assert.deepEqual(data.operationalView.archivedTerraceFurniture,[]);
});
await check('Terrace contour agrees with GP area 69.446 m²',()=>{
 const r=data.rooms.find(r=>r.id==='terrace'),p=get('issue.paving.7B65').geometry.points;
 const area=Math.abs(p.reduce((n,a,i)=>{const b=p[(i+1)%p.length];return n+a[0]*b[1]-b[0]*a[1];},0))/2;
 assert(Math.abs(area-r.area)<.001);assert.deepEqual(get('ar.floors-002').geometry.points,p);
});
await check('U6 and slab opening use issued 9645 / 245 mm axis',()=>{
 const g=get('issue.sleeve.У6').geometry;assert.equal(g.x,9.645);assert.equal(g.z,-.245);
 assert(get('issue.slab').geometry.holes.some(h=>h.x===9.645&&h.z===-.245));
 assert(!data.coordinationChecks.some(c=>c.id==='У6'));assert.equal(data.coordinationChecks.length,7);
});
await check('Factory LSTK geometry remains byte-identical',async()=>{
 assert.equal(hash(await fs.readFile(path.join(root,'model/lstk-mesh.bin'))),'e4767a9a6fb1d87218501800a5e7e086384c581dca8c5a09dbe6764e0961a81c');
 const frame=data.elements.filter(e=>e.geometry.type==='indexedMesh'&&e.layer.startsWith('lstk.'));
 assert.equal(frame.length,3);assert.equal(frame.reduce((n,e)=>n+e.geometry.indexCount/3,0),453185);
});
await check('Public data excludes original security topology and existing network routes',()=>{
 for(const e of data.elements)assert(!['sks.devices','sks.cables','gp.kpp.flow','nvk.existing'].includes(e.layer));
 const text=JSON.stringify(data);assert(!/[A-Za-z]:[\\/]|\.dwg|\.pdf|\.xlsx|@/i.test(text));
 assert.equal(data.elements.filter(e=>e.layer==='pilot.systems').length,2);
});
await check('Open route ends are not treated as confirmed defects or successful functional tests',()=>{
 const e=(id,points)=>({id,name:id,layer:'test',geometry:{type:'route',points}});
 const main=e('main',[[0,0,0],[2,0,0]]),tee=e('tee',[[1,0,0],[1,0,1]]),gap=e('gap',[[2.04,0,0],[3,0,0]]);
 assert.equal(routeConnectivity([main,tee],['test']).components,1);
 assert.equal(routeConnectivity([main,gap],['test']).components,2);
 assert.equal(routeConnectivity([main,e('overpass',[[1,.2,-1],[1,.2,1]])],['test']).components,2);
 assert.equal(routeConnectivity([main,e('crossing',[[1,0,-1],[1,0,1]])],['test']).components,2);
});
const bytes=await fs.readFile(path.join(root,'assets/cafe.glb'));
assert.equal(bytes.readUInt32LE(8),bytes.length);
const doc=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString('utf8'));
await check('Self-contained GLB embeds seven exact texture assets',async()=>{
 assert.equal(doc.images.length,7);
 const start=28+bytes.readUInt32LE(12);
 for(const image of doc.images){assert(!image.uri);const view=doc.bufferViews[image.bufferView];assert.deepEqual(bytes.subarray(start+view.byteOffset,start+view.byteOffset+view.byteLength),await fs.readFile(path.join(root,'assets/textures',image.name)));}
});
globalThis.self??=globalThis;
globalThis.createImageBitmap??=async blob=>{const b=Buffer.from(await blob.arrayBuffer());return {width:b.readUInt32BE(16),height:b.readUInt32BE(20),close(){}};};
const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
const groups=new Map();gltf.scene.traverse(o=>{if(o.userData.elementId)groups.set(o.userData.elementId,o);});
await check('Every public element independently loads from GLB with finite geometry',()=>{
 assert.equal(groups.size,data.elements.length);
 for(const e of data.elements)assert(groups.has(e.id),e.id);
 gltf.scene.traverse(o=>{if(o.geometry)for(const a of Object.values(o.geometry.attributes))for(const v of a.array)assert(Number.isFinite(v));});
});
await check('Three material variants cycle without geometry or visibility changes',async()=>{
 const controller=await createDesignController(gltf,data.designs),before=[];gltf.scene.traverse(o=>before.push([o,o.geometry,o.visible]));
 let id='walnut';for(const expected of ['graphite','light','walnut']){id=nextDesign(data.designs,id).id;assert.equal(id,expected);controller.set(id);}
 for(const [o,g,visible] of before){assert.equal(o.geometry,g);assert.equal(o.visible,visible);}
});
gltf.scene.updateMatrixWorld(true);
await check('Exported slab and all six sleeves have open through bores',()=>{
 const ray=new THREE.Raycaster();ray.far=3;
 for(let i=1;i<=6;i++){const s=get('issue.sleeve.У'+i).geometry;ray.set(new THREE.Vector3(s.x,1,s.z),new THREE.Vector3(0,-1,0));assert.equal(ray.intersectObject(groups.get('issue.sleeve.У'+i),true).length,0);assert.equal(ray.intersectObject(groups.get('issue.slab'),true).length,0);}
});
await check('Source room access and movement collision behaviour retained for current LSTK',()=>{
 for(const variant of ['lstk']){const d={...data,activeVariant:variant};for(const p of d.walk.starts)assert(!walkBlocked(p.position[0],p.position[2],d),p.id);const q=moveWalker([2.6,-1],3,0,d);assert(q[0]<3.02);}
});
await check('All local runtime dependencies and HTML control IDs exist',async()=>{
 const html=await fs.readFile(path.join(root,'index.html'),'utf8'),ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);
 for(const id of ['pilot-dialog','pilot-button','pilot-close','layer-search','collapse-groups','extra-view'])assert(ids.includes(id));
 for(const name of ['viewer.mjs','pilot.mjs','scripts/connectivity.mjs']){const code=await fs.readFile(path.join(root,name),'utf8');for(const match of code.matchAll(/from\s+['"](\.[^'"]+)['"]/g))await fs.access(path.resolve(root,path.dirname(name),match[1].split('?')[0]));}
 const viewer=await fs.readFile(path.join(root,'viewer.mjs'),'utf8');assert(viewer.includes('details.open=false'));
});
await check('Only current LSTK is shipped; archive KM is excluded',()=>{
 assert.deepEqual(data.variants.options.map(v=>v.id),['lstk']);assert(!data.elements.some(e=>e.variant==='km'||e.layer==='km.reference'));
});
await check('R18 stages, route interpolation and animation scope',async()=>{
 const {stageIncludes,pointOnRoute,createOperation}=await import('./operation.mjs');
 assert(!stageIncludes('lstk.walls',0));assert(stageIncludes('lstk.walls',3));assert(!stageIncludes('vk.cold',3));assert(stageIncludes('vk.cold',5));
 assert.deepEqual(pointOnRoute([[0,0,0],[2,0,0],[2,0,2]],3).position.toArray(),[2,0,1]);
 const flows=await read('model/flows.json');assert(flows.routes.length>80);
 const near=(p,a,b)=>{const d=b.map((v,i)=>v-a[i]),n=d.reduce((s,v)=>s+v*v,0),t=n?Math.max(0,Math.min(1,d.reduce((s,v,i)=>s+v*(p[i]-a[i]),0)/n)):0;return Math.hypot(...p.map((v,i)=>v-a[i]-t*d[i]))<.026;};
 for(const r of flows.routes){const e=get(r.elementId);assert.equal(r.layer,e.layer);assert(r.points.every(p=>p.length===3&&p.every(Number.isFinite)));
  for(const p of r.points)assert(e.geometry.points.slice(1).some((q,i)=>near(p,e.geometry.points[i],q)),r.elementId);
  if(['vk.drain','nvk.sewer','nvk.storm'].includes(r.layer))for(let i=1;i<r.points.length;i++)assert(r.points[i][1]<=r.points[i-1][1]+.001,'Gravity must not animate uphill');
 }
 const fakeLayers=new Map(data.layers.map(l=>[l.id,{visible:true}]));const scene=new THREE.Scene();scene.add(gltf.scene);
 const op=createOperation({data,flows,scene,layers:fakeLayers,elementObjects:groups});
 assert(op.plan.children.length>20);op.update(.2,{active:true,animate:true,planVisible:true,hidden:new Set()});assert(op.group.visible);assert(op.group.children.some(o=>o.visible));
 const position=op.group.children[0].position.toArray();op.update(.5,{active:true,animate:false,planVisible:true,hidden:new Set()});assert.deepEqual(op.group.children[0].position.toArray(),position,'Pause must freeze motion');
 for(const g of fakeLayers.values())g.visible=false;
 op.update(.2,{active:true,animate:true,planVisible:false,hidden:new Set()});assert(!op.group.children.some(o=>o.visible));assert(!op.plan.visible);
 op.update(.2,{active:false,animate:true,planVisible:false,hidden:new Set()});assert(!op.group.visible);
});
const connectivity=Object.fromEntries([['sewer',['vk.drain','nvk.sewer']],['water',['vk.cold','nvk.water']],['storm',['nvk.storm']]].map(([name,ids])=>[name,routeConnectivity(data.elements,ids)]));
await check('Issued V1 inlet joins floor water and the three route systems are connected',()=>{
 assert.deepEqual(get('pilot.water.inlet').geometry.points,[[10.905,-1.25,-.441331],[9.645,-1.25,-.245],[9.645,-.4,-.245],[9.645,-.075,-.245]]);
 for(const name of ['sewer','water','storm'])assert.equal(connectivity[name].components,1,name);
 const mains=data.elements.filter(e=>e.id.startsWith('pilot.water.')&&e.id!=='pilot.water.inlet'&&e.geometry.points?.every(p=>p[1]===-.075));assert(mains.length>0);
 assert(!data.elements.some(e=>e.geometry.type==='route'&&['vk.cold','vk.hot'].includes(e.layer)&&e.geometry.points.every(p=>p[1]>2)));
});
await fs.mkdir(path.join(root,'.work/qa'),{recursive:true});
const result={result:'PASS',revision:data.revision,checks,glbBytes:bytes.length,coordinationChecks:data.coordinationChecks,connectivity,limits:['No browser or hardware functional testing is implied by this report.']};
await fs.writeFile(path.join(root,'.work/qa/pilot-validation.json'),JSON.stringify(result,null,2));
console.log(JSON.stringify({result:result.result,checks:checks.length,glbBytes:bytes.length,connectivity:Object.fromEntries(Object.entries(connectivity).map(([k,v])=>[k,{routes:v.routes,components:v.components,unclassifiedEnds:v.unclassifiedEnds.length}]))},null,2));
