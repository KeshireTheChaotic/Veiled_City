import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {nativePartyFixture} from './helpers/native-party-fixture.mjs';
import {nativeConditionFixture} from './helpers/native-condition-fixture.mjs';
import {createFeaturePreparation} from '../../src/v2/rules/feature-preparation.js';
import {createNativeAttackContext} from '../../src/v2/rules/native-attack-context.js';
import {createNativeFearInterruption} from '../../src/v2/rules/native-fear-interruption.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
function command(f,id,actors,{user='u',channel='private',character='pc'}={}){
 return {id,client:f.client,guildId:'c',channelId:channel,user:{id:user,bot:false},createdTimestamp:Date.now(),commandName:'vc-player',options:{getSubcommand:()=>'allies',getString:k=>k==='actors'?actors:k==='character'?character:null},isChatInputCommand:()=>true,deferReply:async body=>f.replies.push({id,defer:body}),editReply:async body=>f.replies.push({id,...body}),reply:async body=>f.replies.push({id,...body})};
}
async function emit(f,e){f.client.emit('interactionCreate',e);await f.root.drain();return e;}
const rosterId='ally-roster:'+hash(['s','pc']);
test('private owner command creates a directional complete roster, cold replay does not supersede a later choice',async t=>{
 const {f,packets,emit:message}=await nativePartyFixture(t);
 const read=()=>f.root.allyContext.readAlliedActors('c','s','pc');
 assert.throws(read,/ally context/);
 const first=await emit(f,command(f,'allies-one','pc2'));assert.deepEqual(f.errors,[]);
 const proof=read();assert.deepEqual(proof.actorRefs,['pc2']);assert.equal(proof.complete,true);
 assert.throws(()=>f.root.allyContext.readAlliedActors('c','s','pc2'),/ally context/);
 assert.equal(f.root.sceneStore.history('c','allyRoster',rosterId).length,1);
 assert.equal(f.replies[0].defer.flags,64);assert.match(f.replies.at(-1).content,/1 allies/);
 assert.equal(f.sent.length,0);assert.equal(packets.length,0);
 f.restart();assert.deepEqual(read(),proof);
 await emit(f,command(f,'allies-two','none'));assert.deepEqual(read().actorRefs,[]);
 const empty=read();assert.notEqual(empty.revision,proof.revision);
 const replyCount=f.replies.length;await emit(f,first);assert.equal(f.replies.length,replyCount);assert.deepEqual(read(),empty);assert.equal(f.root.sceneStore.history('c','allyRoster',rosterId).length,2);
 message('party-talk','party','u','I look at the door.');await f.root.drain();
 assert.ok(!JSON.stringify(packets).includes('ally-roster'));assert.ok(!JSON.stringify(packets).includes(proof.sourceRef));assert.deepEqual(f.errors,[]);
});
test('another owner, a party channel, a duplicate, an unknown character or self cannot forge an ally roster',async t=>{
 const {f}=await nativePartyFixture(t);
 for(const [id,actors,over] of [['other','pc2',{user:'v',channel:'priv-v'}],['party','pc2',{channel:'party'}],['self','pc',{}],['unknown','npc',{}],['duplicate','pc2,pc2',{}],['empty','',{}]])await emit(f,command(f,id,actors,over));
 assert.equal(f.root.sceneStore.history('c','allyRoster',rosterId).length,0);assert.throws(()=>f.root.allyContext.readAlliedActors('c','s','pc'),/ally context/);assert.equal(f.sent.length,0);
 assert.equal(f.errors.length,6);
});
test('attendance change and return do not silently restore a stale complete roster',async t=>{
 const {f}=await nativePartyFixture(t);await emit(f,command(f,'allies-one','pc2'));const first=f.root.allyContext.readAlliedActors('c','s','pc');
 for(const presence of ['absent','present']){
  const {revision,authorityRevision,participantRevisions,...data}=f.root.sceneStore.readers.readScene('c','s');
  f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native',sourceRef:'attendance-'+presence,records:[{kind:'scene',expectedRevision:Number(revision),data:{...data,participants:data.participants.map(p=>p.actorId==='pc2'?{...p,presence}:p)}}]},{check(){}});
  assert.throws(()=>f.root.allyContext.readAlliedActors('c','s','pc'),/ally context/);
 }
 await emit(f,command(f,'allies-current','pc2'));assert.notEqual(f.root.allyContext.readAlliedActors('c','s','pc').revision,first.revision);
});
test('native scene receipt remains authoritative across interrupted interaction completion without a repeated command',async t=>{
 const {f}=await nativePartyFixture(t),db=new DatabaseSync(join(f.directory,'interactions.sqlite'));
 try{
  db.exec("CREATE TRIGGER fault_ally_receipt BEFORE UPDATE ON vk3_native_interactions WHEN json_extract(NEW.data,'$.processing')='committed' BEGIN SELECT RAISE(ABORT,'injected interaction receipt failure'); END;");
  await emit(f,command(f,'allies-interrupted','pc2'));assert.equal(f.errors.at(-1).stage,'native_ally_receipt');
  assert.deepEqual(f.root.allyContext.readAlliedActors('c','s','pc').actorRefs,['pc2']);
 }finally{db.exec('DROP TRIGGER IF EXISTS fault_ally_receipt');db.close();}
 f.restart();assert.deepEqual(f.root.allyContext.readAlliedActors('c','s','pc').actorRefs,['pc2']);assert.equal(f.root.sceneStore.history('c','allyRoster',rosterId).length,1);
});
const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Mira2',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
async function incoming(t){
 const {f}=await nativeConditionFixture(t,{fixtureOptions:{extraPc:structuredClone(extraPc),additionalNpcs:[{actorId:'npc2',profileRef:'adversary:pale-court-thrall'}],pairwiseRanges:[{first:'pc2',second:'npc',band:'Close'},{first:'pc2',second:'npc2',band:'Close'},{first:'pc',second:'npc2',band:'Close'}]}});
 const root=f.f,original=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,evasion:12,thresholds:{major:5,severe:10}};return pc;};
 const peer=await f.observeExtraPc(),gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc','npc2']}));
 f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'peer-access',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'npc',actorId:'pc2',availability:'available',expectedRevision:0},f.options);
 // Caster's condition is on npc. The second PC prepares a distinct request
 // against npc, while the incoming attacker is the same cursed npc.
 const prepared=createFeaturePreparation({actionStore:f.rules,modifiers:f.modifiers,...f.options}).prepare(peer.source,'pc2',{...f.locator,target_ref:peer.contact.targetRef});
 const q=prepared.requestRef;await f.publish(f.rules.rolls.readRequest('c',q),peer.source);
 const options=()=>({...f.options,readAlliedActors:root.root.allyContext.readAlliedActors});
 const coordinator=()=>createNativeFearInterruption({actionStore:f.rules,authorities:options(),readAttackContext:createNativeAttackContext({actionStore:f.rules,authorities:options(),repository:f.conditions}),termReader:f.termReader,readAdjudication:f.adjudications.read});
 const check=()=>assert.ok(f.options.sourceAuthority.revalidate(peer.source));
 return {f,root,peer,gm,q,options,coordinator,check};
}
for(const isAlly of [true,false])test('source-qualified complete roster '+(isAlly?'clears':'preserves')+' curse on successful attack against second owner',async t=>{
 const x=await incoming(t),{f,root,gm,q,peer,check}=x;let coordinator=x.coordinator();
 assert.throws(()=>coordinator.previewAttack(gm,'c',q,'npc'),/ally context/);
 await emit(root,command(root,'declare-ally',isAlly?'pc2':'none'));assert.deepEqual(root.errors,[]);
 coordinator.previewAttack(gm,'c',q,'npc');
 f.rules.recordGmAttackDecision(gm,{campaignId:'c',requestRef:q,npcId:'npc'},x.options());
 const reservation=coordinator.reserve('c',q,{check}),attempt=coordinator.claimAnnouncement('c',q,{check});
 coordinator.acknowledgeAnnouncement('c',q,{check,readNotice:()=>({attemptId:attempt.attemptId,status:'delivered',kind:'pre_roll_fear',requestRef:q,bindingHash:reservation.bindingHash,baseCost:1,printedFearCost:0,npcId:'npc',actorId:'pc2',recipientIds:['u2'],messageId:'ally-fear-notice'})});
 const offer=coordinator.prepareIncoming('c',q,{check}),review={id:'ally-review',kind:'incoming_defense_review',campaignId:'c',sceneId:'s',attackRef:offer.terms.id,termsHash:offer.termsHash,ownerUserId:'u2',actorId:'pc2',controlRevision:'1',sourceRef:peer.source.id,sourceRevision:peer.source.revision,sequence:1},choice={...review,id:'ally-confirm',kind:'incoming_defense_choice',sequence:2,reviewRef:review.id,decision:'confirm_base_defenses'};
 coordinator.reviewIncoming('c',q,{check,readEvidence:()=>review});coordinator.recordIncomingDefense('c',q,{check,readEvidence:()=>choice});
 let draws=0;
 const input={check,readReview:()=>review,readChoice:()=>choice,rng:sides=>{draws++;return sides===20?20:4;},readAlliedActors:()=>{throw Error('Caller replacement must never run');}};
 f.restart();coordinator=x.coordinator();
 const result=coordinator.rollIncoming('c',q,input);assert.equal(result.roll.success,true);assert.equal(draws,2);assert.equal(f.rules.fear.readPool('c').amount,4);
 assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions[0].status,isAlly?'cleared':'active');
 assert.deepEqual(coordinator.rollIncoming('c',q,input),result);assert.equal(draws,2);
});
test('changed ally roster invalidates prepared attack before entropy or spending',async t=>{
 const x=await incoming(t),{f,root,gm,q,peer,check}=x,coordinator=x.coordinator();
 await emit(root,command(root,'declare-ally','pc2'));f.rules.recordGmAttackDecision(gm,{campaignId:'c',requestRef:q,npcId:'npc'},x.options());
 const reservation=coordinator.reserve('c',q,{check}),attempt=coordinator.claimAnnouncement('c',q,{check});
 coordinator.acknowledgeAnnouncement('c',q,{check,readNotice:()=>({attemptId:attempt.attemptId,status:'delivered',kind:'pre_roll_fear',requestRef:q,bindingHash:reservation.bindingHash,baseCost:1,printedFearCost:0,npcId:'npc',actorId:'pc2',recipientIds:['u2'],messageId:'ally-fear-notice'})});
 const offer=coordinator.prepareIncoming('c',q,{check}),review={id:'ally-review',kind:'incoming_defense_review',campaignId:'c',sceneId:'s',attackRef:offer.terms.id,termsHash:offer.termsHash,ownerUserId:'u2',actorId:'pc2',controlRevision:'1',sourceRef:peer.source.id,sourceRevision:peer.source.revision,sequence:1},choice={...review,id:'ally-confirm',kind:'incoming_defense_choice',sequence:2,reviewRef:review.id,decision:'confirm_base_defenses'};
 coordinator.reviewIncoming('c',q,{check,readEvidence:()=>review});coordinator.recordIncomingDefense('c',q,{check,readEvidence:()=>choice});
 await emit(root,command(root,'replace-ally','none'));
 let draws=0;assert.throws(()=>coordinator.rollIncoming('c',q,{check,readReview:()=>review,readChoice:()=>choice,rng(){draws++;return 1;}}),/current ready native incoming attack|changed|candidate/i);
 assert.equal(draws,0);assert.equal(f.rules.fear.readPool('c').amount,5);assert.equal(f.rules.fear.read('c',q).incoming.drawAttempt,undefined);
 assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions[0].status,'active');
});

test('production native root refreshes second-owner defense after private caster ally change, then commits only current expiry',async t=>{
 const x=await incoming(t),{f,root,q,gm}=x;
 const original=f.rules.readNativeNpcConditionWindow('c','npc').conditions[0];
 await emit(root,command(root,'initial-ally','none'));
 f.rules.recordGmAttackDecision(gm,{campaignId:'c',requestRef:q,npcId:'npc'},x.options());
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 let draws=0;root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=sides=>{draws++;return sides===20?20:4;};
 f.restart();assert.equal((await root.root.fearDefense.begin('c',q)).phase,'review');
 function click(message,choice,id,user='u2'){
  const button=message.components[0].components.find(b=>b.custom_id.endsWith(':'+choice));
  return {id,client:root.client,guildId:'c',channelId:'private-pc2',user:{id:user,bot:false},message,customId:button.custom_id,isButton:()=>true,createdTimestamp:20000,deferReply:async body=>root.replies.push({id,defer:body}),editReply:async body=>root.replies.push({id,...body}),reply:async body=>root.replies.push({id,...body})};
 }
 const first=root.sent.at(-1);assert.equal(first.channelId,'private-pc2');
 await emit(root,click(first,'review','peer-review'));assert.deepEqual(root.errors,[]);const old=root.sent.at(-1);
 assert.equal(draws,0);
 await emit(root,command(root,'new-ally','pc2'));assert.deepEqual(root.errors,[]);
 await emit(root,click(old,'confirm','stale-peer-confirm'));assert.deepEqual(root.errors,[]);assert.equal(draws,0);
 const row=()=>f.rules.fear.read('c',q);
 assert.equal(row().incoming.offerRevision,2);assert.equal(row().incoming.review,undefined);
 const fresh=root.sent.at(-1);assert.equal(fresh.channelId,'private-pc2');assert.match(fresh.content,/terms changed/);assert.ok(!fresh.content.includes('ally'));
 assert.equal(f.rules.fear.readPool('c').reserved,1);assert.equal(f.rules.fear.readPool('c').amount,5);
 f.restart();
 await emit(root,click(fresh,'review','current-peer-review'));assert.deepEqual(root.errors,[]);
 await emit(root,click(root.sent.at(-1),'confirm','current-peer-confirm'));assert.deepEqual(root.errors,[]);assert.equal(draws,2);
 assert.equal(row().incoming.result.roll.success,true);
 const cleared=f.rules.readNativeNpcConditionWindow('c','npc').conditions[0];
 assert.equal(cleared.id,original.id);assert.equal(cleared.status,'cleared');
 assert.equal(f.rules.fear.readPool('c').amount,4);
 assert.equal(f.rules.readPcDefenses('c','pc2').hp.current,0);
 assert.equal(f.rules.readPcDefenses('c','pc').hp.current,0);
 const armor=root.sent.at(-1);assert.equal(armor.channelId,'private-pc2');assert.match(armor.content,/Damage/);
 await emit(root,click(armor,'noarmor','peer-noarmor'));assert.equal(f.rules.readPcDefenses('c','pc').hp.current,0);
 assert.equal(f.rules.readPcDefenses('c','pc2').armorSlots.current,3);assert.equal(row().incoming.result.damage.total,12);assert.equal(f.rules.readPcDefenses('c','pc2').hp.current,3);assert.equal(row().status,'completed');
 assert.equal(f.rules.fear.readPool('c').amount,4);assert.equal(draws,2);
});
