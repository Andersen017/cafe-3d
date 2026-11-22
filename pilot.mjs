import {routeConnectivity} from './scripts/connectivity.mjs?v=R18';
export function mountPilot({data,layers,setView,chooseElement,focusSelected,setPanel}){
 const $=id=>document.getElementById(id),dialog=$('pilot-dialog'),content=$('pilot-content');
 const button=(text,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.addEventListener('click',fn);return b;};
 $('pilot-button').addEventListener('click',()=>{content.replaceChildren();
  const intro=document.createElement('p');intro.textContent='Пилот показывает облик, состав и геометрическую увязку. Сценарии сигналов — логическая демонстрация, не испытание оборудования.';content.append(intro);
  const stats=document.createElement('p');stats.className='pilot-summary';stats.textContent=`Выдача: 17.11.2026 · 12 разделов · ${data.pilot.seats} мест · терраса ${data.rooms.find(r=>r.id==='terrace').area.toLocaleString('ru-RU')} м²`;content.append(stats);
  for(const [title,view] of [['1 · Облик и участок','site'],['2 · Помещения и оборудование','interior'],['3 · Конструкции и проходки','frame'],['4 · Инженерные системы','engineering'],['5 · Врезки и колодцы','underground']])content.append(button(title,()=>{dialog.close();setView(view);setPanel(false);}));
  const h=document.createElement('h3');h.textContent='Контроль связности';content.append(h);
  for(const [title,ids] of [['Канализация',['vk.drain','nvk.sewer']],['Водоснабжение',['vk.cold','nvk.water']],['Ливневая сеть',['nvk.storm']]]){
   const audit=routeConnectivity(data.elements,ids),section=document.createElement('details');const summary=document.createElement('summary');summary.textContent=`${title} · трассы: ${audit.routes} · связные фрагменты: ${audit.components}`;section.append(summary);
   const note=document.createElement('p');note.textContent=`Допуск соединения осей 25 мм. ${audit.unclassifiedEnds.length} окончаний требуют классификации: прибор, ввод, граница или разрыв. Это не перечень подтверждённых дефектов.`;section.append(note);
   for(const end of audit.unclassifiedEnds.slice(0,20))section.append(button(end.name,()=>{dialog.close();setView(ids.includes('nvk.sewer')||ids.includes('nvk.storm')?'underground':'engineering');chooseElement(end.elementId);focusSelected();}));
   content.append(section);
  }
  const checks=document.createElement('h3');checks.textContent='Увязка источников';content.append(checks);
  const text=document.createElement('p');text.textContent=`${data.coordinationChecks?.length||0} сохранённых расхождений КР / смежных разделов. У6 сведена по выданным КР и ВК/НВК; оставшиеся узлы не перемещены ради картинки. Полный автоматический поиск коллизий не выполнен.`;content.append(text);
  const logic=document.createElement('h3');logic.textContent='Как проверяются сигналы';content.append(logic);
  for(const chain of ['Питание → распределение → защита → потребитель','Извещатель → прибор пожарной автоматики → оповещение','Событие доступа → контроллер → исполнительный механизм','Оборудование → линия связи → узел связи']){const p=document.createElement('p');p.className='pilot-chain';p.textContent=chain;content.append(p);}
  const limit=document.createElement('p');limit.className='pilot-limit';limit.textContent='Каждая стрелка требует подтверждения схемой, настройкой, совместимостью и испытанием. Обобщённые цепи не подтверждают доставку сигнала. Адреса, размещение контроллеров и существующая топология в публичный пилот не включены.';content.append(limit);
  dialog.showModal();
 });
 $('pilot-close').addEventListener('click',()=>dialog.close());
 dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
 const search=$('layer-search');search.addEventListener('input',()=>{const q=search.value.toLocaleLowerCase('ru');for(const group of $('layer-list').querySelectorAll('details')){let found=0;for(const row of group.querySelectorAll('[data-layer-row]')){const match=row.textContent.toLocaleLowerCase('ru').includes(q);row.dataset.searchHidden=String(!match);if(match)found++;}group.hidden=!found;group.open=!!q&&!!found;}});
 $('collapse-groups').addEventListener('click',()=>{$('layer-list').querySelectorAll('details').forEach(d=>d.open=false);});
}
