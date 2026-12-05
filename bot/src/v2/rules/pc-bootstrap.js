// Rule reference (native audit):
// SRD 2.0 pp. 4-7: character creation
// pp. 49-50: Hope, HP, Stress
// p. 53: death/scars
// p. 72: Armor. Veiled City content/PLAYER/CHARACTER_CREATION.md
// ENGINE/MULTIPLAYER_GM_RULES.md section 4. Bootstrap review is an implementation/migration safeguard.
import {createHash} from 'node:crypto';
import {incomingDamageOutcome} from './incoming-damage.js';
import {validateStorageBaseline,storageReviewKey,readReviewedStorage} from './storage-baseline.js';
import {validateEquipmentImportActivations,equipmentImportReviewKey,readReviewedEquipmentImports} from './equipment-import-ancestry.js';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const id=value=>typeof value==='string'&&value.length>0&&value.length<=256;
/** Fixed atomic initialization, never a resource patch or replacement. */
export function createPcBootstrap({db,tx}){
  function initialize(campaignId,actorId,{check,readSource,inspectReview}){
    if(typeof check!=='function'||typeof readSource!=='function'||typeof inspectReview!=='function')throw new Error('Reviewed native bootstrap readers required');
    const source=structuredClone(readSource(campaignId,actorId)),review=structuredClone(inspectReview(campaignId,actorId));
    if(!source||Object.keys(source).filter(k=>k!=='storage'&&k!=='activationImports').sort().join(',')!=='actorId,armorSlots,campaignId,controlRevision,deathState,hope,hopeCap,hp,kind,level,ownerUserId,sourceRef,sourceRevision,status,stress'||source.kind!=='native_character_snapshot'||source.campaignId!==campaignId||source.actorId!==actorId||!['campaignId','actorId','ownerUserId','controlRevision','sourceRef','sourceRevision'].every(k=>id(source[k]))||source.status!=='active'||source.deathState!==null||!Number.isSafeInteger(source.level)||source.level<1||source.level>10||!Number.isSafeInteger(source.hopeCap)||source.hopeCap<1||source.hopeCap>6||!Number.isSafeInteger(source.hope)||source.hope<0||source.hope>source.hopeCap||!source.stress||Object.keys(source.stress).sort().join(',')!=='current,max'||![source.stress.current,source.stress.max].every(Number.isSafeInteger)||source.stress.max<1||source.stress.current<0||source.stress.current>source.stress.max||[source.hp,source.armorSlots].some(r=>!r||Object.keys(r).sort().join(',')!=='current,max'))throw new Error('Closed active native PC bootstrap snapshot required; historical state needs migration');
    incomingDamageOutcome({damage:0,major:1,severe:2,hp:source.hp,armorSlots:source.armorSlots,defenses:{resistance:'none',armorReduction:1,armorAllowed:true},useArmor:false});if(source.hp.current===source.hp.max)throw new Error('Final-HP cause and death state require reviewed migration');
    if(review?.kind!=='human_gm_pc_bootstrap_review'||review.status!=='approved'||review.role!=='human_gm'||review.campaignId!==campaignId||review.actorId!==actorId||review.ownerUserId!==source.ownerUserId||review.controlRevision!==source.controlRevision||review.snapshotHash!==hash(source)||!['id','principal','sourceRef','sourceRevision'].every(k=>id(review[k])))throw new Error('Exact native human GM bootstrap review required');
    if(source.storage!==undefined)validateStorageBaseline(source.storage);
    if(source.activationImports!==undefined&&!validateEquipmentImportActivations(source.activationImports).length)throw Error('Nonempty reviewed activation import required');
    const guard=()=>{check();if(hash(readSource(campaignId,actorId))!==hash(source)||hash(inspectReview(campaignId,actorId))!==hash(review))throw new Error('Native bootstrap snapshot or review changed');};
    return tx(guard,()=>{
      const receiptId=`pc-bootstrap:${actorId}`,old=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(campaignId,receiptId);
      // SRD pp. 55, 76, 84: adopt exact preexisting storage once, without resetting
      // any current resources. Same reviewed migration command and transaction.
      const existing=['vk3_pc_defenses','vk3_action_hope','vk3_pc_life'].map(table=>db.prepare(`SELECT data FROM ${table} WHERE campaign=? AND actor=?`).get(campaignId,actorId));
      const storageRef=storageReviewKey(actorId),priorStorage=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(campaignId,storageRef);
      // SRD pp. 52,74,76: use the existing reviewed import transaction for
      // unknown activation history, without altering pools or awarding uses.
      const activationRef=equipmentImportReviewKey(actorId),priorActivation=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(campaignId,activationRef);
      function adoptActivations(){
        if(!source.activationImports){if(priorActivation)throw Error('Changed imported activation baseline requires reconciliation');return null;}
        if(priorActivation){const prior=JSON.parse(priorActivation.data),validated=readReviewedEquipmentImports(db,campaignId,actorId,source.ownerUserId);if(hash(validated.sources)!==hash(source.activationImports))throw Error('Immutable equipment activation baseline conflict');return prior;}
        const oldReceipt=old&&JSON.parse(old.data),epoch=oldReceipt?.kind==='reviewed_pc_bootstrap'&&oldReceipt.source?.sourceRevision===source.sourceRevision&&oldReceipt.source.ownerUserId===source.ownerUserId;
        const receipt={id:activationRef,kind:'reviewed_pc_equipment_activation_baseline',campaignId,actorId,ownerUserId:source.ownerUserId,source,review,activationHash:hash(source.activationImports),...(epoch?{epochRef:receiptId,epochHash:hash(oldReceipt)}:{}),effectsCommitted:true};
        db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(campaignId,activationRef,JSON.stringify(receipt));readReviewedEquipmentImports(db,campaignId,actorId,source.ownerUserId);return receipt;
      }
      function adoptStorage(){
        if(!source.storage)return null;
        if(priorStorage){const prior=JSON.parse(priorStorage.data);readReviewedStorage(db,campaignId,actorId,source.ownerUserId);if((hash(prior.source)!==hash(source)||hash(prior.review)!==hash(review))&&(!source.activationImports||hash(prior.source.storage)!==hash(source.storage)||prior.source.sourceRevision!==source.sourceRevision))throw Error('Immutable storage baseline conflict');return prior;}
        // Even a zero balance is history; never replace an existing storage head.
        const seen=db.prepare("SELECT 1 FROM vk3_action_events WHERE campaign=? AND json_extract(data,'$.actorId')=? AND json_extract(data,'$.kind')='native_inventory_exchange' AND (json_extract(data,'$.exchange.itemStorage') IS NOT NULL OR json_extract(data,'$.exchange.storage') IS NOT NULL) LIMIT 1").get(campaignId,actorId);
        if(seen)throw Error('Existing native storage history requires reconciliation');
        const receipt={id:storageRef,kind:'reviewed_pc_storage_baseline',campaignId,actorId,ownerUserId:source.ownerUserId,source,review,storageHash:hash(source.storage),effectsCommitted:true};
        db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(campaignId,storageRef,JSON.stringify(receipt));return receipt;
      }
      if(old){const receipt=JSON.parse(old.data);if(receipt.kind!=='reviewed_pc_bootstrap')throw Error('Immutable bootstrap receipt conflict');if(hash(receipt.source)===hash(source)&&hash(receipt.review)===hash(review)){if(source.storage)adoptStorage();if(source.activationImports)adoptActivations();return receipt;}}
      if(existing.some(Boolean)){
        if(!(source.storage||source.activationImports)||!existing.every(Boolean))throw Error('Existing or partial native PC initialization requires reconciliation');
        const [defenses,hope,life]=existing.map(v=>JSON.parse(v.data));
        if([defenses,hope,life].some(v=>v.campaignId!==campaignId||v.actorId!==actorId||v.ownerUserId!==source.ownerUserId)||[defenses,life].some(v=>v.controlRevision!==source.controlRevision)||life.status!=='active')throw Error('Current coherent native PC state required for equipment migration review');
        const activation=adoptActivations(),storage=adoptStorage();return storage??activation;
      }
      if(old||priorStorage||priorActivation)throw Error('Existing or partial native PC initialization requires reconciliation');
      adoptStorage();adoptActivations();
      const identity={campaignId,actorId,ownerUserId:source.ownerUserId},defenses={...identity,controlRevision:source.controlRevision,hp:source.hp,armorSlots:source.armorSlots,revision:1},hope={...identity,hope:source.hope,cap:source.hopeCap,revision:1},life={...identity,controlRevision:source.controlRevision,sourceRef:source.sourceRef,sourceRevision:source.sourceRevision,level:source.level,stress:source.stress,status:'active',deathState:null,revision:1};
      db.prepare('INSERT INTO vk3_pc_defenses VALUES(?,?,?)').run(campaignId,actorId,JSON.stringify(defenses));db.prepare('INSERT INTO vk3_action_hope VALUES(?,?,?)').run(campaignId,actorId,JSON.stringify(hope));db.prepare('INSERT INTO vk3_pc_life VALUES(?,?,?)').run(campaignId,actorId,JSON.stringify(life));
      const receipt={id:receiptId,kind:'reviewed_pc_bootstrap',status:'initialized',source,review,state:{life,defenses,hope},effectsCommitted:true};db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(campaignId,receiptId,JSON.stringify(receipt));return receipt;
    });
  }
  return Object.freeze({initializePcFromReviewedSource:initialize});
}
