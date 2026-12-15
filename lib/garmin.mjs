import {plus} from './training.js';

// Palvelin tallentaa haun, aamukatsaus käyttää samaa aineistoa vain muistissa.
const base='https://personal.connectapi.garmin.com';
function garminZones(activity){
 const fields=Array.from({length:5},(_,i)=>activity['hrTimeInZone_'+(i+1)]);
 if(!fields.some(value=>typeof value==='number'&&value>0))return {};
 return {zones:fields.map(value=>typeof value==='number'&&value>=0?Math.round(value/60*10)/10:0)};
}
function asActivity(a){
 const date=a?.startTimeLocal?.slice(0,10);
 if(!a?.activityId||!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||
    plus(date,0)!==date||!Number.isFinite(a.duration)||a.duration<0)throw Error('Virheellinen Garmin-harjoitus.');
 return {id:'g'+a.activityId,date,time:a.startTimeLocal,name:a.activityName||'Garmin',
  sport:a.activityType?.typeKey||'other',minutes:Math.round(a.duration/60),
  km:+((a.distance||0)/1000).toFixed(2),up:Math.round(a.elevationGain||0),hr:a.averageHR||0,
  ...garminZones(a),source:'Garmin'};
}

export async function fetchGarmin(key,today,remote){
 if(!key)throw Error('Lisää Garminin avain asetuksissa.');
 const auth=await remote(base+'/personalapitoken-service/personal-api/personal-api-key/token',
  {method:'POST',redirect:'error',headers:{Authorization:'ApiKey '+key}});
 const bearer=(await auth.text()).trim().replace(/^"|"$/g,'');
 if(!bearer)throw Error('Garmin ei palauttanut tunnistetta.');
 const incoming={};
 for(let offset=0;offset<10000;offset+=50){
  const page=await remote(base+'/activitylist-service/activities/search/activities?start='+offset+'&limit=50',
   {redirect:'error',headers:{Authorization:'Bearer '+bearer}});
  const rows=await page.json();
  if(!Array.isArray(rows))throw Error('Tuntematon Garmin-vastaus.');
  for(const row of rows){
   const activity=asActivity(row);
   incoming[activity.id]=activity;
  }
  if(rows.length<50||rows.at(-1).startTimeLocal.slice(0,10)<plus(today,-90))return incoming;
 }
 throw Error('Garmin-haku jäi kesken.');
}

export function mergeGarmin(saved,incoming){
 const all={...saved};
 let added=0;
 for(const [id,a] of Object.entries(incoming)){
  const old=all[id];
  if(!old)added++;
  all[id]={...old,...a};
  if(old?.manualZones)all[id].zones=old.zones;
 }
 return {all,added};
}
