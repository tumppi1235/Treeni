// Estimate uphill work from cumulative metres and elapsed seconds. The profile
// can establish repeated climbs, but cannot identify prescribed intervals.
function analyzeHills(stream,detail=false){
 const {time,altitude,distance,moving}=stream??{};
 if(!Array.isArray(time)||time.length<2||![altitude,distance,...(moving==null?[]:[moving])]
  .every(s=>Array.isArray(s)&&s.length===time.length))return null;
 const none={seconds:0,climbs:0,gain:0};
 const segments=[];
 const hr=detail&&Array.isArray(stream.heartrate)&&stream.heartrate.length===time.length?stream.heartrate:null;
 const validHR=v=>Number.isFinite(v)&&v>0&&v<=300;
 let seconds=0,climbs=0,gain=0;
 // Work on a continuous moving profile. A pause or a recording gap must
 // neither supply uphill time nor split one ascent into two repetitions.
 let height=0,metres=0,elapsed=0;
 let hrSeconds=0,hrTotal=0;
 let base={height,metres,elapsed,index:0,hrSeconds,hrTotal},peak=base,block=base,upTime=0;
 const rising=p=>p.height-block.height>=.02*(p.metres-block.metres);
 function finish(){
  const rise=peak.height-base.height,span=peak.metres-base.metres;
  // At least 10 m gained, 4% average grade and 25 s climbing.
  if(rise>=10-1e-6&&rise>=.04*span-1e-6&&peak.upTime>=25){
   climbs++;gain+=rise;seconds+=peak.upTime;
   if(detail){
    const movingSeconds=peak.elapsed-base.elapsed,covered=peak.hrSeconds-base.hrSeconds;
    segments.push({startIndex:base.index,endIndex:peak.index,
     start:time[base.index]-time[0],end:time[peak.index]-time[0],
     seconds:peak.upTime,movingSeconds,gain:rise,distance:span,
     grade:100*rise/span,pace:1000*movingSeconds/span,
     hr:covered>=.8*movingSeconds?Math.round((peak.hrTotal-base.hrTotal)/covered):null});
   }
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
  if(hr&&validHR(hr[i-1])&&validHR(hr[i])){
   hrSeconds+=dt;hrTotal+=dt*(hr[i]+hr[i-1])/2;
  }
  const p={height,metres,elapsed,index:i,hrSeconds,hrTotal};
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
 const summary=climbs<2?none:{seconds:Math.round(seconds),climbs,gain:Math.round(gain)};
 return detail?{summary,segments:climbs<2?[]:segments}:summary;
}


// Keep the existing estimate contract for the diary and the training-effects engine.
export function detectHills(stream){return analyzeHills(stream)}

// Detailed view uses the exact same accepted climbs, not another detector.
// Downsample the measured elevation to a bounded, extrema-preserving profile,
// including all detected segment boundaries. No locations or absolute timestamps.
export function describeHills(stream){
 const n=stream?.time?.length;
 if(!Number.isSafeInteger(n)||n<2||n>250000)return null;
 const result=analyzeHills(stream,true);
 if(!result||result.segments.length>1000)return null;
 const {time,altitude}=stream,duration=time[n-1]-time[0];
 if(duration>7*86400)return null;
 const indices=new Set([0,n-1]);
 const stride=Math.max(1,Math.ceil(n/500));
 for(let start=0;start<n;start+=stride){
  let low=start,high=start;
  for(let i=start+1;i<Math.min(n,start+stride);i++){
   if(altitude[i]<altitude[low])low=i;
   if(altitude[i]>altitude[high])high=i;
  }
  indices.add(low);indices.add(high);
 }
 for(const s of result.segments){indices.add(s.startIndex);indices.add(s.endIndex)}
 // Preserve edges of recording gaps where practical; never draw a continuous
 // measured line across a gap, even if it falls inside a downsampling bucket.
 let gaps=0;
 for(let i=1;i<n;i++)if(time[i]-time[i-1]>15&&gaps++<500){indices.add(i-1);indices.add(i)}
 let last=0;
 const points=[...indices].sort((a,b)=>a-b).map(i=>{
  let gap=false;
  for(let j=last+1;j<=i;j++)if(time[j]-time[j-1]>15)gap=true;
  last=i;
  return [time[i]-time[0],Math.round((altitude[i]-altitude[0])*10)/10,...(gap?[true]:[])];
 });
 return {summary:result.summary,duration,points,
  segments:result.segments.map(({startIndex,endIndex,...s})=>s)};
}
