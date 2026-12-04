// Rule reference (native audit):
// SRD 2.0 pp. 48-49: adversary spotlight, additive Fear costs and cap
// pp. 86-87: GM moves and Fear
// p. 90: adversary attacks. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 5, 7. Reservation, announcement and replay are native safeguards.
import {createHash} from 'node:crypto';
import {readDeliveredNarrative} from './publication-memory.js';
import {createDiscordAudienceReader} from './discord-audience-reader.js';
import {RANGE_BANDS} from './rules/encounter-state.js';
import {standardAttackRange} from './rules/standard-attack-candidate.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const independent=a=>a?.kind==='npc'&&a.status==='active'&&a.controllerUserId===null&&a.ownerUserId==null&&a.controlRole==null&&a.delegationRef==null&&a.proxyAuthorized!==true;
const INSTRUCTIONS='You are the independent Daggerheart GM deciding whether to spend Fear to make a GM move outside any player roll, after the delivered narration. Spending Fear lets an adversary take the spotlight. Fear is scarce: choose pass unless the established fiction gives a listed NPC a clear reason to act now. Each listed move is a qualified independent NPC action against this PC; native code owns its cost (1 Fear), legality and effects. move:<npcId>:<band> moves that NPC one range band, closer to or farther from this PC. reposition:<npcId>:<band> moves the NPC to the listed resulting range and always requires explicit travel terms. Either movement does nothing else. attack:<npcId> makes the standard attack of that NPC (listed with each NPC) against this PC; the player then reviews defenses, and native dice, Armor and damage follow. Never choose a move to settle the player\'s own action, move the PC, or invent damage, conditions or other effects. Return only JSON with one key move and a listed value. For reposition or a move by an NPC with otherRanges, also return distance, the actual band travelled, and bands, an array of {actorId,band} containing exactly one resulting band for each listed actor, including unchanged bands. If there are no other ranges return bands:[]. Use the established positions and direction of travel. If you cannot adjudicate all ranges, choose pass.';

const APPROACH_INSTRUCTIONS=' An approach:<npcId>:<band> lets that NPC reposition closer or farther within Close travel and make its listed standard attack in the same spotlight. Choose it only when the established fiction supports both the move and a clear attack at the resulting range. Return explicit distance and bands as for reposition. That distance cannot exceed Close.';

// SRD 2.0 pp. 48-49, 51: withdrawal is an existing separate movement
// spotlight, not a new action economy or forced automatic escape.
const WITHDRAW_INSTRUCTIONS=' A withdraw:<npcId> option is a separate adversary movement spotlight leaving the conflict. Choose ONLY if the exact supplied exitExcerpt and current fiction establish an unobstructed path, motive, and actual travel within Very Far that puts the adversary Out of Range of every current participant. Never assume an exit, evade a pending player choice, move a PC, or escape just because sight is lost. Return explicit distance and bands, every other range band Out of Range. If unsure choose another move or pass.';
function movementTerms(candidate,selection){
 const input=candidate.input;
 if(!input.rangeUpdates)return Object.keys(selection).join(',')==='move'?input:null;
 if(Object.keys(selection).sort().join(',')!=='bands,distance,move'||!RANGE_BANDS.includes(selection.distance)||!Array.isArray(selection.bands)||selection.bands.length!==input.rangeUpdates.length)return null;
 const bands=new Map();
 for(const update of selection.bands){
  if(!update||Object.keys(update).sort().join(',')!=='actorId,band'||bands.has(update.actorId)||!(input.band==='Out of Range'?update.band==='Out of Range':RANGE_BANDS.includes(update.band)))return null;
  bands.set(update.actorId,update.band);
 }
 if(!input.rangeUpdates.every(update=>bands.has(update.actorId)))return null;
 return {...input,distance:selection.distance,rangeUpdates:input.rangeUpdates.map(update=>({...update,band:bands.get(update.actorId)}))};
}

/** P1-02-D: after a delivered private owner turn in an active encounter, the
 * GM may spend Fear so that an independent NPC takes the spotlight. The model
 * selects only among native-qualified moves; native code commits the cost and
 * effect atomically and publishes a fixed owner-private notice. A claimed
 * inference or an uncertain send is never repeated. */
export function createNativeNpcSpotlight({client,sceneStore,actionStore,sourceAuthority,gmSourceAuthority,turnStore,knowledgeStore,readActor,readHistoricalNpcConditionWindow,catalog,provider,readGmRoleId,inferenceDeadlineMs=120000,previewAttack,movingAttack,beginAttack}){
 const readers={...sceneStore.readers,readActor};
 const options={...readers,sourceAuthority,gmSourceAuthority,narrativeSourceAuthority:sourceAuthority,narrativeStore:turnStore,catalog,readHistoricalNpcConditionWindow};
 const audiences=createDiscordAudienceReader({client});
 function scope(c,ref,proof,source,observer){
  if(!sourceAuthority.revalidate(source)||hash(readDeliveredNarrative(turnStore,c,ref))!==hash(proof)||!turnStore.isLatestTurn(c,ref,source.scene))throw new Error('Delivered spotlight source changed');
  const encounter=actionStore.readEncounter(c,source.scene,options);
  // A campaign whose native Fear pool is not yet initialized has no Fear to spend.
  let fear=null;try{fear=actionStore.fear.readPool(c);}catch{}
  if(!encounter?.actorIds.includes(observer)||!(fear?.available>=1))return null;
  // Only NPCs this PC currently perceives may act visibly; the notice names
  // them by the delivered description, never by private identity.
  const visible=actionStore.describeTargets(source,options).targets.map(t=>actionStore.inspectTarget(source,t.target_ref,options)).filter(t=>encounter.actorIds.includes(t.targetActorId)&&independent(readActor(c,t.targetActorId)));
  return visible.length?visible:null;
 }
 function candidates(c,ref,proof,source,observer,gm){
  const visible=scope(c,ref,proof,source,observer)??[],rows=[];
  for(const t of visible){
   const range=actionStore.inspectEncounterRange(c,source.scene,t.targetActorId,observer,options),i=RANGE_BANDS.indexOf(range.band);
   const others=actionStore.inspectNpcMovementRanges(c,source.scene,t.targetActorId,options).filter(v=>v.actorId!==observer);
   const rangeUpdates=others.map(({actorId,range})=>({actorId,band:range.band,expectedRangeHash:hash(range)}));
   for(const band of RANGE_BANDS.filter(band=>band!==range.band)){
    const resultIndex=RANGE_BANDS.indexOf(band),wide=Math.abs(resultIndex-i)>1;
    const input={campaignId:c,id:'npc-spotlight:'+hash([c,ref,proof.revision,t.targetActorId,band]),sceneId:source.scene,npcId:t.targetActorId,actorId:observer,band,expectedRangeHash:hash(range),gmSourceRef:gm.id,gmSourceRevision:gm.revision,...(wide||rangeUpdates.length?{distance:'Very Close',rangeUpdates}:{})};
    try{actionStore.previewNpcSpotlightMovement(input,{...options,check:()=>{}});}catch{continue;}
    rows.push({move:(wide?'reposition:':'move:')+t.targetActorId+':'+band,input,label:t.label,from:range.band,closer:resultIndex<i});
   }
   // Nominate only exact current delivered ordinary observations. The
   // independent GM decides whether the quotation really establishes an exit.
   const exits=knowledgeStore.worldCandidates(c,ref,proof.revision).filter(v=>v.kind==='observation'&&(v.subjectRef===null||v.subjectRef===t.targetActorId||v.subjectRef===t.targetRef)&&typeof v.claim==='string'&&v.claim.trim()&&v.claim.length<=1000&&proof.text.indexOf(v.claim)>=0&&proof.text.indexOf(v.claim)===proof.text.lastIndexOf(v.claim));
   for(const exit of exits.slice(0,1)){
    const start=proof.text.indexOf(exit.claim),input={campaignId:c,id:'npc-spotlight:'+hash([c,ref,proof.revision,t.targetActorId,'withdraw']),sceneId:source.scene,npcId:t.targetActorId,actorId:observer,band:'Out of Range',distance:'Very Close',expectedRangeHash:hash(range),gmSourceRef:gm.id,gmSourceRevision:gm.revision,rangeUpdates:rangeUpdates.map(v=>({...v,band:'Out of Range'})),exitEvidence:{sourceRef:ref,sourceRevision:proof.revision,start,end:start+exit.claim.length}};
    try{actionStore.previewNpcSpotlightMovement(input,{...options,check:()=>{}});rows.push({move:'withdraw:'+t.targetActorId,input,label:t.label,from:range.band,exitExcerpt:exit.claim});}catch{}
   }
  }
  // Use the same compiler as execution before offering the move.
  if(!actionStore.readOwnerSpotlightBusy(c,observer))for(const t of visible)try{
   const npcId=t.targetActorId,requestRef='npc-spotlight-attack:'+hash([c,ref,proof.revision,npcId]);
   const attack={campaignId:c,requestRef,npcId,actorId:observer,sourceRef:source.id,sourceRevision:source.revision};
   const npc=actionStore.inspectEncounterNpc(c,source.scene,npcId,options),standard=catalog.findAdversary(npc.profileRef).template.standard;
   const range=actionStore.inspectEncounterRange(c,source.scene,npcId,observer,options);
   const start=RANGE_BANDS.indexOf(range.band),limit=RANGE_BANDS.indexOf(standardAttackRange(standard));
   if(start<=limit){
    const terms=previewAttack(gm,attack);
    rows.push({move:'attack:'+npcId,attack:standard,input:{requestRef,npcId,candidateHash:hash(terms)},label:t.label,from:range.band});
   }
   if(limit>=0&&movingAttack){
    const rangeUpdates=actionStore.inspectNpcMovementRanges(c,source.scene,npcId,options)
     .filter(v=>v.actorId!==observer).map(({actorId,range})=>({actorId,band:range.band,expectedRangeHash:hash(range)}));
    const destinations=start>limit?[limit]:[start-1,start+1].filter(i=>i>=0&&i<=limit);
    for(const i of destinations)try{
     const band=RANGE_BANDS[i];
     const input={campaignId:c,id:requestRef,sceneId:source.scene,npcId,actorId:observer,band,expectedRangeHash:hash(range),gmSourceRef:gm.id,gmSourceRevision:gm.revision,distance:'Close',rangeUpdates};
     const terms=movingAttack(gm,attack,input,{check:()=>authoritiesCurrent(source)});
     rows.push({move:'approach:'+npcId+':'+band,attack:standard,approach:attack,input:{...input,candidateHash:hash(terms)},label:t.label,from:range.band});
    }catch{}
   }
  }catch{}
  return rows;
 }
 async function consider(c,ref,{signal,refreshSource}={}){
  signal?.throwIfAborted();
  let proof,source;
  try{proof=readDeliveredNarrative(turnStore,c,ref);source=sourceAuthority.inspectReference(ref,proof.revision);}catch{return {status:'source_not_current'};}
  if(source.campaign!==c||source.recipients.length!==1||source.recipients[0]!==source.principal)return {status:'not_private'};
  // An edited or revoked source is already reported by the turn; no GM move follows it.
  try{if(!sourceAuthority.revalidate(source)||!turnStore.isLatestTurn(c,ref,source.scene))return {status:'source_not_current'};}catch{return {status:'source_not_current'};}
  const control=sourceAuthority.inspectControl(source);
  if(control.role!=='owner'||control.kind!=='pc')return {status:'not_owner'};
  const observer=control.actorId,attempt='npc-spotlight:'+hash([c,ref,proof.revision]);
  const prior=knowledgeStore.proposal(c,attempt);
  if(prior)return resume(c,attempt,{signal});
  const visible=scope(c,ref,proof,source,observer);
  if(!visible)return {status:'no_spotlight_move'};
  const gm=gmSourceAuthority.authenticate(gmSourceAuthority.issueFrame({campaignId:c,sceneId:source.scene,actorIds:visible.map(t=>t.targetActorId).sort()}));
  const initial=candidates(c,ref,proof,source,observer,gm);
  if(!initial.length)return {status:'no_spotlight_move'};
  const fear=actionStore.fear.readPool(c),evidence=hash(initial.map(v=>v.input)),current=()=>{signal?.throwIfAborted();if(hash(candidates(c,ref,proof,source,observer,gm).map(v=>v.input))!==evidence)throw new Error('Spotlight evidence changed');};
  if(!knowledgeStore.propose({id:attempt,campaignId:c,kind:'native_npc_spotlight_opportunity',sourceRef:ref,sourceRevision:proof.revision,gmSourceRef:gm.id,gmSourceRevision:gm.revision,evidenceHash:evidence,executionAuthority:false},{check:current,claim:true}).created)return {status:'already_considered'};
  const moves=['pass',...initial.map(v=>v.move)],deadline=AbortSignal.timeout(inferenceDeadlineMs),combined=signal?AbortSignal.any([signal,deadline]):deadline;
  let selection={move:'pass'};
  try{
   const npcs=[...new Set(initial.map(v=>v.input.npcId))].map(npcId=>{
    const candidate=initial.find(v=>v.input.npcId===npcId),attack=initial.find(v=>v.input.npcId===npcId&&v.attack);
    return {npcId,description:candidate.label,range:candidate.from,name:readActor(c,npcId)?.name??null,standardAttack:attack?.attack??null,...(candidate.input.rangeUpdates?.length?{otherRanges:candidate.input.rangeUpdates.map(({actorId,band})=>({actorId,band}))}:{}),...(initial.find(v=>v.input.npcId===npcId&&v.exitExcerpt)?{exitExcerpt:initial.find(v=>v.input.npcId===npcId&&v.exitExcerpt).exitExcerpt}: {})};
   });
   const result=await provider.generate({instructions:INSTRUCTIONS+(initial.some(v=>v.approach)?APPROACH_INSTRUCTIONS:'')+(initial.some(v=>v.exitExcerpt)?WITHDRAW_INSTRUCTIONS:''),context:{visibility:'gm_private',purpose:'npc_spotlight',deliveredNarration:proof.text,playerDeclaration:source.text,fear:{available:fear.available},npcs,options:moves},signal:combined});
   combined.throwIfAborted();const value=JSON.parse(result.text);
   if(!result.toolCalls?.length&&moves.includes(value?.move))selection=value;
  }catch{signal?.throwIfAborted();}
  if(typeof refreshSource!=='function')throw new Error('Native spotlight transport refresh required');
  await refreshSource({signal});
  const chosen=candidates(c,ref,proof,source,observer,gm).find(v=>v.move===selection.move&&hash(v.input)===hash(initial.find(x=>x.move===selection.move)?.input));
  let input=chosen?movementTerms(chosen,selection):null;
  if(input&&chosen.approach)try{
   const {candidateHash:_,...movement}=input;
   const terms=movingAttack(gm,chosen.approach,movement,{check:()=>authoritiesCurrent(source)});
   input={...movement,candidateHash:hash(terms)};
  }catch{input=null;}
  if(input&&!chosen.attack)try{actionStore.previewNpcSpotlightMovement(input,{...options,check:()=>authoritiesCurrent(source)});}catch{input=null;}
  knowledgeStore.propose({id:attempt+':decision',campaignId:c,kind:'native_npc_spotlight_selection',sourceRef:ref,move:input?chosen.move:'pass',...(input?{input,label:chosen.label,closer:chosen.closer}:{}),executionAuthority:false},{check:()=>{signal?.throwIfAborted();authoritiesCurrent(source);}});
  return resume(c,attempt,{signal});
 }
 function authoritiesCurrent(source){if(!sourceAuthority.revalidate(source))throw new Error('Spotlight source revoked');}
 // Commit and deliver an already saved selection. The commit is idempotent;
 // a claimed notice without a recorded send response stays uncertain.
 async function resume(c,attempt,{signal}={}){
  const op=knowledgeStore.proposal(c,attempt),saved=knowledgeStore.proposal(c,attempt+':decision');
  if(!saved)return {status:'already_considered'};
  if(saved.move==='pass')return {status:'passed'};
  const source=sourceAuthority.inspectReference(op.sourceRef,op.sourceRevision),check=()=>{signal?.throwIfAborted();authoritiesCurrent(source);};
  const approach=saved.move.startsWith('approach:');
  if(approach||saved.move.startsWith('attack:')){
   // The existing incoming-attack flow owns Fear, announcement, owner
   // defense and Armor controls, dice, damage and death from here.
   const q=approach?saved.input.id:saved.input.requestRef;
   if(approach||!actionStore.readNpcSpotlightAnchor(c,q)){
    const gm=gmSourceAuthority.inspectReference(op.gmSourceRef,op.gmSourceRevision);
    const input={campaignId:c,requestRef:q,npcId:saved.input.npcId,actorId:sourceAuthority.inspectControl(source).actorId,sourceRef:source.id,sourceRevision:source.revision};
    if(approach){
     const {candidateHash,...movement}=saved.input;
     movingAttack(gm,input,movement,{check,expectedCandidateHash:candidateHash});
    }else{
     if(saved.input.candidateHash&&hash(previewAttack(gm,input))!==saved.input.candidateHash)throw new Error('Selected spotlight attack changed before recording');
     actionStore.recordNpcSpotlightAttack(gm,input,{...options,check});
    }
   }
   const started=await beginAttack(c,q,{signal,expectedCandidateHash:actionStore.fear.read(c,q)?null:saved.input.candidateHash??null});
   return {status:'attack_started',move:saved.move,requestRef:q,presented:started?.status??null};
  }
  const row=actionStore.readNpcSpotlightMovement(c,saved.input.id)??actionStore.commitNpcSpotlightMovement(saved.input,{...options,check});
  const owner=source.principal,channel=sceneStore.ownerPrivateChannel(c,source.scene,owner);
  if(channel?.permissionsVerified!==true||channel.recipientIds.length!==1||channel.recipientIds[0]!==owner)throw new Error('Owner-private spotlight route required');
  const content=row.withdrawal?'The GM spends 1 Fear. "'+saved.label+'" withdraws beyond the bounds of the conflict.':'The GM spends 1 Fear. "'+saved.label+'" moves '+(saved.closer?'closer to':'away from')+' you, now at '+saved.input.band+' range.';
  const key=attempt+':notice',route={guildId:c,sceneId:source.scene,channelId:channel.id,ownerUserId:owner,gmRoleId:readGmRoleId(c),mode:'private'};
  const claim=knowledgeStore.proposal(c,key),response=knowledgeStore.proposal(c,key+':response');
  if(response)return {status:'delivered',move:saved.move,receiptRef:row.id,messageId:response.messageId};
  if(claim)return {status:'notice_uncertain',move:saved.move,receiptRef:row.id};
  const audience=await audiences.read(route,{signal});check();
  if(!knowledgeStore.propose({id:key,campaignId:c,kind:'native_npc_spotlight_notice',receiptRef:row.id,receiptHash:hash(row),channelId:channel.id,content,audienceFingerprint:audience.fingerprint,publicationAuthority:false},{check,claim:true}).created)return {status:'notice_uncertain',move:saved.move,receiptRef:row.id};
  const guild=await client.guilds.fetch({guild:c,force:true}),target=await guild.channels.fetch(channel.id,{force:true});
  if(target?.id!==channel.id||typeof target.send!=='function')throw new Error('Owner-private spotlight channel unavailable');
  const sent=await target.send({content,allowedMentions:{parse:[]},nonce:hash(key).slice(0,24),enforceNonce:true});
  if(typeof sent?.id!=='string'||!sent.id)throw new Error('Spotlight notice send acknowledgement missing');
  knowledgeStore.propose({id:key+':response',campaignId:c,kind:'native_npc_spotlight_notice_response',messageId:sent.id,audienceFingerprint:audience.fingerprint},{check:()=>{}});
  return {status:'delivered',move:saved.move,receiptRef:row.id,messageId:sent.id};
 }
 return Object.freeze({consider});
}
