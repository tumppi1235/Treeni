// Estimate uphill work from cumulative metres and elapsed seconds. The profile
// can establish repeated climbs, but cannot identify prescribed intervals.
export function detectHills(stream){
 const {time,altitude,distance,moving}=stream??{};
 if(!Array.isArray(time)||time.length<2||![altitude,distance,...(moving==null?[]:[moving])]
  .every(s=>Array.isArray(s)&&s.length===time.length))return null;
 const none={seconds:0,climbs:0,gain:0};
 let seconds=0,climbs=0,gain=0;
 // Work on a continuous moving profile. A pause or a recording gap must
 // neither supply uphill time nor split one ascent into two repetitions.
 let height=0,metres=0,elapsed=0;
 let base={height,metres,elapsed},peak=base,block=base,upTime=0;
 const rising=p=>p.height-block.height>=.02*(p.metres-block.metres);
 function finish(){
  const rise=peak.height-base.height,span=peak.metres-base.metres;
  // At least 10 m gained, 4% average grade and 25 s climbing.
  if(rise>=10-1e-6&&rise>=.04*span-1e-6&&peak.upTime>=25){
   climbs++;gain+=rise;seconds+=peak.upTime;
  }
 }
 function reset(p){
  base=peak=block=p;
  upTime=0;
 }
 for(let i=0;i<time.length;i++){
  if(!Number.isFinite(time[i])||!Number.isFinite(altitude[i])||!Number.isFinite(distance[i])||
    time[i]<0||distance[i]<0||altitude[i]<-500||altitude[i]>10000||
    moving!=null&&![true,false,1,0].includes(moving[i]))return null;
  if(!i)continue;
  const dt=time[i]-time[i-1],dx=distance[i]-distance[i-1],dh=altitude[i]-altitude[i-1];
  if(dt<=0||dx<0)return null;
  if(dt>15||dx<.2*dt||dx>15*dt||Math.abs(dh)>3*dt||moving&&!moving[i])continue;
  elapsed+=dt;metres+=dx;height+=dh;
  const p={height,metres,elapsed};
  // Only an observed descent separates repetitions. Ignore small dips,
  // and let low-gradient approaches pass before the first sustained rise.
  if(peak.height-height>=6){finish();reset(p);continue}
  if(height-base.height<=.02*(metres-base.metres)&&peak.height-base.height<10){reset(p);continue}
  // Short moving windows smooth quantised elevations and omit flat sections.
  const work=upTime+(rising(p)?elapsed-block.elapsed:0);
  if(height>peak.height)peak={...p,upTime:work};
  if(elapsed-block.elapsed>=10){upTime=work;block=p}
 }
 finish();
 return climbs<2?none:{seconds:Math.round(seconds),climbs,gain:Math.round(gain)};
}
