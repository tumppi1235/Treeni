import {createCipheriv,createDecipheriv,hkdfSync,randomBytes} from 'node:crypto';
import {cleanGarmin} from './garmin-analysis.mjs';
import {plus} from './training.js';

// Separate from Garmin session encryption. The transfer never contains a credential.
const derive=key=>hkdfSync('sha256',key,'Treeni','Garmin activities v1',32);
const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Helsinki'});
const maxAge=30*60*1000;
const validNumber=n=>Number.isFinite(n)&&n>=0;
function measurements(a){
 const {id,date,time,sport,minutes,km,up,hr=0,zones}=a;
 if(typeof id!=='string'||!/^g[0-9]{1,20}$/.test(id)||
    typeof time!=='string'||time.slice(0,10)!==date||
    !/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(?:\.\d+)?Z?$/.test(time)||
    !Number.isFinite(Date.parse(time.replace(' ','T')))||plus(date,0)!==date||
    typeof sport!=='string'||!/^[\w-]{1,70}$/.test(sport)||
    ![minutes,km,up,hr].every(validNumber)||
    (zones!==undefined&&(!Array.isArray(zones)||zones.length!==5||!zones.every(validNumber))))
   throw Error('Virheellinen Garmin-suoritus.');
 const garmin=cleanGarmin(a.garmin);
 return {id,date,time,sport,minutes,km,up,hr,...(zones?{zones}:{}),...(garmin?{garmin}:{}),...(a.garminTrimmed?{garminTrimmed:true}:{})};
}

export function packGarmin(key,incoming,at=Date.now()){
 const today=day.format(at),from=plus(today,-6);
 const items=Object.values(incoming).filter(a=>a.date>=from&&a.date<=today).map(measurements);
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',derive(key),iv);
 const bytes=Buffer.concat([cipher.update(JSON.stringify({at,items})),cipher.final()]);
 const packet='TG1.'+Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString('base64url');
 if(items.length>500||packet.length>250000)throw Error('Liian suuri siirtotiedosto.');
 return packet;
}

export function unpackGarmin(key,packet){
 if(!key||typeof packet!=='string'||packet.length>250000||!/^TG1\.[A-Za-z0-9_-]+$/.test(packet))
  throw Error('Valitse Garmin-siirtotiedosto.');
 try{
  const data=Buffer.from(packet.slice(4),'base64url');
  if(data.toString('base64url')!==packet.slice(4))throw Error();
  const cipher=createDecipheriv('aes-256-gcm',derive(key),data.subarray(0,12));
  cipher.setAuthTag(data.subarray(12,28));
  const decoded=JSON.parse(Buffer.concat([cipher.update(data.subarray(28)),cipher.final()]).toString());
  const {at,items}=decoded;
  if(!Number.isSafeInteger(at)||at>Date.now()+120000||Date.now()-at>maxAge)throw Error();
  const today=day.format(at),from=plus(today,-6);
  if(!Array.isArray(items)||items.length>500||items.some(a=>a.date<from||a.date>today))throw Error();
  return {at:new Date(at).toISOString(),items:items.map(measurements)};
 }catch{
  throw Error('Tiedostoa ei voitu vahvistaa. Käytä alle 30 minuuttia vanhaa tiedostoa ja samaa Garmin-avainta molemmissa versioissa.');
 }
}
