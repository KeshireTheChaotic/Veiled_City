import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {deliveredReactionConditionFixture} from './helpers/delivered-reaction-condition-fixture.mjs';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
async function exercise(t,{kind='movement',faces=[12,1],gmMove='mark_stress',reject=false,omittedAgency=false,reviewFailure=false,metricsOnly=false,intentFailure=false,odds=null,revokeOdds=false,renew=null}={}){
 const setup=kind==='condition_recovery'?await deliveredReactionConditionFixture(t):{f:await nativeFeatureUseFixture(t,odds?{generate:()=>({text:'A tall figure waits beside the door. '+(odds==='advantage'?'A handrail is intact.':'Rain coats the walkway.')})}:{})},f=setup.f,root=f.f;
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const source=await f.authoredSource('pc',kind==='movement'?'I try to cross the narrow slippery beam.':'I try to recover my bearings amid the confusion.'),event=f.options.sourceAuthority.eventForReference(source.id);
 let draws=0,intents=0,narrations=0,gmCalls=0,reviews=0,outcome,oddsRecord;const excerpt=odds==="advantage"?"A handrail is intact.":"Rain coats the walkway.";const expectedDraws=odds?3:2;
 const stakes='Success completes the attempt; failure leaves it unresolved and brings a GM consequence.';
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>faces[draws++];
 root.rootOptions.provider={async generate(p){
  if(p.context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(p.context.purpose==='native_intent_adjudication'){
   intents++;if(intentFailure)throw Error('Injected intent transport failure');const selected=p.context.options.find(v=>v.kind===(kind==='movement'?'movement.resolve_no_roll':'condition.clear_no_roll'));assert.ok(selected);
   if(odds){assert.equal(p.context.contextual_odds,true);oddsRecord=p.context.records.find(r=>r.authorship?.kind==='gm_statement'&&r.text.includes(excerpt));assert.ok(oddsRecord);}
   return {text:JSON.stringify({decision:'roll',option:selected.index,declaration:source.text,distance:kind==='movement'?'Very Close':null,bands:kind==='movement'?['Far']:[],trait:'Instinct',difficulty:14,stakes,...(odds?{odds:{kind:odds,record_ref:oddsRecord.ref,excerpt}}:{})}),usage:{inputTokens:5,outputTokens:2}};
  }
  if(p.context.purpose==='native_pending_action_review'){
   reviews++;
   if(reviewFailure)throw Error('Independent review unavailable');
   const draft=p.context.fragments[0].text;
   const claims=draft.includes('You crouch and leap.')?[{segment:0,kind:'pc_agency',excerpt:'You crouch and leap.',receipt:null}]:[];
   return {text:JSON.stringify({material_claims:claims}),usage:{inputTokens:7,outputTokens:3}};
  }
  if(p.context.repair){assert.ok(omittedAgency);return {text:'The attempt remains uncertain.',materialClaims:[]};}
  if(p.context.purpose==='post_roll_gm_move'){gmCalls++;assert.deepEqual(p.context.options,['mark_stress','fiction_only','defer']);return {text:JSON.stringify({move:gmMove})};}
  if(p.context.purpose==='post_roll_consequence'){narrations++;outcome=p.context;assert.doesNotMatch(JSON.stringify(outcome),/PRIVATE_NPC_CANARY|setup-hidden-saint/);return {text:p.context.outcome.success?'The immediate danger recedes.':'The ledge remains treacherous and the danger persists.',materialClaims:[]};}
  assert.equal(p.context.native_intent_resolution.status,'awaiting_roll');const receipt=p.context.native_intent_resolution.receipt;assert.equal(receipt.effects_committed,false);assert.equal(receipt.stakes,stakes);assert.equal(receipt.difficulty,14);assert.equal(receipt.modifier,2);if(odds){assert.equal(receipt[odds],1);assert.equal(receipt[odds==="advantage"?"disadvantage":"advantage"],0);}
  assert.equal(f.rules.rolls.readRequest('c',receipt.request_ref),null);assert.equal(f.rules.readNativePcNoRoll('c',source.id),null);assert.equal(draws,0);
  if(reject)throw Error('Injected preparation narration failure');
  return {text:omittedAgency?'You crouch and leap.':'The attempt is uncertain; the outcome is not yet determined.',materialClaims:[],usage:{inputTokens:11,outputTokens:4}};
 }};
 f.restart();const before=f.rules.inspectEncounterRange('c','s','pc','npc',f.options);
 const message={id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false};
 if(metricsOnly){
  const result=await root.root.turns.respond({guildId:'c',channelId:'private',sceneId:'s',messageId:event.messageId,userId:'u',actorId:'pc',mode:'private',ownerUserId:'u',gmRoleId:'gm'});
  assert.deepEqual(result.metrics.providerCalls,{intent:1,narration:intentFailure?0:1,review:intentFailure?0:1,repair:0});assert.equal(result.metrics.modelCalls,intentFailure?1:3);
  assert.deepEqual(result.metrics.usage,intentFailure?{}:reviewFailure?{inputTokens:16,outputTokens:6}:{inputTokens:23,outputTokens:9});
  assert.equal(f.turns.inspectNative('c',source.id).data.draft.operationalNotice??false,intentFailure||reviewFailure);
  assert.equal(draws,0);return;
 }
 root.client.emit('messageCreate',message);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.equal(intents,1);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id),q=plan.prospectiveRequest.id,turn=f.turns.inspectNative('c',source.id);
 assert.equal(draws,0);assert.deepEqual(f.rules.inspectEncounterRange('c','s','pc','npc',f.options),before);
 if(reject||reviewFailure){assert.equal(turn.data.authorization.kind,'system_notice');assert.equal(f.rules.rolls.readRequest('c',q),null);assert.equal(f.rules.readNativeOwnerActionRollBinding('c',q),null);return;}
 assert.equal(reviews,omittedAgency?2:1);if(omittedAgency){assert.equal(turn.data.draft.materialClaims[0].kind,'pc_agency');assert.ok(!turn.data.authorization.parts.join('').includes('You crouch and leap.'));}assert.equal(turn.data.authorization.kind,'narrative');assert.ok(turn.data.draft.receiptDependencies.some(d=>d.receiptRef==='pc-no-roll:roll-plan:'+q));assert.equal(f.rules.read('c',q).status,'awaiting_player_roll');
 const notice=root.sent.at(-1);assert.ok(notice.content.includes(stakes));if(odds){assert.equal(plan.prospectiveRequest[odds],1);assert.equal(plan.prospectiveRequest.termProof.modifiers.length,1);assert.match(notice.content,odds==='advantage'?/Advantage applies/:/Disadvantage applies/);}notice.createdTimestamp=10000;
 const preparedCount=root.sent.length;f.restart();root.client.emit('messageCreate',message);await root.root.drain();assert.equal(root.sent.length,preparedCount);assert.equal(intents,1);assert.equal(draws,0);
 const choice={id:'planned-runtime-choice',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body)};
  if(revokeOdds){
  const store=root.root.knowledgeStore,row=store.metadata('c',oddsRecord.ref);
  const {id,campaignId,revision,evidenceRef,previousRevision,contentHash,payloadHash,...metadata}=row;
  store.append({campaignId:'c',id,expectedRevision:revision,evidenceRef:'synthetic-odds-revocation',metadata:{...metadata,status:'retracted'},body:oddsRecord.text});
  f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();
  assert.equal(draws,0);assert.equal(f.rules.rolls.readDiceAttempt('c',q),null);assert.equal(f.rules.readNativePcNoRoll('c',source.id),null);assert.equal(f.rules.read('c',q).status,'awaiting_player_roll');return;
 }
 if(renew){
  const original=root.repository.getCharacter,change=value=>root.repository.getCharacter=id=>{const pc=original(id);return {...pc,data:{...pc.data,traits:{...pc.data.traits,Instinct:value}}};};
  const emit=async e=>{root.client.emit('interactionCreate',e);await root.root.drain();};
  const old=f.rules.rolls.readRequest('c',q),life=f.rules.readPcLife('c','pc'),count=root.sent.length,pool=f.rules.fear.readPool('c'),state=f.rules.read('c',q);
  change(3);
  if(renew==='altered'){notice.content='Altered terms';await emit(choice);assert.ok(root.errors.length);assert.equal(f.rules.readNativeOwnerActionReplacement('c',q),null);assert.equal(draws,0);assert.deepEqual(f.rules.read('c',q),state);assert.equal(root.sent.length,count);return;}
  if(renew==='fault'){
   const db=new DatabaseSync(join(root.directory,'actions.sqlite'));
   try{db.exec("CREATE TRIGGER fail_owner_replace BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='native_owner_action_replacement' BEGIN SELECT RAISE(ABORT,'native replacement fault'); END;");await emit(choice);assert.ok(root.errors.length);assert.deepEqual(f.rules.read('c',q),state);assert.equal(f.rules.readNativeOwnerActionReplacement('c',q),null);assert.equal(f.rules.pendingRollMetadata('c','u','s','pc').length,1);assert.equal(root.sent.length,count);assert.equal(draws,0);}
   finally{db.exec('DROP TRIGGER fail_owner_replace');db.close();}
   root.errors.length=0;f.restart();await emit({...choice,id:'retry-replacement'});
  }else if(renew==='pass_fault'){
   const db=new DatabaseSync(join(root.directory,'actions.sqlite'));
   try{
    db.exec("CREATE TRIGGER fail_owner_replacement_pass BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='native_gm_roll_pass' BEGIN SELECT RAISE(ABORT,'native pass fault'); END;");
    await emit(choice);assert.ok(root.errors.length);const saved=f.rules.readNativeOwnerActionReplacement('c',q);assert.ok(saved);assert.equal(f.rules.read('c',q).status,'cancelled');assert.equal(f.rules.read('c',saved.newRequestRef).status,'awaiting_player_roll');assert.equal(root.sent.length,count+1);assert.equal(draws,0);
   }finally{db.exec('DROP TRIGGER fail_owner_replacement_pass');db.close();}
   root.errors.length=0;f.restart();await emit({id:'reconcile-renewal',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},commandName:'vc-roll',options:{getSubcommand:()=> 'reconcile',getString:()=>q},isChatInputCommand:()=>true,createdTimestamp:30000,deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body)});
  }else await emit(choice);
  assert.deepEqual(root.errors,[]);assert.equal(draws,0);assert.equal(intents,1);assert.equal(root.sent.length,count+1);
  const replacement=f.rules.readNativeOwnerActionReplacement('c',q),next=replacement.newRequestRef;
  assert.equal(replacement.rootRequestRef,q);assert.equal(replacement.depth,1);assert.equal(f.rules.read('c',q).status,'cancelled');assert.equal(f.rules.read('c',next).status,'awaiting_player_roll');assert.deepEqual(f.rules.rolls.readRequest('c',q),old);assert.equal(f.rules.rolls.readRequest('c',next).modifier,3);assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.deepEqual(f.rules.fear.readPool('c'),pool);assert.deepEqual(f.rules.readNativeOwnerActionRollPlan('c',source.id),plan);
  const revised=root.sent.at(-1);revised.createdTimestamp=10000;assert.match(revised.content,/Modifier \+3/);assert.match(root.replies.at(-1).content,/No dice were rolled/);
  f.restart();await emit({...choice,id:'old-repeat'});assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count+1);assert.equal(draws,0);
  let last=next,lastNotice=revised;
  if(renew==='chain'){
   change(4);await emit({...choice,id:'second-renewal',message:revised,customId:'vk2roll:'+next});assert.deepEqual(root.errors,[]);const second=f.rules.readNativeOwnerActionReplacement('c',next);last=second.newRequestRef;assert.equal(second.depth,2);assert.equal(second.rootRequestRef,q);assert.equal(f.rules.read('c',next).status,'cancelled');assert.equal(f.rules.rolls.readRequest('c',last).modifier,4);assert.deepEqual(f.rules.readNativeOwnerActionReplacement('c',q),replacement);assert.equal(draws,0);lastNotice=root.sent.at(-1);lastNotice.createdTimestamp=10000;
  }
  const fresh={...choice,id:'new-roll-choice',message:lastNotice,customId:'vk2roll:'+last};
  f.restart();await emit(fresh);assert.deepEqual(root.errors,[]);assert.equal(draws,expectedDraws);assert.equal(narrations,1);assert.equal(gmCalls,0);assert.equal(f.rules.read('c',last).status,'resolved');assert.equal(f.rules.rolls.readDiceAttempt('c',q),null);assert.equal(f.rules.readNativePcNoRoll('c',source.id).rollProof.requestRef,last);assert.equal(outcome.outcome.total,faces[0]+faces[1]+(renew==='chain'?4:3));assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,kind==='movement'?'Far':before.band);if(kind==='condition_recovery')assert.equal(f.rules.readNativePcReactionConditionWindow('c','pc').conditions.find(v=>v.id===setup.conditionRef).status,'cleared');
  const sent=root.sent.length,intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',last);f.restart();await emit(fresh);assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,sent);assert.equal(draws,expectedDraws);assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',last),intrinsic);return;
 }
 f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws,expectedDraws);assert.equal(narrations,1);
 const intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q),success=faces[0]===faces[1]||faces[0]+faces[1]+2+(odds==="advantage"?faces[2]:odds==="disadvantage"?-faces[2]:0)>=14,pending=!success||faces[0]<faces[1];
 if(odds){const dice=f.rules.rolls.readResultForRequest("c",q);assert.deepEqual(dice.advDice,[faces[2]]);assert.equal(outcome.outcome.total,faces[0]+faces[1]+2+(odds==="advantage"?faces[2]:-faces[2]));assert.equal(f.rules.rolls.readDiceAttempt("c",q).faces[2].sides,6);}assert.equal(intrinsic.result.success,success);assert.equal(gmCalls,Number(pending));assert.equal(outcome.outcome.success,success);
 if(kind==='movement'){assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,success?'Far':before.band);assert.deepEqual(outcome.committedIntrinsicEffect,success?{movement:'Very Close'}:null);}
 else{assert.equal(f.rules.readNativePcReactionConditionWindow('c','pc').conditions.find(v=>v.id===setup.conditionRef).status,success?'cleared':'active');assert.deepEqual(outcome.committedIntrinsicEffect,success?{condition:'Vulnerable',cleared:true}:null);}
 if(pending){const consequence=f.rules.readGmRollConsequence('c',q);assert.equal(consequence.allActionConsequencesCommitted,true);if(gmMove==='mark_stress')assert.equal(consequence.stressMarked,1);else assert.equal(consequence.kind,'native_gm_roll_fiction');}
 assert.equal(f.rules.read('c',q).status,'resolved');
 const resultTurn=f.turns.inspectNative('c','source:'+hash(['c',choice.id,'pc']));assert.equal(resultTurn.status,'published');assert.equal(resultTurn.data.authorization.kind,'narrative');
 const sent=root.sent.length;f.restart();root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,sent);assert.equal(draws,expectedDraws);assert.equal(narrations,1);assert.equal(gmCalls,Number(pending));assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);
}
test('default root prepares and publishes rolled movement, executes observed choice and narrates success',t=>exercise(t));
test('default root failure preserves position and routes independent GM Stress and private narration',t=>exercise(t,{faces:[1,2]}));
test('default root publishes rolled recovery and narrates critical condition clear',t=>exercise(t,{kind:'condition_recovery',faces:[2,2]}));
test('unpublished or operational preparation cannot activate a planned owner roll',t=>exercise(t,{reject:true}));
test('default root success with Fear retains movement and settles a separate GM consequence',t=>exercise(t,{faces:[5,12]}));
test('default root failure permits a delivered fiction-only GM consequence',t=>exercise(t,{faces:[1,2],gmMove:'fiction_only'}));
test('independent reviewer withholds a narrator-omitted agency claim and reviews the repaired preparation',t=>exercise(t,{omittedAgency:true}));
test('unavailable independent review cannot authorize the native roll plan',t=>exercise(t,{reviewFailure:true}));
test('turn metrics count actual intent, narration and review usage once each',t=>exercise(t,{metricsOnly:true}));
test('turn metrics count attempted unavailable review without inventing usage',t=>exercise(t,{metricsOnly:true,reviewFailure:true}));
test('turn metrics count failed classifier once and do not count synthetic notice as inference',t=>exercise(t,{metricsOnly:true,intentFailure:true}));
test('contextual Advantage uses an entitled GM statement and one actual d6',t=>exercise(t,{odds:'advantage',faces:[8,3,4]}));
test('contextual Disadvantage uses an entitled GM statement and subtracts one actual d6',t=>exercise(t,{odds:'disadvantage',faces:[8,5,4]}));
test('revoked contextual evidence prevents old owner control from drawing',t=>exercise(t,{odds:'advantage',faces:[8,3,4],revokeOdds:true}));
test('generic changed printed trait odds retire the original notice and require a new owner choice across two replacements',t=>exercise(t,{renew:'chain'}));
test('generic replacement write fault rolls back retirement and permits exact retry without dice',t=>exercise(t,{renew:'fault'}));
test('generic changed terms cannot renew from an altered historical notice',t=>exercise(t,{renew:'altered'}));
test('generic replacement notice survives pass-write fault and reconciles without another send',t=>exercise(t,{renew:'pass_fault'}));
test('generic condition recovery retains the exact effect through changed printed terms',t=>exercise(t,{kind:'condition_recovery',renew:'chain'}));
