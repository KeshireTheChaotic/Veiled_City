// SRD 2.0: content/SRD/31-core-gm-mechanics.md, USING FEAR.
// The GM explicitly reviews the initial mechanical campaign roster;
// admitted sheets, attendance, channel access and fictional party membership do not define it.
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
export const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export const rosterActorId=v=>typeof v==='string'&&/^pc:[a-f0-9]{64}$/.test(v);
export const validRosterMembers=v=>Array.isArray(v)&&v.length>0&&v.length<=256&&v.every(p=>p&&Object.keys(p).sort().join(',')==='actorId,ownerUserId,revision'&&rosterActorId(p.actorId)&&id(p.ownerUserId)&&digest(p.revision))&&new Set(v.map(p=>p.actorId)).size===v.length;
export function parseCampaignRoster(raw){
 if(raw==null)return null;
 if(typeof raw!=='string'||raw.length>6000)throw Error('Exact campaign roster actor IDs required');
 const ids=raw.split(',').map(v=>v.trim());
 if(!ids.length||ids.length>256||!ids.every(rosterActorId)||new Set(ids).size!==ids.length)throw Error('Exact distinct campaign roster actor IDs required');
 return ids.sort();
}
export function captureCampaignRoster(repository,c,ids){
 if(!Array.isArray(ids)||!ids.length||ids.length>256||!ids.every(rosterActorId)||new Set(ids).size!==ids.length||JSON.stringify(ids)!==JSON.stringify([...ids].sort()))throw Error('Complete explicit campaign roster required');
 return repository.withValidationSnapshot(()=>{
  const campaign=repository.getCampaign(c),rows=ids.map(actor=>repository.getCharacter(actor));
  if(campaign?.guild_id!==c||!digest(campaign.revision)||rows.some((row,i)=>row?.id!==ids[i]||row.guild_id!==c||row.status!=='active'||row.is_guest!==0))throw Error('Exact reviewed native campaign roster required');
  const members=rows.map(row=>({actorId:row.id,ownerUserId:row.owner_user_id,revision:row.revision}));
  if(!validRosterMembers(members))throw Error('Exact reviewed native campaign roster required');
  return {campaignId:c,campaignRevision:campaign.revision,members};
 });
}
export const campaignRosterRule='SRD2.0:31-core-gm-mechanics:USING FEAR';
