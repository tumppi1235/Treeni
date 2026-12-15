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
function backend(){
 let row={document:null,revision:0,lease_until:new Date(0).toISOString()},cookies='',claim='owner';
 const token='header.'+Buffer.from(JSON.stringify({exp:Date.now()/1000+3600})).toString('base64url')+'.test';
 const net=async(url,o)=>{
  const u=new URL(url);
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
