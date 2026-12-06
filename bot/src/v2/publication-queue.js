import {createHash} from 'node:crypto';
import {createProseMaterialReview} from './prose-material-review.js';
import {GM_CONVERSATION_INSTRUCTIONS} from './conversation-instructions.js';
import {MATERIAL_INSTRUCTIONS,materialFragments,validateMaterialClaims,parseMaterialOutput} from './semantic-material.js';

/** R1 no-send outbox. Queued prose remains unreviewed and cannot update recipient knowledge. */
export function createOfflinePublicationQueue({gateway,contextAuthority,materialReview=createProseMaterialReview(),repairProvider=null}){
  if(typeof gateway?.inspect!=='function'||typeof contextAuthority?.audience!=='function'||typeof contextAuthority?.dependencyManifest!=='function'||typeof materialReview?.review!=='function')throw new TypeError('Draft and audience authorities required');
  const rows=new Map();
  function queue(draft,{additionalGrants=[],receiptDependencies=[]}={}){
    if(!Array.isArray(additionalGrants)||additionalGrants.length>16)throw new Error('Bounded native context grants required');
    if(!Array.isArray(receiptDependencies)||receiptDependencies.length>16||receiptDependencies.some(r=>!r||Object.keys(r).sort().join(',')!=='receiptHash,receiptRef'||typeof r.receiptRef!=='string'||!r.receiptRef||typeof r.receiptHash!=='string'||!/^[a-f0-9]{64}$/.test(r.receiptHash)))throw new Error('Bounded native receipt dependencies required');
    const receipts=Object.freeze(receiptDependencies.map(r=>Object.freeze({...r})));
    const value=gateway.inspect(draft),audience=contextAuthority.audience(value.grant);
    const contextDependencies=Object.freeze([value.grant,...additionalGrants].map(grant=>contextAuthority.dependencyManifest(grant)));
    const claims=validateMaterialClaims(value.text,value.materialClaims);
    const fingerprint=JSON.stringify([audience,value.text,claims,contextDependencies,receipts]);
    const id=`publication:${createHash('sha256').update(fingerprint).digest('hex')}`;
    if(!rows.has(id))rows.set(id,{draft,audience,text:value.text,traceId:value.traceId,contextDependencies,receiptDependencies:receipts,fragments:materialFragments(value.text),initialClaims:claims,materialClaims:claims,retiredCount:0});
    return Object.freeze({id,status:'awaiting_review',sent:false,knowledgeAcknowledged:false});
  }
  function inspect(id){
    const row=rows.get(id);if(!row)throw new Error('Publication not available');
    const current=gateway.inspect(row.draft);contextAuthority.audience(current.grant);
    return Object.freeze({id,status:'awaiting_review',sent:false,knowledgeAcknowledged:false,
      text:row.text,materialClaims:structuredClone(row.initialClaims),audience:row.audience,traceId:row.traceId,contextDependencies:row.contextDependencies,receiptDependencies:row.receiptDependencies});
  }
  // Native diagnostic/review surface only. "screened" is not a publication grant.
  function evaluate(id,fragments,claims,retiredCount){
    inspect(id);const row=rows.get(id),segments=materialReview.review(fragments.join('\n\n'),row.audience,{receiptDependencies:row.receiptDependencies,materialClaims:claims});
    inspect(id);
    return Object.freeze({id,status:'requires_semantic_review',sent:false,knowledgeAcknowledged:false,
      candidateText:segments.filter(s=>s.status==='screened').map(s=>s.text).join('\n\n'),
      segments,heldCount:segments.filter(s=>s.status==='withheld').length,retiredCount});
  }
  function review(id){
    inspect(id);const row=rows.get(id);return evaluate(id,row.fragments,row.materialClaims,row.retiredCount);
  }
  function repair(id,segmentId,replacement,{commit=()=>{}}={}){
    if(typeof commit!=='function'||['AsyncFunction','AsyncGeneratorFunction','GeneratorFunction'].includes(commit.constructor.name))throw new Error('Synchronous native repair commit required');
    const current=review(id),segment=current.segments.find(s=>s.id===segmentId);
    if(!segment||segment.status!=='withheld')throw new Error('One current withheld segment required');
    const parsed=parseMaterialOutput(replacement);
    if(parsed.text===segment.text||materialFragments(parsed.text).length!==1)throw new Error('One bounded local replacement required');
    const row=rows.get(id),next=[...row.fragments];next[segment.index]=parsed.text;
    const claims=[...row.materialClaims.filter(c=>c.segment!==segment.index),...parsed.materialClaims.map(c=>({...c,segment:segment.index}))];
    if(next.join('\n\n').length>20000)throw new Error('Repaired prose exceeds draft bound');
    // Review first; a failed or revoked repair leaves the original segment untouched.
    const result=evaluate(id,next,claims,row.retiredCount+1);
    const check=()=>{if(JSON.stringify(evaluate(id,next,claims,row.retiredCount+1))!==JSON.stringify(result))throw new Error('Prepared local repair changed');};
    const saved=commit(result,{check});
    if(saved&&typeof saved.then==='function'){Promise.resolve(saved).catch(()=>{});throw new Error('Synchronous native repair commit required');}
    row.retiredCount++;row.fragments=next;row.materialClaims=claims;return result;
  }
  async function proposeRepair(id,segmentId,{signal}={}){
    if(typeof repairProvider?.generate!=='function')throw new Error('Scoped AI repair provider unavailable');signal?.throwIfAborted();const before=review(id),segment=before.segments.find(s=>s.id===segmentId&&s.status==='withheld');if(!segment)throw new Error('Current withheld fragment required');
    const row=rows.get(id),value=gateway.inspect(row.draft),packet=contextAuthority.inspect(value.grant);
    const result=await repairProvider.generate({instructions:GM_CONVERSATION_INSTRUCTIONS+'\nReplace only the supplied invalid fragment. Preserve compatible world/NPC material, remove unauthorized PC agency and unsupported results, and leave unresolved outcomes unresolved. Return one replacement paragraph, with no explanation or internal bookkeeping. Do not ask for Human-GM review.\n'+MATERIAL_INSTRUCTIONS,materialProtocol:true,context:{...packet,...(value.pendingRollStakes?{pending_roll_stakes:value.pendingRollStakes}:{}),repair:{fragment:segment.text,issues:segment.issues.map(i=>({kind:i.kind,excerpt:i.excerpt}))}},signal});
    signal?.throwIfAborted();inspect(id);if(JSON.stringify(review(id))!==JSON.stringify(before)||typeof result?.text!=='string'||!result.text.trim()||result.toolCalls?.length)throw new Error('Scoped AI repair invalid or stale');return parseMaterialOutput(result);
  }
  return Object.freeze({queue,inspect,review,repair,proposeRepair});
}
