'use strict';
(()=>{
const moves=[];
function register(move){ moves.push(move); }

const rad=x=>x*Math.PI/180;
const lerp=(a,b,t)=>a+(b-a)*t;
const add=([x,y,z],[a,b,c])=>[x+a,y+b,z+c];
const sub=([x,y,z],[a,b,c])=>[x-a,y-b,z-c];
const mul=([x,y,z],a)=>[a*x,a*y,a*z];
const dot=([x,y,z],[a,b,c])=>a*x+b*y+c*z;
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const mix=(a,b,t)=>add(a,mul(sub(b,a),t));
const mid=(a,b)=>mix(a,b,.5);
const len=a=>Math.hypot(...a);
const unit=a=>mul(a,1/(len(a)||1));
const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
const wave=t=>(1-Math.cos(2*Math.PI*t))/2;

function body(pelvis=[0,.97,0],lean=0,side=[0,0,1]){
 const chest=add(pelvis,[.54*Math.sin(rad(lean)),.54*Math.cos(rad(lean)),0]);
 const pair=(a,w)=>[add(a,mul(side,-w)),add(a,mul(side,w))];
 const down=(pair,height,forward=0)=>pair.map(a=>add(a,[forward,-height,0]));
 const hip=pair(pelvis,.092),shoulder=pair(chest,.19);
 return {hip,shoulder,knee:down(hip,.45),ankle:down(hip,.89),toe:down(hip,.93,.177),
  elbow:down(shoulder,.305),hand:down(shoulder,.615),props:[]};
}
// Two-link inverse kinematics. The pole is a preferred direction in world space.
function hinge(a,b,pole,l1,l2){
 const v=sub(b,a),d=Math.max(.00001,len(v)),dir=unit(v);
 let normal=sub(pole,mul(dir,dot(pole,dir)));
 if(len(normal)<1e-6)normal=cross(dir,Math.abs(dir[2])>.9?[0,1,0]:[0,0,1]);
 const along=Math.min(l1,Math.max(-l1,(d*d+l1*l1-l2*l2)/(2*d)));
 return add(add(a,mul(dir,along)),mul(unit(normal),Math.sqrt(Math.max(0,l1*l1-along*along))));
}
function leg(p,i,ankle,pole=[1,0,0],foot=[.177,-.04,0]){
 p.knee[i]=hinge(p.hip[i],ankle,pole,.45,.44);
 p.ankle[i]=ankle;
 p.toe[i]=add(ankle,foot);
}
function arm(p,i,hand,pole=[-1,0,0]){
 p.elbow[i]=hinge(p.shoulder[i],hand,pole,.305,.31);
 p.hand[i]=hand;
}

// The same articulated athlete is constructed for every frame in world coordinates.
function athlete(p,{loft,ell,ball,tube}){
 const {pelvis,chest,spine,side,face,head}=orient(p);
 const skin='#e9a47e',hair='#2b2630',shirt='#24d6b1',light='#b0ffcf',navy='#3e5073',shorts='#263959';
 const frame=axes(spine,side),front=frame[0],hips=unit(sub(p.hip[1],p.hip[0]));
 const waist=p.waist||mix(pelvis,chest,.39);
 function torso(a,b,rings,swatch,z){
  const v=sub(b,a),d=len(v);
  loft(a,axes(v,z),rings.map(([y,...r])=>[d*y,...r]),swatch,22);
 }
 ell(pelvis,.116,.127,.175,shorts,axes(sub(waist,pelvis),hips),18);
 torso(pelvis,waist,[[.05,.112,.166],[.35,.116,.16],[.58,.108,.15],[1.1,.103,.14]],shorts,hips);
 torso(pelvis,waist,[[.4,.109,.16],[.47,.12,.166],[.6,.118,.16],[1,.11,.147],[1.18,.108,.146]],shirt,hips);
 ell(waist,.11,.099,.146,shirt,frame,18);
 torso(waist,chest,[[-.05,.108,.143],[.17,.113,.154],[.38,.12,.177],[.62,.135,.196,.006],[.86,.125,.213],[1,.107,.206],[1.1,.088,.155],[1.18,.07,.07],[1.19,0,0]],shirt,side);
 // Ribbed neckline and small chest mark.
 const chin=mix(chest,head,.74);
 tube(chest,chin,.069,skin,.057);
 tube(mix(chest,head,.24),mix(chest,head,.32),.077,'#137e78',.074);
 const logo=add(add(mix(chest,waist,.24),mul(front,.127)),mul(side,-.076));
 tube(logo,add(logo,add(mul(spine,.024),mul(side,.016))),.006,light);
 tube(logo,add(logo,add(mul(spine,.024),mul(side,-.014))),.006,light);
 const look=unit(face),right=unit(cross(look,Math.abs(dot(look,spine))>.97?cross(side,look):spine));
 const up=unit(cross(right,look)),basis=[look,up,right];
 const at=(x,y,z=0)=>add(add(add(head,mul(look,x)),mul(up,y)),mul(right,z));
 loft(head,basis,[[-.119,0,0,.043],[-.108,.049,.051,.035],[-.066,.077,.077,.016],[-.015,.094,.084],[.046,.089,.084],[.09,.064,.06],[.108,0,0]],skin,20);
 loft(head,basis,[[-.059,.028,.056,-.058],[-.024,.055,.081,-.049],[.032,.083,.09,-.023],[.058,.096,.091,-.003],[.094,.088,.079,.004],[.12,.063,.058,.012],[.13,0,0,.017]],hair,20);
 ell(at(.092,-.025),.018,.021,.014,skin,basis);
 for(const sign of [-1,1]){
  ell(at(-.012,-.018,.082*sign),.017,.026,.012,skin,basis);
  ell(at(.086,-.007,.033*sign),.005,.007,.005,hair,basis);
  tube(at(.089,.008,.02*sign),at(.079,.012,.048*sign),.004,hair);
 }
 tube(at(.089,-.063,-.016),at(.089,-.063,.016),.0028,'#894e47');
 for(const i of [0,1]){
  const h=p.hip[i],k=p.knee[i],a=p.ankle[i],t=p.toe[i],s=p.shoulder[i],e=p.elbow[i],b=p.hand[i];
  const thigh=unit(sub(k,h)),lower=unit(sub(a,k)),armAxis=unit(sub(e,s)),wrist=unit(sub(b,e));
  const limb=(from,to,rows,c,ref=side)=>{
   const v=sub(to,from),d=len(v);
   loft(from,axes(v,ref),rows.map(([y,...r])=>[d*y,...r]),c);
  };
  ball(s,.082,shirt);
  limb(s,e,[[0,.068],[.17,.07],[.42,.066],[.65,.057],[.88,.047],[1,.043]],skin);
  limb(s,e,[[-.12,.071],[.08,.085],[.25,.079],[.46,.071],[.48,.065]],shirt);
  tube(mix(s,e,.42),mix(s,e,.46),.073,light,.072);
  ball(e,.045,skin);
  limb(e,b,[[0,.043],[.2,.051],[.43,.045],[.69,.031],[.82,.028],[.93,.032]],skin);
  if(i===0){
   tube(mix(e,b,.68),mix(e,b,.78),.037,'#1c344b');
   ball(add(mix(e,b,.72),mul(side,-.029)),.019,'#41607a');
  }
  const palm=p.palmDir?.[i]||(b[1]<.053?(Math.abs(dot(front,Y))>.8?cross(Y,side):front):wrist);
  ell(b,.037,.063,.033,skin,axes(palm,side));
  ball(add(mix(e,b,.94),mul(front,.031)),.018,skin);
  ball(h,.091,shorts);
  limb(h,k,[[0,.093,.083],[.22,.1,.086],[.45,.094,.081],[.74,.073,.065],[1,.058,.055]],navy,hips);
  limb(h,k,[[0,.1,.089],[.17,.11,.091],[.37,.108,.089],[.51,.1,.085],[.55,.098,.084],[.55,.087,.078]],shorts,hips);
  ball(k,.058,navy);
  limb(k,a,[[0,.055],[.16,.061],[.3,.069,.061],[.44,.064,.057],[.67,.042],[.9,.034],[1,.033]],navy,hips);
  tube(mix(k,a,.76),mix(k,a,.81),.043,'#9fb5cd',.041);
  tube(mix(k,a,.81),a,.041,'#d7e5ea',.034);
  // Shoe follows ankle-to-toe direction. The sole stays flat for planted feet.
  const forward=unit(sub(t,a));
  let lateral=unit(cross(forward,Math.abs(dot(forward,Y))<.84?Y:mul(lower,-1)));
  if(len(lateral)<.01)lateral=Z;
  if(dot(lateral,hips)<0)lateral=mul(lateral,-1);
  if(Math.abs(dot(hips,Y))>.7&&Math.abs(dot(hips,forward))<.3)lateral=unit(sub(hips,mul(forward,dot(hips,forward))));
  const normal=unit(cross(lateral,forward));
  const soleUp=p.soleUp?.[i]||unit(sub(normal,mul(forward,.226)));
  if(p.soleUp?.[i])lateral=unit(cross(forward,soleUp));
  const toeDir=unit(cross(soleUp,lateral));
  const shoe=[toeDir,soleUp,lateral],base=add(a,mul(toeDir,.076));
  loft(base,shoe,[[-.079,0,0],[-.079,.115,.041],[-.076,.134,.05],[-.061,.144,.054],[-.052,.142,.054]],'#edf3ea',16);
  loft(base,shoe,[[-.056,.143,.055],[-.041,.145,.055],[-.021,.127,.054,-.014],[.014,.078,.049,-.051],[.034,.058,.044,-.066],[.035,0,0,-.066]],'#ff7144',16);
  for(const x of [.05,.067,.084]){
   const o=add(add(a,mul(toeDir,x)),mul(soleUp,.016-(x-.05)*.52));
   tube(add(o,mul(lateral,-.032)),add(o,mul(lateral,.032)),.004,'#ffdbab');
  }
 }
}


// Orthographic 3D with per-vertex lighting and a software depth buffer.
// A local renderer keeps the player usable offline and without WebGL.
const X=[1,0,0], Y=[0,1,0], Z=[0,0,1];
const axes=(axis,preferred)=>{
 const n=unit(axis);
 let v=preferred||Z;
 if(Math.abs(dot(v,n))>.97)v=Math.abs(n[0])<.9?X:Y;
 const f=unit(cross(n,v));
 return [f,n,cross(f,n)];
};
function orient(p){
 const pelvis=mid(...p.hip),chest=mid(...p.shoulder);
 const spine=unit(sub(chest,p.waist||pelvis)),side=unit(sub(p.shoulder[1],p.shoulder[0]));
 const face=unit(p.face||cross(spine,side));
 const head=p.head||add(add(chest,mul(spine,.198)),mul(face,.026));
 return {pelvis,chest,spine,side,face,head};
}
function camera(angle,tilt){
 const a=rad(angle),b=rad(tilt),right=[Math.cos(a),0,-Math.sin(a)];
 const depth=[Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b)];
 const up=cross(depth,right);
 return {right,up,depth};
}
// Frame the entire cycle, including props. Fit is held constant through each repetition.
function samplesOf(move){
 const points=[];
 for(let n=0;n<40;n++){
  const p=move.pose(n/40);
  for(const key of ['hip','shoulder','elbow','hand','knee','ankle','toe'])
   for(const v of p[key])points.push([v,key==='hip'||key==='shoulder'?.115:.076]);
  points.push([orient(p).head,.145]);
  for(const [kind,v,b,c,rot=0] of p.props){
   if(kind==='box'){
    const a=rad(rot);
    for(const i of [-.5,.5])for(const j of [-.5,.5])for(const k of [-.5,.5])
     points.push([add(v,[i*b[0]*Math.cos(a)-j*b[1]*Math.sin(a),j*b[1]*Math.cos(a)+i*b[0]*Math.sin(a),k*b[2]]),.01]);
   }else if(kind==='bar')points.push([v,c],[b,c]);
   else points.push([v,b]);
  }
 }
 return points;
}
function fit(points,cam,w,h){
 let x0=1e5,x1=-1e5,y0=1e5,y1=-1e5;
 for(const [v,r] of points){
  const x=dot(v,cam.right),y=dot(v,cam.up);
  x0=Math.min(x0,x-r); x1=Math.max(x1,x+r); y0=Math.min(y0,y-r); y1=Math.max(y1,y+r);
 }
 const scale=Math.min(w*.90/(x1-x0),h*.91/(y1-y0));
 return {w,h,...cam,scale,cx:w/2-scale*(x0+x1)/2,cy:h/2+scale*(y0+y1)/2};
}
const palette=new Map();
function rgb(hex){
 if(!palette.has(hex)){
  const n=parseInt(hex.slice(1).length===3?hex.slice(1).split('').map(v=>v+v).join(''):hex.slice(1,7),16);
  palette.set(hex,[n>>16,n>>8&255,n&255]);
 }
 return palette.get(hex);
}
const rings=new Map();
function ring(n){
 if(!rings.has(n))rings.set(n,Array.from({length:n},(_,i)=>[Math.cos(2*Math.PI*i/n),Math.sin(2*Math.PI*i/n)]));
 return rings.get(n);
}
function surface(w,h,pixels){
 const depth=new Float32Array(w*h);
 let view,light;
 function begin(v){
  view=v;
  light=unit(add(add(mul(v.right,-.55),mul(v.up,.83)),mul(v.depth,.64)));
  depth.fill(-Infinity);pixels.fill(0);
 }
 function vertex(pt,normal){
  const spec=Math.max(0,dot(normal,light)), rim=1-Math.abs(dot(normal,view.depth));
  return [view.cx+dot(pt,view.right)*view.scale,view.cy-dot(pt,view.up)*view.scale,dot(pt,view.depth),
    .55+.59*spec+.10*rim*rim+.055*normal[1]+.09*dot(normal,view.depth)];
 }
 function tri(a,b,c,col){
  const x0=Math.max(0,Math.ceil(Math.min(a[0],b[0],c[0]))),x1=Math.min(w-1,Math.floor(Math.max(a[0],b[0],c[0])));
  const y0=Math.max(0,Math.ceil(Math.min(a[1],b[1],c[1]))),y1=Math.min(h-1,Math.floor(Math.max(a[1],b[1],c[1])));
  if(x0>x1||y0>y1)return;
  const dx=b[0]-a[0],dy=b[1]-a[1],ex=c[0]-a[0],ey=c[1]-a[1],det=dx*ey-dy*ex;
  if(Math.abs(det)<.00001)return;
  const du=ey/det,dv=-dy/det;
  const bz=b[2]-a[2],cz=c[2]-a[2],bl=b[3]-a[3],cl=c[3]-a[3];
  for(let y=y0;y<=y1;y++){
   let u=(x0-a[0])*du-(y-a[1])*ex/det,v=(x0-a[0])*dv+(y-a[1])*dx/det;
   let j=y*w+x0;
   for(let x=x0;x<=x1;x++,j++,u+=du,v+=dv){
    if(u<-.00001||v<-.00001||u+v>1.00001)continue;
    const z=a[2]+u*bz+v*cz;
    if(z<=depth[j])continue;
    depth[j]=z;
    const k=j*4,l=a[3]+u*bl+v*cl;
    pixels[k]=col[0]*l;pixels[k+1]=col[1]*l;pixels[k+2]=col[2]*l;pixels[k+3]=255;
   }
  }
 }
 // Loft elliptical sections along a bone. Each row gives distance, two radii and an optional forward offset.
 function loft(origin,[f,u,s],rows,color,n=14){
  const col=rgb(color),cir=ring(n);let last;
  for(let i=0;i<rows.length;i++){
   const [y,rx,rz=rx,off=0]=rows[i],P=rows[Math.max(0,i-1)],Q=rows[Math.min(rows.length-1,i+1)];
   const d=Math.max(1e-6,Q[0]-P[0]),gx=(P[1]-Q[1])/d,gz=((P[2]??P[1])-(Q[2]??Q[1]))/d;
   const o=add(add(origin,mul(u,y)),mul(f,off));
   const next=[];
   for(let j=0;j<n;j++){
    const [x,z]=cir[j],pt=add(add(o,mul(f,rx*x)),mul(s,rz*z));
    const normal=unit(add(add(mul(f,x),mul(s,z*rx/(rz||rx||1))),mul(u,x*x*gx+z*z*gz)));
    next.push(vertex(pt,normal));
   }
   if(last)for(let j=0;j<n;j++){
    const k=(j+1)%n;tri(last[j],next[j],last[k],col);tri(last[k],next[j],next[k],col);
   }
   last=next;
  }
 }
 function ell(pt,x,y,z,color,basis=[X,Y,Z],n=12){
  loft(pt,basis,[-1,-.87,-.5,0,.5,.87,1].map(a=>[a*y,x*Math.sqrt(1-a*a),z*Math.sqrt(1-a*a)]),color,n);
 }
 function ball(pt,r,color){ell(pt,r,r,r,color)}
 function tube(a,b,r,color,r2=r,n=12){
  const v=sub(b,a),d=len(v);
  if(d<1e-6)return;
  loft(a,axes(v),[[0,0],[0,r],[d*.08,r*.92+r2*.08],[d*.92,r*.08+r2*.92],[d,r2],[d,0]],color,n);
 }
 function box(c,whd,color,theta=0){
  const a=rad(theta),directions=[[Math.cos(a),Math.sin(a),0],[-Math.sin(a),Math.cos(a),0],Z];
  const d=directions.map((v,i)=>mul(v,whd[i]*.5));
  for(let i=0;i<3;i++)for(const sign of [-1,1]){
   const o=add(c,mul(d[i],sign)),u=d[(i+1)%3],v=d[(i+2)%3],normal=mul(directions[i],sign);
   const p=[add(add(o,u),v),add(sub(o,u),v),sub(sub(o,u),v),add(sub(o,v),u)].map(t=>vertex(t,normal));
   tri(p[0],p[1],p[2],rgb(color));tri(p[2],p[3],p[0],rgb(color));
  }
 }
 function draw(p,v){
  begin(v);
  for(const [kind,a,b,c,d,e] of p.props){
   if(kind==='bar')tube(a,b,c,d||'#768fa3',c,20);
   if(kind==='ball')ball(a,b,c||'#768fa3');
   if(kind==='box')box(a,b,c||'#768fa3',d);
  }
  athlete(p,{loft,ell,ball,tube});
 }
 return draw;
}

{
 const steel='#7897ac', pad='#3c576e', rim='#a1bed1', cable='#ffc166';
 const x=[1,0,0], z=[0,0,1];
 const up=a=>[Math.sin(rad(a)),Math.cos(rad(a)),0];
 const fwd=a=>[Math.cos(rad(a)),-Math.sin(rad(a)),0];
 const stride=a=>[Math.sin(rad(a)),-Math.cos(rad(a)),0];
 const foot=a=>add(mul(fwd(a),.177),mul(up(a),-.04));
 const at=(a,dir,d)=>add(a,mul(dir,d));
 const rep=(t,peak=.42,hold=.1)=>smooth(t/peak)*smooth((1-t)/(1-peak-hold));
 const strength=move=>register({group:'voima',...move});
 function rod(p,c,axis,length,r,color){
  p.props.push(['bar',at(c,axis,-length/2),at(c,axis,length/2),r,color]);
 }
 function dumbbell(p,c,axis=x){
  rod(p,c,axis,.245,.016,rim);
  for(const s of [-1,1]){
   rod(p,at(c,axis,s*.091),axis,.052,.068,pad);
   rod(p,at(c,axis,s*.116),axis,.007,.053,steel);
  }
 }
 function stand(){
  const p=body([0,.965,0]);
  for(const i of [0,1])leg(p,i,[0,.08,i?.145:-.145]);
  return p;
 }
 strength({
  id:'maastaveto',name:'Yhden jalan maastaveto',dose:'3–4 × 6 / jalka',
  tips:['Jousta hieman tukipolvesta ja vie lantiota taakse. Anna käsipainojen laskea lähellä tukijalkaa.',
        'Pidä lantio suorassa ja nosta takajalkaa vartalon jatkeena. Ojenna lonkka palatessasi ylös.'],
  phases:[[0,'Vie lantiota taakse'],[.47,'Pidä selkä pitkänä'],[.6,'Ojenna lonkka']],
  duration:4.7,angle:16,tilt:6,
  pose(t){
   const u=rep(t,.53,.07), lean=lerp(5,75,u);
   // Keep the planted ankle fixed while the support knee bends slightly.
   const knee=at([0,.08,.092],up(lerp(3,5,u)),.44);
   const hip=at(knee,up(-lerp(6,32,u)),.45);
   const p=body([hip[0],hip[1],0],lean);
   leg(p,1,[0,.08,.092]);
   p.knee[0]=at(p.hip[0],stride(-lerp(16,72,u)),.45);
   p.ankle[0]=at(p.knee[0],stride(-lerp(34,82,u)),.44);
   p.toe[0]=add(p.ankle[0],foot(lerp(25,77,u)));
   for(const i of [0,1]){
    const side=i?1:-1;
    p.elbow[i]=at(p.shoulder[i],unit([-.095-.21*u,-1,side*.13]),.305);
    p.hand[i]=at(p.elbow[i],unit([.075-.19*u,-1,side*.105]),.31);
    dumbbell(p,p.hand[i]);
   }
   return p;
  }
 });
 strength({
  id:'jalkaprassi',name:'Yhden jalan jalkaprässi',dose:'3–4 × 6 / jalka',
  tips:['Pidä lantio ja selkä penkissä sekä koko jalkapohja levyllä. Tuo kelkka rauhallisesti lähemmäs.',
        'Paina levyä poispäin. Pidä polvi varpaiden suuntaisena ja jätä polveen pieni jousto.'],
  phases:[[0,'Laske kelkkaa'],[.45,'Pidä kantapää levyllä'],[.58,'Työnnä kelkka ylös']],
  duration:4.3,angle:-11,tilt:9,
  pose(t){
   const u=rep(t,.5,.08), pelvis=[-.26,.43,0], p=body(pelvis,-39);
   const track=fwd(-38), normal=fwd(-25), tangent=up(-25);
   const near=at(p.hip[1],fwd(-27),.632);
   const plate=add(add(near,mul(normal,.10)),add(mul(tangent,.057),[0,0,-.092]));
   const travel=.247*(1-u);
   leg(p,1,at(near,track,travel),[0,1,0],add(mul(tangent,.177),mul(normal,.04)));
   leg(p,0,[.154,.17,-.158],[0,1,-.05]);
   p.props.push(['box',at(plate,track,travel),[.05,.47,.54],pad,25],
    ['box',at(at(pelvis,up(-39),.332),fwd(-39),-.142),[.07,.95,.43],pad,39],
    ['box',at(at(pelvis,up(-39),.722),fwd(-39),-.096),[.059,.22,.28],steel,39],
    ['box',[-.27,.295,0],[.34,.07,.43],pad],
    ['box',[-.29,.155,0],[.18,.27,.25],steel],
    ['box',[.23,.063,-.16],[.27,.054,.165],pad],
    ['box',[0,.023,0],[1.23,.046,.53],steel]);
   for(const i of [0,1]){
    const side=i?1:-1, grip=[-.32,.38,.28*side];
    arm(p,i,grip,[-1,0,side*.25]);
    rod(p,grip,x,.23,.023,pad);
    rod(p,[-.412,.306,.28*side],[0,1,0],.15,.016,steel);
    rod(p,[-.412,.237,.163*side],z,.25,.016,steel);
    const sled=at(at(plate,tangent,-.19),normal,.06);
    sled[2]=.253*side;
    const start=at(sled,track,(.045-sled[1])/track[1]);
    p.props.push(['bar',start,at(sled,track,.33),.019,steel]);
    rod(p,at(sled,track,travel),track,.095,.044,rim);
   }
   return p;
  }
 });
 strength({
  id:'lantionnosto',name:'Yhden jalan lantionnosto',dose:'3–4 × 8 / jalka',
  tips:['Asetu selinmakuulle. Pidä toinen jalkapohja lattiassa ja nosta toinen polvi lonkan päälle.',
        'Paina jalkaa lattiaan. Nosta lantio niin, että hartia, lonkka ja tukijalan polvi ovat linjassa.'],
  phases:[[0,'Nosta lantio'],[.37,'Pidä lantio suorassa'],[.54,'Laske rauhallisesti']],
  duration:3.9,angle:16,tilt:10,
  pose(t){
   const a=lerp(.5,24.6,rep(t,.37,.17)), axis=fwd(-a), normal=up(-a);
   const p=body(at([-.50,.108,0],axis,.54),-90-a);
   p.head=[-.704,.107,0]; p.face=[.11,.994,0];
   leg(p,1,[.4,.08,.092],[0,1,0]);
   p.knee[0]=at(p.hip[0],normal,.45);
   p.ankle[0]=at(p.knee[0],axis,.44);
   p.toe[0]=add(p.ankle[0],foot(-a-90));
   for(const i of [0,1]){
    const side=i?1:-1;
    p.elbow[i]=at(p.shoulder[i],unit([1,-.145,side*.31]),.305);
    p.hand[i]=at(p.elbow[i],unit([1,-.083,side*.27]),.31);
   }
   return p;
  }
 });
 // Attach the moving end of the cable to a cuff that follows the lower leg.
 function pulley(p,base,axle){
  const [a,,b]=base;
  p.props.push(['box',[a,.034,b],[.33,.068,.34],pad],
   ['box',[a,.71,b],[.078,1.35,.078],steel],
   ['box',[a,.19,b],[.194,.25,.19],pad]);
  const hub=at(base,unit(cross([0,1,0],axle)),.12);
  rod(p,hub,axle,.074,.075,steel);
  rod(p,hub,axle,.08,.027,rim);
  const cuff=mix(p.ankle[1],p.knee[1],.17);
  rod(p,cuff,unit(sub(p.knee[1],p.ankle[1])),.075,.064,pad);
  p.props.push(['bar',hub,cuff,.008,cable]);
 }
 strength({
  id:'loitonnus',name:'Loitontajat alataljassa',dose:'3–4 × 10 / jalka',
  tips:['Seiso kylki taljaan päin. Kiinnitä nilkkaremmi ulompaan jalkaan ja ota kädellä tukea.',
        'Vie jalkaa sivulle varpaat eteenpäin. Pidä lantio vaakatasossa myös paluumatkalla.'],
  phases:[[0,'Vie jalkaa sivulle'],[.4,'Pidä lantio suorassa'],[.52,'Jarruta paluuta']],
  duration:3.6,angle:80,tilt:6,
  pose(t){
   const u=rep(t,.40,.12),p=body([0,.96,0]);
   leg(p,0,[.014,.08,-.075]);
   const a=rad(lerp(9,38,u)),v=[0,-Math.cos(a),Math.sin(a)];
   p.knee[1]=at(p.hip[1],unit(add(v,[-.07,0,0])),.45);
   p.ankle[1]=at(p.knee[1],unit(add(v,[-.20,0,0])),.44);
   p.toe[1]=add(p.ankle[1],[.177,-.04,0]);
   const base=[-.118,.166,-.662];
   pulley(p,base,[-1,0,0]);
   rod(p,[.019,1.226,base[2]],x,.32,.022,pad);
   arm(p,0,[.095,1.226,base[2]],[-1,-1,0]);
   arm(p,1,[.04,1.02,.16],[-.35,0,1]);
   return p;
  }
 });
 strength({
  id:'vipunostot',name:'Vipunostot sivuille',dose:'3 × 10',
  tips:['Pidä kyynärpäät hieman koukussa ja käsipainot reisien vierellä.',
        'Nosta kädet sivuille hartioiden korkeudelle. Laske painot rauhassa vartaloa heiluttamatta.'],
  phases:[[0,'Nosta sivuille'],[.41,'Hartioiden taso'],[.49,'Laske painot']],
  duration:3.4,angle:66,tilt:7,
  pose(t){
   const p=stand(),a=rad(lerp(10,89,rep(t,.41,.08))),b=rad(15);
   for(const i of [0,1]){
    const side=i?1:-1;
    const lift=[Math.sin(a)*Math.sin(b),-Math.cos(a),side*Math.sin(a)*Math.cos(b)];
    const axis=[Math.cos(b),0,-side*Math.sin(b)];
    p.elbow[i]=at(p.shoulder[i],lift,.305);
    p.hand[i]=at(p.elbow[i],unit(add(lift,mul(axis,.21))),.31);
    dumbbell(p,p.hand[i],axis);
   }
   return p;
  }
 });
 strength({
  id:'pystypunnerrus',name:'Pystypunnerrus käsipainoilla',dose:'3 × 10',
  tips:['Aloita painot hartioiden vierellä. Pidä ranteet kyynärpäiden päällä.',
        'Punnerra ylös ja laske hallitusti. Pidä keskivartalo tukevana koko liikkeen ajan.'],
  phases:[[0,'Punnerra ylös'],[.4,'Ojenna kädet'],[.5,'Laske hartioille']],
  duration:3.6,angle:67,tilt:4,
  pose(t){
   const p=stand(),u=rep(t,.40,.10),a=rad(lerp(-27,83,u)),b=rad(27);
   for(const i of [0,1]){
    const side=i?1:-1;
    const outward=[Math.sin(b),0,side*Math.cos(b)];
    const lift=add(mul(outward,Math.cos(a)),[0,Math.sin(a),0]);
    p.elbow[i]=at(p.shoulder[i],lift,.305);
    p.hand[i]=at(p.elbow[i],unit(add([0,1,0],mul(outward,-.085*u))),.31);
    dumbbell(p,p.hand[i],outward);
   }
   return p;
  }
 });
 for(const band of [false,true])strength({
  id:band?'lonkankoukistus-nauha':'lonkankoukistus-talja',
  name:band?'Lonkankoukistus kuminauhalla':'Lonkankoukistus alataljassa',dose:'3–4 × 10 / jalka',
  tips:[band?'Pujota lenkki tukijalan päkiän alle ja nostettavan jalan jalkapöydän yli. Ota tukea kädellä.'
            :'Asetu selin taljaan. Kiinnitä remmi nilkkaan ja astu eteen, kunnes vaijeri kiristyy.',
        'Nosta polvi eteen lantion korkeudelle. Pidä ylävartalo pystyssä ja laske jalka hallitusti.'],
  phases:[[0,'Nosta polvi'],[.39,'Pidä vartalo pystyssä'],[.52,'Jarruta paluuta']],
  duration:3.25,angle:band?19:17,tilt:7,
  pose(t){
   const u=rep(t,.39,.13),p=body([0,.96,0]);
   leg(p,0,[0,.08,-.075]);
   p.knee[1]=at(p.hip[1],stride(lerp(band?23:-8,90,u)),.45);
   p.ankle[1]=at(p.knee[1],stride(lerp(band?-19:-26,-5,u)),.44);
   p.toe[1]=add(p.ankle[1],foot(lerp(0,-8,u)));
   if(band){
    const a=add(mix(p.ankle[0],p.toe[0],.76),[0,-.037,0]);
    const b=add(mix(p.ankle[1],p.toe[1],.68),[0,.032,0]);
    for(const s of [-1,1]){
     const edge=[0,0,s*.062];
     p.props.push(['bar',add(a,edge),add(b,edge),.012,cable]);
    }
    for(const c of [a,b])rod(p,c,z,.126,.012,cable);
    p.props.push(['box',[.55,.027,-.38],[.28,.054,.30],pad]);
    rod(p,[.55,.73,-.38],[0,1,0],1.45,.025,steel);
    arm(p,0,[.55,1.35,-.38],[-1,-1,0]);
    arm(p,1,[.04,1.02,.16],[-.35,0,1]);
   }else{
    pulley(p,[-.86,.165,.092],z);
    for(const i of [0,1]){
     const a=i?lerp(14,-36,u):lerp(-24,30,u);
     p.elbow[i]=at(p.shoulder[i],stride(a),.305);
     p.hand[i]=at(p.elbow[i],fwd(-a),.31);
    }
   }
   return p;
  }
 });
 strength({
  id:'pohjenousu',name:'Yhden jalan pohjenousu Smithissä',dose:'3–4 × 8 / jalka',
  tips:['Aseta tanko yläselälle. Siirrä paino yhdelle jalalle ja nosta toinen jalka irti lattiasta.',
        'Paina päkiää lattiaan. Nosta kantapää korkealle ja laske se rauhallisesti alas.'],
  phases:[[0,'Nouse päkiälle'],[.36,'Pysähdy ylös'],[.53,'Laske kantapää']],
  duration:3.7,angle:45,tilt:5,
  pose(t){
   const a=32*rep(t,.36,.17),toe=[.177,.04,.092],ankle=sub(toe,foot(a));
   const h=ankle[1]+Math.sqrt(.888**2-(ankle[0]-.025)**2);
   const p=body([.025,h,0]);
   leg(p,1,ankle,x,foot(a));
   p.knee[0]=at(p.hip[0],stride(-8),.45);
   p.ankle[0]=at(p.knee[0],stride(-59),.44);
   p.toe[0]=add(p.ankle[0],foot(55));
   const bar=[-.055,h+.577,0];
   rod(p,bar,z,1.45,.019,rim);
   for(const i of [0,1]){
    const s=i?1:-1,grip=at(bar,z,s*.332);
    arm(p,i,grip,[-.4,-1,s*.22]);
    const rail=[bar[0],.97,s*.532];
    rod(p,rail,[0,1,0],1.94,.014,steel);
    p.props.push(['box',[bar[0],.032,rail[2]],[.55,.064,.089],pad],
     ['box',[bar[0],bar[1],rail[2]],[.065,.118,.068],steel]);
    rod(p,at(bar,z,s*.631),z,.06,.12,pad);
    rod(p,at(bar,z,s*.659),z,.016,.045,rim);
   }
   return p;
  }
 });
 strength({
  id:'nordic',name:'Nordic hamstrings',dose:'3–4 × 10',
  tips:['Asetu polvilleen pehmusteelle ja tue nilkat tukevasti rullan alle.',
        'Jarruta laskua takareisillä. Pidä lonkat ojennettuina, ota käsillä vastaan ja auta paluuta.'],
  phases:[[0,'Jarruta takareisillä'],[.38,'Ota käsillä vastaan'],[.64,'Auta käsillä ylös'],[.76,'Palaa polville']],
  duration:5.7,angle:17,tilt:7,
  pose(t){
   const a=lerp(2,81,rep(t,.58,.06)),axis=up(a),normal=fwd(a);
   const p=body(at([0,.105,0],axis,.45),a);
   for(const i of [0,1]){
    const s=i?1:-1;
    p.knee[i]=[0,.105,s*.092];
    p.ankle[i]=[-.44,.105,s*.092];
    p.toe[i]=[-.61,.045,s*.092];
    // At 60° the palms reach the ground. Keep them planted while the elbows flex.
    const reach=add(at(p.shoulder[i],normal,.32),mul(axis,-.17));
    reach[2]=s*.26;
    const target=[.998,.043,s*.26];
    const ready=add(at(at([0,.105,s*.26],up(60),.99),fwd(60),.32),mul(up(60),-.17));
    const hand=a>=60?target:add(reach,mul(sub(target,ready),smooth((a-24)/36)));
    arm(p,i,hand,add(mul(axis,-1),[0,0,s*.5]));
    rod(p,[-.396,.118,s*.243],[0,1,0],.19,.023,steel);
   }
   p.props.push(['box',[-.17,.017,0],[.6,.034,.54],pad]);
   rod(p,[-.396,.22,0],z,.51,.069,steel);
   return p;
  }
 });
}

{
 const {sin,cos,sqrt,PI,atan2,asin,hypot}=Math;
 const sagittal=a=>[cos(a),sin(a),0];
 const polar=(a,s,r)=>[r*sin(a),-r*cos(a),s];
 const span=(t,start,end)=>smooth((t-start)/(end-start));
 const core=spec=>register({group:'tuki',dose:'Valitse 2–4 tukiliikettä',...spec});
 const warm=spec=>register({group:'verryttely',dose:'Alkuverryttely',...spec});

 core({
  id:'dead-bug',name:'Dead bug',duration:6.4,angle:26,tilt:22,
  tips:['Nosta kädet ylös ja pidä lonkat ja polvet alussa suorassa kulmassa.',
   'Ojenna vastakkainen käsi ja jalka niin pitkälle kuin selän asento säilyy.'],
  phases:[[0,'Ojenna ristikkäin'],[.27,'Palauta keskelle'],[.5,'Vaihda puolta'],[.77,'Palauta keskelle']],
  pose(t){
   const p=body([0,.12,0],-90);
   for(let i=0;i<2;i++){
    const u=wave((t<.5?2*t:2*t-1)), reach=i===Math.floor(2*t)?u:0;
    const kick=i===Math.floor(2*t)?0:u;
    p.knee[i]=add(p.hip[i],mul(sagittal(rad(90-72*kick)),.45));
    p.ankle[i]=add(p.knee[i],mul(sagittal(rad(-13*kick)),.44));
    p.toe[i]=add(p.ankle[i],mul(sagittal(rad(79-26*kick)),.181));
    p.elbow[i]=add(p.shoulder[i],mul(sagittal(rad(94+88*reach)),.305));
    p.hand[i]=add(p.elbow[i],mul(sagittal(rad(86+94*reach)),.31));
   }
   return p;
  }
 });

 // The support elbow and foot stay planted. Link the shoulder to both the hip
 // and the elbow by intersecting the two circles in the plane of the trunk.
 function plank(t,bench){
  const u=span(t,0,.26)-span(t,.72,.99), elbow=[0,.052,0];
  const offset=bench?.282:.098, footY=bench?.516:.056;
  const slope=Math.atan2(offset,1.43)+asin((.357-footY)/hypot(1.43,offset));
  const up=sagittal(slope),side=sagittal(slope+PI/2);
  const ankle=add(sub([0,.357,0],mul(up,1.43)),mul(side,offset));
  let trunk=slope,legDir=up;
  if(!bench){
   legDir=sagittal(lerp(.03,slope,u));
   const hip=add(ankle,mul(legDir,.89)),v=sub(elbow,hip);
   const d=len(v),r=hypot(.54,.098);
   trunk=atan2(v[1],v[0])+Math.acos((d*d+r*r-.305*.305)/(2*d*r))+atan2(.098,.54);
  }
  const normal=sagittal(trunk+PI/2);
  const pelvis=add(add(ankle,mul(legDir,.89)),mul(normal,bench?-.092:.092));
  const p=body(pelvis,90-trunk*180/PI,normal);
  p.elbow[0]=elbow;
  p.hand[0]=[0,.045,.31];
  if(bench){
   arm(p,1,add(p.hip[1],mul(normal,.055)),[0,1,-.4]);
   p.props.push(['box',[ankle[0],.429,0],[.32,.052,.57],'#698096']);
   for(const z of [-.244,.244]){
    p.props.push(['box',[ankle[0],.202,z],[.16,.404,.048],'#43566b']);
   }
  }else{
   p.elbow[1]=add(p.shoulder[1],mul(normal,.305));
   p.hand[1]=add(p.elbow[1],mul(normal,.31));
  }
  for(let i=0;i<2;i++){
   const direction=bench&&i===0?sagittal(asin((p.hip[0][1]-lerp(.06,.324,u))/.89)):legDir;
   p.knee[i]=sub(p.hip[i],mul(direction,.45));
   p.ankle[i]=sub(p.knee[i],mul(direction,.44));
   p.toe[i]=add(sub(p.ankle[i],mul(direction,.04)),[0,0,.177]);
  }
  return p;
 }
 core({
  id:'kylkilankku',name:'Kylkilankku',duration:5.4,angle:12,tilt:10,
  tips:['Aseta kyynärpää olkapään alle ja jalat päällekkäin. Nosta lantio irti lattiasta.',
   'Pidä pää, vartalo ja jalat samassa linjassa. Tee myös toiselle puolelle.'],
  phases:[[0,'Nosta lantio'],[.26,'Pidä linja'],[.72,'Laske hallitusti']],pose:t=>plank(t,false)
 });
 core({
  id:'koopenhamina',name:'Kööpenhamina-lankku',duration:5.4,angle:16,tilt:9,
  tips:['Tue ylempi jalka tukevan penkin päälle. Pidä kyynärpää olkapään alla.',
   'Nosta alempi jalka kohti penkkiä lantio ylhäällä. Tee sama toiselle puolelle.'],
  phases:[[0,'Nosta alempi jalka'],[.26,'Pidä lantio ylhäällä'],[.72,'Laske jalka']],pose:t=>plank(t,true)
 });

 // Stance is tied to floor travel. At toe-off the heel pivots around the
 // planted forefoot. The recovery path is a piecewise cubic in time.
 function gait(t,kind,carry=false){
  const walk=kind===0, fast=kind===2;
  const stride=[1.25,1.75,2.75][kind], stance=[.57,.345,.255][kind];
  const contact=[.305,.202,.221][kind],tip=[.6,.79,.98][kind];
  const phase=2*PI*(t-[.035,.166,.13][kind]);
  const height=[.93,.904,.916][kind]-[.03,.055,.057][kind]*cos(2*phase);
  const p=body([0,height,walk?-.021*sin(2*PI*t):0],walk?2:fast?12:7);
  p.travel=t*stride;
  function pushOff(q){
   const a=tip*span(q,stance*.6,stance);
   const foot=[.177*cos(a)-.04*sin(a),-.04*cos(a)-.177*sin(a),0];
   return [contact-stride*q+.177-foot[0],.04-foot[1],a];
  }
  const path=[
   [[.681,-.39,.225,.82],[.8,-.091,.15,.34],[.901,.211,.11,-.025],[.954,.32,.1,-.19]],
   [[.474,-.555,.456,1.23],[.667,-.201,.323,.72],[.847,.181,.202,.16],[.946,.242,.135,-.04]],
   [[.396,-.65,.627,1.47],[.626,-.119,.454,.79],[.832,.294,.299,.18],[.928,.318,.183,-.08]]
  ][kind];
  const keys=[[stance,...pushOff(stance)],...path,[1,contact,.08,0]];
  function recover(q){
   const n=keys.findIndex(k=>k[0]>=q),a=keys[n-1],b=keys[n],h=b[0]-a[0],u=(q-a[0])/h;
   const tangent=(m,j)=>m===0||m===keys.length-1?(j===1?-stride:0):
    (keys[m+1][j]-keys[m-1][j])/(keys[m+1][0]-keys[m-1][0]);
   return [1,2,3].map(j=>lerp(a[j],b[j],smooth(u))+h*u*(1-u)*((1-u)*tangent(n-1,j)-u*tangent(n,j)));
  }
  for(let i=0;i<2;i++){
   const q=(t+.5*i)%1,s=i?1:-1;
   const [x,y,a]=q<=stance?pushOff(q):recover(q);
   leg(p,i,[x,y,s*(walk?.095:.078)],[1,0,0],[.177*cos(a)-.04*sin(a),-.04*cos(a)-.177*sin(a),0]);
   const swing=-cos(2*PI*(q+(walk?.03:.11)));
   if(carry&&i===1){
    const hand=add(p.shoulder[i],[.025*swing,-.598,.118]);
    arm(p,i,hand,[-1,0,0]);
    p.props.push(['bar',add(hand,[-.135,0,0]),add(hand,[.135,0,0]),.017,'#9bafbf']);
    for(const sign of [-1,1]){
     p.props.push(['bar',add(hand,[.081*sign,0,0]),add(hand,[.145*sign,0,0]),.096,'#506479']);
    }
   }else{
    const alpha=rad((walk?-7:-12)+[17,35,48][kind]*swing);
    const beta=alpha+rad(walk?21:88+7*swing);
    p.elbow[i]=add(p.shoulder[i],polar(alpha,.054*s,.30));
    p.hand[i]=add(p.elbow[i],polar(beta,walk?-.037*s:-.088*s,walk?.308:.297));
   }
  }
  return p;
 }
 core({
  id:'farmarikavely',name:'Farmarikävely yhdellä painolla',duration:1.28,angle:56,tilt:6,
  tips:['Ota paino vain toiseen käteen ja anna käsivarren riippua pitkänä.',
   'Kävele rauhallisesti hartiat samalla korkeudella. Vaihda paino myös toiseen käteen.'],
  phases:[[0,'Astu eteen'],[.5,'Pidä vartalo suorana']],pose:t=>gait(t,0,true)
 });
 core({
  id:'punnerrus',name:'Punnerrus',duration:3.3,angle:14,tilt:12,
  tips:['Tue kämmenet lattiaan hieman hartioita leveämmälle ja pidä vartalo suorana.',
   'Vie kyynärpäitä viistosti taakse ja työnnä itsesi takaisin ylös.'],
  phases:[[0,'Laske rintakehää'],[.47,'Pysäytä hetkeksi'],[.58,'Punnerra ylös']],
  pose(t){
   const u=span(t,0,.47)-span(t,.58,.96),slope=rad(18.1-16.5*u),up=sagittal(slope);
   const p=body(add([0,.193,0],mul(up,.89)),90-slope*180/PI);
   for(let i=0;i<2;i++){
    const s=i?1:-1;
    p.knee[i]=sub(p.hip[i],mul(up,.45));
    p.ankle[i]=sub(p.knee[i],mul(up,.44));
    p.toe[i]=add(p.ankle[i],[.097,-.153,0]);
    arm(p,i,[1.255,.045,.252*s],[-1,0,.57*s]);
   }
   return p;
  }
 });

 warm({
  id:'holkka',name:'Kevyt hölkkä',duration:.84,angle:14,tilt:5,dose:'Alkuun 15 min',
  tips:['Aloita rennosti ja anna käsien liikkua jalkojen vastaparina.',
   'Voit hölkätä myös välissä 2–3 min ja loppuverryttelyssä 5 min sekä vetojen jälkeen 10 min.'],
  phases:[[0,'Jousta askelessa'],[.345,'Anna jalan palautua'],[.5,'Vaihda tukijalkaa'],[.845,'Pidä rytmi']],pose:t=>gait(t,1)
 });
 warm({
  id:'takareiden-pumppaus',name:'Takareiden pumppaus',duration:2.55,angle:19,tilt:6,dose:'Esimerkki jalkojen avauksesta',
  tips:['Ota lyhyt askel, tue etujalan kantapää maahan ja nosta varpaat ylös.',
   'Kallista ylävartaloa lonkista ja palaa heti takaisin. Vaihda myös jalkaa.'],
  phases:[[0,'Vie lantiota taakse'],[.5,'Palaa ylös']],
  pose(t){
   const u=wave(t),p=body([-.012-.145*u,.919-.069*u,0],10+49*u);
   leg(p,0,[.277,.08,-.113],[1,0,0],[.163,.079,0]);
   leg(p,1,[-.209,.08,.113]);
   for(let i=0;i<2;i++){
    const a=rad(8+5*u);
    p.elbow[i]=add(p.shoulder[i],polar(a-.122,0,.305));
    p.hand[i]=add(p.elbow[i],polar(a+.122,0,.31));
   }
   return p;
  }
 });
 warm({
  id:'lantion-avaus',name:'Lantion avaus',duration:3.1,angle:63,tilt:9,
  tips:['Siirrä paino tukijalalle ja nosta toinen polvi eteen.',
   'Avaa polvea sivulle, laske jalka ja tee sama toisella jalalla. Pidä rinta eteenpäin.'],
  phases:[[0,'Nosta polvi eteen'],[.32,'Avaa sivulle'],[.63,'Laske jalka']],
  pose(t){
   const u=span(t,0,.32)-span(t,.63,.97),a=rad(76*u),b=rad(63*(span(t,.32,.63)-span(t,.71,.99)));
   const p=body([0,.9666,-.09*u]);
   leg(p,0,[0,.08,-.11]);
   p.knee[1]=add(p.hip[1],mul([sin(a+.087)*cos(b),-cos(a+.087),sin(a+.087)*sin(b)],.45));
   p.ankle[1]=add(p.knee[1],mul([-sin(.087+.13*u)*cos(b),-cos(.087+.13*u),-sin(.087+.13*u)*sin(b)],.44));
   const footAngle=.222+.17*u;
   p.toe[1]=add(p.ankle[1],mul([cos(footAngle)*cos(b),-sin(footAngle),cos(footAngle)*sin(b)],.181));
   for(let i=0;i<2;i++){
    const s=i?1:-1;
    const direction=[0,-cos(.11+u*.88),s*sin(.11+u*.88)];
    p.elbow[i]=add(p.shoulder[i],mul(direction,.305));
    p.hand[i]=add(p.elbow[i],add([.085,0,0],mul(direction,.298)));
   }
   return p;
  }
 });
 warm({
  id:'kasien-pyoritys',name:'Käsien pyöritys',duration:2.6,angle:38,tilt:6,
  tips:['Pyöritä käsiä rennosti olkapäistä ja pidä rintakehä paikallaan.',
   'Aloita pienellä liikkeellä ja vaihda välillä suuntaa.'],
  phases:[[0,'Vie eteen'],[.25,'Nosta ylös'],[.5,'Kierrä taakse'],[.75,'Laske alas']],
  pose(t){
   const p=body(),a=2*PI*t;
   for(let i=0;i<2;i++){
    const s=i?1:-1;
    const r=.18+.45*smooth(-sin(a));
    const direction=[sin(a)*cos(r),-cos(a)*cos(r),s*sin(r)];
    p.elbow[i]=add(p.shoulder[i],mul(direction,.305));
    p.hand[i]=add(p.elbow[i],mul(direction,.31));
   }
   return p;
  }
 });
 warm({
  id:'selan-avaus',name:'Selän pyöristys',duration:3.6,angle:19,tilt:6,dose:'Esimerkki selän avauksesta',
  tips:['Jousta polvista, ojenna kädet eteen ja pyöristä yläselkää kevyesti.',
   'Tuo käsivarret takaisin alas ja ojenna selkä rauhallisesti.'],
  phases:[[0,'Kurota eteen'],[.36,'Pyöristä yläselkää'],[.55,'Ojenna selkä']],
  pose(t){
   const u=wave(t),pelvis=[-.063*u,.954-.069*u,0],p=body(pelvis);
   p.waist=add(pelvis,mul(sagittal(rad(90-12*u)),.25));
   const chest=add(p.waist,mul(sagittal(rad(90-47*u)),.29));
   p.head=add(chest,mul(sagittal(rad(90-68*u)),.203));
   p.face=sagittal(rad(-68*u));
   for(let i=0;i<2;i++){
    const s=i?1:-1;
    leg(p,i,[0,.08,.13*s]);
    p.shoulder[i]=add(chest,[0,0,.19*s]);
    const a=rad(9+60*span(u,0,.78)),r=.26*u;
    const direction=[sin(a)*cos(r),-cos(a)*cos(r),-s*sin(r)];
    p.elbow[i]=add(p.shoulder[i],mul(direction,.305));
    p.hand[i]=add(p.elbow[i],mul(direction,.31));
   }
   return p;
  }
 });
 warm({
  id:'kylkien-avaus',name:'Kylkien avaus',duration:6.4,angle:81,tilt:6,
  tips:['Nosta toinen käsivarsi ylös ja kurota sivulle, pidä jalat tukevasti maassa.',
   'Palaa keskelle ja toista toiselle puolelle. Pidä molemmat kyljet pitkinä.'],
  phases:[[0,'Nosta käsi'],[.14,'Kurota sivulle'],[.37,'Palaa keskelle'],[.5,'Vaihda puolta'],[.64,'Kurota sivulle']],
  pose(t){
   const q=(t*2)%1,sign=t<.5?1:-1;
   const bend=rad(29)*sign*(span(q,.19,.46)-span(q,.54,.81));
   const lift=rad(177)*(span(q,0,.34)-span(q,.66,1));
   const pelvis=[0,.958,0],p=body(pelvis);
   const axis=a=>[0,cos(a),sin(a)];
   p.waist=add(pelvis,mul(axis(.33*bend),.255));
   const chest=add(p.waist,mul(axis(bend),.285));
   p.head=add(chest,mul(axis(bend),.202));
   for(let i=0;i<2;i++){
    const s=i?1:-1;
    leg(p,i,[0,.08,.20*s]);
    p.shoulder[i]=add(chest,mul(axis(bend+PI/2),.19*s));
    const a=s===sign?PI:PI-s*lift+bend;
    p.elbow[i]=add(p.shoulder[i],mul(axis(a),.305));
    p.hand[i]=add(p.elbow[i],mul(axis(a),.31));
   }
   return p;
  }
 });
 warm({
  id:'kavely',name:'Reipas kävely',duration:1.08,angle:19,tilt:6,dose:'Välissä 2–3 min tai lopuksi 10 min',
  tips:['Anna käsien myötäillä askelia ja rullaa jalkapohjan yli.',
   'Voit palautua avaavien vetojen välissä kävellen 60 sekuntia rauhallisemmin.'],
  phases:[[0,'Rullaa jalan yli'],[.5,'Astu toisella jalalla']],pose:t=>gait(t,0)
 });
 warm({
  id:'avaava-veto',name:'Avaava veto',duration:.72,angle:14,tilt:5,dose:'4 × 50–80 m',
  tips:['Juokse rennon kovaa ja anna käsien rytmittää askelta. Pidä hartiat rentoina.',
   'Kävele vetojen välissä 60 sekuntia. Vedot kuuluvat sekä väli- että loppuverryttelyyn.'],
  phases:[[0,'Ota askel vastaan'],[.255,'Ponnista'],[.5,'Vaihda tukijalkaa'],[.755,'Pidä rytmi']],pose:t=>gait(t,2)
 });
}

{
 // A beat is one landing interval. Each leg has planted intervals (toe fixed
 // in world space), linked by swing keyframes in joint angles. A stride may
 // contain several contacts on the same foot, e.g. step-hop and bounding.
 const sin=a=>Math.sin(rad(a)),cos=a=>Math.cos(rad(a));
 const wrap=(t,n)=>t-n*Math.floor(t/n);
 const flat=Math.atan2(.04,.177)*180/Math.PI, sole=Math.hypot(.177,.04);
 const foot=a=>[sole*cos(a),sole*sin(a),0];
 const segment=(a,d,yaw=0)=>[d*sin(a)*cos(yaw),-d*cos(a),d*sin(a)*sin(yaw)];

 // Monotone cubic interpolation, retaining deliberate holds at local extrema.
 function track(keys) {
   const slopes=keys.map((row,k)=>row.slice(1).map((v,j)=>{
     if(!k || k===keys.length-1)return 0;
     const a=keys[k-1],b=keys[k+1],m=(v-a[j+1])/(row[0]-a[0]),n=(b[j+1]-v)/(b[0]-row[0]);
     return m*n>0 ? 2*m*n/(m+n) : 0;
   }));
   return t=>{
     let k=0;
     while(k<keys.length-2 && t>keys[k+1][0])k++;
     const a=keys[k],b=keys[k+1],d=b[0]-a[0],x=Math.max(0,Math.min(1,(t-a[0])/d));
     return slopes[k].map((m,j)=>lerp(a[j+1],b[j+1],smooth(x))+
       d*x*(1-x)*((1-x)*m-x*slopes[k+1][j]));
   };
 }
 function cyclic(n,keys) {
   const shift=(key,d)=>[key[0]+d,...key.slice(1)];
   const f=track([shift(keys[keys.length-2],-n),shift(keys[keys.length-1],-n),
     ...keys,shift(keys[0],n),shift(keys[1],n)]);
   return t=>f(wrap(t,n));
 }
 function swingArms(p,i,upper,lower) {
   const s=i===0?-1:1;
   p.elbow[i]=add(p.shoulder[i],segment(upper,.305,-s*4));
   p.hand[i]=add(p.elbow[i],segment(lower,.31,-s*8));
 }
 function swingLeg(p,i,thigh,shin,pitch) {
   const k=add(p.hip[i],segment(thigh,.45)),a=add(k,segment(shin,.44)),f=foot(pitch);
   const floor=Math.max(.08,.04-f[1]);
   if(a[1]<floor)leg(p,i,[a[0],floor,a[2]],[1,0,0],f);
   else {p.knee[i]=k;p.ankle[i]=a;p.toe[i]=add(a,f)}
 }
 const plant=(start,end,toe,arrival=22,exit=52,low=flat)=>({start,end,toe,arrival,exit,low});

 function gait({beats,distance,shape,air=[],legs,arms,offset=beats/2,travel}){
   const advance=travel||((u)=>u*distance/beats);
   const path=cyclic(beats,shape);
   function grounded(c,u){
     const f=(u-c.start)/(c.end-c.start);
     const pitch=f<.38 ? lerp(c.arrival,c.low,smooth(f/.38)) : lerp(c.low,c.exit,smooth((f-.38)/.62));
     const soleVector=foot(-pitch);
     return [c.toe+advance(c.start)-advance(u)-soleVector[0],.04-soleVector[1],-pitch];
   }
   function trunk(u){
     const [base,lean]=path(u);
     let y=base;
     for(const [a,b,h] of air)if(u>a && u<b){
       const s=(u-a)/(b-a);
       y=lerp(path(a)[0],path(b)[0],s)+4*h*s*(1-s);
     }
     for(let i=0;i<2;i++){
       const t=wrap(u+i*offset,beats);
       for(const c of legs[i])if(c.start<=t && t<=c.end){
         const [x,ay]=grounded(c,t);
         y=Math.min(y,ay+Math.sqrt(.889**2-x*x));
       }
     }
     return [y,lean];
   }
   function endAngles(c,t,i){
     const [x,ay,pitch]=grounded(c,t),dy=trunk(wrap(t-i*offset,beats))[0]-ay;
     const d=Math.hypot(x,dy),q=Math.atan2(x,dy),deg=180/Math.PI;
     const alpha=r=>Math.acos(Math.min(1,Math.max(-1,r)));
     return [t,deg*(q+alpha((d*d+.45**2-.44**2)/(.9*d))),
       deg*(q-alpha((d*d+.44**2-.45**2)/(.88*d))),pitch];
   }
   const legTracks=legs.map((rows,i)=>{
     const keys=[];
     for(const row of rows) {
       if(Array.isArray(row))keys.push(row);
       else keys.push(endAngles(row,row.start,i),endAngles(row,row.end,i));
     }
     return cyclic(beats,keys.filter(row=>row[0]<beats));
   });
   const armTracks=arms.map(rows=>cyclic(beats,rows));
   return t=>{
     const u=t*beats,[y,lean]=trunk(u);
     const p=body([0,y,0],lean);
     p.travel=advance(u);
     for(let i=0;i<2;i++){
       const s=wrap(u+i*offset,beats);
       const c=legs[i].find(c=>s>=c.start&&s<=c.end);
       if(c){
         const [x,ay,pitch]=grounded(c,s);
         leg(p,i,[x,ay,p.hip[i][2]],[1,0,0],foot(pitch));
       } else swingLeg(p,i,...legTracks[i](s));
       swingArms(p,i,...armTracks[i](s));
     }
     return p;
   };
 }
 // Start and end a stride at the same landing. Thigh and shin angles
 // are relative to the downward vertical. Foot pitch is relative to level.
 const pair=x=>[x,x];
 function alternating({step,stance,land,low,lift,rise,lean=5,toe,entry,exit,heel,
                       swing,armPeak=1.53,reach=32,back=-57}){
   const c=stance,contact=plant(0,c,toe,entry,exit,heel);
   const half=[[0,land,lean],[.4*c,low,lean+2],[Math.min(.99,c),lift,lean-1]];
   if(c>=1)half.pop();
   return gait({beats:2,distance:2*step,shape:[...half,...half.map(([t,h,r])=>[1+t,h,r])],
     air:c<1?[[c,1,rise],[1+c,2,rise]]:[],
     legs:pair([contact,...swing]),
     arms:pair([[armPeak-1,reach,reach+95],[armPeak,back,back+80]])});
 }
 const coord=(id,name,duration,angle,phases,tips,pose)=>register({
   group:'koordinaatio',id,name,duration,angle,tilt:6,phases,tips,pose,dose:'1–3 sarjaa × 10–20 toistoa'
 });
 const jump=(id,name,duration,phases,tips,pose)=>register({
   group:'loikat',id,name,duration,angle:14,tilt:6,phases,tips,pose,dose:'1–3 kierrosta'
 });
 coord('pakarajuoksu','Kantapäät pakaroihin',1.18,13,
   [[0,'Ponnista päkiältä'],[.32,'Nosta kanta'],[.5,'Vaihda jalkaa'],[.82,'Nosta toinen kanta']],
   ['Nosta kantapää suoraan pakaran alle. Pidä polvi lähellä tukijalan polvea.',
    'Etene pienin, tihein askelin. Anna käsien rytmittää liikettä.'],
   alternating({step:.375,stance:.56,toe:.21,land:.965,low:.931,lift:1.027,rise:.034,exit:42,
     armPeak:1.36,reach:24,back:-44,
     swing:[[.79,4,-72,-78],[1.09,33,-114,-124],[1.36,41,-96,-106],
            [1.71,30,-32,-39],[1.88,19,-7,-19]]}));
 coord('polvennostojuoksu','Polvennostojuoksu',1.24,17,
   [[0,'Ponnista ylös'],[.26,'Reisi vaakaan'],[.5,'Vaihda jalkaa'],[.76,'Reisi vaakaan']],
   ['Nosta polvet vuorotellen lantion korkeudelle. Pidä lantio ylhäällä.',
    'Tuo vastakkainen käsi eteen ja palauta jalka nopeasti vartalon alle.'],
   alternating({step:.375,stance:.56,toe:.206,land:.96,low:.923,lift:1.035,rise:.04,exit:46,
     swing:[[.78,19,-55,-62],[1.1,62,-48,-43],[1.52,90,-10,-3],
            [1.72,74,-4,-1],[1.9,38,-8,-11]]}));
 coord('saksijuoksu','Saksijuoksu',1.34,13,
   [[0,'Ponnista matalasti'],[.31,'Sakset auki'],[.5,'Vaihda jalkaa'],[.81,'Sakset auki']],
   ['Heilauta lähes suoraa jalkaa lonkasta eteen ja pyyhkäise päkiä takaisin alle.',
    'Pidä keskivartalo pitkänä ja kädet rennossa juoksurytmissä.'],
   alternating({step:.875,stance:.42,toe:.322,land:.974,low:.957,lift:1.007,rise:.055,
     lean:2,entry:22,exit:38,armPeak:1.57,reach:24,back:-45,
     swing:[[.63,-19,-25,-35],[.86,-8,-17,-22],[1.16,19,10,-3],
            [1.56,44,37,16],[1.83,32,25,4]]}));

 const skipLegs=[plant(0,.47,.198,23,48),[.72,3,-17,-37],
   plant(1,1.66,.25,24,51),[1.93,19,-63,-65],[2.23,63,-46,-39],
   [2.58,90,-8,-3],[2.95,84,-10,-4],[3.36,64,-12,-12],[3.77,35,-6,-12]];
 const skipHalf=[[0,.966,5],[.18,.898,8],[.47,1.034,3],[1,.957,4],[1.24,.919,7],[1.66,1.039,4]];
 coord('inkkarihyppely','Polvennostoloikka eli inkkarihyppely',2.24,16,
   [[0,'Askel ja ponnistus'],[.12,'Polvi ylös'],[.25,'Alas samalle jalalle'],[.5,'Vaihda puolta'],[.75,'Alas samalle jalalle']],
   ['Ponnista yhdellä jalalla ja laskeudu samalle jalalle. Vaihda sitten puolta.',
    'Vie vapaa polvi ja vastakkainen käsi yhtä aikaa ylös.'],
   gait({beats:4,distance:2,shape:[...skipHalf,...skipHalf.map(([t,h,r])=>[t+2,h,r])],
     air:[[.47,1,.135],[1.66,2,.021],[2.47,3,.135],[3.66,4,.021]],legs:pair(skipLegs),
     arms:pair([[.65,46,136],[1.17,33,124],[2.65,-62,21],[3.17,-53,31]])}));
 coord('tripling','Tripling',1,21,
   [[0,'Päkiä maahan'],[.18,'Kanta käy alhaalla'],[.36,'Rullaa päkiälle'],[.5,'Vaihda jalkaa']],
   ['Tee lyhyitä ja nopeita askelia. Anna kantapään laskea kevyesti päkiäkontaktin jälkeen.',
    'Rullaa takaisin päkiälle ja nosta kantaa. Etene vain vähän kerrallaan.'],
   alternating({step:.125,stance:1.08,toe:.193,land:.958,low:.945,entry:28,exit:49,lean:3,
     armPeak:1.4,reach:9,back:-27,
     swing:[[1.33,30,-31,-54],[1.55,32,-22,-39],[1.84,25,-10,-24]]}));
 coord('kuopaisukavely','Kuopaisukävely',2.8,13,
   [[0,'Nosta polvi'],[.22,'Ojenna sääri'],[.35,'Kuopaise alle'],[.5,'Vaihda jalkaa'],[.85,'Kuopaise alle']],
   ['Nosta reisi eteen ja ojenna sääri hallitusti. Vedä varpaita kevyesti kohti säärtä.',
    'Pyyhkäise jalka alas ja taakse vartalon alle. Pidä kävelyrytmi.'],
   alternating({step:.5,stance:1.04,toe:.265,land:.954,low:.932,entry:18,exit:57,lean:4,
     armPeak:1.55,reach:28,back:-50,
     swing:[[1.21,29,-67,-69],[1.43,85,-18,-11],[1.63,80,40,19],
            [1.75,62,47,19],[1.92,28,17,0]]}));

 // Marching variations with weight transfer over a planted foot. In the
 // lateral version, rotate the whole raised leg out from the hip joint.
 function march(sideways) {
   return t=>{
     const u=2*t,i=u<1?1:0,s=i?1:-1,f=u%1;
     const lift=smooth((f-.075)/.245)*smooth((.925-f)/.245);
     const turn=sideways?68*s*smooth((f-.32)/.16)*smooth((.72-f)/.15):0;
     const balance=smooth(f/.2)*smooth((1-f)/.2);
     const p=body([0,.951+.012*balance,-s*.075*balance],3);
     for(let j=0;j<2;j++){
       const z=j?.092:-.092;
       leg(p,j,[0,.08,z]);
       const a=j===i?-12-42*lift:-12+44*lift;
       swingArms(p,j,a,a+86);
     }
     const k=add(p.hip[i],segment(90,.45,turn));
     const ankle=add(k,segment(-6,.44,turn));
     const dest=mix(p.ankle[i],ankle,lift);
     const yaw=turn*lift;
     leg(p,i,dest,[cos(yaw),0,sin(yaw)],[.177*cos(yaw),-.04*(1-lift),.177*sin(yaw)]);
     return p;
   };
 }
 coord('polvi-sivulle','Polvennosto eteen ja sivulle',5,66,
   [[0,'Nosta polvi eteen'],[.16,'Avaa sivulle'],[.285,'Palauta eteen'],[.36,'Laske alas'],[.5,'Toista toisella jalalla']],
   ['Nosta koukistettu polvi eteen. Avaa jalka lonkasta sivulle ja palauta eteen.',
    'Pidä rintakehä eteenpäin ja tukijalka vakaana koko liikkeen ajan.'],march(true));
 coord('polvi-vuorotellen','Polvennosto vuorotellen',3.2,32,
   [[0,'Nosta polvi'],[.16,'Pidä tasapaino'],[.34,'Laske jalka'],[.5,'Vaihda puolta']],
   ['Siirrä paino tukijalalle ja nosta vastakkainen polvi hallitusti lantion korkeudelle.',
    'Pysäytä hetkeksi. Laske jalka maahan ennen seuraavaa nostoa.'],march(false));
 coord('polvi-vaihto','Polvennosto ja nopea vaihto',1.95,22,
   [[0,'Pidä polvi ylhäällä'],[.32,'Vaihda ilmassa'],[.5,'Pysäytä asento'],[.82,'Vaihda ilmassa']],
   ['Pidä toinen polvi korkealla. Vaihda jalkojen paikat yhdellä pienellä hypyllä.',
    'Vakauta asento ennen uutta vaihtoa. Anna käsien vaihtaa rytmiä jalkojen mukana.'],
   gait({beats:2,distance:0,shape:[[0,.962,4],[.12,.916,7],[.27,.963,3],[.54,.963,3],[.62,.929,6],[.73,1.019,4],
       [1,.962,4],[1.12,.916,7],[1.27,.963,3],[1.54,.963,3],[1.62,.929,6],[1.73,1.019,4]],
     air:[[.73,1,.055],[1.73,2,.055]],
     legs:pair([plant(0,.73,.147,21,38),[.85,45,-36,-33],[1.05,87,-8,-4],[1.63,87,-8,-4],[1.83,52,-7,-5]]),
     arms:pair([[.1,29,127],[.64,29,127],[1.1,-54,28],[1.64,-54,28]])}));

 const boundPhases=[[0,'Jousta ja ponnista'],[.19,'Ojenna tukijalka'],[.37,'Valmistele alastulo'],[.5,'Vaihda jalkaa']];
 jump('juoksuloikka-pitka','Juoksuloikka pitkällä askeleella',1.86,boundPhases,
   ['Suuntaa ponnistus eteenpäin. Vie vapaa reisi ja vastakkainen käsi eteen.',
    'Pyyhkäise jalka alle ja jatka joustavasti seuraavaan loikkaan.'],
   alternating({step:2,stance:.34,toe:.437,land:.936,low:.875,heel:18,lift:1.022,rise:.141,
     lean:12,entry:21,exit:63,armPeak:1.47,reach:47,back:-71,
     swing:[[.56,-24,-39,-64],[.83,-7,-81,-90],[1.13,55,-63,-56],[1.47,91,-8,-2],
            [1.68,77,13,-1],[1.85,50,24,4]]}));
 jump('juoksuloikka-korkea','Juoksuloikka korkealle',2.03,boundPhases,
   ['Lyhennä askelta ja suuntaa ponnistus ylös. Nosta vapaa polvi ripeästi.',
    'Pidä ylävartalo pitkänä. Jousta alastulossa ja jatka toisella jalalla.'],
   alternating({step:1.125,stance:.36,toe:.309,land:.959,low:.878,heel:18,lift:1.053,rise:.237,
     lean:5,entry:22,exit:59,armPeak:1.48,reach:58,back:-64,
     swing:[[.58,-9,-28,-55],[.84,5,-75,-77],[1.14,65,-51,-48],[1.49,94,-8,-2],
            [1.69,83,-4,-3],[1.86,49,-6,-9]]}));

 const hopShape=[[0,.951,11],[.17,.862,16],[.377,1.055,8]];
 const hopFoot=plant(0,.377,.366,24,60,21);
 const hopLeg=[hopFoot,[.58,-6,-38,-53],[.78,26,-18,-24],[.9,30,4,-11]];
 const freeLeg=[[0,7,-73,-81],[.14,-2,-88,-93],[.44,75,-24,-29],[.62,74,-25,-30],[.83,40,-45,-52]];
 const hopArm=[[.12,-61,24],[.49,42,137],[.65,39,132]];
 const freeArm=[[.12,35,119],[.49,-62,18],[.65,-57,22]];
 jump('kinkka','Kinkka ilman väliaskelta',1.05,
   [[0,'Jousta'],[.17,'Ponnista'],[.38,'Vapaa polvi eteen'],[.72,'Alas samalle jalalle']],
   ['Ponnista ja laskeudu samalla jalalla. Rytmitä loikka vapaan jalan heilautuksella.',
    'Jousta alastulossa, jatka seuraavaan loikkaan ja tee sarja myös toisella jalalla.'],
   gait({beats:1,distance:1.25,shape:hopShape,air:[[.377,1,.142]],offset:0,
     legs:[freeLeg,hopLeg],arms:[freeArm,hopArm]}));
 jump('kinkka-valiaskeleella','Kinkka väliaskelluksella',1.96,
   [[0,'Jousta ja ponnista'],[.19,'Polvi eteen'],[.5,'Alas samalle jalalle'],[.75,'Ota väliaskel']],
   ['Ponnista yhdellä jalalla ja laskeudu samalle jalalle. Astu sitten toisella jalalla.',
    'Palaa ponnistusjalalle ja toista. Tee sarja myös toiselle puolelle.'],
   gait({beats:2,distance:2.5,offset:0,shape:[...hopShape,[1,.934,12],[1.12,.86,16],
       [1.35,1.006,9],[1.5,.949,9],[1.64,.901,13],[1.86,1.015,8]],
     air:[[.377,1,.142],[1.35,1.5,.018],[1.86,2,.018]],
     legs:[[...freeLeg.slice(0,4),[.98,54,-38,-41],[1.27,58,-6,-8],[1.43,32,3,-7],plant(1.5,1.86,.293,22,54)],
       [...hopLeg,plant(1,1.35,.313,19,52,19),[1.54,14,-63,-67],[1.73,54,-18,-24],[1.9,41,3,-9]]],
     arms:[[...freeArm,[1.22,-47,34],[1.74,28,116]],[...hopArm,[1.22,29,116],[1.74,-47,34]]]}));

 const doubleShape=[[0,.852,28],[.22,.75,45],[.44,1.066,21],[.59,1.014,15],[.81,.94,27]];
 // Preserve horizontal velocity in the air; the hips fold back only on contact.
 const doublePath=u=>1.64*u-.14*smooth(u/.44)-(u<.44 ? .098*wave(u/.44):0);
 const doubleArms=[[0,26,62],[.23,-79,-60],[.49,84,119],[.68,76,108],[.88,42,75]];
 const doubleLeg=[plant(0,.44,.497,flat,65),[.57,-18,-41,-68],[.74,54,-31,-34],[.89,61,7,-7]];
 jump('tasaloikka','Tasaloikka ilman väliaskelta',1.2,
   [[0,'Jousta ja vie kädet taakse'],[.22,'Ponnista kahdella jalalla'],[.44,'Heilauta kädet eteen'],[.75,'Tuo jalat eteen']],
   ['Vie lantio taakse ja heilauta kädet taakse. Ojenna jalat ja vie kädet eteen.',
    'Laskeudu molemmille jaloille yhtä aikaa ja jousta lonkista ja polvista.'],
   gait({beats:1,distance:1.5,offset:0,travel:doublePath,shape:doubleShape,air:[[.44,1,.156]],
     legs:pair(doubleLeg),arms:pair(doubleArms)}));
 const walkToStart=track([[1,1.5],[1.25,1.78],[1.7,2.14],[2,2.25]]);
 const between=u=>u<.44 ? .5*(u/.44)**1.8:u<=1?1.5-(1-u)/.56:walkToStart(u)[0];
 const stepStart=plant(0,.44,.427,flat,65);
 jump('tasaloikka-valiaskeleella','Tasaloikka väliaskelluksella',2.45,
   [[0,'Jousta'],[.11,'Ponnista tasajalkaa'],[.37,'Tuo jalat eteen'],[.5,'Laskeudu tasajalkaa'],[.62,'Askel ja jalat yhteen']],
   ['Ponnista molemmilla jaloilla ja laskeudu tasajalkaa. Jousta polvista.',
    'Ota lyhyt askel eteen, tuo toinen jalka rinnalle ja valmistaudu uuteen ponnistukseen.'],
   gait({beats:2,distance:2.25,offset:0,
     travel:between,
     shape:[...doubleShape,[1,.863,28],[1.15,.782,41],[1.34,.88,14],[1.62,.83,10],[1.81,.869,8]],
     air:[[.44,1,.156]],
     legs:[[stepStart,...doubleLeg.slice(1),plant(1,1.665,.49,flat,43),[1.798,35,-37,-43],[1.9,35,5,-10]],
       [stepStart,...doubleLeg.slice(1),plant(1,1.24,.49,flat,30),[1.38,49,-13,-24],
         plant(1.62,2,.427+2.25-between(1.62),flat,flat)]],
     arms:[[...doubleArms,[1.14,44,83],[1.49,28,96],[1.77,-28,43]],
       [...doubleArms,[1.14,44,83],[1.49,-42,33],[1.77,25,95]]]}));
}

{
 // The animation shows entry, a shortened hold and release. The dose is the actual hold.
 const stretch=(id,name,action,tips,angle,tilt,pose,both=false)=>register({
  group:'huolto',id,name,dose:both?'10–20 s':'10–20 s / puoli',tips,angle,tilt,
  phases:[[0,'Alkuasento'],[.08,action],[.39,'Pidä venytys'],[.74,'Palaa rauhassa']],
  duration:6,pose:t=>pose(smooth((t-.08)/.31)-smooth((t-.74)/.26))
 });
 const {sin,cos,sqrt}=Math;
 const reach=(p,i,target,pole)=>{
  const v=sub(target,p.shoulder[i]);
  // Let the hands reach the support only once it is in range.
  arm(p,i,add(p.shoulder[i],mul(v,Math.min(1,.61/len(v)))),pole);
 };

 // The back heel and both palms stay put. Only the bent-knee version
 // advances the knee independently of the thigh.
 function calf(u,bent){
  const shin=rad(bent?18+16*u:20+9*u), thigh=bent?rad(13-7*u):shin;
  const knee=[.44*sin(shin),.08+.44*cos(shin),.092];
  const p=body([knee[0]+.45*sin(thigh),knee[1]+.45*cos(thigh),0],bent?21+7*u:20+9*u);
  p.knee[1]=knee;
  p.ankle[1]=[0,.08,.092];
  p.toe[1]=[.177,.04,.092];
  leg(p,0,[bent?.46:.59,.08,-.092]);
  const wall=bent?1.04:1.10;
  for(const s of [-1,1])arm(p,(s+1)/2,[wall-.035,1.34,.214*s],[0,-1,.6*s]);
  p.palmDir=[[0,1,0],[0,1,0]];
  p.props.push(['box',[wall+.024,.89,0],[.048,1.78,.78],'#48687d']);
  return p;
 }
 stretch('pohje-suora','Pohje suoralla jalalla','Nojaa eteen',[
  'Tue kädet seinään ja astu venytettävällä jalalla taakse.',
  'Koukista etupolvea. Pidä takajalka suorana ja kantapää lattiassa.'
 ],-16,6,u=>calf(u,false));
 stretch('pohje-akilles','Pohje ja akillesjänne','Vie polvea eteen',[
  'Ota lyhyt käyntiasento ja tue kädet seinään.',
  'Koukista takapolvea kohti seinää. Pidä takajalan kantapää lattiassa.'
 ],-17,7,u=>calf(u,true));

 // Knees and the tops of the feet stay on the mat as the hips move back.
 function kneel(p,i){
  const z=p.hip[i][2];
  p.knee[i]=[0,.067,z];
  p.ankle[i]=[-.44,.06,z];
  p.toe[i]=[-.617,.022,z];
 }
 stretch('saaren-etuosa','Säären ja nilkan etuosa','Istu kantapäille',[
  'Asetu polvillesi. Ojenna nilkat ja laske jalkapöydät lattiaan.',
  'Laske lantio hitaasti kohti kantapäitä. Pidä nilkat suorassa linjassa.'
 ],-25,10,u=>{
  const a=rad(31+35*u),p=body([-.45*sin(a),.067+.45*cos(a),0],13-8*u);
  for(const i of [0,1]){
   kneel(p,i);
   const onThigh=add(mix(p.hip[i],p.knee[i],.26+.2*u),[.082*cos(a),.082*sin(a),i?.04:-.04]);
   arm(p,i,onThigh,[-1,0,i?.75:-.75]);
  }
  return p;
 },true);

 // Hinge at the hips without sliding the heel. Shortening heel reach in the
 // second version keeps a small bend in the front knee throughout the stretch.
 function hamstring(u,bent){
  const x=-.318,y=.067+sqrt(.45**2-x*x),p=body([x,y,0],46+35*u);
  kneel(p,0);
  const ankleY=bent?.086:.075,heel=x+sqrt((bent?.864:.89)**2-(y-ankleY)**2);
  leg(p,1,[heel,ankleY,.092],[0,1,0]);
  const [dx,dy]=unit(sub(p.ankle[1],p.knee[1]));
  p.toe[1]=add(p.ankle[1],[-.181*dy,.181*dx,0]);
  for(const i of [0,1])reach(p,i,[.297,.043,i?.3:-.122],[-.7,0,i?1:-1]);
  return p;
 }
 stretch('takareisi-suora','Takareisi suoralla jalalla','Kallistu lonkista',[
  'Istu toisen jalan varaan ja ojenna toinen jalka eteen kantapää lattiassa.',
  'Vie rintaa kohti polvea selkä suorana. Tue kädet lattiaan jalan molemmin puolin.'
 ],18,10,u=>hamstring(u,false));
 stretch('takareisi-koukussa','Takareisi polvi koukussa','Kallistu lonkista',[
  'Tuo polvi-istunnasta toinen jalka eteen. Jätä etupolvi hieman koukkuun.',
  'Pidä selkä suorana ja vie rintaa kohti polvea. Tue kädet lattiaan jalan viereen.'
 ],17,10,u=>hamstring(u,true));

 stretch('etureisi-polvillaan','Etureisi polviseisonnassa','Vedä nilkkaa lähemmäs',[
  'Asetu toispolviseisontaan. Tartu takajalan nilkkaan saman puolen kädellä.',
  'Tuo kantapäätä kohti pakaraa. Pidä selkä suorana ja vältä alaselän notkistumista.'
 ],20,7,u=>{
  const a=rad(8+2*u),b=rad(26-14*u);
  const p=body([.45*sin(a),.067+.45*cos(a),0]);
  leg(p,0,[.512,.08,-.092]);
  p.knee[1]=[0,.067,.092];
  p.ankle[1]=[-.44*sin(b),.067+.44*cos(b),.092];
  p.toe[1]=add(p.ankle[1],[-.181*sin(b),.181*cos(b),0]);
  arm(p,1,add(p.ankle[1],[-.01,.047,.044]),[-1,0,.7]);
  arm(p,0,add(p.knee[0],[-.052,.069,-.032]),[-1,0,-.8]);
  return p;
 });
 stretch('etureisi-maaten','Etureisi vatsamakuulla','Tuo kantapää lähelle',[
  'Asetu vatsallesi kyynärnojaan ja tartu venytettävän jalan nilkkaan.',
  'Vedä kantapäätä kohti pakaraa. Anna lantion ja reiden levätä alustalla.'
 ],16,14,u=>{
  const p=body([0,.12,0],71,[-.17,0,.985]);
  // Keep the pelvis square while the reaching shoulder rotates back.
  p.hip=[[0,.12,-.092],[0,.12,.092]];
  const dx=sqrt(.45**2-(.12-.067)**2);
  p.knee=[[-dx,.067,-.092],[-dx,.067,.092]];
  p.ankle[0]=[-dx-.44,.06,-.092];
  p.toe[0]=[-dx-.617,.022,-.092];
  const b=rad(43+17*u);
  p.ankle[1]=add(p.knee[1],[.44*sin(b),.44*cos(b),0]);
  p.toe[1]=add(p.ankle[1],[.181*sin(b),.181*cos(b),0]);
  arm(p,1,add(p.ankle[1],[.04,.015,.045]),[0,1,.6]);
  const e=sqrt(.305**2-(p.shoulder[0][1]-.051)**2);
  p.elbow[0]=[p.shoulder[0][0]+e,.051,p.shoulder[0][2]];
  p.hand[0]=add(p.elbow[0],[.31,-.01,0]);
  p.face=[.67,-.74,0];
  return p;
 });

 stretch('pakara-tasolla','Pakara tasoa vasten','Siirrä painoa eteen',[
  'Nosta koukistettu jalka noin lantion korkuiselle tasolle. Anna polven avautua sivulle.',
  'Siirrä painoa jalan päälle kallistumalla lonkista. Pidä selkä suorana.'
 ],62,24,u=>{
  const p=body([0,.97,0],14+36*u);
  const h=.853;
  p.props.push(['box',[.434,h-.032,.14],[.61,.064,1.06],'#50758d']);
  for(const x of [.18,.686])for(const z of [-.334,.61])
   p.props.push(['box',[x,(h-.064)/2,z],[.055,h-.064,.055],'#35516a']);
  leg(p,1,[.39,h+.055,-.044],[0,0,1],[.18,0,-.017]);
  p.soleUp=[null,unit([-.135,0,1])];
  reach(p,0,[.324,h+.044,-.291],[-1,0,-.72]);
  reach(p,1,[.324,h+.044,.544],[-1,0,.72]);
  p.palmDir=[[1,0,0],[1,0,0]];
  return p;
 });
 register({group:'huolto',id:'lonkankoukistajat-askel',name:'Lonkankoukistajan pumppaus',
  dose:'10–20 s / puoli',duration:3.4,angle:-16,tilt:6,
  tips:[
   'Ota pitkä askel eteen. Tue takajalka varpaille ja pidä etupolvi noin suorassa kulmassa.',
   'Laske ja nosta lantiota rauhallisesti pienellä liikkeellä. Pidä lantio suorassa.'
  ],
  phases:[[0,'Laske lantiota'],[.5,'Nosta hieman']],
  pose(t){
   const y=.625-.108*wave(t),x=-.694+sqrt(.875**2-(y-.214)**2);
   const p=body([x,y,0],25);
   leg(p,0,[.554,.08,-.092]);
   leg(p,1,[-.694,.214,.092],[0,-1,0],[.074,-.166,0]);
   for(const i of [0,1])arm(p,i,add(mix(p.hip[0],p.knee[0],.78),[0,.08,i?.067:-.067]),[-1,0,i?.9:-.9]);
   return p;
  }
 });
 stretch('nivuset','Nivuset istuen','Ohjaa polvia alas',[
  'Istu lattialle ja tuo jalkapohjat vastakkain. Anna polvien avautua sivuille.',
  'Paina polvia kevyesti kohti lattiaa. Pidä selkä pitkänä.'
 ],78,21,u=>{
  const p=body([0,.118,0],12+6*u),a=rad(37-27*u);
  p.soleUp=[[0,0,-1],[0,0,1]];
  for(const s of [-1,1]){
   const i=(s+1)/2;
   leg(p,i,[.39,.055,.079*s],[0,sin(a),s*cos(a)],[.177,0,-.04*s]);
   arm(p,i,add(p.knee[i],[-.028,.076,0]),[-1,0,s]);
  }
  return p;
 },true);
}

{
 // All stretches use the same abbreviated approach, hold and return.
 const rise=t=>smooth((t-.07)/.30)*smooth((.98-t)/.28);
 const stretch=(start,action,end)=>[[0,start],[.07,action],[.37,'Pidä kevyt venytys'],[.70,end]];
 const arc=(a,r)=>[r*Math.cos(a),r*Math.sin(a),0];
 const sides=[-1,1];

 register({
  group:'huolto',id:'vatsat',name:'Vatsalihasten venytys',dose:'10–20 s',
  tips:['Aseta kämmenet hartioiden viereen ja jännitä pakaroita kevyesti.',
        'Pidä lantio alustalla. Nosta rintaa rauhallisesti käsillä auttaen.'],
  phases:stretch('Asetu vatsallesi','Kohota rintaa','Laskeudu rauhassa'),
  duration:6,angle:16,tilt:9,
  pose(t){
   const f=rise(t),pelvis=[0,.117,0],p=body(pelvis,90);
   const chestAngle=rad(5+51*f);
   p.waist=add(pelvis,arc(rad(1+26*f),.22));
   const chest=add(p.waist,arc(chestAngle,.32));
   p.head=add(chest,arc(chestAngle+.10,.2));
   p.face=arc(chestAngle-rad(80),1);
   sides.forEach((s,i)=>{
    p.shoulder[i]=add(chest,[0,0,s*.19]);
    arm(p,i,[.488,.04,s*.24],[-1,.05,s*.24]);
    p.knee[i]=add(p.hip[i],arc(rad(184),.45));
    p.ankle[i]=add(p.knee[i],arc(rad(179),.44));
    p.toe[i]=add(p.ankle[i],[-.174,-.049,0]);
   });
   return p;
  }
 });

 register({
  group:'huolto',id:'kyljet',name:'Kyljen venytys',dose:'10–20 s / puoli',
  tips:['Asetu kyljellesi kyynärvarren varaan. Tuo ylempi jalka koukkuun eteen.',
        'Pidä lantio maassa ja kohota rintakehää, kunnes tunnet kevyen venytyksen alemmassa kyljessä.'],
  phases:stretch('Asetu kyljellesi','Paina kyynärvartta alustaan','Laske rintakehä'),
  duration:6,angle:24,tilt:14,
  pose(t){
   const a=rad(12+16*rise(t)),pelvis=[0,.18,0],p=body(pelvis,90,[0,1,0]);
   const side=arc(a+Math.PI/2,.19);
   const chest=add(pelvis,arc(a,.54));
   // The lower forearm stays planted as the torso shifts over the elbow.
   const elbow=[.43,.055,.254],d=sub(sub(chest,side),elbow);
   chest[2]=elbow[2]-Math.sqrt(.305**2-d[0]**2-d[1]**2);
   p.shoulder=[sub(chest,side),add(chest,side)];
   p.elbow[0]=elbow;
   p.hand[0]=add(elbow,[0,-.015,.3096]);
   arm(p,1,[.035,.373,0],[0,1,-.55]);
   p.head=add(chest,arc(a,.2));
   p.face=[0,0,1];
   p.knee[0]=[-.45,.088,0];
   p.ankle[0]=[-.89,.083,0];
   p.toe[0]=[-.967,.068,.163];
   leg(p,1,[-.214,.08,.546],[1,.12,1],[-.032,-.04,.174]);
   return p;
  }
 });

 register({
  group:'huolto',id:'selka',name:'Selän pyöristys · lyhyt liikerata',dose:'10–20 s',
  tips:['Aloita selinmakuulta polvet koukussa. Pyöristä selkää ja vie polvia kohti hartioita.',
        'Pidä pää paikallaan ja paino yläselällä. Jätä niska vapaaksi kuormituksesta.'],
  phases:stretch('Nosta jalat koukkuun','Rullaa lantiota ylös','Laske nikama kerrallaan'),
  duration:6,angle:-17,tilt:13,
  pose(t){
   const f=rise(t),chest=[-.54,.118,0];
   const waist=add(chest,arc(rad(22*f),.27));
   const pelvis=add(waist,arc(rad(65*f),.27));
   const p=body(pelvis,-90);
   p.waist=waist;
   p.head=[-.74,.118,0];
   p.face=[0,1,0];
   sides.forEach((s,i)=>{
    p.shoulder[i]=add(chest,[0,0,s*.19]);
    p.elbow[i]=add(p.shoulder[i],[.288,-.063,s*.078]);
    p.hand[i]=add(p.elbow[i],[.302,-.015,s*.068]);
    const spread=.018+.075*f;
    p.knee[i]=add(add(p.hip[i],arc(rad(90+96*f),Math.sqrt(.45**2-spread**2))),[0,0,s*spread]);
    const shin=rad(66*f);
    p.ankle[i]=add(p.knee[i],arc(shin,.44));
    p.toe[i]=add(p.ankle[i],arc(shin+rad(73),.181));
   });
   return p;
  }
 });

 register({
  group:'huolto',id:'selka-laaja',name:'Selän pyöristys · laaja liikerata',dose:'10–20 s',
  tips:['Tämä on ohjelman vaativa versio. Jos liike on uusi, tutustu siihen ohjaajan kanssa. Jätä se väliin, jos niska tai selkä oireilee.',
        'Tue käsivarsilla alustaa. Rullaa hartioiden varaan ja vie polvet korvien viereen vain, jos ne asettuvat sinne vaivatta.',
        'Pidä pää paikallaan ja niska vapaana painosta. Palaa hitaasti selinmakuulle.'],
  phases:stretch('Polvet koukkuun','Rullaa hartioille','Laske selkä alas'),
  duration:9,angle:-24,tilt:16,
  pose(t){
   const f=rise(t),chest=[-.54,.118,0];
   const waist=add(chest,arc(rad(58*f),.27));
   const pelvis=add(waist,arc(rad(119*f),.27));
   const p=body(pelvis,-90);
   p.waist=waist;
   p.head=[-.74,.118,0];
   p.face=[0,1,0];
   sides.forEach((s,i)=>{
    p.shoulder[i]=add(chest,[0,0,s*.19]);
    p.elbow[i]=add(p.shoulder[i],[.288,-.063,s*.078]);
    p.hand[i]=add(p.elbow[i],[.302,-.015,s*.068]);
    const spread=.018+.073*smooth(f*1.6);
    p.knee[i]=add(add(p.hip[i],arc(rad(90+150*f),Math.sqrt(.45**2-spread**2))),[0,0,s*spread]);
    p.ankle[i]=add(p.knee[i],arc(rad(194*f),.44));
    p.toe[i]=add(p.ankle[i],arc(rad(73+121*f),.181));
   });
   return p;
  }
 });

 register({
  group:'huolto',id:'selan-kierto',name:'Selän kierto',dose:'10–20 s / puoli',
  tips:['Nosta toinen jalka koukkuun niin, että polvi ja lonkka ovat suorassa kulmassa.',
        'Anna polven laskea vartalon yli kohti lattiaa. Pidä molemmat hartiat alustalla.'],
  phases:stretch('Jalka koukkuun','Kierrä polvi yli','Palaa keskelle'),
  duration:6,angle:16,tilt:47,
  pose(t){
   const f=rise(t),p=body([0,.118,0],-90);
   const a=rad(56*f),b=rad(107*f);
   p.hip[0]=add(p.hip[1],[0,.184*Math.sin(a),-.184*Math.cos(a)]);
   const forward=[0,Math.cos(b),Math.sin(b)];
   p.knee[0]=add(p.hip[0],mul(forward,.45));
   p.ankle[0]=add(p.knee[0],arc(rad(-6*f),.44));
   p.toe[0]=add(p.ankle[0],add([.04,0,0],mul(forward,.177)));
   p.knee[1]=add(p.hip[1],arc(rad(-3),.45));
   p.ankle[1]=add(p.knee[1],arc(rad(-1.5),.44));
   p.toe[1]=add(p.ankle[1],[.043,.16,.073]);
   p.head=[-.74,.118,0];
   p.face=[0,1,0];
   sides.forEach((s,i)=>{
    p.elbow[i]=add(p.shoulder[i],[.017,-.062,s*.298]);
    p.hand[i]=add(p.elbow[i],[-.016,-.016,s*.309]);
   });
   return p;
  }
 });

 // The roller moves half the body's travel. A contrasting dot shows rotation.
 function roller(p,x,travel,z=0){
  const r=.075,cx=x+travel/2;
  const band=(l,h,radius,color,dx=0,dy=0)=>{
   p.props.push(['bar',[cx+dx,r+dy,z+l],[cx+dx,r+dy,z+h],radius,color]);
  };
  band(-.263,.263,r,'#397d8d');
  for(const s of sides){
   band(s*.237,s*.253,r+.001,'#9bdee0');
   band(s*.263,s*.265,.054,'#21505f');
   band(s*.265,s*.267,.032,'#102e38');
   const [dx,dy]=arc(-travel/(2*r),.043);
   band(s*.265,s*.268,.008,'#ffc075',dx,dy);
  }
  return p;
 }
 const roll=(config)=>register({
  group:'rullaus',dose:'Kevyesti',duration:4.8,angle:20,tilt:12,
  phases:[[0,'Rullaa hitaasti'],[.5,'Vaihda suuntaa']],...config
 });

 // Solve the torso angle from two fixed palms, keeping the elbows soft.
 function supported(x,y){
  const pelvis=[x,y,0],support=[-.56,.04,0];
  const chest=hinge(pelvis,support,[0,1,0],.54,.60);
  const p=body(pelvis,Math.atan2(chest[0]-x,chest[1]-y)*180/Math.PI);
  sides.forEach((s,i)=>arm(p,i,add(support,[0,0,s*.24]),[-1,0,s*.35]));
  p.head=add(chest,[-.056,.192,0]);
  p.face=[1,.27,0];
  return p;
 }
 function seatedRoll(t,position,height){
  const x=.24*(wave(t)-.5),p=supported(x,height);
  sides.forEach((s,i)=>{
   p.knee[i]=add(p.hip[i],[.45,0,0]);
   p.ankle[i]=add(p.knee[i],[.44,0,0]);
   p.toe[i]=add(p.ankle[i],[.058,.169,s*.031]);
  });
  return roller(p,position,x);
 }
 roll({
  id:'rullaus-pohkeet',name:'Pohkeiden rullaus',
  tips:['Vie putkirulla pohkeiden alle ja ota tukea käsillä lattialta.',
        'Liiku käsien varassa hitaasti edestakaisin. Pysy pohkeen lihaksen kohdalla.'],
  pose:t=>seatedRoll(t,.636,.202)
 });
 roll({
  id:'rullaus-takareidet',name:'Takareisien rullaus',
  tips:['Aseta putkirulla takareisien alle. Kannattele painoa käsillä.',
        'Liu’u rauhallisesti edestakaisin pakaroiden ja polvitaipeiden välisellä alueella.'],
  pose:t=>seatedRoll(t,.265,.229)
 });
 roll({
  id:'rullaus-etureidet',name:'Etureisien rullaus',angle:-18,
  tips:['Asetu kyynärvarsien varaan putkirulla etureisien alla.',
        'Liikuta vartaloa käsien avulla. Käännä suunta ennen polvia.'],
  pose(t){
   const x=.214*(wave(t)-.5),pelvis=[x,.263,0];
   const chest=hinge(pelvis,[.53,.055,0],[0,1,0],.54,.305);
   const p=body(pelvis,Math.atan2(chest[0]-x,chest[1]-pelvis[1])*180/Math.PI);
   sides.forEach((s,i)=>{
    p.elbow[i]=[.53,.055,s*.19];
    p.hand[i]=[.8396,.04,s*.19];
    const slope=rad(180+5.5);
    p.knee[i]=add(p.hip[i],arc(slope,.45));
    p.ankle[i]=add(p.knee[i],arc(slope,.44));
    p.toe[i]=add(p.ankle[i],[-.149,-.102,0]);
   });
   return roller(p,-.265,x);
  }
 });
 roll({
  id:'rullaus-pakarat',name:'Pakaran rullaus',dose:'Kevyesti / puoli',angle:36,tilt:20,
  tips:['Istu rullalle käsiin nojaten. Nosta nilkka vastakkaisen reiden päälle.',
        'Siirrä painoa hieman koukistetun jalan pakaralle ja rullaa pienellä liikkeellä.'],
  pose(t){
   const x=.144*(wave(t)-.5),p=supported(x,.259);
   const side=[0,-.023,.089];
   p.hip=[sub([x,.259,0],side),add([x,.259,0],side)];
   leg(p,0,[.61,.08,-.138],[0,1,0]);
   leg(p,1,add(p.knee[0],[-.058,.074,0]),[.1,.34,1],[.158,.085,-.026]);
   return roller(p,0,x,.07);
  }
 });
 roll({
  id:'rullaus-ylaselka',name:'Yläselän rullaus',angle:-17,tilt:15,
  tips:['Aseta rulla lapojen kohdalle. Tue päätä käsillä ja pidä jalkapohjat maassa.',
        'Työnnä jaloilla kevyesti edestakaisin. Rullaa vain yläselän alueella.'],
  pose(t){
   const x=.22*(wave(t)-.5),p=body([x,.264,0],-90);
   p.head=[x-.73,.323,0];
   p.face=[.285,.96,0];
   sides.forEach((s,i)=>{
    leg(p,i,[.52,.08,s*.13],[0,1,0]);
    arm(p,i,[x-.75,.242,s*.061],[.3,1,s*.69]);
   });
   return roller(p,-.405,x);
  }
 });
}

const sections={
 voima:['Voima','Voimaharjoitus','Lämmittele 15–20 min ja pidä sarjojen välissä 1–3 min aktiivinen tauko. Valitse vipunostot tai pystypunnerrus ja yksi lonkankoukistusversio. Päätä harjoitus keskivartaloliikkeisiin ja 10–20 min loppuverryttelyyn.'],
 tuki:['Keskivartalo','Keskivartalon tuki','Valitse voimaharjoituksen loppuun 2–4 liikettä. Ohjelmassa ei määritellä näille liikkeille sarjoja, toistomääriä tai pitoaikoja.'],
 verryttely:['Verryttely','Koordinaatioiden ja loikkien verryttely','Aloita 15 minuutin hölkällä ja avaavilla liikkeillä. Tee koordinaatioiden jälkeen 2–3 min hölkkää tai kävelyä ja 4 avaavaa vetoa. Loikkien jälkeen juokse 5 min kevyesti, tee 4 vetoa ja hölkkää tai kävele vielä 10 min.'],
 koordinaatio:['Koordinaatio','Juoksukoordinaatiot','Tee kutakin liikettä 10–20 toistoa. Valitse viikkoon sopiva määrä kierroksia. Yksi aktivoi, kaksi sopii keskiraskaaseen ja kolme raskaaseen harjoitukseen. Mallit näyttävät liikenimien mukaiset perusversiot.'],
 loikat:['Loikat','Loikkaharjoitus','Tee 1–3 kierrosta kuormituksen mukaan. Valitse kinkasta ja tasaloikasta versio väliaskeleella tai ilman. Ohjelmassa ei määritellä loikkien toistomäärää.'],
 huolto:['Kehonhuolto','Kehonhuolto','Kevyeen huoltoon riittää yksi kierros. Laajassa huollossa tee sarja 2–3 kertaa ja rullaa lopuksi. Valitse selän pyöristyksestä yksi versio. Pidä venytys 10–20 sekuntia. Mallissa pito on lyhennetty. Kevyt venytyksen tunne riittää, liike ei saa sattua.'],
 rullaus:['Putkirullaus','Putkirullaus','Rullaa kevyesti laajan kehonhuollon päätteeksi. Kevennä painetta, jos rullaus sattuu. Nämä viisi esimerkkiä näyttävät, miten rullan voi asettaa eri lihasryhmien alle.']
};
const icons={
 prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',rotate:'M3 11a9 9 0 1 1 3 8M3 5v6h6',
 search:'M17 17l5 5M19 11a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
 close:'M5 5l14 14M19 5L5 19',expand:'M9 4H4v5M15 4h5v5M4 15v5h5M20 15v5h-5',
 shrink:'M4 9h5V4M15 4v5h5M4 15h5v5M15 20v-5h5',
 play:'M6 4v16l14-8Z',pause:'M6.5 4h3v16h-3zM14.5 4h3v16h-3z'
};
const $=id=>document.getElementById(id);
function icon(id,size=19){
 const filled=['play','pause'].includes(id);
 return '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="'+(filled?'currentColor':'none')+'" stroke="currentColor" stroke-width="'+(filled?1:1.9)+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[id]+'"/></svg>';
}
for(const i of document.querySelectorAll('i[data-icon]'))i.innerHTML=icon(i.dataset.icon);
const inGroup=g=>moves.filter(x=>x.group===g);
const pad=n=>String(n).padStart(2,'0');
const thumbs=new Map(),sampleCache=new Map();
function cloud(m){
 if(!sampleCache.has(m.id))sampleCache.set(m.id,samplesOf(m));
 return sampleCache.get(m.id);
}
function thumbnail(m){
 if(thumbs.has(m.id))return thumbs.get(m.id);
 const c=document.createElement('canvas'),ctx=c.getContext('2d');
 c.width=152;c.height=144;c.setAttribute('aria-hidden','true');
 const frame=ctx.createImageData(c.width,c.height);
 const v=fit(cloud(m),camera(m.angle,m.tilt),c.width,c.height);
 const t=['koordinaatio','loikat','verryttely'].includes(m.group)?.23:.5;
 surface(c.width,c.height,frame.data)(m.pose(t),v);
 ctx.putImageData(frame,0,0);thumbs.set(m.id,c);return c;
}
function makeButton(parent,markup,fn){
 const b=document.createElement('button');b.type='button';b.innerHTML=markup;b.onclick=fn;parent.appendChild(b);return b;
}
const nav=new Map();
for(const [group,[name]] of Object.entries(sections)){
 nav.set(group,makeButton($('categories'),name+' <small>'+inGroup(group).length+'</small>',()=>select(inGroup(group)[0])));
}
const model=$('model'),context=model.getContext('2d'),ground=$('ground'),floor=ground.getContext('2d');
let move,series,position=0,angle,tilt,phase=-1,speed=1;
let playing=!matchMedia('(prefers-reduced-motion: reduce)').matches;
let view,frame,paint,request=0,previous=0;
function floorView(p){
 const {w,h,right,up,cx,cy,scale}=view;
 floor.clearRect(0,0,ground.width,ground.height);
 floor.save();
 floor.translate(cx+.15*w,cy+.1*h);
 floor.scale(scale,scale);
 const flatten=Math.max(.08,Math.sin(rad(tilt)));
 const transform=(x,z)=>[x*right[0]+z*right[2],-x*up[0]-z*up[2]];
 // Fade the floor away behind the athlete and cast contact shadows.
 const travel=(p.travel||0)%.25;
 const yLimit=(h*1.1-cy)/scale;
 const horizon=-(Math.min(1.7*flatten,h*.7/scale));
 const shade=floor.createLinearGradient(0,horizon,0,Math.max(horizon+.1,yLimit));
 shade.addColorStop(0,'#8dcacc00');shade.addColorStop(.65,'#8dcacc2c');shade.addColorStop(1,'#8dcacc0d');
 floor.strokeStyle=shade;floor.lineWidth=1.35/scale;floor.beginPath();
 for(let i=-21;i<=21;i++){
  const x=i*.25-travel,z=i*.25;
  floor.moveTo(...transform(x,-5));floor.lineTo(...transform(x,5));
  floor.moveTo(...transform(-5,z));floor.lineTo(...transform(5,z));
 }
 floor.stroke();
 function shadow(v,radius,alpha){
  const [x,y]=transform(v[0],v[2]);
  floor.save();floor.translate(x,y);floor.scale(radius,radius*Math.max(.13,flatten));
  const ink=floor.createRadialGradient(0,0,0,0,0,1);
  ink.addColorStop(0,'rgba(1,8,18,'+alpha+')');ink.addColorStop(1,'rgba(1,8,18,0)');
  floor.fillStyle=ink;floor.fillRect(-1,-1,2,2);floor.restore();
 }
 for(const v of [...p.hip,...p.shoulder,...p.knee,...p.hand,...p.ankle,...p.toe]){
  shadow(v,.22+v[1]*.32,.37/(1+v[1]*4));
 }
 floor.restore();
}
function resize(){
 if(!move)return;
 const rect=model.getBoundingClientRect();
 const ratio=Math.min(2,Math.max(1.35,window.devicePixelRatio||1),Math.sqrt(1500000/Math.max(rect.width*rect.height,1)));
 const w=Math.max(1,Math.round(rect.width*ratio)),h=Math.max(1,Math.round(rect.height*ratio));
 if(!frame||w!==model.width||h!==model.height){
  model.width=w;model.height=h;ground.width=Math.round(w*1.3);ground.height=Math.round(h*1.22);
  frame=context.createImageData(w,h);paint=surface(w,h,frame.data);
 }
 view=fit(cloud(move),camera(angle,tilt),w,h);
 draw();
}
function draw(){
 if(!view||!move)return;
 const pose=move.pose(position);
 floorView(pose);paint(pose,view);context.putImageData(frame,0,0);
 const current=move.phases.reduce((ans,[start],i)=>position>=start?i:ans,0);
 if(current!==phase){
  phase=current;
  $('phase').innerHTML='<span>'+pad(phase+1)+'</span>'+move.phases[phase][1];
  [...$('phases').children].forEach((el,i)=>mark(el,i===phase));
 }
 $('seek').value=Math.round(position*1000);
 $('seek').style.setProperty('--pc',position*100+'%');
 $('seek').setAttribute('aria-valuetext',move.phases[phase][1]+' '+Math.round(position*100)+' %');
}
function mark(el,on){
 if(on)el.setAttribute('aria-current','true');else el.removeAttribute('aria-current');
}
function tick(now){
 request=0;
 if(!playing||document.hidden)return;
 const delta=now-previous;
 if(!previous||delta>=1000/48){
  if(previous)position=(position+Math.min(110,delta)*speed/(move.duration*1000))%1;
  previous=now;draw();
 }
 request=requestAnimationFrame(tick);
}
function play(on){
 playing=on;previous=0;
 cancelAnimationFrame(request);
 $('play').innerHTML=icon(on?'pause':'play',22);
 $('play').title=(on?'Pysäytä':'Toista')+' (välilyönti)';
 $('play').setAttribute('aria-label',on?'Pysäytä':'Toista');
 if(on&&!document.hidden)request=requestAnimationFrame(tick);
}
function setView(a,b,id=''){
 angle=a;tilt=Math.min(89.9,Math.max(0,b));
 for(const key of ['reset','front','side','above'])$(key).setAttribute('aria-pressed',String(id===key));
 resize();
}
function reset(){setView(move.angle,move.tilt,'reset')}
function select(m,update=true){
 if(!m)return;
 const change=move?.group!==m.group;
 move=m;position=0;phase=-1;
 const g=m.group;
 if(change){
  series=inGroup(g);
  for(const [id,b] of nav)mark(b,id===g);
  const el=nav.get(g);
  $('categories').scrollLeft=Math.max(0,el.offsetLeft-$('categories').offsetLeft-12);
  $('listTitle').textContent=sections[g][0];$('count').textContent=series.length+' mallia';
  $('guide').innerHTML='<strong>'+sections[g][1]+'</strong>'+sections[g][2]+(['loikat','koordinaatio'].includes(g)?'<br><a href="https://www.youtube.com/watch?v=jpZXHEqTsTw&amp;t=55s" target="_blank" rel="noopener noreferrer">Ohjelman video-ohje ↗</a>':'');
  $('list').replaceChildren();
  for(const item of series){
   const b=makeButton($('list'),'<span>'+item.name+'<small>'+item.dose+'</small></span>',()=>select(item));
   b.prepend(thumbnail(item));
  }
 }
 const index=series.indexOf(m);
 [...$('list').children].forEach((b,i)=>mark(b,i===index));
 const active=$('list').children[index],list=$('list');
 const off=active.getBoundingClientRect().top-list.getBoundingClientRect().top;
 if(off<0)list.scrollTop+=off;
 else if(off+active.offsetHeight>list.clientHeight)list.scrollTop+=off+active.offsetHeight-list.clientHeight+3;
 $('category').textContent=sections[g][0]+'   ·   '+pad(index+1)+' / '+pad(series.length);
 $('name').textContent=m.name;
 document.title=m.name+' · Treeni';
 model.setAttribute('aria-label',m.name+'. Kierrä vetämällä tai nuolinäppäimillä.');
 $('dose').textContent=m.dose;
 $('tips').innerHTML=m.tips.map((s,i)=>'<li><span>'+(i+1)+'</span>'+s+'</li>').join('');
 if(m.id==='selka-laaja')$('tips').innerHTML+='<li><a href="https://www.yogajournal.com/poses/plow-pose/" target="_blank" rel="noopener noreferrer">Lisätietoa niskan asennosta (englanniksi) ↗</a></li>';
 $('phases').replaceChildren();$('ticks').replaceChildren();
 for(const [i,[start,label]] of m.phases.entries()){
  const end=m.phases[i+1]?.[0]??1;
  const b=makeButton($('phases'),'<b>'+pad(i+1)+'</b>'+label,()=>{play(false);position=(start+end)/2;draw()});
  b.title='Näytä vaihe ja pysäytä';
  if(i){const tick=document.createElement('i');tick.style.left=start*100+'%';$('ticks').appendChild(tick)}
 }
 if(update&&location.hash!=='#'+m.id){
  try{history.replaceState(null,'','#'+m.id)}catch{}
 }
 if(!document.body.classList.contains('big')&&$('player').getBoundingClientRect().top<0)window.scrollTo(0,0);
 reset();play(playing);
}
function openHash(){
 const key=location.hash.slice(1);
 select(moves.find(m=>m.id===key)||inGroup(key)[0]||moves[0],false);
}
function step(n){select(series[(series.indexOf(move)+n+series.length)%series.length])}
$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);
$('reset').onclick=reset;$('front').onclick=()=>setView(90,3,'front');
$('side').onclick=()=>setView(0,3,'side');$('above').onclick=()=>setView(0,89.9,'above');
$('play').onclick=()=>play(!playing);
$('seek').oninput=e=>{play(false);position=Math.min(.99999,e.target.value/1000);draw()};
for(const b of document.querySelectorAll('[data-speed]'))b.onclick=()=>{
 speed=Number(b.dataset.speed);
 for(const other of b.parentElement.children)other.setAttribute('aria-pressed',String(other===b));
};
let drag;
model.onpointerdown=e=>{
 if(!e.isPrimary)return;
 model.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,a:angle,b:tilt};
};
model.onpointermove=e=>{
 if(!drag||!model.hasPointerCapture(e.pointerId))return;
 setView(drag.a-(e.clientX-drag.x)*.6,drag.b+(e.clientY-drag.y)*.45);
};
model.onlostpointercapture=()=>drag=null;
model.onkeydown=e=>{
 const shift={ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,10],ArrowDown:[0,-10]}[e.key];
 if(shift){e.preventDefault();setView(angle+shift[0],tilt+shift[1])}
};
function expand(){
 const on=document.body.classList.toggle('big');
 $('expand').innerHTML=icon(on?'shrink':'expand');
 $('expand').title=on?'Pienennä näkymä':'Suurenna näkymä';
 $('expand').setAttribute('aria-label',$('expand').title);
 document.querySelectorAll('header,nav,aside,.technique,footer').forEach(n=>n.inert=on);
 resize();
}
$('expand').onclick=expand;
const normalize=str=>str.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function search(){
 const words=normalize($('query').value).trim().split(/\s+/);
 const matches=moves.filter(m=>words.every(w=>normalize(m.name+' '+sections[m.group][0]+' '+m.tips.join(' ')).includes(w)));
 $('matches').replaceChildren();
 for(const m of matches)makeButton($('matches'),'<span>'+m.name+'<small>'+sections[m.group][0]+' · '+m.dose+'</small></span>',()=>{$('find').close();select(m)});
 if(!matches.length)$('matches').innerHTML='<p>Ei osumia. Kokeile esimerkiksi sanaa ”polvi”.</p>';
 $('matches').scrollTop=0;
}
$('searchButton').onclick=()=>{$('query').value='';search();$('find').showModal();$('query').focus()};
$('close').onclick=()=>$('find').close();$('query').oninput=search;
$('find').querySelector('form').onsubmit=e=>{e.preventDefault();$('matches').querySelector('button')?.click()};
document.addEventListener('keydown',e=>{
 if(e.ctrlKey||e.altKey||e.metaKey||$('find').open)return;
 if(e.key==='Escape'&&document.body.classList.contains('big'))expand();
 if(e.key==='/'&&!document.body.classList.contains('big')){e.preventDefault();$('searchButton').click()}
 if(e.code==='Space'&&!e.target.closest('button,input')){e.preventDefault();play(!playing)}
});
document.addEventListener('visibilitychange',()=>play(playing));
window.addEventListener('hashchange',openHash);
new ResizeObserver(resize).observe(model);
openHash();

})();
