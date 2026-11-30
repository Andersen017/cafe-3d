import * as T from 'three';

// Hall surface is 5 mm above model zero. A small oblique near-plane offset
// removes the floor and construction below it from the planar reflection.
const level=.005,planeY=.008;
const uniforms={
  reflectionMap:{value:null},
  reflectionMatrix:{value:new T.Matrix4()},
  reflectionStrength:{value:0}
};
const mirror=new T.PerspectiveCamera(),eye=new T.Vector3(),forward=new T.Vector3(),up=new T.Vector3();
const plane=new T.Plane(),clip=new T.Vector4(),q=new T.Vector4();
const bias=new T.Matrix4().set(.5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1);
let target=null,drawing=false,lastKey='',lastTime=0,lastSky=null,lastSkyVersion=-1,recheck=Infinity;
const lastWorld=new T.Matrix4(),lastProjection=new T.Matrix4(),normal=new T.Vector3(0,1,0);

export function attachFloorReflection(material){
  const before=material.onBeforeCompile;
  material.onBeforeCompile=function(shader,renderer){
    before.call(this,shader,renderer);
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader='uniform mat4 reflectionMatrix;\nvarying vec4 vFloorMirror;\n'+shader.vertexShader.replace(
      '#include <project_vertex>',
      'vFloorMirror=reflectionMatrix*modelMatrix*vec4(transformed,1.);\n#include <project_vertex>'
    );
    shader.fragmentShader='uniform float reflectionStrength;\nuniform sampler2D reflectionMap;\nvarying vec4 vFloorMirror;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `if(reflectionStrength>0. && vFloorMirror.w>0.) {
        vec2 uv=vFloorMirror.xy/vFloorMirror.w;
        if(all(greaterThan(uv,vec2(0.))) && all(lessThan(uv,vec2(1.)))) {
          float grazing=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
          float radius=(1.1+2.6*(1.-grazing))/512.;
          vec3 reflected=texture2D(reflectionMap,uv).rgb*.25;
          reflected+=(texture2D(reflectionMap,uv+vec2(radius,0.)).rgb+texture2D(reflectionMap,uv-vec2(radius,0.)).rgb)*.1875;
          reflected+=(texture2D(reflectionMap,uv+vec2(0.,radius)).rgb+texture2D(reflectionMap,uv-vec2(0.,radius)).rgb)*.1875;
          outgoingLight=mix(outgoingLight,reflected,reflectionStrength*(.055+.29*pow(grazing,2.4)));
        }
       }
       #include <opaque_fragment>`
    );
  };
  material.needsUpdate=true;
}

export function updateFloorReflection(renderer,scene,camera,key){
  if(drawing)return;
  if(!key||!camera.isPerspectiveCamera){uniforms.reflectionStrength.value=0;lastKey='';return;}
  camera.updateMatrixWorld();
  const now=performance.now();
  // Refresh occasionally during the initial asset load, then on a changed
  // camera, projection, photo view or light preset. Limit redraws while orbiting.
  const sky=scene.background,version=sky?.version??0;
  if(key!==lastKey)recheck=now+1800;
  else if(now-lastTime<250)return;
  else if(lastWorld.equals(camera.matrixWorld)&&lastProjection.equals(camera.projectionMatrix)&&
          lastSky===sky&&lastSkyVersion===version&&now<recheck)return;
  if(now>=recheck)recheck=Infinity;
  camera.getWorldPosition(eye);
  if(eye.y<=planeY)return;
  if(!target){
    target=new T.WebGLRenderTarget(512,512,{type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType,depthBuffer:true});
    target.texture.name='Theatre floor reflection';
  }
  camera.getWorldDirection(forward);forward.y*=-1;
  camera.getWorldQuaternion(mirror.quaternion);
  up.set(0,1,0).applyQuaternion(mirror.quaternion);up.x*=-1;up.z*=-1;
  mirror.position.copy(eye);mirror.position.y=2*level-eye.y;
  mirror.up.copy(up);mirror.lookAt(forward.add(mirror.position));mirror.updateMatrixWorld();
  mirror.near=camera.near;mirror.far=camera.far;mirror.projectionMatrix.copy(camera.projectionMatrix);
  uniforms.reflectionMatrix.value.copy(bias).multiply(camera.projectionMatrix).multiply(mirror.matrixWorldInverse);
  plane.set(normal,-planeY).applyMatrix4(mirror.matrixWorldInverse);
  clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
  const p=mirror.projectionMatrix.elements;
  q.set((Math.sign(clip.x)+p[8])/p[0],(Math.sign(clip.y)+p[9])/p[5],-1,(1+p[10])/p[14]);
  clip.multiplyScalar(2/clip.dot(q));
  p[2]=clip.x;p[6]=clip.y;p[10]=clip.z+1;p[14]=clip.w;
  mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
  const old=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
  const autoShadow=renderer.shadowMap.autoUpdate,xr=renderer.xr.enabled;
  drawing=true;uniforms.reflectionStrength.value=0;
  try{
    renderer.xr.enabled=false;renderer.shadowMap.autoUpdate=false;
    // Unbind the sampled image while writing the target to avoid a WebGL feedback loop.
    uniforms.reflectionMap.value=null;
    renderer.setRenderTarget(target);renderer.clear();renderer.render(scene,mirror);
  }finally{
    renderer.setRenderTarget(old,face,mip);renderer.xr.enabled=xr;renderer.shadowMap.autoUpdate=autoShadow;
    uniforms.reflectionMap.value=target.texture;uniforms.reflectionStrength.value=1;drawing=false;
  }
  lastKey=key;lastTime=now;lastSky=sky;lastSkyVersion=version;lastWorld.copy(camera.matrixWorld);lastProjection.copy(camera.projectionMatrix);
}
