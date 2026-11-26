import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
const dir=fileURLToPath(new URL('../../../docs/veilkeeper2/',import.meta.url));
const read=name=>readFileSync(join(dir,name),'utf8').replace(/\r\n/g,'\n');
const files={packages:read('PRIORITY_WORK_PACKAGES.md'),parents:read('PRIORITY_ITEMS.md'),handoff:read('RESUME_HANDOFF.md')};
const require=(ok,message)=>{if(!ok)throw Error(message);};
const packageRows=[...files.packages.matchAll(/^\| (P\d-\d+-[A-Z]) \| (Closed|In progress|Open) \|/gm)].map(m=>({id:m[1],parent:m[1].slice(0,5),status:m[2]}));
const parentRows=[...files.parents.matchAll(/^\| (P\d-\d+) \| [^|]+ \| (Complete(?: \([^)]*\))?|Partial|Outstanding) \|/gm)].map(m=>({id:m[1],status:m[2]}));
const unique=(rows,label)=>require(rows.length&&new Set(rows.map(r=>r.id)).size===rows.length,'Missing or duplicate '+label+' IDs');
unique(packageRows,'package');unique(parentRows,'parent');
const rawPackages=[...files.packages.matchAll(/^\| (P\d-\d+-[A-Z]) \|/gm)];require(rawPackages.length===packageRows.length,'Unknown package status');
const rawParents=[...files.parents.matchAll(/^\| (P\d-\d+) \|/gm)];require(rawParents.length===parentRows.length,'Unknown parent status');
const groups=new Map(parentRows.map(p=>[p.id,[]]));
for(const row of packageRows){require(groups.has(row.parent),'Unknown parent '+row.parent);groups.get(row.parent).push(row);}
const count=rows=>[...['Closed','In progress','Open'].map(s=>rows.filter(r=>r.status===s).length),rows.length];
const parentCounts=[parentRows.filter(r=>r.status.startsWith('Complete')).length,parentRows.filter(r=>r.status==='Partial').length,parentRows.filter(r=>r.status==='Outstanding').length];
for(const p of parentRows){const rows=groups.get(p.id);if(p.status==='Partial')require(rows.length,'Partial parent lacks work packages: '+p.id);if(p.status.startsWith('Complete'))require(rows.every(r=>r.status==='Closed'),'Closed parent has unfinished packages: '+p.id);}
const totals=count(packageRows);
const subitems=[...files.packages.matchAll(/^\| (P\d-\d+-[A-Z]\.\d{2}) \| (Closed|In progress|Open) \|/gm)].map(m=>({id:m[1],packageId:m[1].split('.')[0],status:m[2]}));
if(subitems.length)unique(subitems,'subitem');
require([...files.packages.matchAll(/^\| (P\d-\d+-[A-Z]\.\d{2}) \|/gm)].length===subitems.length,'Unknown subitem status');
for(const s of subitems){const p=packageRows.find(r=>r.id===s.packageId);require(p,'Unknown subitem package '+s.packageId);require(p.status!=='Closed'||s.status==='Closed','Closed package has unfinished subitem '+s.id);}
const subitemCounts=Object.fromEntries([...new Set(subitems.map(r=>r.packageId))].map(id=>{const [closed,inProgress,open,total]=count(subitems.filter(r=>r.packageId===id));return [id,{closed,inProgress,open,total}];}));
const excluded=parentRows.filter(p=>p.status.startsWith('Complete')&&!groups.get(p.id).length).map(p=>p.id);
const gateSummary='Closed parent priorities without tracked child packages: '+(excluded.join(', ')||'none')+'. They are excluded from this package denominator. Parent gate count: '+parentCounts[0]+' closed / '+parentCounts[1]+' partial / '+parentCounts[2]+' outstanding. Do not add parent and child totals or present either count as percent complete for the entire rebuild.';
const table=['| Parent | Closed scoped packages | In progress | Open | Total |','|---|---:|---:|---:|---:|',...parentRows.filter(p=>groups.get(p.id).length).map(p=>'| '+p.id+' | '+count(groups.get(p.id)).join(' | ')+' |'),'| **Total** | '+totals.map(v=>'**'+v+'**').join(' | ')+' |'].join('\n');
const replaceOne=(text,regex,replacement,label)=>{const matches=[...text.matchAll(new RegExp(regex.source,regex.flags.includes('g')?regex.flags:regex.flags+'g'))];require(matches.length===1,'Missing or duplicate '+label);return text.replace(regex,replacement);};
const summary='**Parent gates: '+parentCounts[0]+' closed scoped, '+parentCounts[1]+' partial, '+parentCounts[2]+' outstanding.** This is not an overall completion percentage. The detailed register has ['+totals[3]+' individually tracked work packages](PRIORITY_WORK_PACKAGES.md): '+totals[0]+' closed, '+totals[1]+' in progress, '+totals[2]+' open. Report package closures and next IDs each checkpoint; preserve original parent acceptance. Already-closed parents without child packages are excluded from the package denominator. Overall rebuild incomplete.';
const handoff='- Priority accounting: '+parentCounts[0]+' parent gates closed, '+parentCounts[1]+' partial, '+parentCounts[2]+' outstanding; '+totals[3]+' tracked child packages ('+totals[0]+' closed, '+totals[1]+' in progress, '+totals[2]+' open);';
const expected={
 packages:replaceOne(replaceOne(files.packages,/^(?:Seven other parent priorities|Closed parent priorities without tracked child packages):?.*$/m,gateSummary,'parent gate summary'),/^\| Parent \| Closed scoped packages \| In progress \| Open \| Total \|\n(?:\|[^\n]*\|\n)*?\| \*\*Total\*\* \|[^\n]*\|/m,table,'package summary table'),
 parents:replaceOne(files.parents,/^\*\*Parent gates:.*$/m,summary,'parent summary'),
 handoff:replaceOne(files.handoff,/^- Priority accounting(?: baseline)?:[^\n]*?\(\d+ closed, \d+ in progress, \d+ open\);/m,handoff,'handoff summary')
};
const names={packages:'PRIORITY_WORK_PACKAGES.md',parents:'PRIORITY_ITEMS.md',handoff:'RESUME_HANDOFF.md'};
const drift=Object.keys(files).filter(k=>files[k]!==expected[k]);
if(process.argv.includes('--write')){for(const k of drift)writeFileSync(join(dir,names[k]),expected[k]);}
else if(drift.length){console.error('Accounting drift: '+drift.map(k=>names[k]).join(', '));process.exitCode=1;}
console.log(JSON.stringify({packages:{closed:totals[0],inProgress:totals[1],open:totals[2],total:totals[3]},parents:{closed:parentCounts[0],partial:parentCounts[1],outstanding:parentCounts[2]},subitems:subitemCounts,drift:drift.map(k=>names[k])},null,2));
