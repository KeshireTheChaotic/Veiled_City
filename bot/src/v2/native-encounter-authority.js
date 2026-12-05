// Rule reference (native audit):
// SRD 2.0 pp. 48, 51-52: movement, range, conditions
// pp. 93-96: adversaries/encounters. Veiled City content/ENGINE/MULTIPLAYER_ENCOUNTER_GUIDE.md
// ENGINE/MULTIPLAYER_GM_RULES.md sections 2, 5, 16.
import {createHash} from 'node:crypto';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const id=value=>typeof value==='string'&&value.length>0&&value.length<=256;
const kind='encounter.initialize';
/** Generic action adapter for initial GM adjudication, never an attack/move or
 * a player-facing profile reader. Default root awaits complete R3 composition. */
export function createNativeEncounterAuthority({sourceAuthority,actionStore,readScene,readSession,readActor,catalog}){
 if(['inspectReference','inspectControl','revalidate'].some(k=>typeof sourceAuthority?.[k]!=='function')||['initializeEncounter','previewEncounter','readEncounterOpening'].some(k=>typeof actionStore?.[k]!=='function')||[readScene,readSession,readActor].some(fn=>typeof fn!=='function')||typeof catalog?.findAdversary!=='function')throw new TypeError('Complete native encounter authority required');
 function gm(source){
  if(sourceAuthority.revalidate(source)!==true||source.recipients?.length!==1||source.recipients[0]!==source.principal)throw new Error('Current GM-private source required');
  const control=sourceAuthority.inspectControl(source);
  if(control.role!=='ai_gm'||control.kind!=='independent_npc')throw new Error('Independent native GM authority required');
 }
 const options={sourceAuthority,readScene,readSession,readActor,catalog};
 function inspect(source,ref){
  gm(source);if(!id(ref)||!ref.startsWith('encounter:'))throw new Error('Native encounter receipt namespace required');
  const scene=readScene(source.campaign,source.scene),receipt=scene&&actionStore.readEncounterOpening(source.campaign,source.scene,scene.authorityRevision??scene.revision);
  if(receipt?.id!==ref||receipt.kind!=='native_encounter_initialization'||receipt.campaignId!==source.campaign||receipt.sceneId!==source.scene||receipt.effectsCommitted!==true||receipt.publicationAuthority!==false||receipt.actionOpportunity!==false||!receipt.npcs.every(n=>source.actors.includes(n.actorId)))throw new Error('Current scoped encounter receipt required');
  gm(source);
  return Object.freeze({receipt_ref:ref,receipt_hash:hash(receipt),operation:'encounter_initialization',status:'committed',source_ref:receipt.request.sourceRef,source_revision:receipt.request.sourceRevision,effects_committed:true,action_opportunity:false,publication_authority:false,disclosure:Object.freeze({recipient_ids:Object.freeze([source.principal]),npc_knowledge:false}),effects:Object.freeze([Object.freeze({kind:'encounter_initialized',encounter_ref:ref})])});
 }
 function propose(source,input){
  gm(source);const p=input?.action?.parameters;
  if(input?.source_ref!==source.id||!source.actors.includes(input.actor_ref)||input.action?.kind!==kind||!p||Object.keys(p).sort().join(',')!=='encounter_ref,npcs,ranges'||!id(p.encounter_ref)||!Array.isArray(p.npcs)||!p.npcs.some(n=>n.actorId===input.actor_ref))throw new Error('Closed native encounter proposal required');
  const scene=readScene(source.campaign,source.scene),ref='encounter:'+hash([source.campaign,source.scene,scene?.authorityRevision??scene?.revision,p.encounter_ref]);
  actionStore.initializeEncounter({campaignId:source.campaign,id:ref,sceneId:source.scene,sourceRef:source.id,sourceRevision:source.revision,npcs:p.npcs,ranges:p.ranges},{...options,check:()=>gm(source)});
  return inspect(source,ref);
 }
 return Object.freeze({supports:name=>name===kind,describe:()=>[{kind,version:'1'}],propose,inspect,context(source){gm(source);return {status:'available',operations:[],effects_committed:false};}});
}
