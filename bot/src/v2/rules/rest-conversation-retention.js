// Veiled City MODERN_EQUIPMENT.md, Consumables and field gear: Mnemonic Gum.
// SRD pp. 52, 81-82: confirmed rest consumption; expiry at next completed long rest.
// Reuse rest inventory receipts and delivered narration, never model-reconstructed speech.
import {createHash} from 'node:crypto';
import {createRestHistory,restReceiptKey} from './rest-history.js';
import {availableRestItems} from './rest-item-recipes.js';
import {readDeliveredNarrative} from '../publication-memory.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
const stepKey=(ref,source)=>'retained-conversation-step:'+hash([ref,source]);
export function createRestConversationRetention(db,tx){
 const history=createRestHistory(db);
 const get=db.prepare('SELECT rowid,source,data FROM vk3_action_events WHERE campaign=? AND source=?');
 const insert=db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)');
 const activations=db.prepare(`SELECT rowid,source,data FROM vk3_action_events WHERE campaign=? AND rowid>?
 AND json_extract(data,'$.kind')='native_rest_inventory' AND json_extract(data,'$.actorId')=? AND json_extract(data,'$.ownerUserId')=?
 AND EXISTS (SELECT 1 FROM json_each(data,'$.uses') AS use WHERE json_extract(use.value,'$.retainNext')='short_conversation') ORDER BY rowid`);
 const steps=db.prepare(`SELECT rowid,source,data FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.kind')='native_retained_conversation_step'
 AND json_extract(data,'$.activationRef')=? ORDER BY rowid`);
 function read(c,a,u,narrativeStore){
  return activations.all(c,history.latestForOwner(c,a,u,'long'),a,u).flatMap(({rowid,source,data})=>{
   const row=JSON.parse(data),rr=get.get(c,row.restRef),rest=rr&&JSON.parse(rr.data),actor=rest?.actors?.find(v=>v.actorId===a);
   if(row.id!==source||row.id!=='rest-inventory:'+hash([row.restRef,a])||row.effectsCommitted!==true||row.publicationAuthority!==false||row.campaignId!==c||row.actorId!==a||row.ownerUserId!==u||
    !rest||rr.rowid>=rowid||rest.id!==row.restRef||rest.id!==restReceiptKey(rest.input.restRef)||rest.inputHash!==hash(rest.input)||rest.campaignId!==c||rest.kind!=='native_party_rest'||!['short','long'].includes(rest.result)||rest.effectsCommitted!==true||row.restHash!==hash(rest)||
    actor?.before.life.ownerUserId!==u||actor.after.life.ownerUserId!==u||hash(actor.consumedRestItems)!==hash(row.uses))throw Error('Exact committed rest conversation activation required');
   return row.uses.filter(v=>v.retainNext==='short_conversation').map(use=>{
    const p=availableRestItems([{id:use.itemId,name:use.name,category:'consumable',quantity:1}])[0];
    if(!p||p.retainNext!=='short_conversation'||p.until!=='long_rest'||hash(use)!==hash({moveIndex:use.moveIndex,itemId:p.itemId,name:p.name,resource:'conversation',...Object.fromEntries(Object.entries(p).filter(([k])=>!['itemId','name','quantity'].includes(k)))})||
     !Number.isSafeInteger(use.moveIndex)||use.moveIndex<0||hash(rest.input.choices.find(v=>v.actorId===a)?.moves[use.moveIndex])!==hash({kind:'rest_item',itemId:use.itemId,resource:'conversation'}))throw Error('Exact printed rest conversation use required');
    const ref='retained-conversation:'+hash([row.id,use.moveIndex]),activationHash=hash([row,use]);let previousHash=null,transcript=[],status='pending';
    for(const step of steps.all(c,ref)){
     const e=JSON.parse(step.data);
     if(step.rowid<=rowid||e.id!==step.source||e.id!==stepKey(ref,e.sourceRef)||e.campaignId!==c||e.actorId!==a||e.ownerUserId!==u||e.activationRef!==ref||e.activationHash!==activationHash||e.previousHash!==previousHash||e.effectsCommitted!==true||e.publicationAuthority!==false||['retained','requires_reconciliation'].includes(status)||!['continue','complete','blocked'].includes(e.decision)||!Array.isArray(e.excerpts))throw Error('Exact retained conversation chain required');
     if(narrativeStore){
      const proof=readDeliveredNarrative(narrativeStore,c,e.sourceRef);
      if(proof.receiptHash!==e.deliveryHash||proof.revision!==e.sourceRevision||!proof.audience.recipients.includes(u)||proof.audience.scene!==e.sceneId||e.witness&&(proof.delivery.mode!=='party'||e.witness.actorId!==a||e.witness.ownerUserId!==u||!e.witness.quote||!proof.text.includes(e.witness.quote)||proof.text.indexOf(e.witness.quote)!==proof.text.lastIndexOf(e.witness.quote))||e.excerpts.some(v=>v.origin==='player'?(!e.playerSource||e.playerSourceHash!==hash(e.playerSource)||e.playerSource.id!==e.sourceRef||e.playerSource.revision!==e.sourceRevision||e.playerSource.campaign!==c||e.playerSource.scene!==e.sceneId||!e.playerSource.recipients.includes(u)||e.playerSource.text.slice(v.start,v.end)!==v.text):proof.text.slice(v.start,v.end)!==v.text))throw Error('Exact delivered conversation ancestry required');
     }
     transcript.push(...e.excerpts.map(v=>v.text));previousHash=hash(e);status=e.decision==='blocked'?'requires_reconciliation':e.decision==='complete'?'retained':'capturing';
    }
    return {ref,activationHash,name:use.name,status,transcript,previousHash};
   });
  });
 }
 function record(source,decision,o,activationRefs=null,listener=null){
  const c=source.campaign,a=listener?.actorId??source.actors[0],u=listener?.ownerUserId??source.principal;
  if(!exact(decision,'decision,excerpts')||!['continue','complete','blocked'].includes(decision.decision)||!Array.isArray(decision.excerpts)||decision.excerpts.some(v=>typeof v==='string'?!v.trim():!exact(v,'origin,text')||!['player','delivered'].includes(v.origin)||typeof v.text!=='string'||!v.text.trim()))throw Error('Closed exact conversation decision required');
  const capture=()=>{
   o.check();const control=o.sourceAuthority.inspectControl(source),proof=readDeliveredNarrative(o.narrativeStore,c,source.id);
   if(!o.sourceAuthority.revalidate(source)||control.kind!=='pc'||control.role!=='owner'||control.actorId!==source.actors[0]||source.actors.length!==1||proof.revision!==source.revision||proof.audience.scene!==source.scene||!proof.audience.recipients.includes(u))throw Error('Exact current owner conversation delivery required');
   // Veiled City Audience-First and Modern Equipment: channel membership
   // is not hearing. A different PC needs an explicitly adjudicated party
   // hearing excerpt plus their current native owner/attendance scope.
   let witness=null;
   if(a!==source.actors[0]||u!==source.principal){
    const actor=o.readActor?.(c,a),scene=o.readScene?.(c,source.scene),frame=o.readPerception?.(c,a),quote=listener?.hearing;
    if(proof.delivery.mode!=='party'||actor?.kind!=='pc'||actor.status!=='active'||actor.controlRole!=='owner'||actor.ownerUserId!==u||actor.controllerUserId!==u||actor.sceneId!==source.scene||scene?.status!=='active'||!scene.participants.some(p=>p.actorId===a&&p.userId===u&&['present','late','guest'].includes(p.presence))||frame&&frame.actorRevision===actor.controlRevision&&frame.sceneId===source.scene&&(frame.presence!=='present'||frame.canHear!==true)||typeof quote!=='string'||!quote.trim()||proof.text.indexOf(quote)<0||proof.text.indexOf(quote)!==proof.text.lastIndexOf(quote))throw Error('Exact independent party hearing evidence required');
    witness={actorId:a,ownerUserId:u,controlRevision:actor.controlRevision,attendanceRevision:scene.participantRevisions?.[a]??scene.revision,quote};
   }
   // SRD p.82 (Gossip Flower), Modern Equipment Mnemonic Gum: player speech
   // is exact authenticated source text, never the model's reconstruction.
   const excerpts=decision.excerpts.map(v=>{const text=typeof v==='string'?v:v.text,origin=typeof v==='string'?'delivered':v.origin,body=origin==='player'?source.text:proof.text;if(typeof body!=='string'||origin==='player'&&!source.recipients.includes(u))throw Error('Exact entitled player speech required');const start=body.indexOf(text);if(start<0||start!==body.lastIndexOf(text))throw Error('Exact unique delivered conversation excerpt required');return {start,end:start+text.length,text,...(origin==='player'?{origin}:{})};});
   if(excerpts.some((v,i)=>i>0&&(excerpts[i-1].origin===v.origin?excerpts[i-1].end>v.start:v.origin==='player')))throw Error('Exact ordered delivered conversation excerpts required');
   return {proof,excerpts,witness,...(excerpts.some(v=>v.origin==='player')?{playerSource:structuredClone(source)}:{})};
  };
  const basis=capture(),pending=()=>read(c,a,u,o.narrativeStore).filter(v=>!['retained','requires_reconciliation'].includes(v.status)&&(!activationRefs||activationRefs.includes(v.ref))&&!get.get(c,stepKey(v.ref,source.id)));
  const before=pending();
  if(!before.length)return [];
  if(decision.decision==='blocked'?basis.excerpts.length>0:before.some(v=>!v.transcript.length&&!basis.excerpts.length))throw Error('Conversation must contain actual delivered speech');
  return tx(()=>{if(hash(capture())!==hash(basis))throw Error('Conversation delivery changed');},()=>{
   if(hash(pending())!==hash(before))throw Error('Conversation activation changed');
   return before.map(v=>{const row={id:stepKey(v.ref,source.id),kind:'native_retained_conversation_step',campaignId:c,actorId:a,ownerUserId:u,activationRef:v.ref,activationHash:v.activationHash,previousHash:v.previousHash,sourceRef:source.id,sourceRevision:source.revision,sceneId:source.scene,deliveryHash:basis.proof.receiptHash,decision:decision.decision,excerpts:basis.excerpts,...(basis.witness?{witness:basis.witness}:{}),...(basis.playerSource?{playerSource:basis.playerSource,playerSourceHash:hash(basis.playerSource)}:{}),effectsCommitted:true,publicationAuthority:false};insert.run(c,row.id,JSON.stringify(row));return row;});
  });
 }
 return {readRetainedConversations:read,recordRetainedConversation:record};
}
