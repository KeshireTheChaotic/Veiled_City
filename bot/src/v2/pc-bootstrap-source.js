import {createHash} from 'node:crypto';
import {hasStorageImport,prepareStorageBaseline,storageImportHash} from './rules/storage-baseline.js';
import {equipmentImportActivations} from './rules/equipment-import-ancestry.js';
import {goldHandfuls} from './rules/gold-wallet.js';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
/** Native persisted sheet only. Prepared imports/exports are not this repository. */
export function createPcBootstrapSource({sceneStore,characterRepository,readWorldSnapshot,actionStore}){
  if(typeof sceneStore?.readers?.readActor!=='function'||typeof characterRepository?.getCharacter!=='function')throw new TypeError('Native actor registration and character repository required');
  return (campaignId,actorId)=>{
    const a=sceneStore.readers.readActor(campaignId,actorId),c=characterRepository.getCharacter(actorId),d=c?.data,r=d?.resources;
    if(a?.id!==actorId||a.campaignId!==campaignId||a.kind!=='pc'||a.status!=='active'||a.controlRole!=='owner'||a.ownerUserId!==a.controllerUserId||c?.id!==actorId||c.guild_id!==campaignId||c.owner_user_id!==a.ownerUserId||!['active','reserve','guest'].includes(c.status)||!d||!r)throw new Error('Registered owner and native character source required');
    // SRD p. 84: the persisted import is evidence, not a wallet grant.
    // Reject malformed carried gold before the exact historical review.
    if(r.gold!==undefined)goldHandfuls(r.gold);
    // SRD pp. 52-53,80-84: a new character identity cannot silently copy
    // source-bound pending effects or discard their historical evidence.
    // Portable exports are not transferable use receipts or gameplay grants.
    if(d.equipment_effects!==undefined)throw Error('Imported active equipment receipts require native identity and effect reconciliation');
    // SRD pp. 55, 76, 84: include existing stored property in the exact migration review, not a grant.
    let storage=null;
    if(hasStorageImport(d)){
      const reviewed=actionStore?.readReviewedStorage?.(campaignId,actorId,a.ownerUserId);
      // An exact historical review replays against its immutable baseline, not
      // a later inventory in which a once-stored item has legitimately returned.
      if(reviewed?.importHash===storageImportHash(d))storage=reviewed;
      else{
        const world=readWorldSnapshot?.(campaignId,a.sceneId);
        if(world?.campaignId!==campaignId||world.sceneId!==a.sceneId)throw Error('Complete native storage world required for review');
        const inventory=actionStore?.projectWeaponInventory?.(campaignId,actorId,a.ownerUserId,d.inventory)??d.inventory;
        storage=prepareStorageBaseline(d,world,inventory);
      }
    }
    // SRD pp. 52,74,76: qualify carried legacy limited-use identities from the
    // immutable imported inventory, never from subsequently acquired equipment.
    const activationImports=equipmentImportActivations(d.inventory);
    return {kind:'native_character_snapshot',campaignId,actorId,ownerUserId:a.ownerUserId,controlRevision:a.controlRevision,sourceRef:`native-character:${hash([campaignId,actorId])}`,sourceRevision:hash([a,c]),status:'active',deathState:d.death_state??null,level:d.level,hp:structuredClone(r.hp),armorSlots:structuredClone(r.armor),stress:structuredClone(r.stress),hope:r.hope,hopeCap:r.hope_max,...(storage?{storage}:{}),...(activationImports.length?{activationImports}:{})};
  };
}
