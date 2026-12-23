import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {deliveredReactionConditionFixture} from './helpers/delivered-reaction-condition-fixture.mjs';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
async function exercise(t,{kind='movement',faces=[12,1],gmMove='mark_stress',reject=false,omittedAgency=false,reviewFailure=false,metricsOnly=false,intentFailure=false,odds=null,revokeOdds=false,renew=null,experience=null,button=null,followup=null,bundle=false,silent=false,mnemonic=false}={}){
 const setup=kind==='condition_recovery'?await deliveredReactionConditionFixture(t,{visibleSaint:bundle}):{f:await nativeFeatureUseFixture(t,odds?{generate:()=>({text:'A tall figure waits beside the door. '+(odds==='advantage'?'A handrail is intact.':'Rain coats the walkway.')})}:{hope:experience==='nohope'||mnemonic?0:3,...(silent?{armorMax:4}:{})})},f=setup.f,root=f.f;
 if(silent){const original=root.repository.getCharacter;root.repository.getCharacter=id=>{const pc=original(id);return {...pc,data:{...pc.data,thresholds:{major:10,severe:20},inventory:[{id:'coat',name:'Veilweave Coat',category:'armor',equipped:true,tier:2}]}};};}
 if(experience||button||followup){const original=root.repository.getCharacter;root.repository.getCharacter=id=>{const pc=original(id);return {...pc,data:{...pc.data,...(mnemonic?{inventory:[{id:'mnemonic',category:'consumable',name:'Mnemonic Potion',quantity:1}]}:{}),experiences:[{name:'Acrobat',modifier:3},...(followup?.startsWith('alternative')?[{name:'Urban Explorer',modifier:4}]:[])]}};};}
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 if(mnemonic){
  const dose=await f.authoredSource('pc','I drink my Mnemonic Potion.');
  root.rootOptions.nativeFeatureRollsEnabled=true;
  root.rootOptions.rng=()=>{throw Error('No dice for Mnemonic Potion');};
  root.rootOptions.provider={async generate({context,history}){
   if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
   if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
   if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
   if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
   if(history.length===1){
    const {reason,...proposal}=history[0].toolResults[0].result.operations.find(v=>v.action.kind==='equipment.offer_use'&&v.action.parameters.item==='mnemonic');
    proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:dose.text};
    return {toolCalls:[{id:'offer',name:'action_propose',arguments:proposal}]};
   }
   return {text:'The potion is ready.',materialClaims:[]};
  }};
  f.restart();const origin=f.options.sourceAuthority.eventForReference(dose.id);
  root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:dose.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);
  const notice=root.sent.find(m=>m.content?.startsWith('Use one Mnemonic Potion?'));assert.ok(notice);
  root.client.emit('interactionCreate',{id:'mnemonic-choice',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async b=>root.replies.push(b)});await root.root.drain();
  assert.deepEqual(root.errors,[]);assert.equal(f.rules.readPendingExperienceWaivers('c','pc','u').length,1);assert.equal(f.options.readActorSnapshot('c','pc').data.inventory.length,0);
 }
 const source=await f.authoredSource('pc',kind==='movement'?(silent?'I try to cross the beam without making a sound.':button==='requested'?'I try to cross the narrow slippery beam. Can I use Acrobat?':'I try to cross the narrow slippery beam.'):bundle?'I try to recover my bearings and then step back.':'I try to recover my bearings amid the confusion.'),event=f.options.sourceAuthority.eventForReference(source.id);
 const alternative=followup?.startsWith('alternative'),stacking=followup?.startsWith('alternative_stack'),alternativeSelected=alternative&&followup!=='alternative_initial'&&!stacking,selectedName=alternativeSelected?'Urban Explorer':'Acrobat',selectedAmount=alternativeSelected?4:3;
 let draws=0,intents=0,narrations=0,gmCalls=0,reviews=0,experienceCalls=0,followupCalls=0,outcome,oddsRecord;const excerpt=odds==="advantage"?"A handrail is intact.":"Rain coats the walkway.";const expectedDraws=odds?3:2;
 const stakes='Success completes the attempt; failure leaves it unresolved and brings a GM consequence.';
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>faces[draws++];
 root.rootOptions.provider={async generate(p){
  if(p.context.purpose==='native_experience_followup'){
   followupCalls++;assert.equal(p.context.declaration,source.text);assert.deepEqual(p.context.experiences,[{index:0,name:alternative?'Urban Explorer':'Acrobat',amount:alternative?4:3,...(mnemonic?{hopeCost:0}:{})}]);
   assert.ok(!JSON.stringify(p.context).includes('PRIVATE_NPC_CANARY'));if(stacking&&followupCalls===2)assert.deepEqual(p.context.paid_experiences,[{name:'Acrobat',amount:3}]);
   return {text:JSON.stringify({experience_offer:followup==='decline'||followup==='unrelated'?null:followup==='invented'?9:0})};
  }
  if(p.context.purpose==='native_experience_eligibility'){experienceCalls++;assert.equal(p.context.visibility,'gm_private');assert.deepEqual(p.context.experience,{name:'Acrobat',amount:3});assert.equal(p.context.declaration,source.text);assert.equal(p.context.reason,'I have practiced balancing on narrow beams.');if(experience==='unavailable')throw Error('Injected relevance inference failure');return {text:JSON.stringify({decision:experience==='reject'?'reject':'approve'})};}
  if(p.context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(p.context.purpose==='native_intent_adjudication'){
   intents++;assert.equal(p.thinking,false);assert.match(p.instructions,/prospective successful movement only/);if(intentFailure)throw Error('Injected intent transport failure');const selected=p.context.options.find(v=>v.kind===(kind==='movement'?'movement.resolve_no_roll':'condition.clear_no_roll'));assert.ok(selected);
   if(odds){assert.equal(p.context.contextual_odds,true);oddsRecord=p.context.records.find(r=>r.authorship?.kind==='gm_statement'&&r.text.includes(excerpt));assert.ok(oddsRecord);}
   return {text:JSON.stringify({decision:'roll',option:selected.index,declaration:source.text,distance:kind==='movement'||bundle?'Very Close':null,bands:bundle?['Far','Far']:kind==='movement'?['Far']:[],...(bundle?{movement_timing:bundle==='after_success'?'after_success':'after'}:{}),...(silent?{move_silently:true}:{}),trait:'Instinct',difficulty:14,stakes,...(button?{experience_offer:button==="unoffered"?null:0}:{}),...(odds?{odds:{kind:odds,record_ref:oddsRecord.ref,excerpt}}:{})}),usage:{inputTokens:5,outputTokens:2}};
  }
  if(p.context.purpose==='native_pending_action_review'){
   reviews++;assert.equal(p.thinking,false);assert.deepEqual(p.context.speaker,{actor_ref:'pc',name:'Mira',kind:'pc',control_role:'owner'});assert.ok(p.context.human_controlled_actors.some(v=>v.actor_ref==='pc'&&v.name==='Mira'));if(!bundle){assert.deepEqual(p.context.gm_controlled_npcs,[]);assert.equal(p.context.actor_roster_complete,false);}assert.equal(JSON.stringify(p.context).includes('PRIVATE_NPC_CANARY'),false);
   if(reviewFailure)throw Error('Independent review unavailable');
   const draft=p.context.fragments[0].text;
   const claims=draft.includes('You crouch and leap.')?[{segment:0,kind:'pc_agency',excerpt:'You crouch and leap.',receipt:null}]:[];
   return {text:JSON.stringify({material_claims:claims}),usage:{inputTokens:7,outputTokens:3}};
  }
  if(p.context.repair){assert.ok(omittedAgency);return {text:'The attempt remains uncertain.',materialClaims:[]};}
  if(p.context.purpose==='post_roll_gm_move'){gmCalls++;const ordinary=p.context.options.filter(v=>!v.startsWith('group_reaction:'));/* Bundled cases include an enemy that sees and can reach the player, so it may answer a failed roll (SRD pp. 48-49). */assert.deepEqual(ordinary,['mark_stress','fiction_only',...(bundle?['adversary_spotlight']:[]),'defer']);if(!bundle)assert.deepEqual(p.context.options,ordinary);return {text:JSON.stringify({move:gmMove})};}
  if(p.context.purpose==='post_roll_consequence'){narrations++;outcome=p.context;assert.doesNotMatch(JSON.stringify(outcome),/PRIVATE_NPC_CANARY|setup-hidden-saint/);return {text:p.context.outcome.success?'The immediate danger recedes.':'The ledge remains treacherous and the danger persists.',materialClaims:[]};}
  if(followup&&followupCalls){if(followup==='decline'||followup==='unrelated'){assert.equal(p.context.native_intent_resolution.status,'not_applicable');return {text:'The original attempt is still open.',materialClaims:[]};}
   assert.equal(p.context.native_intent_resolution.status,'awaiting_roll');assert.equal(p.context.native_intent_resolution.receipt.operation,'owner_experience_offer');
   if(followup==='narration_failure')throw Error('Injected offer narration failure');
   return {text:alternative?'Your urban exploration experience could help with this attempt.':'Your acrobatic training could help with this attempt.',materialClaims:[]};
  }
  if(intentFailure){assert.equal(p.context.native_intent_resolution.status,'unresolved');assert.equal(p.tools,undefined);return {text:'The beam hangs over dark water.',materialClaims:[],usage:{inputTokens:11,outputTokens:4}};}
  assert.equal(p.context.native_intent_resolution.status,'awaiting_roll');assert.match(p.instructions,/native owner action roll is prepared but has not been rolled/i);assert.match(p.instructions,/do not narrate any PC movement/i);assert.match(p.instructions,/leave the roll to the player/i);const receipt=p.context.native_intent_resolution.receipt;assert.equal(receipt.effects_committed,false);if(bundle)assert.ok(receipt.stakes.startsWith(stakes));else assert.equal(receipt.stakes,stakes);assert.equal(receipt.difficulty,14);assert.equal(receipt.modifier,silent?4:2);if(odds){assert.equal(receipt[odds],1);assert.equal(receipt[odds==="advantage"?"disadvantage":"advantage"],0);}
  assert.equal(f.rules.rolls.readRequest('c',receipt.request_ref),null);assert.equal(f.rules.readNativePcNoRoll('c',source.id),null);assert.equal(draws,0);
  if(reject)throw Error('Injected preparation narration failure');
  return {text:omittedAgency?'You crouch and leap.':'The attempt is uncertain; the outcome is not yet determined.',materialClaims:[],usage:{inputTokens:11,outputTokens:4}};
 }};
 f.restart();const before=f.rules.inspectEncounterRange('c','s','pc','npc',f.options);
 const message={id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false};
 if(metricsOnly){
  const result=await root.root.turns.respond({guildId:'c',channelId:'private',sceneId:'s',messageId:event.messageId,userId:'u',actorId:'pc',mode:'private',ownerUserId:'u',gmRoleId:'gm'});
  assert.deepEqual(result.metrics.providerCalls,{intent:1,narration:1,review:1,repair:0});assert.equal(result.metrics.modelCalls,3);
  assert.deepEqual(result.metrics.usage,intentFailure?{inputTokens:18,outputTokens:7}:reviewFailure?{inputTokens:16,outputTokens:6}:{inputTokens:23,outputTokens:9});
  assert.equal(f.turns.inspectNative('c',source.id).data.draft.operationalNotice??false,reviewFailure);assert.equal(f.turns.inspectNative('c',source.id).data.draft.readOnlyFallback??false,intentFailure);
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
 if(followup){
  const emit=async e=>{root.client.emit('interactionCreate',e);await root.root.drain();};
  const life=f.rules.readPcLife('c','pc'),initial=f.rules.read('c',q),count=root.sent.length;
  assert.equal(notice.components[0].components.length,alternative?2:1);
  const text=followup==='unrelated'?'Is it still raining?':alternative?'Can I use my Urban Explorer Experience on that roll instead?':'Can I use my Acrobat Experience on that roll?';
  const nextSource=await f.authoredSource('pc',text),e=f.options.sourceAuthority.eventForReference(nextSource.id),nextMessage={...message,id:e.messageId,content:text};
  let originalSend,originalFetch;
  if(followup==='lost_send'){
   originalSend=root.channel.send;root.channel.send=async body=>{const sent=await originalSend(body);if(body.components?.[0]?.components?.[0]?.custom_id?.startsWith('vk2ef:'))throw Error('Lost Experience offer send response');return sent;};
  }
  if(followup==='known_response'){
   originalFetch=root.channel.messages.fetch;root.channel.messages.fetch=async query=>{const m=await originalFetch(query);if(m.components?.[0]?.components?.[0]?.custom_id?.startsWith('vk2ef:'))throw Error('Injected offer readback failure');return m;};
  }
  root.client.emit('messageCreate',nextMessage);await root.root.drain();
  assert.equal(followupCalls,1);assert.equal(intents,1);assert.equal(draws,0);assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.deepEqual(f.rules.read('c',q),initial);
  if(['decline','unrelated','invented','narration_failure'].includes(followup)){
   assert.equal(root.sent.length,count+1);assert.ok(!root.sent.some(m=>m.components?.[0]?.components?.[0]?.custom_id?.startsWith('vk2ef:')));assert.equal(f.rules.readNativeOwnerActionReplacement('c',q),null);return;
  }
  const offered=root.sent.at(-1);assert.equal(offered.components[0].components[0].custom_id,'vk2ef:'+q);assert.match(offered.content,mnemonic?/Acrobat.*0 Hope/:alternative?/Urban Explorer.*1 Hope/:/Acrobat.*1 Hope/);if(alternative)assert.match(offered.content,/Choose this instead of Acrobat.*Each additional Experience requires a separate approved choice and 1 Hope/);assert.doesNotMatch(offered.content,/\/vc-roll/);offered.createdTimestamp=10000;
  const selectAlternative=id=>({...choice,id,message:offered,customId:'vk2ef:'+q,user:{id:followup==='foreign'?'outsider':'u',bot:false}});
  const select=id=>(followup==='alternative_initial'||stacking)?{...choice,id,customId:'vk2exp:'+q}:selectAlternative(id);
  if(followup==='lost_send'){
   root.channel.send=originalSend;assert.ok(root.errors.length);root.errors.length=0;
   f.restart();root.client.emit('messageCreate',nextMessage);await root.root.drain();assert.equal(root.sent.length,count+2);assert.equal(followupCalls,1);
   await emit(select('lost-offer'));assert.equal(draws,0);assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.equal(f.rules.readNativeOwnerActionReplacement('c',q),null);return;
  }
  if(followup==='known_response'){
   root.channel.messages.fetch=originalFetch;assert.ok(root.errors.length);root.errors.length=0;
   await emit(select('before-readback'));assert.equal(draws,0);assert.deepEqual(f.rules.readPcLife('c','pc'),life);root.errors.length=0;
  }else assert.deepEqual(root.errors,[]);
  assert.equal(root.sent.length,count+2);
  f.restart();root.client.emit('messageCreate',nextMessage);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count+2);assert.equal(followupCalls,1);
  if(followup==='skip'){
   await emit(choice);assert.deepEqual(root.errors,[]);assert.equal(draws,2);const after=f.rules.readPcLife('c','pc');await emit(select('after-roll'));assert.equal(draws,2);assert.deepEqual(f.rules.readPcLife('c','pc'),after);assert.equal(f.rules.readNativeOwnerActionReplacement('c',q),null);return;
  }
  if(followup==='tampered')offered.components[0].components[0].label='Free';
  await emit(select('followup-select'));
  if(['tampered','foreign'].includes(followup)){assert.ok(root.errors.length);assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.equal(draws,0);assert.equal(f.rules.readNativeOwnerActionReplacement('c',q),null);return;}
  assert.deepEqual(root.errors,[]);assert.equal(draws,0);assert.equal(experienceCalls,0);assert.equal(root.sent.length,count+3);
  const replacement=f.rules.readNativeOwnerActionReplacement('c',q),next=replacement.newRequestRef,paid=f.rules.readNativeOwnerActionExperience('c',next),revised=root.sent.at(-1);
  assert.equal(paid.hopeSpent,mnemonic?0:1);assert.deepEqual(paid.experience,{name:selectedName,amount:selectedAmount});if(mnemonic)assert.equal(f.rules.readPendingExperienceWaivers('c','pc','u').length,0);if(followup==='alternative_initial'||stacking)assert.equal(paid.approval.followupOfferRef,undefined);else assert.equal(paid.approval.followupOfferRef.startsWith('pc-no-roll:experience-followup:'),true);assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope-(mnemonic?0:1));revised.createdTimestamp=10000;
  f.restart();await emit(select('followup-repeat'));assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count+3);assert.equal(draws,0);assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope-(mnemonic?0:1));
  if(alternative){const other=alternativeSelected?{...choice,id:'losing-initial-choice',customId:'vk2exp:'+q}:selectAlternative('losing-alternative-choice');await emit(other);assert.ok(root.errors.length);root.errors.length=0;assert.equal(draws,0);assert.equal(root.sent.length,count+3);assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope-1);assert.deepEqual(f.rules.readNativeOwnerActionExperience('c',next),paid);}
  if(stacking){
   const extraText='Can I also use Urban Explorer for this attempt?';const extraSource=await f.authoredSource('pc',extraText),extraEvent=f.options.sourceAuthority.eventForReference(extraSource.id);const extraMessage={...message,id:extraEvent.messageId,content:extraText};
   root.client.emit('messageCreate',extraMessage);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(followupCalls,2);assert.equal(draws,0);const extraOffer=root.sent.at(-1);extraOffer.createdTimestamp=10000;assert.match(extraOffer.content,/add it to the already paid Experiences/);assert.match(extraOffer.content,/No additional Hope/);assert.equal(extraOffer.components[0].components[0].custom_id,'vk2ef:'+next);
   const extraChoice={...choice,id:'additional-choice',message:extraOffer,customId:'vk2ef:'+next};
   if(followup==='alternative_stack_fault'){const db=new DatabaseSync(join(root.directory,'actions.sqlite'));try{db.exec("CREATE TRIGGER fail_second_exp BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='native_owner_action_replacement' BEGIN SELECT RAISE(ABORT,'second cost fault'); END;");await emit(extraChoice);assert.ok(root.errors.length);assert.equal(f.rules.readNativeOwnerActionReplacement('c',next),null);assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope-1);assert.equal(draws,0);}finally{db.exec('DROP TRIGGER fail_second_exp');db.close();}root.errors.length=0;extraChoice.id='additional-retry';f.restart();}
   await emit(extraChoice);assert.deepEqual(root.errors,[]);assert.equal(draws,0);const last=f.rules.readNativeOwnerActionReplacement('c',next).newRequestRef,second=f.rules.readNativeOwnerActionExperience('c',last),finalNotice=root.sent.at(-1);assert.deepEqual(second.experience,{name:'Urban Explorer',amount:4});assert.deepEqual(second.inherited,[{id:paid.id,hash:hash(paid)}]);assert.equal(f.rules.rolls.readRequest('c',last).experience,7);assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope-2);assert.match(finalNotice.content,/2 Hope spent/);finalNotice.createdTimestamp=10000;
   f.restart();const sent=root.sent.length;await emit({...extraChoice,id:'additional-repeat'});assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,sent);assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope-2);assert.equal(draws,0);
   if(followup==='alternative_stack_tamper'){const db=new DatabaseSync(join(root.directory,'actions.sqlite'));try{db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify({...paid,hopeSpent:0}),'c',paid.id);}finally{db.close();}f.restart();await emit({...choice,id:'tampered-stack-roll',message:finalNotice,customId:'vk2roll:'+last});assert.ok(root.errors.length);assert.equal(draws,0);assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope-2);return;}
   await emit({...choice,id:'stacked-roll',message:finalNotice,customId:'vk2roll:'+last});assert.deepEqual(root.errors,[]);assert.equal(draws,2);assert.equal(outcome.outcome.total,faces[0]+faces[1]+9);assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope-1);assert.equal(f.rules.read('c',last).status,'resolved');return;
  }
  await emit({...choice,id:'followup-paid-roll',message:revised,customId:'vk2roll:'+next});assert.deepEqual(root.errors,[]);assert.equal(draws,2);assert.equal(outcome.outcome.total,faces[0]+faces[1]+2+selectedAmount);assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope+(mnemonic?1:0));assert.equal(f.rules.read('c',next).status,'resolved');assert.equal(experienceCalls,0);return;
 }
 if(button){
  const emit=async e=>{root.client.emit('interactionCreate',e);await root.root.drain();};
  const life=f.rules.readPcLife('c','pc'),count=root.sent.length,initial=f.rules.read('c',q);
  assert.doesNotMatch(notice.content,/\/vc-roll/);
  const control=notice.components[0].components.find(v=>v.custom_id==='vk2exp:'+q);
  assert.equal(!!control,button!=='unoffered');assert.equal(f.rules.rolls.readRequest('c',q).experience,0);
  if(control){assert.match(control.label,mnemonic?/Acrobat.*0 Hope/:/Acrobat.*1 Hope/);assert.match(notice.content,/Optional: Acrobat/);}
  if(button==='skip'){
   await emit(choice);assert.deepEqual(root.errors,[]);assert.equal(draws,2);assert.equal(outcome.outcome.total,faces[0]+faces[1]+2);assert.equal(f.rules.readNativeOwnerActionReplacement('c',q),null);assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope+1);if(mnemonic)assert.equal(f.rules.readPendingExperienceWaivers('c','pc','u').length,1);assert.equal(experienceCalls,0);return;
  }
  const select=id=>({...choice,id,customId:'vk2exp:'+q,user:{id:button==='foreign'?'outsider':'u',bot:false}});
  if(button==='tampered')control.label='Free Experience';
  if(button==='fault'){
   const db=new DatabaseSync(join(root.directory,'actions.sqlite'));
   try{db.exec("CREATE TRIGGER fail_button_cost BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='native_owner_action_replacement' BEGIN SELECT RAISE(ABORT,'button cost fault'); END;");await emit(select('button-fault'));assert.ok(root.errors.length);assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.deepEqual(f.rules.read('c',q),initial);assert.equal(draws,0);assert.equal(root.sent.length,count);if(mnemonic)assert.equal(f.rules.readPendingExperienceWaivers('c','pc','u').length,1);}
   finally{db.exec('DROP TRIGGER fail_button_cost');db.close();}
   root.errors.length=0;f.restart();
  }
  await emit(select('button-select'));
  if(['tampered','unoffered','foreign'].includes(button)){
   assert.ok(root.errors.length);assert.equal(draws,0);assert.equal(root.sent.length,count);assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.equal(f.rules.readNativeOwnerActionReplacement('c',q),null);assert.equal(experienceCalls,0);return;
  }
  assert.deepEqual(root.errors,[]);assert.equal(draws,0);assert.equal(root.sent.length,count+1);assert.equal(experienceCalls,0);
  const replacement=f.rules.readNativeOwnerActionReplacement('c',q),next=replacement.newRequestRef,paid=f.rules.readNativeOwnerActionExperience('c',next),revised=root.sent.at(-1);
  assert.equal(f.rules.read('c',q).status,'cancelled');assert.equal(paid.hopeSpent,mnemonic?0:1);assert.equal(paid.experience.amount,3);assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope-(mnemonic?0:1));assert.match(revised.content,mnemonic?/Experience utilized without Hope/:/1 Hope spent/);if(mnemonic){assert.equal(f.rules.readPendingExperienceWaivers('c','pc','u').length,0);assert.deepEqual(paid.beforeHope,paid.afterHope);}assert.equal(revised.components[0].components.length,1);revised.createdTimestamp=10000;
  f.restart();await emit(select('button-repeat'));assert.deepEqual(root.errors,[]);assert.equal(draws,0);assert.equal(root.sent.length,count+1);assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope-(mnemonic?0:1));
  const fresh={...choice,id:'button-paid-roll',message:revised,customId:'vk2roll:'+next};await emit(fresh);assert.deepEqual(root.errors,[]);assert.equal(draws,expectedDraws);assert.equal(outcome.outcome.total,faces[0]+faces[1]+5+(odds==='advantage'?faces[2]:odds==='disadvantage'?-faces[2]:0));if(odds){const dice=f.rules.rolls.readResultForRequest('c',next);assert.deepEqual(dice.advDice,[faces[2]]);assert.equal(f.rules.rolls.readDiceAttempt('c',next).faces[2].sides,6);assert.equal(f.rules.rolls.readRequest('c',next).termProof.modifiers.length,2);}assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope+(mnemonic?1:0));assert.equal(f.rules.read('c',next).status,'resolved');assert.equal(experienceCalls,0);return;
 }
 if(experience){
  const emit=async e=>{root.client.emit('interactionCreate',e);await root.root.drain();};
  const life=f.rules.readPcLife('c','pc'),count=root.sent.length,state=f.rules.read('c',q),old=f.rules.rolls.readRequest('c',q);
  const command=id=>({id,client:root.client,guildId:'c',channelId:'private',user:{id:experience==='foreign'?'outsider':'u',bot:false},commandName:'vc-roll',options:{getSubcommand:()=> 'experience',getString:name=>({request:q,name:experience==='invalid'?'Invented Experience':'Acrobat',reason:'I have practiced balancing on narrow beams.'})[name]},isChatInputCommand:()=>true,createdTimestamp:20000,deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body)});
  if(experience==='fault'){
   const db=new DatabaseSync(join(root.directory,'actions.sqlite'));
   try{db.exec("CREATE TRIGGER fail_paid_replacement BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='native_owner_action_replacement' BEGIN SELECT RAISE(ABORT,'paid replacement fault'); END;");await emit(command('experience-fault'));assert.ok(root.errors.length);assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.deepEqual(f.rules.read('c',q),state);assert.equal(f.rules.readNativeOwnerActionReplacement('c',q),null);assert.equal(draws,0);assert.equal(root.sent.length,count);}
   finally{db.exec('DROP TRIGGER fail_paid_replacement');db.close();}
   root.errors.length=0;f.restart();await emit(command('experience-retry'));assert.equal(experienceCalls,2);
  }else await emit(command('experience-first'));
  if(['invalid','reject','unavailable','nohope','foreign'].includes(experience)){
   assert.equal(experienceCalls,['invalid','nohope','foreign'].includes(experience)?0:1);assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.deepEqual(f.rules.read('c',q),state);assert.equal(f.rules.readNativeOwnerActionReplacement('c',q),null);assert.equal(draws,0);assert.equal(root.sent.length,count);
   if(experience==='reject'){assert.deepEqual(root.errors,[]);assert.match(root.replies.at(-1).content,/No Hope was spent/);}else assert.ok(root.errors.length);
   return;
  }
  assert.deepEqual(root.errors,[]);assert.equal(draws,0);assert.equal(root.sent.length,count+1);assert.equal(intents,1);
  const replacement=f.rules.readNativeOwnerActionReplacement('c',q),next=replacement.newRequestRef,paid=f.rules.readNativeOwnerActionExperience('c',next),request=f.rules.rolls.readRequest('c',next);
  assert.equal(f.rules.read('c',q).status,'cancelled');assert.deepEqual(f.rules.rolls.readRequest('c',q),old);assert.equal(f.rules.read('c',next).status,'awaiting_player_roll');assert.equal(request.experience,3);assert.equal(request.modifier,2);assert.doesNotMatch(notice.content,/\/vc-roll experience/);assert.equal(paid.hopeSpent,1);assert.equal(paid.beforeHope.hope,life.hope.hope);assert.equal(paid.afterHope.hope,life.hope.hope-1);assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope-1);
  const revised=root.sent.at(-1);revised.createdTimestamp=10000;assert.match(revised.content,/Experience \+3/);assert.match(revised.content,/1 Hope spent/);
  const calls=experienceCalls;f.restart();await emit(command('experience-repeat'));assert.deepEqual(root.errors,[]);assert.equal(experienceCalls,calls);assert.equal(root.sent.length,count+1);assert.equal(draws,0);assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope-1);
  const again=command('second-paid-option');again.options.getString=name=>({request:next,name:'Acrobat',reason:'I have practiced balancing on narrow beams.'})[name];await emit(again);assert.ok(root.errors.length);assert.equal(experienceCalls,calls);assert.equal(draws,0);assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope-1);root.errors.length=0;
  const fresh={...choice,id:'paid-roll-choice',message:revised,customId:'vk2roll:'+next};await emit(fresh);assert.deepEqual(root.errors,[]);assert.equal(draws,2);assert.equal(outcome.outcome.total,faces[0]+faces[1]+2+3);assert.equal(outcome.outcome.success,true);assert.equal(f.rules.read('c',next).status,'resolved');assert.equal(f.rules.readPcLife('c','pc').hope.hope,life.hope.hope);assert.equal(f.rules.readNativePcNoRoll('c',source.id).rollProof.requestRef,next);const sent=root.sent.length;
  f.restart();await emit(fresh);assert.deepEqual(root.errors,[]);assert.equal(draws,2);assert.equal(root.sent.length,sent);assert.deepEqual(f.rules.readNativeOwnerActionExperience('c',next),paid);return;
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
 const intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q),success=faces[0]===faces[1]||faces[0]+faces[1]+(silent?4:2)+(odds==="advantage"?faces[2]:odds==="disadvantage"?-faces[2]:0)>=14,pending=!success||faces[0]<faces[1];
 if(odds){const dice=f.rules.rolls.readResultForRequest("c",q);assert.deepEqual(dice.advDice,[faces[2]]);assert.equal(outcome.outcome.total,faces[0]+faces[1]+(silent?4:2)+(odds==="advantage"?faces[2]:-faces[2]));assert.equal(f.rules.rolls.readDiceAttempt("c",q).faces[2].sides,6);}assert.equal(intrinsic.result.success,success);assert.equal(gmCalls,Number(pending));assert.equal(outcome.outcome.success,success);
 if(kind==='movement'){assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,success?'Far':before.band);assert.deepEqual(outcome.committedIntrinsicEffect,success?{movement:'Very Close'}:null);}
 else{assert.equal(f.rules.readNativePcReactionConditionWindow('c','pc').conditions.find(v=>v.id===setup.conditionRef).status,success?'cleared':'active');assert.deepEqual(outcome.committedIntrinsicEffect,success?{condition:'Vulnerable',cleared:true,...(bundle?{movement:'Very Close',movementTiming:'after'}:{})}:null);if(bundle&&success){assert.equal(outcome.committedReceipts.length,2);assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Far');assert.ok(root.replies.some(r=>typeof r.content==='string'&&r.content.includes('Vulnerable cleared')&&r.content.includes('Then moved Very Close')&&r.content.indexOf('Vulnerable cleared')<r.content.indexOf('Then moved Very Close')));}if(bundle==='after_success'&&!success){assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,before.band);assert.ok(!intrinsic.movementRef);}}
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
test('turn metrics count failed classifier and healthy read-only narration/review without invented usage',t=>exercise(t,{metricsOnly:true,intentFailure:true}));
test('contextual Advantage uses an entitled GM statement and one actual d6',t=>exercise(t,{odds:'advantage',faces:[8,3,4]}));
test('contextual Disadvantage uses an entitled GM statement and subtracts one actual d6',t=>exercise(t,{odds:'disadvantage',faces:[8,5,4]}));
test('revoked contextual evidence prevents old owner control from drawing',t=>exercise(t,{odds:'advantage',faces:[8,3,4],revokeOdds:true}));
test('generic changed printed trait odds retire the original notice and require a new owner choice across two replacements',t=>exercise(t,{renew:'chain'}));
test('generic replacement write fault rolls back retirement and permits exact retry without dice',t=>exercise(t,{renew:'fault'}));
test('generic changed terms cannot renew from an altered historical notice',t=>exercise(t,{renew:'altered'}));
test('generic replacement notice survives pass-write fault and reconciles without another send',t=>exercise(t,{renew:'pass_fault'}));
test('generic condition recovery retains the exact effect through changed printed terms',t=>exercise(t,{kind:'condition_recovery',renew:'chain'}));
test('owner-authorized Experience spends one Hope atomically, updates terms and rolls once on a fresh choice',t=>exercise(t,{experience:'approve',faces:[8,3]}));
test('paid Experience replacement receipt failure rolls back the Hope expenditure and old action retirement',t=>exercise(t,{experience:'fault',faces:[8,3]}));
test('GM rejection of Experience relevance does not spend Hope or retire the original action',t=>exercise(t,{experience:'reject'}));
test('invented Experience cannot enter GM relevance inference or spend Hope',t=>exercise(t,{experience:'invalid'}));
test('unavailable Experience relevance review fails closed without Hope cost or dice',t=>exercise(t,{experience:'unavailable'}));
test('owner without Hope cannot authorize an Experience or invoke relevance inference',t=>exercise(t,{experience:'nohope'}));
test('foreign principal cannot authorize an Experience or spend owner Hope',t=>exercise(t,{experience:'foreign'}));
test('GM offers contextual Experience button and owner pays exactly once without another inference',t=>exercise(t,{button:'approve',faces:[8,3]}));
test('natural language Experience request can receive approved contextual button',t=>exercise(t,{button:'requested',faces:[8,3]}));
test('owner may roll without taking optional contextual Experience',t=>exercise(t,{button:'skip'}));
test('forged unoffered Experience button cannot spend Hope',t=>exercise(t,{button:'unoffered'}));
test('altered Experience button label cannot authorize payment',t=>exercise(t,{button:'tampered'}));
test('foreign owner cannot use contextual Experience button',t=>exercise(t,{button:'foreign'}));
test('contextual Experience transaction fault leaves original roll and Hope intact',t=>exercise(t,{button:'fault',faces:[8,3]}));
test('later conversational Experience request offers a button against existing terms and charges only once',t=>exercise(t,{followup:'approve',faces:[8,3]}));
test('later conversational Experience may be ignored and cannot apply after original roll',t=>exercise(t,{followup:'skip'}));
test('later unrelated conversation does not create an Experience offer',t=>exercise(t,{followup:'unrelated'}));
test('later invented Experience index cannot publish a control',t=>exercise(t,{followup:'invented'}));
test('later Experience failed narration cannot publish a control',t=>exercise(t,{followup:'narration_failure'}));
test('later Experience tampered control cannot pay',t=>exercise(t,{followup:'tampered'}));
test('later Experience foreign control cannot pay',t=>exercise(t,{followup:'foreign'}));
test('later Experience lost send response cannot resend or pay',t=>exercise(t,{followup:'lost_send'}));
test('later Experience known response recovers exact readback without a second send',t=>exercise(t,{followup:'known_response',faces:[8,3]}));
test('later alternative Experience can replace the original offered option without double spending',t=>exercise(t,{button:'approve',followup:'alternative',faces:[8,3]}));
test('original contextual Experience remains selectable after an alternative is delivered',t=>exercise(t,{button:'approve',followup:'alternative_initial',faces:[8,3]}));
test('paid contextual Experience composes with source-bound situational Advantage',t=>exercise(t,{button:'approve',odds:'advantage',faces:[8,3,4]}));
test('paid contextual Experience composes with source-bound situational Disadvantage',t=>exercise(t,{button:'approve',odds:'disadvantage',faces:[10,5,3]}));
test('additional conversational Experience retains prior paid terms and spends only its own Hope',t=>exercise(t,{button:'approve',followup:'alternative_stack',faces:[8,3]}));
test('additional Experience replacement write fault preserves first cost and permits safe retry',t=>exercise(t,{button:'approve',followup:'alternative_stack_fault',faces:[8,3]}));
test('tampered inherited Experience receipt prevents final roll without drawing dice',t=>exercise(t,{button:'approve',followup:'alternative_stack_tamper',faces:[8,3]}));

test('SRD p. 51: default root presents bundled recovery movement and narrates both receipts',t=>exercise(t,{kind:'condition_recovery',faces:[2,2],bundle:true}));

test('SRD p. 73 and Modern Equipment: default root rolls silent movement with Quiet Armor',t=>exercise(t,{faces:[9,1],silent:true}));

test('SRD pp. 51-52: default root settles and reports success-dependent recovery movement',t=>exercise(t,{kind:'condition_recovery',faces:[2,2],bundle:'after_success'}));
test('SRD pp. 51-52: default root preserves position on failed success-dependent recovery',t=>exercise(t,{kind:'condition_recovery',faces:[1,2],bundle:'after_success'}));

// SRD pp. 49,83: use the approved Experience even with zero Hope.
test('Mnemonic Potion qualifies a free owner-confirmed Experience and replay',t=>exercise(t,{button:'approve',mnemonic:true,faces:[8,3]}));
test('Mnemonic Potion remains available when the owner skips the Experience',t=>exercise(t,{button:'skip',mnemonic:true,faces:[12,1]}));
test('Mnemonic Potion waiver rolls back on failed Experience replacement',t=>exercise(t,{button:'fault',mnemonic:true,faces:[8,3]}));
test('Mnemonic Potion qualifies a later conversational Experience at zero Hope',t=>exercise(t,{followup:'approve',mnemonic:true,faces:[8,3]}));
