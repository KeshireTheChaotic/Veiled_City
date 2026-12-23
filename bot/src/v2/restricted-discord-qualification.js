// Veiled City AUDIENCE_FIRST_SPEC section 1; current LIVE_QUALIFICATION_RUNBOOK.
// Qualification-only transport boundary. No gameplay or recipient authority.
import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash} from 'node:crypto';
import {characterSheetImportInput} from './character-sheet-import-input.js';
import {ChannelType} from 'discord.js';
import {createDiscordAudienceReader,bindDispatchAudience} from './discord-audience-reader.js';

const id=v=>typeof v==='string'&&/^\d{5,25}$/.test(v);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const sorted=values=>[...values].sort();
const tokenOk=v=>typeof v==='string'&&/^[A-Za-z0-9_.-]{1,512}$/.test(v);
const unavailable=(qualificationStage='configuration',qualificationHttpClass=null)=>Object.assign(new Error('Restricted Discord qualification scope unavailable'),{qualificationStage,...(qualificationHttpClass?{qualificationHttpClass}:{})});
// Allowlisted Discord JSON error codes only (no body, URL, token or IDs):
// 10062 unknown/expired interaction, 40060 already acknowledged, 50035 invalid form body, 50001/50013 access/permissions.
const ackCodes=new Set([10062,40060,50035,50001,50013]);
async function ackDetail(response){
 const d={};if(Number.isInteger(response?.status)&&response.status>=400&&response.status<500)d.qualificationHttpStatus=response.status;
 try{const code=(await response.clone().json())?.code;if(ackCodes.has(code))d.qualificationDiscordCode=code;}catch{}
 return d;
}
const httpClass=response=>Number.isInteger(response?.status)&&response.status>=100&&response.status<600?`${Math.floor(response.status/100)}xx`:'unknown';
export function restrictedQualificationOptions(env,guildId){
 const fields=['VK2_QUALIFICATION_CHANNEL_ID','VK2_QUALIFICATION_BOT_ID','VK2_QUALIFICATION_READER_IDS','VK2_QUALIFICATION_ACTOR_IDS'];
 const importFields=['VK2_QUALIFICATION_SYNTHETIC_IMPORT','VK2_QUALIFICATION_IMPORT_PATH','VK2_QUALIFICATION_IMPORT_SHA256'];
 const setup=importFields.some(k=>env[k]!==undefined);
 if(!fields.some(k=>Object.hasOwn(env,k)&&env[k]!==undefined)){if(setup)throw unavailable();return null;}
 const list=k=>{const a=String(env[k]??'').split(',').map(v=>v.trim());if(!a.length||a.length>128||a.some(v=>!id(v))||new Set(a).size!==a.length)throw unavailable();return sorted(a);};
 const channelId=env[fields[0]],botId=env[fields[1]],readers=list(fields[2]),actors=list(fields[3]);
 if(![guildId,channelId,botId].every(id)||readers.includes(botId)||actors.some(v=>!readers.includes(v)))throw unavailable();
 if(setup&&(env[importFields[0]]!=='1'||actors.length!==1||typeof env[importFields[1]]!=='string'||!env[importFields[1]]||env[importFields[1]].length>1024||!(/^[a-f0-9]{64}$/).test(env[importFields[2]]??'')))throw unavailable();
 const reviewedImport=setup?Object.freeze({path:env[importFields[1]],sha256:env[importFields[2]],ownerUserId:actors[0]}):null;
 return Object.freeze({guildId,channelId,botId,readers:Object.freeze(readers),actors:Object.freeze(actors),...(reviewedImport?{reviewedImport}:{})});
}

export function installRestrictedDiscordQualification({client,scope,reviewedPacket=null,onError=()=>{}}){
 if(!scope||typeof client?.emit!=='function'||typeof client?.rest?.options?.makeRequest!=='function'||typeof client?.guilds?.fetch!=='function'||client.listenerCount('messageCreate')||client.listenerCount('interactionCreate'))throw unavailable();
 const {guildId:g,channelId:c,botId,readers,actors}=scope;
 const approvedBytes=reviewedPacket===null?null:Buffer.from(reviewedPacket);
 if(scope.reviewedImport?(!approvedBytes||approvedBytes.length<1||approvedBytes.length>65536||createHash('sha256').update(approvedBytes).digest('hex')!==scope.reviewedImport.sha256):approvedBytes!==null)throw unavailable();
 const context=new AsyncLocalStorage(),jobs=new Set(),options=client.rest.options,raw=options.makeRequest.bind(options),emit=client.emit.bind(client),audiences=createDiscordAudienceReader({client});
 const partyBindings=new WeakSet();
 // Native audience reads inside a verified dispatch reuse that dispatch's latest
 // fresh snapshot. Every guard verify must equal the pinned fingerprint and any
 // relevant gateway change stops the guard, so a fresh read could only return
 // the same audience or stop. Writes, acknowledgements and provider calls still
 // refresh first; nothing is shared across dispatches.
 // Within the same dispatch an exact message readback is reused until the
 // gateway reports any message update or deletion (raw packets, so uncached
 // messages count too); then the next read goes to REST again.
 let messageEpoch=0;
 bindDispatchAudience(client,(guildId,channelId)=>{
  if(guildId!==g||channelId!==c||!inDispatch())return null;
  const x=context.getStore();if(!x.snapshot)return null;
  return Object.freeze({snapshot:x.snapshot,
   readMessage(id){const r=x.messages?.get(id);return r&&r.epoch===messageEpoch?r.message:null;},
   epoch:()=>messageEpoch,
   keepMessage(id,message,epoch){if(epoch===messageEpoch)(x.messages??=new Map()).set(id,{epoch,message});}});
 });
 let active=false,stopped=false,pinned=null,pinnedWriters=null,sceneStore=null,importAttempted=false,firstStop=null,firstHttpClass=null,firstAck={};
 // Retain only a fixed, non-sensitive first-failure category; subsequent failures cannot overwrite it.
 const failed=()=>Object.assign(unavailable(firstStop??'guard_state',firstHttpClass),firstAck);
 const stop=(stage='guard_state',statusClass=null)=>{if(firstStop===null){firstStop=stage;firstHttpClass=statusClass;}stopped=true;active=false;return failed();};
 const checkActive=()=>{if(stopped||!active||client.user?.id!==botId||client.user?.bot!==true)throw stop();};
 const report=()=>{try{onError(failed(),{stage:'restricted_discord_qualification'});}catch{}};
 // A current complete audience includes operational observers, not just PC
 // recipients. The explicit reader roster is an external test constraint,
 // never used to grant native character or world knowledge.
 async function verify(initial=false,x=null){
  if(stopped||(!initial&&!active)||client.user?.id!==botId||client.user?.bot!==true)throw stop();
  try{
   const {audience:a,snapshot}=await audiences.readFresh({guildId:g,channelId:c,sceneId:'qualification',mode:'party',participantIds:readers,expectedChannelName:'gm-log'});
   if(stopped||client.user?.id!==botId||client.user?.bot!==true||!equal(a.channelRecord.recipientIds,readers)||a.privilegedObserverIds.length||actors.some(v=>!a.channelRecord.writerIds.includes(v))||(!initial&&a.fingerprint!==pinned))throw stop('audience_changed');
   if(initial){if(pinned!==null)throw stop();pinned=a.fingerprint;pinnedWriters=[...a.channelRecord.writerIds];}
   // Latest fresh pinned-equal snapshot of this dispatch, for its own native reads only.
   if(x)x.snapshot=snapshot;
   return a;
  }catch{throw stop('audience_read_failed');}
 }
 function eventIdentity(name,e){
  const principal=name==='messageCreate'?e?.author:e?.user;
  if(e?.client!==client||e.guildId!==g||e.channelId!==c||!id(e.id)||principal?.bot!==false||!actors.includes(principal.id)||e.channel?.id!==c||e.channel?.guildId!==g||e.channel?.type!==ChannelType.GuildText||e.channel?.name!=='gm-log')return null;
  if(name==='messageCreate'&&(e.webhookId||e.system))return null;
  if(name==='interactionCreate'&&(e.applicationId!==botId||!tokenOk(e.token)||!(e.isChatInputCommand?.()===true||e.isButton?.()===true)))return null;
  return {name,id:e.id,principal:principal.id,token:name==='interactionCreate'?e.token:null};
 }
 function dispatch(){
  checkActive();const x=context.getStore();
  if(!x)throw stop('dispatch_context');if(!equal(eventIdentity(x.identity.name,x.event),x.identity))throw stop('dispatch_identity');
  return x;
 }
 async function freshDispatch(){const x=dispatch();await verify(false,x);if(dispatch()!==x)throw stop();return x;}
 function inDispatch(){try{return !stopped&&active&&Boolean(context.getStore())&&equal(eventIdentity(context.getStore().identity.name,context.getStore().event),context.getStore().identity);}catch{return false;}}
 // Block before *all* native listeners (including independent cost/death
 // listeners and observed-event WeakSets), not only the main router.
 client.emit=function(name,...args){
  if(name!=='messageCreate'&&name!=='interactionCreate'){
   if(name==='raw'&&['MESSAGE_UPDATE','MESSAGE_DELETE','MESSAGE_DELETE_BULK'].includes(args[0]?.t))messageEpoch++;
   // Relevant gateway changes invalidate even a previously valid REST snapshot
   // which is still in flight. Do not attempt to reconcile contradictory views.
   const memberChange=['guildMemberAdd','guildMemberRemove','guildMemberUpdate'].includes(name);
   const roleChange=['roleCreate','roleDelete','roleUpdate'].includes(name);
   const guildChange=['guildUpdate','guildDelete','guildUnavailable'].includes(name);
   const channelChange=['channelUpdate','channelDelete'].includes(name);
   const guildRelevant=args.some(v=>v?.guild?.id===g||v?.guildId===g);
   const channelRelevant=args.some(v=>v?.id===c);
   if((memberChange||roleChange)&&guildRelevant||guildChange&&args.some(v=>v?.id===g)||channelChange&&(channelRelevant||guildRelevant)||name==='userUpdate'&&args.some(v=>v?.id===botId)||['shardDisconnect','shardReconnecting','invalidated'].includes(name))stop('gateway_invalidated');
   if((memberChange||roleChange)&&!guildRelevant)return false;
   return emit(name,...args);
  }
  if(stopped||!active)return false;
  const event=args[0];let identity;try{identity=eventIdentity(name,event);}catch{return false;}if(!identity)return false;
  const job=(async()=>{try{const x={identity,event,ack:false,ackAttempted:false,snapshot:null};await verify(false,x);if(!equal(eventIdentity(name,event),identity))throw stop();context.run(x,()=>emit(name,...args));}catch{report();}})();
  jobs.add(job);void job.finally(()=>jobs.delete(job));return true;
 };
 const metadata=(path,method,keys)=>{
  if(method!=='GET')return false;
  const simple=['/gateway/bot','/users/@me','/oauth2/applications/@me','/applications/@me','/guilds/'+g+'/roles','/channels/'+c];
  if(simple.includes(path))return keys.length===0;
  if(path==='/guilds/'+g)return keys.every(k=>k==='with_counts');
  if(path==='/guilds/'+g+'/members')return keys.every(k=>k==='limit'||k==='after');
  if(path.startsWith('/guilds/'+g+'/members/')&&id(path.slice(('/guilds/'+g+'/members/').length)))return keys.length===0;
  return false;
 };
 const body=o=>{try{const s=typeof o.body==='string'?o.body:o.body?.get?.('payload_json');return typeof s==='string'?JSON.parse(s):null;}catch{return null;}};
 const ephemeral=v=>Number.isSafeInteger(v)&&v>=0&&(v&64)===64;
 function partyRoute(){
  const row=sceneStore?.readers?.readChannel(g,c);
  // Never send owner-private prompts into the common qualification channel.
  if(row?.kind!=='party'||row.permissionsVerified!==true||row.campaignId!==g||row.id!==c||!Array.isArray(row.recipientIds)||!Array.isArray(row.writerIds)||!equal(sorted(row.recipientIds),readers)||!equal(sorted(row.writerIds),pinnedWriters))throw stop();
 }
 // discord.js REST options.makeRequest is the actual HTTP dispatch after
 // queue/rate-limit resolution. Every content read or write is rechecked here.
 // No automatic retry, alternate destination, or token-bearing error logging.
 // Throw the guard's own diagnostic: the SDK RateLimitError carries an empty message.
 // Live run nc07-cc-live-10: a short local bucket wait (the SDK's own pre-request limiter, announced
 // by its 'rateLimited' event before anything is sent) may pass; the request is still checked here
 // when it is actually dispatched. Any 429 response, global limit or longer wait stops the guard.
 const localWaits=new WeakSet();client.rest.on?.('rateLimited',d=>{if(d&&typeof d==='object')localWaits.add(d);});
 options.retries=0;options.rejectOnRateLimit=d=>{if(localWaits.has(d)&&d.global===false&&Number.isFinite(d.timeToReset)&&d.timeToReset>=0&&d.timeToReset<=1000)return false;throw stop('rest_rate_limit');};
 options.makeRequest=async function(url,request){
  if(stopped)throw failed();
  let u;try{u=new URL(url);}catch{throw stop();}
  const prefix='/api/v10',method=request?.method,path=u.pathname.startsWith(prefix+'/')?u.pathname.slice(prefix.length).replace(/\/messages\/%40original$/,'/messages/@original'):null;
  if(u.origin!=='https://discord.com'||u.username||u.password||u.hash||!path||path.includes('%')||path.includes('\\'))throw stop();
  const keys=[...u.searchParams.keys()];if(new Set(keys).size!==keys.length)throw stop();
  if(metadata(path,method,keys))return raw(url,request);
  // A deferred ephemeral acknowledgement (type 5) carries no content and is sent
  // on the complete audience check made at event entry. The second complete
  // refresh then runs before deferReply resolves, so before any effect, reply,
  // state write or original-message edit. Content acknowledgements keep the
  // fresh check before dispatch.
  const pending=dispatch(),deferOnly=Boolean(pending.identity.token)&&method==='POST'&&path==='/interactions/'+pending.identity.id+'/'+pending.identity.token+'/callback'&&!pending.ackAttempted&&body(request)?.type===5;
  const messages='/channels/'+c+'/messages',messageId=path.startsWith(messages+'/')?path.slice(messages.length+1):null;
  // Exact single-message readback in the pinned channel reveals nothing to any
  // Discord user, and its content reaches no write, reply or provider call
  // without a later fresh check (every write and provider.generate refresh).
  // It reuses this dispatch's verified audience instead of a full refresh.
  const readback=method==='GET'&&id(messageId)&&keys.length===0;
  const x=deferOnly||readback?pending:await freshDispatch(),i=x.identity;
  let write=false,ack=false;
  if(readback){/* exact in-channel readback */}
  else if(method==='POST'&&path===messages&&keys.length===0){partyRoute();const payload=body(request);if(typeof request.body!=='string'||!payload||payload.message_reference||payload.attachments?.length)throw stop();write=true;}
  else if(i.token&&method==='POST'&&path==='/interactions/'+i.id+'/'+i.token+'/callback'&&keys.every(k=>k==='with_response')&&!x.ackAttempted){
   const payload=body(request);if(![4,5].includes(payload?.type)||!ephemeral(payload.data?.flags))throw stop('rest_ack_payload');
   x.ackAttempted=true;write=true;ack=true;
  }else if(i.token&&x.ack&&path==='/webhooks/'+botId+'/'+i.token+'/messages/@original'&&keys.length===0&&(method==='GET'||method==='PATCH')){
   // Only the original ephemeral response of this observed interaction.
   if(method==='PATCH'){const payload=body(request);if(!payload||Object.hasOwn(payload,'flags')&&!ephemeral(payload.flags))throw stop();write=true;}
  }else throw stop('rest_scope');
  checkActive();request.signal?.throwIfAborted();let responded=false;
  try{
   const response=await raw(url,request);responded=true;
   checkActive();
   if(write&&(!response||response.status<200||response.status>=300)){const first=firstStop===null;stop(ack?'rest_ack_response':'rest_write_response',httpClass(response));if(ack&&first)firstAck=await ackDetail(response);throw failed();}
   if(deferOnly){await verify(false,x);if(dispatch()!==x)throw stop();}
   if(ack)x.ack=true;
   return response;
  }catch(error){const failure=stop(ack?(error?.name==='TimeoutError'?'rest_ack_timeout':'rest_ack_request'):'rest_request');if(ack)failure.qualificationBoundary=responded?'after_response':'awaiting_response';throw failure;}
 };
 return Object.freeze({
  bindSceneStore(store){if(sceneStore||typeof store?.readers?.readChannel!=='function')throw stop();sceneStore=store;},
  async activate(){if(active||!sceneStore)throw stop();await verify(true);active=true;},
  inDispatch,
  checkDispatch(event){const x=dispatch();if(event!==undefined&&x.event!==event)throw stop();return true;},
  // Setup is explicit and qualification-only. No ordinary private-channel or
  // campaign-wide binding is inferred from a permitted Discord destination.
  async preparePartyBinding(event,sceneId){
   if(!scope.reviewedImport)return null;
   const x=await freshDispatch();if(x.event!==event||x.identity.name!=='interactionCreate'||typeof sceneId!=='string'||!sceneId||sceneId.length>256)throw stop();
   const audience=await verify(false,x);const check=()=>{if(dispatch()!==x||x.event!==event)throw stop();};check();
   const binding=Object.freeze({channelRecord:Object.freeze({...audience.channelRecord,sceneId}),check});partyBindings.add(binding);return binding;
  },
  checkPartyBinding(binding,proof){
   const x=dispatch();if(!partyBindings.has(binding)||proof?.operation!=='session_start'||proof.interactionId!==x.identity.id||proof.principal!==x.identity.principal||proof.campaignId!==g||proof.channelId!==c||binding.channelRecord.sceneId!==`${proof.targetRef}:opening`)throw stop();binding.check();return true;
  },
  async readReviewedCharacterPacket(event,input,{check,signal}){
   const approved=scope.reviewedImport,x=await freshDispatch();
   if(!approved||!approvedBytes||importAttempted||x.event!==event||x.identity.name!=='interactionCreate'||x.identity.principal!==approved.ownerUserId||!equal(characterSheetImportInput(event),input)||input.ownerUserId!==approved.ownerUserId||input.localPacketHash!==approved.sha256)throw stop();
   importAttempted=true;signal?.throwIfAborted();check();if(dispatch()!==x||createHash('sha256').update(approvedBytes).digest('hex')!==approved.sha256)throw stop();
   return Buffer.from(approvedBytes);
  },
  provider(provider){if(!provider)return null;return Object.freeze({get used(){return provider.used;},get remaining(){return provider.remaining;},async generate(input){await freshDispatch();const output=await provider.generate(input);await freshDispatch();return output;}});},
  async drain(){while(jobs.size)await Promise.allSettled([...jobs]);},
  close(){stopped=true;active=false;},
  status(){return stopped?'stopped':active?'active':'unverified';}
 });
}
