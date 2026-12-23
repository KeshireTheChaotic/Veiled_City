import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

 async function registeredAttack(t,f,inventory,{targetId='npc',peer=false,faces=[12,1,5],requestExtras={},reviewDecision=null,inspectReview=null,travel=null,pull=false,rollbackActivation=null,retryAfterRollback=false}={}){
 const root=f.f;
 const {sheetWeapons}=await import('../../src/v2/rules/pc-attack.js');
 const {createOwnerRollController}=await import('../../src/v2/rules/owner-roll-controller.js');
 const {createRollActionLifecycle}=await import('../../src/v2/rules/roll-action-lifecycle.js');
 const {createDiscordRollNotices}=await import('../../src/v2/discord-roll-notices.js');
 const {createDiscordOwnerRollChoices}=await import('../../src/v2/discord-owner-roll-choices.js');
 const {openComponentDecisionStore}=await import('../../src/v2/component-decision-store.js');
  const s=await f.authoredSource('pc',travel?(travel.after?'I attack the figure, then step back.':'I close to the figure, then attack.'):'I attack the figure.'),gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
  const range=f.rules.inspectEncounterRange('c','s','pc',targetId,f.options),request={campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:s.id,sourceRevision:s.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,resolution:'requires_roll',npcId:targetId,expectedRangeHash:hash(range),weapon:sheetWeapons({inventory})[0],...(peer?{peerTargetRef:f.contact.targetRef}:{}),...requestExtras};
  if(pull)request.forcedMovement={updates:[{actorId:'pc',band:'Melee',expectedRangeHash:hash(range)}]};
  let movement=null,projected;
  if(travel){
   const {campaignId,sceneId,actorId,sourceRef,sourceRevision,gmSourceRef,gmSourceRevision,resolution}=request;
   movement={campaignId,sceneId,actorId,sourceRef,sourceRevision,gmSourceRef,gmSourceRevision,resolution,distance:'Very Close',updates:[{npcId:targetId,band:travel.band,expectedRangeHash:hash(range)}]};
   if(!travel.after){projected=f.rules.previewNativePcMovement(movement,f.options).after;request.expectedRangeHash=hash(projected[0]);if(pull)request.forcedMovement.updates[0].expectedRangeHash=hash(projected[0]);}
  }
  const preview=f.rules.previewPcAttack(request,f.options,undefined,projected),input={declaration:s.text,difficulty:preview.difficulty,trait:preview.trait,stakes:'On success, resolve the attack. On failure, the attempt remains unresolved.',effect:{kind:'attack',request,...(movement?{movement,...(travel.after?{movementAfter:true,...(travel.hitBand?{movementHitBands:[travel.hitBand]}:{})}:{})}:{})}};
  const p=f.rules.prepareNativeOwnerActionRollPlan(input,f.options),q=p.prospectiveRequest.id;let draws=0,choices,reviewInteraction=null;
  const decisions=openComponentDecisionStore(),seen=new WeakSet();t.after(()=>{choices?.close();decisions.close();});
  const options=()=>({...f.options,readOwnerRollChoice:id=>choices?.readRecorded(id),rng:()=>faces[draws++]});
  f.rules.activateNativeOwnerActionRoll('c',s.id,options());
  const ports=f.rules.nativeOwnerActionRollPorts('c',q,options()),notices=createDiscordRollNotices({client:root.client,sceneStore:root.root.sceneStore,sourceAuthority:f.options.sourceAuthority,rollStore:f.rules.rolls,preparation:ports.preparation});
  choices=createDiscordOwnerRollChoices({client:root.client,sceneStore:root.root.sceneStore,sourceAuthority:f.options.sourceAuthority,rollStore:f.rules.rolls,preparation:ports.preparation,notices,decisionStore:decisions,clock:()=>30000,wasObserved:e=>seen.has(e),rebindRequest:()=>f.rules.inspectNativeOwnerActionRollBinding('c',q,options())});
  const lifecycle=createRollActionLifecycle({sourceAuthority:f.options.sourceAuthority,preparation:ports.preparation,rollStore:f.rules.rolls,actionStore:f.rules,ownerInspector:ports.ownerInspector});
  const controller=createOwnerRollController({actionStore:f.rules,sourceAuthority:f.options.sourceAuthority,preparation:ports.preparation,lifecycle,ownerInspector:ports.ownerInspector,notices,choices,featureOptions:{...f.options,readRollReviewInteraction:id=>reviewInteraction?.binding.id===id?reviewInteraction:null},rng:options().rng});
  await controller.publish('c',q);root.sent.at(-1).createdTimestamp=10000;
  const e={id:'registered-lifecycle-attack',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:20000,isChatInputCommand:()=>true,commandName:'vc-roll',options:{getSubcommand:()=> 'resolve',getString:()=>q}};
  seen.add(e);await assert.rejects(controller.resolve(e),/GM roll arbitration/);
  f.rules.recordGmRollPass(gm,{campaignId:'c',requestRef:q},f.options);
  const recorded=choices.readRecorded(e.id);
  if(rollbackActivation){
   const snapshot=()=>({life:f.rules.readPcLife('c','pc'),fear:f.rules.fear.readPool('c'),action:f.rules.read('c',q),request:f.rules.rolls.readRequest('c',q),range:f.rules.inspectEncounterRange('c','s','pc',targetId,f.options),activation:f.rules.inspectWeaponActivation('c','pc',request.weapon,rollbackActivation,f.options),attempt:f.rules.rolls.readDiceAttempt('c',q),result:f.rules.rolls.readResultForRequest('c',q),attack:f.rules.readPcAttack('c',q),cost:f.rules.readPcAttackCost('c',q),intrinsic:f.rules.readNativeOwnerActionIntrinsic('c',q),movement:f.rules.readNativePcNoRoll('c',s.id),notice:f.rules.rolls.readReviewNotice('c',q,'success_cost'),sent:root.sent.length});
   const before=snapshot();assert.equal(before.attempt,null);assert.equal(before.activation.used,0);let faults=0;
   const faultOptions={...options(),check(){
    f.options.check();
    const attempt=f.rules.rolls.readDiceAttempt('c',q);
    if(attempt?.status==='claimed'){
     faults++;assert.equal(draws,0);assert.throws(()=>f.rules.inspectWeaponActivation('c','pc',request.weapon,rollbackActivation,f.options),/limit reached/);
     throw Error('NC3 injected post-claim authority failure');
    }
   }};
   assert.throws(()=>f.rules.drawNativeOwnerActionRoll('c',q,recorded,faultOptions),/NC3 injected post-claim authority failure/);
   assert.equal(faults,1);assert.equal(draws,0);assert.deepEqual(snapshot(),before);
   if(!retryAfterRollback){f.restart();assert.deepEqual(snapshot(),before);return q;}
  }
  f.rules.drawNativeOwnerActionRoll('c',q,recorded,options());
  const recoveryBinding={id:e.id,campaignId:'c',sceneId:'s',requestRef:q,actorId:'pc',principal:'u',channelId:'private'};
  let projection=await controller.resumeRecorded(recoveryBinding);
  if(reviewDecision!==null){
   assert.equal(projection.status,'awaiting_owner_roll_review');
   const review=f.rules.rolls.readReviewNotice('c',q,'success_cost'),message=root.sent.find(m=>m.id===review?.messageId);
   assert.ok(message);assert.equal(f.rules.readPcAttack('c',q),null);
   inspectReview?.({q,review,message,draws});
   message.createdTimestamp=25000;
   const event={id:'registered-lifecycle-review',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message,customId:'vk2rr:'+reviewDecision+':'+q,isButton:()=>true,createdTimestamp:26000};
   const binding={id:event.id,kind:'discord_command',campaignId:'c',sceneId:'s',actorId:'pc',principal:'u',channelId:'private',requestRef:q,commandHash:hash(['button','review',q,event.createdTimestamp,message.id,reviewDecision])};
   reviewInteraction={ack:'deferred',processing:'pending',binding,bindingHash:hash(binding)};
   projection=await controller.resolveReview(event,binding,{decision:reviewDecision,check(){}});
   assert.deepEqual(controller.recoverCommitted(recoveryBinding).result,projection);
  }

 assert.equal(draws,faces.length);return q;
}

 // M.03.18: House ADVERSARY_COMPENDIUM.md, Executioner / No Appeal.
 // Actual temporary clearance can trigger the reaction even in a bundled
 // spotlight. Existing current geometry must still qualify the reaction.
async function exerciseNpcClearTravel(t,{terminalFault=false,passOnly=false,drift=false}={}){
 const {nativeFeatureUseFixture}=await import('./helpers/native-feature-use-fixture.mjs');
 const f=await nativeFeatureUseFixture(t,{profileRef:'adversary:ritual-enforcement-team',additionalNpcs:[{actorId:'executioner',profileRef:'adversary:pale-court-executioner'}],pairwiseRanges:[{first:'pc',second:'executioner',band:'Close'},{first:'npc',second:'executioner',band:'Close'}]}),root=f.f;
 const reactionContact=f.observeTarget('executioner');
 const inventory=[{id:'condition-weapon',name:'Rime Scepter',trait:'Knowledge',range:'Close',damage_die:8,damage_modifier:6,damage_type:'magic',equipped:true,tier:3,hands:1,weapon_slot:'primary'}],old=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=old(id);pc.data={...pc.data,inventory,proficiency:1,traits:{...pc.data.traits,Knowledge:2},evasion:12,thresholds:{major:5,severe:10}};return pc;};
 await registeredAttack(t,f,inventory);
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const condition=f.rules.readNativeNpcConditionWindow('c','npc').conditions[0],move='after_clear:npc:'+condition.id+':Very Close';
 const fear=f.rules.fear.readPool('c').amount,stress=f.rules.inspectEncounterNpc('c','s','executioner',f.options).stress.current,spot=f.rules.readSpotlightCount('c','encounter','executioner');
 let draws=0,reactions=0,clearSelections=0;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>{draws++;throw Error('No dice for clearance or No Appeal');};
 root.rootOptions.provider={async generate(p){const c=p.context;
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(c.purpose==='npc_spotlight'){
   if(c.options.includes(move)){clearSelections++;return {text:JSON.stringify({move,distance:'Very Close',bands:[{actorId:'executioner',band:'Close'}]})};}
   const reaction=c.options.find(v=>v.startsWith('condition_reaction:executioner:'));
   if(!reaction)return {text:'{"move":"pass"}'};
   reactions++;
   assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions[0].status,'cleared');
   assert.equal(f.rules.inspectEncounterRange('c','s','npc','pc',f.options).band,'Close','immediate reaction precedes voluntary travel');
   if(terminalFault){
    const {DatabaseSync}=await import('node:sqlite'),{join}=await import('node:path'),db=new DatabaseSync(join(root.directory,'actions.sqlite'));
    try{db.exec("CREATE TRIGGER nc3_npc_clear_terminal_fault BEFORE INSERT ON vk3_action_events WHEN NEW.source LIKE 'npc-post-clear-terminal:%' BEGIN SELECT RAISE(ABORT,'NC3 NPC staged terminal write fault'); END;");}finally{db.close();}
    return {text:'{"move":"pass"}'};
   }
   if(passOnly)return {text:'{"move":"pass"}'};
   return {text:JSON.stringify({move:reaction,distance:'Very Close',bands:[{actorId:'pc',band:'Close'}]})};
  }
  return {text:'The tall figure struggles against the ice.',materialClaims:[]};
 }};
 f.restart();const source=await f.authoredSource('pc','I watch the frozen figure.'),origin=f.options.sourceAuthority.eventForReference(source.id);
 const message={id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false};
 root.client.emit('messageCreate',message);await root.root.drain();if(!terminalFault)assert.deepEqual(root.errors,[]);
 const cleared=f.rules.readNativeNpcConditionWindow('c','npc').conditions[0];
 assert.equal(cleared.status,'cleared');
 assert.equal(draws,0);assert.equal(f.rules.fear.readPool('c').amount,fear-1);
 assert.equal(reactions,1,'bundled clearance must not suppress an otherwise eligible immediate reaction');
 const ref='npc-condition-reaction:'+hash([cleared.clearRef,'executioner','adversary:pale-court-executioner:no-appeal']),receipt=f.rules.readNpcSpotlightMovement('c',ref);
 if(terminalFault||passOnly){
  const {DatabaseSync}=await import('node:sqlite'),{join}=await import('node:path');
  const q='npc-clear:'+hash(['c',source.id,source.revision,condition.id]),clear=f.rules.readNpcTemporaryConditionClear('c',q),stage=f.rules.readNpcClearMovementPlan('c',q),attempt='npc-spotlight:'+hash(['c',source.id,source.revision,clear.id]),originAttempt='npc-spotlight:'+hash(['c',source.id,source.revision]);
  assert.ok(clear);assert.equal(cleared.clearRef,clear.id);assert.ok(stage);assert.equal(stage.clearRef,clear.id);assert.equal(stage.clearHash,hash(clear));assert.equal(stage.effectsCommitted,false);
  const journal=()=>{const db=new DatabaseSync(join(root.directory,'actions.sqlite'),{readOnly:true});try{return db.prepare("SELECT source,data FROM vk3_action_events WHERE campaign=? AND source IN (?,?) ORDER BY rowid").all('c','npc-post-clear-resolution:'+hash(q),'npc-post-clear-terminal:'+hash(q));}finally{db.close();}};
  const snapshot=()=>({clear:f.rules.readNpcTemporaryConditionClear('c',q),stage:f.rules.readNpcClearMovementPlan('c',q),journal:journal(),move:f.rules.readNpcSpotlightMovement('c',q),reaction:f.rules.readNpcSpotlightMovement('c',ref),condition:f.rules.readNativeNpcConditionWindow('c','npc'),ranges:[['npc','pc'],['npc','executioner'],['pc','executioner']].map(([a,b])=>f.rules.inspectEncounterRange('c','s',a,b,f.options)),life:f.rules.readPcLife('c','pc'),fear:f.rules.fear.readPool('c'),npc:f.rules.inspectEncounterNpc('c','s','executioner',f.options),spot:f.rules.readSpotlightCount('c','encounter','executioner'),clearingSpot:f.rules.readSpotlightCount('c','encounter','npc'),op:root.root.knowledgeStore.proposal('c',attempt),pass:root.root.knowledgeStore.proposal('c',attempt+':decision'),notice:root.root.knowledgeStore.proposal('c',originAttempt+':notice'),delivery:root.root.knowledgeStore.proposal('c',originAttempt+':notice:response')});
  const held=snapshot();
  if(passOnly){
   assert.equal(held.journal.length,2);const [resolution,terminal]=held.journal.map(v=>JSON.parse(v.data));
   assert.equal(held.pass.move,'pass');assert.equal(resolution.move,'pass');assert.equal(resolution.planHash,hash(stage));assert.equal(resolution.decisionHash,hash(held.pass));assert.equal(resolution.reactionRef,null);
   assert.ok(held.move);assert.equal(terminal.effectsCommitted,true);assert.equal(terminal.resolutionHash,hash(resolution));assert.equal(terminal.movementRef,held.move.id);assert.equal(terminal.movementHash,hash(held.move));assert.equal(terminal.band,'Very Close');assert.equal(terminal.reason,null);
   assert.equal(held.reaction,null);assert.equal(held.ranges[0].band,'Very Close');assert.equal(held.ranges[1].band,'Close');assert.equal(held.ranges[2].band,'Close');assert.equal(held.npc.stress.current,stress);assert.deepEqual(held.spot,spot);assert.equal(held.clearingSpot.count,1);assert.equal(clearSelections,1);assert.equal(reactions,1);assert.equal(draws,0);
   const notices=root.sent.filter(m=>m.content?.includes('overcomes the temporary Restrained condition'));assert.equal(notices.length,1);assert.doesNotMatch(notices[0].content,/It moves|Very Close/);
   assert.equal(root.sent.filter(m=>m.content?.includes('moves to Very Close range.')).length,1);
   // Keep the original decision and movement intact. A changed terminal must never authorize replay.
   const db=new DatabaseSync(join(root.directory,'actions.sqlite'));
   try{
    const write=db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?');
    const replay=()=>f.rules.settleNpcClearMovement('c',q,source,f.options);
    const invalidHash='0'.repeat(64);
    for(const change of [{band:'Far'},{reason:'invented'},{effectsCommitted:false},{id:terminal.id+'-changed'},
     {movementRef:'invented'},{movementHash:invalidHash},{resolutionHash:invalidHash},{decisionHash:invalidHash}]){
     write.run(JSON.stringify({...terminal,...change}),'c',terminal.id);
     try{assert.throws(replay,/Clearance continuation receipt changed/,JSON.stringify(change));}
     finally{write.run(held.journal[1].data,'c',terminal.id);}
     assert.deepEqual(replay(),terminal);
    }
   }finally{db.close();}
   assert.deepEqual(snapshot(),held);
   const sent=root.sent.length,replies=root.replies.length;f.restart();root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(snapshot(),held);assert.equal(clearSelections,1);assert.equal(reactions,1);assert.equal(draws,0);assert.equal(root.sent.length,sent);assert.equal(root.replies.length,replies);
   return;
  }
  assert.match(root.errors.map(v=>v.message).join(' '),/NC3 NPC staged terminal write fault/);assert.deepEqual(held.journal,[]);assert.equal(held.move,null);assert.equal(held.reaction,null);assert.ok(held.op);assert.equal(held.pass.move,'pass');assert.equal(held.notice.receiptRef,clear.id);assert.equal(held.notice.planHash,hash(stage));assert.ok(held.delivery.messageId);
  assert.equal(held.npc.stress.current,stress);assert.deepEqual(held.spot,spot);assert.equal(held.clearingSpot.count,1);assert.ok(held.ranges.every(r=>r.band==='Close'));assert.equal(clearSelections,1);assert.equal(reactions,1);assert.equal(draws,0);
  const notices=()=>root.sent.filter(m=>m.content?.includes('overcomes the temporary Restrained condition'));assert.equal(notices().length,1);assert.doesNotMatch(notices()[0].content,/It moves|Very Close/);
  const db=new DatabaseSync(join(root.directory,'actions.sqlite'));try{db.exec('DROP TRIGGER nc3_npc_clear_terminal_fault');}finally{db.close();}
  // A retained pass and delivered notice are not a current eligibility proof.
  const ports={...f.options,knowledgeStore:root.root.knowledgeStore,check:()=>{}};
  assert.throws(()=>f.rules.settleNpcClearMovement('c',q,source,ports),/Current immediate reaction discovery proof required/);
  assert.deepEqual(snapshot(),held);
  let checks=0;
  assert.throws(()=>f.rules.settleNpcClearMovement('c',q,source,{...ports,verifyClearancePass:()=>{checks++;throw Error('NC5 current scope refusal');}}),/NC5 current scope refusal/);
  assert.equal(checks,1);assert.deepEqual(snapshot(),held);
  console.log('NC5 saved pass requires current proof; no resolution or movement written');
  if(drift)f.rules.recordTargeting({...reactionContact.request,id:'nc5-revoked-reaction-contact',availability:'unavailable',description:null,expectedRevision:reactionContact.revision},f.options);
  const sent=root.sent.length,replies=root.replies.length;root.errors.length=0;
  f.restart();assert.deepEqual(snapshot(),held);root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);
  const resumed=snapshot();
  if(drift){assert.deepEqual(resumed,held);assert.equal(root.sent.length,sent);}
  else{
   assert.equal(resumed.journal.length,2);
   const [resolution,terminal]=resumed.journal.map(v=>JSON.parse(v.data));
   assert.equal(resolution.move,'pass');assert.equal(resolution.planHash,hash(stage));assert.equal(resolution.decisionHash,hash(held.pass));
   assert.equal(terminal.effectsCommitted,true);assert.equal(terminal.movementRef,resumed.move.id);assert.equal(terminal.movementHash,hash(resumed.move));assert.equal(resumed.ranges[0].band,'Very Close');
   for(const k of ['clear','stage','reaction','condition','life','fear','npc','spot','clearingSpot','op','pass','notice','delivery'])assert.deepEqual(resumed[k],held[k],k);
   assert.equal(root.sent.length,sent+1);assert.equal(root.sent.filter(m=>m.content?.includes('moves to Very Close range.')).length,1);
  }
  assert.equal(clearSelections,1);assert.equal(reactions,1);assert.equal(draws,0);assert.equal(root.replies.length,replies);assert.equal(notices().length,1);
  const finalSent=root.sent.length;
  f.restart();root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(snapshot(),resumed);assert.equal(root.sent.length,finalSent);assert.equal(clearSelections,1);assert.equal(reactions,1);assert.equal(draws,0);
  console.log('NC5 NPC clearance cold replay '+JSON.stringify({drift,terminal:resumed.journal.length,range:resumed.ranges[0].band}));
  return;
 }
 assert.ok(receipt);assert.equal(receipt.cost.npcStress,1);assert.equal(receipt.cost.fear,0);
 assert.equal(f.rules.inspectEncounterNpc('c','s','executioner',f.options).stress.current,stress+1);
 assert.deepEqual(f.rules.readSpotlightCount('c','encounter','executioner'),spot);
 f.restart();root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(reactions,1);assert.equal(draws,0);assert.deepEqual(f.rules.readNpcSpotlightMovement('c',ref),receipt);
}
test('No Appeal considers a committed bundled clearance and travel',t=>exerciseNpcClearTravel(t));
test('NC5 cold duplicate resumes exact paid NPC clearance with saved pass',t=>exerciseNpcClearTravel(t,{terminalFault:true}));
test('NC5 cold duplicate refuses saved NPC clearance after actual reaction contact withdrawal',t=>exerciseNpcClearTravel(t,{terminalFault:true,drift:true}));
test('NPC clearance explicit pass commits original staged movement exactly once',t=>exerciseNpcClearTravel(t,{passOnly:true}));
