import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
const dir=fileURLToPath(new URL('../../../docs/veilkeeper2/',import.meta.url));
const read=name=>readFileSync(join(dir,name),'utf8').replace(/\r\n/g,'\n');
const files={packages:read('PRIORITY_WORK_PACKAGES.md'),parents:read('PRIORITY_ITEMS.md'),handoff:read('RESUME_HANDOFF.md')};
const require=(ok,message)=>{if(!ok)throw Error(message);};
// Active NC package IDs replace former P-package IDs in place; retain original parents for accounting.
const activePackageRenames=[
 {
  "id": "NC4-01",
  "formerId": "P0-02-N",
  "owner": "NC4",
  "parent": "P0-02",
  "title": "Shared/public reaction depiction",
  "dependencies": [
   "NC5",
   "NC6",
   "NC7"
  ]
 },
 {
  "id": "NC5-01",
  "formerId": "P2-04-E",
  "owner": "NC5",
  "parent": "P2-04",
  "title": "Native deployment topology and performance",
  "dependencies": [
   "NC6",
   "NC7"
  ]
 },
 {
  "id": "NC7-01",
  "formerId": "P2-04-F",
  "owner": "NC7",
  "parent": "P2-04",
  "title": "Live native multiplayer qualification",
  "dependencies": [
   "NC5",
   "NC6"
  ]
 },
 {
  "id": "NC7-02",
  "formerId": "P2-04-G",
  "owner": "NC7",
  "parent": "P2-04",
  "title": "Independent native release acceptance",
  "dependencies": [
   "NC5",
   "NC6"
  ]
 }
];
const activePackageById=new Map(activePackageRenames.map(row=>[row.id,row]));
const packageRows=[...files.packages.matchAll(/^\| (P\d-\d+-[A-Z]|NC\d-\d{2}) \| (Closed|In progress|Open|Superseded) \|/gm)].map(m=>({id:m[1],parent:activePackageById.get(m[1])?.parent??m[1].slice(0,5),status:m[2]}));
const parentRows=[...files.parents.matchAll(/^\| (P\d-\d+) \| [^|]+ \| (Complete(?: \([^)]*\))?|Partial|Outstanding) \|/gm)].map(m=>({id:m[1],status:m[2]}));
const unique=(rows,label)=>require(rows.length&&new Set(rows.map(r=>r.id)).size===rows.length,'Missing or duplicate '+label+' IDs');
unique(packageRows,'package');unique(parentRows,'parent');
const rawPackages=[...files.packages.matchAll(/^\| (P\d-\d+-[A-Z]|NC\d-\d{2}) \|/gm)];require(rawPackages.length===packageRows.length,'Unknown package status');
require(activePackageRenames.every(row=>packageRows.some(p=>p.id===row.id)&&!packageRows.some(p=>p.id===row.formerId)),'NC package rename reverted, missing or duplicated');
require(packageRows.filter(row=>row.id.startsWith('NC')).every(row=>activePackageById.has(row.id)),'Unknown active NC package');
const rawParents=[...files.parents.matchAll(/^\| (P\d-\d+) \|/gm)];require(rawParents.length===parentRows.length,'Unknown parent status');
const groups=new Map(parentRows.map(p=>[p.id,[]]));
for(const row of packageRows){require(groups.has(row.parent),'Unknown parent '+row.parent);groups.get(row.parent).push(row);}
const isRunnable=row=>row.status==='Open'||row.status==='In progress';
const count=rows=>[...['Closed','In progress','Open','Superseded'].map(s=>rows.filter(r=>r.status===s).length),rows.length];
const detail=rows=>{
 const [closed,inProgress,open,superseded]=count(rows);
 const total=closed+inProgress+open+superseded;
 return {closed,inProgress,open,superseded,total,unqualified:inProgress+open+superseded};
};
const coverage=rows=>{
 const result=detail(rows);
 const excluded=rows.filter(r=>r.status==='Excluded').length;
 return {...result,...(excluded?{excluded}:{}),percentClosed:result.total?Number((100*result.closed/result.total).toFixed(1)):0};
};
const parentCounts=[parentRows.filter(r=>r.status.startsWith('Complete')).length,parentRows.filter(r=>r.status==='Partial').length,parentRows.filter(r=>r.status==='Outstanding').length];
for(const p of parentRows){const rows=groups.get(p.id);if(p.status==='Partial')require(rows.length,'Partial parent lacks work packages: '+p.id);if(p.status.startsWith('Complete'))require(rows.every(r=>r.status==='Closed'),'Closed parent has unfinished packages: '+p.id);}
const totals=count(packageRows);
const subitems=[...files.packages.matchAll(/^\| (P\d-\d+-[A-Z]\.\d{2}) \| (Closed|In progress|Open|Superseded) \|/gm)].map(m=>({id:m[1],packageId:m[1].split('.')[0],status:m[2]}));
if(subitems.length)unique(subitems,'subitem');
require([...files.packages.matchAll(/^\| (P\d-\d+-[A-Z]\.\d{2}) \|/gm)].length===subitems.length,'Unknown subitem status');
for(const s of subitems){const p=packageRows.find(r=>r.id===s.packageId);require(p,'Unknown subitem package '+s.packageId);require(p.status!=='Closed'||s.status==='Closed','Closed package has unfinished subitem '+s.id);}
const subitemCounts=Object.fromEntries([...new Set(subitems.map(r=>r.packageId))].map(id=>[id,detail(subitems.filter(r=>r.packageId===id))]));
// Track nested acceptance separately from package and immediate subitem counts.
const nested=[...files.packages.matchAll(/^\| (P\d-\d+-[A-Z]\.\d{2}\.\d{2,3}) \| (Closed|In progress|Open|Superseded|Excluded) \|/gm)].map(m=>({id:m[1],parent:m[1].slice(0,m[1].lastIndexOf('.')),status:m[2]}));
if(nested.length)unique(nested,'nested acceptance item');
require([...files.packages.matchAll(/^\| (P\d-\d+-[A-Z]\.\d{2}\.\d{2,3}) \|/gm)].length===nested.length,'Unknown nested acceptance status');
for(const n of nested){const p=subitems.find(r=>r.id===n.parent);require(p,'Unknown nested parent '+n.parent);require(p.status!=='Closed'||['Closed','Excluded'].includes(n.status),'Closed subitem has unfinished acceptance '+n.id);require(n.status!=='Excluded'||['P0-02-M.02','P0-02-M.04'].includes(n.parent),'Unexpected nested exclusion '+n.id);}
const acceptanceCounts=Object.fromEntries([...new Set(nested.map(r=>r.parent))].map(id=>[id,coverage(nested.filter(r=>r.parent===id))]));
const allQueueRows=[...packageRows,...subitems,...nested];
const supersededRows=allQueueRows.filter(row=>row.status==='Superseded');
// Owner-approved terminal scope exclusion is separate from the historical NC transfer inventory.
const scopeSupersededIds=new Set(['P2-04-D']);
for(const row of allQueueRows){
 const parentId=row.packageId??(row.id.includes('.')?row.parent:null);
 const parent=allQueueRows.find(candidate=>candidate.id===parentId);
 require(parent?.status!=='Superseded'||!isRunnable(row),'Superseded parent has runnable work: '+row.id);
 require(row.status!=='Superseded'||!parent||parent.status==='Superseded','Superseded row has active parent: '+row.id);
}
// NC0 closure guard: a transfer may leave "qualification outstanding" only with evidence recorded by the coordinator.
// "NC qualified" needs the adopted integration commit and an independent NC6 commit on that runtime, plus the passing tests.
// "Owner deferred" needs the owner's actual words and date; the unresolved scope stays in the gap field.
const sha40=/^[0-9a-f]{40}$/,isoDate=/^\d{4}-\d{2}-\d{2}$/;
const transferDispositionValid=entry=>{
 const q=entry.qualification,o=entry.ownerApproval;
 if(entry.disposition==='Transferred; qualification outstanding')return q===undefined&&o===undefined;
 if(entry.disposition==='NC qualified')return o===undefined&&sha40.test(q?.adoptedSha)&&sha40.test(q?.independentSha)&&q.adoptedSha!==q.independentSha
  &&Array.isArray(q.tests)&&q.tests.length>0&&q.tests.every(t=>typeof t==='string'&&t.trim())&&q.recordedBy==='NC0'&&isoDate.test(q.date);
 if(entry.disposition==='Owner deferred')return q===undefined&&typeof o?.quote==='string'&&o.quote.trim().length>0&&isoDate.test(o.date);
 return false;
};
let ncTransfers=null;
// NC0: a restored legacy register must not disable the approved transition guard.
{
 const ledger=JSON.parse(read('NC_TRANSFER_LEDGER.json'));
 const snapshot=JSON.parse(read('NC0_COORDINATION_INVENTORY_20261204.json'));
 require(JSON.stringify(ledger.activePackageRenames)===JSON.stringify(activePackageRenames),'Missing or altered NC package rename mapping');
 require(JSON.stringify(ledger.scopeSupersededPackages)===JSON.stringify([{id:'P2-04-D',status:'Superseded',authority:'Owner scope ruling 2026-12-06',reason:'No live game has run; legacy data, migration and backward compatibility are out of scope.'}])&&ledger.policy.some(p=>p.startsWith('Owner scope ruling 2026-12-06: Migration, legacy and backward compatibility,')),'Missing or altered owner scope supersession');
 require([...scopeSupersededIds].every(id=>packageRows.find(row=>row.id===id)?.status==='Superseded'),'Owner scope supersession reverted: P2-04-D');
 const historical=snapshot.registerRows;
 // Pin the approved historical requirement rows from d16f892b, not a mutable replacement inventory.
 require(createHash('sha256').update(JSON.stringify(historical)).digest('hex')==='4f0fa7e35c823503b58793fb6c40242403a1a04cfb1649c4fa234b6b668ff45c','NC approved historical inventory drift');
 const unfinished=historical.filter(row=>['Open','In progress'].includes(row.oldStatus));
 const preserved=historical.filter(row=>['Closed','Excluded'].includes(row.oldStatus));
 unique(historical,'NC original requirement');
 require(unfinished.length+preserved.length===historical.length,'Unknown NC historical status');
 const queue=new Map(allQueueRows.map(row=>[row.id,row.status]));
 const originalIds=new Set(historical.map(row=>row.id));
 require(allQueueRows.filter(row=>/^P0-02-M(?:\.|$)/.test(row.id)).every(row=>originalIds.has(row.id)),'Unexpected old NC queue ID');
 for(const row of unfinished)require(queue.get(row.id)==='Superseded','NC transition reverted or incomplete: '+row.id);
 for(const row of preserved)require(queue.get(row.id)===row.oldStatus,'NC historical disposition changed: '+row.id);
 const rawRows=new Map(files.packages.split('\n').flatMap(line=>{const match=/^\| (P0-02-M(?:\.\d+){0,2}) \| /.exec(line);return match?[[match[1],line]]:[];}));
 for(const row of historical){
  const expected=unfinished.includes(row)?row.rawRow.replace(' | '+row.oldStatus+' | ',' | Superseded | '):row.rawRow;
  require(rawRows.get(row.id)===expected,'NC historical register evidence changed: '+row.id);
 }
 const transfers=new Map(ledger.transfers.map(row=>[row.originalId,row]));
 const retained=new Map(ledger.retained.map(row=>[row.originalId,row]));
 require(transfers.size===ledger.transfers.length&&transfers.size===unfinished.length
  &&supersededRows.filter(row=>!scopeSupersededIds.has(row.id)).length===transfers.size&&supersededRows.every(row=>transfers.has(row.id)||scopeSupersededIds.has(row.id))
  &&unfinished.every(row=>transfers.get(row.id)?.previousStatus===row.oldStatus),'Superseded queue and NC transfer ledger differ');
 require(retained.size===ledger.retained.length&&retained.size===preserved.length
  &&preserved.every(row=>retained.get(row.id)?.status===row.oldStatus),'NC retained evidence differs from baseline');
 for(const entry of ledger.transfers){
  require(entry.sourceRefs?.length&&entry.currentEvidence&&entry.gap&&entry.acceptance
    &&/^NC[1-7]$/.test(entry.owner)&&Array.isArray(entry.dependencies)&&entry.dependencies.every(lane=>/^NC[1-7]$/.test(lane))
    &&transferDispositionValid(entry),
    'Incomplete or unauthorized NC transfer: '+entry.originalId);
 }
 ncTransfers=Object.fromEntries(['Transferred; qualification outstanding','NC qualified','Owner deferred'].map(d=>[d,ledger.transfers.filter(e=>e.disposition===d).length]));
}
const runnable=allQueueRows.filter(isRunnable).map(row=>row.id);
const weaponRows=[...files.packages.matchAll(/^\| (P0-02-M\.02\.\d{2,3}) \| (Closed|In progress|Open|Superseded|Excluded) \| ([^|]+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \|$/gm)].map(m=>({id:m[1],status:m[2],feature:m[3].trim(),source:m[4].trim(),profiles:m[5].trim()}));
require(weaponRows.length===nested.filter(r=>r.parent==='P0-02-M.02').length,'M.02 feature register shape drift');
let weaponAcceptance=null;
if(weaponRows.length){
 const features=weaponRows.filter(r=>r.source!=='Shared acceptance'),gates=weaponRows.filter(r=>r.source==='Shared acceptance');
 // NC0/NC1: preserve historical acceptance; source imports are not inherited execution passes.
 const manifest=JSON.parse(read('NC_CATALOG_SOURCE_DELTA.json'));
 const current=JSON.parse(readFileSync(new URL('../../src/v2/rules/srd-inventory-catalog.json',import.meta.url),'utf8'));
 const key=r=>JSON.stringify([r.category,r.name]);
 const digest=r=>createHash('sha256').update(JSON.stringify(r)).digest('hex');
 const additions=manifest.sourceDelta.profiles, delta=new Map(additions.map(r=>[key(r),r]));
 require(manifest.version===1&&manifest.sourceDelta.status==='reviewed_source_not_execution_qualified'&&delta.size===additions.length&&additions.every(r=>r.category==='weapon'&&r.disposition==='qualification_outstanding'&&r.source?.ref&&r.source?.hash&&r.owner&&r.acceptance),'Invalid NC catalog source delta');
 // Validate source evidence even before the reviewed profiles enter the runtime catalog.
 for(const addition of additions){
  const match=/^(content\/SRD\/[\w-]+\.md)#page=(\d+)$/.exec(addition.source.ref);
  require(match&&addition.source.edition==='Daggerheart SRD 2.0 (2026-08-25)','Invalid reviewed source locator: '+addition.name);
  const lines=readFileSync(new URL('../../../'+match[1],import.meta.url),'utf8').split(/\r?\n/);
  let page=null;
  const matches=lines.filter(line=>{const marker=/^<!-- SRD page (\d+) -->$/.exec(line);if(marker)page=marker[1];return page===match[2]&&digest(line)===addition.source.hash;});
  require(matches.length===1&&/^[a-f0-9]{64}$/.test(addition.profileHash)&&Array.isArray(addition.features)&&addition.features.length>0,'Reviewed source evidence drift: '+addition.name);
 }
 require(new Set(current.map(key)).size===current.length,'Duplicate current inventory identity');
 const historical=current.filter(r=>!delta.has(key(r))), present=current.filter(r=>delta.has(key(r)));
 require(historical.length===manifest.historical.profileCount&&digest(historical)===manifest.historical.orderedProfileHash,'Historical inventory catalog drift or unreviewed source delta');
 require(present.length===0||present.length===delta.size,'Partial NC catalog source delta');
 for(const row of present)require(digest(row)===delta.get(key(row)).profileHash,'Unreviewed weapon source delta: '+row.name);
 const catalog=historical.filter(w=>w.category==='weapon');
 require(catalog.length===manifest.historical.weaponCount,'Historical weapon profile count drift');
 const sourceDelta={reviewedProfiles:additions.length,addedProfiles:present.length,unqualifiedProfiles:additions.length,featureOccurrences:Object.fromEntries([...new Set(additions.flatMap(r=>r.features))].sort().map(f=>[f,additions.filter(r=>r.features.includes(f)).length]))};
 const catalogFeatures=[...new Set(catalog.flatMap(w=>w.features??[]))];
 require(new Set(features.map(r=>r.feature)).size===features.length,'Duplicate M.02 feature');
 require(features.length===catalogFeatures.length+1&&catalogFeatures.every(f=>features.some(r=>r.feature===f))&&features.some(r=>r.feature==='Six Shot'&&r.status==='Excluded'),'M.02 catalog feature coverage drift');
 for(const r of features){require(Number(r.profiles)===catalog.filter(w=>w.features?.includes(r.feature)).length,'M.02 profile count drift: '+r.feature);require((r.status==='Excluded')===['Reloading','Six Shot'].includes(r.feature),'Unexpected M.02 exclusion: '+r.feature);}
 require(gates.every(r=>r.status!=='Excluded'&&r.profiles==='-'),'M.02 shared gate excluded or misclassified');
 weaponAcceptance={catalogProfiles:catalog.length,currentCatalogProfiles:catalog.length+present.length,sourceDelta,distinctCatalogFeatures:catalogFeatures.length,features:coverage(features),sharedGates:coverage(gates),overall:coverage(weaponRows)};
}
// M.04 coverage counts actual printed profiles/items separately from shared gates.
// SRD pp. 72-84; Modern Equipment House Rules: catalog and field-gear source.
const equipmentRows=[...files.packages.matchAll(/^\| (P0-02-M\.04\.\d{3}) \| (Closed|In progress|Open|Superseded|Excluded) \| ([^|]+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \|$/gm)].map(m=>({id:m[1],status:m[2],category:m[3].trim(),name:m[4].trim(),source:m[5].trim(),evidence:m[6].trim()}));
require(equipmentRows.length===nested.filter(r=>r.parent==='P0-02-M.04').length,'M.04 source register shape drift');
let equipmentAcceptance=null;
if(equipmentRows.length){
 const catalog=JSON.parse(readFileSync(new URL('../../src/v2/rules/srd-inventory-catalog.json',import.meta.url),'utf8'));
 const categories={armor:'Armor',item:'Loot',consumable:'Consumable'};
 const expected=catalog.filter(v=>categories[v.category]).map(v=>({category:categories[v.category],name:v.name,source:v.page?'SRD p. '+v.page:'Modern Equipment House Rules'}));
 const modern=readFileSync(new URL('../../../content/PLAYER/MODERN_EQUIPMENT.md',import.meta.url),'utf8').split('## Consumables and field gear')[1].split('## Mundane kit')[0];
 expected.push(...[...modern.matchAll(/^- \*\*(.+?):\*\*/gm)].map(m=>({category:'Field gear',name:m[1],source:'Modern Equipment House Rules'})));
 const sourceRows=equipmentRows.filter(r=>r.category!=='Shared gate'),gates=equipmentRows.filter(r=>r.category==='Shared gate');
 const key=r=>JSON.stringify([r.category,r.name,r.source]);
 require(new Set(sourceRows.map(key)).size===sourceRows.length,'Duplicate M.04 source entry');
 require(sourceRows.length===expected.length&&expected.every(v=>sourceRows.some(r=>key(r)===key(v))),'M.04 printed catalog or field gear coverage drift');
 require(equipmentRows.every(r=>r.evidence.length>0&&(r.status==='Excluded')===(r.category==='Loot'&&r.name==='Gloves of Alacrity')),'Unexpected M.04 exclusion or missing evidence');
 require(gates.length>0&&gates.every(r=>r.source==='Shared acceptance'),'M.04 shared gate missing or misclassified');
 equipmentAcceptance={byCategory:Object.fromEntries(['Armor','Loot','Consumable','Field gear'].map(category=>[category,coverage(sourceRows.filter(r=>r.category===category))])),sourceCoverage:coverage(sourceRows),sharedGates:coverage(gates),overall:coverage(equipmentRows)};
}
const excluded=parentRows.filter(p=>p.status.startsWith('Complete')&&!groups.get(p.id).length).map(p=>p.id);
const gateSummary='Closed parent priorities without tracked child packages: '+(excluded.join(', ')||'none')+'. They are excluded from this package denominator. Parent gate count: '+parentCounts[0]+' closed / '+parentCounts[1]+' partial / '+parentCounts[2]+' outstanding. Do not add parent and child totals or present either count as percent complete for the entire rebuild.';
const table=['| Parent | Closed scoped packages | In progress | Open | Superseded | Total |','|---|---:|---:|---:|---:|---:|',...parentRows.filter(p=>groups.get(p.id).length).map(p=>'| '+p.id+' | '+count(groups.get(p.id)).join(' | ')+' |'),'| **Total** | '+totals.map(v=>'**'+v+'**').join(' | ')+' |'].join('\n');
const replaceOne=(text,regex,replacement,label)=>{const matches=[...text.matchAll(new RegExp(regex.source,regex.flags.includes('g')?regex.flags:regex.flags+'g'))];require(matches.length===1,'Missing or duplicate '+label);return text.replace(regex,replacement);};
const summary='**Parent gates: '+parentCounts[0]+' closed scoped, '+parentCounts[1]+' partial, '+parentCounts[2]+' outstanding.** This is not an overall completion percentage. The detailed register has ['+totals[4]+' individually tracked work packages](PRIORITY_WORK_PACKAGES.md): '+totals[0]+' closed, '+totals[1]+' in progress, '+totals[2]+' open, '+totals[3]+' superseded. Report package closures and next IDs each checkpoint; preserve original parent acceptance. Already-closed parents without child packages are excluded from the package denominator. Overall rebuild incomplete.';
const handoff='- Priority accounting: '+parentCounts[0]+' parent gates closed, '+parentCounts[1]+' partial, '+parentCounts[2]+' outstanding; '+totals[4]+' tracked child packages ('+totals[0]+' closed, '+totals[1]+' in progress, '+totals[2]+' open, '+totals[3]+' superseded);';
const expected={
 packages:replaceOne(replaceOne(files.packages,/^(?:Seven other parent priorities|Closed parent priorities without tracked child packages):?.*$/m,gateSummary,'parent gate summary'),/^\| Parent \| Closed scoped packages \| In progress \| Open \| (?:Superseded \| )?Total \|\n(?:\|[^\n]*\|\n)*?\| \*\*Total\*\* \|[^\n]*\|/m,table,'package summary table'),
 parents:replaceOne(files.parents,/^\*\*Parent gates:.*$/m,summary,'parent summary'),
 handoff:replaceOne(files.handoff,/^- Priority accounting(?: baseline)?:[^\n]*?\(\d+ closed, \d+ in progress, \d+ open(?:, \d+ superseded)?\);/m,handoff,'handoff summary')
};
const coverageSummary=(label,v)=>'**'+label+': '+v.closed+'/'+v.total+' closed ('+v.percentClosed.toFixed(1)+'%); '+v.inProgress+' in progress; '+v.open+' open; '+v.superseded+' superseded'+(v.excluded?'; '+v.excluded+' excluded':'')+'.**';
if(acceptanceCounts['P0-02-M.03']){
 expected.packages=replaceOne(expected.packages,/^\*\*Movement acceptance:.*\*\*$/m,coverageSummary('Movement acceptance',acceptanceCounts['P0-02-M.03']),'movement acceptance summary');
}
if(weaponAcceptance){
 const summaries=[['Weapon feature acceptance',weaponAcceptance.features],['Weapon shared gates',weaponAcceptance.sharedGates],['M.02 detailed acceptance',weaponAcceptance.overall]];
 for(const [label,v] of summaries)expected.packages=replaceOne(expected.packages,new RegExp('^\\*\\*'+label.replaceAll('.','\\.')+':.*$','m'),coverageSummary(label,v),label);
}
if(equipmentAcceptance){
 const summaries=[['Equipment source coverage',equipmentAcceptance.sourceCoverage],['Equipment shared gates',equipmentAcceptance.sharedGates],['M.04 detailed acceptance',equipmentAcceptance.overall]];
 for(const [label,v] of summaries)expected.packages=replaceOne(expected.packages,new RegExp('^\\*\\*'+label.replaceAll('.','\\.')+':.*$','m'),coverageSummary(label,v),label);
}
const names={packages:'PRIORITY_WORK_PACKAGES.md',parents:'PRIORITY_ITEMS.md',handoff:'RESUME_HANDOFF.md'};
const drift=Object.keys(files).filter(k=>files[k]!==expected[k]);
if(process.argv.includes('--write')){for(const k of drift)writeFileSync(join(dir,names[k]),expected[k]);}
else if(drift.length){console.error('Accounting drift: '+drift.map(k=>names[k]).join(', '));process.exitCode=1;}
const result={packages:detail(packageRows),runnable,parents:{closed:parentCounts[0],partial:parentCounts[1],outstanding:parentCounts[2]},subitems:subitemCounts,acceptance:acceptanceCounts,...(weaponAcceptance?{weaponAcceptance}:{}),...(equipmentAcceptance?{equipmentAcceptance}:{}),...(ncTransfers?{ncTransfers}:{}),drift:drift.map(k=>names[k])};
console.log(JSON.stringify(process.argv.includes('--runnable')?runnable:result,null,2));
