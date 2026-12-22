import {purposeLabel,programmeEffects} from './purpose.js';
import {PK_LIMIT} from './heart-rate.js';

// A booking supplies context only for a matching recording. No attendance,
// plan completion or exact exercise series is written back by this analysis.
const phaseRound=n=>Math.round(n*10)/10;
const phaseRun=a=>/running|juoks|^run$/i.test(a.sport);
function recordedClub(s,w,focus,a){
 const day=focus.clubs.find(c=>c.date===a.date);
 const choice=s.clubChoices?.[a.date];
 if(!day||day.sunday||day.skip||choice?.status==='skip'||!day.chosen||a.match?.status==='rejected')return null;
 const matches=w.actual.filter(x=>x.date===a.date);
 const marked=matches.filter(x=>x.club||x.match?.clubDone);
 const runs=matches.filter(phaseRun);
 const linked=choice?.activityId?matches.find(x=>x.id===choice.activityId):marked.length?marked.length===1&&marked[0]:runs.length===1&&runs[0];
 if(linked!==a||!phaseRun(a)||!(a.minutes>=25))return null;
 if(!marked.length&&!choice?.activityId&&(day.holiday||a.minutes>135||a.plan&&!day.done))return null;
 return day;
}
function phaseTargets(text){
 const t=String(text||'');
 return {coordination:Number(/koordina|juoksutekniik|juoksudrill/i.test(t)),
  jumps:Number(/loik[ka]|plyometr|hyppely|hypyt|hyppyjä/i.test(t)),
  core:Number(/\bcore\b|keskivartal|lankutus/i.test(t))};
}
function primaryWork(g,v,p,profile,own){
 const hr=p.workHR,threshold=g.thresholdHR;
 const evidence=[hr?'syke '+Math.round(hr):'',p.workSpeed?'vauhti '+(p.workSpeed*3.6).toFixed(1).replace('.',',')+' km/h':'',
  p.workPower?Math.round(p.workPower)+' W':'',p.workCadence?Math.round(p.workCadence)+' askelta/min':''].filter(Boolean);
 const result=(label,why)=>({label:'Pääosuus · '+label,source:[why,...evidence].join(' · ')});
 if(v.hill>=5&&g.hills?.climbs>=2)return result('mäkikestävyys','Toistuvat nousut');
 if(v.speed&&own.speed!=null)return result('nopeus','Oma merkintä');
 if(v.speed&&g.intervals?.speed)return result('nopeus','Lyhyet työosuudet ja palautukset');
 const quality=!profile.byPulse&&own.tempo==null&&(/^(TEMPO|THRESHOLD|VO2MAX|ANAEROBIC)$/.test(g.benefit)||threshold>=100&&hr>=threshold);
 if(v.tempo>=5&&v.tempo>=.25*(v.tempo+v.base)||quality&&v.tempo>=3)
  return result('tehokestävyys',own.tempo!=null?'Oma tehomerkintä':profile.byPulse?'Syke vähintään '+PK_LIMIT+' bpm':quality?'Tehoalueet ja Garminin kuormitustiedot':'Aikaa sykealueilla 4–5');
 if(quality&&own.base==null)return result('todennäköisesti tehopainotteinen',hr>=threshold?'Pääosuuden syke suhteessa kynnykseen':'Garminin harjoitusvaikutus');
 if(v.base>0&&v.base>=2*v.tempo&&v.base>=.45*(p.workSeconds/60||v.total))
  return result('peruskestävyys',own.base!=null?'Oma PK-merkintä':profile.byPulse?'Syke pääosin alle '+PK_LIMIT+' bpm':'Pääosin matalia sykealueita');
 if(!profile.measured&&own.base==null&&g.benefit==='BASE')return result('todennäköisesti peruskestävyys','Garminin harjoitusvaikutus');
 return result('painotus avoin','Tietoa ei ole riittävästi erotteluun');
}
function activityPhases(s,w,focus,a,profile){
 const phases=[],v=profile.values,g=a.garmin||{},p=g.phases||{},own=programmeEffects(a);
 const club=recordedClub(s,w,focus,a),run=phaseRun(a);
 const text=club?.known?club.text:'',program=phaseTargets(text);
 const duration=v.total;
 const elapsed=a.via==='Intervals.icu'&&g.elapsedSeconds>duration*60+30&&g.elapsedSeconds<=duration*75&&
  Math.abs((p.warmupSeconds||0)+(p.drillSeconds||0)+(p.workSeconds||0)+(p.tailSeconds||g.cooldownSeconds||0)-g.elapsedSeconds)<=60;
 const recordingMinutes=elapsed?g.elapsedSeconds/60:duration;
 const add=(key,label,minutes,source,estimated=true)=>phases.push({key,label,minutes,source,estimated});
 const limit=(v,cap)=>Math.max(0,Math.min(cap,phaseRound(v||0)));
 const warm=limit(own.warmup??(run?(g.warmupSeconds||p.warmupSeconds)/60:0),duration);
 const drills=limit(own.drillMinutes??(run?p.drillSeconds/60:0),duration-warm);
 const coreSet=g.exercises?.some(e=>e.kind==='core'&&e.sets>0);
 const coordinationSet=g.exercises?.some(e=>e.kind==='coordination'&&e.sets>0);
 const jumpSet=g.exercises?.some(e=>e.kind==='jump'&&e.sets>0);
 const coreExpected=!!(club&&program.core&&!/(?:ilman|ei)\s+(?:core|keskivartalo)/i.test(text));
 const coreTail=own.core!==0&&(coreExpected||coreSet||own.core===1)&&p.tailSeconds>=60;
 const tail=limit(coreTail?p.tailSeconds/60:0,duration-drills-warm);
 const outside=elapsed?Math.max(0,drills+tail-(recordingMinutes-duration)):drills+tail;
 const budget=Math.max(0,duration-outside);
 const split=run&&p.workSeconds&&own.warmup==null&&own.drillMinutes==null&&!a.manualZones&&
  Math.abs((p.workSeconds+(p.tailSeconds||g.cooldownSeconds||0))/60+warm+drills-recordingMinutes)<=1;
 // Whole-session low-zone time includes the warm-up. Only add the warm-up to
 // separately segmented main-zone minutes. Never count the drill block twice.
 if(!profile.byPulse&&own.base==null&&own.tempo==null&&(warm||drills||tail)){
  const high=split&&p.workHighSeconds!=null?p.workHighSeconds/60:v.tempo;
  const low=split&&p.workLowSeconds!=null?warm+p.workLowSeconds/60+Math.min((g.cooldownSeconds||0)/60,Math.max(0,v.base-warm-p.workLowSeconds/60)):Math.max(warm,v.base);
  v.tempo=limit(high,budget-warm);
  v.base=limit(low,budget-v.tempo);
 }
 if(warm)add('warmup','Alkuverryttely',warm,own.warmup!=null?'Oma merkintä':g.warmupSeconds?'Garminin lämmittelyvaihe':'Kevyt aloitus Garminin mittauksissa',own.warmup==null);
 else if(club&&own.warmup==null&&own.base!==0)add('warmup','Mahdollinen alkuhölkkä',null,'Klubin tavallinen aloitus. Ei erillistä minuuttimäärää.');
 if(drills)add('drillMinutes',elapsed?'Tekniikka ja tauot · kokonaisaika':'Tekniikkaosuus palautuksineen',drills,own.drillMinutes!=null?'Oma merkintä':'Lyhyitä liikkeitä ja taukoja Garminissa',own.drillMinutes==null);
 const pattern=!!(club&&own.drillMinutes!==0);
 const movement=!!(drills&&run);
 const typical=movement?'Lyhyet liikkeet ja klubin tavallinen rakenne':'Sykeklubin tavallinen rakenne';
 const flag=(key,label,seen,source)=>{
  v[key]=own[key]??Number(!!seen);
  if(v[key])add(key,label,key==='core'&&tail?tail:null,own[key]!=null?'Oma merkintä':source,own[key]==null||key==='core'&&!!tail);
 };
 flag('coordination','Koordinaatiot',coordinationSet||pattern||movement,coordinationSet?'Garminin koordinaatioliikkeet':pattern?typical:'Liikerytmi sopii koordinaatioihin');
 flag('jumps','Loikat',jumpSet||pattern||movement&&p.verticalBursts>=2,jumpSet?'Garminin hyppyliikkeet':
  movement&&p.verticalBursts>=2?'Pystyliike ja maakontakti':typical);
 const core=coreSet||coreTail;
 const confirmed=purposeLabel({...own,coreRounds:undefined});
 const hasMain=run&&(club||warm||drills||tail||g.intervals?.count||g.benefit||v.hill>0||profile.measured);
 if(confirmed&&own.purpose!=='core'){
  add('main',confirmed,null,'Oma merkintä',false);
 }else if(!confirmed&&hasMain&&budget>warm){
  // Phase-specific samples describe the main set only. They never replace
  // the entire workout's HR totals or add a second warm-up credit.
  const main={...v,base:Math.max(0,v.base-warm),total:budget-warm};
  if(profile.basis==='samples'&&g.samples?.version===3&&split&&own.base==null&&own.tempo==null&&p.workLowSeconds!=null&&p.workHighSeconds!=null&&
     p.workLowSeconds<=g.hrTime.pkSeconds&&p.workHighSeconds<=g.hrTime.seconds-g.hrTime.pkSeconds){
   main.base=p.workLowSeconds/60;
   main.tempo=p.workHighSeconds/60;
  }
  const work=primaryWork(g,main,split?p:{},profile,own);
  const minutes=!elapsed&&split&&(!club||drills&&warm)&&(!coreExpected||tail)?limit(p.workSeconds/60,budget-warm):null;
  add('main',work.label,minutes,work.source);
 }
 flag('core',own.coreRounds?purposeLabel({coreRounds:own.coreRounds}):'Keskivartalo',core,coreSet?'Garminin keskivartaloliikkeet':'Klubiohjelma ja loppuosan paikallaan tehty jakso');
 if(coreExpected&&!v.core&&own.core==null)add('possibleCore','Mahdollinen keskivartalo',null,'Klubiohjelmassa. Ei mukana toteumassa ilman havaintoa.');
 return phases;
}
export {activityPhases,phaseTargets};
