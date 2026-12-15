import {timingSafeEqual} from 'node:crypto';

export class Problem extends Error {
 constructor(status,message){super(message);this.status=status}
}
export const fail=(status,message)=>{throw new Problem(status,message)};
const sessionNames=['__Host-treeni-a','__Host-treeni-r'];
function readCookie(request,name){
 const pair=(request.headers.get('cookie')||'').split(';').map(c=>c.trim()).find(c=>c.startsWith(name+'='));
 return pair?.slice(name.length+1)||'';
}
function setSession(headers,session){
 const values=[session?.access_token,session?.refresh_token];
 for(const [i,name] of sessionNames.entries()){
  const value=values[i]||'';
  if(!/^[a-zA-Z0-9._~-]*$/.test(value))fail(502,'Virheellinen istunto.');
  headers.append('Set-Cookie',`${name}=${value}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${value?2592000:0}`);
 }
}
function allowed(req,secret){
 if(!secret||secret.length<32)return false;
 const a=Buffer.from(req.headers.get('authorization')||''),b=Buffer.from('Bearer '+secret);
 return a.length===b.length&&timingSafeEqual(a,b);
}
export function connection(request,headers,env,network=fetch){
 const url=(env.SUPABASE_URL||'').replace(/\/$/,'');
 const publish=env.SUPABASE_PUBLISHABLE_KEY||env.SUPABASE_ANON_KEY;
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)||!publish||publish.startsWith('sb_secret_'))fail(503,'Tarkista Vercelin Supabase-asetukset.');
 let token=readCookie(request,sessionNames[0]),refresh=readCookie(request,sessionNames[1]);
 let service=false;
 async function call(path,options={}){
  const key=service?env.SUPABASE_SECRET_KEY:publish;
  const h={apikey:key,'Content-Type':'application/json',...options.headers};
  if(!service&&token)h.Authorization='Bearer '+token;
  try{return await network(url+path,{...options,headers:h,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)})}
  catch{fail(503,'Supabase-yhteys katkesi. Yritä uudelleen.')}
 }
 async function authenticate(grant,credentials){
  token='';
  const r=await call('/auth/v1/token?grant_type='+grant,{method:'POST',body:JSON.stringify(credentials)});
  if(r.status===429)fail(429,'Odota hetki ennen seuraavaa kirjautumista.');
  if(!r.ok){
   if(grant==='refresh_token')setSession(headers,null);
   fail(401,grant==='password'?'Kirjautuminen epäonnistui. Tarkista tunnukset.':'Kirjaudu uudelleen.');
  }
  const session=await r.json();
  if(!session.access_token||!session.refresh_token)fail(502,'Istunnon avaus epäonnistui.');
  token=session.access_token; refresh=session.refresh_token;
  return session;
 }
 async function read(){
  const r=await call('/rest/v1/treeni_diary?id=eq.1&select=revision,document,lease_until');
  if(r.status===401)fail(401,'Kirjaudu uudelleen.');
  if(!r.ok)fail(503,'Tarkista Supabase-taulu ja käyttöoikeudet.');
  const rows=await r.json();
  if(rows.length!==1)fail(403,'Tunnuksella ei ole pääsyä tähän päiväkirjaan.');
  return rows[0];
 }
 async function open(op,b){
  if(op==='cron'||op==='brief'){
   if(!allowed(request,op==='cron'?env.CRON_SECRET:env.BRIEF_SECRET))fail(401,'Ei käyttöoikeutta.');
   if(!env.SUPABASE_SECRET_KEY?.startsWith('sb_secret_'))fail(503,'Ajastuksen palvelinavain puuttuu.');
   service=true;
  }else if(op==='login'){
   if(!b.email||!b.password)fail(400,'Anna sähköpostiosoite ja salasana.');
   const session=await authenticate('password',{email:b.email,password:b.password});
   const row=await read(); // RLS checks the owner before issuing cookies.
   setSession(headers,session);
   return row;
  }else{
   if(!token&&!refresh)fail(401,'Kirjaudu sisään.');
   let exp=0;
   // Expiry is a refresh hint only. PostgREST validates the JWT and applies RLS.
   try{exp=Number(JSON.parse(Buffer.from(token.split('.')[1],'base64url')).exp)}catch{}
   if(refresh&&(!(exp>Date.now()/1000+360))){
    const session=await authenticate('refresh_token',{refresh_token:refresh});
    setSession(headers,session);
   }
  }
  return read();
 }
 async function change(row,patch,filter=''){
  const r=await call('/rest/v1/treeni_diary?id=eq.1&revision=eq.'+row.revision+filter+'&select=revision',{
   method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({...patch,revision:row.revision+1})
  });
  if(!r.ok)fail(503,'Muutos ei tallentunut. Päivitä näkymä ja tarkista tilanne.');
  const result=await r.json();
  if(result.length!==1)fail(409,'Päiväkirjaa päivitetään. Odota hetki ja päivitä näkymä.');
  row.revision=result[0].revision;
 }
 return {open,
  async logout(){
   setSession(headers,null);
   if(token)await call('/auth/v1/logout?scope=local',{method:'POST'}).catch(()=>{});
  },
  lock:row=>change(row,{lease_until:new Date(Date.now()+320000).toISOString()},'&lease_until=lt.'+encodeURIComponent(new Date().toISOString())),
  save:(row,document)=>change(row,{lease_until:new Date(0).toISOString(),document}),
  unlock:row=>change(row,{lease_until:new Date(0).toISOString()})
 };
}
