import {KeyedSerialQueue} from '../kernel/serial-queue.js';
import {publicationReviewFailureStage} from './discord-turn-runner.js';
/** Registered channels and authenticated controlling humans enter a turn. The native root publishes autonomously or selects explicit shadow mode; this observer does not choose recipients or grant rule effects. */
export function createDiscordMessageObserver({client,intake,sceneStore,readOwnerSession,turns=null,sceneQueue=new KeyedSerialQueue(),allowedGuildIds=null,onDraft=()=>{},onError=()=>{}}){
  if(typeof client?.on!=='function'||typeof client?.off!=='function'||typeof intake?.ingest!=='function'||typeof sceneStore?.readers?.readChannel!=='function'||typeof readOwnerSession!=='function'||typeof sceneQueue?.enqueue!=='function'||turns&&typeof turns.respond!=='function')throw new TypeError('Native message observer dependencies required');
  const pending=new Set(),queued=new Set(),controller=new AbortController();let closed=false;
  const report=(error,message)=>{const publicationStage=publicationReviewFailureStage(error);try{onError(error,{messageId:message?.id??null,stage:'message_intake',...(publicationStage?{publicationStage}:{})});}catch{}};
  function request(m){
    if(closed||!m?.id||!m.guildId||!m.channelId||m.author?.bot!==false||m.webhookId||m.system||allowedGuildIds&&!allowedGuildIds.has(m.guildId))return null;
    const channel=sceneStore.readers.readChannel(m.guildId,m.channelId);if(!channel)return null;
    const route=readOwnerSession(m.guildId,m.author.id,'');if(route?.sceneId!==channel.sceneId||route.ownerUserId!==m.author.id)return null;
    return {guildId:m.guildId,channelId:m.channelId,messageId:m.id,userId:m.author.id,actorId:route.actorId,sceneId:channel.sceneId,mode:channel.kind,ownerUserId:channel.ownerUserId??null,gmRoleId:route.gmRoleId??null,participantIds:channel.kind==='party'?channel.recipientIds:[]};
  }
  const listener=m=>{
    let req;try{req=request(m);}catch(error){report(error,m);return;}
    if(!req)return;
    // Serialize the complete narrative/publication lifecycle within a scene,
    // including private channels. This is transport ordering, not initiative.
    const entry={req,m};queued.add(entry);
    const run=sceneQueue.enqueue(JSON.stringify([req.guildId,req.sceneId]),async()=>{
      queued.delete(entry);controller.signal.throwIfAborted();
      const current=request(m);
      if(!current||JSON.stringify(current)!==JSON.stringify(req))throw new Error('Queued message scope changed');
      if(!turns)return intake.ingest(req,{signal:controller.signal});
      // Only still-queued party declarations in the exact same audience.
      // Never co-mingle private intentions or assign actions to other owners.
      const related=[],seen=new Set([req.messageId]);
      if(req.mode==='party')for(const candidate of queued){
        const r=candidate.req;
        if(r.guildId!==req.guildId||r.sceneId!==req.sceneId||r.channelId!==req.channelId||r.mode!=='party'||r.userId===req.userId||r.gmRoleId!==req.gmRoleId||JSON.stringify([...r.participantIds].sort())!==JSON.stringify([...req.participantIds].sort())||seen.has(r.messageId))continue;
        try{if(JSON.stringify(request(candidate.m))!==JSON.stringify(r))continue;}catch{continue;}
        seen.add(r.messageId);
        // Previously claimed transport replays still get their own recovery
        // turn, but must not consume a fresh declaration's lookahead slot.
        try{if(turns.hasClaimedRequest?.(r))continue;}catch(error){report(error,candidate.m);continue;}
        related.push(structuredClone(r));if(related.length===8)break;
      }
      const result=await turns.respond(req,{signal:controller.signal,...(related.length?{relatedRequests:related}:{})});
      controller.signal.throwIfAborted();
      return onDraft(result,req,{signal:controller.signal});
    });
    const job=Promise.resolve(run).catch(error=>report(error,m)).finally(()=>{queued.delete(entry);pending.delete(job);});pending.add(job);
  };
  client.on('messageCreate',listener);
  return Object.freeze({drain:()=>Promise.allSettled([...pending]),close(){closed=true;controller.abort();client.off('messageCreate',listener);}});
}
