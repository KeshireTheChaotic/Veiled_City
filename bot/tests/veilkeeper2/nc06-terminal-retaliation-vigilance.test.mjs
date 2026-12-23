import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/nc02-typed-defense-fixture.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
for(const entry of [{name:'Hope attacker Avoid Death before remaining sibling',hp:5}])test('NC6 Vigilance terminal HP then '+entry.name,async t=>{
 Object.assign(entry,{weapon:'Arc Wand',trait:'Presence',cost:2,order:['pc2','npc','pc3'],defend:['pc2','pc3'],faces:[[12,12],[12,6],[8,8],[4,4],[12,12]],fear:false});
 const pc=(id,user,accursed)=>({id,guild_id:'c',owner_user_id:user,status:'active',name:id+' figure',data:{level:8,proficiency:1,resources:{hp:{current:0,max:6},armor:{current:0,max:6},stress:{current:0,max:6},hope:3,hope_max:6},evasion:12,thresholds:accursed?{major:22,severe:46}:{major:21,severe:44},inventory:[{...inventoryExchangeCatalog(accursed?'Circle-Forged Dreadplate':'Legendary Leather Armor'),id:'armor-'+id,category:'armor',tier:4,equipped:true}]}});
 const f=await nativeFeatureUseFixture(t,{extraPc:pc('pc2','u2',true),extraPcs:[pc('pc3','u3',entry.secondAccursed)],stressMarked:4,hpMarked:entry.hp,hope:3,level:8,profileRef:'adversary:pale-court-fixer',initialRange:'Melee',pairwiseRanges:['pc2','pc3'].map(id=>({first:'npc',second:id,band:'Melee'}))});
 const root=f.f,old=root.repository.getCharacter,item={...inventoryExchangeCatalog(entry.weapon),id:'canonical-bouncing',equipped:true};
 root.repository.getCharacter=id=>{const c=old(id);if(id==='pc')c.data={...c.data,inventory:[item,{category:'consumable',id:'event-dose',name:'Potion of Vigilance',quantity:1}],traits:{Agility:0,Strength:0,Finesse:0,Instinct:2,Knowledge:0,[entry.trait]:2},proficiency:1,evasion:10};return c;};
 const baseEvasion=f.options.readActorSnapshot('c','pc').data.evasion;assert.equal(baseEvasion,10);
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 await useEventPotion(f,root,'Potion of Vigilance');
 const evasion=()=>f.options.readActorSnapshot('c','pc').data.evasion;
 const potion=()=>f.rules.readEquipmentUseHistory('c','pc','s','u','1').find(v=>v.name==='Potion of Vigilance');
 assert.equal(evasion(),baseEvasion+1);assert.equal(potion().status,'active_fictional_permission');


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
 const draws=[],packets=[];
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;
 root.rootOptions.rng=sides=>{const next=entry.faces[draws.length];assert.ok(next,'unexpected entropy '+sides);assert.equal(sides,next[0]);draws.push([sides,next[1]]);return next[1];};
 root.rootOptions.provider={async generate({context:c}){
  packets.push(structuredClone(c));
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='native_intent_adjudication'){
   const option=c.options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon===entry.weapon&&matches(v.parameters));
   assert.ok(option,JSON.stringify(c.options));return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:entry.trait,difficulty:12,stakes:'Strike the three declared targets.',additional_targets:additional,...(option.parameters.secondary?{target_ref:first}:{})})};
  }
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='post_roll_gm_move'){assert.ok(entry.fear);return {text:'{"move":"mark_stress"}'};}
  if(c.purpose==='post_roll_consequence'){assert.equal(c.attackerDeathState,'unconscious');assert.equal(c.mechanicalConsequencesPending,false);assert.equal(c.committedIntrinsicEffect.attacks.length,3);assert.ok(!JSON.stringify(c).includes('peerChildRefs'));assert.ok(!JSON.stringify(c).includes('termsHash'));return {text:'The strike flashes at the doorway.',materialClaims:[]};}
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
 assert.equal(evasion(),baseEvasion+1);assert.equal(potion().status,'active_fictional_permission');
 const attackerBefore=f.rules.readPcLife('c','pc');assert.equal(attackerBefore.life.stress.current,6);assert.equal(attackerBefore.defenses.hp.current,5);
 const firstEvent=await press(prompt('pc2'),button(prompt('pc2')),'nc2-retaliation-defense');assert.deepEqual(root.errors,[]);
 const firstReceipt=f.rules.readIncomingDamage('c',accursed.id);assert.ok(firstReceipt);assert.equal(firstReceipt.outcome.hpMarks,1);
 const retaliation=firstReceipt.outcome.retaliationRoll,ref=retaliation.deathRef;
 assert.equal(retaliation.face,4);assert.equal(retaliation.hpMarked,1);assert.equal(retaliation.stressMarked,0);assert.equal(ref,accursed.id+':retaliation');assert.deepEqual(retaliation.before,attackerBefore);assert.equal(retaliation.after.defenses.hp.current,6);
 assert.equal(potion().status,'use_recorded_not_current_effect');
 const pending=f.rules.readPeerHitCompletion('c',accursed.id);assert.equal(pending.attackerDeathRef,ref);assert.equal(pending.deathPending,true);assert.ok(f.rules.readIncomingDeath('c',ref));assert.equal(f.rules.readIncomingDeathOutcome('c',ref),null);
 assert.equal(f.rules.readPeerHitCompletion('c',q),null);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.equal(f.rules.readGmRollConsequence('c',q),null);assert.deepEqual(f.rules.readPcLife('c','pc3'),before.pc3);assert.deepEqual(draws,entry.faces.slice(0,4));
 assert.equal(packets.filter(p=>p.purpose==='post_roll_consequence').length,0);
 const review=lastControl('I reviewed these risks');assert.ok(review);await press(review,review.components.flatMap(r=>r.components).find(b=>b.label==='I reviewed these risks'),'nc2-attacker-review','u','private');assert.deepEqual(root.errors,[]);
 const move=lastControl('Avoid Death');assert.ok(move);await press(move,move.components.flatMap(r=>r.components).find(b=>b.label==='Avoid Death'),'nc2-attacker-death','u','private');assert.deepEqual(root.errors,[]);
 const death=f.rules.readIncomingDeathOutcome('c',ref);assert.equal(death.status,'resolved');assert.equal(death.after.life.deathState.status,'unconscious');assert.deepEqual(death.before,retaliation.after);
 assert.equal(f.rules.readPeerHitCompletion('c',accursed.id).deathPending,false);assert.equal(f.rules.readPeerHitCompletion('c',q),null);assert.equal(f.rules.read('c',q).status,'awaiting_consequence');assert.deepEqual(f.rules.readPcLife('c','pc3'),before.pc3);assert.deepEqual(f.rules.readIncomingDamage('c',accursed.id),firstReceipt);assert.equal(packets.filter(p=>p.purpose==='post_roll_consequence').length,0);
 root.restart();assert.equal(potion().status,'use_recorded_not_current_effect');const secondEvent=await press(prompt('pc3'),button(prompt('pc3')),'nc2-sibling-defense','u3','private-pc3');assert.deepEqual(root.errors,[]);
 const secondReceipt=f.rules.readIncomingDamage('c',ordinary.id);assert.ok(secondReceipt);assert.equal(secondReceipt.outcome.hpMarks,1);assert.equal(secondReceipt.outcome.retaliationRoll,undefined);
 const completion=f.rules.readPeerHitCompletion('c',q);assert.equal(completion.deathPending,false);assert.equal(completion.children.length,2);assert.equal(completion.attackerDeathRef,ref);assert.deepEqual(completion.attackerRetaliation,retaliation);assert.deepEqual(completion.attackerAfter,death.after);
 assert.equal(f.rules.read('c',q).status,'resolved');assert.deepEqual(f.rules.read('c',q),completion.actionAfter);assert.equal(f.rules.readGmRollConsequence('c',q),null);assert.deepEqual(f.rules.readPcLife('c','pc'),death.after);assert.deepEqual(f.rules.fear.readPool('c'),fear);assert.deepEqual(draws,entry.faces);assert.equal(packets.filter(p=>p.purpose==='post_roll_consequence').length,1);assert.equal(packets.filter(p=>p.purpose==='post_roll_gm_move').length,0);
 const narrative=root.sent.filter(m=>m.content==='The strike flashes at the doorway.');assert.equal(narrative.length,1);assert.equal(narrative[0].channelId,'private');
 const state=()=>({attack:f.rules.readPcAttack('c',q),children:f.rules.readPeerHits('c',q),completion:f.rules.readPeerHitCompletion('c',q),death:f.rules.readIncomingDeathOutcome('c',ref),damage:children.map(h=>f.rules.readIncomingDamage('c',h.id)),life:['pc','pc2','pc3'].map(id=>f.rules.readPcLife('c',id)),gm:f.rules.readGmRollConsequence('c',q),fear:f.rules.fear.readPool('c')});
 const saved=state(),sent=root.sent.length,calls=packets.length;root.restart();root.client.emit('interactionCreate',roll);await root.root.drain();assert.deepEqual(root.errors,[{message:'Current authenticated scene source required',interactionId:roll.id,stage:'native_roll_consequence_recovery'}]);assert.deepEqual(state(),saved);assert.deepEqual(draws,entry.faces);assert.equal(root.sent.length,sent);assert.equal(packets.length,calls);root.errors.length=0;for(const e of controls)root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(state(),saved);assert.deepEqual(draws,entry.faces);assert.equal(root.sent.length,sent);assert.equal(packets.length,calls);
 assert.equal(potion().status,'use_recorded_not_current_effect');
 console.log('NC6_TERMINAL_VIGILANCE',JSON.stringify({children:children.length,death:death.after.life.deathState.status,draws:draws.length,status:f.rules.read('c',q).status}));
});

async function useEventPotion(f,root,name){
 const source=await f.authoredSource('pc','I drink my '+name+'.');
 root.rootOptions.nativeFeatureRollsEnabled=true;
 root.rootOptions.rng=()=>{throw Error('Event potion needs no entropy');};
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const options=history[0].toolResults[0].result;const chosen=options.operations?.find(v=>v.action.kind==='equipment.offer_use'&&v.action.parameters.item==='event-dose');console.log('NC6_VIGILANCE_OFFER',JSON.stringify({status:options.status,optionCount:options.operations?.length,chosen:!!chosen,code:options.code}));assert.ok(chosen);const {reason,...proposal}=chosen;
   proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:source.text};
   return {toolCalls:[{id:'offer',name:'action_propose',arguments:proposal}]};
  }
  return {text:'The potion is ready.',materialClaims:[]};
 }};
 f.restart();const origin=f.options.sourceAuthority.eventForReference(source.id),start=root.sent.length;
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();
 assert.deepEqual(root.errors,[]);const notice=root.sent.slice(start).find(m=>m.content?.startsWith('Use one '+name+'?'));assert.ok(notice,JSON.stringify({sent:root.sent.slice(start),replies:root.replies,errors:root.errors}));
 const choice={id:'event-potion-choice',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async payload=>root.replies.push(payload)};
 root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.ok(!f.options.readActorSnapshot('c','pc').data.inventory.some(v=>v.id==='event-dose'));
 if(name==='Lionheart Tonic')assert.equal(f.options.readActorSnapshot('c','pc').data.proficiency,2);
}
