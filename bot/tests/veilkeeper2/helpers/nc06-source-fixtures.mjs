// Test-only fixture inputs for NC6. Never register these in a shipped catalog.
// The source rows are checked against the approved local SRD, not invented mechanics.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const root=new URL('../../../../',import.meta.url);
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const specifications=[
 {id:'nc06:quick',name:'NC6 Fixture Quick Blade',printed:'Katana',file:'20-equipment-and-weapons.md',page:56,
  match:'|**Katana**|',text:'Quick:',terms:'Stress to target another creature within range',
  descriptor:{kind:'extra_target',resource:'stress',amount:1,trigger:'attack',range:'weapon'}},
 {id:'nc06:recovery',name:'NC6 Fixture Recovery Draught',printed:'Health Potion',file:'24-consumables-and-gold.md',page:80,
  match:'|19|**Health Potion**|',text:'Clear 1d4+1 HP.',terms:'Clear 1d4+1 HP.',
  descriptor:{kind:'recovery',resource:'hp',dice:'1d4+1',consumption:1}},
 {id:'nc06:entangling',name:'NC6 Fixture Binding Wire',printed:'Razor Wire',file:'20-equipment-and-weapons.md',page:67,
  match:'|**Razor Wire**|',text:'Entangling:',terms:'spend a Hope to make the target temporarily',
  descriptor:{kind:'condition',resource:'hope',amount:1,trigger:'successful_primary_attack',range:'Very Close',condition:'Vulnerable',duration:'temporary'}}
];
const pins={Katana:['1e995eae43af82c82d27a9c00a45064a018cdfdf8f0f7b3c0ea2ac56619a03e9','50cd4f05f64095687577da3e1ea9b4c2af60680d78c695d0957a8cad93bd9fbe'],
 'Health Potion':['f60f36b17cfb3e57392daa3cfeb44d19aa497f13042e3aa368acd489cee3a033','0475c42dcba714f69de542a5cc126ba34773e01985c77b4de4621f7179529df3'],
 'Razor Wire':['931ef8b76acf7fc1b13032ce3078a929049beeac33e75915549483d686c6f5eb','8956b2a835b1b418a798f2c4e51356daf5501a30c2d1d9764696bb08cca989ad']};
const catalog=JSON.parse(readFileSync(new URL('bot/src/v2/rules/srd-inventory-catalog.json',root),'utf8'));
export function fixtureDefinitions(){
 return specifications.map(spec=>{
  const source=readFileSync(new URL('content/SRD/'+spec.file,root),'utf8');
  const matches=source.split(/\r?\n/).filter(line=>line.startsWith(spec.match));
  assert.equal(matches.length,1,spec.printed);
  const row=matches[0].trim(),pos=source.indexOf(matches[0]);
  const pages=[...source.slice(0,pos).matchAll(/<!-- SRD page (\d+) -->/g)];
  assert.equal(Number(pages.at(-1)?.[1]),spec.page);
  assert.ok(row.replaceAll('<br>',' ').includes(spec.text),spec.printed);
  assert.ok(row.replaceAll('<br>',' ').includes(spec.terms),spec.printed);
  const printed=catalog.find(entry=>entry.name===spec.printed);
  assert.ok(printed);assert.equal(printed.page,spec.page);
  assert.deepEqual([hash(row),hash(printed)],pins[spec.printed],'Exact approved baseline source and compatibility projection');
  return {fixtureOnly:true,id:spec.id,name:spec.name,source:{edition:'SRD 2.0 (2026-08-25)',file:spec.file,page:spec.page,
   printed:spec.printed,rowHash:hash(row),catalogHash:hash(printed)},descriptor:structuredClone(spec.descriptor),
   printed:structuredClone(printed)};
 });
}
// The descriptor above is a test expectation, not the production operation schema.
// NC5 must supply a test-only adapter to the real validator before positive execution.
export function inventoryInstance(definition,{renamed=false,id='nc06-owned',...overrides}={}){
 return {...definition.printed,name:renamed?definition.name:definition.printed.name,id,
  ...(definition.printed.category==='weapon'?{equipped:true}:{quantity:1}),...overrides};
}
export function installInventory(f,inventory){
 const get=f.f.repository.getCharacter;
 f.f.repository.getCharacter=id=>{
  const pc=get(id);
  return id==='pc'?{...pc,data:{...pc.data,inventory:structuredClone(inventory),proficiency:1,
   traits:{...pc.data.traits,Agility:2,Finesse:2}}}:pc;
 };
}
