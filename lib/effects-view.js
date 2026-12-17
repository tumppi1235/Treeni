// Viikkokohtainen näkymä lasketaan aina uudesta päivänäytön tilasta.
function weekEffects(w){
 return w.effects??=trainingEffects(S,w.from,mode);
}
const effectPct=m=>m.percent==null?'–':(m.estimated?'≈ ':'')+m.percent+' %';
const effectAmount=(n,unit)=>num(tenthEffect(n))+' '+unit;
const effectHelp={
 base:'Tavoitteena ovat PK-osuuksien ja aikapohjaisten pitkien lenkkien minuutit. Mukana ovat myös PK-lenkin sisäiset lyhyet vedot. Kevyen työn arviona käytetään kestävyyslajien Z1–2-aikaa.',
 tempo:'Tavoitteena ovat VK-osuudet ja pitkien vetojen työminuutit. Z4–5-aika kuvaa kertynyttä tehoa. Se ei todista tarkkaa VK-aluetta tai mäkityötä.',
 speed:'Yksi nopeutta sisältävä harjoitus on yksi kerta. Myös erilaiset vedot voivat tukea samaa tavoitetta. Prosentti kertoo harjoituskerrat. Se ei mittaa nopeuden kehitystä tai vahvista yksittäisiä vetoja.',
 strength:'Yksi voimaosuus tai kirjattu voimatreeni on yksi kerta. Kiertojen määrää ei lasketa erikseen.',
 hill:'Vertailu käyttää mäkiosuuksien tavoiteaikaa. Garminin korkeusprofiilista arvioidaan liikkeessä vietetty nousuaika, kun erillisiä nousuja on vähintään kaksi. Nousu vaatii vähintään 10 m korkeuseroa, 4 % keskikaltevuutta ja 25 s nousuaikaa. Arvio ei vahvista vetojen määrää tai tehoa. Voit tarkentaa minuutteja itse.',
 up:'Kaikkien lajien nousumetrit verrataan ohjelman ilmoittamiin metreihin. Mäkityön kestosta ei arvioida nousumetrejä.',
 long:'Viikon pisin yksittäinen juoksu, kävely tai vaellus suhteessa pitkikseen. Lyhyitä lenkkejä ei lasketa yhteen. Vertailu ei vahvista maastoa tai pitkiksen suoritusta.',
 total:'Kaikki viikon tallennetut suoritukset kertaalleen. Ohjelmasta lasketaan tiedossa olevat kestot ja aikavälien alarajat. Kestottomat voimaosuudet eivät kasvata tavoiteaikaa.'
};
function effectHint(m){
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
    <span>${m.name}${effectHint(m)?'<small style="display:block;font-weight:400">'+E(effectHint(m))+'</small>':''}</span><i aria-hidden="true"><em style="width:${Math.min(100,m.percent||0)}%"></em></i>
    <b>${m.target?effectPct(m):effectAmount(m.value,m.unit)}</b></button>`).join('')||empty('Ei viikkotavoitteita.')}
  <small>${e.sessions.length===1?'1 kirjattu treeni':e.sessions.length+' kirjattua treeniä'} · ≈ arvio · Avaa palkki nähdäksesi laskelman.</small>
 </section>`;
}
function effectInfo(from,key){
 const e=trainingEffects(S,from,mode),m=e.metrics.find(m=>m.key===key);
 if(!m)return;
 const activities=weekData(S,from).actual;
 const list=rows=>rows.map(v=>`<div class="effect-pair"><span>${fmt(v.date)}${v.source?' · '+E(v.source):''}</span><b>${v.estimated?'≈ ':''}${effectAmount(v.value,m.unit)}</b></div>`).join('');
 const info=m.target?effectAmount(m.target,m.unit):'ei määrätavoitetta';
 const amount=m.incomplete&&!m.value?'Ei tietoa':effectAmount(m.value,m.unit);
 modal(`<div class="eyebrow">${range(from)} · Simpanen</div><h2>${m.name} · ${effectPct(m)}</h2>
  <div class="fx-detail fx-${key}"><strong>${amount} / ${info}</strong>
  <i aria-hidden="true"><em style="width:${Math.min(100,m.percent||0)}%"></em></i></div>
  <p>${effectHelp[key]}</p>
  ${m.bookedDate?`<p>Sykeklubin voimatreeni on varattu ${fmt(m.bookedDate)} Se lasketaan toteumaan vasta tehtynä.</p>`:''}
  ${m.incomplete?`<p class="warning">${key==='hill'?'Kaikista mäkisistä lenkeistä ei ole nousuaikaa.':'Kaikista treeneistä ei ole kelvollisia sykealueita.'} Voit tarkentaa minuutteja alla.</p>`:''}
  ${m.checked?`<p>Ohjelmasta vahvistettu ${effectAmount(m.checked,m.unit)}. Toteuma on suurempi kirjatuista ja vahvistetuista määristä, jotta sama työ ei kerry kahdesti.</p>`:''}
  <h3>Ohjelman tavoite</h3>${m.plans.map(t=>`<div class="effect-pair"><span>${fmt(t.date)} · ${E(planById(t.plan)?.name)}</span><b>${effectAmount(t.value,m.unit)}</b></div>`).join('')||'<small>Ei määritelty ohjelmassa.</small>'}
  <h3>Kirjattu viikolla</h3>${list(m.actual)||'<small>Ei kirjattua määrää.</small>'}
  ${key==='hill'?e.sessions.filter(r=>r.hillEstimated).map(r=>`<small>${fmt(r.date)} · ${num(r.climbs)} nousuosuutta · yhteensä noin ${num(r.gain)} m nousua</small>`).join(''):''}
  ${activities.length?'<h3>Tarkenna suoritusta</h3>'+activities.map(a=>button(fmt(a.date)+' · '+sport(a)+' · '+duration(a.minutes),'act:'+a.id,'text-btn','right')).join(''):''}
  <small class="fx-foot">Osa-alueet voivat olla päällekkäisiä. Prosentit kertovat määristä. Niistä ei voi päätellä kunnon muutosta.</small>`);
}
function effectForActivity(a){
 const from=mondayOf(a.date),e=trainingEffects(S,from,mode);
 return e.sessions[weekData(S,from).actual.findIndex(t=>t.id===a.id)];
}
function fxConfirm(a,r){
 if(!r?.confirm)return '';
 return `<div class="fx-confirm"><p>Teitkö Sykeklubin treenin ja korvasitko osuuden ${fmt(r.confirm.date)} · ${E(r.confirm.text)}?</p>
  ${button('Vahvista korvaus','effectConfirm:'+a.id,'','check')}${button('Muuta valintaa','club:'+a.date,'text-btn')}</div>`;
}
const profileLabels={heartrate:'syke',cadence:'askeltiheys',watts:'teho',velocity_smooth:'vauhti',grade_smooth:'kaltevuus',temp:'lämpötila'};
function profileInfo(profile){
 if(!profile)return '';
 const channels=(profile.available||[]).map(k=>profileLabels[k]).filter(Boolean);
 return `<details class="volume-notes"><summary>Garmin · korkeusprofiili ja mittaukset</summary>
 <p>${profile.climbs?`Arviolta ${num(profile.climbs)} nousuosuutta, ${num(profile.gain)} m ja ${num(tenthEffect(profile.seconds/60))} min ylämäkeen. Nousuosuudet eivät välttämättä vastaa vetoja.`:'Profiilista ei löytynyt selviä toistuvia nousuja.'}</p>
 <small>${profile.lapCount?'Kierroksia '+num(profile.lapCount)+'. ':''}Korkeus, aika, matka${channels.length?', '+E(channels.join(', ')):''}. ${profile.hasRoute?'GPS-jälki on saatavilla lähteessä. ':''}Treeni ei tallenna reittipisteitä.</small></details>`;
}
function effectDetail(a,r){
 if(!r)return '';
 const m=r.values;
 const chips=[['base','Kevyt','min'],['tempo','Teho','min'],['speed','Nopeus','krt'],['strength','Voima','krt'],['hill','Mäki','min']].filter(([k])=>m[k]>0);
 return `<section class="fx-activity"><h3>Vaikutus viikkoon</h3>
  <div class="fx-chips">${chips.map(([k,label,unit])=>`<span>${label} ${(k==='hill'?r.hillEstimated:r.estimate&&['base','tempo'].includes(k)&&a.effects?.[k]==null)?'≈ ':''}${effectAmount(m[k],unit)}</span>`).join('')}
  <span>Yhteensä ${duration(a.minutes)}</span></div>
  ${profileInfo(a.hillProfile)}
  ${r.impacts.map(t=>`<p><b>${fmt(t.date)}</b> · ${E(t.text)}</p>`).join('')}
  ${fxConfirm(a,r)}
  ${S.effectsEnabled?button('Tarkenna määriä','editEffects:'+a.id,'quiet'):'<small>Käynnistä Treeni uudelleen, jotta voit tarkentaa määriä.</small>'}</section>`;
}
function editEffects(a){
 const profile=effortProfile({...a,effects:null});
 const fields=[['base','Kevyt / PK, min'],['tempo','Teho / VK, min'],['hill','Mäkityö, min']];
 modal(`<div class="eyebrow">${fmt(a.date)} · ${duration(a.minutes)}</div><h2>Tarkenna harjoitusvaikutuksia</h2>
  <p>Tyhjä kenttä käyttää automaattista arviota. Nolla poistaa arvion. PK ja teho yhdessä enintään ${a.minutes} min.</p>
  <div class="grid2">${fields.map(([k,l])=>`<label>${l}<input id="fx-${k}" inputmode="decimal" placeholder="${num(profile.values[k])}" value="${E(a.effects?.[k]??'')}"></label>`).join('')}<label>Nopeus<select id="fx-speed">${[['','Sisällön mukaan'],[1,'Sisälsi nopeustyötä'],[0,'Ei nopeustyötä']].map(([v,t])=>opt(v,t,a.effects?.speed??'')).join('')}</select></label></div>
  <label>Voima<select id="fx-strength">${[['','Lajin mukaan'],[1,'Sisälsi voimaharjoituksen'],[0,'Ei voimaharjoitusta']].map(([v,t])=>opt(v,t,a.effects?.strength??'')).join('')}</select></label>
  <small>Arvio käyttää Z1–2-aikaa kevyen ja Z4–5-aikaa tehon vertailuun. Z3 jää avoimeksi. Mäkiaika voi sisältyä kumpaan tahansa. Tarkennus säilyttää Garminin alkuperäiset tiedot.</small>
  <div class="actions">${button('Tallenna','saveEffects:'+a.id)}${button('Palauta arviot','resetEffects:'+a.id,'quiet')}${button('Peruuta','act:'+a.id,'text-btn')}</div>`);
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
 const values={};
 if(op==='saveEffects')for(const k of ['base','tempo','speed','hill','strength']){
  const input=val('fx-'+k).trim();
  if(!input)continue;
  if(!/^\d+([.,]\d+)?$/.test(input))throw Error('Anna määrät numeroina.');
  values[k]=Number(input.replace(',','.'));
 }
 await api('effects',{id,date:a.date,minutes:a.minutes,values});
 await load();detail(activityById(id));
}
