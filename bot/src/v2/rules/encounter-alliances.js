import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
/** Mechanical NPC alliance adjudication only. Relationship score, faction,
 * speech, perception and scene membership never supply this fact. */
export function createEncounterAlliances({db,tx,encounter}){
 const read=(c,key)=>{const r=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,key);return r?JSON.parse(r.data):null;};
 const headKey=(s,e,pair)=>'npc-alliance-head:'+hash([s,e,pair]);
 function pairFrame(c,s,first,second,options){
  if(![c,s,first,second].every(id)||first===second)throw new Error('Distinct native NPC alliance pair required');
  const pair=[first,second].sort(),actors=pair.map(a=>encounter.inspectEncounterNpc(c,s,a,options));
  if(actors[0].encounterId!==actors[1].encounterId)throw new Error('Same current encounter alliance pair required');
  return {pair,encounterId:actors[0].encounterId,actors:actors.map(a=>({actorId:a.actorId,controlRevision:a.controlRevision,profileHash:a.profileHash}))};
 }
 function frame(input,options){
  const authority=options.sourceAuthority;if(['inspectReference','inspectControl','revalidate'].some(k=>typeof authority?.[k]!=='function'))throw new TypeError('Current native GM alliance source required');
  const source=authority.inspectReference(input.sourceRef,input.sourceRevision),control=authority.inspectControl(source);
  if(authority.revalidate(source)!==true||source.campaign!==input.campaignId||source.scene!==input.sceneId||control.role!=='ai_gm'||control.kind!=='independent_npc'||![input.firstActorId,input.secondActorId].every(a=>source.actors.includes(a)&&control.actorIds.includes(a)))throw new Error('Independent GM control of both NPCs required');
  return pairFrame(input.campaignId,input.sceneId,input.firstActorId,input.secondActorId,options);
 }
 function execute(input,options,preview=false){
  if(!exact(input,'allied,campaignId,expectedRevision,firstActorId,id,sceneId,secondActorId,sourceRef,sourceRevision')||!['campaignId','id','sceneId','firstActorId','secondActorId','sourceRef','sourceRevision'].every(k=>id(input[k]))||typeof input.allied!=='boolean'||!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<0||input.expectedRevision>=Number.MAX_SAFE_INTEGER||typeof options?.check!=='function')throw new Error('Closed native NPC alliance adjudication required');
  const request=structuredClone(input),signature=hash(request),initial=frame(request,options),key=headKey(request.sceneId,initial.encounterId,initial.pair),receiptKey='npc-alliance:'+hash(request.id);
  const check=()=>{options.check();if(hash(input)!==signature||hash(frame(request,options))!==hash(initial))throw new Error('Current NPC alliance frame changed');};
  return tx(check,()=>{const prior=read(request.campaignId,receiptKey);if(prior){if(prior.kind!=='native_npc_alliance'||hash(prior.request)!==signature)throw new Error('Immutable NPC alliance adjudication conflict');return preview?{status:'already_recorded',receiptRef:prior.id,effectsCommitted:false}:prior;}
   const head=read(request.campaignId,key);if((head?.revision??0)!==request.expectedRevision||head&&(head.kind!=='native_npc_alliance_head'||head.encounterId!==initial.encounterId||hash(head.pair)!==hash(initial.pair)))throw new Error('Current NPC alliance revision required');
   const receipt={id:receiptKey,kind:'native_npc_alliance',campaignId:request.campaignId,sceneId:request.sceneId,encounterId:initial.encounterId,pair:initial.pair,actors:initial.actors,allied:request.allied,revision:request.expectedRevision+1,request,effectsCommitted:true,publicationAuthority:false,pcChoice:false,npcKnowledge:false};
   if(preview)return {...receipt,status:'preview',effectsCommitted:false};
   db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(request.campaignId,receipt.id,JSON.stringify(receipt));db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)').run(request.campaignId,key,JSON.stringify({kind:'native_npc_alliance_head',receiptRef:receipt.id,encounterId:initial.encounterId,pair:initial.pair,revision:receipt.revision}));return receipt;});
 }
 function validateReceipt(row,c,s,current,options){
  const gm=options.gmSourceAuthority??options.sourceAuthority;if(typeof gm?.inspectRecordedOrigin!=='function')throw new TypeError('Recorded native GM alliance provenance required');
  if(row?.kind!=='native_npc_alliance'||row.campaignId!==c||row.sceneId!==s||row.encounterId!==current.encounterId||hash(row.actors)!==hash(current.actors)||hash(row.pair)!==hash(current.pair)||typeof row.allied!=='boolean'||!exact(row.request,'allied,campaignId,expectedRevision,firstActorId,id,sceneId,secondActorId,sourceRef,sourceRevision')||row.allied!==row.request.allied||row.request.campaignId!==c||row.request.sceneId!==s||!['id','sourceRef','sourceRevision'].every(k=>id(row.request[k]))||row.id!=='npc-alliance:'+hash(row.request.id)||!Number.isSafeInteger(row.request.expectedRevision)||row.request.expectedRevision<0||row.revision!==row.request.expectedRevision+1||hash([row.request.firstActorId,row.request.secondActorId].sort())!==hash(current.pair)||row.effectsCommitted!==true||row.pcChoice!==false||row.publicationAuthority!==false||row.npcKnowledge!==false)throw new Error('Native NPC alliance ancestry requires reconciliation');
  const origin=gm.inspectRecordedOrigin(row.request.sourceRef,row.request.sourceRevision);if(origin.campaignId!==c||origin.sceneId!==s||origin.role!=='ai_gm'||!current.pair.every(a=>origin.actorIds.includes(a)))throw new Error('Exact native GM alliance origin required');
 }
 function inspectNpcAlliance(c,s,first,second,options){
  const current=pairFrame(c,s,first,second,options),head=read(c,headKey(s,current.encounterId,current.pair));if(!head)return null;
  const row=read(c,head.receiptRef);validateReceipt(row,c,s,current,options);
  if(head.kind!=='native_npc_alliance_head'||head.encounterId!==current.encounterId||hash(head.pair)!==hash(current.pair)||row.id!==head.receiptRef||row.revision!==head.revision)throw new Error('Native NPC alliance head requires reconciliation');
  if(hash(pairFrame(c,s,first,second,options))!==hash(current)||hash(read(c,headKey(s,current.encounterId,current.pair)))!==hash(head))throw new Error('NPC alliance changed during inspection');
  return Object.freeze({receiptRef:row.id,receiptHash:hash(row),campaignId:c,sceneId:s,encounterId:current.encounterId,pair:[...current.pair],allied:row.allied,revision:row.revision});
 }
 function inspectNpcAllianceAdjudication(source,ref,options){
  const authority=options.sourceAuthority;if(authority?.revalidate(source)!==true||authority.inspectControl(source).role!=='ai_gm'||!id(ref)||!ref.startsWith('npc-alliance:'))throw new Error('Current scoped native GM alliance inspection required');
  // Filter both actor grants before loading the private receipt body.
  const row=db.prepare("SELECT data FROM vk3_action_events WHERE campaign=? AND source=? AND json_extract(data,'$.sceneId')=? AND json_extract(data,'$.request.firstActorId') IN (SELECT value FROM json_each(?)) AND json_extract(data,'$.request.secondActorId') IN (SELECT value FROM json_each(?))").get(source.campaign,ref,source.scene,JSON.stringify(source.actors),JSON.stringify(source.actors));
  if(!row)throw new Error('Scoped native alliance receipt required');const receipt=JSON.parse(row.data),current=inspectNpcAlliance(source.campaign,source.scene,receipt.request.firstActorId,receipt.request.secondActorId,options);
  validateReceipt(receipt,source.campaign,source.scene,pairFrame(source.campaign,source.scene,receipt.request.firstActorId,receipt.request.secondActorId,options),options);
  if(!current||receipt.kind!=='native_npc_alliance'||receipt.id!==ref||receipt.campaignId!==source.campaign||receipt.sceneId!==source.scene||receipt.effectsCommitted!==true||receipt.pcChoice!==false||receipt.publicationAuthority!==false||receipt.npcKnowledge!==false)throw new Error('Current native alliance receipt required');
  if(authority.revalidate(source)!==true)throw new Error('Native GM alliance inspection changed');return Object.freeze({receiptRef:ref,receiptHash:hash(receipt),revision:receipt.revision,current:current.receiptRef===ref});
 }
 return Object.freeze({inspectNpcAllianceAdjudication,recordNpcAlliance:(input,options)=>execute(input,options),previewNpcAlliance:(input,options)=>execute(input,options,true),inspectNpcAlliance});
}
