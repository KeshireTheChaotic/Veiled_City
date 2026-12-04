import {createHash} from 'node:crypto';
import {nativeResourcePlan} from './native-resource-plan.js';
import {ordinaryPcLifeReady} from './pc-resources.js';
import {d} from './dice.js';
import {armorRestRecovery} from './srd-armor-profiles.js';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const id=value=>typeof value==='string'&&value.length>0&&value.length<=256;
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===keys;
const recoveryMoves=['hp','stress','armor','prepare'];
export function restChoiceText({campaignId,sceneId,restRef,requested},moves,acceptHelp=false){
 if(![campaignId,sceneId,restRef].every(id)||!['short','long'].includes(requested)||typeof acceptHelp!=='boolean'||
  !Array.isArray(moves)||moves.length>2||moves.some(v=>
   !recoveryMoves.includes(v)&&!(exact(v,'kind,targetActorId')&&['hp','armor'].includes(v.kind)&&id(v.targetActorId))&&
   !(exact(v,'group,kind')&&v.kind==='prepare'&&id(v.group))))throw Error('Up to two supported rest moves per owner required');
 const terms=[campaignId,sceneId,restRef,requested,moves];
 if(acceptHelp)terms.push(acceptHelp);
 return 'Native owner rest decision: '+hash(terms);
}

/** SRD 2.0 downtime. Native resource settlement for privately confirmed
 * recovery and Prepare. The transport owns the party offer and choices. */
export function createPartyRest({db,tx,readPcLife,readFearPool,ownerBusy,readEncounter}){
 const select=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?');
 const insert=db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)');
 const read=(c,key)=>{const row=select.get(c,key);return row?JSON.parse(row.data):null;};
 const resultKey=ref=>'party-rest:'+hash(ref);
 // SRD 2.0 p. 52 and Veiled City DAGGERHEART_MULTIPLAYER_CORE.md,
 // Downtime and projects: the party's rest limit survives attendance changes.
 // The campaign is the existing party scope; scene participants only determine
 // who can choose moves and receive the effects of this particular rest.
 const recentRests=db.prepare(`SELECT source,data FROM vk3_action_events
  WHERE campaign=? AND source LIKE 'party-rest:%' AND length(source)=length('party-rest:')+64
   AND json_extract(data,'$.result') IN ('short','long')
  ORDER BY rowid DESC LIMIT 3`);
 function readHistory(c){
  return recentRests.all(c).map(({source,data})=>{
   const receipt=JSON.parse(data);
   if(receipt.kind!=='native_party_rest'||receipt.campaignId!==c||receipt.id!==source||
    resultKey(receipt.input?.restRef)!==source||receipt.inputHash!==hash(receipt.input)||
    receipt.effectsCommitted!==true)throw Error('Exact party rest history required');
   return {result:receipt.result,receiptHash:hash(receipt)};
  });
 }
 function window(input,o){
  o.check();
  if(!exact(input,'campaignId,gmSourceRef,gmSourceRevision,requested,sceneId')||
    ![input.campaignId,input.sceneId,input.gmSourceRef,input.gmSourceRevision].every(id)||
    !['short','long'].includes(input.requested))throw Error('Exact native rest window required');
  const {campaignId:c,sceneId:s}=input,scene=o.readScene(c,s),session=scene&&o.readSession(c,scene.sessionId);
  const gm=o.gmSourceAuthority.inspectReference(input.gmSourceRef,input.gmSourceRevision);
  const gmControl=o.gmSourceAuthority.inspectControl(gm);
  if(gm.id!==input.gmSourceRef||gm.revision!==input.gmSourceRevision||gm.campaign!==c||gm.scene!==s||
   !o.gmSourceAuthority.revalidate(gm)||gmControl.role!=='ai_gm'||gmControl.kind!=='world'||
   scene?.status!=='active'||session?.status!=='active'||readEncounter(c,s,o))throw Error('An active quiet scene and independent GM rest frame are required');
  const members=scene.participants.filter(v=>['present','late','guest'].includes(v.presence)).sort((a,b)=>a.actorId.localeCompare(b.actorId));
  if(!members.length||new Set(members.map(v=>v.actorId)).size!==members.length)throw Error('Unique present rest participants required');
  const actors=members.map(member=>{
   const a=member.actorId,actor=o.readActor(c,a),state=readPcLife(c,a);
   if(actor?.kind!=='pc'||actor.status!=='active'||actor.sceneId!==s||actor.controlRole!=='owner'||actor.ownerUserId!==member.userId||
    actor.controllerUserId!==member.userId||!ordinaryPcLifeReady(state?.life)||state.life.controlRevision!==actor.controlRevision||
    state.life.ownerUserId!==member.userId||ownerBusy(c,a)||state.defenses.hp.current>=state.defenses.hp.max)
    throw Error('Current owned PC ready to rest required');
   return {actorId:a,ownerUserId:member.userId,controlRevision:actor.controlRevision,state};
  });
  const history=readHistory(c),lastLong=history.findIndex(rest=>rest.result==='long');
  const consecutive=lastLong<0?history.length:lastLong;
  if(input.requested==='short'&&consecutive>=3)throw Error('The party must choose a long rest after three short rests');
  return {actors,history,fear:readFearPool(c)};
 }
 function capture(input,o){
  if(!exact(input,'campaignId,choices,gmSourceRef,gmSourceRevision,interrupted,requested,restRef,sceneId')||
   !id(input.restRef)||typeof input.interrupted!=='boolean'||!Array.isArray(input.choices))throw Error('Exact native rest terms required');
  const {choices,interrupted,restRef,...terms}=input,{campaignId:c,sceneId:s}=input,eligible=window(terms,o);
  const result=interrupted?(input.requested==='long'?'short':'none'):input.requested;
  if(eligible.actors.length!==choices.length)throw Error('Every present PC must confirm their own rest choices');
  const actors=eligible.actors.map(({actorId:a,ownerUserId,state})=>{
   const choice=choices.find(v=>v?.actorId===a);
   if(!(exact(choice,'actorId,moves,sourceRef,sourceRevision')||exact(choice,'acceptHelp,actorId,moves,sourceRef,sourceRevision')&&choice.acceptHelp===true)||
    ![choice.sourceRef,choice.sourceRevision].every(id))throw Error('Exact private rest choice source required');
   const source=o.sourceAuthority.inspectReference(choice.sourceRef,choice.sourceRevision);
   const control=o.sourceAuthority.inspectControl(source),event=o.sourceAuthority.eventForReference(source.id);
   if(source.id!==choice.sourceRef||source.revision!==choice.sourceRevision||source.campaign!==c||source.scene!==s||source.principal!==ownerUserId||source.recipients?.length!==1||source.recipients[0]!==ownerUserId||
    control.role!=='owner'||control.kind!=='pc'||control.actorId!==a||o.readMessage(c,event.messageId)?.origin!=='discord_component'||
    source.text!==restChoiceText(input,choice.moves,choice.acceptHelp)||!o.sourceAuthority.revalidate(source))throw Error('Exact current private rest confirmation required');
   const snapshot=result==='none'?null:o.readActorSnapshot(c,a);
   if(result!=='none'&&(snapshot?.actorId!==a||snapshot.ownerUserId!==ownerUserId||
    snapshot.controlRevision!==state.life.controlRevision))throw Error('Current owned rest equipment required');
   const armorRecovery=snapshot&&armorRestRecovery(snapshot.data,state.defenses.armorSlots);
   return {actorId:a,choice,state,...(armorRecovery?{armorRecovery}:{})};
  });
  const helpers=new Set(actors.filter(a=>a.choice.acceptHelp).map(a=>a.actorId)),groups=new Map();
  for(const {actorId,choice} of actors)for(const move of choice.moves){
   if(move?.targetActorId&&move.targetActorId!==actorId&&!helpers.has(move.targetActorId))throw Error('The recipient must accept assisted rest recovery');
   if(!move?.group)continue;
   const members=groups.get(move.group)??new Set();
   if(members.has(actorId))throw Error('One Prepare move per PC in a joint group required');
   members.add(actorId);groups.set(move.group,members);
  }
  if([...groups.values()].some(group=>group.size<2))throw Error('Each joint Prepare group must have at least two confirmed PCs');
  return {...eligible,result,actors};
 }
 function settle(input,o){
  input=structuredClone(input);
  const c=input?.campaignId,key=resultKey(input?.restRef??null),claimKey=key+':draw';
  o.check();
  const prior=read(c,key);
  if(prior){
   if(prior.inputHash!==hash(input))throw Error('Immutable party rest replay conflict');
   return prior;
  }
  const before=capture(input,o),fingerprint=hash([input,before]);
  const current=()=>{if(hash([input,capture(input,o)])!==fingerprint)throw Error('Party rest evidence changed');};
  tx(current,()=>{
   if(read(c,claimKey))throw Error('Party rest dice require reconciliation');
   for(const {choice} of before.actors){
    const used='party-rest-choice:'+hash(choice.sourceRef);
    if(read(c,used))throw Error('Party rest confirmation has already been used');
    insert.run(c,used,JSON.stringify({restRef:input.restRef}));
   }
   insert.run(c,claimKey,JSON.stringify({fingerprint,status:'claimed'}));
  });
  const dice=[],rng=o.rng??d;
  function roll(){
   const face=rng(4);
   if(!Number.isSafeInteger(face)||face<1||face>4)throw Error('Native party rest d4 out of range');
   dice.push(face);return face;
  }
  return tx(o.check,()=>{
   current();
   const fearGain=before.result==='none'?0:roll()+(before.result==='long'?before.actors.length:0);
   const resources=new Map(before.actors.map(({actorId,state:{life,defenses,hope}})=>[actorId,{
    hp:defenses.hp,armor:defenses.armorSlots,stress:life.stress,hope:{current:hope.hope,max:hope.cap}
   }]));
   if(before.result!=='none')for(const {actorId,choice,state} of before.actors){
    for(const move of choice.moves){
     const kind=move.kind??move,type=kind==='prepare'?'hope':kind,pools=resources.get(move.targetActorId??actorId),pool=pools[type];
     const delta=kind==='prepare'?(move.group?2:1):before.result==='long'?-pool.current:
      -Math.min(pool.current,roll()+Math.floor((state.life.level+1)/3)+1);
     pools[type]={...pool,current:nativeResourcePlan(pool,delta,{overflow:'cap'}).after};
    }
   }
   const actors=before.actors.map(({actorId,state,armorRecovery})=>{
    const {life,defenses,hope}=state,pools=resources.get(actorId);
    // SRD 2.0 pp. 52, 73: Self-Healing uses the same active Armor pool
    // as Repair Armor and never clears more marks than remain.
    const armorCleared=Math.min(pools.armor.current,armorRecovery?.amount??0);
    if(armorCleared)pools.armor={...pools.armor,current:nativeResourcePlan(pools.armor,-armorCleared).after};
    const after={
     life:pools.stress.current===life.stress.current?life:{...life,stress:pools.stress,revision:life.revision+1},
     defenses:pools.hp.current===defenses.hp.current&&pools.armor.current===defenses.armorSlots.current?defenses:
      {...defenses,hp:pools.hp,armorSlots:pools.armor,revision:defenses.revision+1},
     hope:pools.hope.current===hope.hope?hope:{...hope,hope:pools.hope.current,revision:hope.revision+1}
    };
    return {actorId,before:state,after,...(armorCleared?{armorRecovery:{...armorRecovery,cleared:armorCleared}}:{})};
   });
   current();
   if(read(c,claimKey)?.fingerprint!==fingerprint||read(c,key))throw Error('Exact claimed rest dice required');
   for(const {actorId,before:state,after} of actors){
    for(const [field,table] of [['life','vk3_pc_life'],['defenses','vk3_pc_defenses'],['hope','vk3_action_hope']]){
     if(after[field]!==state[field])db.prepare('UPDATE '+table+' SET data=? WHERE campaign=? AND actor=?').run(JSON.stringify(after[field]),c,actorId);
    }
   }
   const fear=Math.min(12,before.fear.amount+fearGain);
   if(fear!==before.fear.amount)db.prepare('UPDATE vk3_fear_pool SET amount=? WHERE campaign=?').run(fear,c);
   const result={id:key,kind:'native_party_rest',campaignId:c,input,inputHash:hash(input),result:before.result,actors,dice,
    fear:{before:before.fear.amount,after:fear},effectsCommitted:true,publicationAuthority:false};
   insert.run(c,key,JSON.stringify(result));
   return result;
  });
 }
 function previewPartyRestWindow(input,o){
  const first=window(input,o);
  if(hash(window(input,o))!==hash(first))throw Error('Party rest window changed');
  return {actors:first.actors.map(({state,...actor})=>actor),effectsCommitted:false,publicationAuthority:false};
 }
 return Object.freeze({previewPartyRestWindow,settlePartyRest:settle});
}
