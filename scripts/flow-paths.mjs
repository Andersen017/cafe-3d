// Геометрическая демонстрация по рабочим данным ВК/НВК; не гидравлический расчёт.
const EPS=1e-5;
const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const key=p=>p.map(v=>Math.round(v/EPS)).join(',');
const lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
function projected(p,a,b){const d=b.map((v,i)=>v-a[i]),l=d.reduce((s,x)=>s+x*x,0);if(!l)return null;const t=p.reduce((s,x,i)=>s+(x-a[i])*d[i],0)/l;if(t< -EPS||t>1+EPS)return null;const clamped=Math.max(0,Math.min(1,t));return dist(p,lerp(a,b,clamped))<EPS?clamped:null;}
function graphFor(raw,{gravity=false}={}){
 const vertices=raw.flatMap(s=>[s.a,s.b]);const graph=new Map();
 for(const s of raw){const splits=[0,1];for(const p of vertices){const t=projected(p,s.a,s.b);if(t!==null)splits.push(t)}splits.sort((a,b)=>a-b);const unique=splits.filter((v,i)=>!i||v-splits[i-1]>EPS);
  for(let i=1;i<unique.length;i++){const a=lerp(s.a,s.b,unique[i-1]),b=lerp(s.a,s.b,unique[i]);if(dist(a,b)<EPS)continue;for(const [p,q] of [[a,b],[b,a]]){const k=key(p);if(!graph.has(k))graph.set(k,[]);if(!gravity||q[1]<=p[1]+EPS)graph.get(k).push({p:q,len:dist(p,q)});}}
 }return graph;
}
function path(graph,start,end){const from=key(start),to=key(end);if(!graph.has(from)||!graph.has(to))return null;const queue=[from],prev=new Map([[from,null]]),points=new Map([[from,start]]);for(let i=0;i<queue.length&&!prev.has(to);i++){const node=queue[i];for(const e of graph.get(node)||[]){const k=key(e.p);if(!prev.has(k)){prev.set(k,node);points.set(k,e.p);queue.push(k);}}}if(!prev.has(to))return null;const route=[];for(let k=to;k!==null;k=prev.get(k))route.push(points.get(k));return route.reverse();}
const pairs=points=>points.slice(1).map((p,i)=>({a:points[i],b:p}));
// Проектные координаты a/b заданы в плане [x, -z]. Оси вершин можно задать раздельно;
// одинаковый план и разные отметки означают явный вертикальный переход, а не короткое замыкание графа.
export function waterEdgePoints(edge,floor){
 const base=edge.floor_axis??floor.axis,ay=edge.a_y??base,by=edge.b_y??base;
 if(!Number.isFinite(ay)||!Number.isFinite(by))throw new Error('Некорректная отметка оси водопровода');
 return [[edge.a[0],ay,-edge.a[1]],[edge.b[0],by,-edge.b[1]]];
}
const connectionY=(floor,sys,name)=>floor.connection_y?.[sys]?.[name]??floor.axis;
// В граф входят только приборы, фактически заданные в текущей разводке.
const visibleSinks=sinks=>Object.entries(sinks);
export function waterScenarioRoutes(floor,sewer,model){
 const cold=floor.edges['В1'].map(e=>{const [a,b]=waterEdgePoints(e,floor);return {a,b};});
 cold.push(...pairs(floor.inlet.points));
 const external=model?.elements.find(e=>e.id==='issue.nvk.В1'&&e.geometry?.type==='route')?.geometry.points;
 // Врезка — противоположный конец подтверждённой наружной оси. Если наружная
 // ось отсутствует или не стыкуется концом с вводом, не запускаем сценарий.
 const inlet=floor.inlet.points[0],matchesStart=external?.length>1&&dist(external[0],inlet)<EPS,matchesEnd=external?.length>1&&dist(external.at(-1),inlet)<EPS;
 const origin=matchesStart&&!matchesEnd?external.at(-1):matchesEnd&&!matchesStart?external[0]:null;
 if(origin)cold.push(...pairs(external));
 for(const [name,q] of visibleSinks(floor.sinks['В1']))cold.push({a:[q[0],connectionY(floor,'В1',name),-q[1]],b:[q[0],floor.terminal_heights[name]??.5,-q[1]]});
 const waterGraph=graphFor(cold),water=[];
 if(origin)for(const [name,q] of visibleSinks(floor.sinks['В1'])){
  const terminal=[q[0],floor.terminal_heights[name]??.5,-q[1]],route=path(waterGraph,origin,terminal);if(route)water.push({id:name,route});}
 const heated={};
 for(const sys of ['Т3','Т3.1']){
  const source=floor.sources[sys],sinks=floor.sinks[sys];
  if(!Array.isArray(source)||!sinks){heated[sys]=[];continue;}
  const src=visibleSinks(sinks).find(([,q])=>dist(q,source)<EPS);
  if(!src){heated[sys]=[];continue;}
  // Нет подачи холодной воды к нагревателю — его ветвь не запускаем.
  // Доступность подачи не моделирует сам нагреватель или реальное соединение.
  if(!water.some(route=>route.id===src[0])){heated[sys]=[];continue;}
  const edges=floor.edges[sys].map(e=>{const [a,b]=waterEdgePoints(e,floor);return {a,b};});
  for(const [name,q] of visibleSinks(sinks))edges.push({a:[q[0],connectionY(floor,sys,name),-q[1]],b:[q[0],floor.terminal_heights[name]??.5,-q[1]]});
  const graph=graphFor(edges),start=[source[0],floor.terminal_heights[src[0]]??.5,-source[1]];
  heated[sys]=visibleSinks(sinks).filter(([name])=>name!==src[0]).map(([name,q])=>({id:name,route:path(graph,start,[q[0],floor.terminal_heights[name]??.5,-q[1]])})).filter(r=>r.route);
  // Незавершённые трассы показываем только по фактически заданной оси пола.
  // Они не считаются подключением к прибору или термосмесителю.
  const floorStart=[source[0],floor.axis,-source[1]];
  for(const end of floor.partial_scenario_ends?.[sys]??[]){const route=path(graph,floorStart,end.point);if(route)heated[sys].push({id:end.id,route,partial:true});}
 }
 const drain=[...pairs(sewer.main.points)];for(const b of sewer.branches)drain.push(...pairs(b.points));for(const r of sewer.risers)drain.push({a:r.bottom,b:r.top});for(const b of sewer.fixture_branches||[])drain.push(...pairs(b.points));
 // Самотечная канализация не может течь вверх: ошибочный участок не должен
 // превращаться в работающий маршрут только потому, что оси соприкасаются.
 const sewerGraph=graphFor(drain,{gravity:true}),outlet=sewer.main.points.at(-1),drains=[];
 for(const b of sewer.fixture_branches||[]){if(!b.id.includes('→'))continue;const id=b.id.split(' → ')[0];const route=path(sewerGraph,b.points[0],outlet);if(route)drains.push({id,route});}
 for(const start of sewer.scenario_starts||[]){const route=path(sewerGraph,start.point,outlet);if(route)drains.push({id:start.id,route});}
 return {water,drains,hot:heated['Т3'],warm:heated['Т3.1']};
}
// Совмещаем проверенные пути и не рисуем участки с противоположной ориентацией.
export function wholeSystemSegments(routes){
 const unique=new Map(),conflicts=new Set();
 for(const {route} of routes)for(const edge of pairs(route)){
  const ka=key(edge.a),kb=key(edge.b),undirected=ka<kb?ka+'|'+kb:kb+'|'+ka;
  if(conflicts.has(undirected))continue;
  const old=unique.get(undirected);
  if(old&&key(old.a)!==ka){unique.delete(undirected);conflicts.add(undirected);}else if(!old)unique.set(undirected,edge);
 }
 return {segments:[...unique.values()],conflicts:conflicts.size};
}
