import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/nc02-typed-defense-fixture.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
import {createDiscordIntake} from '../../src/v2/discord-intake.js';
import {createDiscordMessageReader} from '../../src/v2/discord-message-reader.js';
import {createCanonicalActorReaders} from '../../src/v2/canonical-actor-readers.js';
import {createSourceAuthority} from '../../src/v2/source-authority.js';
for(const entry of [{name:'known response',fault:'delivery'},{name:'unknown response',fault:'missing'},{name:'changed private audience on recovery',fault:'audience'},{name:'native settlement interruption',fault:'fiction'},{name:'edited predecessor readback',fault:'readback'},{name:'later same scene turn',fault:'stale'},{name:'interrupted GM selection notice known response',fault:'selection-known'},{name:'interrupted GM selection notice lost response',fault:'selection-lost'}].filter(v=>!process.env.VK2_NC4_FAULT||v.fault===process.env.VK2_NC4_FAULT))test('NC4 terminal causal fault: '+entry.name,async t=>{
 Object.assign(entry,{hp:5,weapon:'Arc Wand',trait:'Presence',cost:2,order:['pc2','npc','pc3'],defend:['pc2','pc3'],faces:[[12,6],[12,12],[8,8],[4,4]],fear:true});
 const pc=(id,user,accursed)=>({id,guild_id:'c',owner_user_id:user,status:'active',name:id+' figure',data:{level:8,proficiency:1,resources:{hp:{current:0,max:6},armor:{current:0,max:6},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:accursed?{major:22,severe:46}:{major:21,severe:44},inventory:[{...inventoryExchangeCatalog(accursed?'Circle-Forged Dreadplate':'Legendary Leather Armor'),id:'armor-'+id,category:'armor',tier:4,equipped:true}]}});
 const f=await nativeFeatureUseFixture(t,{extraPc:pc('pc2','u2',true),extraPcs:[pc('pc3','u3',entry.secondAccursed)],stressMarked:4,hpMarked:entry.hp,hope:3,level:8,profileRef:'adversary:pale-court-fixer',initialRange:'Melee',pairwiseRanges:['pc2','pc3'].map(id=>({first:'npc',second:id,band:'Melee'}))});
 const root=f.f,old=root.repository.getCharacter,item={...inventoryExchangeCatalog(entry.weapon),id:'canonical-bouncing',equipped:true};
 root.repository.getCharacter=id=>{const c=old(id);if(id==='pc')c.data={...c.data,inventory:[item],traits:{[entry.trait]:2},proficiency:1};return c;};
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'})),roster=f.rules.readEncounterRoster('c','s','1');
 f.rules.extendEncounter({campaignId:'c',sceneId:'s',id:'nc2-variable-range',sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:roster.revision,npcs:[],ranges:['pc2','pc3'].map(id=>({first:'pc',second:id,band:'Melee'}))},{...f.options,sourceAuthority:f.options.gmSourceAuthority});
 const peerContact=id=>f.rules.recordTargeting({...f.contact.request,id:'nc2-variable-'+id,targetActorId:id,sourceRef:gm.id,sourceRevision:gm.revision,expectedRevision:0},f.options);
 const contacts={npc:f.contact,pc2:peerContact('pc2'),pc3:peerContact('pc3')},first=contacts[entry.order[0]].targetRef,additional=entry.order.slice(1).map(id=>contacts[id].targetRef);
 const source=await f.authoredSource('pc','I mark '+entry.cost+' Stress to strike the guard and both figures with my '+entry.weapon+' using Bouncing.');
 const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const before=Object.fromEntries(['pc','pc2','pc3'].map(id=>[id,f.rules.readPcLife('c',id)])),fear=f.rules.fear.readPool('c'),npcBefore=f.rules.inspectEncounterNpc('c','s','npc',f.options);
 const matches=p=>Array.isArray(p.targets)?p.secondary==='subset'&&p.targets.some(t=>t.target_ref===first&&additional.every(ref=>t.additional_targets?.includes(ref))):p.target_ref===first&&additional.every(ref=>p.additional_targets?.includes(ref));
 assert.ok(authority.context(source).operations.some(v=>v.action.kind==='attack.npc'&&v.action.parameters.weapon===entry.weapon&&matches(v.action.parameters)), 'Qualified Bouncing subset missing');
 assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const draws=[],packets=[];let staleRef=null;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;
 root.rootOptions.rng=sides=>{const next=entry.faces[draws.length];assert.ok(next,'unexpected entropy '+sides);assert.equal(sides,next[0]);draws.push([sides,next[1]]);return next[1];};
 root.rootOptions.provider={async generate({context:c}){
  packets.push(structuredClone(c));
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='native_intent_adjudication'){
   if(c.options.some(v=>v.kind==='blaze.final_action')){assert.deepEqual(c.options.map(v=>v.kind),['blaze.final_action']);return {text:JSON.stringify({decision:'resolve',option:c.options[0].index,declaration:c.utterance,distance:null,bands:[]})};}
   const option=c.options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon===entry.weapon&&matches(v.parameters));
   assert.ok(option,JSON.stringify(c.options));return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:entry.trait,difficulty:12,stakes:'Strike the three declared targets.',additional_targets:additional,...(option.parameters.secondary?{target_ref:first}:{})})};
  }
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='post_roll_gm_move'){
   assert.deepEqual(c.options,['fiction_only','defer']);assert.equal(c.attackerDeathState,'dead');
   if(entry.fault==='readback'){
    const final=root.sent.find(m=>m.content==='The emergency bell rings. Your character dies.');assert.ok(final);const original=root.channel.messages.fetch;
    root.channel.messages.fetch=async args=>{const m=await original(args);return args.message===final.id?{...m,content:'Edited terminal narration.'}:m;};
   }
   if(entry.fault==='stale'){
    // A real newly admitted peer declaration and competing native turn claim.
    // Build readers from the CURRENT restarted root, not the fixture's closed
    // pre-restart authority. Verify this fault actually fires outside inference.
    const channel=await root.guild.channels.fetch('private-pc2'),message={id:'nc4-later-peer-turn',guildId:'c',channelId:channel.id,author:{id:'u2',bot:false},content:'I wait by the doorway.',webhookId:null,system:false},fetch=channel.messages.fetch;
    channel.messages.fetch=async args=>args.message===message.id?message:fetch(args);
    const sceneStore=root.root.sceneStore,reader=createDiscordMessageReader({client:root.client}),canonical=createCanonicalActorReaders({sceneStore,actionStore:root.root.actionStore,characterRepository:root.repository});
    const sourceAuthority=createSourceAuthority({...canonical.readers,sourceRegistry:f.registry});
    const event=await createDiscordIntake({sceneStore,messageReader:reader}).ingest({guildId:'c',channelId:channel.id,sceneId:'s',messageId:message.id,userId:'u2',actorId:'pc2',mode:'private',ownerUserId:'u2',gmRoleId:'gm'});
    const next=sourceAuthority.authenticate(event);assert.ok(sourceAuthority.revalidate(next));
    const claim=f.turns.claim({campaignId:'c',sourceRef:next.id,sourceRevision:next.revision,sceneId:'s'});assert.equal(claim.status,'claimed');staleRef=next.id;
   }
   return {text:'{"move":"fiction_only"}'};
  }
  if(c.purpose==='terminal_blaze_consequence'){assert.equal(c.originalDeclaration,'I strike the emergency bell with my fist.');assert.equal(c.deathCommitted,true);assert.equal(c.automatic,true);return {text:'The emergency bell rings. Your character dies.',materialClaims:[{segment:0,kind:'mechanical_result',excerpt:'Your character dies.',receipt:c.committedReceipts.find(r=>r.effect==='death')}]};}
  if(c.purpose==='post_roll_consequence'){assert.equal(c.terminalFinalActionAlreadyNarrated,true);assert.equal(c.attackerDeathState,'dead');assert.equal(c.mechanicalConsequencesPending,false);assert.equal(c.fictionOnlyGmMove,true);assert.equal(c.committedIntrinsicEffect.attacks.length,3);assert.ok(!JSON.stringify(c).includes('peerChildRefs'));assert.ok(!JSON.stringify(c).includes('termsHash'));return {text:'Before the final bell rang, an alarm flare lit the doorway.',materialClaims:[]};}
  return {text:'The figures stand near the doorway.',materialClaims:[]};
 }};
 f.restart();const origin=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);assert.ok(plan,JSON.stringify({errors:root.errors,replies:root.replies,sent:root.sent}));const q=plan.prospectiveRequest.id;
 assert.deepEqual(plan.hostileCohort.targets.map(v=>v.actorId),entry.order);
 assert.deepEqual(plan.hostileCohort.peerDefenders.map(v=>[v.actorId,v.targetIndex]),entry.order.flatMap((id,i)=>id==='npc'?[]:[[id,i]]));assert.ok(plan.hostileCohort.peerDefenders.every(d=>!d.terms));
 assert.match(plan.input.stakes,/no player resource gains/);assert.match(plan.input.stakes,new RegExp('Rolling marks '+entry.cost+' Stress'));
 const notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);notice.createdTimestamp=10000;
 const roll={id:'nc2-variable-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)};
 root.client.emit('interactionCreate',roll);await root.root.drain();assert.deepEqual(root.errors,[]);
 const attack=f.rules.readPcAttack('c',q),settlement=f.rules.readActionRollSettlement('c',q),children=f.rules.readPeerHits('c',q);
 assert.equal(settlement.playerGainsSuppressed,true);assert.equal(settlement.effects.hopeGain,0);assert.equal(settlement.effects.stressCleared,0);assert.equal(settlement.effects.fearGain,Number(!!entry.fear));
 assert.equal(f.rules.readPcAttackCost('c',q).stressAfter.current,4+entry.cost);
 assert.deepEqual(attack.targets.map(v=>[v.npcId,v.hit]),entry.order.map(id=>[id,true]));assert.deepEqual(children.map(h=>h.npcId),entry.order.filter(id=>id!=='npc'));
 assert.ok(attack.targets.find(v=>v.npcId==='npc').marks>0);assert.ok(f.rules.inspectEncounterNpc('c','s','npc',f.options).hp.current<npcBefore.hp.current);
 assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(f.rules.readPeerHitCompletion('c',q),null);
 assert.deepEqual(draws,entry.faces.slice(0,3));for(const id of ['pc2','pc3'])assert.deepEqual(f.rules.readPcLife('c',id),before[id]);




 const accursed=children.find(h=>h.npcId==='pc2'),ordinary=children.find(h=>h.npcId==='pc3');
 assert.ok(accursed.peerTarget.hpMarkStress);assert.equal(ordinary.peerTarget.hpMarkStress,undefined);assert.equal(attack.damage.total,14);
 const controls=[],press=async(msg,button,id,user='u2',channel='private-pc2')=>{assert.ok(msg,id);assert.ok(button,id);const e={...roll,id,channelId:channel,user:{id:user,bot:false},message:msg,customId:button.custom_id,createdTimestamp:26000};controls.push(e);root.client.emit('interactionCreate',e);await root.root.drain();return e;};
 const prompt=id=>root.sent.findLast(m=>m.channelId==='private-'+id&&m.components?.some(r=>r.components.some(b=>b.custom_id?.endsWith(':noarmor'))));
 const button=m=>m.components.flatMap(r=>r.components).find(b=>b.custom_id?.endsWith(':noarmor'));
 const lastControl=label=>root.sent.findLast(m=>m.channelId==='private'&&m.components?.some(r=>r.components.some(b=>b.label===label)));
 const attackerBefore=f.rules.readPcLife('c','pc');assert.equal(attackerBefore.life.stress.current,6);assert.equal(attackerBefore.defenses.hp.current,5);
 await press(prompt('pc3'),button(prompt('pc3')),'nc2-sibling-defense','u3','private-pc3');assert.deepEqual(root.errors,[]);
 const secondReceipt=f.rules.readIncomingDamage('c',ordinary.id);assert.ok(secondReceipt);assert.equal(secondReceipt.outcome.hpMarks,1);
 root.restart();
 await press(prompt('pc2'),button(prompt('pc2')),'nc2-retaliation-defense');assert.deepEqual(root.errors,[]);
 const firstReceipt=f.rules.readIncomingDamage('c',accursed.id);assert.ok(firstReceipt);assert.equal(firstReceipt.outcome.hpMarks,1);
 const retaliation=firstReceipt.outcome.retaliationRoll,ref=retaliation.deathRef;
 assert.equal(retaliation.face,4);assert.equal(retaliation.hpMarked,1);assert.equal(retaliation.stressMarked,0);assert.equal(ref,accursed.id+':retaliation');assert.deepEqual(retaliation.before,attackerBefore);assert.equal(retaliation.after.defenses.hp.current,6);
 const pending=f.rules.readPeerHitCompletion('c',q);assert.equal(pending.attackerDeathRef,ref);assert.equal(pending.deathPending,true);assert.equal(pending.children.length,2);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(f.rules.readGmRollConsequence('c',q),null);assert.equal(f.rules.readIncomingDeathOutcome('c',ref),null);assert.deepEqual(draws,entry.faces);
 const review=lastControl('I reviewed these risks');assert.ok(review);await press(review,review.components.flatMap(r=>r.components).find(b=>b.label==='I reviewed these risks'),'nc2-attacker-review','u','private');assert.deepEqual(root.errors,[]);
 const move=lastControl('Blaze of Glory');assert.ok(move);await press(move,move.components.flatMap(r=>r.components).find(b=>b.label==='Blaze of Glory'),'nc2-attacker-blaze','u','private');assert.deepEqual(root.errors,[]);
 const chosen=f.rules.readIncomingDeathOutcome('c',ref);assert.equal(chosen.status,'awaiting_final_action');assert.equal(chosen.after.life.deathState.status,'blaze_pending');assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(f.rules.readPeerHitCompletion('c',q).deathPending,true);assert.equal(f.rules.readIncomingBlazeCritical('c',ref),null);
 assert.equal(packets.filter(p=>p.purpose==='post_roll_consequence'||p.purpose==='post_roll_gm_move').length,0);
 const declaration={id:'nc2-blaze-final-declaration',guildId:'c',channelId:'private',author:{id:'u',bot:false},content:'I strike the emergency bell with my fist.',webhookId:null,system:false},fetch=root.channel.messages.fetch;
 root.channel.messages.fetch=async args=>args.message===declaration.id?declaration:fetch(args);

 const parentSource='source:'+hash(['c',roll.id,'pc']),terminalSource='source:'+hash(['c',declaration.id,'pc']);
 const alarm='Before the final bell rang, an alarm flare lit the doorway.',finalText='The emergency bell rings. Your character dies.';
 const originalSend=root.channel.send;
 if(entry.fault.startsWith('selection-')){
  const key='gm-stress-selection:'+hash(['c',q]),noticeKey=key+':interrupted-notice',content='Your final action is recorded. The GM consequence of your original attack is not yet confirmed. Your saved results still stand.';
  const db=new DatabaseSync(join(root.directory,'knowledge.sqlite'));
  db.exec("CREATE TRIGGER nc4_fault BEFORE INSERT ON vk2_knowledge_proposals WHEN NEW.id='"+key+":decision' BEGIN SELECT RAISE(ABORT,'NC4 interrupted GM selection'); END");
  try{root.restart();root.client.emit('messageCreate',declaration);await root.root.drain();}
  finally{db.exec('DROP TRIGGER nc4_fault');db.close();}
  const read=id=>root.root.knowledgeStore.proposal('c',id),op=read(key),terminalRow=f.turns.inspectNative('c',terminalSource);
  const state=()=>({request:f.rules.read('c',q),attack:f.rules.readPcAttack('c',q),completion:f.rules.readPeerHitCompletion('c',q),death:f.rules.readIncomingDeathOutcome('c',ref),critical:f.rules.readIncomingBlazeCritical('c',ref),approval:f.rules.readIncomingBlazeApproval('c',ref),gm:f.rules.readGmRollConsequence('c',q),damage:children.map(h=>f.rules.readIncomingDamage('c',h.id)),life:['pc','pc2','pc3'].map(id=>f.rules.readPcLife('c',id)),fear:f.rules.fear.readPool('c')});
  const saved=state(),calls=packets.length,sent=root.sent.length;
  console.log('NC4_SELECTION_INTERRUPTED',JSON.stringify({fault:entry.fault,errors:root.errors,op:op?.kind,decision:read(key+':decision'),parent:saved.request.status}));
  assert.ok(root.errors.some(e=>e.message.includes('NC4 interrupted GM selection')));assert.equal(op.kind,'native_gm_consequence_opportunity');assert.ok(op.terminalBinding);assert.equal(read(key+':decision'),null);assert.equal(read(noticeKey),null);assert.equal(read(noticeKey+':response'),null);
  assert.equal(saved.death.status,'resolved');assert.equal(saved.death.after.life.status,'dead');assert.equal(saved.death.blazeFinal.effectsCommitted,true);assert.equal(saved.approval.status,'consumed');assert.equal(saved.critical.duality,'Critical');assert.equal(saved.critical.total,null);assert.deepEqual(saved.life[0],saved.death.after);assert.equal(saved.completion.deathPending,false);assert.equal(saved.completion.attackerDeathRef,ref);assert.deepEqual(saved.completion.attackerAfter,saved.death.after);assert.deepEqual(saved.damage,[firstReceipt,secondReceipt]);assert.equal(saved.fear.amount,fear.amount+1);assert.equal(saved.request.status,'awaiting_consequence');assert.equal(saved.gm,null);assert.equal(f.turns.inspectNative('c',parentSource),null);assert.equal(terminalRow.status,'published');assert.equal(terminalRow.data.authorization.kind,'narrative');assert.deepEqual(draws,entry.faces);
  assert.equal(packets.filter(p=>p.purpose==='terminal_blaze_consequence').length,1);assert.equal(packets.filter(p=>p.purpose==='post_roll_gm_move').length,1);assert.equal(packets.filter(p=>p.purpose==='post_roll_consequence').length,0);assert.equal(root.sent.filter(m=>m.content===finalText&&m.channelId==='private').length,1);
  const unchanged=()=>{assert.deepEqual(state(),saved);assert.deepEqual(read(key),op);assert.equal(read(key+':decision'),null);assert.equal(f.turns.inspectNative('c',parentSource),null);assert.deepEqual(f.turns.inspectNative('c',terminalSource),terminalRow);assert.deepEqual(draws,entry.faces);assert.equal(packets.length,calls);};
  const permissions=root.channel.permissionsFor;
  root.channel.permissionsFor=who=>permissions((typeof who==='string'?who:who?.id)==='u2'?'u':who);
  try{root.errors.length=0;root.restart();root.client.emit('messageCreate',declaration);await root.root.drain();assert.ok(root.errors.some(e=>e.message==='private_channel_audience_mismatch'));assert.equal(root.sent.length,sent);assert.equal(read(noticeKey),null);unchanged();}
  finally{root.channel.permissionsFor=permissions;}
  const originalFetch=root.channel.messages.fetch,known=entry.fault==='selection-known';
  let blockedReadback=false;
  root.channel.send=async body=>{const m=await originalSend(body);if(body.content===content&&!known)throw Error('NC4 unknown notice response');return m;};
  if(known)root.channel.messages.fetch=async args=>{const m=await originalFetch(args);if(m?.content===content){blockedReadback=true;throw Error('NC4 interrupted notice readback');}return m;};
  try{root.errors.length=0;root.restart();root.client.emit('messageCreate',declaration);await root.root.drain();}
  finally{root.channel.send=originalSend;root.channel.messages.fetch=originalFetch;}
  console.log('NC4_SELECTION_NOTICE',JSON.stringify({fault:entry.fault,errors:root.errors,newSends:root.sent.length-sent,claim:read(noticeKey)?.kind,response:!!read(noticeKey+':response')}));
  assert.equal(root.sent.length,sent+1);assert.equal(root.sent.at(-1).channelId,'private');assert.equal(root.sent.at(-1).content,content);unchanged();
  const claim=read(noticeKey),response=read(noticeKey+':response');assert.equal(claim.kind,'native_gm_consequence_interruption_notice');assert.equal(claim.opportunityHash,hash(op));assert.deepEqual(claim.terminalBinding,op.terminalBinding);assert.equal(claim.actorId,'pc');assert.equal(claim.ownerUserId,'u');assert.equal(claim.channelId,'private');assert.equal(claim.contentHash,hash(content));assert.equal(claim.executionAuthority,false);assert.equal(claim.publicationAuthority,false);
  if(known){assert.ok(blockedReadback);assert.ok(root.errors.some(e=>e.message.includes('NC4 interrupted notice readback')));assert.equal(response.kind,'native_gm_consequence_interruption_notice_response');assert.equal(response.claimHash,hash(claim));assert.equal(response.messageId,root.sent.at(-1).id);}
  else{assert.ok(root.errors.some(e=>e.message.includes('NC4 unknown notice response')));assert.equal(response,null);}
  root.errors.length=0;root.restart();root.client.emit('messageCreate',declaration);await root.root.drain();
  console.log('NC4_SELECTION_NOTICE_REPLAY',JSON.stringify({fault:entry.fault,errors:root.errors,newSends:root.sent.length-sent,response:!!read(noticeKey+':response')}));
  assert.deepEqual(root.errors,[]);assert.deepEqual(read(noticeKey),claim);assert.deepEqual(read(noticeKey+':response'),response);assert.equal(root.sent.length,sent+1);unchanged();
  root.restart();root.client.emit('messageCreate',declaration);for(const e of controls)root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(read(noticeKey),claim);assert.deepEqual(read(noticeKey+':response'),response);assert.equal(root.sent.length,sent+1);unchanged();return;
 }
 const db=['delivery','fiction','audience'].includes(entry.fault)?new DatabaseSync(join(root.directory,entry.fault!=='fiction'?'turns.sqlite':'actions.sqlite')):null;
 if(['delivery','audience'].includes(entry.fault))db.exec("CREATE TRIGGER nc4_fault BEFORE UPDATE ON vk2_turns WHEN NEW.source='"+parentSource+"' AND NEW.status='published' BEGIN SELECT RAISE(ABORT,'NC4 interrupted parent publication'); END");
 if(entry.fault==='fiction')db.exec("CREATE TRIGGER nc4_fault BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='native_gm_roll_fiction' BEGIN SELECT RAISE(ABORT,'NC4 interrupted fiction settlement'); END");
 if(entry.fault==='missing')root.channel.send=async body=>{const m=await originalSend(body);if(body.content===alarm)throw Error('NC4 unknown parent response');return m;};
 try{root.restart();root.client.emit('messageCreate',declaration);await root.root.drain();}
 finally{root.channel.send=originalSend;if(db){db.exec('DROP TRIGGER nc4_fault');db.close();}}
 const death=f.rules.readIncomingDeathOutcome('c',ref),completion=f.rules.readPeerHitCompletion('c',q),critical=f.rules.readIncomingBlazeCritical('c',ref),approval=f.rules.readIncomingBlazeApproval('c',ref);
 const state=()=>({attack:f.rules.readPcAttack('c',q),completion:f.rules.readPeerHitCompletion('c',q),death:f.rules.readIncomingDeathOutcome('c',ref),critical:f.rules.readIncomingBlazeCritical('c',ref),approval:f.rules.readIncomingBlazeApproval('c',ref),damage:children.map(h=>f.rules.readIncomingDamage('c',h.id)),life:['pc','pc2','pc3'].map(id=>f.rules.readPcLife('c',id)),fear:f.rules.fear.readPool('c')});
 const saved=state(),row=f.turns.inspectNative('c',parentSource),terminalRow=f.turns.inspectNative('c',terminalSource),held=['readback','stale'].includes(entry.fault),recoverable=['delivery','fiction','audience'].includes(entry.fault);
 const diagnostics=()=>({fault:entry.fault,errors:root.errors.map(e=>String(e?.error?.message??e?.message??JSON.stringify(e))),parent:f.rules.read('c',q).status,row:f.turns.inspectNative('c',parentSource)?.status,terminal:f.turns.inspectNative('c',terminalSource)?.status,gm:f.rules.readGmRollConsequence('c',q)?.kind,gmCalls:packets.filter(p=>p.purpose==='post_roll_gm_move').length,narrationCalls:packets.filter(p=>p.purpose==='post_roll_consequence').length});
 console.log('NC4_FAULT_INITIAL',JSON.stringify({...diagnostics(),staleRef}));
 if(entry.fault==='stale'){assert.ok(staleRef,'Competing turn was actually claimed');assert.equal(f.turns.inspectNative('c',staleRef).status,'in_progress');assert.equal(f.turns.isLatestTurn('c',staleRef,'s'),true);assert.equal(f.turns.isLatestTurn('c',terminalSource,'s'),false);assert.equal(root.root.knowledgeStore.proposal('c','gm-stress-selection:'+hash(['c',q])+':decision'),null);}
 if(entry.fault==='readback')assert.ok(root.errors.some(e=>e.message==='Exact terminal predecessor delivery readback required'));
 assert.equal(death.status,'resolved');assert.equal(death.after.life.deathState.status,'dead');assert.equal(death.blazeFinal.effectsCommitted,true);assert.equal(critical.duality,'Critical');assert.equal(critical.total,null);assert.equal(approval.status,'consumed');assert.deepEqual(draws,entry.faces);
 assert.deepEqual(f.rules.readIncomingDamage('c',accursed.id),firstReceipt);assert.deepEqual(f.rules.readIncomingDamage('c',ordinary.id),secondReceipt);assert.deepEqual(f.rules.readPcLife('c','pc'),death.after);assert.equal(completion.deathPending,false);assert.equal(completion.attackerDeathRef,ref);assert.deepEqual(completion.attackerAfter,death.after);assert.equal(f.rules.fear.readPool('c').amount,fear.amount+1);
 assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(f.rules.readGmRollConsequence('c',q),null);assert.equal(terminalRow.status,'published');assert.equal(terminalRow.data.authorization.kind,'narrative');
 assert.equal(packets.filter(p=>p.purpose==='terminal_blaze_consequence').length,1);assert.equal(packets.filter(p=>p.purpose==='post_roll_gm_move').length,1);assert.equal(packets.filter(p=>p.purpose==='post_roll_consequence').length,held?0:1);
 assert.equal(row?.status,held?undefined:entry.fault==='fiction'?'published':'publication_uncertain');assert.equal(Boolean(f.turns.recoveryParts('c',parentSource)),['delivery','audience'].includes(entry.fault));
 const finalMessages=root.sent.filter(m=>m.content===finalText),parentMessages=root.sent.filter(m=>m.content===alarm);assert.equal(finalMessages.length,1);assert.equal(parentMessages.length,held?0:1);assert.equal(finalMessages[0].channelId,'private');if(!held)assert.equal(parentMessages[0].channelId,'private');
 const calls=packets.length,sent=root.sent.length;
 if(entry.fault==='audience'){
  const originalPermissions=root.channel.permissionsFor;root.channel.permissionsFor=who=>originalPermissions((typeof who==='string'?who:who?.id)==='u2'?'u':who);
  try{
   root.errors.length=0;root.restart();root.client.emit('messageCreate',declaration);await root.root.drain();
   console.log('NC4_FAULT_AUDIENCE_HOLD',JSON.stringify(diagnostics()));
   assert.deepEqual(f.turns.inspectNative('c',parentSource),row);assert.equal(f.rules.readGmRollConsequence('c',q),null);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.deepEqual(state(),saved);assert.deepEqual(draws,entry.faces);assert.equal(root.sent.length,sent);assert.equal(packets.length,calls);
  }finally{root.channel.permissionsFor=originalPermissions;}
 }
 root.errors.length=0;root.restart();root.client.emit('messageCreate',declaration);await root.root.drain();
 console.log('NC4_FAULT_RECOVERY',JSON.stringify(diagnostics()));
 assert.deepEqual(state(),saved);assert.deepEqual(draws,entry.faces);assert.equal(root.sent.length,sent);assert.equal(packets.length,calls);assert.deepEqual(f.turns.inspectNative('c',terminalSource),terminalRow);
 const after=f.turns.inspectNative('c',parentSource),receipt=f.rules.readGmRollConsequence('c',q);
 if(recoverable){assert.equal(after.status,'published');assert.equal(receipt?.kind,'native_gm_roll_fiction');assert.equal(receipt.stressMarked,0);assert.deepEqual(receipt.before,death.after);assert.deepEqual(receipt.after,death.after);assert.equal(f.rules.read('c',q).status,'resolved');assert.deepEqual(root.errors,[]);}
 else{assert.deepEqual(after,row);assert.equal(receipt,null);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');}
 root.errors.length=0;root.restart();root.client.emit('messageCreate',declaration);await root.root.drain();assert.deepEqual(f.turns.inspectNative('c',parentSource),after);assert.deepEqual(f.rules.readGmRollConsequence('c',q),receipt);assert.deepEqual(state(),saved);assert.deepEqual(draws,entry.faces);assert.equal(root.sent.length,sent);assert.equal(packets.length,calls);
});
