import test from 'node:test';
import assert from 'node:assert/strict';
import {trainingEffects,effortProfile,effectSummary} from '../lib/effects.js';
import {weekData} from '../lib/training.js';
import {mergeGarmin} from '../lib/garmin.mjs';

const date='2026-03-02';
function state(activities){
 return {today:date,start:date,activities,checks:{},clubChoices:{},
  club:Array.from({length:5},()=>({rows:[]})),
  plans:[{id:'p',date,title:'PK2 120min',name:'PK2 120min'},{id:'s',date,title:'Lihaskuntotreeni',name:'Lihaskuntotreeni'}]};
}
function run(id,minutes,pkSeconds,effects){
 return {id,sport:'running',minutes,date,effects,garmin:{hrTime:{seconds:minutes*60,pkSeconds,limit:160}}};
}
test('confirmed purpose credits the target once, retaining the pulse distribution and raw time',()=>{
 const pk=run('a',35,1100,{purpose:'pk'});
 pk.garmin.hills={seconds:360,climbs:3,gain:60};
 pk.up=90;
 const zones={id:'b',sport:'running',date,minutes:40,zones:[1,6,30,3,0],effects:{purpose:'pk'}};
 const group={...run('c',60,900,{purpose:'mk',base:18,baseEstimated:1,reps:6,repMetres:800,
  coordination:1,jumps:1,warmup:8}),club:true};
 group.garmin.intervals={count:9,workSeconds:1500,medianSeconds:100};
 const core={...run('d',10,500,{purpose:'core',coreRounds:3}),sport:'strength_training'};
 const s=state([pk,zones,group,core]),before=structuredClone(s);
 const e=trainingEffects(s,date),m=k=>e.metrics.find(x=>x.key===k);
 assert.equal(m('base').value,93);
 assert.equal(m('base').percent,78);
 assert.equal(m('base').estimated,true);
 assert.deepEqual(m('base').actual.map(x=>x.hrBasis),['manual','manual','ownEstimate']);
 assert.equal(m('tempo').value,42);
 assert.equal(m('total').value,145);
 assert.equal(m('up').value,90);
 assert.equal(m('hill').value,0);
 assert.equal(effortProfile({...pk,effects:{purpose:'pk',hill:5}}).values.hill,5);
 assert.equal(m('strength').value,0);
 for(const k of ['coordination','jumps','core'])assert.equal(m(k).value,1);
 assert.equal(e.sessions[2].hard,true);
 assert.equal(e.sessions[2].phases.find(x=>x.key==='main').estimated,false);
 assert.match(e.sessions[2].phases.find(x=>x.key==='main').label,/6 × 800 m/);
 assert.match(e.sessions[3].phases.find(x=>x.key==='core').label,/3 kierrosta/);
 assert.equal(e.sessions[0].physiology.high,16.7);
 assert.equal(e.sessions[0].hard,true);
 assert.equal(e.sessions[0].values.tempo,0);
 assert.equal(e.sessions[1].physiology.basis,'zones');
 assert.deepEqual(effectSummary(e).physiology,{limit:160,recordings:4,sampled:3,seconds:6300,pkSeconds:2500});
 assert.equal(weekData(s,date).done,0);
 assert.deepEqual(s,before);
});
test('a later Garmin sync keeps purpose, clearing it restores the updated sample calculation',()=>{
 const original=run('a',30,1000,{purpose:'pk'}),fresh=run('a',30,1200);
 delete fresh.effects;
 const synced=mergeGarmin({a:original},{a:fresh}).all.a;
 assert.equal(effortProfile(synced).values.base,30);
 assert.equal(effortProfile(synced).physiology.low,20);
 assert.equal(effortProfile({...synced,effects:{}}).values.base,20);
});
test('missing pulse does not cancel a confirmed session or fabricate measured minutes',()=>{
 const s=state([{id:'x',date,minutes:50,sport:'walking',effects:{purpose:'pk'}}]);
 const e=trainingEffects(s,date),pk=e.metrics.find(m=>m.key==='base');
 assert.equal(pk.value,50);
 assert.equal(pk.estimated,false);
 assert.equal(pk.incomplete,false);
 assert.equal(e.physiology.sampled,0);
 assert.equal(e.sessions[0].physiology.low,null);
 assert.equal(e.sessions[0].values.speed,0);
});
