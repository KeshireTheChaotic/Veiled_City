// Rule reference (native audit):
// SRD 2.0 pp. 47-48, 86-89: when to roll, trait, Difficulty, stakes
// pp. 51-52: movement and conditions. Veiled City content/ENGINE/DAGGERHEART_MULTIPLAYER_CORE.md: Action-roll adjudication
// ENGINE/MULTIPLAYER_GM_RULES.md section 1.
import {ordinaryPcLifeReady} from './pc-resources.js';
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
/** Native GM adjudication of an actual owner declaration, not a player
 * assertion of success. The caller must have classified this as no-roll.
 * No permission to expose a new model operation is implied. */
export function inspectOwnerNoRoll(r,o,readPcLife,{preview=false,rolled=false,standingFullHpReady=()=>false,shared=false,bound=false}={}){
 o.check();
 const {campaignId:c,sceneId:s,actorId:a}=r;
 if(![c,s,a,r.sourceRef,r.sourceRevision,r.gmSourceRef,r.gmSourceRevision].every(id)||r.resolution!=='resolved_no_roll'&&!((preview||rolled)&&r.resolution==='requires_roll'))throw new Error('Exact native no-roll adjudication required');
 const source=o.sourceAuthority.inspectReference(r.sourceRef,r.sourceRevision),control=o.sourceAuthority.inspectControl(source),event=o.sourceAuthority.eventForReference(source.id),message=o.readMessage(c,event.messageId);
 // A committed ordinary plan already fixes the GM decision. Its live owner
 // proof separately binds the session, scene lifecycle, attendance and audience.
 let gm;
 if(bound&&preview&&shared&&r.resolution==='requires_roll'){
  const origin=o.gmSourceAuthority.inspectRecordedOrigin(r.gmSourceRef,r.gmSourceRevision);
  if(origin.campaignId!==c||origin.sceneId!==s||origin.role!=='ai_gm'||origin.actorIds.length)throw Error('Recorded world adjudication required');
 }else{
  gm=o.gmSourceAuthority.inspectReference(r.gmSourceRef,r.gmSourceRevision);
  const gc=o.gmSourceAuthority.inspectControl(gm);
  if(!o.gmSourceAuthority.revalidate(gm)||gm.campaign!==c||gm.scene!==s||gc.role!=='ai_gm'||gc.kind!=='world')throw Error('Current GM world adjudication required');
 }
 const actor=o.readActor(c,a),scene=o.readScene(c,s),session=scene&&o.readSession(c,scene.sessionId),life=readPcLife(c,a);
 if(!o.sourceAuthority.revalidate(source)||source.campaign!==c||source.scene!==s||source.actors.length!==1||source.actors[0]!==a||!source.recipients.includes(source.principal)||!shared&&source.recipients.length!==1||control.role!=='owner'||control.kind!=='pc'||control.actorId!==a||message?.origin==='discord_component'||message?.deleted!==false||message?.text!==source.text||event.actorId!==a||event.userId!==source.principal||actor?.kind!=='pc'||actor.status!=='active'||actor.controlRole!=='owner'||actor.ownerUserId!==source.principal||actor.controllerUserId!==source.principal||actor.sceneId!==s||scene?.status!=='active'||session?.status!=='active'||scene.participants.filter(p=>p.actorId===a&&p.userId===source.principal&&['present','late','guest'].includes(p.presence)).length!==1||!ordinaryPcLifeReady(life?.life)||life.life.ownerUserId!==source.principal||life.life.controlRevision!==actor.controlRevision||(life.defenses.hp.current>life.defenses.hp.max||life.defenses.hp.current===life.defenses.hp.max&&!standingFullHpReady(c,a)))throw new Error('Current owner declaration and independent GM no-roll adjudication required');
 return {source,gm,actor,scene,session,life};
}
