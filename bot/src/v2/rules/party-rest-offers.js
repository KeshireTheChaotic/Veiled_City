// SRD 2.0 p. 52: party chooses rest length, each PC chooses up to two moves.
// Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 7: owner decisions.
// Transport-independent bookkeeping; reuse the existing rest window and settlement.
import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const key=s=>'party-rest-offer-head:'+hash(s),offerKey=r=>'party-rest-offer:'+hash(r);
const choiceKey=(r,a)=>'party-rest-offer-choice:'+hash([r,a]);
const cancelKey=r=>'party-rest-offer-cancel:'+hash(r);
const interruptionKey=r=>'party-rest-interruption:'+hash(r);
const drawKey=r=>'party-rest:'+hash(r)+':draw';
export const restOfferRef=source=>'rest:'+hash([source.campaign,source.scene,source.id,source.revision]);
export function restDeclineText({campaignId,sceneId,restRef,requested}){
 if(![campaignId,sceneId,restRef].every(id)||!['short','long'].includes(requested))throw Error('Exact rest decline terms required');
 return 'Native owner rest decline: '+hash([campaignId,sceneId,restRef,requested]);
}
export function createPartyRestOffers({db,tx,previewPartyRestWindow,settlePartyRest,inspectChoice,readResult}){
 const select=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?');
 const insert=db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)');
 const set=db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)');
 const read=(c,k)=>{const row=select.get(c,k);return row?JSON.parse(row.data):null;};
 function owner(source,o){
  if(!source||!o.sourceAuthority.revalidate(source)||source.recipients?.length!==1||source.recipients[0]!==source.principal)throw Error('Current private rest owner required');
  const control=o.sourceAuthority.inspectControl(source),event=o.sourceAuthority.eventForReference(source.id);
  if(control.kind!=='pc'||control.role!=='owner'||!source.actors?.includes(control.actorId))throw Error('Exact rest owner required');
  return {actorId:control.actorId,origin:o.readMessage(source.campaign,event.messageId)?.origin};
 }
 function original(row,o){
  const source=o.sourceAuthority.inspectReference(row.sourceRef,row.sourceRevision),control=owner(source,o);
  if(source.campaign!==row.terms.campaignId||source.scene!==row.terms.sceneId||restOfferRef(source)!==row.restRef||control.actorId!==row.actorId||
    control.origin==='discord_component'||typeof row.declaration!=='string'||!row.declaration.trim()||
    source.text.indexOf(row.declaration)<0||source.text.indexOf(row.declaration)!==source.text.lastIndexOf(row.declaration))throw Error('Current owner-declared rest required');
  return source;
 }
 function current(row,o){
  original(row,o);
  if(hash(previewPartyRestWindow(row.terms,o).actors)!==hash(row.actors))throw Error('Party rest offer roster changed');
 }
 function readPartyRestOffer(c,s){
  const head=read(c,key(s));if(!head)return null;
  const row=read(c,offerKey(head.restRef));
  if(!row||row.terms.campaignId!==c||row.terms.sceneId!==s||hash(row)!==head.hash)throw Error('Exact saved rest offer required');
  const choices=row.actors.map(a=>read(c,choiceKey(row.restRef,a.actorId))).filter(Boolean),cancel=read(c,cancelKey(row.restRef)),result=readResult(c,row.restRef);
  const interruption=read(c,interruptionKey(row.restRef));
  if(interruption&&(interruption.id!==interruptionKey(row.restRef)||interruption.kind!=='native_party_rest_interruption'||interruption.campaignId!==c||interruption.sceneId!==s||interruption.restRef!==row.restRef||interruption.offerHash!==hash(row)))throw Error('Exact saved rest interruption required');
  return {row,choices,status:result?'settled':cancel?'cancelled':'pending',result,cancel,...(interruption?{interruption}:{})};
 }
 function openPartyRestOffer(source,input,o){
  if(!exact(input,'declaration,gmSourceRef,gmSourceRevision,interrupted,requested')||typeof input.interrupted!=='boolean')throw Error('Closed GM rest offer terms required');
  const control=owner(source,o),restRef=restOfferRef(source),terms={campaignId:source.campaign,sceneId:source.scene,requested:input.requested,gmSourceRef:input.gmSourceRef,gmSourceRevision:input.gmSourceRevision};
  const row={id:offerKey(restRef),kind:'native_party_rest_offer',restRef,terms,actorId:control.actorId,sourceRef:source.id,sourceRevision:source.revision,declaration:input.declaration,interrupted:input.interrupted,actors:previewPartyRestWindow(terms,o).actors};
  if(!row.actors.some(a=>a.actorId===row.actorId&&a.ownerUserId===source.principal))throw Error('Rest declarer must participate');
  const check=()=>{o.check();current(row,o);};
  return tx(check,()=>{
   const c=terms.campaignId,prior=read(c,row.id),active=readPartyRestOffer(c,terms.sceneId);
   if(prior){if(hash(prior)!==hash(row))throw Error('Immutable rest offer conflict');return prior;}
   if(active?.status==='pending'){
    if(read(c,drawKey(active.row.restRef)))throw Error('Pending rest dice require reconciliation');
    let valid=true;try{current(active.row,o);}catch{valid=false;}
    if(valid)throw Error('A party rest offer is already pending');
    insert.run(c,cancelKey(active.row.restRef),JSON.stringify({kind:'stale_rest_offer',restRef:active.row.restRef}));
   }
   insert.run(c,row.id,JSON.stringify(row));set.run(c,key(terms.sceneId),JSON.stringify({restRef,hash:hash(row)}));return row;
  });
 }
 function recordPartyRestOfferChoice(c,s,restRef,choice,o,expectedChoiceHash=null){
  if(!id(restRef)||!choice||!id(choice.actorId))throw Error('Exact rest choice required');
  const active=readPartyRestOffer(c,s),row=active?.row,actor=row?.actors.find(a=>a.actorId===choice.actorId);
  if(!actor||row.restRef!==restRef)throw Error('Current rest offer participant required');
  const terms={...row.terms,restRef};
  const check=()=>{o.check();current(row,o);const state=readPartyRestOffer(c,s);if(state?.row.restRef!==restRef||state.status!=='pending')throw Error('Rest offer is no longer pending');inspectChoice(terms,choice,actor,o);};
  return tx(check,()=>{
   const ref=choiceKey(restRef,actor.actorId),prior=read(c,ref);
   if(prior&&hash(prior)===hash(choice))return prior;
   // SRD p. 52: each player chooses their own moves. A corrected choice is
   // allowed before settlement, but an old button cannot overwrite a newer choice.
   if(read(c,drawKey(restRef)))throw Error('Rest dice already claimed');
   if((prior?hash(prior):null)!==expectedChoiceHash)throw Error('Rest choice changed; confirm the current selection');
   const revisionKey=ref+':'+hash(choice);
   if(read(c,revisionKey))throw Error('Previously superseded rest choice');
   insert.run(c,revisionKey,JSON.stringify(choice));set.run(c,ref,JSON.stringify(choice));return choice;
  });
 }
 function declinePartyRestOffer(c,s,restRef,source,o){
  const active=readPartyRestOffer(c,s),row=active?.row,control=owner(source,o),actor=row?.actors.find(a=>a.actorId===control.actorId);
  if(!actor||actor.ownerUserId!==source.principal||row.restRef!==restRef||source.campaign!==c||source.scene!==s||control.origin!=='discord_component'||
    source.text!==restDeclineText({...row.terms,restRef}))throw Error('Exact private rest refusal required');
  const receipt={kind:'native_party_rest_decline',restRef,actorId:actor.actorId,sourceRef:source.id,sourceRevision:source.revision};
  return tx(()=>{o.check();owner(source,o);},()=>{
   const old=read(c,cancelKey(restRef));
   if(old){if(hash(old)!==hash(receipt))throw Error('Immutable rest refusal conflict');return old;}
   if(readResult(c,restRef)||read(c,drawKey(restRef)))throw Error('Rest already settled or claimed');
   insert.run(c,cancelKey(restRef),JSON.stringify(receipt));return receipt;
  });
 }
 // SRD 2.0 p. 52: a later independent GM interruption changes the
 // effective rest length, not the owner's previously confirmed moves.
 // An encounter can interrupt a pending rest; recording the interruption
 // does not grant downtime effects during that encounter.
 function recordPartyRestInterruption(input,o){
  if(!exact(input,'campaignId,gmSourceRef,gmSourceRevision,restRef,sceneId')||!Object.values(input).every(id))throw Error('Exact GM rest interruption terms required');
  const {campaignId:c,sceneId:s,restRef}=input,active=readPartyRestOffer(c,s),row=active?.row;
  if(!row||row.restRef!==restRef)throw Error('Current pending rest required');
  const gm=o.gmSourceAuthority.inspectReference(input.gmSourceRef,input.gmSourceRevision),control=o.gmSourceAuthority.inspectControl(gm);
  const receipt={...structuredClone(input),id:interruptionKey(restRef),kind:'native_party_rest_interruption',offerHash:hash(row),effectsCommitted:false};
  const check=()=>{
   o.check();
   if(gm.id!==input.gmSourceRef||gm.revision!==input.gmSourceRevision||gm.campaign!==c||gm.scene!==s||control.role!=='ai_gm'||control.kind!=='world'||!o.gmSourceAuthority.revalidate(gm))throw Error('Current independent GM rest interruption required');
   const live=readPartyRestOffer(c,s);
   if(live?.row.restRef!==restRef||hash(live.row)!==receipt.offerHash||live.status!=='pending'||read(c,drawKey(restRef)))throw Error('Rest is no longer interruptible');
  };
  return tx(check,()=>{
   const old=read(c,receipt.id);
   if(old){if(hash(old)!==hash(receipt))throw Error('Immutable rest interruption conflict');return old;}
   if(row.interrupted)throw Error('Rest already interrupted');
   insert.run(c,receipt.id,JSON.stringify(receipt));return receipt;
  });
 }
 function settlePartyRestOffer(c,s,restRef,o){
  const active=readPartyRestOffer(c,s),row=active?.row;
  if(!row||row.restRef!==restRef||active.status==='cancelled')throw Error('Current approved party rest offer required');
  if(active.result)return active.result;
  current(row,o);
  if(active.choices.length!==row.actors.length)throw Error('All present owners must confirm their moves');
  const input={...row.terms,restRef,interrupted:row.interrupted||Boolean(active.interruption),choices:active.choices,...(active.interruption?{interruptionRef:active.interruption.id}:{})};
  return settlePartyRest(input,{...o,check(){o.check();const latest=readPartyRestOffer(c,s);if(latest?.row.restRef!==restRef||latest.status==='cancelled'||hash(latest.choices)!==hash(active.choices)||hash(latest.interruption??null)!==hash(active.interruption??null))throw Error('Rest offer consent or interruption changed');if(!latest.result)current(row,o);else original(row,o);}});
 }
 return Object.freeze({readPartyRestOffer,openPartyRestOffer,recordPartyRestOfferChoice,declinePartyRestOffer,recordPartyRestInterruption,settlePartyRestOffer});
}
