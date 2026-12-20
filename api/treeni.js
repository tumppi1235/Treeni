import {connection,Problem,fail} from '../lib/store.mjs';
import {privateImport} from '../lib/import.mjs';
import {diary} from '../lib/diary.mjs';
import {summary} from '../lib/summary.mjs';
import {GarminError} from '../lib/garmin.mjs';
import {activityCheck,readActivities,readElevationProfile,ElevationProfileError} from '../lib/intervals.mjs';

const readOnly=new Set(['state','brief','cron','daily','calendarCheck']);
readOnly.add('activityCheck');
const writes=new Set(['login','logout','import','refresh','sync','analysis','chat','clearChat','effects','trainer','reassess','decide','part','clubChoice','activity','start','approve','sendOne','sendAll','sendChanged','latestAnalysis','exportProgram','race','ai','withdraw']);
writes.add('personalBest');
writes.add('subscribe');
writes.add('unsubscribe');
writes.add('garminOnly');
writes.add('garminTransfer');
// POST keeps the private activity ID out of URL/access logs; this is a read.
const privateReads=new Set(['elevationProfile']);
export async function handle(request,env=process.env,network=fetch){
 const h=new Headers({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
 const send=(data,status=200)=>Response.json(data,{headers:h,status});
 try{
  const url=new URL(request.url),op=url.searchParams.get('op');
  if(!readOnly.has(op)&&!writes.has(op)&&!privateReads.has(op))fail(404,'Tuntematon toiminto.');
  if(request.method!==(readOnly.has(op)?'GET':'POST'))fail(405,'Virheellinen pyyntö.');
  if(request.headers.get('origin')&&request.headers.get('origin')!==url.origin)fail(403,'Tarkista osoite.');
  let b={};
  if(request.method==='POST'){
   if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))fail(415,'Lähetä JSON-tiedot.');
   const raw=await request.text();
   if(Buffer.byteLength(raw)>(op==='import'?3500000:op==='garminTransfer'?251000:20000))fail(413,'Liian suuri pyyntö.');
   try{b=JSON.parse(raw)}catch{fail(400,'Virheellinen JSON.')}
   if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'Virheellinen pyyntö.');
  }
  const store=connection(request,h,env,network);
  if(op==='logout'){await store.logout();return send({ok:true})}
  const row=await store.open(op,b);
  if(op==='login')return send({ok:true});
  if(op==='import'){
   if(row.document!==null)fail(409,'Päiväkirja on jo tuotu. Aiemmat tiedot säilytettiin.');
   let doc;try{doc=privateImport(b)}catch(e){fail(400,e.message)}
   const s=diary(doc,env).view();
   if(s.plans.length!==175)fail(400,'Ohjelman pituus ei täsmää.');
   await store.save(row,doc);
   return send({ok:true,activities:s.activities.length});
  }
  if(!row.document){
   if(op==='state')return send({needsImport:true});
   fail(409,'Tuo ohjelmat ja päiväkirja ensin.');
  }
  if(op==='elevationProfile'){
   const activities=row.document.records.activities||{};
   if(typeof b.id!=='string'||!/^g[1-9]\d{0,19}$/.test(b.id)||!Object.hasOwn(activities,b.id)||activities[b.id]?.id!==b.id)
    fail(404,'Harjoitusta ei löytynyt päiväkirjasta.');
   if(row.document.records.intervalsRetryAt>Date.now())fail(429,'Intervals.icu rajoitti hakuja. Yritä myöhemmin uudelleen.');
   try{return send(await readElevationProfile(activities[b.id],env.INTERVALS_API_KEY,network))}
   catch(e){if(e instanceof ElevationProfileError)fail(e.status,e.message);fail(502,'Korkeusprofiilin haku epäonnistui.')}
  }
  const app=diary(row.document,env,network);
  if(op==='activityCheck'){
   const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Helsinki'}).format(new Date());
   try{return send(activityCheck(await readActivities(env.INTERVALS_API_KEY,day,network),row.document.records.activities||{}))}
   catch(e){fail(502,e.name==='Error'?e.message:'Suoritusten tarkistus epäonnistui.')}
  }
  if(op==='calendarCheck'){
   try{return send(await app.checkCalendar())}
   catch(e){fail(502,e.name==='Error'?e.message:'Kalenterin luku ei onnistunut.')}
  }
  if(op==='state')return send(app.view());
  if(op==='brief'||op==='daily')return send(summary(app.view()));
  if((op==='refresh'||op==='cron')&&!env.GARMIN_API_KEY&&!row.document.records.trainerSettings?.enabled)return send({ok:true,updated:false});
  // Claim the revision before a Garmin refresh, AI call or calendar write.
  await store.lock(row);
  let result,error;
  try{
   if(op==='refresh'||op==='cron'){
    result=await app.refresh()||{ok:true,updated:true};
   }else result=await app.apply(op,b);
   if(op!=='garminOnly'&&op!=='garminTransfer')await app.finish();
  }catch(e){error=e}
  // Preserve partial calendar acknowledgements and coach failures, even on errors.
  try{await store.save(row,row.document)}catch(e){
   await store.unlock(row).catch(()=>{});
   throw e;
  }
  if(error){
   if(error instanceof GarminError){
    if(op==='refresh')return send({ok:false,updated:false,garmin:'failed',warning:error.message});
    fail(error.status,error.message);
   }
   if(error.name!=='Error')throw error;
   fail(400,error.message);
  }
  return send(result);
 }catch(e){
  if(e instanceof Problem)return send({error:e.message},e.status);
  return send({error:'Pyyntö epäonnistui. Tarkista palvelun asetukset.'},500);
 }
}
export default {fetch:request=>handle(request)};
