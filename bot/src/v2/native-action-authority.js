// Rule reference (native audit):
// Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 2, 6, 7: control, attendance, knowledge and resource authority
// ENGINE/PERSISTENCE_SCHEMA.md: Save rule and Never cross the firewall. Infrastructure delegates specific mechanics
// no independent SRD rule asserted.
import {inspectHopeReceipt} from './native-hope-receipt.js';
import {createAtomicHopeCostAuthority} from './rules/hope-cost-authority.js';
const id=value=>typeof value==='string'&&value.length>0&&value.length<=256;

/** Fixed native engine bridge. A reference is not consent, a cost, or a state patch.
 * Resource receipt projections are owner-private; public disclosure needs its own authority.
 */
export function createNativeActionAuthority({sourceAuthority,readActor,actionStore,inspectBlazeCost,requestConsent=null,rulings=null,onCommittedReceipt=null,onRecallError=()=>{}}){
  if(typeof sourceAuthority?.inspectReference!=='function'||typeof sourceAuthority?.revalidate!=='function'||typeof readActor!=='function'||typeof actionStore?.readOutcome!=='function')throw new TypeError('Native source, actor and action store required');
  if(onCommittedReceipt!==null&&typeof onCommittedReceipt!=='function'||typeof onRecallError!=='function')throw new TypeError('Native receipt observer required');
  const costs=createAtomicHopeCostAuthority({sourceAuthority,readActor,readActionTerms:actionStore.readActionTerms,readConsent:actionStore.readConsent,actionStore,inspectBlazeCost});
  function owner(source,action){
    if(!sourceAuthority.revalidate(source)||source.recipients.length!==1||source.recipients[0]!==source.principal||!action||action.campaignId!==source.campaign||action.ownerUserId!==source.principal||!source.actors.includes(action.actorId)||action.kind!=='hope_cost')throw new Error('Current owner-private native action required');
    const actor=readActor(source.campaign,action.actorId);
    if(actor?.id!==action.actorId||actor.campaignId!==source.campaign||actor.sceneId!==source.scene||actor.kind!=='pc'||actor.status!=='active'||actor.ownerUserId!==source.principal||actor.controllerUserId!==source.principal||actor.controlRole!=='owner')throw new Error('Current native PC owner required');
  }
  function privateSource(source){if(!sourceAuthority.revalidate(source)||source.recipients.length!==1||source.recipients[0]!==source.principal)throw new Error('Owner-private action inspection required');}
  function inspect(source,ref){
    if(rulings&&typeof ref==='string'&&ref.startsWith('ruling:'))return rulings.inspect(source,ref);
    privateSource(source);if(!id(ref))throw new Error('Native receipt reference required');
    const action=actionStore.read(source.campaign,ref);owner(source,action);
    const result=inspectHopeReceipt({actionStore,campaignId:source.campaign,actionRef:ref,actorId:action.actorId,ownerUserId:source.principal,sceneId:action.sceneId});
    privateSource(source);return result;
  }
  function propose(source,input){
    if(rulings&&input.action?.kind==='rules.provisional')return rulings.record(source,input);
    privateSource(source);
    if(input.action?.kind==='hope_cost.request_consent'){
      const p=input.action.parameters;if(typeof requestConsent!=='function'||!p||Object.keys(p).join(',')!=='action_ref'||!id(p.action_ref))throw new Error('Native cost request reference required');
      const action=actionStore.read(source.campaign,p.action_ref);owner(source,action);if(action.actorId!==input.actor_ref||action.sourceRef!==source.id||action.sourceRevision!==source.revision)throw new Error('Original native cost source required');return requestConsent(source,p.action_ref);
    }
    const parameters=input.action?.parameters;
    if(input.action?.kind!=='hope_cost.commit'||!parameters||Object.keys(parameters).sort().join(',')!=='action_ref,consent_ref'||![parameters.action_ref,parameters.consent_ref].every(id))throw new Error('Native action and consent references required');
    const action=actionStore.read(source.campaign,parameters.action_ref);owner(source,action);
    if(action.actorId!==input.actor_ref)throw new Error('Native action actor mismatch');
    const consent=actionStore.readConsent(source.campaign,parameters.consent_ref);
    if(!consent||(action.sourceRef!==source.id||action.sourceRevision!==source.revision)&&(consent.choiceSourceRef!==source.id||consent.choiceSourceRevision!==source.revision))throw new Error('Original action or exact owner choice source required');
    const original=sourceAuthority.inspectReference(action.sourceRef,action.sourceRevision);
    if(original.campaign!==source.campaign||original.scene!==source.scene||original.principal!==source.principal||!original.actors.includes(action.actorId))throw new Error('Current native original action required');
    const prior=actionStore.readOutcome(source.campaign,action.id),revision=prior?.request.expectedHopeRevision??actionStore.readHope(source.campaign,action.actorId)?.revision;
    costs.commit(original,action.actorId,parameters,revision);
    const result=inspect(source,action.id);
    if(onCommittedReceipt)try{const observed=onCommittedReceipt(original,result);if(observed&&typeof observed.then==='function')Promise.resolve(observed).catch(error=>{try{onRecallError(error);}catch{}});}catch(error){try{onRecallError(error);}catch{}}
    return result;
  }
  function verifyDependencies(source,entries){
    if(!sourceAuthority.revalidate(source)||!Array.isArray(entries)||entries.length>16)throw new Error('Saved native receipt lineage required');
    const refs=new Set();
    for(const entry of entries){
      if(!entry||Object.keys(entry).sort().join(',')!=='receiptHash,receiptRef'||!id(entry.receiptRef)||refs.has(entry.receiptRef)||typeof entry.receiptHash!=='string'||!/^[a-f0-9]{64}$/.test(entry.receiptHash))throw new Error('Native receipt dependency required');
      refs.add(entry.receiptRef);if(inspect(source,entry.receiptRef).receipt_hash!==entry.receiptHash)throw new Error('Native receipt lineage changed');
    }
    return true;
  }
  function context(source){
    if(rulings&&(source.recipients.length!==1||source.recipients[0]!==source.principal))return Object.freeze({status:'available',operations:[],adjudication:rulings.describe(source),effects_committed:false});
    privateSource(source);
    if(typeof actionStore.readyActionMetadata!=='function'||typeof actionStore.acceptedConsentRefs!=='function')throw new Error('Native action discovery unavailable');
    const rows=actionStore.readyActionMetadata(source.campaign,source.principal,source.scene);
    if(rows.length>16)throw new Error('Too many ready native actions');
    const operations=[];
    for(const action of rows){
      owner(source,action);
      const refs=actionStore.acceptedConsentRefs(source.campaign,action.id);
      if(refs.length>16)throw new Error('Too many native consent references');
      for(const consentRef of refs){
        const consent=actionStore.readConsent(source.campaign,consentRef);
        if(!consent||(source.id!==action.sourceRef||source.revision!==action.sourceRevision)&&(source.id!==consent.choiceSourceRef||source.revision!==consent.choiceSourceRevision))continue;
        const original=sourceAuthority.inspectReference(action.sourceRef,action.sourceRevision),parameters={action_ref:action.id,consent_ref:consentRef};
        if(costs.definition.validate({source:original,proposal:{actorRef:action.actorId,parameters}})!==true)continue;
        operations.push(Object.freeze({source_ref:source.id,actor_ref:action.actorId,action:Object.freeze({kind:'hope_cost.commit',parameters:Object.freeze(parameters)})}));
        if(operations.length>16)throw new Error('Too many eligible native proposals');
      }
    }
    if(requestConsent&&typeof actionStore.pendingCostMetadata==='function'){
      const pending=actionStore.pendingCostMetadata(source.campaign,source.principal,source.scene);if(pending.length>16)throw new Error('Too many pending native costs');
      for(const action of pending){if(action.sourceRef!==source.id||action.sourceRevision!==source.revision)continue;owner(source,action);operations.push(Object.freeze({source_ref:source.id,actor_ref:action.actorId,action:Object.freeze({kind:'hope_cost.request_consent',parameters:Object.freeze({action_ref:action.id})})}));}
      if(operations.length>16)throw new Error('Too many eligible native proposals');
    }
    privateSource(source);return Object.freeze({status:'available',operations:Object.freeze(operations),...(rulings?{adjudication:rulings.describe(source)}:{}),effects_committed:false});
  }
  // Validate typed receipt claims; wording is never a native grant or proof of semantic accuracy.
  function authorizeMaterial(candidate){
    try{
      const claim=candidate?.receipt;
      if(candidate?.kind!=='mechanical_result'||!claim||Object.keys(claim).sort().join(',')!=='amount,effect,ref,resource'||!id(claim.ref)||claim.effect!=='resource_spent'||claim.resource!=='hope'||!Number.isSafeInteger(claim.amount)||claim.amount<1)return false;
      const {audience,receiptDependencies}=candidate;
      if(!audience||!Array.isArray(receiptDependencies))return false;
      const matches=receiptDependencies.filter(r=>r.receiptRef===claim.ref);if(matches.length!==1)return false;
      const source=sourceAuthority.inspectReference(audience.source_ref,audience.revision);
      if(source.campaign!==audience.campaign||source.scene!==audience.scene||JSON.stringify(source.recipients)!==JSON.stringify(audience.recipients))return false;
      verifyDependencies(source,matches);
      const receipt=inspect(source,claim.ref);
      return receipt.effects.length===1&&receipt.effects[0].kind===claim.effect&&receipt.effects[0].resource===claim.resource&&receipt.effects[0].amount===claim.amount;
    }catch{return false;}
  }
  return Object.freeze({context,authorizeMaterial,verifyDependencies,supports:kind=>Boolean(rulings)&&kind==='rules.provisional'||kind==='hope_cost.commit'||typeof requestConsent==='function'&&kind==='hope_cost.request_consent',propose,inspect,describe:()=>[{kind:'hope_cost.commit',version:'1'},...(rulings?[{kind:'rules.provisional',version:'1'}]:[]),...(requestConsent?[{kind:'hope_cost.request_consent',version:'1'}]:[])]});
}
