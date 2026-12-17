// The profile is fetched only on explicit request and held only in the open
// activity dialog. No localStorage, coach submission or diary mutation.
function elevationSection(a){
 if(a.source!=='Garmin'||!/^g[1-9]\d{0,19}$/.test(a.id)||!/running|hiking|walking|^run$/i.test(a.sport))return '';
 return '<section class="soft elevation-section"><h3>Korkeusprofiili</h3><div id="elevationContent">'+
  (S.services.INTERVALS_API_KEY?'<p class="muted">Tarkastele tallennettua korkeuskäyrää ja siitä arvioituja nousuosuuksia.</p>'+
   button('Avaa korkeusprofiili','elevation:'+a.id,'quiet','mountain'):
   '<p class="muted">Korkeusnäytteiden haku edellyttää Intervals.icu-yhteyttä.</p>')+'</div></section>';
}
const elevClock=t=>{
 const s=Math.max(0,Math.round(t)),h=Math.floor(s/3600),m=Math.floor(s/60)%60;
 return (h?h+':'+String(m).padStart(2,'0'):m)+':'+String(s%60).padStart(2,'0');
};
const elevPace=s=>Number.isFinite(s)&&s>0?Math.floor(Math.round(s)/60)+':'+String(Math.round(s)%60).padStart(2,'0')+' min/km':'–';
const elevNumber=(n,d=0)=>new Intl.NumberFormat('fi-FI',{maximumFractionDigits:d}).format(n);
function elevationMarkup(a,data){
 const {points,segments,summary,duration:elapsed}=data;
 const W=440,H=210,L=43,R=428,T=15,B=174;
 const lo=Math.min(0,...points.map(p=>p[1])),hi=Math.max(0,...points.map(p=>p[1]));
 const low=lo===hi?lo-5:lo,high=lo===hi?hi+5:hi;
 const x=t=>L+(R-L)*t/elapsed,y=h=>B-(B-T)*(h-low)/(high-low);
 const coord=v=>v.toFixed(2);
 const chunks=[];
 for(const point of points){
  if(!chunks.length||point[2])chunks.push([]);
  chunks.at(-1).push(point);
 }
 const trace=chunk=>chunk.map(([t,h],i)=>(i?'L':'M')+coord(x(t))+' '+coord(y(h))).join(' ');
 const path=chunks.map(trace).join(' ');
 const area=chunks.map(chunk=>trace(chunk)+' L'+coord(x(chunk.at(-1)[0]))+' '+B+' L'+coord(x(chunk[0][0]))+' '+B+' Z').join(' ');
 const grid=Array.from({length:5},(_,i)=>{
  const h=low+(high-low)*i/4,yy=coord(y(h)),t=elapsed*i/4,xx=coord(x(t));
  return '<line class="elev-grid" x1="'+L+'" x2="'+R+'" y1="'+yy+'" y2="'+yy+'"/>'+
   '<text x="'+(L-6)+'" y="'+yy+'" text-anchor="end" dominant-baseline="middle">'+E(elevNumber(h))+'</text>'+
   '<text x="'+xx+'" y="'+(B+17)+'" text-anchor="'+(i===0?'start':i===4?'end':'middle')+'">'+elevClock(t)+'</text>';
 }).join('');
 const bands=segments.map((s,i)=>'<rect class="elev-band" data-elev-band="'+i+'" x="'+coord(x(s.start))+'" y="'+T+'" width="'+coord(x(s.end)-x(s.start))+'" height="'+(B-T)+'"/>').join('');
 const climbs=segments.map((s,i)=>'<button type="button" class="elev-climb" data-elev-climb="'+i+'" aria-pressed="false">'+
  '<span class="elev-climb-head"><strong>Nousu '+(i+1)+'</strong><span>'+elevClock(s.start)+'–'+elevClock(s.end)+'</span></span>'+
  '<span class="elev-climb-metrics"><span><small>Mäkityö (arvio)</small><b>'+elevClock(s.seconds)+'</b><small>Liikkeessä '+elevClock(s.movingSeconds)+'</small></span>'+
  '<span><small>Nousu</small><b>+'+elevNumber(s.gain)+' m</b></span>'+
  '<span><small>Keskikaltevuus</small><b>'+elevNumber(s.grade,1)+' %</b></span>'+
  '<span><small>Matka</small><b>'+elevNumber(s.distance)+' m</b></span>'+
  '<span><small>Keskivauhti</small><b>'+elevPace(s.pace)+'</b></span>'+
  '<span><small>Keskisyke</small><b>'+(s.hr==null?'–':elevNumber(s.hr)+' bpm')+'</b></span></span></button>').join('');
 const manual=a.effects?.hill!=null;
 return '<p class="elev-source"><span class="elev-key"></span> Algoritmin arvioima nousuosuus · Intervals.icu</p>'+
  '<div class="elev-summary"><div><small>Arvioitu mäkityö</small><b>'+elevClock(summary.seconds)+'</b></div>'+
  '<div><small>Nousuosuuksia</small><b>'+summary.climbs+'</b></div>'+
  '<div><small>Nousumetrit</small><b>'+summary.gain+' m</b></div></div>'+
  '<svg class="elev-chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Korkeusprofiili: korkeus suhteessa lähtöön, kulunut aika. Oranssit alueet ovat arvioituja nousuosuuksia.">'+
  grid+'<path class="elev-fill" d="'+area+'"/>'+bands+
  '<path class="elev-path" d="'+path+'"/>'+
  '<line class="elev-cursor" x1="'+L+'" x2="'+L+'" y1="'+T+'" y2="'+B+'"/><circle class="elev-dot" cx="'+L+'" cy="'+coord(y(points[0][1]))+'" r="4"/>'+
  '<text x="'+L+'" y="10">Korkeus lähtöön nähden (m)</text><text x="'+R+'" y="'+(H-2)+'" text-anchor="end">Kulunut aika</text></svg>'+
  '<div class="elev-scrub"><label for="elevationSlider">Tarkastele korkeutta ajan mukaan</label>'+
  '<input id="elevationSlider" type="range" min="0" max="'+(points.length-1)+'" step="1" value="0">'+
  '<output id="elevationCursor" for="elevationSlider"></output></div>'+
  '<p class="muted elev-explainer">Arvio ei vahvista suunniteltuja mäkivetoja. Korostettu aikaväli voi sisältää taukoja tai tasaisia osuuksia; mäkityön kesto lasketaan vain tunnistetusta nousevasta liikkeestä. Vauhti ja syke kuvaavat koko nousuosuuden hyväksyttyä liikettä. Puuttuva syke: –.</p>'+
  (manual?'<p class="muted">Oma mäkityön kirjauksesi säilyy ensisijaisena harjoitusvaikutuksissa.</p>':'')+
  (climbs?'<div class="elev-climbs" aria-label="Arvioidut nousuosuudet">'+climbs+'</div>':
   '<p class="muted">Algoritmi ei löytänyt vähintään kahta ehdot täyttävää nousua. Tämä ei tarkoita, ettei harjoituksessa olisi nousuja.</p>')+
  '<details class="elev-notes"><summary>Miten nousut arvioidaan?</summary><p>Vähintään 10 m nousua, 4 % keskikaltevuus ja 25 s nousevaa liikettä. Nousut erottaa havaittu vähintään 6 m lasku. Pysähdykset, pitkät mittauskatkot ja poikkeavat näytteet eivät kerrytä mäkityötä. Kuvaajassa näytetään harvennetut korkeuden mittauspisteet, ei reittiä. Pitkän mittauskatkon kohdalla käyrä katkeaa. Keskivauhti lasketaan hyväksytyn liikeajan ja matkan suhteesta; keskisyke vaatii vähintään 80 % sykedatan kattavuuden.</p></details>';
}
function attachElevation(root,data){
 const {points,segments,duration:elapsed}=data;
 const svg=root.querySelector('.elev-chart'),slider=root.querySelector('#elevationSlider'),readout=root.querySelector('#elevationCursor');
 const cursor=svg.querySelector('.elev-cursor'),dot=svg.querySelector('.elev-dot');
 const lo=Math.min(0,...points.map(p=>p[1])),hi=Math.max(0,...points.map(p=>p[1]));
 const low=lo===hi?lo-5:lo,high=lo===hi?hi+5:hi;
 const buttons=[...root.querySelectorAll('[data-elev-climb]')],bands=[...root.querySelectorAll('[data-elev-band]')];
 function closestPoint(t){
  let a=0,b=points.length-1;
  while(a<b){const m=(a+b)>>1;if(points[m][0]<t)a=m+1;else b=m}
  return a>0&&Math.abs(points[a-1][0]-t)<Math.abs(points[a][0]-t)?a-1:a;
 }
 let selected=-1;
 function move(i,forceSegment){
  const [t,h]=points[i],x=43+385*t/elapsed,y=174-159*(h-low)/(high-low);
  slider.value=i;slider.setAttribute('aria-valuetext',elevClock(t)+', '+elevNumber(h,1)+' m');
  cursor.setAttribute('x1',x);cursor.setAttribute('x2',x);
  dot.setAttribute('cx',x);dot.setAttribute('cy',y);
  const next=forceSegment??segments.findIndex(s=>t>=s.start&&t<=s.end);
  if(next!==selected){
   if(selected>=0){buttons[selected].setAttribute('aria-pressed','false');bands[selected].classList.remove('selected')}
   if(next>=0){buttons[next].setAttribute('aria-pressed','true');bands[next].classList.add('selected')}
   selected=next;
  }
  readout.textContent=elevClock(t)+' · '+(h>0?'+':'')+elevNumber(h,1)+' m'+(next>=0?' · Nousu '+(next+1):'');
 }
 function atPointer(event){
  const matrix=svg.getScreenCTM();
  if(!matrix)return;
  const p=svg.createSVGPoint();p.x=event.clientX;p.y=event.clientY;
  const pos=p.matrixTransform(matrix.inverse());
  move(closestPoint(elapsed*Math.max(0,Math.min(1,(pos.x-43)/385))));
 }
 svg.addEventListener('pointermove',ev=>{if(ev.pointerType==='mouse')atPointer(ev)});
 svg.addEventListener('pointerdown',atPointer);
 slider.addEventListener('input',()=>move(Number(slider.value)));
 buttons.forEach((b,i)=>b.addEventListener('click',()=>move(closestPoint((segments[i].start+segments[i].end)/2),i)));
 move(0);
}
async function openElevation(id){
 const a=activityById(id),root=$('elevationContent'),rev=revision;
 if(!a||!root)return;
 const current=()=>$('modal').open&&revision===rev&&$('elevationContent')===root;
 root.innerHTML='<p class="muted" role="status">Haetaan korkeusnäytteitä Intervals.icu-palvelusta…</p>';
 try{
  const data=await api('elevationProfile',{id});
  if(!current())return;
  root.innerHTML=elevationMarkup(a,data);
  attachElevation(root,data);
 }catch(e){
  if(current())root.innerHTML='<p class="msg" role="status">'+E(e.message)+'</p>'+button('Yritä uudelleen','elevation:'+id,'quiet','refresh');
 }
}
