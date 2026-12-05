// Rule reference (native audit):
// SRD 2.0 p. 47: pre-roll modifiers
// p. 49: advantage/disadvantage, Help an Ally, Utilize an Experience
// p. 53: spending resources and post-roll features. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 7.
import {createHash} from 'node:crypto';
import {readDeliveredNarrative} from '../publication-memory.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');

/** One discretionary, no-cost GM odds ruling on a previously delivered
 * statement. This establishes a roll term, not a new fact or PC action. */
export function ownerContextualTermReader(input,o,planRef){
 const ref='owner-contextual-odds:'+hash(planRef),context=input.contextual;
 function capture(source,a,actor){
  if(!context)return null;
  if(Object.keys(context).sort().join(',')!=='excerpt,kind,record_ref,record_revision'||!['advantage','disadvantage'].includes(context.kind)||typeof context.record_ref!=='string'||typeof context.record_revision!=='string'||typeof context.excerpt!=='string'||!context.excerpt.trim()||context.excerpt.length>300)throw Error('Closed native contextual odds evidence required');
  const row=o.knowledgeStore?.metadata(source.campaign,context.record_ref),origin=row?.origin;
  if(!row||row.id!==context.record_ref||row.revision!==context.record_revision||row.status!=='active'||row.kind!=='testimony'||origin?.kind!=='native_gm_statement'||origin.sourceRef===source.id||o.publicationMemory?.entitled(row,source)!==true)throw Error('Current entitled delivered GM statement required for contextual odds');
  const proof=readDeliveredNarrative(o.narrativeStore,source.campaign,origin.sourceRef);
  const prior=o.sourceAuthority.inspectReference(origin.sourceRef,origin.sourceRevision);
  if(!o.sourceAuthority.revalidate(prior)||prior.scene!==source.scene||prior.campaign!==source.campaign||proof.audience.scene!==source.scene||proof.revision!==origin.sourceRevision||proof.receiptHash!==origin.receiptHash||proof.delivery.mode==='private'&&!prior.actors.includes(actor.actorId))throw Error('Current same-scene delivered contextual odds evidence required');
  const text=proof.text.slice(origin.offset,origin.end);
  if(text.indexOf(context.excerpt)<0||text.indexOf(context.excerpt)!==text.lastIndexOf(context.excerpt))throw Error('Exact delivered contextual odds quotation required');
  const evidenceHash=hash([source.id,source.revision,input.effect.request.gmSourceRef,input.effect.request.gmSourceRevision,planRef,context,row,proof.receiptHash]);
  return {id:ref,revision:evidenceHash,stackKey:'owner-situational:'+planRef,kind:context.kind,amount:1,evidenceHash};
 }
 return {refs:context?[ref]:[],readMandatoryRefs(s,a,actor){return capture(s,a,actor)?[ref]:[];},inspectModifier(s,a,r,actor){const m=capture(s,a,actor);if(!m||r!==ref)throw Error('Unsupported owner Action Roll modifier');return m;}};
}
