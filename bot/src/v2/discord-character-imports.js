// Registered current-native setup command. Administrative admission does not
// grant scene control, attendance, PC resources, canon or narrative authority.
import {createHash} from 'node:crypto';
import {MessageFlags} from 'discord.js';
import {characterSheetImportInput,characterSheetImportRoute,characterSheetReconcileInput,characterSheetReconcileRoute,qualificationSheetImportRoute} from './character-sheet-import-input.js';
import {readCommandAttachment} from './gm-hook-attachment-reader.js';
import {prepareStartingCharacter} from './starting-character-preparation.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const byteHash=v=>createHash('sha256').update(v).digest('hex');
export function createDiscordCharacterImports({client,repository,gmAuthority,interactionReceipts,fetchImpl=fetch,qualificationScope=null,onError=()=>{}}){
 if(typeof repository?.admitReviewedCharacter!=='function'||typeof repository?.readAdmissionForInteraction!=='function'||!gmAuthority||typeof interactionReceipts?.claim!=='function')throw TypeError('Current native import dependencies required');
 const pending=new Map(),controller=new AbortController(),membershipChecks=new Set();let closed=false;
 const invalidate=member=>{for(const entry of membershipChecks)if(member?.guild?.id===entry.campaignId&&[entry.ownerUserId,entry.principal].includes(member.id))entry.revoked=true;};
 const updated=(before,after)=>{invalidate(before);invalidate(after);};
 client.on('guildMemberRemove',invalidate);client.on('guildMemberUpdate',updated);
 const report=(error,e,stage)=>{try{onError(error,{interactionId:e.id,stage});}catch{}};
 async function execute(e){
  const recovery=characterSheetReconcileRoute(e),parse=recovery?characterSheetReconcileInput:characterSheetImportInput;
  const input=parse(e),campaignId=e.guildId,principal=e.user?.id,id=e.id;
  const original=hash([id,campaignId,principal,e.channelId,e.commandName,input]);
  const alive=()=>{controller.signal.throwIfAborted();if(closed||e.client!==client||e.user?.bot!==false||hash([e.id,e.guildId,e.user.id,e.channelId,e.commandName,parse(e)])!==original)throw Error('Native import source changed');};
  const bookkeeping=()=>{};
  alive();
  const binding={id,kind:'discord_command',campaignId,sceneId:'pc-sheet-import',actorId:'human-gm:'+principal,principal,channelId:e.channelId,requestRef:recovery?'native-character-import-reconcile':'native-character-import',commandHash:original};
  if(!interactionReceipts.claim(binding,{check:alive}).created)return {handled:true,status:'already_claimed'};
  let stage='defer';const membership={campaignId,principal,ownerUserId:input.ownerUserId,revoked:false};membershipChecks.add(membership);
  try{
   if(e.deferred||e.replied||typeof e.deferReply!=='function'||typeof e.editReply!=='function')throw Error('Private native import acknowledgement required');
   await e.deferReply({flags:MessageFlags.Ephemeral});interactionReceipts.acknowledge(id,'deferred',{check:bookkeeping});
   stage='source';alive();
   if(e.ephemeral!==true)throw Error('Private native import required');
   let proof=await gmAuthority.authorize(e,{signal:controller.signal});
   const current=()=>{alive();if(e.ephemeral!==true||proof.campaignId!==campaignId||proof.principal!==principal||proof.operation!==(recovery?'pc_sheet_reconcile':'pc_sheet_import'))throw Error('Exact native import authority required');gmAuthority.check(proof);if(hash(gmAuthority.readDeclaration(proof).payload)!==hash(input))throw Error('Native import declaration changed');};
   if(recovery){
    // Explicit administrative recovery, not replay or a new admission.
    const originalReceipt=interactionReceipts.read(input.interaction),b=originalReceipt?.binding;
    if(!b||b.id!==input.interaction||b.campaignId!==campaignId||b.principal!==principal||b.channelId!==e.channelId||b.requestRef!=='native-character-import'||b.sceneId!=='pc-sheet-import'||b.actorId!=='human-gm:'+principal||b.kind!=='discord_command'||hash(b)!==originalReceipt.bindingHash)throw Error('Exact original private GM admission required');
    const readAdmission=()=>{const r=repository.readAdmissionForInteraction(campaignId,b.id,originalReceipt.bindingHash);if(!r||r.principal!==principal||r.campaignId!==campaignId)throw Error('Committed native admission not found');return r;};
    const admitted=readAdmission();membership.ownerUserId=admitted.ownerUserId;
    const guild=await client.guilds.fetch({guild:campaignId,force:true});
    const readOwner=async()=>guild?.id===campaignId?guild.members.fetch({user:admitted.ownerUserId,force:true}):null;
    const fingerprint=m=>{if(m?.id!==admitted.ownerUserId||m.guild?.id!==campaignId||m.user?.bot!==false)throw Error('Current admitted human owner required');return hash([m.id,m.guild.id,m.user.bot,m.joinedTimestamp??null]);};
    const ownerBefore=fingerprint(await readOwner());
    proof=await gmAuthority.refresh(proof,{signal:controller.signal});
    const ownerNow=await readOwner();
    const guard=()=>{current();if(membership.revoked||fingerprint(ownerNow)!==ownerBefore||hash(readAdmission())!==hash(admitted))throw Error('Native admission recovery authority changed');};
    const evidence=()=>{guard();return {kind:'native_character_admission_interaction_receipt',bindingHash:originalReceipt.bindingHash,campaignId,sceneId:b.sceneId,actorId:b.actorId,principal,sourceRef:admitted.sourceRef,sourceRevision:admitted.sourceRevision,receipt:{id:admitted.actorId,hash:hash(admitted)}};};
    stage='receipt';const recovered=interactionReceipts.reconcile(b.id,{check:guard,readEvidence:evidence});
    interactionReceipts.complete(id,recovered.receipt,{check:guard});interactionReceipts.claimReply(id,{check:guard});
    try{await e.editReply({content:'Saved native character admission confirmed: '+admitted.actorId+'. No new admission, registration or resource initialization performed.',allowedMentions:{parse:[]}});interactionReceipts.finishReply(id,'delivered',{check:bookkeeping});}catch(error){interactionReceipts.finishReply(id,'uncertain',{check:bookkeeping});report(error,e,'character_import_recovery_reply');}
    return {handled:true,status:'reconciled_sheet'};
   }
   if(qualificationSheetImportRoute(e)&&!qualificationScope)throw Error('Restricted local synthetic import is not enabled');
   const raw=qualificationSheetImportRoute(e)?await qualificationScope.readReviewedCharacterPacket(e,input,{check:current,signal:controller.signal}):await readCommandAttachment(input.file,{check:current,fetchImpl,signal:controller.signal,timeoutMs:10000});
   proof=await gmAuthority.refresh(proof,{signal:controller.signal});current();
   let packet;try{packet=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}catch{throw Error('Readable current native starting-character JSON required');}
   const prepared=prepareStartingCharacter(packet);
   const guild=await client.guilds.fetch({guild:campaignId,force:true});
   const readOwner=async()=>guild?.id===campaignId?guild.members.fetch({user:input.ownerUserId,force:true}):null;
   const ownerFingerprint=member=>{if(member?.id!==input.ownerUserId||member.guild?.id!==campaignId||member.user?.bot!==false)throw Error('Current explicit human character owner required');return hash([member.id,member.guild.id,member.user.bot,member.joinedTimestamp??null]);};
   const originalOwner=ownerFingerprint(await readOwner());
   proof=await gmAuthority.refresh(proof,{signal:controller.signal});
   const member=await readOwner(); // No subsequent await before admission.
   const guard=()=>{current();if(membership.revoked||ownerFingerprint(member)!==originalOwner)throw Error('Current explicit human character owner membership changed');};
   guard();
   // Stable setup identity: reuploads or changed choices for the same named
   // owned character cannot silently create an additional source. No update
   // or correction authority is granted by import.
   const sourceRef='pc-sheet-import:'+hash([campaignId,input.ownerUserId,prepared.sheet.name.normalize('NFKC').toLowerCase()]);
   const sourceRevision=hash([proof.sourceRef,proof.sourceRevision,originalOwner,byteHash(raw),prepared.sheetHash]);
   const interaction={id,bindingHash:hash(binding)};
   const declaration={campaignId,ownerUserId:input.ownerUserId,principal,sourceRef,sourceRevision,sheet:prepared.sheet,interaction};
   const readReview=()=>{guard();return {campaignId,ownerUserId:input.ownerUserId,principal,sourceRef,sourceRevision,sheetHash:prepared.sheetHash,interaction};};
   stage='effects';const receipt=repository.admitReviewedCharacter(declaration,{check:guard,readReview});
   stage='receipt';interactionReceipts.complete(id,{id:receipt.actorId,hash:hash(receipt)},{check:guard});
   interactionReceipts.claimReply(id,{check:guard});
   try{await e.editReply({content:'Native character sheet admitted: '+receipt.actorId+'. Registration and resource initialization remain separate.',allowedMentions:{parse:[]}});interactionReceipts.finishReply(id,'delivered',{check:bookkeeping});}catch(error){interactionReceipts.finishReply(id,'uncertain',{check:bookkeeping});report(error,e,'character_import_reply');}
   return {handled:true,status:'imported_sheet'};
  }catch(error){
   report(error,e,stage);
   try{
    const row=interactionReceipts.read(id);if(row.ack==='claimed')interactionReceipts.acknowledge(id,'uncertain',{check:bookkeeping});
    const held=interactionReceipts.hold(id,closed?'closed':stage,{check:bookkeeping});
    if(!closed&&held.ack==='deferred'&&held.reply==='not_started'&&e.ephemeral===true){
     interactionReceipts.claimReply(id,{check:bookkeeping});
     try{await e.editReply({content:recovery?'Saved admission could not be confirmed; no new character was imported.':'Native character import requires review. No new admission was confirmed; do not retry an uncertain result. Use /vc-character import-reconcile with interaction '+id+'.',allowedMentions:{parse:[]}});interactionReceipts.finishReply(id,'delivered',{check:bookkeeping});}catch{interactionReceipts.finishReply(id,'uncertain',{check:bookkeeping});}
    }
   }catch(storageError){report(storageError,e,'character_import_receipt');}
   return {handled:true,status:'native_review_required'};
  }finally{membershipChecks.delete(membership);}
 }
 async function handle(e){if(!claimsRoute(e))return false;if(pending.has(e.id))return pending.get(e.id);const job=execute(e);pending.set(e.id,job);try{return await job;}finally{pending.delete(e.id);}}
 const claimsRoute=e=>characterSheetImportRoute(e)||characterSheetReconcileRoute(e)||qualificationSheetImportRoute(e);
 return Object.freeze({claimsRoute,handle,close(){closed=true;controller.abort();client.off('guildMemberRemove',invalidate);client.off('guildMemberUpdate',updated);membershipChecks.clear();}});
}
