// Rule reference (native audit):
// Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 2, 6, 7: control, attendance, knowledge and resource authority
// ENGINE/PERSISTENCE_SCHEMA.md: Save rule and Never cross the firewall. Infrastructure delegates specific mechanics
// no independent SRD rule asserted.
import {KeyedSerialQueue} from '../kernel/serial-queue.js';
import {createPcAllyContext} from './pc-ally-context.js';
import {createNativeFeatureRolls} from './native-feature-rolls.js';
import {createR3Scaffold} from './r3-scaffold.js';
import {createGmSourceAuthority} from './gm-source-authority.js';
import {createNativeTargetingAuthority} from './native-targeting-authority.js';
import {validateR3Factories} from './rules/r3-family-contracts.js';
import {createWorldAuthoring} from './world-authoring.js';
import {createWorldIdentityScope} from './world-identity-scope.js';
import {createHash} from 'node:crypto';
import {createPublicationMemory,readDeliveredNarrative} from './publication-memory.js';
import {createNativeRetainedConversation} from './native-retained-conversation.js';
import {createNativeEnvironmentalEquipment} from './native-environmental-equipment.js';
import {createCanonKnowledgeEvidence} from './canon-knowledge-evidence.js';
import {join} from 'node:path';
import {existsSync} from 'node:fs';
import {isCurrentNativeCampaignRepository} from './native-campaign-repository.js';
import {createNativeCharacterExportReaders} from './native-character-export-readers.js';
import {createReceiptRecall} from './receipt-recall.js';
import {createStatementOriginRefresh} from './statement-origin-refresh.js';
import {createNpcSpeechLineage} from './npc-speech-lineage.js';
import {createStatementLineage,statementReference} from './statement-lineage.js';
import {openRecallStore} from './recall-store.js';
import {createFictionalRecallTime} from './fictional-recall-time.js';
import {createRecallPlanner} from './recall-planner.js';
import {createSceneProseReview} from './scene-prose-review.js';
import {openSceneStore} from './scene-store.js';
import {openSourceRegistry} from './source-registry.js';
import {createNativeActionAuthority} from './native-action-authority.js';
import {createContextAuthority} from './context-authority.js';
import {createSourceAuthority} from './source-authority.js';
import {openActionStore} from './rules/action-store.js';
import {openCostPromptStore} from './cost-prompt-store.js';
import {openDeathPromptStore} from './death-prompts.js';
import {openComponentDecisionStore} from './component-decision-store.js';
import {openInteractionReceipts} from './interaction-receipts.js';
import {createCanonicalActorReaders} from './canonical-actor-readers.js';
import {createPcBootstrapSource} from './pc-bootstrap-source.js';
import {createCharacterIdentityReader} from './discord-session-attendance.js';
import {createCampaignGmPolicyReader,createOwnerSessionReader} from './native-campaign-adapters.js';
import {createDiscordInteractionRouter} from './discord-interaction-router.js';
import {createDiscordMessageReader} from './discord-message-reader.js';
import {createDiscordIntake} from './discord-intake.js';
import {createDiscordMessageObserver} from './discord-message-observer.js';
import {createDiscordTurnRunner} from './discord-turn-runner.js';
import {createTerminalNarrativeVerifier,readBlazePeerParent} from './native-blaze-final-action.js';
import {createSceneSpotlightContext} from './scene-spotlight-context.js';
import {openTurnStore} from './turn-store.js';
import {openKnowledgeStore} from './knowledge-store.js';
import {createNpcPrivateContext} from './npc-private-context.js';
import {createNpcPlanningService} from './npc-planning-service.js';
import {createNpcPortrayalContext} from './npc-portrayal-context.js';
import {createSceneOpeningDirector} from './scene-opening-director.js';
import {createAutonomousPublication} from './autonomous-publication.js';
import {createDiscordAudienceReader} from './discord-audience-reader.js';
import {createProvisionalRulings} from './provisional-rulings.js';
import {openPrivateHookStore,readPrivateWorldIdentityReservations,readPrivateProtectedWorldName} from './private-hook-store.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
/** Composes the dedicated native stores, adapters and exclusive interaction router.
 * `directory` must be a new directory for these stores, never a production database.
 * The caller supplies the client, the existing character/campaign repositories, an RNG and
 * the callbacks for commands/components the native router does not own.
 */
export function createNativeRoot({client,directory,characterRepository,campaignRepository,rng,clock=()=>Date.now(),provider=null,inferenceDeadlineMs=120000,directorEnabled=true,publicationEnabled=true,privateImportsEnabled=true,nativeRulesStoreEnabled=true,nativeRollFactory=null,r3FamilyFactories={},nativeFeatureRollsEnabled=Boolean(provider&&publicationEnabled&&nativeRulesStoreEnabled&&!nativeRollFactory&&!Object.hasOwn(r3FamilyFactories,"rolls")),gmImportFetch=fetch,qualificationScope=null,allowedGuildIds=null,gmPolicy={},worldScopeReader=null,onDraft,handleOtherCommand,handleOtherComponent,onError}){
  if(typeof directory!=='string'||!directory||typeof rng!=='function')throw new TypeError('Native store directory and RNG required');
  if(worldScopeReader!==null&&typeof worldScopeReader!=='function')throw new TypeError('Native world identity-scope reader required');
  if(worldScopeReader!==null&&!provider)throw new TypeError('World authoring requires a model provider');
  if(typeof directorEnabled!=='boolean')throw new TypeError('Explicit native Director opt-in required');
  if(typeof publicationEnabled!=='boolean')throw new TypeError('Explicit native publication mode required');
  if(typeof privateImportsEnabled!=='boolean')throw new TypeError('Explicit native private import opt-in required');
  if(typeof nativeRulesStoreEnabled!=='boolean')throw new TypeError('Explicit integrated rules persistence opt-in required');
  if(nativeRollFactory!==null&&(typeof nativeRollFactory!=='function'||!nativeRulesStoreEnabled||!provider||!publicationEnabled))throw new Error('Native roll routing requires integrated rules, live publication and an explicit native composition factory');
  if(typeof nativeFeatureRollsEnabled!=='boolean'||nativeFeatureRollsEnabled&&(!nativeRulesStoreEnabled||!provider||!publicationEnabled||nativeRollFactory!==null||Object.hasOwn(r3FamilyFactories,'rolls')))throw new Error('Native feature roll composition requires integrated rules and live publication without conflicting factories');
  const sceneQueue=new KeyedSerialQueue();
  validateR3Factories(r3FamilyFactories);
  if(Object.keys(r3FamilyFactories).length&&!nativeRulesStoreEnabled)throw new Error('Native family execution requires integrated rules persistence');
  const opened=[],openingJobs=new Set();let router,observer,npcPlanning,director,world,publisher,fictionalTime,closed=false;
  const open=(factory,...args)=>{const store=factory(...args);opened.push(store);return store;};
  try{
    const checkQualification=qualificationScope?()=>qualificationScope.checkDispatch():null;
    const sceneStore=open(openSceneStore,join(directory,'scenes.sqlite'),{checkEffect:checkQualification,onCommitted:receipt=>{
      // Weighted Lore section 5: the actual committed scene closure is
      // a fictional Director cycle. No increment for attendance revisions.
      if(receipt.records.some(r=>r.kind==='scene'))try{fictionalTime?.sync(receipt.campaignId);}catch(error){try{onError?.(error,{stage:'native_fictional_recall_time'});}catch{}}
      if(!directorEnabled||!director||qualificationScope&&!qualificationScope.inDispatch())return;for(const r of receipt.records.filter(r=>r.kind==='scene')){const s=sceneStore.readers.readScene(receipt.campaignId,r.id);if(s?.status==='active'&&s.authorityRevision===String(r.revision)){const campaignId=receipt.campaignId,sceneId=r.id,epoch=s.authorityRevision;
          const job=(async()=>{
            if(world)try{fictionalTime?.sync(campaignId);await world.considerScene(campaignId,sceneId);}catch(error){try{onError?.(error,{stage:'native_world_authoring'});}catch{}}
            // Newly authored NPC identities/goals must be registered before
            // considering their cognition. Do not plan a superseded opening.
            if(closed)return;
            const current=sceneStore.readers.readScene(campaignId,sceneId);
            if(current?.status==='active'&&current.authorityRevision===epoch)await director.considerScene(campaignId,sceneId);
          })().catch(error=>{try{onError?.(error,{stage:'native_scene_director'});}catch{}});
          openingJobs.add(job);void job.finally(()=>openingJobs.delete(job));}}}}),registry=open(openSourceRegistry,join(directory,'sources.sqlite')),actionStore=open(openActionStore,join(directory,'actions.sqlite'),{rulesEnabled:nativeRulesStoreEnabled,checkEffect:checkQualification}),
      costPrompts=open(openCostPromptStore,join(directory,'cost-prompts.sqlite'),{clock}),promptStore=open(openDeathPromptStore,join(directory,'prompts.sqlite'),{clock}),decisionStore=open(openComponentDecisionStore,join(directory,'decisions.sqlite')),interactionReceipts=open(openInteractionReceipts,join(directory,'interactions.sqlite'));
    const canonical=createCanonicalActorReaders({sceneStore,actionStore,characterRepository}),sourceAuthority=createSourceAuthority({...canonical.readers,sourceRegistry:registry}),readPolicy=createCampaignGmPolicyReader({repository:campaignRepository,...gmPolicy});
    const allyContext=createPcAllyContext({sceneStore,readActor:canonical.readConversationActor,interactionReceipts});
    const privateHookStore=privateImportsEnabled?open(openPrivateHookStore,join(directory,'private-hooks.sqlite')):null;
    const route=(campaignId,actorId)=>{const actor=sceneStore.readers.readActor(campaignId,actorId),channel=actor?.kind==='pc'&&actor.ownerUserId?sceneStore.ownerPrivateChannel(campaignId,actor.sceneId,actor.ownerUserId):null;if(!channel)throw new Error('Verified owner private channel required');return {guildId:campaignId,channelId:channel.id,sceneId:actor.sceneId,ownerUserId:actor.ownerUserId};};
    const conversationReaders={...canonical.readers,readActor:canonical.readConversationActor,sceneNpcRefs:sceneStore.sceneNpcRefs,sourceRegistry:registry},conversationAuthority=createSourceAuthority(conversationReaders);
    const turnStore=provider?open(openTurnStore,join(directory,'turns.sqlite')):null,knowledgeStore=provider?open(openKnowledgeStore,join(directory,'knowledge.sqlite')):null;
    const canonEvidence=knowledgeStore&&privateHookStore?createCanonKnowledgeEvidence({hookStore:privateHookStore,knowledgeStore,sourceAuthority:conversationAuthority}):null;
    const recallStore=provider?open(openRecallStore,join(directory,'recall.sqlite')):null;
    fictionalTime=recallStore?createFictionalRecallTime({recallStore,readCompletedCycles:actionStore.readCompletedRestCycles??(()=>[]),readCompletedSceneCycles:sceneStore.readCompletedSceneCycles}):null;
    const statementLineage=createStatementLineage({sourceAuthority:conversationAuthority,sourceRegistry:registry,...sceneStore.readers});
    const npcSpeech=knowledgeStore?createNpcSpeechLineage({turnStore,store:knowledgeStore,sceneStore,sourceRegistry:registry,characterRepository,sourceAuthority:conversationAuthority,readClock:recallStore.readClock}):null;
    const publicationMemory=knowledgeStore?createPublicationMemory({turnStore,store:knowledgeStore,sourceRegistry:registry,actionStore}):null;
    const isSpeech=row=>['native_npc_speech','native_npc_hearing'].includes(row.origin?.kind);
    const knowledgeRecords=knowledgeStore?{...knowledgeStore,validateOrigin:row=>(['native_gm_statement','native_shared_reaction_statement'].includes(row.origin?.kind)?publicationMemory:isSpeech(row)?npcSpeech:statementLineage).validate(row),entitledOrigin:(row,source)=>(['native_gm_statement','native_shared_reaction_statement'].includes(row.origin?.kind)?publicationMemory:isSpeech(row)?npcSpeech:statementLineage).entitled(row,source),describeOrigin:(row,source)=>(['native_gm_statement','native_shared_reaction_statement'].includes(row.origin?.kind)?publicationMemory:isSpeech(row)?npcSpeech:statementLineage).describe(row,source),validateNpcOrigin:(row,actorId)=>row.origin?.kind==='native_world_authorship'?world?.knownOrigin(row,actorId)===true:npcSpeech.knownOrigin(row,actorId),describeNpcOrigin:(row,actorId)=>row.origin?.kind==='native_world_authorship'?{kind:row.attributes?.actor_observed===true?'npc_witnessed_observation':'gm_authored_goal'}:npcSpeech.describeKnown(row,actorId)}:null;
    const conversationContext=knowledgeStore?createContextAuthority({sourceAuthority:conversationAuthority,records:knowledgeRecords,readActor:conversationReaders.readActor}):null;
    const candidateOrder=new Map();
    const recallConfig=recallStore?{contextAuthority:conversationContext,readCandidates:s=>{const refs=knowledgeStore.candidateRefs(s.campaign,s.scene).filter(ref=>ref!==statementReference(s));candidateOrder.clear();refs.forEach((ref,i)=>candidateOrder.set(ref,i));return refs;},compareCandidates:(a,b)=>(candidateOrder.get(a)??16384)-(candidateOrder.get(b)??16384)||a.localeCompare(b),readCauses:s=>recallStore.readCauses(s.campaign),readPins:s=>recallStore.readPins(s.campaign),readClock:recallStore.readClock}:null;
    const recall=recallConfig?createRecallPlanner(recallConfig):null;
    function transportFree(campaign,ref,path=new Set()){
      if(path.has(ref)||path.size>=64)return false;const row=knowledgeStore.metadata(campaign,ref);if(!row)return false;
      if(row.origin&&!['native_gm_statement','native_shared_reaction_statement','native_npc_speech','native_npc_hearing'].includes(row.origin.kind))return false;
      return row.sourceRefs.every(parent=>transportFree(campaign,parent,new Set([...path,ref])));
    }
    function recallProvenance(source,refs,withoutTransport=false){
      const visible=new Set(refs),result=new Set(),allowed=ref=>(!withoutTransport||transportFree(source.campaign,ref))&&conversationContext.entitled(source,ref);
      const evidence=[...recallStore.readCauses(source.campaign).filter(c=>c.status==='committed'&&c.authority==='native_recall'&&c.independentlyAuthenticated===true),...recallStore.readPins(source.campaign).filter(p=>p.status==='active'&&p.authority==='native_recall_pin')];
      for(const e of evidence)if(e.targetRefs.some(ref=>visible.has(ref))&&e.sourceRefs.every(allowed))for(const ref of e.sourceRefs){result.add(ref);if(result.size>16384)throw new Error('Recall proof window requires curation');}
      return [...result];
    }
    async function selectKnowledge(source){
      if(conversationAuthority.revalidate(source))try{publicationMemory.recoverShared(source);}catch(error){try{onError?.(error,{stage:'native_shared_memory_recovery',campaignId:source.campaign});}catch{}}
      fictionalTime?.sync(source.campaign);
      let references=recall.select(source,{limit:64}),provenance=recallProvenance(source,references);
      try{await originRefresh.refresh(source,[...new Set([...references,...provenance])]);return {references,provenance};}catch{
        const updated=recall.select(source,{limit:64});if(JSON.stringify(updated)!==JSON.stringify(references)){references=updated;provenance=recallProvenance(source,references);try{await originRefresh.refresh(source,[...new Set([...references,...provenance])]);return {references,provenance};}catch{}}
        const filtered=createRecallPlanner({...recallConfig,contextAuthority:{entitled:(s,ref,options)=>transportFree(s.campaign,ref)&&conversationContext.entitled(s,ref,options)}});
        references=filtered.select(source,{limit:64});provenance=recallProvenance(source,references,true);await originRefresh.refresh(source,[...new Set([...references,...provenance])]);return {references,provenance};
      }
    }
    const receiptRecall=recallStore?createReceiptRecall({sourceAuthority:conversationAuthority,statementLineage,knowledgeStore,recallStore,inspectReceipt:(source,ref)=>nativeActions.inspect(source,ref)}):null;
    const rulings=knowledgeStore?createProvisionalRulings({store:knowledgeStore,sourceAuthority:conversationAuthority,readScene:sceneStore.readers.readScene,readSession:sceneStore.readers.readSession}):null;
    const baseNativeActions=createNativeActionAuthority({sourceAuthority:conversationAuthority,readActor:canonical.readActor,actionStore,rulings,requestConsent:(source,ref)=>router.costs.request(source,ref),onCommittedReceipt:receiptRecall?(source,receipt)=>receiptRecall.record(source,receipt):null,onRecallError:error=>onError?.(error,{stage:'native_receipt_recall'})});
    const targetingAuthority=nativeRulesStoreEnabled&&turnStore?createNativeTargetingAuthority({
      gmSourceAuthority:createGmSourceAuthority({...sceneStore.readers,sourceRegistry:registry}),
      sourceAuthority:conversationAuthority,actionStore,narrativeSourceAuthority:conversationAuthority,narrativeStore:turnStore,...canonical.readers
    }):null;
    const retainDeliveredConversation=createNativeRetainedConversation({actionStore,turnStore,registry,sourceAuthority:conversationAuthority,sceneStore,canonical,provider,inferenceDeadlineMs,onError});
    const considerEnvironmentalEquipment=createNativeEnvironmentalEquipment({actionStore,turnStore,sourceAuthority:conversationAuthority,sceneStore,canonical,provider,inferenceDeadlineMs,onError});
    const featureRolls=nativeFeatureRollsEnabled?open(createNativeFeatureRolls,{directory,client,sceneStore,actionStore,canonical,sourceAuthority:conversationAuthority,registry,turnStore,decisionStore,readAlliedActors:allyContext.readAlliedActors,readWorldSnapshot:(c,s)=>world?.readMechanicalSnapshot(c,s),repository:characterRepository,campaignRepository,readGmRoleId:c=>readPolicy(c).gmRoleId,rng,clock,knowledgeStore,provider,inferenceDeadlineMs,weaponSwapsEnabled:!Object.hasOwn(r3FamilyFactories,'equipment'),goldTransfersEnabled:!Object.hasOwn(r3FamilyFactories,'economy'),partyRestsEnabled:!qualificationScope&&!Object.hasOwn(r3FamilyFactories,'downtime'),partyAdvancementEnabled:!qualificationScope&&!Object.hasOwn(r3FamilyFactories,'advancement'),onRestCommitted:c=>{try{fictionalTime?.sync(c);}catch(error){try{onError?.(error,{stage:'native_fictional_recall_time'});}catch{}}},onRollNarrative:async(c,ref,origin)=>{if(origin?.terminalPredecessor)return;publicationMemory.capture(c,ref);if(origin?.fresh){await retainDeliveredConversation(c,ref);await considerEnvironmentalEquipment(c,ref);}if(directorEnabled&&world&&origin?.requestRef)try{world.recordResolvedInteraction(c,ref,origin.requestRef);}catch(error){try{onError?.(error,{stage:'native_world_interaction_persistence',campaignId:c});}catch{}}}}):null;
    const factories=featureRolls?{...r3FamilyFactories,rolls:()=>featureRolls.registration,...(featureRolls.weaponSwapRegistration?{equipment:()=>featureRolls.weaponSwapRegistration}:{}),...(featureRolls.goldTransferRegistration?{economy:()=>featureRolls.goldTransferRegistration}:{}),...(featureRolls.partyRestRegistration?{downtime:()=>featureRolls.partyRestRegistration}:{}),...(featureRolls.advancementRegistration?{advancement:()=>featureRolls.advancementRegistration}:{}),...(!Object.hasOwn(r3FamilyFactories,"movement_access")?{movement_access:()=>featureRolls.noRollRegistration}:{})}:r3FamilyFactories;
    const r3=createR3Scaffold({sourceAuthority:conversationAuthority,services:{actionStore,actorReaders:canonical,sceneReaders:sceneStore.readers,knowledgeStore},baseActions:baseNativeActions,factories,targetingAuthority});
    const nativeActions=r3.actions;
    const readOwnerSession=createOwnerSessionReader({sceneStore,repository:characterRepository,readPolicy});
    const messageReader=createDiscordMessageReader({client}),intake=createDiscordIntake({messageReader,sceneStore});
    const originRefresh=knowledgeStore?createStatementOriginRefresh({contextAuthority:conversationContext,records:knowledgeRecords,sourceRegistry:registry,sceneStore,messageReader,readGmRoleId:c=>readPolicy(c).gmRoleId,onObservedEdit:({campaignId,expectedMessage,channel,observedMessage})=>{
      const fingerprint=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
      sceneStore.commitSnapshot({campaignId,principal:'native:observed-source-refresh',sourceRef:'observed-edit:'+fingerprint([campaignId,expectedMessage,observedMessage]),records:[{kind:'message',expectedRevision:Number(expectedMessage.revision),data:observedMessage}]},{check(){if(fingerprint(sceneStore.readers.readChannel(campaignId,channel.id))!==fingerprint(channel))throw new Error('Historical source scope changed');}});
    }}):null;
    // Administrative export does not need an inference provider. Reopen only
    // existing current stores for the export readers when gameplay opts out.
    let exportReaders=null,exportHooks=privateHookStore;
    if(isCurrentNativeCampaignRepository(characterRepository)){
      const hasKnowledge=existsSync(join(directory,'knowledge.sqlite')),hasTurns=existsSync(join(directory,'turns.sqlite'));
      if(hasKnowledge!==hasTurns)throw Error('Complete saved native export knowledge sources required');
      const exportKnowledge=knowledgeStore??(hasKnowledge?open(openKnowledgeStore,join(directory,'knowledge.sqlite')):null);
      const exportTurns=turnStore??(hasTurns?open(openTurnStore,join(directory,'turns.sqlite')):null);
      const exportMemory=publicationMemory??(exportKnowledge?createPublicationMemory({turnStore:exportTurns,store:exportKnowledge,sourceRegistry:registry,actionStore}):null);
      const exportSpeech=npcSpeech??(exportKnowledge?createNpcSpeechLineage({turnStore:exportTurns,store:exportKnowledge,sceneStore,sourceRegistry:registry,characterRepository,sourceAuthority:conversationAuthority}):null);
      if(!exportHooks&&existsSync(join(directory,'private-hooks.sqlite')))exportHooks=open(openPrivateHookStore,join(directory,'private-hooks.sqlite'));
      exportReaders=createNativeCharacterExportReaders({repository:characterRepository,store:exportKnowledge,publicationMemory:exportMemory,npcSpeech:exportSpeech});
    }
    router=createDiscordInteractionRouter({client,
      nativeRoll:featureRolls?{rollStore:actionStore.rolls,sceneQueue,build:featureRolls.bind}:nativeRollFactory?{rollStore:actionStore.rolls,sceneQueue,build:({wasObserved})=>nativeRollFactory(Object.freeze({client,sceneStore,actionStore,sourceAuthority,conversationAuthority,canonical,registry,decisionStore,turnStore,readGmRoleId:c=>readPolicy(c).gmRoleId,rng,clock,wasObserved}))}:null,
      nativeCharacterImports:typeof characterRepository.admitReviewedCharacter==='function'?{repository:characterRepository,fetchImpl:gmImportFetch,qualificationScope}:null,
      nativeGmHookImports:privateHookStore?{repository:characterRepository,readCharacter:canonical.readCharacterExport,hookStore:privateHookStore,fetchImpl:gmImportFetch}:null,
      nativeGmCharacterExports:exportReaders?{repository:characterRepository,readCharacter:canonical.readCharacterExport,hookStore:exportHooks,readFacets:exportReaders.gmFacets}:['withValidationSnapshot','findExportCharacter','readGmCharacterExportFacets'].every(key=>typeof characterRepository[key]==='function')?{repository:characterRepository,readCharacter:canonical.readCharacterExport,hookStore:privateHookStore}:null,
      nativeCharacterExports:exportReaders?{repository:characterRepository,readCharacter:canonical.readCharacterExport,readFacets:exportReaders.ownerFacets}:['withValidationSnapshot','playerFactsFor','playerExportRelationships'].every(key=>typeof characterRepository[key]==='function')?{repository:characterRepository,readCharacter:canonical.readCharacterExport}:null,
      nativeCost:{actionStore,sceneStore,sourceAuthority,sourceRegistry:registry,readActor:canonical.readActor,readGmRoleId:c=>readPolicy(c).gmRoleId,readRoute:route,promptStore:costPrompts,decisionStore,interactionReceipts,nativeActions,clock},
      nativeDeath:{actionStore,sceneStore,sceneQueue,sourceAuthority,readActorSnapshot:canonical.readActorSnapshot,readRoute:(c,ref)=>{const e=actionStore.readIncomingDeath(c,ref);if(!e)throw new Error("Saved native death eligibility required");return {...route(c,e.actorId),gmRoleId:readPolicy(c).gmRoleId};},readOwnerRoute:(c,a)=>({...route(c,a),gmRoleId:readPolicy(c).gmRoleId}),promptStore,decisionStore,interactionReceipts,clock,rng},
      nativeAllyRoster:{allyContext,readOwnerSession,sceneQueue},nativeSession:{readOwnerSession,readCharacter:createCharacterIdentityReader({repository:characterRepository})},
      nativeGm:{readPolicy,checkDispatch:qualificationScope?e=>qualificationScope.checkDispatch(e):null,qualificationScope,canonStore:privateHookStore,onCanonCommitted:receipt=>canonEvidence?.project(receipt),bootstrap:{readSource:createPcBootstrapSource({sceneStore,characterRepository,actionStore,readWorldSnapshot:(c,s)=>world?.readMechanicalSnapshot(c,s)}),actionStore},characters:characterRepository},
      allowedGuildIds,handleOtherCommand,handleOtherComponent,onError});
    // Weighted metadata-only recall. Gameplay cause issuers and commitment pin lifecycle remain uncomposed.
    // Entitlement includes complete ancestry before any selected body reaches inference.
    // Model knowledge proposals are retained privately; native establishment has no evidence adapter yet.
    const npcPortrayal=provider&&directorEnabled?createNpcPortrayalContext({sceneStore,sourceRegistry:registry,sourceAuthority:conversationAuthority,store:knowledgeStore,records:knowledgeRecords,npcSpeech,turnStore}):null;
    const terminalReceiptPublication=featureRolls&&!Object.hasOwn(r3FamilyFactories,'movement_access')?createTerminalNarrativeVerifier({actionStore,sourceAuthority:conversationAuthority,sceneStore,turnStore,messageReader,readGmRoleId:c=>readPolicy(c).gmRoleId,check:checkQualification??(()=>{})}):null;
    const turns=provider?createDiscordTurnRunner({intake,provider,turnStore,npcPortrayal,terminalReceiptPublication,noRollAuthority:featureRolls&&!Object.hasOwn(r3FamilyFactories,"movement_access")?featureRolls.noRollRegistration.authority:null,readSpotlight:createSceneSpotlightContext({sourceAuthority:conversationAuthority,sceneStore,actionStore,turnStore,sourceRegistry:registry}).read,operationalNotices:true,inferenceDeadlineMs,readGmRoleId:c=>readPolicy(c).gmRoleId,onSource:source=>{
      // A cold restart may leave accepted identities without actor heads.
      // This deterministic recovery does not start a world generation call.
      if(directorEnabled&&world)try{world.recoverScene(source.campaign,source.scene);}catch(error){try{onError?.(error,{stage:'native_world_registration'});}catch{}}
      const statement=statementLineage.capture(source),ref=statementReference(source);knowledgeStore.append({campaignId:source.campaign,id:ref,expectedRevision:null,evidenceRef:ref,...statement});if(!conversationAuthority.revalidate(source))throw new Error('Statement source changed during capture');return ref;},onRelatedError:error=>{try{onError?.(error,{stage:'queued_intention_context'});}catch{}},refreshContext:(source,refs,options)=>originRefresh.refresh(source,refs,options),applicationOptions:{readers:conversationReaders,proseReview:createSceneProseReview({sceneStore,characterRepository,authorizeMaterial:candidate=>nativeActions.authorizeMaterial(candidate)}),records:knowledgeRecords,knowledge:{store:knowledgeStore,readEvidence:(campaign,ref)=>canonEvidence?.readEvidence(campaign,ref)??null,testimonyAuthor:npcSpeech},selectContext:selectKnowledge,onContextError:diagnostic=>onError?.(new Error("Native context selection unavailable; continuing with current source only"),{stage:"native_context_selection",...diagnostic}),actionAuthority:nativeActions}}):null;
    npcPlanning=provider?createNpcPlanningService({intake,provider,store:knowledgeStore,recallStore,sourceAuthority:conversationAuthority,contextAuthority:createNpcPrivateContext({sourceAuthority:conversationAuthority,records:knowledgeRecords,readActor:conversationReaders.readActor}),allowedGuildIds}):null;
    const builtInWorldScope=provider&&typeof characterRepository.readWorldIdentityReservations==='function'?createWorldIdentityScope({sceneStore,repository:characterRepository,privateHookStore:privateHookStore??{worldIdentityReservations:c=>readPrivateWorldIdentityReservations(join(directory,'private-hooks.sqlite'),c),hasProtectedWorldName:(c,name)=>readPrivateProtectedWorldName(join(directory,'private-hooks.sqlite'),c,name)}}):null;
    world=provider&&(worldScopeReader||builtInWorldScope)?createWorldAuthoring({sceneStore,sourceRegistry:registry,store:knowledgeStore,readScope:worldScopeReader??builtInWorldScope,provider,allowedGuildIds,onError,registerNpcs:!worldScopeReader,inferenceDeadlineMs,turnStore,conversationAuthority,recallStore,statementLineage,npcSpeech,readNpcArrivalStatus:actionStore.readNpcArrivalStatus??null,
    // Veiled City WEIGHTED_LORE_FRAMEWORK sections 4-5,7; SRD 2.0
    // pp. 47-49,93-96. Read the existing authoritative resolved attack
    // receipt, never execute or roll another action. Other target-bearing
    // action families can supply the same resolved interaction projection.
    readResolvedInteraction:actionStore.readNativeOwnerActionIntrinsic&&actionStore.readPcAttack?((c,q)=>{
      const intrinsic=actionStore.readNativeOwnerActionIntrinsic(c,q);
      if(intrinsic?.result?.success!==true||intrinsic.effectsCommitted!==true)return null;
      const plan=actionStore.readNativeOwnerActionPlanForRequest(c,q);
      if(plan?.input.effect.kind!=='attack')return null;
      const hit=actionStore.readPcAttack(c,q),request=actionStore.rolls.readRequest(c,q),dice=actionStore.rolls.readResultForRequest(c,q);
      if(!request||!dice||!hit||hit.kind!=='native_pc_attack'||hit.effectsCommitted!==true||hit.id!==intrinsic.effectRef||hash(hit)!==intrinsic.effectHash||hit.campaignId!==c||hit.sceneId!==request.sceneId||hit.actorId!==request.actorId||hit.requestRef!==q||intrinsic.sourceRef!==request.sourceRef||intrinsic.sourceRevision!==request.sourceRevision||intrinsic.actorId!==request.actorId||intrinsic.request.rollRef!==dice.id)return null;
      // Only new receipts with immutable target control bindings qualify;
      // never reconstruct historical targets from the current encounter roster.
      const targetIds=hit.targets?hit.targets.filter(t=>t.hit===true).map(t=>t.npcId):[hit.npcId];
      const bindings=hit.targetBindings;
      if(!Array.isArray(bindings)||!targetIds.length||new Set(targetIds).size!==targetIds.length||bindings.length!==targetIds.length||bindings.some(b=>!targetIds.includes(b.actorId)||typeof b.controlRevision!=='string')||new Set(bindings.map(b=>b.actorId)).size!==bindings.length)return null;
      const targetRevisions=Object.fromEntries(bindings.map(b=>[b.actorId,b.controlRevision]));
      return {requestRef:q,sourceRef:request.sourceRef,sourceRevision:request.sourceRevision,sceneId:request.sceneId,actorId:request.actorId,ownerUserId:request.ownerUserId,interactionId:dice.interactionId,narrativeRef:'source:'+hash([c,dice.interactionId,request.actorId]),receiptRef:hit.id,receiptHash:hash(hit),targetIds,targetRevisions};
    }):null,readPlacementGuard:actionStore.readEncounterRoster&&actionStore.readOwnerSpotlightBusy?((c,a,s,o)=>{
      // SRD 2.0 pp. 51-52; Veiled City MULTIPLAYER_GM_RULES sections 1-3.
      // Ordinary placement cannot circumvent active combat movement or pending owner choices.
      const scene=sceneStore.readers.readScene(c,s),roster=actionStore.readEncounterRoster(c,s,o);
      return {unbound:!roster?.actorIds.includes(a),busy:actionStore.readOwnerSpotlightBusy(c,a)||scene.participants.some(p=>actionStore.readOwnerSpotlightBusy(c,p.actorId))};
    }):null,readCompletedCycles:actionStore.readCompletedRestCycles??null,readFearCauses:actionStore.readFearPressureCauses??null,readPressureTracks:typeof characterRepository.readWorldPressureTracks==='function'?c=>characterRepository.withValidationSnapshot(()=>characterRepository.readWorldPressureTracks(c)):null}):null;
    director=provider?createSceneOpeningDirector({sceneStore,sourceRegistry:registry,store:knowledgeStore,provider,records:knowledgeRecords,recallStore,readHearingOpportunities:npcSpeech.readHearingOpportunities,readObservationOpportunities:world?.readObservationOpportunities??null,allowedGuildIds,onError,inferenceDeadlineMs}):null;
    publisher=turns&&publicationEnabled?createAutonomousPublication({turns,sceneStore,audiences:createDiscordAudienceReader({client}),readGmRoleId:c=>readPolicy(c).gmRoleId,readBotUserId:()=>client.user?.id,resolveChannel:async(c,id)=>{const guild=await client.guilds.fetch({guild:c,force:true});return guild.channels.fetch(id,{force:true});}}):null;
    observer=createDiscordMessageObserver({client,sceneStore,readOwnerSession,intake,turns,sceneQueue,allowedGuildIds,onDraft:async(result,request,{signal}={})=>{let delivery=publisher&&result.publication?await publisher.publish(result.publication.id,{signal}):null,speechRefs=[],observationRefs=[];
        if(result.terminalReceiptOnly){
          if(!delivery&&publisher&&result.status==='awaiting_revalidation'&&result.sourceRef)delivery=await publisher.reconcile(request.guildId,result.sourceRef,{signal});
          const row=result.sourceRef&&turnStore.inspectNative(request.guildId,result.sourceRef),life=actionStore.readPcLife(request.guildId,request.actorId)?.life;
          if(row?.status==='published'&&(row.data.authorization?.kind==='narrative'||row.data.authorization?.kind==='system_notice'&&row.data.draft?.terminalDraftInterrupted===true)&&life?.status==='dead'&&life.ownerUserId===request.userId&&life.deathState?.request?.startsWith('incoming-death:')){const ref=life.deathState.request.slice('incoming-death:'.length),parent=readBlazePeerParent(actionStore,{campaignId:request.guildId,sceneId:request.sceneId,actorId:request.actorId,ownerUserId:request.userId},ref);if(parent)await router.resumeTerminalDeath?.(request.guildId,ref,{signal});
            else if(actionStore.readIncomingDamage(request.guildId,ref)?.peerPreparationRef&&terminalReceiptPublication&&router.resumeTerminalDeath){
              // SRD p.53: the defender's final action completed an unrolled paid preparation, not a peer hit.
              // Reuse the private terminal verifier and original immutable closure; no new attack authority.
              const verified=await terminalReceiptPublication(request,{signal}),marker=row.data.draft?.nativeTerminalReceipt;
              const check=()=>{signal?.throwIfAborted();checkQualification?.();verified.validate();if(verified.projection.sourceRef!==result.sourceRef||verified.projection.sourceRevision!==row.revision||hash(turnStore.inspectNative(request.guildId,result.sourceRef))!==hash(row)||hash(marker)!==hash({actorId:request.actorId,receiptHash:verified.projection.dependency.receiptHash,messageFingerprint:verified.messageFingerprint,audienceFingerprint:verified.audienceFingerprint}))throw Error('Exact delivered lethal Blaze terminal receipt required');};
              check();await router.resumeTerminalDeath(request.guildId,ref,{signal,check});
            }
          }
          await onDraft?.({...result,...(delivery?{delivery}:{})},request);return;
        }
        if(!delivery&&publisher&&result.status==='awaiting_revalidation'&&result.sourceRef){
          const row=turnStore.inspectNative(request.guildId,result.sourceRef);
          if(['publishing','publication_uncertain'].includes(row?.status))delivery=await publisher.reconcile(request.guildId,result.sourceRef,{signal});
          else if(row?.status==='published'&&row.data.authorization.kind==='narrative'){
          if(readDeliveredNarrative(turnStore,request.guildId,result.sourceRef,{allowReadOnly:true}).readOnlyFallback===true){await onDraft?.(result,request);return;}
          publicationMemory.capture(request.guildId,result.sourceRef);
          npcSpeech.recoverRecorded(request.guildId,result.sourceRef);
          if(npcPortrayal)try{npcPortrayal.captureSpeech(request.guildId,result.sourceRef);}catch(error){try{onError?.(error,{stage:'native_npc_portrayal_receipt'});}catch{}}
        }
        }
        if(delivery?.status==='published'){if(readDeliveredNarrative(turnStore,request.guildId,delivery.sourceRef,{allowReadOnly:true}).readOnlyFallback===true){await onDraft?.({...result,delivery},request);return;}publicationMemory.capture(request.guildId,delivery.sourceRef);if(!delivery.reconciled)try{await retainDeliveredConversation(request.guildId,delivery.sourceRef,signal,options=>intake.ingest(request,options));}catch(error){try{onError?.(error,{stage:'native_conversation_retention',campaignId:request.guildId});}catch{}}speechRefs=delivery.reconciled?(npcSpeech.capture(request.guildId,delivery.sourceRef,{listeners:false}),[]):npcSpeech.capture(request.guildId,delivery.sourceRef);
      if(npcPortrayal)try{npcPortrayal.captureSpeech(request.guildId,delivery.sourceRef);}catch(error){try{onError?.(error,{stage:'native_npc_portrayal_receipt'});}catch{}}
      // Veiled City WEIGHTED_LORE_FRAMEWORK.md sections 4-5 and 7:
      // verified owner interest in an already established ordinary identity.
      if(directorEnabled&&world&&speechRefs.length)try{world.recordIdentityInterest(request.guildId,request.sceneId,delivery.sourceRef,speechRefs);}catch(error){try{onError?.(error,{stage:'native_world_identity_persistence'});}catch{}}
      }if(featureRolls&&(!delivery?.reconciled||turnStore.isLatestTurn(request.guildId,delivery.sourceRef,request.sceneId))&&(delivery?.status==='published'||result.status==='awaiting_revalidation'&&result.sourceRef))await featureRolls.publishPrepared(request.guildId,delivery?.sourceRef??result.sourceRef,router.rolls,{signal,refreshSource:options=>intake.ingest(request,options)});
      // Veiled City Creative-First sections 1-3: independently reconsider
      // explicit ordinary world candidates after verified delivery, not every turn.
      if(directorEnabled&&world&&delivery?.status==='published'&&!delivery.reconciled)try{observationRefs=(await world.considerNarrative(request.guildId,request.sceneId,delivery.sourceRef,{signal,speechRefs,refreshSource:options=>intake.ingest(request,options)}))?.observationRefs??[];}catch(error){try{onError?.(error,{stage:'native_world_turn_authoring',campaignId:request.guildId,sceneId:request.sceneId});}catch{}}
      if(directorEnabled&&(speechRefs.length||observationRefs.length))void director.considerPerception(request.guildId,request.sceneId,delivery.sourceRef,speechRefs,observationRefs,{signal}).catch(error=>{try{onError?.(error,{stage:'native_npc_hearing_director'});}catch{}});
      if(featureRolls&&delivery?.status==='published'&&!delivery.reconciled)try{await featureRolls.encounterDirector.consider(request.guildId,delivery.sourceRef,{signal,refreshSource:options=>intake.ingest(request,options)});}catch(error){try{onError?.(error,{stage:'native_encounter_adjudication',campaignId:request.guildId,sceneId:request.sceneId});}catch{}}
      if(featureRolls&&delivery?.status==='published'&&!delivery.reconciled)try{await considerEnvironmentalEquipment(request.guildId,delivery.sourceRef,signal,options=>intake.ingest(request,options));}catch(error){try{onError?.(error,{stage:'native_environmental_equipment'});}catch{}}
      if(featureRolls&&delivery?.status==='published'&&!delivery.reconciled)try{await featureRolls.npcSpotlight.consider(request.guildId,delivery.sourceRef,{signal,refreshSource:options=>intake.ingest(request,options)});}catch(error){try{onError?.(error,{stage:'native_npc_spotlight',campaignId:request.guildId,sceneId:request.sceneId});}catch{}}
      if(featureRolls&&publisher&&result.status==='awaiting_revalidation'&&result.sourceRef&&turnStore.inspectNative(request.guildId,result.sourceRef)?.status==='published'&&turnStore.inspectNative(request.guildId,result.sourceRef)?.data?.authorization?.kind==='narrative')try{await featureRolls.npcSpotlight.resumeSavedClearance(request.guildId,result.sourceRef,{signal,refreshSource:options=>intake.ingest(request,options)});}catch(error){try{onError?.(error,{stage:'native_npc_clearance_recovery',campaignId:request.guildId,sceneId:request.sceneId});}catch{}}
      await onDraft?.({...result,...(delivery?{delivery}:{})},request);},onError});
    return Object.freeze({r3,router,rolls:router.rolls,fearInterruption:featureRolls?.fearInterruption??null,fearDefense:router.fearDefense,costs:router.costs,turns,npcPlanning,director,world,publisher,rulings,npcSpeech,publicationMemory,knowledgeStore,recallStore,privateHookStore,allyContext,readOwnerRoute:route,sceneStore,actionStore,async drain(){await observer.drain();await npcPlanning?.drain();const result=await router.drain();await Promise.allSettled([...openingJobs]);await director?.drain();await world?.drain();await publisher?.drain();return result;},close(){if(closed)return;closed=true;observer.close();publisher?.close();router.close();npcPlanning?.close();director?.close();world?.close();for(const store of opened.reverse())store.close();}});
  }catch(error){observer?.close();publisher?.close();router?.close();npcPlanning?.close();director?.close();world?.close();for(const store of opened.reverse())try{store.close();}catch{}throw error;}
}
