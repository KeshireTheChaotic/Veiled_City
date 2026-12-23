// NC6 transfer-ledger coverage matrix (static, reproducible).
// Usage: node bot/tooling/nc06-coverage-matrix.mjs <repo-root> <output.json>
// Method: a row is "implemented" when its exact printed name (weapon rows: the
// quoted feature name) occurs in bot/src JS; a test credits the registered path
// only when the name and a registered transport marker share one top-level
// test() block. Heuristic: names supplied by shared fixtures can be missed.
// Static classification never closes a row; NC6 dispositions come only from
// the independently executed evidence listed in `qualified` below.
import fs from 'node:fs';import path from 'node:path';
const root=process.argv[2];
const qualified=JSON.parse(fs.readFileSync(new URL('./nc06-qualified-rows.json',import.meta.url)));
const t=JSON.parse(fs.readFileSync(root+'/docs/veilkeeper2/NC_TRANSFER_LEDGER.json')).transfers;
const cat=JSON.parse(fs.readFileSync(root+'/bot/src/v2/rules/srd-inventory-catalog.json'));
function walk(d,out=[]){for(const e of fs.readdirSync(d,{withFileTypes:true})){if(e.name==='node_modules')continue;const p=path.join(d,e.name);if(e.isDirectory())walk(p,out);else if(/\.(m?js)$/.test(e.name))out.push(p)}return out}
const rel=f=>path.relative(root,f).split(path.sep).join('/');
const src=walk(root+'/bot/src').filter(f=>!f.endsWith('.json')).map(f=>[rel(f),fs.readFileSync(f,'utf8')]);
const tests=walk(root+'/bot/tests').map(f=>[rel(f),fs.readFileSync(f,'utf8')]);
const registered=c=>/nativeFeatureUseFixture|nativeCostFixture|createOwnerRollController|interactionCreate|messageCreate/.test(c);
const vars=n=>[n,n.replaceAll("'","’")];
const has=(c,ns)=>ns.some(v=>c.includes(v));
const out=[];
for(const r of t){
 const id=r.originalId;let kind,name=r.requirement,srcHits=[],testNames=[];
 if(/^P0-02-M\.02\.\d+$/.test(id)&&+id.split('.').pop()<97){
  kind='weapon feature';
  const weapons=cat.filter(i=>i.category==='weapon'&&(i.features||[]).includes(name)).map(i=>i.name);
  srcHits=src.filter(([f,c])=>c.includes("'"+name+"'")||c.includes('"'+name+'"')).map(([f])=>f);
  testNames=weapons;
 }else if(/^P0-02-M\.04\.\d+$/.test(id)&&+id.split('.').pop()<600){
  kind=(name.match(/\((Armor|Loot|Consumable)\)$/)||[])[1]?.toLowerCase();name=name.replace(/ \((Armor|Loot|Consumable)\)$/,'');
  srcHits=src.filter(([f,c])=>has(c,vars(name))).map(([f])=>f);testNames=[name];
 }else kind='aggregate gate';
 if(/^Gem of /.test(name))srcHits=['bot/src/v2/rules/equipment-attachment.js'];
 if(name==='Vial of Darksmoke')srcHits=[];
 const tHits=kind==='aggregate gate'?[]:tests.filter(([f,c])=>testNames.some(n=>has(c,vars(n)))).map(([f,c])=>{
  // Block-level heuristic: credit the registered path only when the name and a
  // registered transport marker occur in the same top-level test() block.
  const blocks=c.split(/^(?=(?:for\b[^\n]*?\))?test\()/m).slice(1);
  return {f,reg:blocks.some(b=>registered(b)&&testNames.some(n=>has(b,vars(n))))};
 });
 let status;
 if(kind==='aggregate gate')status='gate (not item-level)';
 else if(!srcHits.length)status='uncovered: no native implementation (catalog row only)';
 else if(!tHits.length)status='uncovered: implemented, no test';
 else if(!tHits.some(x=>x.reg))status='partial: implemented, helper/store tests only';
 else status='partial: implemented, registered-path tests; recorded gap clause open';
 if(qualified[id])status='qualified by NC6 (see evidence)';
 out.push({id,name,kind,status,...(qualified[id]?{nc6Evidence:qualified[id]}:{}),src:srcHits,tests:tHits.map(x=>x.f+(x.reg?' [registered]':'')),gap:r.gap.split(' | ')[0].replace(/^Outstanding acceptance for [^:]+: /,'').replace(/^Unqualified source behavior for [^:]+: /,'')});
}
const summary={};for(const o of out){const k=o.kind+' | '+o.status;summary[k]=(summary[k]||0)+1}
fs.writeFileSync(process.argv[3],JSON.stringify({generator:'bot/tooling/nc06-coverage-matrix.mjs',rows:out.length,summary,matrix:out},null,1)+'\n');
console.log(summary);
