let splitView=false,pendingAttendance=0;
function actualForDate(date){
 return S.activities.filter(a=>a.date===date&&a.date<=S.today);
}
function shortActual(list){
 return list.map(a=>sport(a)+' '+duration(a.minutes)).join(' + ');
}
function dateGuide(w,date){
 const plans=w.plans.filter(p=>p.date===date);
 const club=w.clubs.find(c=>c.date===date);
 const actual=actualForDate(date),r=adviceDay(date);
 const done=plans.length>0&&plans.every(p=>p.progress.done);
 const covered=plans.some(p=>p.progress.count>0);
 const waiting=S.agent?.enabled&&S.agent.busy&&date>=S.today&&date<=plus(S.today,6);
 const finished=done||club?.done||actual.length>0;
 const record=shortActual(actual)||(club?.done?clubName(club)+' tehty':done?'Kaikki osuudet tehty':covered?'Osittain tehty':'');
 const base=plans.map(p=>p.name).join(' · ');
 const reserved=(p,i)=>agentAdvice()?.days.some(x=>x.date!==date&&['Sykeklubi','Voima'].includes(x.source)&&x.comparison?.covers.some(t=>t.plan===p.id&&t.part===i));
 const remaining=plans.flatMap(p=>p.progress.parts.filter((_,i)=>!p.progress.checked[i]&&!p.progress.replacements[i]&&!reserved(p,i)));
 const alt=plans.flatMap(p=>p.progress.parts.filter((_,i)=>!p.progress.checked[i]&&!reserved(p,i)&&(!p.progress.replacements[i]||p.progress.replacements[i].date===date)));
 const cLabel=club?.sunday?'Voima':club?.known?club.text:'Sisältö avoin';
 const detail={date,plans,club,actual,r,record,base,done,covered,alt,remaining,cLabel};
 const past=date<S.today;
 const ai=!!r&&!past;
 const local=!workoutSyncIncomplete()&&!ai&&!past&&!finished&&!waiting&&weekEffects(w).recommendations.find(t=>t.date===date);
 const userClub=club?.chosen&&!club.done&&!past;
 let tag='Ohjelma',title='',note='',isDone=false;
 if(past){
  title=record||'Ei kirjattua suoritusta';tag='Toteuma';
  note=covered&&!done?'Osa ohjelmasta on vielä avoinna.':'';
  isDone=done||!!club?.done;
 }else if(ai){
  tag='AI suosittelee';title=r.title;note=r.change;
 }else if(finished&&date===S.today){
  title=record;tag='Toteuma';isDone=done;
  note=waiting?'AI arvioi loppupäivän ja loppuviikon uudelleen.':done?'Päivän ohjelma on tehty.':'Tarkista, mitä osia kirjattu harjoitus kattoi.';
  const next=weekEffects(w).recommendations.find(t=>t.date===plus(date,1));
  if(!waiting&&next)note='Huomenna · '+next.title.toLowerCase()+'.';
 }else if(local){
  tag='Suositus';title=local.title;note=local.reason;
 }else if(userClub){
  title=club.sunday?'Sykeklubin voimatreeni':'Sykeklubi';
  tag='Oma valinta';note=club.target?'Korvaa '+targetName(club.target)+'.':club.text;
  if(plans.some(p=>raceOrLong(p)))note='Samalle päivälle osuu myös '+base+'. Tarkista ajoitus.';
 }else if(done){
  title=base;tag='Tehty';isDone=true;
 }else{
  title=remaining.join(' + ')||(plans.length?'Korvaus varattu':'Ei suunniteltua treeniä');
  tag=covered?'Jäljellä':plans.some(p=>p.key)?'Ydintreeni':'Simpanen';
  if(waiting)note='AI päivittää ehdotusta…';
 }
 return {...detail,ai,local,waiting,tag,title,note,isDone};
}
function linkedTargets(d){
 const {r,club}=d;
 if(!club)return [];
 const used=[];
 const take=t=>{if(t&&!used.some(x=>x.p.id===t.p.id&&x.index===t.index))used.push(t)};
 if(club.done){
  take(club.target);
  for(const a of d.actual.filter(a=>a.club||a.match?.clubDone)){
   const p=planById(matchedPlan(S,a));
   if(!p)continue;
   const parts=planParts(p);
   const indices=a.match?.applied?a.match.parts:parts.length===1?[0]:[];
   indices.forEach(index=>take({p,index,text:parts[index]}));
  }
  return used;
 }
 if(!club.known||club.holiday)return [];
 take(club.target);
 for(const ref of r?.comparison?.covers||[]){
  take(club.options.find(t=>t.p.id===ref.plan&&t.index===ref.part));
 }
 if(!used.length&&r?.action==='korvaa')take(club.options.find(t=>t.p.id===r.plan&&t.index===r.part));
 if(!r&&!d.waiting)take(club.suggestion);
 return used;
}
function clubComparison(d){
 const c=d.club;
 if(!c||d.date<S.today&&!c.done)return '';
 const decision=d.r||d.local;
 if(!c.done&&decision?.priority==='strength'){
  return `<div class="club-compare"><div><b>${c.skip?'Ilman Sykeklubia':'Jos jätät klubin väliin'}</b><span>${E(decision.alternative)}</span></div></div>`;
 }
 const targets=linkedTargets(d);
 const names=targets.map(t=>dayName(t.p.date)+' '+partName(t));
 const open=[];
 for(const p of new Set(targets.map(t=>t.p))){
  const x=p.progress||completion(S,p);
  x.parts.forEach((text,i)=>{
   if(!x.checked[i]&&!x.replacements[i]&&!targets.some(t=>t.p.id===p.id&&t.index===i))open.push(text);
  });
 }
 let value=names.length?names.join(' • '):c.done?'Ei vahvistettua osumaa.':!c.known?'Sisältö puuttuu. Vastaavuutta ei voi arvioida.':c.holiday?'Vuoroa ei ole vahvistettu.':d.waiting?'Vastaavuus päivittyy…':'Suoraa korvausta ei ole tiedossa.';
 const why=d.r?.comparison?.explanation;
 const left=open.length?'Jäljelle jää '+open.join(' + ')+'.':'';
 const alt=d.alt.join(' + ')||(d.plans.length?'Päivän osuudet on jo tehty tai siirretty.':'Ei Simpasen harjoitusta tälle päivälle.');
 const today=d.date===S.today;
 const wording=c.done?'Sykeklubi korvasi':c.sunday?'Sunnuntain voima voisi korvata':today?'Tämän päivän Sykeklubi voisi korvata':'Sykeklubi voisi korvata';
 return `<div class="club-compare">
 <div><b>${names.length?wording:c.done?'Sykeklubi · tehty':c.sunday?'Sunnuntain voima':'Sykeklubi'}</b>
 <span>${E(value)}</span>${why?'<small>'+E(why)+'</small>':''}${left?'<small>'+E(left)+'</small>':''}</div>
 ${!c.done?`<div><b>${c.skip?'Ilman Sykeklubia':today?'Jos jätät klubin väliin tänään':'Jos jätät klubin väliin'}</b><span>${E(alt)}</span></div>`:''}
 </div>`;
}
function attendanceBar(w){
 if(!w.clubs.length)return '';
 return `<section class="attendance" aria-label="Sykeklubin osallistumiset">
 <span>${icon('calendar',16)} Sykeklubi</span>
 ${w.clubs.map(c=>{
  const label=day(c.date)+(c.sunday?' · Voima':'');
  if(c.recorded)return `<button class="attend-slot done" data-action="club:${c.date}"><b>${label}</b>${icon('check',14)} Kirjattu</button>`;
  const status=c.done?'done':c.skip?'skip':c.chosen?'planned':'open';
  const options=[['open',c.date<S.today?'Ei tietoa':'Avoin'],...(c.date>=S.today||status==='planned'?[['planned',c.date<S.today?'Varattu':'Osallistun']]:[]),
   ...(c.date<=S.today?[['done','Tehty']]:[]),['skip','Väliin']];
  return `<label class="attend-slot ${status}"><b>${label}</b><select aria-label="Sykeklubi ${fmt(c.date)}${c.sunday?' voima':''}" data-attend="${c.date}">${options.map(([k,v])=>opt(k,v,status)).join('')}</select></label>`;
 }).join('')}</section>`;
}
async function setAttendance(input){
 const date=input.dataset.attend,status=input.value;
 const existing=S.clubChoices?.[date];
 const rep=['planned','done'].includes(status)?existing?.replacement:null;
 const replacement=rep&&planById(rep.id)&&partSignature(planById(rep.id))===rep.signature&&mondayOf(planById(rep.id).date)===mondayOf(date)?rep:null;
 pendingAttendance++;input.disabled=true;
 try{
  requireChecks();
  await saveTracking('clubChoice',{date,status,replacement});
  if(mondayOf(date)===plus(mondayOf(S.today),7*offset))selectedDate=date;
  if(S.agent?.busy)notify('Osallistuminen tallennettu. AI päivittää viikkoa…');
  else notify('Osallistuminen tallennettu.');
 }catch(e){notify(e.message)}
 finally{
  pendingAttendance--;
  if(!pendingAttendance&&tab===0){
   render();
   document.querySelector('[data-attend="'+date+'"]')?.focus({preventScroll:true});
  }
 }
}
function guideCard(w,date){
 const d=dateGuide(w,date);
 if(!d.r&&!d.local&&!d.club&&!d.record&&!d.waiting)return '';
 return `<section class="guide-card ${d.ai||d.local?'ai':''}">
 ${d.record&&d.ai?'<div class="record-line">'+icon('pulse',15)+' Kirjattu · '+E(d.record)+'</div>':''}
 ${d.ai||d.local||d.record||d.waiting?`<div class="guide-label">${icon(d.ai?'spark':'calendar',14)} ${E(d.tag)}</div>
 <strong>${E(d.title)}</strong>${(d.r||d.local)?.originalMinutes&&d.base?'<p>Simpanen · '+E(d.base)+'</p>':''}${d.note?'<p>'+E(d.note)+'</p>':''}`:''}
 ${d.r&&d.r.reason!==d.note?`<details class="guide-reason"><summary>Miksi tämä treeni?</summary><p>${E(d.r.reason)}</p></details>`:''}
 ${clubComparison(d)}</section>`;
}
function guidedWeek(w,days,selected){
 const total=programTotals(S);
 return `<div class="guided-week">
 <svg class="guide-rails" aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
 ${days.map((d,i)=>`<path d="M12,50 C22,50 21,${(i+.5)*100/7} 30,${(i+.5)*100/7}" class="${d.date===selected?'lit':''}"/>`).join('')}</svg>
 <button class="program-orbit" data-action="programProgress" title="Koko ohjelman toteuma">
 <span>Simpanen<b>160 km</b></span><i class="nucleus"><em></em></i>
 <span><b>${num(Math.round(total.percent*10)/10)} %</b>${total.done} / ${total.count} tehty</span></button>
 <div class="guided-days">${days.map(d=>{
  const g=dateGuide(w,d.date);
  const c=g.club;
  const source=g.base?'Simpanen · '+g.base:'';
  return `<button class="guided-day ${g.ai||g.local?'suggested':''} ${g.isDone?'day-complete':''} ${d.date===S.today?'is-today':''}" data-action="selectMap:${d.date}" aria-pressed="${d.date===selected}">
   <span class="guided-date">${day(d.date)}<b>${Number(d.date.slice(8))}</b></span>
   <span class="guided-copy">
   <span class="guided-title">${g.ai?icon('spark',16):''}<strong>${E(g.title)}</strong></span>
   ${g.record&&g.ai?'<small class="record-line">Kirjattu · '+E(g.record)+'</small>':''}
   ${source&&(g.local||g.ai||g.record||g.tag==='Oma valinta'||g.covered)?'<small class="source-row">'+E(source)+'</small>':''}
   ${c?'<small class="source-row club-source">Sykeklubi · '+E(g.cLabel)+(c.done?' · tehty':c.skip?' · väliin':c.chosen?' · osallistun':'')+'</small>':''}
   </span>
   <span class="guided-state">${g.ai?'AI · '+E(g.r.action):g.waiting?'Päivittyy':E(g.tag)}</span>
   ${icon('right',15)}
  </button>`;
 }).join('')}</div>
 </div>`;
}
