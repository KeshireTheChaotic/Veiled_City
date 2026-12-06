import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
/** Native-only durable claims. An interrupted claim is uncertain, never an
 * automatic permission to repeat inference or publish a saved draft.
 */
export function openTurnStore(filename=':memory:'){
  const db=new DatabaseSync(filename);
  try{
    if(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().some(r=>r.name!=='vk2_turns'))throw new Error('Dedicated turn database required');
    db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS vk2_turns(campaign TEXT,source TEXT,revision TEXT,token TEXT,status TEXT,data TEXT,PRIMARY KEY(campaign,source))');
  }catch(e){db.close();throw e;}
  function read(campaign,source){const r=db.prepare('SELECT * FROM vk2_turns WHERE campaign=? AND source=?').get(campaign,source);return r?{...r,data:r.data?JSON.parse(r.data):null}:null;}
  function claim({campaignId,sourceRef,sourceRevision,sceneId=null}){
    if(![campaignId,sourceRef,sourceRevision].every(id)||sceneId!==null&&!id(sceneId))throw new Error('Native turn source required');
    const token=randomUUID();
    const result=db.prepare("INSERT OR IGNORE INTO vk2_turns VALUES(?,?,?,?,'in_progress',?)").run(campaignId,sourceRef,sourceRevision,token,sceneId===null?null:JSON.stringify({sceneId}));
    const row=read(campaignId,sourceRef);if(row.revision!==sourceRevision)throw new Error('Turn source revision conflict');const savedScene=row.data?.draft?.audience?.scene??row.data?.sceneId;if(sceneId!==null&&savedScene&&savedScene!==sceneId)throw new Error('Turn scene conflict');
    return Object.freeze(result.changes?{status:'claimed',campaignId,sourceRef,sourceRevision,token}:{status:row.status==='in_progress'?'requires_reconciliation':'awaiting_revalidation',campaignId,sourceRef,sourceRevision});
  }
  function saveDraft(claim,draft,{check}){
    if(claim?.status!=='claimed'||typeof check!=='function'||typeof draft?.text!=='string'||!draft.text.trim()||draft.text.length>20000
      ||draft.sent!==false||draft.knowledgeAcknowledged!==false||draft.status!=='awaiting_review')throw new Error('Native unreviewed draft required');
    const value=JSON.parse(JSON.stringify(draft)),fingerprint=hash(value);
    db.exec('BEGIN IMMEDIATE');try{
      check();const row=read(claim.campaignId,claim.sourceRef);
      if(!row||row.token!==claim.token||row.revision!==claim.sourceRevision||row.data?.sceneId&&row.data.sceneId!==value.audience?.scene)throw new Error('Native turn claim mismatch');
      if(row.status==='draft_saved'){
        if(row.data.fingerprint!==fingerprint)throw new Error('Immutable turn draft conflict');
      }else if(row.status==='in_progress')db.prepare("UPDATE vk2_turns SET status='draft_saved',data=? WHERE campaign=? AND source=?").run(JSON.stringify({fingerprint,draft:value}),claim.campaignId,claim.sourceRef);
      else throw new Error('Turn requires reconciliation');
      check();db.exec('COMMIT');return {status:'awaiting_revalidation',sent:false,knowledgeAcknowledged:false};
    }catch(e){db.exec('ROLLBACK');throw e;}
  }
  function reviewValue(review){
    const keys=['id','status','sent','knowledgeAcknowledged','candidateText','segments','heldCount','retiredCount'];
    if(!review||Object.keys(review).some(k=>!keys.includes(k))||keys.some(k=>!Object.hasOwn(review,k))||review.status!=='requires_semantic_review'||review.sent!==false||review.knowledgeAcknowledged!==false||typeof review.candidateText!=='string'||review.candidateText.length>20000||!Array.isArray(review.segments)||review.segments.length<1||review.segments.length>256||!Number.isSafeInteger(review.retiredCount)||review.retiredCount<0)throw new Error('Bounded unapproved native segment review required');
    return JSON.parse(JSON.stringify(review));
  }
  function validateReview(value,draft){
    if(value.id!==draft.id)throw new Error('Current source-bound saved draft required');
    for(const [index,segment] of value.segments.entries()){
      if(Object.keys(segment).sort().join(',')!=='id,index,issues,status,text'||segment.index!==index||typeof segment.text!=='string'||!segment.text.trim()||segment.text.length>20000||!['screened','withheld'].includes(segment.status)||!Array.isArray(segment.issues)||segment.id!==`segment:${hash([draft.audience,segment.text,index])}`)throw new Error('Source-bound native review segment required');
      if((segment.status==='withheld')!==(segment.issues.length>0)||segment.issues.some(issue=>Object.keys(issue).sort().join(',')!=='excerpt,kind,offset'||!['pc_agency','pc_inner_state','mechanical_result'].includes(issue.kind)||typeof issue.excerpt!=='string'||!issue.excerpt||!Number.isSafeInteger(issue.offset)||issue.offset<0||segment.text.slice(issue.offset,issue.offset+issue.excerpt.length)!==issue.excerpt))throw new Error('Native material review issue required');
    }
    if(value.segments.map(s=>s.text).join('\n\n').length>20000||value.heldCount!==value.segments.filter(s=>s.status==='withheld').length||value.candidateText!==value.segments.filter(s=>s.status==='screened').map(s=>s.text).join('\n\n'))throw new Error('Native segment review disposition mismatch');
  }
  const reviewTexts=value=>value.segments.map(s=>s.text);
  function unchangedReviewText(value,prior,draft){
    const expected=prior?reviewTexts(prior):draft.text.split(/\n[\t ]*\n+/).filter(t=>t.trim());
    if(JSON.stringify(reviewTexts(value))!==JSON.stringify(expected)||value.retiredCount!==(prior?.retiredCount??0))throw new Error('Local repair provenance required');
  }
  /** Private diagnostic snapshots. repairFrom binds a replacement to one previously held paragraph. */
  function saveReview(claim,review,{check,expectedSequence=0,repairFrom=null}){
    if(claim?.status!=='claimed'||typeof check!=='function'||!Number.isSafeInteger(expectedSequence)||expectedSequence<0)throw new Error('Native review claim and sequence required');
    const value=reviewValue(review),before=repairFrom?reviewValue(repairFrom):null,fingerprint=hash(value);
    db.exec('BEGIN IMMEDIATE');try{
      check();const row=read(claim.campaignId,claim.sourceRef);
      if(row?.status!=='draft_saved'||row.token!==claim.token||row.revision!==claim.sourceRevision)throw new Error('Current source-bound saved draft required');
      validateReview(value,row.data.draft);if(before)validateReview(before,row.data.draft);
      const prior=row.data.review;
      if(prior?.fingerprint===fingerprint){
        if(before&&prior.repair?.fromFingerprint!==hash(before))throw new Error('Local repair replay conflict');
        check();db.exec('COMMIT');return {sequence:prior.sequence,fingerprint,created:false};
      }
      if((prior?.sequence??0)!==expectedSequence)throw new Error('Native review sequence conflict');
      let repair=null;
      if(before){
        if(prior&&prior.fingerprint!==hash(before))throw new Error('Local repair base changed');
        if(!prior)unchangedReviewText(before,null,row.data.draft);
        const changed=value.segments.filter((s,i)=>JSON.stringify(s)!==JSON.stringify(before.segments[i]));
        if(value.segments.length!==before.segments.length||changed.length!==1||before.segments[changed[0]?.index]?.status!=='withheld'||changed[0].text===before.segments[changed[0].index].text||value.retiredCount!==before.retiredCount+1)throw new Error('One withheld local repair required');
        repair={fromFingerprint:hash(before),fromSegmentId:before.segments[changed[0].index].id,toSegmentId:changed[0].id};
      }else unchangedReviewText(value,prior?.value,row.data.draft);
      const sequence=expectedSequence+1,baseline=prior??(before?{sequence:0,fingerprint:hash(before),value:before}:null),history=[...(row.data.reviewHistory??[]),...(baseline?[baseline]:[])];
      db.prepare('UPDATE vk2_turns SET data=? WHERE campaign=? AND source=?').run(JSON.stringify({...row.data,review:{sequence,fingerprint,value,...(repair?{repair}:{})},reviewHistory:history}),claim.campaignId,claim.sourceRef);
      check();db.exec('COMMIT');return {sequence,fingerprint,created:true};
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  /** Native journal inspection/recovery only; no Human-GM narrative approval. */
  const recentDrafts=(campaignId,limit=5)=>{if(!id(campaignId)||!Number.isSafeInteger(limit)||limit<1||limit>20)throw new Error('Campaign and bounded draft count required');return db.prepare("SELECT source,revision,data FROM vk2_turns WHERE campaign=? AND status='draft_saved' ORDER BY rowid DESC LIMIT ?").all(campaignId,limit).map(r=>{const d=JSON.parse(r.data);return {source:r.source,revision:r.revision,fingerprint:d.fingerprint,draft:d.draft};});};
  /** Exactly-once publication states. A started publication is never retried: an interrupted or
   * failed send becomes publication_uncertain and needs native review.
   */
  const draftRow=(campaignId,source)=>{const row=read(campaignId,source);return row?.status==='draft_saved'?row:null;};
  function beginPublication(campaignId,source,{expectedFingerprint,authorization,check}){
    if(![campaignId,source,expectedFingerprint].every(id)||typeof check!=='function'||authorization?.authority!=='native_ai_gm'||Object.keys(authorization).sort().join(',')!=='authority,kind,parts,reviewHash,sourceRef,sourceRevision,textHash,traceId'||!['narrative','system_notice'].includes(authorization.kind)||authorization.sourceRef!==source||![authorization.sourceRevision,authorization.traceId].every(id)||!['reviewHash','textHash'].every(k=>/^[a-f0-9]{64}$/.test(authorization[k]))||!Array.isArray(authorization.parts)||!authorization.parts.length||authorization.parts.length>32||authorization.parts.some(p=>typeof p!=='string'||!p.length||p.length>1900)||hash(authorization.parts.join(''))!==authorization.textHash)throw new Error('Exact autonomous native publication required');
    db.exec('BEGIN IMMEDIATE');try{
      check();const row=draftRow(campaignId,source);if(!row||row.data.fingerprint!==expectedFingerprint||row.revision!==authorization.sourceRevision||row.data.review?.fingerprint!==authorization.reviewHash||hash(row.data.review.value)!==authorization.reviewHash||authorization.kind==='narrative'&&(row.data.draft.operationalNotice===true||row.data.review.value.heldCount!==0||row.data.review.value.candidateText!==authorization.parts.join('')))throw new Error('Publication is not the current saved draft');
      db.prepare("UPDATE vk2_turns SET status='publishing',data=? WHERE campaign=? AND source=?").run(JSON.stringify({...row.data,authorization:structuredClone(authorization),deliveredParts:[]}),campaignId,source);
      check();db.exec('COMMIT');return row.data.draft;
    }catch(e){db.exec('ROLLBACK');throw e;}
  }
  const settle=(campaignId,source,status,extra)=>{db.exec('BEGIN IMMEDIATE');try{const row=read(campaignId,source);if(row?.status!=='publishing')throw new Error('A started publication is required');db.prepare('UPDATE vk2_turns SET status=?,data=? WHERE campaign=? AND source=?').run(status,JSON.stringify({...row.data,...extra}),campaignId,source);db.exec('COMMIT');return status;}catch(e){db.exec('ROLLBACK');throw e;}};
  function recordPublicationPart(campaignId,source,{index,messageId},{check}){
    if(typeof check!=='function'||!Number.isSafeInteger(index)||index<0||!id(messageId))throw new Error('Exact native publication part required');
    db.exec('BEGIN IMMEDIATE');try{check();const row=read(campaignId,source),parts=row?.data?.authorization?.parts,delivered=row?.data?.deliveredParts;if(row?.status!=='publishing'||!Array.isArray(parts)||!Array.isArray(delivered)||index!==delivered.length||index>=parts.length||delivered.some(p=>p.messageId===messageId))throw new Error('Current undelivered publication part and unique response ID required');
      const next=[...delivered,{index,messageId,textHash:hash(parts[index])}];db.prepare('UPDATE vk2_turns SET data=? WHERE campaign=? AND source=?').run(JSON.stringify({...row.data,deliveredParts:next}),campaignId,source);check();db.exec('COMMIT');return next[index];
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  function finishPublication(campaignId,source,{check}){
    if(typeof check!=='function')throw new Error('Current native publication authority required');db.exec('BEGIN IMMEDIATE');try{check();const row=read(campaignId,source),parts=row?.data?.authorization?.parts,delivered=row?.data?.deliveredParts;
      if(row?.status!=='publishing'||!Array.isArray(parts)||!Array.isArray(delivered)||!parts.length||parts.length!==delivered.length||new Set(delivered.map(p=>p.messageId)).size!==delivered.length||delivered.some((p,i)=>p.index!==i||!id(p.messageId)||p.textHash!==hash(parts[i])))throw new Error('All exact publication parts must be delivered');
      db.prepare("UPDATE vk2_turns SET status='published',data=? WHERE campaign=? AND source=?").run(JSON.stringify({...row.data,published:{messageId:delivered[0].messageId,messageIds:delivered.map(p=>p.messageId)}}),campaignId,source);check();db.exec('COMMIT');return 'published';
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  const markPublicationUncertain=(campaignId,source,reason,observedParts=[])=>{if(!Array.isArray(observedParts)||observedParts.length>32||observedParts.some(p=>!Number.isSafeInteger(p.index)||p.index<0||!id(p.messageId)))throw new Error('Bounded observed publication receipts required');return settle(campaignId,source,'publication_uncertain',{uncertain:{reason:String(reason).slice(0,200),observedParts:structuredClone(observedParts)}});};
    // A never-sent consequence may only be resumed before any newer native
  // turn in its campaign. Unknown/in-progress turns also block recovery.
  // Conversation fairness uses delivered narrative only, never private activity
  // or a failed/system-notice turn. Exact audience is checked by the reader.
  function recentPartySources(campaignId,sceneId,channelId,limit=24){
    if(![campaignId,sceneId,channelId].every(id)||!Number.isSafeInteger(limit)||limit<1||limit>64)throw new Error('Bounded party spotlight scope required');
    return db.prepare("SELECT source FROM vk2_turns WHERE campaign=? AND status='published' AND json_extract(data,'$.authorization.kind')='narrative' AND json_extract(data,'$.draft.audience.scene')=? AND json_extract(data,'$.draft.delivery.channelId')=? AND json_extract(data,'$.draft.delivery.mode')='party' AND json_type(data,'$.draft.nativeReactionReceipt') IS NULL ORDER BY rowid DESC LIMIT ?").all(campaignId,sceneId,channelId,limit).map(r=>r.source);
  }
  function isLatestTurn(campaignId,source,sceneId=null){
    if(![campaignId,source].every(id)||sceneId!==null&&!id(sceneId))throw new Error('Native turn references required');
    if(sceneId!==null){
      const origin=read(campaignId,source),scope=origin?.data?.draft?.audience?.scene??origin?.data?.sceneId;
      if(scope!==sceneId)return false;
      // Unknown legacy scope remains a conservative barrier.
      const row=db.prepare("SELECT source FROM vk2_turns WHERE campaign=? AND (COALESCE(json_extract(data,'$.draft.audience.scene'),json_extract(data,'$.sceneId'))=? OR COALESCE(json_extract(data,'$.draft.audience.scene'),json_extract(data,'$.sceneId')) IS NULL) ORDER BY rowid DESC LIMIT 1").get(campaignId,sceneId);
      return row?.source===source;
    }
    const row=db.prepare('SELECT source FROM vk2_turns WHERE campaign=? ORDER BY rowid DESC LIMIT 1').get(campaignId);
    return row?.source===source;
  }
  // Exact two-row scene ordering, only for a separately proven causal successor.
  function isImmediateSceneSuccessor(campaignId,earlier,later,sceneId){
    if(![campaignId,earlier,later,sceneId].every(id)||earlier===later)return false;
    for(const ref of [earlier,later]){const row=read(campaignId,ref);if((row?.data?.draft?.audience?.scene??row?.data?.sceneId)!==sceneId)return false;}
    const rows=db.prepare("SELECT source FROM vk2_turns WHERE campaign=? AND (COALESCE(json_extract(data,'$.draft.audience.scene'),json_extract(data,'$.sceneId'))=? OR COALESCE(json_extract(data,'$.draft.audience.scene'),json_extract(data,'$.sceneId')) IS NULL) ORDER BY rowid DESC LIMIT 2").all(campaignId,sceneId);
    return rows.length===2&&rows[0].source===later&&rows[1].source===earlier;
  }
  // Only already recorded send-response IDs may be reconciled. A missing
  // ID cannot be supplied by a caller, guessed from text, or retried.
  function recoveryParts(campaignId,source){
    const row=read(campaignId,source),a=row?.data?.authorization,d=row?.data;
    if(!['publishing','publication_uncertain'].includes(row?.status)||!Array.isArray(a?.parts)||!a.parts.length||a.parts.length>32||!Array.isArray(d.deliveredParts)||!Array.isArray(d.uncertain?.observedParts??[]))return null;
    const refs=new Map();
    for(const [i,p] of d.deliveredParts.entries()){
      if(p.index!==i||i>=a.parts.length||p.textHash!==hash(a.parts[i])||!id(p.messageId))throw new Error('Native recorded delivery conflict');refs.set(i,p.messageId);
    }
    for(const p of d.uncertain?.observedParts??[]){
      if(!Number.isSafeInteger(p.index)||p.index<0||p.index>=a.parts.length||!id(p.messageId)||refs.has(p.index)&&refs.get(p.index)!==p.messageId)throw new Error('Native observed delivery conflict');refs.set(p.index,p.messageId);
    }
    if(refs.size!==a.parts.length||new Set(refs.values()).size!==refs.size)return null;
    return {rowHash:hash(row),parts:a.parts.map((text,index)=>({index,messageId:refs.get(index),textHash:hash(text)}))};
  }
  function reconcilePublication(campaignId,source,{expectedRowHash,parts,check}){
    if(typeof check!=='function')throw new Error('Current native delivery proof required');
    db.exec('BEGIN IMMEDIATE');try{
      check();const row=read(campaignId,source),proof=recoveryParts(campaignId,source);
      if(!proof||proof.rowHash!==expectedRowHash||hash(proof.parts)!==hash(parts))throw new Error('All exact recorded publication responses required');
      const published={messageId:parts[0].messageId,messageIds:parts.map(p=>p.messageId)};
      db.prepare("UPDATE vk2_turns SET status='published',data=? WHERE campaign=? AND source=?").run(JSON.stringify({...row.data,deliveredParts:parts,published,reconciliation:{kind:'exact_discord_readback',rowHash:expectedRowHash}}),campaignId,source);
      check();db.exec('COMMIT');return 'published';
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  // Recovery is bounded, entitled, and never initiates publication.
  function pendingSharedMemory(campaign,recipients){
    if(!id(campaign)||!Array.isArray(recipients)||!recipients.length||recipients.length>32||!recipients.every(id)||new Set(recipients).size!==recipients.length)throw Error('Bounded shared memory audience required');
    return db.prepare("SELECT source FROM vk2_turns WHERE campaign=? AND status='published' AND source LIKE 'reaction-shared-source:%' AND json_extract(data,'$.sharedMemoryRef') IS NULL AND json_extract(data,'$.draft.nativeReactionReceipt.requestRef') IS NOT NULL AND NOT EXISTS(SELECT 1 FROM json_each(?) r WHERE r.value NOT IN (SELECT value FROM json_each(vk2_turns.data,'$.draft.audience.recipients'))) ORDER BY rowid LIMIT 32").all(campaign,JSON.stringify(recipients)).map(v=>v.source);
  }
  function acknowledgeSharedMemory(campaign,source,{ref,check}){
    if(!id(campaign)||!source.startsWith('reaction-shared-source:')||!id(ref)||!ref.startsWith('gm-statement:')||typeof check!=='function')throw Error('Exact shared memory acknowledgement required');
    db.exec('BEGIN IMMEDIATE');try{check();const row=read(campaign,source);
      if(row?.status!=='published'||!row.data?.draft?.nativeReactionReceipt||row.data.sharedMemoryRef&&row.data.sharedMemoryRef!==ref)throw Error('Shared memory publication not current');
      if(!row.data.sharedMemoryRef)db.prepare('UPDATE vk2_turns SET data=? WHERE campaign=? AND source=?').run(JSON.stringify({...row.data,sharedMemoryRef:ref}),campaign,source);
      check();db.exec('COMMIT');return ref;
    }catch(e){db.exec('ROLLBACK');throw e;}
  }
  return Object.freeze({pendingSharedMemory,acknowledgeSharedMemory,claim,saveDraft,saveReview,recentDrafts,recentPartySources,isLatestTurn,isImmediateSceneSuccessor,beginPublication,recordPublicationPart,finishPublication,markPublicationUncertain,recoveryParts,reconcilePublication,inspectNative:read,close:()=>db.close()});
}
