// Activity subset of the Garmin FIT protocol and profile. Decode only these
// unsigned scalar fields, skipping positions, IDs, strings and developer data.
// https://developer.garmin.com/fit/articles/fit-protocol/fit_protocol.html
const widths={
 0:{0:1}, // file_id: type
 18:{5:1}, // session: sport
 19:{7:4,8:4,9:4,13:2,14:2,15:1,16:1,17:1,19:2,21:2,23:1,24:1,25:1,71:2,110:4,111:4}, // lap
 20:{2:2,3:1,4:1,5:4,6:2,7:2,39:2,41:2,52:2,53:1,73:4,78:4}, // record
 21:{0:1,1:1}, // event: timer start/stop
 225:{0:4,3:2,4:2,5:1} // set
};
const intensity=['ACTIVE','REST','WARMUP','COOLDOWN','RECOVERY','INTERVAL','OTHER'];
const trigger=['MANUAL','TIME','DISTANCE','POSITION_START','POSITION_LAP','POSITION_WAYPOINT',
 'POSITION_MARKED','SESSION_END','FITNESS_EQUIPMENT'];
const crcTable=Uint16Array.from({length:256},(_,c)=>{
 for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xa001:0);
 return c;
});
function crc(bytes){
 let c=0;
 for(const b of bytes)c=(c>>>8)^crcTable[(b^c)&255];
 return c;
}
const scale=(v,s,offset=0)=>v==null?null:v/s-offset;
function check(ok){if(!ok)throw Error('Virheellinen tai tukematon FIT-tiedosto.')}

export function decodeFit(bytes,sport=''){
 check(Buffer.isBuffer(bytes)&&bytes.length>=15&&bytes.length<=8*1024*1024);
 const header=bytes[0],end=header+bytes.readUInt32LE(4);
 check((header===12||header===14)&&end>header&&end+2===bytes.length&&bytes.toString('latin1',8,12)==='.FIT');
 if(header===14&&bytes.readUInt16LE(12))check(crc(bytes.subarray(0,14))===0);
 check(crc(bytes)===0);
 const definitions=[],splits=[],sets=[];
 const details={time:[],distance:[],altitude:[],moving:[],velocity_smooth:[],heartrate:[],watts:[],cadence:[]};
 let cursor=header,count=0,stamp,first,last,sportCode,paused=false,interrupted=false;
 while(cursor<end){
  check(++count<=500000);
  const flag=bytes[cursor++],compressed=!!(flag&128),local=compressed?(flag>>5)&3:flag&15;
  if(!compressed&&(flag&64)){
   check(cursor+5<=end&&bytes[cursor+1]<=1);
   const little=bytes[cursor+1]===0;
   const type=little?bytes.readUInt16LE(cursor+2):bytes.readUInt16BE(cursor+2);
   cursor+=4;
   const fields=[];
   let size=0;
   for(let group=0;group<((flag&32)?2:1);group++){
    check(cursor<end);
    const n=bytes[cursor++];
    check(cursor+n*3<=end);
    for(let i=0;i<n;i++,cursor+=3){
     const id=bytes[cursor],length=bytes[cursor+1],base=bytes[cursor+2]&31;
     const width=base===0||base===2?1:base===4?2:base===6?4:0;
     if(group===0&&width&&width===length&&width===(id===253?4:widths[type]?.[id]))
      fields.push({id,width,offset:size});
     size+=length;
    }
   }
   definitions[local]={type,little,fields,size};
   continue;
  }
  const def=definitions[local];
  check(def&&cursor+def.size<=end);
  const f={};
  for(const {id,width,offset} of def.fields){
   const value=def.little?bytes.readUIntLE(cursor+offset,width):bytes.readUIntBE(cursor+offset,width);
   if(value!==2**(8*width)-1)f[id]=value; // FIT invalid marker, distinct from zero
  }
  cursor+=def.size;
  if(compressed){
   check(stamp!=null);
   f[253]=stamp+(((flag&31)-stamp)&31);
  }
  if(f[253]!=null)stamp=f[253];
  switch(def.type){
   case 0:
    check(f[0]==null||f[0]===4);
    break;
   case 18:
    sportCode=f[5]??sportCode;
    break;
   case 19:
    check(splits.length<4000);
    sportCode??=f[25];
    splits.push({duration:scale(f[8]??f[7],1000),distance:scale(f[9],100),
     averageSpeed:scale(f[110]??f[13],1000),maxSpeed:scale(f[111]??f[14],1000),
     elevationGain:f[21]??null,averageHR:f[15]??null,maxHR:f[16]??null,averagePower:f[19]??null,
     averageRunCadence:f[17]??null,intensityType:intensity[f[23]]??null,lapTrigger:trigger[f[24]]??null,
     workoutStepIndex:f[71]==null?null:f[71]&0xfff});
    break;
   case 20:{
    const t=f[253];
    if(t==null||t<=last)break;
    check(details.time.length<180000);
    first??=t;
    const speed=scale(f[73]??f[6],1000),distance=scale(f[5],100);
    const moving=speed!=null?speed>0:distance==null||details.distance.at(-1)==null||distance>details.distance.at(-1);
    details.time.push(t-first);
    // Keep an explicit timer pause separate from standing still with the
    // timer running. Optional running dynamics are only used in memory.
    const optional=(key,value)=>{
     if(value==null&&!details[key])return;
     details[key]??=Array(details.time.length-1).fill(null);
     details[key].push(value);
    };
    optional('timerStopped',paused||interrupted?true:null);
    optional('verticalCm',scale(f[39],100));
    optional('groundMs',scale(f[41],10));
    details.distance.push(distance);
    details.altitude.push(scale(f[78]??f[2],5,500));
    // A restart is a boundary even when the pause fits between two samples.
    details.moving.push(moving&&!paused&&!interrupted&&(last==null||t-last<=15));
    details.velocity_smooth.push(speed);
    details.heartrate.push(f[3]??null);
    details.watts.push(f[7]??null);
    details.cadence.push(f[4]==null?scale(f[52],256):f[4]+(f[53]??0)/128);
    interrupted=paused;last=t;
    break;
   }
   case 21:
    if(f[0]===0){
     if(f[1]===0)paused=false;
     if([1,4,8,9].includes(f[1]))paused=interrupted=true;
    }
    break;
   case 225:
    check(sets.length<4000);
    sets.push({setType:['REST','ACTIVE'][f[5]]??null,repetitionCount:f[3]??null,
     duration:scale(f[0],1000),weight:scale(f[4],16)});
  }
 }
 // FIT running cadence is strides/min. Session sport usually follows the records.
 if(sportCode===1||sportCode==null&&/run/i.test(sport)){
  for(const lap of splits)if(lap.averageRunCadence!=null)lap.averageRunCadence*=2;
  for(let i=0;i<details.cadence.length;i++)if(details.cadence[i]!=null)details.cadence[i]*=2;
 }
 return {splits,details,sets};
}
