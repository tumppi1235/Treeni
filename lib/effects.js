import {programmeEffects,confirmedIntensity} from './purpose.js';
import {activityPhases,phaseTargets} from './activity-phases.js';
import {PK_LIMIT,heartRateTime} from './heart-rate.js';
import {adaptiveDurations} from './adaptive.js';
import {garminEffort,plus,diff,sum,weekData,weekVolume,plannedVolume,plannedElevation,planParts,partSignature,personalCheck,focusWeek,matchedPlan,hardPart,strengthPart} from './training.js';

// Tavoitteet ovat harjoitusten ominaisuuksia. Yksi minuutti voi liittyä
// sekä mäkeen että tehoon, mutta kokonaisaikaan se kertyy vain kerran.
const effectNames={base:'Peruskestävyys',tempo:'Teho / VK ja MK',speed:'Nopeus',coordination:'Koordinaatiot',jumps:'Loikat',core:'Keskivartalo',strength:'Voima',hill:'Mäkityö',up:'Nousu',long:'Pisin lenkki',total:'Kokonaisaika'};
const tenthEffect=n=>Math.round(n*10)/10;
const footSport=s=>/running|juoks|walk|kävel|vaell|hik(e|ing)|^run$/i.test(s||'');
const strengthSport=s=>/strength|weight_training|voima|lihaskunto/i.test(s||'');
const hillText=t=>/mäki|mäessä|ylämä|mäkis|verttitonni/i.test(t);
function effectDuration(t){
 const m=t.replace(/,/g,'.').match(/\b(\d+(?:\.\d+)?)\s*(?:[–-]\s*\d+(?:\.\d+)?\s*)?(min|h)\b/i);
 return m?Number(m[1])*(m[2].toLowerCase()==='h'?60:1):0;
}
function partEffects(text){
 const t=text.replace(/,/g,'.');
 // A check on an either/or day does not tell which alternative was chosen.
 const alternative=/\btai\b/i.test(t)&&strengthPart(t)&&(phaseTargets(t).coordination||phaseTargets(t).jumps);
 const rep=t.match(/(\d+)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(min|sek|ek|s|km)\b/i);
 const n=rep?+rep[1]:0;
 const work=rep?n*Number(rep[2])*({min:1,sek:1/60,ek:1/60,s:1/60,km:0}[rep[3].toLowerCase()]):effectDuration(t);
 const fast=/nopeus|sprint|kiihdyty/i.test(t)||rep&&work>0&&work/n<=1&&!/\bVK/i.test(t);
 const tempo=/\bVK/i.test(t)||/reipas/i.test(t)&&!/\bPK/i.test(t)||rep&&!fast;
 return {base:/\bPK|pitkis/i.test(t)&&!rep?work:0,tempo:tempo?work:0,
  ...phaseTargets(alternative?'':t),speed:fast?1:0,strength:!alternative&&strengthPart(t)?1:0,hill:hillText(t)&&!/pitkis/i.test(t)?work:0};
}
function planEffects(p){
 const parts=planParts(p).map(partEffects);
 const duration=plannedVolume(p);
 const long=/pitkis/i.test(p.name),distance=long&&duration.hasDistance;
 const total={...Object.fromEntries(['coordination','jumps','core'].map(k=>[k,Number(parts.some(t=>t[k]))])),base:sum(parts,'base'),tempo:sum(parts,'tempo'),speed:Number(parts.some(t=>t.speed)),
  strength:parts.some(t=>t.strength)?1:0,hill:sum(parts,'hill'),up:plannedElevation(p)||0,
  long:long?(distance?duration.km:duration.minutes):0,total:duration.hasTime?duration.minutes:0};
 // Ohjelmassa on myös lenkkejä, joiden vedot sisältyvät PK-kestoon.
 if(/sisält|sis\./i.test(p.name))total.base=Math.max(0,total.base-total.tempo);
 if(!duration.hasTime&&duration.partial)total.tempo=0;
 return {parts,total,longUnit:distance?'km':'min'};
}
function effortProfile(a){
 const minutes=Number(a.minutes)||0,own=programmeEffects(a);
 const foot=footSport(a.sport),strength=strengthSport(a.sport);
 const endurance=foot||/cycl|bik|pyör|ski|hiiht|swim|uinti|rowing|soutu/i.test(a.sport);
 const physiology=heartRateTime(a),{basis,low,high,coverage}=physiology;
 const measured=!!basis,byPulse=basis==='samples'||basis==='max';
 const estimate=byPulse||measured&&endurance;
 // Oma minuuttimäärä syrjäyttää arvion. PK ja teho yhdessä enintään kesto.
 const tempo=Math.min(minutes,own.tempo??(measured&&endurance?Math.min(high,Math.max(0,minutes-(own.base||0))):0));
 const base=Math.min(minutes-tempo,own.base??(estimate?low:0));
 const evidence=garminEffort(a);
 const hillProfile=a.garmin?.hills?.climbs?a.garmin.hills:a.hillProfile??a.garmin?.hills;
 const hillEstimated=!!(foot&&own.hill==null&&hillProfile?.climbs>=2&&hillProfile.seconds>0);
 const hill=Math.min(minutes,own.hill??(hillEstimated?tenthEffect(hillProfile.seconds/60):0));
 // A confirmed easy goal does not erase the physiological load.
 const load=Math.max(tempo,endurance?high||0:0);
 const hard=confirmedIntensity(a)||!!a.quality||a.rpe>=8||load>=10&&load>=minutes*.25||evidence.hard;
 const strengthEstimated=own.strength==null&&!strength&&evidence.strength;
 return {foot,hard,high,physiology,measured,estimate,basis,byPulse,hillProfile,hillEstimated,strengthEstimated,
  uncertain:endurance&&(!measured||basis==='samples'&&coverage<minutes*.8),
  values:{base,tempo,speed:own.speed??Number(evidence.speed),strength:own.strength??Number(strength||strengthEstimated),
   hill,up:a.up||0,long:foot?minutes:0,total:minutes}};
}
// Tunnista nopeustyö harjoituksen sisällöstä, ei sykkeestä tai pelkästä päivästä.
function speedEvidence(s,w,focus,a){
 if(a.effects?.speed!=null)return a.effects.speed?'Oma merkintä':'';
 if(!footSport(a.sport))return '';
 if(garminEffort(a).speed)return a.garmin.intervals.source==='laps'?'Garmin · työ- ja palautuskierrokset':'Garmin · toistuvat vauhdin tai tehon muutokset';
 const words=[a.name,a.trainingNote].filter(Boolean).join(' ');
 if(!/\b(?:ei|ilman|jätin|väliin)\b/i.test(words)&&partEffects(words).speed)return 'Treenin kuvaus';
 const choice=s.clubChoices?.[a.date];
 const c=focus.clubs.find(slot=>slot.date===a.date);
 if(!c?.done||c.skip||c.sunday)return '';
 const same=w.actual.filter(x=>x.date===a.date&&footSport(x.sport));
 const marked=same.filter(x=>x.club||x.match?.clubDone);
 const source=choice?.activityId||(marked.length===1?marked[0].id:same.length===1?same[0].id:null);
 if(!source||source!==a.id)return '';
 if(c.target&&partEffects(c.target.text).speed)return 'Sykeklubi · vahvistettu korvaus';
 return c.known&&partEffects(c.text).speed?'Sykeklubi · nopeus ohjelmassa':'';
}
// Compare one observed group to a single nearby target without assigning it.
// A same-week comparison can explain shared training effect on a different day.
function intervalComparison(a,targets,linked){
 // A confirmed set supersedes automatic interval detection in coaching.
 if(a.effects?.reps||a.effects?.purpose==='pk')return null;
 const obs=a.garmin?.intervals;
 if(!garminEffort(a).structured||!/running|juoks|^run$/i.test(a.sport)||
    a.match?.status==='rejected'||(obs.speed?a.effects?.speed===0:a.effects?.tempo===0))return null;
 const choices=[];
 for(const t of targets){
  if(linked&&t.p.id!==linked||t.x.done||Math.abs(diff(t.p.date,a.date))>4)continue;
  const reps=t.x.parts.flatMap((part,index)=>{
   const m=part.match(/(\d+)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(min|sek|ek|s|km|m)\b/i);
   return m&&!t.x.checked[index]?[m]:[];
  });
  // Mixed sets such as 5 × 1 km + 6 × 2 min have no single representative duration.
  if(reps.length!==1)continue;
  const [,n,len,unit]=reps[0],u=unit.toLowerCase(),distance=['km','m'].includes(u);
  const target=Number(len.replace(',','.'))*(u==='km'?1000:u==='min'?60:1);
  const observed=distance?obs.medianMetres:obs.medianSeconds;
  if(!observed||!target||!Number(n))continue;
  const ratio=observed/target;
  if(!linked&&(ratio<.5||ratio>2))continue;
  const score=Math.abs(Math.log(ratio))+.08*Math.abs(diff(t.p.date,a.date))+.2*Math.abs(Math.log(obs.count/Number(n)));
  const suffix=distance?' m':' s';
  const text='Simpasen tavoite on '+n+' × '+target+suffix+'. Garminista erottuu arviolta '+obs.count+
   ' työosuutta, joiden mediaani on '+observed+suffix+'. '+(Number(n)===obs.count&&Math.abs(1-ratio)<=.1?
    'Määrä ja pituus ovat lähellä tavoitetta. Tarkista vielä teho ja palautukset.':'Määrä tai pituus poikkeaa tavoitteesta.');
  choices.push({t,score,text});
 }
 return choices.sort((a,b)=>a.score-b.score)[0];
}
function trainingEffects(s,from,mode=2){
 const w=weekData(s,from),goal=weekVolume(s,w),focus=focusWeek(s,from,mode);
 const targets=w.planned.map((p,i)=>({p,x:w.progress[i],...planEffects(p)}));
 const longTarget=targets.find(t=>t.total.long);
 const rows=w.actual.map(recording=>{
  // All downstream views use the same derived credit. No changes to the diary.
  const a={...recording,effects:programmeEffects(recording)};
  const profile=effortProfile(recording),speedSource=speedEvidence(s,w,focus,a);
  profile.values.speed=Number(!!speedSource);
  const phases=activityPhases(s,w,focus,recording,profile);
  return {a,...profile,speedSource,phases};
 });
 // Only valid HR samples contribute to the measured distribution. Zone
 // estimates are available per activity but are never added to these seconds.
 const sampled=rows.filter(r=>r.basis==='samples');
 const physiology={limit:PK_LIMIT,recordings:rows.length,sampled:sampled.length,
  seconds:sampled.reduce((n,r)=>n+r.a.garmin.hrTime.seconds,0),
  pkSeconds:sampled.reduce((n,r)=>n+r.a.garmin.hrTime.pkSeconds,0)};
 const metrics=Object.entries(effectNames).map(([key,name])=>{
  const longest=key==='long';
  const unit=longest?longTarget?.longUnit||'min':({speed:'krt',coordination:'krt',jumps:'krt',core:'krt',strength:'krt',up:'m'}[key]||'min');
  const plans=targets.filter(t=>t.total[key]>0&&(!longest||t.longUnit===unit)).map(t=>({date:t.p.date,plan:t.p.id,value:tenthEffect(t.total[key])}));
  const target=longest?Math.max(0,...plans.map(p=>p.value)):tenthEffect(sum(plans,'value'));
  const actual=rows.map(({a,values,estimate,basis,hillEstimated,strengthEstimated,speedSource,phases})=>({date:a.date,minutes:a.minutes,
   purpose:a.effects.purpose,
   ...(['base','tempo'].includes(key)?{hrBasis:key==='base'&&a.effects.baseEstimated?'ownEstimate':a.effects?.[key]!=null?'manual':basis}:{}),
   source:['coordination','jumps','core'].includes(key)?phases.find(x=>x.key===key)?.source:key==='speed'?speedSource:key==='hill'?hillEstimated?'Garmin · korkeusprofiili':'Oma merkintä':
    key==='strength'&&strengthEstimated?'Garmin · sarjat ja toistot':null,
   value:tenthEffect(longest&&unit==='km'?(footSport(a.sport)?a.km||0:0):values[key]),
   estimated:key==='base'&&a.effects.baseEstimated?true:['coordination','jumps','core'].includes(key)?!!phases.find(x=>x.key===key)?.estimated:key==='base'&&a.effects?.base==null&&phases.some(x=>x.key==='warmup'&&x.minutes&&x.estimated)?true:key==='hill'?hillEstimated:key==='strength'?strengthEstimated:key==='speed'?speedSource.startsWith('Garmin'):
    !!(estimate&&['base','tempo'].includes(key)&&a.effects?.[key]==null)
  })).filter(v=>v.value>0);
  const measured=longest?Math.max(0,...actual.map(t=>t.value)):tenthEffect(sum(actual,'value'));
  // Rastitus ja saman treenin mittaus eivät ole kaksi eri suoritusta.
  let checked=0;
  if(['speed','strength','hill','coordination','jumps','core'].includes(key)){
   for(const t of targets){
    const credits=t.parts.map((v,i)=>{
     if(!v[key]||!t.x.checked[i])return 0;
     const day=t.x.replacements[i]?.date;
     const candidates=rows.filter(r=>day?r.a.date===day:matchedPlan(s,r.a)===t.p.id);
     if(candidates.length===1&&candidates[0].a.effects?.[key]!=null)return 0;
     return v[key];
    });
    checked+=key==='hill'?credits.reduce((n,v)=>n+v,0):Number(credits.some(Boolean));
   }
  }
  checked=tenthEffect(checked);
  const value=Math.max(measured,checked);
  const incomplete=key==='hill'?rows.some(r=>r.foot&&r.a.effects?.hill==null&&!r.hillProfile&&
   (hillText(r.a.trainingNote||'')||/hill (reps|repeats|intervals)/i.test(r.a.trainingNote||'')||
    r.a.up>=100&&r.a.km>0&&r.a.up/r.a.km>=20)):
   ['base','tempo'].includes(key)&&rows.some(r=>r.uncertain&&r.a.effects?.[key]==null);
  const estimated=actual.some(t=>t.estimated)||key==='total'&&!!goal.missing||key==='hill'&&checked>measured;
  const percent=target>0&&!(incomplete&&!value)?Math.round(100*value/target):null;
  return {key,name,unit,value,target:target||null,percent,estimated,incomplete,checked,plans,actual};
 });
 const sessions=rows.map(({a,values,foot,hard,high,physiology,estimate,basis,hillProfile,hillEstimated,speedSource,phases})=>{
  const impacts=[];
  const choice=s.clubChoices?.[a.date],club=focus.clubs.find(c=>c.date===a.date);
  const rep=choice?.replacement;
  const selected=rep&&targets.find(t=>t.p.id===rep.id&&partSignature(t.p)===rep.signature);
  const slot=selected?.parts[rep.index];
  const linked=matchedPlan(s,a);
  const pending=!!(choice?.status==='planned'&&club?.known&&!club.done&&!club.skip&&slot&&
   club.options.some(t=>t.p.id===rep.id&&t.index===rep.index)&&!selected.x.checked[rep.index]&&!personalCheck(s,selected.p,rep.index)&&(!linked||linked===rep.id)&&
   !selected.x.replacements[rep.index]?.done&&!a.match?.applied&&a.match?.status!=='rejected'&&
   !(slot.tempo&&a.effects?.tempo===0)&&!(slot.speed&&a.effects?.speed===0)&&(slot.strength?values.strength:foot&&(slot.speed||slot.tempo?hard||values.speed:!hard)));
  const add=(t,key,text)=>impacts.push({date:t.p.date,plan:t.p.id,key,text});
  const closest=(key)=>targets.filter(t=>t.total[key]&&!t.x.done)
   .sort((a1,b)=>Math.abs(diff(a.date,a1.p.date))-Math.abs(diff(a.date,b.p.date)))[0];
  const comparison=intervalComparison(a,targets,linked||selected?.p.id);
  if(comparison)add(comparison.t,'intervals',comparison.text);
  const speed=selected?.total.speed?selected:closest('speed');
  if(foot&&speed&&(hard||values.speed)){
   const confirmed=speed.parts.some((v,i)=>v.speed&&speed.x.checked[i]);
   if(values.speed)add(speed,'speed','Sama nopeustavoite kuin ohjelman vedoissa. '+speedSource+'.');
   else if(!confirmed&&a.effects?.speed==null&&!comparison)add(speed,'speed','Tehoa kertyi. Jos teit myös nopeustyötä, merkitse se tarkennuksiin.');
  }
  const tempo=closest('tempo');
  const hill=closest('hill');
  if(hill&&values.hill)add(hill,'hill','Mäkityö tukee viikon mäkitavoitetta. Ohjelman osuus jää erikseen vahvistettavaksi.');
  if((hard||values.tempo>=5)&&tempo&&a.effects.tempo!==0){
   add(tempo,'tempo',tempo.total.hill&&!values.hill?'Tehokuorma on osin yhteinen. Mäkityötä ei ole vahvistettu.':'Huomioi kertynyt teho seuraavan tehotreenin määrässä.');
  }
  const base=closest('base');
  if(base&&values.base>0&&(a.effects.base!=null||!hard||phases.some(p=>p.key==='warmup'&&p.minutes)))add(base,'base','Kevyet minuutit kerryttävät viikon peruskestävyyttä.');
  const gym=closest('strength');
  if(gym&&values.strength)add(gym,'strength','Voimaharjoitus kerryttää viikon voimatavoitetta.');
  return {date:a.date,minutes:a.minutes,hard,high,values,estimate,hrBasis:basis,physiology,impacts,speedSource,phases,
   purpose:a.effects.purpose,baseEstimated:!!a.effects.baseEstimated||a.effects.base==null,
   baseSource:a.effects.baseEstimated?'ownEstimate':a.effects.base!=null?'manual':basis,
   ...(values.hill?{hillMinutes:values.hill,hillEstimated,...(hillEstimated?{climbs:hillProfile.climbs,gain:hillProfile.gain}:{})}:{}),
   confirm:pending?{plan:rep.id,part:rep.index,date:selected.p.date,text:selected.x.parts[rep.index]}:null};
 });
 // Varaus ohjaa yhtä viikon voimakertaa. Se ei kasvata toteumaa tai kuittaa ohjelmaa.
 const strength=metrics.find(m=>m.key==='strength');
 const sunday=focus.clubs.find(c=>c.sunday&&c.chosen&&!c.done&&!c.skip&&c.date>=s.today);
 strength.bookedDate=sunday?.date??null;
 const bookedPlan=sunday?.target?.p.id??sunday?.options.filter(t=>t.p.date>=s.today).at(-1)?.p.id;
 const sameDayLong=sunday&&targets.some(t=>t.p.date===sunday.date&&t.total.long&&!t.x.done);
 const bookingNote='Olet varannut sunnuntain Sykeklubin voimatreenin.'+
  (sameDayLong?' Pidä pitkis etusijalla ja sovita voima palautumiseen.':'');
 const recommendations=[];
 const hardDays=s.activities.filter(a=>a.date<=s.today&&a.date>=plus(from,-1)&&a.date<=w.to&&effortProfile(a).hard);
 const raceWeek=focus.raceWeek;
 for(const t of targets){
  const p=t.p,d=p.date;
  if(raceWeek||d<s.today||t.x.done||rows.some(r=>r.a.date===d))continue;
  const yesterday=hardDays.some(a=>a.date===plus(d,-1));
  const recent=hardDays.some(a=>a.date<d&&diff(d,a.date)<=4);
  const suggest=(title,reason,priority,alternative)=>recommendations.push({date:d,title,reason,...(priority?{priority,alternative}:{})});
  const booked=t.total.strength&&sunday&&d<sunday.date;
  const reserved=booked&&(p.id===bookedPlan||strength.value+1>=strength.target);
  const satisfied=t.total.strength&&(strength.value>=strength.target||t.parts.some((v,i)=>v.strength&&t.x.checked[i]));
  const recentHill=rows.find(r=>r.values.hill>=10&&r.a.date<d&&diff(d,r.a.date)<=3);
  if(t.total.long&&sameDayLong&&d===sunday.date){
   suggest('Pidä pitkis etusijalla','Sunnuntain voima on varattu erikseen. Kevennä sitä tai jätä se väliin, jos pitkis kuormittaa.','long',p.name);
  }else if(t.total.hill&&!t.total.long&&recentHill&&!t.parts.some((v,i)=>v.hill&&t.x.checked[i])){
   suggest('Kevennä mäkitreeniä','Mäkityötä kertyi jo aiemmin tällä viikolla. Jätä uudet kovat mäet väliin ja liiku kevyesti tai lepää palautumisen mukaan.','hill');
  }else if(yesterday&&!t.total.long){
   suggest('Lepo tai kevyt liikkuminen','Edellisen päivän treeni kuormitti. '+
    (booked?bookingNote:'Jätä seuraava tehoharjoitus väliin, jos et ole palautunut.'),booked?'strength':null);
  }else if(t.total.speed&&(recent||rows.some(r=>r.values.speed))&&t.total.base&&!t.parts.some((v,i)=>v.base&&t.x.checked[i])){
   const verified=t.parts.some((v,i)=>v.speed&&t.x.checked[i]);
   const met=metrics.some(m=>m.key==='speed'&&m.percent>=100);
   suggest('Kevyt PK · enintään '+Math.round(t.total.base)+' min',verified||met?'Nopeustavoitteeseen on jo kertynyt harjoitus. Voit jättää lisävedot väliin.':'Viikolla on jo tehoharjoitus. Tarkista veto-osuus ennen uusien vetojen lisäämistä.');
  }else if(t.total.hill&&t.total.tempo&&recent){
   if(!t.parts.some((v,i)=>v.hill&&t.x.checked[i]))suggest('Säilytä mäki, sovita teho','Viikolla on jo tehoharjoitus. Tee mäet kevyemmin, jos kuormitus vielä tuntuu.');
  }else if((reserved||satisfied)&&!t.total.long){
   const remaining=t.x.parts.filter((_,i)=>!t.parts[i].strength&&!t.x.checked[i]&&!t.x.replacements[i]);
   suggest(remaining.join(' + ')||'Lepo tai kevyt liikkuminen',reserved?bookingNote:'Voimaosuus on jo tehty.','strength');
  }else if(t.total.strength&&!t.total.long&&recent&&focus.clubs.some(c=>c.date===d&&!c.done&&!c.skip&&hardPart(c.text))){
   suggest('Painota voimaa','Viikolla on jo tehoharjoitus. Voit jättää klubin kovat vedot väliin.');
  }
 }
 for(const r of recommendations){
  if(r.priority!=='strength')continue;
  r.alternative=r.title;
  const c=focus.clubs.find(c=>c.date===r.date&&!c.sunday&&!c.skip&&!c.done&&!c.holiday);
  if(c)r.reason+=' Jos osallistut tänään klubille, tee vain kevyt osuus.';
 }
 recommendations.push(...adaptiveDurations(s,w,metrics,recommendations,mode));
 return {from,to:w.to,metrics,sessions,physiology,recommendations};
}
function effectSummary(e){
 return {from:e.from,physiology:e.physiology,metrics:e.metrics.map(({plans,actual,...m})=>m),recommendations:e.recommendations,
  sessions:e.sessions.map(({date,minutes,high,hard,hrBasis,physiology,purpose,baseEstimated,baseSource,phases,values,impacts,confirm,speedSource,hillMinutes,hillEstimated,climbs,gain})=>({date,minutes,high,hard,hrBasis,physiology,purpose,baseEstimated,baseSource,phases,values,impacts,confirm,speedSource,hillMinutes,hillEstimated,climbs,gain}))};
}
const garminInstructions=' Vahvistettu manualEffects.purpose määrittää ohjelman harjoitusvaikutuksen. pk on koko kesto PK:ta, core pelkkä keskivartalo, strength voima, vk ja mk tehopainotus, mixed yhdistelmä. coreRounds on kierrosmäärä yhdessä harjoituksessa. reps ja repMetres kertovat käyttäjän vahvistamat vedot, baseEstimated tarkoittaa arviota. Älä kuittaa yksittäistä ohjelmaosuutta tai muuta tallennettua aikaa näiden perusteella. Fysiologinen PK-aika on mitattu syke alle '+PK_LIMIT+' bpm. Rajasyke ei kuulu PK-aikaan. garmin.hrTime.pkSeconds on tämä aika sekunteina ja seconds on mitattu aika. Älä lisää siihen verryttelyä tai Garminin alueita toistamiseen. Garmin-havainnot ovat mittauksia ja arvioita. Huomioi manualEffects-korjaukset ensin, myös nolla. intervals on havaittu työ–palautusrytmi (laps = kierrokset, stream = arvio mittaussarjoista). Vertaa työosuuksien määrää, keston ja matkan mediaania, palautuksia, vauhtia (m/s), tehoa (W), askeltiheyttä, sykettä ja maastoa suunnitelmaan. Älä oleta täsmällistä vetosarjaa, kävelypalautusta tai klubikäyntiä. Korkeusprofiili kertoo nousutyöstä, sarjat ja toistot voimasta, ei ohjelman kierrosten toteumasta. aerobic ja anaerobic ovat Garminin harjoitusvaikutuksia asteikolla 0–5, load on harjoituskuorma. powerZones on sekunteja tehoalueittain. Älä laske niitä yhteen sykealueiden tai työajan kanssa. Älä päättele yksittäisestä arvosta palautumista tai kunnon muutosta.';
const effectInstructions=garminInstructions+' sessions.phases erottaa alkuhölkän, tekniikan, pääosuuden ja mahdollisen keskivartalon. estimated on arvio. Koordinaatiot, loikat ja core ovat erillisiä harjoituskertoja saman tallenteen sisällä. Älä laske niitä uusiksi suorituksiksi, täydeksi voimatreeniksi tai nopeusvedoiksi. Klubin tavanomainen rakenne on oletus. possibleCore ei ole toteuma.'+' Hyödynnä effects-tietoja. Yksi suoritus voi vaikuttaa useaan tavoitteeseen. Prosentit kertovat tavoitemäärien vertailun, eivät kunnon muutosta tai tarkkaa harjoitusosumaa. Käytä valmiita values.base- ja values.tempo-minuutteja. hrBasis kertoo lähteen (samples = sykenäytteet, max = maksimisykearvio, zones = karkea aluearvio). Keskisyke ei kerro aikaa rajan alla. Älä päättele vetoja, mäkiä tai osallistumista pelkän sykkeen perusteella. Älä lisää tehoa vain puuttuvan prosentin takia. Huomioi kokonaistyö kerran.'+
 ' Voiman bookedDate kertoo sunnuntaille varatusta voimatreenistä. Varaa sille yksi voimakerta viikon suunnittelussa. Älä laske sitä tehdyksi, ehdota samaa voimaa toistamiseen tai kasaa rästejä. Aseta pitkis ja palautuminen etusijalle.'+
 ' hillMinutes on mäkityön kesto. hillEstimated tarkoittaa Garminin korkeusprofiilista arvioitua nousuaikaa. Se ei vahvista harjoituksen tarkkoja vetoja tai tehoa. Huomioi aiemmat nousut ennen uutta mäkitreeniä. Noudata priority-merkinnällä annettuja päiväohjeita.';
export {garminInstructions,planEffects,effortProfile,trainingEffects,effectSummary,effectInstructions};
