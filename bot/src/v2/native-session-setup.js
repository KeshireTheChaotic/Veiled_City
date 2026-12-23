// Rule reference (native audit):
// Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 2, 6, 7: control, attendance, knowledge and resource authority
// ENGINE/PERSISTENCE_SCHEMA.md: Save rule and Never cross the firewall. Infrastructure delegates specific mechanics
// no independent SRD rule asserted.
import {createHash} from 'node:crypto';
import {isCurrentNativeCampaignRepository} from './native-campaign-repository.js';
import {captureCampaignRoster} from './campaign-roster.js';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
/** Fixed native creation from an observed human declaration. Opening is a scene
 * occasion only; owner registration/attendance and fictional position stay separate.
 */
export function createNativeSessionSetup({sceneStore,gmAuthority,qualificationScope=null,characters=null,audienceReader=null,readGmRoleId=()=>null}){
  if(typeof sceneStore?.activeSessions!=='function'||typeof sceneStore?.commitSnapshot!=='function'||typeof gmAuthority?.check!=='function'||typeof gmAuthority?.readDeclaration!=='function')throw new TypeError('Native session store and human GM authority required');
  const ordinaryBindings=new WeakMap(),reopenBindings=new WeakMap();
  // Explicit GM setup only. Transport recipients/writers do not establish party
  // membership, attendance, control or perception. The initial campaign roster is reviewed
  // separately; later sessions use current admitted identities solely to classify
  // privileged PC owners, never to assign membership or physical presence.
  function ordinaryScope(proof){
    const d=gmAuthority.readDeclaration(proof),c=proof.campaignId;
    if(qualificationScope||proof.operation!=='session_start'||d.payload.partyChannelId!==proof.channelId||!isCurrentNativeCampaignRepository(characters))throw Error('Explicit ordinary party binding authority required');
    const ids=d.payload.campaignRoster,review=ids?captureCampaignRoster(characters,c,ids):null,prior=ids?null:sceneStore.readCampaignRoster(c);
    if(!review&&!prior)throw Error('Reviewed campaign roster required before ordinary party binding');
    const identity=review??characters.withValidationSnapshot(()=>{
      const campaign=characters.getCampaign(c),rows=characters.listCampaignPartyCharacters(c);
      if(campaign?.guild_id!==c||!Array.isArray(rows)||rows.length>256||rows.some(r=>r.guild_id!==c||!['active','guest'].includes(r.status)||!r.owner_user_id))throw Error('Complete current PC identity source required');
      return {campaignId:c,campaignRevision:campaign.revision,members:rows.map(r=>({actorId:r.id,ownerUserId:r.owner_user_id,revision:r.revision}))};
    });
    const owners=[...new Set(identity.members.map(p=>p.ownerUserId))].sort();
    if(!owners.length)throw Error('Current PC identities required for party channel');
    return {identity,priorReceipt:prior?.receiptHash??null,request:{guildId:c,channelId:proof.channelId,sceneId:proof.targetRef+':opening',mode:'party',gmRoleId:readGmRoleId(c),participantIds:owners}};
  }
  async function prepareOrdinaryPartyBinding(proof,{signal}={}){
    if(typeof audienceReader?.read!=='function')throw Error('Native party audience reader required');
    const scope=ordinaryScope(proof),fingerprint=hash(scope),first=await audienceReader.read(scope.request,{signal});
    const refreshed=await gmAuthority.refresh(proof,{signal}),second=await audienceReader.read(scope.request,{signal});
    gmAuthority.check(refreshed);signal?.throwIfAborted();
    if(hash(ordinaryScope(refreshed))!==fingerprint||first.fingerprint!==second.fingerprint)throw Error('Discord party audience or reviewed identity changed during registration');
    const ch=second.channelRecord,existing=sceneStore.readers.readChannel(proof.campaignId,proof.channelId);
    if(ch?.campaignId!==proof.campaignId||ch.id!==proof.channelId||ch.sceneId!==scope.request.sceneId||ch.kind!=='party'||ch.permissionsVerified!==true||!scope.request.participantIds.some(u=>ch.writerIds.includes(u)))throw Error('Exact writable current PC party audience required');
    // A private channel is never promoted to party. A closed prior session's
    // party route may move only to a newly declared opening scene.
    if(existing){const old=sceneStore.readers.readScene(proof.campaignId,existing.sceneId);if(existing.kind!=='party'||old?.status!=='closed'||sceneStore.readers.readSession(proof.campaignId,old.sessionId)?.status!=='ended'||gmAuthority.readDeclaration(refreshed).payload.campaignRoster)throw Error('Party channel is already bound; native review required');}
    const binding=Object.freeze({channelRecord:ch,expectedRevision:existing?Number(existing.revision):null});
    ordinaryBindings.set(binding,{proofHash:hash(refreshed),fingerprint,channelHash:hash(ch)});
    return {proof:refreshed,binding};
  }
  function start(proof,party=null){
    const declaration=gmAuthority.readDeclaration(proof);
    if(proof?.kind!=='native_human_gm_authority'||proof.role!=='human_gm'||proof.operation!=='session_start'||declaration.operation!=='session_start'||declaration.targetRef!==proof.targetRef||hash(declaration.payload)!==proof.snapshotHash||declaration.snapshotHash!==proof.snapshotHash)throw new Error('Exact observed human session-start declaration required');
    const campaignId=proof.campaignId,sessionId=proof.targetRef,sceneId=`${sessionId}:opening`,session={id:sessionId,campaignId,status:'active',title:declaration.payload.title,assembly:declaration.payload.assembly,setup:{interactionId:proof.interactionId,principal:proof.principal,sourceRef:proof.sourceRef,sourceRevision:proof.sourceRevision,snapshotHash:proof.snapshotHash},...(declaration.payload.partyChannelId?{partyChannelId:declaration.payload.partyChannelId}:{})},scene={id:sceneId,campaignId,sessionId,status:'active',participants:[]};
    const ordinary=party&&ordinaryBindings.get(party);
    if(qualificationScope&&declaration.payload.partyChannelId)throw Error('Ordinary party binding forbidden in restricted qualification');
    if(Boolean(declaration.payload.partyChannelId)!==Boolean(ordinary)||ordinary&&(qualificationScope||ordinary.proofHash!==hash(proof)||ordinary.channelHash!==hash(party.channelRecord)))throw Error('Exact observed ordinary party binding required');
    if(party!==null&&(!ordinary&&(typeof qualificationScope?.checkPartyBinding!=='function'||typeof party.check!=='function')||party.channelRecord?.campaignId!==campaignId||party.channelRecord.id!==proof.channelId||party.channelRecord.sceneId!==sceneId||party.channelRecord.kind!=='party'||party.channelRecord.permissionsVerified!==true))throw new Error('Exact native party binding required');
    const ids=declaration.payload.campaignRoster??null;
    if(ids&&!isCurrentNativeCampaignRepository(characters))throw Error('Exact current native campaign roster repository required');
    const review=ids?captureCampaignRoster(characters,campaignId,ids):null,campaignRoster=review?{id:'campaign-roster',...review,sessionId,setup:session.setup}:null;
    const check=()=>{gmAuthority.check(proof);if(campaignRoster){const existing=sceneStore.readCampaignRoster(campaignId);if(existing&&hash(existing.record)!==hash(campaignRoster))throw Error('Campaign campaign roster already committed');if(hash(captureCampaignRoster(characters,campaignId,ids))!==hash(review))throw Error('Reviewed campaign roster changed');}if(ordinary){if(hash(ordinaryScope(proof))!==ordinary.fingerprint||hash(party.channelRecord)!==ordinary.channelHash)throw Error('Ordinary party binding authority changed');}else if(party)qualificationScope.checkPartyBinding(party,proof);if(hash(gmAuthority.readDeclaration(proof))!==hash(declaration))throw new Error('Native session declaration changed');const active=sceneStore.activeSessions(campaignId),own=sceneStore.readers.readSession(campaignId,sessionId);if(active.length>1||!own&&active.length)throw new Error('Existing active session requires native lifecycle review');};
    const receipt=sceneStore.commitSnapshot({campaignId,principal:proof.principal,sourceRef:`session-start:${proof.sourceRef}`,records:[{kind:'session',data:session,expectedRevision:null},{kind:'scene',data:scene,expectedRevision:null},...(party?[{kind:'channel',data:party.channelRecord,expectedRevision:ordinary?party.expectedRevision:null}]:[]),...(campaignRoster?[{kind:'campaignRoster',data:campaignRoster,expectedRevision:null}]:[])]},{check});
    return {session:sceneStore.readers.readSession(campaignId,sessionId),scene:sceneStore.readers.readScene(campaignId,sceneId),receipt,campaignRoster};
  }
  /** Ends the single active session and closes its active scenes in one transaction.
   * Nothing is deleted: pending actions, rolls and prompts stay in their own stores, and
   * closing the scenes only withholds proofs bound to them until a native review.
   */
  function end(proof){
    const declaration=gmAuthority.readDeclaration(proof);
    if(proof?.kind!=='native_human_gm_authority'||proof.role!=='human_gm'||proof.operation!=='session_end'||declaration.operation!=='session_end'||declaration.targetRef!==proof.targetRef||declaration.snapshotHash!==proof.snapshotHash)throw new Error('Exact observed human session-end declaration required');
    const campaignId=proof.campaignId,strip=({revision,...data})=>data;let active;
    const check=()=>{gmAuthority.check(proof);if(hash(gmAuthority.readDeclaration(proof))!==hash(declaration))throw new Error('Native session declaration changed');active=sceneStore.activeSessions(campaignId);if(target?sceneStore.readers.readSession(campaignId,target.id)?.status!=='ended'&&(active.length!==1||active[0].id!==target.id):active.length!==1)throw new Error('Exactly one active session required to end');};
    let target=null;check();const session=active[0];target=session;const scenes=sceneStore.activeScenes(campaignId,session.id);
    const receipt=sceneStore.commitSnapshot({campaignId,principal:proof.principal,sourceRef:`session-end:${proof.sourceRef}`,records:[{kind:'session',data:{...strip(session),status:'ended'},expectedRevision:Number(session.revision)},...scenes.map(s=>({kind:'scene',data:{id:s.id,campaignId:s.campaignId,sessionId:s.sessionId,status:'closed',participants:s.participants},expectedRevision:Number(s.revision)}))]},{check});
    return {session:sceneStore.readers.readSession(campaignId,session.id),closedScenes:scenes.map(s=>s.id),receipt};
  }
  /** Reopens an ended session only if the native end command ended it, restoring exactly
   * the scenes that command closed. It never creates PC arrival or resets resources.
   */
  function reopenScope(proof){
    const d=gmAuthority.readDeclaration(proof),c=proof.campaignId,s=sceneStore.readers.readSession(c,proof.targetRef),ch=s?.partyChannelId&&sceneStore.readers.readChannel(c,s.partyChannelId),scene=ch&&sceneStore.readers.readScene(c,ch.sceneId);
    if(qualificationScope||proof.operation!=='session_reopen'||d.targetRef!==proof.targetRef||!s?.partyChannelId||ch?.kind!=='party'||ch.permissionsVerified!==true||scene?.sessionId!==s.id||scene.campaignId!==c)throw Error('Original ordinary party channel must still belong to the session');
    const {revision,...record}=ch;
    return {sessionId:s.id,channel:ch,record,request:{guildId:c,channelId:ch.id,sceneId:ch.sceneId,mode:'party',gmRoleId:readGmRoleId(c),participantIds:ch.recipientIds}};
  }
  async function prepareOrdinaryReopen(proof,{signal}={}){
    const session=sceneStore.readers.readSession(proof.campaignId,proof.targetRef);
    if(!session?.partyChannelId)return {proof,binding:null};
    const scope=reopenScope(proof),fingerprint=hash(scope);
    if(session.status!=='ended'||sceneStore.readers.readScene(proof.campaignId,scope.channel.sceneId)?.status!=='closed')throw Error('Closed original ordinary party route required');
    const first=await audienceReader.read(scope.request,{signal}),refreshed=await gmAuthority.refresh(proof,{signal}),second=await audienceReader.read(scope.request,{signal});
    gmAuthority.check(refreshed);signal?.throwIfAborted();
    if(hash(reopenScope(refreshed))!==fingerprint||first.fingerprint!==second.fingerprint||hash(second.channelRecord)!==hash(scope.record))throw Error('Ordinary party channel requires permission reconciliation before reopening');
    const binding=Object.freeze({});reopenBindings.set(binding,{proofHash:hash(refreshed),fingerprint});
    return {proof:refreshed,binding};
  }
  function reopen(proof,binding=null){
    const declaration=gmAuthority.readDeclaration(proof);
    if(proof?.kind!=='native_human_gm_authority'||proof.role!=='human_gm'||proof.operation!=='session_reopen'||declaration.operation!=='session_reopen'||declaration.targetRef!==proof.targetRef||declaration.snapshotHash!==proof.snapshotHash)throw new Error('Exact observed human session-reopen declaration required');
    const campaignId=proof.campaignId,sessionId=proof.targetRef,endedBy=(kind,id)=>sceneStore.history(campaignId,kind,id).at(-1)?.sourceRef?.startsWith('session-end:')===true;let restored=false;
    const ordinary=sceneStore.readers.readSession(campaignId,sessionId)?.partyChannelId,prepared=binding&&reopenBindings.get(binding);
    if(Boolean(ordinary)!==Boolean(prepared)||prepared&&prepared.proofHash!==hash(proof))throw Error('Exact ordinary party reopening authority required');
    const check=()=>{gmAuthority.check(proof);if(prepared&&hash(reopenScope(proof))!==prepared.fingerprint)throw Error('Ordinary party reopening authority changed');if(hash(gmAuthority.readDeclaration(proof))!==hash(declaration))throw new Error('Native session declaration changed');const active=sceneStore.activeSessions(campaignId),own=sceneStore.readers.readSession(campaignId,sessionId);
      if(!(own?.status==='ended'&&endedBy('session',sessionId)&&active.length===0)&&!(restored&&own?.status==='active'&&active.length===1&&active[0].id===sessionId))throw new Error('Only a session ended by native end can reopen, with no other active session');};
    check();const strip=({revision,...data})=>data,session=sceneStore.readers.readSession(campaignId,sessionId),scenes=sceneStore.sessionScenes(campaignId,sessionId).filter(s=>s.status==='closed'&&endedBy('scene',s.id));restored=true;
    const receipt=sceneStore.commitSnapshot({campaignId,principal:proof.principal,sourceRef:`session-reopen:${proof.sourceRef}`,records:[{kind:'session',data:{...strip(session),status:'active'},expectedRevision:Number(session.revision)},...scenes.map(s=>({kind:'scene',data:{id:s.id,campaignId:s.campaignId,sessionId:s.sessionId,status:'active',participants:s.participants},expectedRevision:Number(s.revision)}))]},{check});
    return {session:sceneStore.readers.readSession(campaignId,sessionId),reopenedScenes:scenes.map(s=>s.id),receipt};
  }
  return Object.freeze({start,end,reopen,prepareOrdinaryPartyBinding,prepareOrdinaryReopen});
}
