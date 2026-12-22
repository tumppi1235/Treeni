// Own training purpose changes programme credit only. Keep the recording intact.
const purposeNames={
 pk:'PK · koko harjoitus',mixed:'Yhdistelmäharjoitus',vk:'Vauhtikestävyys',mk:'Maksimikestävyys',
 core:'Vain keskivartalo',strength:'Voimaharjoitus'
};
function programmeEffects(a){
 const own=a.effects||{};
 const result={...own};
 if(typeof own.purpose!=='string'||!Object.hasOwn(purposeNames,own.purpose))delete result.purpose;
 if(own.coreRounds>0)result.core=1;
 switch(result.purpose){
  case 'pk':
   // A hilly route alone does not turn a confirmed easy outing into hill work.
   Object.assign(result,{base:a.minutes,tempo:0,speed:0});
   result.hill??=0;
   break;
  case 'core': Object.assign(result,{base:0,tempo:0,strength:0,core:1,speed:0});break;
  case 'strength': Object.assign(result,{base:0,tempo:0,strength:1});break;
  case 'mk': case 'vk': result.speed??=0;break;
 }
 return result;
}
function confirmedIntensity(a){
 return a.effects?.purpose==='mk'||a.effects?.purpose==='vk';
}
function purposeLabel(own){
 if(!own)return '';
 const label=Object.hasOwn(purposeNames,own.purpose)?purposeNames[own.purpose]:'';
 const reps=Number.isInteger(own.reps)&&Number.isInteger(own.repMetres)?own.reps+' × '+own.repMetres+' m':'';
 const rounds=Number.isInteger(own.coreRounds)?'Keskivartalo · '+own.coreRounds+(own.coreRounds===1?' kierros':' kierrosta'):'';
 return [label,reps,rounds].filter(Boolean).join(' · ');
}
export {purposeNames,programmeEffects,confirmedIntensity,purposeLabel};
