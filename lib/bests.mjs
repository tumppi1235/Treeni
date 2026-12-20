import {randomUUID} from 'node:crypto';

// Strength results are independent diary entries, never workouts or inferred 1RM values.
function parseLift(input,today){
 const name=typeof input?.name==='string'?input.name.normalize('NFC').trim().replace(/\s+/g,' '):'';
 if(!name||name.length>60||/[\u0000-\u001f]/.test(name))throw Error('Anna liikkeen nimi (1–60 merkkiä).');
 const value=['string','number'].includes(typeof input.kg)?String(input.kg).trim().replace(',','.'):'';
 if(!/^\d{1,4}(?:\.\d{1,2})?$/.test(value)||!(Number(value)>0))throw Error('Anna paino kiloina, esimerkiksi 62,5.');
 const date=input.date??'';
 if(typeof date!=='string'||(date&&(!/^\d{4}-\d\d-\d\d$/.test(date)||date>today||!Number.isFinite(Date.parse(date))||
   new Date(date+'T12:00Z').toISOString().slice(0,10)!==date)))throw Error('Tarkista nostopäivä. Päivän voi jättää tyhjäksi.');
 return {name,kg:Number(value),date};
}
const same=(a,b)=>a.name.toLocaleLowerCase('fi-FI')===b.name.toLocaleLowerCase('fi-FI')&&a.kg===b.kg&&a.date===b.date;
export function validateLifts(list,today){
 if(!Array.isArray(list))throw Error('Tarkista ennätystiedot.');
 const ids=new Set();
 return list.map(row=>{
  if(typeof row?.id!=='string'||!/^[a-f0-9-]{36}$/.test(row.id)||ids.has(row.id))throw Error('Tarkista tuloksen tunniste.');
  ids.add(row.id);
  return {id:row.id,...parseLift(row,today)};
 });
}
export function updateLifts(get,put,today,body){
 const rows=get('personalBests',[]);
 const index=rows.findIndex(row=>row.id===body.id);
 if(body.id!=null){
  if(index<0||!body.previous||!same(rows[index],parseLift(body.previous,today())))throw Error('Tulos on muuttunut. Päivitä näkymä.');
 }else if(body.remove)throw Error('Valitse poistettava tulos.');
 if(body.remove===true)rows.splice(index,1);
 else{
  const result=parseLift(body,today());
  if(rows.some((row,i)=>i!==index&&same(row,result)))throw Error('Sama tulos on jo tallennettu.');
  const lift={id:index<0?randomUUID():rows[index].id,...result};
  if(index<0)rows.push(lift);else rows[index]=lift;
 }
 put('personalBests',rows);
 return {personalBests:rows};
}
