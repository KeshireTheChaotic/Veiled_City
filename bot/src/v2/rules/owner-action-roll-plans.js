import {createHash} from 'node:crypto';
import {createRollTermsReader} from './roll-terms.js';
import {createOrdinaryRollPreparation} from './ordinary-roll-preparation.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
/** Non-executable, immutable GM intent and prospective success effect.
 * Reuse native no-effect previews and the ordinary sheet/terms compiler.
 * Never create a roll request or arm entropy until a consequence route exists. */
export function createOwnerActionRollPlans({db,tx,rollStore,readPcLife,readNativeWindow,inspectDeliveredCondition,previewMovement,previewClear}){
 const read=(c,key)=>{const row=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key);return row?JSON.parse(row.data):null;};
 const key=(c,s)=>'owner-action-plan:'+hash([c,s]);
 function capture(input,o){
  o.check();
  if(!exact(input,'declaration,difficulty,effect,stakes,trait')||typeof input.declaration!=='string'||!input.declaration.trim()||!Number.isSafeInteger(input.difficulty)||input.difficulty<1||input.difficulty>100||typeof input.stakes!=='string'||!input.stakes.trim()||input.stakes.length>2000||!['Agility','Strength','Finesse','Instinct','Presence','Knowledge'].includes(input.trait)||!exact(input.effect,'kind,request')||!['movement','condition_recovery'].includes(input.effect.kind))throw Error('Closed owner Action Roll plan required');
  const r=input.effect.request;
  if(r?.resolution!=='requires_roll'||![r.campaignId,r.actorId,r.sourceRef,r.sourceRevision].every(id))throw Error('Exact prospective rolled owner effect required');
  const c=r.campaignId,a=r.actorId,source=o.sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision),q=input.declaration;
  if(source.text.indexOf(q)<0||source.text.indexOf(q)!==source.text.lastIndexOf(q))throw Error('Exact current declaration evidence required');
  const preview=(input.effect.kind==='movement'?previewMovement:previewClear)(r,o);
  if(preview?.status!=='preview'||preview.effectsCommitted!==false)throw Error('Uncommitted prospective effect required');
  const legacy=o.readHistoricalPcConditionWindow(c,a),native=readNativeWindow(c,a);
  if(legacy?.complete!==true||legacy.family!=='pc_native_condition'||!Array.isArray(legacy.conditions)||native?.complete!==true||native.family!=='native_pc_reaction_condition'||!Array.isArray(native.conditions))throw Error('Complete owner condition terms required');
  // Current scoped untargeted base-trait actions have no compulsory odds
  // from Vulnerable or a movement cap. Unknown active legacy/native
  // conditions and optional modifiers remain unqualified, not ignored.
  if(legacy.conditions.some(v=>v.status==='active')||native.conditions.some(v=>v.status==='active'&&!['Vulnerable','Movement Limited'].includes(v.condition)&&!v.maxMovement))throw Error('Unsupported active condition for base-trait action plan');
  if(input.effect.kind==='condition_recovery'){const condition=native.conditions.find(v=>v.id===r.conditionRef);if(!condition||inspectDeliveredCondition(c,condition.requestRef,"outcome",o)?.row?.status!=='delivered')throw Error('Delivered owner condition required before a recovery roll plan');}
  const life=readPcLife(c,a),planRef=key(c,source.id);
  const adjudication={id:planRef,revision:'1',campaignId:c,sceneId:r.sceneId,actorId:a,sourceRef:source.id,sourceRevision:source.revision,status:'accepted',difficulty:input.difficulty,stakes:input.stakes,trait:input.trait,modifierRefs:[]};
  const termReader=createRollTermsReader({readActorSnapshot:o.readActorSnapshot,readMandatoryRefs:()=>[],inspectModifier(){throw Error('No qualified optional modifier for this action plan');}});
  const preparation=createOrdinaryRollPreparation({sourceAuthority:o.sourceAuthority,readAdjudication:(campaign,ref)=>campaign===c&&ref===planRef?adjudication:null,readActor:o.readActor,rollStore,termReader});
  const terms=preparation.previewRequest(source,a,{adjudication_ref:planRef});
  return {id:planRef,kind:'native_owner_action_roll_plan',campaignId:c,sceneId:r.sceneId,actorId:a,ownerUserId:source.principal,input:structuredClone(input),inputHash:hash(input),adjudication,prospectiveRequest:terms,effectPreviewHash:hash(preview),conditionHash:hash([legacy,native]),lifeHash:hash(life),status:'planned',executionAuthority:false,effectsCommitted:false,publicationAuthority:false};
 }
 function inspect(input,o){
  const first=capture(input,o);
  if(hash(capture(input,o))!==hash(first))throw Error('Owner Action Roll plan terms changed');
  return first;
 }
 function execute(input,o,preview=false){
  const first=inspect(input,o),signature=hash(first),check=()=>{if(hash(inspect(input,o))!==signature)throw Error('Owner Action Roll plan changed');};
  return tx(check,()=>{
   const previous=read(first.campaignId,first.id);
   if(previous&&hash(previous)!==signature)throw Error('Immutable owner Action Roll plan conflict');
   if(preview)return {...first,status:'preview'};
   if(!previous)db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(first.campaignId,first.id,JSON.stringify(first));
   return previous??first;
  });
 }
 function readPlan(c,source){
  if(![c,source].every(id))throw Error('Exact owner Action Roll plan source required');
  const row=read(c,key(c,source));
  if(row&&(row.id!==key(c,source)||row.kind!=='native_owner_action_roll_plan'||row.campaignId!==c||row.input?.effect?.request?.sourceRef!==source||row.inputHash!==hash(row.input)||row.status!=='planned'||row.executionAuthority!==false||row.effectsCommitted!==false||row.publicationAuthority!==false))throw Error('Owner Action Roll plan history requires reconciliation');
  return row;
 }
 return Object.freeze({previewNativeOwnerActionRollPlan:(r,o)=>execute(r,o,true),prepareNativeOwnerActionRollPlan:(r,o)=>execute(r,o),readNativeOwnerActionRollPlan:readPlan,inspectNativeOwnerActionRollPlan(c,source,o){const row=readPlan(c,source);if(!row||hash(inspect(row.input,o))!==hash(row))throw Error('Current native owner Action Roll plan required');return row;}});
}
