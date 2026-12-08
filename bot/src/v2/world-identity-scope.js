import {createHash} from 'node:crypto';
import {normalizeEntityKey} from '../kernel/entity-key.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.trim().length>0&&v.length<=256;
// Veiled City Weighted Lore ??4,7-9; reuse legacy entity-key normalization.
// An alias match reserves an existing identity, not a fact or disclosure.
export const identityLabelKey=v=>normalizeEntityKey(v)||String(v??'').normalize('NFKC').trim().toLocaleLowerCase('en-US');
export const identityLabels=a=>[a.name,...(a.aliases??[])];
export const identityLabelsCollide=(a,b)=>identityLabels(a).some(x=>identityLabels(b).some(y=>identityLabelKey(x)===identityLabelKey(y)));

// Veiled City Weighted Lore sections 4, 7-9; Creative-First sections 1-2.
// Private prose is consulted only for an exact candidate collision. A match
// is a reservation/hold, not evidence of identity, existence or disclosure.
export function containsIdentityName(text,name){
 if(typeof text!=='string'||!id(name))return false;
 const norm=v=>v.normalize('NFKC').replace(/\s+/gu,' ').trim().toLocaleLowerCase('en-US');
 const term=norm(name);if(!term)return false;
 const escaped=term.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&');
 return new RegExp('(?<![\\p{L}\\p{N}])'+escaped+'(?![\\p{L}\\p{N}])','u').test(norm(text));
}
// Native read-only scan; return only a yes/no hold, never protected content.
export function protectedIdentityCollision(db,queries,campaign,name){
 if(!id(campaign)||!id(name))throw Error('Exact private identity collision scope required');
 let count=0,bytes=0;
 for(const sql of queries)for(const row of db.prepare(sql).iterate(campaign)){
  if(++count>16384||typeof row.body!=='string')throw Error('Protected identity prose requires native reconciliation');
  bytes+=Buffer.byteLength(row.body,'utf8');if(bytes>32*1024*1024)throw Error('Protected identity prose requires native curation');
  if(containsIdentityName(row.body,name))return true;
 }
 return false;
}
/** Structured reservations from campaign-scoped stores; prose is not promoted
 * into an identity or alias. Nothing here is a disclosure grant. */
export function createWorldIdentityScope({sceneStore,repository,privateHookStore}){
 if(typeof repository?.readWorldIdentityReservations!=='function'||typeof repository?.withValidationSnapshot!=='function')throw new TypeError('Structured native identity reservation reader required');
 const read=source=>{
  const {campaign:c,scene:s}=source;
  const entities=new Map(),names=new Set(),reserved=[];
  const put=e=>{if(!id(e.id)||!id(e.name)||entities.has(e.id))throw new Error('Unambiguous native identity reservation required');entities.set(e.id,e);names.add(e.name);};
  repository.withValidationSnapshot(()=>{
   for(const {kind,data:a} of sceneStore.worldIdentityRows(c)){
    if(kind==='scene'){put({id:a.id,name:a.id,type:'location',status:a.status,sceneId:a.id});continue;}
    const pc=a.kind==='pc'?repository.getCharacter(a.id):null;
    const name=a.name??pc?.name??a.id;
    for(const label of [...(Array.isArray(pc?.data?.aliases)?pc.data.aliases:[]),...(Array.isArray(pc?.data?.nicknames)?pc.data.nicknames:[])])if(id(label))reserved.push({key:a.id,name:label,kind:'pc-alias'});
    put({id:a.id,name,type:a.kind==='pc'?'pc':a.controllerUserId!==null||a.controlRole!=null||a.proxyAuthorized?'proxy':'npc',status:a.status,sceneId:a.sceneId,controllerUserId:a.controllerUserId??null,ownerUserId:a.ownerUserId??null,proxyAuthorized:a.proxyAuthorized===true,...(a.worldIdentityRef?{worldIdentityRef:a.worldIdentityRef}:{})});
   }
   reserved.push(...repository.readWorldIdentityReservations(c));return true;
  });
  if(privateHookStore)reserved.push(...privateHookStore.worldIdentityReservations(c));
  const seen=new Set();
  for(const row of reserved){
   if(!id(row.key)||!id(row.name))throw new Error('Invalid structured world identity reservation');
   for(const name of new Set([row.key,row.name,row.key.replace(/[-_]/g,' ')])){
    const key=hash([row.key,name]);
    if(seen.has(key))continue;seen.add(key);
    if(!entities.has(row.key))put({id:row.key,name,type:'protected',status:'reserved',reservationKey:row.key});
    if(!names.has(name))put({id:'reservation:'+key,name,type:'protected',status:'reserved',reservationKey:row.key});
   }
  }
  const rows=[...entities.values()].sort((a,b)=>a.id.localeCompare(b.id));
  if(rows.length>16384||!entities.has(s))throw new Error('Complete structured world identity scope required');
  return {campaignId:c,sceneId:s,revision:hash(rows),complete:true,entities:rows};
 };
 // This method is not part of the world-index packet. The native compile
 // path rechecks it inside each identity write and returns a generic hold.
 read.hasProtectedName=(source,name)=>repository.withValidationSnapshot(()=>repository.hasProtectedWorldName?.(source.campaign,name)===true)||privateHookStore?.hasProtectedWorldName?.(source.campaign,name)===true;
 // Both private inspection and introduction use the current packaged source.
 // A different structured reservation may not be absorbed into that identity.
 if(typeof repository.readAuthoredIdentity==='function'){
  read.authoredIdentity=(source,ref)=>repository.withValidationSnapshot(()=>repository.readAuthoredIdentity(source.campaign,ref));
  read.authoredCollision=(source,entry)=>repository.withValidationSnapshot(()=>repository.readWorldIdentityReservations(source.campaign).some(r=>!(r.key===entry.ref&&r.kind===entry.type&&r.name===entry.name)&&(r.key===entry.ref||identityLabelKey(r.name)===identityLabelKey(entry.name)||identityLabelKey(r.key)===identityLabelKey(entry.name))))||Boolean(privateHookStore?.worldIdentityReservations(source.campaign).some(r=>r.key===entry.ref||identityLabelKey(r.name)===identityLabelKey(entry.name)||identityLabelKey(r.key)===identityLabelKey(entry.name)));
 }
 return Object.freeze(read);
}
