import {createHash} from 'node:crypto';
import {nativeFeatureModifierPlan} from './native-modifier-plan.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
// Immutable audit sources. This family covers only target-intrinsic passives;
// auras, paid/contextual modifiers and full action readiness remain separate.
const rules=new Map([
 ['adversary:ritual-enforcement-team',{hash:'4ff707aa710c7a898736ed4a302cd5113d8f48a9f248480e47c6cd3733f68157',feature:'stack-formation',input:'remaining_hp'}],
 ['adversary:veil-anchor-sentinel',{hash:'8a9352c6cabf6c9cdf2dbdb5e3c2c84f66a66cf22c8ce95a8bde600f806a729a',feature:'plausible-denial',input:'veil_exposure'}],
 ['adversary:veil-engine-custodian',{hash:'d1b823311b7081bbfbeab45ec3fa87ac1809f61f0b7351a3e1a4e745a85874e1',feature:'consensus-pressure',input:'veil_exposure'}]
]);
/** Native-private read only. Never accepts model difficulty, HP or campaign
 * fields. Evidence binds zero bonuses too, so delivered terms cannot silently
 * acquire a different passive after HP/Exposure changes. No publication grant. */
export function readIntrinsicDefenseDifficulty(npc,{catalog,readCampaignSnapshot}={}){
 const profile=catalog?.findAdversary(npc?.profileRef);
 if(!profile||profile.profileRef!==npc.profileRef||profile.sourceHash!==npc.profileHash||hash(profile.template)!==npc.profileHash||profile.sourceRef!==npc.profileSourceRef||!Number.isSafeInteger(npc.difficulty)||npc.difficulty<0||npc.difficulty!==profile.template.difficulty)throw new Error('Current native target profile required');
 const rule=rules.get(npc.profileRef);
 if(!rule)return Object.freeze({difficulty:npc.difficulty,evidence:null});
 if(npc.profileHash!==rule.hash)throw new Error('Intrinsic defensive rule source changed; reconciliation required');
 let value,dependency;
 if(rule.input==='remaining_hp'){
  if(!Number.isSafeInteger(npc.hp?.current)||!Number.isSafeInteger(npc.hp?.max)||npc.hp.max!==profile.template.hp||npc.hp.current<0||npc.hp.current>npc.hp.max||!Number.isSafeInteger(npc.resourceRevision)||npc.resourceRevision<1)throw new Error('Current native remaining NPC HP required');
  value=npc.hp.current;dependency={remainingHp:npc.hp.current,maxHp:npc.hp.max,resourceRevision:npc.resourceRevision};
 }else if(rule.input==='veil_exposure'){
  if(typeof readCampaignSnapshot!=='function')throw new Error('Current native campaign Veil Exposure reader required');
  const c=readCampaignSnapshot(npc.campaignId);
  if(!c||c.campaignId!==npc.campaignId||typeof c.revision!=='string'||!c.revision||c.revision.length>256||!Number.isSafeInteger(c.veilExposure)||c.veilExposure<0||c.veilExposure>6)throw new Error('Current native campaign Veil Exposure 0–6 required');
  dependency={campaignId:c.campaignId,revision:c.revision,veilExposure:c.veilExposure};
  const again=readCampaignSnapshot(npc.campaignId);
  if(!again||hash({campaignId:again.campaignId,revision:again.revision,veilExposure:again.veilExposure})!==hash(dependency))throw new Error('Campaign passive source changed');
  value=c.veilExposure;
 }
 const modifier=nativeFeatureModifierPlan(profile,npc.profileRef+':'+rule.feature,{value}),bonus=modifier.value;
 return Object.freeze({difficulty:npc.difficulty+bonus,evidence:{feature:npc.profileRef+':'+rule.feature,profileHash:npc.profileHash,baseDifficulty:npc.difficulty,bonus,dependency,operation:modifier.evidence}});
}

// Owner Signal taxonomy v1 at the immutable audit commit. Names/prose/classifier
// output never establish eligibility. Local Mesh is a shared defensive modifier,
// not an alliance operation or permission for NPC actions.
const signalProfiles=new Map([
 ['adversary:static-wraith','df4233402bab5e0b353a19ad0fa0b9617e4c9b88c943cd5dc0d4ee9f116f3fc1'],
 ['adversary:choir-relay','8d96b1f9606e8910602b63021d03b23d7e564daf015b062db86ffa66d4e7e364'],
 ['adversary:morrowline-echo','0488f9de16410d11fb9a095e4951045a323d3eea51ad8a8e425ae4e96d47e8fa'],
 ['adversary:traffic-saint','7e899508db8331d30664201d226ce4f2ff2c19b7837bab3255a4ce820a358140'],
 ['adversary:choir-junction-intelligence','5c43d1e56113bec4f5aa07f311d79497fe6b5e7e5f8289aabef031ec6c28b85b'],
 ['adversary:morrowline-matured','ac82c9eb16bc13d7294fccf9c8cb6f71796cce992c030a7f77c81c16263bccad'],
 ['adversary:citywide-choir','54e14f252028372412bb36247086bd664f38867b07c3b571cd6d330cec19a4d1'],
 ['adversary:choir-storm-node','633f044799981991e3a3f94078a9484a46a8566a25cc201df7698c1ac4e341af']
]);
const sharedDefenseRule=Object.freeze({sourceProfileRef:'adversary:choir-relay',sourceHash:signalProfiles.get('adversary:choir-relay'),eligibleProfiles:signalProfiles,relationship:'ally',ranges:['Melee','Very Close','Close'],feature:'adversary:choir-relay:local-mesh',rule:'HR03v2',taxonomy:'owner:signal-taxonomy:v1'});
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
/** Read-only world facts plus current native control/profile/range. Both NPCs'
 * directional ally facts are necessary; one attitude, a score or membership
 * cannot grant a mutual alliance. No new narrative or consent workflow. */
export function readTargetDefenseDifficulty(npc,options){
 const intrinsic=readIntrinsicDefenseDifficulty(npc,options);
 const auraEvidence=readSharedDefenseAura(npc,options,sharedDefenseRule);
 return auraEvidence?Object.freeze({...intrinsic,difficulty:intrinsic.difficulty+auraEvidence.bonus,auraEvidence}):intrinsic;
}
// Reusable nonstacking allied-aura calculation. Only native source definitions
// supply its criteria; world relationships remain ordinary narrative facts.
function readSharedDefenseAura(npc,options,rule){
 if(!rule.eligibleProfiles.has(npc.profileRef))return null;
 if(rule.eligibleProfiles.get(npc.profileRef)!==npc.profileHash)throw new Error('Current source-qualified Signal taxonomy required');
 const {encounter,readWorldSnapshot,readActor}=options;
 if(typeof readWorldSnapshot!=='function'||typeof readActor!=='function'||['readEncounter','inspectEncounterNpc','inspectEncounterRange'].some(k=>typeof encounter?.[k]!=='function'))throw new Error('Complete native world and encounter inputs required for Local Mesh');
 const world=readWorldSnapshot(npc.campaignId,npc.sceneId),active=encounter.readEncounter(npc.campaignId,npc.sceneId,options);
 if(!world||world.complete!==true||world.campaignId!==npc.campaignId||world.sceneId!==npc.sceneId||![world.sourceRef,world.sourceRevision,world.scopeRevision].every(id)||!Array.isArray(world.entities)||world.entities.length>16384||!Array.isArray(world.records)||!active?.actorIds?.includes(npc.actorId))throw new Error('Complete current world/encounter scope required');
 if(new Set(world.entities.map(e=>e.id)).size!==world.entities.length)throw new Error('Unique native world identities required');
 for(const actorId of active.actorIds){
  const actor=readActor(npc.campaignId,actorId);
  if(actor?.kind==='npc'&&world.entities.filter(e=>e.id===actorId&&e.type==='npc'&&e.status==='active'&&e.humanControlled===false).length!==1)throw new Error('World scope omitted or misclassified a current independent encounter NPC');
 }
 const npcs=[];
 for(const entity of world.entities){
  if(entity.type!=='npc'||entity.status!=='active'||entity.humanControlled!==false)continue;
  const actor=readActor(npc.campaignId,entity.id);
  if(!actor||actor.sceneId!==npc.sceneId||actor.status!=='active')continue; // A provisional identity is not a materialized actor.
  if(actor.id!==entity.id||actor.campaignId!==npc.campaignId||actor.kind!=='npc'||actor.controllerUserId!==null||actor.ownerUserId!=null||actor.controlRole!=null||actor.delegationRef!=null||actor.proxyAuthorized===true)throw new Error('World identity and native NPC control disagree');
  if(!active.actorIds.includes(actor.id))throw new Error('Present independent NPC needs native encounter binding; no omitted aura');
  npcs.push(encounter.inspectEncounterNpc(npc.campaignId,npc.sceneId,actor.id,options));
 }
 if(npcs.filter(n=>n.actorId===npc.actorId).length!==1||new Set(npcs.map(n=>n.actorId)).size!==npcs.length)throw new Error('Unambiguous materialized target in complete world scope required');
 const relays=npcs.filter(n=>n.actorId!==npc.actorId&&n.profileRef===rule.sourceProfileRef).sort((a,b)=>a.actorId.localeCompare(b.actorId)),dependencies=[],contributors=[];
 for(const relay of relays){
  if(relay.profileHash!==rule.sourceHash)throw new Error('Local Mesh source profile changed');
  const relations=world.records.filter(r=>r.kind==='relationship'&&(r.subjectRef===npc.actorId&&r.attributes?.target_ref===relay.actorId||r.subjectRef===relay.actorId&&r.attributes?.target_ref===npc.actorId)).sort((a,b)=>a.id.localeCompare(b.id));
  const allied=relations.some(r=>r.status==='active'&&r.subjectRef===npc.actorId&&r.attributes.type===rule.relationship)&&relations.some(r=>r.status==='active'&&r.subjectRef===relay.actorId&&r.attributes.type===rule.relationship);
  const range=allied&&relay.hp.current>0?encounter.inspectEncounterRange(npc.campaignId,npc.sceneId,npc.actorId,relay.actorId,options):null;
  if(range&&rule.ranges.includes(range.band))contributors.push(relay.actorId);
  dependencies.push({actorId:relay.actorId,controlRevision:relay.controlRevision,profileHash:relay.profileHash,alive:relay.hp.current>0,relations,range});
 }
 const sourceProfile=options.catalog.findAdversary(rule.sourceProfileRef);
 if(sourceProfile?.sourceHash!==rule.sourceHash)throw new Error('Current shared defensive source profile required');
 const modifier=nativeFeatureModifierPlan(sourceProfile,rule.feature,{count:contributors.length});
 const auraEvidence={feature:rule.feature,rule:rule.rule,taxonomy:rule.taxonomy,targetProfileHash:npc.profileHash,targetControlRevision:npc.controlRevision,worldSourceRef:world.sourceRef,worldSourceRevision:world.sourceRevision,contributors,dependencies,bonus:modifier.value,operation:modifier.evidence};
 return Object.freeze(auraEvidence);
}
