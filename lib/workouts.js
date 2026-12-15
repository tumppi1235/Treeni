function baseSteps(p){if(p.steps!==undefined)return p.steps;if(p.id==='s4')return 'Alkuverryttely\n- 20m\n\n12x\n- Veto VK2 60s\n- Kävely 60s\n\nLoppuverryttely\n- 20m';const match=p.title.match(/^(PK[12])\s*[–-]?\s*(\d+)\s*(min|h)\b/i);if(match&&!/sisält|\+| x /i.test(p.title))return '- '+match[1]+' '+match[2]+(match[3]==='h'?'h':'m');return ''}

function draft(p){
 const simple=baseSteps(p);if(simple||p.steps!==undefined)return simple;
 const t=p.title.replace(/,/g,'.'),unit=(n,u)=>u==='h'?Math.round(Number(n)*60)+'m':n+({min:'m',sek:'s',km:'km'}[u]||u);
 if(/5 x 10min/i.test(t)&&/8min vedot/i.test(p.notes))return '';
 let m=t.match(/^Pitkis\s+(\d+(?:\.\d+)?)(?:\s*[-–]\s*\d+(?:\.\d+)?)?\s*(h|km)/i);
 if(m&&!/kiiht/i.test(t))return '- Polkupitkis '+unit(m[1],m[2]);
 m=t.match(/^(PK[12](?:\/PK[12])?)\s*[-–]?\s*(\d+)(?:\s*[-–]\s*\d+)?\s*(h|min)/i);
 if(m&&!/sisält|sis\.| x |loik/i.test(t))return '- '+m[1]+' '+unit(m[2],m[3]);
 const warm=t.match(/^AV\s*(\d+)min/i),cool=t.match(/(?:LV|loppuverkat)\s*(\d+)min/i),repeat=t.match(/(\d+)\s*x\s*(\d+)\s*(min|sek|km)/i);
 if(warm&&cool&&repeat&&!/ x .* x /i.test(t)){
 const rec=(t+' '+p.notes).match(/(\d+)\s*(min|sek|s)\s*(?:kävely|hölkkä)?palaut/i);
 if(rec)return 'Alkuverryttely\n- '+warm[1]+'m\n\n'+repeat[1]+'x\n- Veto '+unit(repeat[2],repeat[3])+'\n- Palautus '+unit(rec[1],rec[2])+'\n\nLoppuverryttely\n- '+cool[1]+'m';
 }
 return '';
}



export {draft};
