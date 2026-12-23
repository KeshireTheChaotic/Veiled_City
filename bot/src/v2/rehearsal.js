import {performance} from 'node:perf_hooks';
import {noRollKind} from './native-intent-adjudication.js';
import {createKernel,createMemoryJournal,createRulesetRegistry} from './kernel.js';
import {createSourceAuthority} from './source-authority.js';
import {createContextAuthority} from './context-authority.js';
import {createModelGateway} from './model-gateway.js';
import {createOfflinePublicationQueue} from './publication-queue.js';
import {createProseMaterialReview} from './prose-material-review.js';
import {createKnowledgeAuthority} from './knowledge-authority.js';
import {createRecallPlanner} from './recall-planner.js';
import {createPrivatePlanner} from './private-planner.js';

/** Explicit no-send composition. Providers/readers are native dependencies, never model-supplied. */
/** Present PCs whose players receive this narration; the GM may know their sheets. */
function presentCharacterReader(readers){
 return source=>{
  if(typeof readers.readTableCharacter!=='function'||!Array.isArray(source?.recipients))return null;
  const scene=readers.readScene(source.campaign,source.scene),assembly=scene&&readers.readSession?.(source.campaign,scene.sessionId)?.assembly;
  const characters=(scene?.participants??[]).filter(p=>['present','late','guest'].includes(p.presence)&&source.recipients.includes(p.userId))
   .map(p=>readers.readTableCharacter(source.campaign,p.actorId)).filter(Boolean).slice(0,8);
  return characters.length?{characters,assembly:assembly&&assembly!=='auto'?assembly:null}:null;
 };
}
export function createRehearsal({readers,records,provider,selectContext=()=>[],onContextError=()=>{},rules=[],knowledge:knowledgeConfig=null,recall:recallConfig=null,planning=null,proseReview=null,actionAuthority=null,adjudicateIntent=null,commitTerminal=null,pendingContextRefs=[]}){
  if(typeof selectContext!=='function'||typeof onContextError!=='function')throw new TypeError('Native context selector required');
  // Only code-owned, authenticated queued statement refs from this turn.
  if(!Array.isArray(pendingContextRefs)||pendingContextRefs.length>8||pendingContextRefs.some(ref=>typeof ref!=='string'||!ref))throw new TypeError('Bounded pending context references required');
  const pendingRefs=new Set(pendingContextRefs);
  const authority=createSourceAuthority(readers),journal=createMemoryJournal();
  const presentCharacters=presentCharacterReader(readers);
  const context=createContextAuthority({sourceAuthority:authority,records:records??knowledgeConfig?.store,readActor:readers.readActor});
  const recall=recallConfig?createRecallPlanner({...recallConfig,contextAuthority:context}):null;
  const knowledge=knowledgeConfig?createKnowledgeAuthority({...knowledgeConfig,sourceAuthority:authority}):null;
  let contextGrants=()=>[];
  const receiptReads=new Map();
  function rememberReceipt(source,result){
    if(result?.effects_committed===true||result?.receipt_hash!==undefined){
      if(typeof result.receipt_ref!=='string'||!result.receipt_ref||result.receipt_ref.length>256||typeof result.receipt_hash!=='string'||!/^[a-f0-9]{64}$/.test(result.receipt_hash))throw new Error('Native receipt proof required');
      const key=JSON.stringify([source.id,source.revision]),seen=receiptReads.get(key)??new Map(),prior=seen.get(result.receipt_ref);
      if(prior&&prior!==result.receipt_hash)throw new Error('Native receipt changed during inference');
      seen.set(result.receipt_ref,result.receipt_hash);receiptReads.set(key,seen);
    }
    return result;
  }
  function scopedTargets(source){
    const packet=actionAuthority.targets(source);
    if(packet?.status!=='available'||packet.effects_committed!==false||!Array.isArray(packet.targets))throw new Error('Native target discovery required');
    const seen=receiptReads.get(JSON.stringify([source.id,source.revision]))??new Map();
    const unique=new Set([...seen.keys(),...packet.targets.map(t=>t.target_ref)]);
    if(unique.size>16)throw new Error('Native target receipt window requires curation');
    // Bind every disclosed label to its current native receipt before exposing it.
    const receipts=packet.targets.map(target=>{
      const receipt=actionAuthority.inspect(source,target.target_ref);
      if(receipt.receipt_ref!==target.target_ref||receipt.operation!=='target_contact'||receipt.label!==target.label||receipt.effects_committed!==false)throw new Error('Current target receipt required');
      return receipt;
    });
    for(const receipt of receipts)rememberReceipt(source,receipt);
    return packet;
  }
  const nativeActions=actionAuthority?{...(typeof actionAuthority.context==='function'?{context:source=>actionAuthority.context(source)}:{}),...(typeof actionAuthority.targets==='function'?{targets:scopedTargets}:{}),supports:kind=>actionAuthority.supports(kind),describe:()=>actionAuthority.describe(),propose:(source,input)=>{if(adjudicateIntent&&(actionAuthority.readRollPlan?.(source)||actionAuthority.readPendingPeerAttack?.(source)))throw Error("Current declaration already has an Action Roll plan");if(adjudicateIntent&&noRollKind(input.action?.kind))throw Error("No-roll decisions belong to native intent adjudication");return rememberReceipt(source,actionAuthority.propose(source,input));},inspect:(source,ref)=>rememberReceipt(source,actionAuthority.inspect(source,ref))}:null;
  function receiptDependencies(source){
    const result=[];
    for(const [receiptRef,receiptHash] of receiptReads.get(JSON.stringify([source.id,source.revision]))??[]){if(actionAuthority.inspect(source,receiptRef).receipt_hash!==receiptHash)throw new Error('Native receipt dependency changed');result.push({receiptRef,receiptHash});}
    return result;
  }
  const kernel=createKernel({authority,journal,rules:createRulesetRegistry(rules),context,knowledge,actionAuthority:nativeActions});
  const gateway=createModelGateway({contextAuthority:context,provider});
  const publications=createOfflinePublicationQueue({gateway,contextAuthority:context,repairProvider:provider,materialReview:proseReview??createProseMaterialReview({authorizeMaterial:candidate=>actionAuthority?.authorizeMaterial?.(candidate)===true})});
  const planner=planning?createPrivatePlanner({...planning,sourceAuthority:authority}):null;
  async function plan(event,{signal}={}){
    if(!planner)throw new Error('Private planner not installed');
    const proof=authority.authenticate(event);kernel.intake(event);
    return planner.plan(journal.source(proof.id),{signal});
  }
  async function respond(event,{signal}={}){
    const proof=authority.authenticate(event),handle=kernel.intake(event),source=journal.source(proof.id);
    let selection;
    try{selection=recall?recall.select(source):await selectContext(source);}catch(error){
      signal?.throwIfAborted();
      // Degraded recall is not an empty world. Keep ordinary fiction moving,
      // report only safe infrastructure metadata, and do not expose error text.
      try{onContextError({code:'context_selection_failed',campaignId:source.campaign,sceneId:source.scene,sourceRef:source.id});}catch{}
      selection=[];
    }
    const references=Array.isArray(selection)?selection:selection.references,provenance=Array.isArray(selection)?[]:selection.provenance??[];
    const grant=context.issue(source,references,{provenance});
    const extraGrants=[];contextGrants=()=>[grant,...extraGrants];
    const capabilities=kernel.bind(handle,{contextReader:{read(nativeSource,ref){
      // The initial grant already retains queued declarations and their causal
      // dependencies. Do not reclassify one as past testimony via a tool read.
      if(pendingRefs.has(ref))throw new Error('Pending declaration is not conversation history');
      const extra=context.issue(nativeSource,[ref]);extraGrants.push(extra);return context.inspect(extra);
    }}});
    const validateContext=()=>{for(const extra of extraGrants)context.inspect(extra);receiptDependencies(source);};
    const intentStart=performance.now();
    const intent=adjudicateIntent?await adjudicateIntent({source,packet:context.inspect(grant),signal,validate:()=>{context.inspect(grant);validateContext();},commitHelp:(d,scope)=>rememberReceipt(source,actionAuthority.prepareHelp(source,d,scope)),commitFollowup:(index,scope)=>rememberReceipt(source,actionAuthority.prepareFollowup(source,index,scope)),commit:(proposal,decision)=>{
      if(!noRollKind(proposal.action?.kind))throw Error('Native intent operation required');
      // The code-owned dispatcher checks the exact source and actor binding;
      // the existing operation revalidates authority and commits atomically.
      if(proposal.action.kind==='blaze.final_action'&&commitTerminal){if(decision?.decision!=='resolve')throw Error('Exact terminal intent required');return rememberReceipt(source,commitTerminal(source,proposal));}
      let result;try{result=decision?.decision==="roll"?actionAuthority.prepareRolled(source,proposal,decision):actionAuthority.propose(source,proposal);}catch(error){if(actionAuthority.readRollPlan?.(source)||actionAuthority.readNoRollReceipt?.(source)||actionAuthority.readPendingPeerAttack?.(source))throw error;return {status:'blocked'};}
      return rememberReceipt(source,result);
    }}):null;
    const intentElapsed=performance.now()-intentStart;
    if(commitTerminal&&intent?.status==='committed'&&intent.receipt?.operation==='blaze_final_action')return Object.freeze({terminalReceipt:intent.receipt,metrics:Object.freeze({modelCalls:1,toolCalls:0,elapsedMs:intentElapsed})});
    // Read after adjudication so a committed clear cannot invalidate its own snapshot.
    const conditionState=adjudicateIntent?rememberReceipt(source,actionAuthority.readNoRollConditionState?.(source)??null):null;
    const table=presentCharacters(source);
    const draft=await gateway.generate(grant,{signal,capabilities,validateContext,intent,conditionState,table});
    const publication=publications.queue(draft,{additionalGrants:extraGrants,receiptDependencies:receiptDependencies(source)});
    const {traceId,modelCalls,toolCalls,elapsedMs,usage}=gateway.inspect(draft);
    return Object.freeze({publication,sourceHandle:handle,metrics:Object.freeze({traceId,modelCalls:modelCalls+(intent?1:0),toolCalls,elapsedMs:elapsedMs+(intent?intentElapsed:0),usage})});
  }
  return Object.freeze({respond,plan,contextReferences:()=>[...new Set(contextGrants().flatMap(grant=>context.dependencyManifest(grant).records.map(r=>r.ref)))],inspectPlan:handle=>{if(!planner)throw new Error('Private planner not installed');return planner.inspect(handle);},
    inspectPublication:publications.inspect,reviewPublication:publications.review,repairPublication:publications.repair,proposeRepairPublication:publications.proposeRepair,capabilities:kernel.bind,describe:kernel.describe});
}
