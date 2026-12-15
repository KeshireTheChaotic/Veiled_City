// Fresh level-one baseline, not an advancement or gameplay feature executor.
// SRD 2.0 pp.4-8, class foundations pp.8-31, heritage pp.32-47,
// pp.49,55-74,84; House CHARACTER_CREATION.md and ANCESTRIES_AND_COMMUNITIES.md.
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {CLASS_DOMAINS} from '../character-system.js';
import {inventoryExchangeCatalog} from './rules/inventory-catalog.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const srd=new URL('../../../content/SRD/',import.meta.url);
const classFiles=readdirSync(srd).filter(n=>/^03-class-\d\d-[a-z]+\.md$/.test(n));
const sourceText=path=>readFileSync(new URL('../../../'+path,import.meta.url),'utf8');
const sourceProof=(sourceRef,text=sourceText(sourceRef))=>({sourceRef,sourceHash:createHash('sha256').update(text,'utf8').digest('hex')});
const headings=(s)=>new Set([...s.matchAll(/^### ([^\r\n]+)$/gm)].map(x=>x[1].trim().toLowerCase()));

const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
const nameOk=v=>typeof v==='string'&&v===v.trim()&&v.length>0&&v.length<=256;
const sourceClass=name=>{
 if(!Object.hasOwn(CLASS_DOMAINS,name))throw Error('Exact printed starting class required');
 const files=classFiles.filter(n=>n.endsWith('-'+name.toLowerCase()+'.md'));
 if(files.length!==1)throw Error('Exact printed class source required');
 const text=readFileSync(new URL(files[0],srd),'utf8');
 const read=label=>{const rows=[...text.matchAll(new RegExp('^#### STARTING '+label+'\\s+[^\\d\\r\\n]+\\s*(\\d+)\\s*$','gm'))];if(rows.length!==1)throw Error('Exact printed starting class terms required');return Number(rows[0][1]);};
 return {text,hp:read('HIT POINTS'),evasion:read('EVASION'),source:sourceProof('content/SRD/'+files[0],text)};
};
export function startingCharacterTerms(d){
 const c=sourceClass(d.class),a=d.ancestry?.toLowerCase(),u=d.community?.toLowerCase(),sub=d.subclass?.toLowerCase();
 const ancestryRef='content/SRD/04-ancestries.md',communityRef='content/SRD/05-communities.md',houseRef='content/CARDS/ANCESTRIES_AND_COMMUNITIES.md';
 const ancestry=sourceText(ancestryRef),community=sourceText(communityRef),house=sourceText(houseRef),houseParts=house.split(/^## Communities\s*$/m);
 const ancestries=new Set([...headings(ancestry),...headings(houseParts[0])]),communities=new Set([...headings(community),...headings(houseParts[1]??'')]);
 if(!nameOk(d.ancestry)||!ancestries.has(a)||['ancestry features','elemental kin','mixed ancestry'].includes(a)||!nameOk(d.community)||!communities.has(u))throw Error('Exact supported starting heritage required');
 // Stoneskin and permanent threshold foundations need the same bonus to survive
 // Armor exchange. Until that shared projection is qualified, hold those sheets.
 if(['earthkin','galapa'].includes(a)||d.class==='Guardian'&&sub==='stalwart'||d.class==='Brawler'&&sub==='juggernaut')throw Error('Permanent starting threshold grant needs native equipment integration');
 const verify=(source,phrase)=>{if(!source.includes(phrase))throw Error('Starting feature source changed');};
 let hp=c.hp,stress=6,evasion=c.evasion,cards=2,experienceBonus=0;
 if(a==='human'){verify(ancestry,'**High Stamina:** Gain an additional Stress slot at character creation.');stress++;}
 if(a==='giant'){verify(ancestry,'**Endurance:** Gain an additional Hit Point slot at character creation.');hp++;}
 if(a==='simiah'){verify(ancestry,'**Nimble:** Gain a permanent +1 bonus to your Evasion at character creation.');evasion++;}
 if(a==='clank'){verify(ancestry,'**Purposeful Design:**');experienceBonus=1;}
 if(d.class==='Guardian'&&sub==='vengeance'){verify(c.text,'**At Ease:** Gain an additional Stress slot.');stress++;}
 if(d.class==='Wizard'&&sub==='school of war'){verify(c.text,'**Battlemage:**');hp++;}
 if(d.class==='Wizard'&&sub==='school of knowledge'){verify(c.text,'**Prepared:** Take an additional domain card of your level or lower from a domain you have access to.');cards++;}
 return {hp,stress,evasion,cards,experienceBonus,sources:[c.source,sourceProof(ancestryRef,ancestry),sourceProof(communityRef,community),sourceProof(houseRef,house),sourceProof('content/SRD/01-character-creation.md'),sourceProof('content/SRD/11-turn-order-and-action-rolls.md'),sourceProof('content/PLAYER/CHARACTER_CREATION.md')]};
}
// Explicit selected equipment only. Unknown names remain mundane narrative
// objects, never a source-qualified capability; no inferred weapon selection.
const POTIONS=['Minor Health Potion','Minor Stamina Potion'];
export function startingInventoryChoice(choice,index){
 if(!exact(choice,'equipped,name,quantity')||!nameOk(choice.name)||!Number.isSafeInteger(choice.quantity)||choice.quantity<1||typeof choice.equipped!=='boolean')throw Error('Explicit starting equipment choice required');
 const source=inventoryExchangeCatalog(choice.name);
 // Owner ruling 2026-12-15: house occult items and consumables from
 // MODERN_EQUIPMENT.md may be chosen at creation; SRD consumables stay limited
 // to the one starting potion.
 const house=source?.house==='content/PLAYER/MODERN_EQUIPMENT.md'&&['item','consumable'].includes(source.category);
 if(source&&!house&&(!['mundane','weapon','armor','consumable'].includes(source.category)||['weapon','armor'].includes(source.category)&&source.tier!==1||source.category==='consumable'&&!POTIONS.includes(source.name)))throw Error('Unsupported starting inventory source');
 if(choice.equipped&&(!source||!['weapon','armor'].includes(source.category)))throw Error('Exact equipped starting source required');
 if(source&&['weapon','armor','consumable'].includes(source.category)&&choice.quantity!==1)throw Error('Exact starting item quantity required');
 return {...(source??{name:choice.name,category:'mundane'}),id:'starting:'+hash([index,choice]),quantity:choice.quantity,...(choice.equipped?{equipped:true}:{})};
}
export function validateStartingInventory(items){
 const sources=[];
 for(const item of items){
  const source=inventoryExchangeCatalog(item.name);
  const expected=startingInventoryChoice({name:item.name,quantity:item.quantity,equipped:item.equipped===true},0);
  // The id is allocated by the preparation/admission source, not a feature.
  const {id,...fields}=item,{id:_ignored,...canonical}=expected;
  if(hash(Object.entries(fields).sort())!==hash(Object.entries(canonical).sort()))throw Error('Starting inventory differs from exact printed or mundane source');
  if(source&&source.name!==item.name)throw Error('Exact starting inventory name required');
  if(source)sources.push({itemId:item.id,sourceRef:source.house??'Daggerheart SRD 2.0#page='+source.page,sourceHash:hash(source)});
 }
 if(items.filter(i=>POTIONS.includes(i.name)).length!==1)throw Error('Choose one starting Minor Health or Stamina Potion');
 return sources;
}
