import {pendingActionReviewFacts,reviewPendingAction} from './pending-action-review.js';
import {pendingNarrationPresentation} from './conversation-instructions.js';
import {adjudicateNativeIntent} from './native-intent-adjudication.js';
import {createRehearsal} from './rehearsal.js';
import {createSourceAuthority} from './source-authority.js';
import {createHash} from 'node:crypto';
import {createContextAuthority} from './context-authority.js';
import {createProseMaterialReview} from './prose-material-review.js';
import {parseMaterialOutput,validateMaterialClaims,MATERIAL_INSTRUCTIONS} from './semantic-material.js';
import {terminalNarrationInstructions,nativeNarrationFailureNotice as failureNotice} from './conversation-instructions.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
// Diagnostic-only stage labels. Preserve the original thrown value and
// existing fail-closed path; never carry source IDs, prose or error text.
const reviewFailureStages=new WeakMap();
// A fixed category for the operator: never the provider message, prompt or draft text.
export function nativeGenerationFailureCategory(error){
 if(/^Inference call budget of \d+ exhausted$/.test(error?.message))return 'call_budget_exhausted';
 if(error?.name==='TimeoutError'||error?.name==='AbortError')return 'deadline';
 if(error?.name==='SyntaxError')return 'invalid_model_output';
 return 'generation_failed';
}
export function publicationReviewFailureStage(error){return error!==null&&(typeof error==='object'||typeof error==='function')?reviewFailureStages.get(error)??null:null;}
/** Every turn owns its audience application. Durable publication grants are
 * native-only, refreshed and independent of Human-GM narrative approval.
 */
export function createDiscordTurnRunner({intake,provider,applicationOptions,createApplication=createRehearsal,createAuthority=createSourceAuthority,turnStore=null,refreshContext=null,onSource=null,onRelatedError=()=>{},readSpotlight=null,noRollAuthority=null,npcPortrayal=null,readGmRoleId=()=>null,operationalNotices=false,inferenceDeadlineMs=null,nativeReceiptPublication=null,terminalReceiptPublication=null}){
  if(typeof intake?.ingest!=='function'||typeof provider?.generate!=='function'||typeof createApplication!=='function')throw new TypeError('Native intake, provider and application required');
  if(refreshContext!==null&&typeof refreshContext!=='function')throw new TypeError('Native context refresh required');
  if(onSource!==null&&typeof onSource!=='function')throw new TypeError('Native source observer required');
  if(inferenceDeadlineMs!==null&&(!Number.isSafeInteger(inferenceDeadlineMs)||inferenceDeadlineMs<1||inferenceDeadlineMs>600000))throw new TypeError('Bounded turn inference deadline required');
  const pending=new Map(),publicationGrants=new WeakMap();
  const manifestRefs=p=>(p.contextDependencies??[]).flatMap(m=>m.records.map(r=>r.ref));
  const inputRefs=input=>[...new Set([...(input.context.records??[]).map(r=>r.ref),...(input.history??[]).flatMap(h=>(h.toolResults??[]).filter(t=>t.result?.source_ref===input.context.source_ref).flatMap(t=>(t.result.records??[]).map(r=>r.ref)))])];
  async function refreshPending(entry,signal,stage=()=>{}){
    stage('review_source_refresh');
    if(entry.terminal){await loadTerminal(entry.request,{signal,expected:entry.terminal});stage('review_source_validation');entry.validate();return;}
    if(entry.source.id.startsWith('reaction-shared-source:')){const status=turnStore.inspectNative(entry.source.campaign,entry.source.id)?.status;await savedReceipt(entry.source.campaign,entry.source.id,{signal,recovery:status==='publishing'});stage('review_source_validation');entry.validate();return;}
    await intake.ingest(entry.request,{signal});stage('review_source_validation');entry.validate();
    if(refreshContext){stage('review_context_refresh');const publication=entry.app.inspectPublication(entry.id);await refreshContext(entry.source,manifestRefs(publication),{signal});stage('review_source_validation');entry.validate();}
  }
  function captureReviewDependency(source,authority,intent){
    const readers=applicationOptions.readers,scene=readers.readScene(source.campaign,source.scene),control=authority.inspectControl(source);
    if(!['unresolved','awaiting_roll'].includes(intent)||!scene||!Array.isArray(scene.participants)||scene.participants.length>256||typeof readers.sceneNpcRefs!=='function'||typeof applicationOptions.actionAuthority?.readNoRollConditionState!=='function')throw Error('Current pending review dependency readers required');
    const npcs=readers.sceneNpcRefs(source.campaign,source.scene);
    if(!Array.isArray(npcs)||npcs.length>256)throw Error('Bounded review roster required');
    const ids=[...new Set([control.actorId,...scene.participants.map(v=>v.actorId),...npcs])].sort();
    if(ids.length>512||ids.some(v=>typeof v!=='string'||!v))throw Error('Bounded review roster required');
    const actors=ids.map(id=>{const actor=readers.readActor(source.campaign,id);if(!actor||actor.id!==id||actor.campaignId!==source.campaign||actor.sceneId!==source.scene)throw Error('Current review roster identity required');return [id,actor,typeof readers.readActorName==='function'?readers.readActorName(source.campaign,id):actor.name??null];});
    const condition=applicationOptions.actionAuthority.readNoRollConditionState(source)??null;
    return {manifest:{kind:'pending_action_review_v1',sourceRef:source.id,sourceRevision:source.revision,intent,rosterHash:hash([control,scene.participants,npcs,actors]),conditionHash:hash(condition)},conditions:condition?.conditions??null};
  }
  function verifyReviewDependency(source,authority,manifest){
    if(!manifest||hash(captureReviewDependency(source,authority,manifest.intent).manifest)!==hash(manifest))throw Error('Native pending review dependency changed');
  }
  async function respond(request,{signal,relatedRequests=[]}={}){
    const nativeRequest=structuredClone(request);
    if(terminalReceiptPublication&&turnStore){
      const ref='source:'+hash([nativeRequest.guildId,nativeRequest.messageId,nativeRequest.actorId]),old=turnStore.inspectNative(nativeRequest.guildId,ref);
      if(old?.data?.draft?.nativeTerminalReceipt){
        const loaded=await loadTerminal(nativeRequest,{signal,expected:old.data.draft.nativeTerminalReceipt});
        if(loaded.source.id!==ref)throw Error('Exact terminal replay source required');
        if(old.status==='draft_saved')return resumePublication(nativeRequest.guildId,ref,{signal});
        return Object.freeze({status:['publishing','publication_uncertain'].includes(old.status)?'awaiting_revalidation':old.status,sourceRef:ref,terminalReceiptOnly:true});
      }
      // An interrupted terminal claim may already have committed death, but
      // no draft (and therefore no publication authorization) survived. Do
      // not authenticate the dead actor or repeat uncertain model work.
      // Only the exact current private terminal receipt can support a fixed
      // operational notice using the original immutable turn claim.
      if(operationalNotices&&old?.status==='in_progress'){
        const initial=await loadTerminal(nativeRequest,{signal,allowAbsent:true});
        if(initial){
          const {source}=initial;
          if(old.data?.sceneId!==nativeRequest.sceneId||Object.keys(old.data).join(',')!=='sceneId')throw Error('Exact interrupted terminal claim required');
          if(source.id!==ref||source.revision!==old.revision||hash(turnStore.inspectNative(source.campaign,ref))!==hash(old))throw Error('Interrupted terminal claim changed');
          const claim={status:'claimed',campaignId:source.campaign,sourceRef:ref,sourceRevision:source.revision,token:old.token};
          return saveTerminalDraft(initial,claim,{text:failureNotice,materialClaims:[]},{signal,failed:true,interrupted:true});
        }
      }
    }
    const event=await intake.ingest(nativeRequest,{signal});
    const authority=createAuthority(applicationOptions?.readers),source=authority.authenticate(event);
    let portrayal=null,portrayalSelected=false,pendingReviewDependency=null;
    const validate=()=>{if(!authority.revalidate(source))throw new Error('Native turn source authority revoked');if(portrayal)npcPortrayal.verify(source,portrayal.manifest);if(pendingReviewDependency)verifyReviewDependency(source,authority,pendingReviewDependency);};
    const claim=turnStore?.claim({campaignId:source.campaign,sourceRef:source.id,sourceRevision:source.revision,sceneId:source.scene});
    if(claim&&claim.status!=='claimed'){if(turnStore.inspectNative(source.campaign,source.id)?.status==='draft_saved')return resumePublication(source.campaign,source.id,{signal});return Object.freeze(claim);}
    if(onSource){await onSource(source,{signal});signal?.throwIfAborted();validate();}
    const relatedRefs=[],relatedActors=new Map();
    // Reuse normal source/knowledge lineage and entitlement checks. Only
    // statements enter context; no peer action is dispatched or completed.
    if(!Array.isArray(relatedRequests)||relatedRequests.length>8)throw new Error('Bounded related intention window required');
    if(nativeRequest.mode==='party'&&onSource)for(const peer of relatedRequests){
      try{
        if(peer?.mode!=='party'||peer.guildId!==nativeRequest.guildId||peer.channelId!==nativeRequest.channelId||peer.sceneId!==nativeRequest.sceneId||peer.userId===nativeRequest.userId||peer.messageId===nativeRequest.messageId||JSON.stringify([...peer.participantIds].sort())!==JSON.stringify([...nativeRequest.participantIds].sort()))continue;
        const observed=await intake.ingest(peer,{signal}),other=authority.authenticate(observed);
        if(other.campaign!==source.campaign||other.scene!==source.scene||other.principal===source.principal||JSON.stringify(other.recipients)!==JSON.stringify(source.recipients)||!authority.revalidate(other))throw new Error('Current same-audience queued declaration required');
        // A queued transport replay is not a new pending declaration. Its
        // original turn may be delivered, saved or uncertain; its own recovery
        // path still runs. Do not relabel existing turn history as fresh intent.
        if(turnStore?.inspectNative(other.campaign,other.id))continue;
        const ref=await onSource(other,{signal});signal?.throwIfAborted();validate();
        if(turnStore?.inspectNative(other.campaign,other.id))continue;
        if(typeof ref==='string'&&!relatedRefs.includes(ref)){
          relatedRefs.push(ref);relatedActors.set(ref,other.actors[0]);
        }
      }catch(error){signal?.throwIfAborted();onRelatedError(error);}
    }
    const selectContext=relatedRefs.length?async source=>{
      const selected=await applicationOptions?.selectContext?.(source)??[],refs=Array.isArray(selected)?selected:selected.references;
      return {references:[...new Set([...relatedRefs,...refs])].slice(0,64),provenance:Array.isArray(selected)?[]:selected.provenance??[]};
    }:applicationOptions?.selectContext;
    let spotlight=null;
    if(readSpotlight)try{spotlight=readSpotlight(source,nativeRequest);}catch(error){onRelatedError(error);}
    let generationFailed=false,readOnlyFallback=false,deadline=null,pendingReviewFacts=null;
    const reviewControl=draftText=>{
      const control=authority.inspectControl(source),readers=applicationOptions?.readers;
      const readActor=typeof readers?.readActor==='function'?actorId=>readers.readActor(source.campaign,actorId):()=>null;
      const nameOf=actor=>{const value=typeof readers?.readActorName==='function'?readers.readActorName(source.campaign,actor.id):actor?.name;return typeof value==='string'&&value.trim()?value:null;};
      const describe=(actor,role=actor.controlRole)=>({actor_ref:actor.id,name:nameOf(actor)??actor.id,kind:actor.kind,control_role:role});
      const current=readActor(control.actorId),currentName=current?nameOf(current):null,speaker={actor_ref:control.actorId,name:currentName??control.actorId,kind:control.kind,control_role:control.role};
      let controlledActors=[speaker],gmControlledNpcs=[],rosterComplete=false;
      if(typeof readers?.readScene==='function'){
        const scene=readers.readScene(source.campaign,source.scene),seen=new Set();let npcIds=[],npcRosterAvailable=false;
        try{if(typeof readers.sceneNpcRefs==='function'){npcIds=readers.sceneNpcRefs(source.campaign,source.scene);npcRosterAvailable=true;}}catch{npcRosterAvailable=false;}
        const participantIds=Array.isArray(scene?.participants)?scene.participants.map(v=>v?.actorId):[];
        const actorIds=[...participantIds,...npcIds];rosterComplete=npcRosterAvailable&&!!currentName&&!!scene&&scene.id===source.scene&&scene.campaignId===source.campaign&&Array.isArray(scene.participants)&&scene.participants.length<=256&&actorIds.length<=512;
        for(const actorId of actorIds){
          if(typeof actorId!=='string'||!actorId||seen.has(actorId)){if(typeof actorId!=='string'||!actorId)rosterComplete=false;continue;}seen.add(actorId);
          const actor=readActor(actorId);if(!actor||actor.id!==actorId||actor.campaignId!==source.campaign||actor.sceneId!==source.scene){rosterComplete=false;continue;}
          const owner=actor.kind==='pc'&&actor.controlRole==='owner',proxy=actor.kind==='npc'&&actor.controlRole==='proxy'&&actor.proxyAuthorized===true;
          const gmNpc=actor.kind==='npc'&&actor.status==='active'&&actor.controllerUserId===null&&actor.ownerUserId==null&&actor.controlRole==null&&actor.delegationRef==null&&actor.proxyAuthorized!==true;
          // Nonparticipant proxy identities are not automatically disclosed by the GM roster.
          if(proxy&&!participantIds.includes(actorId)){const displayName=nameOf(actor);if(!displayName||typeof draftText!=='string'||!draftText.toLocaleLowerCase().includes(displayName.toLocaleLowerCase())){rosterComplete=false;continue;}}
          if(owner||proxy){const displayName=nameOf(actor);if(!displayName)rosterComplete=false;const entry=describe(actor),prior=controlledActors.find(v=>v.actor_ref===entry.actor_ref);if(prior){if(JSON.stringify(prior)!==JSON.stringify(entry))rosterComplete=false;}else controlledActors.push(entry);}
          else if(gmNpc){const displayName=nameOf(actor),publicInDraft=!!displayName&&typeof draftText==='string'&&draftText.toLocaleLowerCase().includes(displayName.toLocaleLowerCase());if(!publicInDraft){rosterComplete=false;continue;}const entry=describe(actor,'gm'),prior=gmControlledNpcs.find(v=>v.actor_ref===entry.actor_ref);if(prior){if(JSON.stringify(prior)!==JSON.stringify(entry))rosterComplete=false;}else gmControlledNpcs.push(entry);}
          else rosterComplete=false;
        }
      }
      if(current&&(current.id!==control.actorId||current.kind!==control.kind||current.controlRole!==control.role))throw new Error('Current speaker control identity changed before semantic review');
      if(!controlledActors.some(v=>v.actor_ref===speaker.actor_ref))controlledActors.unshift(speaker);
      return {speaker,controlledActors,gmControlledNpcs,rosterComplete};
    };
    const invocations={intent:0,narration:0,review:0,repair:0},providerUsage={};
    // Status and reason only (no text): lets a live run tell a skipped intent call from the arbitrator's own choice.
    let intentOutcome=null;
    const invoke=async(kind,input)=>{
      invocations[kind]++;
      const result=await provider.generate(input);
      for(const key of ['inputTokens','outputTokens','cost'])if(Number.isFinite(result?.usage?.[key])&&result.usage[key]>=0)providerUsage[key]=(providerUsage[key]??0)+result.usage[key];
      return result;
    };
    const refresh=()=>intake.ingest(nativeRequest,{signal});
    const app=createApplication({...applicationOptions,...(terminalReceiptPublication&&claim&&typeof applicationOptions.actionAuthority?.commitTerminal==='function'?{commitTerminal:(s,p)=>applicationOptions.actionAuthority.commitTerminal(s,p)}:{}),...(noRollAuthority?{adjudicateIntent:async args=>{const result=await adjudicateNativeIntent({...args,authority:noRollAuthority,refresh:async()=>{await refresh();validate();const refs=app.contextReferences();await refreshContext?.(source,refs,{signal});validate();deadline?.throwIfAborted();},generate:async input=>{if(inferenceDeadlineMs!==null){deadline??=AbortSignal.timeout(inferenceDeadlineMs);deadline.throwIfAborted();input={...input,signal:input.signal?AbortSignal.any([input.signal,deadline]):deadline};}const output=await invoke("intent",input);input.signal?.throwIfAborted();return output;}});intentOutcome=Object.freeze({status:result?.status??'no_offer',...(typeof result?.reason==='string'?{reason:result.reason}:{})});if(result?.status==='unresolved'&&result.receipt===undefined&&['adjudication_unavailable','invalid_terms','unsupported'].includes(result.reason))readOnlyFallback=true;return result;}}:{}),...(relatedRefs.length?{selectContext,pendingContextRefs:relatedRefs}:{}),provider:{async generate(input){
      const refs=refreshContext?(typeof app.contextReferences==='function'?app.contextReferences():inputRefs(input)):[];await refresh();validate();await refreshContext?.(source,refs,{signal});validate();let result;
      // Authenticated pending declarations remain causal dependencies of the
      // draft, but must not appear as already-recalled conversation history.
      const records=input.context?.records??[],pendingRefs=relatedRefs.filter(ref=>records.some(row=>row.ref===ref)),pendingSet=new Set(pendingRefs),historyRecords=records.filter(row=>!pendingSet.has(row.ref));
      const queuedDeclarations=pendingRefs.map(ref=>({statement_ref:ref,actor_ref:relatedActors.get(ref),status:'pending',text:records.find(row=>row.ref===ref).text}));
      if(npcPortrayal&&!portrayalSelected&&!readOnlyFallback){
        portrayalSelected=true;
        try{portrayal=npcPortrayal.select(source,historyRecords);}catch(error){onRelatedError(error);}
      }
      validate();
      if(input.context?.repair&&pendingReviewFacts)input={...input,context:{...input.context,pending_action_review:{intent:pendingReviewFacts.intent,...(pendingReviewFacts.conditions!==undefined?{conditions:pendingReviewFacts.conditions}:{})}},instructions:input.instructions+' The pending_action_review is the verified status and condition snapshot of the original draft, not a receipt or permission to resolve anything. Preserve that unresolved status and the supplied exact prospective stakes. Retain actual NPC dialogue or compatible environmental detail; express hypothetical consequences and choices as possibilities, not events. Never treat a quoted disputed excerpt as an established fact.'};
      if((input.context?.native_intent_resolution?.status??input.context?.pending_action_review?.intent)==='awaiting_roll')input={...input,instructions:input.instructions+' A native owner action roll is prepared but has not been rolled. The player has declared an attempt, but the attempt has not happened in the fiction yet. Do not narrate any PC movement, posture, preparation, gesture, speech, action execution, success or failure. Do not write that the PC crouches, jumps, crosses, lands, falls or otherwise begins the attempt. The PC remains at the current position and no range, resource, condition or outcome changes are committed. Names and second-person address may identify the listener, observable surroundings, and genuinely prospective stakes; they do not authorize any new PC action, perception beyond established access, internal state, speech, or achieved outcome. Describe only the obstacle, atmosphere, independent NPC reactions and the concrete success/failure stakes. Stop before the PC acts and leave the roll to the player. The pending plan is not an outcome or permission to narrate the attempt.'};
      const prospective=pendingNarrationPresentation(input.context?.native_intent_resolution?.status??input.context?.pending_action_review?.intent,{repair:!!input.context?.repair});
      if(prospective)input={...input,instructions:input.instructions+prospective};
      if(portrayal)input={...input,context:{...input.context,npc_speech_opportunity:portrayal.cue},instructions:input.instructions+' The native NPC speech opportunity is an independent conversational inclination, not a command or established event. If fiction permits, let that NPC initiate, question or decline as indicated, using only audience-entitled facts. A speech_topic is what that NPC chooses to raise aloud: voice it as words of that NPC, which are testimony rather than established truth, without adding unstated details. Do not mention the cue or infer hidden motives. Use the existing NPC testimony proposal for actual spoken words. Do not force a PC response, introduce hidden facts, or invent mechanical effects.'};
      if(source.actors?.length===1)input={...input,context:{...input.context,current_speaker_actor_ref:source.actors[0]},instructions:input.instructions+' The current_speaker_actor_ref is the human-controlled character whose message you are answering. In an in-character reply, second-person address refers to that character, not a queued peer. Never portray that character as another person looking at or waiting for the speaker. If a character name cannot be confidently bound to its actor reference, avoid guessing. For a PC-directed question, leave a quiet beat for the other player; an NPC may interrupt only for a material immediate fictional reason, not merely because an NPC is present. For a recap, use recorded_order on attributed testimony when present (ascending means earlier recorded). Record array order is relevance, not chronology. Recording order is not proof of fictional event time or truth, and duplicate accounts of one delivery are not new events. Report delivered testimony without inventing a new action or reversing its established chronology.'};
      if(spotlight){
        const alreadyDeclared=new Set(queuedDeclarations.map(row=>row.actor_ref));
        const opportunities=spotlight.underrepresented_actor_refs?{...spotlight,available_response_actor_refs:spotlight.underrepresented_actor_refs.filter(ref=>!alreadyDeclared.has(ref))}:spotlight;
        input={...input,context:{...input.context,spotlight_opportunities:opportunities},instructions:input.instructions+' Spotlight opportunities are read-only conversational pacing evidence, not initiative or permission to act. Resolve the current declaration first where possible; if shared fiction permits, invite an available_response_actor_refs character to respond naturally. Do not solicit a new declaration from a character whose declaration is already queued; leave room for that declaration to be adjudicated. An empty available response list does not require an invitation. Urgency, dependencies and unresolved owner choices take precedence over counts. Do not mention these internal counts or take actions for another PC. Own pending rolls are uncommitted, not successes: keep their stakes open, do not spend or roll for the owner, and do not offer duplicate preparations of the same current intent. A current source is not proof of current mechanics. A stale source requires fresh adjudication of a new declaration, not reuse of old stakes. Never repeat a recorded or claimed draw. Own pending reactions are a private dependency status, not outcome evidence or a grant to decide, roll, clear conditions or narrate death. Keep an unresolved owner choice open; do not advance the affected event past that choice. Do not infer other owners are waiting or have acted. Private activity is not party knowledge.'};
      }
      if(pendingRefs.length)input={...input,context:{...input.context,records:historyRecords,queued_player_statement_refs:pendingRefs,queued_player_declarations:queuedDeclarations},instructions:input.instructions+' The queued_player_declarations contain pending future turns for dependency awareness only, not the question you are answering and not past conversation. Their actor attribution is authenticated, not inferred from the statement. Do not answer a question addressed to an NPC in a queued declaration; that question gets its own turn. If the current speaker asks another PC a question, leave room for that PC rather than supplying the queued NPC answer early. Respond to the current utterance; acknowledge relevant shared circumstances without resolving, spending for, speaking for, or skipping the other players. Preserve their opportunity to respond. Do not ask them to declare the same intention again or advance a dependent event past their unresolved declaration.'};
      try{
        if(generationFailed&&!input.context?.repair)return {text:failureNotice,materialClaims:[]};
        // One bounded read-only narrative path, within the original turn deadline. A failed adjudication is not an outcome.
        if(readOnlyFallback){const {tools,history,continuation,...readOnly}=input;input={...readOnly,instructions:input.instructions+' The current action remains unresolved because adjudication could not establish supported terms. Describe only compatible external circumstances and independent NPC responses that leave the attempt open. No tools, new mechanical results, roll terms, PC actions, or persistent world changes. Do not turn the failed decision into fiction or imply a retry or future resolution.'};}
        if(inferenceDeadlineMs!==null){
          // One deadline covers all provider rounds and repairs, not each call.
          deadline??=AbortSignal.timeout(inferenceDeadlineMs);deadline.throwIfAborted();
          const callSignal=input.signal?AbortSignal.any([input.signal,deadline]):deadline;
          result=await invoke(input.context?.repair?"repair":"narration",{...input,signal:callSignal});deadline.throwIfAborted();
        }else result=await invoke(input.context?.repair?"repair":"narration",input);
        if(readOnlyFallback&&result?.toolCalls!==undefined&&(!Array.isArray(result.toolCalls)||result.toolCalls.length))throw Error('Read-only fallback cannot dispatch tools');
        if(input.materialProtocol&&!result?.toolCalls?.length){
          const parsed=parseMaterialOutput(result);
          if(!input.context?.repair)pendingReviewFacts=pendingActionReviewFacts(input.context);
          if(pendingReviewFacts){
            await refresh();validate();await refreshContext?.(source,refs,{signal});validate();
            const reviewSignal=deadline?(input.signal?AbortSignal.any([input.signal,deadline]):deadline):input.signal;
            reviewSignal?.throwIfAborted();
            // Re-project current control identities for the exact draft, not the discarded paragraph.
            if(!pendingReviewDependency){const captured=captureReviewDependency(source,authority,pendingReviewFacts.intent);if(hash(captured.conditions)!==hash(pendingReviewFacts.conditions??null))throw Error('Pending review condition window changed');pendingReviewDependency=captured.manifest;}
            validate();
            const control=reviewControl(parsed.text),controlHash=hash(control);
            const reviewPacket={utterance:pendingReviewFacts.declaration,native_intent_resolution:{status:pendingReviewFacts.intent},...(pendingReviewFacts.conditions!==undefined?{native_condition_state:{conditions:pendingReviewFacts.conditions}}:{})};
            const facts=pendingActionReviewFacts(reviewPacket,control);
            const validateReview=()=>{validate();if(hash(reviewControl(parsed.text))!==controlHash)throw Error("Native review control projection changed");};
            result=await reviewPendingAction({provider:{generate:input=>invoke("review",input)},facts,parsed:{...parsed,usage:result.usage},signal:reviewSignal,validate:validateReview,thinking:false});
          }
        }
      }catch(error){
        if(!operationalNotices||!claim||input.context?.repair||signal?.aborted||input.signal?.aborted)throw error;
        generationFailed=true;pendingReviewDependency=null;result={text:failureNotice,materialClaims:[]};
        {const category=nativeGenerationFailureCategory(error);try{onRelatedError(Object.assign(new Error('Native generation failed: '+category),{category}),'native_generation');}catch{}}
      }
      await refresh();validate();await refreshContext?.(source,refs,{signal});validate();return result;
    }}});
    const result=await app.respond(event,{signal});
    if(result.terminalReceipt){if(!claim||!terminalReceiptPublication)throw Error('Native terminal publication unavailable');return draftTerminal(nativeRequest,source,claim,result.terminalReceipt,{signal,deadline,invoke,invocations});}
    await refresh();const publication=app.inspectPublication(result.publication.id);
    if(generationFailed&&publication.text!==failureNotice)throw new Error('Exact native operational notice required');
    if(claim)turnStore.saveDraft(claim,{...publication,...(pendingReviewDependency?{pendingReviewDependency}:{}),...(portrayal?{npcPortrayalDependency:portrayal.manifest}:{}),...(generationFailed?{operationalNotice:true}:readOnlyFallback?{readOnlyFallback:true}:{}),delivery:{channelId:nativeRequest.channelId,messageId:nativeRequest.messageId,mode:nativeRequest.mode}},{check:()=>{validate();app.inspectPublication(result.publication.id);}});
    pending.set(result.publication.id,{app,id:result.publication.id,source,request:nativeRequest,claim,validate,reviewSequence:0});return Object.freeze({...result,metrics:Object.freeze({...result.metrics,modelCalls:Object.values(invocations).reduce((n,v)=>n+v,0),providerCalls:Object.freeze({...invocations}),usage:Object.freeze({...providerUsage}),...(intentOutcome?{intent:intentOutcome}:{})})});
  }
  async function inspectPublication(id,{signal}={}){
    const entry=pending.get(id);if(!entry)throw new Error('Publication not available');
    await refreshPending(entry,signal);return entry.app.inspectPublication(id);
  }
  async function reviewPublication(id,{signal}={}){
    let stage='review_lookup';
    try{
      const entry=pending.get(id);if(!entry)throw new Error('Publication not available');
      await refreshPending(entry,signal,next=>{stage=next;});stage='review_source_validation';signal?.throwIfAborted();entry.validate();
      stage='review_semantic';const review=entry.app.reviewPublication(id);
      if(entry.claim){
        stage='review_commit';
        const saved=turnStore.saveReview(entry.claim,review,{expectedSequence:entry.reviewSequence,check:()=>{
          entry.validate();if(JSON.stringify(entry.app.reviewPublication(id))!==JSON.stringify(review))throw new Error('Native publication review changed');
        }});entry.reviewSequence=saved.sequence;
      }
      return review;
    }catch(error){
      if(error!==null&&(typeof error==='object'||typeof error==='function'))reviewFailureStages.set(error,stage);
      throw error;
    }
  }
  async function repairPublication(id,segmentId,replacement,{signal}={}){
    const entry=pending.get(id);if(!entry)throw new Error('Publication not available');
    await refreshPending(entry,signal);signal?.throwIfAborted();entry.validate();
    const before=entry.app.reviewPublication(id);let saved;
    const result=entry.app.repairPublication(id,segmentId,replacement,{commit:(after,{check})=>{
      const current=()=>{signal?.throwIfAborted();entry.validate();check();if(JSON.stringify(entry.app.reviewPublication(id))!==JSON.stringify(before))throw new Error('Local repair base changed');};
      if(entry.claim)saved=turnStore.saveReview(entry.claim,after,{repairFrom:before,expectedSequence:entry.reviewSequence,check:current});else current();
    }});
    if(saved)entry.reviewSequence=saved.sequence;
    return result;
  }
  /** Replay only a confirmed never-sent draft. No inference, human approval,
   * invented empty lineage or retry of publishing/uncertain/delivered rows.
   */
  // Native-only receipt source: not an authenticated player declaration or
  // general GM world frame. Only the registered reaction verifier can supply it.
  const receiptSource=(c,ref)=>'reaction-shared-source:'+hash([c,ref]);
  async function loadReceipt(c,ref,{signal}={}){
    if(typeof nativeReceiptPublication!=='function')throw Error('Native reaction receipt verifier required');
    const proof=await nativeReceiptPublication(c,ref,{signal});
    if(!proof)return null;
    const {receipt,text,check}=proof;
    if(receipt?.kind!=='native_reaction_shared_candidate'||receipt.campaignId!==c||receipt.requestRef!==ref||receipt.visibility!=='gm'||receipt.status!=='candidate'||receipt.publicationAuthority!==false||receipt.executionAuthority!==false||receipt.knowledgeAuthority!==false||receipt.reactionWitnessed!==false||typeof check!=='function'||typeof text!=='string'||!text.trim()||text.trim()!==text||text.length>600||hash(text)!==receipt.textHash||!Array.isArray(receipt.recipientIds)||receipt.recipientIds.length<2)throw Error('Exact verified shared reaction candidate required');
    check();
    const source={id:receiptSource(c,ref),campaign:c,scene:receipt.sceneId,revision:hash(receipt),recipients:[...receipt.recipientIds],nativeAudienceFingerprint:receipt.audienceFingerprint},channel=applicationOptions.readers.readChannel(c,receipt.channelId);
    if(!channel||hash(channel)!==receipt.channelHash||channel.kind!=='party'||channel.permissionsVerified!==true)throw Error('Current shared reaction channel required');
    const request={guildId:c,sceneId:source.scene,channelId:channel.id,mode:'party',ownerUserId:null,gmRoleId:readGmRoleId(c),participantIds:source.recipients};
    const audience={campaign:c,scene:source.scene,source_ref:source.id,recipients:source.recipients,revision:source.revision};
    const draft={id:'publication:'+hash([source.id,source.revision]),status:'awaiting_review',sent:false,knowledgeAcknowledged:false,text,materialClaims:[],audience,traceId:source.id,contextDependencies:[],receiptDependencies:[{receiptRef:receipt.id,receiptHash:source.revision}],delivery:{channelId:channel.id,mode:'party'},nativeReactionReceipt:{requestRef:ref,receiptHash:source.revision,audienceFingerprint:source.nativeAudienceFingerprint}};
    const validate=()=>{signal?.throwIfAborted();check();if(readGmRoleId(c)!==request.gmRoleId||hash(applicationOptions.readers.readChannel(c,channel.id))!==receipt.channelHash)throw Error('Shared reaction source changed');};
    validate();return {draft,source,request,validate,originSourceRef:proof.originSourceRef};
  }
  async function savedReceipt(c,sourceRef,{signal,recovery=false}={}){
    const row=turnStore.inspectNative(c,sourceRef),ref=row?.data?.draft?.nativeReactionReceipt?.requestRef;
    if(typeof ref!=='string'||receiptSource(c,ref)!==sourceRef||!(recovery?['publishing','publication_uncertain'].includes(row.status):row.status==='draft_saved')||!turnStore.isLatestTurn(c,sourceRef,row.data.draft.audience.scene))throw Error('Current native shared reaction journal required');
    const loaded=await loadReceipt(c,ref,{signal});
    if(!loaded||row.revision!==loaded.source.revision||hash(loaded.draft)!==row.data.fingerprint||hash(row.data.draft)!==row.data.fingerprint)throw Error('Exact saved shared reaction source required');
    const validate=()=>{loaded.validate();if(!turnStore.isLatestTurn(c,sourceRef,loaded.source.scene))throw Error('Stale shared reaction publication');};
    validate();return {...loaded,row,validate};
  }
  async function registerReactionPublication(c,ref,{signal,fresh=false}={}){
    const sourceRef=receiptSource(c,ref),row=turnStore.inspectNative(c,sourceRef);
    if(row?.status==='published')return {status:'published',sourceRef};
    if(row&&['publishing','publication_uncertain'].includes(row.status))return {status:'publication_uncertain',sourceRef};
    if(row?.status==='draft_saved')return resumePublication(c,sourceRef,{signal});
    if(row||!fresh)return {status:'held',sourceRef};
    const loaded=await loadReceipt(c,ref,{signal});if(!loaded)return {status:'held',sourceRef};
    const {draft,source,validate,originSourceRef}=loaded;
    validate();if(typeof originSourceRef!=='string'||!turnStore.isLatestTurn(c,originSourceRef,source.scene))return {status:'held',sourceRef};
    const latest=()=>{validate();if(!turnStore.isLatestTurn(c,source.id,source.scene))throw Error('Stale shared reaction publication');};
    const claim=turnStore.claim({campaignId:c,sourceRef:source.id,sourceRevision:source.revision,sceneId:source.scene});
    if(claim.status!=='claimed')return {status:'held',sourceRef};
    turnStore.saveDraft(claim,draft,{check:latest});
    return resumePublication(c,sourceRef,{signal});
  }
  // Private receipt-only publication. No player source or action capability
  // is reconstructed after the terminal mechanical commit.
  const terminalEffects=dependency=>[
    {ref:'terminal-effect:'+hash(dependency),effect:'critical_success',resource:'final_action',amount:1},
    {ref:'terminal-effect:'+hash(dependency),effect:'death',resource:'life',amount:1}
  ];
  const terminalReview=draft=>createProseMaterialReview({authorizeMaterial:c=>c.kind==='mechanical_result'&&terminalEffects(draft.receiptDependencies[0]).some(r=>hash(r)===hash(c.receipt))});
  async function loadTerminal(request,{signal,expected=null,allowAbsent=false}={}){
    if(typeof terminalReceiptPublication!=='function')throw Error('Native terminal receipt verifier required');
    const verified=await terminalReceiptPublication(request,{signal,...(allowAbsent?{allowAbsent:true}:{})});
    if(allowAbsent&&verified===null)return null;
    const p=verified?.projection;
    if(!p||typeof verified.validate!=='function'||p.sourceRef!=='source:'+hash([request.guildId,request.messageId,request.actorId])||p.channelId!==request.channelId||request.mode!=='private'||request.ownerUserId!==request.userId||hash(p.recipientIds)!==hash([request.userId])||!/^([a-f0-9]{64})$/.test(verified.messageFingerprint)||!/^([a-f0-9]{64})$/.test(verified.audienceFingerprint))throw Error('Exact private terminal publication proof required');
    const terminal={actorId:request.actorId,receiptHash:p.dependency.receiptHash,messageFingerprint:verified.messageFingerprint,audienceFingerprint:verified.audienceFingerprint};
    if(expected&&hash(terminal)!==hash(expected))throw Error('Terminal publication evidence changed');
    const source={id:p.sourceRef,campaign:request.guildId,scene:request.sceneId,revision:p.sourceRevision,recipients:[...p.recipientIds],nativeAudienceFingerprint:terminal.audienceFingerprint};
    const validate=()=>{signal?.throwIfAborted();verified.validate();};
    validate();return {source,terminal,request,projection:p,validate};
  }
  async function draftTerminal(request,original,claim,receipt,{signal,deadline,invoke,invocations}){
    const initial=await loadTerminal(request,{signal}),{source,terminal,projection,validate}=initial;
    if(source.id!==original.id||source.revision!==original.revision||receipt.source_ref!==source.id||receipt.source_revision!==source.revision||receipt.actor_ref!==request.actorId||receipt.effects_committed!==true||turnStore.inspectNative(source.campaign,source.id)?.token!==claim.token||turnStore.inspectNative(source.campaign,source.id)?.status!=='in_progress')throw Error('Fresh committed terminal turn required');
    let material,failed=false;
    try{
      const workSignal=deadline?(signal?AbortSignal.any([signal,deadline]):deadline):signal;
      workSignal?.throwIfAborted();
      const response=await invoke('narration',{instructions:terminalNarrationInstructions+'\n'+MATERIAL_INSTRUCTIONS,context:{...projection.facts,committedReceipts:terminalEffects(projection.dependency)},materialProtocol:true,signal:workSignal});
      workSignal?.throwIfAborted();material=parseMaterialOutput(response);
    }catch(error){signal?.throwIfAborted();if(!operationalNotices)throw error;failed=true;material={text:failureNotice,materialClaims:[]};}
    const result=await saveTerminalDraft(initial,claim,material,{signal,failed});
    return Object.freeze({...result,status:'awaiting_revalidation',sourceRef:source.id,metrics:{modelCalls:Object.values(invocations).reduce((n,v)=>n+v,0),providerCalls:{...invocations},traceId:source.id}});
  }
  async function saveTerminalDraft({source,terminal,projection,request,validate},claim,material,{signal,failed,interrupted=false}){
    await loadTerminal(request,{signal,expected:terminal});validate();
    const current=turnStore.inspectNative(source.campaign,source.id);
    if(current?.status!=='in_progress'||current.token!==claim.token||current.revision!==claim.sourceRevision)throw Error('Current unsaved terminal claim required');
    const audience={campaign:source.campaign,scene:source.scene,source_ref:source.id,revision:source.revision,recipients:source.recipients};
    const draft={id:'publication:'+hash([source.id,source.revision]),status:'awaiting_review',sent:false,knowledgeAcknowledged:false,...material,audience,traceId:source.id,contextDependencies:[],receiptDependencies:[projection.dependency],delivery:{channelId:request.channelId,messageId:request.messageId,mode:'private'},nativeTerminalReceipt:terminal,...(failed?{operationalNotice:true}:{}),...(interrupted?{terminalDraftInterrupted:true}:{})};
    turnStore.saveDraft(claim,draft,{check:validate});
    return resumePublication(source.campaign,source.id,{signal});
  }
  async function savedTerminal(c,ref,{signal,recovery=false}={}){
    const row=turnStore.inspectNative(c,ref),draft=row?.data?.draft,terminal=draft?.nativeTerminalReceipt;
    if(!terminal||Object.keys(terminal).sort().join(',')!=='actorId,audienceFingerprint,messageFingerprint,receiptHash'||!(recovery?['publishing','publication_uncertain'].includes(row.status):row.status==='draft_saved')||hash(draft)!==row.data.fingerprint||draft.audience?.recipients?.length!==1)throw Error('Current native terminal journal required');
    const owner=draft.audience.recipients[0],request={guildId:c,sceneId:draft.audience.scene,channelId:draft.delivery.channelId,messageId:draft.delivery.messageId,userId:owner,actorId:terminal.actorId,mode:'private',ownerUserId:owner,gmRoleId:readGmRoleId(c),participantIds:[]};
    const loaded=await loadTerminal(request,{signal,expected:terminal});
    if(loaded.source.id!==ref||loaded.source.revision!==row.revision)throw Error('Exact saved terminal source required');
    const validate=()=>{loaded.validate();const current=turnStore.inspectNative(c,ref);if(current?.data?.fingerprint!==row.data.fingerprint||hash(current.data.draft)!==row.data.fingerprint)throw Error('Terminal draft changed');};
    validate();return {...loaded,row,draft,validate};
  }
  async function savedPublication(campaignId,sourceRef,{signal,recovery=false}={}){
    if(sourceRef.startsWith('reaction-shared-source:'))return savedReceipt(campaignId,sourceRef,{signal,recovery});
    const row=turnStore?.inspectNative(campaignId,sourceRef),draft=row?.data?.draft;
    if(draft?.nativeTerminalReceipt)return savedTerminal(campaignId,sourceRef,{signal,recovery});
    if(!(recovery?['publishing','publication_uncertain'].includes(row?.status):row?.status==='draft_saved')||!draft||hash(draft)!==row.data.fingerprint||!Array.isArray(draft.contextDependencies)||!draft.contextDependencies.length||draft.contextDependencies.length>17||!Array.isArray(draft.receiptDependencies))throw new Error('Complete native never-sent publication lineage required');
    const authority=createAuthority(applicationOptions.readers),event=authority.eventForReference(sourceRef),channel=applicationOptions.readers.readChannel(campaignId,draft.delivery.channelId);
    if(event.campaignId!==campaignId||!channel||channel.sceneId!==draft.audience.scene||draft.audience.campaign!==campaignId||draft.audience.source_ref!==sourceRef)throw new Error('Saved narrative source scope changed');
    const request={guildId:campaignId,channelId:channel.id,messageId:event.messageId,userId:event.userId,actorId:event.actorId,sceneId:channel.sceneId,mode:channel.kind,ownerUserId:channel.ownerUserId??null,gmRoleId:readGmRoleId(campaignId),participantIds:channel.kind==='party'?channel.recipientIds:[]};
    await intake.ingest(request,{signal});const source=authority.inspectReference(sourceRef,row.revision),context=createContextAuthority({sourceAuthority:authority,records:applicationOptions.records??applicationOptions.knowledge?.store,readActor:applicationOptions.readers.readActor});
    const validate=()=>{if(!authority.revalidate(source)||source.revision!==draft.audience.revision||JSON.stringify(source.recipients)!==JSON.stringify(draft.audience.recipients))throw new Error('Saved narrative source authority revoked');if(Object.hasOwn(draft,'pendingReviewDependency'))verifyReviewDependency(source,authority,draft.pendingReviewDependency);for(const manifest of draft.contextDependencies)context.verifyDependencies(source,manifest);if(draft.npcPortrayalDependency){if(!npcPortrayal)throw new Error("Saved NPC portrayal verifier unavailable");npcPortrayal.verify(source,draft.npcPortrayalDependency);}if(draft.receiptDependencies.length){if(typeof applicationOptions.actionAuthority?.verifyDependencies!=='function')throw new Error('Saved native receipt verifier unavailable');applicationOptions.actionAuthority.verifyDependencies(source,draft.receiptDependencies);}};
    await refreshContext?.(source,draft.contextDependencies.flatMap(m=>m.records.map(r=>r.ref)),{signal});signal?.throwIfAborted();validate();
    return {row,draft,request,source,validate};
  }
  async function resumePublication(campaignId,sourceRef,{signal}={}){
    const {row,draft,request,source,validate,terminal}=await savedPublication(campaignId,sourceRef,{signal});
    const material=terminal?terminalReview(draft):applicationOptions.proseReview??createProseMaterialReview(),savedReview=row.data.review;
    validateMaterialClaims(draft.text,draft.materialClaims);
    if(savedReview&&hash(savedReview.value)!==savedReview.fingerprint)throw new Error('Saved semantic review fingerprint mismatch');
    const app={inspectPublication(){validate();return structuredClone(draft);},reviewPublication(){
      validate();if(savedReview)return structuredClone(savedReview.value);
      const segments=material.review(draft.text,draft.audience,{receiptDependencies:draft.receiptDependencies,materialClaims:draft.materialClaims});
      validate();return {id:draft.id,status:'requires_semantic_review',sent:false,knowledgeAcknowledged:false,candidateText:segments.filter(s=>s.status==='screened').map(s=>s.text).join('\n\n'),segments,heldCount:segments.filter(s=>s.status==='withheld').length,retiredCount:0};
    }};
    const claim={status:'claimed',campaignId,sourceRef,sourceRevision:row.revision,token:row.token};pending.set(draft.id,{app,id:draft.id,source,request,claim,validate,...(terminal?{terminal}:{}),reviewSequence:row.data.review?.sequence??0});return Object.freeze({status:'resumed_never_sent',publication:{id:draft.id,sent:false},...(terminal?{terminalReceiptOnly:true,sourceRef}:{}),metrics:{modelCalls:0,traceId:draft.traceId}});
  }
  // Read-only recovery of a started publication. Never prepare a send grant.
  async function inspectRecovery(campaignId,sourceRef,{signal}={}){
    const proof=turnStore?.recoveryParts(campaignId,sourceRef);if(!proof)return null;
    const {row,draft,request,source,validate}=await savedPublication(campaignId,sourceRef,{signal,recovery:true});
    const a=row.data.authorization,review=row.data.review;
    if(hash(row)!==proof.rowHash||a?.authority!=='native_ai_gm'||a.sourceRef!==sourceRef||a.sourceRevision!==source.revision||a.traceId!==draft.traceId||!['narrative','system_notice'].includes(a.kind)||a.reviewHash!==review?.fingerprint||hash(review?.value)!==a.reviewHash||a.textHash!==hash(a.parts.join(''))||a.kind==='narrative'&&(draft.operationalNotice===true||review.value.heldCount!==0||review.value.candidateText!==a.parts.join(''))||a.kind==='system_notice'&&a.parts.join('')!==failureNotice)throw new Error('Exact saved native publication authorization required');
    const check=()=>{signal?.throwIfAborted();validate();};
    return {request,source,kind:a.kind,parts:proof.parts.map((p,i)=>({...p,text:a.parts[i]})),rowHash:proof.rowHash,commit(){check();return turnStore.reconcilePublication(campaignId,sourceRef,{expectedRowHash:proof.rowHash,parts:proof.parts,check});}};
  }
  function inspectSend(grant){
    const state=grant&&publicationGrants.get(grant);if(!state)throw new Error('Issued autonomous publication grant required');const {entry,reviewHash,payload}=state;entry.validate();
    const review=entry.app.reviewPublication(entry.id),row=turnStore?.inspectNative(payload.campaignId,payload.sourceRef);
    if((payload.kind==='system_notice'?payload.text!==failureNotice:review.heldCount!==0)||hash(review)!==reviewHash||!row||!['draft_saved','publishing','published'].includes(row.status)||row.data?.fingerprint!==payload.draftFingerprint||row.status!=='draft_saved'&&(row.data.authorization?.authority!=='native_ai_gm'||row.data.authorization.kind!==payload.kind||row.data.authorization.traceId!==payload.traceId||row.data.authorization.sourceRef!==payload.sourceRef||row.data.authorization.sourceRevision!==payload.sourceRevision||row.data.authorization.reviewHash!==reviewHash||row.data.authorization.textHash!==hash(payload.text)||hash(row.data.authorization.parts)!==hash(state.parts)))throw new Error('Autonomous publication authority changed');
    return structuredClone(payload);
  }
  async function preparePublication(id,{signal}={}){
    if(!turnStore)throw new Error('Durable autonomous publication store required');let review=await reviewPublication(id,{signal}),repairCalls=0;const entry=pending.get(id);
    while(review.heldCount&&repairCalls<2&&typeof entry.app.proposeRepairPublication==='function'){
      const segment=review.segments.find(s=>s.status==='withheld');repairCalls++;try{const replacement=await entry.app.proposeRepairPublication(id,segment.id,{signal});await repairPublication(id,segment.id,replacement,{signal});review=await reviewPublication(id,{signal});}catch{signal?.throwIfAborted();break;}
    }
    const saved=turnStore.inspectNative(entry.source.campaign,entry.source.id);
    const kind=saved?.data?.draft?.operationalNotice===true||review.heldCount||!review.candidateText.trim()?'system_notice':'narrative';
    const draft=entry.app.inspectPublication(id),row=turnStore.inspectNative(entry.source.campaign,entry.source.id);
    if(row?.status!=='draft_saved'||!entry.claim||draft.audience.source_ref!==entry.source.id)throw new Error('Fresh saved native publication required');
    if(draft.nativeReactionReceipt&&(kind!=='narrative'||review.candidateText!==draft.text))throw Error('Exact shared reaction prose required');
    const payload={...(draft.nativeReactionReceipt?{nativeReactionReceipt:true,nativeAudienceFingerprint:entry.source.nativeAudienceFingerprint}:draft.nativeTerminalReceipt?{nativeTerminalReceipt:true,nativeAudienceFingerprint:entry.source.nativeAudienceFingerprint}:{}),kind,repairCalls,campaignId:entry.source.campaign,sceneId:entry.source.scene,sourceRef:entry.source.id,sourceRevision:entry.source.revision,traceId:draft.traceId,text:kind==='system_notice'?failureNotice:review.candidateText,audience:draft.audience,delivery:draft.delivery??row.data.draft.delivery,draftFingerprint:row.data.fingerprint,reviewHash:hash(review)},grant=Object.freeze(Object.create(null));publicationGrants.set(grant,{entry,reviewHash:hash(review),payload});inspectSend(grant);return {status:'ready',grant};
  }
  async function refreshPublication(grant,{signal}={}){const state=grant&&publicationGrants.get(grant);if(!state)throw new Error('Issued autonomous publication grant required');await refreshPending(state.entry,signal);return inspectSend(grant);}
  function beginPublication(grant,parts){const p=inspectSend(grant);if(!Array.isArray(parts)||parts.join('')!==p.text)throw new Error('Exact native publication text required');publicationGrants.get(grant).parts=structuredClone(parts);return turnStore.beginPublication(p.campaignId,p.sourceRef,{expectedFingerprint:p.draftFingerprint,authorization:{authority:'native_ai_gm',kind:p.kind,sourceRef:p.sourceRef,sourceRevision:p.sourceRevision,traceId:p.traceId,reviewHash:p.reviewHash,textHash:hash(p.text),parts},check:()=>inspectSend(grant)});}
  function recordPublicationPart(grant,index,messageId){const p=inspectSend(grant);return turnStore.recordPublicationPart(p.campaignId,p.sourceRef,{index,messageId},{check:()=>inspectSend(grant)});}
  function finishPublication(grant){const p=inspectSend(grant),result=turnStore.finishPublication(p.campaignId,p.sourceRef,{check:()=>inspectSend(grant)});pending.delete(publicationGrants.get(grant).entry.id);publicationGrants.delete(grant);return result;}
  function uncertainPublication(grant,reason,observedParts=[]){const state=grant&&publicationGrants.get(grant);if(!state)throw new Error('Issued autonomous publication grant required');const result=turnStore.markPublicationUncertain(state.payload.campaignId,state.payload.sourceRef,reason,observedParts);pending.delete(state.entry.id);publicationGrants.delete(grant);return result;}
  // Advisory transport lookahead only. A claim never grants permission to act
  // or skips the event's own authenticated processing/recovery.
  const hasClaimedRequest=request=>!!turnStore?.inspectNative(request.guildId,'source:'+hash([request.guildId,request.messageId,request.actorId]));
  return Object.freeze({respond,hasClaimedRequest,registerReactionPublication,resumePublication,inspectRecovery,inspectPublication,reviewPublication,repairPublication,preparePublication,refreshPublication,inspectSend,beginPublication,recordPublicationPart,finishPublication,uncertainPublication});
}
