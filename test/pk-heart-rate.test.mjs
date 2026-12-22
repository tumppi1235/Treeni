import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeStreams,cleanGarmin,mergeGarminAnalysis} from '../lib/garmin-analysis.mjs';
import {effortProfile,trainingEffects} from '../lib/effects.js';
import {weekData} from '../lib/training.js';

const date='2026-12-14';
function run(minutes,pulse){
 const time=Array.from({length:minutes*6+1},(_,i)=>10*i);
 const a={id:'run',sport:'running',date,minutes};
 return {...a,garmin:analyzeStreams({time,heartrate:time.map(pulse)},a)};
}
test('PK includes 159 bpm but excludes 160 regardless of the recorded zone totals',()=>{
 const low=run(30,()=>159),edge=run(30,()=>160);
 assert.equal(effortProfile({...low,zones:[0,0,0,30,0]}).values.base,30);
 assert.equal(effortProfile({...edge,zones:[0,30,0,0,0]}).values.base,0);
 const mixed={...run(30,t=>t<=1200?155:165),hr:158,zones:[0,0,30,0,0]};
 const {base,tempo}=effortProfile(mixed).values;
 assert.equal(base,20);
 assert.ok(base+tempo<=30);
 for(const override of [0,7])assert.equal(effortProfile({...mixed,effects:{base:override}}).values.base,override);
});

test('PK is time-weighted and excludes gaps, pauses and absent or invalid samples',()=>{
 const time=[0],heartrate=[170],moving=[true];
 function add(dt,hr,active=true){
  time.push(time.at(-1)+dt);heartrate.push(hr);moving.push(active);
 }
 for(let i=0;i<6;i++){add(10,159);add(5,160);add(2,120);add(3,170)}
 add(20,140);add(5,120,false);add(5,null);add(5,0);add(5,999);
 add(10,160);add(10,175);
 const a={sport:'cycling',minutes:3};
 const garmin=analyzeStreams({time,heartrate,moving},a);
 assert.equal(effortProfile({...a,garmin}).values.base,1.2); // 6 × (10 + 2) s
});

test('warmup and drill estimates neither add nor erase measured PK or confirm a workout',()=>{
 for(const expected of [0,20,60]){
  const a=run(60,t=>t<=expected*60?155:165);
  a.garmin.phases={source:'stream',warmupSeconds:600,drillSeconds:300,drillBursts:4,
   workSeconds:2700,workLowSeconds:0,workHighSeconds:2700};
  const s={today:date,start:date,activities:[a],club:Array.from({length:5},()=>({rows:[]})),
   clubChoices:{},checks:{},plans:[{id:'p',date,name:'PK1 60min',title:'PK1 60min'}]};
  const e=trainingEffects(s,date),metric=key=>e.metrics.find(m=>m.key===key);
  assert.equal(e.sessions[0].values.base,expected);
  assert.equal(metric('base').value,expected);
  assert.equal(metric('total').value,60);
  assert.equal(weekData(s,date).done,0);
 }
});

test('HR aggregates survive list sync, omit raw data and distinguish estimates from missing readings',()=>{
 const a=run(30,()=>159);
 const hrTime={seconds:1800,pkSeconds:1800,limit:160};
 assert.deepEqual(mergeGarminAnalysis(a.garmin,{avgHR:159}).hrTime,hrTime);
 assert.deepEqual(cleanGarmin({hrTime:{...hrTime,raw:[159]}}),{hrTime});
 for(const pkSeconds of [-1,1801,null])assert.equal(cleanGarmin({hrTime:{...hrTime,pkSeconds}}),null);
 const old={...a,hr:155,garmin:{maxHR:159},zones:[0,0,30,0,0]};
 assert.equal(effortProfile(old).values.base,30);
 assert.equal(effortProfile({...old,garmin:{maxHR:160}}).basis,'zones');
 assert.equal(effortProfile({...old,garmin:null,zones:null}).uncertain,true);
 const partial=run(30,t=>t<=300?159:null);
 assert.equal(effortProfile(partial).values.base,5);
 assert.equal(effortProfile(partial).uncertain,true);
});
