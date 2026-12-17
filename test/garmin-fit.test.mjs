import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeFit} from '../lib/garmin-fit.mjs';

// Synthetic FIT records. Deliberately use a bit-by-bit CRC independent of the decoder.
function crc(bytes){
 let c=0;
 for(const b of bytes){
  c^=b;
  for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xa001:0);
 }
 return c;
}
const u16=n=>[n&255,n>>>8&255];
const u32=n=>[...u16(n),...u16(n>>>16)];
const fit=(body,size=14)=>{
 const header=[size,32,0,0,...u32(body.length),46,70,73,84];
 if(size===14)header.push(...u16(crc(header)));
 const file=[...header,...body];
 return Buffer.from([...file,...u16(crc(file))]);
};
const def=(local,type,...fields)=>[64+local,0,0,...u16(type),fields.length,...fields.flat()];
const stamp=[253,4,134];

test('FIT samples use enhanced fields, filter unknowns, preserve zero and omit location and timestamps',()=>{
 const bytes=fit([
  ...def(0,20,stamp,[0,4,133],[2,2,132],[78,4,134],[3,1,2],[4,1,2],[53,1,2],
   [5,4,134],[6,2,132],[73,4,134],[7,2,132]),
  0,...u32(123456780),...u32(987654321),...u16(3000),...u32(3010),141,85,64,
   ...u32(100),...u16(1000),...u32(3500),...u16(310),
  0,...u32(123456782),...u32(987654321),...u16(3000),...u32(-1),255,255,255,
   ...u32(800),...u16(0),...u32(-1),...u16(0),
  ...def(0,18,[5,1,0]),0,1
 ]);
 const {details}=decodeFit(bytes);
 assert.deepEqual(details,{time:[0,2],distance:[1,8],altitude:[102,100],moving:[true,false],
  velocity_smooth:[3.5,0],heartrate:[141,null],watts:[310,0],cadence:[171,null]});
});

test('FIT lap intensity is distinct from the trigger, set weights use sixteenths of a kg',()=>{
 const {splits,sets}=decodeFit(fit([
  ...def(0,19,[7,4,134],[8,4,134],[9,4,134],[110,4,134],[14,2,132],[15,1,2],[16,1,2],
   [17,1,2],[19,2,132],[21,2,132],[23,1,0],[24,1,0],[71,2,132]),
  0,...u32(30000),...u32(20000),...u32(8000),...u32(4000),...u16(4500),151,165,90,
   ...u16(382),...u16(6),5,1,...u16(0),
  ...def(1,225,[0,4,134],[3,2,132],[4,2,132],[5,1,0]),
  1,...u32(32500),...u16(8),...u16(720),1,
  1,...u32(10000),...u16(-1),...u16(-1),0
 ],12),'trail_running');
 assert.deepEqual(splits,[{duration:20,distance:80,averageSpeed:4,maxSpeed:4.5,averageHR:151,
  maxHR:165,averageRunCadence:180,averagePower:382,elevationGain:6,intensityType:'INTERVAL',
  lapTrigger:'TIME',workoutStepIndex:0}]);
 assert.deepEqual(sets,[{duration:32.5,repetitionCount:8,weight:45,setType:'ACTIVE'},
  {duration:10,repetitionCount:null,weight:null,setType:'REST'}]);
});

test('FIT compressed timestamps roll over, timer stops and recording gaps break moving segments',()=>{
 const {details}=decodeFit(fit([
  ...def(0,20,stamp,[6,2,132]),0,...u32(62),...u16(2000),
  // Big-endian speed followed by a developer field omitted from the output.
  0x61,0,1,0,20,1,6,2,132,1,0,2,0,
  0xa2,0x0b,0xb8,255,255,
  ...def(2,21,[0,1,0],[1,1,0]),2,0,4,0,...u32(67),...u16(2000),
  2,0,0,0,...u32(69),...u16(2000),0,...u32(70),...u16(2000),
  0,...u32(70),...u16(2500),0,...u32(91),...u16(2000)
 ]));
 assert.deepEqual(details.time,[0,4,5,7,8,29]);
 assert.deepEqual(details.velocity_smooth,[2,3,2,2,2,2]);
 assert.deepEqual(details.moving,[true,true,false,false,true,false]);
});

test('FIT rejects corrupt or partial recordings before exposing evidence',()=>{
 const valid=fit([...def(0,20,stamp),0,...u32(60)]);
 for(const i of [1,8,12,16,valid.length-1]){
  const bad=Buffer.from(valid);
  bad[i]^=1;
  assert.throws(()=>decodeFit(bad),/FIT/);
 }
 for(const bad of [valid.subarray(0,-1),fit([0]),fit([0x40]),fit([...def(0,20,stamp),0,1]),
  fit([...def(0,0,[0,1,0]),0,5]),fit([...def(0,20,[3,1,2]),0x80,130]),
  fit([...def(0,19,[23,1,0]),...Array(8002).fill(0)])])
  assert.throws(()=>decodeFit(bad),/FIT/);
});
