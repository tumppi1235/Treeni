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
