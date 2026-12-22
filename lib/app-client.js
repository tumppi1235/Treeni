'use strict';
const $=id=>document.getElementById(id), E=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const button=(s,fn,cls='',glyph='')=>`<button class="${cls}" data-action="${E(fn)}">${glyph?icon(glyph):''}${E(s)}</button>`;
const mini=(s,fn,glyph)=>`<button class="mini" data-action="${E(fn)}" title="${E(s)}" aria-label="${E(s)}">${icon(glyph)}</button>`;
const opt=(v,s,sel)=>`<option value="${E(v)}" ${String(v)===String(sel)?'selected':''}>${E(s)}</option>`;
const val=id=>$(id)?.value;
const tabs=['Tänään','Treenit ja kehitys','Ohjelmat','Kisasuunnitelma','Valmentaja','Asetukset'];
const names=['Maanantai','Tiistai','Keskiviikko','Torstai','Perjantai','Lauantai','Sunnuntai'];
const dateFi=(d,o)=>new Date(d+'T12:00Z').toLocaleDateString('fi-FI',{timeZone:'UTC',...o});
const fmt=d=>dateFi(d,{weekday:'short',day:'numeric',month:'numeric'});
const short=d=>dateFi(d,{day:'numeric',month:'numeric'});
const full=d=>dateFi(d,{day:'numeric',month:'numeric',year:'numeric'});
const day=d=>names[diff(d,mondayOf(d))].slice(0,2);
const range=d=>(d.slice(0,7)===plus(d,6).slice(0,7)?Number(d.slice(8))+'.':short(d))+'–'+short(plus(d,6));
const num=n=>new Intl.NumberFormat('fi-FI',{maximumFractionDigits:2}).format(n);
function duration(m){
 const n=Math.round(m),h=Math.floor(n/60),r=n%60;
 return [h?h+' h':'',r||!h?r+' min':''].filter(Boolean).join(' ');
}
function pace(m,km){
 if(!(km>0&&m>0))return '–';
 const s=Math.round(m*60/km);return Math.floor(s/60)+':'+pad(s%60)+' min/km';
}
const sumKm=a=>num(sum(a,'km'))+' km';
const card=s=>'<div class="panel inset">'+s+'</div>';
const recent=(n,end=S.today)=>S.activities.filter(a=>a.date<=end&&a.date>plus(end,-n));
const weeklyStats=from=>weekData(S,from);
const weekNumber=from=>1+diff(from,S.start)/7;
const services={GARMIN_API_KEY:'Garmin Connect',INTERVALS_API_KEY:'Intervals.icu',OPENAI_API_KEY:'OpenAI'};
const sports={running:'Juoksu',trail_running:'Polkujuoksu',strength_training:'Voima',lap_swimming:'Uinti',disc_golf:'Frisbeegolf',cycling:'Pyöräily',road_biking:'Maantiepyöräily',walking:'Kävely',hunting:'Metsästys',hiking:'Vaellus',cross_country_skiing:'Hiihto',other:'Muu'};
const sport=a=>sports[a.sport]||a.sport;
let S,tab=0,source='Simpanen',week,period=1,cweek=0,mode=2,pid,aid,revision=0,offset=0,progressTab=0;
let term='',sportFilter='',filter='all',limit=24,chartDays=7,chatDraft='',asking=false,noticeTimer,refreshing=false;

function currentWeeks(){
 week=Math.max(1,Math.min(S.program.length,weekNumber(mondayOf(S.today))));
 const pos=clubPosition(S.today);
 if(pos){period=pos.period;cweek=pos.index}
}
let loading=0;
async function load(reset=false){
 const id=++loading,data=await api('state');
 if(id!==loading)return;
 if(data.needsImport){gate('import');return}
 entered=true;document.body.classList.remove('gate');
 if(!S&&globalThis.location?.search==='?ennatykset=1'){tab=1;progressTab=4}
 if(S?.today!==data.today||reset)week=null;
 S=data;
 if(S.agent?.enabled)mode=S.agent.mode;
 watchTrainer();
 if(!week)currentWeeks();
 render();
}
function notify(s,link=false){
 $('notice').innerHTML=E(s)+(link?' '+button('Näytä treenit','records','notice-link'):'');
 if(noticeTimer)clearTimeout(noticeTimer);
 noticeTimer=setTimeout(()=>{$('notice').innerHTML=''},6500);
}
function workoutSyncIncomplete(){
 return !!S.syncError&&(!S.usingIntervals||!!S.intervalsSync.skipped);
}
function syncLabel(){
 if(!S.services.GARMIN_API_KEY)return 'Garminin avain puuttuu';
 if(S.usingIntervals)return 'Intervals.icu · '+trainerTime(S.intervalsSync.at)+(S.intervalsSync.skipped?' · osittainen':'');
 if(S.garminTransfer?.at>(S.sync||''))return 'Windows · '+trainerTime(S.garminTransfer.at)+(S.syncError?' · pilvihaku epäonnistui':'');
 if(S.syncError)return S.sync?'Haku epäonnistui · tiedot '+trainerTime(S.sync):'Haku epäonnistui · ei aiempaa hakua';
 if(!S.sync)return 'Ei vielä haettu';
 return new Date(S.sync).toLocaleString('fi-FI',{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Helsinki'});
}
function render(){
 if(!S)return;
 mapObserver?.disconnect();
 $('nav').innerHTML=tabs.slice(0,5).map((t,i)=>`<button ${i===tab?'aria-current="page"':''} data-action="tab${i}">${icon(['home','chart','calendar','flag','chat'][i],18)}<span>${t}</span><span class="short">${['Tänään','Treenit','Ohjelmat','Kisa','Valmentaja'][i]}</span></button>`).join('');
 $('topTools').innerHTML=`<button class="settings-btn" data-action="tab5" aria-label="Asetukset" title="Asetukset" ${tab===5?'aria-current="page"':''}>${icon('gear',21)}</button>`;
 const view=$('view');
 const open=[...(view.querySelectorAll?.('details[open][id]')||[])].map(d=>d.id);
 view.innerHTML=
  [home,progress,programs,raceView,coach,settings][tab]();
 for(const id of open){const d=$(id);if(d)d.open=true}
 if(tab===3&&globalThis.MutationObserver)linkMap();
 if(tab===4&&$('messages'))$('messages').scrollTop=$('messages').scrollHeight;
 document.title=tabs[tab]+' · Treeni';
}
function pageTitle(title,sub,actions=true){
 return `<div class="page-title"><div><h1>${E(title)}</h1>${sub?'<p>'+E(sub)+'</p>':''}</div>
 ${actions?`<div class="actions primary-tools"><span class="sync-time ${workoutSyncIncomplete()?'bad':''}" title="${E(S.syncError||'Viimeisin Garmin-haku')}">${icon('watch',17)} Garmin · ${E(syncLabel())}</span>
 ${tab===0?button('Aamukooste','morning','quiet'):''}${button(refreshing?'Haetaan…':'Päivitä','sync','quiet refresh','refresh')}${button('Kirjaa treeni','add','','plus')}</div>`:''}</div>`;
}
function kind(p){
 const s=p.sport&&p.source?sport(p):p.name;
 return /^(lepo|palauttavaa kävely)/i.test(s)?'rest':/^(lihas|voima|koordinaa|strength)/i.test(s)?'strength':/mäki|pitkis|polku|vaellus|vertti/i.test(s)?'mountain':/pyörä|bik/i.test(s)?'bike':/juoks|vedot|^PK|^AV|run|lenk/i.test(s)?'run':'pulse';
}
const sportIcon=p=>`<span class="sport-icon ${kind(p)}">${icon(kind(p),22)}</span>`;
function planLine(p,showNotes=false){
 const today=p.date===S.today;
 const linked=S.activities.filter(a=>matchedPlan(S,a)===p.id);
 const onDate=S.activities.filter(a=>!matchedPlan(S,a)&&a.date===p.date);
 const x=completion(S,p);
 const tag=(p.key?'<span class="tag key">Ydintreeni</span>':'')+(x.done?'<span class="tag success">Tehty</span>':x.count?'<span class="tag">'+x.count+' / '+x.total+' tehty</span>':'');
 const sent=p.published&&p.status!=='Hyväksytty';
 return `<article class="plan-row ${today?'today':''}">
 <button class="plan-main" data-action="edit:${E(p.id)}">
 <span class="weekday">${day(p.date)}<b>${Number(p.date.slice(8))}</b></span>
 ${sportIcon(p)}<span class="plan-copy">
 <span class="session-title ${x.done?'struck':''}">${E(p.name)}</span>${tag}${today?'<span class="tag success">Tänään</span>':''}
 ${p.date!==p.original?'<small>Siirretty päivältä '+fmt(p.original)+'</small>':''}
 ${p.status==='Hyväksytty'?'<small>Hyväksytty · odottaa lähetystä</small>':''}
 ${showNotes&&p.notes?'<small>'+E(p.notes)+'</small>':''}
 </span>${icon('right',17)}</button>
 ${!resting(p)&&draft(p)?`<button class="watch ${sent?'sent':''}" data-action="previewSend:${E(p.id)}" title="${sent?'Viety Intervals.icu-palveluun. Lähetä uudelleen':'Lähetä treeni kelloon'}" aria-label="Lähetä treeni kelloon · ${E(p.name)}">${icon('watch',20)}${sent?icon('check',12):''}</button>`:''}
 ${[...linked,...onDate].map(a=>`<button class="club-line" data-action="act:${E(a.id)}"><b>${matchedPlan(S,a)?'Yhdistetty':'Samana päivänä'}</b>${E(a.name)} · ${duration(a.minutes)}</button>`).join('')}
 </article>`;
}
function empty(s){return '<p class="empty">'+E(s)+'</p>'}
function metrics(items){
 return '<div class="metrics">'+items.map(([g,k,v])=>`<div><small>${icon(g,16)}${k}</small><strong>${E(v)}</strong></div>`).join('')+'</div>';
}
function summary(){
 const a=recent(chartDays),end=S.today;
 const cols=Array.from({length:7},(_,i)=>{
  const d=plus(end,(i-6)*chartDays/7),start=plus(d,1-chartDays/7);
  const plans=S.plans.filter(p=>p.date>=start&&p.date<=d&&!resting(p)).map(plannedVolume);
  return {d,actual:sum(recent(chartDays/7,d),'minutes'),planned:sum(plans,'minutes')};
 });
 const max=Math.max(1,...cols.flatMap(c=>[c.actual,c.planned]));
 return `<section class="panel overview"><div class="panel-head"><h2>Harjoittelu</h2><select class="compact" id="chart-days" aria-label="Treenimäärän ajanjakso">${[7,28].map(n=>opt(n,'Viimeiset '+n+' pv',chartDays)).join('')}</select></div>
 ${metrics([['pulse','Treenit',a.length],['clock','Kesto',duration(sum(a,'minutes'))],['route','Matka',sumKm(a)],['mountain','Nousu',num(sum(a,'up'))+' m']])}
 <div class="bar-chart">${cols.map(c=>`<button data-action="day:${c.d}" title="${short(c.d)} · Arvio ${duration(c.planned)} · Toteuma ${duration(c.actual)}">
 <span class="bar-pair"><i style="height:${100*c.planned/max}%"></i><i style="height:${100*c.actual/max}%"></i></span>
 <span>${chartDays===7?day(c.d):short(c.d)}</span></button>`).join('')}</div>
 <div class="legend"><span>Suunniteltu arvio</span><span>Toteutunut</span><small>${chartDays===7?'min / päivä':'min / 4 pv'}</small></div></section>`;
}
function activityRow(a,compact=false){
 const info=[fmt(a.date),duration(a.minutes),a.km?num(a.km)+' km':'',!compact&&a.up?num(a.up)+' m ↑':'',!compact&&a.hr?Math.round(a.hr)+' bpm':''].filter(Boolean);
 return `<button class="activity-row" data-action="act:${E(a.id)}">${sportIcon(a)}<span class="plan-copy"><strong>${E(a.name)}</strong>
 <small>${E(info.join('  ·  '))}</small>${a.insight?'<span class="tag success">AI-analyysi'+(a.insight.stale?' · tarkista':'')+'</span>':''}
 ${a.match?.applied||a.match?.status==='review'?'<span class="tag '+(a.match.applied?'success':'')+'">'+trainerLabel(a.match)+'</span>':matchedPlan(S,a)&&!compact?'<span class="tag">Yhdistetty</span>':''}${a.club||a.match?.clubDone?'<span class="tag">Sykeklubi</span>':''}</span>${compact?'':'<span class="source">'+E(sport(a))+' · '+E(a.source)+'</span>'}${icon('right',17)}</button>`;
}
function home(){
 const d=dateFi(S.today,{weekday:'long',day:'numeric',month:'long',year:'numeric'});
 const w=focusWeek(S,plus(mondayOf(S.today),offset*7),mode);
 const warning=S.usingIntervals?(S.intervalsSync.skipped?'<p class="msg" role="status">Kaikkia Garmin-suorituksia ei voitu vahvistaa Intervals.icu-palvelusta.</p>':''):S.syncError?(S.garminTransfer?.at>(S.sync||'')?
  `<p class="msg" role="status">Garmin-harjoitukset tuotiin Windowsista ${E(trainerTime(S.garminTransfer.at))}. Suora pilvihaku ei onnistunut.</p>`:
  `<p class="msg" role="status">${E(S.syncError)} Näytetään tallennetut tiedot. Uusimmat harjoitukset voivat puuttua.</p>`):'';
 return pageTitle('Oma harjoittelu',d[0].toUpperCase()+d.slice(1))+
  (reviewing?'<p class="msg">Tarkistustila · Automaattinen haku on tauolla tässä välilehdessä. Harjoitusten tallennus ei käynnistä AI-arviota. <a href="/">Takaisin päiväkirjaan</a></p>':'')+warning+mapDashboard(w)+
 `<div class="dashboard">${calendar(w)}<aside>${coreCard(w)}${upcoming(w)}${summary()}<section class="panel latest"><div class="panel-head"><h2>Toteutuneet treenit</h2>${button('Näytä kaikki','records','text-btn')}</div>
 ${S.activities.slice(0,3).map(a=>activityRow(a,true)).join('')||empty('Paina Päivitä tai kirjaa ensimmäinen treeni.')}
 </section></aside></div>`;
}
function heartRateSection(w){
 const planCounts={};
 for(const p of w.planned)for(const z of plannedZones(p))planCounts[z]=(planCounts[z]||0)+1;
 const measured=w.actual.filter(a=>a.zones?.some(n=>n>0));
 const totals=Array.from({length:5},(_,i)=>measured.reduce((n,a)=>n+(a.zones[i]||0),0));
 const bar=(label,value,total,suffix,kind)=>'<div class="weekly-label"><span>'+label+'</span><strong>'+new Intl.NumberFormat('fi-FI',{maximumFractionDigits:1}).format(value)+' '+suffix+'</strong></div><div class="weekly-track" aria-hidden="true"><div class="weekly-fill '+kind+'" style="width:'+100*value/Math.max(1,total)+'%"></div></div>';
 return '<h3>Sykealueet</h3><div class="weekly-grid"><div class="weekly-metric"><strong>Suunniteltu · treenejä alueittain</strong>'+
 (Object.entries(planCounts).sort().map(([z,n])=>bar(z,n,w.planned.length,'kpl','planned')).join('')||'<p>Aluetavoitteita ei ole kirjattu.</p>')+
 '</div><div class="weekly-metric"><strong>Toteutunut · minuutit Garmin-alueilla</strong>'+
 (measured.length?totals.map((n,i)=>bar('Z'+(i+1),n,totals.reduce((a,b)=>a+b,0),'min','actual')).join(''):'<p>Alueaikoja ei ole tallennettu.</p>')+
 '<small>'+measured.length+' / '+w.actual.length+' treenistä on aluetiedot.</small></div></div><small>Garminin Z1–Z5 näkyvät alkuperäisillä rajoillaan. Alle '+PK_LIMIT+' bpm mitattu aika on eri tieto kuin ohjelmaan vahvistettu PK-aika.</small>';
}
function weeklyDetails(w){
 function activityLine(a){
  const values=[duration(a.minutes),a.km?new Intl.NumberFormat('fi-FI').format(a.km)+' km':'',a.up?a.up+' m nousua':'',a.hr?a.hr+' bpm':''].filter(Boolean).join(' · ');
  return '<li>'+button(a.name,'act:'+a.id,'text-btn')+'<small>'+E(fmt(a.date))+' · '+E(values)+'</small></li>';
 }
 const rows=w.planned.map((plan,index)=>{
  const progress=w.progress[index];
  const matches=w.completed.filter(a=>matchedPlan(S,a)===plan.id);
  const target=plannedVolume(plan);
  const elevation=plannedElevation(plan);
  const expected=[elevation===null?'':elevation+' m nousua',plannedZones(plan).join(' / '),target.hasTime?'arvio '+duration(Math.round(target.minutes)):'',target.hasDistance?target.km+' km':''].filter(Boolean).join(' · ');
  const actual=sum(matches,'minutes');
  const delta=Math.round(actual-target.minutes);
  const comparison=matches.length&&target.hasTime&&!progress.replacements.some(Boolean)?'<p>'+duration(actual)+' toteutui · '+(delta===0?'aika vastaa arviota':Math.abs(delta)+' min '+(delta>0?'arviota enemmän':'arviota vähemmän'))+'</p>':'';
  const status=progress.done?'Tehty':progress.count?progress.count+' / '+progress.total+' osaa':plan.date<S.today?'Toteuma puuttuu':plan.date===S.today?'Tänään':'Tulossa';
  return '<article class="week-session"><span class="week-status '+(progress.done?'done':'')+'">'+status+'</span>'+button(plan.name,'edit:'+plan.id,'text-btn'+(progress.done?' struck':''))+'<br><small>'+E(fmt(plan.date)+(expected?' · '+expected:''))+'</small>'+
   (progress.total>1||progress.replacements.some(Boolean)?'<div class="week-parts">'+progress.parts.map((s,i)=>'<span class="'+(progress.checked[i]?'part-done':'')+'">'+E(s)+(progress.replacements[i]?' · Sykeklubi '+fmt(progress.replacements[i].date):'')+'</span>').join('')+'</div>':'')+
   (matches.length?'<ul>'+matches.map(activityLine).join('')+'</ul>'+comparison:'')+'</article>';
 });
 const other=w.actual.filter(a=>!w.completed.includes(a));
 const extras=other.map(a=>{
  const linked=S.plans.find(p=>p.id===a.plan);
  const label=linked?'Yhdistetty toisen viikon treeniin · '+linked.name:a.club?'Sykeklubi':'Vapaa tai yhdistämätön treeni';
  return '<article class="week-session"><p>'+E(label)+'</p><ul>'+activityLine(a)+'</ul></article>';
 });
 return '<h3>Viikon treenit</h3>'+(rows.length?rows.join(''):'<p>Tälle viikolle ei ole suunniteltuja treenejä.</p>')+
  (extras.length?'<h3>Muut viikon toteumat</h3>'+extras.join(''):'');
}

function weeklyCard(w){
 const amounts=weekVolume(S,w);
 const formatNumber=new Intl.NumberFormat('fi-FI',{maximumFractionDigits:1});
 const time=n=>duration(Math.round(n));
 const km=n=>formatNumber.format(n)+' km';
 const elevations=w.planned.map(plannedElevation).filter(n=>n!==null);
 const missing=w.volumes.filter(v=>!v.hasTime).length;
 function chart(label, rows, format){
  const max=Math.max(1,...rows.map(row=>row[1]??0));
  return '<div class="weekly-metric"><h3>'+label+'</h3>'+rows.map(([name,value,kind])=>
   '<div class="weekly-label"><span>'+name+'</span><strong>'+(value===null?'–':format(value))+'</strong></div>'+
   '<div class="weekly-track" aria-hidden="true"><div class="weekly-fill '+kind+'" style="width:'+100*(value??0)/max+'%"></div></div>'
  ).join('')+'</div>';
 }
 return ('<div class="week-body">'+effectStrip(weekEffects(w))+(w.totalParts?'<p class="week-counts">Simpanen · '+w.doneParts+' / '+w.totalParts+' treeniosuutta tehty</p>':'')+'<div class="weekly-grid">'+
  chart('Treenit', [['Suunniteltu',w.planned.length,'planned'],['Merkitty tehdyksi',w.done,'completed'],['Kaikki toteutuneet',w.actual.length,'actual']],n=>n+' kpl')+
  chart('Aika', [['Suunniteltu arvio',w.volumes.some(v=>v.hasTime)?sum(w.volumes,'minutes'):null,'planned'],['Ohjelmaan yhdistetty',sum(w.completed,'minutes'),'completed'],['Kaikki toteutuneet',sum(w.actual,'minutes'),'actual']],time)+
  chart('Matka', [[amounts.estimated?'Suunniteltu arvio':'Suunnitelman kilometrimäärät',amounts.km,'planned'],['Ohjelmaan yhdistetty',sum(w.completed,'km'),'completed'],['Kaikki toteutuneet',sum(w.actual,'km'),'actual']],km)+
  chart('Nousu', [['Suunnitelmaan kirjattu',elevations.length?elevations.reduce((a,b)=>a+b,0):null,'planned'],['Ohjelmaan yhdistetty',sum(w.completed,'up'),'completed'],['Kaikki toteutuneet',sum(w.actual,'up'),'actual']],n=>formatNumber.format(n)+' m')+'</div>'+heartRateSection(w)+
  (missing?'<small>Aika-arviosta puuttuu '+missing+' treenin kesto.</small>':'')+weeklyDetails(w)+'</div>');
}
const weekHelp='<p class="muted">Toteumat näkyvät harjoituspäivän viikolla. Yliviivaus kertoo tehdyt osuudet. Aika ja matka lasketaan vain kirjatuista suorituksista. Voit yhdistää toteuman ohjelmaan Täydennä-valikosta. Yhdistetyt treenit lasketaan suunnitellulle viikolle, vaikka ne olisi tehty eri viikolla. Suunnitelman aika ja matka arvioidaan vaiheista ja otsikoista. Aikahaarukoista käytetään alarajaa. Kaikkien osuuksien kestoa, matkaa tai nousua ei ole määritelty.</p>';
let selectedWeek='';
const sectionTabs=(opts,active,cmd)=>'<div class="switcher">'+opts.map((t,i)=>`<button aria-pressed="${active===i}" data-action="${cmd}:${i}">${t}</button>`).join('')+'</div>';
function weekList(){
 const monday=mondayOf(S.today),next=plus(monday,7);
 const starts=new Set([...S.program.map((_,i)=>plus(S.start,7*i)),...S.plans.map(p=>mondayOf(p.date)),...S.activities.filter(a=>a.date<=S.today).map(a=>mondayOf(a.date))]);
 if(selectedWeek)starts.add(selectedWeek);
 const past=[...starts].filter(d=>d<monday).sort().reverse();
 const future=[...starts].filter(d=>d>next).sort();
 function item(d){
  const n=weekNumber(d),w=weeklyStats(d);
  const title=d===monday?'Kuluva viikko':d===next?'Seuraava viikko':range(d)+' '+d.slice(0,4);
  const description=[d===monday||d===next?range(d):'',S.program[n-1]?'Ohjelmaviikko '+n:''].filter(Boolean).join(' · ');
  return `<details class="panel week" id="week-${d}" ${d===monday||d===next||d===selectedWeek?'open':''}>
  <summary><span>${title}<small>${description}</small></span><span class="summary-totals">${w.actual.length} treeniä · ${duration(sum(w.actual,'minutes'))}<small>${w.planned.length?w.done+' / '+w.planned.length+' tehty':sumKm(w.actual)}</small></span>${icon('right',18)}</summary>
  ${weeklyCard(w)}</details>`;
 }
 return item(monday)+item(next)+(past.length?'<h2>Menneet viikot</h2>'+past.map(item).join(''):'')+(future.length?'<h2>Tulevat viikot</h2>'+future.map(item).join(''):'')+weekHelp;
}
function records(){
 const matches=S.activities.filter(a=>(!term||[a.name,sport(a),a.date,full(a.date),a.source].join(' ').toLowerCase().includes(term.toLowerCase()))&&
  (!sportFilter||sport(a)===sportFilter)&&(filter==='all'||filter==='ai'&&a.insight||filter==='free'&&!matchedPlan(S,a)||filter==='club'&&(a.club||a.match?.clubDone)));
 return `<div class="panel-head"><h2>Toteutuneet treenit <span class="counter">${matches.length}</span></h2>${button('Analysoi uusin','latestAnalysis','text-btn','spark')}</div>`+
  (matches.slice(0,limit).map(a=>activityRow(a)).join('')||empty(S.activities.length?'Hakuehdoilla ei löytynyt treenejä.':'Hae treenit Garminista painamalla Päivitä.'))+
  (matches.length>limit?button('Näytä lisää','more','quiet more'):'');
}
function progress(){
 const top=pageTitle('Treenit ja kehitys','Tarkastele toteumia ja vertaa niitä suunnitelmaan.')+
  sectionTabs(['Toteutuneet','Viikkokoonnit','Vauhti ja syke','Koko ohjelma','Omat ennätykset'],progressTab,'progress');
 if(progressTab===4)return top+personalBestView();
 if(progressTab===3)return top+totalProgress();
 if(progressTab===1)return top+weekList();
 if(progressTab===2){
  const runs=recent(90).filter(a=>/run|juoks/i.test(a.sport)&&a.km>0);
  return top+`<section class="panel"><div class="panel-head"><div><h2>Juoksulenkit · 90 päivää</h2><small>Vertaa samanlaisia matkoja ja maastoja.</small></div></div>
  ${runs.map(a=>`<button class="activity-row" data-action="act:${E(a.id)}">${sportIcon(a)}<span class="plan-copy">${E(a.name)}<small>${fmt(a.date)} · ${num(a.km)} km · ${num(a.up)} m ↑</small></span>
  <span>${pace(a.minutes,a.km)}<small>${a.hr?Math.round(a.hr)+' bpm':'Ei syketietoa'}</small></span>${icon('right')}</button>`).join('')||empty('Ei juoksulenkkejä valitulla ajalla.')}</section>`;
 }
 return top+`<div class="record-tools">
 <label class="search">${icon('search')}<input type="search" id="search" placeholder="Hae treeniä tai päivämäärää" aria-label="Hae treenejä" value="${E(term)}"></label>
 <select id="sportFilter" aria-label="Laji">${opt('','Kaikki lajit',sportFilter)+[...new Set(S.activities.map(sport))].sort().map(v=>opt(v,v,sportFilter)).join('')}</select>
 <select id="filter" aria-label="Näytettävät treenit">${[['all','Kaikki treenit'],['ai','AI-analyysit'],['free','Yhdistämättömät'],['club','Sykeklubi']].map(([k,v])=>opt(k,v,filter)).join('')}</select></div>
 <section class="panel" id="records">${records()}</section>`;
}
function programs(){
 const h=pageTitle('Harjoitusohjelmat','Selaa ohjelmia ja muokkaa tulevia treenejä.',false)+
  `<div class="program-tools">${sectionTabs(['Simpanen','Sykeklubi'],source==='Simpanen'?0:1,'src')}${movementLink()}</div>`;
 if(source==='Simpanen'){
  const w=S.program[week-1],from=plus(S.start,7*(week-1));
  const plans=S.plans.filter(p=>p.date>=from&&p.date<=plus(from,6)).sort(byDate);
  return h+`<div class="program-grid"><section class="panel"><div class="panel-head"><select aria-label="Ohjelmaviikko" id="week">
  ${S.program.map(w=>opt(w.week,'Viikko '+w.week+' · '+range(plus(S.start,7*(w.week-1)))+' · '+w.phase,week)).join('')}</select>
  ${button('Nykyinen','now','quiet')}</div>
  ${plans.map(p=>planLine(p,true)).join('')||empty('Ei suunniteltuja treenejä.')}
  </section><aside><section class="panel inset"><h2>Simpanen · 160 km</h2>
  <p>${full(S.start)} – ${full(plus(S.start,7*S.program.length-1))}</p>
  <p class="muted">Viikko ${week} / ${S.program.length} · ${E(w.phase)}</p>
  ${button('Avaa viikkokoonti','weekly:'+from,'quiet','chart')}</section>
  <section class="panel inset send-tools"><h2>Siirto kelloon</h2>
  <p class="muted">Tulevat treenit siirtyvät Intervals.icu-palveluun. Garmin Connectin synkronointi tuo ne kelloon.</p>
  ${button('Lähetä muutetut treenit','confirm:sendChanged','','watch')}${button('Lähetä kaikki tulevat treenit','confirm:sendAll','quiet')}
  <small>Jo lähetetyt, muuttumattomat treenit ohitetaan.</small>
  <hr><h3>Koko ohjelma Intervals.icu:hun</h3><p class="muted">Sisältää myös lepopäivät ja merkinnät ilman kellovaiheita.</p>
  ${button('Vie kaikki 25 viikkoa','confirm:exportProgram','quiet','calendar')}</section></aside></div>`;
 }
 const labels=['Kausisuunnitelma','PK1 · loka–joulukuu 2026','KVKK1 ja KK1 · tammi–helmikuu 2027','PK2 · maalis–huhtikuu 2027','KVKK2 ja KK2 · touko–syyskuu 2027'];
 const rows=S.club[period].rows;
 let controls=`<div class="controls"><select id="period" aria-label="Harjoituskausi">${labels.map((s,i)=>opt(i,s,period)).join('')}</select>`;
 if(!period)return h+controls+'</div><div class="grid2">'+rows.slice(1).filter(r=>r.some(Boolean)).map(r=>card(r.map((c,i)=>c?'<p><b>'+E(rows[0][i]||'')+'</b> '+E(c)+'</p>':'').join(''))).join('')+'</div>';
 const blocks=rows.filter((_,i)=>i%4===0);cweek=Math.min(cweek,blocks.length-1);
 const block=rows.slice(4*cweek,4*cweek+4),start=plus(clubStart,(clubOffsets[period]+cweek)*7);
 return h+controls+`<select id="cweek" aria-label="Sykeklubin viikko">${blocks.map((r,i)=>opt(i,(r[0]||'Viikko 40')+(r[1]?' · '+r[1]:''),cweek)).join('')}</select>
 <select id="mode" aria-label="Treenimäärä">${[2,3].map(i=>opt(i,block[i][0],mode)).join('')}</select>${button('Nykyinen','now','quiet')}</div>
 <section class="panel"><div class="panel-head"><h2>Sykeklubi · ${range(start)} ${start.slice(0,4)}</h2></div>
 ${names.map((n,i)=>`<div class="club-day ${clubDays.includes(i)?'my-club':''}"><b>${n}${clubDays.includes(i)?'<small>'+(i===6?'Voimatreeni':'Ryhmätreeni')+'</small>':''}</b><span>${E(block[mode][i+1]||'Ei merkintää lähdetaulukossa')}</span></div>`).join('')}</section>`;
}
function settings(){
 return pageTitle('Asetukset','Yhteydet ja harjoitusohjelma',false)+`<div class="program-grid settings"><section class="panel inset"><h2>Yhteydet</h2>
 <p class="muted">Avaimet säilytetään Vercelissä. Treeni tarkistaa Garminin aamulla ja sovelluksen ollessa auki 15 minuutin välein.</p>
 ${Object.entries(services).map(([k,name])=>`<p class="between"><b>${name}</b><span class="tag ${S.services[k]?'success':''}">${S.services[k]?'Avain asetettu':'Puuttuu'}</span></p>`).join('')}

 ${S.agent?'<hr><h3>AI-valmentaja</h3><p class="muted">'+(S.agent.enabled?'Automaattinen yhdistäminen ja suositukset käytössä.':'Automatiikka ei ole käytössä.')+'</p>'+button('Valmennuksen asetukset','trainerSetup','quiet','spark'):''}
 <hr><h3>Garmin</h3><p>${E(syncLabel())}</p><p class="msg">${E(S.syncError)}</p>${button('Päivitä','sync','quiet','refresh')}
 <hr><h3>Intervals.icu</h3><p class="muted">Yhdistä Intervals.icu Garmin Connectiin ja valitse Upload planned workouts. Tarkistus vain lukee kalenteria.</p>
 ${S.services.INTERVALS_API_KEY?button('Tarkista kalenteriyhteys','calendarCheck','quiet'):''}<p id="calendarResult" role="status"></p></section>
 <aside>${morningSettings()}${card('<h2>Oma päiväkirja</h2><p>Kirjaudu samalla tunnuksella myös puhelimellasi.</p>'+button('Kirjaudu ulos','logout','quiet'))}
 ${card('<h2>Ohjelman aloitus</h2><label>Ensimmäinen maanantai<input id="start" type="date" value="'+S.start+'"></label>'+(S.plans.some(p=>p.status)?'<small>Aloitus on lukittu ohjelman muokkaamisen tai viennin jälkeen.</small>':button('Tallenna aloitus','start')))}
 </aside></div>`;
}
function modal(s){
 revision++;
 $('editor').innerHTML=s.replace('<h2>','<h2 id="modalHeading">')+'<p class="msg" role="alert" id="err"></p>';
 if(!$('modal').open)$('modal').showModal();
 $('modal').scrollTop=0;
}
function field(label,id,value='',type='text'){
 return `<label>${E(label)}<input id="${id}" type="${type}" value="${E(value)}" ${type==='number'?'inputmode="decimal" step="any" min="0"':''}></label>`;
}
const activityById=id=>S.activities.find(a=>a.id===id);
const planById=id=>S.plans.find(p=>p.id===id);
function detail(a){
 if(!a)throw Error('Treeniä ei löytynyt.');
 const linked=planById(matchedPlan(S,a)),volume=linked&&plannedVolume(linked);
 const past=S.activities.filter(b=>b.date<a.date&&b.date>=plus(a.date,-28)&&sport(b)===sport(a));
 const todayPlans=S.plans.filter(p=>p.date===a.date&&!resting(p));
 const impact=effectForActivity(a);
 const delta=volume?.hasTime&&!a.match?.applied?Math.round(a.minutes-volume.minutes):null;
 const rep=linked&&(a.club||S.clubChoices?.[a.date]?.activityId===a.id)&&completion(S,linked).replacements.findIndex(r=>r?.date===a.date);
 const compare=Number.isInteger(rep)&&rep>=0?`<p>Sykeklubi korvaa osuuden · ${fmt(linked.date)} · ${E(planParts(linked)[rep])}</p>`:linked?`<p>${E(fmt(linked.date))} · ${E(linked.name)}</p>${delta!==null?`<small>Arvio ${duration(volume.minutes)} · ${delta?duration(Math.abs(delta))+(delta>0?' enemmän':' vähemmän'):'Kesto vastasi arviota'}</small>`:''}`:
  `<p>${impact?.impacts.length?'Harjoitus kerryttää viikkotavoitteita. Voit halutessasi yhdistää sen myös yksittäiseen ohjelmatreeniin.':todayPlans.length?'Samalle päivälle suunniteltu harjoitus · '+E(todayPlans.map(p=>p.name).join(', ')):'Harjoitus on mukana viikon kokonaismäärässä.'}</p>`;
 const others=past.length?`<p>Edelliset 28 päivää · ${past.length} saman lajin treeniä. Keskikesto ${duration(sum(past,'minutes')/past.length)}.</p>`:'';
 const zones=a.zones?.some(n=>n>0)?`<h3>Sykealueet${a.manualZones?' · oma merkintä':''}</h3><div class="zone-list">${a.zones.map((v,i)=>`<span>Z${i+1}<b>${num(v)} min</b></span>`).join('')}</div>`:'';
 modal(`<div class="eyebrow">${E(sport(a))} · ${E(a.source)}${a.via==='Intervals.icu'?' / Intervals.icu':''} · ${full(a.date)}</div><h2>${E(a.name)}</h2>
 ${metrics([['clock','Kesto',duration(a.minutes)],['route','Matka',num(a.km)+' km'],['mountain','Nousu',num(a.up)+' m'],['heart','Keskisyke',a.hr?Math.round(a.hr)+' bpm':'–']])}
 ${a.km&&/juoks|run|kävel|walk|vaellus|hike/i.test(a.sport)?'<p>Keskivauhti <b>'+pace(a.minutes,a.km)+'</b></p>':''}
 ${a.rpe?'<p>Rasitus '+a.rpe+'/10</p>':''}${zones}
 ${a.trainingNote?'<p>'+E(a.trainingNote)+'</p>':''}${elevationSection(a)}${effectDetail(a,impact)}${matchDetail(a)}
 <section class="soft"><h3>Vertailu ohjelmaan</h3>${compare}${others}
 ${button(linked?'Täydennä':'Täydennä ja yhdistä','fill:'+a.id,'quiet')}</section>
 <div class="analysis"><h3>${icon('spark')} AI-analyysi</h3>
 ${a.insight?`<small>${new Date(a.insight.at).toLocaleString('fi-FI')}</small>${a.insight.stale?'<p class="msg">Treeniä on muutettu analyysin jälkeen.</p>':''}<p class="prose">${E(a.insight.text)}</p>`:'<p class="muted">Saat arvion tästä treenistä, saman lajin aiemmista suorituksista ja lähiohjelmasta.</p>'}
 <small>Analyysi käyttää OpenAI API -avaintasi ja tallentuu tähän treeniin.</small>
 <div class="actions">${S.services.OPENAI_API_KEY?button(a.insight?'Päivitä analyysi':'Analysoi treeni','analyze:'+a.id,'','spark'):button('Lisää OpenAI-avain','tab5','quiet')}
 ${button('Kysy valmentajalta','discuss:'+a.id,'quiet','chat')}</div></div>`);
}
function activity(a){
 aid=a?.id;
 const inputs=!a||a.source==='Oma';
 const options=[...S.plans].filter(p=>!resting(p)).sort((p,q)=>Math.abs(diff(p.date,a?.date||S.today))-Math.abs(diff(q.date,a?.date||S.today)));
 modal(`<h2>${E(a?.name||'Kirjaa treeni')}</h2>
 ${inputs?field('Nimi','nm',a?.name)+`<div class="grid2">${field('Päivä','dt',a?.date||S.today,'date')}<label>Laji<select id="sp">${['Juoksu','Polkujuoksu','Hiihto','Pyöräily','Voima','Seiväshyppy','Kävely','Uinti','Muu'].map(x=>opt(x,x,a?.sport)).join('')}</select></label>
 ${field('Kesto (min)','mins',a?.minutes,'number')+field('Matka (km)','km',a?.km,'number')+field('Nousu (m)','up',a?.up,'number')+field('Keskisyke','hr',a?.hr||'','number')}</div>`:''}
 <label>Mitä teit? (valinnainen)<textarea id="trainingNote" rows="2" maxlength="400" placeholder="Esim. Sykeklubi, 6 × 800 m ja keskivartalo">${E(a?.trainingNote)}</textarea></label>
 <small>Oma kuvaus auttaa AI-valmentajaa tunnistamaan osuudet. Kirjaa tähän vain treenin sisältö. ${reviewing?'Tarkistustilassa tallennus ei käynnistä AI-arviota.':''}</small>
 <label>Oma yhdistys (valinnainen)<select id="plan"><option value="">${S.agent?.enabled?'Anna AI:n yhdistää':'Ei omaa yhdistystä'}</option>${options.map(p=>opt(p.id,fmt(p.date)+' · '+p.name,a?.plan)).join('')}</select></label>
 ${field('Koettu rasitus 1–10 (valinnainen)','rpe',a?.rpe||'','number')}
 <details><summary>Sykealueajat minuutteina</summary><div class="zone-list">${Array.from({length:5},(_,i)=>field('Z'+(i+1),'zone'+i,a?.zones?.[i]??'','number')).join('')}</div></details>
 <label><input type="checkbox" id="isc" ${a?.club?'checked':''}> Sykeklubin harjoitus</label>
 <small>${S.agent?.enabled?'AI arvioi vastaavuuden myös eri päivänä tehtyyn harjoitukseen.':'Voit valita korvattavan osuuden etusivun viikkonäkymässä.'}</small>
 <label><input type="checkbox" id="isq" ${a?.quality?'checked':''}> Juoksun tehoharjoitus</label>${button('Tallenna','saveAct','','check')}`);
}
function edit(p){
 pid=p.id;
 const last=S.activities.find(a=>a.date<=S.today&&diff(p.date,a.date)>=0&&diff(p.date,a.date)<=2&&effortProfile(a).hard);
 const ease=!!last&&/VK|vedot|reipas/i.test(p.title)&&!p.status;
 modal(`<div class="eyebrow">Simpanen · ${fmt(p.date)}</div><h2>${E(p.name)}</h2>
 <details open><summary>Alkuperäinen harjoitus</summary><p>${E(p.title)}</p><small>${E(p.notes)}</small></details>
 ${movementLinks([p.name,p.title,p.notes].join(' '))}
 ${p.status?'<p class="tag">'+E(p.status)+'</p>':''}
 <section class="soft"><h3>Valmentajan ehdotus</h3><p id="reason">${E(ease?'Harjoitus ”'+last.name+'” vaikuttaa kuormittavalta. Harkitse seuraavan tehotreenin vaihtamista kevyeen.':'Voit muuttaa päivää ja sisältöä toteumien perusteella.')}</p>${button('Analysoi OpenAI:lla','ai','quiet','spark')}</section>
 ${field('Harjoitus','nm',ease?'Kevyt juoksu':p.name)}
 <div class="grid2">${field('Päivä','dt',p.date,'date')}<label>Laji<select id="sp">${Object.entries({Run:'Juoksu',Walk:'Kävely',Hike:'Vaellus',Ride:'Pyöräily',NordicSki:'Hiihto',WeightTraining:'Voimaharjoittelu'}).map(([v,x])=>opt(v,x,p.sport||(/^lihaskunto|^voima/i.test(p.name)?'WeightTraining':'Run'))).join('')}</select></label></div>
 <label>Kelloon lähetettävät vaiheet<textarea id="steps" placeholder="- Kevyt juoksu 45m">${E(ease?'- Kevyt juoksu 40m':draft(p))}</textarea></label>
 <small>Tarkista kesto, vetojen määrä ja palautukset. Aikahaarukoista käytetään lyhyempää vaihtoehtoa. Täydennä tyhjät vaiheet tarvittaessa.</small>
 <div class="actions">${button('Hyväksy','accept','quiet')}${button('Hyväksy ja lähetä','send','','watch')}${p.published?button('Poista Intervals.icu-kalenterista','confirm:withdraw','text-btn danger'):''}</div>`);
}
const prompts=['Miten tämä viikko vertautuu suunnitelmaan?','Mitä muuttaisit seuraavassa treenissä?','Miten viimeiset neljä viikkoa ovat sujuneet?'];
function coach(){
 const messages=S.chat||[];
 return pageTitle('Valmentaja','Keskustele harjoittelustasi ja seuraavista treeneistä.',false)+trainerStrip()+(agentAdvice()?'<div class="coach-link">'+button('Avaa sovellettu ohjelma','coachPlan','quiet','calendar')+'</div>':'')+`
 <section class="panel chat">
 <div class="panel-head"><h2>${icon('spark',22)} Treenikeskustelu</h2>${messages.length?button('Tyhjennä','confirm:clearChat','text-btn'):''}</div>
 <div id="messages" role="log">${messages.map(m=>`<article class="bubble ${m.role==='user'?'user':''}"><p class="prose">${E(m.content)}</p>${m.sources?'<small>'+E(m.sources.join(' · '))+'</small>':''}</article>`).join('')||
 '<article class="bubble">Voin verrata toteutuneita treenejä Simpasen ohjelmaan ja Sykeklubiin tai auttaa suunnittelemaan seuraavan viikon. Mitä haluaisit tietää?</article>'}
 ${asking?`<article class="bubble user">${E(chatDraft)}</article><p role="status">Valmentaja tutkii treenejä…</p>`:''}</div>
 <div class="composer">
 <div class="actions">${prompts.map((p,i)=>button(p,'prompt:'+i,'quiet')).join('')}</div>
 <label><textarea id="question" rows="2" maxlength="1200" aria-label="Kysymys valmentajalle" placeholder="Kysy harjoittelustasi…" ${asking?'disabled':''}>${asking?'':E(chatDraft)}</textarea></label>
 <div class="between"><small>Käyttää OpenAI API -avaintasi. Kysymys, viime viestit ja tarvittavat treenitiedot lähetetään analysoitaviksi. Keskustelusta säilyy 30 viestiä.</small>
 ${S.services.OPENAI_API_KEY?button(asking?'Odota…':'Lähetä','ask','','send'):button('Lisää avain','tab5','quiet')}</div></div></section>`;
}

function go(n){
 if(tab===3&&raceDirty&&!validRace(readRace())&&!confirm('Keskeneräisiä arvoja ei voida säilyttää. Poistutaanko näkymästä?'))return;
 if($('modal').open)$('modal').close();
 tab=n;render();globalThis.scrollTo?.(0,0);
}
function showRecords(){
 progressTab=0;limit=24;term=sportFilter='';filter='all';go(1);
}
function showDay(end){
 const start=plus(end,1-chartDays/7);
 const plans=S.plans.filter(p=>p.date>=start&&p.date<=end);
 const acts=recent(chartDays/7,end);
 modal(`<h2>${start===end?full(end):short(start)+' – '+full(end)}</h2>
 <h3>Suunnitelma · ${duration(sum(plans.filter(p=>!resting(p)).map(plannedVolume),'minutes'))} <small>Vain tiedossa olevat kestot</small></h3>
 ${plans.map(p=>button(fmt(p.date)+' · '+p.name,'edit:'+p.id,'text-btn')).join('')||empty('Ei suunniteltuja treenejä.')}
 <h3>Toteuma · ${duration(sum(acts,'minutes'))}</h3>${acts.map(a=>activityRow(a,true)).join('')||empty('Ei kirjattuja treenejä.') }`);
}
function requireNew(){
 if(!S.coach)throw Error('Päivitä sivu.');
}
async function refresh(){
 if(refreshing)return;
 refreshing=true;
 const before=new Set(S.activities.map(a=>a.id));
 const buttons=[...(document.querySelectorAll?.('button[data-action="sync"]')||[])];
 buttons.forEach(b=>{b.disabled=true;b.innerHTML=icon('refresh')+'Haetaan…'});
 try{
  let error;
  if(S.services.GARMIN_API_KEY)try{await api('sync',{})}catch(e){error=e}
  refreshing=false;
  if(tab===1&&progressTab===0&&!error){term=sportFilter='';filter='all';limit=24}
  await load();
  const added=S.activities.filter(a=>!before.has(a.id));
  if(error)notify(error.message,true);
  else if(!S.services.GARMIN_API_KEY)notify('Paikalliset tiedot päivitetty. Lisää Garmin-avain asetuksissa.',true);
  else notify(added.length?'Uusia treenejä '+added.length+' · '+added[0].name:(S.usingIntervals?'Intervals.icu':'Garmin')+' päivitetty. Ei uusia treenejä.',true);
 }finally{refreshing=false;buttons.forEach(b=>{b.disabled=false;b.innerHTML=icon('refresh')+'Päivitä'})}
}
async function handle(cmd){
 const [op,id]=cmd.split(':');
 if(op.startsWith('pb'))return bestCommand(op,id);
 if(op==='logout')return logout();
 if(!S&&op==='tab0')return location.assign('/');
 if(op==='morning')return location.assign('/?aamu=1');
 if(op==='garminOnly')return refreshMorningGarmin();
 if(op==='activityCheck')return checkMorningActivities();
 if(op==='garminTransfer')return transferMorningGarmin();
 if(op==='deviceOn'||op==='deviceOff')return setMorningDevice(op==='deviceOn');
 if(op==='calendarCheck'){
  const result=await api('calendarCheck');
  if($('calendarResult'))$('calendarResult').textContent='Yhteys toimii. Kalenterissa on '+result.events+' merkintää tarkistusjaksolla. Kalenteria ei muutettu.';
  return;
 }
 if(['effectInfo','effectConfirm','editEffects','saveEffects','resetEffects'].includes(op))return effectCommand(op,id,cmd.split(':')[2]);
 if(/^(trainer|match|coachPlan|agentDay)/.test(op))return trainerCommand(op,id);
 if(op==='splitView'){splitView=!splitView;return render()}
 if(op==='selectMap')return selectMap(id);
 if(op==='programProgress'||op==='mobileProgress'){progressTab=3;return go(1)}
 if(op==='quickAsk'){
  if(asking)throw Error('Odota, kunnes valmentaja on vastannut.');
  chatDraft=val('quickQuestion').trim();quickQuestion='';go(4);
  if(chatDraft&&S.services.OPENAI_API_KEY)return handle('ask');
  $('question').focus();return;
 }
 if(op==='tab0'){offset=0;selectedDate=''} 
 if(op.startsWith('tab'))return go(Number(op.slice(3)));
 if(op==='club')return openClub(id);
 if(op==='saveClub')return saveClubChoice(id);
 if(op==='focusDay')return focusDay(id);
 if(op==='weeklyQuestion'){
  if(asking)throw Error('Odota, kunnes valmentaja on vastannut.');
  chatDraft='Suunnittele '+full(id)+' alkava viikko. Mitä Simpasen osuuksia voin korvata maanantain tai torstain Sykeklubilla? Huomioi tehdyt osuudet, ydintreenit, lepo ja sunnuntain voima.';
  return go(4);
 }
 if(op==='records'){ $('notice').innerHTML='';return showRecords() }
 if(op==='progress'){progressTab=Number(id);selectedWeek='';return render()}
 if(op==='weekly'){
  progressTab=1;selectedWeek=id;go(1);
  const el=$('week-'+id);el.open=true;el.scrollIntoView({block:'start'});return;
 }
 if(op==='more'){limit+=24;$('records').innerHTML=records();return}
 if(op==='offset'){selectedDate='';offset=Number(id);return render()}
 if(op==='src'){source=Number(id)?'Sykeklubi':'Simpanen';return render()}
 if(op==='now'){currentWeeks();return render()}
 if(op==='clubDay'){
  const pos=clubPosition(id);source='Sykeklubi';period=pos.period;cweek=pos.index;return go(2);
 }
 if(op==='day')return showDay(id);
 if(op==='edit')return edit(planById(id));
 if(op==='act')return detail(activityById(id));
 if(op==='elevation')return openElevation(id);
 if(op==='add'||op==='fill')return activity(activityById(id));
 if(op==='sync')return refresh();
 if(op==='confirm'){
  const t={sendAll:'Lähetetäänkö kaikki tulevat, lähetysvalmiit treenit?',sendChanged:'Lähetetäänkö hyväksytyt muutokset?',exportProgram:'Viedäänkö kaikki 25 viikkoa Intervals.icu-kalenteriin?',withdraw:'Poistetaanko harjoitus Intervals.icu-kalenterista?',clearChat:'Poistetaanko keskusteluhistoria?'};
  if(confirm(t[id]))return handle(id);
  return;
 }

 if(op==='previewSend'){
  const p=planById(id);
  modal('<h2>Lähetä treeni kelloon</h2><h3>'+E(p.name)+'</h3><small>'+full(p.date)+'</small><p class="prose soft">'+E(draft(p))+'</p><p>Treeni viedään Intervals.icu-kalenteriin. Tarkista siirto kelloon Garmin Connectista.</p><div class="actions">'+button('Muokkaa','edit:'+id,'quiet')+button('Lähetä treeni kelloon','sendOne:'+id,'','watch')+'</div>');
  return;
 }

 if(op==='prompt'&&!asking){chatDraft=prompts[Number(id)];$('question').value=chatDraft;$('question').focus();return}
 if(op==='discuss'){
  if(asking)throw Error('Odota, kunnes valmentaja on vastannut.');
  const a=activityById(id);
  chatDraft='Miten '+full(a.date)+' tekemäni '+sport(a).toLowerCase()+' ('+duration(a.minutes)+') vaikuttaa seuraavaan harjoitukseen?';
  return go(4);
 }
 if(op==='ask'){
  if(asking)return;
  requireNew();
  chatDraft=val('question').trim();
  if(!chatDraft)throw Error('Kirjoita kysymys tai valitse yksi ehdotuksista.');
  asking=true;render();
  try{await api('chat',{question:chatDraft,mode});chatDraft='';asking=false;await load()}
  finally{asking=false;if(tab===4)render()}
  return;
 }
 if(op==='latestAnalysis'){
  requireNew();
  if(!S.services.GARMIN_API_KEY||!S.services.OPENAI_API_KEY)throw Error('Lisää Garmin- ja OpenAI-avaimet asetuksissa.');
  if(!confirm('Haetaanko uusin Garmin-treeni ja analysoidaanko se omalla OpenAI API -avaimellasi?'))return;
  const r=await api('latestAnalysis',{});
  await load();
  detail(activityById(r.activity.id));
  if(r.error)$('err').textContent=r.error;
  return;
 }
 if(op==='analyze'){
  requireNew();
  const rev=revision;
  await api('analysis',{id});await load();
  if(revision===rev&&$('modal').open){detail(activityById(id));$('editor').querySelector('.analysis').scrollIntoView({block:'nearest'})}
  else notify('Analyysi tallennettu treeniin.',true);
  return;
 }
 if(op==='station')return jumpStation(Number(id));
 if(op==='toStages'){$('raceIntro').closest('section').scrollIntoView({block:'start'});return}
 if(op==='raceCoach'){
  if(asking)throw Error('Odota, kunnes valmentaja on vastannut.');
  if(raceDirty||!S.race)throw Error('Tallenna kisasuunnitelma ennen kuin kysyt siitä valmentajalta.');
  chatDraft='Tarkista tallennettu kisasuunnitelmani. Mitkä etapit ja aikarajat vaativat eniten huomiota?';
  return go(4);
 }
 if(op==='print')return globalThis.print();
 if(op==='distribute'){
  const r=readRace(),moving=distribute(r.target,r.breaks);
  if(!validRace({...r,moving}))throw Error('Tarkista tavoiteaika ja taukojen kestot.');
  moving.forEach((v,i)=>$('r-leg'+i).value=v);return updateRace();
 }
 if(op==='raceSave'){
  requireNew();const r=readRace();
  if(!validRace(r))throw Error('Tarkista ajat, etapit ja tauot.');
  await api('race',r);S.race=r;
  if(tab===3&&JSON.stringify(readRace())===JSON.stringify(r)){
   raceDirty=false;$('raceState').textContent='Suunnitelma tallennettu';
   $('raceIntro').textContent='Laskentamatka 168,7 km · Nousua 2 436 m · Aikaraja 36 h.';showMapClock();
  }
  notify('Kisasuunnitelma tallennettu.');return;
 }
if(op==='exportProgram'){
 if(!S.programExport)throw Error('Käynnistä Treeni uudelleen päivitetystä kansiosta.');
 const r=await api(op,{});
 await load();
 modal('<h2>Simpasen ohjelman vienti</h2><p>'+r.verified+' / '+r.sent+' merkintää varmennettu Intervals.icu-kalenterissa.</p><p>'+E(r.first)+' – '+E(r.last)+'</p>'+(r.missing.length?'<h3>Kalenterista puuttuvia merkintöjä</h3><ul>'+r.missing.map(m=>'<li>'+E(m)+'</li>').join('')+'</ul>':'')+'<p><a href="https://intervals.icu/" target="_blank" rel="noopener">Avaa Intervals.icu-kalenteri</a></p>');
 return;
}
if(['sendOne','sendAll','sendChanged'].includes(op)){
 let r;
 if(!S.watchSending){
  if(op!=='sendOne')throw Error('Käynnistä Treeni uudelleen päivitetystä kansiosta, jotta joukkolähetys toimii.');
  const p=S.plans.find(plan=>plan.id===id);
  if(!p||!draft(p))throw Error('Täydennä harjoituksen vaiheet ennen lähetystä.');
  await api('approve',{id:p.id,date:p.date,name:p.name,sport:p.sport||'Run',steps:draft(p),send:true});
  r={sent:1,skipped:[]};
 }else{
  r=await api(op,{id});
 }
 await load();
 modal('<h2>Lähetys kelloon</h2><p>'+r.sent+' treeniä lähetetty Intervals.icu:hun.</p><p>Varmista kelloon siirtyminen Garmin Connectin synkronoinnin jälkeen.</p>'+(r.skipped.length?'<h3>Täydennä vaiheet ennen lähetystä</h3>'+r.skipped.map(p=>card(E(fmt(p.date))+' · '+E(p.name)+' '+button('Avaa','edit:'+p.id,'quiet'))).join(''):''));
 return;
}

 if(op==='ai'){
  const rev=revision,a=await api('ai',{id:pid,mode});
  if(revision===rev&&$('modal').open){
   $('reason').textContent=a.reason;$('nm').value=a.name;$('steps').value=a.steps||'';$('dt').value=a.date
  }
  return;
 }
 let result;
 if(op==='start')await api('start',{date:val('start')});

 else if(op==='withdraw')await api('withdraw',{id:pid});
 else if(op==='clearChat')await api('clearChat',{});
 else if(op==='saveAct'){
  if($('mins')&&!Number(val('mins')))throw Error('Anna harjoituksen kesto minuutteina.');
  result=await api('activity',{id:aid,trainingNote:val('trainingNote'),zones:Array.from({length:5},(_,i)=>val('zone'+i)),plan:val('plan'),name:val('nm'),sport:val('sp'),date:val('dt'),minutes:val('mins'),km:val('km'),up:val('up'),hr:val('hr'),rpe:val('rpe'),club:$('isc').checked,quality:$('isq').checked});
 }
 else if(op==='accept'||op==='send')await api('approve',{id:pid,name:val('nm'),date:val('dt'),sport:val('sp'),steps:val('steps'),send:op==='send'});
 else return;
 await load(op==='start');$('modal').close();
 if(result?.id)return detail(activityById(result.id));
 notify(op==='send'?'Lähetetty Intervals.icu-palveluun. Synkronoi Enduro 3.':op==='clearChat'?'Keskustelu tyhjennetty.':'Tallennettu.');
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.part)return togglePart(b);
 if(b.className==='close'){$('modal').close();return}
 if(!b.dataset.action)return;
 const html=b.innerHTML;
 if($('modal').open)$('err').textContent='';
 b.disabled=true;
 if(/^(analyze|latestAnalysis|ai|send|confirm:send|confirm:export|raceSave)/.test(b.dataset.action)){
  b.innerHTML=icon('refresh')+(/^(analyze|latestAnalysis|ai)/.test(b.dataset.action)?'Analysoidaan…':'Odota…');
  b.setAttribute('aria-busy','true');
 }
 try{await handle(b.dataset.action)}
 catch(err){if($('modal').open)$('err').textContent=err.message;else notify(err.message)}
 finally{b.disabled=false;b.removeAttribute('aria-busy');b.innerHTML=html}
});
// Discard private profile data when the dialog is closed (also on Escape).
$('modal').addEventListener?.('close',()=>{if(!$('modal').open){revision++;$('editor').innerHTML=''}});
document.addEventListener('input',e=>{
 const id=e.target.id;
 if(id==='search'){term=e.target.value;limit=24;$('records').innerHTML=records()}
 if(id==='quickQuestion')quickQuestion=e.target.value;
 if(id==='question')chatDraft=e.target.value;
 if(id.startsWith('r-'))updateRace();
});
document.addEventListener('keydown',e=>{
 if(e.target.id==='quickQuestion'&&e.key==='Enter'&&!e.isComposing)document.querySelector('[data-action="quickAsk"]')?.click();
 if(e.target.id==='question'&&e.key==='Enter'&&(e.ctrlKey||e.metaKey))document.querySelector('[data-action="ask"]')?.click();
});
document.addEventListener('change',e=>{
 if(e.target.dataset.attend)return setAttendance(e.target);
 if(e.target.id==='clubTarget'){
  const selection=e.target.selectedOptions[0];
  $('chosenTarget').hidden=!selection.value;
  $('chosenTarget').textContent=selection.value?selection.textContent:'';
  return;
 }
 if(e.target.id==='clubStatus'){$('clubReplacement').hidden=['skip','open'].includes(e.target.value);return}
 const v=Number(e.target.value);
 switch(e.target.id){
  case 'week':week=v;break;
  case 'period':period=v;cweek=0;break;
  case 'cweek':cweek=v;break;
  case 'mode':mode=v;break;
  case 'station':jumpStation(v);return;
  case 'chart-days':chartDays=v;break;
  case 'filter':filter=e.target.value;limit=24;break;
  case 'sportFilter':sportFilter=e.target.value;limit=24;break;
  default:return;
 }
 render();
});
if(globalThis.addEventListener)globalThis.addEventListener('beforeunload',event=>{
 if(raceDirty){event.preventDefault();event.returnValue=''}
});
boot();
setInterval(()=>{
 if(entered&&!document.hidden&&!$('modal').open&&document.activeElement?.id!=='quickQuestion'&&tab===0&&!refreshing&&!pendingAttendance&&!pendingTicks)load().catch(e=>notify(e.message));
},60000);
