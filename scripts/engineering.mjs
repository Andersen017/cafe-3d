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
    if(s.roundedJoints&&!s.width)for(let i=1;i<s.points.length-1;i++){
      const a=new THREE.Vector3().fromArray(s.points[i]).sub(new THREE.Vector3().fromArray(s.points[i-1])).normalize();
      const b=new THREE.Vector3().fromArray(s.points[i+1]).sub(new THREE.Vector3().fromArray(s.points[i])).normalize();
      if(a.dot(b)<.995)add(new THREE.SphereGeometry(s.diameter/2,10,6),s.points[i]);
    }
  }else if(s.type==='shaft'){
    const radius=s.diameter/2,innerRadius=radius-(s.wall||.06);
    const shape=new THREE.Shape();shape.absarc(0,0,radius,0,s.cutaway?Math.PI*1.5:Math.PI*2,false);
    if(s.cutaway){
      shape.lineTo(0,-innerRadius);shape.absarc(0,0,innerRadius,Math.PI*1.5,0,true);shape.closePath();
    }else{
      const inner=new THREE.Path();inner.absarc(0,0,innerRadius,0,Math.PI*2,true);shape.holes.push(inner);
    }
    const geom=new THREE.ExtrudeGeometry(shape,{depth:s.top-s.bottom,bevelEnabled:false,curveSegments:16});
    geom.rotateX(-Math.PI/2);add(geom,[s.x,s.bottom,s.z]);
    if(s.cutaway){
      // Schematic section base, intentionally open at the inspection quarter.
      const base=new THREE.CylinderGeometry(radius,radius,.06,24,1,false,0,Math.PI*1.5);
      add(base,[s.x,s.bottom-.03,s.z]);
    }
  }else if(s.type==='slabWithHoles'){
    const shape=new THREE.Shape(s.points.map(p=>new THREE.Vector2(...p)));
    for(const h of s.holes){const hole=new THREE.Path();hole.absarc(h.x,h.z,h.diameter/2,0,2*Math.PI,true);shape.holes.push(hole);}
    const geom=new THREE.ExtrudeGeometry(shape,{depth:s.top-s.bottom,bevelEnabled:false,curveSegments:12});
    geom.rotateX(Math.PI/2);add(geom,[0,s.top,0]);
  }
  if(pieces.length){const mixed=pieces.some(p=>p.index)&&pieces.some(p=>!p.index);const normalised=pieces.map(p=>mixed&&p.index?p.toNonIndexed():p);const merged=mergeGeometries(normalised);if(!merged)throw Error('Incompatible engineering geometry');const mesh=new THREE.Mesh(merged,material);mesh.castShadow=false;mesh.receiveShadow=true;group.add(mesh);for(const p of new Set([...pieces,...normalised]))p.dispose();}
}
