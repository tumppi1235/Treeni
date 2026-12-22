import test from 'node:test';
import assert from 'node:assert/strict';
import {handle} from '../api/treeni.js';
import {privateImport} from '../lib/import.mjs';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const env={SUPABASE_URL:'https://test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'test-public',
 SUPABASE_SECRET_KEY:'sb_'+'secret_'+'test',CRON_SECRET:'c'.repeat(40),BRIEF_SECRET:'d'.repeat(40)};
function fixture(){
 const program=Array.from({length:25},(_,i)=>({week:i+1,phase:'Testi',days:Array.from({length:7},(_,d)=>({day:String(d),title:d===2?'PK2 90min sisältäen 10 x 20sek kovaa':'Lepo',notes:'',key:false}))}));
 const club=Array.from({length:5},()=>({title:'Training',rows:Array.from({length:60},()=>Array(8).fill(''))}));
 return {version:1,program,club,records:{activities:{},checks:{},trainerSettings:{enabled:true,mode:2}}};
}
function backend(garmin,intervals){
 let row={document:null,revision:0,lease_until:new Date(0).toISOString()},cookies='',claim='owner';
 const token='header.'+Buffer.from(JSON.stringify({exp:Date.now()/1000+3600})).toString('base64url')+'.test';
 const net=async(url,o)=>{
  const u=new URL(url);
  if(garmin&&u.origin==='https://personal.connectapi.garmin.com')return garmin(u,o);
  if(intervals&&u.origin==='https://intervals.icu')return intervals(u,o);
  assert.equal(u.origin,env.SUPABASE_URL);
  if(u.pathname==='/auth/v1/token'){
   const body=JSON.parse(o.body);
   if(body.password==='wrong')return Response.json({message:'unexpected token text'},{status:400});
   return Response.json({access_token:token,refresh_token:'refresh'});
  }
  if(u.pathname==='/auth/v1/logout')return new Response();
  assert.equal(u.pathname,'/rest/v1/treeni_diary');
  const service=o.headers.apikey===env.SUPABASE_SECRET_KEY;
  if(!service&&o.headers.Authorization!=='Bearer '+token)return new Response(null,{status:401});
  if(!service&&claim!=='owner')return Response.json([]);
  if(o.method==='PATCH'){
   if(u.searchParams.get('revision')!=='eq.'+row.revision)return Response.json([]);
   if(u.searchParams.has('lease_until')&&Date.parse(row.lease_until)>Date.now())return Response.json([]);
   Object.assign(row,JSON.parse(o.body));return Response.json([{revision:row.revision}]);
  }
  return Response.json([row]);
 };
 async function call(op,body,headers={},conf=env){
  const init={headers:{cookie:cookies,'content-type':'application/json',origin:'https://example.test',...headers}};
  if(body!==undefined){init.method='POST';init.body=JSON.stringify(body)}
  const r=await handle(new Request('https://example.test/api/treeni?op='+op,init),conf,net);
  const c=r.headers.getSetCookie();
  if(c.length)cookies=c.map(row=>row.split(';')[0]).join('; ');
  return {status:r.status,data:await r.json(),cookies:c};
 }
 return {call,row,deny(){claim='other'},expire(){cookies='__Host-treeni-r=refresh'}};
}
const login={email:'owner@example.test',password:'test-password'};
test('private by default, no session on wrong password or non-owner, same origin writes',async()=>{
 const b=backend();
 assert.equal((await b.call('state')).status,401);
 assert.equal((await b.call('login',login,{origin:'https://another.test'})).status,403);
 assert.equal((await b.call('login',{...login,password:'wrong'})).status,401);
 assert.equal((await b.call('state',undefined,{},{})).status,503);
 b.deny();
 const result=await b.call('login',login);
 assert.equal(result.status,403);
 assert.equal(result.cookies.length,0);
});
test('session, verified one-time import, write and reload, busy diary, summary, logout',async()=>{
 const b=backend(),{call}=b;
 const res=await call('login',login);
 assert.equal(res.status,200);
 assert.equal(res.cookies.length,2);
 for(const cookie of res.cookies)assert.match(cookie,/HttpOnly; Secure; SameSite=Strict/);
 assert.equal((await call('state')).data.needsImport,true);
 b.expire();
 assert.equal((await call('state')).cookies.length,2);
 assert.equal((await call('import',{...fixture(),records:{keys:{}}})).status,400);
 assert.equal((await call('import',fixture())).status,200);
 assert.equal((await call('import',fixture())).status,409);
 const {data:s}=await call('state');
 assert.equal(s.plans.length,175);
 assert.equal(s.agent.enabled,false);
 const activity=await call('activity',{date:s.today,name:'Juoksu',sport:'Juoksu',minutes:66,km:10,rpe:7});
 assert.equal(activity.status,200);
 assert.equal((await call('effects',{id:activity.data.id,date:s.today,minutes:66,values:{base:40,tempo:20,speed:1}})).status,200);
 const after=(await call('state')).data;
 assert.equal(after.activities[0].effects.speed,1);
 assert.ok(!JSON.stringify(after).includes(env.SUPABASE_SECRET_KEY));
 assert.equal((await call('brief')).status,401);
 assert.equal((await call('cron',undefined,{authorization:'Bearer '+env.BRIEF_SECRET})).status,401);
 const brief=await call('brief',undefined,{authorization:'Bearer '+env.BRIEF_SECRET});
 assert.equal(brief.data.week.recorded.minutes,66);
 assert.equal(brief.data.effects.metrics.find(m=>m.key==='speed').value,1);
 assert.equal((await call('cron',undefined,{authorization:'Bearer '+env.CRON_SECRET})).status,200);
 b.row.lease_until=new Date(Date.now()+30000).toISOString();
 assert.equal((await call('clearChat',{})).status,409);
 assert.equal((await call('logout',{})).status,200);
 assert.equal((await call('state')).status,401);
});
test('bundle renders sign in, import and private dashboard without the Windows server',async()=>{
 const b=backend();
 await b.call('login',login);await b.call('import',fixture());
 const data=(await b.call('state')).data;
 const bundle=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 for(const [status,body,pattern] of [[401,{},/Kirjaudu sisään/],[200,{needsImport:true},/Tuo päiväkirja/],[200,data,/Viikon tavoitteet/]]){
  const el={},element=id=>el[id]??={innerHTML:'',textContent:'',open:false};
  const context=vm.createContext({document:{getElementById:element,addEventListener(){},body:{classList:{add(){},remove(){}}}},location:{},fetch:async()=>Response.json(body,{status}),setInterval(){},setTimeout(){}});
  vm.runInContext(bundle,context);await new Promise(r=>setImmediate(r));
  assert.match(element('view').innerHTML,pattern);
 }
});
test('credential fields rejected even in a valid diary',()=>{
 const d=fixture();d.records.chat=[{content:'sk-'+'x'.repeat(48)}];
 assert.throws(()=>privateImport(d));
});

import {createECDH,createPublicKey,verify} from 'node:crypto';
import {morning} from '../api/morning.js';
import {diary} from '../lib/diary.mjs';
import {endpoint,ping,pushKey,notifyDevices} from '../lib/push.mjs';
const ec=createECDH('prime256v1');ec.generateKeys();
const runtime={...env,TREENI_JOB_KEY:'x'.repeat(64),VAPID_PRIVATE_KEY:ec.getPrivateKey('base64url')};
test('daily page reads owner information without refresh or any external calls',async()=>{
 const b=backend();
 assert.equal((await b.call('daily')).status,401);
 assert.equal((await b.call('calendarCheck')).status,401);
 await b.call('login',login);await b.call('import',fixture());
 assert.equal((await b.call('daily')).data.periods,null);
 const today=(await b.call('state')).data.today;
 await b.call('activity',{date:today,name:'PK',sport:'Juoksu',minutes:30});
 const before=b.row.revision;
 const {data:brief}=await b.call('daily',undefined,{},runtime);
 assert.equal(brief.garmin.status,'disabled');
 assert.equal(b.row.revision,before);
 const bundle=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const el={},element=id=>el[id]??={innerHTML:'',textContent:'',open:false};
 const context=vm.createContext({document:{getElementById:element,addEventListener(){},body:{classList:{add(){},remove(){}}}},location:{search:'?aamu=1'},fetch:async(url)=>{assert.match(url,/op=daily$/);return Response.json(brief)},setInterval(){},setTimeout(){}});
 vm.runInContext(bundle,context);await new Promise(r=>setImmediate(r));
 assert.match(element('view').innerHTML,/Vuosi sitten/);
 assert.match(element('view').innerHTML,/Kirjattu 1 harjoitus · 30 min/);
 assert.equal((await b.call('subscribe',{endpoint:'https://example.net/'},{},runtime)).status,400);
});
test('calendar check reads only, contains no raw service response or credentials',async()=>{
 const doc=privateImport(fixture()),before=structuredClone(doc);
 const service=diary(doc,{...env,INTERVALS_API_KEY:'fake'},async(url,o)=>{
  assert.match(url,/^https:\/\/intervals\.icu\/api\/v1\/athlete\/0\/events\?oldest=/);
  assert.equal(o.method,undefined);assert.equal(o.redirect,'error');
  return Response.json([{name:'private calendar event'}]);
 });
 assert.deepEqual(await service.checkCalendar(),{events:1});
 assert.deepEqual(doc,before);
});
test('only allow vetted push providers, sign a payload-free push and remove expired subscriptions',async()=>{
 const url='https://web.push.apple.com/Q123';
 for(const bad of ['https://localhost/a','http://web.push.apple.com/a','https://push.apple.com.example.org/x','https://fcm.googleapis.com:8001/x','https://abc@push.apple.com/a'])assert.equal(endpoint(bad),null);
 const r=await ping(url,runtime,async(u,o)=>{
  assert.equal(u,url);assert.equal(o.body,undefined);assert.equal(o.redirect,'error');
  const [head,payload,sig]=o.headers.Authorization.slice(8).split(',')[0].split('.');
  const from=b=>Buffer.from(b,'base64url');
  assert.equal(JSON.parse(from(payload)).aud,new URL(u).origin);
  const pub=from(pushKey(runtime));
  const key=createPublicKey({format:'jwk',key:{kty:'EC',crv:'P-256',x:pub.subarray(1,33).toString('base64url'),y:pub.subarray(33).toString('base64url')}});
  assert.ok(verify('sha256',Buffer.from(head+'.'+payload),{key,dsaEncoding:'ieee-p1363'},from(sig)));
  return new Response(null,{status:201});
 });
 assert.equal(r,201);
 const records={morningDevices:[url]};
 await notifyDevices(records,runtime,async()=>new Response(null,{status:410}));
 assert.equal(records.morningDevices.length,0);
});
test('morning job rejects bad tickets and replays, saves Garmin, never sends secrets to push provider',async()=>{
 const ticket='a'.repeat(64),doc=privateImport(fixture());
 let claims=0,saved=false;
 const run=(body,conf=runtime)=>morning(new Request('https://example.test/api/morning',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),conf,async(url,o)=>{
  if(url.startsWith('https://personal.connectapi.garmin.com/')){
   assert.ok(!o.headers['x-treeni-key']);
   if(o.method==='POST')return new Response('token');
   return Response.json([{activityId:1,startTimeLocal:'2026-12-01T10:00:00',duration:1800}]);
  }
  assert.equal(o.headers['x-treeni-key'],runtime.TREENI_JOB_KEY);
  const request=JSON.parse(o.body);
  if(url.endsWith('_claim'))return Response.json(request.ticket===ticket&&claims++===0?{document:doc,phase:'prepare',revision:2}:null);
  assert.equal(request.claimed,2);
  assert.equal(request.payload.records.activities.g1.minutes,30);
  assert.equal(request.payload.records.morningStatus.synced,true);
  saved=true;return Response.json(true);
 });
 assert.equal((await run({})).status,401);
 assert.equal((await run({ticket},{...runtime,GARMIN_API_KEY:'test'})).status,204);
 assert.ok(saved);
 assert.equal((await run({ticket})).status,403);
});
test('notification phase keeps diary contents and job credentials off the push service',async()=>{
 const doc=privateImport(fixture()),url='https://fcm.googleapis.com/fcm/send/abc';
 doc.records.morningDevices=[url];
 const ticket='a'.repeat(64),requests=[];
 const result=await morning(new Request('https://example.test/api/morning',{method:'POST',
  headers:{'content-type':'application/json'},body:JSON.stringify({ticket})}),runtime,async(target,o)=>{
   requests.push(target);
   if(target===url){
    assert.equal(o.body,undefined);
    assert.ok(!o.headers['x-treeni-key']);
    return new Response(null,{status:201});
   }
   if(target.endsWith('_claim'))return Response.json({document:doc,phase:'notify',revision:4});
   assert.equal(JSON.parse(o.body).payload.records.morningNotification.accepted,1);
   return Response.json(true);
  });
 assert.equal(result.status,204);assert.equal(requests.length,3);
 assert.equal(requests[1],url);
 assert.ok(!JSON.stringify(diary(doc,runtime).view()).includes(url));
});
test('an upstream Garmin failure is recorded without deleting earlier workouts or exposing tokens',async()=>{
 const doc=privateImport(fixture());
 doc.records.activities={g1:{id:'g1',date:'2026-12-01',minutes:30,sport:'running'}};
 const app=diary(doc,{GARMIN_API_KEY:'fake-garmin'},async()=>new Response('fake-garmin',{status:401}));
 await assert.rejects(app.refresh(),/401/);
 const view=app.view();
 assert.equal(view.activities.length,1);assert.match(view.syncError,/401/);
 assert.ok(!JSON.stringify(view).includes('fake-garmin'));
});

const row=(id=1)=>({activityId:id,startTimeLocal:'2026-12-01T10:00:00',duration:1800});
const garminEnv={...runtime,GARMIN_API_KEY:'fake-garmin'};
test('phone button syncs only Garmin, even with the coach and calendar enabled',async()=>{
 const requests=[];
 const b=backend(async(u,o)=>{
  requests.push([o.method,u.pathname]);
  return o.method==='POST'?new Response('test-token'):Response.json([row(42)]);
 });
 const conf={...garminEnv,OPENAI_API_KEY:'sk-fake',INTERVALS_API_KEY:'test'};
 const call=(op,body)=>b.call(op,body,{},conf);
 assert.equal((await call('garminOnly',{})).status,401);
 await call('login',login);await call('import',fixture());
 assert.equal((await call('garminOnly')).status,405);
 assert.equal((await b.call('garminOnly',{},{origin:'https://other.test'},conf)).status,403);
 b.row.document.records.trainerSettings={enabled:true,mode:2};
 b.row.document.records.syncError='Garminin tunnistautuminen epäonnistui (500).';
 const el={},element=id=>el[id]??={innerHTML:'',textContent:'',open:false};
 const handlers={},ops=[];
 const context=vm.createContext({document:{getElementById:element,addEventListener(k,v){handlers[k]=v},body:{classList:{add(){},remove(){}}}},
  location:{search:'?aamu=1'},setInterval(){},setTimeout(){},
  fetch:async(url,init)=>{
   const op=new URL(url,'https://example.test').searchParams.get('op');
   ops.push(op);
   const result=await call(op,init.body?JSON.parse(init.body):undefined);
   return Response.json(result.data,{status:result.status});
  }});
 vm.runInContext(readFileSync(new URL('../public/app.js',import.meta.url),'utf8'),context);
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(ops,['daily']);
 assert.equal(requests.length,0);
 assert.match(element('view').innerHTML,/data-action="garminOnly"/);
 const btn={dataset:{action:'garminOnly'},removeAttribute(){}};
 const click=()=>handlers.click({target:{closest:()=>btn}});
 await click();
 assert.deepEqual(ops,['daily','garminOnly','daily']);
 assert.equal(requests.length,2);
 assert.equal(b.row.document.records.activities.g42.minutes,30);
 assert.equal(b.row.document.records.syncError,'');
 assert.match(element('amSyncStatus').textContent,/Uusia harjoituksia 1/);
 assert.doesNotMatch(element('view').innerHTML,/epäonnistui/);
 await click();
 assert.equal(Object.keys(b.row.document.records.activities).length,1);
 assert.match(element('amSyncStatus').textContent,/Ei uusia/);
 assert.equal(b.row.document.records.trainerSettings.enabled,true);
 assert.equal(b.row.document.records.trainerFailure,undefined);
 assert.equal(b.row.document.records.trainerAdvice,undefined);
 assert.equal(btn.disabled,false);
});
test('Garmin-only sync retains existing data and releases the lease on authentication failure',async()=>{
 const b=backend(async()=>new Response('not public',{status:500,headers:{'cf-ray':'0123456789abcdef-DUB'}}));
 await b.call('login',login);await b.call('import',fixture());
 const d=b.row.document.records;
 d.activities={g1:{id:'g1',sport:'running',date:'2026-12-01',minutes:37}};
 d.sync='2026-12-01T10:00:00Z';
 const result=await b.call('garminOnly',{},{},garminEnv);
 assert.equal(result.status,502);
 assert.match(result.data.error,/tunnistautuminen.*500/);
 assert.match(result.data.error,/0123456789abcdef-DUB/);
 assert.doesNotMatch(result.data.error,/not public|fake-garmin/);
 assert.equal(b.row.document.records.sync,d.sync);
 assert.deepEqual(b.row.document.records.activities,d.activities);
 assert.equal(Date.parse(b.row.lease_until),0);
});
test('malformed provider references never enter the diary or the user-facing message',async()=>{
 const doc=privateImport(fixture());
 const app=diary(doc,garminEnv,async()=>new Response('private body',{status:500,headers:{'cf-ray':'invalid-private-detail'}}));
 await assert.rejects(app.apply('garminOnly',{}),/500/);
 assert.doesNotMatch(JSON.stringify(doc),/private body|invalid-private-detail/);
});
test('a cloud token 500 keeps the last sync, warns on the phone and recovers on manual sync',async()=>{
 let posts=0,broken=true;
 const b=backend(async(u,o)=>{
  if(o.method==='POST'){
   posts++;
   return broken?new Response('private failure details',{status:500}):new Response('test-token');
  }
  return Response.json([row(),row(2)]);
 });
 await b.call('login',login);await b.call('import',fixture());
 const last='2026-01-01T00:00:00Z';
 Object.assign(b.row.document.records,{sync:last,activities:{g1:{id:'g1',date:'2026-12-01',minutes:30,sport:'running',rpe:6}}});
 const run=(op,payload)=>b.call(op,payload,{},garminEnv);
 b.row.document.records.syncError='Palvelu personal.connectapi.garmin.com palautti virheen 500. Tarkista avain ja käyttöoikeudet.';
 const old=(await run('daily')).data.garmin;
 assert.match(old.error,/palvelinvirhe.*500/);
 assert.doesNotMatch(old.error,/avain/);
 const first=await run('refresh',{});
 assert.equal(first.status,200);
 assert.equal(first.data.updated,false);
 assert.match(first.data.warning,/tunnistautuminen.*500/);
 assert.doesNotMatch(first.data.warning,/avain|private failure|fake-garmin/i);
 assert.equal((await run('refresh',{})).data.updated,false);
 assert.equal(posts,1,'background refresh must respect the last attempt');
 const stale=(await run('daily')).data;
 assert.equal(stale.lastGarminSync,last);
 assert.equal(stale.garmin.status,'failed');
 assert.equal(stale.advice,null);
 const el={},element=id=>el[id]??={innerHTML:'',textContent:'',open:false};
 const ctx=vm.createContext({document:{getElementById:element,addEventListener(){},body:{classList:{add(){},remove(){}}}},
  location:{search:'?aamu=1'},fetch:async()=>Response.json(stale),setInterval(){},setTimeout(){}});
 vm.runInContext(readFileSync(new URL('../public/app.js',import.meta.url),'utf8'),ctx);
 await new Promise(resolve=>setImmediate(resolve));
 assert.match(element('view').innerHTML,/Uusimmat treenit voivat puuttua/);
 assert.match(element('view').innerHTML,/Viimeisin onnistunut Garmin-haku/);
 assert.equal((await run('sync',{})).status,502);
 broken=false;
 assert.equal((await run('sync',{})).data.added,1);
 const state=(await run('state')).data;
 assert.equal(state.syncError,'');
 assert.notEqual(state.sync,last);
 assert.equal(state.activities.length,2);
 assert.equal(state.activities.find(a=>a.id==='g1').rpe,6);
});

test('cache survives cloud cold starts, expires early, rejects changed keys, and clears on 401',async()=>{
 const doc=privateImport(fixture());
 const jwt=ttl=>'header.'+Buffer.from(JSON.stringify({exp:Date.now()/1000+ttl})).toString('base64url')+'.test';
 let token=jwt(7200),posts=0,rejected=false;
 const run=(key='fake-garmin')=>diary(doc,{GARMIN_API_KEY:key},async(u,o)=>{
  if(o.method==='POST'){posts++;return new Response(JSON.stringify(token))}
  assert.equal(o.headers.Authorization,'Bearer '+token);
  return rejected?new Response(null,{status:401}):Response.json([row()]);
 }).apply('sync',{});
 await run();await run();
 assert.equal(posts,1);
 assert.ok(doc.records.garminSession);
 assert.ok(!JSON.stringify(doc).includes(token));
 assert.ok(!JSON.stringify(doc).includes('fake-garmin'));
 assert.ok(!JSON.stringify(diary(doc,garminEnv).view()).includes(doc.records.garminSession));
 rejected=true;await assert.rejects(run(),/harjoitushaku.*401/);
 rejected=false;await run();assert.equal(posts,2);
 await run('different');assert.equal(posts,3);
 token=jwt(900);
 await run();await run();assert.equal(posts,5);
});

test('rate limit pauses requests across calls without sharing the provider response',async()=>{
 const doc=privateImport(fixture());
 let calls=0;
 const run=()=>diary(doc,garminEnv,async()=>{
  calls++;
  return Response.json({retryInSeconds:120,message:'sensitive'},{status:429});
 }).apply('sync',{});
 await assert.rejects(run(),/429/);await assert.rejects(run(),/429/);
 assert.equal(calls,1);
 assert.doesNotMatch(doc.records.syncError,/sensitive|avain/);
});

test('retry only the failed activity page, never save a partial download',async()=>{
 const doc=privateImport(fixture());
 let pages=[],posts=0,down=true;
 const run=()=>diary(doc,garminEnv,async(u,o)=>{
  if(o.method==='POST'){posts++;return new Response('test-token')}
  const start=Number(new URL(u).searchParams.get('start'));
  pages.push(start);
  if(!start)return Response.json(Array.from({length:50},(_,i)=>({...row(i+1),startTimeLocal:new Date().toISOString()})));
  if(down||pages.length===2)return new Response('private',{status:500});
  return Response.json([row(51)]);
 }).apply('sync',{});
 await assert.rejects(run(),/harjoitushaku.*500/);
 assert.deepEqual(pages,[0,50,50]);
 assert.equal(posts,1);
 assert.deepEqual(doc.records.activities,{});
 assert.equal(doc.records.sync,undefined);
 down=false;pages=[];
 assert.equal((await run()).added,51);
 assert.deepEqual(pages,[0,50,50]);
 assert.equal(posts,2);
 assert.equal(doc.records.syncError,'');
});

import {packGarmin} from '../lib/garmin-transfer.mjs';
const packetDay=at=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Helsinki'}).format(at);
const packetActivity=(id,date)=>({id,date,time:date+'T06:10:00',sport:'running',minutes:30,km:5,up:21,hr:135,zones:[8,17,5,0,0]});
const transferEnv={...garminEnv,OPENAI_API_KEY:'sk-fake',INTERVALS_API_KEY:'test'};
test('activity check is private and read-only, scoped to a list of completed activities',async()=>{
 let calls=0;
 const date=packetDay(Date.now()),time=date+'T06:10:00';
 const b=backend(null,async(u,o)=>{
  calls++;
  assert.equal(u.pathname,'/api/v1/athlete/0/activities');
  assert.equal(u.searchParams.get('newest'),date);
  assert.doesNotMatch(u.searchParams.get('fields'),/(^|,)name|latlng|description/);
  assert.equal(o.method,'GET');assert.equal(o.redirect,'error');
  assert.equal(o.headers.Authorization,'Basic '+Buffer.from('API_KEY:test').toString('base64'));
  return Response.json([{source:'GARMIN_CONNECT',external_id:'123',start_date_local:time,type:'Run',moving_time:1800,name:'hidden'},{source:'STRAVA'}]);
 });
 const check=()=>b.call('activityCheck',undefined,{},transferEnv);
 assert.equal((await check()).status,401);
 await b.call('login',login);await b.call('import',fixture());
 b.row.document.records.activities.g123={...packetActivity('g123',date),source:'Garmin'};
 const before=structuredClone(b.row);
 assert.deepEqual((await check()).data,{total:2,garmin:1,strava:1,measured:1,matchingIds:1,matchingTimes:1,latest:date});
 assert.deepEqual(before,b.row);
 b.deny();assert.equal((await check()).status,403);assert.equal(calls,1);
});
test('Windows file chooser submits an encrypted packet and redraws saved measurements without calling other services',async()=>{
 const b=backend(),date=packetDay(Date.now());
 await b.call('login',login);await b.call('import',fixture());
 b.row.document.records.syncError='Garminin tunnistautuminen epäonnistui (500).';
 const packet=packGarmin(transferEnv.GARMIN_API_KEY,{g333:{...packetActivity('g333',date),time:date+' 06:10:00'}});
 const el={},element=id=>el[id]??={innerHTML:'',textContent:'',open:false};
 const handlers={},ops=[];
 const context=vm.createContext({document:{getElementById:element,addEventListener(k,v){handlers[k]=v},body:{classList:{add(){},remove(){}}}},
  location:{search:'?aamu=1'},setInterval(){},setTimeout(){},
  fetch:async(url,init)=>{
   const op=new URL(url,'https://example.test').searchParams.get('op');
   ops.push(op);
   const result=await b.call(op,init.body?JSON.parse(init.body):undefined,{},transferEnv);
   return Response.json(result.data,{status:result.status});
  }});
 vm.runInContext(readFileSync(new URL('../public/app.js',import.meta.url),'utf8'),context);
 await new Promise(resolve=>setImmediate(resolve));
 const btn={dataset:{action:'garminTransfer'},removeAttribute(){}};
 const click=()=>handlers.click({target:{closest:()=>btn}});
 element('amPacket').files=[{name:'bad.garminsync',size:5,text:async()=>'other'}];
 await click();assert.deepEqual(ops,['daily']);
 element('amPacket').files=[{name:'Garmin.garminsync',size:packet.length,text:async()=>packet}];
 await click();
 assert.match(element('view').innerHTML,/Garmin Windowsin kautta/);
 assert.match(element('view').innerHTML,/30 min · 5 km · 21 m nousua/);
 assert.match(element('amSyncStatus').textContent,/Lisätty 1/);
 await click();assert.match(element('amSyncStatus').textContent,/Lisätty 0/);
 assert.deepEqual(ops,['daily','garminTransfer','daily','garminTransfer','daily']);
});
test('Windows transfer requires the signed-in owner, POST, same origin and an available diary',async()=>{
 const b=backend(),at=Date.now();
 const packet=packGarmin(garminEnv.GARMIN_API_KEY,{g123:packetActivity('g123',packetDay(at))},at);
 const send=(headers={})=>b.call('garminTransfer',{packet},headers,transferEnv);
 assert.equal((await send()).status,401);
 await b.call('login',login);await b.call('import',fixture());
 assert.equal((await b.call('garminTransfer',undefined,{},transferEnv)).status,405);
 assert.equal((await send({origin:'https://other.test'})).status,403);
 b.row.lease_until=new Date(at+60000).toISOString();
 assert.equal((await send()).status,409);
 b.row.lease_until=new Date(0).toISOString();
 b.deny();
 assert.equal((await send()).status,403);
 assert.deepEqual(b.row.document.records.activities,{});
});

test('wrong-key, expired and modified Garmin packets leave the whole diary intact',async()=>{
 const b=backend(),at=Date.now();
 await b.call('login',login);await b.call('import',fixture());
 b.row.document.records.trainerSettings={enabled:true,mode:2};
 b.row.document.records.activities.g11=packetActivity('g11',packetDay(at));
 const before=structuredClone(b.row.document);
 const make=(key,t)=>packGarmin(key,{g123:packetActivity('g123',packetDay(t))},t);
 const packet=make(garminEnv.GARMIN_API_KEY,at),i=Math.floor(packet.length/2);
 const changed=packet.slice(0,i)+(packet[i]==='X'?'Y':'X')+packet.slice(i+1);
 for(const bad of [make('another-key',at),make(garminEnv.GARMIN_API_KEY,at-31*60000),changed]){
  const res=await b.call('garminTransfer',{packet:bad},{},transferEnv);
  assert.equal(res.status,400);
  assert.ok(!JSON.stringify(res.data).includes(bad));
  assert.doesNotMatch(JSON.stringify(res.data),/fake-garmin|another-key/);
  assert.deepEqual(b.row.document,before);
  assert.equal(Date.parse(b.row.lease_until),0);
 }
});

test('Windows Garmin import adds only missing measurements, preserves cloud edits and direct sync status, and survives replay and direct recovery',async()=>{
 const at=Date.now(),date=packetDay(at),iso=new Date(at).toISOString();
 const incoming={...packetActivity('g123',date),name:'PRIVATE PLACE',trainingNote:'LOCAL NOTES',rpe:10,club:true,latitude:60};
 const existing={...packetActivity('g22',date),time:date+'T01:00:00',name:'Saved activity',source:'Garmin',rpe:4,trainingNote:'cloud note',manualZones:true,zones:[5,20,5,0,0]};
 let requests=0;
 const b=backend(async(u,o)=>{
  requests++;
  return o.method==='POST'?new Response('test-token'):Response.json([
   {activityId:123,startTimeLocal:incoming.time,duration:1800,distance:5000,elevationGain:21,averageHR:135,
    activityType:{typeKey:'running'},activityName:'Direct sync',hrTimeInZone_1:1800}]);
 });
 await b.call('login',login);await b.call('import',fixture());
 const sync=new Date(at-3600000).toISOString(),syncError='Garminin tunnistautuminen epäonnistui (500).';
 Object.assign(b.row.document.records,{sync,syncError,activities:{g22:existing},trainerSettings:{enabled:true,mode:2}});
 const past=new Date(date+'T12:00:00Z');past.setUTCDate(past.getUTCDate()-7);
 const packet=packGarmin(garminEnv.GARMIN_API_KEY,{
  g22:{...existing,rpe:8,zones:[0,0,0,0,30]},g123:incoming,g77:packetActivity('g77',packetDay(past))
 },at);
 assert.doesNotMatch(packet,/PRIVATE PLACE|LOCAL NOTES|fake-garmin/);
 const call=(op,body)=>b.call(op,body,{},transferEnv);
 const first=await call('garminTransfer',{packet});
 assert.equal(first.status,200);
 assert.equal(first.data.added,1);
 assert.equal(first.data.skipped,1);
 assert.equal(first.data.at,iso);
 const d=b.row.document.records;
 assert.deepEqual(d.activities.g22,existing);
 assert.equal(d.activities.g77,undefined);
 assert.equal(d.activities.g123.source,'Garmin');
 assert.deepEqual(d.activities.g123.zones,incoming.zones);
 assert.ok(!d.activities.g123.rpe&&!d.activities.g123.club);
 assert.doesNotMatch(JSON.stringify(d),/PRIVATE PLACE|LOCAL NOTES|latitude|fake-garmin/);
 assert.ok(!JSON.stringify(d).includes(packet));
 const state=(await call('state')).data,brief=(await call('daily')).data;
 assert.equal(state.garminTransfer.at,iso);
 assert.equal(brief.garmin.transfer.at,iso);
 assert.equal(state.sync,sync);
 assert.equal(state.syncError,syncError);
 assert.equal(brief.advice,null);
 assert.equal(brief.week.recorded.count,2);
 assert.equal(brief.week.recorded.minutes,60);
 assert.equal(brief.week.recorded.runKm,10);
 assert.equal(brief.week.recorded.up,42);
 Object.assign(d.activities.g123,{trainingNote:'reviewed',rpe:6,manualZones:true,zones:[10,15,5,0,0]});
 const replay=await call('garminTransfer',{packet});
 assert.equal(replay.status,200);
 assert.equal(replay.data.added,0);
 assert.equal(replay.data.skipped,2);
 assert.equal(requests,0);
 assert.equal(b.row.document.records.trainerFailure,undefined);
 assert.equal(b.row.document.records.trainerAdvice,undefined);
 const recovered=await call('garminOnly',{});
 assert.equal(recovered.status,200);
 assert.equal(recovered.data.added,0);
 assert.equal(requests,2);
 const after=b.row.document.records;
 assert.equal(after.syncError,'');
 assert.equal(Object.keys(after.activities).length,2);
 assert.equal(after.activities.g123.trainingNote,'reviewed');
 assert.equal(after.activities.g123.rpe,6);
 assert.deepEqual(after.activities.g123.zones,[10,15,5,0,0]);
 assert.equal((await call('daily')).data.week.recorded.count,2);
});

const intervalsRun=date=>({id:'i991',source:'GARMIN_CONNECT',stream_types:[],external_id:'123',start_date_local:date+'T06:10:00',
 type:'Run',moving_time:1800,elapsed_time:2100,distance:5120,total_elevation_gain:42,average_heartrate:132});
const tokenFailure=()=>new Response('private Garmin error',{status:500});

test('the dashboard uses a complete backup and keeps partial or failed sync warnings visible',async()=>{
 const bundle=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const run=intervalsRun(packetDay(Date.now()));
 for(const [mode,rows] of [['success',[run]],['partial',[run,{...run,external_id:null}]],['failed',[]]]){
  const doc=privateImport(fixture());
  doc.records.trainerSettings.enabled=true;
  const app=diary(doc,transferEnv,async u=>u.startsWith('https://intervals.icu/')?Response.json(rows):tokenFailure());
  if(mode==='failed')await assert.rejects(app.apply('garminOnly',{}),/500/);
  else await app.apply('garminOnly',{});
  const data=app.view(),el={},element=id=>el[id]??={innerHTML:'',textContent:'',open:false};
  const ctx=vm.createContext({document:{hidden:true,getElementById:element,addEventListener(){},body:{classList:{add(){},remove(){}}}},
   location:{},fetch:async()=>Response.json(data),setInterval(){},setTimeout(){}});
  vm.runInContext(bundle,ctx);await new Promise(r=>setImmediate(r));
  const html=element('view').innerHTML;
  assert.ok(html.includes('Viikon tavoitteet'));
  if(mode==='success'){
   assert.ok(html.includes('Tänään · Toteuma')&&html.includes('Juoksu 30 min'));
   assert.ok(!html.includes('Tallennetut tiedot')&&!html.includes('Suositus odottaa harjoitustietojen'));
  }else{
   assert.ok(html.includes('Tänään · Tallennetut tiedot'));
   assert.ok(html.includes(mode==='partial'?'Osa suorituksista jäi vahvistamatta':'Uusimmat treenit voivat puuttua'));
  }
 }
});

import {mondayOf,diff,plus} from '../lib/training.js';
test('annual comparison separates running, all sports and missing elevation by source',async()=>{
 const today=packetDay(Date.now()),date=plus(today,-1),doc=privateImport(fixture());
 const run={...intervalsRun(date),total_elevation_gain:null};
 const walk={...run,type:'Walk',external_id:'124',start_date_local:date+'T12:15:00'};
 doc.history={source:'Strava',start:plus(today,-430),end:plus(today,-330),days:[
  {date:plus(today,-365-5),minutes:60,count:1,runs:1,km:9,runKm:9,up:60}
 ]};
 const app=diary(doc,transferEnv,async u=>u.startsWith('https://intervals.icu/')?
  Response.json([run,walk,{...run,source:'STRAVA',external_id:'333'}]):tokenFailure());
 await app.apply('garminOnly',{});
 const state=app.view(),c=state.comparison;
 assert.equal(c.current.count,2);assert.equal(c.current.minutes,60);
 assert.equal(c.current.runKm,5.1);assert.equal(c.current.missingUp,true);
 assert.equal(c.yearAgo.runKm,9);
 const handlers={},el={},element=id=>el[id]??={innerHTML:'',textContent:'',open:false};
 const ctx=vm.createContext({document:{hidden:true,getElementById:element,addEventListener(k,v){handlers[k]=v},body:{classList:{add(){},remove(){}}}},
  location:{},fetch:async()=>Response.json(state),setInterval(){},setTimeout(){}});
 vm.runInContext(readFileSync(new URL('../public/app.js',import.meta.url),'utf8'),ctx);
 await new Promise(r=>setImmediate(r));
 await handlers.click({target:{closest:()=>({dataset:{action:'programProgress'},removeAttribute(){}})}});
 const html=element('view').innerHTML.split('class="panel annual-comparison">')[1]?.split('</section>')[0]||'';
 assert.ok(html.includes('Garmin / Intervals.icu')&&html.includes('Strava'));
 assert.ok(html.includes('Osasta nousutietoja')&&html.includes('<span>–</span>')&&html.includes('<span>60 m</span>'));
});

test('an uncertain run needs review and only current owner decisions survive Garmin recovery',async()=>{
 const date=packetDay(Date.now()),run=intervalsRun(date),start=mondayOf(date);
 const index=diff(date,start),plan='s'+(index+1);
 for(const choice of ['confirm','reject','review','changedPlan','changedDate']){
  const doc=privateImport(fixture());
  doc.records.trainerSettings.enabled=true;
  doc.records.start=start;
  doc.program[0].days[index].title='PK1 30min';
  let recovered=false;
  const app=diary(doc,transferEnv,async(u,o)=>{
   if(u.startsWith('https://intervals.icu/'))return Response.json([run]);
   if(u.startsWith('https://api.openai.com/')){
    const body=JSON.parse(o.body),matching=body.text.format.name==='treeni_kohdistus';
    const output=matching?{matches:[{activity:'a0',plan,parts:[0],confidence:'varma',club:'ei',reason:'Sama kesto'}]}:
     {summary:'Testi',days:[{date,title:'Lepo',reason:'Testi',change:'Testi',source:'Palautuminen',action:'lepo',plan:'',part:-1}]};
    return Response.json({output:[{content:[{type:'output_text',text:JSON.stringify(output)}]}]});
   }
   if(!recovered)return tokenFailure();
   if(o.method==='POST')return new Response('test-token');
   return Response.json([{activityId:123,activityName:'Direct sync',duration:1810,distance:5200,
    startTimeLocal:choice==='changedDate'?plus(date,-1)+'T06:10:00':run.start_date_local,activityType:{typeKey:'running'}}]);
  });
  await app.apply('garminOnly',{});
  await app.apply('reassess',{});
  const match=app.view().activities[0].match;
  assert.equal(match.status,'review');
  assert.equal(match.applied,false);
  if(choice!=='review')await app.apply('decide',{id:'g123',at:match.at,choice:choice==='reject'?'reject':'confirm'});
  if(choice==='changedPlan')doc.program[0].days[index].title='PK1 55min';
  recovered=true;
  await app.apply('garminOnly',{});
  const updated=app.view().activities[0];
  assert.equal(updated.name,'Direct sync');
  assert.equal(updated.match?.status,choice==='confirm'?'confirmed':choice==='reject'?'rejected':undefined);
  assert.equal(!!updated.match?.applied,choice==='confirm');
 }
});

test('Intervals.icu fills missing Garmin activities once and preserves owner edits when direct sync returns',async()=>{
 const date=packetDay(Date.now()),run=intervalsRun(date),last='2026-01-01T00:00:00Z';
 const second={...run,id:'i992',external_id:'124',start_date_local:date+'T07:15:00',moving_time:null,elapsed_time:900,distance:2500};
 const calls=[];
 let recovered=false;
 const b=backend(async(u,o)=>{
  if(!recovered)return tokenFailure();
  if(o.method==='POST')return new Response('test-token');
  return Response.json([{activityId:123,startTimeLocal:run.start_date_local,activityType:{typeKey:'running'},
   activityName:'Direct sync',duration:1800,distance:5200,elevationGain:45,averageHR:134,hrTimeInZone_1:1800}]);
 },async(u,o)=>{
  calls.push([o.method,u.pathname]);
  return Response.json([{...run,name:'private route',description:'private comments',rpe:10,club:true},second,
   {...run,id:'i993',source:'STRAVA',external_id:'125',start_date_local:date+'T08:30:00'}]);
 });
 const call=(op,body)=>b.call(op,body,{},transferEnv);
 await call('login',login);await call('import',fixture());
 b.row.document.records.sync=last;
 const first=await call('garminOnly',{});
 assert.equal(first.status,200);
 assert.equal(first.data.source,'Intervals.icu');
 assert.equal(first.data.added,2);
 const saved=b.row.document.records;
 assert.deepEqual(Object.keys(saved.activities).sort(),['g123','g124']);
 const a=saved.activities.g123;
 assert.equal(a.id,'g123');
 assert.equal(a.date,date);
 assert.equal(a.time.replace(' ','T'),run.start_date_local);
 assert.equal(a.sport,'running');
 assert.equal(a.minutes,30);
 assert.equal(a.km,5.12);
 assert.equal(a.up,42);
 assert.equal(a.hr,132);
 assert.equal(saved.activities.g124.minutes,15);
 assert.ok(!a.rpe&&!a.club);
 assert.equal(saved.sync,last);
 assert.match(saved.syncError,/tunnistautuminen.*500/);
 assert.ok(Number.isFinite(Date.parse(saved.intervalsSync.at)));
 const summary=(await call('daily')).data;
 assert.equal(summary.garmin.intervals.at,saved.intervalsSync.at);
 assert.equal(summary.lastGarminSync,last);
 assert.equal(summary.week.recorded.count,2);
 assert.equal(summary.week.recorded.minutes,45);
 assert.equal(summary.week.recorded.runKm,7.6);
 assert.doesNotMatch(JSON.stringify([first.data,saved,summary]),/private route|private comments|private Garmin error|fake-garmin/);

 const edits={id:'g123',trainingNote:'reviewed by owner',rpe:6,club:true,zones:[10,15,5,0,0]};
 assert.equal((await call('activity',edits)).status,200);
 const checkEdits=()=>{
  const rows=b.row.document.records.activities;
  assert.deepEqual(Object.keys(rows).sort(),['g123','g124']);
  for(const [key,value] of Object.entries(edits))assert.deepEqual(rows.g123[key],value);
  assert.equal(rows.g123.manualZones,true);
 };
 const replay=await call('garminOnly',{});
 assert.equal(replay.status,200);
 assert.equal(replay.data.added,0);
 checkEdits();
 recovered=true;
 const direct=await call('garminOnly',{});
 assert.equal(direct.status,200);
 assert.equal(direct.data.added,0);
 checkEdits();
 const after=b.row.document.records;
 assert.equal(after.syncError,'');
 assert.notEqual(after.sync,last);
 assert.equal(after.activities.g123.km,5.2);
 assert.equal(after.activities.g123.up,45);
 assert.equal(after.activities.g123.hr,134);
 assert.equal((await call('daily')).data.week.recorded.count,2);
 assert.deepEqual(calls,Array(2).fill(['GET','/api/v1/athlete/0/activities']));
});

test('empty, restricted and failed Intervals.icu reads preserve the Garmin failure and previous measurements',async()=>{
 const date=packetDay(Date.now()),run=intervalsRun(date),last='2026-01-01T00:00:00Z';
 const cases=[
  ()=>Response.json([]),
  ()=>Response.json([{...run,source:'STRAVA'}]),
  ()=>Response.json([{...run,external_id:'0'},{...run,external_id:'i123'}]),
  ()=>Response.json([{id:run.id,source:run.source,start_date_local:run.start_date_local,external_id:run.external_id}]),
  ()=>new Response('private provider details',{status:403}),
  ()=>Response.json({error:'private provider details'}),
  ()=>{throw Error('private provider details')}
 ];
 for(const response of cases){
  let attempts=0;
  const b=backend(tokenFailure,async()=>{attempts++;return response()});
  await b.call('login',login);await b.call('import',fixture());
  const activities={g11:{...packetActivity('g11',date),source:'Garmin',rpe:4}};
  Object.assign(b.row.document.records,{sync:last,activities});
  const result=await b.call('garminOnly',{},{},transferEnv);
  assert.equal(attempts,1);
  assert.equal(result.status,502);
  assert.match(result.data.error,/tunnistautuminen.*500/);
  const saved=b.row.document.records;
  assert.match(saved.syncError,/tunnistautuminen.*500/);
  assert.equal(saved.sync,last);
  assert.ok(!saved.intervalsSync?.at);
  assert.deepEqual(saved.activities,activities);
  assert.doesNotMatch(JSON.stringify([result.data,saved]),/private provider details|private Garmin error|fake-garmin/);
  assert.equal(Date.parse(b.row.lease_until),0);
 }
});

test('scheduled morning preparation persists a successful Intervals.icu fallback separately from direct Garmin sync',async()=>{
 const ticket='a'.repeat(64),doc=privateImport(fixture()),run=intervalsRun(packetDay(Date.now()));
 const request=new Request('https://example.test/api/morning',{method:'POST',
  headers:{'content-type':'application/json'},body:JSON.stringify({ticket})});
 const reads=[];
 let saved;
 const response=await morning(request,transferEnv,async(url,o)=>{
  const u=new URL(url);
  if(u.origin===env.SUPABASE_URL){
   if(u.pathname.endsWith('_claim'))return Response.json({document:doc,phase:'prepare',revision:7});
   assert.ok(u.pathname.endsWith('_finish'));
   const body=JSON.parse(o.body);
   assert.equal(body.claimed,7);
   saved=body.payload.records;
   return Response.json(true);
  }
  reads.push([o.method,u.origin,u.pathname]);
  assert.ok(!o.headers['x-treeni-key']);
  if(u.origin==='https://personal.connectapi.garmin.com')return tokenFailure();
  assert.equal(o.headers.Authorization,'Basic '+Buffer.from('API_KEY:test').toString('base64'));
  return Response.json([run]);
 });
 assert.equal(response.status,204);
 assert.equal(reads.length,2);
 assert.deepEqual(reads[1],['GET','https://intervals.icu','/api/v1/athlete/0/activities']);
 assert.equal(saved.activities.g123.minutes,30);
 assert.ok(!saved.sync);
 assert.match(saved.syncError,/tunnistautuminen.*500/);
 assert.ok(Number.isFinite(Date.parse(saved.intervalsSync.at)));
 assert.equal(saved.morningStatus.synced,true);
 assert.equal(saved.morningStatus.source,'Intervals.icu');
});

test('active app uses the alternate feed during cooldown and shows the right source through a refresh failure',async()=>{
 const date=packetDay(Date.now()),activity=intervalsRun(date);
 let direct=0,reads=0,down=false;
 const b=backend(async()=>{direct++;return tokenFailure()},async()=>{
  reads++;
  return down?new Response('private failure',{status:429,headers:{'retry-after':'1800'}}):Response.json([activity]);
 });
 const call=(op,body)=>b.call(op,body,{},transferEnv);
 await call('login',login);await call('import',fixture());
 assert.equal((await call('refresh',{})).data.source,'Intervals.icu');
 assert.equal((await call('daily')).data.garmin.status,'intervals');
 const el={},element=id=>el[id]??={innerHTML:'',textContent:'',open:false};
 const handlers={},ops=[];
 const ctx=vm.createContext({document:{getElementById:element,addEventListener(k,v){handlers[k]=v},body:{classList:{add(){},remove(){}}}},
  location:{search:'?aamu=1'},setInterval(){},setTimeout(){},
  fetch:async(url,init)=>{
   const op=new URL(url,'https://example.test').searchParams.get('op');
   ops.push(op);const res=await call(op,init.body?JSON.parse(init.body):undefined);
   return Response.json(res.data,{status:res.status});
  }});
 vm.runInContext(readFileSync(new URL('../public/app.js',import.meta.url),'utf8'),ctx);
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(ops,['daily']);
 assert.match(element('view').innerHTML,/Garmin Intervals.icu-palvelun kautta/);
 assert.match(element('view').innerHTML,/5,12 km · 42 m nousua/);
 const btn={dataset:{action:'activityCheck'},removeAttribute(){}};
 await handlers.click({target:{closest:()=>btn}});
 assert.match(element('amActivityCheck').textContent,/Sama tunniste 1, sama aloitusaika 1/);
 assert.deepEqual(ops,['daily','activityCheck']);
 const age=()=>{b.row.document.records.garminAttempt=new Date(Date.now()-16*60000).toISOString()};
 await call('refresh',{});
 assert.equal(reads,2);
 age();await call('refresh',{});
 assert.equal(direct,1);assert.equal(reads,3);
 down=true;age();
 assert.equal((await call('refresh',{})).data.updated,false);
 const failed=(await call('daily')).data;
 assert.equal(failed.garmin.status,'failed');
 assert.match(failed.garmin.intervalsError,/429/);
 assert.equal(failed.week.recorded.count,1);
 assert.doesNotMatch(JSON.stringify(failed),/private failure/);
 assert.equal((await call('garminOnly',{})).status,502);
 assert.equal(reads,4,'respect the alternate service retry-after');
});

test('backup does not override Garmin or manual workouts, flag skipped rows and missing elevation',async()=>{
 const today=packetDay(Date.now()),a=intervalsRun(today);
 const existing={...packetActivity('g123',today),source:'Garmin',rpe:8,trainingNote:'keep',minutes:37};
 const manual={...packetActivity('own',today),source:'Oma',time:today+' 10:15:00'};
 const doc=privateImport(fixture());doc.records.activities={g123:existing,own:manual};
 const app=diary(doc,transferEnv,async u=>u.startsWith('https://intervals.icu/')?Response.json([
  a,{...a,external_id:'124',start_date_local:today+'T10:15:00'},
  {...a,external_id:'125',start_date_local:today+'T12:15:00',total_elevation_gain:null,device_name:'Garmin Enduro 3'},
  {...a,external_id:'126',start_date_local:today+'T13:15:00',distance:null},
  {...a,external_id:'127',start_date_local:today+'T24:61:00'},
  {...a,external_id:'128',start_date_local:'2001-01-01T10:10:00'}
 ]):tokenFailure());
 const result=await app.apply('garminOnly',{});
 assert.equal(result.added,1);assert.equal(result.partial,true);
 assert.equal(doc.records.intervalsSync.skipped,3);
 assert.equal(doc.records.activities.g125.up,null);
 assert.match(doc.records.activities.g125.name,/Garmin Enduro 3/);
 assert.deepEqual(doc.records.activities.g123,existing);
 assert.deepEqual(doc.records.activities.own,manual);
 assert.equal(app.view().agent.advice,null);
});

test('strength entries are private, accept decimal commas and survive refresh and corrections',async()=>{
 const b=backend(),{call}=b;
 const entry={name:'Testinosto',kg:'82,25'};
 assert.equal((await call('personalBest',entry)).status,401);
 await call('login',login);await call('import',fixture());
 assert.deepEqual((await call('state')).data.personalBests,[]);
 for(const kg of ['0','-3','1,234','xx','Infinity','42 kg',true,[]]){
  assert.equal((await call('personalBest',{...entry,kg})).status,400);
 }
 assert.equal((await call('personalBest',{...entry,date:'2021-02-29'})).status,400);
 assert.equal((await call('personalBest',{...entry,date:'2999-01-01'})).status,400);
 const saved=await call('personalBest',entry);
 assert.equal(saved.status,200);
 const previous=saved.data.personalBests[0];
 assert.equal(previous.kg,82.25);assert.equal(previous.date,'');
 assert.equal((await call('personalBest',{name:' testinosto ',kg:82.25})).status,400);
 await call('personalBest',{...entry,kg:90,date:'2021-12-01'});
 await call('refresh',{});
 const {personalBests,activities}= (await call('state')).data;
 assert.equal(personalBests.length,2);
 assert.equal(activities.length,0);
 assert.ok(!JSON.stringify((await call('daily')).data).includes(entry.name));
 const edit={...entry,id:previous.id,previous,kg:83};
 assert.equal((await call('personalBest',edit)).status,200);
 assert.equal((await call('personalBest',edit)).status,400);
 assert.equal((await call('personalBest',{id:previous.id,previous:{...previous,kg:83},remove:true})).data.personalBests.length,1);
 assert.equal((await call('state')).data.personalBests[0].kg,90);
 assert.equal(privateImport(b.row.document).records.personalBests[0].kg,90);
});
test('records page shows the top lift per exercise, escapes labels and uses only runs for running records',async()=>{
 const {call}=backend();await call('login',login);await call('import',fixture());
 await call('personalBest',{name:'Testiliike <b>',kg:'42,5'});
 await call('personalBest',{name:'testiliike <b>',kg:'39'});
 const data=(await call('state')).data;
 data.activities=[{id:'a',sport:'running',km:12,minutes:60,up:89,date:data.today},{id:'b',sport:'cycling',km:78,minutes:120,up:300,date:data.today}];
 const bundle=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const el={},element=id=>el[id]??={innerHTML:'',textContent:'',open:false};
 const context=vm.createContext({document:{getElementById:element,addEventListener(){},body:{classList:{add(){},remove(){}}}},location:{search:'?ennatykset=1'},fetch:async()=>Response.json(data),setInterval(){},setTimeout(){}});
 vm.runInContext(bundle,context);await new Promise(r=>setImmediate(r));
 const html=element('view').innerHTML;
 assert.match(html,/Omat ennätykset/);assert.match(html,/42,5 /);assert.match(html,/Testiliike &lt;b&gt;/);
 assert.equal(html.match(/class="pb-lift"/g)?.length,1);assert.match(html,/12 km/);assert.doesNotMatch(html,/78 km/);
 assert.match(html,/Viikon kokonaistreeniaika/);
 assert.match(html,/Kuluva viikko · ennätys.*2 treeniä.*<b>3 h<\/b>/);
 assert.equal(html.match(/data-action="weekly:/g)?.length,1);
 assert.ok(html.includes('data-action="weekly:'+mondayOf(data.today)+'"'));
});
test('weekly records add all logged sports across New Year and start a new week on Monday',()=>{
 const src=readFileSync(new URL('../lib/bests-view.js',import.meta.url),'utf8');
 const times=vm.runInNewContext(src+'\nloggedWeekTimes',{mondayOf});
 const today='2026-01-05';
 const entries=[
  {date:today,minutes:120},{date:'2026-01-04',sport:'running',minutes:60.25},
  {date:'2025-12-29',sport:'strength',minutes:40.25},{date:'2026-01-04',sport:'skiing',minutes:20},
  {date:'2026-01-06',minutes:999},{date:today,minutes:-20},{date:today,minutes:Infinity}
 ];
 const {best,current}=times(entries,today);
 assert.deepEqual({...best},{from:'2025-12-29',minutes:120.5,count:3});
 assert.deepEqual({...current},{from:today,minutes:120,count:1});
 const tie=times([...entries,{date:today,minutes:0.5}].reverse(),today);
 assert.equal(tie.best,tie.current);
 assert.equal(times([],today).best,null);
 assert.equal(times([],today).current.minutes,0);
});

test('reviewing the diary does not refresh, and only saves of effects and activity defer coaching',async()=>{
 const b=backend();
 await b.call('login',login);await b.call('import',fixture());
 const data=(await b.call('state')).data;
 data.agent.enabled=true;
 const el={},element=id=>el[id]??={innerHTML:'',textContent:'',open:false};
 const sent=[];
 const context=vm.createContext({document:{getElementById:element,addEventListener(){},body:{classList:{add(){},remove(){}}}},
  location:{search:'?review=1'},setInterval(){},setTimeout(){},
  fetch:async(url,init)=>{
   sent.push([url,init.body?JSON.parse(init.body).deferCoach:null]);
   return Response.json(data);
  }});
 const bundle=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 vm.runInContext(bundle.replace('(() => {','').replace(/\}\)\(\);\s*$/,''),context);
 await new Promise(r=>setImmediate(r));
 assert.match(element('view').innerHTML,/Tarkistustila/);
 assert.deepEqual(sent,[['/api/treeni?op=state',null]]);
 for(const op of ['effects','activity','part'])await vm.runInContext("api('"+op+"',{})",context);
 assert.deepEqual(sent.slice(1).map(pair=>pair[1]),[true,true,undefined]);
});
