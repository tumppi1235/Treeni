import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptiveDurations} from '../lib/adaptive.js';
import {trainingEffects} from '../lib/effects.js';
import {partSignature,weekData} from '../lib/training.js';

const mon='2026-12-14',thu='2026-12-17',sat='2026-12-19',sun='2026-12-20';
const plan=(id,date,name)=>({id,date,name,title:name});
function fixture(name='PK 180 min'){
 return {today:thu,start:mon,program:[{phase:'Kova'}],sync:'2026-12-16T22:15:00Z',
  club:Array.from({length:5},()=>({rows:[]})),clubChoices:{},checks:{},
  plans:[plan('past',mon,'PK1 60min'),plan('next',sat,name)],
  activities:[{id:'a',sport:'running',date:mon,minutes:30,zones:[8,22,0,0,0]}]};
}
const suggest=(s,recommendations=[])=>adaptiveDurations(s,weekData(s,mon),trainingEffects(s,mon).metrics,recommendations);

test('one PK change reflects only the elapsed gap and preserves the scheduled workout',()=>{
 const s=fixture();
 s.plans.push(plan('later',sun,'PK1 90min'));
 const before=structuredClone(s);
 const [r,...others]=suggest(s);
 assert.deepEqual([r.date,r.plan,r.title,r.originalMinutes,r.minutes,r.delta,others.length],[sat,'next','PK 207 min',180,207,27,0]);
 assert.match(r.reason,/30 min.*60 min/);
 assert.deepEqual(s,before);
 s.activities[0].minutes=60;
 s.activities[0].zones=[10,50,0,0,0];
 assert.deepEqual(suggest(s),[]);
});
test('respects elapsed minutes, available training time, duration range and absolute limit',()=>{
 const s=fixture('PK2 – 2h poluilla');
 assert.equal(suggest(s)[0].title,'PK2 138 min');
 s.activities[0].minutes=45;
 s.activities[0].zones=[15,30,0,0,0];
 assert.equal(suggest(s)[0].delta,15);
 s.activities[0].minutes=60;
 s.activities[0].zones=[15,30,15,0,0];
 assert.deepEqual(suggest(s),[]);
 assert.equal(suggest(fixture('PK1 90–95min'))[0].minutes,95);
 const large=fixture('Pitkis 4h poluilla PK1-sykkeillä');
 large.plans[0]=plan('past',mon,'PK1 120min');
 large.plans[1].key=true;
 assert.equal(suggest(large)[0].delta,30);
});
test('preserves kehonhuolto and applies only one change in the Simpanen week 2 pattern',()=>{
 const pair=fixture('PK1 90min + kehonhuolto');
 assert.equal(suggest(pair)[0].title,'PK1 103 min + kehonhuolto');
 const s=fixture();
 s.plans=[
  plan('s9','2026-12-15','PK1 45min + Lihaskuntotreeni 2 - 3 kiertoa'),
  plan('s10','2026-12-16','PK2 90min sisältäen 10 x 20sek kovaa sileällä, 60sek kävelypalautukset'),
  plan('s11',thu,'Lihaskuntotreeni 3 kiertoa'),
  plan('s12','2026-12-18','AV 15min + Mäkitreeni 70min VK1 + LV 15min'),
  plan('s13',sat,'PK1 90min + kehonhuolto'),
  {...plan('s14',sun,'Pitkis 4h poluilla'),key:true}
 ];
 s.activities=[{date:'2026-12-15',sport:'running',minutes:45,zones:[20,25,0,0,0]},
  {date:'2026-12-16',sport:'running',minutes:55,zones:[20,25,10,0,0]}];
 const changes=trainingEffects(s,mon).recommendations.filter(r=>r.originalMinutes);
 assert.deepEqual(changes.map(r=>[r.plan,r.originalMinutes,r.minutes]),[['s14',240,270]]);
 s.activities=[{date:mon,sport:'running',minutes:10,zones:[0,10,0,0,0]}];
 assert.deepEqual(suggest(s),[]);
});
test('skip absent, partial, stale or failed data including Intervals fallback',()=>{
 for(const changes of [{sync:null},{sync:'invalid'},{sync:'2026-12-16T21:59:59Z'},{syncError:'failed'},
  {activities:[]},{usingIntervals:true,intervalsSync:{at:thu,skipped:1}},{usingIntervals:true,intervalsSync:{at:thu},intervalsError:'failed'}]){
  assert.deepEqual(suggest({...fixture(),...changes}),[]);
 }
 const s=fixture();
 s.syncError='failed';
 s.usingIntervals=true;
 s.intervalsSync={at:thu,skipped:0};
 assert.equal(suggest(s)[0].minutes,207);
 s.activities[0].zones=[3,0,0,0,0];
 assert.deepEqual(suggest(s),[]);
 delete s.activities[0].zones;
 assert.deepEqual(suggest(s),[]);
 s.activities[0].effects={base:30};
 assert.equal(suggest(s)[0].minutes,207);
});
test('protect club choices, personal corrections, completed dates and priority recommendations',()=>{
 const s=fixture();
 assert.deepEqual(suggest(s,[{date:sat,title:'Lepo'}]),[]);
 for(const edit of [{skipped:true},{original:thu},{steps:'- PK 180m'},{title:'PK1 90min'},{sport:'Bike'}]){
  const edited=fixture();
  Object.assign(edited.plans[1],edit);
  assert.deepEqual(suggest(edited),[]);
 }
 s.plans[1].date=thu;
 s.clubChoices[thu]={status:'planned'};
 assert.deepEqual(suggest(s),[]);
 s.clubChoices={};
 s.checks.next={signature:partSignature(s.plans[1]),checked:[false]};
 assert.deepEqual(suggest(s),[]);
 s.checks={};
 s.activities.push({...s.activities[0],id:'b',date:thu,minutes:5,zones:[5,0,0,0,0]});
 assert.deepEqual(suggest(s),[]);
 const booked=fixture();
 booked.clubChoices[sun]={status:'planned',replacement:{id:'next',index:0,signature:partSignature(booked.plans[1])}};
 assert.deepEqual(suggest(booked),[]);
});
test('no extra duration on complex sessions, taper weeks or adjacent key days',()=>{
 for(const name of ['Pitkis 50km','PK2 90min sisältäen 10 x 20sek kovaa','PK1 60min + voima','Pitkis 4h kiihtyen','PK1 60min palauttavaa','PK2 60min mäessä']){
  assert.deepEqual(suggest(fixture(name)),[],name);
 }
 for(const phase of ['Kevyt','Kisaviikko','Kevennys'])assert.deepEqual(suggest({...fixture(),program:[{phase}]}),[]);
 for(const q of [plan('long',sun,'Pitkis 3h'),plan('quality',sun,'10 x 3min VK2'),plan('race','2026-12-28','160km polku-ultra')]){
  const s=fixture();
  s.plans.push(q);
  assert.deepEqual(suggest(s),[]);
 }
});
test('excess PK or recent hard load can shorten an easy run without cutting a protected long run',()=>{
 const s=fixture();
 s.activities[0].minutes=80;
 s.activities[0].zones=[20,60,0,0,0];
 assert.equal(suggest(s)[0].delta,-20);
 s.activities[0].date=thu;
 s.activities[0].minutes=30;
 s.activities[0].zones=[0,5,0,15,10];
 assert.equal(suggest(s)[0].delta,-18);
 s.plans[1]=plan('key',sat,'Pitkis 3h');
 assert.deepEqual(suggest(s),[]);
});
