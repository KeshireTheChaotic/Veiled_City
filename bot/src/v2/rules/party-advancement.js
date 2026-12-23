// SRD 2.0 pp. 53-54: GM milestone, party advances together, owner choices,
// tier achievements, two advancements, thresholds, domain acquisition/exchange.
// SRD p. 8 and p. 74: loadout/vault capacity. Veiled City CARDS/DOMAIN_ACCESS.md.
// Reuses the retained advancement calculator and owned-card projection. No
// independent character storage, dice, arbitrary patches or automatic choice.
import {createHash} from 'node:crypto';
import {createAdvancementRules} from '../../frameworks/daggerheart/advancement.js';
import {CLASS_DOMAINS,TRAITS,normalizeClassName} from '../../character-system.js';
import {planDomainLoadout} from './domain-loadout.js';
import {armorProfile,armorStats,domainLoadoutCapacity,dynamicArmorProfile,dynamicArmorSlotChange} from './srd-armor-profiles.js';
import {weaponStaticAttributes} from './weapon-static-attributes.js';
import {ordinaryPcLifeReady} from './pc-resources.js';
import {passiveSpellcastTraitSource} from './feature-roll-source.js';
import {inventoryExchangeCatalog} from './inventory-catalog.js';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const id=x=>typeof x==='string'&&x.trim()===x&&x.length>0&&x.length<=256;
const norm=x=>typeof x==='string'?x.trim().toLowerCase():'';
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===k;
const baseFields=['level','proficiency','traits','experiences','evasion','thresholds','advancement_state','subclass_rank','multiclass','permanent_face'];
const permanent=d=>Object.fromEntries(baseFields.filter(k=>Object.hasOwn(d,k)).map(k=>[k,d[k]]));
const rules=createAdvancementRules({classDomains:CLASS_DOMAINS,traits:TRAITS,normalizeClassName});
const head=a=>'advancement-head:'+hash(a),event=r=>'party-advancement:'+hash(r);
const choiceKeys='advancementOne,advancementTwo,cardLevel,detailOne,detailTwo,domain,domainCard,exchange,loadout,tierExperience';
// SRD pp. 53-54,84: a level-up consumable is an independent optional
// choice, not one of the two advancements. Swap values only, preserving
// the trait marks and using a bijection of the selected traits.
const levelupEquipmentProfiles=new Map([['Mask of the Echoed Self',{page:84,traitPermutation:true,permanentFace:true}]]);
function permutationValid(value){
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const keys=Object.keys(value),values=Object.values(value);
 return keys.length>=2&&keys.length<=TRAITS.length&&keys.every(k=>TRAITS.includes(k))&&values.every(v=>keys.includes(v))&&new Set(values).size===keys.length&&keys.some(k=>value[k]!==k);
}
function levelupEquipmentValid(value){return exact(value,'itemId,traits')&&id(value.itemId)&&permutationValid(value.traits);}
export function levelupEquipmentOptions(inventory){
 return (inventory??[]).filter(item=>{
  const profile=levelupEquipmentProfiles.get(item?.name),source=profile&&inventoryExchangeCatalog(item.name);
  if(!profile||source?.page!==profile.page||source.category!=='consumable'||item.storage||item.disposition||item.active===false)return false;
  const stacks=inventory.filter(v=>(typeof v==='string'?v:v?.name)===item.name&&!v?.storage&&!v?.disposition);
  return stacks.every(v=>v?.category==='consumable'&&id(v.id)&&inventory.filter(other=>other?.id===v.id).length===1&&Number.isSafeInteger(v.quantity)&&v.quantity>=1)&&stacks.reduce((sum,v)=>sum+v.quantity,0)<=5;
 }).map(item=>({id:item.id,name:item.name,page:levelupEquipmentProfiles.get(item.name).page}));
}
function selectionValid(s){
 return (exact(s,choiceKeys)||exact(s,'advancementOne,advancementTwo,cardLevel,detailOne,detailTwo,domain,domainCard,exchange,levelupEquipment,loadout,tierExperience')&&levelupEquipmentValid(s.levelupEquipment))&&[s.advancementOne,s.advancementTwo,s.domain,s.domainCard].every(id)&&
  [s.detailOne,s.detailTwo,s.tierExperience].every(v=>typeof v==='string'&&v.length<=512)&&Number.isSafeInteger(s.cardLevel)&&
  Array.isArray(s.loadout)&&s.loadout.every(id)&&new Set(s.loadout).size===s.loadout.length&&
  (s.exchange===null||exact(s.exchange,'domain,name,outgoing')&&Object.values(s.exchange).every(id));
}
export function advancementChoiceText(terms,actorId,selection){
 if(!exact(terms,'campaignId,gmSourceRef,gmSourceRevision,milestoneRef,sceneId')||!Object.values(terms).every(id)||!id(actorId)||!selectionValid(selection))throw Error('Exact owner advancement selection required');
 return 'Native owner advancement decision: '+hash([terms,actorId,selection]);
}
// All newly acquired cards must resolve to printed metadata. Existing cards
// retain their acquired identities; this grants no card execution authority.
export function planNativeLevelup(data,selection,catalog,capacity,inventory=data.inventory){
 if(!selectionValid(selection)||!Number.isSafeInteger(data.level)||data.level<1||data.level>=10||
  !Array.isArray(data.domains)||!Array.isArray(data.domain_cards)||data.domain_cards.some(v=>!id(v.name)||typeof v.active!=='boolean')||new Set(data.domain_cards.map(v=>norm(v.name))).size!==data.domain_cards.length||!Array.isArray(data.experiences)||
  !Number.isSafeInteger(data.proficiency)||data.proficiency<1||!Number.isSafeInteger(data.evasion)||
  !Number.isSafeInteger(data.thresholds?.major)||!Number.isSafeInteger(data.thresholds?.severe)||
  !TRAITS.every(trait=>Object.keys(data.traits??{}).filter(k=>norm(k)===norm(trait)&&Number.isSafeInteger(data.traits[k])).length===1)||
  !['hp','stress'].every(k=>Number.isSafeInteger(data.resources?.[k]?.max)&&data.resources[k].max>=1&&data.resources[k].max<=12))
  throw Error('Verified advancement baseline and exact choices required');
 const selected=[selection.advancementOne,selection.advancementTwo];
 // SRD p. 54: do not grant a subclass or multiclass rank without its
 // complete foundation/specialization/mastery feature acquisition semantics.
 if(selected.some(v=>['subclass','multiclass'].includes(v)))throw Error('Subclass and multiclass feature grants require native source qualification');
 const target=data.level+1,domains=[...data.domains,...(data.multiclass?.domain?[data.multiclass.domain]:[])];
 const card=(domain,name,level,ceiling=target)=>{
  const baseDomain=data.domains.some(d=>norm(d)===norm(domain)),multiclassDomain=!baseDomain&&norm(data.multiclass?.domain)===norm(domain);
  // SRD p. 54: an already acquired additional class/domain must be
  // coherent before its half-level access applies. This is identity only,
  // not proof of a new class feature grant or authority to execute it.
  if(multiclassDomain){
   const base=normalizeClassName(data.class),role=data.multiclass,cls=normalizeClassName(role.class);
   if(data.level<5||typeof data.class!=='string'||typeof role.class!=='string'||!base||!cls||base===cls||!CLASS_DOMAINS[cls].some(d=>norm(d)===norm(domain)))throw Error('Exact acquired multiclass source required');
   // The existing complete foundation identity reader accepts the six
   // non-Spellcast foundations as null and rejects unknown class/subclass pairs.
   try{passiveSpellcastTraitSource({class:cls,subclass:role.subclass});}
   catch{throw Error('Exact acquired multiclass source required');}
  }
  const limit=baseDomain?ceiling:multiclassDomain?Math.min(ceiling,Math.ceil(target/2)):0;
  const source=catalog.findRecallCard(domain,name);
  if(!source||norm(source.name)!==norm(name)||norm(source.domain)!==norm(domain)||!Number.isSafeInteger(source.level)||source.level<1||source.level>limit||level!==undefined&&source.level!==level||!id(source.sourceRef)||!id(source.sourceHash))
   throw Error('Exact eligible printed domain card required');
  return source;
 };
 const sources=[card(selection.domain,selection.domainCard,selection.cardLevel)];
 for(const [i,kind] of selected.entries())if(kind==='domain'){
  const detail=i===0?selection.detailOne:selection.detailTwo,[name,domain,level,...rest]=detail.split('|').map(v=>v.trim());
  if(rest.length||!level)throw Error('Exact additional domain card required');
  sources.push(card(domain,name,Number(level)));
 }
 for(const k of ['hp','stress'])if(data.resources[k].max+selected.filter(x=>x===k).length>12)throw Error('SRD p. 50: no additional '+k+' slots above twelve');
 // Existing calculator owns slot/trait checks; widen only its catalog input for
 // already-qualified multiclass cards. Preserve original class domains.
 const plan=rules.prepareLevelup({data:{...data,domains}},selection),after=rules.applyLevelupToData(data,plan);
 // SRD p. 84: resolve the permutation during the selected level-up,
 // after normal advancements, against permanent rather than temporary values.
 let equipmentUse=null;
 if(selection.levelupEquipment){
  const e=selection.levelupEquipment,option=levelupEquipmentOptions(inventory).find(v=>v.id===e.itemId);
  if(!option)throw Error('Exact carried level-up consumable required');
  const before={...after.traits};
  for(const [destination,source] of Object.entries(e.traits)){
   const dest=Object.keys(before).find(k=>norm(k)===norm(destination)),src=Object.keys(before).find(k=>norm(k)===norm(source));
   after.traits[dest]=before[src];
  }
  equipmentUse={...option,traits:structuredClone(e.traits),before,after:{...after.traits},permanentFace:true};
  after.permanent_face={name:option.name,itemId:option.id,page:option.page};
  plan.levelup_equipment=equipmentUse;
 }
 const old=new Set(data.domain_cards.map(v=>norm(v.name)));
 const acquired=after.domain_cards.map(v=>{
  if(old.has(norm(v.name)))return v;
  const source=sources.find(s=>norm(s.name)===norm(v.name)&&norm(s.domain)===norm(v.domain));
  if(!source)throw Error('Acquired card source changed');
  return {name:source.name,domain:source.domain,level:source.level,active:false};
 });
 let exchange=null;
 if(selection.exchange){
  const existing=data.domain_cards.find(v=>v.name===selection.exchange.outgoing);
  if(!existing||!Number.isSafeInteger(existing.level)||existing.level<1)throw Error('Exact previously acquired exchange card required');
  // SRD p. 54: exchange ceiling is the outgoing card's printed level.
  const originalSource=card(existing.domain,existing.name,existing.level);
  const source=card(selection.exchange.domain,selection.exchange.name,undefined,originalSource.level);
  if(acquired.some(v=>norm(v.name)===norm(source.name)))throw Error('Exchange card already acquired');
  const index=acquired.findIndex(v=>v.name===existing.name);
  acquired[index]={name:source.name,domain:source.domain,level:source.level,active:false};
  exchange={outgoing:existing.name,source};sources.push(source);
 }
 // SRD p. 8: level-up permits adding newly acquired cards for free, not
 // recalling an unrelated previously vaulted card.
 if(data.domain_cards.some(v=>v.active===false&&selection.loadout.includes(v.name)))throw Error('Previously vaulted cards require their normal Recall Cost');
 after.domain_cards=planDomainLoadout(acquired,selection.loadout,capacity);
 // SRD p. 54 step three; p. 72 unarmored thresholds and p. 74 Attuned
 // are derived from the permanent level, never from a temporary defense.
 const original=(data.inventory??[]).filter(v=>v?.category==='armor'&&v.equipped===true);
 if(original.length>1)throw Error('Unique imported Armor baseline required');
 const profile=original.length?armorProfile(original[0]):null;
 if(original.length&&!profile)throw Error('Printed Armor baseline required for advancement');
 const beforeStats=armorStats(profile,data.level,data),nextStats=armorStats(profile,target,after);
 const weapon=weaponStaticAttributes(data.inventory,data.level),raw=profile?.thresholdSpellcastBonus&&{major:profile.major+data.level+weapon.major,severe:profile.severe+data.level+weapon.severe};
 if((data.thresholds?.major!==beforeStats.thresholds.major||data.thresholds?.severe!==beforeStats.thresholds.severe)&&(!raw||data.thresholds?.major!==raw.major||data.thresholds?.severe!==raw.severe))
  throw Error('Advancement Armor threshold baseline requires reconciliation');
 after.thresholds=nextStats.thresholds;
 // Keep source provenance with the acquired plan, not a player-supplied label.
 const cleanCard=v=>{const s=sources.find(s=>norm(s.name)===norm(v.name)&&norm(s.domain)===norm(v.domain));return {...v,source:s.sourceRef,sourceHash:s.sourceHash};};
 plan.automatic_domain_card=cleanCard(plan.automatic_domain_card);
 for(const ch of plan.advancement_changes)if(ch.type==='domain')ch.card=cleanCard(ch.card);
 after.advancement_state.history[after.advancement_state.history.length-1]=plan;
 return {plan,after,sources,exchange,...(equipmentUse?{equipmentUse}:{})};
}
export function createPartyAdvancement({db,tx,readPcLife,ownerBusy,readEncounter,domainLoadout,projectInventory,previewAdvancementInventory,settleAdvancementInventory}){
 const select=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?');
 const read=(c,k)=>{const row=select.get(c,k);return row?JSON.parse(row.data):null;};
 const insert=db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)'),set=db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)');
 function projectAdvancementBase(c,a,u,data){
  const h=read(c,head(a));if(!h)return data;
  const r=read(c,h.ref),row=r?.actors?.find(v=>v.actorId===a);
  if(r?.kind!=='native_party_advancement'||r.campaignId!==c||r.effectsCommitted!==true||hash(r)!==h.hash||!row||row.ownerUserId!==u||row.baseHash!==hash(permanent(data)))throw Error('Exact native advancement ancestry required');
  return {...data,...structuredClone(row.permanentAfter)};
 }
 function frame(terms,o){
  o.check();
  if(!exact(terms,'campaignId,gmSourceRef,gmSourceRevision,milestoneRef,sceneId')||!Object.values(terms).every(id))throw Error('Exact GM party milestone required');
  const c=terms.campaignId,s=terms.sceneId,gm=o.gmSourceAuthority.inspectReference(terms.gmSourceRef,terms.gmSourceRevision),control=o.gmSourceAuthority.inspectControl(gm),scene=o.readScene(c,s);
  if(gm.id!==terms.gmSourceRef||gm.revision!==terms.gmSourceRevision||gm.campaign!==c||gm.scene!==s||!o.gmSourceAuthority.revalidate(gm)||control.role!=='ai_gm'||control.kind!=='world'||scene?.status!=='active'||o.readSession(c,scene.sessionId)?.status!=='active'||readEncounter(c,s,o))throw Error('Quiet current independent GM milestone required');
  // SRD p. 53: complete campaign party, not just a convenient present subset.
  const rawParty=o.readCampaignParty(c);
  if(!Array.isArray(rawParty)||rawParty.some(v=>v.guild_id!==c||!['active','guest'].includes(v.status)))throw Error('Complete current campaign party required');
  const party=rawParty.filter(v=>readPcLife(c,v.id)?.life.status!=='dead');
  if(!Array.isArray(party)||!party.length||party.length>256||new Set(party.map(v=>v.id)).size!==party.length||party.some(v=>v.guild_id!==c||!['active','guest'].includes(v.status)))throw Error('Complete current campaign party required');
  const actors=[...party].sort((a,b)=>a.id.localeCompare(b.id)).map(raw=>{
   const a=raw.id,u=raw.owner_user_id,actor=o.readActor(c,a),state=readPcLife(c,a),memberScene=actor?.sceneId===s?scene:actor?.sceneId&&o.readScene(c,actor.sceneId);
   if(!id(a)||!id(u)||actor?.id!==a||actor.kind!=='pc'||actor.status!=='active'||!id(actor.sceneId)||memberScene?.id!==actor.sceneId||memberScene.campaignId!==c||memberScene.status!=='active'||memberScene.sessionId!==scene.sessionId||readEncounter(c,actor.sceneId,o)||actor.controlRole!=='owner'||actor.ownerUserId!==u||actor.controllerUserId!==u||
    !memberScene.participants.some(v=>v.actorId===a&&v.userId===u&&['present','late','guest'].includes(v.presence))||
    !ordinaryPcLifeReady(state?.life)||state.life.controlRevision!==actor.controlRevision||state.life.ownerUserId!==u||ownerBusy(c,a)||
    hash(o.readImportedCharacter(a))!==hash(raw))throw Error('Every party owner must be available for advancement');
   const data=projectAdvancementBase(c,a,u,raw.data);
   if(data.level!==state.life.level)throw Error('Exact native level baseline required');
   const cards=domainLoadout.project(c,a,u,raw.data.domain_cards),inventory=projectInventory(c,a,u,raw.data.inventory);
   return {actorId:a,ownerUserId:u,controlRevision:actor.controlRevision,sceneId:actor.sceneId,raw,base:data,state,cards,inventory};
  });
  if(new Set(actors.map(a=>a.state.life.level)).size!==1||actors[0].state.life.level>=10)throw Error('Party must share a current level below ten');
  return {gm,scene,actors};
 }
 function memberPlan(a,selection,o){
   const data={...a.base,domain_cards:a.cards,resources:{...a.base.resources,hp:a.state.defenses.hp,stress:a.state.life.stress}};
   const result=planNativeLevelup(data,selection,o.catalog,domainLoadoutCapacity(a.inventory,data.level+1),a.inventory);
   const inventory=result.equipmentUse?previewAdvancementInventory(a.raw.guild_id,a.actorId,a.ownerUserId,a.raw.data.inventory,result.equipmentUse):null;
   // SRD pp. 53-54,72-73: permanent trait changes affect the existing Armor pool.
   const dynamic=dynamicArmorProfile(a.inventory),deltas=dynamic?Object.keys(a.base.traits).map(key=>({attribute:key,amount:result.after.traits[key]-a.base.traits[key]})):[];
   const slots=dynamic?dynamicArmorSlotChange(o.readActorSnapshot(a.raw.guild_id,a.actorId).data,a.state.defenses.armorSlots,a.inventory,deltas,result.after.level):a.state.defenses.armorSlots;
   const after={life:{...a.state.life,level:result.after.level,stress:result.after.resources.stress,revision:a.state.life.revision+1},defenses:{...a.state.defenses,hp:result.after.resources.hp,armorSlots:slots,revision:a.state.defenses.revision+1},hope:a.state.hope};
   return {actorId:a.actorId,ownerUserId:a.ownerUserId,controlRevision:a.controlRevision,baseHash:hash(permanent(a.raw.data)),before:a.state,after,permanentAfter:permanent(result.after),plan:result.plan,sources:result.sources,exchange:result.exchange,...(inventory?{inventory}:{}),loadout:{actorId:a.actorId,ownerUserId:a.ownerUserId,baseHash:hash(a.raw.data.domain_cards),before:a.cards,after:result.after.domain_cards}};
 }
 function capture(input,o){
  if(!exact(input,'choices,terms')||!Array.isArray(input.choices))throw Error('Exact party advancement input required');
  const {terms,choices}=input,c=terms.campaignId,f=frame(terms,o);
  if(choices.length!==f.actors.length||new Set(choices.map(v=>v.actorId)).size!==choices.length)throw Error('Every party owner must confirm their advancement');
  return f.actors.map(a=>{
   const choice=choices.find(v=>v.actorId===a.actorId);
   if(!exact(choice,'actorId,selection,sourceRef,sourceRevision')||![choice.sourceRef,choice.sourceRevision].every(id))throw Error('Exact owner advancement confirmation required');
   const source=o.sourceAuthority.inspectReference(choice.sourceRef,choice.sourceRevision),control=o.sourceAuthority.inspectControl(source),origin=o.sourceAuthority.eventForReference(source.id);
   if(source.id!==choice.sourceRef||source.revision!==choice.sourceRevision||source.campaign!==c||source.scene!==a.sceneId||source.principal!==a.ownerUserId||source.recipients?.length!==1||source.recipients[0]!==a.ownerUserId||
    control.role!=='owner'||control.kind!=='pc'||control.actorId!==a.actorId||o.readMessage(c,origin.messageId)?.origin!=='discord_component'||!o.sourceAuthority.revalidate(source)||source.text!==advancementChoiceText(terms,a.actorId,choice.selection))throw Error('Exact private advancement confirmation required');
   return memberPlan(a,choice.selection,o);
  });
 }
 function execute(input,o,preview=false){
  input=structuredClone(input);o.check();const c=input?.terms?.campaignId,key=event(input?.terms?.milestoneRef);
  const prior=read(c,key);
  if(prior){if(prior.inputHash!==hash(input)||prior.kind!=='native_party_advancement')throw Error('Immutable party milestone conflict');return preview?{status:'already_committed',receiptRef:key,effectsCommitted:false}:prior;}
  const collect=()=>o.catalog.withDomainSnapshot(()=>capture(input,o)),before=collect(),fingerprint=hash(before);
  const current=()=>{o.check();if(hash(collect())!==fingerprint)throw Error('Party advancement evidence changed');};
  if(preview){current();return {status:'preview',actors:before,effectsCommitted:false};}
  let committed=false;
  return tx(()=>{o.check();if(!committed)current();},()=>{
   if(read(c,key))throw Error('Party milestone already committed');
   for(const {actorId,before:state,after} of before){
    if(hash(readPcLife(c,actorId))!==hash(state))throw Error('Current advancement resources changed');
    db.prepare('UPDATE vk3_pc_life SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after.life),c,actorId);
    db.prepare('UPDATE vk3_pc_defenses SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after.defenses),c,actorId);
   }
   const receipt={id:key,kind:'native_party_advancement',campaignId:c,input,inputHash:hash(input),actors:before.map(({loadout,...a})=>a),loadouts:before.map(v=>v.loadout),effectsCommitted:true,publicationAuthority:false};
   insert.run(c,key,JSON.stringify(receipt));domainLoadout.settle(receipt);
   settleAdvancementInventory?.(receipt,before.filter(v=>v.inventory).map(v=>v.inventory),o);
   for(const a of before)set.run(c,head(a.actorId),JSON.stringify({ref:key,hash:hash(receipt)}));
   committed=true;return receipt;
  });
 }
 // SRD pp. 53-54: one pending GM milestone per campaign, all owners
 // privately confirm their selections. Reuse the same plan and atomic settlement.
 const offerHead='party-advancement-offer-head',offerKey=r=>'party-advancement-offer:'+hash(r),choiceKey=(r,a)=>'party-advancement-choice:'+hash([r,a]);
 function roster(terms,o){
  return frame(terms,o).actors.map(a=>({actorId:a.actorId,ownerUserId:a.ownerUserId,controlRevision:a.controlRevision,level:a.state.life.level,...(a.sceneId!==terms.sceneId?{sceneId:a.sceneId}:{})}));
 }
 function readPartyAdvancementOffer(c){
  const h=read(c,offerHead);if(!h)return null;
  const row=read(c,h.ref);if(!row||row.kind!=='native_advancement_offer'||row.terms.campaignId!==c||hash(row)!==h.hash)throw Error('Exact saved advancement offer required');
  const result=read(c,event(row.terms.milestoneRef)),choices=row.actors.map(a=>read(c,choiceKey(row.terms.milestoneRef,a.actorId))).filter(Boolean);
  return {row,choices,result,status:result?'settled':'pending'};
 }
 function currentOffer(row,o){
  if(hash(roster(row.terms,o))!==hash(row.actors))throw Error('Party milestone roster or level changed');
  const active=readPartyAdvancementOffer(row.terms.campaignId);
  if(active?.status!=='pending'||hash(active.row)!==hash(row))throw Error('Current pending party milestone required');
 }
 function openPartyAdvancementOffer(terms,o){
  const c=terms.campaignId,row={id:offerKey(terms.milestoneRef),kind:'native_advancement_offer',terms:structuredClone(terms),actors:roster(terms,o)};
  return tx(()=>{o.check();if(hash(roster(terms,o))!==hash(row.actors))throw Error('Party milestone roster changed');},()=>{
   const old=read(c,row.id);if(old){if(hash(old)!==hash(row))throw Error('Immutable milestone offer conflict');return old;}
   const previous=readPartyAdvancementOffer(c);if(previous?.status==='pending'){
    let live=true;try{currentOffer(previous.row,o);}catch{live=false;}
    if(live)throw Error('Party advancement already pending');
   }
   insert.run(c,row.id,JSON.stringify(row));set.run(c,offerHead,JSON.stringify({ref:row.id,hash:hash(row)}));return row;
  });
 }
 function previewPartyAdvancementMember(terms,actorId,selection,o){
  return o.catalog.withDomainSnapshot(()=>{
   const actor=frame(terms,o).actors.find(v=>v.actorId===actorId);
   if(!actor)throw Error('Current party advancement member required');
   const p=memberPlan(actor,selection,o);return {plan:p.plan,loadout:p.loadout.after,exchange:p.exchange,planHash:hash(p)};
  });
 }
 function recordPartyAdvancementChoice(c,ref,choice,planHash,o,expectedChoiceHash=null){
  const active=readPartyAdvancementOffer(c),row=active?.row;
  if(row?.terms.milestoneRef!==ref||!row.actors.some(v=>v.actorId===choice.actorId))throw Error('Current party advancement participant required');
  const check=()=>{o.check();currentOffer(row,o);if(previewPartyAdvancementMember(row.terms,choice.actorId,choice.selection,o).planHash!==planHash)throw Error('Advancement selection changed');};
  return tx(check,()=>{
   const k=choiceKey(ref,choice.actorId),prior=read(c,k),saved={choice:structuredClone(choice),planHash};
   if(prior&&hash(prior)===hash(saved))return prior;
   if((prior?hash(prior):null)!==expectedChoiceHash)throw Error('Advancement selection already changed');
   // A saved choice is not a grant. Validate exact source now and again at settlement.
   const a=row.actors.find(v=>v.actorId===choice.actorId),src=o.sourceAuthority.inspectReference(choice.sourceRef,choice.sourceRevision),control=o.sourceAuthority.inspectControl(src),origin=o.sourceAuthority.eventForReference(src.id);
   if(src.id!==choice.sourceRef||src.revision!==choice.sourceRevision||src.campaign!==c||src.scene!==(a.sceneId??row.terms.sceneId)||src.principal!==a.ownerUserId||src.recipients?.length!==1||src.recipients[0]!==a.ownerUserId||control.role!=='owner'||control.kind!=='pc'||control.actorId!==a.actorId||o.readMessage(c,origin.messageId)?.origin!=='discord_component'||!o.sourceAuthority.revalidate(src)||src.text!==advancementChoiceText(row.terms,a.actorId,choice.selection))throw Error('Exact private advancement confirmation required');
   const revision=k+':'+hash(saved);if(read(c,revision))throw Error('Previously superseded advancement selection');
   insert.run(c,revision,JSON.stringify(saved));set.run(c,k,JSON.stringify(saved));return saved;
  });
 }
 function settlePartyAdvancementOffer(c,ref,o){
  const active=readPartyAdvancementOffer(c),row=active?.row;
  if(row?.terms.milestoneRef!==ref)throw Error('Current party milestone required');
  if(active.result)return active.result;
  currentOffer(row,o);
  if(active.choices.length!==row.actors.length)throw Error('Every party owner must confirm their advancement');
  const input={terms:row.terms,choices:active.choices.map(v=>v.choice)};
  const check=()=>{o.check();const latest=readPartyAdvancementOffer(c);if(latest?.row.terms.milestoneRef!==ref||hash(latest.choices)!==hash(active.choices))throw Error('Party advancement selections changed');
   if(!latest.result){currentOffer(row,o);for(const saved of active.choices)if(previewPartyAdvancementMember(row.terms,saved.choice.actorId,saved.choice.selection,o).planHash!==saved.planHash)throw Error('Confirmed advancement plan changed');}};
  return execute(input,{...o,check});
 }
 return Object.freeze({projectAdvancementBase,previewPartyAdvancement:(i,o)=>execute(i,o,true),settlePartyAdvancement:(i,o)=>execute(i,o),
  previewPartyAdvancementRoster:roster,previewPartyAdvancementMember,readPartyAdvancementOffer,openPartyAdvancementOffer,recordPartyAdvancementChoice,settlePartyAdvancementOffer});
}
