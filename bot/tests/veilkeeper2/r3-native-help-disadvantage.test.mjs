import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {helpDisadvantageCall} from '../../src/v2/rules/help-disadvantage-policy.js';
async function exercise(t,mode='accept'){
 const decline=mode==='decline',multi=mode==='multi';
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Sable',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
 const excerpt='The walkway is slick with rain.';
 const f=await nativeFeatureUseFixture(t,{extraPc,...(multi?{extraPcs:[{...extraPc,id:'pc3',owner_user_id:'u3',name:'Ash'}]}:{}),pairwiseRanges:[{first:'pc2',second:'npc',band:'Far'},...(multi?[{first:'pc3',second:'npc',band:'Far'}]:[])],generate:()=>({text:'A tall figure waits beside the door. '+excerpt})}),root=f.f;
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const recipient=await f.authoredSource('pc','I try to cross the unstable walkway.'),helper=await f.authoredSource('pc2','I steady the plank to help Mira cross.');
 const helper2=multi?await f.authoredSource('pc3','I hold the rope to help Mira cross.'):null;
 const draws=[];let outcome;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=sides=>{draws.push(sides);return sides===6?(draws.filter(v=>v===6).length===1?(decline?2:4):multi&&draws.filter(v=>v===6).length===2?5:2):draws.filter(v=>v===12).length===1?8:3;};
 root.rootOptions.provider={async generate({context:c}){
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='native_intent_adjudication'){if(c.utterance===helper.text||c.utterance===helper2?.text)return {text:JSON.stringify({decision:'help',option:null,declaration:c.utterance,target:'Mira',distance:null,bands:[]})};const option=c.options.find(v=>v.kind==='movement.resolve_no_roll'),record=c.records.find(v=>v.authorship?.kind==='gm_statement'&&v.text.includes(excerpt));assert.ok(record);return {text:JSON.stringify({decision:'roll',option:option.index,declaration:recipient.text,distance:'Very Close',bands:['Far'],trait:'Instinct',difficulty:decline?10:14,stakes:'Success crosses; failure remains unresolved.',odds:{kind:'disadvantage',record_ref:record.ref,excerpt}})};}
  if(c.purpose==='native_help_eligibility')return {text:'{"decision":"approve"}'};
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='post_roll_gm_move')return {text:'{"move":"fiction_only"}'};
  if(c.purpose==='post_roll_consequence'){outcome=c;return {text:'The rain lets up.',materialClaims:[]};}
  return {text:'The walkway shifts in the rain.',materialClaims:[]};
 }};
 f.restart();
 async function message(s,channelId){const origin=f.options.sourceAuthority.eventForReference(s.id);root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId,author:{id:s.principal,bot:false},content:s.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);}
 let i=0;async function click(m,user){m.createdTimestamp=10000;m.editedTimestamp=null;const e={id:'odds-choice-'+(++i),client:root.client,guildId:'c',channelId:m.channelId,user:{id:user,bot:false},createdTimestamp:20000,customId:m.components[0].components[0].custom_id,message:m,isButton:()=>true,isChatInputCommand:()=>false,deferReply:async()=>{e.deferred=true;e.ephemeral=true;},editReply:async body=>{e.replied=true;root.replies.push(body);},reply:async body=>root.replies.push(body)};root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);return e;}
 await message(recipient,'private');const q=f.rules.readNativeOwnerActionRollPlan('c',recipient.id).prospectiveRequest.id,roll=root.sent.find(m=>m.components?.[0]?.components[0]?.custom_id==='vk2roll:'+q);assert.ok(roll);roll.createdTimestamp=10000;assert.match(roll.content,/Disadvantage applies/);
 await message(helper,'private-pc2');const invite=root.sent.find(m=>m.components?.[0]?.components[0]?.custom_id?.startsWith('vk2help:h:'));assert.ok(invite);
 await click(invite,'u2');const offer=root.sent.find(m=>m.components?.[0]?.components[0]?.custom_id?.startsWith('vk2help:r:'));assert.ok(offer);assert.match(offer.content,/Temporary GM ruling: add the highest helper d6 and subtract your own Disadvantage d6/);
 const session=f.options.readScene('c','s').sessionId,rows=root.root.knowledgeStore.sessionRulings('c',session);assert.equal(rows.length,1);assert.equal(rows[0].decision,helpDisadvantageCall.decision);assert.deepEqual(rows[0].recipientIds,['u']);assert.equal(rows[0].effectAuthority,false);assert.equal(rows[0].postSessionStatus,'pending_reconciliation');assert.deepEqual(draws,[]);assert.equal(f.rules.readPcLife('c','pc2').hope.hope,3);
 if(decline){await click(roll,'u');assert.deepEqual(draws,[12,12,6]);assert.equal(outcome.outcome.total,11);assert.equal(f.rules.readPcLife('c','pc2').hope.hope,3);return;}
 await click(offer,'u');const replacement=f.rules.readNativeOwnerActionReplacement('c',q),next=replacement.newRequestRef,paid=f.rules.readNativeOwnerActionHelp('c',next),updated=root.sent.find(m=>m.components?.[0]?.components[0]?.custom_id==='vk2roll:'+next);
 assert.deepEqual(paid.authorization.approval.oddsRuling,rows[0]);assert.deepEqual(draws,[6]);assert.equal(f.rules.readPcLife('c','pc2').hope.hope,2);assert.match(updated.content,/Temporary GM ruling/);
 let final=next,finalNotice=updated;
 if(multi){updated.createdTimestamp=10000;const start=root.sent.length;await message(helper2,'private-pc3');const inv=root.sent.slice(start).find(m=>m.components?.[0]?.components[0]?.custom_id?.startsWith('vk2help:h:'));assert.ok(inv);await click(inv,'u3');const second=root.sent.slice(start).find(m=>m.components?.[0]?.components[0]?.custom_id?.startsWith('vk2help:r:'));assert.ok(second);assert.match(second.content,/Temporary GM ruling/);await click(second,'u');final=f.rules.readNativeOwnerActionReplacement('c',next).newRequestRef;finalNotice=root.sent.find(m=>m.components?.[0]?.components[0]?.custom_id==='vk2roll:'+final);assert.match(finalNotice.content,/rolled 4, 5/);assert.deepEqual(root.root.knowledgeStore.sessionRulings('c',session),rows);assert.deepEqual(f.rules.readNativeOwnerActionHelps('c',final).map(v=>v.authorization.approval.oddsRuling),[rows[0],rows[0]]);assert.deepEqual(draws,[6,6]);assert.equal(f.rules.readPcLife('c','pc3').hope.hope,2);}
 f.restart();await click(finalNotice,'u');assert.deepEqual(draws,multi?[6,6,12,12,6]:[6,12,12,6]);assert.equal(outcome.outcome.total,multi?16:15);assert.equal(f.rules.read('c',final).status,'resolved');assert.equal(f.rules.readPcLife('c','pc2').hope.hope,2);
}
test('contextual Help announces scoped provisional Disadvantage interpretation before paying and rolling',t=>exercise(t));
test('contextual Help with residual Disadvantage can be declined without paying or drawing helper entropy',t=>exercise(t,'decline'));
test('multiple helpers reuse the same scoped ruling and highest helper die under residual Disadvantage',t=>exercise(t,'multi'));
