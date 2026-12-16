import {plus,sum} from './training.js';
const tenth=n=>Math.round(n*10)/10;
const isRun=a=>/running|juoks|^run$/i.test(a.sport);
export function totals(activities,from,to){
 const rows=activities.filter(a=>a.date>=from&&a.date<=to);
 const runs=rows.filter(isRun);
 return {from,to,count:rows.length,minutes:Math.round(sum(rows,'minutes')),km:tenth(sum(rows,'km')),
  up:Math.round(sum(rows,'up')),runs:runs.length,runKm:tenth(sum(runs,'km')),
  ...(rows.some(a=>a.via==='Intervals.icu'&&a.up==null)?{missingUp:true}:{})};
}
function previousYear(date){
 const target=(Number(date.slice(0,4))-1)+date.slice(4);
 return plus(target,0)===target?target:target.slice(0,8)+'28';
}
// Käytetään aina 28 täyttä päivää. Vertailujakso päättyy vuotta aiemmin.
export function comparePeriods(s,history){
 const end=plus(s.today,-1),prior=previousYear(end);
 const sync=s.sync?new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Helsinki'}).format(new Date(s.sync)):null;
 const local=(to)=>{
  const from=plus(to,-27);
  const x=totals(s.activities,from,to);
  const covered=!!sync&&sync>=to&&s.activities.some(a=>a.date<=from);
  const alternate=s.activities.some(a=>a.date>=from&&a.date<=to&&a.via==='Intervals.icu');
  return {...x,source:alternate?'Treeni + Garmin / Intervals.icu':'Treeni',covered};
 };
 const current=local(end),previous=local(plus(end,-28));
 let yearAgo=local(prior);
 if(!yearAgo.covered){
  const {from,to}=yearAgo;
  if(history?.start<=from&&history?.end>=to){
   const rows=history.days.filter(a=>a.date>=from&&a.date<=to);
   yearAgo={from,to,source:'Strava',covered:true,count:sum(rows,'count'),minutes:Math.round(sum(rows,'minutes')),
    km:tenth(sum(rows,'km')),up:sum(rows,'up'),missingUp:rows.some(a=>a.missingUp),
    runs:sum(rows,'runs'),runKm:tenth(sum(rows,'runKm'))};
  }else if(!yearAgo.count)yearAgo=null;
 }
 return {current,previous,yearAgo};
}
