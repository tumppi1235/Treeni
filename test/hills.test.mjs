import test from 'node:test';
import assert from 'node:assert/strict';
import {detectHills} from '../lib/hills.mjs';

const zero={seconds:0,climbs:0,gain:0};
// Each leg is seconds, change in altitude, speed, movement flag and sample step.
function profile(...legs){
 const s={time:[0],altitude:[105],distance:[0],moving:[true]};
 for(const [seconds,rise,speed=2,moving=true,step=1] of legs){
  for(let t=step;t<=seconds;t+=step){
   s.time.push(s.time.at(-1)+step);
   s.altitude.push(s.altitude.at(-1)+rise*step/seconds);
   s.distance.push(s.distance.at(-1)+speed*step);
   s.moving.push(moving);
  }
 }
 return s;
}
const up=[60,15],down=[45,-15],flat=[40,0];

test('moving climb time excludes warmup, cooldown, downhill and stationary recovery',()=>{
 const s=profile(flat,up,flat,down,[120,0,0],up,down,flat,up,flat);
 assert.deepEqual(detectHills(s),{seconds:180,climbs:3,gain:45});
 delete s.moving;
 assert.deepEqual(detectHills(s),{seconds:180,climbs:3,gain:45});
});

test('a single continuous climb, shallow rollers, noise and stationary drift are not repeats',()=>{
 for(const legs of [
  [up,flat,up,[12,-3],up,down],
  Array(8).fill([[60,12,6],[60,-12,6]]).flat(),
  Array(20).fill([[20,5],[20,-5]]).flat(),
  Array(80).fill([[1,1],[1,-1]]).flat(),
  [up,down,[90,25,0],[90,-25,0]],
  [up,down,[90,25,2,false],[90,-25,2,false]]
 ])assert.deepEqual(detectHills(profile(...legs)),zero);
});

test('a gap cannot fabricate or separate repetitions, and stopped samples add no time',()=>{
 const gap=[300,-15,2,true,300];
 assert.deepEqual(detectHills(profile(up,gap,up)),zero);
 const s=profile(up,[30,0,0],up,down,[60,0,2,0],up);
 assert.deepEqual(detectHills(s),{seconds:180,climbs:2,gain:45});
});

test('variable sampling and threshold grades work in metres and seconds',()=>{
 const s=profile([25,10,2,1,5],[20,-10,2,1,4],[100,10,2.5,1,10]);
 assert.deepEqual(detectHills(s),{seconds:125,climbs:2,gain:20});
 assert.deepEqual(detectHills(profile(up,down,[24,12])),zero);
});

test('invalid or unaligned samples are unknown, not zero work',()=>{
 const s=profile(up,down,up);
 for(const data of [undefined,{},null,{...s,moving:[]},{...s,distance:s.distance.slice(1)}])
  assert.equal(detectHills(data),null);
 for(const [key,value] of [['time',0],['distance',1],['moving',2],['altitude',null],['altitude',NaN]]){
  const copy=structuredClone(s);
  copy[key][8]=value;
  assert.equal(detectHills(copy),null);
 }
});
