import fs from 'node:fs';
import './icons.mjs';
const files=['workouts.js','heart-rate.js','purpose.js','training.js','activity-phases.js','adaptive.js','effects.js','visuals.js','race.js','trainer-view.js','week-view.js','daily-guide.js','effects-view.js','training-map.js','session.js','elevation-view.js','app-client.js'];
files.unshift('morning-view.js');
files.unshift('bests-view.js');
const src=files.map(name=>fs.readFileSync(new URL('../lib/'+name,import.meta.url),'utf8')
  .replace(/^export \{[^}]+\};\s*$/mg,'').replace(/^import .* from .*;\s*$/mg,'')).join('\n');
fs.writeFileSync(new URL('../public/app.js',import.meta.url),"'use strict';\n(() => {\n"+src+"\n})();\n");
