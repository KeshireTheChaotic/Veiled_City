// Rule reference (native audit):
// Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 2, 6, 7: control, attendance, knowledge and resource authority
// ENGINE/PERSISTENCE_SCHEMA.md: Save rule and Never cross the firewall. Infrastructure delegates specific mechanics
// no independent SRD rule asserted.
import {createHash} from 'node:crypto';
import {isCurrentNativeCampaignRepository} from './native-campaign-repository.js';
import {captureStartingParty} from './starting-party.js';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
/** Fixed native creation from an observed human declaration. Opening is a scene
 * occasion only; owner registration/attendance and fictional position stay separate.
 */
export function createNativeSessionSetup({sceneStore,gmAuthority,qualificationScope=null,characters=null}){
  if(typeof sceneStore?.activeSessions!=='function'||typeof sceneStore?.commitSnapshot!=='function'||typeof gmAuthority?.check!=='function'||typeof gmAuthority?.readDeclaration!=='function')throw new TypeError('Native session store and human GM authority required');
  function start(proof,party=null){
    const declaration=gmAuthority.readDeclaration(proof);
    if(proof?.kind!=='native_human_gm_authority'||proof.role!=='human_gm'||proof.operation!=='session_start'||declaration.operation!=='session_start'||declaration.targetRef!==proof.targetRef||hash(declaration.payload)!==proof.snapshotHash||declaration.snapshotHash!==proof.snapshotHash)throw new Error('Exact observed human session-start declaration required');
    const campaignId=proof.campaignId,sessionId=proof.targetRef,sceneId=`${sessionId}:opening`,session={id:sessionId,campaignId,status:'active',title:declaration.payload.title,assembly:declaration.payload.assembly,setup:{interactionId:proof.interactionId,principal:proof.principal,sourceRef:proof.sourceRef,sourceRevision:proof.sourceRevision,snapshotHash:proof.snapshotHash}},scene={id:sceneId,campaignId,sessionId,status:'active',participants:[]};
    if(party!==null&&(typeof qualificationScope?.checkPartyBinding!=='function'||typeof party.check!=='function'||party.channelRecord?.campaignId!==campaignId||party.channelRecord.id!==proof.channelId||party.channelRecord.sceneId!==sceneId||party.channelRecord.kind!=='party'||party.channelRecord.permissionsVerified!==true))throw new Error('Exact restricted party binding required');
    const ids=declaration.payload.startingParty??null;
    if(ids&&!isCurrentNativeCampaignRepository(characters))throw Error('Exact current native starting party repository required');
    const review=ids?captureStartingParty(characters,campaignId,ids):null,startingParty=review?{id:'starting-party',...review,sessionId,setup:session.setup}:null;
    const check=()=>{gmAuthority.check(proof);if(startingParty){const existing=sceneStore.readStartingParty(campaignId);if(existing&&hash(existing.record)!==hash(startingParty))throw Error('Campaign starting party already committed');if(hash(captureStartingParty(characters,campaignId,ids))!==hash(review))throw Error('Reviewed starting party changed');}if(party)qualificationScope.checkPartyBinding(party,proof);if(hash(gmAuthority.readDeclaration(proof))!==hash(declaration))throw new Error('Native session declaration changed');const active=sceneStore.activeSessions(campaignId),own=sceneStore.readers.readSession(campaignId,sessionId);if(active.length>1||!own&&active.length)throw new Error('Existing active session requires native lifecycle review');};
    const receipt=sceneStore.commitSnapshot({campaignId,principal:proof.principal,sourceRef:`session-start:${proof.sourceRef}`,records:[{kind:'session',data:session,expectedRevision:null},{kind:'scene',data:scene,expectedRevision:null},...(party?[{kind:'channel',data:party.channelRecord,expectedRevision:null}]:[]),...(startingParty?[{kind:'startingParty',data:startingParty,expectedRevision:null}]:[])]},{check});
    return {session:sceneStore.readers.readSession(campaignId,sessionId),scene:sceneStore.readers.readScene(campaignId,sceneId),receipt,startingParty};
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
  function reopen(proof){
    const declaration=gmAuthority.readDeclaration(proof);
    if(proof?.kind!=='native_human_gm_authority'||proof.role!=='human_gm'||proof.operation!=='session_reopen'||declaration.operation!=='session_reopen'||declaration.targetRef!==proof.targetRef||declaration.snapshotHash!==proof.snapshotHash)throw new Error('Exact observed human session-reopen declaration required');
    const campaignId=proof.campaignId,sessionId=proof.targetRef,endedBy=(kind,id)=>sceneStore.history(campaignId,kind,id).at(-1)?.sourceRef?.startsWith('session-end:')===true;let restored=false;
    const check=()=>{gmAuthority.check(proof);if(hash(gmAuthority.readDeclaration(proof))!==hash(declaration))throw new Error('Native session declaration changed');const active=sceneStore.activeSessions(campaignId),own=sceneStore.readers.readSession(campaignId,sessionId);
      if(!(own?.status==='ended'&&endedBy('session',sessionId)&&active.length===0)&&!(restored&&own?.status==='active'&&active.length===1&&active[0].id===sessionId))throw new Error('Only a session ended by native end can reopen, with no other active session');};
    check();const strip=({revision,...data})=>data,session=sceneStore.readers.readSession(campaignId,sessionId),scenes=sceneStore.sessionScenes(campaignId,sessionId).filter(s=>s.status==='closed'&&endedBy('scene',s.id));restored=true;
    const receipt=sceneStore.commitSnapshot({campaignId,principal:proof.principal,sourceRef:`session-reopen:${proof.sourceRef}`,records:[{kind:'session',data:{...strip(session),status:'active'},expectedRevision:Number(session.revision)},...scenes.map(s=>({kind:'scene',data:{id:s.id,campaignId:s.campaignId,sessionId:s.sessionId,status:'active',participants:s.participants},expectedRevision:Number(s.revision)}))]},{check});
    return {session:sceneStore.readers.readSession(campaignId,sessionId),reopenedScenes:scenes.map(s=>s.id),receipt};
  }
  return Object.freeze({start,end,reopen});
}
