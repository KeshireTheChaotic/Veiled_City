import {createHash} from 'node:crypto';
import {projectArmorDefense,domainLoadoutCapacity,currentArmorThresholds,verifyDynamicArmorScore,armorProfile,dynamicArmorSlotChange} from './rules/srd-armor-profiles.js';
import {consumableAttribute} from './rules/trait-consumable-bonuses.js';
import {assertStorageImportReconciled} from './rules/inventory-storage.js';
import {ownedItemAttributeDeltas,ownedItemExperienceDeltas,applyOwnedItemExperienceDeltas} from './rules/owned-item-effects.js';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
// SRD 2.0 pp. 52–53, 80 and 84: rest-timed stat changes stack over
// equipment adjustments for every native reader of the affected attribute.
function applyAttributeBonuses(data,bonuses){
 for(const {attribute,amount} of bonuses){
  // SRD p. 80: downtime move entitlements are read by the native rest controller.
  if(attribute==='downtime_moves')continue;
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
  // SRD pp. 53-54: permanent advancement projection precedes equipment and
  // transient bonuses. Imported inventory/card bases remain immutable.
  function readPermanentCharacter(actorId){
    const row=characterRepository.getCharacter(actorId);
    if(!row)return null;
    const data=actionStore.projectAdvancementBase?.(row.guild_id,actorId,row.owner_user_id,row.data)??row.data;
    return {...row,data};
  }
  function project(campaignId,actorId,archived=false){
    const before=inputs(campaignId,actorId),{control:a,character:c,state:s}=before,d=c&& (actionStore.projectAdvancementBase?.(campaignId,actorId,c.owner_user_id,c.data)??c.data);
    if(a?.id!==actorId||a.campaignId!==campaignId||a.kind!=='pc'||!(archived?['active','closed']:['active']).includes(a.status)||a.controlRole!=='owner'||a.controllerUserId!==a.ownerUserId||c?.id!==actorId||c.guild_id!==campaignId||c.owner_user_id!==a.ownerUserId||!(archived?['active','reserve','guest','dead','retired']:['active','reserve','guest','dead']).includes(c.status)||!object(d)||!object(d.resources)||!s||!['active','dead'].includes(s.life.status)||[s.life,s.defenses,s.hope].some(r=>r.campaignId!==campaignId||r.actorId!==actorId||r.ownerUserId!==a.ownerUserId)||s.life.controlRevision!==a.controlRevision||s.defenses.controlRevision!==a.controlRevision||d.level!==s.life.level||c.status==='dead'&&s.life.status!=='dead'||d.death_state!=null&&s.life.deathState==null||s.hope.cap===0&&s.life.status!=='dead')throw new Error('Canonical owner actor migration or identity review required; no healthy defaults');
    const inventory=()=>actionStore.projectWeaponInventory?.(campaignId,actorId,a.ownerUserId,d.inventory)??d.inventory;
    const equipped=inventory();
    const domainCards=()=>actionStore.projectDomainLoadout?.(campaignId,actorId,a.ownerUserId,d.domain_cards)??d.domain_cards;
    const loadout=domainCards();
    // SRD pp. 8, 74: a malformed active loadout must not grant a fifth card
    // while a loadout-limiting Armor is equipped, even on an imported sheet.
    const capacity=domainLoadoutCapacity(equipped,s.life.level);
    if(capacity<5&&(!Array.isArray(loadout)||loadout.some(v=>!v||typeof v.active!=='boolean')||loadout.filter(v=>v.active).length>capacity))throw Error('Equipped Armor loadout exceeds source capacity');
    const gold=()=>actionStore.projectGoldBalance?.(campaignId,actorId,a.ownerUserId,d.resources.gold)??d.resources.gold;
    const balance=gold();
    const restBonuses=()=>actionStore.readRestTimedConsumableBonuses?.(campaignId,actorId,a.ownerUserId)??[];
    const bonuses=restBonuses();
    // SRD pp. 50,53,83-84: event- and scene-limited numerical bonuses use the same
    // exact owner receipt and lifecycle epoch as equipment permissions.
    const activeEquipment=()=>{
      if(typeof actionStore.readEquipmentUseHistory!=='function')return {effects:[],manifestations:[]};
      const scene=sceneStore.readers.readScene(campaignId,a.sceneId);
      const uses=actionStore.readEquipmentUseHistory(campaignId,actorId,a.sceneId,a.ownerUserId,scene?.status==='active'?scene.authorityRevision??scene.revision:null).filter(v=>v.status==='active_fictional_permission');
      // SRD p. 65: manifestation shares the same scene-epoch receipt read
      // as temporary attributes; no imported metadata or extra history scan.
      return {effects:uses.filter(v=>v.attribute_bonuses).map(v=>({ref:v.receipt_ref,hash:v.receipt_hash,bonuses:v.attribute_bonuses,until:v.until})),manifestations:uses.filter(v=>v.manifested_item_id).map(v=>({itemId:v.manifested_item_id,name:v.name,ref:v.receipt_ref,hash:v.receipt_hash}))};
    };
    const {effects:equipmentEffects,manifestations}=activeEquipment();
    const snapshot={actorId,ownerUserId:a.ownerUserId,controlRevision:a.controlRevision,status:s.life.status,data:{...structuredClone(d),...projectArmorDefense(d,equipped,s.defenses.armorSlots),...(equipped===undefined?{}:{inventory:structuredClone(equipped)}),...(loadout===undefined?{}:{domain_cards:structuredClone(loadout)}),level:s.life.level,death_state:structuredClone(s.life.deathState),resources:{...structuredClone(d.resources),...(balance===undefined?{}:{gold:structuredClone(balance)}),hp:structuredClone(s.defenses.hp),armor:structuredClone(s.defenses.armorSlots),stress:structuredClone(s.life.stress),hope:s.hope.hope,hope_max:s.hope.cap}}};
    // SRD pp. 76-77: new owned trait relics use the canonical attribute overlay.
    applyAttributeBonuses(snapshot.data,ownedItemAttributeDeltas(d.inventory,equipped));
    // SRD p. 77: selected Experience modifiers share the canonical sheet reader.
    applyOwnedItemExperienceDeltas(snapshot.data,ownedItemExperienceDeltas(d.inventory,equipped));
    // SRD pp. 52-53,72-74,80,83-84: export a durable sheet, not the
    // transient overlay. Copy the static baseline before applying any duration.
    delete snapshot.data.nativeManifestedWeapons;
    const durable=archived?structuredClone(snapshot.data):null;
    if(manifestations.length)snapshot.data.nativeManifestedWeapons=manifestations;
    applyAttributeBonuses(snapshot.data,bonuses);
    // SRD pp. 48,72-74,83: signed trait changes precede trait-derived
    // Armor thresholds and native roll terms. Do not trust imported markers.
    delete snapshot.data.nativeEquipmentTraitBonuses;
    const equipmentTraits=equipmentEffects.flatMap(({bonuses:attributes,until})=>attributes.filter(v=>!['thresholds','proficiency','evasion'].includes(v.attribute)).map(v=>({...v,until})));
    if(equipmentTraits.length){
      applyAttributeBonuses(snapshot.data,equipmentTraits);
      snapshot.data.nativeEquipmentTraitBonuses=equipmentTraits;
    }
    // SRD p. 73: dynamic equipped Armor thresholds follow current native slots.
    if(snapshot.data.thresholds!==undefined)snapshot.data.thresholds=currentArmorThresholds(snapshot.data);
    // SRD pp. 50,53,83-84: apply thresholds after the equipped Armor
    // formula. Never trust imported transient-bonus metadata.
    // Off-character property is exported by the owner-only reader, not used by ordinary mechanics.
    // SRD pp. 52-53,80-84: an uploaded effect manifest is documentary
    // migration evidence only; the live reader uses authoritative receipts.
    delete snapshot.data.equipment_effects;
    delete snapshot.data.stored_inventory;
    delete snapshot.data.stored_gold;
    delete snapshot.data.nativeEquipmentThresholdBonus;
    delete snapshot.data.nativeEquipmentProficiencyBonus;
    delete snapshot.data.nativeEquipmentEvasionBonus;
    delete snapshot.data.nativeEquipmentFearProficiencyBonus;
    for(const {bonuses:attributes,until} of equipmentEffects)for(const {attribute,amount} of attributes){
      if(attribute==='thresholds'){
        const {major,severe}=snapshot.data.thresholds??{};
        if(![major,severe,major+amount,severe+amount].every(Number.isSafeInteger))throw Error('Exact temporary damage thresholds required');
        snapshot.data.thresholds={major:major+amount,severe:severe+amount};
        snapshot.data.nativeEquipmentThresholdBonus=(snapshot.data.nativeEquipmentThresholdBonus??0)+amount;
      }else if(attribute==='proficiency'){
        const value=snapshot.data.proficiency;
        // SRD p. 81: signed temporary Proficiency is not permanent progression.
        if(!Number.isSafeInteger(value)||!Number.isSafeInteger(value+amount))throw Error('Exact temporary Proficiency required');
        snapshot.data.proficiency=value+amount;
        snapshot.data.nativeEquipmentProficiencyBonus=(snapshot.data.nativeEquipmentProficiencyBonus??0)+amount;
        // SRD p. 84: a Fear result expires this portion before damage dice.
        if(until==='fear_roll')snapshot.data.nativeEquipmentFearProficiencyBonus=(snapshot.data.nativeEquipmentFearProficiencyBonus??0)+amount;
      }else if(attribute==='evasion'){
        // SRD p. 83: until a committed HP mark; no change to base Evasion.
        const value=snapshot.data.evasion;
        if(!Number.isSafeInteger(value)||!Number.isSafeInteger(value+amount))throw Error('Exact temporary Evasion required');
        snapshot.data.evasion=value+amount;
        snapshot.data.nativeEquipmentEvasionBonus=(snapshot.data.nativeEquipmentEvasionBonus??0)+amount;
      }else if(!['strength','agility','finesse','instinct','presence','knowledge'].includes(attribute))throw Error('Unknown printed equipment attribute');
    }
    // SRD pp. 72-73: capacity must match the current effective trait after overlays.
    verifyDynamicArmorScore(snapshot.data);
    if(hash(inputs(campaignId,actorId))!==hash(before)||hash(readPermanentCharacter(actorId)?.data)!==hash(d)||hash([inventory(),gold(),domainCards(),restBonuses(),activeEquipment()])!==hash([equipped,balance,loadout,bonuses,{effects:equipmentEffects,manifestations}]))throw new Error('Native actor projection changed during read');return {snapshot,character:structuredClone(c),durable,temporaryAttributes:[...bonuses,...equipmentTraits],inputHash:hash(before)};
  }
  // A bounded synchronous inspection may reuse an already validated actor
  // projection. Never hold this across awaits, transactions that write,
  // entropy, or owner choices. Reproject every touched actor uncached before
  // returning; all original source/scene/receipt checks still run.
  let actorReadScope=null;
  function withActorReadScope(inspect){
    if(typeof inspect!=='function')throw new TypeError('Synchronous actor inspection required');
    const invoke=()=>{const result=inspect();if(result&&typeof result.then==='function'){Promise.resolve(result).catch(()=>{});throw Error('Synchronous actor inspection required');}return result;};
    if(actorReadScope)return invoke();
    const scope={entries:new Map(),invalidated:false};actorReadScope=scope;
    try{
      const result=invoke();
      actorReadScope=null;
      if(scope.invalidated)throw Error('Native actor projection changed during inspection');
      for(const {campaignId,actorId,snapshot} of scope.entries.values())if(hash(project(campaignId,actorId).snapshot)!==hash(snapshot))throw Error('Native actor projection changed during inspection');
      return result;
    }finally{actorReadScope=null;}
  }
  function readActorSnapshot(campaignId,actorId){
    if(!actorReadScope)return project(campaignId,actorId).snapshot;
    const key=JSON.stringify([campaignId,actorId]);
    const scope=actorReadScope;
    if(scope.invalidated)throw Error('Native actor projection changed during inspection');
    if(!scope.entries.has(key)){
      const {snapshot,inputHash}=project(campaignId,actorId);
      scope.entries.set(key,{campaignId,actorId,snapshot,inputHash});
    }else{
      // The expensive overlays remain cached, but each reuse must still see
      // the current raw ownership, control, sheet and life inputs. A mismatch
      // poisons the inspection even if a nested authority reader catches it.
      try{if(hash(inputs(campaignId,actorId))!==scope.entries.get(key).inputHash)throw Error('Native actor projection changed during inspection');}
      catch(error){scope.invalidated=true;throw error;}
    }
    return structuredClone(scope.entries.get(key).snapshot);
  }
  /** Purpose-specific owned data projection; never an actor-control or execution grant. */
  function readCharacterExport(campaignId,actorId){
    if(typeof actionStore.readHope!=='function'||typeof actionStore.readPcDefenses!=='function')throw new Error('Complete native resource readers required for export');
    const before=inputs(campaignId,actorId),c=before.character;
    if(!c||c.id!==actorId||c.guild_id!==campaignId)return null;
    if(!before.control&&!before.state&&!actionStore.readHope(campaignId,actorId)&&!actionStore.readPcDefenses(campaignId,actorId)){
      if(hash(inputs(campaignId,actorId))!==hash(before))throw new Error('Character export source changed');return structuredClone(c);
    }
    assertStorageImportReconciled(c.data,actionStore.readReviewedStorage?.(campaignId,actorId,c.owner_user_id));
    const {snapshot,character,durable,temporaryAttributes}=project(campaignId,actorId,true);
    // SRD pp. 52-53,72-74,80,83-84: a character export is not a rest or
    // mechanical settlement. Use the exact static sheet, preserving owned
    // equipment/relic adjustments but never promoting temporary stats.
    const data=durable;
    data.resources.armor=dynamicArmorSlotChange(snapshot.data,snapshot.data.resources.armor,data.inventory,temporaryAttributes.map(v=>({...v,amount:-v.amount})));
    // Enchanted thresholds derive from the durable Spellcast trait. Other
    // situational threshold changes are intentionally not baked into the sheet.
    if(data.inventory?.some(v=>v.equipped===true&&armorProfile(v)?.thresholdSpellcastBonus))data.thresholds=currentArmorThresholds(data);
    verifyDynamicArmorScore(data);
    for(const k of ['nativeEquipmentThresholdBonus','nativeEquipmentProficiencyBonus','nativeEquipmentEvasionBonus','nativeEquipmentFearProficiencyBonus','nativeEquipmentTraitBonuses','stored_inventory','stored_gold'])delete data[k];
    // SRD pp. 55, 76, 80, 84: off-character property belongs to the owner,
    // but never becomes carried inventory. Read and recheck exact receipt heads.
    if(typeof actionStore.projectStoredItems==='function'&&typeof actionStore.projectStoredGold==='function'){
      const readStorage=()=>({stored_inventory:actionStore.projectStoredItems(campaignId,actorId,character.owner_user_id),stored_gold:actionStore.projectStoredGold(campaignId,actorId,character.owner_user_id)});
      const storage=readStorage();
      if(hash(readStorage())!==hash(storage)||hash(inputs(campaignId,actorId))!==hash(before))throw Error('Stored character property changed during export');
      Object.assign(data,structuredClone(storage));
    }
    // SRD pp. 52-53,80-84: preserve active source evidence separately from
    // durable statistics; no source payload, secret declaration or grant.
    const readEffects=()=>{
      // SRD pp. 48,50,53,83: a next-successful-attack effect already held
      // by a damage attempt is not a free pending dose. Use its original
      // claim guard just as for coatings; full native snapshots preserve it.
      actionStore.readPendingSuccessfulAttackRider?.(campaignId,actorId,character.owner_user_id);
      const a=sceneStore.readers.readActor(campaignId,actorId),s=sceneStore.readers.readScene(campaignId,a.sceneId);
      const consumables=actionStore.readActiveConsumableEffectSources?.(campaignId,snapshot,data.inventory)??[];
      const permissions=(actionStore.readEquipmentUseHistory?.(campaignId,actorId,a.sceneId,character.owner_user_id,s?.status==='active'?s.authorityRevision??s.revision:null)??[]).filter(v=>v.status==='active_fictional_permission').map(v=>({kind:'equipment_permission',name:v.name,sourceRef:v.receipt_ref,sourceHash:v.receipt_hash,terms:{until:v.until,...(v.attribute_bonuses?{attributes:v.attribute_bonuses}:{})}}));
      return [...consumables,...permissions];
    };
    const activeEffects=readEffects();
    if(hash(readEffects())!==hash(activeEffects)||hash(inputs(campaignId,actorId))!==hash(before))throw Error('Active equipment evidence changed during export');
    delete data.equipment_effects;
    if(activeEffects.length)data.equipment_effects={version:1,originCampaignId:campaignId,originActorId:actorId,executionAuthority:false,effects:structuredClone(activeEffects)};
    return {...character,status:snapshot.status==='dead'?'dead':character.status,data};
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
  // The GM knows each present PC's player-safe sheet, as a table GM would.
  // Table fields are what other characters can see; the rest guides the GM's
  // choices and is never stated to other players (Audience-First section 1).
  const SHEET_NOTES=['background','home','person','obligation','opening_status','goals','unresolved_incident','entry_hooks','faction_connections'];
  function readTableCharacter(campaignId,actorId){
    const name=readActorName(campaignId,actorId),d=name&&characterRepository.getCharacter(actorId)?.data;
    if(!d)return null;
    const gm=Object.fromEntries(SHEET_NOTES.filter(k=>d[k]!=null&&d[k]!=='').map(k=>[k,d[k]]));
    return {ref:actorId,name,ancestry:d.ancestry??null,community:d.community??null,class:d.class??null,gm_knows:gm};
  }
  const readers=Object.freeze({...sceneStore.readers,readActor,readActorName,readTableCharacter,withActorReadScope});
  return Object.freeze({readers,readActor,readActorName,readActorSnapshot,readCharacterExport,readConversationActor,readPermanentCharacter});
}
