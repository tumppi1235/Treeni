import {crc32,gunzipSync,inflateRawSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {decodeFit} from './garmin-fit.mjs';
import {analyzeGarmin,mergeGarminAnalysis} from './garmin-analysis.mjs';

const fitLimit=8*1024*1024,day=86400000;

// Bound both the HTTP body (including chunked responses) and the expanded file.
async function bytes(response,limit){
 const reader=response.body?.getReader();
 if(!reader)return null;
 const chunks=[];
 let size=0;
 try{
  if(Number(response.headers.get('content-length'))>limit)return null;
  for(;;){
   const {done,value}=await reader.read();
   if(done)return Buffer.concat(chunks,size);
   if((size+=value.byteLength)>limit)return null;
   chunks.push(value);
  }
 }finally{await reader.cancel().catch(()=>{})}
}

// Garmin Personal API returns the original recording, usually as a one-file
// ZIP. Read sizes from its central directory (the local header can be empty
// with streaming ZIP writers). Never use a filename as a path or write bytes.
export function fitPayload(file){
 if(!file||file.length<12||file.length>fitLimit)return null;
 if(file.toString('latin1',8,12)==='.FIT')return file;
 const options={maxOutputLength:fitLimit};
 if(file.readUInt16LE(0)===0x8b1f)return gunzipSync(file,options);
 if(file.length<98||file.readUInt32LE(0)!==0x04034b50)return null;
 const end=file.lastIndexOf(Buffer.from([0x50,0x4b,5,6]));
 if(end<76||end+22>file.length||end+22+file.readUInt16LE(end+20)!==file.length||
    file.readUInt32LE(end+4)!==0||file.readUInt16LE(end+8)!==1||file.readUInt16LE(end+10)!==1)return null;
 const dir=file.readUInt32LE(end+16);
 if(dir<30||dir+46>end||dir+file.readUInt32LE(end+12)!==end||
    file.readUInt32LE(dir)!==0x02014b50||file.readUInt32LE(dir+42)!==0)return null;
 const method=file.readUInt16LE(dir+10),compressed=file.readUInt32LE(dir+20),length=file.readUInt32LE(dir+24);
 const offset=30+file.readUInt16LE(26)+file.readUInt16LE(28);
 if(length<12||length>fitLimit||!compressed||offset+compressed>dir||
    file.readUInt16LE(dir+8)&1||file.readUInt16LE(6)&1||
    ![0,8].includes(method)||method!==file.readUInt16LE(8))return null;
 const data=file.subarray(offset,offset+compressed);
 const raw=method===0?data:inflateRawSync(data,{maxOutputLength:length});
 return raw.length===length&&crc32(raw)===file.readUInt32LE(dir+16)?raw:null;
}

// A manual entry, aggregate multisport parent or bare list row need not
// have an original file. Never interpolate arbitrary activity ids into a URL.
export function hasRecording(row){
 return /^[1-9]\d{0,19}$/.test(row.activityId)&&
  (typeof row.activityId==='string'||Number.isSafeInteger(row.activityId))&&
  !row.manualActivity&&!row.isManualActivity&&!row.isParent&&!row.parent&&row.duration>0&&
  !!(row.isManualActivity===false||row.manualActivity===false||row.deviceId||row.manufacturer||
   row.lapCount||row.maxHR||row.averageSpeed||row.avgPower||row.aerobicTrainingEffect||
   row.splitSummaries?.length||/strength|weight_training|circuit|hiit/.test(row.activityType?.typeKey));
}

export function analyzeRecording(row,activity,recording={}){
 try{
  const analysis=analyzeGarmin(row,recording);
  if(analysis&&Object.keys(analysis).length)activity.garmin=analysis;
 }catch{/* An unusable metric must not invalidate an otherwise valid workout. */}
}

export function keepRecording(old,activity,merged){
 if(activity.garminTrimmed===false)delete merged.garminTrimmed;
 if(!old)return;
 // Intervals.icu uses moving time and may use a less specific run type.
 // On recovery, keep compatible observations from the same Garmin activity.
 const fallback=old.via==='Intervals.icu';
 const runs=s=>/running|^run$/i.test(s);
 const sameSport=old.sport===activity.sport||fallback&&runs(old.sport)&&runs(activity.sport);
 if(old.date!==activity.date||!sameSport||!fallback&&old.minutes!==activity.minutes||
    merged.garminTrimmed&&!old.garminTrimmed){
  delete merged.hillProfile;
  if(!activity.garmin)delete merged.garmin;
  return;
 }
 if(!old.garmin)return;
 const previous={...old.garmin};
 if(merged.garminTrimmed||fallback&&old.minutes!==activity.minutes){
  const max=activity.minutes*60+30;
  delete previous.phases;
  delete previous.hrTime;
  if(merged.garminTrimmed||previous.intervals?.workSeconds>max)delete previous.intervals;
  if(merged.garminTrimmed||previous.hills?.seconds>max)delete previous.hills;
  if(merged.garminTrimmed||merged.hillProfile?.seconds>max)delete merged.hillProfile;
  if(merged.garminTrimmed)delete previous.samples;
 }
 merged.garmin=mergeGarminAnalysis(previous,activity.garmin);
 if(!merged.garmin)delete merged.garmin;
}

// Only fetch after *all* pages passed validation. One recording at a time,
// newest first. Cache freshness separately from the evidence sent to the UI.
export async function fillRecordings(incoming,rows,store,read){
 if(store?.skipDetails||!rows.size)return;
 const cache=store?.get?.('garminDetailCache')||{},next={};
 const start=Date.now(),end=start+8000;
 const ids=[...rows.keys()].sort((a,b)=>incoming[b].time.localeCompare(incoming[a].time));
 let count=0,stop=false;
 for(const id of ids){
  const row=rows.get(id),activity=incoming[id];
  const stamp=createHash('sha256').update(JSON.stringify([activity.time,activity.sport,row.duration,
   row.distance,row.lapCount,row.lastUpdateDate])).digest('base64url');
  const entry=next[id]=cache[id]?.stamp===stamp?{...cache[id]}:{stamp,trimmed:cache[id]?.trimmed};
  // Revisit successful recordings with HR (and runs for phase analysis) under the same
  // per-sync budget. Preserve summary, failure and trimmed-file cooldowns.
  if(entry.phases!==3&&(/running|^run$/i.test(activity.sport)||activity.hr>0||row.maxHR>0||activity.zones)){
   if(!entry.trimmed&&entry.fit>start+day/4)delete entry.fit;
   entry.phases=3;
  }
  if(entry.trimmed)activity.garminTrimmed=true;
  if(stop||count>=3||Date.now()>=end||entry.summary>start&&entry.fit>start)continue;
  count++;
  const recording={};
  for(const kind of ['summary','fit']){
   if(entry[kind]>start||kind==='fit'&&entry.trimmed)continue;
   const remaining=end-Date.now();
   if(stop||remaining<=0)break;
   const summary=kind==='summary';
   const path=(summary?'/activity-service/activity/':'/download-service/files/activity/')+row.activityId;
   entry[kind]=start+day/4;
   try{
    const response=await read(path,Math.min(4000,remaining));
    const data=await bytes(response,summary?512*1024:fitLimit);
    if(!data?.length)continue;
    if(summary){
     const value=JSON.parse(data.toString('utf8'));
     if(String(value?.activityId)!==String(row.activityId)||!value.summaryDTO)continue;
     recording.summary=value;
     entry.summary=start+2*day;
     if(typeof value.metadataDTO?.trimmed==='boolean'){
      const trimmed=value.metadataDTO.trimmed;
      if(trimmed||entry.trimmed)activity.garminTrimmed=trimmed;
      if(entry.trimmed&&!trimmed)delete entry.fit;
      entry.trimmed=trimmed;
     }
     if(entry.trimmed){
      entry.fit=entry.summary;
     }
    }else{
     const fit=fitPayload(data);
     if(!fit)continue;
     Object.assign(recording,decodeFit(fit,activity.sport));
     entry.fit=start+30*day;
    }
   }catch(error){
    // Rate limits and authentication failures are global to this session.
    // A missing file, bad CRC or unparseable summary is local to one request.
    if(error.stopDetails)stop=true;
   }
  }
  if(Object.keys(recording).length)analyzeRecording(row,activity,recording);
 }
 if(count)store?.put?.('garminDetailCache',next);
}
