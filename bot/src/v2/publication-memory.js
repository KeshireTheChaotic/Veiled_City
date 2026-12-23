import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex'),bodyHash=v=>createHash('sha256').update(v).digest('hex');
/** Shared native delivery evidence. Not a grant to disclose or execute anything. */
export function readDeliveredNarrative(turnStore,campaign,source,{allowReadOnly=false}={}){
 const r=turnStore.inspectNative(campaign,source),d=r?.data,a=d?.authorization,p=d?.deliveredParts;
 if(r?.status!=='published'||hash(d?.draft)!==d?.fingerprint||d?.review?.fingerprint!==a?.reviewHash||hash(d?.review?.value)!==a?.reviewHash||d?.review?.value?.heldCount!==0||d?.review?.value?.candidateText!==a?.parts?.join('')||a?.authority!=='native_ai_gm'||a.kind!=='narrative'||!Array.isArray(a.parts)||!Array.isArray(p)||a.parts.length!==p.length||!p.length||p.some((v,i)=>v.index!==i||typeof v.messageId!=='string'||v.textHash!==hash(a.parts[i]))||a.textHash!==hash(a.parts.join(''))||a.sourceRef!==source||a.sourceRevision!==r.revision||d.published?.messageIds?.join(',')!==p.map(v=>v.messageId).join(','))throw new Error('Complete native delivered narrative required');
 if((d.draft.readOnlyFallback===true||d.draft.nativeTerminalReceipt)&&allowReadOnly!==true)throw Error('Read-only fallback is delivery history, not narrative authority');
 return {text:a.parts.join(''),audience:d.draft.audience,delivery:d.draft.delivery,revision:r.revision,receiptHash:hash([a,p,d.published]),...(d.draft.readOnlyFallback===true?{readOnlyFallback:true}:{}),...(d.draft.nativeTerminalReceipt?{terminalReceiptOnly:true}:{})};
}
/** A turn whose action stayed unresolved was still said at the table, so conversation remembers it.
 * It still grants no narrative, world or mechanical authority; terminal receipts stay excluded. */
function readRemembered(turnStore,campaign,source){
 const proof=readDeliveredNarrative(turnStore,campaign,source,{allowReadOnly:true});
 if(proof.terminalReceiptOnly)throw Error('Terminal receipt is not conversation');
 return proof;
}
/** Conversation remembers publication, not newly established world truth or NPC hearing. */
export function createPublicationMemory({turnStore,store,sourceRegistry,actionStore=null}){
 // Historical delivery evidence, not a fresh witness, player source or action grant.
 function sharedProof(c,source){
  const turn=turnStore.inspectNative(c,source),draft=turn?.data?.draft,n=draft?.nativeReactionReceipt,ref=n?.requestRef;
  if(typeof ref!=='string'||source!=='reaction-shared-source:'+hash([c,ref])||sourceRegistry.get(source)||!actionStore)throw Error('Exact shared reaction publication required');
  const proof=readDeliveredNarrative(turnStore,c,source),key='reaction-manifestation:'+hash(ref),candidate=store.proposal(c,key+':shared-candidate'),proposal=store.proposal(c,key),review=store.proposal(c,key+':review'),claim=store.proposal(c,key+':claim');
  const denied=()=>{throw Error('Exact delivered shared reaction lineage required');};
  const flags=v=>v?.visibility==='gm'&&v.executionAuthority===false&&v.publicationAuthority===false&&v.knowledgeAuthority===false&&v.reactionWitnessed===false;
  if(![candidate,proposal,review,claim].every(v=>flags(v)&&v.campaignId===c)||candidate.kind!=='native_reaction_shared_candidate'||candidate.status!=='candidate'||candidate.id!==key+':shared-candidate'||candidate.requestRef!==ref||proposal.id!==key||proposal.kind!=='native_reaction_manifestation'||proposal.status!=='private_proposal'||claim.id!==key+':claim'||claim.kind!==proposal.kind||claim.status!=='claimed'||review.id!==key+':review'||review.kind!=='native_reaction_manifestation_review'||review.status!=='private_review'||review.decision!=='approve')denied();
  const b=proposal.basis,v=proposal.value,event=actionStore.readReactionEventSight(c,ref),r=actionStore.readGroupReactionRollRequest(c,ref);
  if(!b||!event||!r||b.campaignId!==c||b.requestRef!==ref||b.sceneId!==r.sceneId||b.eventRef!==event.id||b.eventHash!==hash(event)||b.effectHash!==event.effectHash||proposal.basisHash!==hash(b)||claim.basisHash!==proposal.basisHash||hash(claim.basis)!==hash(b)||review.basisHash!==proposal.basisHash||review.proposalRef!==key||review.proposalHash!==hash(proposal)||candidate.basisHash!==proposal.basisHash||candidate.proposalRef!==key||candidate.proposalHash!==hash(proposal)||candidate.reviewRef!==review.id||candidate.reviewHash!==hash(review)||candidate.depictionHash!==b.depictionHash||candidate.textHash!==hash(proof.text)||v?.decision!=='propose'||v.manifestation!==proof.text||!Array.isArray(b.eligible)||!Array.isArray(v.observers)||!Array.isArray(review.witnessed)||!review.witnessed.length||new Set(review.witnessed).size!==review.witnessed.length||hash(candidate.witnessedObserverIndices)!==hash(review.witnessed))denied();
  const witnesses=review.witnessed.map(i=>{const contact=b.eligible[i];if(!Number.isSafeInteger(i)||!v.observers.includes(i)||!contact||!event.frame.contacts.some(e=>hash(e)===hash(contact)))denied();return {actorId:contact.observerActorId,recipientId:contact.recipientId};});
  const recipients=[r.ownerUserId,...witnesses.map(w=>w.recipientId)].sort(),actors=[r.actorId,...witnesses.map(w=>w.actorId)].sort();
  if(actors.some(a=>typeof a!=='string'||!a.length)||new Set(actors).size!==actors.length)denied();
  if(new Set(recipients).size!==recipients.length||hash(recipients)!==hash(candidate.recipientIds)||hash(recipients)!==hash(proof.audience.recipients)||proof.audience.campaign!==c||proof.audience.scene!==r.sceneId||proof.audience.source_ref!==source||proof.audience.revision!==proof.revision||candidate.sceneId!==r.sceneId||proof.delivery.mode!=='party'||proof.delivery.channelId!==candidate.channelId||Object.hasOwn(proof.delivery,'messageId')||proof.readOnlyFallback||draft.text!==proof.text||proof.text.length>600||hash(candidate)!==proof.revision||n.receiptHash!==proof.revision||n.audienceFingerprint!==candidate.audienceFingerprint||hash(draft.receiptDependencies)!==hash([{receiptRef:candidate.id,receiptHash:proof.revision}])||hash(draft.contextDependencies)!==hash([]))denied();
  const depiction=readDeliveredNarrative(turnStore,c,b.sourceRef),origin=sourceRegistry.get(b.sourceRef)?.event;
  if(!origin||origin.campaignId!==c||origin.userId!==r.ownerUserId||origin.actorId!==r.actorId||depiction.revision!==b.sourceRevision||depiction.receiptHash!==candidate.depictionHash||depiction.readOnlyFallback||depiction.delivery.mode!=='private'||depiction.delivery.channelId!==r.channelId||depiction.audience.scene!==r.sceneId||hash(depiction.audience.recipients)!==hash([r.ownerUserId])||depiction.text.split(/\n[\t ]*\n+/).filter(p=>p===proof.text).length!==1)denied();
  return {proof,candidate,actors};
 }
 function sharedRow(c,source){
  const {proof,candidate,actors}=sharedProof(c,source),id='gm-statement:'+hash([c,source,proof.revision,proof.receiptHash,0]);
  const origin={kind:'native_shared_reaction_statement',sourceRef:source,sourceRevision:proof.revision,receiptHash:proof.receiptHash,candidateRef:candidate.id,offset:0,end:proof.text.length};
  const metadata={status:'active',kind:'testimony',scope:'campaign',visibility:'recipients',disclosure:'observed',recipientIds:[...proof.audience.recipients],knownBy:[],sourceRefs:[],viewActorIds:actors,origin};
  return {id,metadata,text:proof.text};
 }
 function captureShared(c,source){
  const expected=sharedRow(c,source),check=()=>{if(hash(sharedRow(c,source))!==hash(expected))throw Error('Shared reaction memory lineage changed');};
  const row=store.append({campaignId:c,id:expected.id,expectedRevision:null,evidenceRef:expected.id,metadata:expected.metadata,body:expected.text},{check});
  turnStore.acknowledgeSharedMemory(c,source,{ref:expected.id,check(){check();if(hash(store.metadata(c,expected.id))!==hash(row)||!validateShared(row))throw Error('Exact retained shared reaction memory required');}});
  return [expected.id];
 }
 function validateShared(row){
  try{const expected=sharedRow(row.campaignId,row.origin.sourceRef);
   return row.id===expected.id&&row.evidenceRef===expected.id&&row.revision==='1'&&row.previousRevision===null&&Object.entries(expected.metadata).every(([k,v])=>hash(row[k])===hash(v))&&!Object.hasOwn(row,'worldAuthority')&&row.contentHash===bodyHash(expected.text)&&row.payloadHash===bodyHash(JSON.stringify([expected.id,null,expected.metadata,expected.text]))&&Object.keys(row).sort().join(',')===Object.keys({...expected.metadata,id:0,campaignId:0,revision:0,evidenceRef:0,previousRevision:0,contentHash:0,payloadHash:0}).sort().join(',');
  }catch{return false;}
 }
 function recoverShared(source){
  if(!actionStore)return [];
  const refs=[];
  for(const ref of turnStore.pendingSharedMemory(source.campaign,source.recipients)){try{refs.push(...captureShared(source.campaign,ref));}catch{/* invalid lineage remains held; ordinary recall remains available */}}
  return refs;
 }
 function capture(campaign,source){
  if(source.startsWith('reaction-shared-source:'))return captureShared(campaign,source);
  const proof=readRemembered(turnStore,campaign,source),event=sourceRegistry.get(source)?.event;if(!event||event.campaignId!==campaign)throw new Error('Published conversation source required');const refs=[];
  for(let offset=0;offset<proof.text.length;){let end=Math.min(offset+14000,proof.text.length);if(end<proof.text.length&&/[\uD800-\uDBFF]/.test(proof.text[end-1]))end--;const text=proof.text.slice(offset,end),id='gm-statement:'+hash([campaign,source,proof.revision,proof.receiptHash,offset]),origin={kind:'native_gm_statement',sourceRef:source,sourceRevision:proof.revision,receiptHash:proof.receiptHash,offset,end},metadata={status:'active',kind:'testimony',scope:'campaign',visibility:'recipients',disclosure:'observed',recipientIds:[...proof.audience.recipients],knownBy:[],sourceRefs:[],...(proof.delivery.mode==='private'?{viewActorIds:[event.actorId]}:{}),origin};
   store.append({campaignId:campaign,id,expectedRevision:null,evidenceRef:id,metadata,body:text},{check(){if(hash(readRemembered(turnStore,campaign,source))!==hash(proof))throw new Error('Delivered conversation changed');}});refs.push(id);offset=end;
  }return refs;
 }
 function validate(row){if(row?.origin?.kind==='native_shared_reaction_statement')return validateShared(row);try{const o=row.origin,proof=o&&readRemembered(turnStore,row.campaignId,o.sourceRef),event=o&&sourceRegistry.get(o.sourceRef)?.event;return o?.kind==='native_gm_statement'&&row.id==='gm-statement:'+hash([row.campaignId,o.sourceRef,o.sourceRevision,o.receiptHash,o.offset])&&Object.keys(o).sort().join(',')==='end,kind,offset,receiptHash,sourceRef,sourceRevision'&&proof.revision===o.sourceRevision&&proof.receiptHash===o.receiptHash&&event?.campaignId===row.campaignId&&Number.isSafeInteger(o.offset)&&Number.isSafeInteger(o.end)&&o.offset>=0&&o.end>o.offset&&o.end-o.offset<=14000&&o.end<=proof.text.length&&row.kind==='testimony'&&row.scope==='campaign'&&row.visibility==='recipients'&&row.disclosure==='observed'&&JSON.stringify(row.recipientIds)===JSON.stringify(proof.audience.recipients)&&row.knownBy.length===0&&row.sourceRefs.length===0&&JSON.stringify(row.viewActorIds??null)===JSON.stringify(proof.delivery.mode==='private'?[event.actorId]:null)&&row.contentHash===bodyHash(proof.text.slice(o.offset,o.end));}catch{return false;}}
 function entitled(row,source){return validate(row)&&row.campaignId===source.campaign&&source.recipients.every(id=>row.recipientIds.includes(id))&&(!row.viewActorIds||source.actors.some(id=>row.viewActorIds.includes(id)));}
 function describe(row,source){if(!entitled(row,source))throw new Error('Entitled published conversation required');return {kind:row.origin?.kind==='native_shared_reaction_statement'?'gm_reaction_statement':readRemembered(turnStore,row.campaignId,row.origin.sourceRef).readOnlyFallback?'gm_unresolved_statement':'gm_statement'};}
 return Object.freeze({capture,validate,entitled,describe,recoverShared});
}
