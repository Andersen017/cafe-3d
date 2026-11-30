import * as T from 'three';

// A small room reflection probe for polished brass, glass and varnish. Its windows
// follow the two glazed walls and its lower hemisphere carries the floor bounce.
export function roomReflection(renderer) {
  const width=256,height=128,pixels=new Uint16Array(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const latitude=(y/height-.5)*Math.PI,longitude=(x/width-.5)*2*Math.PI;
    const elevation=Math.sin(latitude),side=Math.cos(latitude);
    const dx=Math.cos(longitude)*side,dz=Math.sin(longitude)*side;
    const wall=elevation<-.24?[.27,.155,.095]:elevation>.42?[.83,.68,.52]:[.56,.40,.28];
    const glazing=Math.max(dx,-dz)>.70 && elevation>-.21 && elevation<.37;
    const mullion=Math.abs(Math.sin(longitude*14))<.09 || Math.abs(elevation-.08)<.013;
    const c=glazing&&!mullion?[2.9,3.05,3.15]:wall;
    const i=4*(y*width+x);
    for(let k=0;k<3;k++)pixels[i+k]=T.DataUtils.toHalfFloat(c[k]);
    pixels[i+3]=T.DataUtils.toHalfFloat(1);
  }
  const sky=new T.DataTexture(pixels,width,height,T.RGBAFormat,T.HalfFloatType);
  sky.mapping=T.EquirectangularReflectionMapping;sky.needsUpdate=true;
  const pmrem=new T.PMREMGenerator(renderer),target=pmrem.fromEquirectangular(sky);
  pmrem.dispose();sky.dispose();return target;
}

export function lightHall(group,add,brass){
  const opal=new T.MeshPhysicalMaterial({color:0xfff0d7,emissive:0xffc885,emissiveIntensity:1.55,roughness:.27,clearcoat:.32});
  const globe=new T.SphereGeometry(.119,32,24),bulbSocket=new T.CylinderGeometry(.043,.056,.038,24);
  const canopy=new T.CylinderGeometry(.068,.068,.025,32);
  const tube=(ax,ay,az,bx,by,bz,r)=>{
    const a=new T.Vector3(ax,ay,az),b=new T.Vector3(bx,by,bz),direction=b.clone().sub(a);
    const obj=add(group,new T.CylinderGeometry(r,r,direction.length(),16),brass,(ax+bx)/2,(ay+by)/2,(az+bz)/2);
    obj.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),direction.normalize());
  };
  const corners=[ [1.05,-8.84],[9.22,-8.84],[9.22,-6.8],[1.05,-6.8] ];
  const y=3.04;
  // Rounded bends in the tubular frame, as on the selected reference.
  const path=new T.CurvePath(),r=.14;
  for(let i=0;i<4;i++){
    const v=j=>new T.Vector3(corners[(j+4)%4][0],y,corners[(j+4)%4][1]);
    const a=v(i),b=v(i+1),c=v(i+2),u=b.clone().sub(a).normalize(),w=c.clone().sub(b).normalize();
    const p=a.clone().addScaledVector(u,r),q=b.clone().addScaledVector(u,-r),end=b.clone().addScaledVector(w,r);
    path.add(new T.LineCurve3(p,q));path.add(new T.QuadraticBezierCurve3(q,b,end));
  }
  add(group,new T.TubeGeometry(path,192,.014,12,true),brass,0,0,0);
  for(const z of [-8.84,-6.8])for(const x of [1.42,3.9,6.38,8.86]){
    const seat=2.83;
    add(group,canopy,brass,x,3.28,z);
    tube(x,3.27,z,x,y,z,.009);
    add(group,new T.CylinderGeometry(.022,.022,.042,20),brass,x,y,z);
    tube(x,y,z,x,seat,z,.0085);
    add(group,bulbSocket,brass,x,seat,z);
    add(group,globe,opal,x,seat-.117,z);
  }
  const trim=new T.CylinderGeometry(.076,.076,.008,32);
  const lens=new T.CylinderGeometry(.062,.062,.010,32);
  for(const x of [1.35,4.05,6.75,9.45])for(const z of [-5.66,-9.76]){
    add(group,trim,brass,x,3.287,z);
    add(group,lens,opal,x,3.28,z);
  }
  for(const x of [2.4,7.7]){
    const fill=new T.PointLight(0xffd5a5,4.0,7,2);
    fill.position.set(x,2.7,-7.82);group.add(fill);
  }
}
