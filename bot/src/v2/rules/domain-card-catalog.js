import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const key=s=>s.trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const freeze=v=>{if(v&&typeof v==='object'){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
/** Current packaged card content only; no GM-private library, activation or effect authority. */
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
 function withDomainSnapshot(fn){
  if(typeof fn!=='function')throw new TypeError('Synchronous native domain validation required');
  const invoke=()=>{const result=fn();if(result&&typeof result.then==='function'){Promise.resolve(result).catch(()=>{});throw new Error('Synchronous native domain validation required');}return result;};
  if(active)return invoke();
  const snapshot=load();freeze(snapshot.domains);active=snapshot;
  try{const result=invoke();if(readFileSync(filename,'utf8')!==snapshot.raw)throw new Error('Packaged domain source changed during native validation');return result;}finally{active=null;}
 }
 return Object.freeze({findDomainCard,withDomainSnapshot});
}
