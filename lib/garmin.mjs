import {plus} from './training.js';
import {hasRecording,analyzeRecording,fillRecordings,keepRecording} from './garmin-details.mjs';
import {createCipheriv,createDecipheriv,hkdfSync,randomBytes} from 'node:crypto';

// Palvelin tallentaa haun, aamukatsaus käyttää samaa aineistoa vain muistissa.
const base='https://personal.connectapi.garmin.com';
const tokenPath='/personalapitoken-service/personal-api/personal-api-key/token';
const minute=60000;

// Keep one encrypted, key-bound session across cold starts. Never export it to the UI.
function sessionCache(key,store){
 const secret=hkdfSync('sha256',key,'Treeni','Garmin session v1',32);
 const saved=store?.get?.('garminSession');
 let session={};
 if(typeof saved==='string'){
  try{
   const data=Buffer.from(saved,'base64url');
   const cipher=createDecipheriv('aes-256-gcm',secret,data.subarray(0,12));
   cipher.setAuthTag(data.subarray(12,28));
   session=JSON.parse(Buffer.concat([cipher.update(data.subarray(28)),cipher.final()]).toString());
  }catch{/* Key changed or cache damaged. Authenticate normally. */}
 }
 function save(){
  if(!store?.put)return;
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',secret,iv);
  const bytes=Buffer.concat([cipher.update(JSON.stringify(session)),cipher.final()]);
  store.put('garminSession',Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString('base64url'));
 }
 return {session,save};
}
function reusable(token){
 try{
  const {exp}=JSON.parse(Buffer.from(token.split('.')[1],'base64url'));
  return Number.isFinite(exp)&&exp*1000>Date.now()+60*minute;
 }catch{return false}
}
export class GarminError extends Error {
 constructor(message,status=502,transient=false){super(message);this.status=status;this.transient=transient}
}
function limited(until){
 const when=new Date(Math.ceil(until/minute)*minute).toLocaleString('fi-FI',{timeZone:'Europe/Helsinki',day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'});
 return new GarminError('Garmin rajoitti hakuja (429). Yritä uudelleen '+when+' jälkeen.',503,true);
}
async function retryTime(response){
 const now=Date.now(),header=response.headers.get('retry-after');
 const at=header&&/^\d+$/.test(header)?now+Number(header)*1000:Date.parse(header);
 const seconds=Number(await response.json().then(body=>body?.retryInSeconds).catch(()=>0));
 return Math.min(now+7*1440*minute,Math.max(at>now?at:0,seconds>0?now+seconds*1000:0)||now+15*minute);
}
function garminZones(activity){
 const fields=Array.from({length:5},(_,i)=>activity['hrTimeInZone_'+(i+1)]);
 if(!fields.some(value=>typeof value==='number'&&value>0))return {};
 return {zones:fields.map(value=>typeof value==='number'&&value>=0?Math.round(value/60*10)/10:0)};
}
function asActivity(a){
 const date=typeof a?.startTimeLocal==='string'?a.startTimeLocal.slice(0,10):'';
 if(!a?.activityId||!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||
    plus(date,0)!==date||!Number.isFinite(a.duration)||a.duration<0)throw new GarminError('Virheellinen Garmin-harjoitus.');
 return {id:'g'+a.activityId,date,time:a.startTimeLocal,name:a.activityName||'Garmin',
  sport:a.activityType?.typeKey||'other',minutes:Math.round(a.duration/60),
  km:+((a.distance||0)/1000).toFixed(2),up:Math.round(a.elevationGain||0),hr:a.averageHR||0,
  ...garminZones(a),source:'Garmin'};
}

export async function fetchGarmin(key,today,network,store){
 if(!key)throw Error('Lisää Garminin avain asetuksissa.');
 const {session,save}=sessionCache(key,store);
 if(session.retryAt>Date.now())throw limited(session.retryAt);
 delete session.retryAt;
 async function request(path,authorization,detailTimeout){
  const auth=path===tokenPath,stage=auth?'Garminin tunnistautuminen':'Garminin harjoitushaku';
  const send=()=>network(base+path,{method:auth?'POST':'GET',redirect:'error',cache:'no-store',
   headers:{Authorization:authorization,Accept:'*/*','User-Agent':'Treeni/1.0'},signal:AbortSignal.timeout(detailTimeout??25000)});
  let r;
  try{
   r=await send();
   // Only retry a read. Token issuance is separately rate-limited.
   if(!auth&&!detailTimeout&&[500,502,503,504].includes(r.status)&&!r.headers.has('retry-after')){
    await r.body?.cancel().catch(()=>{});
    await new Promise(resolve=>setTimeout(resolve,500));
    r=await send();
   }
  }catch{throw new GarminError(stage+' keskeytyi. Tarkista yhteys ja yritä myöhemmin uudelleen.',502,true)}
  if(r.ok)return r;
  if(r.status===429){
   session.retryAt=await retryTime(r);save();
   throw Object.assign(limited(session.retryAt),{stopDetails:true});
  }
  if(detailTimeout){
   await r.body?.cancel().catch(()=>{});
   if(r.status===401){delete session.token;save()}
   throw Object.assign(new GarminError('Garminin lisätiedot puuttuvat.'),{stopDetails:[401,403].includes(r.status)});
  }
  if(r.status===401||r.status===403){
   delete session.token;save();
   throw new GarminError(stage+' epäonnistui ('+r.status+'). '+(auth?'Tarkista Garminin avain ja käyttöoikeudet.':'Päivitä uudelleen uuden istunnon avaamiseksi.'));
  }
  // Keep the provider's support reference only. Never log the body or request headers.
  const ray=r.headers.get('cf-ray')||'';
  const reference=/^[a-f0-9]{16}-[A-Z]{3}$/.test(ray)?' Viite '+ray+'.':'';
  throw new GarminError(stage+' epäonnistui ('+r.status+'). '+(r.status>=500?'Garminin palvelinvirhe. Yritä myöhemmin uudelleen.'+reference:'Garmin ei hyväksynyt pyyntöä.'),502,r.status>=500);
 }
 let bearer=session.token;
 if(!reusable(bearer)){
  const auth=await request(tokenPath,'ApiKey '+key);
  bearer=(await auth.text().catch(()=>'')).trim().replace(/^"|"$/g,'');
  if(!/^[A-Za-z0-9._~+\/-]+=*$/.test(bearer))throw new GarminError('Garmin ei palauttanut kelvollista tunnistetta.');
  if(reusable(bearer)){session.token=bearer;save()}
 }
 const incoming={},recordings=new Map(),from=plus(today,-27);
 for(let offset=0;offset<10000;offset+=50){
  const page=await request('/activitylist-service/activities/search/activities?start='+offset+'&limit=50','Bearer '+bearer);
  const rows=await page.json().catch(()=>null);
  if(!Array.isArray(rows))throw new GarminError('Garmin ei palauttanut kelvollista harjoituslistaa.');
  for(const row of rows){
   const activity=asActivity(row);
   analyzeRecording(row,activity);
   if(activity.date>=from&&activity.date<=today&&hasRecording(row))recordings.set(activity.id,row);
   else recordings.delete(activity.id);
   incoming[activity.id]=activity;
  }
  if(rows.length<50||rows.at(-1).startTimeLocal.slice(0,10)<plus(today,-90)){
   try{
    await fillRecordings(incoming,recordings,store,(path,timeout)=>request(path,'Bearer '+bearer,timeout));
   }catch{/* A complete activity list remains usable without optional details. */}
   return incoming;
  }
 }
 throw new GarminError('Garmin-haku jäi kesken.');
}

export function mergeGarmin(saved,incoming){
 const all={...saved};
 let added=0;
 for(const [id,a] of Object.entries(incoming)){
  const old=all[id];
  if(!old)added++;
  all[id]={...old,...a};
  keepRecording(old,a,all[id]);
  delete all[id].via;
  if(old?.manualZones)all[id].zones=old.zones;
 }
 return {all,added};
}
