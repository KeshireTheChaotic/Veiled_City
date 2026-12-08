// Rule reference (native audit):
// SRD 2.0 p. 53: Blaze of Glory, Avoid Death, Risk It All
// p. 50: final HP. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md section 9: owner-private choice and lifecycle.
import {createHash} from 'node:crypto';
import {createBlazeCosts} from './blaze-costs.js';
import {inspectOwnerReceiptSource} from './owner-receipt-source.js';
const decode=row=>row?JSON.parse(row.data):null;
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const decisionGrants=new WeakMap();
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
/** Native GM adjudication and no-dice Critical only. No effect/consent grant and
 * no final death without a separately verified terminal action.
 */
export function createBlazeOfGlory({db,tx,readPcLife,rawOutcome,deathEvent,damageEvent,afterDeathResolved=()=>{}}){
  function ownerBinding(c,a,{sourceAuthority,readActorSnapshot,readOwnerAction,actionRef},terminal=false){
    if(typeof sourceAuthority?.inspectReference!=='function'||[readActorSnapshot,readOwnerAction].some(f=>typeof f!=='function')||!id(actionRef))throw new Error('Native owner action and current source readers required');
    const initial=rawOutcome(c,a),choice=deathEvent(c,a,'choice'),review=deathEvent(c,a,'review'),cause=damageEvent(c,a),e=choice?.evidence;
    if(initial?.move!=='blaze_of_glory'||initial.result!=='blaze_pending'||initial.status!=='awaiting_final_action'||initial.choiceHash!==hash(choice)||!e||!review)throw new Error('Saved owner Blaze choice awaiting final action required');
    if(!initial.actorAfter)throw new Error('Saved native Blaze frame requires reviewed migration');
    const actor=readActorSnapshot(c,e.actorId),state=readPcLife(c,e.actorId);
    if(actor?.actorId!==e.actorId||actor.ownerUserId!==e.ownerUserId||actor.controlRevision!==e.controlRevision||!terminal&&(hash(actor)!==hash(initial.actorAfter)||hash(state)!==hash(initial.after)))throw new Error('Current native Blaze actor snapshot required');
    const receiptOnly=terminal&&Boolean(deathEvent(c,a,'blaze-final')),scope={campaignId:c,sceneId:e.sceneId,actorId:e.actorId,ownerUserId:e.ownerUserId};
    // The committed death choice is historical evidence, not a renewed
    // action grant. Only the new independently declared final action must
    // retain live control authority before terminal completion.
    inspectOwnerReceiptSource(sourceAuthority,cause.attack,scope);
    for(const source of [review.evidence,e])inspectOwnerReceiptSource(sourceAuthority,source,scope,{privateAudience:true});
    const actual=structuredClone(readOwnerAction(c,actionRef));
    if(!actual||!(terminal?['accepted','resolved']:['accepted']).includes(actual.status))throw new Error('Current native final action stage required');
    const raw={...actual,status:'accepted'};
    if(!raw||Object.keys(raw).sort().join(',')!==(Object.hasOwn(raw,'declaration')?'actorId,campaignId,controlRevision,declaration,id,kind,ownerUserId,parametersHash,revision,sceneId,sourceRef,sourceRevision,status':'actorId,campaignId,controlRevision,id,kind,ownerUserId,parametersHash,revision,sceneId,sourceRef,sourceRevision,status')||!Object.entries(raw).every(([k,v])=>k==='declaration'?raw.kind==='ordinary_action'&&typeof v==='string'&&!!v.trim()&&v.length<=16000:id(v))||raw.id!==actionRef||raw.campaignId!==c||raw.sceneId!==e.sceneId||raw.actorId!==e.actorId||raw.ownerUserId!==e.ownerUserId||raw.controlRevision!==e.controlRevision||raw.status!=='accepted'||!['ordinary_action','pvp_attack'].includes(raw.kind)||!/^[a-f0-9]{64}$/.test(raw.parametersHash))throw new Error('Exact independently owner-authored native final action required');
    if(receiptOnly)inspectOwnerReceiptSource(sourceAuthority,raw,scope);
    else{const p=sourceAuthority.inspectReference(raw.sourceRef,raw.sourceRevision);if(p.campaign!==c||p.scene!==e.sceneId||p.principal!==e.ownerUserId||!p.actors.includes(e.actorId)||Object.hasOwn(raw,'declaration')&&(typeof p.text!=='string'||!p.text.includes(raw.declaration)||p.text.indexOf(raw.declaration)!==p.text.lastIndexOf(raw.declaration)||raw.parametersHash!==hash(['blaze_final_action',raw.sourceRef,raw.sourceRevision,raw.declaration])))throw new Error('Final action must retain its actual owner source');}
    return {campaignId:c,sceneId:e.sceneId,requestRef:initial.requestRef,actorId:e.actorId,ownerUserId:e.ownerUserId,controlRevision:e.controlRevision,outcomeHash:hash(initial),actorSnapshotHash:hash(initial.actorAfter),stateHash:hash(initial.after),action:raw};
  }
  function binding(c,a,options,terminal=false){
    if(typeof options.inspectGmApproval!=='function'||!id(options.approvalRef))throw new Error('Native GM decision reader required');
    const b=ownerBinding(c,a,options,terminal),proof=options.inspectGmApproval(c,options.approvalRef),approval=structuredClone(proof),human=approval?.kind==='human_gm_blaze_approval'&&id(approval.reviewerUserId),autonomous=approval?.kind==='native_ai_gm_blaze_approval'&&approval.adjudicatorId==='veilkeeper'&&decisionGrants.get(proof)?.()===true;
    if(approval?.id!==options.approvalRef||!human&&!autonomous||approval.status!=='approved'||approval.campaignId!==c||approval.sceneId!==b.sceneId||approval.requestRef!==b.requestRef||approval.actionRef!==b.action.id||approval.actionRevision!==b.action.revision||approval.actionHash!==hash(b.action)||approval.outcomeHash!==b.outcomeHash||!['revision','rulingRef','rulingRevision','sourceRef','sourceRevision'].every(k=>id(approval[k])))throw new Error('Authenticated native GM approval of the exact final action required');
    return {...b,gmApproval:approval};
  }
  const aiDecision=(c,a)=>decode(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,'incoming-death-blaze-gm-decision:'+a));
  function adjudicate(c,a,options){return tx(options.check,()=>{
    if(typeof options.inspectFinalActionPlan!=='function'||deathEvent(c,a,'blaze-final'))throw new Error('Current native final-action mechanics plan required');
    const b=ownerBinding(c,a,options),plan=structuredClone(options.inspectFinalActionPlan(c,b.action.id));
    if(!plan||Object.keys(plan).sort().join(',')!=='actionHash,actionRef,actionRevision,actorId,campaignId,controlRevision,id,kind,outcomeHash,ownerUserId,revision,ruleRef,ruleRevision,sceneId,sourceRef,sourceRevision,status'||!Object.values(plan).every(id)||plan.kind!=='native_blaze_final_action_plan'||plan.status!=='ready'||plan.campaignId!==c||plan.sceneId!==b.sceneId||plan.actorId!==b.actorId||plan.ownerUserId!==b.ownerUserId||plan.controlRevision!==b.controlRevision||plan.actionRef!==b.action.id||plan.actionRevision!==b.action.revision||plan.actionHash!==hash(b.action)||plan.outcomeHash!==b.outcomeHash||plan.sourceRef!==b.action.sourceRef||plan.sourceRevision!==b.action.sourceRevision)throw new Error('Exact source-backed native final-action plan required');
    const body={id:'ai-blaze:'+hash([c,a,b.action.id,b.action.revision]),revision:'1',kind:'native_ai_gm_blaze_approval',status:'approved',campaignId:c,sceneId:b.sceneId,requestRef:b.requestRef,actionRef:b.action.id,actionRevision:b.action.revision,actionHash:hash(b.action),outcomeHash:b.outcomeHash,adjudicatorId:'veilkeeper',rulingRef:plan.ruleRef,rulingRevision:plan.ruleRevision,sourceRef:b.action.sourceRef,sourceRevision:b.action.sourceRevision,planRef:plan.id,planRevision:plan.revision,planHash:hash(plan)};
    const row={id:'incoming-death-blaze-gm-decision:'+a,kind:'native_blaze_gm_decision',campaignId:c,attackRef:a,body,bodyHash:hash(body),plan};
    const old=aiDecision(c,a);if(old){if(hash(old)!==hash(row))throw new Error('Immutable AI-GM final-action decision conflict');return structuredClone(body);}
    if(hash(ownerBinding(c,a,options))!==hash(b)||hash(options.inspectFinalActionPlan(c,b.action.id))!==hash(plan))throw new Error('Native final-action plan changed during adjudication');
    db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,row.id,JSON.stringify(row));return structuredClone(body);
  });}
  function inspectAdjudication(c,a){
    const row=aiDecision(c,a);if(!row||row.kind!=='native_blaze_gm_decision'||row.campaignId!==c||row.attackRef!==a||row.id!=='incoming-death-blaze-gm-decision:'+a||row.bodyHash!==hash(row.body)||row.body?.kind!=='native_ai_gm_blaze_approval'||row.body.status!=='approved'||row.body.planHash!==hash(row.plan))throw new Error('Stored native AI-GM final-action decision required');
    const token=Object.freeze(structuredClone(row.body));decisionGrants.set(token,()=>hash(aiDecision(c,a))===hash(row));return token;
  }
  function approve(c,a,options){return tx(options.check,()=>{
    if(deathEvent(c,a,'blaze-final'))throw new Error('Blaze final action already consumed');
    const b=binding(c,a,options),prior=deathEvent(c,a,'blaze-approval');
    if(prior){if(prior.id!==`incoming-death-blaze-approval:${a}`||prior.status!=='approved'||!prior.binding||hash(prior.binding)!==hash(b))throw new Error('One immutable Blaze final action only');return prior;}
    if(hash(binding(c,a,options))!==hash(b))throw new Error('Blaze approval authority changed');
    const row={id:`incoming-death-blaze-approval:${a}`,status:'approved',binding:b,effectsCommitted:false};db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,row.id,JSON.stringify(row));return row;
  });}
  function critical(c,a,options){return tx(options.check,()=>{
    if(deathEvent(c,a,'blaze-final'))throw new Error('Blaze final action already consumed');
    const approved=deathEvent(c,a,'blaze-approval');if(!approved)throw new Error('Saved native Blaze approval required');
    const b=binding(c,a,{...options,actionRef:approved.binding.action.id,approvalRef:approved.binding.gmApproval.id});if(hash(b)!==hash(approved.binding))throw new Error('Frozen Blaze approval changed');
    const row={id:`incoming-death-blaze-critical:${a}`,family:'blaze_auto_critical',rule:'srd_blaze_of_glory',duality:'Critical',total:null,campaignId:c,sceneId:b.sceneId,actorId:b.actorId,ownerUserId:b.ownerUserId,actionRef:b.action.id,actionRevision:b.action.revision,actionHash:hash(b.action),approvalRef:approved.id,approvalHash:hash(approved),effectsCommitted:false};
    const prior=deathEvent(c,a,'blaze-critical');if(prior){if(hash(prior)!==hash(row))throw new Error('Exact saved native Blaze Critical required');return prior;}
    if(hash(binding(c,a,{...options,actionRef:b.action.id,approvalRef:b.gmApproval.id}))!==hash(b))throw new Error('Blaze Critical authority changed');
    db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,row.id,JSON.stringify(row));return row;
  });}
  function complete(c,a,options){return tx(options.check,()=>{
    const approved=deathEvent(c,a,'blaze-approval'),critical=deathEvent(c,a,'blaze-critical'),initial=rawOutcome(c,a);
    if(!approved||!critical||typeof options.inspectTerminalAction!=='function')throw new Error('Saved approved Blaze Critical and native terminal verifier required');
    const b=binding(c,a,{...options,actionRef:approved.binding.action.id,approvalRef:approved.binding.gmApproval.id},true);
    if(hash(b)!==hash(approved.binding)||critical.family!=='blaze_auto_critical'||critical.rule!=='srd_blaze_of_glory'||critical.duality!=='Critical'||critical.total!==null||critical.approvalRef!==approved.id||critical.approvalHash!==hash(approved)||critical.actionRef!==b.action.id||critical.actionHash!==hash(b.action)||['hope','fear','faces'].some(k=>Object.hasOwn(critical,k)))throw new Error('Exact frozen native Blaze Critical required');
    const proof=structuredClone(options.inspectTerminalAction(c,b.action.id));
    if(!proof||Object.keys(proof).sort().join(',')!=='actionHash,actionRef,actionRevision,actorAfterHash,actorId,approvalHash,approvalRef,campaignId,consentReceiptHash,consentReceiptRef,controlRevision,criticalHash,criticalRef,effectHash,effectRef,id,kind,ownerUserId,receiptHash,receiptRef,revision,sceneId,stateAfterHash,status'
      ||!['id','revision','receiptRef'].every(k=>id(proof[k]))||!['receiptHash','actorAfterHash','stateAfterHash'].every(k=>typeof proof[k]==='string'&&/^[a-f0-9]{64}$/.test(proof[k]))||proof.campaignId!==c||proof.sceneId!==b.sceneId||proof.actorId!==b.actorId||proof.ownerUserId!==b.ownerUserId||proof.controlRevision!==b.controlRevision||proof.actionRef!==b.action.id||proof.actionRevision!==b.action.revision||proof.actionHash!==hash(b.action)||proof.approvalRef!==approved.id||proof.approvalHash!==hash(approved)||proof.criticalRef!==critical.id||proof.criticalHash!==hash(critical)||proof.kind!==b.action.kind
      ||(proof.kind==='ordinary_action'?proof.status!=='resolved'||proof.consentReceiptRef!==null||proof.consentReceiptHash!==null:!['resolved','damage_applied'].includes(proof.status)||!id(proof.consentReceiptRef)||typeof proof.consentReceiptHash!=='string'||!/^[a-f0-9]{64}$/.test(proof.consentReceiptHash)||!id(proof.effectRef)||typeof proof.effectHash!=='string'||!/^[a-f0-9]{64}$/.test(proof.effectHash)))throw new Error('Verified exact terminal final action and protected consent/effect evidence required');
    if(!(proof.effectRef===null&&proof.effectHash===null||id(proof.effectRef)&&typeof proof.effectHash==='string'&&/^[a-f0-9]{64}$/.test(proof.effectHash))||proof.kind==='ordinary_action'&&options.readOwnerAction(c,b.action.id)?.status!=='resolved')throw new Error('Actual resolved native final action required');
    const prior=deathEvent(c,a,'blaze-final');if(prior){if(hash(prior.proof)!==hash(proof)||prior.approvalHash!==hash(approved))throw new Error('Blaze final completion replay conflict');return prior;}
    const before=readPcLife(c,b.actorId),actor=structuredClone(options.readActorSnapshot(c,b.actorId));
    if(!before||before.life.ownerUserId!==b.ownerUserId||before.life.controlRevision!==b.controlRevision||before.life.deathState?.request!==initial.requestRef||before.life.deathState.status!=='blaze_pending'||hash(before)!==proof.stateAfterHash||hash(actor)!==proof.actorAfterHash)throw new Error('Current verified post-final-action state required');
    const life={...before.life,status:'dead',deathState:{...before.life.deathState,status:'dead'},revision:before.life.revision+1},after={...before,life},actorAfter={...actor,status:'dead',data:{...actor.data,death_state:life.deathState}};
    const receipt={id:`incoming-death-blaze-final:${a}`,outcomeHash:hash(initial),approvalRef:approved.id,approvalHash:hash(approved),proof,before,after,actorAfter,effectsCommitted:true};
    if(hash(options.inspectTerminalAction(c,b.action.id))!==hash(proof)||hash(options.readActorSnapshot(c,b.actorId))!==hash(actor)||hash(binding(c,a,{...options,actionRef:b.action.id,approvalRef:b.gmApproval.id},true))!==hash(b))throw new Error('Blaze terminal authority changed');
    db.prepare('UPDATE vk3_pc_life SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(life),c,b.actorId);db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,receipt.id,JSON.stringify(receipt));afterDeathResolved(c,a);return receipt;
  });}
  function approvalView(c,a){const approved=deathEvent(c,a,'blaze-approval'),final=deathEvent(c,a,'blaze-final');if(!final)return approved;if(!approved||final.approvalHash!==hash(approved)||final.effectsCommitted!==true)throw new Error('Exact consumed native Blaze approval required');return {...approved,status:'consumed',completionRef:final.id};}
  const costs=createBlazeCosts({db,tx,readPcLife,rawOutcome,deathEvent,binding});
  return Object.freeze({...costs,adjudicateIncomingBlaze:adjudicate,inspectIncomingBlazeAdjudication:inspectAdjudication,approveIncomingBlaze:approve,createIncomingBlazeCritical:critical,completeIncomingBlaze:complete,readIncomingBlazeApproval:approvalView,readIncomingBlazeCritical:(c,a)=>deathEvent(c,a,'blaze-critical')});
}
