import test from 'node:test';
import assert from 'node:assert/strict';
import {fillHillProfiles,mergeIntervals} from '../lib/intervals.mjs';

const today='2026-12-17';
const row=(i=1)=>({source:'GARMIN_CONNECT',id:'i'+(100+i),external_id:String(i),type:'Run',
 start_date_local:today+'T0'+i+':00:00',moving_time:1200,distance:3360,total_elevation_gain:4,
 stream_types:['time','distance','moving','heartrate','cadence','watts','velocity_smooth','latlng','temp']});
function recorded(cadenceFactor=1){
 const time=Array.from({length:1201},(_,i)=>i);
 const fast=t=>t>300&&t<=900&&(t-301)%100<30;
 const speed=time.map(t=>fast(t)?4.5:2.5);
 let metres=0;
 const data={time,moving:time.map(()=>true),distance:speed.map((v,i)=>metres+=i?v:0),
  velocity_smooth:speed,heartrate:time.map(t=>fast(t-8)?170:130),
  watts:time.map(t=>fast(t)?340:180),cadence:time.map(t=>cadenceFactor*(fast(t)?96:78)),
  latlng:['private coordinates'],description:['private notes']};
 return Response.json(Object.entries(data).map(([type,data])=>({type,data})));
}
function fixture(rows=[row()],response=recorded){
 const {all}=mergeIntervals(rows,{}),calls=[],retries={};
 async function network(url,options){
  calls.push({url:new URL(url),options});
  return response();
 }
 return {all,calls,retries,fill:(input=rows)=>fillHillProfiles(all,input,'test',today,network,retries)};
}

test('flat Garmin runs get one private, compact multi-signal estimate even without altitude',async()=>{
 const f=fixture();
 await f.fill();
 const a=f.all.g1;
 assert.equal(a.garmin.samples.via,'Intervals.icu');
 assert.ok(a.garmin.samples.coverage>=95);
 for(const signal of ['speed','power','cadence','hr'])assert.ok(a.garmin.samples.channels.includes(signal));
 assert.equal(a.garmin.intervals.source,'stream');
 assert.ok(a.garmin.intervals.count>=4);
 assert.equal(a.garmin.intervals.workCadence,192);
 assert.ok(!a.hillProfile);
 assert.doesNotMatch(JSON.stringify(a),/private|latlng|i101|\[0,1,2,3|\[true,true|\[180,180/);
 await f.fill();
 assert.equal(f.calls.length,1);
 const [{url,options}]=f.calls;
 assert.equal(url.origin+url.pathname,'https://intervals.icu/api/v1/activity/i101/streams.json');
 assert.equal(url.searchParams.get('types'),'time,distance,moving,heartrate,cadence,watts,velocity_smooth');
 assert.equal(url.searchParams.get('includeDefaults'),'false');
 assert.equal(options.method,'GET');
 assert.equal(options.redirect,'error');
});

test('list timing and lap count stay separate from inference and steps/min are not doubled',async()=>{
 const f=fixture([{...row(),elapsed_time:1340,icu_lap_count:8}],()=>recorded(2));
 assert.deepEqual(f.all.g1.garmin,{movingSeconds:1200,elapsedSeconds:1340,laps:8});
 await f.fill();
 assert.equal(f.all.g1.garmin.intervals.workCadence,192);
 assert.equal(f.all.g1.garmin.laps,8);
 assert.equal(f.all.g1.garmin.elapsedSeconds,1340);
 const invalid=fixture([{...row(),elapsed_time:750,icu_lap_count:-5}]);
 assert.deepEqual(invalid.all.g1.garmin,{movingSeconds:1200});
});

test('HR-only fallback fills PK time without replacing earlier evidence or counting it twice',async()=>{
 const f=fixture([{...row(),type:'Ride',average_heartrate:156}]);
 const a=f.all.g1;
 a.garmin.samples={coverage:98,channels:['speed','power'],version:2};
 await f.fill();
 await f.fill();
 assert.equal(f.calls.length,1);
 assert.equal(f.calls[0].url.searchParams.get('types'),'time,moving,heartrate');
 assert.deepEqual(a.garmin.hrTime,{seconds:1200,pkSeconds:1020,limit:160});
 assert.deepEqual(a.garmin.samples.channels,['speed','power']);
});

test('faster downhill sections alone do not count as speed work',async()=>{
 const channels=['time','distance','altitude','velocity_smooth'];
 const data=(await recorded().json()).filter(t=>channels.includes(t.type));
 const distance=data.find(t=>t.type==='distance').data;
 data.push({type:'altitude',data:distance.map(d=>500-d*.05)});
 const f=fixture([{...row(),stream_types:channels}],()=>Response.json(data));
 await f.fill();
 assert.match(f.calls[0].url.searchParams.get('types'),/altitude/);
 assert.ok(f.all.g1.garmin.samples);
 assert.ok(!f.all.g1.garmin.intervals);
});

test('direct evidence and owner corrections win, legacy hills can be enriched independently',async()=>{
 const f=fixture();
 const a=f.all.g1;
 const intervals={source:'laps',count:8,workSeconds:160,medianSeconds:20,speed:true,signals:['laps']};
 a.garmin={intervals};
 a.effects={speed:0,hill:0};
 a.hillProfile={seconds:600,gain:50,climbs:3};
 a.up=50;
 a.manualZones=true;
 a.zones=[0,20,0,0,0];
 await f.fill([{...row(),stream_types:[...row().stream_types,'altitude']}]);
 assert.equal(f.calls.length,1);
 assert.doesNotMatch(f.calls[0].url.href,/altitude/);
 assert.deepEqual(a.garmin.intervals,intervals);
 assert.equal(a.garmin.samples.via,'Intervals.icu');
 assert.deepEqual(a.effects,{speed:0,hill:0});
 assert.deepEqual(a.zones,[0,20,0,0,0]);
 assert.deepEqual(a.hillProfile,{seconds:600,gain:50,climbs:3});
});

test('stream reads require a matching Garmin ID, day and eligible channel, and skip existing samples',async()=>{
 for(const change of [{source:'STRAVA'},{external_id:'42'},{external_id:['1']},{id:'i12/other'},
   {start_date_local:'2026-12-16T01:00:00'},{stream_types:['latlng','time']},{stream_types:null}]){
  const f=fixture();
  await f.fill([{...row(),...change}]);
  assert.equal(f.calls.length,0);
  assert.deepEqual(f.all.g1.garmin,{movingSeconds:1200});
 }
 const f=fixture();
 f.all.g1.garmin={samples:{coverage:98,channels:['speed']}};
 await f.fill();
 assert.equal(f.calls.length,0);
 const trimmed=fixture();
 trimmed.all.g1.garminTrimmed=true;
 await trimmed.fill();
 assert.equal(trimmed.calls.length,0);
});

test('optional stream reads respect per-sync budget, retry backoff and provider cooldown',async()=>{
 const rows=[1,2,3,4].map(row);
 const f=fixture(rows,()=>new Response('private failure',{status:503}));
 await f.fill();
 assert.equal(f.calls.length,3);
 assert.equal(Object.keys(f.retries).length,3);
 await f.fill();
 assert.equal(f.calls.length,4);
 assert.doesNotMatch(JSON.stringify(f.all),/private failure/);
 const limited=fixture(rows,()=>new Response(null,{status:429,headers:{'retry-after':'120'}}));
 const before=Date.now();
 assert.ok(await limited.fill()>=before+120000);
 assert.equal(limited.calls.length,1);
});

test('oversized streams are declined even without a content length',async()=>{
 const validJSON=await recorded().bytes();
 const f=fixture([row()],()=>new Response(new ReadableStream({
  start(controller){
   controller.enqueue(validJSON);
   controller.enqueue(new Uint8Array(6000000).fill(32));
   controller.close();
  }
 })));
 const before=structuredClone(f.all);
 await f.fill();
 assert.deepEqual(f.all,before);
 assert.ok(f.retries.g1>Date.now());
});
