import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {createAdversaryCatalog} from '../../src/v2/rules/adversary-catalog.js';
import {readIntrinsicDefenseDifficulty} from '../../src/v2/rules/intrinsic-defense-difficulty.js';
const catalog=createAdversaryCatalog(fileURLToPath(new URL('../../../content/GM_PRIVATE/ADVERSARIES/adversaries.json',import.meta.url)));
function npc(ref){const p=catalog.findAdversary('adversary:'+ref);return {actorId:'npc',campaignId:'c',profileRef:p.profileRef,profileHash:p.sourceHash,profileSourceRef:p.sourceRef,difficulty:p.template.difficulty,hp:{current:p.template.hp,max:p.template.hp},resourceRevision:1};}
test('Stack Formation uses remaining NPC HP at every threshold, never PC marked slots',()=>{
 const n=npc('ritual-enforcement-team');
 for(let hp=0;hp<=6;hp++){
  const r=readIntrinsicDefenseDifficulty({...n,hp:{current:hp,max:6}},{catalog});
  assert.equal(r.difficulty,hp>=4?15:14);assert.equal(r.evidence.dependency.remainingHp,hp);
 }
 for(const current of [-1,7,1.5,NaN])assert.throws(()=>readIntrinsicDefenseDifficulty({...n,hp:{current,max:6}},{catalog}));
});
test('campaign Veil Exposure thresholds match both pinned passive rules including zero/negative bonuses',()=>{
 const expected={'veil-anchor-sentinel':[19,19,19,18,18,18,18],'veil-engine-custodian':[23,23,23,21,21,20,20]};
 for(const [ref,values] of Object.entries(expected))for(let exposure=0;exposure<=6;exposure++){
  const r=readIntrinsicDefenseDifficulty(npc(ref),{catalog,readCampaignSnapshot:()=>({campaignId:'c',revision:'v1',veilExposure:exposure,privateSecret:'not-in-evidence'})});
  assert.equal(r.difficulty,values[exposure]);assert.equal(r.evidence.dependency.veilExposure,exposure);assert.equal(JSON.stringify(r).includes('privateSecret'),false);
 }
});
test('missing, foreign, malformed and changing campaign sources cannot become default Exposure zero',()=>{
 const n=npc('veil-anchor-sentinel');assert.throws(()=>readIntrinsicDefenseDifficulty(n,{catalog}));
 for(const row of [null,{campaignId:'other',revision:'v1',veilExposure:0},{campaignId:'c',revision:'',veilExposure:0},...[-1,7,0.5,'0',null].map(veilExposure=>({campaignId:'c',revision:'v1',veilExposure}))])assert.throws(()=>readIntrinsicDefenseDifficulty(n,{catalog,readCampaignSnapshot:()=>row}));
 let revision=0;assert.throws(()=>readIntrinsicDefenseDifficulty(n,{catalog,readCampaignSnapshot:()=>({campaignId:'c',revision:String(++revision),veilExposure:0})}));
});
test('unchanged source is required; changed rule text cannot inherit pinned interpretation',()=>{
 const n=npc('ritual-enforcement-team'),p=catalog.findAdversary(n.profileRef),changed=structuredClone(p);changed.template.features[0]='Different threshold';
 assert.throws(()=>readIntrinsicDefenseDifficulty(n,{catalog:{findAdversary:()=>changed}}));
 changed.sourceHash=createHash('sha256').update(JSON.stringify(changed.template)).digest('hex');
 assert.throws(()=>readIntrinsicDefenseDifficulty({...n,profileHash:changed.sourceHash},{catalog:{findAdversary:()=>changed}}),/source changed/);
});
test('unrelated profiles preserve base Difficulty and never request private campaign context',()=>{
 const r=readIntrinsicDefenseDifficulty(npc('pale-court-thrall'),{catalog,readCampaignSnapshot(){throw new Error('Unexpected campaign read');}});
 assert.deepEqual(r,{difficulty:10,evidence:null});
});
