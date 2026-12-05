import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {createLimitedEquipmentUse} from '../../src/v2/rules/limited-equipment-use.js';
import {ownedItemStackActivation,ownedItemEffect} from '../../src/v2/rules/owned-item-effects.js';
import {planInventoryStorage} from '../../src/v2/rules/inventory-storage.js';
import {restReceiptKey} from '../../src/v2/rules/rest-history.js';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {planEquipmentAttachment,equipmentRangeActivationOptions} from '../../src/v2/rules/equipment-attachment.js';
import {sheetWeapons,weaponAttackActivationOptions} from '../../src/v2/rules/pc-attack.js';
import {armorRiskHopeSpend,armorStats,armorProfile} from '../../src/v2/rules/srd-armor-profiles.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const terms=(kind,item,quantity)=>({kind,item,quantity,handfuls:0,subject:'Vault'});
test('SRD pp. 52, 75-76: reusable units preserve spent uses when stored, retrieved, split again or rested',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE vk3_action_events(campaign TEXT,source TEXT,data TEXT,PRIMARY KEY(campaign,source))');
 let ledger=createLimitedEquipmentUse(db),inventory=[{id:'sprite',name:'Corrector Sprite',category:'item',quantity:3}],stored=[];
 const claim=(item,q)=>{const source=ledger.inspect('c','a','u',ownedItemStackActivation(item));return ledger.claim('c','a','u',q,'attempt:'+q,source,{id:q});};
 claim(inventory[0],'q1');claim(inventory[0],'q2');
 const exchange=(input,itemId)=>{
  const plan=planInventoryStorage(input,inventory,stored,{itemId,splitActivation:(...args)=>ledger.previewSplit('c','a','u',...args)});
  const receipt={id:'exchange:'+itemId,kind:'native_inventory_exchange',campaignId:'c',actorId:'a',ownerUserId:'u',input:{exchange:input},inventoryAfter:plan.inventoryAfter,exchange:{itemStorage:{after:plan.storedAfter,activationSplit:plan.activationSplit}},effectsCommitted:true};
  db.exec('BEGIN');
  try{db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',receipt.id,JSON.stringify(receipt));if(plan.activationSplit)ledger.verifySplit(receipt);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
  inventory=plan.inventoryAfter;stored=plan.storedAfter;ledger=createLimitedEquipmentUse(db);return plan;
 };
 const split=exchange(terms('store_item','sprite',2),'stored-sprites');
 assert.equal(split.activationSplit.movedUsed,1);
 assert.throws(()=>ledger.inspect('c','a','u',ownedItemStackActivation(inventory[0])),/limit reached/);
 const returned=exchange(terms('retrieve_item','stored-sprites',1),'returned');
 assert.equal(returned.activationSplit.movedUsed,0);
 assert.equal(ledger.inspect('c','a','u',ownedItemStackActivation(inventory.find(v=>v.id==='returned'))).used,0);
 claim(inventory.find(v=>v.id==='returned'),'q3');
 exchange(terms('retrieve_item','stored-sprites',1),'last');
 for(const item of inventory)assert.throws(()=>ledger.inspect('c','a','u',ownedItemStackActivation(item)),/limit reached/);
 const input={campaignId:'c',sceneId:'s',restRef:'effective-rest'},state={life:{actorId:'a',ownerUserId:'u'}};
 const rest={id:restReceiptKey(input.restRef),kind:'native_party_rest',campaignId:'c',input,inputHash:hash(input),result:'short',actors:[{actorId:'a',before:state,after:state}],effectsCommitted:true};
 db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',rest.id,JSON.stringify(rest));
 for(const item of inventory)assert.equal(ledger.inspect('c','a','u',ownedItemStackActivation(item)).used,0);
});
test('only qualified passive or activation stacks can split, without duplicating effects',()=>{
 const bed={id:'b',name:'Premium Bedroll',category:'item',quantity:3},before=[bed];
 const plan=planInventoryStorage(terms('store_item','b',2),before,[],{itemId:'stored-bedrolls'});
 assert.equal(ownedItemEffect({inventory:plan.inventoryAfter},'completed_rest').amount,1);
 assert.equal(plan.storedAfter[0].item.quantity,2);
 const sprites={id:'s',name:'Corrector Sprite',category:'item',quantity:2};
 assert.throws(()=>planInventoryStorage(terms('store_item','s',1),[sprites],[],{itemId:'x'}),/activation ancestry/);
 assert.throws(()=>planInventoryStorage(terms('store_item','s',1),[{...sprites,name:'Box of Many Goods'}],[],{itemId:'x'}),/reconciliation/);
});

test('reviewed storage proves ownership but does not fabricate an imported limited-use refresh',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE vk3_action_events(campaign TEXT,source TEXT,data TEXT,PRIMARY KEY(campaign,source))');
 const item={id:'legacy',name:'Corrector Sprite',category:'item',quantity:2};
 const storage={importHash:'a'.repeat(64),items:[{location:'Vault',locationRef:'vault',item}],gold:[]};
 const source={campaignId:'c',actorId:'a',ownerUserId:'u',controlRevision:'1',storage};
 const review={kind:'human_gm_pc_bootstrap_review',role:'human_gm',status:'approved',campaignId:'c',actorId:'a',ownerUserId:'u',controlRevision:'1',snapshotHash:hash(source)};
 const id='pc-storage-baseline:'+hash('a'),row={id,kind:'reviewed_pc_storage_baseline',campaignId:'c',actorId:'a',ownerUserId:'u',source,review,storageHash:hash(storage),effectsCommitted:true};
 db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',id,JSON.stringify(row));
 const ledger=createLimitedEquipmentUse(db),desc=ownedItemStackActivation(item);
 assert.throws(()=>ledger.inspect('c','a','u',desc),/effective rest/);
 assert.throws(()=>ledger.previewSplit('c','a','u',desc,ownedItemStackActivation({...item,quantity:1}),ownedItemStackActivation({...item,id:'new',quantity:1})),/effective rest/);
 const rest=(restRef,result)=>{const input={campaignId:'c',sceneId:'s',restRef},state={life:{actorId:'a',ownerUserId:'u'}},r={id:restReceiptKey(restRef),kind:'native_party_rest',campaignId:'c',input,inputHash:hash(input),result,actors:[{actorId:'a',before:state,after:state}],effectsCommitted:true};db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',r.id,JSON.stringify(r));};
 rest('interrupted','none');assert.throws(()=>ledger.inspect('c','a','u',desc),/effective rest/);
 rest('completed','short');assert.equal(ledger.inspect('c','a','u',desc).used,0);
});

test('SRD pp. 52,74,76: reviewed stored attachments and long-rest Armor retain unknown-use guard across retrieval and effective rests',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE vk3_action_events(campaign TEXT,source TEXT,data TEXT,PRIMARY KEY(campaign,source))');
 const {page,house,...printed}=inventoryExchangeCatalog('Longsword');
 const attached=planEquipmentAttachment([{...printed,id:'blade',equipped:false},{id:'charm',name:'Airblade Charm',category:'item',quantity:1}],'charm','blade').inventoryAfter[0];
 const armor={id:'legacy-armor',name:'Hallowed Heroplate',category:'armor',tier:4,equipped:false,storage:'stowed',marked_slots:2};
 const storage={importHash:'b'.repeat(64),items:[attached,armor].map(item=>({location:'Vault',locationRef:'vault',item})),gold:[]};
 const source={campaignId:'c',actorId:'a',ownerUserId:'u',controlRevision:'1',storage},review={kind:'human_gm_pc_bootstrap_review',role:'human_gm',status:'approved',campaignId:'c',actorId:'a',ownerUserId:'u',controlRevision:'1',snapshotHash:hash(source)};
 const id='pc-storage-baseline:'+hash('a'),row={id,kind:'reviewed_pc_storage_baseline',campaignId:'c',actorId:'a',ownerUserId:'u',source,review,storageHash:hash(storage),effectsCommitted:true};
 db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',id,JSON.stringify(row));
 let ledger=createLimitedEquipmentUse(db);
 const w={...attached,equipped:true},weapon=sheetWeapons({inventory:[w]})[0],range=weaponAttackActivationOptions({inventory:[w]},weapon)[0];
 assert.equal(range.ref,equipmentRangeActivationOptions(attached)[0].ref);assert.notEqual(range.itemHash,equipmentRangeActivationOptions(attached)[0].itemHash);
 const {storage:ignored,marked_slots:marks,...piece}=armor,equipped={...piece,equipped:true},data={level:8,inventory:[equipped]},stats=armorStats(armorProfile(equipped),8,data);
 const blessed=armorRiskHopeSpend({...data,thresholds:stats.thresholds,resources:{armor:{current:marks,max:stats.slots}}});
 assert.ok(blessed);
 for(const desc of [range,blessed])assert.throws(()=>ledger.inspect('c','a','u',desc),/effective rest/);
 const rest=(restRef,result)=>{const input={campaignId:'c',sceneId:'s',restRef},state={life:{actorId:'a',ownerUserId:'u'}},r={id:restReceiptKey(restRef),kind:'native_party_rest',campaignId:'c',input,inputHash:hash(input),result,actors:[{actorId:'a',before:state,after:state}],effectsCommitted:true};db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',r.id,JSON.stringify(r));};
 rest('interrupted','none');ledger=createLimitedEquipmentUse(db);
 for(const desc of [range,blessed])assert.throws(()=>ledger.inspect('c','a','u',desc),/effective rest/);
 rest('short','short');assert.equal(ledger.inspect('c','a','u',range).used,0);assert.throws(()=>ledger.inspect('c','a','u',blessed),/effective rest/);
 ledger.claim('c','a','u','range-attack','attempt',ledger.inspect('c','a','u',range),{weapon});
 rest('long','long');ledger=createLimitedEquipmentUse(db);
 assert.equal(ledger.inspect('c','a','u',range).used,0);assert.equal(ledger.inspect('c','a','u',blessed).used,0);
 ledger.claim('c','a','u','risk','death-attempt',ledger.inspect('c','a','u',blessed),{death:true});
 assert.throws(()=>ledger.inspect('c','a','u',blessed),/limit reached/);
});

test('SRD pp. 52,75-76: a reviewed carried import guards pre-migration split descendants until an effective refresh',async t=>{
 const {equipmentImportActivations,equipmentImportReviewKey}=await import('../../src/v2/rules/equipment-import-ancestry.js');
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE vk3_action_events(campaign TEXT,source TEXT,data TEXT,PRIMARY KEY(campaign,source))');
 const original={id:'legacy',name:'Corrector Sprite',category:'item',quantity:3};
 let ledger=createLimitedEquipmentUse(db),inventory=[original],stored=[];
 const exchange=(input,itemId)=>{
  const plan=planInventoryStorage(input,inventory,stored,{itemId,splitActivation:(...args)=>ledger.previewSplit('c','a','u',...args)});
  const receipt={id:'exchange:'+itemId,kind:'native_inventory_exchange',campaignId:'c',actorId:'a',ownerUserId:'u',input:{exchange:input},inventoryAfter:plan.inventoryAfter,exchange:{itemStorage:{after:plan.storedAfter,activationSplit:plan.activationSplit}},effectsCommitted:true};
  db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',receipt.id,JSON.stringify(receipt));ledger.verifySplit(receipt);
  inventory=plan.inventoryAfter;stored=plan.storedAfter;
 };
 exchange(terms('store_item','legacy',2),'stored');
 exchange(terms('retrieve_item','stored',1),'child');
 const activationImports=equipmentImportActivations([original]),source={campaignId:'c',actorId:'a',ownerUserId:'u',controlRevision:'1',activationImports};
 const review={kind:'human_gm_pc_bootstrap_review',role:'human_gm',status:'approved',campaignId:'c',actorId:'a',ownerUserId:'u',controlRevision:'1',snapshotHash:hash(source)};
 const id=equipmentImportReviewKey('a'),receipt={id,kind:'reviewed_pc_equipment_activation_baseline',campaignId:'c',actorId:'a',ownerUserId:'u',source,review,activationHash:hash(activationImports),effectsCommitted:true};
 db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',id,JSON.stringify(receipt));
 ledger=createLimitedEquipmentUse(db);
 for(const item of [...inventory,...stored.map(v=>v.item)])assert.throws(()=>ledger.inspect('c','a','u',ownedItemStackActivation(item)),/effective rest/);
 const input={campaignId:'c',sceneId:'s',restRef:'complete'},state={life:{actorId:'a',ownerUserId:'u'}},rest={id:restReceiptKey(input.restRef),kind:'native_party_rest',campaignId:'c',input,inputHash:hash(input),result:'short',actors:[{actorId:'a',before:state,after:state}],effectsCommitted:true};
 db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',rest.id,JSON.stringify(rest));
 ledger=createLimitedEquipmentUse(db);
 for(const item of [...inventory,...stored.map(v=>v.item)])assert.equal(ledger.inspect('c','a','u',ownedItemStackActivation(item)).used,0);
});

test('Veiled City Authorized Load survives stored weapon review and retrieval without inventing material',async()=>{
 const {validateStorageBaseline}=await import('../../src/v2/rules/storage-baseline.js');
 const {attackMaterial}=await import('../../src/v2/rules/rest-equipment-selection.js');
 const item={...inventoryExchangeCatalog('Lantern Office Sidearm'),id:'sidearm',equipped:false,restSelection:{kind:'attack_material',name:'radiant'}};
 const {page,house,...portable}=item,baseline={importHash:'0'.repeat(64),items:[{item:portable,location:'Vault',locationRef:'vault'}],gold:[]};
 assert.deepEqual(validateStorageBaseline(baseline),baseline);
 const p=planInventoryStorage(terms('retrieve_item','sidearm',1),[],baseline.items,{storageLocation:{name:'Vault',ref:'vault'}});
 assert.deepEqual(p.inventoryAfter[0].restSelection,portable.restSelection);assert.deepEqual(p.storedAfter,[]);
 const inventory=[{...p.inventoryAfter[0],equipped:true}],weapon=sheetWeapons({inventory}).find(w=>w.name===item.name);
 assert.equal(attackMaterial({level:5,inventory},weapon).material,'radiant');
 for(const selection of ['fire','arbitrary'])assert.throws(()=>validateStorageBaseline({...baseline,items:[{...baseline.items[0],item:{...portable,restSelection:{kind:'attack_material',name:selection}}}]}),/Exact printed selected attack material/);
 const other={...inventoryExchangeCatalog('Longsword'),id:'other',equipped:false,restSelection:portable.restSelection};
 const {page:ignored,house:ignoredHouse,...otherPortable}=other;
 assert.throws(()=>validateStorageBaseline({...baseline,items:[{...baseline.items[0],item:otherPortable}]}),/Exact printed selected attack material/);
});
