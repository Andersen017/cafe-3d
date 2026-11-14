import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {addEngineering} from './engineering.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const data=JSON.parse(await fs.readFile(path.join(root,'model/canonical.json'),'utf8'));
const added=data.elements.filter(e=>e.id.startsWith('issue.')),passed=[];
const check=(name,fn)=>{fn();passed.push(name);};
const get=id=>{const e=data.elements.find(e=>e.id===id);assert(e,`Missing ${id}`);return e;};
const close=(actual,expected,tol=1e-6)=>assert(Math.abs(actual-expected)<=tol,`${actual} != ${expected}`);
const finitePoint=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
const geometryFor=s=>{const group=new THREE.Group();addEngineering(group,s,material);group.updateMatrixWorld(true);assert(group.children.length);return group;};

check('Issued elements have unique identifiers, existing layers and inspectable source/status metadata',()=>{
  assert(added.length>500);assert.equal(new Set(data.elements.map(e=>e.id)).size,data.elements.length);
  const layers=new Map(data.layers.map(l=>[l.id,l]));
  for(const e of added){
    assert(layers.has(e.layer),e.id);assert(data.materials[e.material],e.id);
    assert(Array.isArray(e.sources)&&e.sources.length&&e.sources.every(id=>data.sources.some(s=>s.id===id)),e.id);
    assert(e.properties&&typeof e.properties==='object',e.id);
    assert(['source','conditional','schematic','graphic','reference'].includes(e.status),e.id);
    assert.equal(typeof layers.get(e.layer).defaultVisible,'boolean');
    if(['conditional','schematic'].includes(e.status))assert(Object.values(e.properties).some(v=>String(v).length>15),e.id);
  }
});
check('Every pipe, duct and cable route has finite nonzero segments and positive dimensions',()=>{
  for(const e of added.filter(e=>e.geometry.type==='route')){
    const g=e.geometry;assert(g.points.length>=2&&g.points.every(finitePoint),e.id);
    for(let i=1;i<g.points.length;i++)assert(Math.hypot(...g.points[i].map((v,k)=>v-g.points[i-1][k]))>1e-7,`${e.id} segment ${i}`);
    if(g.width){assert(Number.isFinite(g.width)&&g.width>0);assert(Number.isFinite(g.height)&&g.height>0);}
    else assert(Number.isFinite(g.diameter)&&g.diameter>0,e.id);
    for(const p of g.points)assert(Math.abs(p[0])<120&&Math.abs(p[2])<120&&p[1]>-10&&p[1]<12,`${e.id}: coordinate/unit error`);
  }
});
check('All 47 HVAC routes match the independently hashed issued route coordinates and sizes',()=>{
  // Independently derived from the issued OV route model, SHA256 aa448893...76768bc5.
  // Hash covers mark, size and XYZ after the documented mm -> m / Z=-Y transform.
  const rows=added.filter(e=>e.id.startsWith('issue.ov.'));
  assert.equal(rows.length,47);
  const f=v=>(Math.abs(v)<.0000005?0:v).toFixed(6);
  const records=rows.map(e=>e.id.slice('issue.ov.'.length)+'|'+e.name.split(' · ')[1]+'|'+e.geometry.points.map(p=>p.map(f).join(',')).join(';')).sort();
  assert.equal(createHash('sha256').update(records.join('\n')).digest('hex'),'5d5225796ac8a946318f12ec61cb999bd53760de8d667971c6390eae6f5f16e8');
});
check('Six sleeve centres and modelled slab holes match the issued KR coordinates',()=>{
  const slab=get('issue.slab').geometry;assert.equal(slab.type,'slabWithHoles');assert.equal(slab.holes.length,6);
  close(slab.top,-.15);close(slab.bottom,-.4);
  const expected=[[3.645,-3.845],[3.445,-3.045],[8.645,-3.445],[9.045,-1.045],[10.045,-3.445],[9.245,-.245]];
  for(const [i,[x,z]] of expected.entries()){
    const s=get('issue.sleeve.У'+(i+1)).geometry,h=slab.holes[i];
    close(s.x,x);close(s.z,z);close(h.x,x);close(h.z,z);close(h.diameter,s.diameter);
    assert(s.wall>0&&s.wall<s.diameter/2);close(s.top,slab.top);close(s.bottom,slab.bottom);
  }
});
check('Rendered slab and sleeves are open through their bores; surrounding concrete remains solid',()=>{
  const s=get('issue.slab').geometry,mesh=geometryFor(s);
  const ray=new THREE.Raycaster();ray.far=2;
  for(const h of s.holes){
    ray.set(new THREE.Vector3(h.x,1,h.z),new THREE.Vector3(0,-1,0));
    assert.equal(ray.intersectObject(mesh,true).length,0,'Slab hole has been visually capped');
    ray.set(new THREE.Vector3(h.x+h.diameter,1,h.z),new THREE.Vector3(0,-1,0));
    assert(ray.intersectObject(mesh,true).length>=2,'Concrete is missing around a hole');
  }
  for(let i=1;i<=6;i++){
    const s=get('issue.sleeve.У'+i).geometry,g=geometryFor(s);
    ray.set(new THREE.Vector3(s.x,1,s.z),new THREE.Vector3(0,-1,0));
    assert.equal(ray.intersectObject(g,true).length,0,'Sleeve bore is capped');
    ray.set(new THREE.Vector3(s.x+s.diameter/2-s.wall/2,1,s.z),new THREE.Vector3(0,-1,0));
    assert(ray.intersectObject(g,true).length>=2,'Sleeve wall is missing');
  }
});
check('Route mesh axes/end caps follow source segments in horizontal, vertical and sloping orientations',()=>{
  for(const points of [[[1,2,3],[6,2,3]],[[1,2,3],[1,-4,3]],[[1,2,3],[3,5,-2]]]){
    const a=new THREE.Vector3(...points[0]),b=new THREE.Vector3(...points[1]);
    const direction=b.clone().sub(a).normalize(),length=a.distanceTo(b);
    for(const dimensions of [{diameter:.2},{width:.4,height:.2}]){
      const group=geometryFor({type:'route',points,...dimensions}),positions=group.children[0].geometry.attributes.position;
      let min=Infinity,max=-Infinity;
      for(let i=0;i<positions.count;i++){
        const p=new THREE.Vector3().fromBufferAttribute(positions,i).sub(a),s=p.dot(direction);
        min=Math.min(min,s);max=Math.max(max,s);
        const radial=p.sub(direction.clone().multiplyScalar(s)).length();
        const maxRadius=dimensions.diameter?dimensions.diameter/2:Math.hypot(dimensions.width,dimensions.height)/2;
        assert(radial<=maxRadius+1e-5);
      }
      close(min,0,1e-5);close(max,length,1e-5);
    }
  }
});
check('Existing underground network elevations remain labelled conditional and accessible in independent layers',()=>{
  const existing=added.filter(e=>e.layer==='nvk.existing');assert(existing.length>0);
  for(const e of existing){assert.equal(e.status,'conditional');assert(String(e.properties['Примечание']).includes('услов'));assert(e.geometry.points.every(p=>p[1]<0));}
  for(const id of ['nvk.water','nvk.sewer','nvk.storm','nvk.wells','nvk.existing','kr.sleeves'])assert(data.layers.some(l=>l.id===id&&!l.variant));
  const checks=data.coordinationChecks.filter(c=>c.type==='KR_VK_centres');assert.equal(checks.length,6);
  for(const c of checks){assert(c.shift_mm>0);const e=get('issue.conflict.'+c.id);assert.equal(e.layer,'coordination.issues');assert.equal(e.status,'conditional');}
});
globalThis.self ??= globalThis;
globalThis.createImageBitmap ??= async blob=>{
  const png=Buffer.from(await blob.arrayBuffer());assert.equal(png.readUInt32BE(0),0x89504e47);
  return {width:png.readUInt32BE(16),height:png.readUInt32BE(20),close(){}};
};
const bytes=await fs.readFile(path.join(root,'assets/cafe.glb'));
const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
gltf.scene.updateMatrixWorld(true);
check('Published GLB contains every issued element and retains open slab and sleeve bores',()=>{
  const groups=new Map();gltf.scene.traverse(o=>{if(o.userData.elementId)groups.set(o.userData.elementId,o);});
  for(const e of added){assert(groups.has(e.id),e.id);assert.equal(groups.get(e.id).userData.layerId,e.layer);}
  const slab=groups.get('issue.slab'),ray=new THREE.Raycaster();ray.far=2;
  for(const [i,h] of get('issue.slab').geometry.holes.entries()){
    ray.set(new THREE.Vector3(h.x,1,h.z),new THREE.Vector3(0,-1,0));
    assert.equal(ray.intersectObject(slab,true).length,0,'Exported slab caps a hole');
    assert.equal(ray.intersectObject(groups.get('issue.sleeve.У'+(i+1)),true).length,0,'Exported sleeve caps a bore');
    ray.set(new THREE.Vector3(h.x+h.diameter,1,h.z),new THREE.Vector3(0,-1,0));
    assert(ray.intersectObject(slab,true).length>=2,'Exported slab lost surrounding concrete');
  }
});
const stats={result:'PASS',revision:data.revision,issuedElements:added.length,checks:passed};
await fs.mkdir(path.join(root,'.work/issue-r15'),{recursive:true});
await fs.writeFile(path.join(root,'.work/issue-r15/engineering-validation.json'),JSON.stringify(stats,null,2));
console.log(JSON.stringify(stats,null,2));
