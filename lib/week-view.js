const weekdaysFi=['maanantain','tiistain','keskiviikon','torstain','perjantain','lauantain','sunnuntain'];
const dayOfWeek=d=>diff(d,mondayOf(d));
const whenFi=d=>d===S.today?'tänään':d===plus(S.today,1)?'huomenna':names[dayOfWeek(d)].toLowerCase()+'na';
const dayName=d=>weekdaysFi[dayOfWeek(d)];
const clubName=c=>c.sunday?'Sykeklubi · Voima':'Sykeklubi';
const partName=t=>t.text.replace(/,\s*\d+\s*(?:sek|min|s)\s+.*palaut.*$/i,'');
const targetName=t=>dayName(t.p.date)+' osuus ”'+partName(t)+'”';
function pendingParts(p){
 return p.progress.parts.filter((_,i)=>!p.progress.checked[i]&&!p.progress.replacements[i]);
}
function coreName(p){
 const main=p.progress.parts.filter(part=>!/^(alkuverryttely|loppuverryttely)/i.test(part));
 return main.join(' + ').replace(/,\s*\d+\s*(?:sek|min|s)\s+.*palaut.*$/i,'').replace(/, mahdollisimman.*$/i,'')||p.name;
}
function nextAction(w){
 const today=S.today;
 if(w.to<today){
  const n=w.plans.filter(p=>!resting(p)&&p.progress.done).length;
  return {label:'Viikon toteuma',title:n+' harjoitusta tehty',text:'Tarkista osamerkinnät tai yhdistä viikon tallennetut suoritukset ohjelmaan.',action:'weekly:'+w.from,button:'Viikkokoonti'};
 }
 for(let i=0;i<7;i++){
  const date=plus(w.from,i);
  if(date<today)continue;
  const club=w.clubs.find(c=>c.date===date);
  const items=w.plans.filter(p=>p.date===date&&pendingParts(p).length).sort((a,b)=>Number(b.key)-Number(a.key));
  const p=items[0];
  const timing=whenFi(date);
  const label='Seuraavaksi · '+timing+' '+short(date);
  const previous=S.activities.filter(a=>a.date===plus(date,-1));
  const hard=previous.some(a=>effortProfile(a).hard||a.minutes>=180);
  const yesterday=date===today&&previous.length?'Eilen kirjasit '+duration(sum(previous,'minutes'))+' harjoittelua. ':'';
  const chosen=club?.chosen&&!club.done;
  if(chosen&&!club.sunday&&(!p||!raceOrLong(p))){
   const other=items.find(a=>!resting(a));
   const replacement=club.target?'Korvaa '+targetName(club.target)+'. ':'';
   return {date,label,title:'Sykeklubi',text:replacement+(hard?'Eilinen treeni oli kuormittava. Arvioi päivän teho uudelleen.':other?'Tarkista myös samalle päivälle jäänyt '+pendingParts(other).join(' + ')+'.':club.text),action:'club:'+date,button:'Katso valinta'};
  }
  if(chosen&&club.sunday&&!p)return {date,label,title:'Sykeklubin voimatreeni',text:club.target?'Korvaa '+targetName(club.target)+'.':'Olet valinnut sunnuntain voiman.',action:'club:'+date,button:'Katso valinta'};
  if(!p)continue;
  if(resting(p)&&club?.done)continue;
  const parts=pendingParts(p);
  const partial=parts.length<p.progress.total;
  const title=partial?'Jäljellä · '+parts.join(' + '):p.name.replace(/^Lepo \+ /,'Lepo ja ');
  let text=p.key?'Viikon ydintreeni. '+(p.notes||'Pidä tämä harjoitus viikon ohjelmassa.'):'Simpasen ohjelman mukainen harjoitus.';
  if(resting(p))text=yesterday+'Pidä Simpasen lepopäivä.'+(club?.suggestion&&!club.sunday?' Jos siirrät lepoa, katso Sykeklubin korvausehdotus.':'');
  if(partial)text=p.progress.replacements.some(r=>r&&!r.done)?'Osa treenistä on varattu Sykeklubille. Tarkista jäljellä olevat osuudet.':'Osa harjoituksesta on tehty. Tarkista jäljellä olevat osuudet.';
  if(club?.sunday&&raceOrLong(p)&&!club.skip)text='Pidä Simpasen ydintreeni etusijalla. Sunnuntain voima on erillinen valinta.';
  if(chosen&&club.sunday&&!raceOrLong(p))text='Olet valinnut myös sunnuntain voimatreenin.'+(club.target?' Se korvaa '+targetName(club.target)+'.':'');
  if(club?.chosen&&!club.done&&raceOrLong(p))text='Olet valinnut myös Sykeklubin. Tarkista päällekkäisyys ennen treeniä.';
  if(hard&&!resting(p)&&(p.key||hardPart(p.name)))text='Edellispäivään osui kuormittava harjoitus. Tarkista palautuminen ennen tätä treeniä.';
  if(S.activities.some(a=>a.date===date&&!a.plan&&!a.club))text='Tälle päivälle on jo kirjattu treeni. Tarkista, mitä siitä voit merkitä tehdyksi.';
  return {date,label,title,text:text.length>174?text.slice(0,170).replace(/\s+\S*$/,'')+'…':text,action:'focusDay:'+date,button:'Näytä päivä'};
 }
 return {label:'Viikon ohjelma',title:w.plans.length?'Viikon ohjelma käyty läpi':'Ei Simpasen treenejä',text:'Katso seuraavan viikon harjoitukset ja klubivaihtoehdot.',action:'offset:'+(offset+1),button:'Seuraava viikko'};
}
const movementGroups=[
 ['voima','Voima',/voima|lihaskun|kuntosali|maastaveto|jalkaprässi|nordic hamstring/i],
 ['tuki','Keskivartalo',/keskivartalo|lankku|dead bug|farmarikävely/i],
 ['koordinaatio','Koordinaatio',/koordinaa|polvennosto|tripling|saksijuoksu|kuopaisu/i],
 ['loikat','Loikat',/loik[ak]|kinkka/i],
 ['huolto','Kehonhuolto',/kehon\s*huol|venytt|venyty/i],
 ['rullaus','Putkirullaus',/putkirull|rullailu/i],
 ['verryttely','Verryttely',/verrytt|lämmitt/i]
];
function movementLink(group='',label='Liikepankki'){
 const hint=(group?'Liikepankki · '+label:'Liikepankki')+' · Katso animaatiot uudessa välilehdessä';
 return `<a class="movement-link" href="/liikkeet.html${group?'#'+group:''}" target="_blank" rel="noopener noreferrer" aria-label="${hint}" title="${hint}">${group?'':icon('run',18)}${label}${icon('external',14)}</a>`;
}
function movementLinks(text,fallback=false){
 const groups=movementGroups.filter(([,,pattern])=>pattern.test(text));
 const links=groups.length?'<span>Liikepankki</span>'+groups.map(([group,label])=>movementLink(group,label)).join(''):fallback?movementLink():'';
 return links?'<div class="movement-links">'+links+'</div>':'';
}
function nextBanner(w,selected){
 const next=selected?detailForDay(selected,w):coachNext(w);
 const days=diff(raceDate,S.today);
 const planned=plus(S.start,7*(S.program.length-1)+4);
 const count=days===0?'Kisapäivä':days<0?'Kisasuunnitelma':Math.floor(days/7)+' vk '+days%7+' pv';
 return `<section class="banner next-banner">
 <div class="race-copy"><div class="eyebrow">${icon('arrow',17)} ${E(next.label)}</div>
 <h2>${E(next.title)}</h2><p>${E(next.text)}</p>
 ${movementLinks(next.title,true)}
 <div class="actions">${button(next.button,next.action,'','calendar')}${button('Kysy valmentajalta','weeklyQuestion:'+w.from,'','chat')}</div></div>
 <button class="race-link" data-action="tab3" title="Kisasuunnitelma · 166 km · 28.5.2027">${icon('flag',16)} NUTS Karhunkierros · ${count} ${icon('right',14)}</button>
 </section>`+(planned===raceDate?'':`<p class="alert warning">Ohjelman kisapäivä ${full(planned)} poikkeaa kilpailun lähtöpäivästä.</p>`);
}
function coreCard(w){
 const done=w.core.filter(p=>p.progress.done).length;
 return `<section class="panel core-panel"><div class="panel-head"><h2>${icon('star',19)} Viikon ydintreenit</h2><span class="core-count">${done} / ${w.core.length} tehty</span></div>
 ${w.core.map(p=>{
  const x=p.progress;
  return `<button class="core-item ${x.done?'complete':''}" data-action="focusDay:${p.date}"><b>${day(p.date)} ${short(p.date)}</b>
  <span><span class="${x.done?'struck':''}">${E(coreName(p))}</span><small>${x.done?'Tehty':x.count?x.count+' / '+x.total+' osaa tehty':x.replacements.some(Boolean)?'Korvaus valittu':p.date<S.today?'Tarkista toteuma':p.date===S.today?'Tänään':''}</small></span>${icon(x.done?'check':'right',17)}</button>`;
 }).join('')||empty('Tälle viikolle ei ole merkitty ydintreenejä.')}</section>`;
}
function clubAdvice(w){
 if(!w.clubs.length)return '';
 const picked=w.clubs.find(c=>c.target&&c.date>=S.today&&!c.done);
 const idea=w.clubs.find(c=>c.suggestion&&!c.sunday)||w.clubs.find(c=>c.suggestion);
 const c=picked||idea;
 const missing=w.group.some(g=>g.date>=S.today&&!g.skip&&!g.done&&!g.known&&!g.holiday);
 let note='';
 if(c){
  const t=c.target||c.suggestion;
  const timing=whenFi(c.date);
  const same=c.date===t.p.date;
  const pending=pendingParts(t.p).filter(s=>s!==t.text);
  const target=same?'saman päivän':dayName(t.p.date);
  const extra=pending.length?' Jäljelle jää '+E(pending.join(' + '))+'.':'';
  const rest=w.plans.some(p=>p.date===c.date&&resting(p));
  const caution=!picked&&rest?'Varaa levolle toinen päivä. ':'';
  const detail=!picked&&hardPart(t.text)?'Tarkista vetojen kesto ja teho ennen vaihtoa.':'';
  note=`<h3>${c.sunday?'Voima sunnuntaina':(picked?'Valittu':'Sykeklubi')+' '+timing}</h3>
   <p>${picked?'Korvaat':'Voit korvata'} ${target} osuuden <b>${E(partName(t))}</b> ${c.sunday?'sunnuntain voimalla':dayName(c.date)+' klubitreenillä'}.${extra}</p>
   ${caution||detail?'<small>'+caution+detail+'</small>':''}
   ${button(picked?'Muokkaa valintaa':'Tarkista ehdotus','club:'+c.date,'quiet')}`;
 }else if(w.to<S.today)note='<p>Tarkista viikon klubimerkinnät ja toteutuneet harjoitukset.</p>';
 else if(w.clubs.some(slot=>slot.done&&slot.target))note=w.clubs.filter(slot=>slot.done&&slot.target).map(slot=>'<p>'+E(fmt(slot.date))+' · Sykeklubi korvasi '+E(targetName(slot.target))+'.</p>').join('');
 else if(w.raceWeek)note='<p>Kisaviikolle ei ehdoteta korvaavia klubitreenejä.</p>';
 else if(w.attended+w.booked>=2)note='<p>Molemmat ryhmäharjoitukset ovat jo mukana. Sunnuntain voima on erillinen valinta.</p>';
 else if(missing)note='<p>Klubitreenien sisältö puuttuu taulukosta. Valitse sopiva korvaus, kun tiedät harjoituksen sisällön.</p>';
 else note='<p>Säilytä viikon ydintreenit. Sopivaa korvaavaa klubitreeniä ei löytynyt.</p>';
 return `<section class="panel club-advice ${c?'has-idea':''}"><div class="between"><h2>Sykeklubi</h2><span>Ma ja to · 1–2 kertaa</span></div>
 ${note}${c&&missing?'<p class="missing-club">Ryhmäharjoituksen sisältö puuttuu taulukosta.</p>':''}<small class="club-tally">${w.attended} tehty · ${w.booked} valittu · Sunnuntain voima erikseen</small></section>`;
}
function workoutParts(p,x){
 return `<div class="part-list" role="group" aria-label="${E(p.name)}">${x.parts.map((text,i)=>{
  const rep=x.replacements[i],match=x.matches[i];
  const tag=rep?`<button class="swap-tag" data-action="club:${rep.date}">${rep.done?'Korvattu':'Korvaus'} · Sykeklubi ${day(rep.date).toLowerCase()}</button>`:'';
  return `<div class="part ${x.checked[i]?'is-done':''}"><button type="button" class="part-toggle" id="part-${p.id}-${i}" aria-pressed="${x.checked[i]}" title="${rep?.done?'Muokkaa Sykeklubin korvausta':x.checked[i]?'Peru merkintä':'Merkitse osuus tehdyksi'}" ${rep?.done?'data-action="club:'+rep.date+'"':'data-part="'+p.id+'" data-index="'+i+'"'}><span>${E(text)}</span></button>${tag}${match?button('AI · '+short(match.date),'act:'+match.id,'swap-tag ai-match','spark'):''}</div>`;
 }).join('')}</div>`;
}
function dailyPlan(p){
 const x=p.progress;
 const sent=p.published&&p.status!=='Hyväksytty';
 return `<section class="day-plan"><div class="day-top">
 <button class="program-name" data-action="edit:${p.id}" title="Avaa Simpasen harjoitus">Simpanen ${icon('right',14)}</button>
 ${p.key?'<span class="key-label">'+icon('star',13)+' Ydintreeni</span>':''}
 <span class="done-label ${x.done?'all':''}">${x.done?'Tehty':x.count+' / '+x.total}</span>
 ${!resting(p)&&draft(p)?`<button class="watch ${sent?'sent':''}" data-action="previewSend:${p.id}" title="${sent?'Viety Intervals.icu-palveluun. Lähetä uudelleen':'Lähetä treeni kelloon'}" aria-label="Lähetä treeni kelloon · ${E(p.name)}">${icon('watch',19)}${sent?icon('check',11):''}</button>`:''}
 </div>${workoutParts(p,x)}
 ${p.date!==p.original?'<small>Siirretty päivältä '+fmt(p.original)+'</small>':''}
 ${p.status==='Hyväksytty'?'<small>Hyväksytty · odottaa lähetystä</small>':''}
 ${S.activities.filter(a=>a.plan===p.id).map(a=>button('Yhdistetty · '+a.name+' · '+duration(a.minutes),'act:'+a.id,'text-btn')).join('')}</section>`;
}
function clubLine(c){
 const status=c.recorded?'Kirjattu':c.done?'Tehty':c.skip?'Jätän väliin':c.chosen?'Valittu':'Valitse';
 const info=c.sunday?c.source&&!/voima/i.test(c.source)?'Oma voimavuoro · Taulukossa '+c.source:'Valinnainen sunnuntain voimaharjoitus':c.text;
 return `<button class="club-option ${c.chosen?'selected':''} ${c.done?'club-done':''}" data-action="club:${c.date}">
 ${icon(c.sunday?'strength':'run',20)}<span><b>${clubName(c)}</b>
 <small class="club-desc">${E(info)}</small>${c.target?'<small>Korvaa '+E(targetName(c.target))+'</small>':''}</span>
 <span class="choose">${status} ${icon('right',14)}</span></button>`;
}
function calendar(w){
 const {from,plans,clubs}=w,wn=weekNumber(from);
 const phase=S.program[wn-1]?.phase;
 const counted=plans.filter(p=>!resting(p));
 const total=counted.reduce((n,p)=>n+p.progress.total,0),done=counted.reduce((n,p)=>n+p.progress.count,0);
 return `<section class="panel schedule"><div class="panel-head"><div><h2>Viikon ohjelma</h2>
 <small>${range(from)} ${from.slice(0,4)}${phase?' · Viikko '+wn+' / '+S.program.length+' · '+E(phase):''}</small></div>
 <div class="actions">${offset?button('Nyt','offset:0','text-btn'):''}${mini('Edellinen viikko','offset:'+(offset-1),'left')}${mini('Seuraava viikko','offset:'+(offset+1),'right')}</div></div>
 ${total?weekMetrics(from):''}
 ${total?`<div class="week-progress"><span>Simpanen · ${done} / ${total} treeniosuutta${plans.some(resting)?'<small>Lepopäivät erikseen</small>':''}</span><progress max="${total}" value="${done}" aria-label="Tehdyt osuudet"></progress></div>`:''}
 ${plans.length?'<small class="part-hint">Napauta osuutta merkitäksesi sen tehdyksi tai peruaksesi merkinnän.</small>':''}
 ${Array.from({length:7},(_,i)=>{
 const d=plus(from,i),c=clubs.find(c=>c.date===d),items=plans.filter(p=>p.date===d);
 const extra=S.activities.filter(a=>a.date===d&&(!a.plan||a.club&&planById(a.plan)?.date!==d));
 return `<article class="day-row ${d===S.today?'today':''}" id="day-${d}" tabindex="-1">
 <div class="day-date"><b>${day(d)}</b><strong>${Number(d.slice(8))}</strong>${d===S.today?'<em>Tänään</em>':''}</div>
 <div class="day-body ${adviceDay(d)?'has-guidance':''}">${guideCard(w,d)}${items.map(dailyPlan).join('')||(!c?'<small>Ei ohjelmaa</small>':'')}
 ${c?clubLine(c):''}
 ${extra.map(a=>button('Kirjattu · '+a.name+' · '+duration(a.minutes),'act:'+a.id,'text-btn')).join('')}</div></article>`;
 }).join('')}
 <div class="panel-end">${button('Viikkokoonti','weekly:'+from,'text-btn','chart')}${button('Kaikki ohjelmat','tab2','text-btn','calendar')}</div></section>`;
}
function openClub(date){
 const w=focusWeek(S,mondayOf(date),mode);
 const c=w.clubs.find(c=>c.date===date);
 if(!c)throw Error('Klubipäivää ei löydy.');
 const current=c.done?'done':c.skip?'skip':c.chosen?'planned':date<S.today?'done':'planned';
 const ai=adviceDay(date);
 if(ai||agentAdvice()||S.agent?.enabled){
  const first=ai?.action==='korvaa'?ai:ai?.comparison?.covers?.[0];
  c.suggestion=first?c.options.find(t=>t.p.id===first.plan&&t.index===first.part):null;
 }
 const selected=c.target||(!c.chosen?c.suggestion:null);
 const opts=c.recorded?[['done','Kirjattu suoritus']]:[
  ...(date>=S.today?[['planned','Osallistun']]:[]),
  ...(date<=S.today?[['done','Tehty']]:[]),
  ['skip','Jätän väliin'],['open','Poista valinta']
 ];
 const collision=w.plans.find(p=>p.date===date&&raceOrLong(p));
 modal(`<div class="eyebrow">${fmt(date)}</div><h2>${clubName(c)}</h2>
 <p>${E(c.text)}</p>${c.suggestion&&hardPart(c.suggestion.text)?'<small>Vedot voivat erota kestoltaan ja teholtaan. Valitse korvaus harjoituksen toteutuneen sisällön perusteella.</small>':''}
 ${c.source&&c.sunday?'<small>Sykeklubin taulukko · '+E(c.source)+'</small>':''}
 ${movementLinks(c.sunday?'Voima':c.text)}
 ${collision?'<p class="warning alert">Samalla päivällä on '+E(collision.name)+'. Pidä se erillään klubitreenistä.</p>':''}
 ${!c.sunday&&w.plans.some(p=>p.date===date&&resting(p))?'<p class="muted">Simpasen ohjelmassa on lepopäivä. Jos osallistut, jätä viikkoon tilaa levolle.</p>':''}
 ${c.recorded?'<p class="muted">Päivälle on kirjattu Sykeklubi. Voit muuttaa merkintää toteutuneen treenin tiedoissa.</p>':''}
 ${c.holiday?'<small>Taulukossa on juhlapäivän tervehdys. Varmista treenin toteutuminen erikseen.</small>':''}
 <label>Oma valinta<select id="clubStatus">${opts.map(([v,s])=>opt(v,s,current)).join('')}</select></label>
 <div id="clubReplacement" ${['skip','open'].includes(current)?'hidden':''}>
 <label>Korvattava Simpasen osuus<select id="clubTarget">
 ${opt('','Ei korvausta',selected?'target':'')}
 ${c.options.map(t=>opt(t.p.id+'-'+t.index,fmt(t.p.date)+' · '+t.text+(c.suggestion===t?' (ehdotus)':''),selected?.p.id+'-'+selected?.index)).join('')}
 </select></label>
 <p id="chosenTarget" class="target-preview" ${!selected?'hidden':''}>${selected?E(fmt(selected.p.date)+' · '+selected.text):''}</p>
 <small>${c.sunday?'Voimalla voi korvata saman viikon lihaskunto-osuuden.':'Korvaus koskee vain valitsemaasi osuutta.'} Kun merkitset klubitreenin tehdyksi, osuus yliviivataan. Valinta ei muuta kellon kalenteria.</small>
 </div>
 <div class="actions">${button('Tallenna valinta','saveClub:'+date,'','check')}${button('Sykeklubin ohjelma','clubDay:'+date,'quiet')}</div>`);
}
function requireChecks(){
 if(!S.checks)throw Error('Käynnistä Treeni uudelleen Kaynnista.cmd- tai Puhelin.cmd-tiedostosta.');
}
// Sarjallistetaan peräkkäiset rastit, jotta myöhään valmistunut vastaus ei kumoa seuraavaa.
let trackingQueue=Promise.resolve(),pendingTicks=0;
function saveTracking(path,body){
 const task=trackingQueue.then(()=>api(path,body));
 trackingQueue=task.catch(()=>{});
 return task.then(result=>{Object.assign(S,result);watchTrainer()});
}
async function togglePart(input){
 const p=planById(input.dataset.part);
 const index=Number(input.dataset.index);
 const checked=input.getAttribute('aria-pressed')!=='true';
 input.setAttribute('aria-pressed',String(checked));
 input.parentElement.classList.toggle('is-done',checked);
 pendingTicks++;
 try{
  requireChecks();
  await saveTracking('part',{id:p.id,index,signature:partSignature(p),checked});
 }catch(e){notify(e.message)}
 finally{
  pendingTicks--;
  if(!pendingTicks&&tab===0){
   const active=document.activeElement,focusId=active?.id;
   const before=active?.dataset?.part?active.getBoundingClientRect().top:null;
   render();
   if(before!==null&&$(focusId)){
    $(focusId).focus({preventScroll:true});
    globalThis.scrollBy(0,$(focusId).getBoundingClientRect().top-before);
   }
  }
 }
}
async function saveClubChoice(date){
 requireChecks();
 const status=val('clubStatus');
 const [id,index]=val('clubTarget').split('-');
 const replacement=id&&['planned','done'].includes(status)?{id,index:Number(index),signature:partSignature(planById(id))}:null;
 const rev=revision;
 await saveTracking('clubChoice',{date,status,replacement});
 if(revision===rev&&$('modal').open)$('modal').close();
 if(tab===0)render();
 notify('Sykeklubin valinta tallennettu.');
}
function focusDay(date){
 const el=$('day-'+date);
 if(!el)return;
 el.focus({preventScroll:true});
 el.scrollIntoView({block:'center'});
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches)el.animate([{backgroundColor:'#385448'},{backgroundColor:'transparent'}],{duration:1200});
}
