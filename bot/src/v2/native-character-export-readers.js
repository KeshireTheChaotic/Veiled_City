// Persistence Schema: never cross the firewall. Only already delivered native
// testimony is exported here; it is not truth, new disclosure or gameplay authority.
// Private imports/canon and mechanical state retain their existing store owners.
import {createHash} from 'node:crypto';
import {isCurrentNativeCampaignRepository} from './native-campaign-repository.js';
const hash=v=>createHash('sha256').update(v,'utf8').digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const list=v=>Array.isArray(v)&&v.every(id)&&new Set(v).size===v.length;
export function createNativeCharacterExportReaders({repository,store=null,publicationMemory=null,npcSpeech=null}){
 if(!isCurrentNativeCampaignRepository(repository)||store&&[store.exportDeliveredRefs,store.metadata,store.readText,publicationMemory?.entitled,npcSpeech?.entitled,npcSpeech?.describe].some(v=>typeof v!=='function'))throw Error('Complete current native export source required');
 function facts(c,owner,actor){
  const sheet=repository.getCharacter(actor);
  if(sheet?.guild_id!==c||sheet.owner_user_id!==owner||sheet.id!==actor)throw Error('Exact native export owner required');
  if(!store)return [];
  const audience={campaign:c,principal:owner,recipients:[owner],actors:[actor]};
  const refs=store.exportDeliveredRefs(c,owner,actor),rows=[];
  for(const ref of refs){
   const row=store.metadata(c,ref),kind=row?.origin?.kind,reader=['native_gm_statement','native_shared_reaction_statement'].includes(kind)?publicationMemory:kind==='native_npc_speech'?npcSpeech:null;
   if(!reader||row.id!==ref||row.campaignId!==c||row.status!=='active'||row.scope!=='campaign'||row.kind!=='testimony'||row.visibility!=='recipients'||row.disclosure!=='observed'||!list(row.recipientIds)||!row.recipientIds.includes(owner)||row.viewActorIds!==undefined&&(!list(row.viewActorIds)||!row.viewActorIds.includes(actor))||!Array.isArray(row.sourceRefs)||row.sourceRefs.length||!reader.entitled(row,audience))throw Error('Complete delivered export testimony required');
   const body=store.readText(c,ref,row.revision);
   if(body?.revision!==row.revision||typeof body.text!=='string'||body.text.length>16000||hash(body.text)!==row.contentHash)throw Error('Delivered export body changed');
   const attribution=reader.describe(row,audience);
   rows.push({category:'testimony',fact_key:ref,content:body.text,visibility:row.viewActorIds?'character':'party',source:attribution.kind});
  }
  return rows;
 }
 // There is no current player-disclosed relationship writer. Private edges
 // must not be promoted by being mentioned in delivered narration.
 function ownerFacets(c,owner,actor){return {facts:facts(c,owner,actor),relationships:[],scope:'verified_delivered_testimony_only'};}
 function gmFacets(c,actor){
  const sheet=repository.getCharacter(actor);if(sheet?.guild_id!==c||sheet.id!==actor)throw Error('Exact native GM export character required');
  // Character-associated private records are projected by the existing
  // private-hook store in the GM service, not by a second fact/canon owner.
  return {facts:facts(c,sheet.owner_user_id,actor),clocks:[],threads:[],references:[],relationships:[],hooks:[],canon:[],conflicts:[],proposals:[],scope:'character_testimony_and_private_imports'};
 }
 return Object.freeze({ownerFacets,gmFacets});
}
