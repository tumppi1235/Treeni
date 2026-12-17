import {workoutEvidence} from './garmin-analysis.mjs';
import {trainingEffects,effectSummary} from './effects.js';
import {totals} from './comparison.mjs';
import {plus,diff,mondayOf,focusWeek,weekData,weekVolume,programTotals,matchedPlan,resting} from './training.js';

export function summary(s){
 const {today,start,program}=s;
 const syncFailed=!!s.syncError,savedSync=s.sync;
 const helsinki=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Helsinki'});
const from=mondayOf(today),week=weekData(s,from),goal=weekVolume(s,week);
const current=focusWeek(s,from,s.agent.mode),next=focusWeek(s,plus(from,7),s.agent.mode);
const until=plus(today,6);
const last=plus(today,-6);
const live=!!(s.sync||s.activities.length||Object.keys(s.checks).length||Object.keys(s.clubChoices).length);
const elapsed=current.plans.filter(p=>p.date<today&&!resting(p));
const link=t=>t?{date:t.p.date,plan:t.p.id,part:t.index,text:t.text}:null;
const effects=live?trainingEffects(s,from,s.agent.mode):null;
const phasesByActivity=new Map(week.actual.map((a,i)=>[a,effects?.sessions[i]?.phases]));
const brief={
 today,diaryAvailable:live,lastGarminSync:s.sync,latestSyncFailed:syncFailed&&!s.usingIntervals,lastRecorded:s.activities[0]?.date||null,
 garmin:{status:!s.services.GARMIN_API_KEY?'disabled':s.usingIntervals?'intervals':syncFailed?'failed':'saved',savedSync,newSinceSaved:null,
  error:s.syncError||null,transfer:s.garminTransfer||null,intervals:s.intervalsSync||null,intervalsError:s.intervalsError||null,
  hasIntervals:!!s.services.INTERVALS_API_KEY,morning:s.morning?.last||null,
  checkedToday:!!s.services.GARMIN_API_KEY&&!!s.sync&&helsinki.format(new Date(s.sync))===today&&!syncFailed},
 programStart:start,weekNumber:Math.floor(diff(today,start)/7)+1,weekPhase:program[Math.floor(diff(today,start)/7)]?.phase,
 effects:effects?effectSummary(effects):null,
 adjustments:effects?.recommendations.filter(r=>r.originalMinutes).flatMap(r=>{
  const ai=s.agent.advice?.days.find(x=>x.date===r.date);
  return ai?ai.delta?[ai]:[]:[r];
 })||[],
 week:{from,until:week.to,planned:week.planned.length,plannedMinutes:goal.minutes,partialDuration:!!goal.missing,
  plannedKm:goal.km===null?null:Math.round(goal.km*10)/10,estimatedKm:!!goal.estimated,plannedAscent:goal.up,
  completed:live?week.done:null,partsDone:live?week.doneParts:null,partsPlanned:week.totalParts,
  throughYesterday:{planned:elapsed.length,completed:live?elapsed.filter(p=>p.progress.done).length:null},
  recorded:live?totals(s.activities,from,today):null},
 simpanen:[...current.plans,...next.plans].filter(p=>p.date<=until).map(p=>({
  date:p.date,id:p.id,core:!!p.key,title:p.name,rest:resting(p),parts:p.progress.parts,checked:live?p.progress.checked:null})),
 sykeklubi:[...current.clubs,...next.clubs].filter(c=>c.date<=until).map(c=>({
  date:c.date,description:c.known?c.text:null,attendance:c.done?'tehty':c.skip||c.holiday?'väliin':c.chosen?'osallistun':'avoin',
  replacement:c.target?.text||null,chosenPart:link(c.target),suggestedPart:link(c.suggestion)})),
 recent:live?s.activities.filter(a=>a.date>=last).map(a=>({
  ...workoutEvidence(a),phases:phasesByActivity.get(a),date:a.date,sport:a.sport,minutes:a.minutes,km:a.km,up:a.up,via:a.via||null,hr:a.hr||null,rpe:a.rpe||null,quality:!!a.quality,
  club:!!(a.club||a.match?.clubDone),matched:matchedPlan(s,a)||null,needsReview:a.match?.status==='review'})):null,
 advice:s.agent.advice?.days.find(r=>r.date===today)||null,weekAdvice:s.agent.advice?.summary||null,
 program:live?programTotals(s):null,periods:live?s.comparison:null
};
return brief;
}
