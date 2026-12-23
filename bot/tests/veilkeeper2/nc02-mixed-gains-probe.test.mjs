import {openInteractionReceipts} from '../../src/v2/interaction-receipts.js';
import {createDeathDecisionIngress} from '../../src/v2/rules/death-decision-ingress.js';
import {createBlazeFinalAction} from '../../src/v2/native-blaze-final-action.js';
import {createOwnerRollController} from '../../src/v2/rules/owner-roll-controller.js';
import {createRollActionLifecycle} from '../../src/v2/rules/roll-action-lifecycle.js';
import {openComponentDecisionStore} from '../../src/v2/component-decision-store.js';
import {createDiscordRollNotices} from '../../src/v2/discord-roll-notices.js';
import {createDiscordOwnerRollChoices} from '../../src/v2/discord-owner-roll-choices.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/nc02-mixed-terminal-fixture.mjs';
import {deliveredReactionConditionFixture} from './helpers/delivered-reaction-condition-fixture.mjs';
import {sheetWeapons,equippedFearHope,peerHitDefenses,weaponAttackActivationOptions,paidWeaponProficiency,paidWeaponTraitOptions,paidWeaponCondition} from '../../src/v2/rules/pc-attack.js';
import {armorCriticalMeleeRecovery} from '../../src/v2/rules/srd-armor-profiles.js';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {planEquipmentAttachment} from '../../src/v2/rules/equipment-attachment.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
function terms(f,s,actorId='pc'){
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
 return {campaignId:'c',sceneId:'s',actorId,sourceRef:s.id,sourceRevision:s.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,resolution:'requires_roll'};
}
const plan=(s,kind,request)=>({declaration:s.text,difficulty:14,trait:'Instinct',stakes:'On success, complete the declared attempt. Otherwise, it remains unresolved and the GM determines the consequence.',effect:{kind,request}});
async function exercise(t,kind,faces,attack=null,movementTiming=null,incidental=false,movementSetup=null){
 const setup=attack??movementSetup??(kind==='condition_recovery'?await deliveredReactionConditionFixture(t):{f:await nativeFeatureUseFixture(t)}),f=setup.f,s=await f.authoredSource('pc',attack?'I mark one Stress to strike both foes with my weapon.':'I attempt the difficult recovery or movement.');
 const rulesOptions=()=>attack?.successProficiency?.resource==='gold'?{...f.options,readCharacter:f.f.repository.getCharacter}:f.options;
 const targetId=attack?.targetId??'npc',range=f.rules.inspectEncounterRange('c','s','pc',targetId,rulesOptions()),request=attack?{...terms(f,s),npcId:targetId,expectedRangeHash:hash(range),weapon:attack.weapon,...(attack.attackTrait?{attackTrait:attack.attackTrait}:{}),...(attack.paidTraitBonus?{paidTraitBonus:attack.paidTraitBonus}:{}),...(attack.attackActivation?{attackActivation:attack.attackActivation}:{}),...(attack.attackActivations?{attackActivations:attack.attackActivations}:{}),...(attack.successProficiency?{successProficiency:attack.successProficiency}:{}),...(attack.peerTargetRef?{peerTargetRef:attack.peerTargetRef}:{}),...(attack.forced?{forcedMovement:{...(attack.forcedContext?{context:attack.forcedContext}:{}),updates:[{actorId:'pc',band:'Melee',expectedRangeHash:hash(range)},...(attack.forcedOther??[])]}}:{})}:kind==='movement'?{...terms(f,s),distance:movementSetup?.distance??'Very Close',updates:[{npcId:'npc',band:'Far',expectedRangeHash:hash(range)}]}:{...terms(f,s),conditionRef:setup.conditionRef};
 Object.assign(request,{additionalTarget:attack.additionalTarget});
 const input=plan(s,kind,request);
 if(incidental)input.effect.incidental=true;
 if(attack?.moveAfter||attack?.moveBefore){
  input.effect.movement={...terms(f,s),distance:'Very Close',updates:[{npcId:targetId,band:typeof attack.moveBefore==='string'?attack.moveBefore:attack.moveBefore?'Melee':'Far',expectedRangeHash:hash(range)}]};
  // A single action shares the exact immutable source and GM adjudication.
  Object.assign(input.effect.movement,{gmSourceRef:request.gmSourceRef,gmSourceRevision:request.gmSourceRevision});
  if(attack.moveAfter){input.effect.movementAfter=true;if(attack.moveHitBand)input.effect.movementHitBands=[attack.moveHitBand];}
  else {
   const projected=f.rules.previewNativePcMovement(input.effect.movement,rulesOptions()).after;
   request.expectedRangeHash=hash(projected[0]);
   if(attack.forced)request.forcedMovement.updates[0].expectedRangeHash=hash(projected[0]);
  }
 }
 if(movementTiming){
  const other=f.rules.inspectEncounterRange('c','s','pc','saint',rulesOptions());
  const {conditionRef,...origin}=request;
  input.effect.movement={...origin,distance:'Very Close',updates:[
   {npcId:'npc',band:'Far',expectedRangeHash:hash(range)},
   {npcId:'saint',band:other.band,expectedRangeHash:hash(other)}
  ]};
  if(movementTiming==='after'||movementTiming==='after_success')input.effect.movementAfter=true;
  if(movementTiming==='after_success')input.effect.movementOnSuccess=true;
 }
 input.difficulty=attack.difficulty;input.trait=attack.weapon.trait;
 const p=f.rules.prepareNativeOwnerActionRollPlan(input,rulesOptions()),q=p.prospectiveRequest.id;assert.equal(p.hostileCohort.status,'qualified');assert.equal(p.executionAuthority,false);assert.equal(p.criticalHpRecovery,undefined);assert.equal(p.fearHope,undefined);
 let choices,controller,draws=0,reviewInteraction=null;const decisions=openComponentDecisionStore(),seen=new WeakSet();t.after(()=>{choices?.close();decisions.close();});
 const options=()=>({...rulesOptions(),readOwnerRollChoice:id=>choices?.readRecorded(id),rng:()=>faces[draws++]});
 const prepared=f.rules.activateNativeOwnerActionRoll('c',s.id,options());assert.equal(prepared.request.id,q);
 function compose(){
  const ports=f.rules.nativeOwnerActionRollPorts('c',q,options()),notices=createDiscordRollNotices({client:f.f.client,sceneStore:f.f.root.sceneStore,sourceAuthority:rulesOptions().sourceAuthority,rollStore:f.rules.rolls,preparation:ports.preparation});
  choices=createDiscordOwnerRollChoices({client:f.f.client,sceneStore:f.f.root.sceneStore,sourceAuthority:rulesOptions().sourceAuthority,rollStore:f.rules.rolls,preparation:ports.preparation,notices,decisionStore:decisions,clock:()=>30000,wasObserved:e=>seen.has(e),rebindRequest:()=>f.rules.inspectNativeOwnerActionRollBinding('c',q,options())});
  const lifecycle=createRollActionLifecycle({sourceAuthority:rulesOptions().sourceAuthority,preparation:ports.preparation,rollStore:f.rules.rolls,actionStore:f.rules,ownerInspector:ports.ownerInspector});
  controller=createOwnerRollController({actionStore:f.rules,sourceAuthority:rulesOptions().sourceAuthority,preparation:ports.preparation,lifecycle,ownerInspector:ports.ownerInspector,notices,choices,featureOptions:{...rulesOptions(),readRollReviewInteraction:id=>reviewInteraction?.binding.id===id?reviewInteraction:null},rng:options().rng});return notices;
 }
 compose();await controller.publish('c',q);f.f.sent.at(-1).createdTimestamp=10000;
 const event={id:attack?.interactionId??'planned-owner-choice',client:f.f.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:20000,isChatInputCommand:()=>true,commandName:'vc-roll',options:{getSubcommand:()=> 'resolve',getString:()=>q}};
 seen.add(event);await assert.rejects(controller.resolve(event),/GM roll arbitration/);const choice=choices.readRecorded(event.id);assert.equal(draws,0);
 const gm=rulesOptions().gmSourceAuthority.authenticate(rulesOptions().gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));f.rules.recordGmRollPass(gm,{campaignId:'c',requestRef:q},rulesOptions());
 assert.throws(()=>f.rules.rolls.generateOwnerRoll('c',q,{interactionId:choice.interactionId,ownerUserId:'u',bindingHash:choice.bindingHash},{check(){},rng:()=>{draws++;return 12;}}),/observed owner Action Roll choice/);assert.equal(draws,0);
 assert.throws(()=>f.rules.settleNativeOwnerActionRoll('c',q,choice,options()),/recorded owner Action Roll dice/);
 const dice=f.rules.drawNativeOwnerActionRoll('c',q,choice,options());assert.equal(draws,2+Number(attack?.advantage===true));assert.equal(dice.hope,faces[0]);assert.equal(dice.fear,faces[1]);
 const beforeLife=f.rules.readPcLife('c','pc'),beforeFear=f.rules.fear.readPool('c');
 choices.close();f.restart();compose();const recoveryBinding={id:event.id,campaignId:'c',sceneId:'s',requestRef:q,actorId:'pc',principal:'u',channelId:'private'};
 let projection=await controller.resumeRecorded(recoveryBinding);
 if(projection.status==='awaiting_owner_roll_review'){
  const review=f.rules.rolls.readReviewNotice('c',q),message=f.f.sent.find(m=>m.id===review.messageId),decision=attack?.declineForced?'decline':'activate';
  assert.equal(review.reviewKind,'success_cost');assert.ok(message);assert.equal(f.rules.readPcAttack('c',q),null);
  message.createdTimestamp=25000;
  const e={id:'planned-owner-feature-review',client:f.f.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message,customId:'vk2rr:'+decision+':'+q,isButton:()=>true,createdTimestamp:26000};
  const binding={id:e.id,kind:'discord_command',campaignId:'c',sceneId:'s',actorId:'pc',principal:'u',channelId:'private',requestRef:q,commandHash:hash(['button','review',q,e.createdTimestamp,message.id,decision])};
  reviewInteraction={ack:'deferred',processing:'pending',binding,bindingHash:hash(binding)};
  projection=await controller.resolveReview(e,binding,{decision,check(){}});
 }
 const receipt=f.rules.readNativeOwnerActionIntrinsic('c',q);assert.equal(projection.consequenceRef,receipt.id);assert.equal(projection.rollRef,dice.id);
 assert.deepEqual(controller.recoverCommitted(recoveryBinding).result,projection);
 const settlement=f.rules.readActionRollSettlement('c',q),success=faces[0]===faces[1]||faces[0]+faces[1]+2>=input.difficulty;
 assert.equal(receipt.result.success,success);assert.equal(settlement.playerGainsSuppressed,true);
 assert.equal(settlement.effects.hopeGain,0);assert.equal(settlement.effects.stressCleared,0);assert.equal(settlement.effects.hpCleared??0,0);assert.equal(settlement.successRecovery,undefined);assert.equal(settlement.criticalHpRecovery,undefined);assert.equal(settlement.fearHope,undefined);
 assert.equal(settlement.effects.fearGain,Number(faces[0]<faces[1]));
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,attack.initialStress+1);
 assert.equal(f.rules.readPcLife('c','pc').hope.hope,attack.initialHope);
 assert.equal(f.rules.readPcAttackCost('c',q).stressAfter.current,attack.initialStress+1);
 assert.equal(draws,faces.length);
 const hit=f.rules.readPcAttack('c',q),peerHit=f.rules.readPeerHit('c',q);
 const db=new DatabaseSync(join(f.f.directory,'actions.sqlite'),{readOnly:true});
 try{
  const raw=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c','pc-attack-damage-claim:'+hash(q));
  if(!success)assert.equal(raw,undefined);
  else{
   const claim=JSON.parse(raw.data);
   assert.equal(claim.status,'recorded');assert.equal(claim.effectRef,hit.id);
   assert.equal(claim.hostileCohortHash,hash(p.hostileCohort));
   assert.equal(claim.mixedRoll.rollRef,dice.id);assert.equal(claim.mixedRoll.rollHash,hash(f.rules.rolls.readOriginalRoll('c',q)));
   assert.equal(claim.mixedRoll.resultHash,hash(settlement.evidence.result));
   assert.deepEqual(claim.mixedRoll.hits,hit.targets.map(v=>v.hit));
  }
 }finally{db.close();}

 if(!success){assert.equal(hit,null);assert.equal(peerHit,null);assert.equal(receipt.effectRef,null);}
 if(success){
  assert.equal(hit.rollProof.rollRef,dice.id);assert.deepEqual(hit.hostileCohort,p.hostileCohort);
  const expected=p.hostileCohort.targets.map(v=>[v.actorId,faces[0]===faces[1]||faces[0]+faces[1]+2>=v.difficulty]);
  assert.deepEqual(hit.targets.map(v=>[v.npcId,v.hit]),expected);
  assert.equal(Boolean(peerHit),expected.find(v=>v[0]==='pc2')[1]);
  if(peerHit){assert.equal(peerHit.peerTarget.actorId,'pc2');assert.equal(f.rules.readPeerDefenseBusy('c','pc2'),true);}
 }
 choices.close();f.restart();
 assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),receipt);
 assert.deepEqual(f.rules.settleNativeOwnerActionRoll('c',q,choice,{...options(),readOwnerRollChoice:decisionsRead}),receipt);assert.equal(draws,faces.length);
 assert.deepEqual(f.rules.readPcAttack('c',q),hit);
 function decisionsRead(id){const envelope=decisions.readCommand(id);return {...envelope.record,commandHash:envelope.commandHash,bindingHash:hash(envelope),sequence:decisions.sequenceFor(id),purpose:'owner_roll_choice_evidence',executionAuthority:false,effectsCommitted:false};}
 return {q,hit,peerHit,receipt};
}


for(const entry of [
 {name:'Divine Bloodthirsty Critical',primary:'npc',faces:[6,6,8],defense:'Godbound Laminar',npcHit:true,peerHit:true,armor:true},
 {name:'Painful Inverted Fear',primary:'pc2',faces:[3,12,8],defense:'Runes of Fortification',npcHit:true,peerHit:true,inverted:true,armor:true},
 {name:'Inverted Fear NPC only',primary:'npc',faces:[3,12,8],evasion:19,npcHit:true,peerHit:false,inverted:true},
 {name:'Inverted Fear all miss',primary:'pc2',faces:[1,2],npcHit:false,peerHit:false,inverted:true}
])test('NC2 mixed gains '+entry.name,async t=>{
 const item=name=>({...inventoryExchangeCatalog(name),id:'source-'+name,equipped:true});
 const peer={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Peer',data:{level:entry.defense==='Runes of Fortification'?5:8,...(entry.defense?{inventory:[item(entry.defense)]}:{}),resources:{hp:{current:0,max:6},armor:{current:0,max:entry.defense?6:3},stress:{current:0,max:6},hope:3,hope_max:6},evasion:entry.evasion??12,thresholds:entry.defense==='Godbound Laminar'?{major:21,severe:44}:entry.defense==='Runes of Fortification'?{major:22,severe:48}:{major:8,severe:16}}};
 const f=await nativeFeatureUseFixture(t,{extraPc:peer,level:8,armorMax:6,hpMarked:3,stressMarked:3,hope:3,initialRange:'Melee',profileRef:'adversary:pale-court-fixer',additionalNpcs:[{actorId:'npc2',profileRef:'adversary:pale-court-fixer'}],pairwiseRanges:[{first:'npc',second:'pc2',band:'Melee'},{first:'pc',second:'npc2',band:'Melee'}]});
 const root=f.f,original=root.repository.getCharacter,inventory=[item(entry.inverted?'Legendary Rapier':'Katana'),...(entry.inverted?[item('Void Needle')]:[]),item('Bloodstone Plate Armor')];
 root.repository.getCharacter=id=>{const c=original(id);if(id==='pc')c.data={...c.data,inventory,traits:{Agility:2,Presence:2},thresholds:{major:21,severe:43},proficiency:1};return c;};
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),roster=f.rules.readEncounterRoster('c','s','1');
 f.rules.extendEncounter({campaignId:'c',sceneId:'s',id:'nc2-mixed-range',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:roster.revision,npcs:[],ranges:[{first:'pc',second:'pc2',band:'Melee'}]},{...f.options,sourceAuthority:f.options.gmSourceAuthority});
 const contact=f.rules.recordTargeting({...f.contact.request,id:'nc2-mixed-peer',targetActorId:'pc2',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:0},f.options);
 const sheet=f.options.readActorSnapshot('c','pc').data,weapon=sheetWeapons(sheet).find(w=>w.name===inventory[0].name);
 assert.ok(armorCriticalMeleeRecovery(sheet));assert.equal(Boolean(equippedFearHope(sheet,weapon)),!!entry.inverted);
 const first=entry.primary==='npc'?f.contact:contact,second=entry.primary==='npc'?contact:f.contact,secondary=entry.primary==='npc'?'pc2':'npc',range=a=>hash(f.rules.inspectEncounterRange('c','s','pc',a,f.options));
 const before=f.rules.readPcLife('c','pc'),defenderBefore=f.rules.readPcLife('c','pc2'),npcBefore=f.rules.inspectEncounterNpc('c','s','npc',f.options);
 const {q,hit,peerHit,receipt}=await exercise(t,'attack',entry.faces,{f,weapon,targetId:entry.primary,...(entry.primary==='pc2'?{peerTargetRef:first.targetRef}:{}),additionalTarget:{npcId:secondary,expectedRangeHash:range(secondary),primaryRef:first.targetRef,targetRef:second.targetRef},difficulty:Math.min(15,entry.evasion??12),initialStress:before.life.stress.current,initialHope:before.hope.hope});
 const npcAfter=f.rules.inspectEncounterNpc('c','s','npc',f.options);
 assert.equal(npcAfter.hp.current<npcBefore.hp.current,entry.npcHit);assert.deepEqual(f.rules.readPcLife('c','pc2'),defenderBefore);assert.equal(Boolean(peerHit),entry.peerHit);assert.deepEqual(f.rules.readPcLife('c','pc').defenses,before.defenses);
 if(peerHit){
  const scene=f.f.root.sceneStore;
  scene.commitSnapshot({campaignId:'c',principal:'u2',sourceRef:'fixture-peer-armor',records:[{kind:'message',expectedRevision:null,data:{id:'mixed-peer-choice',campaignId:'c',channelId:'private-pc2',userId:'u2',deleted:false,origin:'discord_component',text:'Mark Armor'}}]},{check(){}});
  const source=f.options.sourceAuthority.authenticate({campaignId:'c',messageId:'mixed-peer-choice',userId:'u2',actorId:'pc2'}),tgt=hit.peerTarget;
  const choice={id:'mixed-peer-choice',kind:'incoming_armor_choice',campaignId:'c',sceneId:'s',attackRef:hit.id,actorId:'pc2',ownerUserId:'u2',controlRevision:tgt.controlRevision,resultRef:hit.id,resultHash:hash(hit),termsHash:hash(tgt),sourceRef:source.id,sourceRevision:source.revision,useArmor:true};
  const opts={...f.options,readArmorChoice:()=>choice,rng:()=>{throw Error('Armor mark needs no entropy');}};
  const {sourceRef:armorSource,...defenses}=peerHitDefenses(hit);
  if(entry.defense==='Godbound Laminar'){
   assert.match(armorSource,/^armor:armor-mark-hope:/);
   const attack={id:hit.id,campaignId:'c',sceneId:'s',actorId:tgt.actorId,ownerUserId:tgt.ownerUserId,controlRevision:tgt.controlRevision,resultRef:hit.id,resultHash:hash(hit),termsHash:hash(tgt),sourceRef:choice.sourceRef,sourceRevision:choice.sourceRevision,damage:hit.damage.total,major:tgt.major,severe:tgt.severe,defenses:{...defenses,armorMarkHope:armorSource}};
   const input={campaignId:'c',attackRef:hit.id,expectedRevision:tgt.defenseRevision};
   const direct={...opts,readAttack:()=>attack};
   // The ordinary incoming damage port is not a second valid route for a
   // committed hostile PC hit, even when given identical terms.
   assert.throws(()=>f.rules.previewIncomingDamage(input,direct),/Native peer damage route required/);
   assert.throws(()=>f.rules.commitIncomingDamage(input,direct),/Native peer damage route required/);
   assert.deepEqual(f.rules.readPcLife('c','pc2'),defenderBefore);assert.equal(f.rules.readIncomingDamage('c',hit.id),null);
  }
  const preview=f.rules.previewPeerHitDamage('c',q,choice.id,opts);
  assert.equal(preview.outcome.hopeGain??0,0);assert.equal(preview.outcome.armorRecovery,undefined);
  const damage=f.rules.commitPeerHitDamage('c',q,choice.id,opts),after=f.rules.readPcLife('c','pc2');
  assert.equal(damage.outcome.hopeGain??0,0);assert.equal(after.defenses.armorSlots.current,1);
  assert.deepEqual(after.hope,defenderBefore.hope);assert.equal(after.life.stress.current,entry.defense==='Runes of Fortification'?1:0);
  assert.equal(after.defenses.hp.current,entry.defense==='Godbound Laminar'?1:0);
  f.restart();assert.deepEqual(f.rules.commitPeerHitDamage('c',q,choice.id,{...f.options,readArmorChoice:()=>choice,rng:opts.rng}),damage);assert.deepEqual(f.rules.readPcLife('c','pc2'),after);
  assert.equal(f.rules.readPeerHitCompletion('c',q).deathPending,false);
  if(entry.defense==='Godbound Laminar'){
   const db=new DatabaseSync(join(f.f.directory,'actions.sqlite'));
   try{
    const key=damage.id,original=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c',key).data;
    const bad=JSON.parse(original);bad.outcome.hopeGain=1;
    const update=db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?');
    try{update.run(JSON.stringify(bad),'c',key);assert.throws(()=>f.rules.readPeerHitCompletion('c',q),/Exact suppressed mixed defender gain settlement required/);}
    finally{update.run(original,'c',key);}
   }finally{db.close();}
   assert.equal(f.rules.readPeerHitCompletion('c',q).deathPending,false);
  }
 }
 assert.deepEqual(f.rules.readPcLife('c','pc').defenses,before.defenses);assert.deepEqual(f.rules.inspectEncounterNpc('c','s','npc',f.options),npcAfter);
 if(!hit){
  // Disposable fixture only: a coordinated historical receipt hash change
  // must not authorize a resource gain on a completely missed hostile action.
  const db=new DatabaseSync(join(f.f.directory,'actions.sqlite'));
  try{
   const key='action-roll:'+q,read=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?'),update=db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?'),original=read.get('c',key).data,parent=read.get('c',receipt.id).data;
   const bad=JSON.parse(original),changed=JSON.parse(parent);bad.after.hope.hope++;changed.settlementHash=hash(bad);
   try{
    update.run(JSON.stringify(bad),'c',key);update.run(JSON.stringify(changed),'c',receipt.id);
    assert.throws(()=>f.rules.readNativeOwnerActionIntrinsic('c',q),/Exact suppressed hostile action resource settlement required/);
   }finally{update.run(original,'c',key);update.run(parent,'c',receipt.id);}
  }finally{db.close();}
  f.restart();assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),receipt);
 }
 console.log('NC2_MIXED_GAINS',JSON.stringify({name:entry.name,damage:hit?.damage.total??null,npcHit:entry.npcHit,peerHit:entry.peerHit}));
});
