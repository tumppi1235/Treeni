import {handle} from './treeni.js';

// The daily job stays idle until the owner configures the scheduling keys.
export default {
 async fetch(request){
  if(!process.env.CRON_SECRET||!process.env.SUPABASE_SECRET_KEY)return new Response(null,{status:204});
  const url=new URL(request.url);
  url.search='?op=cron';
  if(request.method!=='GET')return new Response(null,{status:405});
  return handle(new Request(url,{headers:request.headers}));
 }
};
