import test from 'node:test';
import assert from 'node:assert/strict';
import {crc32,deflateRawSync,gzipSync} from 'node:zlib';
import {fetchGarmin,mergeGarmin} from '../lib/garmin.mjs';
import {fitPayload} from '../lib/garmin-details.mjs';

// One-file archive with a data descriptor, like a streaming ZIP download.
function zip(bytes,method=8){
 const deflated=method===8?deflateRawSync(bytes):bytes;
 const name=Buffer.from('123_ACTIVITY.fit'),local=Buffer.alloc(30),dir=Buffer.alloc(46),end=Buffer.alloc(22);
 local.writeUInt32LE(0x04034b50);
 local.writeUInt16LE(8,6);
 local.writeUInt16LE(method,8);
 local.writeUInt16LE(name.length,26);
 dir.writeUInt32LE(0x02014b50);
 dir.writeUInt16LE(8,8);
 dir.writeUInt16LE(method,10);
 dir.writeUInt32LE(crc32(bytes),16);
 dir.writeUInt32LE(deflated.length,20);
 dir.writeUInt32LE(bytes.length,24);
 dir.writeUInt16LE(name.length,28);
 const first=Buffer.concat([local,name,deflated,dir.subarray(16,28)]);
 end.writeUInt32LE(0x06054b50);
 end.writeUInt16LE(1,8);
 end.writeUInt16LE(1,10);
 end.writeUInt32LE(dir.length+name.length,12);
 end.writeUInt32LE(first.length,16);
 return Buffer.concat([first,dir,name,end]);
}
test('raw FIT and a single compressed or stored FIT are decoded only in memory and bounded',()=>{
 const bytes=Buffer.from('01234567.FIT0123456789');
 for(const input of [bytes,zip(bytes),zip(bytes,0),gzipSync(bytes)])assert.deepEqual(fitPayload(input),bytes);
 const badCRC=zip(bytes,0);
 badCRC[badCRC.indexOf(bytes)]^=1;
 const multi=zip(bytes);
 multi.writeUInt16LE(2,multi.length-12);
 const oversize=zip(Buffer.alloc(8*1024*1024+1));
 for(const input of [badCRC,multi,oversize,zip(bytes,99),multi.subarray(0,-12),Buffer.from('not a recording')]){
  assert.equal(fitPayload(input),null);
 }
});

const today='2026-12-17';
function activity(id,date=today){
 return {activityId:id,startTimeLocal:date+'T07:11:00',duration:1800,activityType:{typeKey:'strength_training'},
  averageHR:120,maxHR:173,hrTimeInZone_3:1200,lapCount:1,aerobicTrainingEffect:2.6,
  latitude:61,longitude:25,ownerDisplayName:'DO_NOT_STORE'};
}
const summary=(id,trimmed=false)=>Response.json({activityId:id,metadataDTO:{trimmed,sensors:[{serialNumber:'DO_NOT_STORE'}]},
 summaryDTO:{activeSets:9,totalExerciseReps:72,trainingEffect:2.6},locationName:'DO_NOT_STORE'});
function mock(rows,respond){
 const calls=[],records={};
 const store={get:k=>records[k],put:(k,v)=>{records[k]=structuredClone(v)}};
 async function network(url,options){
  const {origin,pathname}=new URL(url);
  calls.push({origin,pathname,options});
  if(options.method==='POST')return new Response('fake-token');
  if(pathname.startsWith('/activitylist-service/'))return Response.json(rows);
  return respond(pathname);
 }
 return {records,calls,details:()=>calls.filter(c=>/^\/(activity-service|download-service)\//.test(c.pathname)),
  sync:(cfg=store)=>fetchGarmin('fake-key',today,network,cfg)};
}
test('an optional summary refines the list and survives a missing FIT, repeated sync and manual overrides',async()=>{
 const f=mock([activity(123)],path=>path.startsWith('/activity-service/')?summary(123):new Response('DO_NOT_STORE',{status:404}));
 const first=await f.sync();
 assert.equal(first.g123.garmin.sets,9);
 assert.equal(first.g123.garmin.reps,72);
 assert.deepEqual(f.details().map(c=>c.pathname),['/activity-service/activity/123','/download-service/files/activity/123']);
 for(const {origin,options} of f.details()){
  assert.equal(origin,'https://personal.connectapi.garmin.com');
  assert.equal(options.headers.Authorization,'Bearer fake-token');
  assert.equal(options.method,'GET');
  assert.equal(options.redirect,'error');
  assert.equal(options.cache,'no-store');
  assert.ok(options.signal instanceof AbortSignal);
 }
 const saved={...first.g123,rpe:3,effects:{strength:0},manualZones:true,zones:[1,8,2,0,0]};
 const {all,added}=mergeGarmin({g123:saved},await f.sync());
 assert.equal(added,0);
 assert.equal(f.details().length,2);
 assert.deepEqual(all.g123,saved);
 assert.doesNotMatch(JSON.stringify([all,f.records]),/DO_NOT_STORE|latitude|longitude|metadataDTO|summaryDTO|fake-token|fake-key/);
});
test('a zipped Garmin recording supplies set evidence even if the optional JSON summary is unavailable',async()=>{
 // Synthetic FIT with two active sets (30 s each, 8 × 40 kg and 9 × 45 kg).
 const fit=Buffer.from('0c200000260000002e464954400000e100040004860302840402840501000030750000080080020100307500000900d002014277','hex');
 const row=activity(123);
 const f=mock([row],path=>path.startsWith('/activity-service/')?new Response(null,{status:503}):new Response(zip(fit)));
 const first=await f.sync();
 const {sets,reps,activeSeconds,maxWeightKg}=first.g123.garmin;
 assert.deepEqual([sets,reps,activeSeconds,maxWeightKg],[2,17,60,45]);
 assert.doesNotMatch(JSON.stringify([first,f.records]),/repetitionCount|setType|DO_NOT_STORE|\.fit/);
 assert.deepEqual(mergeGarmin(first,await f.sync()).all,first);
 assert.equal(f.details().length,2);
 row.duration+=60;
 await f.sync();
 assert.equal(f.details().length,4);
});
test('raw FIT work and recovery laps produce compact interval evidence, never automatic programme marks',async()=>{
 // FIT lap fields: timer, distance, speed, HR, watts, intensity. CRC covers exactly four pairs.
 const definition='0c200000900000002e4649544000001300060804860904860d02840f0102130284170100';
 const work='00204e0000401f0000a00fa5900105',rest='0060ea000070170000e803786e0004';
 const fit=Buffer.from(definition+(work+rest).repeat(4)+'cf4d','hex');
 const row={...activity(123),activityType:{typeKey:'running'},duration:320,distance:560,lapCount:8,hrTimeInZone_3:120};
 const f=mock([row],path=>path.startsWith('/activity-service/')?new Response(null,{status:204}):new Response(fit));
 const {g123:a}=await f.sync();
 const {source,count,medianSeconds,recoverySeconds,workPower,workHR,speed}=a.garmin.intervals;
 assert.deepEqual([source,count,medianSeconds,recoverySeconds,workPower,workHR,speed],['laps',4,20,60,400,165,true]);
 assert.ok(!a.match&&!a.plan&&!a.club&&!a.effects);
 assert.doesNotMatch(JSON.stringify([a,f.records]),/intensityType|velocity_smooth|DO_NOT_STORE/);
});
test('the per-sync budget backfills the newest recordings first and excludes unrecorded or stale rows',async()=>{
 const rows=[activity(1,'2026-11-19'),activity(2,'2026-11-20'),activity(3,'2026-12-13'),
  activity(4,'2026-12-14'),activity(5),{...activity(6),isManualActivity:true},activity(7,'2026-12-18'),
  {...activity(8),isParent:true},activity('../9')];
 const f=mock(rows,()=>new Response(null,{status:404}));
 assert.equal(Object.keys(await f.sync()).length,rows.length);
 const requested=()=>f.details().map(c=>c.pathname.split('/').pop());
 assert.deepEqual(requested(),['5','5','4','4','3','3']);
 await f.sync();
 assert.deepEqual(requested(),['5','5','4','4','3','3','2','2']);
 await f.sync({skipDetails:true});
 assert.equal(f.details().length,8);
});
test('optional 429 stops further detail requests and pauses future calls without losing the list',async()=>{
 const f=mock([activity(1),activity(2)],()=>Response.json({retryInSeconds:120,message:'DO_NOT_STORE'},{status:429}));
 const first=await f.sync();
 assert.equal(first.g2.hr,120);
 assert.equal(first.g1.garmin.maxHR,173);
 assert.equal(f.details().length,1);
 const n=f.calls.length;
 await assert.rejects(f.sync(),/429/);
 assert.equal(f.calls.length,n);
 assert.doesNotMatch(JSON.stringify([first,f.records]),/DO_NOT_STORE/);
});
test('a different summary, malformed ZIP, oversized response or unavailable provider does not lose activity metrics',async()=>{
 for(const reply of [()=>summary(2),()=>new Response(Buffer.alloc(512*1024+1)),
  ()=>new Response('DO_NOT_STORE',{headers:{'content-length':'1000000000'}}),
  ()=>{throw Error('DO_NOT_STORE')},()=>new Response(zip(Buffer.alloc(32)))]){
  const f=mock([activity(1)],reply);
  const rows=await f.sync();
  assert.equal(rows.g1.garmin.maxHR,173);
  assert.ok(!rows.g1.garmin.sets);
  assert.doesNotMatch(JSON.stringify([rows,f.records]),/DO_NOT_STORE/);
 }
});
test('a trimmed recording never inherits old FIT evidence or downloads the original',async()=>{
 const f=mock([activity(123)],()=>summary(123,true));
 const incoming=await f.sync(),old={...incoming.g123,garmin:{intervals:{count:5}}};
 assert.equal(f.details().length,1);
 const {all}=mergeGarmin({g123:old},incoming);
 assert.ok(!all.g123.garmin.intervals);
 assert.ok(all.g123.garminTrimmed);
 assert.deepEqual(mergeGarmin(all,await f.sync()).all,all);
 assert.equal(f.details().length,1);
});
test('Intervals.icu speed and hill observations survive a direct recovery with moving time and sport differences',async()=>{
 const previous={id:'g123',date:today,sport:'running',via:'Intervals.icu',minutes:27,hillProfile:{seconds:125},
  garmin:{samples:{channels:['speed','power'],coverage:98,via:'Intervals.icu'},hills:{climbs:3,gain:40,seconds:125},
   intervals:{source:'stream',count:3,medianSeconds:20,workSeconds:60,speed:true,signals:['speed','power']}}};
 const f=mock([{...activity(123),activityType:{typeKey:'trail_running'}}],()=>new Response(null,{status:404}));
 const incoming=await f.sync();
 const a=mergeGarmin({g123:previous},incoming).all.g123;
 assert.equal(a.via,undefined);
 assert.equal(a.minutes,30);
 assert.equal(a.garmin.maxHR,173);
 for(const key of ['samples','hills','intervals'])assert.deepEqual(a.garmin[key],previous.garmin[key]);
 assert.deepEqual(a.hillProfile,previous.hillProfile);
 for(const change of [{sport:'cycling'},{date:'2026-12-15'}]){
  const stale=mergeGarmin({g123:{...previous,...change}},incoming).all.g123;
  assert.ok(!stale.garmin.intervals&&!stale.hillProfile);
 }
});
