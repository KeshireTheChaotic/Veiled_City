// Rule reference (native audit):
// Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 2, 6, 7: control, attendance, knowledge and resource authority
// ENGINE/PERSISTENCE_SCHEMA.md: Save rule and Never cross the firewall. Infrastructure delegates specific mechanics
// no independent SRD rule asserted.
/** Code-owned dispatch composition. Rule families register internally; the AI
 * still receives only the four generic capabilities from the existing kernel. */
export function createNativeActionDispatcher({sourceAuthority,authorities}){
 if(typeof sourceAuthority?.revalidate!=='function'||!Array.isArray(authorities)||!authorities.length)throw new TypeError('Native source authority and rule-family registry required');
 const operations=new Map(),routes=[],handlers=new Set();let fallback=null;
 for(const {authority,receiptPrefix=null}of authorities){
  if(!authority||['inspect','describe'].some(k=>typeof authority[k]!=='function'))throw new TypeError('Complete native rule-family authority required');
  if(receiptPrefix===null){if(fallback)throw new Error('One native receipt fallback only');fallback=authority;}
  else{if(typeof receiptPrefix!=='string'||!receiptPrefix||receiptPrefix.length>128||routes.some(r=>r.prefix===receiptPrefix))throw new Error('Unique native receipt namespace required');routes.push({prefix:receiptPrefix,authority});}
  const rules=authority.describe();if(!Array.isArray(rules))throw new Error('Native rule definitions required');
  if(rules.length&&['supports','propose'].some(k=>typeof authority[k]!=='function'))throw new TypeError('Complete native action handler required');
  for(const rule of rules){if(!rule||Object.keys(rule).sort().join(',')!=='kind,version'||typeof rule.kind!=='string'||!rule.kind||typeof rule.version!=='string'||!rule.version||!authority.supports(rule.kind)||operations.has(rule.kind))throw new Error('Unique supported versioned native operations required');operations.set(rule.kind,{authority,version:rule.version});}
  handlers.add(authority);
 }
 routes.sort((a,b)=>b.prefix.length-a.prefix.length);
 const current=source=>{if(sourceAuthority.revalidate(source)!==true)throw new Error('Native action dispatch source changed');};
 const sync=value=>{if(value&&typeof value.then==='function'){Promise.resolve(value).catch(()=>{});throw new Error('Synchronous native action handler required');}return value;};
 function handlerFor(ref){if(typeof ref!=='string'||!ref||ref.length>256)throw new Error('Native receipt reference required');return routes.find(r=>ref.startsWith(r.prefix))?.authority??fallback;}
 function inspect(source,ref){current(source);const handler=handlerFor(ref);if(!handler)throw new Error('Native receipt namespace unavailable');const result=sync(handler.inspect(source,ref));current(source);return result;}
 function propose(source,input){current(source);if(input?.source_ref!==source.id||!source.actors.includes(input.actor_ref))throw new Error('Native source and actor binding required');const handler=operations.get(input.action?.kind)?.authority;if(!handler)throw new Error('Unknown native action operation');const result=sync(handler.propose(source,structuredClone(input)));current(source);return result;}
 // Only native intent adjudication may call this terminal transition. The
 // ordinary dispatcher and model capabilities keep their live post-check.
 function commitTerminal(source,input){
  current(source);
  const actor=source.actors?.[0],scope={campaignId:source.campaign,sceneId:source.scene,actorId:actor,ownerUserId:source.principal};
  if(input?.action?.kind!=='blaze.final_action'||input.source_ref!==source.id||source.actors.length!==1||input.actor_ref!==actor||source.recipients?.length!==1||source.recipients[0]!==source.principal||typeof sourceAuthority.inspectReceiptSource!=='function')throw Error('Exact private terminal action required');
  const handler=operations.get(input.action.kind)?.authority;
  if(!handler)throw Error('Native terminal operation unavailable');
  const receipt=sync(handler.propose(source,structuredClone(input)));
  const history=sourceAuthority.inspectReceiptSource(source.id,source.revision,scope);
  if(sourceAuthority.revalidate(source)||history?.purpose!=='owner_receipt_read'||history.sourceRef!==source.id||history.sourceRevision!==source.revision||Object.keys(scope).some(k=>history[k]!==scope[k])||history.recipientIds?.length!==1||history.recipientIds[0]!==source.principal||receipt?.operation!=='blaze_final_action'||receipt.effects_committed!==true||receipt.source_ref!==source.id||receipt.source_revision!==source.revision||receipt.actor_ref!==actor||typeof receipt.receipt_ref!=='string'||!receipt.receipt_ref.startsWith('pc-no-roll:blaze:')||!/^([a-f0-9]{64})$/.test(receipt.receipt_hash)||JSON.stringify(receipt)!==JSON.stringify(sync(handler.inspect(source,receipt.receipt_ref))))throw Error('Exact committed terminal action receipt required');
  return receipt;
 }
 function context(source){current(source);const operations=[],extra={};for(const handler of handlers){if(typeof handler.context!=='function')continue;const packet=sync(handler.context(source));if(packet?.status!=='available'||packet.effects_committed!==false||!Array.isArray(packet.operations)||Object.keys(packet).some(k=>!['status','operations','effects_committed','adjudication','equipment_uses'].includes(k)))throw new Error('Read-only native action discovery required');operations.push(...packet.operations);if(operations.length>32)throw new Error('Native action discovery requires curation');if(packet.adjudication){if(extra.adjudication&&JSON.stringify(extra.adjudication)!==JSON.stringify(packet.adjudication))throw new Error('Conflicting native rule adjudicators');extra.adjudication=packet.adjudication;}if(packet.equipment_uses){if(extra.equipment_uses||!Array.isArray(packet.equipment_uses)||packet.equipment_uses.length>16)throw Error('Bounded owner equipment use history required');extra.equipment_uses=packet.equipment_uses;}}current(source);return {status:'available',operations,effects_committed:false,...extra};}
 function verifyDependencies(source,entries){current(source);if(!Array.isArray(entries)||entries.length>16)throw new Error('Bounded native receipt dependencies required');const seen=new Set();for(const row of entries){if(!row||Object.keys(row).sort().join(',')!=='receiptHash,receiptRef'||seen.has(row.receiptRef)||typeof row.receiptHash!=='string'||!/^[a-f0-9]{64}$/.test(row.receiptHash))throw new Error('Exact native receipt dependency required');seen.add(row.receiptRef);if(inspect(source,row.receiptRef).receipt_hash!==row.receiptHash)throw new Error('Native receipt dependency changed');}return true;}
 function targets(source){
  current(source);const result=new Map();
  for(const handler of handlers){if(typeof handler.targets!=='function')continue;const packet=sync(handler.targets(source));
   if(packet?.status!=='available'||packet.effects_committed!==false||Object.keys(packet).sort().join(',')!=='effects_committed,status,targets'||!Array.isArray(packet.targets))throw new Error('Read-only native target discovery required');
   for(const target of packet.targets){if(!target||Object.keys(target).sort().join(',')!=='label,target_ref'||typeof target.target_ref!=='string'||!target.target_ref.startsWith('target:')||target.target_ref.length>256||typeof target.label!=='string'||!target.label.trim()||target.label.length>200||result.has(target.target_ref)&&JSON.stringify(result.get(target.target_ref))!==JSON.stringify(target))throw new Error('Exact scoped native target projection required');result.set(target.target_ref,target);if(result.size>64)throw new Error('Native target discovery requires curation');}
  }
  current(source);return {status:'available',targets:[...result.values()],effects_committed:false};
 }
 function authorizeMaterial(candidate){try{const handler=handlerFor(candidate?.receipt?.ref);return handler?.authorizeMaterial?.(candidate)===true;}catch{return false;}}
 return Object.freeze({authorizeMaterial,commitTerminal,prepareHelp:(source,d,scope)=>{current(source);const handler=routes.find(r=>r.prefix==='pc-no-roll:')?.authority;if(!handler?.prepareHelp)throw Error('Native Help invitation unavailable');const result=sync(handler.prepareHelp(source,d,scope));current(source);return result;},prepareFollowup:(source,index,scope)=>{current(source);const handler=routes.find(r=>r.prefix==="pc-no-roll:")?.authority;if(!handler?.prepareFollowup)throw Error("Native conversational Experience preparation unavailable");const result=sync(handler.prepareFollowup(source,index,scope));current(source);return result;},prepareRolled:(source,input,decision)=>{current(source);const handler=operations.get(input.action?.kind)?.authority;if(!handler?.prepareRolled||input.source_ref!==source.id||!source.actors.includes(input.actor_ref))throw Error("Native rolled preparation unavailable");const value=sync(handler.prepareRolled(source,input,decision));current(source);return value;},readPendingPeerAttack:source=>{current(source);return routes.find(r=>r.prefix==='pc-no-roll:')?.authority.readPendingPeerAttack?.(source)??false;},readRollPlan:source=>{current(source);return routes.find(r=>r.prefix==="pc-no-roll:")?.authority.readRollPlan?.(source)??null;},readNoRollConditionState:source=>{current(source);const value=routes.find(r=>r.prefix==="pc-no-roll:")?.authority.conditionState?.(source)??null;current(source);return value;},readNoRollReceipt:source=>{current(source);return routes.find(r=>r.prefix==="pc-no-roll:")?.authority.readNoRollReceipt?.(source)??null;},supports:kind=>operations.has(kind),describe:()=>[...operations].map(([kind,{version}])=>({kind,version})),propose,inspect,context,targets,verifyDependencies});
}
