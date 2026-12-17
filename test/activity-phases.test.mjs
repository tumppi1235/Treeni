import test from 'node:test';
import assert from 'node:assert/strict';
import {trainingEffects,effectSummary} from '../lib/effects.js';
import {createTrainer} from '../lib/trainer.mjs';
import {summary} from '../lib/summary.mjs';
import {clubPosition,weekData} from '../lib/training.js';

const mon='2026-12-14',thu='2026-12-17',sat='2026-12-19';
const plan=(id,date,name)=>({id,date,name,title:name});
function session(){
 const club=Array.from({length:5},()=>({rows:[]}));
 const {period,index,day}=clubPosition(mon);
 club[period].rows[index*4+2]=[];
 club[period].rows[index*4+2][day+1]='VK + keskivartalo';
 return {today:thu,start:mon,program:[{phase:'Kova'}],sync:'2026-12-17T06:00:00Z',club,
  clubChoices:{[mon]:{status:'planned'}},checks:{},agent:{mode:2},services:{GARMIN_API_KEY:true},
  plans:[plan('t1',thu,'Koordinaatiot ja loikat')],
  activities:[{id:'one',sport:'running',date:mon,minutes:60,zones:[8,14,9,24,5],
   garmin:{benefit:'TEMPO',phases:{source:'stream',warmupSeconds:600,drillSeconds:300,workSeconds:2400,
    workHR:172,workCadence:169,workPower:310,workLowSeconds:240,workHighSeconds:1620,tailSeconds:300}}}]};
}
test('one continuous club run can train several goals, without checking off the plan',()=>{
 const s=session(),before=structuredClone(s);
 const e=trainingEffects(s,mon),r=e.sessions[0],m=key=>e.metrics.find(t=>t.key===key);
 assert.deepEqual(r.phases.map(p=>[p.key,p.minutes]),[['warmup',10],['drillMinutes',5],['coordination',null],['jumps',null],['main',40],['core',5]]);
 assert.match(r.phases[4].label,/tehokestävyys/);
 assert.equal(m('total').value,60);
 assert.equal(m('base').value,14);
 assert.equal(m('tempo').value,27);
 for(const key of ['coordination','jumps','core']){
  assert.equal(m(key).value,1);
  assert.equal(m(key).estimated,true);
  assert.equal(m(key).checked,0);
 }
 assert.equal(m('coordination').target,1);
 assert.equal(m('strength').value,0);
 assert.equal(m('speed').value,0);
 assert.equal(weekData(s,mon).done,0);
 assert.equal(summary(s).recent[0].phases[1].minutes,5);
 assert.equal(effectSummary(e).sessions[0].values.base,14);
 assert.deepEqual(s,before);
});
test('booking or template is not proof of attendance, minutes or core',()=>{
 const s=session(),a=s.activities[0];
 delete a.garmin;
 let r=trainingEffects(s,mon).sessions[0];
 assert.equal(r.values.base,22);
 assert.equal(r.values.core,0);
 assert.equal(r.values.coordination,1);
 assert.equal(r.values.jumps,1);
 assert.ok(r.phases.every(p=>p.estimated&&p.minutes==null));
 assert.ok(r.phases.some(p=>p.key==='possibleCore'));
 s.activities.push({...a,id:'two'});
 assert.ok(trainingEffects(s,mon).sessions.every(x=>!x.values.coordination));
 s.clubChoices[mon].activityId='two';
 assert.deepEqual(trainingEffects(s,mon).sessions.map(x=>x.values.jumps),[0,1]);
 s.clubChoices[mon].status='skip';
 assert.ok(trainingEffects(s,mon).sessions.every(x=>!x.values.jumps));
 s.activities=[];
 assert.equal(trainingEffects(s,mon).metrics.find(m=>m.key==='coordination').value,0);
});
test('manual durations and zeros win, no overlap even when zone totals already cover the session',()=>{
 const s=session(),a=s.activities[0];
 a.effects={jumps:0,core:0,coordination:0,warmup:12,drillMinutes:7};
 a.zones=[45,5,0,10,0];
 let r=trainingEffects(s,mon).sessions[0];
 assert.equal(r.values.base,43);
 assert.equal(r.values.tempo,10);
 assert.equal(r.values.jumps+r.values.coordination+r.values.core,0);
 assert.ok(!r.phases.some(p=>p.key==='possibleCore'));
 a.effects={...a.effects,base:13,tempo:5};
 r=trainingEffects(s,mon).sessions[0];
 assert.equal(r.values.base,13);
 assert.equal(r.values.tempo,5);
 a.effects={warmup:0,drillMinutes:0,core:0};
 assert.equal(trainingEffects(s,mon).sessions[0].values.coordination,0);
});
test('Sunday strength and generic runs have no club prior, explicit exercises survive',()=>{
 const s=session(),a=s.activities[0];
 delete s.clubChoices[mon];
 a.garmin={warmupSeconds:600};
 let r=trainingEffects(s,mon).sessions[0];
 assert.equal(r.values.base,22);
 assert.equal(r.values.jumps,0);
 a.date=s.today='2026-12-20';a.club=true;
 assert.equal(trainingEffects(s,mon).sessions[0].values.coordination,0);
 a.sport='strength';a.garmin={exercises:['jump','core','coordination'].map(kind=>({kind,sets:2}))};
 r=trainingEffects(s,mon).sessions[0];
 assert.deepEqual([r.values.jumps,r.values.core,r.values.coordination],[1,1,1]);
});
test('coach can pick only a bounded time and an out-of-date sync cancels the proposed increase',async()=>{
 const s=session();
 s.clubChoices={};s.plans=[plan('past',mon,'PK1 60min'),plan('next',sat,'PK 180 min')];
 s.activities=[{id:'a',sport:'running',date:mon,minutes:30,zones:[8,22,0,0,0]}];
 const data=new Map([['trainerSettings',{enabled:true,mode:2}]]);
 let chosen=207;
 const trainer=createTrainer({read:()=>structuredClone(s),hasKey:()=>true,
  get:(k,d)=>data.get(k)??d,put:(k,v)=>data.set(k,v),
  request:async payload=>{
   const body=JSON.parse(payload.input);
   const answer=x=>({output:[{content:[{type:'output_text',text:JSON.stringify(x)}]}]});
   if(body.candidates)return answer({matches:body.candidates.map(c=>({activity:c.ref,confidence:'ei_osumaa',reason:'Ei osumaa.'}))});
   const options=payload.text.format.schema.properties.days.properties[sat].properties.recommendedMinutes;
   assert.deepEqual(options.enum,[180,194,207]);
   assert.equal(body.effects.recommendations.find(r=>r.date===sat).minutes,207);
   const rest={title:'Lepää',reason:'Palautuminen',change:'Pidä lepopäivä',plan:'',part:-1,action:'lepo',source:'Palautuminen'};
   return answer({summary:'Huomioi PK.',days:{[thu]:rest,[sat]:{...rest,source:'Simpanen',title:'PK 999 min',plan:'next',action:'säilytä',reason:'Viikkoon mahtuu lisää kevyttä.',recommendedMinutes:chosen}}});
  }});
 for(const value of [207,194,999]){
  chosen=value;
  await trainer.run(true);
  const state=trainer.view(),r=state.agent.advice.days.find(x=>x.date===sat);
  assert.equal(r.minutes,value===999?180:value);
  assert.equal(r.originalMinutes,180);
  assert.equal(r.title,'PK '+r.minutes+' min');
  assert.equal(summary(state).adjustments.length,Number(value!==999));
  assert.equal(state.plans[1].name,'PK 180 min');
 }
 s.syncError='Haku keskeytyi';
 assert.equal(trainer.view().agent.advice,null);
 assert.equal(summary(trainer.view()).adjustments.length,0);
});

test('a checked strength OR drills alternative does not award both',()=>{
 const s=session();
 s.plans[0].name='Lihaskuntotreeni tai Koordinaatiot ja loikat';
 s.activities=[{date:thu,id:'a',sport:'running',minutes:30,plan:'t1',effects:{coordination:1,jumps:1}}];
 const e=trainingEffects(s,mon);
 for(const key of ['strength','jumps','coordination']){
  const m=e.metrics.find(m=>m.key===key);
  assert.equal(m.target,null);
  assert.equal(m.checked,0);
  assert.equal(m.value,key==='strength'?0:1);
 }
});
