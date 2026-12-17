import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeGarmin,analyzeStreams,cleanGarmin,workoutEvidence,mergeGarminAnalysis} from '../lib/garmin-analysis.mjs';
import {effortProfile,trainingEffects} from '../lib/effects.js';
import {createTrainer} from '../lib/trainer.mjs';
import {analyze,fingerprint} from '../lib/coach.mjs';
import {weekData} from '../lib/training.js';

const date='2026-12-14';
const run={id:'g333',date,sport:'running',minutes:90,km:14.5,source:'Garmin',name:'Private place'};
const row={activityType:{typeKey:'running'},duration:5400,distance:14500};
function series(count=10,work=20,recovery=60){
 const time=Array.from({length:5401},(_,t)=>t);
 const on=t=>t>600&&t<=600+count*(work+recovery)&&(t-601)%(work+recovery)<work;
 return {time,velocity_smooth:time.map(t=>on(t)?4.5:2.6),watts:time.map(t=>on(t)?400:220),
  cadence:time.map(t=>on(t)?185:165),heartrate:time.map(t=>on(t-7)?170:143),latlng:['private route']};
}
const split=(intensityType,duration,averageSpeed)=>({intensityType,duration,averageSpeed,distance:averageSpeed*duration});
const laps=[split('WARMUP',600,2.4),...Array.from({length:6},()=>[split('INTERVAL',30,4.2),split('RECOVERY',60,1.7)]).flat(),split('COOLDOWN',300,2.3)];
const garmin=analyzeGarmin(row,{splits:laps});
const state=(a,plan='PK2 90min sisältäen 10 x 20sek kovaa')=>({today:date,start:date,activities:[a],
 club:Array.from({length:5},()=>({rows:[]})),clubChoices:{},checks:{},plans:[{id:'p',name:plan,title:plan,date}]});

test('long easy run with short bursts: recover work despite a local gap and long cooldown',()=>{
 for(const count of [6,10]){
  const stream=series(count);
  stream.velocity_smooth.fill(null,0,20);
  delete stream.watts;
  const g=analyzeGarmin({...row,lactateThresholdBpm:160},{details:stream});
  assert.equal(g.intervals.count,count);
  assert.equal(g.intervals.medianMetres,90);
  assert.equal(g.intervals.medianSeconds,20);
  assert.equal(g.intervals.workSeconds,count*20);
  assert.equal(g.intervals.recoverySeconds,60);
  assert.equal(g.intervals.speed,true);
  assert.equal(g.thresholdSeconds,count*20);
  assert.doesNotMatch(JSON.stringify(g),/private|latlng|velocity_smooth/);
 }
});

test('no fast work inferred from heart rate alone, walking, pauses, sporadic surges or ordinary autolaps',()=>{
 const stream=series();
 const steady=stream.time.map(()=>2.7);
 for(const variant of [
  {time:stream.time,heartrate:stream.heartrate},
  {...stream,velocity_smooth:steady,watts:null},
  {...stream,velocity_smooth:stream.velocity_smooth.map(n=>n*.5),cadence:stream.cadence.map(n=>n*.7)},
  {...stream,moving:stream.velocity_smooth.map(s=>s<4)},series(2),series(10,4),
 ]){
  assert.ok(!analyzeStreams(variant,run)?.intervals);
 }
 const autolaps=laps.map(l=>({...l,lapTrigger:'DISTANCE',intensityType:'ACTIVE'}));
 assert.ok(!analyzeGarmin(row,{splits:autolaps}).intervals);
 assert.ok(!analyzeStreams({...stream,time:[1,2,3,2]},run));
 const partial=Object.fromEntries(Object.entries(stream).map(([k,v])=>[k,v.slice(0,1700)]));
 assert.ok(!analyzeStreams(partial,run)?.intervals);
});

test('lap evidence takes priority over samples and remains separate from programme completion',()=>{
 const g=analyzeGarmin(row,{splits:laps,details:series()});
 assert.equal(g.intervals.source,'laps');
 const standing=laps.map(l=>l.intensityType==='RECOVERY'?split('RECOVERY',60,0):l);
 assert.equal(analyzeGarmin(row,{splits:standing}).intervals.speed,true);
 assert.equal(g.intervals.count,6);
 assert.equal(g.intervals.medianMetres,126);
 assert.equal(g.warmupSeconds,600);assert.equal(g.cooldownSeconds,300);
 const s=state({...run,garmin:g});
 const week=trainingEffects(s,date);
 const speed=week.metrics.find(m=>m.key==='speed');
 assert.deepEqual([speed.estimated,speed.value,speed.percent],[true,1,100]);
 assert.match(speed.actual[0].source,/kierrokset/);
 const comparison=week.sessions[0].impacts.find(r=>r.key==='intervals');
 assert.match(comparison.text,/10 × 20 s.*6 työosuutta.*30 s.*poikkeaa/);
 assert.equal(week.metrics.find(m=>m.key==='total').value,90);
 assert.equal(weekData(s,date).doneParts,0);
 assert.equal(week.metrics.find(m=>m.key==='tempo').percent,null);
 assert.equal(effortProfile({...run,sport:'cycling',garmin:g}).values.speed,0);
 const long=analyzeGarmin(row,{details:series(5,180,120)});
 assert.equal(long.intervals.count,5);assert.equal(long.intervals.speed,false);
 assert.equal(mergeGarminAnalysis(g,long).intervals.source,'laps');
 assert.ok(!mergeGarminAnalysis(long,analyzeStreams({...series(),velocity_smooth:Array(5401).fill(3),watts:null},run)).intervals);
});

test('summary indicators influence load, not exact intervals or zone minutes',()=>{
 const g=analyzeGarmin({...row,averageSpeed:3.1,avgPower:255,powerTimeInZone_3:300,
  maxHR:186,anaerobicTrainingEffect:3.2,aerobicTrainingEffect:3.8,trainingEffectLabel:'VO2_MAX',
  averageRunningCadenceInStepsPerMinute:179,lapCount:14,splitSummaries:[{splitType:'RWD_RUN',duration:4700},
   {splitType:'RWD_WALK',duration:700}],activityTrainingLoad:154.6,ownerDisplayName:'private',description:'private'});
 assert.equal(g.benefit,'VO2MAX');
 assert.deepEqual([g.runSeconds,g.walkSeconds,g.avgCadence,g.powerZones[2],g.avgPower],[4700,700,179,300,255]);
 assert.doesNotMatch(JSON.stringify(g),/private/);
 const profile=effortProfile({...run,garmin:g});
 assert.ok(profile.hard&&profile.uncertain);
 assert.deepEqual([profile.values.speed,profile.values.tempo,profile.values.base],[0,0,0]);
 const invalid=analyzeGarmin({...row,powerTimeInZone_1:99999,trainingEffectLabel:'private',maxHR:999,avgPower:-1,anaerobicTrainingEffect:9});
 assert.equal(invalid,null);
});

test('corrected strength groups take priority over watch guesses and count once',()=>{
 const g=analyzeGarmin({...row,activityType:{typeKey:'cardio_training'},summarizedExerciseSets:[
  {category:'SQUAT',sets:3,reps:24,duration:90000,maxWeight:40000},{category:'PLANK',sets:2,reps:2,duration:60000}
 ]},{sets:[{setType:'ACTIVE',duration:15,repetitionCount:2,weight:30},{setType:'REST',duration:60}]});
 assert.deepEqual([g.sets,g.reps,g.activeSeconds,g.maxWeightKg],[5,26,150,40]);
 assert.deepEqual(g.exercises.map(r=>r.kind),['squat','core']);
 const a={...run,sport:'cardio_training',garmin:g};
 assert.equal(effortProfile(a).values.strength,1);
 assert.equal(effortProfile({...run,garmin:g}).values.strength,0);
 const m=trainingEffects(state(a,'Lihaskunto 3 kiertoa'),date).metrics.find(m=>m.key==='strength');
 assert.deepEqual([m.value,m.estimated],[1,true]);
 assert.equal(weekData(state(a,'Lihaskunto 3 kiertoa'),date).done,0);
});

test('owner corrections, including zero, take precedence over overlapping estimates',()=>{
 const g={...garmin,hills:{climbs:3,gain:123,seconds:600},sets:6,reps:40};
 const a={...run,zones:[20,20,20,20,10],garmin:g,hillProfile:{climbs:3,gain:140,seconds:800}};
 assert.equal(effortProfile(a).values.hill,10);
 const effects={speed:0,tempo:0,base:0,hill:0,strength:0};
 const s=state({...a,effects});
 const {values}=trainingEffects(s,date).sessions[0];
 for(const k of Object.keys(effects))assert.equal(values[k],0);
 assert.equal(values.total,90);
 assert.deepEqual(workoutEvidence(s.activities[0]).manualEffects,effects);
});

test('coaching receives only compact sensor evidence, and cache invalidates when it changes',async()=>{
 const a={...run,garmin:{...garmin,private:'forbidden',samples:{coverage:97,channels:['speed','forbidden']},
  intervals:{...garmin.intervals,signals:['speed','forbidden'],route:'forbidden'}}};
 const s=state(a);
 const first=fingerprint(a);
 assert.equal(JSON.stringify(cleanGarmin(a.garmin)).includes('forbidden'),false);
 const request=async p=>{
  assert.doesNotMatch(p.input,/forbidden|Private place|g333/);
  const x=JSON.parse(p.input);
  assert.equal(x.activity.garmin.intervals.count,6);
  assert.match(p.instructions,/työ–palautusrytmi/);
  return {output:[{content:[{type:'output_text',text:'OK'}]}]};
 };
 await analyze(request,s,a);
 a.garmin.intervals.count=5;
 assert.notEqual(fingerprint(a),first);
});

test('new evidence revokes automatic easy match and never overrides a user decision',async()=>{
 for(const choice of ['confirm','reject','none']){
  const a={...run,zones:[65,25,0,0,0]},s=state(a,'PK1 90min');
  const storage=new Map([['trainerSettings',{enabled:true,mode:2}]]);
  let calls=0;
  const trainer=createTrainer({read:()=>structuredClone(s),hasKey:()=>true,
   get:(k,d)=>structuredClone(storage.get(k)??d),put:(k,v)=>storage.set(k,structuredClone(v)),
   request:async payload=>{
    calls++;
    const input=JSON.parse(payload.input);
    if(a.garmin)assert.equal(input.activities[0].garmin.intervals.count,6);
    const result=input.candidates?{matches:[{activity:'a0',plan:'p',parts:[0],confidence:'varma',club:'ei',reason:'Kesto sopii.'}]}:
     {summary:'Testi',days:[{date,title:'Lepo',reason:'Testi',change:'Testi',source:'Palautuminen',action:'lepo',plan:'',part:-1}]};
    return {output:[{content:[{type:'output_text',text:JSON.stringify(result)}]}]};
   }});
  await trainer.run();
  assert.equal(trainer.view().activities[0].match.status,'auto');
  a.garmin=structuredClone(garmin);
  assert.equal(trainer.view().activities[0].match,undefined);
  await trainer.run();
  const match=trainer.view().activities[0].match;
  assert.equal(match.status,'review');
  assert.equal(calls,4);
  a.garmin=Object.fromEntries(Object.entries(a.garmin).reverse());
  await trainer.run();
  assert.equal(calls,4);
  if(choice!=='none')trainer.decide({id:a.id,at:match.at,choice});
  a.garmin.aerobic=4.2;
  const expected={confirm:'confirmed',reject:'rejected',none:undefined}[choice];
  assert.equal(trainer.view().activities[0].match?.status,expected);
  s.today='2027-01-21';
  assert.equal(trainer.view().activities[0].match?.status,expected);
 }
});

import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {summary} from '../lib/summary.mjs';

test('private morning UI shows measured work, matching evidence and no raw identifiers',async()=>{
 const a={...run,garmin:{...garmin,private:'forbidden',samples:{coverage:94,channels:['speed','power'],via:'Intervals.icu'},
  exercises:[{kind:'squat',sets:3,reps:24}]}};
 const b=summary({...state(a),program:[{phase:'Kova'}],services:{GARMIN_API_KEY:true},agent:{mode:2}});
 assert.doesNotMatch(JSON.stringify(b),/forbidden|Private place|g333/);
 assert.equal(b.recent[0].garmin.intervals.count,6);
 assert.equal(b.week.completed,0);
 const el={},element=id=>el[id]??={innerHTML:'',textContent:'',open:false};
 const ctx=vm.createContext({document:{getElementById:element,addEventListener(){},body:{classList:{add(){},remove(){}}}},
  location:{search:'?aamu=1'},setInterval(){},setTimeout(){},fetch:async()=>Response.json(b)});
 vm.runInContext(readFileSync(new URL('../public/app.js',import.meta.url),'utf8'),ctx);
 await new Promise(resolve=>setImmediate(resolve));
 const html=element('view').innerHTML;
 assert.match(html,/Garmin-havainnot/);
 assert.match(html,/6 lyhyttä työosuutta/);
 assert.match(html,/30 s · 126 m/);
 assert.match(html,/Kyykyt ja jalkaprässi/);
 assert.match(html,/Intervals.icu/);
 assert.doesNotMatch(html,/forbidden|Private place|g333/);
});
