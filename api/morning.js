import {diary} from '../lib/diary.mjs';
import {notifyDevices} from '../lib/push.mjs';

// Each ticket is issued by Supabase for one time slot and consumed by the first
// successful claim. The production key stays between Vercel and the database.
export async function morning(request,env=process.env,network=fetch){
 const done=status=>new Response(null,{status,headers:{'Cache-Control':'private, no-store'}});
 if(request.method!=='POST')return done(405);
 if(!/^application\/json\b/i.test(request.headers.get('content-type')||''))return done(415);
 const {ticket}=await request.json().catch(()=>null)||{};
 if(typeof ticket!=='string'||!/^[0-9a-f]{64}$/.test(ticket))return done(401);
 const base=env.SUPABASE_URL?.replace(/\/$/,'');
 const key=env.SUPABASE_PUBLISHABLE_KEY||env.SUPABASE_ANON_KEY;
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(base)||!key||!env.TREENI_JOB_KEY||env.TREENI_JOB_KEY.length<32)return done(503);
 async function rpc(name,args){
  const res=await network(base+'/rest/v1/rpc/treeni_morning_'+name,{method:'POST',
   headers:{apikey:key,'x-treeni-key':env.TREENI_JOB_KEY,'Content-Type':'application/json'},
   body:JSON.stringify({ticket,...args}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(14000)});
  if(!res.ok)throw Error('Database operation failed');
  return res.json();
 }
 try{
  const row=await rpc('claim',{});
  if(!row?.document)return done(403);
  const {document:doc,phase,revision}=row;
  const records=doc.records;
  if(phase==='notify'){
   const report=await notifyDevices(records,env,network);
   records.morningNotification={...report,at:new Date().toISOString()};
  }else{
   const app=diary(doc,env,network);
   let failed=false;
   try{await app.refresh();await app.finish()}catch{failed=true}
   const state=app.view();
   const synced=!failed&&(state.usingIntervals?!state.intervalsSync.skipped:
    !!state.services.GARMIN_API_KEY&&!state.syncError&&!!state.sync);
   records.morningStatus={at:new Date().toISOString(),phase,
    synced,source:state.usingIntervals?'Intervals.icu':synced?'Garmin':null,
    coached:!!state.agent.advice,failed:failed||!!state.syncError&&!synced||!!state.agent.error};
  }
  const ok=await rpc('finish',{claimed:revision,payload:doc});
  return done(ok?204:409);
 }catch{return done(502)}
}
export default {fetch:request=>morning(request)};
