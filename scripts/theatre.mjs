import * as T from 'three';
import {theatreMaterials,styleFurniture} from './theatre-furniture.mjs';
import {styleCase} from './theatre-cases.mjs';
import {attachFloorReflection} from './theatre-reflection.mjs';
import {attachFloorLight} from './theatre-floor.mjs';
import {lightHall} from './theatre-light.mjs';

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
function plaster(ceiling){
  const material=new T.MeshStandardMaterial({color:ceiling?0xeedbc9:0xe9d3b9,roughness:ceiling?.56:.85});
  material.customProgramCacheKey=()=>ceiling?'theatre-ceiling':'theatre-wall';
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vFinishPosition;\n'+shader.vertexShader.replace(
      '#include <project_vertex>','vFinishPosition=(modelMatrix*vec4(transformed,1.)).xyz;\n#include <project_vertex>');
    const shading=ceiling?
      `vec2 grid=abs(fract(vFinishPosition.xz/vec2(2.4,1.2))-.5);
       vec2 aa=fwidth(grid)*.9;
       vec2 joint=smoothstep(.499-aa,.5+aa,grid);
       diffuseColor.rgb*=1.-.085*max(joint.x,joint.y);
       vec2 distanceToWall=min(vFinishPosition.xz-vec2(.065,-10.54),vec2(10.54,-3.6)-vFinishPosition.xz);
       diffuseColor.rgb*=mix(.78,1.,smoothstep(0.,.32,min(distanceToWall.x,distanceToWall.y)));`:
      `float edge=min(vFinishPosition.y,3.3-vFinishPosition.y);
       diffuseColor.rgb*=mix(.73,1.,smoothstep(0.,.35,edge));`;
    shader.fragmentShader='varying vec3 vFinishPosition;\n'+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n'+shading);
  };
  return material;
}
export function theatreInterior(elements,objects) {
  const {walnut,leather,terrazzo,brass}=theatreMaterials();
  const ivory=plaster(false),ceilingFinish=plaster(true);
  attachFloorLight(terrazzo);
  attachFloorReflection(terrazzo);
  const handleMat=new T.MeshStandardMaterial({color:0x665145,roughness:.31,metalness:.65});
  const doorMat=new T.MeshStandardMaterial({color:0x564236,roughness:.58});
  const espressoBody=new T.MeshStandardMaterial({color:0x493f3b,metalness:.63,roughness:.25});
  const ceramic=new T.MeshPhysicalMaterial({color:0xfff1de,roughness:.21,clearcoat:.6});
  const bezel=new T.MeshStandardMaterial({color:0x201e1c,roughness:.42});
  const screen=new T.MeshPhysicalMaterial({color:0x202723,roughness:.22,clearcoat:.85});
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
    const mesh=new T.Mesh(geo,m);mesh.position.set(x,y,z);parent.add(mesh);mesh.receiveShadow=true;mesh.castShadow=!m.transparent;return mesh;
  }
  const helpers={extras,replace,add,switches,walnut,brass,leather};
  const floorId='design.interior-001';
  for(const e of elements){
    const root=objects.get(e.id),s=e.geometry,first=root.children[0];
    if(e.id===floorId){
      replace(first,terrazzo);
      const group=extras(root);
      lightHall(group,add,brass);
      // A room-sized ceiling finish follows the exact hall boundary.
      const ceiling=first.clone();ceiling.geometry=first.geometry;ceiling.material=ceilingFinish;
      ceiling.position.y+=3.29;group.add(ceiling);
    }else if((e.layer==='ar.walls.inner'&&s.center?.[2]<-3.75 || e.layer==='ar.partitions'&&s.center?.[2]<-3.26)&&first?.isMesh)replace(first,ivory);
    else if(s.kind==='espresso'){
      replace(first,espressoBody);
      const group=extras(root),[w,h,d]=s.size;
      const cupProfile=[[.022,0],[.023,.008],[.033,.043],[.034,.047],[.031,.048],[.030,.043],[.020,.006]];
      const cup=new T.LatheGeometry(cupProfile.map(([x,y])=>new T.Vector2(x,y)),28);
      for(const row of [-1,1])for(let i=0;i<5;i++){
        const x=(i-2)*.092,z=-d*.14+row*.046;
        add(group,cup,ceramic,x,h/2+.002,z);
        const ear=add(group,new T.TorusGeometry(.012,.0028,8,18),ceramic,x+.031,h/2+.03,z);
        ear.rotation.y=.35*row;
      }
      add(group,new T.BoxGeometry(w*.96,.011,.013),brass,0,h*.40,d*.22);
    }
    else if(e.catalogId==='equipment.D24'){
      replace(first,bezel);
      const [w,h,d]=s.size,group=extras(root);
      add(group,new T.BoxGeometry(w*.94,h*.65,.003),screen,0,h*.12,d*.102);
    }
    else if(e.layer==='ar.doors'&&e.material==='door'){
      const leaf=root.children.find(c=>c.isGroup||(!c.isMesh&&c.children.length));
      if(leaf?.children[0]?.isMesh){
        replace(leaf.children[0],doorMat);
        const hardware=extras(leaf),x=s.doorWidth-.088;
        for(const side of [-1,1]){
          const rose=add(hardware,new T.CylinderGeometry(.025,.025,.009,20),handleMat,x,1.02,side*.018);
          rose.rotation.x=Math.PI/2;
          add(hardware,new T.BoxGeometry(.115,.016,.027),handleMat,x-.05,1.02,side*.04);
        }
      }
    }
    else if(/^equipment\.D[1-6]$/.test(e.catalogId))styleCase(e,root,helpers);
    else styleFurniture(e,root,helpers);
  }
  return enabled=>switches.forEach(fn=>fn(enabled));
}