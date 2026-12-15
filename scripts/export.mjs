import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {privateImport,recordNames} from '../lib/import.mjs';
if(!process.argv[2])throw Error('Anna Windows-sovelluksen hakemisto.');
const root=path.resolve(process.argv[2]),dir=path.join(root,'data');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const program=read(path.join(root,'program.json')),club=read(path.join(root,'club.json'));
const historyFile=path.join(dir,'strava-history.json');
const history=fs.existsSync(historyFile)?read(historyFile):null;
const db=new DatabaseSync(path.join(dir,'treeni.sqlite'),{readOnly:true});
const records={};
try{
 db.exec('BEGIN');
 const one=db.prepare('SELECT v FROM kv WHERE k=?');
 for(const k of recordNames){
  const item=one.get(k);
  if(item)records[k]=JSON.parse(item.v);
 }
 db.exec('COMMIT');
}finally{db.close()}
const document=privateImport({version:1,program,club,history,records});
const file=path.join(dir,'Treeni-'+new Date().toISOString().replaceAll(/[:.]/g,'-')+'.treeni');
const output=JSON.stringify(document);
if(Buffer.byteLength(output)>3500000)throw Error('Tuontitiedosto ylittää 3,5 Mt.');
if(!process.argv.includes('--check')){
 fs.writeFileSync(file,output,{flag:'wx',mode:0o600});
 console.log('Private import file:',file);
}
console.log('Weeks:',program.length,'Club sheets:',club.length,'Activities:',Object.keys(records.activities||{}).length,'Bytes:',Buffer.byteLength(output));
