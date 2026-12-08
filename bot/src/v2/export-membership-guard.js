// A returned REST membership object may be stale when a departure/update
// was observed during its request. Invalidate only the in-flight disclosure.
export function createExportMembershipGuard(client){
 const active=new Set();let closed=false;
 const invalidate=m=>{for(const entry of active)if(m?.guild?.id===entry.campaign&&m.id===entry.principal)entry.revoked=true;};
 const updated=(before,after)=>{invalidate(before);invalidate(after);};
 client.on('guildMemberRemove',invalidate);client.on('guildMemberUpdate',updated);
 return Object.freeze({
  begin(campaign,principal){
   if(closed)throw Error('Closed export membership authority');
   const entry={campaign,principal,revoked:false};active.add(entry);
   return Object.freeze({check(){if(closed||entry.revoked)throw Error('Observed export membership revoked');},close(){active.delete(entry);}});
  },
  close(){if(closed)return;closed=true;client.off('guildMemberRemove',invalidate);client.off('guildMemberUpdate',updated);active.clear();}
 });
}
