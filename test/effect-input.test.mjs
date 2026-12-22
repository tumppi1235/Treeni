import test from 'node:test';
import assert from 'node:assert/strict';
import {validatedEffects} from '../lib/effect-input.mjs';
import {workoutEvidence} from '../lib/garmin-analysis.mjs';
import {diary} from '../lib/diary.mjs';

test('confirmed purpose and corrections survive validation without inferred data',()=>{
 const examples=[{}, {purpose:'pk'}, {purpose:'pk',base:60,tempo:0,speed:0},
  {purpose:'mixed',base:31.5,tempo:22,coordination:1,jumps:1},
  {purpose:'vk',reps:6,repMetres:800}, {purpose:'mk',reps:4,repMetres:1000,base:24,baseEstimated:1},
  {purpose:'core',coreRounds:2}, {purpose:'strength',core:1,coreRounds:3},
  {base:0,tempo:60,drillMinutes:7,warmup:10,core:0,hill:3.5,strength:0,jumps:1,coordination:1,speed:0}];
 for(const values of examples){
  const saved=validatedEffects(Object.freeze(values),60);
  assert.deepEqual(saved,values);
  assert.deepEqual(workoutEvidence({minutes:60,effects:saved}).manualEffects??{},values);
 }
});

test('reject malformed, conflicting or over-budget effect fields',()=>{
 for(const bad of [null,[],false,'hi',{purpose:'run'},{purpose:1},{purpose:['pk']},{unknown:0},
   {base:-1},{base:55,tempo:6},{hill:61},{warmup:30,drillMinutes:31},{tempo:Infinity},{speed:.5},{coordination:true},
   {purpose:'pk',base:59},{purpose:'pk',tempo:3},{purpose:'pk',speed:1},{purpose:'pk',reps:5,repMetres:500},
   {purpose:'core',core:0},{purpose:'core',base:5},{purpose:'core',strength:1},{purpose:'core',speed:1},
   {purpose:'strength',tempo:2},{purpose:'strength',strength:0},{purpose:'strength',reps:1,repMetres:400},
   {coreRounds:0},{coreRounds:1.5},{coreRounds:'2'},{coreRounds:101},{core:0,coreRounds:1},
   {reps:4},{repMetres:500},{reps:2.5,repMetres:1000},{reps:1001,repMetres:10},{reps:1,repMetres:0},
   {reps:1,repMetres:100001},{baseEstimated:1},{base:10,baseEstimated:0},{base:10,baseEstimated:true},
   {purpose:'pk',base:60,baseEstimated:1},JSON.parse('{"__proto__":1}')]){
  assert.throws(()=>validatedEffects(bad,60));
 }
});

test('imported free text and partial repetitions never enter the evidence payload',()=>{
 const effects={purpose:'private',coreRounds:'2',reps:4,repMetres:NaN,notes:'private',jumps:1,baseEstimated:1};
 assert.deepEqual(workoutEvidence({minutes:40,effects}),{manualEffects:{jumps:1}});
});

test('saving, rejecting and resetting purpose do not touch the recorded data',async()=>{
 const record={id:'g1',source:'Garmin',sport:'running',minutes:60,date:'2026-01-19',
  zones:[5,10,35,10,0],garmin:{hrTime:{seconds:3600,pkSeconds:3000,limit:160}}};
 const doc={records:{activities:{g1:structuredClone(record)}},program:[],club:[]};
 const apply=values=>diary(doc,{},()=>assert.fail('unexpected request')).apply('effects',{
  id:record.id,date:record.date,minutes:record.minutes,values});
 const confirmed={purpose:'mk',base:15,baseEstimated:1,reps:5,repMetres:800,coordination:1};
 await apply(confirmed);
 assert.deepEqual(doc.records.activities.g1,{...record,effects:confirmed});
 await assert.rejects(apply({purpose:'core',strength:1}));
 assert.deepEqual(doc.records.activities.g1,{...record,effects:confirmed});
 await apply({});
 assert.deepEqual(doc.records.activities.g1,record);
});

test('batch review can defer the immediate coach call while keeping automatic coaching enabled',async()=>{
 const item={id:'g2',source:'Garmin',sport:'running',minutes:37,date:'2026-03-02'};
 const records={activities:{g2:item},trainerSettings:{enabled:true,mode:2}};
 const doc={records,program:[],club:[]};
 let calls=0;
 const app=diary(doc,{OPENAI_API_KEY:'sk-test'},async()=>{calls++;throw Error('offline test')});
 await app.apply('effects',{id:item.id,date:item.date,minutes:item.minutes,values:{purpose:'pk'},deferCoach:true});
 await app.finish();
 assert.equal(calls,0);
 assert.deepEqual(doc.records.trainerSettings,{enabled:true,mode:2});
 assert.equal(doc.records.activities.g2.effects.purpose,'pk');
 assert.equal(doc.records.trainerFailure,undefined);
});
