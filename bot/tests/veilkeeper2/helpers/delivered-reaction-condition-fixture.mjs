import {nativeFeatureUseFixture} from './native-feature-use-fixture.mjs';
import {FLASH} from '../../../src/v2/rules/group-feature-rules.js';
import {createDiscordGroupReactionAnnouncements} from '../../../src/v2/discord-group-reaction-announcements.js';
import {createDiscordGroupReactionRolls} from '../../../src/v2/discord-group-reaction-rolls.js';
import {createDiscordGroupReactionOutcomes} from '../../../src/v2/discord-group-reaction-outcomes.js';
/** Synthetic deterministic setup; no GM behavior is qualified by fixture prose. */
export async function deliveredReactionConditionFixture(t,{visibleSaint=false,...options}={}){
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Mira2',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
 const f=await nativeFeatureUseFixture(t,{extraPc,additionalNpcs:[{actorId:'saint',profileRef:FLASH.slice(0,FLASH.lastIndexOf(':'))}],pairwiseRanges:[{first:'pc',second:'saint',band:'Close'},{first:'pc2',second:'saint',band:'Far'},{first:'pc2',second:'npc',band:'Close'}],...options});
 const {request}=f.prepare({atomic:true});await f.publish(request);
 let i=0;const roll=f.rules.rolls.generateOwnerRoll('c',request.id,{interactionId:'setup-cast',ownerUserId:'u',bindingHash:'a'.repeat(64)},{check(){},rng:()=>[1,2][i++]});
 f.lifecycle.ownerRolled(f.source,request.id,roll.id);
 f.rules.commitActionRoll({campaignId:'c',requestRef:request.id,rollRef:roll.id,expectedActionRevision:4,expectedHopeRevision:1,expectedLifeRevision:1},{sourceAuthority:f.options.sourceAuthority,ownerInspector:f.ownerInspector,rollStore:f.rules.rolls,readEncounter:(c,s)=>f.rules.readEncounter(c,s,f.options),check(){}});
 const intrinsic=f.rules.commitFeatureCondition(f.source,{campaignId:'c',requestRef:request.id,rollRef:roll.id,expectedActionRevision:5},f.options);
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['saint']}));
 f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'setup-access',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'saint',actorId:'pc',availability:'available',expectedRevision:0},f.options);
 f.rules.prepareGroupReactionPlan({campaignId:'c',id:'setup-reaction',sceneId:'s',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'saint',feature:FLASH,targetActorIds:['pc']},f.options);
 const q=request.id,trigger=f.rules.bindGroupReactionTrigger({campaignId:'c',planRef:'setup-reaction',requestRef:q,rollRef:roll.id,expectedActionRevision:intrinsic.actionAfter.revision},f.options);
 const base={client:f.f.client,sceneStore:f.f.root.sceneStore,actionStore:f.rules,readGmRoleId:()=> 'gm'};
 const announcements=createDiscordGroupReactionAnnouncements(base);
 try{await announcements.activate({campaignId:'c',requestRef:q,triggerRef:trigger.id},f.options);}finally{announcements.close?.();}
 const r=f.rules.prepareGroupReactionRollRequest({campaignId:'c',requestRef:q,actorId:'pc'},f.options),observed=new WeakSet(),transport=createDiscordGroupReactionRolls({...base,wasObserved:e=>observed.has(e)});
 try{
  const n=await transport.publish('c',r.id,f.options),message=f.f.sent.find(m=>m.id===n.messageId),now=Date.now();
  message.createdTimestamp=now-1000;message.editedTimestamp=null;
  const e={id:'setup-reaction-roll',client:f.f.client,guildId:'c',channelId:r.channelId,user:{id:r.ownerUserId,bot:false},createdTimestamp:now,customId:'vk2react:'+r.id,message,isButton:()=>true};
  observed.add(e);i=0;await transport.resolve(e,{...f.options,rng:()=>[1,2][i++]});
 }finally{transport.close();}
 const effect=f.rules.settleGroupReactionEffect({campaignId:'c',requestRef:r.id,choiceSourceRef:null,choiceSourceRevision:null},f.options);
 f.rules.completeGroupReaction({campaignId:'c',requestRef:q},f.options);
 const delivery=createDiscordGroupReactionOutcomes({...base,wasObserved:()=>false});
 try{await delivery.advance('c',r.id,f.options);}finally{delivery.close();}
 // In the synthetic recovery alcove the flash's source is not visible.
 // Record that negative observation rather than trigger unrelated discovery.
 if(visibleSaint)f.observeTarget('saint');
 else f.rules.recordTargeting({campaignId:'c',id:'setup-hidden-saint',sceneId:'s',sourceRef:gm.id,sourceRevision:gm.revision,observerActorId:'pc',targetActorId:'saint',sense:'sight',availability:'unavailable',description:null,expectedRevision:0},f.options);
 if(effect.condition?.condition!=='Vulnerable'||f.rules.readNativePcReactionConditionWindow('c','pc').conditions[0]?.status!=='active')throw Error('Synthetic delivered condition setup failed');
 return {f,conditionRef:effect.condition.id};
}
