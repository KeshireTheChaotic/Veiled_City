import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/nc02-typed-defense-fixture.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {sheetWeapons} from '../../src/v2/rules/pc-attack.js';
import {peerArmorAttackCost} from '../../src/v2/rules/armor-attack-defense.js';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
test('NC2 singular peer private pre-roll capture binds current source and resources but grants no execution',async t=>{
 const pc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Defender',data:{level:2,proficiency:1,resources:{hp:{current:0,max:6},armor:{current:0,max:4},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:11,severe:22},inventory:[{...inventoryExchangeCatalog('Runetan Floating Armor'),id:'canonical-shifting',equipped:true}]}};
 const f=await nativeFeatureUseFixture(t,{extraPc:pc,pcOnly:true,level:8,initialRange:'Melee'}),root=f.f;
 const old=root.repository.getCharacter,item={...inventoryExchangeCatalog('Arc Wand'),id:'canonical-wand',equipped:true};
 root.repository.getCharacter=id=>{const c=old(id);if(id==='pc')c.data={...c.data,inventory:[item],traits:{Presence:2},proficiency:1};return c;};
 const source=await f.authoredSource('pc','I strike the figure with my Arc Wand.');
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
 const weapon=sheetWeapons(f.options.readActorSnapshot('c','pc').data).find(w=>w.name==='Arc Wand');
 assert.ok(weapon);
 const request={campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:source.id,sourceRevision:source.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,resolution:'requires_roll',npcId:'pc2',peerTargetRef:f.contact.targetRef,expectedRangeHash:hash(f.rules.inspectEncounterRange('c','s','pc','pc2',f.options)),weapon};
 const before=()=>({attacker:f.rules.readPcLife('c','pc'),defender:f.rules.readPcLife('c','pc2'),fear:f.rules.fear.readPool('c'),plan:f.rules.readNativeOwnerActionRollPlan('c',source.id)});
 const initial=before(),sent=root.sent.length,db=join(root.directory,'actions.sqlite'),bytes=readFileSync(db);
 const review=f.rules.inspectPeerPreAttackDefense(request,f.options);
 assert.equal(review.kind,'native_peer_preattack_review');
 assert.equal(review.requestHash,hash(request));assert.equal(review.attackerId,'pc');
 assert.equal(review.peerTarget.actorId,'pc2');assert.equal(review.terms.ownerUserId,'u2');
 assert.equal(review.terms.preAttackDefense.kind,'attack_disadvantage');assert.equal(review.terms.preAttackDefense.cost,1);
 assert.equal(review.frameHash,hash(initial.defender));assert.equal(review.termsHash,hash(review.terms));assert.equal(review.paymentHash,hash(peerArmorAttackCost(review.terms,initial.defender)));
 assert.equal(review.paymentHold,null);assert.equal(review.executionAuthority,false);assert.equal(review.effectsCommitted,false);assert.equal(review.publicationAuthority,false);
 assert.deepEqual(f.rules.inspectPeerPreAttackDefense(request,f.options),review);
 assert.throws(()=>f.rules.previewPcAttack(request,{...f.options,preAttackReview:review,allowPeerPreAttack:true}),/Peer pre-attack Armor defense review requires native qualification/);
 const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 assert.throws(()=>authority.prepareRolled(source,{source_ref:source.id,actor_ref:'pc',expected_revision:source.revision,action:{kind:'attack.npc',parameters:{target_ref:f.contact.targetRef,weapon:'Arc Wand'}}},{decision:'roll',trait:'Presence',difficulty:12,stakes:'Strike the figure.',declaration:source.text}),/Peer pre-attack Armor defense review requires native qualification/);
 for(const bad of [{...request,npcId:'pc'},{...request,expectedRangeHash:'f'.repeat(64)},{...request,additionalTargets:[]},{...request,weapon:{...weapon,itemHash:'f'.repeat(64)}},{...request,sourceRevision:'forged'}])assert.throws(()=>f.rules.inspectPeerPreAttackDefense(bad,f.options));
 assert.deepEqual(before(),initial);assert.equal(root.sent.length,sent);assert.deepEqual(readFileSync(db),bytes);
 f.restart();
 assert.deepEqual(f.rules.inspectPeerPreAttackDefense(request,f.options),review);
 const scene=root.root.sceneStore.readers.readScene('c','s'),{revision,authorityRevision,participantRevisions,...data}=scene;
 root.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native-setup',sourceRef:'fixture-preattack-absence',records:[{kind:'scene',expectedRevision:Number(revision),data:{...data,participants:data.participants.map(v=>v.actorId==='pc2'?{...v,presence:'absent'}:v)}}]},{check(){}});
 assert.throws(()=>f.rules.inspectPeerPreAttackDefense(request,f.options));
 assert.deepEqual(before(),initial);assert.equal(root.sent.length,sent);
});

for(const mode of ['lethal','exhausted'])test('NC2 singular peer pre-roll capture '+mode+' boundary',async t=>{
 const lethal=mode==='lethal';
 const pc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Defender',data:{level:5,proficiency:1,resources:{hp:{current:lethal?5:0,max:6},armor:{current:lethal?5:6,max:6},stress:{current:lethal?6:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:{major:22,severe:48},inventory:[{...inventoryExchangeCatalog('Runes of Fortification'),id:'canonical-painful',equipped:true},{...inventoryExchangeCatalog('Buckler'),id:'canonical-buckler',equipped:true}]}};
 const f=await nativeFeatureUseFixture(t,{extraPc:pc,pcOnly:true,level:8,initialRange:'Melee'}),root=f.f;
 const old=root.repository.getCharacter,item={...inventoryExchangeCatalog('Arc Wand'),id:'canonical-wand',equipped:true};
 root.repository.getCharacter=id=>{const c=old(id);if(id==='pc')c.data={...c.data,inventory:[item],traits:{Presence:2},proficiency:1};return c;};
 const source=await f.authoredSource('pc','I strike the figure with my Arc Wand.'),gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
 const weapon=sheetWeapons(f.options.readActorSnapshot('c','pc').data).find(w=>w.name==='Arc Wand');
 const request={campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:source.id,sourceRevision:source.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,resolution:'requires_roll',npcId:'pc2',peerTargetRef:f.contact.targetRef,expectedRangeHash:hash(f.rules.inspectEncounterRange('c','s','pc','pc2',f.options)),weapon};
 const before=f.rules.readPcLife('c','pc2'),sent=root.sent.length,db=join(root.directory,'actions.sqlite'),bytes=readFileSync(db);
 const review=f.rules.inspectPeerPreAttackDefense(request,f.options);
 if(lethal){
  assert.equal(review.terms.preAttackDefense.kind,'evasion_armor_score');
  assert.match(review.terms.defenses.sourceRef,/^armor:armor-mark-stress:/);
  assert.equal(review.paymentHold,'final_hp_requires_death_interruption');assert.equal(review.paymentHash,null);
  assert.equal(review.executionAuthority,false);assert.equal(review.publicationAuthority,false);assert.equal(review.effectsCommitted,false);
  assert.throws(()=>f.rules.previewPcAttack(request,f.options),/Peer pre-attack Armor defense review requires native qualification/);
 }else{
  assert.equal(review,null);assert.equal(f.rules.previewPcAttack(request,f.options).difficulty,12);
 }
 assert.deepEqual(f.rules.readPcLife('c','pc2'),before);assert.equal(root.sent.length,sent);assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);assert.deepEqual(readFileSync(db),bytes);
});
