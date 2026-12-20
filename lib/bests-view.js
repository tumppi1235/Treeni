// Manual lifts and automatic diary records have intentionally different sources.
function liftGroups(rows){
 const groups=new Map();
 for(const lift of rows){
  const key=lift.name.toLocaleLowerCase('fi-FI');
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(lift);
 }
 return [...groups.values()].map(group=>group.sort((a,b)=>b.kg-a.kg||b.date.localeCompare(a.date)));
}
function loggedWeekTimes(activities,today){
 const current={from:mondayOf(today),minutes:0,count:0};
 const weeks=new Map([[current.from,current]]);
 let best=null;
 for(const {date,minutes} of activities){
  if(!date||date>today||!Number.isFinite(minutes)||minutes<=0||!Number.isFinite(Date.parse(date+'T12:00Z')))continue;
  const from=mondayOf(date);
  const week=weeks.get(from)||{from,minutes:0,count:0};
  week.minutes+=minutes;
  week.count++;
  weeks.set(from,week);
  if(!best||week.minutes>best.minutes||(week.minutes===best.minutes&&from>best.from))best=week;
 }
 return {best,current};
}
function weeklyBests(){
 const {best,current}=loggedWeekTimes(S.activities,S.today);
 function row(title,{from,minutes,count}){
  const to=plus(from,6);
  const dates=(from.slice(0,4)===to.slice(0,4)?short(from):full(from))+'–'+full(to);
  const total=count===1?'1 treeni':count+' treeniä';
  return `<button type="button" class="pb-run" data-action="weekly:${E(from)}">
   <span>${title}<small>${E(dates)} · ${total}</small></span><b>${E(duration(minutes))}</b>${icon('right',17)}</button>`;
 }
 return `<section class="panel inset pb-runs"><h2>Viikon kokonaistreeniaika</h2>
  <p>Kaikki päiväkirjaan kirjatut lajit maanantaista sunnuntaihin. Avaa viikko nähdäksesi treenit.</p>
  ${best&&best!==current?row('Ennätysviikko',best):''}
  ${row(best===current?'Kuluva viikko · ennätys':'Kuluva viikko',current)}</section>`;
}
function bestRuns(){
 const runs=S.activities.filter(a=>a.date<=S.today&&/^(?:(?:trail|treadmill|track|street|indoor|ultra|virtual)_?running|running|run|juoksu|polkujuoksu|maastojuoksu|mattojuoksu)$/i.test(a.sport));
 const rows=[['km','Pisin matka',n=>num(n)+' km'],['up','Eniten nousua',n=>num(n)+' m'],['minutes','Pisin aika',duration]].map(([key,title,format])=>{
  const best=runs.reduce((top,a)=>Number.isFinite(a[key])&&a[key]>(top?.[key]||0)?a:top,null);
  if(!best)return '';
  return `<button type="button" class="pb-run" data-action="act:${E(best.id)}">
   <span>${title}<small>${E(sport(best))} · ${E(full(best.date))}</small></span><b>${E(format(best[key]))}</b>${icon('right',17)}</button>`;
 }).join('');
 return rows?`<section class="panel inset pb-runs"><h2>Juoksu</h2><p>Yhden harjoituksen parhaat tulokset päiväkirjan juoksuista. Avaa rivi nähdäksesi harjoituksen.</p>${rows}</section>`:'';
}
function personalBestView(){
 const groups=liftGroups(S.personalBests||[]);
 const cards=groups.map(([best,...older])=>{
  const previous=older.find(l=>l.kg<best.kg);
  return `<article class="pb-lift">
   <div class="pb-head"><h3>${E(best.name)}</h3>${mini('Muokkaa · '+best.name,'pbEdit:'+best.id,'edit')}</div>
   <div class="pb-mass">${num(best.kg)} <small>kg</small></div>
   <div class="pb-meta">${best.date?E(full(best.date)):'Oma merkintä'}${previous?' · +'+num(best.kg-previous.kg)+' kg edelliseen ennätykseen':''}</div>
   ${older.length?`<details><summary>Muut tulokset (${older.length})</summary>${older.map(item=>`<button class="pb-old" data-action="pbEdit:${E(item.id)}"><b>${num(item.kg)} kg</b> ${item.date?E(full(item.date)):'Ei päiväystä'} ${icon('edit',15)}</button>`).join('')}</details>`:''}
   ${button('Lisää tulos','pbNext:'+best.id,'quiet','plus')}
  </article>`;
 }).join('');
 return `<div class="pb-view"><section class="panel inset pb-strength">
  <div class="pb-head"><div class="pb-heading"><svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5h16v9a8 8 0 0 1-16 0zM12 9H6v2a9 9 0 0 0 7 9m15-11h6v2a9 9 0 0 1-7 9m-7 2v8m-7 4h14m-11-4h8"/><path d="m18 13 2-2v5" stroke-width="1.7"/></svg>
  <div><h2>Omat ennätykset</h2><span>Voima · suurin ilmoitettu paino</span></div></div>
  ${button('Lisää liike','pbAdd','','plus')}</div>
  ${cards?' <div class="pb-grid">'+cards+'</div>':empty('Kirjaa ensimmäinen nostotulos. Voit lisätä päivämäärän myöhemmin.')}
 </section>${weeklyBests()}${bestRuns()}</div>`;
}
let editingLift=null;
async function bestCommand(op,id){
 const rows=S.personalBests||[];
 if(['pbEdit','pbAdd','pbNext'].includes(op)){
  const item=rows.find(x=>x.id===id);
  if(op!=='pbAdd'&&!item)throw Error('Päivitä ennätykset.');
  editingLift=op==='pbEdit'?item:null;
  modal(`<div class="eyebrow">Omat ennätykset · Voima</div>
  <h2>${editingLift?'Muokkaa tulosta':item?'Lisää tulos':'Lisää liike'}</h2>
  <label>Liike<input id="pbName" maxlength="60" autocomplete="off" value="${E(item?.name||'')}" placeholder="Liikkeen nimi"></label>
  <label>Paino (kg)<input id="pbKg" type="text" inputmode="decimal" autocomplete="off" value="${editingLift?num(item.kg):''}" placeholder="0,0"></label>
  <label>Nostopäivä (valinnainen)<input id="pbDate" type="date" max="${E(S.today)}" value="${E(editingLift?.date||'')}"></label>
  <p class="muted">Liikkeen suurin paino näkyy ennätyksenä. Muut tulokset säilyvät liikkeen alla.</p>
  <div class="actions">${button('Tallenna tulos','pbSave')}${editingLift?button('Poista tulos','pbRemove','quiet'):''}</div>`);
  $(item?'pbKg':'pbName').focus();
  return;
 }
 if(op!=='pbSave'&&op!=='pbRemove')return;
 if(op==='pbRemove'&&(!editingLift||!confirm('Poistetaanko '+editingLift.name+' · '+num(editingLift.kg)+' kg?')))return;
 const event=editingLift?{id:editingLift.id,previous:editingLift}:{};
 const rev=revision;
 const result=await api('personalBest',{...event,name:val('pbName'),kg:val('pbKg'),date:val('pbDate'),remove:op==='pbRemove'});
 S.personalBests=result.personalBests;
 if(revision===rev)$('modal').close();
 render();
 notify(op==='pbRemove'?'Tulos poistettu.':'Tulos tallennettu.');
}
