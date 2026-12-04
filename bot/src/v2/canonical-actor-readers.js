import {createHash} from 'node:crypto';
import {projectArmorDefense} from './rules/srd-armor-profiles.js';
import {consumableAttribute} from './rules/trait-consumable-bonuses.js';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
// SRD 2.0 pp. 52–53, 80 and 84: rest-timed stat changes stack over
// equipment adjustments for every native reader of the affected attribute.
function applyRestBonuses(data,bonuses){
 for(const {attribute,amount} of bonuses){
  const {key,value}=consumableAttribute(data,attribute);
  const next=value+amount;
  if(!Number.isSafeInteger(next))throw Error('Canonical consumable attribute exceeds supported capacity');
  if(attribute==='evasion')data.evasion=next;
  else data.traits[key]=next;
 }
}
/** Native-only sheet/rules projection. Never expose full actor snapshots through
 * inference, player RPCs or unscoped exports. No import, bootstrap or state write.
 */
export function createCanonicalActorReaders({sceneStore,actionStore,characterRepository}){
  if(typeof sceneStore?.readers?.readActor!=='function'||typeof actionStore?.readPcLife!=='function'||typeof characterRepository?.getCharacter!=='function')throw new TypeError('Native scene, lifecycle and character readers required');
  function inputs(campaignId,actorId){return {control:sceneStore.readers.readActor(campaignId,actorId),character:characterRepository.getCharacter(actorId),state:actionStore.readPcLife(campaignId,actorId)};}
  function project(campaignId,actorId,archived=false){
    const before=inputs(campaignId,actorId),{control:a,character:c,state:s}=before,d=c?.data;
    if(a?.id!==actorId||a.campaignId!==campaignId||a.kind!=='pc'||!(archived?['active','closed']:['active']).includes(a.status)||a.controlRole!=='owner'||a.controllerUserId!==a.ownerUserId||c?.id!==actorId||c.guild_id!==campaignId||c.owner_user_id!==a.ownerUserId||!(archived?['active','reserve','guest','dead','retired']:['active','reserve','guest','dead']).includes(c.status)||!object(d)||!object(d.resources)||!s||!['active','dead'].includes(s.life.status)||[s.life,s.defenses,s.hope].some(r=>r.campaignId!==campaignId||r.actorId!==actorId||r.ownerUserId!==a.ownerUserId)||s.life.controlRevision!==a.controlRevision||s.defenses.controlRevision!==a.controlRevision||d.level!==s.life.level||c.status==='dead'&&s.life.status!=='dead'||d.death_state!=null&&s.life.deathState==null||s.hope.cap===0&&s.life.status!=='dead')throw new Error('Canonical owner actor migration or identity review required; no healthy defaults');
    const inventory=()=>actionStore.projectWeaponInventory?.(campaignId,actorId,a.ownerUserId,d.inventory)??d.inventory;
    const equipped=inventory();
    const gold=()=>actionStore.projectGoldBalance?.(campaignId,actorId,a.ownerUserId,d.resources.gold)??d.resources.gold;
    const balance=gold();
    const restBonuses=()=>actionStore.readRestTimedConsumableBonuses?.(campaignId,actorId,a.ownerUserId)??[];
    const bonuses=restBonuses();
    const snapshot={actorId,ownerUserId:a.ownerUserId,controlRevision:a.controlRevision,status:s.life.status,data:{...structuredClone(d),...projectArmorDefense(d,equipped,s.defenses.armorSlots),...(equipped===undefined?{}:{inventory:structuredClone(equipped)}),level:s.life.level,death_state:structuredClone(s.life.deathState),resources:{...structuredClone(d.resources),...(balance===undefined?{}:{gold:structuredClone(balance)}),hp:structuredClone(s.defenses.hp),armor:structuredClone(s.defenses.armorSlots),stress:structuredClone(s.life.stress),hope:s.hope.hope,hope_max:s.hope.cap}}};
    applyRestBonuses(snapshot.data,bonuses);
    if(hash(inputs(campaignId,actorId))!==hash(before)||hash([inventory(),gold(),restBonuses()])!==hash([equipped,balance,bonuses]))throw new Error('Native actor projection changed during read');return {snapshot,character:structuredClone(c)};
  }
  const readActorSnapshot=(campaignId,actorId)=>project(campaignId,actorId).snapshot;
  /** Purpose-specific owned data projection; never an actor-control or execution grant. */
  function readCharacterExport(campaignId,actorId){
    if(typeof actionStore.readHope!=='function'||typeof actionStore.readPcDefenses!=='function')throw new Error('Complete native resource readers required for export');
    const before=inputs(campaignId,actorId),c=before.character;
    if(!c||c.id!==actorId||c.guild_id!==campaignId)return null;
    if(!before.control&&!before.state&&!actionStore.readHope(campaignId,actorId)&&!actionStore.readPcDefenses(campaignId,actorId)){
      if(hash(inputs(campaignId,actorId))!==hash(before))throw new Error('Character export source changed');return structuredClone(c);
    }
    const {snapshot,character}=project(campaignId,actorId,true);
    return {...character,status:snapshot.status==='dead'?'dead':character.status,data:snapshot.data};
  }
  function readActor(campaignId,actorId){
    const control=sceneStore.readers.readActor(campaignId,actorId);if(!control)return null;
    if(control.kind!=='pc'||control.status!=='active')return structuredClone(control);
    const snapshot=readActorSnapshot(campaignId,actorId);if(snapshot.ownerUserId!==control.ownerUserId||snapshot.controlRevision!==control.controlRevision||hash(sceneStore.readers.readActor(campaignId,actorId))!==hash(control))throw new Error('Native actor control changed during projection');return {...structuredClone(control),status:snapshot.status};
  }
  /** Conversation authenticates current registered control and repository ownership,
   * not mechanical readiness or permission to act. Never reads private sheet data.
   */
  function readConversationActor(campaignId,actorId){
    const control=sceneStore.readers.readActor(campaignId,actorId);if(!control)return null;
    if(control.kind!=='pc'||control.status!=='active')return structuredClone(control);
    const identity=()=>{const c=characterRepository.getCharacter(actorId);return c?{id:c.id,campaignId:c.guild_id,ownerUserId:c.owner_user_id,status:c.status}:null;},before=identity();
    if(control.id!==actorId||control.campaignId!==campaignId||control.controlRole!=='owner'||control.controllerUserId!==control.ownerUserId||before?.id!==actorId||before.campaignId!==campaignId||before.ownerUserId!==control.ownerUserId||!['active','reserve','guest','dead'].includes(before.status))throw new Error('Current registered character ownership required for conversation');
    if(hash(sceneStore.readers.readActor(campaignId,actorId))!==hash(control)||hash(identity())!==hash(before))throw new Error('Conversation ownership changed during read');
    const life=actionStore.readPcLife(campaignId,actorId)?.life;
    // Opaque lifecycle epoch invalidates pre-death drafts without denying fresh speech.
    return {...structuredClone(control),...(life&&(life.status!=='active'||life.deathState!==null)?{conversationRevision:hash([life.status,life.deathState])}:{})};
  }
  /** Public display-name projection for same-scene speaker attribution only. */
  function readActorName(campaignId,actorId){
    const control=readConversationActor(campaignId,actorId);if(!control)return null;
    if(control.kind==='npc'){if(typeof control.name!=='string'||!control.name.trim())return null;if(hash(readConversationActor(campaignId,actorId))!==hash(control))throw new Error('Conversation NPC display name changed during projection');return control.name;}
    if(control.kind!=='pc'||control.controlRole!=='owner')return null;
    const identity=()=>{const c=characterRepository.getCharacter(actorId);return c?{id:c.id,campaignId:c.guild_id,ownerUserId:c.owner_user_id,status:c.status,name:typeof c.name==='string'?c.name:typeof c.data?.name==='string'?c.data.name:null}:null;};
    const before=identity();if(before?.id!==actorId||before.campaignId!==campaignId||before.ownerUserId!==control.ownerUserId||!['active','reserve','guest','dead'].includes(before.status)||typeof before.name!=='string'||!before.name.trim())return null;
    if(hash(readConversationActor(campaignId,actorId))!==hash(control)||hash(identity())!==hash(before))throw new Error('Conversation actor display name changed during projection');
    return before.name;
  }
  const readers=Object.freeze({...sceneStore.readers,readActor,readActorName});
  return Object.freeze({readers,readActor,readActorName,readActorSnapshot,readCharacterExport,readConversationActor});
}
