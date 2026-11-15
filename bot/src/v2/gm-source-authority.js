import {createHash} from 'node:crypto';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const id=value=>typeof value==='string'&&value.length>0&&value.length<=256;
const actorRefs=value=>Array.isArray(value)&&value.length>0&&value.length<=32&&value.every(id)&&new Set(value).size===value.length;
const fail=()=>{throw new Error('Current independent native GM frame required');};
function proofFor(campaignId,sceneId,actors,revision){
 const principal='native-gm:'+hash(campaignId);
 return {id:'gm-source:'+hash([campaignId,sceneId,actors,revision]),principal,campaign:campaignId,scene:sceneId,revision,actors,recipients:[principal],text:'Native GM adjudication in the current scene.'};
}
/** Server-owned actor scope, not a mechanical opportunity or publication grant.
 * No public command/model tool can issue frames. Only opaque native handles can
 * enter the kernel. A player envelope never grants control of an independent NPC.
 */
export function createGmSourceAuthority({readScene,readSession,readActor,sourceRegistry}){
 if([readScene,readSession,readActor].some(fn=>typeof fn!=='function')||typeof sourceRegistry?.get!=='function'||typeof sourceRegistry?.put!=='function')throw new TypeError('Current native scene/actor readers and durable source registry required');
 const frames=new WeakMap();
 function capture(input){
  if(!input||Object.keys(input).sort().join(',')!=='actorIds,campaignId,sceneId'||!id(input.campaignId)||!id(input.sceneId)||!actorRefs(input.actorIds))fail();
  const actors=[...input.actorIds].sort(),scene=readScene(input.campaignId,input.sceneId),session=scene&&readSession(input.campaignId,scene.sessionId);
  if(scene?.id!==input.sceneId||scene.campaignId!==input.campaignId||scene.status!=='active'||!id(scene.revision)||!id(scene.sessionId)||!Array.isArray(scene.participants)||scene.participants.length>256||session?.id!==scene.sessionId||session.campaignId!==input.campaignId||session.status!=='active'||!id(session.revision))fail();
  const snapshots=actors.map(ref=>{
   const actor=readActor(input.campaignId,ref);
   if(actor?.id!==ref||actor.campaignId!==input.campaignId||actor.sceneId!==input.sceneId||actor.kind!=='npc'||actor.status!=='active'||!id(actor.controlRevision)||actor.controllerUserId!==null||actor.ownerUserId!=null||actor.controlRole!=null||actor.delegationRef!=null||actor.proxyAuthorized===true||scene.participants.some(p=>p.actorId===ref))fail();
   return actor;
  });
  const revision=hash([scene,session,snapshots]),source=proofFor(input.campaignId,input.sceneId,actors,revision);
  return {source,event:{kind:'native_gm_scene_frame',campaignId:input.campaignId,sceneId:input.sceneId,actorIds:actors,revision},control:{role:'ai_gm',kind:'independent_npc',actorIds:actors},humanActors:[...new Set(scene.participants.map(p=>p.actorId))]};
 }
 function current(event){
  if(event?.kind!=='native_gm_scene_frame'||Object.keys(event).sort().join(',')!=='actorIds,campaignId,kind,revision,sceneId')fail();
  const first=capture({campaignId:event.campaignId,sceneId:event.sceneId,actorIds:event.actorIds});
  if(first.source.revision!==event.revision||hash(capture({campaignId:event.campaignId,sceneId:event.sceneId,actorIds:event.actorIds}))!==hash(first))fail();
  return first;
 }
 function saved(ref,revision){
  if(typeof ref!=='string'||!ref.startsWith('gm-source:'))fail();const entry=sourceRegistry.get(ref);
  if(entry?.event?.kind!=='native_gm_scene_frame'||entry.purpose!=='gm_private_adjudication')fail();
  const frame=current(entry.event);
  if(frame.source.id!==ref||revision!==undefined&&frame.source.revision!==revision||entry.fingerprint!==hash(frame.source)||hash(entry.control)!==hash(frame.control))fail();
  return frame;
 }
 function issueFrame(input){const frame=capture(input);if(hash(current(frame.event))!==hash(frame))fail();const handle=Object.freeze(Object.create(null));frames.set(handle,structuredClone(frame.event));return handle;}
 function authenticate(handle){
  const event=handle&&frames.get(handle);if(!event)fail();const frame=current(event),entry={purpose:'gm_private_adjudication',event:structuredClone(event),fingerprint:hash(frame.source),control:structuredClone(frame.control)};
  sourceRegistry.put(frame.source.id,entry);if(hash(current(event))!==hash(frame))fail();return structuredClone(frame.source);
 }
 function revalidate(source){try{const frame=saved(source?.id,source?.revision);return Object.keys(frame.source).every(key=>JSON.stringify(frame.source[key])===JSON.stringify(source[key]));}catch{return false;}}
 // Provenance for a committed event only. This cannot enter the kernel or mint
 // a current actor frame, a disclosure grant, or permission for another action.
 function inspectRecordedOrigin(ref,revision){
  if(!id(ref)||!ref.startsWith('gm-source:')||!id(revision))fail();
  const entry=sourceRegistry.get(ref),event=entry?.event;
  if(entry?.purpose!=='gm_private_adjudication'||!event||Object.keys(event).sort().join(',')!=='actorIds,campaignId,kind,revision,sceneId'||event.kind!=='native_gm_scene_frame'||!id(event.campaignId)||!id(event.sceneId)||event.revision!==revision||!actorRefs(event.actorIds)||JSON.stringify([...event.actorIds].sort())!==JSON.stringify(event.actorIds))fail();
  const source=proofFor(event.campaignId,event.sceneId,[...event.actorIds],revision),control={role:'ai_gm',kind:'independent_npc',actorIds:[...event.actorIds]};
  if(source.id!==ref||entry.fingerprint!==hash(source)||hash(entry.control)!==hash(control))fail();
  return Object.freeze({sourceRef:ref,sourceRevision:revision,campaignId:event.campaignId,sceneId:event.sceneId,actorIds:Object.freeze([...event.actorIds]),role:'ai_gm',currentAuthority:false});
 }
 return Object.freeze({issueFrame,authenticate,revalidate,inspectReference:(ref,revision)=>structuredClone(saved(ref,revision).source),
  inspectRecordedOrigin,
  inspectControl(source){if(!revalidate(source))fail();return Object.freeze(structuredClone(saved(source.id,source.revision).control));},
  visibility(source){if(!revalidate(source))fail();return 'gm_private';},
  humanControlledActors(source){if(!revalidate(source))fail();return Object.freeze([...saved(source.id,source.revision).humanActors]);}
 });
}
