let entered=false;
// Private review lets the owner classify several activities without a sync
// or a paid reassessment on each save. The regular diary stays unchanged.
const reviewing=globalThis.location?.search==='?review=1';
async function api(path,body){
 if(reviewing&&body&&['effects','activity'].includes(path))body={...body,deferCoach:true};
 let r;
 try{
  r=await fetch('/api/treeni?op='+encodeURIComponent(path),{method:body?'POST':'GET',
   headers:{'Content-Type':'application/json'},cache:'no-store',credentials:'same-origin',body:body?JSON.stringify(body):undefined});
 }catch{throw Error('Yhteys katkesi. Tarkista verkkoyhteys.')}
 if(r.status===401&&path!=='login'){
  if(entered)location.replace('/');
  const e=Error('Kirjaudu sisään.');e.signin=true;throw e;
 }
 const data=await r.json().catch(()=>({error:'Palvelu ei vastannut. Yritä uudelleen.'}));
 if(!r.ok)throw Error(data.error||'Pyyntö epäonnistui.');
 return data;
}
function gate(type,msg=''){
 const login=type==='login',upload=type==='import';
 document.body.classList.add('gate');
 const title=login?'Oma treenipäiväkirja':upload?'Tuo päiväkirja':'Yhteys ei onnistunut';
 const content=login?`<p>Kirjaudu sisään nähdäksesi treenisi ja viikon tavoitteet.</p>
 <label>Sähköposti<input type="email" required autocomplete="username" id="email"></label>
 <label>Salasana<input type="password" required autocomplete="current-password" id="password"></label>`:
 upload?`<p>Valitse tietokoneellasi luotu .treeni-tiedosto. Ohjelmat, kirjaukset ja vertailut tallennetaan yksityiseen Supabase-päiväkirjaasi. AI-valmentaja käynnistyy vasta omalla valinnallasi.</p>
 <label>Tuontitiedosto<input id="importfile" type="file" required accept=".treeni"></label>`:'';
 $('view').innerHTML=`<section class="cloud-welcome">
 <div class="cloud-art"><svg viewBox="0 0 480 126" aria-hidden="true"><circle cx="346" cy="50" r="30" fill="#ff9e59"/>
 <path d="M0 65 L80 48 130 62 180 41 231 55 320 35 405 72 480 46 V126 H0Z" fill="#89c3a9"/>
 <path d="M0 99 L115 63 226 91 321 59 401 76 480 41 V126 H0Z" fill="#3c8877"/>
 <path d="M0 82 L103 101 167 78 290 112 394 87 480 83 V126 H0Z" fill="#103f36"/>
 <path d="M96 126 Q233 92 267 99 T330 83 Q347 76 393 75" fill="none" stroke="#fbe6b2" stroke-width="3" stroke-linecap="round" stroke-dasharray="5 6"/></svg></div>
 <form id="cloudForm" method="post"><h1>${title}</h1>${content}
 <p id="gateMessage" role="alert">${E(msg)}</p><button type="submit">${login?'Kirjaudu sisään':upload?'Tuo tiedot':'Yritä uudelleen'}</button>
 ${upload?'<button type="button" class="quiet" id="leave">Kirjaudu ulos</button>':''}</form></section>`;
 if(upload)$('leave').onclick=logout;
 $('cloudForm').onsubmit=async ev=>{
  ev.preventDefault();const button=ev.currentTarget.querySelector('[type=submit]');
  button.disabled=true;$('gateMessage').textContent='';
  try{
   if(login)await api('login',{email:val('email').trim(),password:val('password')});
   else if(upload){
    const file=$('importfile').files[0];
    if(!file?.name.endsWith('.treeni')||file.size>3500000)throw Error('Valitse enintään 3,5 Mt:n .treeni-tiedosto.');
    const data=JSON.parse(await file.text());
    if(data?.version!==1||!data?.records)throw Error('Tarkista Treeni-tuontitiedosto.');
    await api('import',data);
   }
   location.replace(['?aamu=1','?ennatykset=1','?review=1'].includes(location.search)?'/'+location.search:'/');
  }catch(e){$('gateMessage').textContent=e instanceof SyntaxError?'Virheellinen tuontitiedosto.':e.message;button.disabled=false}
 };
}
async function logout(){
 await api('logout',{});
 location.replace('/');
}
async function cloudRefresh(){
 if(!entered||document.hidden||refreshing||$('modal').open||asking||pendingTicks||pendingAttendance)return;
 if(!S.services.GARMIN_API_KEY&&!S.agent?.enabled)return;
 try{
  const result=await api('refresh',{});
  if((result.updated||result.warning)&&!$('modal').open&&[0,5].includes(tab)&&document.activeElement?.id!=='quickQuestion')await load();
  if(result.warning)notify(result.warning);
 }catch(e){notify(e.message)}
}
async function boot(){
 try{
  if(location.search==='?aamu=1')return await openMorning();
  await load();
  if(!entered||reviewing)return;
  await cloudRefresh();
  setInterval(cloudRefresh,900000);
 }catch(e){gate(e.signin?'login':'error',e.signin?'':e.message)}
}
