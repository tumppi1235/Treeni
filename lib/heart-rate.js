// The athlete's PK boundary is independent of Garmin's configurable zones
// and lactate threshold. Store durations only, never individual HR samples.
const PK_LIMIT=160;
function cleanHrTime(t){
 if(t?.limit!==PK_LIMIT||!Number.isFinite(t.seconds)||t.seconds<=0||t.seconds>7*86400||
    !Number.isFinite(t.pkSeconds)||t.pkSeconds<0||t.pkSeconds>t.seconds)return null;
 return {limit:PK_LIMIT,seconds:t.seconds,pkSeconds:t.pkSeconds};
}
function heartRateTime(a){
 const minutes=Number(a.minutes)||0,g=a.garmin||{},t=cleanHrTime(g.hrTime);
 const roundedMinutes=n=>Math.min(minutes,Math.round(n*10)/10);
 if(t&&t.seconds<=minutes*60+30){
  // Round the total once so fractional minutes cannot push PK + teho over it.
  const low=roundedMinutes(t.pkSeconds/60),coverage=roundedMinutes(t.seconds/60);
  return {basis:'samples',low,high:roundedMinutes(coverage-low),coverage};
 }
 // An average alone cannot determine time under the threshold on a mixed run.
 if(!a.manualZones&&Number.isFinite(g.maxHR)&&g.maxHR>=30&&g.maxHR<PK_LIMIT&&
    !(a.hr>g.maxHR||g.avgHR>g.maxHR))
  return {basis:'max',low:minutes,high:0,coverage:minutes};
 const z=a.zones;
 if(Array.isArray(z)&&z.length===5&&z.every(n=>Number.isFinite(n)&&n>=0)){
  const coverage=z.reduce((v,n)=>v+n,0);
  if(coverage>0&&coverage<=minutes+1)
   return {basis:'zones',low:roundedMinutes(z[0]+z[1]),high:roundedMinutes(z[3]+z[4]),coverage};
 }
 return {basis:null,low:null,high:null,coverage:0};
}
export {PK_LIMIT,cleanHrTime,heartRateTime};
