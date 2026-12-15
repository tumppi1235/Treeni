const stages=[
 ['Konttainen',7.3],['Basecamp',25],['Oulanka',56.8],['Hautajärvi',84.3,16],
 ['Oulanka',111.9,22],['Basecamp',143.7],['Konttainen',161.4,33],['Ruka',168.7,36]
];
const legKm=i=>+(stages[i][1]-(stages[i-1]?.[1]||0)).toFixed(1);
function distribute(target,breaks){
 const moving=target-breaks.reduce((a,b)=>a+b,0);
 let prev=0;
 return stages.map((s,i)=>{
  const t=Math.round(moving*s[1]/168.7);
  const minutes=t-prev;prev=t;
  return minutes;
 });
}
function defaultRace(){
 const breaks=[3,6,10,15,12,6,3,0],target=30*60;
 return {target,start:'08:00',breaks,moving:distribute(target,breaks),notes:stages.map(()=>''),memo:''};
}
function validRace(r){
 const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
 const array=(a,test)=>Array.isArray(a)&&a.length===8&&a.every(test);
 return r&&integer(r.target,60,4320)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(r.start)
  &&array(r.breaks,(v,i)=>integer(v,0,i===7?0:600))&&array(r.moving,v=>integer(v,1,1800))
  &&array(r.notes,v=>typeof v==='string'&&v.length<=400)&&typeof r.memo==='string'&&r.memo.length<=2000;
}
function splits(r){
 let elapsed=0;
 return stages.map(([name,km,limit],i)=>{
  const arrive=elapsed+r.moving[i];
  elapsed=arrive+r.breaks[i];
  return {name,km,arrive,leave:elapsed,buffer:limit?limit*60-elapsed:null};
 });
}
function estimateAt(r,distance){
 const rows=splits(r);
 const i=rows.findIndex(s=>s.km>=distance);
 if(i<0||!Number.isFinite(distance)||distance<0)return null;
 const prev=rows[i-1];
 const t=(prev?.leave||0)+Math.round((distance-(prev?.km||0))/legKm(i)*r.moving[i]);
 return {time:raceClock(r.start,t),elapsed:t,next:rows[i],atStop:distance===rows[i].km};
}
const pad=n=>String(n).padStart(2,'0');
const hm=n=>Math.floor(n/60)+':'+pad(n%60);
function raceClock(start,minutes){
 const [h,m]=start.split(':').map(Number),n=h*60+m+minutes;
 return ['pe','la','su','ma','ti','ke','to'][Math.floor(n/1440)%7]+' '+pad(Math.floor(n/60)%24)+':'+pad(n%60);
}
let raceDraft,station=0,raceDirty=false;
function raceSummary(r){
 const rows=splits(r),end=rows[7].leave,delta=r.target-end;
 const missed=rows.filter(s=>s.buffer!==null&&s.buffer<0);
 return `<div class="race-numbers">${[['Loppuaika',hm(end)],['Maalissa',raceClock(r.start,end)],['Vauhti liikkeellä',pace(r.moving.reduce((a,b)=>a+b,0),168.7)],['Huoltoihin',duration(r.breaks.reduce((a,b)=>a+b,0))]].map(([k,v])=>`<div><small>${k}</small><strong>${v}</strong></div>`).join('')}</div>
 <div class="race-status ${missed.length||delta<0?'warning':''}">${delta===0?'Aikataulu vastaa tavoitetta.':duration(Math.abs(delta))+(delta>0?' alle tavoiteajan.':' yli tavoiteajan.')} ${missed.length?'Aikaraja ylittyy. Tarkista '+missed.map(s=>s.name).join(', ')+'.':'Kaikki aikarajat täyttyvät.'}</div>`;
}
function raceResult(r,i){
 const s=splits(r)[i];
 return `<span><small>Vauhti</small>${pace(r.moving[i],legKm(i))}</span><span><small>Perillä</small>${raceClock(r.start,s.arrive)}</span>
 ${i<7?`<span><small>Lähtö</small>${raceClock(r.start,s.leave)}</span>`:''}
 ${s.buffer===null?'':`<span class="${s.buffer<0?'msg':'green'}"><small>Rajaan ${stages[i][2]} h</small>${s.buffer<0?'−':'+'}${hm(Math.abs(s.buffer))}</span>`}`;
}
function raceView(){
 const r=raceDraft??=S.race||defaultRace();station=0;
 return pageTitle('Kisasuunnitelma','NUTS Karhunkierros 166 km · 28.–29.5.2027',false)+`
 <div class="race-jump">${button('Vauhti ja huollot','toStages','quiet','clock')}${button('Kysy valmentajalta','raceCoach','quiet','chat')}</div>
 <section class="panel map-panel">
 <iframe id="mapFrame" title="Karhunkierros 3D" src="/reitti/index.html" allow="fullscreen" allowfullscreen></iframe>
 <div class="map-clock" id="mapClock"></div>
 <div class="map-controls">${button('Koko reitti','station:0','quiet','mountain')}
 <select id="station" aria-label="Kohdista kartta huoltopisteeseen">${opt(0,'Kohdista huoltoon',station)+stages.map(([n,d],i)=>opt(i+1,n+' · '+num(d)+' km',station)).join('')}</select>
 <a href="/reitti/index.html" target="_blank" rel="noopener">Avaa kartta ${icon('external',16)}</a></div>
 </section>
 <section class="panel inset race-form">
 <div class="between"><h2>Vauhti ja huollot</h2>${button('Tulosta','print','quiet')}</div>
 <p class="muted" id="raceIntro">Laskentamatka 168,7 km · Nousua 2 436 m · Aikaraja 36 h. ${!S.race?'Aluksi näet muokattavan 30 tunnin esimerkin.':''}</p>
 <div class="controls">
 <label>Lähtö 28.5.<input type="time" value="${r.start}" id="r-start"></label>
 <label>Tavoite (h)<input id="r-hour" type="number" inputmode="numeric" min="1" max="72" value="${Math.floor(r.target/60)}"></label>
 <label>Minuutit<input id="r-min" type="number" inputmode="numeric" min="0" max="59" value="${r.target%60}"></label>
 ${button('Jaa tasavauhdilla','distribute','quiet','clock')}</div>
 <small>Jako vähentää tauot tavoiteajasta ja korvaa etappien ajat matkan suhteessa. Voit hienosäätää jokaista etappia erikseen.</small>
 <div id="raceSummary">${raceSummary(r)}</div>
 ${stages.map(([name,d],i)=>`<div class="stage" id="stage${i}">
 <button class="stage-name" data-action="station:${i+1}">${icon('flag',17)}<span>${name} · ${num(d)} km<small>${stages[i-1]?.[0]||'Ruka'} → ${num(legKm(i))} km${[2,3,4].includes(i)?' · Huoltokassi':''}</small></span></button>
 <label>Etappi (min)<input type="number" inputmode="numeric" id="r-leg${i}" min="1" max="1800" value="${r.moving[i]}"></label>
 <label>Tauko (min)<input type="number" inputmode="numeric" id="r-stop${i}" min="0" max="600" value="${r.breaks[i]}" ${i===7?'disabled':''}></label>
 <div class="result" id="res${i}">${raceResult(r,i)}</div>
 <input class="stage-note" id="r-note${i}" aria-label="Muistiinpanot ${num(d)} km" placeholder="Huolto, varusteet, muistettavaa…" maxlength="400" value="${E(r.notes[i])}"></div>`).join('')}
 <label>Omat kisamuistiinpanot<textarea id="r-memo" maxlength="2000">${E(r.memo)}</textarea></label>
 <p class="muted">Aikaraja koskee huollosta lähtöä, maalissa saapumista. Matkat ovat arvioita. <a target="_blank" rel="noopener" href="https://nutskarhunkierros.fi/fi/matkat/166km/">Tarkista järjestäjän reittitiedot</a>.</p>
 <div class="between sticky-save"><span id="raceState" role="status">${raceDirty?'Tallentamattomia muutoksia':S.race?'Suunnitelma tallennettu':'Esimerkki'}</span>${button('Tallenna suunnitelma','raceSave','','check')}</div>
 </section>`;
}
function readRace(){
 const n=id=>val(id)===''?NaN:Number(val(id));
 const min=n('r-min'),hours=n('r-hour');
 return {start:val('r-start'),target:min>=0&&min<60&&Number.isInteger(hours)?hours*60+min:NaN,
  moving:stages.map((_,i)=>n('r-leg'+i)),breaks:stages.map((_,i)=>n('r-stop'+i)),
  notes:stages.map((_,i)=>val('r-note'+i)),memo:val('r-memo')};
}
function updateRace(){
 const r=readRace(),ok=validRace(r);raceDirty=true;
 if(ok)raceDraft=r;
 $('raceSummary').innerHTML=ok?raceSummary(r):'<p class="msg">Tarkista lähtö, tavoite, etappien kestot ja tauot.</p>';
 stages.forEach((_,i)=>$('res'+i).innerHTML=ok?raceResult(r,i):'');
 showMapClock();
 $('raceState').textContent=ok?'Tallentamattomia muutoksia':'Tarkista arvot ennen tallennusta';
}
let mapObserver;
function showMapClock(){
 const doc=$('mapFrame')?.contentDocument,display=$('mapClock');
 if(!doc||!display)return;
 const d=Number(doc.getElementById('km')?.textContent?.replace(',','.'));
 const r=readRace();
 if(!validRace(r)){display.textContent='Tarkista suunnitelman arvot.';return}
 const est=estimateAt(r,d);
 if(!est){display.textContent='Karttaa ladataan…';return}
 const s=est.next;
 const next=est.atStop?(s.km===168.7?'Maali · Ruka':s.name+' · lähtö '+raceClock(r.start,s.leave)):s.name+' · '+raceClock(r.start,s.arrive);
 const title=(S.race||raceDirty?'Aika-arvio':'Esimerkki')+' · '+num(d)+' km';
 display.innerHTML='<span>'+icon('clock',17)+E(title)+' <b>'+est.time+'</b></span><span>'+E(next)+'</span>';
}
function linkMap(){
 const frame=$('mapFrame');
 if(!frame)return;
 frame.addEventListener('load',()=>{
  if(!$('mapFrame')||$('mapFrame')!==frame)return;
  const km=frame.contentDocument?.getElementById('km');
  if(!km)return;
  mapObserver=new MutationObserver(showMapClock);
  mapObserver.observe(km,{childList:true,characterData:true,subtree:true});
  showMapClock();
 });
}
function jumpStation(n){
 const frame=$('mapFrame'),doc=frame.contentDocument;
 const b=n?doc?.getElementById('rows')?.children[n]:doc?.getElementById('fit');
 if(!b){notify('Kartta latautuu vielä.');return}
 station=n;$('station').value=n;
 b.click();frame.scrollIntoView({block:'center'});
}
export {validRace,splits,defaultRace,stages,distribute,raceClock,estimateAt};
