import test from 'node:test';
import assert from 'node:assert/strict';
import {clubPosition,partSignature,weekData} from '../lib/training.js';
import {trainingEffects,effectSummary} from '../lib/effects.js';
import {respectWeeklyChoices} from '../lib/trainer.mjs';

const mon='2026-12-14',thu='2026-12-17',sun='2026-12-20';
const plan=(id,date,name)=>({id,date,name,title:name});
const replacement=p=>({id:p.id,index:0,signature:partSignature(p)});
function fixture(){
 const club=Array.from({length:5},()=>({rows:[]}));
 const {period,index,day}=clubPosition(thu);
 club[period].rows[index*4+2]={[day+1]:'Intervallit 6 x 3 min VK'};
 return {today:thu,club,clubChoices:{},checks:{},
  plans:[plan('s11',thu,'Lihaskunto 30min'),plan('s13','2026-12-19','Pitkis 3h')],
  activities:[{id:'run',date:'2026-12-15',sport:'running',minutes:50,quality:true}]};
}
function result(s){
 const effects=effectSummary(trainingEffects(s,mon));
 return {strength:effects.metrics.find(m=>m.key==='strength'),today:effects.recommendations.find(r=>r.date===thu)};
}

test('Sunday strength booking steers Thursday advice without counting as training',()=>{
 for(const linked of [true,false]){
  const s=fixture();
  s.clubChoices[sun]={status:'planned',...(linked?{replacement:replacement(s.plans[0])}:{})};
  const {strength,today}=result(s);
  assert.equal(strength.bookedDate,sun);
  assert.deepEqual([strength.value,strength.checked,strength.percent],[0,0,0]);
  assert.equal(weekData(s,mon).doneParts,0);
  assert.match(today.title,/lepo|kevy|palaudu/i);
  assert.match(today.reason,/sunnuntai/i);
 }
});

test('open, skipped or next-week Sunday leaves this week’s strength slot available',()=>{
 for(const choices of [{},{[sun]:{status:'skip'}},{'2026-12-27':{status:'planned'}}]){
  const s=fixture();
  s.clubChoices=choices;
  const {strength,today}=result(s);
  assert.equal(strength.bookedDate,null);
  assert.equal(today.title,'Painota voimaa');
 }
});

test('one booking covers one strength session and respects the selected replacement',()=>{
 const s=fixture();
 s.plans.push(plan('s12','2026-12-18','Kuntopiiri 30min'));
 s.clubChoices[sun]={status:'planned'};
 assert.equal(result(s).today.title,'Painota voimaa');
 s.clubChoices[sun].replacement=replacement(s.plans[0]);
 const {strength,today}=result(s);
 assert.notEqual(today.title,'Painota voimaa');
 assert.deepEqual([strength.target,strength.value],[2,0]);
});

test('after a hard Wednesday, protect the Sunday long run and avoid catching up on Tuesday strength',()=>{
 for(const completed of [false,true]){
  const s=fixture(),tue=plan('s9','2026-12-15','Voima 30min');
  s.plans=[tue,s.plans[0],plan('s14',sun,'Pitkis 4h')];
  s.clubChoices[sun]={status:'planned'};
  s.activities[0].date='2026-12-16';
  if(completed)s.checks[tue.id]={signature:partSignature(tue),checked:[true]};
  const {strength,today}=result(s),w=weekData(s,mon);
  assert.match(today.title,/lepo|kevy|palaudu/i);
  assert.match(today.reason,/sunnuntai/i);
  assert.match(today.reason,/pitki|pitk[äa]/i);
  assert.deepEqual([strength.target,strength.value],[2,Number(completed)]);
  assert.equal(w.done,Number(completed));
  assert.equal(w.progress[2].replacements.length,0);
  assert.equal(w.progress[2].done,false);
 }
});

test('completed strength avoids another recommendation and counts once with a linked Sunday workout',()=>{
 const s=fixture();
 s.activities.push({id:'gym',date:mon,sport:'strength_training',minutes:30});
 assert.notEqual(result(s).today?.title,'Painota voimaa');
 s.today=sun;
 s.activities[1]={...s.activities[1],date:sun,club:true};
 s.clubChoices[sun]={status:'done',activityId:'gym',replacement:replacement(s.plans[0])};
 const {strength}=result(s);
 assert.equal(strength.bookedDate,null);
 assert.deepEqual([strength.checked,strength.value,strength.percent],[1,1,100]);
 assert.equal(weekData(s,mon).done,1);
});

test('cached coaching respects the booked session, repeated hills and the key long run without checking off parts',()=>{
 const s=fixture(),fri='2026-12-18';
 s.agent={mode:2,enabled:true};
 s.plans=[plan('s9','2026-12-15','PK1 45min + Lihaskuntotreeni 2 kierrosta'),s.plans[0],
  plan('s12',fri,'AV 15min + Mäkitreeni 70min VK1 + LV 15min'),plan('s14',sun,'Pitkis 4h poluilla')];
 s.clubChoices={[sun]:{status:'planned'},[thu]:{status:'planned'}};
 s.activities=[{id:'sample',date:'2026-12-16',sport:'running',minutes:100,km:10,up:300,
  zones:[10,23,48,18,1],hillProfile:{seconds:1800,gain:206,climbs:4}}];
 const advice={summary:'Painota voimaa',days:[{date:thu,title:'Tee voimatreeni',comparison:{covers:[{plan:'s11',part:0}]}},
  {date:fri,title:'Toista mäkivedot'},{date:'2026-12-19',title:'Kevyt päivä'},{date:sun,title:'Tee vain voima'}]};
 const before=structuredClone(s);
 const out=respectWeeklyChoices(s,advice);
 assert.deepEqual(out.days.map(d=>d.priority),['strength','hill',undefined,'long']);
 assert.match(out.days[0].reason,/sunnuntai/i);
 assert.match(out.days[0].alternative,/kevy/i);
 assert.equal(out.days[0].comparison,null);
 assert.equal(out.days[2].title,'Kevyt päivä');
 assert.match(out.days[3].title,/pitkis/i);
 assert.deepEqual(s,before);
 assert.equal(advice.days[0].title,'Tee voimatreeni');
 const effects=effectSummary(trainingEffects(s,mon)),hill=effects.metrics.find(m=>m.key==='hill');
 assert.deepEqual([hill.value,hill.percent,hill.estimated,hill.checked],[30,43,true,0]);
 assert.equal(effects.metrics.find(m=>m.key==='total').value,100);
 assert.equal(effects.sessions[0].climbs,4);
 assert.equal(weekData(s,mon).doneParts,0);
 s.activities[0].effects={hill:0};
 assert.equal(trainingEffects(s,mon).metrics.find(m=>m.key==='hill').percent,0);
 delete s.activities[0].hillProfile;
 delete s.activities[0].effects;
 assert.equal(trainingEffects(s,mon).metrics.find(m=>m.key==='hill').percent,null);
});
