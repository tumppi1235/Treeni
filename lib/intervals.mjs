import {plus} from './training.js';

// Only completed activities for the owner. Never request events, tracks, names or notes.
const fields=['id','source','external_id','start_date_local','type','moving_time','elapsed_time',
 'distance','total_elevation_gain','average_heartrate'];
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
 if(!response.ok)throw Error('Intervals.icu-haku epäonnistui ('+response.status+').');
 const rows=await response.json().catch(()=>null);
 if(!Array.isArray(rows)||rows.some(r=>!r||typeof r!=='object'))throw Error('Intervals.icu ei palauttanut harjoituslistaa.');
 return rows.filter(r=>!r.start_date_local||typeof r.start_date_local==='string'&&r.start_date_local.slice(0,10)>=oldest&&r.start_date_local.slice(0,10)<=today);
}
const time=t=>typeof t==='string'?t.replace(' ','T').slice(0,19):'';
const isGarmin=r=>r.source==='GARMIN_CONNECT'||r.source==='GARMIN';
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
