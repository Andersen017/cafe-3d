// Geometric centreline connectivity only: this does not model hydraulic/electrical behaviour.
export function routeConnectivity(elements,layerIds,tolerance=.025){
 const routes=elements.filter(e=>layerIds.includes(e.layer)&&e.geometry.type==='route');
 const ends=routes.flatMap((e,i)=>[e.geometry.points[0],e.geometry.points.at(-1)].map(p=>({route:i,point:p})));
 const parent=routes.map((_,i)=>i),root=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};
 const near=(p,a,b)=>{const d=b.map((v,i)=>v-a[i]),n=d.reduce((s,v)=>s+v*v,0);if(!n)return Math.hypot(...p.map((v,i)=>v-a[i]))<=tolerance;const t=Math.max(0,Math.min(1,d.reduce((s,v,i)=>s+v*(p[i]-a[i]),0)/n));return Math.hypot(...p.map((v,i)=>v-a[i]-d[i]*t))<=tolerance;};
 const free=[];
 for(const end of ends){let connected=false;
  for(let j=0;j<routes.length;j++){if(j===end.route)continue;const p=routes[j].geometry.points;
   if(p.slice(1).some((b,k)=>near(end.point,p[k],b))){parent[root(j)]=root(end.route);connected=true;}
  }
  if(!connected)free.push({elementId:routes[end.route].id,name:routes[end.route].name,point:end.point});
 }
 const fragments=[...new Set(routes.map((_,i)=>root(i)))].map(r=>routes.filter((_,i)=>root(i)===r).map(e=>({id:e.id,name:e.name})));
 return {routes:routes.length,components:fragments.length,fragments,unclassifiedEnds:free,tolerance,meaning:'Окончания могут быть приборами или границей модели. Работоспособность не проверена.'};
}
