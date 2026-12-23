// Rule reference (native audit):
// Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 2, 6, 7: control, attendance, knowledge and resource authority
// ENGINE/PERSISTENCE_SCHEMA.md: Save rule and Never cross the firewall. Infrastructure delegates specific mechanics
// no independent SRD rule asserted.
import {createHash} from 'node:crypto';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const id=value=>typeof value==='string'&&value.length>0&&value.length<=256;
/** Read-only GM policy: the campaign record's gm_role_id, plus only what the host passes explicitly
 * (a role, named user ids, or an administrator opt-in). Nothing is inferred from the legacy row.
 */
export function createCampaignGmPolicyReader({repository,gmRoleId=null,gmUserIds=[],allowAdministrators=false}){
  if(typeof repository?.getCampaign!=='function')throw new TypeError('Campaign repository required');
  if(!Array.isArray(gmUserIds)||gmUserIds.length>100||gmUserIds.some(u=>!id(u))||typeof allowAdministrators!=='boolean'||gmRoleId!==null&&!id(gmRoleId))throw new TypeError('Valid explicit GM configuration required');
  return campaignId=>{const row=repository.getCampaign(campaignId);if(!row||row.guild_id!==campaignId)throw new Error('Configured campaign GM authority required');const role=id(row.gm_role_id)?row.gm_role_id:gmRoleId;if(!id(role)&&!gmUserIds.length&&!allowAdministrators)throw new Error('Configured campaign GM role required');return {campaignId,revision:hash([campaignId,role??null,[...gmUserIds],allowAdministrators]),gmRoleId:id(role)?role:null,gmUserIds:[...gmUserIds],allowAdministrators};};
}
/** Resolves the owner's PC registered in the single active native session. The optional query is a
 * character id or exact name. Unregistered characters (e.g. reserves) are ignored; zero or several
 * registered matches are refused, never guessed.
 */
export function createOwnerSessionReader({sceneStore,repository,readPolicy}){
  if(typeof sceneStore?.activeSessions!=='function'||typeof repository?.listCharacters!=='function'||typeof readPolicy!=='function')throw new TypeError('Native scene store, character repository and policy required');
  return (campaignId,userId,query='')=>{
    const sessions=sceneStore.activeSessions(campaignId);if(sessions.length!==1)return null;
    const registered=repository.listCharacters(campaignId,userId,{includeClosed:false}).filter(c=>!query||c.id===query||c.name===query).map(c=>{
      const actor=sceneStore.readers.readActor(campaignId,c.id),scene=actor&&sceneStore.readers.readScene(campaignId,actor.sceneId);
      return actor?.ownerUserId===userId&&scene?.sessionId===sessions[0].id?{actor,scene}:null;
    }).filter(Boolean);
    if(registered.length!==1)return null;
    const {actor,scene}=registered[0];
    return {campaignId,ownerUserId:userId,actorId:actor.id,sessionId:scene.sessionId,sceneId:scene.id,gmRoleId:readPolicy(campaignId).gmRoleId};
  };
}
