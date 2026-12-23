// Rule reference (native audit):
// SRD 2.0 p. 8: domain loadout, vault, usage
// p. 48: Spellcast Rolls
// pp. 52-53: condition, duration and spending. Veiled City content/CARDS/DOMAINS/HEX.md: Jinx
// CARDS/DOMAIN_ACCESS.md. Only source-pinned implemented effects are supported.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const key=s=>s.trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const freeze=v=>{if(v&&typeof v==='object'){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
/** Current packaged card content only; no GM-private library, activation or effect authority. */
const srdCardMetadata=freeze(JSON.parse(readFileSync(new URL('./srd-domain-card-metadata.json',import.meta.url),'utf8')).entries);
export function createDomainCardCatalog(filename){
 let active=null;
 function load(){
  const raw=readFileSync(filename,'utf8'),domains=JSON.parse(raw),entries=new Map();
  for(const [domain,cards]of Object.entries(domains))if(Array.isArray(cards))for(const [index,card]of cards.entries()){
   if(!card||typeof card.name!=='string')continue;const feature=`domain:${key(domain)}:${key(card.name)}`;
   const matches=entries.get(feature)??[];matches.push({feature,domain,card,source_ref:`content/CARDS/domain_cards.json#${domain}/${index}`});entries.set(feature,matches);
  }
  return {raw,domains,entries,results:new Map()};
 }
 function findDomainCard(ref){
  if(typeof ref!=='string'||!ref.startsWith('domain:')||ref.length>200)return null;
  const snapshot=active??load(),matches=snapshot.entries.get(ref)??[];
  if(matches.length>1)throw new Error('Ambiguous packaged domain card source');if(!matches.length)return null;
  if(!snapshot.results.has(ref)){const source=matches[0];snapshot.results.set(ref,{...source,source_hash:hash(source.card)});}
  return {...snapshot.results.get(ref)};
 }
 // SRD 2.0 pp. 7-8, 206 onward: Recall Cost is printed card metadata.
 // The official source files are read-only. This does not register a card's effects.
 function findRecallCard(domain,name){
  if(typeof domain!=='string'||typeof name!=='string'||!domain.trim()||!name.trim())return null;
  const feature='domain:'+key(domain)+':'+key(name),custom=findDomainCard(feature);
  if(custom){
   if(!Number.isSafeInteger(custom.card.recall_cost)||custom.card.recall_cost<0||!Number.isSafeInteger(custom.card.level)||custom.card.level<1||custom.card.level>10)throw Error('Exact printed Recall Cost required');
   return {feature,domain:custom.domain,name:custom.card.name,level:custom.card.level,type:custom.card.type,recallCost:custom.card.recall_cost,sourceRef:custom.source_ref,sourceHash:custom.source_hash};
  }
  // Source-pinned SRD metadata is packaged alongside the native catalog so
  // gameplay does not require the local untracked source transcription.
  const row=srdCardMetadata[feature];return row?{...row}:null;
 }
 function withDomainSnapshot(fn){
  if(typeof fn!=='function')throw new TypeError('Synchronous native domain validation required');
  const invoke=()=>{const result=fn();if(result&&typeof result.then==='function'){Promise.resolve(result).catch(()=>{});throw new Error('Synchronous native domain validation required');}return result;};
  if(active)return invoke();
  const snapshot=load();freeze(snapshot.domains);active=snapshot;
  try{const result=invoke();if(readFileSync(filename,'utf8')!==snapshot.raw)throw new Error('Packaged domain source changed during native validation');return result;}finally{active=null;}
 }
 // SRD pp. 8, 53-54: read-only acquisition options, not feature activation.
 function listRecallCards(domain,ceiling){
  if(typeof domain!=='string'||!Number.isSafeInteger(ceiling)||ceiling<1||ceiling>10)throw Error('Exact domain acquisition ceiling required');
  const entries=[...Object.values(srdCardMetadata).filter(v=>key(v.domain)===key(domain)),...Object.entries((active??load()).domains).filter(([d])=>key(d)===key(domain)).flatMap(([d,rows])=>rows.map(v=>findRecallCard(d,v.name)))];
  return entries.filter(v=>v&&v.level<=ceiling).map(v=>({name:v.name,domain:v.domain,level:v.level}));
 }
 return Object.freeze({findDomainCard,findRecallCard,listRecallCards,withDomainSnapshot});
}
