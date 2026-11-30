import {updateFloorReflection} from './scripts/theatre-reflection.mjs';
import {setFloorDaylight} from './scripts/theatre-floor.mjs';
import {roomReflection} from './scripts/theatre-light.mjs';
import {theatreInterior} from './scripts/theatre.mjs?v=2';
import {createOperation,buildStages,stageIncludes} from './scripts/operation.mjs?v=R18-20261122';
import {mountPilot} from './pilot.mjs?v=R18-20261122';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {groundAt,walkBlocked,moveWalker,inPolygon} from './scripts/walk.mjs?v=R18-20261122';
import {elementInVariant,variantById} from './scripts/variants.mjs?v=R18-20261122';
import {createSceneryMotion} from './scripts/scenery-motion.mjs?v=R18-20261122';
import {createDesignController,designById,nextDesign} from './scripts/designs.mjs?v=R18-20261122';

const $=id=>document.getElementById(id);
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=n=>n.toLocaleString('ru-RU',{maximumFractionDigits:2,minimumFractionDigits:2});
let data,renderer,scene,perspective,orthographic,camera,controls,model;
const layers=new Map(),elementObjects=new Map(),metadata=new Map(),hiddenElements=new Set();
const finishPaints=[];
let activeView='overview',selected=null,sliceActive=false,sliceHeight=1.6;
let activeVariant='lstk';
let designs,operation;
let labelsVisible=false,freeCamera=true,planVisible=true,building=false,buildSnapshot=null;
// Source R16 camera poses in the unchanged R18 project coordinates (metres).
const photoViews={
  terracePhoto:{name:'Зал от двери террасы',eye:[5.88,1.67,-10.28],target:[5.52,1.58,-9.28]},
  clinicPhoto:{name:'Зал от входа со стороны клиники',eye:[10.26,1.67,-7.85],target:[9.26,1.575,-7.63]}
};
let theatreEnabled=false,reflection=null,dayGarden=null;
function renderView(){
  const photo=theatreEnabled&&Object.hasOwn(photoViews,activeView);
  updateFloorReflection(renderer,scene,camera,photo?activeView+'|'+environmentMode:'');
  renderer.render(scene,camera);
}
function updateInteriorLight(){
  if(!environmentLights)return;
  const inside=theatreEnabled&&(activeView==='walk'||Object.hasOwn(photoViews,activeView));
  const night=environmentMode==='evening',{hemi,sun,fill}=environmentLights;
  if(inside&&!reflection)reflection=roomReflection(renderer);
  setFloorDaylight(inside&&!night);
  if(inside&&!night&&!dayGarden){
    dayGarden=new THREE.TextureLoader().load('./assets/textures/theatre-park.jpg');
    dayGarden.colorSpace=THREE.SRGBColorSpace;dayGarden.mapping=THREE.EquirectangularReflectionMapping;
  }
  scene.background=inside&&!night?dayGarden:new THREE.Color(night?'#182331':'#e4e6de');
  scene.backgroundIntensity=inside?1.38:1;
  scene.environment=inside?reflection.texture:null;
  scene.environmentIntensity=inside?(night?.19:.54):1;
  hemi.intensity=inside?(night?.30:1.02):(night?.42:2.7);
  sun.intensity=inside?(night?.05:3.4):(night?.10:3.1);
  fill.intensity=inside?(night?.08:.38):(night?.24:1.1);
  if(inside)sun.position.set(13,5.8,-19);else sun.position.set(-9,19,12);
  sun.color.set(inside?'#ffdab1':'#fff5e2');
  renderer.toneMappingExposure=inside?(night?1.13:1.03):(night?1.22:1.18);
}
let environmentMode='day',environmentLights,facadeFixtures=[],lastLightUpdate=0;
let sceneryMotion,animationEnabled=!matchMedia('(prefers-reduced-motion: reduce)').matches,contextMuted=false;
let contextSnapshot=new Map();
const contextLayers=()=>data.layers.filter(l=>l.id.startsWith('env.')&&l.id!=='env.site');
let walk=false,yaw=0,pitch=0,walker=[8.8,-6.8],walkDrag=null,joystickVector=[0,0],joystickPointer=null;
const keys=new Set(),raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();
raycaster.params.Line.threshold=.04;
const clipPlane=new THREE.Plane(new THREE.Vector3(0,-1,0),sliceHeight);
let toastTimer,resizeObserver,labelItems=[],framingFactor=1;
const target=new THREE.Vector3(5.3,1.4,-5.8);

function toast(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3500);}
function setToolIcon(button,name){button.querySelector('use').setAttribute('href','#tool-'+name);}
function setPanel(open,restoreFocus=false){
  const show=open&&matchMedia('(max-width:850px)').matches;
  document.body.classList.toggle('panel-open',show);
  $('panel-backdrop').hidden=!show;$('panel-button').setAttribute('aria-expanded',String(show));
  if(!show&&restoreFocus)$('panel-button').focus({preventScroll:true});
}
function setLayer(id,visible){const layer=layers.get(id);if(layer)layer.visible=visible;updateLayerUI();}
function applyVariant(){
  for(const e of data.elements){const o=elementObjects.get(e.id);if(o)o.visible=elementInVariant(e,activeVariant)&&!hiddenElements.has(e.id);}
  data.activeVariant=activeVariant;
}
function setDesign(id,announce=false){
  const design=designs.set(id),next=nextDesign(data.designs,design.id);
  const button=$('design-toggle');
  button.dataset.design=design.id;
  button.setAttribute('aria-label','Дизайн '+design.number+': '+design.name);
  button.title='Сейчас '+design.name+'. Переключить: '+next.name;
  button.querySelector('.design-number').textContent=design.number;
  const url=new URL(location.href);url.searchParams.set('design',design.id);history.replaceState(null,'',url);
  if(announce)toast('Дизайн '+design.number+' · '+design.name);
}
function catalogPanel(){
  for(const c of [...data.catalog].sort((a,b)=>a.code.localeCompare(b.code,'ru',{numeric:true}))){
    const b=document.createElement('button');b.className='catalog-item';
    b.innerHTML=`<span class="catalog-code">${escape(c.code)}</span><span><strong>${escape(c.name)}</strong><small>${escape([c.manufacturer,c.model].filter(Boolean).join(' ')) || 'Тип по ТХ'}</small><small>${c.quantity} шт. · размещено ${c.placedIds.length}${c.unplacedQuantity?' · без размещения '+c.unplacedQuantity:''}</small></span>`;
    b.addEventListener('click',()=>{
      if(c.placedIds.length){
        setView('interior');for(const id of c.placedIds){const e=metadata.get(id);setLayer(e.layer,true);hiddenElements.delete(id);}applyVariant();chooseElement(c.placedIds[0]);focusSelected();
      }else{
        selected=null;$('selection-content').innerHTML=`<p class="eyebrow">Каталог ТХ · ${escape(c.code)}</p><h2>${escape(c.name)}</h2><p class="property"><span>Количество по спецификации</span>${c.quantity} шт.</p><p class="property">Оставлено без размещения до уточнения плана.</p>`;$('selection').hidden=false;$('hide-selection').disabled=true;$('focus-selection').disabled=true;
      }
      setPanel(false);
    });$('catalog-list').append(b);
  }
}
function updateLayerUI(){
  if(!data)return;
  updateContextButtons();
  syncCoordination();refreshFacadeLights();
  const finished=!!layers.get('design.exterior')?.visible;
  for(const paint of finishPaints){
    const p=data.materials[finished?paint.finish:paint.source];
    paint.material.color.set(p.color);paint.material.roughness=p.roughness??.8;paint.material.metalness=p.metalness??0;
  }
  for(const input of document.querySelectorAll('input[data-layer]'))input.checked=!!layers.get(input.dataset.layer)?.visible;
  for(const input of document.querySelectorAll('input[data-group]')){
    const group=data.layers.filter(l=>l.group===input.dataset.group && (!l.variant || l.variant===activeVariant));
    const n=group.filter(l=>layers.get(l.id)?.visible).length;
    input.checked=n===group.length;input.indeterminate=n>0&&n<group.length;
  }
  for(const row of document.querySelectorAll('[data-layer-row]')){
    const l=data.layers.find(l=>l.id===row.dataset.layerRow);row.hidden=!!l.variant&&l.variant!==activeVariant;
    row.querySelector('.layer-count').textContent=data.elements.filter(e=>e.layer===l.id&&elementInVariant(e,activeVariant)).length;
  }
  updateEngineeringLegend();
  const count=data.elements.filter(e=>elementInVariant(e,activeVariant)&&layers.get(e.layer)?.visible&&!hiddenElements.has(e.id)).length;
  $('visible-count').textContent=count+' элементов на экране';
}
function updateEngineeringLegend(){
  const entries=[
    ['Холодная вода','#157dd3',['vk.cold','nvk.water','vk.water']],
    ['Горячая / тёплая вода','#e95440',['vk.hot','vk.warm']],
    ['Канализация','#986533',['vk.drain','nvk.sewer','vk.sewage']],
    ['Ливневая / конденсат','#258d81',['nvk.storm','gp.drains','ov.drain']],
    ['Приток','#e97c42',['ov.supply']],['Вытяжка','#568bc1',['ov.extract']],
    ['Кондиционирование','#aa64bc',['ov.cool','ov.plant']],
    ['АПС / СОУЭ','#d64949',['aps.devices','aps.cables','soue.devices','soue.cables']],
    ['СКС','#8a76c5',['sks.devices','sks.cables']],
    ['Существующий водопровод · ЦММ','#0000eb',['nvk.context.water']],
    ['Существующий водоотвод · ЦММ','#a32900',['nvk.context.sewer']],
    ['Увязка','#f23c77',['coordination.issues']]
  ].filter(([, , ids])=>ids.some(id=>layers.get(id)?.visible));
  const legend=$('engineering-legend');legend.hidden=!entries.length||!['engineering','operation','underground','frame'].includes(activeView);
  const key=entries.map(e=>e[0]).join('|');if(legend.dataset.entries===key)return;
  legend.dataset.entries=key;legend.replaceChildren();
  for(const [name,color] of entries){const item=document.createElement('span'),dot=document.createElement('i');dot.style.backgroundColor=color;item.append(dot,document.createTextNode(name));legend.append(item);}
}
function updateContextButtons(){
  const ids=contextLayers(),count=ids.filter(l=>layers.get(l.id)?.visible).length;
  if(count)contextMuted=false;
  const toggle=$('context-toggle');toggle.setAttribute('aria-pressed',String(count>0));
  toggle.classList.toggle('active',count>0);toggle.dataset.partial=String(count>0&&count<ids.length);
  toggle.title=count?'Скрыть окружение; выбранные слои сохранятся':'Показать окружение';
  const motion=$('animation-toggle');motion.setAttribute('aria-pressed',String(animationEnabled));
  motion.classList.toggle('active',animationEnabled);setToolIcon(motion,animationEnabled?'pause':'play');
  motion.disabled=!['env.sky','env.traffic','env.people'].some(id=>layers.get(id)?.visible);
  motion.title=motion.disabled?'Покажите людей, небо или транспорт, чтобы включить движение':animationEnabled?'Остановить движение; силуэты останутся видимыми':'Включить движение посетителей, облаков, птиц и машины';
}
function toggleContext(){
  const ids=contextLayers();
  if(ids.some(l=>layers.get(l.id).visible)){
    contextSnapshot=new Map(ids.map(l=>[l.id,layers.get(l.id).visible]));contextMuted=true;
    for(const l of ids)layers.get(l.id).visible=false;
  }else{
    contextMuted=false;
    for(const l of ids)layers.get(l.id).visible=contextSnapshot.has(l.id)?contextSnapshot.get(l.id):l.defaultVisible;
  }
  updateLayerUI();
}
function syncCoordination(){
  const enabled=!!layers.get('coordination.window')?.visible;
  for(const e of data.elements.filter(e=>e.replaces)){
    const source=metadata.get(e.replaces),o=elementObjects.get(e.replaces);
    if(o)o.visible=elementInVariant(source,activeVariant)&&!hiddenElements.has(source.id)&&!enabled;
  }
  for(const e of data.elements.filter(e=>e.followsLayer)){
    const o=elementObjects.get(e.id);if(o)o.visible=elementInVariant(e,activeVariant)&&!!layers.get(e.followsLayer)?.visible&&!hiddenElements.has(e.id)&&(!e.replaces||!hiddenElements.has(e.replaces));
  }
  const note=$('coordination-notice');
  if(note){
    const conflicts=data.coordinationChecks?.length||0;
    note.textContent=layers.get('coordination.issues')?.visible&&conflicts?`Увязка разделов: ${conflicts} расхождений. Выберите розовый участок для пояснения.`:
      activeView==='underground'?'Покрытия скрыты · существующие сети: глубины без исходных отметок условные':
      activeView==='engineering'?'Трассы по выпуску · условные данные отмечены в карточках':
      activeView==='site'?'Окружение по ЦММ · высоты и озеленение условные':enabled?'Каркас у окна — временная увязка · ожидается Direct Invest':'Исходный каркас · показаны пересечения с окном по АГО';
  }
}
function refreshFacadeLights(){
  if(!camera)return;
  const enabled=environmentMode==='evening'&&!!layers.get('em.lighting')?.visible;
  for(const f of facadeFixtures)f.object.traverse(o=>{if(o.isSpotLight)o.visible=false;});
  if(!enabled)return;
  const cp=camera.position;
  const ranked=facadeFixtures.filter(f=>f.object.visible).map(f=>{
    const p=new THREE.Vector3().setFromMatrixPosition(f.object.matrixWorld),n=new THREE.Vector3(0,0,1).applyQuaternion(f.object.quaternion);
    const toward=cp.clone().sub(p);return {f,score:toward.lengthSq()+(n.dot(toward.normalize())<0?10000:0)};
  }).sort((a,b)=>a.score-b.score);
  // Keep sixteen directional lights active for predictable desktop/mobile rendering.
  for(const {f} of ranked.slice(0,8))f.object.traverse(o=>{if(o.isSpotLight){o.visible=true;o.intensity=f.intensity;}});
}
function setEnvironment(mode){
  environmentMode=mode==='evening'?'evening':'day';const night=environmentMode==='evening';


  model.traverse(o=>{if(o.isMesh&&o.material?.name==='fixture_emitter')o.material.emissiveIntensity=night?3.0:.06;});
  document.body.dataset.environment=environmentMode;
  const toggle=$('environment-mode');
  setToolIcon(toggle,night?'sun':'moon');
  toggle.setAttribute('aria-label',night?'Включить дневной режим':'Включить вечерний режим');
  toggle.title=night?'Сейчас вечер. Переключить на день':'Сейчас день. Переключить на вечер';
  model.traverse(o=>{
    if(o.userData.skyMode)o.visible=o.userData.skyMode===environmentMode;
    if(o.userData.sceneryInk)o.material.color.set(night?'#a9bfcc':'#6c8797');
  });
  updateInteriorLight();refreshFacadeLights();
}
function setSlice(enabled,height=sliceHeight){
  sliceActive=enabled;sliceHeight=height;clipPlane.constant=height;
  renderer.clippingPlanes=[];
  model?.traverse(o=>{if(o.isMesh||o.isLine){const materials=Array.isArray(o.material)?o.material:[o.material];for(const m of materials){m.clippingPlanes=enabled?[clipPlane]:[];m.clipShadows=true;}}});
  $('slice-enabled').checked=enabled;$('slice').value=height;
  $('slice-value').value=number(height)+' м';
}
function layerPanel(){
  const grouped=new Map();
  for(const l of data.layers){if(!grouped.has(l.group))grouped.set(l.group,[]);grouped.get(l.group).push(l);}
  for(const [name,items] of grouped){
    const details=document.createElement('details');details.className='layer-group';details.open=false;
    const summary=document.createElement('summary');
    const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.dataset.group=name;checkbox.setAttribute('aria-label',name+': все слои');
    checkbox.addEventListener('click',event=>event.stopPropagation());
    checkbox.addEventListener('change',()=>{for(const l of items)if(!l.variant || l.variant===activeVariant)layers.get(l.id).visible=checkbox.checked;updateLayerUI();});
    summary.append(checkbox,document.createTextNode(name));details.append(summary);
    for(const l of items){
      const label=document.createElement('label');label.className='layer-row';label.dataset.layerRow=l.id;label.title=l.description || l.name;
      const input=document.createElement('input');input.type='checkbox';input.dataset.layer=l.id;input.setAttribute('aria-label',l.name);
      input.addEventListener('change',()=>setLayer(l.id,input.checked));
      const span=document.createElement('span');span.textContent=l.name;
      const count=document.createElement('span');count.className='layer-count';count.textContent=data.elements.filter(e=>e.layer===l.id).length;
      label.append(input,span,count);details.append(label);
    }
    $('layer-list').append(details);
  }
  updateLayerUI();
}
function roomPanel(){
  const labels=document.createElement('div');labels.className='room-labels';$('viewport').append(labels);
  for(const [i,r] of data.rooms.entries()){
    const button=document.createElement('button');button.className='room-button';button.innerHTML=`<span>${String(i+1).padStart(2,'0')}</span><span>${escape(r.name)}</span><span>${number(r.area)} м²</span>`;
    button.addEventListener('click',()=>chooseRoom(r));$('room-list').append(button);
    const label=document.createElement('button');label.className='room-label';label.dataset.roomNumber=String(i+1).padStart(2,'0');label.title=r.name;label.setAttribute('aria-label',r.name);label.innerHTML=escape(r.name)+`<small>${number(r.area)} м²</small>`;
    label.addEventListener('click',()=>chooseRoom(r));labels.append(label);labelItems.push({room:r,element:label});
  }
}
function updateLabels(){
  const w=$('viewport').clientWidth,h=$('viewport').clientHeight;
  for(const {room:r,element:el} of labelItems){
    if(!labelsVisible||!['plan','interior','engineering','operation'].includes(activeView)||walk||!layers.get('ar.floors').visible){el.hidden=true;continue;}
    const p=new THREE.Vector3(r.focus[0],r.height+.035,r.focus[2]).project(camera);
    el.hidden=p.z<-1||p.z>1||Math.abs(p.x)>1||Math.abs(p.y)>1;
    const compact=r.area<12;
    if(el.dataset.compact!==String(compact)){
      el.dataset.compact=String(compact);el.innerHTML=(compact?el.dataset.roomNumber:escape(r.name))+`<small>${number(r.area)} м²</small>`;
    }
    el.style.left=(p.x*.5+.5)*w+'px';el.style.top=(-p.y*.5+.5)*h+'px';
  }
}
function cameraView(position,lookAt,useOrtho=false){
  controls.dispose();camera=useOrtho?orthographic:perspective;
  camera.position.fromArray(position);camera.up.set(0,1,0);
  if(!useOrtho&&!walk){const aspect=$('viewport').clientWidth/$('viewport').clientHeight;framingFactor=Object.hasOwn(photoViews,activeView)?1:Math.max(1,.82/aspect);const focus=new THREE.Vector3().fromArray(lookAt);camera.position.sub(focus).multiplyScalar(framingFactor).add(focus);}
  if(useOrtho){camera.up.set(0,0,-1);camera.zoom=1;}
  controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.085;
  controls.zoomToCursor=freeCamera;controls.enablePan=freeCamera;controls.screenSpacePanning=true;controls.minDistance=.12;controls.maxDistance=activeView==='site'?350:activeView==='underground'?160:65;controls.maxPolarAngle=activeView==='underground'?Math.PI-.015:Math.PI/2-.015;
  controls.target.fromArray(lookAt);controls.enableRotate=!useOrtho;controls.update();resize();
}
function defaultLayers(){for(const l of data.layers)layers.get(l.id).visible=l.defaultVisible&&(!l.variant||l.variant===activeVariant)&&!(contextMuted&&l.id.startsWith('env.')&&l.id!=='env.site');applyVariant();updateLayerUI();}
function applyBuildStage(n){
 if(!building){if(walk)exitWalk(false);setView('overview');buildSnapshot=new Map([...layers].map(([id,g])=>[id,g.visible]));building=true;}
 $('build-enabled').checked=true;$('build-label').textContent=buildStages[n].name;$('view-label').textContent='Этап '+(n+1)+' / 7 · '+buildStages[n].name;
 for(const l of data.layers)layers.get(l.id).visible=n===6?!!buildSnapshot.get(l.id):stageIncludes(l.id,n);
 if(n===1||n===2){layers.get('env.site').visible=false;if(layers.has('env.paving'))layers.get('env.paving').visible=false;}
 setSlice(false);updateLayerUI();
}
function setView(view){
  if(building){building=false;$('build-enabled').checked=false;}
  if(view==='walk'){startWalk($('walk-start').value || 'hall');return;}
  if(walk)exitWalk(false);
  activeView=view;defaultLayers();
  $('operation-controls').hidden=view!=='operation';
  if(view==='operation'){animationEnabled=!matchMedia('(prefers-reduced-motion: reduce)').matches;$('systems-pause').textContent=animationEnabled?'Пауза':'Продолжить';updateContextButtons();}
  if(['interior','engineering','operation'].includes(view)){labelsVisible=false;$('labels-toggle').setAttribute('aria-pressed','false');}
  perspective.far=view==='site'?400:200;perspective.updateProjectionMatrix();
  if(Object.hasOwn(photoViews,view)){
    const shot=photoViews[view];
    for(const id of ['env.people','coordination.window'])layers.get(id).visible=false;
    setSlice(false);cameraView(shot.eye,shot.target);
  }else if(view==='overview'){
    setSlice(false);cameraView([-17,12.5,15],[4.8,1.8,-5]);
  }else if(view==='site'){
    setSlice(false);cameraView([-48,79,74],[30,1,-12]);
    const section=document.querySelector('input[data-group="Окружение"]')?.closest('details');
    if(section){section.open=true;if(matchMedia('(min-width:851px)').matches)section.scrollIntoView({block:'nearest'});}
  }else if(view==='plan'){
    setSlice(true,1.6);cameraView([5.3,28,-7.08],[5.3,0,-7.08],true);
  }else if(view==='interior'){
    for(const id of ['ar.roof.core','ar.roof.inner','ar.roof.outer','ar.ceiling'])layers.get(id).visible=false;
    setSlice(true,2.65);cameraView([17,12,7],[5.3,1,-5.3]);
  }else if(view==='frame'){
    for(const l of data.layers)layers.get(l.id).visible=[...variantById(data,activeVariant).frameLayers,'coordination.window','ar.floors','env.site'].includes(l.id);
    setSlice(false);cameraView([21,16,17],[5.3,2,-5.3]);
  }else if(view==='engineering'||view==='operation'){
    const isEngineering=id=>id==='pilot.systems'||/^(vk\.(cold|hot|warm|drain)|ov\.|aps\.|soue\.|sks\.)/.test(id);
    for(const l of data.layers)layers.get(l.id).visible=isEngineering(l.id)||['ar.floors','tx.sanitary'].includes(l.id);
    setSlice(false);cameraView([20,16,10],[5.3,1.4,-5.3]);
  }else if(view==='underground'){
    for(const l of data.layers)layers.get(l.id).visible=l.id.startsWith('nvk.')||['vk.drain','kr.outline','kr.sleeves','kr.footings','coordination.issues'].includes(l.id);
    setSlice(false);cameraView([36,15,26],[12,-1.4,-2]);
    const section=document.querySelector('input[data-group="НВК"]')?.closest('details');if(section)section.open=true;
  }

  viewUI();updateLayerUI();$('selection').hidden=true;selected=null;
}
function viewUI(){
  updateInteriorLight();
  document.querySelectorAll('[data-view]').forEach(b=>{b.classList.toggle('active',b.dataset.view===activeView);b.setAttribute('aria-pressed',String(b.dataset.view===activeView));});
  const titles={terracePhoto:photoViews.terracePhoto.name,clinicPhoto:photoViews.clinicPhoto.name,overview:'Общий вид',site:'Участок / чертёжное окружение',plan:'План / срез '+number(sliceHeight)+' м',interior:'Интерьер / открытая модель',frame:'Каркас',engineering:'Инженерные системы',operation:'Работа систем · демонстрация принципа',underground:'Подземные сети и основания',walk:'Прогулка внутри проекта'};
  titles[activeView]+=' · '+variantById(data,activeVariant).name;
  $('view-label').innerHTML='<span class="live-dot"></span>'+titles[activeView];
  $('walk-ui').hidden=!walk;
  $('hint').textContent=walk?'WASD / стрелки: идти · потяните мышью: осмотр · Esc: выйти':matchMedia('(pointer:coarse)').matches?'Один палец: вращение · два: масштаб и сдвиг':'Мышь: вращение · колесо: масштаб · правая кнопка: сдвиг';
}
function chooseRoom(r){
  if(walk)exitWalk(false);
  if(!['plan','interior','engineering'].includes(activeView))setView('interior');
  const pts=r.points;const xs=pts.map(p=>p[0]),zs=pts.map(p=>p[1]);
  const x=(Math.min(...xs)+Math.max(...xs))/2,z=(Math.min(...zs)+Math.max(...zs))/2;
  const d=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...zs)-Math.min(...zs),2.8);
  if(camera===orthographic){cameraView([x,28,z],[x,0,z],true);camera.zoom=Math.max(1,14/d);camera.updateProjectionMatrix();}
  else cameraView([x+d*.7,d*.8+2,z+d*.8],[x,.7,z]);
  selected={room:r};$('selection-content').innerHTML=`<p class="eyebrow">Помещение / АР</p><h2>${escape(r.name)}</h2><p class="property"><span>Площадь по экспликации АР</span>${number(r.area)} м²</p><p class="property"><span>Уровень пола</span>${number(r.height)} м</p>`;
  $('selection').hidden=false;$('hide-selection').disabled=true;setPanel(false);
  $('focus-selection').disabled=false;
}
function chooseElement(id){
  const e=metadata.get(id);if(!e)return;selected={id};
  const layer=data.layers.find(l=>l.id===e.layer);
  const badges={conditional:'Условно / для визуализации',schematic:'Условно / для визуализации',reference:'Предварительная модель КМ',graphic:'Графическая привязка'};
  $('selection-content').innerHTML=`<p class="eyebrow">${escape(layer.name)}</p><h2>${escape(e.name)}</h2>`+
    (badges[e.status]?`<span class="status-badge">${badges[e.status]}</span>`:'')+
    Object.entries(e.properties || {}).map(([key,val])=>`<p class="property"><span>${escape(key)}</span>${escape(val)}</p>`).join('')+
    `<p class="property"><span>Элемент / источник</span>${escape(e.id)} · ${escape((e.sources || e.source || []).join(', '))}</p>`;
  $('selection').hidden=false;$('hide-selection').disabled=false;
  $('focus-selection').disabled=false;
}
function pick(event){
  const rect=renderer.domElement.getBoundingClientRect();pointer.set((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1);
  raycaster.setFromCamera(pointer,camera);
  const pickables=[];model.traverseVisible(o=>{if(o.isMesh)pickables.push(o);});
  const hits=raycaster.intersectObjects(pickables,false);
  for(const hit of hits){
    if(sliceActive&&hit.point.y>sliceHeight+.001)continue;
    let o=hit.object;while(o&&!o.userData.elementId)o=o.parent;
    if(o?.userData.elementId){chooseElement(o.userData.elementId);return;}
  }
  $('selection').hidden=true;selected=null;
}
function focusSelected(){
  if(!selected)return;if(selected.room){chooseRoom(selected.room);return;}
  if(walk)exitWalk(false);
  const o=elementObjects.get(selected.id);const b=new THREE.Box3().setFromObject(o);const p=b.getCenter(new THREE.Vector3());const d=Math.max(b.getSize(new THREE.Vector3()).length(),1.6);
  const room=data.rooms.find(r=>inPolygon(p.x,p.z,r.points));
  let dx=.7,dz=.8;
  if(room){const x=room.focus[0]-p.x,z=room.focus[2]-p.z,len=Math.hypot(x,z);if(len>.1){dx=x/len;dz=z/len;}}
  if(activeView==='interior')setSlice(true,Math.min(5.2,Math.max(1.2,b.max.y+.12)));
  cameraView([p.x+d*dx,Math.max(p.y+d*.95,sliceActive?sliceHeight+.8:activeView==='underground'?-20:0),p.z+d*dz],p.toArray());
}
function startWalk(id){
  const start=data.walk.starts.find(s=>s.id===id)||data.walk.starts[0];
  if(walkBlocked(start.position[0],start.position[2],data)){toast('Начальная точка занята. Выберите другую точку прогулки.');return;}
  walk=true;document.body.classList.add('is-walking');activeView='walk';defaultLayers();setSlice(false);$('selection').hidden=true;selected=null;
  cameraView(start.position,[start.position[0],start.position[1],start.position[2]-1]);
  controls.enabled=false;camera=perspective;walker=[start.position[0],start.position[2]];yaw=start.yaw;pitch=0;
  $('walk-start').value=start.id;setPanel(false);viewUI();resize();
}
function exitWalk(reset=true){
  walk=false;document.body.classList.remove('is-walking');keys.clear();joystickVector=[0,0];walkDrag=null;controls.enabled=true;$('walk-ui').hidden=true;
  if(reset)setView('overview');else{activeView='interior';viewUI();}
}
function updateWalk(dt){
  let forward=(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0)-joystickVector[1];
  let side=(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0)+joystickVector[0];
  const length=Math.hypot(forward,side);if(length>1){forward/=length;side/=length;}
  const speed=(keys.has('ShiftLeft')?2.8:1.7)*dt;
  const dx=(-Math.sin(yaw)*forward+Math.cos(yaw)*side)*speed;
  const dz=(-Math.cos(yaw)*forward-Math.sin(yaw)*side)*speed;
  const next=moveWalker(walker,dx,dz,data,data.walk.radius);walker=[next[0],next[1]];
  camera.position.set(walker[0],(next[2]??0)+data.walk.eyeHeight,walker[1]);camera.rotation.set(pitch,yaw,0,'YXZ');
}
function resize(){
  if(!renderer)return;const w=$('viewport').clientWidth,h=$('viewport').clientHeight;
  renderer.setSize(w,h);perspective.fov=Object.hasOwn(photoViews,activeView)?THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(THREE.MathUtils.degToRad(101.874832/2))/(w/h))):43;perspective.aspect=w/h;perspective.updateProjectionMatrix();
  if(camera===perspective&&!walk&&controls){const factor=Object.hasOwn(photoViews,activeView)?1:Math.max(1,.82/(w/h));camera.position.sub(controls.target).multiplyScalar(factor/framingFactor).add(controls.target);framingFactor=factor;}
  const size=Math.max(25.2,14.5*h/w);orthographic.left=-size*w/h/2;orthographic.right=size*w/h/2;orthographic.top=size/2;orthographic.bottom=-size/2;orthographic.updateProjectionMatrix();
}
function events(){
  document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>{setView(b.dataset.view);setPanel(false);}));
  $('panel-button').addEventListener('click',()=>setPanel(!document.body.classList.contains('panel-open')));
  $('close-panel').addEventListener('click',()=>setPanel(false,true));
  $('panel-backdrop').addEventListener('click',event=>{event.preventDefault();event.stopPropagation();setPanel(false,true);});
  matchMedia('(max-width:850px)').addEventListener('change',event=>{if(!event.matches)setPanel(false);});
  document.querySelectorAll('[data-panel]').forEach(b=>b.addEventListener('click',()=>{
    document.querySelectorAll('[data-panel]').forEach(n=>n.classList.toggle('active',n===b));
    $('layers-panel').hidden=b.dataset.panel!=='layers';$('rooms-panel').hidden=b.dataset.panel!=='rooms';$('catalog-panel').hidden=b.dataset.panel!=='catalog';
  }));
  $('restore-layers').addEventListener('click',()=>{hiddenElements.clear();defaultLayers();$('restore-elements').hidden=true;updateLayerUI();});
  $('slice-enabled').addEventListener('change',()=>{if(walk)exitWalk(false);setSlice($('slice-enabled').checked);});
  $('slice').addEventListener('input',()=>{if(walk)exitWalk(false);setSlice(true,Number($('slice').value));if(activeView==='plan')viewUI();});
  $('home-button').addEventListener('click',()=>setView('overview'));
  $('labels-toggle').addEventListener('click',()=>{labelsVisible=!labelsVisible;$('labels-toggle').setAttribute('aria-pressed',String(labelsVisible));updateLabels();});
  $('camera-toggle').addEventListener('click',()=>{freeCamera=!freeCamera;controls.enablePan=freeCamera;controls.zoomToCursor=freeCamera;$('camera-toggle').setAttribute('aria-pressed',String(freeCamera));$('camera-toggle').title=freeCamera?'Свободный центр: масштаб к курсору, сдвиг правой кнопкой; двойной щелчок — центр':'Центр закреплён на кафе. Включить свободный центр';if(!freeCamera){controls.target.set(5.3,1.4,-5.3);controls.update();}toast(freeCamera?'Свободный центр':'Центр: кафе');});
  renderer.domElement.addEventListener('dblclick',event=>{if(!freeCamera||walk)return;const r=renderer.domElement.getBoundingClientRect();pointer.set((event.clientX-r.left)/r.width*2-1,-(event.clientY-r.top)/r.height*2+1);raycaster.setFromCamera(pointer,camera);const hit=raycaster.intersectObject(model,true).find(h=>{let o=h.object;while(o){if(!o.visible)return false;o=o.parent;}return true;});if(hit){controls.target.copy(hit.point);controls.update();toast('Центр вращения перенесён');}});
  $('plan-reference').addEventListener('change',e=>{planVisible=e.target.checked;});
  $('system-focus').addEventListener('change',e=>operation.setFocus(e.target.value));
  $('system-event').addEventListener('change',e=>{operation.setEvent(e.target.value);if(e.target.value!=='normal'){$('system-focus').value='signal';operation.setFocus('signal');}$('event-note').textContent=e.target.value==='normal'?'Обмен показан условно; скорость не расчётная':'Событие → оповещение. Физический путь сигнала не подтверждён.';});
  $('systems-pause').addEventListener('click',()=>{animationEnabled=!animationEnabled;$('systems-pause').textContent=animationEnabled?'Пауза':'Продолжить';updateContextButtons();});
  $('build-stage').addEventListener('input',()=>applyBuildStage(Number($('build-stage').value)));
  $('build-enabled').addEventListener('change',e=>{if(e.target.checked)applyBuildStage(Number($('build-stage').value));else{building=false;if(buildSnapshot){for(const [id,visible] of buildSnapshot)if(layers.has(id))layers.get(id).visible=visible;}updateLayerUI();}});

  $('context-toggle').addEventListener('click',toggleContext);
  $('animation-toggle').addEventListener('click',()=>{animationEnabled=!animationEnabled;$('systems-pause').textContent=animationEnabled?'Пауза':'Продолжить';updateContextButtons();});
  $('close-selection').addEventListener('click',()=>$('selection').hidden=true);
  $('focus-selection').addEventListener('click',focusSelected);
  $('hide-selection').addEventListener('click',()=>{if(!selected?.id)return;elementObjects.get(selected.id).visible=false;hiddenElements.add(selected.id);$('selection').hidden=true;$('restore-elements').hidden=false;updateLayerUI();toast('Элемент скрыт. «Сбросить» вернёт все элементы.');});
  $('restore-elements').addEventListener('click',()=>{hiddenElements.clear();applyVariant();$('restore-elements').hidden=true;updateLayerUI();});
  $('about-button').addEventListener('click',()=>$('about-dialog').showModal());
  document.querySelectorAll('dialog').forEach(d=>{d.querySelector('.dialog-close').addEventListener('click',()=>d.close());d.addEventListener('click',event=>{if(event.target===d){const r=d.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)d.close();}});});
  $('fullscreen-button').addEventListener('click',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{toast('Полный экран недоступен в этом браузере.');}});
  $('png-button').addEventListener('click',()=>{
    const w=$('viewport').clientWidth,h=$('viewport').clientHeight;const width=Math.max(1920,w),height=Math.round(width*h/w);const pixelRatio=renderer.getPixelRatio();
    renderer.setPixelRatio(1);renderer.setSize(width,height,false);renderView();
    const url=renderer.domElement.toDataURL('image/png');renderer.setPixelRatio(pixelRatio);renderer.setSize(w,h,false);
    const a=document.createElement('a');a.href=url;a.download='cafe-'+data.revision+'-'+activeView+'.png';a.click();toast('PNG сохранён: '+width+' × '+height);
  });
  $('walk-start').addEventListener('change',()=>startWalk($('walk-start').value));$('exit-walk').addEventListener('click',()=>exitWalk());
  let down=null;
  renderer.domElement.addEventListener('pointerdown',event=>{
    down={x:event.clientX,y:event.clientY,t:performance.now()};
    if(walk){walkDrag={id:event.pointerId,x:event.clientX,y:event.clientY};renderer.domElement.setPointerCapture(event.pointerId);}
  });
  renderer.domElement.addEventListener('pointermove',event=>{
    if(walk&&walkDrag?.id===event.pointerId){yaw-=(event.clientX-walkDrag.x)*.004;pitch-= (event.clientY-walkDrag.y)*.003;pitch=Math.max(-1.3,Math.min(1.3,pitch));walkDrag.x=event.clientX;walkDrag.y=event.clientY;}
  });
  renderer.domElement.addEventListener('pointerup',event=>{if(down&&Math.hypot(event.clientX-down.x,event.clientY-down.y)<5&&performance.now()-down.t<450)pick(event);down=null;walkDrag=null;});
  renderer.domElement.addEventListener('pointercancel',()=>{down=null;walkDrag=null;});
  window.addEventListener('keydown',event=>{
    if(event.code==='Escape'&&document.body.classList.contains('panel-open')){event.preventDefault();setPanel(false,true);return;}
    if(!walk||['INPUT','SELECT','TEXTAREA'].includes(event.target.tagName))return;
    if(event.code==='Escape'){exitWalk();return;}
    if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft'].includes(event.code)){keys.add(event.code);event.preventDefault();}
  });
  window.addEventListener('keyup',event=>keys.delete(event.code));window.addEventListener('blur',()=>{keys.clear();joystickVector=[0,0];});
  const joy=$('joystick'),knob=$('joystick-knob');
  const updateJoy=event=>{const r=joy.getBoundingClientRect(),dx=event.clientX-r.left-r.width/2,dy=event.clientY-r.top-r.height/2,limit=r.width*.33,length=Math.hypot(dx,dy),f=length>limit?limit/length:1;joystickVector=[dx*f/limit,dy*f/limit];knob.style.transform=`translate(${dx*f}px,${dy*f}px)`;};
  joy.addEventListener('pointerdown',event=>{joystickPointer=event.pointerId;joy.setPointerCapture(event.pointerId);updateJoy(event);});
  joy.addEventListener('pointermove',event=>{if(event.pointerId===joystickPointer)updateJoy(event);});
  const clearJoy=()=>{joystickPointer=null;joystickVector=[0,0];knob.style.transform='';};joy.addEventListener('pointerup',clearJoy);joy.addEventListener('pointercancel',clearJoy);
  resizeObserver=new ResizeObserver(resize);resizeObserver.observe($('viewport'));
}

async function init(){
  data=await fetch('./model/canonical.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error('Данные модели недоступны');return r.json();});
  activeVariant=variantById(data,new URLSearchParams(location.search).get('variant')).id;data.activeVariant=activeVariant;
  $('revision').textContent=data.revision+' · '+data.date.split('-').reverse().join('.');
  for(const e of data.elements)metadata.set(e.id,e);
  renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.8));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.localClippingEnabled=true;
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.18;
  $('canvas-host').append(renderer.domElement);renderer.domElement.setAttribute('aria-label','3D-вид здания кафе');renderer.domElement.tabIndex=0;
  scene=new THREE.Scene();scene.background=new THREE.Color('#e4e6de');
  const hemi=new THREE.HemisphereLight('#fff8e8','#c1cebd',2.7);scene.add(hemi);
  const sun=new THREE.DirectionalLight('#fff5e2',3.1);sun.position.set(-9,19,12);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.0006;sun.shadow.normalBias=.035;sun.shadow.camera.left=-20;sun.shadow.camera.right=20;sun.shadow.camera.top=20;sun.shadow.camera.bottom=-20;sun.shadow.camera.far=60;sun.target.position.set(5,0,-6);scene.add(sun,sun.target);
  const fill=new THREE.DirectionalLight('#dae8ef',1.1);fill.position.set(15,10,-15);scene.add(fill);
  environmentLights={hemi,sun,fill};
  perspective=new THREE.PerspectiveCamera(43,1,.04,200);orthographic=new THREE.OrthographicCamera(-10,10,10,-10,.04,200);camera=perspective;
  controls=new OrbitControls(camera,renderer.domElement);
  const gltf=await new GLTFLoader().loadAsync('./assets/cafe.glb?v='+encodeURIComponent(data.build||(data.revision+'-'+data.date)),progress=>{if(progress.total)$('loading-progress').style.width=Math.round(progress.loaded/progress.total*100)+'%';});
  model=gltf.scene;model.traverse(o=>{
    if(o.userData.layerId&&!o.userData.elementId)layers.set(o.userData.layerId,o);
    if(o.userData.elementId)elementObjects.set(o.userData.elementId,o);
    if(o.isMesh){o.castShadow=!o.userData.context&&!o.material.transparent&&metadata.get(o.parent?.userData.elementId)?.geometry.type!=='indexedMesh';o.receiveShadow=!o.userData.context;}
  });
  if(layers.size!==data.layers.length||elementObjects.size!==data.elements.length)throw new Error('Состав GLB не совпадает с описанием модели');
  designs=await createDesignController(gltf,data.designs);
  setDesign(designById(data.designs,new URLSearchParams(location.search).get('design')).id);
  for(const e of data.elements.filter(e=>e.finishMaterial))elementObjects.get(e.id).traverse(o=>{
    if(o.isMesh){o.material=o.material.clone();finishPaints.push({material:o.material,source:e.material,finish:e.finishMaterial});}
  });
  const interiorSelect=$('interior-finish');
  let applyFinishes;
  function applyInterior(enabled){
    theatreEnabled=enabled;
    if(enabled&&!applyFinishes)applyFinishes=theatreInterior(data.elements,elementObjects);
    applyFinishes?.(enabled);
    updateInteriorLight();
    if(sliceActive)setSlice(true,sliceHeight);
  }
  interiorSelect.value=new URLSearchParams(location.search).get('interior')==='theatre'?'theatre':'base';
  applyInterior(interiorSelect.value==='theatre');
  interiorSelect.addEventListener('change',()=>{
    const enabled=interiorSelect.value==='theatre';
    applyInterior(enabled);
    const url=new URL(location.href);
    if(enabled)url.searchParams.set('interior','theatre');else url.searchParams.delete('interior');
    history.replaceState(null,'',url);
  });
  scene.add(model);
  sceneryMotion=createSceneryMotion(model);
  facadeFixtures=data.elements.filter(e=>e.geometry.type==='upDownLight').map(e=>({object:elementObjects.get(e.id),intensity:e.geometry.intensity}));
  $('about-content').innerHTML='<ul>'+data.limits.map(t=>'<li>'+escape(t)+'</li>').join('')+'</ul>';
  for(const start of data.walk.starts){const option=document.createElement('option');option.value=start.id;option.textContent=start.name;$('walk-start').append(option);}
  applyVariant();layerPanel();roomPanel();catalogPanel();events();
  const flows=await fetch('./model/flows.json?v=R18-20261122').then(r=>{if(!r.ok)throw Error('Не загружены сценарии');return r.json();});
  operation=createOperation({data,flows,scene,layers,elementObjects});
  for(const e of operation.detectors){const o=document.createElement('option');o.value=e.id;o.textContent='Пожар: '+e.name;$('system-event').append(o);}
  mountPilot({data,layers,setView,chooseElement,focusSelected,setPanel});
  $('extra-view').addEventListener('change',e=>{if(e.target.value)setView(e.target.value);setPanel(false);});
  $('environment-mode').addEventListener('click',()=>setEnvironment(environmentMode==='evening'?'day':'evening'));
  $('design-toggle').addEventListener('click',()=>setDesign(nextDesign(data.designs,designs.active).id,true));
  setEnvironment(new URLSearchParams(location.search).get('light')==='evening'?'evening':'day');
  const query=new URLSearchParams(location.search);const view=query.get('view');setView([...Object.keys(photoViews),'site','plan','interior','engineering','operation','underground','frame','walk'].includes(view)?view:'overview');
  $('loading').hidden=true;
  let last=performance.now();
  document.addEventListener('visibilitychange',()=>{last=performance.now();});
  const perf=query.has('perf')?{signature:'',warmup:0,samples:[],logged:false}:null;
  if(perf){const output=document.createElement('output');output.id='performance-readout';output.setAttribute('aria-label','Проверка производительности');output.className='performance-readout';output.textContent='Замер производительности…';$('viewport').append(output);}
  renderer.setAnimationLoop(time=>{
    const frameStart=performance.now(),interval=time-last,dt=Math.min(interval/1000,.05);last=time;
    if(walk)updateWalk(dt);else controls.update();if(time-lastLightUpdate>200){refreshFacadeLights();lastLightUpdate=time;}
    const motionStart=performance.now();
    sceneryMotion.update(Math.min(Math.max(interval/1000,0),1.2),animationEnabled&&!document.hidden);
    const motionMs=performance.now()-motionStart;
    operation.update(dt,{active:activeView==='operation',animate:animationEnabled&&!document.hidden,planVisible:planVisible&&['engineering','operation'].includes(activeView),hidden:hiddenElements,networkView:['engineering','operation'].includes(activeView)});
    renderView();updateLabels();
    if(perf){
      const context=data.layers.filter(l=>l.id.startsWith('env.')&&l.id!=='env.site'&&layers.get(l.id).visible).map(l=>l.id);
      const signature=activeView+'|'+environmentMode+'|'+animationEnabled+'|'+context.join(',');if(signature!==perf.signature){Object.assign(perf,{signature,warmup:0,samples:[],logged:false});$('performance-readout').textContent='Замер производительности…';}
      if(!perf.logged)$('performance-readout').textContent='Замер производительности: '+perf.samples.length+' / 30 кадров';
      if(perf.warmup++>5&&!perf.logged){perf.samples.push([interval,performance.now()-frameStart,motionMs]);if(perf.samples.length===30){
        const percentile=(i,p)=>perf.samples.map(v=>v[i]).sort((a,b)=>a-b)[Math.floor((perf.samples.length-1)*p)];
        const result={view:activeView,light:environmentMode,animation:animationEnabled,context,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,lines:renderer.info.render.lines,medianFrameMs:percentile(0,.5),p95FrameMs:percentile(0,.95),medianCpuMs:percentile(1,.5),medianMotionMs:percentile(2,.5),width:$('viewport').clientWidth,height:$('viewport').clientHeight,pixelRatio:renderer.getPixelRatio()};
        console.info('CAFE_PERF '+JSON.stringify(result));
        $('performance-readout').textContent=JSON.stringify(result);perf.logged=true;
      }}
    }
  });
}
init().catch(error=>{
  console.error(error);$('loading-status').textContent='Не удалось открыть 3D: '+error.message+'. Скачайте GLB через «О модели» или откройте страницу в браузере с WebGL.';
  $('loading').querySelector('strong').textContent='Модель не загрузилась';
  const a=document.createElement('a');a.href='./assets/cafe.glb';a.textContent='Скачать GLB';$('loading').append(a);
});
