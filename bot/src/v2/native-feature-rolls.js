import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {readDeliveredNarrative} from './publication-memory.js';
import {domainFeatureLocators} from './rules/domain-feature-rules.js';
import {createGmSourceAuthority} from './gm-source-authority.js';
import {createNativeEncounterDirector} from './native-encounter-director.js';
import {createNativeAttackContext} from './rules/native-attack-context.js';
import {createNativeFearInterruption} from './rules/native-fear-interruption.js';
import {createDiscordIncomingDefense} from './discord-incoming-defense.js';
import {createDomainCardCatalog} from './rules/domain-card-catalog.js';
import {createAdversaryCatalog} from './rules/adversary-catalog.js';
import {openRollAdjudications} from './rules/roll-adjudications.js';
import {createNativeFeatureConditionModifiers} from './rules/spellcast-condition-modifiers.js';
import {createRollTermsReader} from './rules/roll-terms.js';
import {createOrdinaryRollPreparation} from './rules/ordinary-roll-preparation.js';
import {createOwnerRollEvidence} from './rules/owner-roll-evidence.js';
import {createRollActionLifecycle} from './rules/roll-action-lifecycle.js';
import {createFeaturePreparation} from './rules/feature-preparation.js';
import {createNativeFeaturePreparationAuthority} from './native-feature-preparation-authority.js';
import {createDiscordRollNotices} from './discord-roll-notices.js';
import {createDiscordOwnerRollChoices} from './discord-owner-roll-choices.js';
import {createOwnerRollController} from './rules/owner-roll-controller.js';

/** Code-owned composition of the qualified condition feature family.
 * No simulated condition history, target, difficulty or dice input.
 * Requires an existing native encounter and delivered target contact. */
export function createNativeFeatureRolls({directory,client,sceneStore,actionStore,canonical,sourceAuthority,registry,turnStore,decisionStore,repository,campaignRepository,readGmRoleId,rng,clock,knowledgeStore,provider,inferenceDeadlineMs}){
 const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
 const catalog=Object.freeze({...createDomainCardCatalog(fileURLToPath(new URL('../../../content/CARDS/domain_cards.json',import.meta.url))),...createAdversaryCatalog(fileURLToPath(new URL('../../../content/GM_PRIVATE/ADVERSARIES/adversaries.json',import.meta.url)))});
 const gmSourceAuthority=createGmSourceAuthority({...sceneStore.readers,sourceRegistry:registry}),rollStore=actionStore.rolls;
 let closed=false,bound=false,choices=null,options;
 const check=()=>{if(closed)throw new Error('Native feature roll service closed');};
 const inspectTarget=(source,ref)=>actionStore.inspectTarget(source,ref,options);
 const adjudications=openRollAdjudications(join(directory,'feature-adjudications.sqlite'),{catalog,readActorSnapshot:canonical.readActorSnapshot,inspectTarget:(a,ref)=>inspectTarget(sourceAuthority.inspectReference(a.sourceRef,a.sourceRevision),ref)});
 try{
  const modifiers=createNativeFeatureConditionModifiers({repository,catalog,adjudications,sourceAuthority,readActorSnapshot:canonical.readActorSnapshot,actionStore,inspectTarget});
  const termReader=createRollTermsReader({readActorSnapshot:canonical.readActorSnapshot,...modifiers});
  const preparation=createOrdinaryRollPreparation({sourceAuthority,readActor:canonical.readActor,readAdjudication:adjudications.read,rollStore,termReader});
  const ownerInspector=createOwnerRollEvidence({sourceAuthority,readActor:canonical.readActor,readRequest:rollStore.readRequest,readRoll:rollStore.readRoll,readDelivery:rollStore.readDelivery,readAdjudication:adjudications.read,termReader});
  options=Object.freeze({...canonical.readers,sourceAuthority,gmSourceAuthority,narrativeSourceAuthority:sourceAuthority,narrativeStore:turnStore,catalog,adjudications,preparation,ownerInspector,readActorSnapshot:canonical.readActorSnapshot,readHistoricalNpcConditionWindow:modifiers.readHistoricalNpcConditionWindow,
   readCampaignSnapshot(c){const row=campaignRepository.getCampaign(c);if(row?.guild_id!==c||!Number.isSafeInteger(row.veil_exposure)||row.veil_exposure<0||row.veil_exposure>6)throw new Error('Current saved campaign Veil Exposure required');return {campaignId:c,revision:hash([c,row.veil_exposure]),veilExposure:row.veil_exposure};},check});
  const compiler=createFeaturePreparation({actionStore,modifiers,...options}),authority=createNativeFeaturePreparationAuthority({sourceAuthority,compiler,discover(source){
   if(source.recipients.length!==1||source.recipients[0]!==source.principal)return [];
   const control=sourceAuthority.inspectControl(source);if(control.role!=='owner'||control.kind!=='pc')return [];
   const actor=canonical.readActorSnapshot(source.campaign,control.actorId),locators=domainFeatureLocators(catalog,{id:actor.actorId,data:actor.data});
   if(!locators.length||actor.status!=='active')return [];
   const targets=actionStore.describeTargets(source,options).targets;
   if(targets.length*locators.length>16)throw new Error('Native feature proposal window requires curation');
   // Suggestions only. Preparation still validates all range, use, defenses
   // and source-owned terms; no costly speculative preparation per target.
   return locators.flatMap(locator=>targets.map(target=>({source_ref:source.id,actor_ref:actor.actorId,action:{kind:'feature.prepare',parameters:{...locator,target_ref:target.target_ref}}})));
  }});
  const encounterDirector=createNativeEncounterDirector({sceneStore,actionStore,sourceAuthority,gmSourceAuthority,turnStore,knowledgeStore,catalog,readActor:canonical.readActor,provider,inferenceDeadlineMs});
  const readAttackContext=createNativeAttackContext({actionStore,authorities:options,repository});
  const fearInterruption=createNativeFearInterruption({actionStore,authorities:options,readAttackContext,termReader,readAdjudication:adjudications.read});
  const lifecycle=createRollActionLifecycle({sourceAuthority,preparation,rollStore,actionStore,ownerInspector});
  function bind({wasObserved,interactionReceipts,sceneQueue,onError}){
   check();if(bound)throw new Error('Native roll service already bound');bound=true;
   // Client.user is unavailable until login. Build transport lazily on use.
   const defense=createDiscordIncomingDefense({client,sceneStore,actionStore,authorities:options,coordinator:fearInterruption,knowledgeStore,decisionStore,interactionReceipts,wasObserved,sceneQueue,readGmRoleId,rng,clock,onError});
   let controller;
   function service(){check();if(!controller){
    const notices=createDiscordRollNotices({client,sceneStore,sourceAuthority,rollStore,preparation,readGmRoleId});
    choices=createDiscordOwnerRollChoices({client,sceneStore,sourceAuthority,rollStore,preparation,notices,decisionStore,clock,wasObserved,rebindRequest:(source,request)=>actionStore.inspectFeatureUseBinding(source.campaign,request.id,options)});
    controller=createOwnerRollController({actionStore,sourceAuthority,preparation,lifecycle,ownerInspector,notices,choices,featureOptions:options,readContinuation:fearInterruption.inspectContinuation,rng});
   }return controller;}
   return Object.freeze({defense,controller:Object.freeze({publish:(...args)=>service().publish(...args),resolve:(...args)=>service().resolve(...args)}),close(){defense.close();choices?.close();}});
  }
  // This runtime currently has no composed incoming attack/defense executor.
  // Do not ask the model to choose an unavailable operation: that would strand
  // the player with an unexecutable intention. Preserve Fear for a later move.
  // Actual reservations, attack decisions and entropy are never bypassed.
  function arbitrate(c,q,source,{signal}={}){
   check();signal?.throwIfAborted();
   if(rollStore.readFearHold(c,q)||rollStore.readDiceAttempt(c,q))return;
   const opportunity='gm-roll-arbitration:'+hash([c,q]);
   const before=knowledgeStore.proposal(c,opportunity),result=knowledgeStore.proposal(c,opportunity+':result');
   if(result?.status==='pass_recorded'||knowledgeStore.proposal(c,opportunity+':runtime-pass:result')?.status==='pass_recorded')return;
   if(!sourceAuthority.revalidate(source)||actionStore.read(c,q)?.status!=='awaiting_player_roll')throw new Error('Current unrolled GM opportunity required');
   const frame=gmSourceAuthority.authenticate(gmSourceAuthority.issueWorldFrame({campaignId:c,sceneId:source.scene}));
   const current=()=>{check();signal?.throwIfAborted();if(!gmSourceAuthority.revalidate(frame)||!sourceAuthority.revalidate(source)||rollStore.readFearHold(c,q)||rollStore.readDiceAttempt(c,q)||actionStore.read(c,q)?.status!=='awaiting_player_roll')throw new Error('Current unrolled GM opportunity required');};
   const pool=actionStore.ensureCampaignFear(c,{readCampaign:campaignRepository.getCampaign.bind(campaignRepository),check:current});
   const reason=pool.available===0?'no_unreserved_fear':'no_qualified_interrupt_executor';
   const request=preparation.inspectRequest(source,q),binding=actionStore.inspectFeatureUseBinding(c,q,options);
   current();
   // A deterministic pass is safe to finish after a crash between its journal
   // claim and native commit. Older private intentions remain historical.
   const evidenceHash=hash({request,binding,pool}),ref=before?opportunity+':runtime-pass':opportunity;
   if(!before)knowledgeStore.propose({campaignId:c,id:opportunity,kind:'native_gm_roll_arbitration',sourceRef:source.id,sourceRevision:source.revision,requestRef:q,gmSourceRef:frame.id,gmSourceRevision:frame.revision,evidenceHash,status:'claimed',executionAuthority:false,publicationAuthority:false},{check:current,claim:true});
   let pass;
   try{pass=actionStore.inspectGmRollPass(c,q,options);}catch(error){
    if(error.message!=='Saved native GM roll arbitration required')throw error;
    pass=actionStore.recordGmRollPass(frame,{campaignId:c,requestRef:q},{...options,check:current});
   }
   knowledgeStore.propose({campaignId:c,id:ref+':result',kind:'native_gm_roll_arbitration_result',requestRef:q,sourceRef:pass.gmSourceRef,sourceRevision:pass.gmSourceRevision,decision:'PASS',reason,status:'pass_recorded',executionAuthority:false,publicationAuthority:false},{check:current});
  }
  // Only exact published preparation dependencies can dispatch notices. Do not
  // publish from model text, an unreviewed draft, or an uncertain send.
  async function publishPrepared(c,sourceRef,controller,{signal}={}){
   check();const row=turnStore.inspectNative(c,sourceRef),draft=row?.data?.draft;
   if(row?.status!=='published'||row.data.authorization?.kind!=='narrative'||!Array.isArray(draft?.receiptDependencies))return [];
   readDeliveredNarrative(turnStore,c,sourceRef);
   const source=sourceAuthority.inspectReference(sourceRef,row.revision),results=[];
   for(const dep of draft.receiptDependencies){
    if(!dep.receiptRef.startsWith('feature-preparation:'))continue;
    signal?.throwIfAborted();const q=dep.receiptRef.slice('feature-preparation:'.length),action=actionStore.read(c,q);
    // Completed notice attempts are not resent, nor are completed actions
    // revalidated against modifiers caused by their own resolution.
    if(!['awaiting_notice','awaiting_player_roll'].includes(action?.status)||rollStore.readDiceAttempt(c,q))continue;
    const {receipt_hash,...projection}=authority.inspect(source,dep.receiptRef);
    if(hash({...projection,status:'awaiting_notice'})!==dep.receiptHash)throw new Error('Published feature preparation receipt changed');
    if(action.status==='awaiting_notice')results.push(await controller.publish(c,q,{signal}));
    await arbitrate(c,q,source,{signal});
   }
   return results;
  }
  return Object.freeze({registration:{authority,receiptPrefix:'feature-preparation:'},bind,publishPrepared,encounterDirector,fearInterruption,close(){if(closed)return;closed=true;choices?.close();adjudications.close();}});
 }catch(error){adjudications.close();throw error;}
}
