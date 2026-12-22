function helsinkiTime(iso){
 return iso?new Date(iso).toLocaleString('fi-FI',{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Helsinki'}):'ei vielä';
}
function morningSettings(){
 const m=S.morning||{},ios=/iPhone|iPad|iPod/.test(navigator.userAgent);
 const install=ios&&!navigator.standalone&&!matchMedia('(display-mode: standalone)').matches;
 const supported='serviceWorker' in navigator&&'PushManager' in globalThis&&'Notification' in globalThis;
 return card(`<h2>Aamukooste</h2><p>Klo 8 Suomen aikaa. Ilmoitus avaa yksityisen koosteen. Treenitiedot näkyvät vasta kirjautuneena.</p>
 <p class="muted">Viimeisin aamuhaku · ${E(helsinkiTime(m.last?.at))}${m.last?.failed?' · Tarkista yhteydet':''}</p>
 <p>Ilmoituksia vastaanottavia laitteita · ${m.devices||0}</p>
 ${m.notice?.failed?'<p class="msg">Kaikkia ilmoituksia ei voitu lähettää. Kokeile tilausta uudelleen.</p>':''}
 <div class="actions">${button('Avaa aamukooste','morning','quiet')}</div>
 ${install?'<p>Valitse Safarissa Jaa → Lisää Koti-valikkoon. Avaa Treeni sen kuvakkeesta ja ota ilmoitukset käyttöön täällä.</p>':
 !supported?'<p>Tämä selain ei tue ilmoituksia.</p>':!m.publicKey?'<p>Ilmoitusavain puuttuu palvelimelta.</p>':
 `<p>Saat heti yhden testi-ilmoituksen. Voit poistaa tilauksen tällä laitteella.</p>
 <div class="actions">${button('Ota ilmoitukset käyttöön','deviceOn')}${button('Poista tältä laitteelta','deviceOff','quiet')}</div>`}`);
}
async function setMorningDevice(enable){
 if(enable&&await Notification.requestPermission()!=='granted')throw Error('Salli Treenin ilmoitukset laitteen asetuksissa.');
 await navigator.serviceWorker.register('/sw.js');
 const reg=await navigator.serviceWorker.ready;
 let sub=await reg.pushManager.getSubscription();
 const existed=!!sub;
 if(enable&&!sub){
  const key=S.morning.publicKey.replace(/-/g,'+').replace(/_/g,'/');
  sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(atob(key),c=>c.charCodeAt(0))});
 }
 if(!sub)return notify('Tällä laitteella ei ole tilausta.');
 try{
  const result=await api(enable?'subscribe':'unsubscribe',{endpoint:sub.endpoint});
  S.morning.devices=result.devices;
 }catch(e){if(!existed)await sub.unsubscribe().catch(()=>{});throw e}
 if(!enable)await sub.unsubscribe();
 render();notify(enable?'Tilattu. Tarkista testi-ilmoitus.':'Tilaus poistettu tältä laitteelta.');
}
function periodRow(label,p){
 if(!p||(!p.covered&&!p.count))return `<tr><th>${E(label)}</th><td colspan="3">Ei vertailutietoa</td></tr>`;
 return `<tr><th>${E(label)}<small>${E(p.source)}${p.covered?'':' · vajaa'}</small></th><td>${duration(p.minutes)}</td><td>${num(p.runKm)} km</td><td>${p.missingUp?'–':num(p.up)+' m'}</td></tr>`;
}
function morningPage(b){
 const {today,week,advice,periods,program}=b;
 const actual=b.recent?.filter(a=>a.date===today)||[];
 const plans=b.simpanen.filter(p=>p.date===today);
 const next=b.simpanen.find(p=>p.date>today&&p.core&&!p.rest&&!p.checked?.every(Boolean));
 const nextRule=b.effects?.recommendations.find(r=>r.priority&&r.date===next?.date);
 const remaining=plans.flatMap(p=>p.parts.filter((_,i)=>!p.checked?.[i]));
 const club=b.sykeklubi.find(c=>c.date===today);
 const suggestion=b.effects?.recommendations.find(r=>r.date===today);
 const plan=remaining.join(' + ')||(!plans.length?'Ei ohjelmaa tälle päivälle':plans.every(p=>p.rest)?'Lepopäivä':'Päivän osuudet on jo tehty');
 const via=b.garmin.status==='intervals'?b.garmin.intervals:null;
 const failed=b.garmin.status==='failed'||!!via?.skipped;
 const imported=!via&&b.garmin.transfer?.at>(b.garmin.intervals?.at||'')&&b.garmin.transfer.at>(b.lastGarminSync||'')?b.garmin.transfer.at:null;
 const job=b.garmin.morning;
 const main=failed?(actual.length?'Harjoitus kirjattu':'Tarkista päivän suoritukset'):advice?.title||suggestion?.title||(actual.length?'Harjoitus kirjattu':plan);
 const reason=advice?.reason||suggestion?.reason||'';
 const adjustment=!failed&&b.adjustments?.find(r=>r.date>today);
 const recorded=week.recorded;
 const rule=advice?.priority?advice:suggestion?.priority?suggestion:null;
 const showPlan=remaining.length&&main!==plan&&!actual.length&&!rule;
 const suggested=club&&!club.replacement&&!['väliin','tehty'].includes(club.attendance)
  ?(advice?.comparison?.covers||[]).map(c=>b.simpanen.find(p=>p.id===c.plan)?.parts[c.part]).filter(Boolean):[];
 const corresponding=suggested.length?suggested.join(' + '):club?.suggestedPart?.text;
 const clubNotes=club?.replacement?'Korvaa osuuden ”'+club.replacement+'”.':
  corresponding&&club&&!['väliin','tehty'].includes(club.attendance)?'Mahdollinen vastaava osuus · '+corresponding:'';
 const stamp=b.garmin.checkedToday?'Garmin päivitetty':'Viimeisin onnistunut Garmin-haku pilvestä';
 const observations=(b.recent||[]).filter(a=>a.garmin).map(a=>{
  const own=purposeLabel(a.manualEffects);
  const detail=(own&&!a.phases?.length?'<p>'+E(own)+'</p>':'')+fxPhases(a.phases)+garminEvidence({...a,effects:a.manualEffects});
  return detail?'<div><b>'+E(fmt(a.date)+' · '+sport(a)+' · '+duration(a.minutes))+'</b>'+detail+'</div>':'';
 }).filter(Boolean);
 const bar=b.effects?.metrics.filter(m=>m.percent!=null||effectHint(m)||m.value&&['coordination','jumps','core'].includes(m.key)).map(m=>`<li><span>${E(m.name)}${effectHint(m)?'<small style="display:block">'+E(effectHint(m))+'</small>':''}</span>${m.percent==null?'<span></span>':`<progress max="100" value="${Math.max(0,Math.min(m.percent,100))}"></progress>`}<b>${!m.target&&m.unit==='krt'?(m.estimated?'≈ ':'')+effectAmount(m.value,m.unit):effectPct(m)}</b></li>`).join('');
 return `<article class="am-view"><div class="am-heading"><span>Aamukooste · ${E(full(today))}</span><a href="/">Päiväkirjaan →</a></div>
 <section class="am-today"><div>${E(failed?'Tallennetut tiedot':rule?'Suositus':advice?'AI-valmentaja':suggestion?'Suositus':'Päivän ohjelma')}</div>
 ${actual.length?`<p>Jo tehty tänään · ${E(actual.map(a=>sport(a)+' '+duration(a.minutes)+(a.km?' · '+String(a.km).replace('.',',')+' km':'')+(a.up?' · '+a.up+' m nousua':'')).join(' + '))}</p>`:''}
 <h1>${E(main)}</h1>${failed?(via?`<p role="status">Osa suorituksista jäi vahvistamatta (${via.skipped}). Tarkista kirjaukset ennen harjoittelua.</p>`:imported?`<details><summary>Suora pilvihaku epäonnistui</summary><p>${E(b.garmin.error)}</p></details>`:`<p role="status">${E(b.garmin.error)} Uusimmat treenit voivat puuttua. Älä toista jo tehtyä harjoitusta.</p>`):reason?`<p>${E(reason)}</p>`:''}
 ${advice?.change&&advice.change!==reason?`<p>${E(advice.change)}</p>`:''}
 ${showPlan?`<p><b>Simpasen ohjelma</b> · ${E(plan)}</p>`:''}
 ${club?`<p>Sykeklubi · ${E(club.attendance)} · ${E(club.description||'sisältö avoin')}</p>`:''}
 ${rule?.alternative&&club&&!failed?`<p>Ilman klubia · ${E(rule.alternative)}</p>`:clubNotes?`<p>${E(clubNotes)} ${E(advice?.comparison?.explanation||'')}</p>`:''}
 ${imported?`<p><b>Garmin Windowsin kautta · ${E(helsinkiTime(imported))}</b></p>`:''}
 ${via?`<p><b>Garmin Intervals.icu-palvelun kautta · ${E(helsinkiTime(via.at))}</b></p>
 <small>Uusin välitetty suoritus ${E(full(via.latest))}. Suora Garmin-haku ei onnistunut.</small>`:
 `<small>${stamp} ${E(helsinkiTime(b.lastGarminSync))}${b.garmin.checkedToday?'':' · Tiedot voivat olla puutteellisia.'}</small>`}
 ${b.garmin.status==='disabled'?'':`<footer class="am-sync">${button('Päivitä harjoitukset','garminOnly','quiet','refresh')}<small id="amSyncStatus" role="status">Haku ei käynnistä AI-valmentajaa.</small></footer>`}</section>
 <details class="panel inset am-transfer"><summary>Harjoitusten pilviyhteys</summary>
 <p>Viimeisin suora Garmin-haku · ${E(helsinkiTime(b.lastGarminSync))}</p>
 ${job?`<p>Automaattinen aamuhaku · ${E(helsinkiTime(job.at))} · ${job.synced?E(job.source||'Garmin'):'tiedot voivat olla puutteellisia'}</p>`:''}
 ${b.garmin.error?`<p>${E(b.garmin.error)}</p>`:''}
 ${b.garmin.intervals?`<p>Intervals.icu · ${E(helsinkiTime(b.garmin.intervals.at))} · ${b.garmin.intervals.count} Garmin-suoritusta · lisätty ${b.garmin.intervals.added}</p>`:''}
 ${b.garmin.intervalsError?`<p>${E(b.garmin.intervalsError)}</p>`:''}
 ${b.garmin.hasIntervals?`
 <p>Vertaa Intervals.icu-palvelun viimeisten 28 päivän suorituksia päiväkirjaan. Tarkistus ei muuta tietoja.</p>
 ${button('Tarkista Intervals.icu','activityCheck','quiet')}
 <p role="status" id="amActivityCheck"></p>`:''}</details>
 ${b.garmin.status==='disabled'?'':`<details class="panel inset am-transfer"><summary>Tuo Garmin-harjoitukset Windowsista</summary>
 <p>Suorita tietokoneella Garmin-pilveen.cmd. Valitse data-kansion uusin .garminsync-tiedosto 30 minuutin kuluessa. Viimeisen seitsemän päivän puuttuvat harjoitukset lisätään. Aiemmat kirjaukset säilyvät.</p>
 <label>Salattu Garmin-tiedosto<input type="file" id="amPacket" accept=".garminsync"></label>
 ${button('Tuo puuttuvat harjoitukset','garminTransfer','quiet')}
 <p role="status" id="amImportStatus"></p></details>`}
 <section class="panel inset"><h2>Viikko ${b.weekNumber} · ${E(weekPhaseText(b))}</h2>
 <p>${recorded?`Kirjattu ${recorded.count} ${recorded.count===1?'harjoitus':'harjoitusta'} · ${duration(recorded.minutes)} · juoksua ${num(recorded.runKm)} km · ${recorded.missingUp?'nousutiedot vajaat':'nousua '+num(recorded.up)+' m'}`:'Ei luotettavaa toteumatietoa.'}</p>
 <p>Ohjelmasta valmiina ${week.completed??'–'} / ${week.planned}${week.plannedMinutes?' · aikatavoite '+(week.partialDuration?'vähintään ':'')+duration(week.plannedMinutes):''}</p>
  ${bar?`<ul class="am-bars">${bar}</ul><small>Oma merkintä on ensisijainen ohjelman toteumassa. ≈ on arvio.</small>${fxWeeklyHeartRate(b.effects?.physiology)}`:''}
 ${observations.length?'<details class="am-observations"><summary>Garmin-havainnot · viimeiset 7 päivää</summary>'+observations.join('')+'</details>':''}
 ${adjustment?`<p><b>${E(fmt(adjustment.date))} · ${E(adjustment.title)}</b><br>Simpanen · ${E(b.simpanen.find(p=>p.id===adjustment.plan)?.title||adjustment.originalMinutes+' min')}. ${E(adjustment.reason)}</p>`:''}
 ${b.weekAdvice?`<p>${E(b.weekAdvice)}</p>`:''}
 ${next&&next.date!==adjustment?.date?`<p><b>Seuraava ydintreeni · ${E(fmt(next.date))}</b><br>${E(!failed&&nextRule?nextRule.title+'. '+nextRule.reason:next.title)}</p>`:''}</section>
 <section class="panel inset"><h2>Harjoitusmäärä · 28 täyttä päivää</h2>
 ${periods?`<table><thead><tr><th>Jakso</th><th>Kaikki lajit</th><th>Juoksu</th><th>Nousu</th></tr></thead><tbody>
 ${periodRow('Nyt',periods.current)}${periodRow('Edeltävä',periods.previous)}${periodRow('Vuosi sitten',periods.yearAgo)}</tbody></table>
 <small>${E(short(periods.current.from))}–${E(full(periods.current.to))} · Myös lepopäivät sisältyvät jaksoon.</small>`:'<p>Vertailutietoja ei ole.</p>'}
 ${program?`<p>Ohjelman alusta · ${program.dueDone} / ${program.due} tähän mennessä suunniteltua harjoitusta valmiina. Yhteensä ${duration(program.minutes)}.</p>`:''}</section>
 <a href="/?review=1">Tarkenna harjoituksia ilman AI-arviota →</a>
 <a href="/">Avaa treenipäiväkirja →</a></article>`;
}
function weekPhaseText(b){return b.weekPhase||range(b.week.from)}
async function checkMorningActivities(){
 const status=$('amActivityCheck');
 status.textContent='Tarkistetaan yhteyttä…';
 try{
  const c=await api('activityCheck');
  status.textContent='Intervals.icu · '+c.total+' suoritusta, joista Garmin '+c.garmin+' ja Strava '+c.strava+
   '. Garminin mittaustiedot '+c.measured+' suorituksessa. Sama tunniste '+c.matchingIds+', sama aloitusaika '+c.matchingTimes+'. '+
   (c.latest?'Uusin Garmin-suoritus '+full(c.latest)+'.':'Garmin-suorituksia ei voitu vahvistaa.');
  if(c.latestRun){
   const r=c.latestRun,labels={time:'aika',altitude:'korkeus',distance:'matka',moving:'liike',latlng:'GPS-jälki',...fxGarminLabels};
   status.textContent+=' Juoksu '+full(r.date)+' · '+r.channels.map(k=>labels[k]).filter(Boolean).join(', ')+
    (r.lapCount?' · kierroksia '+r.lapCount:'')+'.';
  }
 }catch(e){if(e.signin)return gate('login');status.textContent=e.message}
}
async function transferMorningGarmin(){
 const file=$('amPacket').files[0],status=$('amImportStatus');
 if(!file?.name.endsWith('.garminsync')||file.size>250000){
  status.textContent='Valitse salattu .garminsync-tiedosto.';return;
 }
 status.textContent='Tarkistetaan harjoituksia…';
 let result;
 try{
  const packet=await file.text();
  if(!/^TG1\.[A-Za-z0-9_-]+$/.test(packet))throw Error('Virheellinen siirtotiedosto.');
  result=await api('garminTransfer',{packet});
 }catch(e){
  if(e.signin)return gate('login');
  status.textContent=e.message;return;
 }
 const message='Lisätty '+result.added+' · ohitettu '+result.skipped+'.';
 try{await openMorning();$('amSyncStatus').textContent=message}
 catch{status.textContent=message+' Lataa sivu uudelleen.'}
}
async function refreshMorningGarmin(){
 const status=$('amSyncStatus');
 status.textContent='Haetaan harjoituksia…';
 let result;
 try{result=await api('garminOnly',{})}
 catch(e){
  if(e.signin)return gate('login');
  // The sync error is saved with the previous complete snapshot.
  try{await openMorning()}catch{}
  const message=$('amSyncStatus');
  if(message)message.textContent=e.message;
  return;
 }
 try{
  await openMorning();
  const source=result.source==='Intervals.icu'?'Intervals.icu':'Garmin';
  $('amSyncStatus').textContent=source+' · '+(result.added?'Uusia harjoituksia '+result.added+'.':'Ei uusia harjoituksia.');
 }catch(e){
  if(e.signin)return gate('login');
  status.textContent='Haku onnistui. Lataa sivu uudelleen nähdäksesi tiedot.';
 }
}
async function openMorning(){
 const b=await api('daily');
 document.body.classList.remove('gate');
 document.title='Aamukooste · Treeni';
 $('view').innerHTML=morningPage(b);
}
