const agentAdvice=()=>S.agent?.advice;
const trainerLabel=m=>({auto:'AI yhdisti',confirmed:'Vahvistettu',review:'Tarkista osuus',rejected:'Ohitettu',none:'Ei osumaa'}[m?.status]||'');
const adviceDay=d=>agentAdvice()?.days.find(row=>row.date===d);
const trainerTime=at=>new Date(at).toLocaleString('fi-FI',{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Helsinki'});
const matchList=()=>S.activities.filter(a=>a.match&&a.date>=plus(mondayOf(S.today),-14));
function trainerStrip(){
 const agent=S.agent;
 if(!agent)return '';
 const rows=matchList(),count=rows.filter(a=>a.match.applied).length,review=rows.filter(a=>a.match.status==='review').length;
 const active=agent.enabled,advice=agent.advice;
 const title=agent.busy?'Valmentaja arvioi treenejä…':agent.error?'AI-arvio jäi kesken':active?'AI-valmentaja käytössä':'AI-valmentaja';
 const message=agent.busy?'Yhdistän suoritukset ja sovellan Simpasen ohjelmaa.':agent.error||
  (active?(workoutSyncIncomplete()?'Suositus odottaa harjoitustietojen päivitystä.':advice?'Päivitetty '+trainerTime(advice.at)+' · '+count+' yhdistetty · '+review+' tarkistettavaa':'Suositus odottaa päivitystä.'):
  'Yhdistä toteumat automaattisesti ja sovita Sykeklubi Simpasen ohjelmaan.');
 return `<section class="trainer-strip ${agent.error?'issue':''}" aria-live="polite">
  <span class="ai-orb">${icon(agent.busy?'refresh':'spark',21)}</span><div><b>${title}</b><small>${E(message)}</small></div>
  <div class="actions">
  ${agent.error&&!agent.busy?(S.local&&(!S.services.OPENAI_API_KEY||/\b401\b/.test(agent.error))?button('Tarkista avain','tab5','quiet'):button('Yritä uudelleen','trainerRun','quiet')):''}
  ${rows.length?button(review?'Tarkista ('+review+')':'Yhdistykset','trainerLinks',review?'':'quiet'):''}
  ${active||agent.busy?mini('Valmennuksen asetukset','trainerSetup','gear'):button('Ota käyttöön','trainerSetup','','spark')}
  </div></section>`;
}
function trainerSetup(){
 const on=S.agent.enabled;
 modal(`<div class="eyebrow">${icon('spark')} AI-valmentaja</div><h2>${on?'Automaattinen valmennus':'Sovella ohjelmaa automaattisesti'}</h2>
  <p>AI vertaa kahden edellisen viikon ja kuluvan viikon suorituksia Simpasen osuuksiin. Selkeät osumat yliviivataan automaattisesti. Epävarmat jäävät sinulle tarkistettaviksi.</p>
  <p>Seuraavien päivien ehdotus huomioi myös muut lajisi, levon, viikon ydintreenit ja Sykeklubin vuorot. Oma merkintäsi on aina etusijalla.</p>
  <div class="soft"><b>Oma OpenAI API -avain</b><p>Automaattinen arvio käynnistyy tietojen tai päivän vaihtuessa. Yksi arvio tekee yleensä 1–2 maksullista API-kutsua. Sama tilanne ei käynnistä uutta arviota.</p>
  <small>OpenAI saa harjoitusohjelman lähiviikkoja, enintään 21 päivän suoritustiedot, omat treenikuvaukset ja 28 päivän kuormituskoosteen. Sijaintireittejä tai tunnuksia ei lähetetä. Alkuperäinen ohjelma ja kellon kalenteri säilyvät ennallaan.</small></div>
  <div class="actions">${S.services.OPENAI_API_KEY?(on?button('Päivitä AI-arvio','trainerRun','','refresh'):button('Käynnistä AI-valmentaja','trainerOn','','spark')):button('Lisää OpenAI-avain','tab5')}
  ${on?button('Pysäytä automatiikka','trainerOff','quiet'):''}</div>
  ${on?'<small>Aiemmat yhdistykset säilyvät, jos pysäytät automatiikan.</small>':''}`);
}
function matchDetail(a,list=false){
 const m=a.match;if(!m)return '';
 const p=planById(m.plan),review=m.status==='review';
 const source=fmt(a.date)+' · '+sport(a)+' · '+duration(a.minutes);
 return `<article class="match-card ${review?'uncertain':''}"><div class="between"><b>${E(source)}</b><span class="tag">${trainerLabel(m)}</span></div>
 ${p?'<p class="match-target">'+icon('arrow',15)+' '+E(fmt(p.date)+' · '+m.parts.map(i=>planParts(p)[i]).join(' + '))+'</p>':''}
 <p>${E(m.reason)}</p>
 ${m.clubHint&&!a.club?'<small>Mahdollinen Sykeklubi. Jos osallistuit, voit merkitä sen suorituksen tiedoissa.</small>':''}
 <div class="actions">
 ${review?button('Vahvista','matchConfirm:'+a.id,'','check'):''}
 ${m.applied||review?button(review?'Hylkää':'Peru yhdistys','matchReject:'+a.id,'quiet'):S.agent.enabled?button('Arvioi uudelleen','matchReset:'+a.id,'quiet'):''}
 ${list?button('Suoritus','act:'+a.id,'text-btn'):''}
 </div></article>`;
}
function trainerLinks(){
 const list=matchList().sort((a,b)=>Number(b.match.status==='review')-Number(a.match.status==='review'));
 modal(`<div class="eyebrow">${icon('spark')} AI-valmentaja</div><h2>Suoritukset ja osuudet</h2>
 <small>Kuluva ja kaksi edellistä viikkoa. Tarkistettavia osuuksia ei ole laskettu tehdyiksi. Aiemmat arviot löytyvät suoritusten tiedoista.</small>
 ${list.map(a=>matchDetail(a,true)).join('')||empty('Ei vielä arvioita.')}`);
}
function recommendationRow(r,expand=false){
 const p=planById(r.plan),target=p?(r.part>=0?planParts(p)[r.part]:p.name):'';
 return `<article class="recommend-row"><div class="eyebrow">${fmt(r.date)} · ${E(r.source)} · ${E(r.action)}</div>
 <b>${E(r.title)}</b>${expand&&r.reason!==r.change?'<p>'+E(r.reason)+'</p>':''}<p>${E(r.change)}</p>
 ${expand?clubComparison(dateGuide(focusWeek(S,mondayOf(r.date),mode),r.date)):''}
 ${expand&&p?'<small>Simpanen · '+E(fmt(p.date)+' · '+target)+'</small>':''}
 ${expand?'<div class="actions">'+(r.action==='korvaa'?button('Tarkista korvaus','club:'+r.date,'quiet'):button('Näytä päivä','agentDay:'+r.date,'text-btn','calendar'))+'</div>':''}</article>`;
}
function coachPlan(){
 const v=agentAdvice();
 if(!v)return trainerSetup();
 modal(`<div class="eyebrow">${icon('spark')} AI-valmentaja · ${trainerTime(v.at)}</div><h2>Näin sovellat Simpasen ohjelmaa</h2>
 <p>${E(v.summary)}</p>${v.days.map(d=>recommendationRow(d,true)).join('')}
 <small>Ehdotukset eivät muuta alkuperäistä ohjelmaa tai kellon kalenteria.</small>`);
}
function upcoming(w){
 const v=agentAdvice();
 if(offset!==0||!v)return clubAdvice(w);
 return `<section class="panel club-advice has-idea adapted"><div class="between"><h2>${icon('spark',18)} Sovellettu ohjelma</h2></div>
 <p>${E(v.summary)}</p>${v.days.slice(1,3).map(d=>recommendationRow(d)).join('')}
 ${button('Katso suunnitelma','coachPlan','quiet','calendar')}
 <small class="club-tally">Sykeklubi · ${w.attended} tehty · ${w.booked} valittu · Voima erikseen</small></section>`;
}
function coachNext(w){
 if(offset===0&&workoutSyncIncomplete()){
  const actual=shortActual(actualForDate(S.today));
  return {date:S.today,label:'Tänään · Tallennetut tiedot',title:actual||'Tarkista päivän suoritukset',
   text:S.usingIntervals?'Osa suorituksista jäi vahvistamatta. Tarkista päivän kirjaukset.':'Garmin-haku epäonnistui. Uusimmat treenit voivat puuttua.',button:'Avaa päivä',action:'focusDay:'+S.today};
 }
 const r=offset===0&&agentAdvice()?.days?.[0];
 if(!r){
  if(offset===0&&actualForDate(S.today).length&&w.from<=S.today&&w.to>=S.today){
   const g=dateGuide(w,S.today);
   return {date:S.today,label:'Tänään · Toteuma',title:g.record,text:g.note,button:'Avaa päivä',action:'focusDay:'+S.today};
  }
  const suggestion=offset===0&&weekEffects(w).recommendations.find(t=>t.date===S.today);
  if(suggestion)return {date:S.today,label:'Suositus · Tänään',title:suggestion.title,text:suggestion.reason,button:'Avaa päivä',action:'focusDay:'+S.today};
  const local=nextAction(w);
  if(offset===0&&S.agent)local.label='Ohjelma · '+local.label.replace(/^Seuraavaksi · /,'');
  return local;
 }
 const actual=shortActual(actualForDate(r.date));
 return {date:r.date,label:(r.priority?'Suositus · ':'AI suosittelee · ')+whenFi(r.date)+' '+short(r.date),title:r.title,text:[actual?'Kirjattu · '+actual+'.':'',r.reason,r.change!==r.reason?r.change:''].filter(Boolean).join(' '),button:'Katso suunnitelma',action:'coachPlan'};
}
let trainerTimer;
function watchTrainer(){
 globalThis.clearTimeout?.(trainerTimer);
 if(!S.agent?.busy)return;
 trainerTimer=setTimeout(async()=>{
  if(document.hidden||$('modal').open||document.activeElement?.id==='quickQuestion'||pendingAttendance||pendingTicks||refreshing||asking||![0,4].includes(tab)){watchTrainer();return}
  try{await load()}catch{watchTrainer()}
 },2200);
}
async function trainerCommand(op,id){
 if(op==='trainerSetup')return trainerSetup();
 if(op==='trainerLinks')return trainerLinks();
 if(op==='coachPlan')return coachPlan();
 if(op==='agentDay'){
  $('modal').close();offset=diff(mondayOf(id),mondayOf(S.today))/7;go(0);return focusDay(id);
 }
 if(op.startsWith('match')){
  const a=activityById(id),rev=revision;
  const inList=!!document.querySelector('#editor [data-action^="act:"]');
  await api('decide',{id,at:a.match.at,choice:{matchConfirm:'confirm',matchReject:'reject',matchReset:'reset'}[op]});
  await load();
  if(revision===rev&&$('modal').open){if(inList)trainerLinks();else detail(activityById(id))}
  return;
 }
 if(op==='trainerRun'){
  $('modal').close();
  S.agent.busy=true;render();
  try{await api('reassess',{})}finally{await load()}
  return;
 }
 await api('trainer',{enabled:op==='trainerOn',mode});
 $('modal').close();await load();
 if(op==='trainerOn'){offset=0;go(0)}
}
const volumeFormat=(n,unit)=>n===null?'–':num(Math.round(n*10)/10)+' '+unit;
function weekMetrics(from){
 const w=weekData(S,from),goal=weekVolume(S,w);
 const row=(label,unit,target,key,estimate=false)=>{
  const n=sum(w.actual,key),pct=target?Math.min(100,n/target*100):0;
  return `<div><b>${label}</b><strong>${estimate?'≈ ':''}${volumeFormat(target,unit)}</strong>
   <div class="vol-bar" aria-hidden="true"><i style="width:${pct}%"></i></div><small>${volumeFormat(n,unit)}</small></div>`;
 };
 return `<section class="week-metrics"><div class="vol-labels"><b>Viikko</b><strong>Simpanen</strong><small>Tehty</small></div>
 ${row('Aika','min',goal.minutes,'minutes')}${row('Matka','km',goal.km,'km',!!goal.estimated)}${row('Nousu','m',goal.up,'up')}</section>
 <details class="volume-notes"><summary>Miten määrät lasketaan?</summary><p>Ajat perustuvat ohjelman vaiheisiin ja ilmoitettuihin kestoihin. Aikaväleistä käytetään alarajaa. ${goal.missing?'Kesto puuttuu kokonaan tai osittain '+goal.missing+' treenistä. ':''}
 ${goal.estimated?'Matkasta '+volumeFormat(goal.estimated,'km')+' on arvioitu aikaohjatuista lenkeistä omalla 90 päivän mediaanivauhdillasi '+pace(goal.pace,1)+' (vähintään 3 km juoksut).':'Matka sisältää ohjelmassa annetut kilometrit. Aikapohjaiseen arvioon tarvitaan kolme vähintään 3 km:n juoksua viimeisen 90 päivän ajalta.'}
 Nousu lasketaan ilmoitetuista nousumetreistä. Viiva tarkoittaa puuttuvaa tavoitetta. Toteuma sisältää kaikki viikon kirjatut lajit.</p></details>`;
}
function totalProgress(){
 const t=programTotals(S),pct=num(Math.round(t.percent*10)/10)+' %';
 const before=t.due?num(Math.round(t.dueDone/t.due*100))+' %':'–';
 return `<section class="panel overall"><div class="between"><div><div class="eyebrow">Simpanen · ${S.program.length} viikkoa</div>
 <h2>Koko ohjelman toteuma</h2><small>${full(t.start)} – ${full(t.end)}</small></div>
 <div class="completion-dial" style="--pct:${t.percent}%"><b>${pct}</b></div></div>
 <div class="total-numbers"><div><small>Suunniteltu</small><strong>${t.count}</strong></div><div><small>Tehty</small><strong>${t.done}</strong></div><div><small>Osittain tehty</small><strong>${t.partial}</strong></div></div>
 <div class="vol-bar"><i style="width:${t.percent}%"></i></div>
 <p>Tähän päivään mennessä <b>${t.dueDone} / ${t.due} treeniä · ${before}</b></p>
 <small>Yksi ohjelmatreeni valmistuu, kun sen kaikki osuudet on kuitattu. Lepopäivät jäävät laskennan ulkopuolelle.</small>
 <h3>Kaikki kirjatut suoritukset ohjelman aikana</h3>
 ${metrics([['pulse','Suoritukset',t.actual],['route','Matka',volumeFormat(t.km,'km')],['clock','Aika',duration(t.minutes)],['mountain','Nousu',volumeFormat(t.up,'m')]])}
 <small>Jokainen suoritus lasketaan kerran, myös ohjelman ulkopuoliset lajit. Merkinnät eivät lisää aikaa, matkaa tai nousua.</small>
 </section>
 ${yearComparison()}
 <section class="panel program-path"><div class="panel-head"><h2>Viikkojen eteneminen</h2></div>
 <div class="path-grid">${S.program.map((_,i)=>{
  const from=plus(S.start,i*7),w=weekData(S,from),progress=w.planned.length?w.done/w.planned.length*100:0;
  return `<button data-action="weekly:${from}" class="${from===mondayOf(S.today)?'this-week':''}"><b>Vko ${i+1}</b><small>${short(from)}</small>
   <div class="vol-bar"><i style="width:${progress}%"></i></div><span>${w.done} / ${w.planned.length}</span></button>`;
 }).join('')}</div></section>`;
}
function yearComparison(){
 const c=S.comparison;
 if(!c?.current||!c.yearAgo?.covered)return '';
 const {current:a,yearAgo:b}=c;
 const period=x=>short(x.from)+'–'+full(x.to);
 const rows=[['Juoksu','runKm',v=>volumeFormat(v,'km')],['Harjoitusaika','minutes',duration],['Harjoituksia','count',v=>num(v)+' kpl'],
  ['Nousu','up',v=>volumeFormat(v,'m')]];
 return `<section class="panel annual-comparison">
 <div class="eyebrow">Kaikki lajit · 28 täyttä päivää</div><h2>Nyt ja vuosi sitten</h2>
 <div class="year-key"><span>${period(a)} · ${E(a.source)}</span><span>${period(b)} · ${E(b.source)}</span></div>
 <div class="year-grid">${rows.map(([name,key,format])=>{
  const values=[a,b].map(x=>key==='up'&&x.missingUp?null:x[key]);
  const peak=Math.max(1,...values);
  return `<div><b>${name}</b>${values.map(v=>`<div class="year-bar"><i aria-hidden="true"><em style="width:${100*v/peak}%"></em></i><span>${v===null?'–':format(v)}</span></div>`).join('')}</div>`;
 }).join('')}</div>
 <small>Juoksu sisältää vain juoksukilometrit. Muut luvut kattavat kaikki lajit. ${!a.covered?'Nykyisen jakson tiedot voivat olla puutteellisia. ':''}${a.missingUp||b.missingUp?'Osasta nousutietoja ei ole merkintää. ':''}${b.source==='Strava'?'Stravan kokonaisaika voi sisältää taukoja.':''}</small>
 </section>`;
}
