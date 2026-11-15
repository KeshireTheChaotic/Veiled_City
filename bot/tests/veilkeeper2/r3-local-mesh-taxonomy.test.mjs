import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createAdversaryCatalog} from '../../src/v2/rules/adversary-catalog.js';
import {readTargetDefenseDifficulty} from '../../src/v2/rules/intrinsic-defense-difficulty.js';
const catalog=createAdversaryCatalog(fileURLToPath(new URL('../../../content/GM_PRIVATE/ADVERSARIES/adversaries.json',import.meta.url)));
test('all eight owner-taxonomy profiles require complete Local Mesh context; matching names alone confer no Signal eligibility',()=>{
 const taxonomy=JSON.parse(readFileSync(new URL('../../src/frameworks/daggerheart/native-feature-definitions.json',import.meta.url),'utf8')).actor_taxonomy;
 assert.equal(taxonomy.ruling_ref,'owner:signal-taxonomy:v1');assert.equal(taxonomy.signal_based.length,8);
 for(const row of taxonomy.signal_based){
  const p=catalog.findAdversary('adversary:'+row.actor_name.toLowerCase().replaceAll(' ','-'));
  assert.equal(p.sourceHash,row.template_hash);
  const npc={profileRef:p.profileRef,profileHash:p.sourceHash,profileSourceRef:p.sourceRef,difficulty:p.template.difficulty};
  assert.throws(()=>readTargetDefenseDifficulty(npc,{catalog}),/world and encounter inputs/);
 }
 const p=catalog.findAdversary('adversary:pale-court-thrall');
 assert.equal(readTargetDefenseDifficulty({profileRef:p.profileRef,profileHash:p.sourceHash,profileSourceRef:p.sourceRef,difficulty:p.template.difficulty,name:'Choir Relay',group:'Signal'}, {catalog,readWorldSnapshot(){throw new Error('No taxonomy entitlement');}}).difficulty,10);
});
