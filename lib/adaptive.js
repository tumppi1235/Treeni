import {programmeEffects,confirmedIntensity} from './purpose.js';
import {heartRateTime} from './heart-rate.js';
import {diff,plus,raceDate,matchedPlan,hardPart,hillPart,raceOrLong,strengthPart,garminEffort,clubSession,plannedVolume} from './training.js';

// Suositus on viikkokohtainen. Se ei muuta ohjelmaa, kuittauksia tai kellon vaiheita.
function currentTrainingData(s){
 const backup=s.usingIntervals;
 if(backup?s.intervalsError||s.intervalsSync?.skipped:s.syncError)return false;
 const stamp=backup?s.intervalsSync?.at:s.sync;
 return !!stamp&&Number.isFinite(Date.parse(stamp))&&
  new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Helsinki'}).format(new Date(stamp))===s.today;
}
function recentTrainingLoad(a){
 const high=Math.max(a.effects?.tempo||0,heartRateTime(a).high||0);
 return confirmedIntensity(a)||a.quality||a.rpe>=8||a.minutes>=180||garminEffort(a).hard||high>=10&&high>=a.minutes*.25;
}
function adaptiveDurations(s,w,metrics,recommendations=[],mode=2){
 const pk=metrics.find(m=>m.key==='base');
 if(s.today<w.from||s.today>w.to||!w.actual.length||!pk?.target||pk.incomplete||!currentTrainingData(s))return [];
 const phase=s.program?.[diff(w.from,s.start)/7]?.phase||'';
 const races=s.plans.filter(p=>/polku-ultra|kilpailu/i.test(p.name));
 if(/kisa|kilpailu|taper|kevenn/i.test(phase)||races.some(p=>p.date>=w.from&&p.date<=w.to))return [];
 const taper=(races.length?races.map(p=>p.date):[raceDate]).some(date=>date>=w.from&&diff(date,w.to)<=14);
 const actual=date=>w.actual.some(a=>a.date===date);
 const reserved=x=>x.replacements.some(c=>c?.chosen&&!c.done&&c.date>=s.today);
 // Varaa tulevat PK-minuutit ensin, mukaan lukien myöhäisempi klubikorvaus.
 // Aiemmin tehty tuleva treeni saa näkyä vertailun molemmilla puolilla.
 const elapsed=w.planned.map((p,i)=>({p,x:w.progress[i],v:w.volumes[i]}))
  .filter(({p,x})=>!reserved(x)&&(p.date<s.today||x.done||p.date===s.today&&actual(p.date)));
 const due=pk.plans.filter(t=>elapsed.some(({p})=>p.id===t.plan)).reduce((n,t)=>n+t.value,0);
 const balance=Math.trunc(due-pk.value);
 const unrecorded=elapsed.some(({p,x})=>x.count&&!actual(p.date)&&!w.actual.some(a=>matchedPlan(s,a)===p.id));
 const sparse=w.actual.some(a=>{
  const {basis,coverage}=heartRateTime(a);
  return programmeEffects(a).base==null&&basis&&coverage<a.minutes*.8;
 });
 const covered=elapsed.every(({v})=>v.hasTime&&!v.hasDistance&&!v.partial);
 const room=covered?Math.floor(elapsed.reduce((n,{v})=>n+v.minutes,0)-w.actual.reduce((n,a)=>n+a.minutes,0)):Infinity;
 const booked=date=>['planned','done'].includes(s.clubChoices?.[date]?.status);
 const nearbyClub=date=>{
  if(!booked(date))return false;
  const c=s.club&&clubSession(s,date,mode);
  return !c?.known||hardPart(c.text)||strengthPart(c.text)||hillPart(c.text)||/loik|sprint/i.test(c.text);
 };
 for(const [i,p] of w.planned.entries()){
  const {date}=p,x=w.progress[i],v=w.volumes[i];
  const companion=x.parts.length===2&&p.name.match(/\s*\+\s*kehonhuoltoa?\s*$/i)?.[0]||'';
  if(date<s.today||actual(date)||booked(date)||p.skipped||p.status==='skip'||recommendations.some(r=>r.date===date)||
     x.count||x.manual||x.linked||reserved(x)||x.parts.length!==1&&!companion||p.steps!==undefined||
     p.original&&p.original!==date||p.title&&p.title!==p.name||p.sport&&!/run|juoks/i.test(p.sport)||
     w.planned.some(q=>q.date===date&&q!==p)||s.activities.some(a=>a.match?.status==='review'&&a.match.plan===p.id))continue;
  const text=x.parts[0]+' '+(p.notes||'');
  if(!/^(?:PK[12]?\b|pitkis\b)/i.test(p.name)||hardPart(text)||hillPart(text)||strengthPart(text)||
     /sisält|sis\.|kiiht|reipa|kovaa|kynnys|kynnyk|loik|koordinaat|mäki|mäessä|nousu|\+|×|\bkm\b/i.test(text)||
     !v.hasTime||v.partial||v.hasDistance||!Number.isInteger(v.minutes)||v.minutes<30)continue;
  const originalMinutes=v.minutes;
  const limit=Math.min(30,Math.floor(originalMinutes*.15));
  const tired=s.activities.some(a=>a.date<=s.today&&diff(date,a.date)<=2&&recentTrainingLoad(a));
  const long=/pitkis/i.test(p.name);
  const range=p.name.match(/\b\d+(?:[.,]\d+)?\s*[-–]\s*(\d+(?:[.,]\d+)?)\s*(min|h)\b/i);
  const max=range?Number(range[1].replace(',','.'))*(range[2].toLowerCase()==='h'?60:1):Infinity;
  let delta;
  if(tired||balance<=-10){
   if(long||p.key||range)continue;
   delta=-Math.min(limit,tired?Math.ceil(originalMinutes*.1):-balance);
  }else{
   const close=s.plans.some(q=>q.date>=s.today&&Math.abs(diff(q.date,date))===1&&
    (q.key||hardPart(q.name)||hillPart(q.name)||raceOrLong(q)||plannedVolume(q).minutes>=180));
   // Pitkistä ei kasvateta, jos viikon koko PK-kertymä on pienempi kuin lisäyksen yläraja.
   if(balance<10||taper||/kevyt/i.test(phase)||/palautta/i.test(text)||unrecorded||sparse||
      (long||originalMinutes>=180)&&pk.value<limit||
      close||nearbyClub(plus(date,-1))||nearbyClub(plus(date,1)))continue;
   delta=Math.floor(Math.min(limit,balance,room,max-originalMinutes));
   if(delta<3)continue;
  }
  const intensity=text.match(/\bPK[12]?(?:\/PK[12])?\b/i)?.[0].toUpperCase()||'PK';
  const minutes=originalMinutes+delta;
  const title=(long?'Pitkis · ':'')+intensity+' '+minutes+' min'+companion;
  const reason=tired?'Viime päivinä on kertynyt kuormaa. Pidä lenkki kevyenä tai lepää, jos olo on väsynyt.':
   'Viikon PK:ta on kertynyt arviolta '+Math.round(pk.value)+' min, tähän asti ohjelmassa '+Math.round(due)+' min. '+
   (delta>0?'Pidennä vain, jos olet palautunut.':'Voit lyhentää lenkkiä ja pitää tehon ennallaan.');
  return [{date,plan:p.id,originalMinutes,minutes,delta,intensity,title,reason}];
 }
 return [];
}
export {adaptiveDurations,currentTrainingData};
