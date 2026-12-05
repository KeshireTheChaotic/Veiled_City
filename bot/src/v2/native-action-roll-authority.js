// Rule reference (native audit):
// SRD 2.0 pp. 47-49: action/reaction roll procedure, Duality, modifiers, Hope/Fear
// pp. 86-90: GM rolls and Difficulty. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 7: owner control and dice integrity.
import {createHash} from 'node:crypto';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const kind='ordinary_roll.settle',prefix='action-roll:';
const id=value=>typeof value==='string'&&value.length>0&&value.length<=256;
/** Native adapter for one fixed mechanical family, behind action_propose and
 * state_inspect. No faces, resource amounts or arbitrary patches are parameters.
 * Default root does not install this adapter until full R3 readiness qualifies. */
export function createNativeActionRollAuthority({sourceAuthority,readActor,actionStore,ownerInspector,rollStore,readEncounter,readReadyActions=()=>[]}){
 if(['revalidate','inspectReference'].some(k=>typeof sourceAuthority?.[k]!=='function')||typeof readActor!=='function'||['commitActionRoll','previewActionRoll','readActionRollSettlement','read','readPcLife'].some(k=>typeof actionStore?.[k]!=='function')||typeof ownerInspector?.inspect!=='function'||typeof rollStore?.readResultForRequest!=='function'||typeof readEncounter!=='function'||typeof readReadyActions!=='function')throw new TypeError('Complete native action-roll authority required');
 const options={sourceAuthority,ownerInspector,rollStore,readEncounter,check(){}};
 function privateSource(source){if(sourceAuthority.revalidate(source)!==true||source.recipients.length!==1||source.recipients[0]!==source.principal)throw new Error('Current owner-private roll source required');}
 function owner(source,ref,actorRef=null){
  privateSource(source);if(!id(ref))throw new Error('Native roll action reference required');
  const action=actionStore.read(source.campaign,ref),actor=action&&readActor(source.campaign,action.actorId);
  if(action?.kind!=='ordinary_roll'||action.campaignId!==source.campaign||action.sceneId!==source.scene||action.ownerUserId!==source.principal||!source.actors.includes(action.actorId)||actorRef!==null&&actorRef!==action.actorId||actor?.id!==action.actorId||actor.kind!=='pc'||actor.status!=='active'||actor.campaignId!==source.campaign||actor.sceneId!==source.scene||actor.ownerUserId!==source.principal||actor.controllerUserId!==source.principal||actor.controlRole!=='owner')throw new Error('Current native roll ownership required');
  const original=sourceAuthority.inspectReference(action.sourceRef,action.sourceRevision);
  if(original.campaign!==source.campaign||original.scene!==source.scene||original.principal!==source.principal||!original.actors.includes(action.actorId))throw new Error('Exact native original roll source required');
  return action;
 }
 function requestFor(source,action,rollRef){
  const prior=actionStore.readActionRollSettlement(source.campaign,action.id),state=actionStore.readPcLife(source.campaign,action.actorId);
  if(!state)throw new Error('Current native roll resources required');
  return prior?.request??{campaignId:source.campaign,requestRef:action.id,rollRef,expectedActionRevision:action.revision,expectedHopeRevision:state.hope.revision,expectedLifeRevision:state.life.revision};
 }
 function inspect(source,ref){
  privateSource(source);if(!id(ref)||!ref.startsWith(prefix))throw new Error('Native roll receipt namespace required');
  const action=owner(source,ref.slice(prefix.length)),receipt=actionStore.readActionRollSettlement(source.campaign,action.id);
  if(receipt?.id!==ref||receipt.kind!=='action_roll_metacurrency'||receipt.effectsCommitted!==true||receipt.consequencesCommitted!==false||receipt.request.requestRef!==action.id||receipt.actionAfter.actorId!==action.actorId||receipt.actionAfter.ownerUserId!==source.principal||receipt.actionAfter.sourceRef!==action.sourceRef||receipt.actionAfter.sourceRevision!==action.sourceRevision)throw new Error('Exact committed native roll receipt required');
  const original=sourceAuthority.inspectReference(action.sourceRef,action.sourceRevision),result=ownerInspector.inspect(original,{requestRef:action.id,rollRef:receipt.request.rollRef});
  if(hash(result)!==hash(receipt.evidence.result))throw new Error('Native roll receipt evidence changed');
  const before=receipt.before,after=receipt.after,pool=receipt.fear;
  if(!before?.hope||!before.life?.stress||!after||!pool||[before.hope,before.life,before.defenses].some(row=>row.actorId!==action.actorId||row.ownerUserId!==source.principal||row.campaignId!==source.campaign)||!Number.isSafeInteger(before.hope.hope)||!Number.isSafeInteger(before.hope.cap)||before.hope.cap<1||before.hope.cap>6||before.hope.hope<0||before.hope.hope>before.hope.cap||![before.hope.revision,before.life.revision,before.life.stress.max].every(v=>Number.isSafeInteger(v)&&v>=1)||before.life.status!=='active'||before.life.deathState!==null||!Number.isSafeInteger(before.life.stress.current)||before.life.stress.current<0||before.life.stress.current>before.life.stress.max||!Number.isSafeInteger(pool.before)||pool.before<0||pool.before>12)throw new Error('Verified native roll resource frame required');
  const hopeGain=result.duality==='Fear'?0:Math.min(1,before.hope.cap-before.hope.hope),stressCleared=result.duality==='Critical'?Math.min(1,before.life.stress.current):0,fearGain=result.duality==='Fear'?Math.min(1,12-pool.before):0;
  const expectedHope={...before.hope,hope:before.hope.hope+hopeGain,revision:before.hope.revision+Number(hopeGain>0)},expectedLife={...before.life,stress:{...before.life.stress,current:before.life.stress.current-stressCleared},revision:before.life.revision+Number(stressCleared>0)};
  if(hash(receipt.effects)!==hash({hopeGain,stressCleared,fearGain})||hash(after.hope)!==hash(expectedHope)||hash(after.life)!==hash(expectedLife)||hash(after.defenses)!==hash(before.defenses)||pool.after!==pool.before+fearGain||hash(receipt.actionAfter)!==hash(action)||action.status!=='awaiting_consequence'||action.effectsCommitted!==true||action.revision!==receipt.request.expectedActionRevision+1)throw new Error('Exact native roll settlement arithmetic required');
  const effects=[];
  for(const [field,resource,change]of [['hopeGain','hope','resource_gained'],['fearGain','fear','resource_gained'],['stressCleared','stress','resource_cleared']]){const amount=receipt.effects[field];if(!Number.isSafeInteger(amount)||amount<0||amount>1)throw new Error('Fixed native metacurrency effect required');if(amount)effects.push({kind:change,resource,amount});}
  owner(source,action.id);
  return Object.freeze({receipt_ref:ref,receipt_hash:hash(receipt),status:'awaiting_consequence',operation:'ordinary_action_roll',actor_ref:action.actorId,source_ref:action.sourceRef,source_revision:action.sourceRevision,effects_committed:true,consequences_committed:false,disclosure:Object.freeze({recipient_ids:Object.freeze([source.principal]),npc_knowledge:false}),effects:Object.freeze(effects.map(Object.freeze)),roll:Object.freeze({hope:result.hope,fear:result.fear,total:result.total,duality:result.duality,difficulty:result.difficulty,check_succeeded:result.success})});
 }
 function propose(source,input){
  const p=input?.action?.parameters;if(input?.source_ref!==source.id||input.action?.kind!==kind||!p||Object.keys(p).sort().join(',')!=='request_ref,roll_ref'||![p.request_ref,p.roll_ref].every(id))throw new Error('Closed native roll references required');
  const action=owner(source,p.request_ref,input.actor_ref),request=requestFor(source,action,p.roll_ref);
  if(request.rollRef!==p.roll_ref)throw new Error('Immutable native roll reference required');
  actionStore.commitActionRoll(request,{...options,check(){owner(source,action.id,input.actor_ref);}});
  return inspect(source,prefix+action.id);
 }
 function context(source){
  if(sourceAuthority.revalidate(source)!==true)throw new Error('Current native source required');
  if(source.recipients.length!==1||source.recipients[0]!==source.principal)return {status:'available',operations:[],effects_committed:false};
  const rows=readReadyActions(source);if(!Array.isArray(rows)||rows.length>16)throw new Error('Bounded native roll discovery required');const operations=[];
  for(const row of rows){const action=owner(source,row.id);if(action.status!=='ready_to_resolve')continue;const roll=rollStore.readResultForRequest(source.campaign,action.id);if(!roll)continue;
   actionStore.previewActionRoll(requestFor(source,action,roll.id),{...options,check(){owner(source,action.id);}});
   operations.push({source_ref:source.id,actor_ref:action.actorId,action:{kind,parameters:{request_ref:action.id,roll_ref:roll.id}}});
  }
  return Object.freeze({status:'available',operations:Object.freeze(operations),effects_committed:false});
 }
 return Object.freeze({supports:name=>name===kind,describe:()=>[{kind,version:'1'}],propose,inspect,context});
}
