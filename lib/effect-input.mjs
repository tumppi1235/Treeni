// Only these structured corrections may enter coaching or morning summaries.
const purposes=['pk','mixed','vk','mk','core','strength'];
const durations=['base','tempo','hill','warmup','drillMinutes'];
const flags=['coordination','jumps','core','speed','strength'];
const counts={coreRounds:100,reps:1000,repMetres:100000,baseEstimated:1};

function validField(key,value,minutes){
 if(key==='purpose')return purposes.includes(value);
 if(!Number.isFinite(value))return false;
 if(durations.includes(key))return value>=0&&value<=minutes;
 if(flags.includes(key))return value===0||value===1;
 return Object.hasOwn(counts,key)&&Number.isInteger(value)&&value>=1&&value<=counts[key];
}

// Keep valid fields from an older import even when it also contains unknown keys.
export function effectEvidence(input,minutes){
 const result={};
 for(const [key,value] of Object.entries(input||{})){
  if(validField(key,value,minutes))result[key]=value;
 }
 if(result.base==null)delete result.baseEstimated;
 if(result.reps==null||result.repMetres==null){delete result.reps;delete result.repMetres}
 return result;
}

export function validatedEffects(input,minutes){
 if(!input||typeof input!=='object'||Array.isArray(input)||!Number.isFinite(minutes)||minutes<=0)
  throw Error('Tarkista vaikutusten arvot.');
 const values={};
 for(const [key,value] of Object.entries(input)){
  if(!validField(key,value,minutes))throw Error('Tarkista vaikutusten arvot.');
  values[key]=value;
 }
 const {base=0,tempo=0,warmup=0,drillMinutes=0,purpose,core,strength,speed,reps,repMetres,coreRounds,baseEstimated}=values;
 if(base+tempo>minutes+1e-6)throw Error('PK ja teho ylittävät harjoituksen keston.');
 // A phase and an intensity can describe the same minutes.
 if(warmup+drillMinutes>minutes+1e-6)throw Error('Harjoituksen osat ylittävät kokonaisajan.');
 if((reps==null)!==(repMetres==null))throw Error('Anna sekä vetojen määrä että yhden vedon pituus.');
 if(baseEstimated&&values.base==null)throw Error('Anna myös arvioitu PK-aika.');
 if(coreRounds&&core===0)throw Error('Keskivartalokierrokset edellyttävät keskivartalotreeniä.');
 if(purpose==='pk'&&(values.base!=null&&base!==minutes||tempo||baseEstimated||speed||reps)||
    purpose==='core'&&(base||tempo||baseEstimated||strength||core===0||speed||reps)||
    purpose==='strength'&&(base||tempo||baseEstimated||strength===0||reps))
  throw Error('Tarkista harjoituksen tarkoitus ja sille kirjatut osuudet.');
 return values;
}
