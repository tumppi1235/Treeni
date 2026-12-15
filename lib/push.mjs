import {createECDH,createPrivateKey,sign} from 'node:crypto';

// A push is just a wake-up. No diary content, login cookie or API key goes to the push provider.
export function endpoint(value){
 if(typeof value!=='string'||value.length>2048)return null;
 try{
  const u=new URL(value);
  if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||u.pathname.length<2)return null;
  if(!/^(?:fcm\.googleapis\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|(?:[a-z0-9-]+\.)*push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*notify\.windows\.com)$/.test(u.hostname))return null;
  return u.href;
 }catch{return null}
}
function keys(env){
 const ec=createECDH('prime256v1');
 ec.setPrivateKey(Buffer.from(env.VAPID_PRIVATE_KEY,'base64url'));
 return ec;
}
export function pushKey(env){
 try{return keys(env).getPublicKey('base64url')}catch{return null}
}
const encode=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
export async function ping(value,env,network=fetch){
 const url=endpoint(value);
 if(!url)return 410;
 const ec=keys(env),point=ec.getPublicKey();
 const key=createPrivateKey({format:'jwk',key:{kty:'EC',crv:'P-256',
  x:point.subarray(1,33).toString('base64url'),y:point.subarray(33).toString('base64url'),
  d:Buffer.from(ec.getPrivateKey('hex').padStart(64,'0'),'hex').toString('base64url') }});
 const input=encode({typ:'JWT',alg:'ES256'})+'.'+encode({aud:new URL(url).origin,
  exp:Math.floor(Date.now()/1000)+3600,sub:'https://treeni-ruby.vercel.app/'});
 const jwt=input+'.'+sign('sha256',Buffer.from(input),{key,dsaEncoding:'ieee-p1363'}).toString('base64url');
 try{
  const response=await network(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
   headers:{Authorization:'vapid t='+jwt+', k='+point.toString('base64url'),TTL:'3600',Urgency:'normal'}});
  return response.status;
 }catch{return 503}
}
export async function notifyDevices(records,env,network){
 const list=records.morningDevices||[];
 const statuses=await Promise.all(list.map(url=>ping(url,env,network).catch(()=>503)));
 records.morningDevices=list.filter((_,i)=>![404,410].includes(statuses[i]));
 return {accepted:statuses.filter(s=>s>=200&&s<300).length,failed:statuses.filter(s=>s>=300&&![404,410].includes(s)).length};
}
