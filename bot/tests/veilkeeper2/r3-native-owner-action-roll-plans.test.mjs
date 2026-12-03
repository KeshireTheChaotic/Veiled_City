import {createOwnerRollController} from '../../src/v2/rules/owner-roll-controller.js';
import {createRollActionLifecycle} from '../../src/v2/rules/roll-action-lifecycle.js';
import {openComponentDecisionStore} from '../../src/v2/component-decision-store.js';
import {createDiscordRollNotices} from '../../src/v2/discord-roll-notices.js';
import {createDiscordOwnerRollChoices} from '../../src/v2/discord-owner-roll-choices.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {deliveredReactionConditionFixture} from './helpers/delivered-reaction-condition-fixture.mjs';
import {sheetWeapons} from '../../src/v2/rules/pc-attack.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
function terms(f,s,actorId='pc'){
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
 return {campaignId:'c',sceneId:'s',actorId,sourceRef:s.id,sourceRevision:s.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,resolution:'requires_roll'};
}
const plan=(s,kind,request)=>({declaration:s.text,difficulty:14,trait:'Instinct',stakes:'On success, complete the declared attempt. Otherwise, it remains unresolved and the GM determines the consequence.',effect:{kind,request}});
test('rolled movement plan uses canonical trait and exact prospective range, persists no executable request',async t=>{
 const f=await nativeFeatureUseFixture(t),s=await f.authoredSource('pc','I try to step across the unstable ledge.'),range=f.rules.inspectEncounterRange('c','s','pc','npc',f.options),request={...terms(f,s),distance:'Very Close',updates:[{npcId:'npc',band:'Far',expectedRangeHash:hash(range)}]},input=plan(s,'movement',request);
 const file=join(f.f.directory,'actions.sqlite'),before=readFileSync(file),life=f.rules.readPcLife('c','pc');
 assert.throws(()=>f.rules.commitNativePcMovement(request,f.options),/no-roll adjudication/);
 assert.throws(()=>f.rules.prepareNativeOwnerActionRollPlan({...input,declaration:'I succeed'},f.options),/declaration evidence/);
 assert.throws(()=>f.rules.prepareNativeOwnerActionRollPlan({...input,trait:'Agility'},f.options),/sheet trait/);
 assert.throws(()=>f.rules.prepareNativeOwnerActionRollPlan({...input,difficulty:4},f.options),/Closed owner Action Roll plan/);
 assert.throws(()=>f.rules.prepareNativeOwnerActionRollPlan({...input,difficulty:31},f.options),/Closed owner Action Roll plan/);
 assert.throws(()=>f.rules.prepareNativeOwnerActionRollPlan({...input,effect:{kind:'movement',request:{...request,updates:[{...request.updates[0],expectedRangeHash:'b'.repeat(64)}]}}},f.options),/range revision/);
 assert.deepEqual(readFileSync(file),before);
 const preview=f.rules.previewNativeOwnerActionRollPlan(input,f.options);assert.equal(preview.status,'preview');assert.equal(preview.executionAuthority,false);assert.equal(preview.effectsCommitted,false);assert.deepEqual(readFileSync(file),before);
 const row=f.rules.prepareNativeOwnerActionRollPlan(input,f.options);assert.equal(row.status,'planned');assert.equal(row.prospectiveRequest.modifier,2);assert.equal(row.prospectiveRequest.difficulty,14);assert.equal(row.prospectiveRequest.termProof.trait.name,'Instinct');assert.deepEqual(row.prospectiveRequest.termProof.modifiers,[]);
 assert.equal(f.rules.rolls.readRequest('c',row.prospectiveRequest.id),null);assert.equal(f.rules.read('c',row.prospectiveRequest.id),null);
 assert.throws(()=>f.rules.prepareOwnerRollAction(row.prospectiveRequest,{check(){}}),/no executable consequence route/);
 assert.throws(()=>f.rules.rolls.createRequest(row.prospectiveRequest,{check(){}}),/no executable consequence route/);
 assert.throws(()=>f.rules.prepareNativeOwnerActionRollPlan({...input,difficulty:15},f.options),/Immutable/);
 assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.deepEqual(f.rules.inspectEncounterRange('c','s','pc','npc',f.options),range);
 f.restart();assert.deepEqual(f.rules.readNativeOwnerActionRollPlan('c',s.id),row);assert.deepEqual(f.rules.inspectNativeOwnerActionRollPlan('c',s.id,f.options),row);
 const later=await f.authoredSource('pc','I step to the safe ledge.'),move={...terms(f,later),resolution:'resolved_no_roll',distance:'Very Close',updates:request.updates};
 f.rules.commitNativePcMovement(move,f.options);assert.throws(()=>f.rules.inspectNativeOwnerActionRollPlan('c',s.id,f.options),/range revision/);
 assert.deepEqual(f.rules.readNativeOwnerActionRollPlan('c',s.id),row);
});
test('rolled condition recovery plan requires delivered owned active condition and does not clear it',async t=>{
 const {f,conditionRef}=await deliveredReactionConditionFixture(t),s=await f.authoredSource('pc','I try to recover my bearings amid the confusion.'),input=plan(s,'condition_recovery',{...terms(f,s),conditionRef}),file=join(f.f.directory,'actions.sqlite'),before=readFileSync(file);
 const peer=await f.authoredSource('pc2','I try to recover their condition.');
 assert.throws(()=>f.rules.prepareNativeOwnerActionRollPlan(plan(peer,'condition_recovery',{...terms(f,peer,'pc2'),conditionRef}),f.options),/owned clearable/);
 assert.throws(()=>f.rules.commitNativePcConditionClear(input.effect.request,f.options),/no-roll adjudication/);
 const preview=f.rules.previewNativeOwnerActionRollPlan(input,f.options);assert.equal(preview.status,'preview');assert.deepEqual(readFileSync(file),before);
 const row=f.rules.prepareNativeOwnerActionRollPlan(input,f.options);assert.equal(row.prospectiveRequest.modifier,2);assert.equal(row.executionAuthority,false);assert.equal(f.rules.readNativePcReactionConditionWindow('c','pc').conditions[0].status,'active');
 const later=await f.authoredSource('pc','I steady myself in the safe alcove.'),clear={...terms(f,later),resolution:'resolved_no_roll',conditionRef};
 f.rules.commitNativePcConditionClear(clear,f.options);assert.throws(()=>f.rules.inspectNativeOwnerActionRollPlan('c',s.id,f.options),/already cleared/);assert.deepEqual(f.rules.readNativeOwnerActionRollPlan('c',s.id),row);
});

async function exercise(t,kind,faces,attack=null){
 const setup=attack??(kind==='condition_recovery'?await deliveredReactionConditionFixture(t):{f:await nativeFeatureUseFixture(t)}),f=setup.f,s=await f.authoredSource('pc',attack?'I fire at the spider in front.':'I attempt the difficult recovery or movement.');
 const range=f.rules.inspectEncounterRange('c','s','pc','npc',f.options),request=attack?{...terms(f,s),npcId:'npc',expectedRangeHash:hash(range),weapon:attack.weapon}:kind==='movement'?{...terms(f,s),distance:'Very Close',updates:[{npcId:'npc',band:'Far',expectedRangeHash:hash(range)}]}:{...terms(f,s),conditionRef:setup.conditionRef};
 const input=plan(s,kind,request);
 if(attack){
  const preview=f.rules.previewPcAttack(request,f.options);
  assert.equal(preview.minionOverflow.eligibleCount,3);
  input.difficulty=preview.difficulty;
 }
 const p=f.rules.prepareNativeOwnerActionRollPlan(input,f.options),q=p.prospectiveRequest.id;
 let choices,controller,draws=0;const decisions=openComponentDecisionStore(),seen=new WeakSet();t.after(()=>{choices?.close();decisions.close();});
 const options=()=>({...f.options,readOwnerRollChoice:id=>choices?.readRecorded(id),rng:()=>faces[draws++]});
 const prepared=f.rules.activateNativeOwnerActionRoll('c',s.id,options());assert.equal(prepared.request.id,q);
 function compose(){
  const ports=f.rules.nativeOwnerActionRollPorts('c',q,options()),notices=createDiscordRollNotices({client:f.f.client,sceneStore:f.f.root.sceneStore,sourceAuthority:f.options.sourceAuthority,rollStore:f.rules.rolls,preparation:ports.preparation});
  choices=createDiscordOwnerRollChoices({client:f.f.client,sceneStore:f.f.root.sceneStore,sourceAuthority:f.options.sourceAuthority,rollStore:f.rules.rolls,preparation:ports.preparation,notices,decisionStore:decisions,clock:()=>30000,wasObserved:e=>seen.has(e),rebindRequest:()=>f.rules.inspectNativeOwnerActionRollBinding('c',q,options())});
  const lifecycle=createRollActionLifecycle({sourceAuthority:f.options.sourceAuthority,preparation:ports.preparation,rollStore:f.rules.rolls,actionStore:f.rules,ownerInspector:ports.ownerInspector});
  controller=createOwnerRollController({actionStore:f.rules,sourceAuthority:f.options.sourceAuthority,preparation:ports.preparation,lifecycle,ownerInspector:ports.ownerInspector,notices,choices,featureOptions:f.options,rng:options().rng});return notices;
 }
 compose();await controller.publish('c',q);f.f.sent.at(-1).createdTimestamp=10000;
 const event={id:'planned-owner-choice',client:f.f.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:20000,isChatInputCommand:()=>true,commandName:'vc-roll',options:{getSubcommand:()=> 'resolve',getString:()=>q}};
 seen.add(event);await assert.rejects(controller.resolve(event),/GM roll arbitration/);const choice=choices.readRecorded(event.id);assert.equal(draws,0);
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));f.rules.recordGmRollPass(gm,{campaignId:'c',requestRef:q},f.options);
 assert.throws(()=>f.rules.rolls.generateOwnerRoll('c',q,{interactionId:choice.interactionId,ownerUserId:'u',bindingHash:choice.bindingHash},{check(){},rng:()=>{draws++;return 12;}}),/observed owner Action Roll choice/);assert.equal(draws,0);
 assert.throws(()=>f.rules.settleNativeOwnerActionRoll('c',q,choice,options()),/recorded owner Action Roll dice/);
 const dice=f.rules.drawNativeOwnerActionRoll('c',q,choice,options());assert.equal(draws,2);assert.equal(dice.hope,faces[0]);assert.equal(dice.fear,faces[1]);
 const beforeLife=f.rules.readPcLife('c','pc'),beforeFear=f.rules.fear.readPool('c');
 choices.close();f.restart();compose();const recoveryBinding={id:event.id,campaignId:'c',sceneId:'s',requestRef:q,actorId:'pc',principal:'u',channelId:'private'};
 const projection=await controller.resumeRecorded(recoveryBinding),receipt=f.rules.readNativeOwnerActionIntrinsic('c',q);assert.equal(projection.consequenceRef,receipt.id);assert.equal(projection.rollRef,dice.id);
 assert.deepEqual(controller.recoverCommitted(recoveryBinding).result,projection);
 const success=faces[0]===faces[1]||faces[0]+faces[1]+2>=input.difficulty,duality=faces[0]===faces[1]?'Critical':faces[0]>faces[1]?'Hope':'Fear';
 assert.equal(receipt.result.success,success);assert.equal(receipt.result.duality,duality);
 assert.equal(receipt.allActionConsequencesCommitted,success&&duality!=='Fear');
 assert.equal(f.rules.read('c',q).status,receipt.allActionConsequencesCommitted?'resolved':'awaiting_consequence');
 assert.equal(f.rules.readHope('c','pc').hope,Math.min(beforeLife.hope.cap,beforeLife.hope.hope+Number(duality!=='Fear')));
 assert.equal(f.rules.fear.readPool('c').amount,Math.min(12,beforeFear.amount+Number(duality==='Fear')));
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,kind==='movement'&&success?'Far':range.band);
 if(kind==='condition_recovery')assert.equal(f.rules.readNativePcReactionConditionWindow('c','pc').conditions.find(v=>v.id===setup.conditionRef).status,success?'cleared':'active');
 if(!receipt.allActionConsequencesCommitted){
  const life=f.rules.readPcLife('c','pc'),gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),input={campaignId:'c',requestRef:q,rollRef:dice.id,expectedActionRevision:receipt.actionAfter.revision,expectedLifeRevision:life.life.revision};
  const preview=f.rules.previewGmStressConsequence(gm,input,f.options);assert.equal(preview.effectsCommitted,false);assert.deepEqual(f.rules.readPcLife('c','pc'),life);
  const result=f.rules.commitGmStressConsequence(gm,input,f.options);assert.equal(result.allActionConsequencesCommitted,true);assert.equal(result.stressMarked,1);assert.equal(f.rules.read('c',q).status,'resolved');
  assert.equal(f.rules.readPcLife('c','pc').life.stress.current,life.life.stress.current+1);
  assert.deepEqual(f.rules.commitGmStressConsequence(gm,input,f.options),result);
  assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,kind==='movement'&&success?'Far':range.band);
 }
 assert.deepEqual(controller.recoverCommitted(recoveryBinding).result,projection);
 choices.close();f.restart();assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),receipt);
 assert.deepEqual(f.rules.settleNativeOwnerActionRoll('c',q,choice,{...options(),readOwnerRollChoice:decisionsRead}),receipt);assert.equal(draws,attack?3:2);
 function decisionsRead(id){const envelope=decisions.readCommand(id);return {...envelope.record,commandHash:envelope.commandHash,bindingHash:hash(envelope),sequence:decisions.sequenceFor(id),purpose:'owner_roll_choice_evidence',executionAuthority:false,effectsCommitted:false};}
 return {f,q};
}
test('printed Minion overflow reuses the attack dice and defeats only eligible visible Minions',async t=>{
 // Daggerheart SRD 2.0 p. 99. Use the source rule only in the temporary catalog.
 const crawler={name:'Darkweave Crawler',type:'Minion',tier:1,difficulty:10,thresholds:'—',hp:1,stress:1,attack:'-2',standard:'Bite — Melee — 2 physical',features:['Minion (3) - Passive: Defeat another Minion within attack range per 3 damage if this roll also hits it.']};
 const bramble={...crawler,name:'Tangle Bramble',difficulty:11,attack:'-1',standard:'Thorns — Melee — 2 physical',features:[]};
 const profileRef='adversary:darkweave-crawler',actorIds=['near','spare','hard','far','unseen'];
 const f=await nativeFeatureUseFixture(t,{profileRef,adversaryFixtures:[crawler,bramble],additionalNpcs:actorIds.map(actorId=>({actorId,profileRef:actorId==='hard'?'adversary:tangle-bramble':profileRef})),
  pairwiseRanges:actorIds.map(second=>({first:'pc',second,band:second==='far'?'Far':'Close'}))});
 for(const id of actorIds.filter(v=>v!=='unseen'))f.observeTarget(id);
 const original=f.f.repository.getCharacter,inventory=['Test Pistol — Instinct, Close, d8 physical'];
 f.f.repository.getCharacter=id=>{const sheet=original(id);sheet.data={...sheet.data,proficiency:1,inventory};return sheet;};
 const {q}=await exercise(t,'attack',[7,1,4],{f,weapon:sheetWeapons({inventory})[0]});
 const hit=f.rules.readPcAttack('c',q),hp=id=>f.rules.inspectEncounterNpc('c','s',id,f.options).hp.current;
 assert.equal(hit.damage.total,4);
 assert.equal(hit.marks,1);
 assert.equal(hit.minionOverflow.length,1);
 assert.ok(['near','spare'].includes(hit.minionOverflow[0].npcId));
 assert.equal(hp('near')+hp('spare'),1);
 for(const id of ['hard','far','unseen'])assert.equal(hp(id),1);
 assert.equal(hp('npc'),0);
});
test('actual native owner dice settle successful movement and replay without entropy',t=>exercise(t,'movement',[12,1]));
test('failed movement records intrinsic failure without changing range',t=>exercise(t,'movement',[1,2]));
test('critical recovery clears only the delivered condition',t=>exercise(t,'condition_recovery',[2,2]));
test('successful movement with Fear applies effect and retains unresolved GM consequence',t=>exercise(t,'movement',[5,12]));
