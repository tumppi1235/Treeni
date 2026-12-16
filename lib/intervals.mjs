import {plus} from './training.js';

// Only completed activities for the owner. No events, tracks, workout names or notes.
const fields=['id','source','external_id','start_date_local','type','moving_time','elapsed_time',
 'distance','icu_distance','total_elevation_gain','average_heartrate','device_name'];
export async function readActivities(key,today,network){
 if(!key)throw Error('Intervals.icu-yhteyttä ei ole määritetty.');
 const oldest=plus(today,-27);
 const params=new URLSearchParams({oldest,newest:today,fields:fields.join(',')});
 let response;
 try{
  response=await network('https://intervals.icu/api/v1/athlete/0/activities?'+params,{
   method:'GET',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000),
   headers:{Authorization:'Basic '+Buffer.from('API_KEY:'+key).toString('base64'),Accept:'application/json'}
  });
 }catch{throw Error('Intervals.icu ei vastannut.')}
 if(!response.ok){
  const error=Error('Intervals.icu-haku epäonnistui ('+response.status+').');
  if(response.status===429){
   const header=response.headers.get('retry-after');
   const until=/^\d+$/.test(header)?Date.now()+Number(header)*1000:Date.parse(header);
   error.retryAt=until>Date.now()?until:Date.now()+900000;
  }
  throw error;
 }
 const rows=await response.json().catch(()=>null);
 if(!Array.isArray(rows)||rows.some(r=>!r||typeof r!=='object'))throw Error('Intervals.icu ei palauttanut harjoituslistaa.');
 return rows.filter(r=>!r.start_date_local||typeof r.start_date_local==='string'&&r.start_date_local.slice(0,10)>=oldest&&r.start_date_local.slice(0,10)<=today);
}
const time=t=>typeof t==='string'?t.replace(' ','T').slice(0,19):'';
const isGarmin=r=>r.source==='GARMIN_CONNECT'||r.source==='GARMIN';
const sportNames=new Map(Object.entries({
 Run:'running',TrailRun:'trail_running',VirtualRun:'running',Treadmill:'running',
 Hike:'hiking',Walk:'walking',Ride:'cycling',VirtualRide:'cycling',MountainBikeRide:'mountain_biking',
 GravelRide:'gravel_cycling',NordicSki:'cross_country_skiing',BackcountrySki:'backcountry_skiing',
 WeightTraining:'strength_training',Swim:'lap_swimming',Rowing:'rowing',Workout:'other'
}));
function asMeasurement(r){
 const t=time(r.start_date_local),date=t.slice(0,10);
 const seconds=r.moving_time>0?r.moving_time:r.elapsed_time;
 const meters=r.icu_distance??r.distance,climb=r.total_elevation_gain,hr=r.average_heartrate;
 const between=(v,max)=>Number.isFinite(v)&&v>=0&&v<=max;
 if(!/^[1-9]\d{0,19}$/.test(r.external_id)||typeof r.external_id!=='string'&&!Number.isSafeInteger(r.external_id)||
    !/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(t)||
    !Number.isFinite(Date.parse(t+'Z'))||plus(date,0)!==date||
    typeof r.type!=='string'||!/^\w{1,64}$/.test(r.type)||
    !between(seconds,7*86400)||seconds===0||meters!=null&&!between(meters,5000000)||
    climb!=null&&!between(climb,100000)||hr!=null&&!between(hr,300))return null;
 const sport=sportNames.get(r.type)||r.type;
 if(/running|hiking|walking|cycling|biking|skiing/.test(sport)&&meters==null)return null;
 const device=typeof r.device_name==='string'&&/^Garmin[\p{L}\d ._®™+-]{0,64}$/iu.test(r.device_name)?r.device_name:'Garmin';
 return {id:'g'+r.external_id,date,time:t,name:device+' · Intervals.icu',source:'Garmin',via:'Intervals.icu',
  sport,minutes:Math.round(seconds/60),km:meters==null?null:+(meters/1000).toFixed(2),
  up:climb==null?null:Math.round(climb),hr:hr??null};
}
export function mergeIntervals(rows,saved){
 const all={...saved},ids=new Set(),dates=[];
 let added=0,skipped=0;
 for(const r of rows.filter(isGarmin)){
  const a=asMeasurement(r);
  if(!a){skipped++;continue}
  if(ids.has(a.id))continue;
  ids.add(a.id);dates.push(a.date);
  if(Object.hasOwn(all,a.id))continue;
  if(Object.values(all).some(old=>old.date===a.date&&(time(old.time)===a.time||
     old.source!=='Garmin'&&old.minutes===a.minutes&&a.km>0&&Math.abs(old.km-a.km)<0.01))){
   skipped++;continue;
  }
  all[a.id]=a;added++;
 }
 if(!ids.size)throw Error('Intervals.icu ei palauttanut vahvistettuja Garmin-suorituksia.');
 return {all,stats:{added,count:ids.size,latest:dates.sort().at(-1),skipped}};
}
export function activityCheck(rows,saved){
 const garmin=rows.filter(isGarmin);
 const stored=Object.values(saved).filter(a=>a.source==='Garmin');
 const dates=garmin.map(r=>time(r.start_date_local).slice(0,10)).filter(t=>/^\d{4}-\d\d-\d\d$/.test(t));
 return {
  total:rows.length,garmin:garmin.length,strava:rows.filter(r=>r.source==='STRAVA').length,
  measured:garmin.filter(r=>r.type&&r.start_date_local&&(r.moving_time>0||r.elapsed_time>0)).length,
  matchingIds:garmin.filter(r=>/^\d+$/.test(r.external_id)&&saved['g'+r.external_id]?.source==='Garmin').length,
  matchingTimes:garmin.filter(r=>r.start_date_local&&stored.some(a=>time(a.time)===time(r.start_date_local))).length,
  latest:dates.sort().at(-1)||null
 };
}
