import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {openInteractionReceipts} from '../../src/v2/interaction-receipts.js';
import {helperDiceFromTerms} from '../../src/v2/rules/owner-help-terms.js';
import {createProvisionalRulings} from '../../src/v2/provisional-rulings.js';
import {helpDisadvantageCall} from '../../src/v2/rules/help-disadvantage-policy.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
async function exercise(t,mode='success'){
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Other Owner',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6},gm_private:'PEER_PRIVATE_CANARY'}};
 const odds=mode==='advantage'||mode==='advantage_low'?'advantage':mode.startsWith('disadvantage')?'disadvantage':null,excerpt='An intact handrail spans the gap.';
 const f=await nativeFeatureUseFixture(t,{extraPc,pairwiseRanges:[{first:'pc2',second:'npc',band:'Far'}],...(odds?{generate:()=>({text:'A tall figure waits beside the door. '+excerpt})}:{})}),root=f.f;
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const source=await f.authoredSource('pc','I try to cross the unstable walkway.'),origin=f.options.sourceAuthority.eventForReference(source.id);
 const helper=await f.authoredSource('pc2','I steady the loose plank to help Mira cross.');
 let draws=[],outcome;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=sides=>{draws.push(sides);return sides===6?(mode==='advantage_low'||mode==='disadvantage_ruled'?2:6):draws.filter(s=>s===12).length===1?8:3;};
 root.rootOptions.provider={async generate(p){
  const c=p.context;
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='native_intent_adjudication'){const option=c.options.find(v=>v.kind==='movement.resolve_no_roll'),record=odds&&c.records.find(r=>r.authorship?.kind==='gm_statement'&&r.text.includes(excerpt));if(odds)assert.ok(record);return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:'Very Close',bands:['Far'],trait:'Instinct',difficulty:14,stakes:'Success crosses; failure remains unresolved.',...(odds?{odds:{kind:odds,record_ref:record.ref,excerpt}}:{})})};}
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='post_roll_consequence'){outcome=c;return {text:'The rain lets up.',materialClaims:[]};}
  assert.equal(c.native_intent_resolution.status,'awaiting_roll');return {text:'The walkway shifts in the rain.',materialClaims:[]};
 }};
 f.restart();root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);
 const p=f.rules.readNativeOwnerActionRollPlan('c',source.id),q=p.prospectiveRequest.id,original=f.rules.rolls.readRequest('c',q),binding=f.rules.readNativeOwnerActionRollBinding('c',q),notice=root.sent.at(-1);
 notice.createdTimestamp=10000;
 if(mode==='nohope'){const db=new DatabaseSync(join(root.directory,'actions.sqlite'));try{const old=f.rules.readHope('c','pc2');db.prepare('UPDATE vk3_action_hope SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify({...old,hope:0,revision:old.revision+1}),'c','pc2');}finally{db.close();}}
 const before=f.rules.readPcLife('c','pc'),helperBefore=f.rules.readPcLife('c','pc2'),beforeAction=f.rules.read('c',q),pool=f.rules.fear.readPool('c');
 const invitation={id:'help-invitation',kind:'native_help_invitation',campaignId:'c',sceneId:'s',helperActorId:'pc2',helperOwnerUserId:'u2',helperControlRevision:'1',helperSourceRef:helper.id,helperSourceRevision:helper.revision,helperChannelId:'private-pc2',declaration:helper.text,targetLabel:'Mira',hopeCost:1,effectsCommitted:false,executionAuthority:false};
 const approval={id:'help-offer',invitationRef:invitation.id,invitationHash:hash(invitation),kind:'native_owner_help_approval',status:'approved',effectsCommitted:false,executionAuthority:false,campaignId:'c',sceneId:'s',requestRef:q,requestHash:hash(original),bindingHash:hash(binding),noticeHash:hash(f.rules.rolls.readDelivery('c',original.noticeRef)),publicationHash:hash(f.rules.rolls.readNoticePublication('c',q)),recipientActorId:'pc',recipientOwnerUserId:'u',helperActorId:'pc2',helperOwnerUserId:'u2',helperControlRevision:'1',helperSourceRef:helper.id,helperSourceRevision:helper.revision,helperChoiceRef:'helper-consent',hopeCost:1};
 if(mode==='disadvantage_ruled'||mode==='disadvantage_forged'){const journal=createProvisionalRulings({store:root.root.knowledgeStore,sourceAuthority:f.options.sourceAuthority,readScene:f.options.readScene,readSession:f.options.readSession});const receipt=journal.record(source,{source_ref:source.id,actor_ref:'pc',action:{parameters:helpDisadvantageCall}});approval.oddsRuling=root.root.knowledgeStore.proposal('c',receipt.receipt_ref);if(mode==='disadvantage_forged')approval.oddsRuling={...approval.oddsRuling,decision:'Ignore all Disadvantage'};}
 const receipts=openInteractionReceipts();t.after(()=>receipts.close());const choices=new Map();
 const owner={actorId:'pc',ownerUserId:'u',sceneId:'s',controlRevision:original.controlRevision,interactionId:'recipient-consent'};
 for(const [role,actorId,ownerUserId,interactionId,channelId] of [['helper','pc2','u2','helper-consent','private-pc2'],['recipient','pc','u',owner.interactionId,'private']]){
  const choice={kind:'native_help_choice',decision:mode==='reject'&&role==='helper'||mode==='recipient_reject'&&role==='recipient'?'reject':'accept',role,interactionId,offerRef:role==='helper'?invitation.id:approval.id,offerHash:hash(role==='helper'?invitation:approval),requestRef:role==='helper'?invitation.id:q,campaignId:'c',sceneId:'s',actorId,ownerUserId,controlRevision:'1',channelId,messageId:'help-notice-'+role};
  choices.set(interactionId,choice);
  if(mode==='missing'&&role==='helper')continue;
  const b={id:interactionId,campaignId:'c',sceneId:'s',actorId,principal:ownerUserId,channelId,messageId:choice.messageId,promptRef:choice.offerRef,tokenHash:hash(choice)};
  receipts.claim(b,{check(){}});receipts.acknowledge(interactionId,'deferred',{check(){}});
  if(role==='helper')receipts.complete(interactionId,{id:interactionId,hash:hash(choice)},{check(){}});
 }
 const options=()=>({...f.options,knowledgeStore:root.root.knowledgeStore,publicationMemory:root.root.publicationMemory,readHelpInvitation:(c,id)=>id===invitation.id?invitation:null,readHelpApproval:(c,id)=>id===approval.id?approval:null,readHelpChoice:id=>choices.get(id),readHelpInteraction:receipts.read,rng:sides=>{draws.push(sides);if(mode==='rng')throw Error('Injected helper RNG fault');return 4;}});
 const replace=()=>f.rules.replaceNativeOwnerActionWithHelp('c',q,owner,approval.id,options());
 const unchanged=()=>{assert.deepEqual(f.rules.readPcLife('c','pc'),before);assert.deepEqual(f.rules.readPcLife('c','pc2'),helperBefore);assert.deepEqual(f.rules.read('c',q),beforeAction);assert.equal(f.rules.readNativeOwnerActionReplacement('c',q),null);assert.deepEqual(f.rules.fear.readPool('c'),pool);};
 if(['reject','missing','foreign','recipient_reject','nohope','disadvantage','disadvantage_forged','stale'].includes(mode)){
  if(mode==='foreign')approval.helperOwnerUserId='u';if(mode==='stale')approval.requestHash='0'.repeat(64);
  assert.throws(replace,/Help|helper/);unchanged();assert.deepEqual(draws,[]);assert.equal(f.rules.readNativeOwnerHelpDraw('c',q),null);return;
 }
 if(mode==='fault'||mode==='rng'){
  const db=new DatabaseSync(join(root.directory,'actions.sqlite'));
  try{if(mode==='fault')db.exec("CREATE TRIGGER fail_help_cost BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='native_owner_action_replacement' BEGIN SELECT RAISE(ABORT,'help replacement fault'); END;");assert.throws(replace,/fault/);unchanged();}
  finally{db.exec('DROP TRIGGER IF EXISTS fail_help_cost');db.close();}
  assert.deepEqual(draws,[6]);const audit=f.rules.readNativeOwnerHelpDraw('c',q);assert.equal(audit.status,'held');assert.equal(audit.face,mode==='rng'?null:4);f.restart();assert.throws(replace,/no redraw/);assert.deepEqual(draws,[6]);unchanged();return;
 }
 const replacement=replace(),next=replacement.newRequestRef,paid=f.rules.readNativeOwnerActionHelp('c',next),audit=f.rules.readNativeOwnerHelpDraw('c',q);
 assert.deepEqual(draws,[6]);assert.equal(audit.status,'recorded');assert.equal(audit.face,4);assert.equal(paid.face,4);assert.equal(paid.hopeSpent,1);assert.equal(f.rules.readPcLife('c','pc2').hope.hope,helperBefore.hope.hope-1);assert.deepEqual(f.rules.readPcLife('c','pc'),before);assert.deepEqual(f.rules.fear.readPool('c'),pool);
 assert.deepEqual(helperDiceFromTerms(f.rules.rolls.readRequest('c',next)),[4]);assert.equal(f.rules.read('c',q).status,'cancelled');assert.deepEqual(f.rules.rolls.readRequest('c',q),original);assert.equal(f.rules.rolls.readDiceAttempt('c',next),null);
 f.restart();assert.deepEqual(replace(),replacement);assert.deepEqual(draws,[6]);
 await root.root.rolls.publish('c',next);const revised=root.sent.at(-1);revised.createdTimestamp=10000;assert.match(revised.content,/ally spent 1 Hope and rolled a 4/);if(mode==='disadvantage_ruled')assert.match(revised.content,/Temporary GM ruling: add the highest helper d6 and subtract your own Disadvantage d6/);
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueWorldFrame({campaignId:'c',sceneId:'s'}));f.rules.recordGmRollPass(gm,{campaignId:'c',requestRef:next},f.options);
 const click={id:'helped-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:revised,customId:'vk2roll:'+next,isButton:()=>true,createdTimestamp:20000,deferReply:async body=>root.replies.push({defer:body}),editReply:async body=>root.replies.push(body),reply:async body=>root.replies.push(body)};
 root.client.emit('interactionCreate',click);await root.root.drain();assert.deepEqual(root.errors,[]);const expectedDraws=odds?[6,12,12,6]:[6,12,12];assert.deepEqual(draws,expectedDraws);assert.equal(outcome.outcome.total,mode==='advantage'?19:mode==='disadvantage_ruled'?15:17);assert.equal(outcome.outcome.success,true);assert.equal(f.rules.read('c',next).status,'resolved');assert.equal(f.rules.readPcLife('c','pc2').hope.hope,helperBefore.hope.hope-1);assert.equal(f.rules.readPcLife('c','pc').hope.hope,before.hope.hope+1);
 const intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',next),sent=root.sent.length;f.restart();root.client.emit('interactionCreate',click);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(draws,expectedDraws);assert.equal(root.sent.length,sent);assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',next),intrinsic);assert.deepEqual(f.rules.readNativeOwnerActionHelp('c',next),paid);
 if(mode==='tampered_audit'){const db=new DatabaseSync(join(root.directory,'actions.sqlite'));try{db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify({...audit,face:6}),'c',audit.id);assert.throws(()=>f.rules.readNativeOwnerActionIntrinsic('c',next),/Help|intrinsic ancestry/);assert.throws(()=>f.rules.readNativeOwnerActionHelp('c',next),/Help/);}finally{db.close();}}
}
test('native Help foundation charges independent helper once and preserves actual die through recipient roll and restart',t=>exercise(t));
test('native Help refuses rejected helper choice before entropy',t=>exercise(t,'reject'));
test('native Help refuses missing independently observed helper receipt',t=>exercise(t,'missing'));
test('native Help refuses self or foreign helper owner',t=>exercise(t,'foreign'));
test('native Help atomic replacement failure holds die and rolls back both actions and cost',t=>exercise(t,'fault'));
test('native Help RNG failure cannot retry entropy or spend Hope',t=>exercise(t,'rng'));
test('native Help recipient may decline without paying or rolling',t=>exercise(t,'recipient_reject'));
test('native Help refuses helper without Hope',t=>exercise(t,'nohope'));
test('native Help rejects stale original roll approval',t=>exercise(t,'stale'));
test('native Help with higher ordinary Advantage uses only the higher die',t=>exercise(t,'advantage'));
test('native Help with lower ordinary Advantage uses only the actual helper die',t=>exercise(t,'advantage_low'));
test('native Help net disadvantage remains held for GM ruling before any spend or entropy',t=>exercise(t,'disadvantage'));
test('native Help historical cost and intrinsic reads reject altered helper dice audit',t=>exercise(t,'tampered_audit'));
test('native Help residual Disadvantage applies exact saved provisional ruling and actual dice',t=>exercise(t,'disadvantage_ruled'));
test('native Help rejects altered provisional ruling before cost or entropy',t=>exercise(t,'disadvantage_forged'));
