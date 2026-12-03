import {createHash} from 'node:crypto';
import {nativeResourcePlan} from './native-resource-plan.js';
import {ordinaryPcLifeReady} from './pc-resources.js';
import {d} from './dice.js';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const id=value=>typeof value==='string'&&value.length>0&&value.length<=256;
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===keys;
const recoveryMoves=['hp','stress','armor','prepare'];
export function restChoiceText({campaignId,sceneId,restRef,requested},moves){
 return 'Native owner rest decision: '+hash([campaignId,sceneId,restRef,requested,moves]);
}

/** SRD 2.0 downtime. Native resource settlement for privately confirmed
 * self recovery and Prepare. The transport owns the party offer and choices. */
export function createPartyRest({db,tx,readPcLife,readFearPool,ownerBusy,readEncounter}){
 const select=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?');
 const insert=db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)');
 const read=(c,key)=>{const row=select.get(c,key);return row?JSON.parse(row.data):null;};
 const resultKey=ref=>'party-rest:'+hash(ref);
 function capture(input,o){
  o.check();
  if(!exact(input,'campaignId,choices,gmSourceRef,gmSourceRevision,interrupted,requested,restRef,sceneId')||
    ![input.campaignId,input.sceneId,input.restRef,input.gmSourceRef,input.gmSourceRevision].every(id)||
    !['short','long'].includes(input.requested)||typeof input.interrupted!=='boolean'||!Array.isArray(input.choices))
   throw Error('Exact native rest terms required');
  const {campaignId:c,sceneId:s}=input,scene=o.readScene(c,s),session=scene&&o.readSession(c,scene.sessionId);
  const gm=o.gmSourceAuthority.inspectReference(input.gmSourceRef,input.gmSourceRevision);
  const gmControl=o.gmSourceAuthority.inspectControl(gm);
  if(gm.id!==input.gmSourceRef||gm.revision!==input.gmSourceRevision||gm.campaign!==c||gm.scene!==s||
   !o.gmSourceAuthority.revalidate(gm)||gmControl.role!=='ai_gm'||gmControl.kind!=='world'||
   scene?.status!=='active'||session?.status!=='active'||readEncounter(c,s,o))throw Error('An active quiet scene and independent GM rest frame are required');
  const members=scene.participants.filter(v=>['present','late','guest'].includes(v.presence)).sort((a,b)=>a.actorId.localeCompare(b.actorId));
  if(!members.length||members.length!==input.choices.length||new Set(members.map(v=>v.actorId)).size!==members.length)throw Error('Every present PC must confirm their own rest choices');
  const actors=members.map(member=>{
   const a=member.actorId,actor=o.readActor(c,a),state=readPcLife(c,a),choice=input.choices.find(v=>v?.actorId===a);
   if(actor?.kind!=='pc'||actor.status!=='active'||actor.sceneId!==s||actor.controlRole!=='owner'||actor.ownerUserId!==member.userId||
    actor.controllerUserId!==member.userId||!ordinaryPcLifeReady(state?.life)||state.life.controlRevision!==actor.controlRevision||
    state.life.ownerUserId!==member.userId||ownerBusy(c,a)||state.defenses.hp.current>=state.defenses.hp.max)
    throw Error('Current owned PC ready to rest required');
   if(!exact(choice,'actorId,moves,sourceRef,sourceRevision')||![choice.sourceRef,choice.sourceRevision].every(id)||
    !Array.isArray(choice.moves)||choice.moves.length>2||choice.moves.some(v=>!recoveryMoves.includes(v)))throw Error('Up to two supported rest moves per owner required');
   const source=o.sourceAuthority.inspectReference(choice.sourceRef,choice.sourceRevision);
   const control=o.sourceAuthority.inspectControl(source),event=o.sourceAuthority.eventForReference(source.id);
   if(source.id!==choice.sourceRef||source.revision!==choice.sourceRevision||source.campaign!==c||source.scene!==s||source.principal!==member.userId||source.recipients?.length!==1||source.recipients[0]!==member.userId||
    control.role!=='owner'||control.kind!=='pc'||control.actorId!==a||o.readMessage(c,event.messageId)?.origin!=='discord_component'||
    source.text!==restChoiceText(input,choice.moves)||!o.sourceAuthority.revalidate(source))throw Error('Exact current private rest confirmation required');
   return {actorId:a,choice,state};
  });
  const historyKey='party-rest-head:'+hash(actors.map(a=>a.actorId));
  const history=read(c,historyKey),consecutive=history?.consecutive??0;
  if(!Number.isSafeInteger(consecutive)||consecutive<0||history&&history.receiptHash!==hash(read(c,history.receiptRef)))throw Error('Exact party rest history required');
  if(input.requested==='short'&&consecutive>=3)throw Error('The party must choose a long rest after three short rests');
  const result=input.interrupted?(input.requested==='long'?'short':'none'):input.requested;
  return {historyKey,consecutive,result,actors,fear:readFearPool(c)};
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
   const actors=before.actors.map(({actorId,choice,state})=>{
    const {life,defenses,hope}=state,pools={hp:defenses.hp,armor:defenses.armorSlots,stress:life.stress,hope:{current:hope.hope,max:hope.cap}};
    if(before.result!=='none')for(const move of choice.moves){
     const type=move==='prepare'?'hope':move,pool=pools[type];
     const delta=move==='prepare'?1:before.result==='long'?-pool.current:
      -Math.min(pool.current,roll()+Math.floor((life.level+1)/3)+1);
     pools[type]={...pool,current:nativeResourcePlan(pool,delta,{overflow:'cap'}).after};
    }
    const after={
     life:pools.stress.current===life.stress.current?life:{...life,stress:pools.stress,revision:life.revision+1},
     defenses:pools.hp.current===defenses.hp.current&&pools.armor.current===defenses.armorSlots.current?defenses:
      {...defenses,hp:pools.hp,armorSlots:pools.armor,revision:defenses.revision+1},
     hope:pools.hope.current===hope.hope?hope:{...hope,hope:pools.hope.current,revision:hope.revision+1}
    };
    return {actorId,before:state,after};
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
   if(before.result!=='none')db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)').run(c,before.historyKey,
    JSON.stringify({receiptRef:key,receiptHash:hash(result),consecutive:before.result==='long'?0:before.consecutive+1}));
   return result;
  });
 }
 return Object.freeze({settlePartyRest:settle});
}
