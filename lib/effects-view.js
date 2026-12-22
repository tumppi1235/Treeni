import {purposeNames,programmeEffects} from './purpose.js';
import {PK_LIMIT,heartRateTime} from './heart-rate.js';

// Viikkokohtainen näkymä lasketaan aina uudesta päivänäytön tilasta.
function weekEffects(w){
 return w.effects??=trainingEffects(S,w.from,mode);
}
const effectPct=m=>m.percent==null?'–':(m.estimated?'≈ ':'')+m.percent+' %';
const effectAmount=(n,unit)=>num(tenthEffect(n))+' '+unit;
const fxHrSource=(basis,key)=>({
 samples:key==='base'?'Syke alle '+PK_LIMIT+' bpm':'Syke vähintään '+PK_LIMIT+' bpm',
 max:'Maksimisyke alle '+PK_LIMIT+' bpm',zones:'Sykealuearvio',manual:'Oma merkintä',ownEstimate:'Oma arvio'
})[basis]||'';
const fxPurposeNames=purposeNames;
function fxHeartRate(a){
 const {basis,low,high}=heartRateTime(a);
 const info=basis==='samples'?'Alle '+PK_LIMIT+' bpm '+effectAmount(low,'min')+' · vähintään '+PK_LIMIT+' bpm '+effectAmount(high,'min'):
  basis==='max'?'Maksimisyke jäi alle '+PK_LIMIT+' bpm':
  basis==='zones'?'Z1–2 '+effectAmount(low,'min')+' · Z4–5 '+effectAmount(high,'min')+' · Tarkka aika alle '+PK_LIMIT+' bpm puuttuu':
  'Sykeaikaa ei ole saatavilla';
 return '<small class="fx-hr"><b>Sykejakauma</b> · '+info+'</small>';
}
function fxWeeklyHeartRate(hr){
 if(!hr?.recordings)return '';
 if(!hr.sampled)return '<small>Viikon tarkka sykeaika puuttuu.</small>';
 return '<small class="fx-hr"><b>Mitattu sykeaika</b> · Alle '+hr.limit+' bpm '+effectAmount(hr.pkSeconds/60,'min')+
  ' · vähintään '+hr.limit+' bpm '+effectAmount((hr.seconds-hr.pkSeconds)/60,'min')+
  ' · Sykenäytteitä '+hr.sampled+' / '+hr.recordings+' harjoituksesta. Vain mitatut jaksot.</small>';
}
const effectHelp={
 base:'Vahvistettu PK-harjoitus kerryttää koko keston. Yhdistelmätreenin PK-minuutit sisältävät kevyen verryttelyn ja palautukset kerran. Ilman omaa merkintää käytetään sykeaikaa alle '+PK_LIMIT+' bpm tai arviota. Harjoitusvaikutus ei kuittaa ohjelmatreeniä.',
 tempo:'Vahvistetut tehominuutit kerryttävät tavoitetta. Pelkkä VK- tai MK-merkintä ei kerro vetojen kestoa. Kestävyystreenin tehoa arvioidaan ajasta, jolloin syke oli vähintään '+PK_LIMIT+' bpm. Ilman sykenäytteitä käytetään alueita Z4–5. Syke ei vahvista vetosarjaa.',
 speed:'Nopeustyötä sisältävä harjoitus kerryttää yhden kerran. Arvio voi perustua Garminin kierroksiin tai mittaussarjoihin. Tarkka vetosarja jää erikseen vahvistettavaksi.',
 strength:'Voimaharjoitus kerryttää yhden kerran. Arviossa auttavat laji ja Garminin kirjaamat sarjat ja toistot. Ohjelman kiertojen määrää ei voi päätellä niistä.',
 coordination:'Koordinaatioita sisältävä treeni kerryttää yhden kerran. Sykeklubin tavanomainen harjoitusrakenne voi tukea arviota. Tarkista harjoituksen osat ja vahvista tarvittaessa.',
 jumps:'Loikat ja hypyt lasketaan kerran harjoitusta kohden. Pelkät lyhyet vauhdinmuutokset eivät varmista loikkia. Voit tarkentaa arviota harjoituksen tiedoissa.',
 core:'Keskivartalotyö lasketaan kerran harjoitusta kohden. Lyhyt coreosuus ei yksin täytä voimatreenin tavoitetta.',
 hill:'Vertailu käyttää mäkiosuuksien tavoiteaikaa. Garminin korkeusprofiilista arvioidaan liikkeessä vietetty nousuaika, kun erillisiä nousuja on vähintään kaksi. Nousu vaatii vähintään 10 m korkeuseroa, 4 % keskikaltevuutta ja 25 s nousuaikaa. Arvio ei vahvista vetojen määrää tai tehoa. Voit tarkentaa minuutteja itse.',
 up:'Kaikkien lajien nousumetrit verrataan ohjelman ilmoittamiin metreihin. Mäkityön kestosta ei arvioida nousumetrejä.',
 long:'Viikon pisin yksittäinen juoksu, kävely tai vaellus suhteessa pitkikseen. Lyhyitä lenkkejä ei lasketa yhteen. Vertailu ei vahvista maastoa tai pitkiksen suoritusta.',
 total:'Kaikki viikon tallennetut suoritukset kertaalleen. Ohjelmasta lasketaan tiedossa olevat kestot ja aikavälien alarajat. Kestottomat voimaosuudet eivät kasvata tavoiteaikaa.'
};
function effectHint(m){
 if(m.key==='base'&&m.target&&(!m.incomplete||m.value))return (m.estimated?'≈ ':'')+num(m.value)+' / '+num(m.target)+' min';
 if(m.bookedDate)return 'Varattu '+fmt(m.bookedDate);
 if(m.key==='hill'&&m.incomplete&&!m.value)return 'Aika puuttuu';
 if(m.key==='hill'&&m.value)return (m.estimated?'≈ ':'')+effectAmount(m.value,'min');
 return '';
}
function effectStrip(e){
 const active=e.metrics.filter(m=>m.target||m.value||m.bookedDate);
 return `<section class="effect-strip" aria-label="Viikon harjoitusvaikutukset">
  <div class="effect-head"><h2>Viikon tavoitteet</h2>${tab===0?button('Viikkokoonti','weekly:'+e.from,'text-btn','right'):''}</div>
  ${active.map(m=>`<button class="effect-line fx-${m.key}" data-action="effectInfo:${e.from}:${m.key}">
    <span>${m.name}${effectHint(m)?'<small style="display:block;font-weight:400">'+E(effectHint(m))+'</small>':''}</span>${m.target?`<i aria-hidden="true"><em style="width:${Math.min(100,m.percent||0)}%"></em></i>`:'<span></span>'}
    <b>${m.target?effectPct(m):(m.estimated?'≈ ':'')+effectAmount(m.value,m.unit)}</b></button>`).join('')||empty('Ei viikkotavoitteita.')}
  <small>${e.sessions.length===1?'1 kirjattu treeni':e.sessions.length+' kirjattua treeniä'} · ≈ arvio · Avaa palkki nähdäksesi laskelman.</small>
 </section>`;
}
function effectInfo(from,key){
 const e=trainingEffects(S,from,mode),m=e.metrics.find(m=>m.key===key);
 if(!m)return;
 const activities=weekData(S,from).actual;
 const list=rows=>rows.map(v=>`<div class="effect-pair"><span>${fmt(v.date)} · ${duration(v.minutes)}${v.purpose?' · '+E(fxPurposeNames[v.purpose]):''}${v.hrBasis?' · '+fxHrSource(v.hrBasis,key):v.source?' · '+E(v.source):''}</span><b>${v.estimated?'≈ ':''}${effectAmount(v.value,m.unit)}</b></div>`).join('');
 const info=m.target?effectAmount(m.target,m.unit):'ei määrätavoitetta';
 const amount=m.incomplete&&!m.value?'Ei tietoa':effectAmount(m.value,m.unit);
 modal(`<div class="eyebrow">${range(from)} · Simpanen</div><h2>${m.name}${m.target?' · '+effectPct(m):''}</h2>
  <div class="fx-detail fx-${key}"><strong>${m.estimated?'≈ ':''}${amount}${m.target?' / '+info:''}</strong>
  ${m.target?`<i aria-hidden="true"><em style="width:${Math.min(100,m.percent||0)}%"></em></i>`:'<small>Ei määrätavoitetta.</small>'}</div>
  <p>${effectHelp[key]}</p>
  ${['base','tempo'].includes(key)?fxWeeklyHeartRate(e.physiology):''}
  ${m.bookedDate?`<p>Sykeklubin voimatreeni on varattu ${fmt(m.bookedDate)} Se lasketaan toteumaan vasta tehtynä.</p>`:''}
  ${m.incomplete?`<p class="warning">${key==='hill'?'Kaikista mäkisistä lenkeistä ei ole nousuaikaa.':'Osasta treenejä puuttuu syketietoja.'} Voit tarkentaa minuutteja alla.</p>`:''}
  ${m.checked?`<p>Ohjelmasta vahvistettu ${effectAmount(m.checked,m.unit)}. Toteuma on suurempi kirjatuista ja vahvistetuista määristä, jotta sama työ ei kerry kahdesti.</p>`:''}
  <h3>Ohjelman tavoite</h3>${m.plans.map(t=>`<div class="effect-pair"><span>${fmt(t.date)} · ${E(planById(t.plan)?.name)}</span><b>${effectAmount(t.value,m.unit)}</b></div>`).join('')||'<small>Ei määritelty ohjelmassa.</small>'}
  <h3>Kirjattu viikolla</h3>${list(m.actual)||'<small>Ei kirjattua määrää.</small>'}
  ${key==='hill'?e.sessions.filter(r=>r.hillEstimated).map(r=>`<small>${fmt(r.date)} · ${num(r.climbs)} nousuosuutta · yhteensä noin ${num(r.gain)} m nousua</small>`).join(''):''}
  ${activities.length?'<h3>Tarkenna suoritusta</h3>'+activities.map(a=>button(fmt(a.date)+' · '+sport(a)+' · '+duration(a.minutes),'act:'+a.id,'text-btn','right')).join(''):''}
  <small class="fx-foot">Osa-alueet voivat olla päällekkäisiä. Prosentit kertovat määristä. Niistä ei voi päätellä kunnon muutosta.</small>`);
}
function effectForActivity(a,state=S){
 const from=mondayOf(a.date),e=trainingEffects(state,from,mode);
 return e.sessions[weekData(state,from).actual.findIndex(t=>t.id===a.id)];
}
function fxConfirm(a,r){
 if(!r?.confirm)return '';
 return `<div class="fx-confirm"><p>Teitkö Sykeklubin treenin ja korvasitko osuuden ${fmt(r.confirm.date)} · ${E(r.confirm.text)}?</p>
  ${button('Vahvista korvaus','effectConfirm:'+a.id,'','check')}${button('Muuta valintaa','club:'+a.date,'text-btn')}</div>`;
}
// Näytä vain tunnetut havainnot. Sykealueet, työosuudet ja harjoitusvaikutus
// kuvaavat samaa suoritusta, joten niitä ei lasketa tässä yhteen.
const fxGarminLabels={speed:'vauhti',power:'teho',cadence:'kadenssi',hr:'syke',altitude:'korkeus',distance:'matka',laps:'kierrokset',
 heartrate:'syke',watts:'teho',velocity_smooth:'vauhti',grade_smooth:'kaltevuus',temp:'lämpötila'};
const fxBenefits={RECOVERY:'Palautuminen',BASE:'Peruskestävyys',TEMPO:'Vauhtikestävyys',THRESHOLD:'Kynnys',
 VO2MAX:'Maksimaalinen hapenotto',ANAEROBIC:'Anaerobinen kunto',SPRINT:'Pikajuoksu',AEROBIC:'Aerobinen kunto',SPEED:'Nopeus'};
function garminEvidence(a){
 if(!a.garmin&&!a.hillProfile)return '';
 const g=a.garmin||{},i=g.intervals,h=effortProfile(a).hillProfile||a.hillProfile||g.hills;
 const rows=[],notes=[],summary=[];
 const row=(label,value)=>{if(value)rows.push(`<dt>${E(label)}</dt><dd>${E(value)}</dd>`)};
 const amount=(n,unit)=>Number.isFinite(n)&&(n>=0||unit==='°C')?num(n)+' '+unit:'';
 const speed=n=>Number.isFinite(n)&&n>0?(/run|juoks/i.test(a.sport)?pace(1000/n/60,1):amount(n*3.6,'km/h')):'';
 const time=seconds=>{
  if(!(Number.isFinite(seconds)&&seconds>0))return '';
  const n=Math.round(seconds);
  if(n<60)return n+' s';
  return duration(Math.floor(n/60))+(n%60?' '+n%60+' s':'');
 };
 const channels=list=>Array.isArray(list)?list.filter(k=>Object.hasOwn(fxGarminLabels,k)).map(k=>fxGarminLabels[k]).join(', '):'';
 if(i?.count){
  summary.push('arviolta '+num(i.count)+(i.count===1?' työosuus':i.speed?' lyhyttä työosuutta':' työosuutta'));
  row('Työaika yhteensä',time(i.workSeconds));
  row('Työosuuden mediaani',[time(i.medianSeconds),amount(i.medianMetres,'m')].filter(Boolean).join(' · '));
  row('Palautuksen mediaani',time(i.recoverySeconds));
  row('Syke työssä',amount(i.workHR,'bpm'));
  row('Syke palautuksessa',amount(i.recoveryHR,'bpm'));
  row('Vauhti työssä',speed(i.workSpeed));
  row('Teho työssä',amount(i.workPower,'W'));
  row('Kadenssi työssä',amount(i.workCadence,'/min'));
  row('Arvion peruste',channels(i.signals)||(i.source==='laps'?'kierrokset':'mittaussarja'));
  notes.push('Työosuudet ovat arvio. Niistä ei voi varmistaa ohjelman tarkkaa vetosarjaa.');
 }
 if(h?.climbs){
  summary.push((i?'':'arviolta ')+num(h.climbs)+(h.climbs===1?' nousu':' nousua'));
  row('Arvio ylämäistä',[time(h.seconds),amount(h.gain,'m')].filter(Boolean).join(' · '));
  if(!i)notes.push('Nousut eivät yksin osoita mäkivetoja.');
 }
 if(g.sets||g.reps){
  summary.push([g.sets&&num(g.sets)+(g.sets===1?' sarja':' sarjaa'),g.reps&&num(g.reps)+(g.reps===1?' toisto':' toistoa')].filter(Boolean).join(' · '));
  notes.push('Sarjoista ei voi päätellä ohjelman kiertojen määrää.');
 }
 if(Array.isArray(g.exercises)){
  const kinds={squat:'Kyykyt ja jalkaprässi',lunge:'Askelkyykyt ja korokkeelle nousut',hinge:'Maastavedot ja lantion ojennus',
   calf:'Pohkeet',core:'Keskivartalo',push:'Punnerrukset ja ojennukset',pull:'Vedot ja koukistukset',jump:'Hypyt ja loikat',coordination:'Koordinaatioharjoitteet'};
  for(const ex of g.exercises)if(ex&&Object.hasOwn(kinds,ex.kind))
   row(kinds[ex.kind],ex.sets+(ex.sets===1?' sarja':' sarjaa')+(ex.reps?' · '+num(ex.reps)+' toistoa':''));
 }
 row('Aktiivinen sarja-aika',time(g.activeSeconds));
 row('Suurin paino',amount(g.maxWeightKg,'kg'));
 const benefit=Object.hasOwn(fxBenefits,g.benefit)?fxBenefits[g.benefit]:'';
 if(!summary.length&&benefit)summary.push(benefit);
 row('Harjoituksen painotus',benefit);
 row('Aerobinen vaikutus',amount(g.aerobic,'/ 5'));
 row('Anaerobinen vaikutus',amount(g.anaerobic,'/ 5'));
 row('Kuormitus',Number.isFinite(g.load)?num(g.load):'');
 row('Alkuverryttely',time(g.warmupSeconds));
 row('Loppuverryttely',time(g.cooldownSeconds));
 if(g.phases){
  row('Pääosan syke',amount(g.phases.workHR,'bpm'));
  row('Pääosan vauhti',speed(g.phases.workSpeed));
  row('Pääosan teho',amount(g.phases.workPower,'W'));
  row('Pääosan kadenssi',amount(g.phases.workCadence,'/min'));
 }
 row('Kierroksia',g.laps||h?.lapCount);
 row('Juoksua',time(g.runSeconds));
 row('Kävelyä',time(g.walkSeconds));
 const main=rows.splice(0);
 row('Liikkeellä',time(g.movingSeconds));
 row('Aika taukoineen',time(g.elapsedSeconds));
 row('Laskua',amount(g.down,'m'));
 if(!a.hr)row('Keskisyke',amount(g.avgHR,'bpm'));
 row('Maksimisyke',amount(g.maxHR,'bpm'));
 if(g.hrTime?.limit===PK_LIMIT){
  row('Syke alle '+PK_LIMIT+' bpm',time(g.hrTime.pkSeconds)||'0 s');
  row('Mitattu sykeaika',time(g.hrTime.seconds));
 }
 row('Kynnyssyke',amount(g.thresholdHR,'bpm'));
 row('Vähintään kynnyssykkeellä',time(g.thresholdSeconds));
 row('Keskivauhti',speed(g.avgSpeed));
 row('Huippuvauhti',speed(g.maxSpeed));
 row('Kaltevuuskorjattu vauhti',speed(g.gradeAdjustedSpeed));
 row('Keskiteho',amount(g.avgPower,'W'));
 row('Maksimiteho',amount(g.maxPower,'W'));
 row('Normalisoitu teho',amount(g.normPower,'W'));
 if(Array.isArray(g.powerZones))row('Tehoalueet',g.powerZones.slice(0,7).map((s,k)=>time(s)?'Z'+(k+1)+' '+time(s):'').filter(Boolean).join(' · '));
 row('Keskikadenssi',amount(g.avgCadence,'/min'));
 row('Maksimikadenssi',amount(g.maxCadence,'/min'));
 row('Askeleita',g.steps);
 row('Askelpituus',amount(g.avgStrideCm,'cm'));
 row('Maakosketus',amount(g.avgGroundMs,'ms'));
 row('Pystyliike',amount(g.avgVerticalCm,'cm'));
 row('Hengitystiheys',amount(g.avgRespiration,'/min'));
 row('Keskilämpötila',amount(g.avgTemp,'°C'));
 row('Ylin lämpötila',amount(g.maxTemp,'°C'));
 row('Mittauskattavuus',amount(g.samples?.coverage,'%'));
 row('Mittaussarjat',channels(g.samples?.channels));
 if(h&&!h.climbs)notes.push('Korkeusprofiilissa ei erottunut toistuvia nousuja.');
 if(h?.available?.length)row('Saatavilla lähteessä',channels(h.available));
 if(h?.hasRoute)notes.push('GPS-jälki on lähteessä. Treeni ei tallenna reittipisteitä.');
 if(g.samples?.via==='Intervals.icu'||h&&h===a.hillProfile)notes.push('Mittaussarjat välitti Intervals.icu.');
 if(!main.length&&!rows.length&&!summary.length&&!h)return '';
 const list=items=>items.length?'<dl>'+items.join('')+'</dl>':'';
 const extra=rows.length&&main.length+rows.length>12&&main.length?
  '<details class="fx-sensors"><summary>Lisää mittauksia</summary>'+list(rows)+'</details>':list(rows);
 return `<details class="fx-evidence"><summary>Garmin · ${E(summary.join(' · ')||'Mittaukset')}</summary>
  ${list(main)}${notes.map(t=>'<small>'+E(t)+'</small>').join('')}${extra}</details>`;
}
const fxMinutes={base:'Kevyt / PK, min',tempo:'Teho / VK, min',hill:'Mäkityö, min',warmup:'Alkuverryttely, min',drillMinutes:'Koordinaatiot ja loikat yhteensä, min'};
const fxFlags={coordination:'Koordinaatiot',jumps:'Loikat',core:'Keskivartalo',speed:'Nopeus',strength:'Voima'};
function fxPhases(phases){
 if(!phases?.length)return '';
 return `<h3>Harjoituksen osat</h3><ul class="fx-phases">${phases.map(p=>{
  const time=Number.isFinite(p.minutes)?effectAmount(p.minutes,'min'):'';
  return `<li><div>${E(p.label)}<small>${p.estimated?'Arvio':'Kirjattu'}${p.source?' · '+E(p.source):''}</small></div>${time?'<b>'+time+'</b>':''}</li>`;
 }).join('')}</ul>`;
}
function effectDetail(a,r){
 if(!r)return '';
 const m=r.values,own=programmeEffects(a);
 const chips=[['base','PK','min'],['tempo','Teho','min'],['speed','Nopeus','krt'],['strength','Voima','krt'],['hill','Mäki','min'],
  ...['coordination','jumps','core'].map(k=>[k,fxFlags[k],'krt'])];
 const chip=([k,label,unit])=>{
  const manual=own[k]!=null;
  if(!m[k]&&a.effects?.[k]==null)return '';
  if(k==='base'&&own.baseEstimated)return '<span class="fx-manual">PK ≈ '+effectAmount(m[k],unit)+' · oma arvio</span>';
  const estimated=r.phases?.some(p=>p.key===k&&p.estimated)||['base','tempo'].includes(k)||k==='hill'&&r.hillEstimated||
   k==='speed'&&a.garmin?.intervals?.speed||k==='strength'&&a.garmin?.sets&&!strengthSport(a.sport);
  const amount=effectAmount(m[k],unit);
  return manual?`<span class="fx-manual">${label} ${amount} · oma</span>`:
   `<span>${label} ${estimated?'≈ ':''}${amount}</span>`;
 };
 return `<section class="fx-activity"><h3>Vaikutus viikkoon</h3>
  ${fxHeartRate(a)}
  <h3>Ohjelmaan kertyvä määrä</h3>
  <div class="fx-chips">${chips.map(chip).join('')}
  <span>Yhteensä ${duration(a.minutes)}</span></div>
  ${r.hrBasis&&own.base==null?'<small>PK · '+fxHrSource(r.hrBasis,'base')+'</small>':''}
  ${fxPhases(r.phases)}
  ${garminEvidence(a)}
  ${r.impacts.map(t=>`<p><b>${fmt(t.date)}</b> · ${E(t.text)}</p>`).join('')}
  ${fxConfirm(a,r)}
  ${S.effectsEnabled?button('Tarkenna määriä ja tarkoitusta','editEffects:'+a.id,'quiet'):'<small>Käynnistä Treeni uudelleen, jotta voit tarkentaa määriä.</small>'}</section>`;
}
const fxCounts={reps:['Vetoja, kpl',1000],repMetres:['Yksi veto, m',100000],coreRounds:['Keskivartalo, kierroksia',100]};
function editEffects(a){
 const auto=effectForActivity(a,{...S,activities:S.activities.map(t=>t.id===a.id?{...t,effects:null}:t)});
 const own=a.effects||{};
 const hint=k=>{
  const n=auto?.phases?.find(p=>p.key===k)?.minutes??auto?.values[k];
  return n>0?num(n):'';
 };
 const input=k=>{
  const count=fxCounts[k],label=count?.[0]??(k==='tempo'?'Teho (VK / MK), min':fxMinutes[k]);
  return `<label id="fx-row-${k}">${label}<input id="fx-${k}" inputmode="${count?'numeric':'decimal'}" placeholder="${count?'':hint(k)}" value="${E(own[k]??'')}"></label>`;
 };
 const flag=([k,label])=>`<label id="fx-row-${k}">${k==='speed'?'Sisälsi nopeustyötä':label}<select id="fx-${k}">${[['','Automaattinen'],[1,'Tehty'],[0,'Ei tehty']].map(([v,t])=>opt(v,t,own[k]??'')).join('')}</select></label>`;
 modal(`<div class="eyebrow">${fmt(a.date)} · ${duration(a.minutes)}</div><h2>Tarkenna harjoitusvaikutuksia</h2>
  <div class="fx-edit">
   <label>Harjoituksen tarkoitus<select id="fx-purpose" aria-describedby="fx-purpose-note">
    ${opt('','Automaattinen',own.purpose??'')}${Object.entries(fxPurposeNames).map(([v,t])=>opt(v,t,own.purpose)).join('')}
   </select></label>
   <small id="fx-purpose-note" aria-live="polite"></small>
   ${fxHeartRate(a)}
   <h3>Ohjelmaan laskettavat määrät</h3>
   <div class="grid2 fx-fields">${['base','tempo','hill'].map(input).join('')}</div>
   <label id="fx-row-baseEstimated"><input type="checkbox" id="fx-baseEstimated" ${own.baseEstimated===1?'checked':''}>Antamani PK-aika on arvio</label>
   <div class="grid2 fx-fields">${input('reps')}${input('repMetres')}</div>
   <h3>Harjoituksen osat</h3>
   <div class="grid2 fx-fields">${input('warmup')}${input('drillMinutes')}</div>
   <div class="grid2 fx-fields">${Object.entries(fxFlags).map(flag).join('')}${input('coreRounds')}</div>
   <small>Tyhjä kenttä tai ”Automaattinen” käyttää sovelluksen arviota. Merkitse tekemättä jäänyt osuus nollalla tai valitse ”Ei tehty”. Kierrokset lasketaan yhdeksi keskivartaloharjoitukseksi.</small>
  </div>
  ${reviewing?'<small>Tarkistustila · Tallennus ei käynnistä AI-arviota.</small>':S.agent?.enabled?'<label><input id="fx-defer" type="checkbox"> Siirrä AI-arvio myöhemmäksi</label><small>Jos korjaat useita treenejä, tämä tallennus ei käynnistä maksullista arviota. Seuraava automaattinen arvio huomioi muutokset.</small>':''}
  <div class="actions">${button('Tallenna','saveEffects:'+a.id)}${button('Palauta arviot','resetEffects:'+a.id,'quiet')}${button('Peruuta','act:'+a.id,'text-btn')}</div>`);
 const refresh=()=>{
  const purpose=val('fx-purpose');
  const fixed=['pk','core','strength'].includes(purpose);
  const hide=(k,hidden)=>{
   $('fx-row-'+k).hidden=hidden;
   $('fx-'+k).disabled=hidden;
  };
  for(const k of ['base','tempo','reps','repMetres'])hide(k,fixed);
  $('fx-hill').placeholder=purpose==='pk'?'0':hint('hill');
  hide('baseEstimated',fixed||!val('fx-base')?.trim());
  hide('speed',purpose==='pk'||purpose==='core');
  hide('strength',purpose==='strength'||purpose==='core');
  hide('core',purpose==='core');
  $('fx-purpose-note').textContent=({
   pk:`Koko harjoitus (${duration(a.minutes)}) lasketaan PK-tavoitteeseen. Teho- ja nopeustyötä ei kerry. Kirjaa mahdollinen mäkityö erikseen.`,
   core:'Kertyy yksi keskivartaloharjoitus. Voima-, PK- ja tehotavoitteet säilyvät ennallaan.',
   strength:'Kertyy yksi voimaharjoitus. PK- ja tehotavoitteet säilyvät ennallaan.'
  })[purpose]||'Laske kevyt verryttely ja palautukset mukaan PK-minuutteihin vain kerran. Mäkityö voi sisältyä PK- tai tehoaikaan.';
 };
 $('fx-purpose').onchange=refresh;
 $('fx-base').oninput=refresh;
 refresh();
}
function readEffectValues(){
 const purpose=val('fx-purpose'),values=purpose?{purpose}:{};
 for(const k of [...Object.keys(fxMinutes),...Object.keys(fxFlags),...Object.keys(fxCounts)]){
  if($('fx-'+k).disabled)continue;
  const input=val('fx-'+k).trim();
  if(!input)continue;
  if(!/^\d+([.,]\d+)?$/.test(input))throw Error('Anna määrät numeroina.');
  const n=Number(input.replace(',','.')),count=fxCounts[k];
  if(count&&(!Number.isInteger(n)||n<1||n>count[1]))throw Error(`${count[0]} · Anna kokonaisluku väliltä 1–${count[1]}.`);
  values[k]=n;
 }
 if((values.reps==null)!==(values.repMetres==null))throw Error('Ilmoita sekä vetojen määrä että yhden vedon pituus.');
 if(values.coreRounds&&values.core===0)throw Error('Poista kierrosmäärä tai merkitse keskivartaloharjoitus tehdyksi.');
 if(values.base!=null&&$('fx-baseEstimated').checked)values.baseEstimated=1;
 return values;
}
async function effectCommand(op,id,key){
 if(op==='effectInfo')return effectInfo(id,key);
 const a=activityById(id);
 if(!a)throw Error('Päivitä harjoitukset.');
 if(op==='editEffects')return editEffects(a);
 if(op==='effectConfirm'){
  const r=effectForActivity(a)?.confirm,p=r&&planById(r.plan);
  if(!p)throw Error('Päivitä viikon valinnat.');
  await saveTracking('clubChoice',{status:'done',date:a.date,activityId:a.id,replacement:{id:p.id,index:r.part,signature:partSignature(p)}});
  if($('modal').open)$('modal').close();
  render();notify('Sykeklubin korvaus vahvistettu. Voit muuttaa valintaa viikkonäkymässä.');
  return;
 }
 const values=op==='saveEffects'?readEffectValues():{};
 const deferCoach=!!(S.agent?.enabled&&$('fx-defer')?.checked);
 await api('effects',{id,date:a.date,minutes:a.minutes,values,deferCoach});
 await load();detail(activityById(id));
}
