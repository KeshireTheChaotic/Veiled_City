import {inspectDiscordAudience} from './discord-audience.js';

/** Native read-only refresh. Uses returned member/role collections instead of
 * assuming an existing cache is complete. No message, permission or state writes.
 */
/** Fresh REST pages avoid the gateway full-roster request throttle. No cached roster,
 * partial page, duplicate member or unbounded cursor walk can qualify an audience. */
async function fetchMembers(guild,signal){
  if(typeof guild.members?.list!=='function'||!Number.isSafeInteger(guild.memberCount)||guild.memberCount<1)throw new Error('Complete Discord REST membership required');
  const members=new Map(),maxPages=Math.ceil(guild.memberCount/1000)+1;let after;
  for(let pageNumber=0;pageNumber<maxPages;pageNumber++){
    signal?.throwIfAborted();
    const page=await guild.members.list({limit:1000,cache:false,...(after?{after}:{})});
    signal?.throwIfAborted();
    if(typeof page?.entries!=='function'||!Number.isSafeInteger(page.size)||page.size>1000)throw new Error('Incomplete Discord REST membership page');
    let highest=after??'0';
    for(const [key,member] of page.entries()){
      if(typeof key!=='string'||member?.id!==key||members.has(key)||after&&(!/^\d+$/.test(key)||BigInt(key)<=BigInt(after)))throw new Error('Inconsistent Discord REST membership page');
      members.set(key,member);
      if(/^\d+$/.test(key)&&BigInt(key)>BigInt(highest))highest=key;
    }
    if(members.size>guild.memberCount)throw new Error('Incomplete Discord membership count');
    if(page.size<1000)return members;
    if(highest===(after??'0'))throw new Error('Discord membership cursor did not advance');
    after=highest;
  }
  throw new Error('Incomplete Discord REST membership pagination');
}
// Restricted qualification only: inside one verified guard dispatch, the guard
// may supply the complete snapshot it last read fresh from REST for its pinned
// guild/channel. Never shared across dispatches; the guard still refreshes
// before every Discord write, acknowledgement and provider call.
const dispatchSnapshots=new WeakMap();
export function bindDispatchAudience(client,source){
  if(dispatchSnapshots.has(client)||typeof source!=='function')throw new TypeError('Single dispatch audience source required');
  dispatchSnapshots.set(client,source);
}
/** The current guard dispatch scope for this pinned guild/channel, or null. */
export function dispatchScope(client,guildId,channelId){return dispatchSnapshots.get(client)?.(guildId,channelId)??null;}
export function createDiscordAudienceReader({client}){
  if(typeof client?.guilds?.fetch!=='function')throw new TypeError('Native Discord client required');
  async function fetchSnapshot({guildId,channelId},signal){
    signal?.throwIfAborted();
    const guild=await client.guilds.fetch({guild:guildId,force:true});
    if(guild?.id!==guildId)throw new Error('Current Discord guild required');
    const [channel,members,roles]=await Promise.all([guild.channels.fetch(channelId,{force:true}),fetchMembers(guild,signal),guild.roles.fetch()]);
    signal?.throwIfAborted();
    if(channel?.id!==channelId||typeof members?.values!=='function'||typeof roles?.has!=='function')throw new Error('Complete Discord audience refresh required');
    const me=members.get(client.user?.id);
    return Object.freeze({guild:{id:guild.id,memberCount:guild.memberCount,members:{cache:members,me},roles:{cache:roles}},channel});
  }
  function inspect(snapshot,{channelId,sceneId,mode='party',ownerUserId=null,gmRoleId=null,participantIds=[],expectedChannelName=null}){
    if(snapshot.channel?.id!==channelId||expectedChannelName!==null&&snapshot.channel.name!==expectedChannelName)throw new Error('Complete Discord audience refresh required');
    return inspectDiscordAudience({guild:snapshot.guild,channel:snapshot.channel,sceneId,mode,ownerUserId,gmRoleId,participantIds});
  }
  async function read(request,{signal}={}){
    signal?.throwIfAborted();
    const verified=dispatchScope(client,request.guildId,request.channelId)?.snapshot??null;
    return inspect(verified??await fetchSnapshot(request,signal),request);
  }
  /** Always a complete REST read; returns the snapshot for the guard. */
  async function readFresh(request,{signal}={}){const snapshot=await fetchSnapshot(request,signal);return {audience:inspect(snapshot,request),snapshot};}
  return Object.freeze({read,readFresh});
}
