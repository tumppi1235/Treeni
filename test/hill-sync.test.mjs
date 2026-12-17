import test from 'node:test';
import assert from 'node:assert/strict';
import {diary} from '../lib/diary.mjs';
import {effortProfile} from '../lib/effects.js';
import {plus} from '../lib/training.js';

const date=plus(new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Helsinki'}).format(new Date()),-1);
const start=date+'T10:00:00',env={GARMIN_API_KEY:'fake',INTERVALS_API_KEY:'fake'};
const run={source:'GARMIN_CONNECT',id:'i222',external_id:'121',type:'Run',start_date_local:start,
 moving_time:2400,elapsed_time:2400,distance:4800,total_elevation_gain:200,icu_lap_count:1,
 stream_types:['time','altitude','distance','moving','latlng']};
function streams(){
 // Four 50 m climbs and descents, each leg lasting five minutes.
 const time=Array.from({length:241},(_,i)=>10*i);
 const series={time,altitude:time.map(t=>150-Math.abs(t%600-300)/6),distance:time.map(t=>t*2),moving:time.map(()=>true)};
 return Response.json(Object.entries(series).map(([type,data])=>({type,data})));
}
function fixture(response=streams){
 const saved={id:'g121',source:'Garmin',sport:'running',name:'Run',date,time:start,minutes:40,km:4.8,up:200,rpe:6};
 const doc={records:{activities:{g121:saved}},program:[],club:[]},calls=[];
 const network=async(url,o)=>{
  const u=new URL(url);
  calls.push({u,method:o.method||'GET'});
  if(u.origin==='https://personal.connectapi.garmin.com'){
   if(!ctx.recovered)return new Response(null,{status:500});
   if(o.method==='POST')return new Response('fake-token');
   return Response.json([{activityId:121,activityType:{typeKey:'running'},activityName:'Recovered',
    duration:2400,distance:4800,elevationGain:200,startTimeLocal:start}]);
  }
  if(u.pathname==='/api/v1/athlete/0/activities')return Response.json([run,{...run,id:'i223',source:'STRAVA'}]);
  if(u.pathname==='/api/v1/activity/i222/streams.json')return response();
  throw Error('Unexpected request');
 };
 const ctx={doc,calls,saved,recovered:false,sync:()=>diary(doc,env,network).apply('garminOnly',{}),
  requests:()=>calls.filter(c=>c.u.pathname.endsWith('/streams.json'))};
 return ctx;
}

test('fallback enriches a saved run once, stores only a hill summary and survives direct recovery',async()=>{
 const f=fixture(),{records}=f.doc;
 const first=await f.sync();
 assert.equal(first.source,'Intervals.icu');
 assert.equal(first.added,0);
 const profile=records.activities.g121.hillProfile;
 assert.deepEqual([profile.seconds,profile.climbs,profile.gain],[1200,4,200]);
 assert.equal((await f.sync()).added,0);
 f.recovered=true;
 assert.equal((await f.sync()).added,0);
 assert.deepEqual(Object.keys(records.activities),['g121']);
 assert.equal(records.activities.g121.name,'Recovered');
 assert.equal(records.activities.g121.rpe,6);
 assert.deepEqual(records.activities.g121.hillProfile,profile);
 assert.equal(profile.hasRoute,true);
 assert.equal(profile.lapCount,1);
 assert.equal(f.requests().length,1);
 const [{u,method}]=f.requests();
 assert.equal(method,'GET');
 assert.equal(u.origin+u.pathname,'https://intervals.icu/api/v1/activity/i222/streams.json');
 assert.deepEqual(Object.fromEntries(u.searchParams),{types:'time,altitude,distance,moving',includeDefaults:'false'});
 assert.ok(f.calls.every(({u})=>!/latlng|latitude|longitude/i.test(u.href)));
 assert.doesNotMatch(JSON.stringify(records),/latlng|altitude|stream_types|i222|\[0,10,20|\[0,20,40|\[true,true,true/);
 assert.equal(effortProfile(records.activities.g121).values.hill,20);
});

test('manual hill minutes, including zero, take precedence over automatic analysis',async()=>{
 for(const hill of [0,7]){
  const f=fixture();
  f.saved.effects={hill};
  await f.sync();
  assert.equal(f.requests().length,0);
  assert.equal(effortProfile(f.doc.records.activities.g121).values.hill,hill);
  assert.equal(effortProfile({...f.saved,hillProfile:{seconds:1200,climbs:4,gain:200}}).values.hill,hill);
 }
});

test('invalid, empty or unavailable streams do not break workout sync or invent hill work',async()=>{
 for(const response of [()=>Response.json([]),()=>Response.json([{type:'time',data:[0,1]}]),
  ()=>new Response('private failure',{status:503}),()=>{throw Error('private failure')}]){
  const f=fixture(response);
  const result=await f.sync();
  assert.equal(result.source,'Intervals.icu');
  assert.equal(f.requests().length,1);
  assert.equal(f.doc.records.activities.g121.up,200);
  assert.ok(!f.doc.records.activities.g121.hillProfile);
  assert.doesNotMatch(JSON.stringify([result,f.doc.records]),/private failure/);
 }
});
