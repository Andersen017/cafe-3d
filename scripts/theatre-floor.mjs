import * as T from 'three';

// Baked at 100 px/m from the R18 hall, actual furniture feet and glazing/frame
// openings. R = floor contact; G = sunlight unoccluded by glazing and furniture.
const daylight={value:1};
export function setFloorDaylight(enabled){daylight.value=enabled?1:0;}

export function attachFloorLight(material){
  if(typeof document==='undefined')return;
  const neutral=new T.DataTexture(new Uint8Array([255,0,0,255]),1,1);
  neutral.needsUpdate=true;
  const atlas={value:neutral};
  const source=new URL('../assets/textures/theatre-floor-light.png',import.meta.url);
  new T.TextureLoader().load(source.href,texture=>{
    texture.flipY=false;
    texture.colorSpace=T.NoColorSpace;
    texture.anisotropy=4;
    texture.needsUpdate=true;
    atlas.value=texture;
    neutral.dispose();
  });
  const previous=material.onBeforeCompile;
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    shader.uniforms.theatreFloorAtlas=atlas;
    shader.uniforms.theatreDaylight=daylight;
    shader.vertexShader='varying vec2 vTheatreFloor;\n'+shader.vertexShader.replace(
      '#include <project_vertex>',
      'vTheatreFloor=((modelMatrix*vec4(transformed,1.0)).xz-vec2(0.0,-10.64))/vec2(10.64,7.31);\n#include <project_vertex>'
    );
    shader.fragmentShader='varying vec2 vTheatreFloor;\nuniform sampler2D theatreFloorAtlas;\nuniform float theatreDaylight;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `vec2 theatreMask=texture2D(theatreFloorAtlas,vTheatreFloor).rg;
       outgoingLight*=mix(.12,1.,theatreMask.r);
       outgoingLight+=theatreDaylight*theatreMask.g*diffuseColor.rgb*vec3(.99,.74,.50);
       #include <opaque_fragment>`
    );
  };
  material.needsUpdate=true;
}
