import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Project coordinates and sizes are supplied by the source adapter, in metres.
export function addEngineering(group,s,material){
  const pieces=[];
  const add=(geometry,position)=>{if(position)geometry.translate(...position);pieces.push(geometry);};
  if(s.type==='route'){
    for(let i=1;i<s.points.length;i++){
      const a=new THREE.Vector3(...s.points[i-1]),b=new THREE.Vector3(...s.points[i]);
      const delta=b.clone().sub(a),length=delta.length();if(length<1e-7)continue;
      const direction=delta.normalize(),center=a.add(b).multiplyScalar(.5);
      let geometry;
      if(s.width){
        geometry=new THREE.BoxGeometry(s.width,s.height,length);
        const reference=Math.abs(direction.y)>.99?new THREE.Vector3(0,0,1):new THREE.Vector3(0,1,0);
        const right=new THREE.Vector3().crossVectors(reference,direction).normalize();
        const up=new THREE.Vector3().crossVectors(direction,right).normalize();
        geometry.applyMatrix4(new THREE.Matrix4().makeBasis(right,up,direction));
      }else{
        geometry=new THREE.CylinderGeometry(s.diameter/2,s.diameter/2,length,10);
        geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),direction));
      }
      geometry.translate(center.x,center.y,center.z);pieces.push(geometry);
    }
  }else if(s.type==='shaft'){
    const shape=new THREE.Shape();shape.absarc(0,0,s.diameter/2,0,Math.PI*2,false);
    const inner=new THREE.Path();inner.absarc(0,0,s.diameter/2-(s.wall||.06),0,Math.PI*2,true);shape.holes.push(inner);
    const geom=new THREE.ExtrudeGeometry(shape,{depth:s.top-s.bottom,bevelEnabled:false,curveSegments:16});
    geom.rotateX(-Math.PI/2);add(geom,[s.x,s.bottom,s.z]);
  }else if(s.type==='slabWithHoles'){
    const shape=new THREE.Shape(s.points.map(p=>new THREE.Vector2(...p)));
    for(const h of s.holes){const hole=new THREE.Path();hole.absarc(h.x,h.z,h.diameter/2,0,2*Math.PI,true);shape.holes.push(hole);}
    const geom=new THREE.ExtrudeGeometry(shape,{depth:s.top-s.bottom,bevelEnabled:false,curveSegments:12});
    geom.rotateX(Math.PI/2);add(geom,[0,s.top,0]);
  }
  if(pieces.length){const merged=mergeGeometries(pieces);const mesh=new THREE.Mesh(merged,material);mesh.castShadow=false;mesh.receiveShadow=true;group.add(mesh);for(const p of pieces)p.dispose();}
}
