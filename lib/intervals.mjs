import {plus} from './training.js';
import {detectHills,describeHills} from './hills.mjs';

// Only completed activities for the owner. No events, tracks, workout names or notes.
const fields=['id','source','external_id','start_date_local','type','moving_time','elapsed_time',
 'distance','icu_distance','total_elevation_gain','average_heartrate','device_name','stream_types','icu_lap_count'];
export async function readActivities(key,today,network,oldest=plus(today,-27)){
 if(!key)throw Error('Intervals.icu-yhteyttä ei ole määritetty.');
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
// Analyse a bounded number of recent recordings per sync. A matching Garmin ID
// is required even if a different service has a ride or run with the same time.
const channels=['time','altitude','distance','moving'];
const optionalChannels=['heartrate','cadence','watts','velocity_smooth','grade_smooth','temp'];
export async function fillHillProfiles(all,rows,key,today,network,retries){
 const oldest=plus(today,-13);
 const candidates=Object.values(all).filter(a=>a.source==='Garmin'&&a.date>=oldest&&a.date<=today&&
  /^g[1-9]\d{0,19}$/.test(a.id)&&/running|hiking|walking|^run$/i.test(a.sport)&&
  a.km>0&&a.up>=20&&a.minutes>=1&&a.effects?.hill==null&&!a.hillProfile&&!(retries[a.id]>Date.now()))
  .sort((a,b)=>b.date.localeCompare(a.date)||b.up-a.up);
 if(!key||!candidates.length)return;
 rows??=await readActivities(key,today,network);
 const matches=new Map(rows.filter(r=>isGarmin(r)&&/^i\d{1,20}$/.test(r.id)).map(r=>['g'+r.external_id,r]));
 let remaining=3;
 const signal=AbortSignal.timeout(11000);
 for(const a of candidates){
  if(signal.aborted||!remaining)break;
  const r=matches.get(a.id);
  const retry=()=>{retries[a.id]=Date.now()+3600000};
  if(!r||time(r.start_date_local).slice(0,10)!==a.date){retry();continue}
  const types=Array.isArray(r.stream_types)?r.stream_types:null;
  if(types&&!types.includes('altitude')){retry();continue}
  remaining--;
  try{
   const url='https://intervals.icu/api/v1/activity/'+r.id+'/streams.json?types='+channels.join(',')+'&includeDefaults=false';
   const response=await network(url,{method:'GET',cache:'no-store',redirect:'error',signal,
    headers:{Authorization:'Basic '+Buffer.from('API_KEY:'+key).toString('base64'),Accept:'application/json'}});
   if(response.status===429){
    const header=response.headers.get('retry-after');
    const until=/^\d+$/.test(header)?Date.now()+Number(header)*1000:Date.parse(header);
    return until>Date.now()?until:Date.now()+900000;
   }
   if(!response.ok||Number(response.headers.get('content-length'))>6000000){retry();continue}
   const streams=await response.json();
   if(!Array.isArray(streams)){retry();continue}
   const arrays=Object.fromEntries(streams.filter(t=>channels.includes(t?.type)).map(t=>[t.type,t.data]));
   const result=detectHills(arrays);
   if(!result||result.seconds>a.minutes*60+60){retry();continue}
   // Keep only the estimate and availability flags. No GPS coordinates, raw
   // samples, remote activity identifiers or raw provider errors are stored.
   a.hillProfile={...result,lapCount:Number.isSafeInteger(r.icu_lap_count)&&r.icu_lap_count>0?r.icu_lap_count:null,
    ...(types?{hasRoute:types.includes('latlng'),available:optionalChannels.filter(t=>types.includes(t))}:{})};
  }catch{retry()}
 }
}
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
 const run=garmin.filter(r=>/^(Run|TrailRun|VirtualRun)$/i.test(r.type)&&Array.isArray(r.stream_types))
  .sort((a,b)=>time(b.start_date_local).localeCompare(time(a.start_date_local)))[0];
 const stored=Object.values(saved).filter(a=>a.source==='Garmin');
 const dates=garmin.map(r=>time(r.start_date_local).slice(0,10)).filter(t=>/^\d{4}-\d\d-\d\d$/.test(t));
 return {
  total:rows.length,garmin:garmin.length,strava:rows.filter(r=>r.source==='STRAVA').length,
  measured:garmin.filter(r=>r.type&&r.start_date_local&&(r.moving_time>0||r.elapsed_time>0)).length,
  matchingIds:garmin.filter(r=>/^\d+$/.test(r.external_id)&&saved['g'+r.external_id]?.source==='Garmin').length,
  matchingTimes:garmin.filter(r=>r.start_date_local&&stored.some(a=>time(a.time)===time(r.start_date_local))).length,
  ...(run?{latestRun:{date:time(run.start_date_local).slice(0,10),lapCount:Number.isSafeInteger(run.icu_lap_count)?run.icu_lap_count:null,
   channels:[...channels,...optionalChannels,'latlng'].filter(t=>run.stream_types.includes(t))}}:{}),
  latest:dates.sort().at(-1)||null
 };
}

// The detail endpoint is deliberately separate from background sync. It never
// updates the diary, its computed training effects, or the AI coach.
export class ElevationProfileError extends Error{
 constructor(status,message){super(message);this.status=status}
}
const profileError=(status,message)=>{throw new ElevationProfileError(status,message)};
const detailLimit=6000000;
async function boundedJSON(response){
 if(Number(response.headers.get('content-length'))>detailLimit||!response.body)return null;
 const reader=response.body.getReader(),decoder=new TextDecoder();
 let size=0,body='';
 try{
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>detailLimit){await reader.cancel();return null}
   body+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(body+decoder.decode());
 }catch{return null}
 finally{reader.releaseLock()}
}
export async function readElevationProfile(a,key,network){
 if(!a||a.source!=='Garmin'||!/^g[1-9]\d{0,19}$/.test(a.id)||
    !/running|hiking|walking|^run$/i.test(a.sport)||
    typeof a.date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(a.date)||
    !Number.isFinite(Date.parse(a.date))||plus(a.date,0)!==a.date)
  profileError(404,'Korkeusprofiili on saatavilla vain päiväkirjaan tallennetuille Garminin juoksu-, kävely- ja vaellustreeneille.');
 if(!key)profileError(503,'Intervals.icu-yhteyttä ei ole määritetty.');
 let rows;
 try{rows=await readActivities(key,a.date,network,a.date)}
 catch(e){
  if(e?.retryAt)profileError(429,'Intervals.icu rajoitti hakuja. Yritä myöhemmin uudelleen.');
  profileError(502,'Intervals.icu-harjoitusten haku ei onnistunut.');
 }
 const matches=rows.filter(r=>isGarmin(r)&&/^i\d{1,20}$/.test(r.id)&&
  (typeof r.external_id==='string'||Number.isSafeInteger(r.external_id))&&'g'+r.external_id===a.id&&
  time(r.start_date_local).slice(0,10)===a.date);
 if(matches.length!==1)profileError(404,'Garmin-suoritukselle ei löytynyt yksiselitteistä vastinetta Intervals.icu-palvelusta.');
 const r=matches[0],types=Array.isArray(r.stream_types)?r.stream_types:null;
 if(types&&!types.includes('altitude'))
  profileError(404,'Harjoituksen aika-, korkeus- tai matkanäytteet puuttuvat Intervals.icu-palvelusta.');
 const wanted=[...channels,...(!types||types.includes('heartrate')?['heartrate']:[])];
 let response;
 try{
  response=await network('https://intervals.icu/api/v1/activity/'+r.id+'/streams.json?types='+wanted.join(',')+'&includeDefaults=false',{
   method:'GET',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(11000),
   headers:{Authorization:'Basic '+Buffer.from('API_KEY:'+key).toString('base64'),Accept:'application/json'}});
 }catch{profileError(502,'Korkeusnäytteiden haku ei onnistunut.')}
 if(response.status===429)profileError(429,'Intervals.icu rajoitti hakuja. Yritä myöhemmin uudelleen.');
 if(response.status===404)profileError(404,'Harjoituksen näytteitä ei ole saatavilla.');
 if(!response.ok)profileError(502,'Korkeusnäytteiden haku ei onnistunut.');
 const streams=await boundedJSON(response);
 if(!Array.isArray(streams))profileError(422,'Korkeusnäytteet puuttuvat tai aineisto on liian suuri.');
 const arrays=Object.fromEntries(streams.filter(t=>wanted.includes(t?.type)).map(t=>[t.type,t.data]));
 const result=describeHills(arrays);
 if(!result||!Number.isFinite(a.minutes)||result.summary.seconds>a.minutes*60+60)
  profileError(422,'Korkeusnäytteet ovat puutteelliset tai eivät täsmää tallennettuun harjoitukseen.');
 return result;
}
