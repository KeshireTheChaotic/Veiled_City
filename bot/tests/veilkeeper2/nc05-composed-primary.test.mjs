import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {installInventory} from './helpers/nc06-source-fixtures.mjs';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';

for(const mode of ['both','primary-miss','decline'])test('NC5 composed paid condition '+mode,async t=>{
 const partial=mode==='primary-miss',items=[{...inventoryExchangeCatalog('Rapier'),id:'primary',equipped:true},{...inventoryExchangeCatalog('Razor Wire'),id:'wire',equipped:true}];
 const f=await nativeFeatureUseFixture(t,{initialRange:'Melee',hope:3,profileRef:partial?'adversary:pale-court-elder':'adversary:pale-court-fixer',
 additionalNpcs:[{actorId:'second',profileRef:'adversary:pale-court-fixer'}],pairwiseRanges:[{first:'pc',second:'second',band:'Melee'}]});
 const root=f.f,second=f.observeTarget('second');installInventory(f,items);
 const get=root.repository.getCharacter;root.repository.getCharacter=id=>{const pc=get(id);return id==='pc'?{...pc,data:{...pc.data,traits:{...pc.data.traits,Presence:2}}}:pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const source=await f.authoredSource('pc','I mark one Stress to attack both guards with my Rapier and invoke Entangling only on the first guard if I hit them.');
 const draws=[],faces=partial?[[12,10],[12,4],[8,1]]:[[12,12],[12,10],[8,1]];
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;
 root.rootOptions.rng=sides=>{const next=faces[draws.length];assert.ok(next,'no unexpected entropy');assert.equal(sides,next[0]);if(!draws.length)assert.equal(f.rules.readPcLife('c','pc').life.stress.current,1);draws.push([sides,next[1]]);return next[1];};
 root.rootOptions.provider={async generate({context:c}){
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='native_intent_adjudication'){
   const option=c.options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon==='Rapier'&&v.parameters.success_condition==='Vulnerable'&&(v.parameters.additional_target===second.targetRef&&v.parameters.target_ref===f.contact.targetRef||v.parameters.secondary==='single'&&v.parameters.targets.some(t=>t.target_ref===f.contact.targetRef&&t.additional_targets?.includes(second.targetRef))));
   assert.ok(option,JSON.stringify(c.options));
   const parameters=option.parameters;
   return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:null,bands:[],trait:'Presence',difficulty:10,stakes:'Strike both guards, with an optional condition on the first.',...(parameters.secondary?{target_ref:f.contact.targetRef,additional_targets:[second.targetRef]}:{})})};
  }
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='post_roll_gm_move')return {text:JSON.stringify({move:c.options.includes('fiction_only')?'fiction_only':c.options[0]})};
  return {text:'The guards brace at the doorway.',materialClaims:[]};
 }};
 f.restart();const origin=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});
 await root.root.drain();assert.deepEqual(root.errors,[]);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);assert.ok(plan);const q=plan.prospectiveRequest.id;
 assert.equal(plan.successCostReview.target.npcId,'npc');assert.equal(plan.successConditionTarget.npcId,'npc');
 assert.equal(plan.input.effect.request.additionalTarget.npcId,'second');assert.deepEqual(plan.successHopeCost,{feature:'Entangling',amount:1});
 const notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice);notice.createdTimestamp=10000;
 const interaction={id:'nc5-composed-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async payload=>root.replies.push(payload)};
 root.client.emit('interactionCreate',interaction);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.equal(draws.length,2);assert.equal(f.rules.readPcAttack('c',q),null);assert.equal(f.rules.readPcLife('c','pc').hope.hope,3);
 const review=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2rr:decline:'+q)));assert.ok(review);review.createdTimestamp=25000;
 const controls=review.components.flatMap(r=>r.components).map(b=>b.custom_id);
 assert.equal(controls.includes('vk2rr:activate:'+q),!partial);
 if(partial)assert.match(review.content,/missed/);
 const choice=mode==='both'?'activate':'decline';
 const reviewInteraction={...interaction,id:'nc5-composed-review',message:review,customId:'vk2rr:'+choice+':'+q,createdTimestamp:26000};
 root.client.emit('interactionCreate',reviewInteraction);await root.root.drain();assert.deepEqual(root.errors,[]);
 const snap=()=>({life:f.rules.readPcLife('c','pc'),attack:f.rules.readPcAttack('c',q),cost:f.rules.readPcAttackCost('c',q),settlement:f.rules.readActionRollSettlement('c',q),conditions:['npc','second'].map(id=>f.rules.readNativeNpcConditionWindow('c',id)),targets:['npc','second'].map(id=>f.rules.inspectEncounterNpc('c','s',id,f.options).hp)});
 const saved=structuredClone(snap());assert.ok(saved.attack);assert.ok(saved.settlement);
 assert.deepEqual(draws,faces);assert.deepEqual(saved.attack.targets.map(v=>v.hit),partial?[false,true]:[true,true]);
 assert.equal(saved.cost.feature,'Quick');assert.equal(saved.life.life.stress.current,1);
 assert.equal(saved.settlement.effects.hopeSpent,mode==='both'?1:undefined);
 assert.equal(saved.attack.targets[0].appliedCondition,mode==='both'?'Vulnerable':undefined);
 assert.equal(saved.attack.targets[1].appliedCondition,undefined);
 assert.equal(saved.conditions[0].conditions.filter(v=>v.status==='active'&&v.condition==='Vulnerable').length,mode==='both'?1:0);
 assert.equal(saved.conditions[1].conditions.filter(v=>v.status==='active'&&v.condition==='Vulnerable').length,0);
 f.restart();root.client.emit('interactionCreate',reviewInteraction);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(snap(),saved);assert.deepEqual(draws,faces);
});
