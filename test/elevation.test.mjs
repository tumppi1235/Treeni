import test from 'node:test';
import assert from 'node:assert/strict';
import {detectHills,describeHills} from '../lib/hills.mjs';
import {handle} from '../api/treeni.js';
import {readElevationProfile} from '../lib/intervals.mjs';

const day='2026-12-16';
const run={id:'g123',source:'Garmin',sport:'running',minutes:4,km:.48,up:30,date:day,time:day+'T10:00:00',effects:{hill:0}};
const row={id:'i456',external_id:'123',source:'GARMIN_CONNECT',start_date_local:run.time,stream_types:['time','altitude','distance','moving','heartrate','latlng']};
function series(){
 const time=Array.from({length:241},(_,i)=>i);
 return {time,altitude:time.map(t=>100+15-Math.abs(t%120-60)/4),
  distance:time.map(t=>2*t),moving:time.map(()=>true),heartrate:time.map(t=>t<120?150:160)};
}
const providerData=s=>Object.entries(s).map(([type,data])=>({type,data}));
test('detail segments use the same estimate, grade, moving pace and time-weighted heart rate',()=>{
 const s=series(),before=structuredClone(s),data=describeHills(s);
 assert.deepEqual(s,before);
 assert.deepEqual(data.summary,detectHills(s));
 assert.deepEqual(data.summary,{seconds:120,climbs:2,gain:30});
 assert.equal(data.duration,240);
 assert.deepEqual(data.points[0],[0,0]);
 assert.deepEqual(data.segments[0],{start:0,end:60,seconds:60,movingSeconds:60,gain:15,distance:120,grade:12.5,pace:500,hr:150});
 assert.deepEqual(data.segments[1],{start:120,end:180,seconds:60,movingSeconds:60,gain:15,distance:120,grade:12.5,pace:500,hr:160});
 for(const seg of data.segments){
  assert.ok(data.points.some(([t])=>t===seg.start));
  assert.ok(data.points.some(([t])=>t===seg.end));
 }
});
test('single climb or insufficient samples do not imply confirmed hill work; missing HR remains unknown',()=>{
 const s=series(),single=Object.fromEntries(Object.entries(s).map(([k,v])=>[k,v.slice(0,100)]));
 assert.deepEqual(describeHills(single).summary,{seconds:0,climbs:0,gain:0});
 assert.deepEqual(describeHills(single).segments,[]);
 for(const hr of [undefined,[],s.heartrate.map(()=>null),s.heartrate.map((h,i)=>i%2===0?h:0)]){
  const res=describeHills({...s,heartrate:hr});
  assert.deepEqual(res.summary,detectHills(s));
  assert.ok(res.segments.every(seg=>seg.hr===null));
 }
 assert.equal(describeHills({...s,distance:[]}),null);
});
test('pauses/gaps are excluded from moving metrics, downsampling preserves climbs and bounds points',()=>{
 const t=Array.from({length:24001},(_,i)=>i);
 const s={time:t,altitude:t.map(t=>100+15-Math.abs(t%120-60)/4),distance:t.map(t=>2*t),moving:t.map(()=>true)};
 const d=describeHills(s);
 assert.deepEqual(d.summary,detectHills(s));
 assert.ok(d.points.length<=1002+2*d.segments.length);
 assert.ok(d.segments.every(seg=>d.points.some(([t])=>seg.start===t)&&d.points.some(([t])=>seg.end===t)));
 const p=series();
 // Insert a 120-second recording gap during the first ascent, with no change in
 // the underlying measurement arrays. The detector must not count that gap.
 p.time=p.time.map((t,i)=>t+(i>=30?120:0));
 const result=describeHills(p);
 assert.deepEqual(result.summary,detectHills(p));
 assert.ok(result.segments[0].end-result.segments[0].start>result.segments[0].movingSeconds);
 assert.equal(result.segments[0].pace,500);
 assert.ok(result.points.some(([t,h,gap])=>t===150&&gap===true));
});
test('fetches single date and only matched Garmin recording, filters GPS and other sensitive channels',async()=>{
 const urls=[];
 const data=await readElevationProfile(run,'test-only-key',async(url,o)=>{
  const u=new URL(url);urls.push(u);
  assert.equal(o.method,'GET');assert.equal(o.cache,'no-store');assert.equal(o.redirect,'error');
  if(u.pathname.endsWith('/activities'))return Response.json([{...row,id:'i789',source:'STRAVA'},row,{...row,external_id:'999'}]);
  assert.equal(u.pathname,'/api/v1/activity/i456/streams.json');
  assert.equal(u.searchParams.get('types'),'time,altitude,distance,moving,heartrate');
  return Response.json(providerData({...series(),latlng:[[61,25]],temp:[12],watts:[300]}));
 });
 assert.equal(urls[0].searchParams.get('oldest'),day);
 assert.equal(urls[0].searchParams.get('newest'),day);
 assert.ok(urls.every(u=>!/latlng|test-only-key|temp|watts/.test(u.href)));
 assert.deepEqual(data,describeHills(series()));
 assert.doesNotMatch(JSON.stringify(data),/i456|g123|2026-12|latlng|test-only-key|heartrate/);
});
test('missing or ambiguous matches and provider failures are sanitized',async()=>{
 for(const rows of [[],[{...row,source:'STRAVA'}],[{...row,start_date_local:'2026-12-15T10:00:00'}],[row,{...row,id:'i789'}]]){
  await assert.rejects(readElevationProfile(run,'test',async u=>{
   assert.match(u,/\/activities\?/);return Response.json(rows);
  }),e=>e.status===404);
 }
 for(const [response,status] of [
  [()=>new Response('private provider text',{status:429}),429],
  [()=>new Response('private provider text',{status:503}),502],
  [()=>new Response('invalid',{headers:{'content-length':'6000001'}}),422],
  [()=>new Response('invalid'),422],
  [()=>Response.json(providerData({...series(),distance:[]})),422]
 ]){
  await assert.rejects(readElevationProfile(run,'test',async u=>u.includes('/activities?')?Response.json([row]):response()),
   e=>e.status===status&&!e.message.includes('private provider text'));
 }
 await assert.rejects(readElevationProfile({...run,source:'Oma'},'test',async()=>assert.fail('provider called')),e=>e.status===404);
});
test('elevation endpoint requires authenticated owner and saved Garmin ID; no write, no coach, no caching',async()=>{
 const env={SUPABASE_URL:'https://test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'test',INTERVALS_API_KEY:'synthetic'};
 const doc={records:{activities:{[run.id]:run},trainerSettings:{enabled:true}}};
 const saved=structuredClone(doc);
 let permission=true,providerCalls=0;
 const token='header.'+Buffer.from(JSON.stringify({exp:Date.now()/1000+3600})).toString('base64url')+'.test';
 const net=async(url,o)=>{
  const u=new URL(url);
  assert.notEqual(o.method,'PATCH');
  if(u.origin===env.SUPABASE_URL){
   assert.equal(o.headers.Authorization,'Bearer '+token);
   return Response.json(permission?[{document:doc,revision:7}]:[]);
  }
  assert.equal(u.origin,'https://intervals.icu');providerCalls++;
  return u.pathname.endsWith('/activities')?Response.json([row]):Response.json(providerData(series()));
 };
 const call=(id,cookie=true,origin='https://test.local',method='POST')=>handle(new Request('https://test.local/api/treeni?op=elevationProfile',{
  method,headers:{'content-type':'application/json',origin,...(cookie?{cookie:'__Host-treeni-a='+token}:{})},...(method==='POST'?{body:JSON.stringify({id})}:{})}),env,net);
 assert.equal((await call(run.id,false)).status,401);
 assert.equal((await call(run.id,true,'https://other.test')).status,403);
 assert.equal((await call(run.id,true,'https://test.local','GET')).status,405);
 permission=false;
 assert.equal((await call(run.id)).status,403);
 permission=true;
 for(const id of ['i456','g999','__proto__',null])assert.equal((await call(id)).status,404);
 assert.equal(providerCalls,0);
 const res=await call(run.id);
 assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'private, no-store');
 assert.equal((await res.json()).summary.climbs,2);
 assert.equal(providerCalls,2);
 assert.deepEqual(doc,saved); // manual zero and other data unchanged
});

test('profile renders estimate labels, highlights and an accessible scrubber; selection tracks cursor',async()=>{
 const {readFileSync}=await import('node:fs'),vm=await import('node:vm');
 const element=()=>({value:0,textContent:'',attributes:{},events:{},classes:new Set(),
  setAttribute(k,v){this.attributes[k]=v},addEventListener(k,f){this.events[k]=f},
  classList:{add(){},remove(){}}});
 const data=describeHills(series());
 const slider=element(),readout=element(),cursor=element(),dot=element(),svg=element();
 svg.querySelector=s=>s==='.elev-cursor'?cursor:dot;
 const buttons=data.segments.map(element),bands=data.segments.map(element);
 const root={querySelector:s=>({'.elev-chart':svg,'#elevationSlider':slider,'#elevationCursor':readout})[s],
  querySelectorAll:s=>s==='[data-elev-climb]'?buttons:bands};
 const ctx=vm.createContext({E:x=>String(x),Intl,data,a:run,root});
 vm.runInContext(readFileSync(new URL('../lib/elevation-view.js',import.meta.url),'utf8')+
  '\n this.html=elevationMarkup(a,data);attachElevation(root,data);',ctx);
 assert.match(ctx.html,/Arvio ei vahvista suunniteltuja mäkivetoja/);
 assert.match(ctx.html,/Oma mäkityön kirjauksesi säilyy ensisijaisena/);
 assert.match(ctx.html,/Keskikaltevuus/);assert.match(ctx.html,/12,5 %/);
 assert.match(ctx.html,/8:20 min\/km/);assert.match(ctx.html,/150 bpm/);
 assert.match(ctx.html,/type="range"/);
 assert.equal((ctx.html.match(/data-elev-band=/g)||[]).length,2);
 buttons[1].events.click();
 assert.equal(buttons[1].attributes['aria-pressed'],'true');
 assert.match(readout.textContent,/Nousu 2/);
 slider.value=data.points.length-1;slider.events.input();
 assert.equal(buttons[1].attributes['aria-pressed'],'false');
 assert.match(readout.textContent,/4:00/);
});
