import {validateLifts} from './bests.mjs';
// Explicit data allowlist shared by the read-only local export and the cloud import.
export const recordNames=['start','checks','clubChoices','edits','activities','sync','race','insights','trainerLinks','trainerSettings','trainerAdvice','chat','personalBests'];
export function privateImport(d){
 if(!d||d.version!==1||!Array.isArray(d.program)||d.program.length!==25||
   !d.program.every(w=>Array.isArray(w?.days)&&w.days.length===7&&w.days.every(p=>typeof p?.title==='string'))||
   !Array.isArray(d.club)||d.club.length!==5||!d.club.every(c=>Array.isArray(c?.rows))||
   !d.records||typeof d.records!=='object'||Array.isArray(d.records))throw Error('Tarkista Treeni-tuontitiedoston muoto.');
 const {program,club,history,records}=d;
 if(Object.keys(records).some(k=>!recordNames.includes(k)))throw Error('Tuonti sisältää tuntemattomia kenttiä.');
 if(history&&(!Array.isArray(history.days)||history.source!=='Strava'))throw Error('Tarkista vertailuhistoria.');
 if(/(?:sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{24,}|sb_secret_|"(?:OPENAI_API_KEY|GARMIN_API_KEY|INTERVALS_API_KEY|access_token|refresh_token|__proto__)"\s*:)/i.test(JSON.stringify(d)))throw Error('Poista tunnistetiedot ennen tuontia.');
 if(records.start&&!/^\d{4}-\d\d-\d\d$/.test(records.start))throw Error('Tarkista aloituspäivä.');
 if('personalBests' in records)records.personalBests=validateLifts(records.personalBests,new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Helsinki'}).format(new Date()));
 // Opt in to paid calls separately on the new host.
 records.trainerSettings={enabled:false,mode:records.trainerSettings?.mode===3?3:2};
 return {version:1,program,club,history:history||null,records};
}
