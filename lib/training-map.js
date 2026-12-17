let selectedDate='',quickQuestion='';
function mapDays(w){
 return Array.from({length:7},(_,i)=>{
  const date=plus(w.from,i),plans=w.plans.filter(p=>p.date===date),club=w.clubs.find(c=>c.date===date);
  const items=plans.flatMap(p=>p.progress.parts.map((text,j)=>{
   const key=p.key&&!/verryttely/i.test(text);
   return {type:p.progress.checked[j]?'done':key?'key':'plan',text,full:p.name,
    label:p.progress.checked[j]?'Tehty':key?'Ydintreeni':resting(p)?'Palautuminen':'Simpanen'};
  }));
  if(club)items.push({type:club.done?'done':'club',text:club.sunday?'Voimatreeni':club.known?club.text:'Ryhmätreeni',full:club.text,label:club.done?'Tehty · Sykeklubi':club.skip?'Jää väliin':'Sykeklubi'});
  if(!items.length)items.push({type:'plan',text:'Ei harjoitusta',label:'Vapaa'});
  const p=plans[0],mins=sum(plans.map(plannedVolume),'minutes'),km=sum(plans.map(plannedVolume),'km');
  const label=mins?Math.round(mins)+' min':km?num(km)+' km':p?resting(p)?'Lepo':kind(p)==='strength'?'Voima':'Treeni':'Vapaa';
  return {date,items,plans,club,p,label,kind:p?kind(p):'calendar',main:plans.some(p=>p.key)};
 });
}
function trainingMap(w,days,selected){
 const total=programTotals(S);
 const wn=weekNumber(w.from);
 const rows=days.flatMap((d,i)=>d.items.map(it=>({...it,i,date:d.date})));
 const y=i=>18+64*i/6;
 const right=(idx)=>7+86*idx/Math.max(1,rows.length-1);
 const rail=(start,a,b,level,active)=>{
  const mid=(start+b)/2;
  return `<path class="${active?'lit':''}" d="M${start},${a} C${mid},${a} ${mid},${level} ${b},${level}"/>`;
 };
 const rays=days.map((d,i)=>rail(15,50,37,y(i),d.date===selected)).join('');
 const links=rows.map((r,j)=>rail(54,y(r.i),70,right(j),r.date===selected)).join('');
 return `<div class="map-area" aria-label="Viikon treenikartta">
 <div class="map-tools"><button class="phone-orbit" aria-label="Koko ohjelman toteuma" data-action="mobileProgress"><i class="nucleus"><em></em></i></button><div><b>${range(w.from)} ${w.from.slice(0,4)}</b><small>${S.program[wn-1]?'Viikko '+wn+' / '+S.program.length+' · '+E(S.program[wn-1].phase):'Viikon ohjelma'}</small></div>
 <div class="actions"><button class="view-swap quiet" data-action="splitView" aria-label="${splitView?'Näytä päiväohjeet':'Näytä ohjelman osuudet'}">${icon(splitView?'spark':'route',14)} ${splitView?'Päiväohjeet':'Osuudet'}</button>${offset?button('Nyt','offset:0','quiet'):''}${mini('Edellinen viikko','offset:'+(offset-1),'left')}${mini('Seuraava viikko','offset:'+(offset+1),'right')}</div></div>
 ${attendanceBar(w)}
 ${!splitView?guidedWeek(w,days,selected):`<div class="constellation" style="--row-count:${rows.length}">
 <div class="aura"></div><svg aria-hidden="true" class="map-paths" viewBox="0 0 100 100" preserveAspectRatio="none">${rays}${links}</svg>
 <button class="program-orbit" data-action="programProgress" title="Koko ohjelman toteuma">
 <span>Simpanen<b>160 km</b></span><i class="nucleus"><em></em></i>
 <span><b>${num(Math.round(total.percent*10)/10)} %</b>${total.done} / ${total.count} tehty</span></button>
 <div class="map-buttons">${days.map((d,i)=>`<button data-action="selectMap:${d.date}" aria-pressed="${selected===d.date}" aria-label="${fmt(d.date)} · ${E(d.label)}" class="map-day ${d.plans.length&&d.plans.every(p=>p.progress.done)?'finished':''} ${d.main?'major':''}" style="top:${y(i)}%">
  ${icon(d.kind,17)}<span><b>${day(d.date)} ${Number(d.date.slice(8))}.</b><small>${E(d.label)}</small></span>${d.main?icon('star',11):''}</button>`).join('')}</div>
 ${rows.map((r,j)=>`<button class="leaf ${r.type} ${r.date===selected?'bright':''}" style="top:${right(j)}%" data-action="selectMap:${r.date}" title="${E(r.full||r.text)}"><i></i><span><span class="leaf-text">${E(r.text)}</span><small>${E(r.label)}</small></span></button>`).join('')}
 </div>`}</div>`;
}
function mapVolume(w,days){
 const data=weekData(S,w.from),goal=weekVolume(S,data);
 const series=days.map(d=>[sum(d.plans.filter(p=>!resting(p)).map(plannedVolume),'minutes'),sum(data.actual.filter(a=>a.date===d.date),'minutes')]);
 const high=Math.max(1,...series.flat());
 const info=(iconName,label,n,unit,target,estimated=false)=>`<div><small>${icon(iconName,14)} ${label}</small><strong>${volumeFormat(n,unit)}</strong><small>${target===null?'Ei tavoitetta':'/ '+(estimated?'≈ ':'')+volumeFormat(target,unit)}</small></div>`;
 return `<button class="map-summary" data-action="weekly:${w.from}" title="Avaa viikkokoonti">
  <div class="map-score"><span>Valmiit ohjelmatreenit<b>${data.done} / ${data.planned.length}</b></span>
   <div class="map-bars" aria-hidden="true">${series.map(([plan,done],i)=>`<div><div><i style="height:${plan/high*100}%"></i><i style="height:${done/high*100}%"></i></div>${day(days[i].date)}</div>`).join('')}</div></div>
  <div class="map-figures">
  ${info('pulse','Treenit',data.done,'kpl',data.planned.length||null)}
  ${info('clock','Aika',sum(data.actual,'minutes'),'min',goal.minutes)}
  ${info('route','Matka',sum(data.actual,'km'),'km',goal.km,!!goal.estimated)}
  ${info('mountain','Nousu',sum(data.actual,'up'),'m',goal.up)}
  </div></button>`;
}
function mapDashboard(w){
 const days=mapDays(w);
 const effects=weekEffects(w),actual=weekData(S,w.from).actual;
 const next=coachNext(w);
 const d=days.find(d=>d.date===selectedDate);
 const initial=d?.date||days.find(d=>d.date===(offset===0?agentAdvice()?.days[0]?.date:null))?.date||next.date||days.find(d=>d.date===S.today)?.date||w.from;
 return `<section class="training-stage">${trainingMap(w,days,initial)}
  <aside class="map-inspector">${nextBanner(w,d)}
  ${effectStrip(effects)}
  ${effects.sessions.map((r,i)=>fxConfirm(actual[i],r)).join('')}
  ${clubComparison(dateGuide(w,initial))}
  <details class="fx-volume" id="fx-volume"><summary>Ajat, matkat ja ohjelmatreenit</summary>${mapVolume(w,days)}</details>
  ${offset===0?trainerStrip():''}
  <div class="mini-chat"><input id="quickQuestion" value="${E(quickQuestion)}" aria-label="Kysy valmentajalta" maxlength="1200" placeholder="Kysy valmentajalta…"><button data-action="quickAsk" aria-label="Lähetä kysymys">${icon('arrow',18)}</button></div>
  </aside></section>`;
}
function selectMap(date){
 const w=focusWeek(S,mondayOf(date),mode);
 selectedDate=selectedDate===date?'':date;
 const stage=document.querySelector('.training-stage');
 stage.outerHTML=mapDashboard(w);
 const focus=document.querySelector('.map-area [data-action="selectMap:'+date+'"]');
 focus?.focus({preventScroll:true});
 if(matchMedia('(max-width:800px)').matches&&!splitView&&selectedDate)document.querySelector('.map-inspector .next-banner')?.scrollIntoView({block:'start'});
}
function detailForDay(d,w){
 const g=dateGuide(w,d.date);
 const tip=adviceDay(d.date),p=d.p;
 const club=d.club&&!d.club.skip?clubName(d.club)+' · '+d.club.text:'';
 const extra=d.plans.slice(1).map(p=>p.name);
 const text=tip?[g.record?'Kirjattu · '+g.record+'.':'',tip.reason,tip.change!==tip.reason?tip.change:''].filter(Boolean).join(' '):g.note||[...extra,club,p?.notes].filter(Boolean).join(' · ');
 return {title:g.title,label:fmt(d.date)+' · '+g.tag,text:text?text:'Tarkastele päivän osuuksia viikko-ohjelmassa.',button:'Avaa päivä',action:'focusDay:'+d.date};
}
