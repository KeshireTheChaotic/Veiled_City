import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.trim().length>0&&v.length<=256;
/** Structured reservations from campaign-scoped stores; prose is not promoted
 * into an identity or alias. Nothing here is a disclosure grant. */
export function createWorldIdentityScope({sceneStore,repository,privateHookStore}){
 if(typeof repository?.readWorldIdentityReservations!=='function'||typeof repository?.withValidationSnapshot!=='function')throw new TypeError('Structured legacy identity reservation reader required');
 return source=>{
  const {campaign:c,scene:s}=source;
  const entities=new Map(),names=new Set(),reserved=[];
  const put=e=>{if(!id(e.id)||!id(e.name)||entities.has(e.id))throw new Error('Unambiguous native identity reservation required');entities.set(e.id,e);names.add(e.name);};
  repository.withValidationSnapshot(()=>{
   for(const {kind,data:a} of sceneStore.worldIdentityRows(c)){
    if(kind==='scene'){put({id:a.id,name:a.id,type:'location',status:a.status,sceneId:a.id});continue;}
    const pc=a.kind==='pc'?repository.getCharacter(a.id):null;
    const name=a.name??pc?.name??a.id;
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
    if(!entities.has(row.key))put({id:row.key,name,type:'protected',status:'reserved'});
    if(!names.has(name))put({id:'reservation:'+key,name,type:'protected',status:'reserved'});
   }
  }
  const rows=[...entities.values()].sort((a,b)=>a.id.localeCompare(b.id));
  if(rows.length>16384||!entities.has(s))throw new Error('Complete structured world identity scope required');
  return {campaignId:c,sceneId:s,revision:hash(rows),complete:true,entities:rows};
 };
}
