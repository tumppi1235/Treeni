import {detectHills} from './hills.mjs';

// Only aggregates leave this module. All durations in seconds, speed in m/s,
// distances in metres. An observed pattern is never a programme completion.
const valid=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
const positive=(v,max=604800)=>valid(v,.001,max);
const rounded=(v,scale=1)=>Math.round(v*scale)/scale;
const total=(rows,key)=>rows.reduce((n,r)=>n+(r[key]||0),0);
const sorted=values=>values.filter(Number.isFinite).sort((a,b)=>a-b);
const percentile=(v,p)=>v[Math.floor((v.length-1)*p)];
const median=values=>{
 const v=sorted(values);
 return v.length?(v[Math.floor((v.length-1)/2)]+v[Math.floor(v.length/2)])/2:null;
};
const runner=s=>/running|juoks|^run$/i.test(s);
const endurance=s=>runner(s)||/cycl|bik|pyör|ski|hiiht|row|soutu/i.test(s);
const types=['RECOVERY','BASE','TEMPO','THRESHOLD','VO2MAX','ANAEROBIC','SPRINT','AEROBIC','SPEED'];
// Map Garmin's exercise enums to a small vocabulary. No custom exercise
// titles, arbitrary categories or notes cross the boundary.
const exerciseTypes={
 coordination:/HIGH_KNEES|BUTT_KICKS?|CARIOCA|(?:^|[ _])[AB]_SKIPS?\b|(?:AGILITY|RUNNING|LADDER)_DRILLS?/,
 jump:/JUMP(?!_ROPE|ING_JACK)|PLYOMETRIC|BOUND/,
 squat:/SQUAT|LEG_PRESS/,lunge:/LUNGE|STEP_UP/,hinge:/DEADLIFT|HIP_THRUST|HIP_RAISE|HIP_SWING/,
 calf:/CALF_RAISE/,core:/PLANK|CRUNCH|SIT_UP|CORE|TRUNK|LEG_RAISE|RUSSIAN_TWIST/,
 push:/PUSH_UP|PUSHUP|BENCH_PRESS|SHOULDER_PRESS|CHEST_PRESS|TRICEPS/,
 pull:/PULL_UP|PULLUP|ROW|LAT_PULL|CURL/
};
const signalKeys=['speed','power','cadence','hr'];
const secondsMax=7*86400;
const limits={aerobic:5,anaerobic:5,load:10000,avgSpeed:100,maxSpeed:100,avgPower:5000,maxPower:5000,
 normPower:5000,avgCadence:300,maxCadence:300,maxHR:250,down:100000,laps:5000,steps:1000000,
 movingSeconds:secondsMax,elapsedSeconds:secondsMax,runSeconds:secondsMax,walkSeconds:secondsMax,
 warmupSeconds:secondsMax,cooldownSeconds:secondsMax,sets:10000,reps:100000,activeSeconds:secondsMax,
 maxWeightKg:2000,avgStrideCm:400,avgGroundMs:1500,avgVerticalCm:50,gradeAdjustedSpeed:30,
 thresholdHR:240,thresholdSeconds:secondsMax,avgRespiration:150,avgTemp:80,maxTemp:80,avgHR:250};
function numbers(source,fields){
 const out={};
 for(const [key,max] of Object.entries(fields)){
  const v=source[key];
  if(valid(v,key.endsWith('Temp')?-80:0,max))out[key]=v;
 }
 return out;
}
// Reuse the same allowlist at the transfer and model boundaries, including
// for previously imported diaries. Never forward a provider object verbatim.
export function cleanGarmin(g){
 if(!g||typeof g!=='object')return null;
 const out=numbers(g,limits);
 if(Array.isArray(g.exercises)){
  const exercises=g.exercises.slice(0,12).filter(r=>r&&typeof r.kind==='string'&&Object.hasOwn(exerciseTypes,r.kind)&&
   Number.isSafeInteger(r.sets)&&positive(r.sets,10000)).map(r=>({kind:r.kind,...numbers(r,{sets:10000,reps:100000})}));
  if(exercises.length)out.exercises=exercises;
 }
 if(types.includes(g.benefit))out.benefit=g.benefit;
 if(Array.isArray(g.powerZones)&&g.powerZones.length===7&&g.powerZones.every(n=>valid(n,0,secondsMax)))out.powerZones=g.powerZones;
 if(g.hills){
  const h=numbers(g.hills,{climbs:10000,gain:100000,seconds:secondsMax});
  if(Object.keys(h).length===3)out.hills=h;
 }
 if(Array.isArray(g.samples?.channels)&&valid(g.samples.coverage,0,100)){
  out.samples={coverage:g.samples.coverage,channels:[...signalKeys,'altitude','distance','verticalCm','groundMs'].filter(k=>g.samples.channels.includes(k))};
  if(g.samples.via==='Intervals.icu')out.samples.via='Intervals.icu';
  if(g.samples.version===2)out.samples.version=2;
 }
 const p=g.phases;
 if(p&&['laps','stream'].includes(p.source)){
  const props=numbers(p,{warmupSeconds:secondsMax,drillSeconds:secondsMax,workSeconds:secondsMax,tailSeconds:secondsMax,
   workHR:250,workSpeed:13,workPower:4000,workCadence:285,warmupHR:250,workLowSeconds:secondsMax,workHighSeconds:secondsMax,
   drillBursts:100,verticalBursts:100});
  const seconds=['warmupSeconds','drillSeconds','workSeconds','tailSeconds'].reduce((t,k)=>t+(props[k]||0),0);
  if(props.warmupSeconds&&props.workSeconds&&seconds<=secondsMax&&
     (props.workLowSeconds||0)+(props.workHighSeconds||0)<=props.workSeconds&&
     (!props.verticalBursts||Number.isInteger(props.verticalBursts)&&props.verticalBursts<=props.drillBursts)&&
     (!props.drillSeconds||Number.isInteger(props.drillBursts)&&props.drillBursts>=3))
   out.phases={source:p.source,...props};
 }
 const i=g.intervals;
 if(i&&['laps','stream'].includes(i.source)&&Array.isArray(i.signals)&&i.count>=2){
  const props=numbers(i,{count:1000,workSeconds:secondsMax,medianSeconds:3600,medianMetres:50000,
   recoverySeconds:3600,workHR:250,workPower:5000,workCadence:300,workSpeed:100,recoveryHR:250});
  if(props.count&&props.workSeconds&&props.medianSeconds){
   out.intervals={source:i.source,...props,speed:i.speed===true,signals:[...signalKeys,'laps'].filter(k=>i.signals.includes(k))};
  }
 }
 return Object.keys(out).length?out:null;
}
export function mergeGarminAnalysis(old,fresh){
 // A list-only update does not invalidate a previously analysed recording.
 const merged={...old,...fresh};
 if(fresh?.thresholdHR!=null&&fresh.thresholdHR!==old?.thresholdHR&&fresh.thresholdSeconds==null)delete merged.thresholdSeconds;
 if(fresh?.samples?.coverage>=85&&fresh.samples.channels?.includes('speed')&&!fresh.intervals&&
   old?.intervals?.source==='stream')delete merged.intervals;
 if(old?.intervals?.source==='laps'&&fresh?.intervals?.source==='stream')merged.intervals=old.intervals;
 if(fresh?.samples?.version===2&&!fresh.phases&&old?.phases?.source==='stream')delete merged.phases;
 if(old?.phases?.source==='stream'&&fresh?.phases?.source==='laps'&&!fresh?.samples)merged.phases=old.phases;
 return cleanGarmin(merged);
}

function listSummary(row,summary){
 const dto=summary?.summaryDTO;
 const data={...dto,...row};
 const out={};
 function field(key,...fields){
  const min=key.endsWith('Temp')?-80:['aerobic','anaerobic','load','down'].includes(key)?0:.001;
  const n=fields.flatMap(k=>[row[k],dto?.[k]]).find(v=>valid(v,min,limits[key]));
  if(n!=null)out[key]=rounded(n,/Speed|aerobic|Vertical|Temp|Respiration/i.test(key)?100:1);
 }
 field('aerobic','aerobicTrainingEffect','trainingEffect');
 field('anaerobic','anaerobicTrainingEffect');
 field('load','activityTrainingLoad','trainingLoad');
 field('avgHR','averageHR');field('maxHR','maxHR');
 field('avgSpeed','averageSpeed');field('maxSpeed','maxSpeed');
 field('avgPower','avgPower','averagePower');field('maxPower','maxPower');field('normPower','normPower','normalizedPower');
 field('avgCadence','averageRunningCadenceInStepsPerMinute','averageRunCadence','averageBikingCadenceInRevPerMinute','averageBikeCadence');
 field('maxCadence','maxRunningCadenceInStepsPerMinute','maxRunCadence','maxBikingCadenceInRevPerMinute','maxBikeCadence');
 field('movingSeconds','movingDuration');field('elapsedSeconds','elapsedDuration');
 field('down','elevationLoss');field('steps','steps');field('laps','lapCount');
 field('sets','activeSets');field('reps','totalReps','totalExerciseReps');
 field('avgStrideCm','avgStrideLength','strideLength');
 field('avgGroundMs','avgGroundContactTime','groundContactTime');
 field('avgVerticalCm','avgVerticalOscillation','verticalOscillation');
 field('gradeAdjustedSpeed','avgGradeAdjustedSpeed','averageGradeAdjustedSpeed');
 field('thresholdHR','lactateThresholdBpm');
 field('avgRespiration','avgRespirationRate','averageRespirationRate');
 field('avgTemp','averageTemperature','avgTemperature');
 field('maxTemp','maxTemperature');
 const label=String(data.trainingEffectLabel??dto?.trainingEffectLabel??'').toUpperCase().replace(/^TE_LABEL_/,'').replace(/_BENEFIT$/,'').replace('VO2_MAX','VO2MAX').replace('LACTATE_THRESHOLD','THRESHOLD').replace('ANAEROBIC_CAPACITY','ANAEROBIC').replace(/^AEROBIC_(BASE|TEMPO|THRESHOLD)$/,'$1');
 if(types.includes(label))out.benefit=label;
 const powerZones=Array.from({length:7},(_,i)=>data['powerTimeInZone_'+(i+1)]??0);
 if(powerZones.every(t=>valid(t,0,secondsMax))&&powerZones.some(Boolean)&&powerZones.reduce((a,b)=>a+b,0)<=data.duration+60)
  out.powerZones=powerZones.map(t=>rounded(t));
 // Aggregate splits can overlap, e.g. interval and run summaries. Do not
 // add them to lap measurements or mistake their counts for repetitions.
 const splits=summary?.splitSummaries??row.splitSummaries;
 if(Array.isArray(splits)){
  for(const [key,type] of [['runSeconds','RUN'],['walkSeconds','WALK'],['warmupSeconds','WARMUP'],['cooldownSeconds','COOLDOWN']]){
   const t=splits.find(s=>s?.splitType===type||s?.splitType==='RWD_'+type||s?.splitType==='INTERVAL_'+type)?.duration;
   if(positive(t,data.duration+1))out[key]=rounded(t);
  }
  if((out.runSeconds||0)+(out.walkSeconds||0)>data.duration+2){delete out.runSeconds;delete out.walkSeconds}
 }
 return out;
}

function strengthSummary(sets,summary,row){
 const out={};
 const active=Array.isArray(sets)?sets.filter(s=>s?.setType==='ACTIVE'&&
  (positive(s.repetitionCount,10000)||positive(s.duration))):[];
 if(active.length){
  out.sets=active.length;
  const reps=total(active,'repetitionCount');
  if(positive(reps,100000))out.reps=reps;
  const seconds=total(active,'duration');
  if(positive(seconds,row.duration+1))out.activeSeconds=rounded(seconds);
  const kg=active.reduce((max,s)=>positive(s.weight,2000)?Math.max(max,s.weight):max,0);
  if(kg)out.maxWeightKg=rounded(kg,10);
 }
 // Connect corrections are more recent than the original watch file.
 const groups=summary?.summarizedExerciseSets??summary?.metadataDTO?.summarizedExerciseSets??row.summarizedExerciseSets;
 if(Array.isArray(groups)){
  const completed=groups.filter(s=>s&&positive(s.sets,10000));
  const exercises=new Map();
  for(const g of completed){
   const label=[g.category,g.subCategory].filter(t=>typeof t==='string'&&/^[A-Z_0-9]{2,100}$/.test(t)).join(' ');
   const kind=Object.keys(exerciseTypes).find(k=>exerciseTypes[k].test(label));
   if(!kind)continue;
   const ex=exercises.get(kind)??{kind,sets:0};
   ex.sets+=g.sets;
   if(positive(g.reps,100000))ex.reps=(ex.reps||0)+g.reps;
   exercises.set(kind,ex);
  }
  if(exercises.size)out.exercises=[...exercises.values()];
  if(completed.length){
   out.sets=total(completed,'sets');
   if(completed.every(g=>valid(g.reps,0,100000)))out.reps=total(completed,'reps');
   const max=completed.reduce((m,g)=>positive(g.maxWeight,2000000)?Math.max(m,g.maxWeight):m,0);
   if(max)out.maxWeightKg=rounded(max/1000,10);
   const duration=total(completed,'duration')/1000;
   if(completed.every(g=>positive(g.duration,secondsMax*1000))&&positive(duration,row.duration+1))out.activeSeconds=rounded(duration);
  }
 }
 return out;
}

// Compare work to its own recoveries, never to an assumed personal pace or HR.
// Use one contiguous, repeated group. Reject isolated spikes, uneven surges,
// slow walk/run alternation and simple kilometre auto-laps.
function pattern(pairs,source,sport){
 if(pairs.length<2)return null;
 const work=pairs.map(p=>p.work),rest=pairs.map(p=>p.rest).filter(r=>r.seconds>0);
 const labelled=source==='laps'&&pairs.every(p=>p.labelled);
 if(!labelled&&work.length<3)return null;
 const typical=median(work.map(w=>w.seconds)),recover=median(rest.map(r=>r.seconds));
 const similar=(v,m)=>Math.abs(v-m)<=Math.max(4,m*.35);
 if(!labelled&&(work.filter(w=>similar(w.seconds,typical)).length<.75*work.length||
    rest.filter(r=>similar(r.seconds,recover)).length<.65*rest.length))return null;
 const value=(rows,key)=>{
  const present=rows.map(w=>w[key]).filter(Number.isFinite);
  return present.length>=rows.length*.7?median(present):null;
 };
 const signals=labelled?['laps']:[];
 const leg=value(work,'speed'),jog=value(rest,'speed'),power=value(work,'power'),easy=value(rest,'power');
 const cad=value(work,'cadence'),restCad=value(rest,'cadence'),hr=value(work,'hr'),restHR=value(rest,'hr');
 const faster=leg>0&&jog!=null&&leg>=jog*1.17&&leg-jog>=.55;
 const stronger=power>0&&easy!=null&&power>=easy*1.22&&power-easy>=35;
 if(faster)signals.push('speed');
 if(stronger)signals.push('power');
 if(cad>0&&restCad>0&&cad>=restCad*1.06&&cad-restCad>=8)signals.push('cadence');
 if(hr>0&&restHR>0&&hr-restHR>=7)signals.push('hr');
 if(!labelled){
  if(!faster&&!stronger)return null;
  if(runner(sport)&&leg!=null&&leg<2.8&&(!stronger||cad<165))return null;
  // A downhill acceleration without evidence of effort is not a speed rep.
  if((value(work,'grade')??0)<-.025&&!stronger)return null;
  if(signals.length<2&&(!faster||leg<jog*1.35||work.length<4||leg<3.5))return null;
 }
 const short=runner(sport)&&typical<=60&&work.length>=3&&
  (labelled||leg>=3.3||stronger&&cad>=170)&&
  (faster&&leg>=3&&(!power||!easy||power>easy*1.1)||stronger&&(!leg||leg>=3||cad>=165));
 const out={source,count:work.length,workSeconds:rounded(total(work,'seconds')),medianSeconds:rounded(typical),
  recoverySeconds:rounded(recover),speed:!!short,signals};
 const metres=value(work,'metres');
 if(metres>0)out.medianMetres=rounded(metres);
 for(const [key,n] of Object.entries({workHR:hr,recoveryHR:restHR,workSpeed:leg,workPower:power,workCadence:cad})){
  if(n>0)out[key]=rounded(n,key==='workSpeed'?100:1);
 }
 return out;
}

function lapSummary(splits,sport,duration){
 const out={};
 if(splits.length>4000||splits.some(l=>!l||!valid(l.duration,0,secondsMax))||total(splits,'duration')>duration+Math.max(5,duration*.02))return out;
 out.laps=splits.length;
 if(!endurance(sport))return out;
 const phase=(type,key)=>{
  const seconds=total(splits.filter(l=>l.intensityType===type),'duration');
  if(seconds>0)out[key]=rounded(seconds);
 };
 phase('WARMUP','warmupSeconds');phase('COOLDOWN','cooldownSeconds');
 const part=l=>({seconds:l.duration,metres:l.distance,
  speed:positive(l.averageSpeed,100)?l.averageSpeed:valid(l.distance,0,500000)&&l.duration>0?channel(l.distance/l.duration,0,100):null,
  cadence:l.averageRunCadence,hr:l.averageHR,power:l.averagePower});
 if(runner(sport)&&out.warmupSeconds&&splits[0].intensityType==='WARMUP'&&Math.abs(total(splits,'duration')-duration)<=5){
  const first=splits.findIndex(l=>l.intensityType!=='WARMUP');
  const last=splits.findIndex(l=>l.intensityType==='COOLDOWN');
  const main=splits.slice(first,last<0?undefined:last);
  if(first>0&&main.length&&!main.some(l=>l.intensityType==='WARMUP')&&
     (last<0||splits.slice(last).every(l=>l.intensityType==='COOLDOWN'))&&total(main,'duration')>=60)
   out.phases=phaseMeans('laps',splits.slice(0,first).map(part),main.map(part));
 }
 const recovery=l=>['REST','RECOVERY'].includes(l?.intensityType);
 const pairs=[];
 for(let n=0;n<splits.length;n++){
  const w=splits[n],r=splits[n+1];
  if(!['INTERVAL','ACTIVE'].includes(w.intensityType)||!valid(w.duration,7,3600))continue;
  if(recovery(r)&&valid(r.duration,3,3600))pairs.push({work:part(w),rest:part(r),labelled:true});
  // A last hard effort may end directly at cooldown, with no timed rest.
  else if(pairs.length>=2&&recovery(splits[n-1])&&(!r||r.intensityType==='COOLDOWN')&&
          (w.intensityType==='INTERVAL'||w.workoutStepIndex!=null))
   pairs.push({work:part(w),rest:{},labelled:true});
 }
 let best=pattern(pairs,'laps',sport);
 if(!best){
  // When pressing lap manually, effort and recovery need not be tagged.
  const laps=splits.filter(l=>!['WARMUP','COOLDOWN'].includes(l.intensityType));
  if(laps.every(l=>l.lapTrigger==='MANUAL'||l.lapTrigger==='SESSION_END'||l.workoutStepIndex!=null)){
   for(const offset of [0,1]){
    const alternating=[];
    for(let i=offset;i+1<laps.length;i+=2){
     if(!valid(laps[i].duration,8,1800)||!valid(laps[i+1].duration,5,1200))continue;
     alternating.push({work:part(laps[i]),rest:part(laps[i+1])});
    }
    best=pattern(alternating,'laps',sport);
    if(best)break;
   }
  }
 }
 if(best)out.intervals=best;
 return out;
}

function section(bins){
 const seconds=total(bins,'seconds'),out={seconds};
 for(const key of [...signalKeys,'grade','verticalCm','groundMs']){
  let weighted=0,duration=0;
  for(const b of bins)if(Number.isFinite(b[key])){weighted+=b[key]*b.seconds;duration+=b.seconds}
  if(duration>=seconds*.65&&duration)out[key]=weighted/duration;
 }
 if(out.speed>0)out.metres=seconds*out.speed;
 return out;
}

function phaseMeans(source,warmup,main){
 const jog=section(warmup),work=section(main);
 const out={source,warmupSeconds:rounded(jog.seconds),workSeconds:rounded(work.seconds)};
 if(jog.hr>0)out.warmupHR=rounded(jog.hr);
 for(const [key,n] of Object.entries({workSpeed:work.speed,workPower:work.power,workHR:work.hr,workCadence:work.cadence}))
  if(n>0)out[key]=rounded(n,key==='workSpeed'?100:1);
 return out;
}

// Only estimate the main set's share of Z1–2 and Z4–5 when Connect's
// zone totals cover almost the entire heart-rate trace. Rank samples by
// pulse, sharing ties proportionally. No generic HR thresholds or max HR.
function workZones(zones,bins,first,last,out){
 if(!Array.isArray(zones)||zones.length!==5||!zones.every(v=>valid(v,0,secondsMax)))return;
 const measured=new Map();
 let seconds=0;
 for(let i=0;i<bins.length;i++){
  const {hr,seconds:dt}=bins[i];
  if(!hr)continue;
  const group=measured.get(hr)??{all:0,work:0};
  group.all+=dt;
  if(i>=first&&i<last)group.work+=dt;
  measured.set(hr,group);
  seconds+=dt;
 }
 const covered=zones.reduce((s,n)=>s+n,0);
 if(seconds<total(bins,'seconds')*.97||Math.abs(covered-seconds)>.03*seconds||measured.size<3)return;
 const ranked=[...measured].sort(([a],[b])=>a-b);
 function share(s){
  let left=s*seconds/covered,result=0;
  for(const [,group] of ranked){
   result+=group.work*Math.min(1,left/group.all);
   if((left-=group.all)<=0)break;
  }
  return Math.min(rounded(s),rounded(result));
 }
 out.workLowSeconds=share(zones[0]+zones[1]);
 ranked.reverse();
 out.workHighSeconds=Math.min(out.workSeconds-out.workLowSeconds,share(zones[3]+zones[4]));
}

// A short, unusual movement alternating with near-walking or stationary
// recovery is a drill candidate, not an exercise label. Ordinary strides,
// fast reps, run/walk alternation or HR changes alone are not sufficient.
function drillBlock(bins,jog){
 const groups=[];
 for(const [index,b] of bins.entries()){
  const quiet=b.speed!=null&&b.speed<=1.55&&!(b.cadence>=135)&&!(b.power>jog.power*.85);
  if(groups.at(-1)?.quiet!==quiet)groups.push({quiet,index,items:[]});
  groups.at(-1).items.push(b);
 }
 const parts=groups.map(g=>({...section(g.items),quiet:g.quiet,index:g.index}));
 let chain=[];
 for(let i=1;i<parts.length;i++){
  const p=parts[i],before=parts[i-1],after=parts[i+1];
  if(p.quiet)continue;
  const vertical=p.verticalCm>=jog.verticalCm*1.25&&p.verticalCm-jog.verticalCm>=2&&
   p.groundMs>0&&Math.abs(p.groundMs-jog.groundMs)>=jog.groundMs*.14;
  const highCadence=p.cadence>=Math.max(145,jog.cadence*.96)&&p.speed<=jog.speed*.82;
  const highPower=p.power>=jog.power*1.18&&p.power-jog.power>=35&&p.speed<=jog.speed*1.08;
  const qualifies=vertical||highCadence||highPower;
  if(!before.quiet||!after?.quiet||!valid(before.seconds,5,75)||!valid(after.seconds,5,75)||
     !valid(p.seconds,5,35)||p.speed==null||p.speed>jog.speed*1.4||
     !(qualifies||p.cadence>=140||p.power>=jog.power*.8)){
   chain=[];continue;
  }
  chain.push({before,after,qualifies,vertical});
  if(parts[i+2]?.seconds<=35)continue;
  const first=chain[0].before.index,last=after.index+groups[i+1].items.length;
  if(chain.length>=3&&chain.filter(x=>x.qualifies).length>=Math.ceil(chain.length*.6)&&
     valid(bins[first].start,240,1500)&&valid(bins[last]?.start-bins[first].start,60,1200)&&
     bins[last].start<=bins.at(-1).end*.55)
   return {first,last,drillBursts:chain.length,verticalBursts:chain.filter(x=>x.vertical).length};
  chain=[];
 }
}

function recordingPhases(times,read,duration,thresholdHR,warmupSeconds,cooldownSeconds,zones){
 if(!valid(duration,900,14400)||times[0]>15||Math.abs(times.at(-1)-times[0]-duration)>30)return;
 const bins=[];
 let chunk=[],start=0;
 for(let i=1;i<times.length;i++){
  const seconds=times[i]-times[i-1],end=times[i]-times[0];
  if(!valid(seconds,.001,15)||read('timerStopped',i))return;
  const d=read('distance',i),prev=read('distance',i-1);
  const speed=channel(read('velocity_smooth',i),0,13)??
   (valid(prev,0,d)&&Number.isFinite(d)?channel((d-prev)/seconds,0,13):null);
  if([0,false].includes(read('moving',i))&&!(speed!=null&&speed<=.6))return;
  chunk.push({seconds,speed,hr:channel(read('heartrate',i),30,245),power:channel(read('watts',i),0,4000),
   cadence:channel(read('cadence',i),0,285),verticalCm:channel(read('verticalCm',i),1,40),
   groundMs:channel(read('groundMs',i),50,750)});
  if(end-start>=5||i===times.length-1){
   bins.push({...section(chunk),start,end});
   start=end;chunk=[];
  }
 }
 const jog=section(bins.filter(b=>b.start>=30&&b.end<=240));
 if(!valid(jog.speed,1.7,4.2)||jog.cadence!=null&&jog.cadence<130||
    thresholdHR>0&&jog.hr>=thresholdHR*.95||bins.filter(b=>b.speed==null).length>bins.length*.08)return;
 const drill=drillBlock(bins,jog);
 const labelled=warmupSeconds>0;
 const near=t=>bins.findIndex(b=>b.start>=t);
 let first=drill?.first??(labelled?near(warmupSeconds):-1);
 if(drill&&labelled&&Math.abs(bins[first].start-warmupSeconds)>60)return;
 // Without drills or lap markers, require a sustained effort change in
 // at least two channels following a continuous easy opening.
 if(!drill&&!labelled){
  for(let i=0;i<bins.length;i++){
   const b=bins[i];
   if(b.start<240||b.start>Math.min(1500,duration*.45))continue;
   if(!(b.speed>jog.speed*1.14||b.power>jog.power*1.2))continue;
   const next=section(bins.slice(i,near(b.start+180)));
   const changes=[next.speed>=jog.speed*1.14&&next.speed-jog.speed>=.4,
    next.power>=jog.power*1.2&&next.power-jog.power>=35,next.hr-jog.hr>=9];
   if(changes.filter(Boolean).length>=2){first=i;break}
  }
 }
 if(first<=0)return;
 const warmup=bins.slice(0,first),warm=section(warmup);
 if(!labelled&&(warmup.filter(b=>b.speed>=1.55).length<first*.8||
    thresholdHR>0&&warm.hr>=thresholdHR*.95))return;
 const mainStart=drill?.last??first;
 let last=cooldownSeconds>0?near(duration-cooldownSeconds):bins.length;
 if(last<=mainStart)return;
 let tail=0;
 if(!cooldownSeconds){
  let i=last;
  while(i>mainStart&&bins[i-1].speed!=null&&bins[i-1].speed<.6&&bins[i-1].hr>0&&!(bins[i-1].cadence>=100))i--;
  if(i<last&&valid(bins.at(-1).end-bins[i].start,90,1200)){
   tail=rounded(bins.at(-1).end-bins[i].start);last=i;
  }
 }
 const main=bins.slice(mainStart,last),out=phaseMeans('stream',warmup,main);
 if(out.workSeconds<480||!(out.workSpeed>=1.55))return;
 if(tail)out.tailSeconds=tail;
 if(drill){
  out.drillSeconds=rounded(bins[mainStart].start-bins[first].start);
  out.drillBursts=drill.drillBursts;
  if(drill.verticalBursts)out.verticalBursts=drill.verticalBursts;
 }
 workZones(zones,bins,mainStart,last,out);
 return out;
}
// Use time-weighted ~5 second windows so smart recording does not give
// densely sampled bursts more weight. A pause/gap cuts the series.
function detectSeries(bins,sport,key){
 // A dropped sensor reading breaks only that channel, not the whole analysis.
 let best=null,from=0;
 for(let n=0;n<=bins.length;n++){
  if(n<bins.length&&Number.isFinite(bins[n][key]))continue;
  if(n-from>=12){
   const candidate=continuousSeries(bins.slice(from,n),sport,key);
   if(candidate&&(!best||candidate.count>best.count))best=candidate;
  }
  from=n+1;
 }
 return best;
}
function continuousSeries(bins,sport,key){
 const values=sorted(bins.map(b=>b[key]));
 const low=percentile(values,.25),high=percentile(values,.99);
 if(key==='speed'?high<low*1.17||high-low<.55:high<low*1.22||high-low<35)return null;
 const threshold=low+(high-low)*.56,segments=[];
 for(const b of bins){
  const on=b[key]>=threshold;
  if(segments.at(-1)?.on!==on)segments.push({on,bins:[]});
  segments.at(-1).bins.push(b);
 }
 const pairs=[];
 for(let i=0;i<segments.length;i++){
  if(!segments[i].on)continue;
  const w=section(segments[i].bins);
  if(!valid(w.seconds,10,1200))continue;
  const rest=segments[i+1];
  if(!rest){
   if(pairs.length>=2)pairs.push({work:w,rest:{}});
   continue;
  }
  // Do not inflate typical recovery with an extended cooldown.
  const r=section(rest.bins);
  if(r.seconds<8)continue;
  if(r.seconds>1200){
   if(i+1===segments.length-1&&pairs.length>=2)pairs.push({work:w,rest:{}});
   continue;
  }
  pairs.push({work:w,rest:r});
 }
 return pattern(pairs,'stream',sport);
}
function channel(v,min,max){return valid(v,min,max)?v:null}
export function analyzeStreams(stream,{sport,minutes,km,thresholdHR,warmupSeconds,cooldownSeconds,zones,elapsedSeconds}){
 const times=stream?.time,n=times?.length;
 if(!Array.isArray(times)||n<2||n>180000||!positive(minutes,10080))return null;
 const out={},duration=minutes*60;
 const foot=runner(sport)||/hiking|walking|vaell|kävel/i.test(sport);
 if(foot){
  const hills=detectHills(stream);
  if(hills&&hills.seconds<=duration+60)out.hills=hills;
 }
 const read=(key,i)=>Array.isArray(stream[key])&&stream[key].length===n?stream[key][i]:null;
 const channels=new Set(),weighted={},measured={},maxima={};
 let thresholdSeconds=0,chunk=[],bins=[],covered=0,binSeconds=0,best=null,travel=0;
 const flush=()=>{
  if(bins.length>=12&&endurance(sport)){
   for(const key of ['speed','power']){
    const candidate=detectSeries(bins,sport,key);
    if(candidate&&(!best||candidate.count>best.count||candidate.count===best.count&&candidate.signals.length>best.signals.length))best=candidate;
   }
  }
  chunk=[];bins=[];binSeconds=0;
 };
 if(!valid(times[0],0,secondsMax))return null;
 // Intervals can report moving time while the continuous recording also
 // contains standing recoveries. Do not change the stored activity duration.
 const wallTime=valid(elapsedSeconds,duration+30,duration*1.25)&&times.at(-1)-times[0]>duration+30;
 const phases=runner(sport)?recordingPhases(times,read,wallTime?elapsedSeconds:duration,thresholdHR,warmupSeconds,cooldownSeconds,wallTime?null:zones):null;
 for(let i=1;i<n;i++){
  const dt=times[i]-times[i-1];
  if(!Number.isFinite(times[i])||dt<=0||times[i]>secondsMax)return null;
  const moving=read('moving',i);
  if(dt>15||moving!=null&&moving!==true&&moving!==1){flush();continue}
  const dx=read('distance',i),prev=read('distance',i-1);
  const metres=valid(dx,0,5000000)&&valid(prev,0,dx)?dx-prev:null;
  const max=foot?13:60;
  const speed=channel(read('velocity_smooth',i),.2,max)??(metres!=null?channel(metres/dt,.2,max):null);
  const hr=channel(read('heartrate',i),30,245),power=channel(read('watts',i),1,4000);
  const cadence=channel(read('cadence',i),20,285);
  const alt=channel(read('altitude',i),-500,10000),before=channel(read('altitude',i-1),-500,10000);
  const grade=alt!=null&&before!=null&&metres>0?channel((alt-before)/metres,-.6,.6):null;
  if(metres!=null)channels.add('distance');
  if(alt!=null)channels.add('altitude');
  if(valid(read('verticalCm',i),1,40))channels.add('verticalCm');
  if(valid(read('groundMs',i),50,750))channels.add('groundMs');
  if(valid(thresholdHR,100,240)&&hr>=thresholdHR)thresholdSeconds+=dt;
  const obs={speed,hr,power,cadence};
  if(!Object.values(obs).some(Number.isFinite)){flush();continue}
  for(const k of signalKeys)if(obs[k]!=null){
   channels.add(k);
   weighted[k]=(weighted[k]||0)+dt*obs[k];
   measured[k]=(measured[k]||0)+dt;
   maxima[k]=Math.max(maxima[k]||0,obs[k]);
  }
  if(metres!=null)travel+=metres;
  covered+=dt;
  // Keep the drill block out of the running interval detector.
  const t=times[i]-times[0];
  if(phases?.drillSeconds&&t>phases.warmupSeconds&&t<=phases.warmupSeconds+phases.drillSeconds){flush();continue}
  chunk.push({...obs,grade,seconds:dt});binSeconds+=dt;
  if(binSeconds>=5){bins.push(section(chunk));chunk=[];binSeconds=0}
 }
 flush();
 if(covered>duration*1.2+60||travel>0&&km>0&&travel>km*1300+200)return null;
 if(covered>=30&&channels.size){
  const coverage=Math.min(100,rounded(100*covered/duration));
  out.samples={coverage,channels:[...channels],version:2};
  if(phases)out.phases=phases;
  for(const [k,name] of Object.entries({speed:'Speed',cadence:'Cadence',power:'Power',hr:'HR'})){
   if(!(measured[k]>=duration*.7))continue;
   const scale=k==='speed'?100:1;
   out['avg'+name]=rounded(weighted[k]/measured[k],scale);
   out['max'+name]=rounded(maxima[k],scale);
  }
  if(measured.hr>=duration*.85&&valid(thresholdHR,100,240))out.thresholdSeconds=rounded(Math.min(duration,thresholdSeconds));
  if(best&&coverage>=50&&best.workSeconds<=duration+5)out.intervals=best;
 }
 return cleanGarmin(out);
}
export function analyzeGarmin(row,{summary,details,sets,splits}={}){
 const sport=row.activityType?.typeKey||'other',minutes=row.duration/60,km=row.distance/1000;
 const list=listSummary(row,summary);
 const laps=Array.isArray(splits)&&splits.length?lapSummary(splits,sport,row.duration):{};
 const zones=Array.from({length:5},(_,i)=>row['hrTimeInZone_'+(i+1)]??0);
 const streams=details?analyzeStreams(details,{sport,minutes,km,thresholdHR:list.thresholdHR,zones,
  warmupSeconds:laps.warmupSeconds??list.warmupSeconds,cooldownSeconds:laps.cooldownSeconds??list.cooldownSeconds}):null;
 const out={...streams,...strengthSummary(sets,summary,row),...list,...laps};
 if(streams?.phases)out.phases=streams.phases;
 return cleanGarmin(out);
}

// Shared by the morning brief, trainer, one-off analysis and chat.
// Importing a diary must not introduce free-text data through this field.
export function workoutEvidence(a){
 const hills=a.garmin?.hills?.climbs?a.garmin.hills:a.hillProfile??a.garmin?.hills;
 const garmin=cleanGarmin({...a.garmin,hills});
 const manualEffects=numbers(a.effects||{},{base:a.minutes,tempo:a.minutes,hill:a.minutes,speed:1,strength:1,
  warmup:a.minutes,drillMinutes:a.minutes,coordination:1,jumps:1,core:1});
 return {...(garmin?{garmin}:{}),...(Object.keys(manualEffects).length?{manualEffects}:{}),
  ...(a.manualZones?{manualZones:true}:{}),...(a.via==='Intervals.icu'?{via:'Intervals.icu'}:{})};
}
