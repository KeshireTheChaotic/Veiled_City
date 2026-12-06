// Rule reference (native audit):
// SRD 2.0 p. 47: pre-roll modifiers
// p. 49: advantage/disadvantage, Help an Ally, Utilize an Experience
// p. 53: spending resources and post-roll features. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 7.
import {createHash} from 'node:crypto';
import {helpDisadvantagePolicy,verifyHelpDisadvantageRuling} from './help-disadvantage-policy.js';
import {ordinaryPcLifeReady,pcEffectResource} from './pc-resources.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
export const helpCostKey=ref=>'owner-action-help:'+hash(ref);
export const helpDrawKey=q=>'owner-action-help-draw:'+hash(q);
/** A saved helper die is a separate source, never a scalar bonus. */
export function helperDiceFromTerms(terms){
 const rows=(terms?.termProof?.modifiers??[]).filter(m=>m.kind==='helper');
 if(rows.length>16||new Set(rows.map(m=>m.id)).size!==rows.length||rows.some(m=>!m.id.startsWith('owner-action-help:')||!Number.isSafeInteger(m.amount)||m.amount<1||m.amount>6)||rows.some(m=>m.stackKey.endsWith(':'+helpDisadvantagePolicy)!==(terms.disadvantage>terms.advantage)))throw Error('Qualified distinct native Help dice and odds ruling required');
 return rows.map(m=>m.amount);
}
export function helperRollOptions(terms){const helperDice=helperDiceFromTerms(terms);return {helperDice,...(helperDice.length&&terms.disadvantage>terms.advantage?{helpDisadvantagePolicy}:{})};}
/** Both choices are independently observed by the native transport.
 * Approval is not consent. This is a native port, not a model tool. */
export function captureHelpAuthorization(c,r,b,owner,offerRef,o,readPcLife,standingFullHpReady=()=>false){
 o.check();
 const approval=o.readHelpApproval?.(c,offerRef);
 if(!approval||approval.id!==offerRef||approval.kind!=='native_owner_help_approval'||approval.status!=='approved'||approval.effectsCommitted!==false||approval.executionAuthority!==false||approval.campaignId!==c||approval.sceneId!==r.sceneId||approval.requestRef!==r.id||approval.requestHash!==hash(r)||approval.bindingHash!==hash(b)||approval.recipientActorId!==r.actorId||approval.recipientOwnerUserId!==r.ownerUserId||approval.hopeCost!==1||approval.helperActorId===r.actorId||approval.helperOwnerUserId===r.ownerUserId||![approval.helperActorId,approval.helperOwnerUserId,approval.helperControlRevision,approval.helperSourceRef,approval.helperSourceRevision,approval.helperChoiceRef].every(id))throw Error('Exact approved independent Help offer required');
 const oddsRuling=approval.oddsRuling;
 if(r.disadvantage>r.advantage){const scene=o.readScene(c,r.sceneId),session=scene&&o.readSession(c,scene.sessionId);if(!verifyHelpDisadvantageRuling(oddsRuling,r)||session?.status!=='active'||session.id!==oddsRuling.sessionId||hash(o.knowledgeStore?.proposal(c,oddsRuling.id))!==hash(oddsRuling))throw Error('Exact current provisional Help odds ruling required');}else if(oddsRuling!==undefined)throw Error('Unexpected Help odds ruling');
 const helperSource=o.sourceAuthority.inspectReference(approval.helperSourceRef,approval.helperSourceRevision),helper=o.readActor(c,approval.helperActorId),recipient=o.readActor(c,r.actorId),scene=o.readScene(c,r.sceneId);
 if(!helper||!recipient||!o.sourceAuthority.revalidate(helperSource)||helperSource.campaign!==c||helperSource.scene!==r.sceneId||helperSource.principal!==approval.helperOwnerUserId||!helperSource.actors.includes(helper.id)||helperSource.recipients.length!==1||helperSource.recipients[0]!==helper.ownerUserId||helper.kind!=='pc'||helper.status!=='active'||helper.sceneId!==r.sceneId||helper.ownerUserId!==approval.helperOwnerUserId||helper.controllerUserId!==helper.ownerUserId||helper.controlRole!=='owner'||helper.controlRevision!==approval.helperControlRevision||recipient.kind!=='pc'||recipient.status!=='active'||recipient.sceneId!==r.sceneId||recipient.ownerUserId!==r.ownerUserId||recipient.controllerUserId!==r.ownerUserId||recipient.controlRole!=='owner'||recipient.controlRevision!==r.controlRevision||scene?.status!=='active'||![helper,recipient].every(a=>scene.participants.some(p=>p.actorId===a.id&&p.userId===a.ownerUserId&&['present','late','guest'].includes(p.presence))))throw Error('Current independent co-present Help owners required');
 const event=o.sourceAuthority.eventForReference(helperSource.id),message=o.readMessage(c,event.messageId);
 if(message?.deleted!==false||message.origin==='discord_component'||!helperSource.text.trim())throw Error('Authored current helper declaration required');
 const invitation=o.readHelpInvitation?.(c,approval.invitationRef);
 if(!invitation||invitation.kind!=='native_help_invitation'||invitation.id!==approval.invitationRef||hash(invitation)!==approval.invitationHash||invitation.campaignId!==c||invitation.sceneId!==r.sceneId||invitation.helperActorId!==helper.id||invitation.helperOwnerUserId!==helper.ownerUserId||invitation.helperControlRevision!==helper.controlRevision||invitation.helperSourceRef!==helperSource.id||invitation.helperSourceRevision!==helperSource.revision||invitation.hopeCost!==1||invitation.effectsCommitted!==false||invitation.executionAuthority!==false||typeof invitation.declaration!=='string'||!helperSource.text.includes(invitation.declaration))throw Error('Exact owner-authorized Help sharing invitation required');
 const choices=[['helper',approval.helperChoiceRef,helper],['recipient',owner.interactionId,recipient]].map(([role,ref,actor])=>{
  const choice=o.readHelpChoice?.(ref),transport=o.readHelpInteraction?.(ref),t=transport?.binding,offered=role==='helper'?invitation:approval,requestRef=role==='helper'?invitation.id:r.id;
  if(!exact(choice,'actorId,campaignId,channelId,controlRevision,decision,interactionId,kind,messageId,offerHash,offerRef,ownerUserId,requestRef,role,sceneId')||choice.kind!=='native_help_choice'||choice.decision!=='accept'||choice.role!==role||choice.interactionId!==ref||choice.offerRef!==offered.id||choice.offerHash!==hash(offered)||choice.requestRef!==requestRef||choice.campaignId!==c||choice.sceneId!==r.sceneId||choice.actorId!==actor.id||choice.ownerUserId!==actor.ownerUserId||choice.controlRevision!==actor.controlRevision||!id(choice.messageId)||!id(choice.channelId)||!t||t.id!==ref||t.campaignId!==c||t.sceneId!==r.sceneId||t.actorId!==actor.id||t.principal!==actor.ownerUserId||t.channelId!==choice.channelId||t.messageId!==choice.messageId||t.promptRef!==offered.id||t.tokenHash!==hash(choice)||transport.bindingHash!==hash(t)||transport.ack!=='deferred'||(role==='helper'?(transport.processing!=='committed'||transport.receipt?.hash!==hash(choice)||transport.receipt?.id!==ref):transport.processing!=='pending'))throw Error('Independent observed Help consent and receipt required');
  const ch=o.readChannel(c,choice.channelId);
  if(ch?.kind!=='private'||ch.sceneId!==r.sceneId||ch.ownerUserId!==actor.ownerUserId||ch.permissionsVerified!==true||hash(ch.recipientIds)!==hash([actor.ownerUserId])||!ch.writerIds.includes(actor.ownerUserId))throw Error('Current private Help choice audience required');
  return {choice,transport};
 });
 if(choices[0].choice.interactionId===choices[1].choice.interactionId)throw Error('Distinct helper and recipient decisions required');
 const life=readPcLife(c,helper.id),recipientLife=readPcLife(c,recipient.id);
 if(!ordinaryPcLifeReady(life?.life)||!ordinaryPcLifeReady(recipientLife?.life)||(life.defenses.hp.current>life.defenses.hp.max||life.defenses.hp.current===life.defenses.hp.max&&!standingFullHpReady(c,helper.id))||(recipientLife.defenses.hp.current>recipientLife.defenses.hp.max||recipientLife.defenses.hp.current===recipientLife.defenses.hp.max&&!standingFullHpReady(c,recipient.id))||life.hope.ownerUserId!==helper.ownerUserId||life.life.controlRevision!==helper.controlRevision||life.hope.hope<1)throw Error('Living helper with one available Hope required');
 const beforeHope=life.hope,change=pcEffectResource({resources:{hope:beforeHope.hope,hope_max:beforeHope.cap}},'hope',-1),afterHope={...beforeHope,hope:change.after,revision:beforeHope.revision+1};
 return {approval,invitation,choices,helperLifeHash:hash(life),beforeHope,afterHope};
}
export function verifyPaidHelp(read,c,ref,paid){
 if(!paid||paid.id!==helpCostKey(ref)||paid.kind!=='native_owner_action_help'||paid.campaignId!==c||paid.planRef!==ref||paid.hopeSpent!==1||paid.effectsCommitted!==true||!Number.isSafeInteger(paid.face)||paid.face<1||paid.face>6||paid.afterHope?.hope!==paid.beforeHope?.hope-1||paid.afterHope?.revision!==paid.beforeHope?.revision+1||hash({...paid.beforeHope,hope:paid.afterHope.hope,revision:paid.afterHope.revision})!==hash(paid.afterHope))return false;
 const audit=read(c,paid.drawRef),a=paid.authorization?.approval,choices=paid.authorization?.choices;
 return !!a&&(!a.oddsRuling||verifyHelpDisadvantageRuling(a.oddsRuling,{campaignId:c,sceneId:a.sceneId,sourceRef:paid.sourceRef,sourceRevision:paid.sourceRevision,actorId:a.recipientActorId,ownerUserId:a.recipientOwnerUserId}))&&Array.isArray(choices)&&choices.length===2&&a.helperActorId!==a.recipientActorId&&a.helperOwnerUserId!==a.recipientOwnerUserId&&paid.beforeHope.actorId===a.helperActorId&&paid.beforeHope.ownerUserId===a.helperOwnerUserId&&paid.beforeHope.campaignId===c&&paid.drawRef===helpDrawKey(a.requestRef)&&hash(paid.beforeHope)===hash(paid.authorization.beforeHope)&&hash(paid.afterHope)===hash(paid.authorization.afterHope)&&audit?.kind==='native_owner_help_draw'&&audit.status==='recorded'&&audit.face===paid.face&&audit.costRef===paid.id&&audit.authorizationHash===hash(paid.authorization)&&audit.requestRef===a.requestRef&&audit.campaignId===c;
}
