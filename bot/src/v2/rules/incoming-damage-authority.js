// Rule reference (native audit):
// SRD 2.0 pp. 50-51: thresholds and mitigation
// p. 53: incoming damage and death
// p. 72: Armor. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 7, 9.
import {createHash} from 'node:crypto';
// Owner ruling 2026-12-18 (pop-up combat): the affected owner may choose Armor from a shared party channel.
import {actingOwnerAudience} from './shared-owner-audience.js';
import {gmD20Roll,gmAttackDamage,d} from './dice.js';
import {armorAttackDefenseDecision,verifyArmorAttackPayment,incomingAttackRollTerms} from './armor-attack-defense.js';
import {verifyNpcAttackStress} from './npc-attack-stress.js';
import {lastSlotWaiverSource,minorStressSource,severeStressSource,armorMarkStressSource,armorMarkHopeSource,absorbingArmorSource} from './incoming-damage.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
/** Native saved-hit/owner-choice adapter. No model-supplied faces or resource
 * patches. Replay is receipt inspection, not another attack against later state.
 */
export function createIncomingDamageAuthority({fearStore,actionStore,sourceAuthority,readActor,readArmorChoice,rng=d}){
  if(typeof fearStore?.read!=='function'||typeof actionStore?.commitIncomingDamage!=='function'||typeof sourceAuthority?.inspectReference!=='function'||[readActor,readArmorChoice].some(f=>typeof f!=='function'))throw new TypeError('Native incoming damage authority dependencies required');
  function evidence(c,q,choiceRef){
    const row=fearStore.read(c,q),incoming=row?.incoming,t=incoming?.terms,r=incoming?.result;
    if(!t||!r||!['executing','completed'].includes(row.status)||!['awaiting_armor','resolved'].includes(incoming.status)||hash(t)!==incoming.termsHash||r.id!==`${t.id}:roll`||r.termsHash!==incoming.termsHash||r.campaignId!==c||r.requestRef!==q||r.attackRef!==t.id||r.decisionRef!==t.decisionRef||r.reviewRef!==incoming.review?.id||r.choiceRef!==incoming.choices?.at(-1)?.id||r.fearCommitted!==true||r.fear?.amount!==row.terms.baseCost||![r.fear.before,r.fear.after].every(Number.isSafeInteger)||r.fear.before>12||r.fear.after<0||r.fear.before-r.fear.after!==row.terms.baseCost||r.roll?.success!==true)throw new Error('Saved committed native hit required');
    verifyNpcAttackStress(c,t,r);
    const original=sourceAuthority.inspectReference(t.sourceRef,t.sourceRevision),actor=readActor(c,t.actorId),prior=actionStore.readIncomingDamage(c,t.id);
    if(original.campaign!==c||original.scene!==t.sceneId||original.principal!==t.ownerUserId||!original.actors.includes(t.actorId)||actor?.id!==t.actorId||actor.kind!=='pc'||actor.campaignId!==c||actor.sceneId!==t.sceneId||actor.ownerUserId!==t.ownerUserId||actor.controllerUserId!==t.ownerUserId||actor.controlRole!=='owner'||actor.controlRevision!==t.controlRevision||!prior&&(actor.status!=='active'||actor.revision!==t.targetRevision))throw new Error('Current native affected owner and target revision required');
    const choiceDecision=incoming.choices.at(-1).decision??'confirm_base_defenses',pre=r.preAttackDefense;
    let effective=t;
    if(choiceDecision===armorAttackDefenseDecision){
     if(!pre||!prior&&hash(actionStore.readPcDefenses(c,t.actorId))!==hash(pre.after))throw Error('Exact committed pre-attack Armor mark required');
     effective={...verifyArmorAttackPayment(t,pre),preAttackDefense:t.preAttackDefense};
     if(pre.markEffects&&!prior&&hash(actionStore.readPcLife(c,t.actorId))!==hash(pre.markEffects.after))throw Error('Current pre-attack Armor mark resource frame required');
    }else if(pre)throw Error('Unexpected pre-attack Armor cost');
    let i=0;const expected=gmD20Roll(incomingAttackRollTerms(effective,choiceDecision,pre?.face),()=>r.roll.faces?.[i++]);
    if(i!==r.roll.faces?.length||JSON.stringify(expected)!==JSON.stringify(r.roll))throw new Error('Native saved attack dice mismatch');
    i=0;const faces=[...(r.damage?.dice??[]),...(r.damage?.damageDiceDefense?.rolls??[]).flatMap(v=>v.faces)];
    const damage=gmAttackDamage(expected,effective.damageExpression,()=>faces[i++],t.damageDiceDefense);
    if(i!==faces.length||JSON.stringify(damage)!==JSON.stringify(r.damage))throw new Error('Native saved damage dice mismatch');
    // SRD pp. 58,67: all actual Parry faces are part of the same saved entropy claim.
    if(t.damageDiceDefense||pre){const attempt=incoming.drawAttempt,expectedFaces=[...(pre?.face===undefined?[]:[{sides:4,value:pre.face}]),...r.roll.faces.map(value=>({sides:20,value})),...r.damage.dice.map(value=>({sides:Number(effective.damageExpression.match(/d(\d+)/i)[1]),value})),...(r.damage.damageDiceDefense?.rolls??[]).flatMap(v=>v.faces.map(value=>({sides:v.source.sides,value})))];if(attempt?.status!=='recorded'||attempt.termsHash!==incoming.termsHash||hash(attempt.faces)!==hash(expectedFaces))throw Error('Exact saved damage dice defense entropy required');}
    const choice=readArmorChoice(c,choiceRef),resultHash=hash(r),proof=choice&&sourceAuthority.inspectReference(choice.sourceRef,choice.sourceRevision);
    if(choice?.id!==choiceRef||choice.kind!=='incoming_armor_choice'||choice.campaignId!==c||choice.sceneId!==t.sceneId||choice.actorId!==t.actorId||choice.ownerUserId!==t.ownerUserId||choice.controlRevision!==t.controlRevision||choice.attackRef!==t.id||choice.termsHash!==incoming.termsHash||choice.resultRef!==r.id||choice.resultHash!==resultHash||typeof choice.useArmor!=='boolean'||Object.hasOwn(choice,'useStress')&&(choice.useStress!==true||choice.useArmor)
      ||Object.hasOwn(choice,'recoverArmor')&&(choice.recoverArmor!==true||choice.useStress||t.damageType!=='magic'||!absorbingArmorSource(t.defenses.sourceRef))
      ||proof?.campaign!==c||proof.scene!==t.sceneId||proof.principal!==t.ownerUserId||!proof.actors.includes(t.actorId)||!actingOwnerAudience(proof.recipients,t.ownerUserId))throw new Error('Explicit affected-owner Armor choice required');
    return {attack:{id:t.id,campaignId:c,sceneId:t.sceneId,actorId:t.actorId,ownerUserId:t.ownerUserId,controlRevision:t.controlRevision,resultRef:r.id,resultHash,termsHash:incoming.termsHash,sourceRef:t.sourceRef,sourceRevision:t.sourceRevision,damage:damage.total,major:t.major,severe:t.severe,...(t.hpMarkStress?{retaliation:{requestRef:q,source:t.hpMarkStress}}:{}),defenses:{resistance:t.defenses.resistance,armorReduction:t.defenses.armorReduction,armorAllowed:t.defenses.armorAllowed,...(Object.hasOwn(t.defenses,'flatReduction')?{flatReduction:t.defenses.flatReduction}:{}),...(lastSlotWaiverSource(t.defenses.sourceRef)?{lastSlotWaiver:t.defenses.sourceRef}:{}),...(minorStressSource(t.defenses.sourceRef)?{minorStressNegation:t.defenses.sourceRef}:{}),...(severeStressSource(t.defenses.sourceRef)?{severeStress:t.defenses.sourceRef}:{}),...(armorMarkStressSource(t.defenses.sourceRef)?{armorMarkStress:t.defenses.sourceRef}:{}),...(armorMarkHopeSource(t.defenses.sourceRef)?{armorMarkHope:t.defenses.sourceRef}:{}),...(t.damageType==='magic'&&absorbingArmorSource(t.defenses.sourceRef)?{absorbing:t.defenses.sourceRef}:{})}},
      choice:{id:choice.id,kind:choice.kind,campaignId:c,sceneId:t.sceneId,attackRef:t.id,actorId:t.actorId,ownerUserId:t.ownerUserId,controlRevision:t.controlRevision,resultRef:r.id,resultHash,termsHash:incoming.termsHash,sourceRef:choice.sourceRef,sourceRevision:choice.sourceRevision,useArmor:choice.useArmor,...(choice.useStress?{useStress:true}:{}),...(choice.recoverArmor?{recoverArmor:true}:{})}};
  }
  function execute(c,q,choiceRef,preview=false){
    const initial=evidence(c,q,choiceRef),fingerprint=hash(initial),prior=actionStore.readIncomingDamage(c,initial.attack.id),state=actionStore.readPcDefenses(c,initial.attack.actorId);
    const operation=preview?'previewIncomingDamage':'commitIncomingDamage';
    if(typeof actionStore[operation]!=='function')throw new Error('Native incoming damage preview unavailable');
    return actionStore[operation]({campaignId:c,attackRef:initial.attack.id,expectedRevision:prior?.request.expectedRevision??state?.revision},{readAttack:()=>evidence(c,q,choiceRef).attack,readArmorChoice:()=>evidence(c,q,choiceRef).choice,rng,check(){if(hash(evidence(c,q,choiceRef))!==fingerprint)throw new Error('Incoming damage evidence changed');}});
  }
  return Object.freeze({commit:(c,q,choiceRef)=>execute(c,q,choiceRef),preview:(c,q,choiceRef)=>execute(c,q,choiceRef,true)});
}
