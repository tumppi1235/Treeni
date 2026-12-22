import {confirmedIntensity} from './purpose.js';
import {draft} from './workouts.js';
import {PK_LIMIT} from './heart-rate.js';

const plus=(date,n)=>new Date(Date.parse(date+'T12:00Z')+n*86400000).toISOString().slice(0,10);
const diff=(a,b)=>Math.round((Date.parse(a)-Date.parse(b))/86400000);
const mondayOf=d=>plus(d,-((new Date(d+'T12:00Z').getUTCDay()+6)%7));
const sum=(list,k)=>list.reduce((v,a)=>v+(Number(a[k])||0),0);
const resting=p=>/^lepo/i.test(p.name);
const byDate=(a,b)=>a.date.localeCompare(b.date);
const raceDate='2027-05-28';
const clubStart='2026-09-28';
const clubOffsets=[0,0,14,22,31];
function clubPosition(date){
  const n=diff(mondayOf(date),clubStart)/7;
  if(n<0||n>=53)return null;
  const period=n<14?1:n<22?2:n<31?3:4;
  return {period,index:n-clubOffsets[period],day:diff(date,mondayOf(date))};
}
function clubEntry(club,date,mode=2){
  const pos=clubPosition(date);
  return pos?club[pos.period].rows[pos.index*4+mode]?.[pos.day+1]||'':'';
}

// Kelloon vietävä rakenne ja päiväkirjan arvio ovat eri asioita.
// Ilman vaiheita lasketaan vain otsikossa ilmoitetut yksiselitteiset osuudet.
function plannedVolume(plan){
  const steps=draft(plan);
  let minutes=0,km=0,hasTime=false,hasDistance=false,repeats=1,partial=false;
  for(const raw of steps.split('\n')){
    const line=raw.trim();
    const repeat=line.match(/^(\d+)\s*x$/i);
    if(repeat){repeats=Number(repeat[1]);continue}
    if(!line.startsWith('- ')){if(line)repeats=1;continue}
    const amount=line.match(/\b(\d+(?:[.,]\d+)?)\s*(km|min|m|h|sek|s)\b/i);
    if(!amount)continue;
    const n=Number(amount[1].replace(',','.'))*repeats,unit=amount[2].toLowerCase();
    if(unit==='km'){km+=n;hasDistance=true}
    else {minutes+=n*({m:1,min:1,h:60,s:1/60,sek:1/60}[unit]);hasTime=true}
  }
  if(!steps&&!resting(plan)){
    const title=(plan.name||plan.title).replace(/,/g,'.');
    const parts=title.split(/\s*\+\s*/);
    for(const part of parts){
      const interval=part.match(/(\d+)\s*x\s*(\d+(?:\.\d+)?)\s*(km|min|sek|s)\b/i);
      if(interval&&!/sis\.|sisält/i.test(part)){
        const n=Number(interval[1]),amount=Number(interval[2]),unit=interval[3].toLowerCase();
        if(unit==='km'){km+=n*amount;hasDistance=true}
        else {minutes+=n*amount*(unit==='min'?1:1/60);hasTime=true}
        const pause=part.match(/(?:’|'|palautus\s+)(\d+)\s*(sek|s|min)\b/i)||part.match(/(\d+)\s*(sek|s|min)\s*(?:kävely|hölkkä)?palaut/i);
        const between=(plan.notes||'').match(/välissä\s+(\d+)\s*(min|sek|s)\b/i);
        if(pause)minutes+=n*Number(pause[1])*(pause[2]==='min'?1:1/60);
        else if(between)minutes+=(n-1)*Number(between[1])*(between[2]==='min'?1:1/60);
        else partial=true;
        continue;
      }
      if(/\d+\s*x\s*\d/i.test(part)&&!/sis\.|sisält/i.test(part)){partial=true;continue}
      const match=part.match(/\b(\d+(?:\.\d+)?)\s*(?:[-–]\s*\d+(?:\.\d+)?\s*)?(min|h)\b/i);
      if(!match)continue;
      hasTime=true;
      minutes+=Number(match[1])*(match[2].toLowerCase()==='h'?60:1);
    }
    const distance=title.match(/^Pitkis\s+(\d+(?:\.\d+)?)\s*(?:[–-]\s*\d+\s*)?km\b/i);
    if(distance){km=Number(distance[1]);hasDistance=true}
    // Ristiriitainen vetopituus jätetään avoimeksi.
    if(/5 x 10min/i.test(title)&&/8min vedot/i.test(plan.notes||'')){hasTime=false;minutes=0;partial=true}
  }
  return {minutes,km,hasTime,hasDistance,partial};
}
function planText(p){
  const original=!p.title||p.name===p.title;
  return [p.name,p.steps,original?p.notes:''].filter(Boolean).join(' ');
}
function plannedElevation(p){
  const text=planText(p);
  const match=text.match(/(?:\+\s*(\d{3,4})\s*m\b|(\d{3,4})\s*m\s+nousua)/i);
  return match?Number(match[1]||match[2]):/verttitonni/i.test(text)?1000:null;
}
function plannedZones(p){
  return [...new Set(planText(p).match(/\b(?:PK[12]?|VK[12]?|MK|Z[1-5])\b/gi)?.map(z=>z.toUpperCase())||[])];
}
function weekData(state,from){
  const to=plus(from,6);
  const planned=state.plans.filter(p=>p.date>=from&&p.date<=to&&!resting(p)).sort(byDate);
  const actual=state.activities.filter(a=>a.date>=from&&a.date<=to&&a.date<=state.today);
  const ids=new Set(planned.map(p=>p.id));
  const completed=state.activities.filter(a=>a.date<=state.today&&ids.has(matchedPlan(state,a)));
  const volumes=planned.map(plannedVolume);
  const elevations=planned.map(plannedElevation).filter(n=>n!==null);
  const targets={
    minutes:volumes.some(v=>v.hasTime)?sum(volumes,'minutes'):null,
    km:volumes.some(v=>v.hasDistance)?sum(volumes,'km'):null,
    up:elevations.length?elevations.reduce((a,b)=>a+b,0):null
  };
  const progress=planned.map(p=>completion(state,p));
  return {from,to,planned,actual,completed,volumes,targets,progress,
    done:progress.filter(p=>p.done).length,
    totalParts:sum(progress,'total'),doneParts:sum(progress,'count')};
}

export {plus,diff,mondayOf,sum,resting,byDate,raceDate,clubStart,clubOffsets,clubPosition,clubEntry,plannedVolume,plannedElevation,plannedZones,weekData};
// Päiväkirjan osat. Kellon vaiheet voivat sisältää vain juoksuosuuden,
// joten yhdistelmätreenin muut osat poimitaan myös alkuperäisestä nimestä.
function planParts(p){
  let parts=p.name.split(/\s*\+\s*(?!\s*\d{3,4}\s*m\b)/i).map(s=>s.trim()).filter(Boolean);
  if(!parts.length)parts=[p.name];
  const result=[];
  for(const part of parts){
    const included=part.match(/^(.+?)\s+(?:sisältäen|sis\.)\s+(\d+\s*x\s*.+)$/i);
    if(included)result.push(included[1]+' yhteensä',included[2]);
    else result.push(part.replace(/^AV(?=\s|\d|$)\s*/i,'Alkuverryttely ').replace(/^(?:LV\b|loppuverkat)\s*/i,'Loppuverryttely ').replace(/^lenkin jälkeen /i,''));
  }
  if(result.length===1&&p.steps){
    const blocks=p.steps.trim().split(/\n\s*\n/).map(x=>x.split('\n').map(s=>s.trim().replace(/^-\s*/,'')).join(' · ')).filter(Boolean);
    if(blocks.length>1&&blocks.length<=12)return blocks;
  }
  return result;
}
const partSignature=p=>JSON.stringify([p.name,p.steps??null,planParts(p)]);
const clubDays=[0,3,6];
function clubSession(state,date,mode=2){
  const pos=clubPosition(date);
  if(!pos||!clubDays.includes(pos.day))return null;
  const sunday=pos.day===6;
  const source=clubEntry(state.club,date,mode);
  const holiday=!sunday&&/^hyvää(?:\s|!)/i.test(source);
  const entry=state.clubChoices?.[date];
  const recorded=state.activities.some(a=>a.date===date&&a.date<=state.today&&(a.club||a.match?.clubDone));
  const done=recorded||entry?.status==='done';
  const skip=entry?.status==='skip'&&!done;
  const chosen=done||entry?.status==='planned';
  const text=sunday?'Voimatreeni':source||'Treenin sisältö puuttuu taulukosta';
  return {date,sunday,source,text,recorded,done,chosen,skip,holiday,known:sunday||!!source&&!holiday,
    replacement:chosen?entry?.replacement:null};
}
// Kirjattu klubiharjoitus kuuluu sen korvaamalle päivälle vain vertailussa.
// Alkuperäinen päivä, kesto ja oma suora linkitys säilyvät päiväkirjassa.
function activeReplacement(state,date){
  const choice=state.clubChoices?.[date];
  const rep=choice?.replacement;
  if(!rep||choice.status==='done')return rep;
  const club=clubSession(state,date);
  // Pelkkä varaus ei vahvista tuttua harjoitussisältöä. Toteuma arvioidaan osuus kerrallaan.
  if(!club?.recorded)return date<state.today?null:rep;
  if(state.agent?.enabled)return null;
  const p=state.plans.find(p=>p.id===rep.id);
  if(!p)return null;
  const strength=strengthPart(planParts(p)[rep.index]||'');
  return state.activities.some(a=>a.date===date&&(a.club||a.match?.clubDone)&&
   (!a.plan||a.plan===rep.id)&&(!a.match?.applied||(a.match.plan===rep.id&&a.match.parts.includes(rep.index)))&&
   (strength?!/running|juoks/i.test(a.sport):!/strength|voima|weight_training/i.test(a.sport)))?rep:null;
}
function directPlan(state,a){
  const c=state.clubChoices?.[a.date];
  if(a.plan||!a.club&&!(a.id&&c?.status==='done'&&c.activityId===a.id))return a.plan;
  const rep=activeReplacement(state,a.date);
  if(!rep)return '';
  const p=state.plans.find(p=>p.id===rep.id);
  return p&&mondayOf(p.date)===mondayOf(a.date)&&rep.signature===partSignature(p)?p.id:'';
}
function matchedPlan(state,a){
  return directPlan(state,a)||(a.match?.applied?a.match.plan:'');
}
function personalCheck(state,p,i){
  const check=state.checks?.[p.id];
  return check?.signature===partSignature(p)&&(!check.touched||check.touched[i]);
}
function completion(state,p){
  const parts=planParts(p);
  const saved=state.checks?.[p.id];
  const manual=saved?.signature===partSignature(p);
  const links=state.activities.filter(a=>a.plan===p.id&&a.date<=state.today);
  const from=mondayOf(p.date);
  const replacements=[];
  for(const offset of clubDays){
    const date=plus(from,offset),rep=activeReplacement(state,date);
    if(rep?.id===p.id&&rep.signature===partSignature(p))replacements[rep.index]=clubSession(state,date);
  }
  const whole=links.some(a=>(parts.length===1||!state.agent?.enabled&&!a.club)&&(!a.club||!replacements.some(r=>r?.date===a.date)));
  const matches=parts.map((_,i)=>state.activities.find(a=>a.match?.applied&&a.match.plan===p.id&&a.match.parts.includes(i)));
  const checked=parts.map((_,i)=>Boolean(replacements[i]?.done||(personalCheck(state,p,i)?saved.checked[i]:whole||matches[i])));
  const count=checked.filter(Boolean).length;
  return {parts,checked,count,total:parts.length,done:count===parts.length,manual,linked:links.length>0||matches.some(Boolean),replacements,matches};
}
// Training effect is a workload signal. It does not identify a prescribed set.
function garminEffort(a){
 const g=a.garmin||{},i=g.intervals;
 const run=/running|juoks|^run$/i.test(a.sport);
 const structured=!!(i?.count>=2&&i.workSeconds>0&&i.workSeconds<=a.minutes*60+35);
 const speed=!!(run&&structured&&i.speed&&a.effects?.speed==null);
 const strength=!!(g.sets>=2&&g.reps>=4&&/strength|weight_training|cardio|muu|other|circuit|crossfit|functional|hiit|voima|lihaskunto/i.test(a.sport));
 const label=['TEMPO','THRESHOLD','VO2MAX','ANAEROBIC','SPEED','SPRINT'].includes(g.benefit);
 const hard=g.anaerobic>=3||g.aerobic>=4||label&&g.aerobic>=3||
  !a.manualZones&&a.effects?.tempo==null&&g.thresholdHR>=PK_LIMIT&&g.thresholdSeconds>=600&&g.thresholdSeconds>=a.minutes*15||
  structured&&i.workSeconds>=300&&i.signals?.some(k=>k==='power'||k==='speed')&&
   (label||g.anaerobic>=2||i.workHR>=Math.max(PK_LIMIT,g.thresholdHR)&&g.thresholdHR>=100);
 return {speed,strength,structured,hard:!!hard};
}
export {garminEffort};
const raceOrLong=p=>/pitkis|polku-ultra|verttitonni|mäkitreeni|mäki-vk|kilpailu/i.test(p.name);
const hardPart=s=>/vedot|veto|(?:VK|MK)\d?|\d+\s*x\s*\d+|nopeus|intervall|vauhtileikittely|pyramidi/i.test(s);
const hillPart=s=>/ylämä|mäessä|mäkise|mäkitreeni|mäki-vk/i.test(s);
const strengthPart=s=>/lihas(kunto|voima)|voima|kuntopiiri|keskivartalo/i.test(s);
const clubWeek=(state,from,mode=2)=>clubDays.map(d=>clubSession(state,plus(from,d),mode)).filter(Boolean);
function focusWeek(state,from,mode=2){
  const to=plus(from,6);
  const plans=state.plans.filter(p=>p.date>=from&&p.date<=to).sort(byDate)
    .map(p=>({...p,progress:completion(state,p)}));
  const clubs=clubWeek(state,from,mode);
  const group=clubs.filter(c=>!c.sunday);
  const attended=group.filter(c=>c.done).length;
  const booked=group.filter(c=>c.chosen&&!c.done&&c.date>=state.today).length;
  const core=plans.filter(p=>p.key&&!resting(p));
  const raceWeek=plans.some(p=>/polku-ultra/i.test(p.title));
  const targets=[];
  for(const p of plans){
    if(resting(p)||raceOrLong(p)||raceWeek)continue;
    p.progress.parts.forEach((text,index)=>{
      const existing=p.progress.replacements[index];
      if(p.progress.checked[index]&&!existing)return;
      if(/^(alkuverryttely|loppuverryttely)|kehonhuolto/i.test(text))return;
      targets.push({p,index,text,existing});
    });
  }
  for(const c of clubs){
    c.target=targets.find(t=>t.existing?.date===c.date);
    const linked=state.activities.filter(a=>a.date===c.date&&a.club&&a.plan);
    c.options=targets.filter(t=>(!t.existing||t.existing.date===c.date)&&(!linked.length||linked.some(a=>a.plan===t.p.id)||t===c.target));
    if(c.sunday)c.options=c.options.filter(t=>strengthPart(t.text));
    if(c.chosen||c.skip||c.holiday||!c.known||raceWeek||c.date<state.today)continue;
    // Ydintreenejä tai eilisen kuormittavaa treeniä vasten ei ehdoteta lisätehoja.
    const hard=!c.sunday&&hardPart(c.text);
    const previous=plus(c.date,-1);
    const closeHard=state.activities.some(a=>a.date>=previous&&a.date<=c.date&&a.date<=state.today&&(confirmedIntensity(a)||a.quality||a.rpe>=8||a.minutes>=180||garminEffort(a).hard));
    const conflict=plans.some(p=>Math.abs(diff(p.date,c.date))<=1&&p.key&&!p.progress.done&&raceOrLong(p));
    if(closeHard||conflict||c.sunday&&plans.some(p=>p.date===c.date&&raceOrLong(p)))continue;
    const matches=c.options.filter(t=>t.p.date>=state.today&&!t.existing&&
      (hard?hardPart(t.text)&&(!hillPart(t.text)||hillPart(c.text)):c.sunday?strengthPart(t.text):/^PK[12]?\b/i.test(c.text)&&/^PK/i.test(t.text)&&!t.p.key))
      .sort((a,b)=>Math.abs(diff(a.p.date,c.date))-Math.abs(diff(b.p.date,c.date)));
    c.suggestion=matches.find(t=>!hard||!plans.some(p=>p.id!==t.p.id&&p.key&&!p.progress.done&&hardPart(p.name)&&Math.abs(diff(p.date,c.date))<=1));
  }
  return {from,to,plans,clubs,group,core,attended,booked,raceWeek,targets};
}

export {planParts,partSignature,matchedPlan,directPlan,personalCheck,raceOrLong,strengthPart,hardPart,hillPart,clubDays,clubSession,clubWeek,completion,focusWeek};
// Arvioidaan vain aikaohjattujen juoksujen puuttuva matka. Kello-ohjelma säilyy ennallaan.
function weekVolume(s,w){
  const rates=s.activities.filter(a=>a.date<=s.today&&a.date>plus(s.today,-90)&&/run|juoks/i.test(a.sport)&&a.km>=3&&a.minutes>0)
    .map(a=>a.minutes/a.km).sort((a,b)=>a-b);
  const mid=Math.floor(rates.length/2);
  const pace=rates.length>=3?(rates[mid]+rates[Math.floor((rates.length-1)/2)])/2:null;
  let estimated=0,missing=0;
  w.planned.forEach((p,i)=>{
    const vol=w.volumes[i];
    if(!vol.hasTime||vol.partial||vol.hasDistance||/lihas|voima|kehonhuolto/i.test(p.name))missing++;
    if(!pace||!vol.hasTime||!/PK|VK|pitkis|juoks|lenkki|^AV\b|mäkitreeni/i.test(p.name))return;
    if(p.sport&&!/run/i.test(p.sport))return;
    // Kellovaiheessa on yleensä vain juoksu. Vapaassa tekstissä vältä voimaosuuden muuntamista kilometreiksi.
    const minutes=!draft(p)&&/lihas|voima|kehonhuolto/i.test(p.name)?
      planParts(p).filter(t=>/PK|VK|juoks/i.test(t)&&!strengthPart(t)).reduce((n,t)=>n+plannedVolume({name:t,title:t}).minutes,0):vol.minutes;
    estimated+=minutes/pace;
  });
  return {pace,estimated,missing,km:estimated?estimated+(w.targets.km||0):w.targets.km,minutes:w.targets.minutes,up:w.targets.up};
}
function programTotals(s){
  const start=s.start,end=plus(start,s.program.length*7-1);
  const planned=s.plans.filter(p=>!resting(p));
  const rows=planned.map(p=>({p,x:completion(s,p)}));
  const due=rows.filter(({p})=>p.date<=s.today);
  const actual=s.activities.filter(a=>a.date>=start&&a.date<=end&&a.date<=s.today);
  const done=rows.filter(({x})=>x.done).length;
  return {start,end,count:rows.length,done,due:due.length,dueDone:due.filter(({x})=>x.done).length,
    partial:rows.filter(({x})=>!x.done&&x.count).length,percent:rows.length?100*done/rows.length:0,
    actual:actual.length,km:sum(actual,'km'),minutes:sum(actual,'minutes'),up:sum(actual,'up')};
}
export {weekVolume,programTotals};
