import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {analyzeGarmin,analyzeStreams,cleanGarmin,mergeGarminAnalysis,workoutEvidence} from '../lib/garmin-analysis.mjs';
import {fillRecordings} from '../lib/garmin-details.mjs';
import {fillHillProfiles} from '../lib/intervals.mjs';

const run={sport:'running',minutes:60,km:10};
// A synthetic continuous recording. Jog, four short drills separated by
// standing recoveries, a sustained effort and a stationary ending.
function club(dynamics=true){
 const jog=[2.6,155,205,130,8,255],still=[0,0,0,125,0,0],main=[3.35,170,290,169,9,230];
 const drill=[1.9,184,275,145,12,175];
 const data={time:[],moving:[],velocity_smooth:[],cadence:[],watts:[],heartrate:[],verticalCm:[],groundMs:[]};
 for(let t=0;t<=3600;t++){
  const [v,c,p,hr,h,g]=t<=600?jog:t>3300?still:t>800?main:
   t>620&&(t-621)%45<15?drill:still;
  data.time.push(t);data.moving.push(v>0);data.velocity_smooth.push(v);data.cadence.push(c);
  data.watts.push(p);data.heartrate.push(hr);data.verticalCm.push(h);data.groundMs.push(g);
 }
 if(!dynamics){delete data.verticalCm;delete data.groundMs}
 return data;
}

test('one continuous Garmin run separates an easy start, drills, main effort and stationary ending',()=>{
 const details=club();
 const row={activityType:{typeKey:'running'},duration:3600,distance:10000,
  hrTimeInZone_1:440,hrTimeInZone_2:600,hrTimeInZone_3:60,hrTimeInZone_4:2500};
 const g=analyzeGarmin(row,{details});
 assert.deepEqual(g.phases,{source:'stream',warmupSeconds:600,drillSeconds:200,drillBursts:4,
  verticalBursts:4,workSeconds:2500,tailSeconds:300,workHR:169,warmupHR:130,workCadence:170,
  workSpeed:3.35,workPower:290,workLowSeconds:0,workHighSeconds:2500});
 assert.ok(!g.exercises&&!g.intervals);
 assert.doesNotMatch(JSON.stringify(g),/\[0,1,2|velocity_smooth|moving|heartrate/);
 const simple=analyzeStreams(club(false),{...run,zones:[50,350,55,120,0]});
 assert.equal(simple.phases.drillSeconds,200);
 // Incomplete provider zone totals do not invalidate the actual HR samples.
 assert.ok(!simple.phases.verticalBursts);
 assert.deepEqual([simple.phases.workLowSeconds,simple.phases.workHighSeconds],[0,2500]);
 assert.deepEqual(simple.hrTime,{limit:160,seconds:3160,pkSeconds:660});
});

test('no drill claim from HR, fast strides, run-walk, timer pauses or a partial stream',()=>{
 const onlyHR=club(),strides=club(false),walk=club(false),paused=club(),short=club();
 paused.timerStopped=paused.time.map(t=>t>600&&t<=620);
 for(const [i,t] of strides.time.entries())if(t>600&&t<=800&&strides.cadence[i]){
  strides.velocity_smooth[i]=4.6;
  walk.cadence[i]=112;walk.watts[i]=115;
 }
 for(const data of [{time:onlyHR.time,heartrate:onlyHR.heartrate},strides,walk,paused,
   Object.fromEntries(Object.entries(short).map(([k,a])=>[k,a.slice(0,2000)]))])
  assert.ok(!analyzeStreams(data,run)?.phases?.drillSeconds);
 assert.ok(!analyzeStreams(onlyHR,{...run,sport:'cycling'}).phases);
});

test('steady easy running has no phases, a sustained change needs two channels, laps take precedence',()=>{
 const time=Array.from({length:3601},(_,i)=>i),velocity_smooth=time.map(t=>t<=720?2.45:3.25);
 const heartrate=time.map(t=>t<=730?135:165),steady=time.map(()=>2.5);
 assert.ok(!analyzeStreams({time,velocity_smooth:steady,heartrate},run).phases);
 assert.ok(!analyzeStreams({time,velocity_smooth},run).phases);
 const g=analyzeStreams({time,velocity_smooth,heartrate},run);
 assert.equal(g.phases.warmupSeconds,720);
 assert.equal(g.phases.workHR,165);
 const splits=[{duration:900,intensityType:'WARMUP',averageHR:125},
  {duration:2100,intensityType:'ACTIVE',averageHR:159},{duration:600,intensityType:'COOLDOWN'}];
 const row={activityType:{typeKey:'running'},duration:3600,distance:10500};
 assert.deepEqual(analyzeGarmin(row,{splits}).phases,
  {source:'laps',warmupSeconds:900,warmupHR:125,workSeconds:2100,workHR:159});
 assert.equal(analyzeGarmin(row,{splits,details:{time,velocity_smooth,heartrate}}).phases.workSeconds,2100);
});

test('phases and owner corrections use allowlists and current analyses can revoke old estimates',()=>{
 const g=analyzeStreams(club(),run);
 g.phases.note='sensitive';
 const effects={warmup:0,drillMinutes:0,coordination:0,jumps:1,core:0};
 assert.deepEqual(workoutEvidence({...run,effects:{...effects,note:'sensitive'},garmin:g}).manualEffects,effects);
 assert.ok(!JSON.stringify(cleanGarmin(g)).includes('sensitive'));
 assert.ok(!cleanGarmin({phases:{source:'stream',warmupSeconds:10,workSeconds:120,drillSeconds:5}}));
 assert.ok(mergeGarminAnalysis(g,{load:110}).phases);
 assert.ok(!mergeGarminAnalysis(g,{samples:{version:2,channels:['speed'],coverage:98}}).phases);
 const gym=analyzeGarmin({duration:600,summarizedExerciseSets:[{category:'SQUAT',subCategory:'SQUAT_JUMP',sets:2},
  {category:'PLANK',sets:1},{category:'CARDIO',subCategory:'HIGH_KNEES',sets:1}]});
 assert.deepEqual(gym.exercises.map(x=>x.kind),['jump','core','coordination']);
});

test('old Intervals.icu samples get one bounded refresh, with no second activity or raw stream stored',async()=>{
 const data=club(false),date='2026-12-17',a={...run,id:'g123',date,source:'Garmin',up:0,
  garmin:{samples:{coverage:94,channels:['speed','hr'],via:'Intervals.icu',version:2}}};
 const rows=[{source:'GARMIN',id:'i123',external_id:'123',start_date_local:date+'T12:00:00',stream_types:Object.keys(data)}];
 let calls=0;
 const network=async()=>{calls++;return Response.json(Object.entries(data).map(([type,data])=>({type,data})))};
 for(let i=0;i<2;i++)await fillHillProfiles({[a.id]:a},rows,'fake',date,network,{});
 assert.equal(calls,1);
 assert.equal(a.garmin.phases.drillSeconds,200);
 assert.equal(a.garmin.hrTime.pkSeconds,660);
 assert.equal(a.garmin.samples.via,'Intervals.icu');
 assert.doesNotMatch(JSON.stringify(a),/\[0,1,2|velocity_smooth|heartrate/);
});

test('old runs and other HR recordings get one refresh, preserving failures and trimmed files',async()=>{
 const future=Date.now()+86400000,stamp=type=>createHash('sha256')
  .update(JSON.stringify(['2026-12-17T10:00:00',type,3600,10000,1,null])).digest('base64url');
 const entries={},incoming={},rows=new Map(),calls=[];
 for(const [index,sport] of ['running','running','running','cycling','cycling'].entries()){
  const id='g'+(index+1);
  entries[id]={stamp:stamp(sport),summary:future,fit:index===1?Date.now()+3600000:future,trimmed:index===2,phases:2};
  incoming[id]={time:'2026-12-17T10:00:00',sport,hr:index===4?155:0};
  rows.set(id,{activityId:index+1,duration:3600,distance:10000,lapCount:1});
 }
 const store=new Map([['garminDetailCache',entries]]);
 store.put=store.set;
 const read=async path=>{calls.push(path);return new Response(null,{status:404})};
 for(let i=0;i<2;i++)await fillRecordings(incoming,rows,store,read);
 assert.deepEqual(calls,['/download-service/files/activity/1','/download-service/files/activity/5']);
});

test('continuous Intervals recording can include standing drills outside moving time',async()=>{
 const data=club(false),date='2026-12-17',a={...run,id:'g123',date,source:'Garmin',up:0,minutes:54,
  via:'Intervals.icu',garmin:{elapsedSeconds:3600,movingSeconds:3240}};
 const rows=[{source:'GARMIN',id:'i123',external_id:'123',start_date_local:date+'T12:00:00',stream_types:Object.keys(data)}];
 const network=async()=>Response.json(Object.entries(data).map(([type,data])=>({type,data})));
 await fillHillProfiles({[a.id]:a},rows,'fake',date,network,{});
 assert.equal(a.garmin.phases.drillSeconds,200);
 assert.equal(a.garmin.phases.tailSeconds,300);
 assert.equal(a.minutes,54);
});
