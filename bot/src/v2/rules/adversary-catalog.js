import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const slug=value=>value.trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
/** GM-private packaged rules. A profile is neither an NPC identity nor disclosure authority. */
export function createAdversaryCatalog(filename){
 return Object.freeze({findAdversary(ref){
  if(typeof ref!=='string'||!ref.startsWith('adversary:')||ref.length>256)return null;
  const rows=JSON.parse(readFileSync(filename,'utf8'));if(!Array.isArray(rows))throw new Error('Packaged adversary source required');
  const matches=rows.flatMap((template,index)=>template&&typeof template.name==='string'&&ref==='adversary:'+slug(template.name)?[{profileRef:ref,sourceRef:`content/GM_PRIVATE/ADVERSARIES/adversaries.json#${index}`,sourceHash:hash(template),template}]:[]);
  if(matches.length>1)throw new Error('Ambiguous packaged adversary source');return matches[0]??null;
 }});
}
