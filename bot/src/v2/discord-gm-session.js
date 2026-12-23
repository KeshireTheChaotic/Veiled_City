import {createHash} from 'node:crypto';
import {MessageFlags} from 'discord.js';
import {createNativeSessionSetup} from './native-session-setup.js';
import {createDiscordAudienceReader} from './discord-audience-reader.js';

import {createNativeCharacterRegistration} from './native-character-registration.js';
import {gmCommandInput} from './discord-gm-input.js';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
/** Routes observed human GM commands: `session start`, private `pc-bootstrap-preview`
 * exact `pc-bootstrap-review` and `session end`. Each uses a private acknowledgement, a durable closed
 * claim, fresh GM authority and a fixed native effect. Nothing is published to the table
 * and nothing is retried after an uncertain effect or reply.
 * `bootstrap` ({readSource, actionStore}) is optional; without it those ops are not claimed.
 */
export function createDiscordGmSession({client,sceneStore,gmAuthority,interactionReceipts,bootstrap=null,characters=null,canonStore=null,onCanonCommitted=null,readGmRoleId=()=>null,qualificationScope=null,onError=()=>{}}){
  if(typeof client?.on!=='function'||typeof interactionReceipts?.claim!=='function'||typeof gmAuthority?.authorize!=='function'||bootstrap&&(typeof bootstrap.readSource!=='function'||typeof bootstrap.actionStore?.initializePcFromReviewedSource!=='function')||characters&&typeof characters.getCharacter!=='function')throw new TypeError('Native GM session dependencies required');
  const setup=createNativeSessionSetup({sceneStore,gmAuthority,qualificationScope,characters,audienceReader:createDiscordAudienceReader({client}),readGmRoleId}),registration=createNativeCharacterRegistration({sceneStore,gmAuthority}),pending=new Map(),controller=new AbortController();let closed=false;
  const report=(error,id,stage)=>{try{onError(error,{interactionId:id,stage,...(stage==='defer'?{gmSessionStage:'defer'}:{})});}catch{}};
    /** Returns {kind, ref} for a claimed GM command, else null. */
  function route(e){
    try{
      if(e?.isChatInputCommand?.()!==true)return null;
      if(e.commandName==='vc-session'||e.commandName==='vc'&&e.options.getSubcommandGroup(false)==='session'){const sub=e.options.getSubcommand();if(sub==='start')return {kind:'session',ref:'session-start',raw:[e.options.getString('title')??'',e.options.getString('assembly')??'auto',...(e.options.getString('campaign-roster')==null?[]:[e.options.getString('campaign-roster')]),...(e.options.getBoolean?.('party-channel')===true?['party-channel',e.channelId]:[])]};if(sub==='end')return {kind:'end',ref:'session-end',raw:[]};}
      const input=gmCommandInput(e);
      if(input){
        const ref=`${input.op}:${input.actor??input.source??input.session??''}`;
        if(canonStore&&input.op==='canon-review')return {kind:'canon',ref:'canon-review:'+input.proposal,raw:input};
        if(input.op==='session-reopen')return {kind:'reopen',ref,raw:input};
        if(characters&&(input.op==='pc-register'||input.op==='pc-rebind'))return {kind:input.op==='pc-rebind'?'rebind':'register',ref,raw:input};
        if(bootstrap&&(input.op==='pc-bootstrap-preview'||input.op==='pc-bootstrap-review'))return {kind:input.op==='pc-bootstrap-preview'?'preview':'review',ref,raw:input};
      }
    }catch{}
    return null;
  }
  async function reply(e,content,check,files){const id=e.id;interactionReceipts.claimReply(id,{check});try{await e.editReply({content,allowedMentions:{parse:[]},...(files?{files}:{})});interactionReceipts.finishReply(id,'delivered',{check});}catch(error){interactionReceipts.finishReply(id,'uncertain',{check});report(error,id,'reply');}}
  const describe=s=>`PC ${s.actorId} (owner ${s.ownerUserId}), level ${s.level}: HP ${s.hp.current}/${s.hp.max}, Armor ${s.armorSlots.current}/${s.armorSlots.max}, Stress ${s.stress.current}/${s.stress.max}, Hope ${s.hope}/${s.hopeCap}.${s.storage?' Stored property (exact migration baseline): '+s.storage.items.length+' item rows and '+s.storage.gold.length+' gold locations; see private attachment.':''}${s.activationImports?' Limited-use import ancestry: '+s.activationImports.length+' source rows; see private attachment.':''} snapshotHash ${hash(s)}`;
  async function execute(e,r){
    const id=e.id,bookkeeping=()=>{},alive=()=>{controller.signal.throwIfAborted();if(closed||e.client!==client||e.user?.bot!==false)throw new Error('Native GM command closed');};
    const binding={id,kind:'discord_command',campaignId:String(e.guildId),sceneId:`gm-operation:${id}`,actorId:`human-gm:${e.user?.id}`,principal:String(e.user?.id),channelId:String(e.channelId),requestRef:r.ref,commandHash:hash([e.commandName,r.raw])};
    const claim=interactionReceipts.claim(binding,{check:alive});if(!claim.created)return {handled:true,status:'already_claimed'};let stage='defer';
    try{
      if(e.deferred||e.replied||typeof e.deferReply!=='function'||typeof e.editReply!=='function')throw new Error('Native private acknowledgement required');
      await e.deferReply({flags:MessageFlags.Ephemeral});interactionReceipts.acknowledge(id,'deferred',{check:bookkeeping});alive();stage='decision';
      let proof=await gmAuthority.authorize(e,{signal:controller.signal});const c=proof.campaignId,actor=proof.targetRef;let receipt,text,files;stage='effects';
      if(r.kind==='canon'){
        const declaration=gmAuthority.readDeclaration(proof),input=declaration.payload,character=characters?.getCharacter(input.character);
        if(proof.operation!=='canon_review'||proof.snapshotHash!==hash(r.raw)||hash(input)!==hash(r.raw)||character?.id!==input.character||character.guild_id!==c)throw new Error('Exact protected canon administration authority required');
        receipt=canonStore.reviewCanon({campaignId:c,characterId:input.character,proposalId:input.proposal,sourceRef:proof.sourceRef,sourceRevision:proof.sourceRevision,principal:proof.principal,resolution:input.resolution,expectedRevision:input.expectedRevision,customValue:input.value,note:input.note,visibility:input.visibility,replaceExisting:input.replace},{check:()=>gmAuthority.check(proof)});onCanonCommitted?.(receipt);text=`Protected canon review saved: ${receipt.status}. No narration, player knowledge or character state was changed.`;
      }
      else if(r.kind==='session'){if(hash(route(e))!==hash(r))throw Error('Native session command changed after claim');let party=null;if(qualificationScope){party=await qualificationScope.preparePartyBinding(e,`${actor}:opening`);if(party)proof=await gmAuthority.refresh(proof,{signal:controller.signal});}else if(gmAuthority.readDeclaration(proof).payload.partyChannelId){const prepared=await setup.prepareOrdinaryPartyBinding(proof,{signal:controller.signal});proof=prepared.proof;party=prepared.binding;}const created=setup.start(proof,party);receipt=created.receipt;if(created.campaignRoster&&typeof bootstrap?.actionStore?.ensureCampaignFear==='function')bootstrap.actionStore.ensureCampaignFear(c,{campaignRepository:characters,campaignRosterStore:sceneStore,check:()=>gmAuthority.check(proof)});text=party?(qualificationScope?'Session and restricted test party channel saved.':'Session and shared party channel saved.')+' Owner registration, attendance and opening prose are separate steps.':'Session saved. Nothing was announced; owner attendance and opening prose are separate steps.';}
      else if(r.kind==='end'){const ended=setup.end(proof);receipt=ended.receipt;text=`Session ended and ${ended.closedScenes.length} scene(s) closed. Nothing was deleted or announced; pending actions await native review.`;}

      else if(r.kind==='reopen'){if(hash(route(e))!==hash(r))throw Error('Native session command changed after claim');const prepared=await setup.prepareOrdinaryReopen(proof,{signal:controller.signal});proof=prepared.proof;const reopened=setup.reopen(proof,prepared.binding);receipt=reopened.receipt;text=`Session reopened with ${reopened.reopenedScenes.length} scene(s). Earlier withheld proofs stay withheld pending native review; nothing was announced.`;}
      else if(r.kind==='rebind'){if(proof.operation!=='pc_rebind')throw new Error('Rebinding authority required');receipt=registration.register(proof,characters,true);text='Control rebound to the repository owner in place. Resources, position and attendance were not changed; earlier controller proofs are invalid.';}
      else if(r.kind==='register'){if(proof.operation!=='pc_register')throw new Error('Registration authority required');receipt=registration.register(proof,characters);text='Character registered to its owner in the active scene. No resources, movement, proxy or attendance were set.';}
      else if(r.kind==='preview'){if(proof.operation!=='pc_bootstrap_preview')throw new Error('Preview authority required');const source=bootstrap.readSource(c,actor);receipt=source;if(source.storage||source.activationImports)files=[...(source.storage?[{attachment:Buffer.from(JSON.stringify(source.storage,null,2)),name:'stored-property-review.json'}]:[]),...(source.activationImports?[{attachment:Buffer.from(JSON.stringify(source.activationImports,null,2)),name:'equipment-activation-review.json'}]:[])];text=`Review this before approving (private). ${describe(source)}. Approve with /vc-gm bootstrap-review using this character and the snapshotHash above. This grants no PC control.`;}
      else{
        if(proof.operation!=='pc_bootstrap_review')throw new Error('Review authority required');
        const {readSource,actionStore}=bootstrap;receipt=actionStore.initializePcFromReviewedSource(c,actor,{check:()=>gmAuthority.check(proof),readSource,inspectReview:()=>gmAuthority.bootstrapReview(proof,readSource(c,actor))});text='Reviewed PC state saved. Later damage and resources are unaffected by a replay.';
      }
      stage='receipt';interactionReceipts.complete(id,{id:`${r.kind}:${proof.sourceRef}`,hash:hash(receipt)},{check:bookkeeping});
      await reply(e,text,bookkeeping,files);return {handled:true,status:'committed'};
    }catch(error){
      report(error,id,stage);
      try{const row=interactionReceipts.read(id);if(row.ack==='claimed')interactionReceipts.acknowledge(id,'uncertain',{check:bookkeeping});const held=interactionReceipts.hold(id,closed?'closed':stage,{check:bookkeeping});if(!closed&&held.ack==='deferred'&&held.reply==='not_started')await reply(e,'This GM command was not confirmed and needs native review. Nothing was announced.',bookkeeping);}catch(storageError){report(storageError,id,'receipt');}
      return {handled:true,status:'native_review_required'};
    }
  }
  async function handle(e){const r=route(e);if(!r)return false;if(pending.has(e.id))return pending.get(e.id);const job=execute(e,r);pending.set(e.id,job);try{return await job;}finally{pending.delete(e.id);}}
  return Object.freeze({handle,claimsRoute:e=>route(e)!==null,close(){closed=true;controller.abort();}});
}
