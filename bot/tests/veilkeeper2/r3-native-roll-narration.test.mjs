import {claim,narrative} from './helpers/mock-semantic-provider.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {createNativeAttackContext} from '../../src/v2/rules/native-attack-context.js';
import {createFeaturePreparation} from '../../src/v2/rules/feature-preparation.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
async function fixture(t,{dice=[1,3],bad=false,fail=false,interrupt=null,gmMove="defer",stressMarked=0,hpMarked=0,multiplayer=false,movement=false}={}){
 let proposal,generated=0,draws=0,calls=0,gmCalls=0,packet,peerBefore;
 const extraPc=multiplayer?{id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Other Owner',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6},gm_private:'PEER_PRIVATE_CANARY'}}:null;
 const f=await nativeFeatureUseFixture(t,{stressMarked,hpMarked,extraPc,pairwiseRanges:multiplayer?[{first:"pc2",second:"npc",band:"Close"}]:[],generate:async p=>{
  // Scripted contract fixture: a Jinx declaration is outside movement/recovery.
  if(p.context.purpose==='native_intent_adjudication')return {text:JSON.stringify({decision:'none',option:null,declaration:null,distance:null,bands:[]})};
  if(p.context.purpose==='post_roll_gm_move'){
   gmCalls++;assert.ok(!p.tools?.length);assert.deepEqual(p.context.options,['mark_stress','fiction_only','defer']);
   return {text:JSON.stringify({move:gmMove})};
  }
  if(p.context.purpose==='post_roll_consequence'){
   calls++;packet=p;assert.ok(!p.tools?.length);
   if(fail)throw new Error('Provider unavailable');
   if(bad)return narrative('You decide to run. You take 99 damage.',[claim('You decide to run.'),claim('You take 99 damage.','mechanical_result')]);
   return {text:p.context.outcome.success?'The figure falters under the hex. A second shadow stretches across the doorway.':'The hex gutters out. The figure bares its teeth, blocking the doorway.'};
  }
  if(!proposal)return {text:'A tall figure waits beside the door.'};
  if(!generated++)return {toolCalls:[{id:'prepare',name:'action_propose',arguments:proposal}]};
  return {text:'The figure turns toward you. The attempt remains unresolved.'};
 }});
 const root=f.f;for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 let peerRequest=null;
 if(multiplayer){
  const peer=await f.observeExtraPc(),prepared=createFeaturePreparation({actionStore:f.rules,modifiers:f.modifiers,...f.options}).prepare(peer.source,'pc2',{...f.locator,target_ref:peer.contact.targetRef});
  peerRequest=f.rules.rolls.readRequest('c',prepared.requestRef);await f.publish(peerRequest,peer.source);
 }
 const source=await f.authoredSource('pc',movement?'I cast Jinx on the figure then step back.':'I cast Jinx on the figure.'),event=f.options.sourceAuthority.eventForReference(source.id),message={id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false};
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>dice[draws++];f.restart();
 const target=f.rules.describeTargets(source,f.options).targets[0];
 proposal={source_ref:source.id,actor_ref:'pc',expected_revision:source.revision,action:{kind:'feature.prepare',parameters:{...f.locator,target_ref:target.target_ref,...(movement?{movement:{declaration:'then step back',distance:'Close',timing:'after',updates:[{target_ref:target.target_ref,band:'Far'}]}}:{})}}};
 root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);
 const dep=f.turns.inspectNative('c',source.id).data.draft.receiptDependencies.find(d=>d.receiptRef.startsWith('feature-preparation:')),q=dep.receiptRef.slice('feature-preparation:'.length),notice=root.sent.at(-1);notice.createdTimestamp=10000;
 const choice={id:'roll-consequence',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body)};
 const ref='source:'+hash(['c',choice.id,'pc']),fetch=root.guild.channels.fetch,send=root.channel.send;
 if(interrupt==='never_sent')root.guild.channels.fetch=async (...args)=>{
  if(f.turns.inspectNative('c',ref)?.status==='draft_saved')throw new Error('Publication route temporarily unavailable');
  return fetch(...args);
 };
 if(interrupt==='uncertain')root.channel.send=async body=>{
  const sent=await send(body);if(f.turns.inspectNative('c',ref)?.status==='publishing')throw new Error('Consequence send response lost');return sent;
 };
 let faultDb;
 if(['before_metacurrency','before_intrinsic'].includes(interrupt)){
  faultDb=new DatabaseSync(join(root.directory,'actions.sqlite'));
  const kind=interrupt==='before_metacurrency'?'action_roll_metacurrency':'native_feature_condition';
  faultDb.exec("CREATE TRIGGER fixture_interrupt_fiction BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='"+kind+"' BEGIN SELECT RAISE(ABORT,'Fixture interrupted native settlement'); END");
 }
 if(interrupt==='delivery_commit'){
  faultDb=new DatabaseSync(join(root.directory,'turns.sqlite'));
  faultDb.exec("CREATE TRIGGER fixture_interrupt_fiction BEFORE UPDATE ON vk2_turns WHEN NEW.source='"+ref+"' AND NEW.status='published' BEGIN SELECT RAISE(ABORT,'Fixture delivery commit interrupted'); END");
 }
 if(interrupt==='before_draft'){
  faultDb=new DatabaseSync(join(root.directory,'turns.sqlite'));
  faultDb.exec("CREATE TRIGGER fixture_interrupt_fiction BEFORE INSERT ON vk2_turns WHEN NEW.source='"+ref+"' BEGIN SELECT RAISE(ABORT,'Fixture before consequence claim'); END");
 }
 if(interrupt==='gm_commit'){
  faultDb=new DatabaseSync(join(root.directory,'actions.sqlite'));
  faultDb.exec("CREATE TRIGGER fixture_interrupt_fiction BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='native_gm_roll_stress' BEGIN SELECT RAISE(ABORT,'Fixture GM consequence commit'); END");
 }
 if(interrupt==='transport_commit'){
  faultDb=new DatabaseSync(join(root.directory,'interactions.sqlite'));
  faultDb.exec("CREATE TRIGGER fixture_interrupt_fiction BEFORE UPDATE ON vk3_native_interactions WHEN NEW.id='roll-consequence' AND json_extract(NEW.data,'$.processing')='committed' BEGIN SELECT RAISE(ABORT,'Fixture transport receipt commit'); END");
 }
 if(interrupt==='after_publish'){
  faultDb=new DatabaseSync(join(root.directory,'actions.sqlite'));
  faultDb.exec("CREATE TRIGGER fixture_interrupt_fiction BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='native_gm_roll_fiction' BEGIN SELECT RAISE(ABORT,'Fixture interruption after publication'); END");
 }
 if(multiplayer){


  peerBefore={life:f.rules.readPcLife('c','pc2'),hope:f.rules.readHope('c','pc2'),action:f.rules.read('c',peerRequest.id),request:f.rules.rolls.readRequest('c',peerRequest.id)};
 }
 const before=root.sent.length;
 try{if(interrupt!=='skip_choice'){root.client.emit('interactionCreate',choice);await root.root.drain();}}
 finally{if(faultDb){faultDb.exec('DROP TRIGGER fixture_interrupt_fiction');faultDb.close();}}
 root.guild.channels.fetch=fetch;root.channel.send=send;
 return {f,root,q,choice,before,ref,peerBefore,peerRequest,get calls(){return calls;},get draws(){return draws;},get packet(){return packet;},get gmCalls(){return gmCalls;}};
}
test('failure produces private consequence narration from committed dice, without new effects or duplicate inference',async t=>{
 const x=await fixture(t),{f,root,q,ref}=x;
 assert.deepEqual(root.errors,[]);assert.equal(x.calls,1);assert.equal(x.draws,2);
 assert.equal(x.packet.context.outcome.success,false);assert.equal(x.packet.context.outcome.duality,'Fear');assert.equal(x.packet.context.mechanicalConsequencesPending,true);
 assert.ok(!JSON.stringify(x.packet.context).includes('PRIVATE_NPC_CANARY'));assert.ok(!JSON.stringify(x.packet.context).includes('cost-hook-canary'));
 assert.equal(root.sent.length,x.before+1);assert.match(root.sent.at(-1).content,/hex gutters out/);
 assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(f.rules.fear.readPool('c').amount,6);assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions.length,0);
 const row=f.turns.inspectNative('c',ref);assert.equal(row.status,'published');assert.equal(row.data.draft.receiptDependencies[0].receiptRef,'post-roll:'+q);
 assert.equal(root.root.sceneStore.readers.readMessage('c',x.choice.id).origin,'discord_component');
 const memory=root.root.knowledgeStore.candidateRefs('c','s').map(r=>root.root.knowledgeStore.metadata('c',r)).filter(r=>r.origin?.sourceRef===ref);
 assert.equal(memory.length,1);assert.deepEqual(memory[0].recipientIds,['u']);assert.equal(memory[0].origin.kind,'native_gm_statement');
 const count=root.sent.length;f.restart();root.client.emit('interactionCreate',x.choice);await root.root.drain();assert.equal(x.draws,2);assert.equal(x.calls,1);assert.equal(root.sent.length,count);
});
test('success with Fear narrates the committed intrinsic effect while preserving unresolved mechanics',async t=>{
 const x=await fixture(t,{dice:[9,12]}),{f,root,q}=x;
 assert.deepEqual(root.errors,[]);assert.equal(x.packet.context.outcome.success,true);assert.equal(x.packet.context.outcome.duality,'Fear');assert.equal(x.packet.context.committedIntrinsicEffect.condition,'Vulnerable');assert.equal(root.sent.length,x.before+1);assert.match(root.sent.at(-1).content,/falters under the hex/);
 assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions.length,1);
});
test('unsupported mechanical prose and PC agency are withheld, leaving committed outcome intact',async t=>{
 const x=await fixture(t,{bad:true}),{f,root,q,ref}=x;
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);assert.equal(f.rules.fear.readPool('c').amount,6);
 assert.equal(root.sent.length,x.before+1);assert.doesNotMatch(root.sent.at(-1).content,/99 damage|decide to run/);
 assert.equal(f.turns.inspectNative('c',ref).data.authorization.kind,'system_notice');assert.equal(f.rules.read('c',q).status,'awaiting_consequence');
});
test('provider failure publishes only an operational notice and never rolls again',async t=>{
 const x=await fixture(t,{fail:true}),{f,root,q,ref}=x;assert.deepEqual(root.errors,[]);assert.equal(x.calls,1);assert.equal(x.draws,2);
 assert.equal(f.turns.inspectNative('c',ref).data.authorization.kind,'system_notice');assert.equal(f.rules.fear.readPool('c').amount,6);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');
});

test('never-sent consequence resumes exact saved draft after restart, without inference or dice',async t=>{
 const x=await fixture(t,{interrupt:'never_sent'}),{f,root,q,ref}=x;
 assert.equal(f.turns.inspectNative('c',ref).status,'draft_saved');assert.equal(x.calls,1);assert.equal(x.draws,2);assert.equal(root.sent.length,x.before);
 assert.match(root.errors.at(-1).message,/temporarily unavailable/);
 assert.equal(f.rules.fear.readPool('c').amount,6);
 root.errors.length=0;f.restart();root.client.emit('interactionCreate',x.choice);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(f.turns.inspectNative('c',ref).status,'published');assert.equal(x.calls,1);assert.equal(x.draws,2);
 assert.equal(root.sent.length,x.before+1);assert.match(root.sent.at(-1).content,/hex gutters out/);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');
});
test('never-sent consequence is held if a newer campaign turn has started',async t=>{
 const x=await fixture(t,{interrupt:'never_sent'}),{f,root,ref}=x;
 assert.equal(f.turns.inspectNative('c',ref).status,'draft_saved');
 f.turns.claim({campaignId:'c',sourceRef:'later-turn',sourceRevision:'1'});
 root.errors.length=0;f.restart();root.client.emit('interactionCreate',x.choice);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(f.turns.inspectNative('c',ref).status,'draft_saved');assert.equal(x.calls,1);assert.equal(x.draws,2);assert.equal(root.sent.length,x.before);
});
test('uncertain consequence send is not resent after restart',async t=>{
 const x=await fixture(t,{interrupt:'uncertain'}),{f,root,ref}=x;
 assert.equal(f.turns.inspectNative('c',ref).status,'publication_uncertain');assert.equal(root.sent.length,x.before+1);
 f.restart();root.client.emit('interactionCreate',x.choice);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(f.turns.inspectNative('c',ref).status,'publication_uncertain');assert.equal(root.sent.length,x.before+1);assert.equal(x.calls,1);assert.equal(x.draws,2);
});

test('autonomous GM Stress settles the partial success with Fear without negating the intrinsic effect',async t=>{
 const x=await fixture(t,{dice:[9,12],gmMove:'mark_stress'}),{f,root,q,ref}=x;
 assert.deepEqual(root.errors,[]);assert.equal(x.gmCalls,1);assert.equal(x.calls,1);assert.equal(x.draws,2);
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,1);assert.equal(f.rules.fear.readPool('c').amount,6);
 assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions.length,1);
 const receipt=f.rules.readGmRollConsequence('c',q);
 assert.equal(receipt.stressMarked,1);assert.equal(receipt.allActionConsequencesCommitted,true);
 assert.equal(f.rules.read('c',q).status,'resolved');assert.equal(f.rules.readFeatureConditionConsequence('c',q).allActionConsequencesCommitted,false);
 assert.equal(x.packet.context.outcome.success,true);assert.equal(x.packet.context.mechanicalConsequencesPending,false);assert.deepEqual(x.packet.context.committedGmConsequence,{stressMarked:1});
 assert.match(root.replies.at(-1).content,/Stress marked 1/);assert.match(root.replies.at(-1).content,/Native action resolved/);
 assert.equal(f.turns.inspectNative('c',ref).status,'published');
 const count=root.sent.length;f.restart();root.client.emit('interactionCreate',x.choice);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(x.gmCalls,1);assert.equal(x.draws,2);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,1);assert.equal(root.sent.length,count);
});
test('final Stress slot is marked and supplies Vulnerable without HP loss',async t=>{
 const x=await fixture(t,{gmMove:'mark_stress',stressMarked:5}),{f,root,q}=x;
 assert.deepEqual(root.errors,[]);assert.equal(x.gmCalls,1);assert.equal(x.draws,2);
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,6);assert.equal(f.rules.readGmRollConsequence('c',q).stressVulnerable,true);assert.equal(f.rules.readPcDefenses('c','pc').hp.current,0);
 assert.equal(f.rules.read('c',q).status,'resolved');assert.equal(x.packet.context.mechanicalConsequencesPending,false);assert.equal(x.packet.context.committedGmConsequence.stressVulnerable,true);assert.match(root.replies.at(-1).content,/Vulnerable while Stress is full/);
});
test('unqualified model move is deferred without state writes',async t=>{
 const x=await fixture(t,{gmMove:'mark_hp'}),{f,root,q}=x;
 assert.deepEqual(root.errors,[]);assert.equal(x.gmCalls,1);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,0);
 assert.equal(f.rules.readGmRollConsequence('c',q),null);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');
});

test('fiction-only GM move completes a failed roll after private delivery without marking resources',async t=>{
 const x=await fixture(t,{gmMove:'fiction_only'}),{f,root,q,ref}=x;
 assert.deepEqual(root.errors,[]);assert.equal(x.gmCalls,1);assert.equal(x.calls,1);assert.equal(x.draws,2);
 const r=f.rules.readGmRollConsequence('c',q);
 assert.equal(r.kind,'native_gm_roll_fiction');assert.deepEqual(r.before,r.after);assert.equal(r.stressMarked,0);assert.equal(r.delivery.sourceRef,ref);assert.equal(f.rules.read('c',q).status,'resolved');
 assert.equal(x.packet.context.fictionOnlyGmMove,true);assert.equal(x.packet.context.mechanicalConsequencesPending,false);assert.equal(f.rules.fear.readPool('c').amount,6);
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,0);assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions.length,0);
 const count=root.sent.length;f.restart();root.client.emit('interactionCreate',x.choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);assert.equal(root.sent.length,count);assert.deepEqual(f.rules.readGmRollConsequence('c',q),r);
});
test('fiction-only move remains open until never-sent consequence is recovered',async t=>{
 const x=await fixture(t,{gmMove:'fiction_only',interrupt:'never_sent',dice:[9,12],stressMarked:5}),{f,root,q,ref}=x;
 assert.equal(f.turns.inspectNative('c',ref).status,'draft_saved');assert.equal(f.rules.readGmRollConsequence('c',q),null);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');
 assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions.length,1);
 root.errors.length=0;f.restart();root.client.emit('interactionCreate',x.choice);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(f.turns.inspectNative('c',ref).status,'published');assert.equal(f.rules.read('c',q).status,'resolved');assert.equal(f.rules.readPcLife('c','pc').life.stress.current,5);assert.equal(x.draws,2);assert.equal(x.calls,1);assert.equal(x.gmCalls,1);
});
test('fiction-only move cannot complete on operational notice or uncertain delivery',async t=>{
 for(const config of [{bad:true},{interrupt:'uncertain'}]){
  const x=await fixture(t,{gmMove:'fiction_only',...config}),{f,root,q,ref}=x;
  assert.equal(f.rules.readGmRollConsequence('c',q),null);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');
  const row=f.turns.inspectNative('c',ref);
  assert.ok(row.status==='publication_uncertain'||row.data.authorization.kind==='system_notice');
  const count=root.sent.length;f.restart();root.client.emit('interactionCreate',x.choice);await root.root.drain();assert.equal(root.sent.length,count);assert.equal(x.draws,2);assert.equal(f.rules.readGmRollConsequence('c',q),null);
 }
});

test('confirmed publication recovers the uncommitted fiction completion without resending',async t=>{
 const x=await fixture(t,{gmMove:'fiction_only',interrupt:'after_publish'}),{f,root,q,ref}=x;
 assert.equal(f.turns.inspectNative('c',ref).status,'published');assert.equal(f.rules.readGmRollConsequence('c',q),null);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');
 assert.match(root.errors.at(-1).message,/Fixture interruption after publication/);
 assert.equal(root.sent.length,x.before+1);assert.equal(x.calls,1);assert.equal(x.draws,2);
 root.errors.length=0;f.restart();root.client.emit('interactionCreate',x.choice);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(f.rules.read('c',q).status,'resolved');assert.equal(f.rules.readGmRollConsequence('c',q).kind,'native_gm_roll_fiction');
 assert.equal(root.sent.length,x.before+1);assert.equal(x.calls,1);assert.equal(x.draws,2);assert.equal(x.gmCalls,1);
});

test('full Stress overflow marks exactly one HP without spending Armor or drawing another die',async t=>{
 const x=await fixture(t,{gmMove:'mark_stress',stressMarked:6}),{f,root,q}=x;
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);assert.equal(x.gmCalls,1);
 const r=f.rules.readGmRollConsequence('c',q),state=f.rules.readPcLife('c','pc');
 assert.equal(r.stressMarked,0);assert.equal(r.hpMarked,1);assert.equal(r.stressVulnerable,true);assert.equal(r.deathChoiceRequired,false);
 assert.equal(state.life.stress.current,6);assert.equal(state.defenses.hp.current,1);assert.deepEqual(r.before.defenses.armorSlots,r.after.defenses.armorSlots);
 assert.equal(f.rules.read('c',q).status,'resolved');assert.equal(f.rules.readIncomingDamage('c',r.id).kind,'imposed_stress_overflow');assert.equal(f.rules.readIncomingDeath('c',r.id),null);
 assert.match(root.replies.at(-1).content,/HP marked 1 \(Stress overflow\)/);
 const count=root.sent.length;f.restart();root.client.emit('interactionCreate',x.choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);assert.equal(root.sent.length,count);assert.deepEqual(f.rules.readPcLife('c','pc'),state);
});
test('lethal Stress overflow creates a private owner death request and no automatic death decision',async t=>{
 const x=await fixture(t,{gmMove:'mark_stress',stressMarked:6,hpMarked:5}),{f,root,q}=x;
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);
 const r=f.rules.readGmRollConsequence('c',q),state=f.rules.readPcLife('c','pc'),eligibility=f.rules.readIncomingDeath('c',r.id);
 assert.equal(r.deathChoiceRequired,true);assert.equal(state.defenses.hp.current,6);assert.equal(state.life.status,'active');assert.equal(state.life.deathState,null);
 assert.equal(eligibility.id,r.deathRequestRef);assert.equal(eligibility.status,'awaiting_owner');assert.equal(f.rules.readIncomingDeathChoice('c',r.id),null);
 assert.equal(x.packet.context.committedGmConsequence.deathChoiceRequired,true);assert.match(root.replies.at(-1).content,/Final HP marked\. Review the private death move controls/);
 // Explicit owner slash command uses the existing death workflow.
 const event={id:'death-review-overflow',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},commandName:'vc-player',options:{getSubcommand:()=> 'death-review',getString:()=>r.deathRequestRef},isChatInputCommand:()=>true,deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body)};
 root.client.emit('interactionCreate',event);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.match(root.replies.at(-1).content,/private death controls are available/);
 assert.equal(x.draws,2);assert.equal(f.rules.readIncomingDeathChoice('c',r.id),null);
});

test('a committed Critical clears full Stress and its derived Vulnerable attack modifier',async t=>{
 const x=await fixture(t,{dice:[8,8],stressMarked:6}),{f,root,q}=x;
 assert.deepEqual(root.errors,[]);assert.equal(x.gmCalls,0);assert.equal(x.draws,2);
 assert.equal(f.rules.read('c',q).status,'resolved');assert.equal(f.rules.readPcLife('c','pc').life.stress.current,5);
 const original=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,evasion:12,thresholds:{major:5,severe:10}};return pc;};
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
 f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'after-critical',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'npc',actorId:'pc',availability:'available',expectedRevision:0},f.options);
 const context=createNativeAttackContext({actionStore:f.rules,authorities:f.options,repository:f.conditions});
 assert.equal(context({campaignId:'c',sceneId:'s',requestRef:'later-attack',attacker:f.rules.inspectEncounterNpc('c','s','npc',f.options),target:f.options.readActorSnapshot('c','pc'),range:f.rules.inspectEncounterRange('c','s','npc','pc',f.options),damageType:'physical'}).advantage,false);
});

for(const mode of ['before_draft','gm_commit','transport_commit'])test('cold recovery of committed owner roll: '+mode,async t=>{
 const x=await fixture(t,{gmMove:'mark_stress',interrupt:mode}),{f,root,q,ref}=x;
 assert.equal(x.draws,2);assert.equal(x.calls,0);assert.equal(f.turns.inspectNative('c',ref),null);
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,mode==='before_draft'?1:0);
 assert.ok(root.errors.length);
 const count=root.sent.length;root.errors.length=0;f.restart();root.client.emit('interactionCreate',x.choice);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);assert.equal(x.gmCalls,1);assert.equal(x.calls,1);
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,1);assert.equal(f.rules.fear.readPool('c').amount,6);assert.equal(f.rules.read('c',q).status,'resolved');
 assert.equal(f.turns.inspectNative('c',ref).status,'published');assert.equal(root.sent.length,count+1);
 f.restart();root.client.emit('interactionCreate',x.choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);assert.equal(x.gmCalls,1);assert.equal(x.calls,1);assert.equal(root.sent.length,count+1);
});

function reconcileEvent(x,id,over={}){
 const {root,q}=x;
 return {id,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:30000,isChatInputCommand:()=>true,commandName:'vc-roll',options:{getSubcommand:()=> 'reconcile',getString:()=>q},deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body),...over};
}
for(const mode of ['before_metacurrency','before_intrinsic','transport_commit'])test('explicit owner roll recovery after '+mode,async t=>{
 const x=await fixture(t,{gmMove:'mark_stress',interrupt:mode}),{f,root,q,ref}=x;
 assert.equal(x.draws,2);assert.equal(x.calls,0);assert.ok(root.errors.length);
 assert.equal(f.rules.fear.readPool('c').amount,mode==='before_metacurrency'?5:6);
 assert.equal(!!f.rules.readFeatureConditionConsequence('c',q),mode==='transport_commit');
 const count=root.sent.length;root.errors.length=0;f.restart();
 if(mode==='before_metacurrency')f.turns.claim({campaignId:'c',sourceRef:'independent-scene-claim',sourceRevision:'1',sceneId:'another-scene'});
 const e=reconcileEvent(x,'owner-reconcile');root.client.emit('interactionCreate',e);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);assert.equal(x.gmCalls,1);assert.equal(x.calls,1);
 assert.equal(f.rules.fear.readPool('c').amount,6);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,1);
 assert.equal(f.rules.read('c',q).status,'resolved');assert.equal(f.turns.inspectNative('c',ref).status,'published');assert.equal(root.sent.length,count+1);
 assert.match(root.replies.at(-1).content,/Saved roll: Hope die 1 \| Fear die 3/);assert.match(root.replies.at(-1).content,/No dice were redrawn/);
 const replies=root.replies.length;f.restart();root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(root.replies.length,replies);
 root.client.emit('interactionCreate',reconcileEvent(x,'second-owner-reconcile'));await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);assert.equal(x.gmCalls,1);assert.equal(x.calls,1);assert.equal(root.sent.length,count+1);
});
test('recovery is not a roll declaration and rejects another owner or changed live private audience',async t=>{
 const x=await fixture(t,{interrupt:'skip_choice'}),{f,root,q}=x;
 const count=root.sent.length;root.client.emit('interactionCreate',reconcileEvent(x,'unrolled-recovery'));await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.match(root.replies.at(-1).content,/No recoverable recorded roll/);assert.equal(x.draws,0);assert.equal(f.rules.rolls.readDiceAttempt('c',q),null);
 root.client.emit('interactionCreate',reconcileEvent(x,'wrong-owner',{user:{id:'v',bot:false}}));await root.root.drain();assert.ok(root.errors.length);assert.equal(x.draws,0);
 root.errors.length=0;root.members.set('v',{...root.members.get('u'),id:'v'});root.guild.memberCount=3;
 root.client.emit('interactionCreate',reconcileEvent(x,'widened-audience'));await root.root.drain();assert.ok(root.errors.length);assert.equal(x.draws,0);assert.equal(root.sent.length,count);
});

test('explicit recovery reconciles exact recorded post-roll delivery and closes fiction without a second send',async t=>{
 const x=await fixture(t,{gmMove:'fiction_only',interrupt:'delivery_commit'}),{f,root,q,ref}=x;
 assert.equal(x.draws,2);assert.equal(x.gmCalls,1);assert.equal(x.calls,1);
 assert.equal(f.turns.inspectNative('c',ref).status,'publication_uncertain');assert.equal(f.rules.read('c',q).status,'awaiting_consequence');
 f.turns.claim({campaignId:'c',sourceRef:'independent-after-send',sourceRevision:'1',sceneId:'another-scene'});
 const count=root.sent.length;f.restart();root.client.emit('interactionCreate',reconcileEvent(x,'delivery-reconcile'));await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);assert.equal(x.gmCalls,1);assert.equal(x.calls,1);assert.equal(root.sent.length,count);
 assert.equal(f.turns.inspectNative('c',ref).status,'published');assert.equal(f.rules.read('c',q).status,'resolved');
 assert.equal(f.rules.readGmRollConsequence('c',q).kind,'native_gm_roll_fiction');assert.match(root.replies.at(-1).content,/Native action resolved/);
});

for(const move of ['mark_stress','fiction_only'])test('multiplayer private '+move+' preserves peer resources and unresolved intent',async t=>{
 const x=await fixture(t,{multiplayer:true,gmMove:move}),{f,root,q,ref,peerBefore}=x;
 assert.deepEqual(root.errors,[]);assert.equal(x.gmCalls,1);assert.equal(x.calls,1);assert.equal(x.draws,2);
 const receipt=f.rules.readGmRollConsequence('c',q);assert.equal(receipt.kind,move==='mark_stress'?'native_gm_roll_stress':'native_gm_roll_fiction');assert.equal(receipt.actorId,'pc');
 assert.equal(f.rules.read('c',q).status,'resolved');assert.equal(f.rules.readPcLife('c','pc').life.stress.current,move==='mark_stress'?1:0);
 assert.deepEqual({life:f.rules.readPcLife('c','pc2'),hope:f.rules.readHope('c','pc2'),action:f.rules.read('c',x.peerRequest.id),request:f.rules.rolls.readRequest('c',x.peerRequest.id)},peerBefore);
 assert.equal(f.rules.rolls.readDiceAttempt('c',x.peerRequest.id),null);
 assert.equal(root.sent.length,x.before+1);assert.equal(root.sent.at(-1).channelId,'private');
 assert.ok(!JSON.stringify(x.packet).includes('PEER_PENDING_CANARY'));assert.ok(!JSON.stringify(x.packet).includes('PEER_PRIVATE_CANARY'));assert.ok(!JSON.stringify(x.packet).includes(x.peerRequest.id));
 const memory=root.root.knowledgeStore.candidateRefs('c','s').map(r=>root.root.knowledgeStore.metadata('c',r)).filter(r=>r.origin?.sourceRef===ref);
 assert.equal(memory.length,1);assert.deepEqual(memory[0].recipientIds,['u']);
 const count=root.sent.length;f.restart();root.client.emit('interactionCreate',x.choice);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(x.gmCalls,1);assert.equal(x.calls,1);assert.equal(x.draws,2);assert.equal(root.sent.length,count);
 assert.deepEqual(f.rules.readGmRollConsequence('c',q),receipt);assert.deepEqual(f.rules.read('c',x.peerRequest.id),peerBefore.action);
});
test('multiplayer lethal Stress overflow routes death only to the affected owner',async t=>{
 const x=await fixture(t,{multiplayer:true,gmMove:'mark_stress',stressMarked:6,hpMarked:5}),{f,root,q,peerBefore}=x;
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);const receipt=f.rules.readGmRollConsequence('c',q);
 assert.equal(receipt.deathChoiceRequired,true);assert.equal(f.rules.readPcDefenses('c','pc').hp.current,6);assert.equal(f.rules.read('c',q).status,'resolved');
 const death=f.rules.readIncomingDeath('c',receipt.deathRequestRef.slice('incoming-death:'.length));assert.equal(death.actorId,'pc');assert.equal(death.ownerUserId,'u');
 assert.deepEqual(f.rules.readPcLife('c','pc2'),peerBefore.life);assert.deepEqual(f.rules.read('c',x.peerRequest.id),peerBefore.action);
 assert.match(root.replies.at(-1).content,/Final HP marked\. Review the private death move controls/);assert.equal(root.sent.at(-1).channelId,'private');
});

test('shared target changes invalidate only dependent pending odds before the second owner rolls',async t=>{
 const x=await fixture(t,{multiplayer:true,gmMove:'mark_stress',dice:[9,12]}),{f,root,q,peerBefore,peerRequest}=x;
 assert.deepEqual(root.errors,[]);assert.equal(f.rules.read('c',q).status,'resolved');assert.equal(x.draws,2);
 assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions[0].condition,'Vulnerable');
 assert.equal(peerRequest.advantage,0);
 assert.deepEqual(f.rules.read('c',peerRequest.id),peerBefore.action);
 assert.throws(()=>f.rules.inspectFeatureUseBinding('c',peerRequest.id,f.options),/modifier|term|odds|condition/i);
 const event={...reconcileEvent({...x,q:peerRequest.id},'peer-withdraw',{user:{id:'u2',bot:false},channelId:'private-pc2'}),options:{getSubcommand:()=> 'withdraw',getString:()=>peerRequest.id}};
 root.client.emit('interactionCreate',event);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);assert.equal(f.rules.read('c',peerRequest.id).status,'cancelled');assert.equal(f.rules.rolls.readDiceAttempt('c',peerRequest.id),null);
 assert.deepEqual(f.rules.readPcLife('c','pc2'),peerBefore.life);assert.deepEqual(f.rules.readHope('c','pc2'),peerBefore.hope);
 const fresh=await f.authoredSource('pc2','I cast Jinx again with the new opening.');
 const target=f.rules.describeTargets(fresh,f.options).targets[0];
 const prepared=createFeaturePreparation({actionStore:f.rules,modifiers:f.modifiers,...f.options}).prepare(fresh,'pc2',{...f.locator,target_ref:target.target_ref});
 const next=f.rules.rolls.readRequest('c',prepared.requestRef);assert.notEqual(next.id,peerRequest.id);assert.equal(next.advantage,1);
 assert.equal(f.rules.read('c',next.id).status,'awaiting_notice');assert.equal(x.draws,2);
});

function changeTrait(root,value){
 const original=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,traits:{...pc.data.traits,Instinct:value}};return pc;};
}
test('clicking an obsolete delivered feature roll atomically replaces printed odds and requires a fresh roll choice',async t=>{
 const x=await fixture(t,{interrupt:'skip_choice',dice:[8,8]}),{f,root,q,choice}=x;
 const old=f.rules.rolls.readRequest('c',q),life=f.rules.readPcLife('c','pc'),pool=f.rules.fear.readPool('c'),count=root.sent.length;
 changeTrait(root,3);root.client.emit('interactionCreate',choice);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,0);assert.equal(x.calls,0);assert.equal(x.gmCalls,0);
 const receipt=f.rules.readFeatureRollReplacement('c',q),next=receipt.newRequestRef,r=f.rules.rolls.readRequest('c',next);
 assert.equal(f.rules.read('c',q).status,'cancelled');assert.deepEqual(f.rules.rolls.readRequest('c',q),old);
 assert.equal(r.modifier,3);assert.equal(r.difficulty,old.difficulty);assert.equal(r.sourceRef,old.sourceRef);
 assert.equal(f.rules.read('c',next).status,'awaiting_player_roll');assert.equal(f.rules.inspectGmRollPass('c',next,f.options).status,'ready');
 assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.deepEqual(f.rules.fear.readPool('c'),pool);assert.equal(root.sent.length,count+1);
 const notice=root.sent.at(-1);notice.createdTimestamp=10000;assert.match(notice.content,/Modifier \+3/);
 f.restart();root.client.emit('interactionCreate',reconcileEvent(x,'renewal-recovery'));await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count+1);assert.equal(x.draws,0);
 root.client.emit('interactionCreate',{...choice,id:'old-control-repeat'});await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count+1);assert.equal(x.draws,0);
 root.client.emit('interactionCreate',{...choice,id:'fresh-choice',message:notice,customId:'vk2roll:'+next});await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);assert.equal(x.calls,1);assert.equal(f.rules.read('c',next).status,'resolved');
 assert.equal(f.rules.rolls.readDiceAttempt('c',q),null);assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions.length,1);
});
test('replacement receipt failure rolls back both retirement and new action; a later choice can retry without dice',async t=>{
 const x=await fixture(t,{interrupt:'skip_choice'}),{f,root,q,choice}=x;
 changeTrait(root,3);const old=f.rules.read('c',q),count=root.sent.length,db=new DatabaseSync(join(root.directory,'actions.sqlite'));
 try{
  db.exec("CREATE TRIGGER fault_feature_replacement BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='native_feature_roll_replacement' BEGIN SELECT RAISE(ABORT,'replacement fault'); END;");
  root.client.emit('interactionCreate',choice);await root.root.drain();assert.ok(root.errors.length);
  assert.deepEqual(f.rules.read('c',q),old);assert.equal(f.rules.readFeatureRollReplacement('c',q),null);
  assert.equal(f.rules.pendingRollMetadata('c','u','s','pc').length,1);assert.equal(root.sent.length,count);assert.equal(x.draws,0);
 }finally{db.exec('DROP TRIGGER fault_feature_replacement');db.close();}
 f.restart();root.errors.length=0;root.client.emit('interactionCreate',{...choice,id:'renewal-retry'});await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(f.rules.read('c',q).status,'cancelled');assert.equal(root.sent.length,count+1);assert.equal(x.draws,0);
});

test('replacement notice and GM pass recover after a committed replacement with no repeated send or inference',async t=>{
 const x=await fixture(t,{interrupt:'skip_choice',dice:[8,8]}),{f,root,q,choice}=x;
 changeTrait(root,3);const count=root.sent.length,db=new DatabaseSync(join(root.directory,'actions.sqlite'));
 try{
  db.exec("CREATE TRIGGER fault_replacement_pass BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='native_gm_roll_pass' BEGIN SELECT RAISE(ABORT,'replacement pass fault'); END;");
  root.client.emit('interactionCreate',choice);await root.root.drain();assert.ok(root.errors.length);
  const receipt=f.rules.readFeatureRollReplacement('c',q),next=receipt.newRequestRef;
  assert.equal(f.rules.read('c',q).status,'cancelled');assert.equal(f.rules.read('c',next).status,'awaiting_player_roll');
  assert.equal(root.sent.length,count+1);assert.equal(x.draws,0);
  assert.throws(()=>f.rules.inspectGmRollPass('c',next,f.options),/Saved native GM roll arbitration required/);
 }finally{db.exec('DROP TRIGGER fault_replacement_pass');db.close();}
 const receipt=f.rules.readFeatureRollReplacement('c',q),next=receipt.newRequestRef,notice=root.sent.at(-1);notice.createdTimestamp=10000;
 f.restart();root.errors.length=0;root.client.emit('interactionCreate',reconcileEvent(x,'recover-renewal-pass'));await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count+1);assert.equal(x.draws,0);
 assert.equal(f.rules.inspectGmRollPass('c',next,f.options).status,'ready');
 // The new control can itself become obsolete. The original chain stays
 // intact, with the same feature identity and root declaration.
 changeTrait(root,4);root.client.emit('interactionCreate',{...choice,id:'second-renewal',message:notice,customId:'vk2roll:'+next});await root.root.drain();
 assert.deepEqual(root.errors,[]);const successor=f.rules.readFeatureRollReplacement('c',next),last=successor.newRequestRef;
 assert.equal(successor.rootRequestRef,q);assert.equal(successor.depth,2);assert.deepEqual(f.rules.readFeatureRollReplacement('c',q),receipt);
 assert.equal(f.rules.read('c',next).status,'cancelled');assert.equal(f.rules.rolls.readRequest('c',last).modifier,4);
 assert.equal(root.sent.length,count+2);assert.equal(x.draws,0);
 const finalNotice=root.sent.at(-1);finalNotice.createdTimestamp=10000;
 root.client.emit('interactionCreate',{...choice,id:'confirmed-latest',message:finalNotice,customId:'vk2roll:'+last});await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);assert.equal(x.calls,1);assert.equal(f.rules.read('c',last).status,'resolved');
});
test('changed stakes renewal cannot use altered delivered notice or a widened private audience',async t=>{
 const x=await fixture(t,{interrupt:'skip_choice'}),{f,root,q,choice}=x;
 changeTrait(root,3);const count=root.sent.length,original=choice.message.content;
 choice.message.content='Altered notice';
 root.client.emit('interactionCreate',choice);await root.root.drain();assert.ok(root.errors.length);
 assert.equal(f.rules.readFeatureRollReplacement('c',q),null);assert.equal(x.draws,0);assert.equal(root.sent.length,count);
 choice.message.content=original;root.errors.length=0;
 root.members.set('v',{...root.members.get('u'),id:'v'});root.guild.memberCount=3;
 root.client.emit('interactionCreate',{...choice,id:'widened-renewal'});await root.root.drain();assert.ok(root.errors.length);
 assert.equal(f.rules.read('c',q).status,'awaiting_player_roll');assert.equal(f.rules.readFeatureRollReplacement('c',q),null);assert.equal(x.draws,0);assert.equal(root.sent.length,count);
});


// SRD pp. 48, 51: odds changes never silently remove or duplicate declared
// Close movement; only the latest owner-confirmed roll can move.
test('bundled Spellcast renewal preserves movement across two replacements and restart',async t=>{
 const x=await fixture(t,{interrupt:'skip_choice',dice:[8,8],movement:true}),{f,root,q,choice}=x;
 const original=f.rules.readFeatureUseBinding('c',q).input.movement;
 assert.ok(original);let ref=q,notice=choice.message;
 for(const trait of [3,4]){
  changeTrait(root,trait);root.client.emit('interactionCreate',{...choice,id:'move-renew-'+trait,message:notice,customId:'vk2roll:'+ref});await root.root.drain();
  assert.deepEqual(root.errors,[]);
  const successor=f.rules.readFeatureRollReplacement('c',ref);
  assert.equal(f.rules.read('c',ref).status,'cancelled');
  assert.equal(f.rules.rolls.readDiceAttempt('c',ref),null);
  ref=successor.newRequestRef;
  assert.deepEqual(f.rules.readFeatureUseBinding('c',ref).input.movement,original);
  assert.equal(x.draws,0);
  assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Close');
  notice=root.sent.at(-1);notice.createdTimestamp=10000;
  f.restart();
 }
 root.client.emit('interactionCreate',{...choice,id:'move-renew-final',message:notice,customId:'vk2roll:'+ref});await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);
 const result=f.rules.readFeatureConditionConsequence('c',ref);assert.ok(result.movementRef);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Far');
 f.restart();assert.deepEqual(f.rules.readFeatureConditionConsequence('c',ref),result);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Far');
});
