// Rule reference (native audit):
// SRD 2.0 p. 84: Gold denominations and carried capacity
// p. 91: giving out gold/equipment/loot. Owner-qualified transfers and atomic receipts are implementation policy, not separate printed rules.
import {createHash} from 'node:crypto';
import {planGoldChange} from './gold-wallet.js';
import {ordinaryPcLifeReady} from './pc-resources.js';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const id=value=>typeof value==='string'&&value.length>0&&value.length<=256;
const exact=(value,fields)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===fields;
const choiceKey=ref=>'gold-transfer-choice:'+hash(ref);

/** Native-only currency transfer. The transport must supply two verified private choices. */
export function createGoldTransfer({db,tx,wallet,readPcLife,ownerBusy}){
 const select=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?');
 const insert=db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)');
 const read=(c,k)=>{const row=select.get(c,k);return row?JSON.parse(row.data):null;};
 function readOwner(c,s,a,o){
  const actor=o.readActor(c,a),sheet=o.readCharacter(a),life=readPcLife(c,a)?.life,scene=o.readScene(c,s);
  if(actor?.id!==a||actor.campaignId!==c||actor.sceneId!==s||actor.status!=='active'||actor.kind!=='pc'||actor.controlRole!=='owner'||
   !id(actor.ownerUserId)||actor.controllerUserId!==actor.ownerUserId||sheet?.id!==a||sheet.guild_id!==c||sheet.owner_user_id!==actor.ownerUserId||
   !ordinaryPcLifeReady(life)||life.controlRevision!==actor.controlRevision||life.ownerUserId!==actor.ownerUserId||
   scene?.status!=='active'||!scene.participants?.some(p=>p.actorId===a&&p.userId===actor.ownerUserId&&['present','late','guest'].includes(p.presence))||
   ownerBusy(c,a))throw Error('Two active, present gold transfer owners required');
  return {actorId:a,ownerUserId:actor.ownerUserId,controlRevision:actor.controlRevision,base:sheet.data?.resources?.gold};
 }
 function current(input,o){
  if(!exact(input,'campaignId,fromActorId,handfuls,sceneId,toActorId')||
   ![input.campaignId,input.sceneId,input.fromActorId,input.toActorId].every(id)||input.fromActorId===input.toActorId||
   !Number.isSafeInteger(input.handfuls)||input.handfuls<1||input.handfuls>199)throw Error('Closed exact gold transfer terms required');
  const {campaignId:c,sceneId:s}=input;
  const from=readOwner(c,s,input.fromActorId,o),to=readOwner(c,s,input.toActorId,o);
  if(from.ownerUserId===to.ownerUserId)throw Error('Two independent gold transfer owners required');
  return {from,to};
 }
 function capture(input,o){
  const {from,to}=current(input,o);
  const side=({base,...owner},delta)=>{
   const before=wallet.project(input.campaignId,owner.actorId,owner.ownerUserId,base);
   return {...owner,baseHash:hash([base]),before,after:planGoldChange(before,delta)};
  };
  const terms={input:structuredClone(input),from:side(from,-input.handfuls),to:side(to,input.handfuls)};
  return {terms,bases:[from.base,to.base]};
 }
 function preview(input,o){
  o.check();
  const {terms}=capture(input,o);
  const termsHash=hash(terms);
  if(hash(capture(input,o).terms)!==termsHash)throw Error('Gold transfer terms changed');
  return {terms,termsHash,effectsCommitted:false};
 }
 function commit(input,choices,o){
  if(!exact(choices,'fromInteractionId,toInteractionId')||!Object.values(choices).every(id)||
   choices.fromInteractionId===choices.toInteractionId)throw Error('Two private gold transfer choices required');
  input=structuredClone(input);
  choices=structuredClone(choices);
  const c=input.campaignId,ref='gold-transfer:'+hash([choices.fromInteractionId,choices.toInteractionId]);
  let saved;
  function accepted(interactionId,owner){
   const choice=o.readGoldTransferChoice(interactionId);
   if(!exact(choice,'decision,sourceRef,sourceRevision,termsHash')||choice.decision!=='accept'||
    !/^[a-f0-9]{64}$/.test(choice.termsHash??''))throw Error('Exact accepted gold transfer choice required');
   const source=o.sourceAuthority.inspectReference(choice.sourceRef,choice.sourceRevision);
   const control=o.sourceAuthority.inspectControl(source),event=o.sourceAuthority.eventForReference(source.id);
   if(source.id!==choice.sourceRef||source.revision!==choice.sourceRevision||source.campaign!==c||source.scene!==input.sceneId||
    source.principal!==owner.ownerUserId||source.recipients?.length!==1||source.recipients[0]!==owner.ownerUserId||
    control.role!=='owner'||control.kind!=='pc'||control.actorId!==owner.actorId||event.messageId!==interactionId||
    o.readMessage(c,interactionId)?.origin!=='discord_component'||source.text!=='Native owner gold transfer decision: accept'||
    !o.sourceAuthority.revalidate(source))
    throw Error('Current observed private gold transfer acceptance required');
   return choice;
  }
  function consent(owners){
   const from=accepted(choices.fromInteractionId,owners.from),to=accepted(choices.toInteractionId,owners.to);
   if(from.termsHash!==to.termsHash)throw Error('Gold owners accepted different transfer terms');
   return {from,to};
  }
  const check=()=>{
   o.check();
   if(!saved)return;
   const owners=current(input,o);
   if(hash(consent(owners))!==hash(saved.acceptances)||hash(read(c,ref))!==hash(saved)||
    ![choices.fromInteractionId,choices.toInteractionId].every(choice=>read(c,choiceKey(choice))?.ref===ref)||
    ['from','to'].some(key=>{
     const owner=owners[key],terms=saved.terms[key];
     return owner.controlRevision!==terms.controlRevision||
      hash(wallet.project(c,owner.actorId,owner.ownerUserId,owner.base))!==hash(terms.after);
    }))throw Error('Gold transfer evidence changed during settlement');
  };
  return tx(check,()=>{
   const acceptances=consent(current(input,o)),prior=read(c,ref);
   if(prior){
    if(hash(input)!==hash(prior.terms.input)||hash(acceptances)!==hash(prior.acceptances)||
     ![choices.fromInteractionId,choices.toInteractionId].every(choice=>read(c,choiceKey(choice))?.ref===ref))
     throw Error('Immutable gold transfer replay differs');
    return prior;
   }
   const {terms,bases}=capture(input,o);
   if(hash(terms)!==acceptances.from.termsHash||Object.values(choices).some(choice=>read(c,choiceKey(choice))))
    throw Error('Current unconsumed gold transfer terms required');
   saved={id:ref,campaignId:c,kind:'native_gold_transfer',terms,choices,acceptances,effectsCommitted:true,publicationAuthority:false};
   insert.run(c,ref,JSON.stringify(saved));
   for(const choice of Object.values(choices))insert.run(c,choiceKey(choice),JSON.stringify({ref}));
   wallet.settleTransfer(saved,...bases);
   return saved;
  });
 }
 return {previewGoldTransfer:preview,commitGoldTransfer:commit};
}
