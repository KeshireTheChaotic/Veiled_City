import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {readDeliveredNarrative} from '../../src/v2/publication-memory.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const peer={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Other Owner',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};

// P1-02-D: outside any PC roll, the GM may spend one Fear so that a visible
// independent NPC takes the spotlight and moves one range band.
async function exercise(t,{answer,fear=5,faces=[],multiplayer=false,profileRef,initialRange='Close',availability='available',near=false,stressMarked=0,exit=false}={}){
 const f=await nativeFeatureUseFixture(t,{armorMarked:0,profileRef,initialRange,stressMarked,...(multiplayer?{extraPc:peer,pairwiseRanges:[{first:'pc2',second:'npc',band:'Very Close'}]}:{})}),root=f.f,original=root.repository.getCharacter;
 // An attackable sheet: the fixture default has no Evasion or damage thresholds.
 root.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,evasion:12,thresholds:{major:5,severe:10}};return pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
 if(near){
  const range=f.rules.inspectEncounterRange('c','s','pc','npc',f.options);
  f.rules.commitNpcSpotlightMovement({campaignId:'c',id:'setup-nearby-attacker',sceneId:'s',npcId:'npc',actorId:'pc',band:'Very Close',expectedRangeHash:hash(range),gmSourceRef:gm.id,gmSourceRevision:gm.revision},f.options);
 }
 // Drain Fear through real spotlight commits when the case needs an empty pool.
 for(let i=0;i<5-fear;i++){const r=f.rules.inspectEncounterRange('c','s','pc','npc',f.options);f.rules.commitNpcSpotlightMovement({campaignId:'c',id:'drain-'+i,sceneId:'s',npcId:'npc',actorId:'pc',band:r.band==='Close'?'Very Close':'Close',expectedRangeHash:hash(r),gmSourceRef:gm.id,gmSourceRevision:gm.revision},f.options);}
 f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'spotlight-access',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'npc',actorId:'pc',availability,expectedRevision:0},f.options);
 let calls=0,packet=null;
 root.rootOptions.nativeFeatureRollsEnabled=true;const draws=[];root.rootOptions.rng=()=>{if(draws.length>=faces.length)throw Error('no dice');draws.push(faces[draws.length]);return draws.at(-1);};
 root.rootOptions.provider={async generate(p){
  const c=p.context;
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='native_intent_adjudication')return {text:JSON.stringify({decision:'none',option:null,declaration:null,distance:null,bands:[]})};
  if(c.purpose==='npc_spotlight'){calls++;packet=c;return {text:typeof answer==='function'?answer(c):JSON.stringify({move:answer})};}
  if(exit){
   const claim='The tall figure eyes the clear road leading beyond the conflict.';
   if(!p.history?.length)return {toolCalls:[{id:'exit-opportunity',name:'knowledge_propose',arguments:{source_ref:c.source_ref,kind:'observation',claim}}]};
   return {text:claim,materialClaims:[]};
  }
  return {text:'The tall figure studies you from beside the door.',materialClaims:[]};
 }};
 f.restart();
 const say=async source=>{const origin=f.options.sourceAuthority.eventForReference(source.id);root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();};
 const before=f.rules.inspectEncounterRange('c','s','pc','npc',f.options),poolBefore=f.rules.fear.readPool('c').amount,sentBefore=root.sent.length;
 const source=await f.authoredSource('pc','I keep my eyes on the figure.');
 await say(source);assert.deepEqual(root.errors,[]);
 return {f,root,source,say,before,poolBefore,sentBefore,draws,calls:()=>calls,packet:()=>packet};
}
test('GM spends one Fear so a visible NPC moves one band closer, with a recipient-safe notice and stale access',async t=>{
 const {f,root,source,say,before,poolBefore,sentBefore,calls,packet}=await exercise(t,{answer:'move:npc:Very Close'});
 assert.equal(calls(),1);const p=packet();assert.equal(p.visibility,'gm_private');
 assert.deepEqual(p.options,['pass','reposition:npc:Melee','move:npc:Very Close','move:npc:Far','reposition:npc:Very Far','attack:npc','approach:npc:Very Close']);assert.equal(p.npcs[0].standardAttack,'Compact Pistol — Close — 1d6+2 physical');assert.equal(p.npcs[0].range,'Close');assert.equal(p.fear.available,5);
 const after=f.rules.inspectEncounterRange('c','s','pc','npc',f.options);assert.equal(before.band,'Close');assert.equal(after.band,'Very Close');assert.equal(after.authority,'native_npc_spotlight_movement');
 assert.equal(f.rules.fear.readPool('c').amount,poolBefore-1,'exactly one Fear spent');
 const notice=root.sent.slice(sentBefore).find(m=>/spends 1 Fear/.test(m.content??''));assert.ok(notice);
 assert.equal(notice.content,'The GM spends 1 Fear. "A tall figure waits beside the door." moves closer to you, now at Very Close range.');
 assert.doesNotMatch(JSON.stringify(root.sent),/PRIVATE_NPC_CANARY/);
 assert.throws(()=>f.rules.inspectEncounterAttackAccess('c','s','npc','pc',f.options),/Current directional native attack access/,'range change makes access stale');
 // Replay of the same delivered turn never spends or announces again.
 const sent=root.sent.length;f.restart();await say(source);assert.deepEqual(root.errors,[]);
 assert.equal(calls(),1);assert.equal(f.rules.fear.readPool('c').amount,poolBefore-1);assert.equal(root.sent.length,sent);
});
test('one NPC move updates both tracked owner distances while publishing only the initiating owner projection',async t=>{
 const {f,root,poolBefore,packet}=await exercise(t,{multiplayer:true,answer:c=>{
  assert.deepEqual(c.npcs[0].otherRanges,[{actorId:'pc2',band:'Very Close'}]);
  return JSON.stringify({move:'move:npc:Very Close',distance:'Very Close',bands:[{actorId:'pc2',band:'Close'}]});
 }});
 assert.equal(packet().visibility,'gm_private');
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Very Close');
 assert.equal(f.rules.inspectEncounterRange('c','s','pc2','npc',f.options).band,'Close');
 assert.equal(f.rules.fear.readPool('c').amount,poolBefore-1);
 const notice=root.sent.find(m=>/spends 1 Fear/.test(m.content??''));
 assert.match(notice.content,/now at Very Close range/);
 assert.doesNotMatch(notice.content,/pc2|Other Owner/);
});
test('an incomplete multi-observer move holds both distances and Fear',async t=>{
 const {f,poolBefore,before,calls}=await exercise(t,{multiplayer:true,answer:'move:npc:Very Close'});
 assert.equal(calls(),1);
 assert.deepEqual(f.rules.inspectEncounterRange('c','s','pc','npc',f.options),before);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc2','npc',f.options).band,'Very Close');
 assert.equal(f.rules.fear.readPool('c').amount,poolBefore);
});
test('an explicit travel declaration lets a separate NPC spotlight move across several range bands',async t=>{
 const {f,root,poolBefore,packet}=await exercise(t,{answer:()=>JSON.stringify({move:'reposition:npc:Melee',distance:'Close',bands:[]})});
 assert.ok(packet().options.includes('reposition:npc:Melee'));
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Melee');
 assert.equal(f.rules.fear.readPool('c').amount,poolBefore-1);
 assert.ok(root.sent.some(m=>/now at Melee range/.test(m.content??'')));
});
test('GM pass spends nothing, moves nothing and sends no notice',async t=>{
 const {f,root,before,poolBefore,sentBefore,calls}=await exercise(t,{answer:'pass'});
 assert.equal(calls(),1);assert.deepEqual(f.rules.inspectEncounterRange('c','s','pc','npc',f.options),before);assert.equal(f.rules.fear.readPool('c').amount,poolBefore);
 assert.ok(!root.sent.slice(sentBefore).some(m=>/Fear/.test(m.content??'')));
});
test('an unlisted or malformed selection is a pass',async t=>{
 for(const answer of ['move:npc:Melee','reposition:npc:Melee',()=>'not json']){
  const {f,poolBefore,before,calls}=await exercise(t,{answer});
  assert.equal(calls(),1);assert.deepEqual(f.rules.inspectEncounterRange('c','s','pc','npc',f.options),before);assert.equal(f.rules.fear.readPool('c').amount,poolBefore);
 }
});
test('no unreserved Fear means no spotlight inference',async t=>{
 const {calls}=await exercise(t,{answer:'move:npc:Far',fear:0});assert.equal(calls(),0);
});
test('a source-qualified standard attack uses the same private defense route for a second stat block',async t=>{
 const {f,source,packet,draws,poolBefore}=await exercise(t,{profileRef:'adversary:ritual-enforcement-team',answer:'attack:npc'});
 const revision=readDeliveredNarrative(f.turns,'c',source.id).revision;
 const q='npc-spotlight-attack:'+hash(['c',source.id,revision,'npc']);
 assert.equal(packet().npcs[0].standardAttack,'Coordinated Fire — Far — 2d8+3 physical');
 assert.equal(f.rules.fear.read('c',q).incoming.terms.damageExpression,'2d8+3');
 assert.equal(f.rules.fear.readPool('c').amount,poolBefore);
 assert.equal(f.rules.fear.readPool('c').reserved,1);
 assert.deepEqual(draws,[]);
});
test('unqualified automatic attack effects prevent offering the standard attack or reserving Fear',async t=>{
 const {f,source,packet,draws,poolBefore}=await exercise(t,{profileRef:'adversary:wraith-pack',answer:'attack:npc'});
 const revision=readDeliveredNarrative(f.turns,'c',source.id).revision;
 const q='npc-spotlight-attack:'+hash(['c',source.id,revision,'npc']);
 assert.ok(!packet().options.includes('attack:npc'));
 assert.equal(f.rules.readNpcSpotlightAnchor('c',q),null);
 assert.equal(f.rules.fear.readPool('c').amount,poolBefore);
 assert.equal(f.rules.fear.readPool('c').reserved,0);
 assert.deepEqual(draws,[]);
});
test('a source-pinned conditional damage bonus uses current native Vulnerable evidence',async t=>{
 for(const [stressMarked,damage,advantage] of [[0,'4d12+12',false],[6,'4d12+14',true]]){
  const {f,source,draws}=await exercise(t,{profileRef:'adversary:pale-court-executioner',near:true,stressMarked,answer:'attack:npc'});
  const revision=readDeliveredNarrative(f.turns,'c',source.id).revision;
  const q='npc-spotlight-attack:'+hash(['c',source.id,revision,'npc']);
  const terms=f.rules.fear.read('c',q).incoming.terms;
  assert.equal(terms.damageExpression,damage);
  assert.equal(terms.advantage,advantage);
  assert.deepEqual(draws,[]);
 }
});
test('native commit refuses a two-band jump and a stale range, and is idempotent',async t=>{
 const f=await nativeFeatureUseFixture(t),gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
 const range=f.rules.inspectEncounterRange('c','s','pc','npc',f.options),base={campaignId:'c',id:'direct',sceneId:'s',npcId:'npc',actorId:'pc',band:'Very Close',expectedRangeHash:hash(range),gmSourceRef:gm.id,gmSourceRevision:gm.revision};
 assert.throws(()=>f.rules.commitNpcSpotlightMovement({...base,band:'Melee'},f.options),/one-band/);
 assert.throws(()=>f.rules.commitNpcSpotlightMovement({...base,expectedRangeHash:'0'.repeat(64)},f.options),/one-band/);
 const row=f.rules.commitNpcSpotlightMovement(base,f.options);assert.equal(row.cost.fear,1);assert.equal(row.spotlight.actorId,'npc');
 assert.deepEqual(f.rules.commitNpcSpotlightMovement(base,f.options),row,'idempotent');
 assert.throws(()=>f.rules.commitNpcSpotlightMovement({...base,id:'other'},f.options),/one-band/,'old range hash is stale after the move');
});
test('an ancestry-qualified NPC condition holds spotlight movement and Fear before and during commit',async t=>{
 const f=await nativeFeatureUseFixture(t),gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
 const range=f.rules.inspectEncounterRange('c','s','pc','npc',f.options),input={campaignId:'c',id:'restrained-move',sceneId:'s',npcId:'npc',actorId:'pc',band:'Very Close',expectedRangeHash:hash(range),gmSourceRef:gm.id,gmSourceRevision:gm.revision};
 const before=f.rules.fear.readPool('c');
 const restrain={record_key:'accepted-condition',actor_key:'npc',status:'active',data:{target:{kind:'npc',key:'npc'},cause:{condition:'Restrained'}}};
 const window=active=>({family:'native_mixed_condition',complete:true,refs:active?[restrain.record_key]:[],conditions:active?[restrain]:[]});
 assert.throws(()=>f.rules.previewNpcSpotlightMovement(input,{...f.options,readHistoricalNpcConditionWindow:()=>window(true)}),/RESTRAINED/);
 let reads=0;
 assert.throws(()=>f.rules.commitNpcSpotlightMovement(input,{...f.options,readHistoricalNpcConditionWindow:()=>window(++reads>1)}),/RESTRAINED/);
 assert.equal(f.rules.readNpcSpotlightMovement('c',input.id),null);
 assert.deepEqual(f.rules.fear.readPool('c'),before);
 assert.deepEqual(f.rules.inspectEncounterRange('c','s','pc','npc',f.options),range);
});
for(const [initialRange,title] of [['Close','GM spends one Fear on a standard attack after owner defense review'],['Far','NPC moves into range and attacks in one spotlight with one Fear'],['Very Close','NPC backs away within its attack range in one spotlight with one Fear']])test(title,async t=>{
 const approach=initialRange!=='Close';
 const answer=approach?()=>JSON.stringify({move:'approach:npc:Close',distance:'Close',bands:[{actorId:'pc2',band:'Very Close'}]}):'attack:npc';
 const {f,root,source,say,poolBefore,draws,calls,packet}=await exercise(t,{answer,faces:[20,6],initialRange,multiplayer:approach});
 assert.equal(calls(),1);
 const q='npc-spotlight-attack:'+hash(['c',source.id,readDeliveredNarrative(f.turns,'c',source.id).revision,'npc']),anchor=f.rules.readNpcSpotlightAnchor('c',q);
 assert.equal(anchor.actorId,'pc');assert.equal(anchor.npcId,'npc');assert.equal(anchor.sourceRef,source.id);
 assert.deepEqual(f.rules.readFearPressureCauses('c'),[]);
 assert.equal(f.rules.fear.read('c',q).status,'announced');assert.equal(f.rules.fear.readPool('c').reserved,1);assert.equal(f.rules.fear.readPool('c').amount,poolBefore);assert.deepEqual(draws,[]);
 const notice=approach?'The GM spends 1 Fear: an NPC moves to Close range and takes the spotlight to attack you. Review your defenses below before the GM rolls.':'The GM spends 1 Fear: an NPC takes the spotlight to attack you. Review your defenses below before the GM rolls.';
 assert.ok(root.sent.some(m=>m.content===notice));
 if(approach){
  assert.ok(packet().options.includes('approach:npc:Close'));
  assert.equal(packet().options.includes('attack:npc'),initialRange==='Very Close');
  const movement=f.rules.readNpcSpotlightMovement('c',q);
  assert.equal(movement.attackRef,q);assert.equal(movement.cost.fear,0);assert.equal(movement.spotlight.count,1);
  assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Close');
  assert.equal(f.rules.inspectEncounterRange('c','s','pc2','npc',f.options).band,'Very Close');
  assert.equal(f.rules.inspectEncounterAttackAccess('c','s','npc','pc',f.options).revision,2);
  const sent=root.sent.length;f.restart();await say(source);
  assert.deepEqual(root.errors,[]);assert.equal(calls(),1);assert.equal(root.sent.length,sent);
  assert.equal(f.rules.fear.readPool('c').reserved,1);
  assert.deepEqual(f.rules.readNpcSpotlightMovement('c',q),movement);
 }
 assert.ok(f.rules.readOwnerSpotlightBusy('c','pc'),'a pending spotlight attack blocks further spotlight moves');
 const emit=async e=>{root.client.emit('interactionCreate',e);await root.root.drain();};
 const component=(message,customId,id)=>{message.createdTimestamp=Date.now()-1000;return {id,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message,customId,isButton:()=>true,createdTimestamp:Date.now(),deferReply:async b=>root.replies.push({defer:b}),editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)};};
 const press=async(decision,id)=>{const m=root.sent.at(-1),button=m.components?.[0].components.find(b=>b.custom_id.endsWith(':'+decision));assert.ok(button,decision);await emit(component(m,button.custom_id,id));};
 const hp=f.rules.readPcDefenses('c','pc').hp.current;
 await press('review','spotlight-review');assert.deepEqual(root.errors,[]);assert.deepEqual(draws,[]);
 await press('confirm','spotlight-confirm');assert.deepEqual(root.errors,[]);assert.deepEqual(draws,[20,6]);assert.equal(f.rules.fear.read('c',q).status,'executing');
 assert.equal(f.rules.fear.readPool('c').amount,poolBefore-1,'the reserved Fear is spent with the attack roll');
 await press('noarmor','spotlight-no-armor');assert.deepEqual(root.errors,[]);
 assert.equal(f.rules.fear.read('c',q).status,'completed');assert.ok(f.rules.readPcDefenses('c','pc').hp.current>hp);
 const cause=f.rules.readFearPressureCauses('c');assert.equal(cause.length,1);assert.equal(cause[0].kind,'fear_attack');assert.equal(cause[0].consequence.kind,'npc_attack');assert.equal(cause[0].consequence.hit,true);
 assert.match(root.replies.at(-1).content,/The attack is resolved/);
 assert.equal(f.rules.fear.readPool('c').reserved,0);assert.equal(f.rules.readOwnerSpotlightBusy('c','pc'),false);
 assert.doesNotMatch(JSON.stringify(root.sent),/PRIVATE_NPC_CANARY/);
});
test('NPC approach preview and rejected choices do not change movement, directional access or Fear',async t=>{
 for(const spec of [{distance:'Far',availability:'available'},{distance:'Close',availability:'unavailable'}]){
  const {distance,availability}=spec;
  const {f,source,before,poolBefore,packet,draws}=await exercise(t,{initialRange:'Far',availability,answer:()=>JSON.stringify({move:'approach:npc:Close',distance,bands:[]})});
  assert.equal(packet().options.includes('approach:npc:Close'),availability==='available');
  const q='npc-spotlight-attack:'+hash(['c',source.id,readDeliveredNarrative(f.turns,'c',source.id).revision,'npc']);
  assert.deepEqual(f.rules.inspectEncounterRange('c','s','pc','npc',f.options),before);
  assert.equal(f.rules.inspectEncounterAttackAccess('c','s','npc','pc',f.options).revision,1);
  assert.equal(f.rules.readNpcSpotlightMovement('c',q),null);
  assert.equal(f.rules.readNpcSpotlightAnchor('c',q),null);
  assert.equal(f.rules.fear.read('c',q),null);
  assert.equal(f.rules.fear.readPool('c').amount,poolBefore);
  assert.deepEqual(draws,[]);
 }
});

test('P1-03-D an independent NPC withdraws through an exact delivered exit using existing movement and Fear; re-entry has fresh ranges and sight',async t=>{
 const {f,root,source,say,poolBefore,sentBefore,draws,packet}=await exercise(t,{near:true,exit:true,answer:()=>JSON.stringify({move:'withdraw:npc',distance:'Very Far',bands:[]})});
 assert.ok(packet().options.includes('withdraw:npc'),JSON.stringify(packet()));
 const before=f.rules.readEncounterOpening('c','s','1'),withdrawn=f.rules.readEncounterRoster('c','s','1');
 assert.equal(withdrawn.revision,2);assert.deepEqual(withdrawn.withdrawn,['npc']);assert.deepEqual(withdrawn.actorIds,['pc']);assert.deepEqual(withdrawn.ranges,[]);
 assert.equal(f.rules.fear.readPool('c').amount,poolBefore-1);assert.deepEqual(draws,[]);
 assert.ok(root.sent.slice(sentBefore).some(m=>/withdraws beyond the bounds of the conflict/.test(m.content??'')));
 assert.throws(()=>f.rules.inspectEncounterRange('c','s','pc','npc',f.options),/participants/);
 assert.throws(()=>f.rules.inspectTarget(source,f.contact.targetRef,f.options),/observed target/);
 const oldContact=f.rules.readTargetingHead('c','s','1','pc','npc'),oldAccess=f.rules.readEncounterAttackAccessHead('c','s','1','npc','pc'),resources=f.rules.readNpcArrivalStatus('c','npc');
 const sent=root.sent.length;f.restart();await say(source);
 assert.deepEqual(f.rules.readEncounterRoster('c','s','1'),withdrawn);assert.equal(root.sent.length,sent);assert.equal(f.rules.fear.readPool('c').amount,poolBefore-1);
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
 const profile=before.npcs[0],input={campaignId:'c',id:'return-after-withdrawal',sceneId:'s',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:2,npcs:[{actorId:'npc',profileRef:profile.profileRef,profileHash:profile.profileHash}],ranges:[{first:'pc',second:'npc',band:'Far'}]};
 const reentry=f.rules.extendEncounter(input,{...f.options,sourceAuthority:f.options.gmSourceAuthority});
 assert.equal(reentry.npcs[0].admissionRef,reentry.id);assert.equal(reentry.ranges[0].generation,reentry.id);
 assert.deepEqual(f.rules.readEncounterOpening('c','s','1'),before);assert.deepEqual(f.rules.readNpcArrivalStatus('c','npc'),resources);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Far');assert.throws(()=>f.rules.inspectTarget(source,oldContact.targetRef,f.options),/admission perception/);
 assert.throws(()=>f.rules.inspectEncounterAttackAccess('c','s','npc','pc',f.options),/directional native attack access/);
 assert.deepEqual(f.rules.readEncounterAttackAccessHead('c','s','1','npc','pc'),oldAccess);
 // Fresh sight is independently recorded for the new admission, not revived
 // by the old head or an earlier range receipt. Historical label is a fixture
 // description; runtime admission requires a fresh delivered contact.
 const head=f.rules.recordTargeting({...oldContact.request,id:'return-contact',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:oldContact.revision},f.options);
 assert.equal(head.admissionRef,reentry.id);assert.notEqual(head.targetRef,oldContact.targetRef);assert.equal(f.rules.inspectTarget(source,head.targetRef,f.options).targetActorId,'npc');
 const range=f.rules.inspectEncounterRange('c','s','pc','npc',f.options);
 f.rules.commitNpcSpotlightMovement({campaignId:'c',id:'move-after-return',sceneId:'s',npcId:'npc',actorId:'pc',band:'Close',expectedRangeHash:hash(range),gmSourceRef:gm.id,gmSourceRevision:gm.revision},f.options);
 f.restart();assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Close');
});

test('P1-03-D withdrawal cannot be chosen without a delivered exit or incomplete peer terms',async t=>{
 const a=await exercise(t,{answer:()=>JSON.stringify({move:'withdraw:npc',distance:'Very Far',bands:[]})});
 assert.ok(!a.packet().options.includes('withdraw:npc'));assert.equal(a.f.rules.fear.readPool('c').amount,a.poolBefore);
 const b=await exercise(t,{exit:true,multiplayer:true,answer:()=>JSON.stringify({move:'withdraw:npc',distance:'Very Far',bands:[]})});
 assert.ok(b.packet().options.includes('withdraw:npc'));assert.equal(b.f.rules.fear.readPool('c').amount,b.poolBefore);
 assert.ok(b.f.rules.readEncounterRoster('c','s','1').actorIds.includes('npc'));
});

test('P1-03-D delivered affirmative return re-admits the withdrawn NPC through the encounter director',async t=>{
 const {f,root,say}=await exercise(t,{exit:true,answer:()=>JSON.stringify({move:'withdraw:npc',distance:'Very Far',bands:[]})});
 const previous=f.rules.readEncounterRoster('c','s','1'),old=f.rules.readTargetingHead('c','s','1','pc','npc'),profile=f.rules.readEncounterOpening('c','s','1').npcs[0],life=f.rules.readNpcArrivalStatus('c','npc');
 let quote='You remember the tall figure.',nominate=false,admit=false,packet=null;
 root.rootOptions.provider={async generate(p){
  const c=p.context;
  if(c.purpose==='encounter_adjudication'){packet=c;return {text:JSON.stringify(admit?{npcs:[{actorId:'npc',profileRef:profile.profileRef}],ranges:[{first:'pc',second:'npc',band:'Far'}],contacts:[{actorId:'npc',label:quote}]}:{npcs:[],ranges:[],contacts:[]})};}
  if(c.purpose==='native_intent_adjudication')return {text:JSON.stringify({decision:'none',option:null,declaration:null,distance:null,bands:[]})};
  if(c.purpose==='npc_spotlight')return {text:JSON.stringify({move:'pass'})};
  if(nominate&&!p.history?.length)return {toolCalls:[{id:'return-evidence',name:'knowledge_propose',arguments:{source_ref:c.source_ref,kind:'observation',claim:quote}}]};
  return {text:quote,materialClaims:[]};
 }};
 f.restart();
 await say(await f.authoredSource('pc','I recall the tall figure.'));
 assert.deepEqual(f.rules.readEncounterRoster('c','s','1'),previous);
 assert.equal(packet,null);
 quote='The tall figure returns along the road and stops at Far range.';nominate=true;admit=true;
 const source=await f.authoredSource('pc','I watch the road.');await say(source);
 assert.deepEqual(root.errors,[]);assert.deepEqual(packet.candidateReturns,[{actorId:'npc',excerpts:[quote]}]);
 const roster=f.rules.readEncounterRoster('c','s','1'),contact=f.rules.readTargetingHead('c','s','1','pc','npc');
 assert.equal(roster.revision,previous.revision+1);assert.equal(contact.admissionRef,roster.npcs[0].admissionRef);assert.notEqual(contact.targetRef,old.targetRef);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Far');assert.deepEqual(f.rules.readNpcArrivalStatus('c','npc'),life);
 assert.throws(()=>f.rules.inspectTarget(source,old.targetRef,f.options));assert.equal(f.rules.inspectTarget(source,contact.targetRef,f.options).targetActorId,'npc');
});
