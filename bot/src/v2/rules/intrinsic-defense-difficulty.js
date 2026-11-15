import {createHash} from 'node:crypto';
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
 let bonus,dependency;
 if(rule.input==='remaining_hp'){
  if(!Number.isSafeInteger(npc.hp?.current)||!Number.isSafeInteger(npc.hp?.max)||npc.hp.max!==profile.template.hp||npc.hp.current<0||npc.hp.current>npc.hp.max||!Number.isSafeInteger(npc.resourceRevision)||npc.resourceRevision<1)throw new Error('Current native remaining NPC HP required');
  bonus=npc.hp.current>=4?1:0;dependency={remainingHp:npc.hp.current,maxHp:npc.hp.max,resourceRevision:npc.resourceRevision};
 }else{
  if(typeof readCampaignSnapshot!=='function')throw new Error('Current native campaign Veil Exposure reader required');
  const c=readCampaignSnapshot(npc.campaignId);
  if(!c||c.campaignId!==npc.campaignId||typeof c.revision!=='string'||!c.revision||c.revision.length>256||!Number.isSafeInteger(c.veilExposure)||c.veilExposure<0||c.veilExposure>6)throw new Error('Current native campaign Veil Exposure 0–6 required');
  dependency={campaignId:c.campaignId,revision:c.revision,veilExposure:c.veilExposure};
  const again=readCampaignSnapshot(npc.campaignId);
  if(!again||hash({campaignId:again.campaignId,revision:again.revision,veilExposure:again.veilExposure})!==hash(dependency))throw new Error('Campaign passive source changed');
  bonus=rule.feature==='plausible-denial'?(c.veilExposure<=2?1:0):(c.veilExposure<=2?2:c.veilExposure>=5?-1:0);
 }
 return Object.freeze({difficulty:npc.difficulty+bonus,evidence:{feature:npc.profileRef+':'+rule.feature,profileHash:npc.profileHash,baseDifficulty:npc.difficulty,bonus,dependency}});
}
