import test from 'node:test';
import {createHash} from 'node:crypto';
import {createPcBootstrapSource} from '../../src/v2/pc-bootstrap-source.js';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {createWorldKnowledgeAuthority} from '../../src/v2/world-knowledge.js';
import {createCanonicalActorReaders} from '../../src/v2/canonical-actor-readers.js';
import {playerMarkdown} from '../../src/v2/character-export-formats.js';
import {planInventoryExchange,inventoryExchangeCatalog} from '../../src/v2/rules/inventory-exchange.js';
import {ownedItemAttributeDeltas,ownedItemExperienceDeltas,planOwnedItemSelection,applyOwnedItemExperienceDeltas} from '../../src/v2/rules/owned-item-effects.js';
import {planInventoryStorage,assertStorageImportReconciled,resolveStorageLocation} from '../../src/v2/rules/inventory-storage.js';
import {goldHandfuls,planStoredGold} from '../../src/v2/rules/gold-wallet.js';
const zero={handfuls:0,bags:0,chests:0},ten={handfuls:0,bags:1,chests:0};
const terms=(kind,item,quantity,handfuls,subject='Established GM transaction')=>({kind,item,quantity,handfuls,subject});
function seedLots(f,entries){
 const root=f.f,scope=()=>({campaignId:'c',sceneId:'s',revision:'exchange-fixture',complete:true,entities:[{id:'s',name:'Market and quest site',type:'location',status:'active'},{id:'vault',name:'West bank vault',aliases:['Bank safe'],type:'location',status:'active'},...root.root.sceneStore.worldIdentityRows('c').filter(r=>r.kind==='actor').map(({data:a})=>({...a,type:a.kind,name:a.name??a.id}))]});
 const authority=f.options.gmSourceAuthority,gm=authority.authenticate(authority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
 const world=createWorldKnowledgeAuthority({store:root.root.knowledgeStore,sourceAuthority:authority,readScope:scope});
 const refs=new Map(entries.map((entry,i)=>[JSON.stringify(entry),world.propose(gm,{source_ref:gm.id,kind:'observation',claim:'Independently established fixture offer '+i,subject_ref:'s',record:{key:'fixture-exchange-lot-'+i,attributes:{exchange_lot:{...entry,claims:1,actor_ref:null}}}}).knowledge_ref]));
 root.rootOptions.worldScopeReader=scope;
 return entry=>({...entry,...(refs.has(JSON.stringify(entry))?{lot_ref:refs.get(JSON.stringify(entry))}:{})});
}
test('SRD pp. 55, 75-84, 91: source-defined inventory exchanges enforce capacities, identity and gold',()=>{
 const options={itemId:'new'},purchase=planInventoryExchange(terms('purchase','Minor Health Potion',2,3),[],ten,options);
 assert.equal(purchase.delta,-3);assert.equal(goldHandfuls(purchase.afterGold),7);
 assert.deepEqual(purchase.inventoryAfter,[{name:'Minor Health Potion',category:'consumable',id:'new',quantity:2}]);assert.deepEqual(purchase.source,{page:80});
 assert.throws(()=>planInventoryExchange(terms('purchase','Minor Health Potion',1,1),[],zero,options),/Insufficient gold/);
 assert.throws(()=>planInventoryExchange(terms('loot','Minor Health Potion',4,0),purchase.inventoryAfter,ten,{itemId:'other'}),/limit/);
 assert.throws(()=>planInventoryExchange(terms('loot','Made Up Item',1,0),[],ten,options),/printed inventory/);
 const weapon=planInventoryExchange(terms('loot','Service Pistol',1,0),[],undefined,options);
 assert.deepEqual(weapon.inventoryAfter,[{name:'Service Pistol',category:'weapon',tier:1,weapon_slot:'primary',hands:1,trait:'Finesse',range:'Far',damage_die:6,damage_modifier:2,damage_type:'physical',id:'new',equipped:false}]);
 assert.throws(()=>planInventoryExchange(terms('loot','Service Pistol',1,0),[...weapon.inventoryAfter,{...weapon.inventoryAfter[0],id:'other'}],ten,{itemId:'third'}),/weapon slot/);
 const armor=planInventoryExchange(terms('loot','Tactical Vest',1,0),[],ten,options);
 assert.deepEqual(armor.inventoryAfter,[{name:'Tactical Vest',category:'armor',tier:1,id:'new',equipped:false,storage:'stowed',marked_slots:0}]);
 assert.equal(inventoryExchangeCatalog('Glowmoss Mushroom').category,'consumable');
 assert.equal(inventoryExchangeCatalog('Reliquary of the Sightless Saint').page,78);
 assert.throws(()=>planInventoryExchange(terms('sale','new',1,2),[{...weapon.inventoryAfter[0],equipped:true}],ten,options),/available owned/);
 assert.throws(()=>planInventoryExchange(terms('sale','new',1,2),purchase.inventoryAfter,ten,{canSell:()=>false}),/available owned/);
 assert.throws(()=>planInventoryExchange(terms('award',null,0,1),[],{handfuls:9,bags:9,chests:1},options),/capacity/);
 assert.throws(()=>planInventoryExchange(terms('loot','Stride Relic',1,0),[{id:'old',name:'Bolster Relic',category:'item',quantity:1}],ten,options),/one carried relic/);
});
test('SRD pp. 76-77: carried trait relics apply only the new canonical delta',()=>{
 const relic={id:'r',name:'Stride Relic',category:'item',quantity:1};
 assert.deepEqual(ownedItemAttributeDeltas([],[relic]),[{attribute:'agility',amount:1}]);
 assert.deepEqual(ownedItemAttributeDeltas([relic],[relic]),[]);
 assert.deepEqual(ownedItemAttributeDeltas([],[{...relic,storage:'stowed'}]),[]);
 assert.deepEqual(ownedItemAttributeDeltas([relic],[]),[{attribute:'agility',amount:-1}]);
 assert.deepEqual(ownedItemAttributeDeltas([relic],[{id:'b',name:'Bolster Relic',category:'item'}]),[{attribute:'agility',amount:-1},{attribute:'strength',amount:1}]);
 assert.throws(()=>ownedItemAttributeDeltas([],[relic,{id:'other',name:'Honing Relic',category:'item'}]),/one carried relic/);
 assert.throws(()=>ownedItemAttributeDeltas([],[relic,{...relic,id:'r2'}]),/one carried relic/);
});
test('owner-private purchase, sale, loot, award and service share inventory/wallet receipts and replay protection',async t=>{
 const f=await nativeFeatureUseFixture(t),root=f.f,getCharacter=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const c=getCharacter(id);return id==='pc'?{...c,data:{...c.data,traits:{...c.data.traits,Agility:2},inventory:[{id:'cup',name:'Tin Cup',category:'mundane',quantity:2}],stored_gold:[{location:'Bank safe',handfuls:2}],stored_inventory:[{location:'Bank safe',item:{id:'legacy-pendants',name:"Timekeeper's Pendant",category:'item',quantity:3}}],resources:{...c.data.resources,gold:ten}}}:c;};
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>{throw Error('Exchange should not draw dice');};
 const withLot=seedLots(f,[terms('purchase','Minor Health Potion',2,3,'apothecary'),terms('loot','Premium Bedroll',1,0,'quest chest'),terms('award',null,0,2,'completed quest'),terms('loot','Stride Relic',1,0,'completed quest cache')]);
 let source,exchange;
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const option=history[0].toolResults[0].result.operations.find(v=>v.action.kind==='equipment.offer_exchange');
   assert.ok(option);const {reason,...proposal}=option;
   proposal.action.parameters={...exchange,pressure:'calm',declaration:source.text};
   return {toolCalls:[{id:'offer',name:'action_propose',arguments:proposal}]};
  }
  assert.equal(history[1].toolResults[0].result.effects_committed,false);
  assert.equal(history[1].toolResults[0].result.operation,'inventory_exchange_offer');
  return {text:'The established terms are ready for your decision.',materialClaims:[]};
 }};
 f.restart();
 const readSource=createPcBootstrapSource({sceneStore:root.root.sceneStore,characterRepository:root.repository,actionStore:root.root.actionStore,readWorldSnapshot:(c,s)=>root.root.world.readMechanicalSnapshot(c,s)});
 const migration=readSource('c','pc'),review={id:'fixture-reviewed-storage',kind:'human_gm_pc_bootstrap_review',status:'approved',role:'human_gm',principal:'gm',campaignId:'c',actorId:'pc',ownerUserId:'u',controlRevision:migration.controlRevision,snapshotHash:createHash('sha256').update(JSON.stringify(migration)).digest('hex'),sourceRef:'fixture-review',sourceRevision:'1'};
 const priorState=root.root.actionStore.readPcLife('c','pc');assert.equal(root.root.actionStore.initializePcFromReviewedSource('c','pc',{check(){},readSource,inspectReview:()=>review}).kind,'reviewed_pc_storage_baseline');assert.deepEqual(root.root.actionStore.readPcLife('c','pc'),priorState);
 const snapshot=()=>f.options.readActorSnapshot('c','pc').data;
 const offer=async (x,text)=>{
  exchange=withLot(x);source=await f.authoredSource('pc',text);
  const origin=f.options.sourceAuthority.eventForReference(source.id),count=root.sent.length;
  root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});
  await root.root.drain();assert.deepEqual(root.errors,[]);
  const notice=root.sent.slice(count).find(m=>m.components?.some(r=>r.components.some(b=>b.label==='Confirm exchange')));
  assert.ok(notice);return notice;
 };
 const press=async (notice,id,user='u')=>{root.client.emit('interactionCreate',{id,client:root.client,guildId:'c',channelId:'private',user:{id:user,bot:false},message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async payload=>root.replies.push(payload)});await root.root.drain();};
 const purchase=await offer(terms('purchase','Minor Health Potion',2,3,'apothecary'),'I accept the apothecary price of three handfuls for two Minor Health Potions.');
 assert.match(purchase.content,/Buy 2 Minor Health Potion for 3 handfuls/);
 assert.equal(goldHandfuls(snapshot().resources.gold),10);assert.equal(snapshot().inventory.length,1);
 await press(purchase,'wrong-owner','other');assert.equal(root.errors.length,1);root.errors.length=0;
 await press(purchase,'purchase');assert.deepEqual(root.errors,[]);assert.equal(goldHandfuls(snapshot().resources.gold),7);assert.equal(snapshot().inventory.find(v=>v.name==='Minor Health Potion').quantity,2);
 f.restart();await press(purchase,'purchase');assert.deepEqual(root.errors,[]);assert.equal(goldHandfuls(snapshot().resources.gold),7);
 await press(purchase,'purchase-again');assert.equal(root.errors.length,1);root.errors.length=0;assert.equal(goldHandfuls(snapshot().resources.gold),7);
 const sale=await offer(terms('sale','cup',1,2,'market stall'),'I accept the market stall offer of two handfuls for my tin cup.');
 await press(sale,'sale');assert.deepEqual(root.errors,[]);assert.equal(snapshot().inventory.find(v=>v.id==='cup').quantity,1);assert.equal(goldHandfuls(snapshot().resources.gold),9);
 const lootTerms=terms('loot','Premium Bedroll',1,0,'quest chest');
 const loot=await offer(lootTerms,'I take the Premium Bedroll from the opened chest.');
 await press(loot,'loot');assert.deepEqual(root.errors,[]);assert.ok(snapshot().inventory.some(v=>v.name==='Premium Bedroll'));assert.equal(goldHandfuls(snapshot().resources.gold),9);
 f.restart();
 const {lot_ref:worldLotRef,...exchangeTerms}=withLot(lootTerms),readWorld=(c,s)=>root.root.world.readMechanicalSnapshot(c,s);
 assert.throws(()=>root.root.actionStore.previewExchangeLot({campaignId:'c',sceneId:'s',actorId:'pc',worldLotRef,exchange:exchangeTerms},readWorld),/exhausted/);
 assert.throws(()=>root.root.actionStore.previewExchangeLot({campaignId:'c',sceneId:'s',actorId:'pc',exchange:exchangeTerms},readWorld),/independent GM exchange lot/);
 const award=await offer(terms('award',null,0,2,'completed quest'),'I accept the two handfuls reward for the completed quest.');
 await press(award,'award');assert.deepEqual(root.errors,[]);assert.equal(goldHandfuls(snapshot().resources.gold),11);
 const service=await offer(terms('service',null,0,1,'standard inn room'),'I agree to pay one handful for the room.');
 await press(service,'service');assert.deepEqual(root.errors,[]);assert.equal(goldHandfuls(snapshot().resources.gold),10);
 const relic=await offer(terms('loot','Stride Relic',1,0,'completed quest cache'),'I take the Stride Relic from the opened cache.');
 await press(relic,'relic');assert.deepEqual(root.errors,[]);assert.equal(snapshot().traits.Agility,3);
 const r=snapshot().inventory.find(v=>v.name==='Stride Relic');assert.ok(r);
 f.restart();assert.equal(snapshot().traits.Agility,3);
 const sellRelic=await offer(terms('sale',r.id,1,1,'market stall'),'I sell my Stride Relic for one handful.');
 await press(sellRelic,'sell-relic');assert.deepEqual(root.errors,[]);assert.equal(snapshot().traits.Agility,2);assert.equal(goldHandfuls(snapshot().resources.gold),11);
 f.restart();assert.equal(goldHandfuls(snapshot().resources.gold),11);assert.equal(snapshot().traits.Agility,2);assert.equal(snapshot().inventory.find(v=>v.id==='cup').quantity,1);assert.ok(snapshot().inventory.some(v=>v.name==='Premium Bedroll'));
 // SRD p. 84: move carried gold into storage and retrieve the exact balance.
 const deposit=await offer(terms('deposit_gold',null,0,7,'West bank vault'),'I store seven handfuls at West bank vault.');
 assert.match(deposit.content,/Store 7 handfuls of gold at West bank vault/);
 assert.equal(goldHandfuls(snapshot().resources.gold),11);
 await press(deposit,'deposit');assert.deepEqual(root.errors,[]);assert.equal(goldHandfuls(snapshot().resources.gold),4);
 const exported=()=>createCanonicalActorReaders({sceneStore:root.root.sceneStore,actionStore:root.root.actionStore,characterRepository:root.repository}).readCharacterExport('c','pc').data;
 assert.deepEqual(exported().stored_gold,[{location:'West bank vault',locationRef:'vault',handfuls:9}]);assert.equal(snapshot().stored_gold,undefined);
 assert.match(playerMarkdown(exported()),/Stored Gold[\s\S]*West bank vault: 9 handfuls/);
 f.restart();assert.equal(goldHandfuls(snapshot().resources.gold),4);
 const withdraw=await offer(terms('withdraw_gold',null,0,3,'Bank safe'),'I retrieve three handfuls from Bank safe.');
 assert.match(withdraw.content,/Retrieve 3 handfuls of gold from Bank safe/);
 await press(withdraw,'withdraw');assert.deepEqual(root.errors,[]);assert.equal(goldHandfuls(snapshot().resources.gold),7);
 f.restart();await press(withdraw,'withdraw');assert.deepEqual(root.errors,[]);assert.equal(goldHandfuls(snapshot().resources.gold),7);
 const remainder=await offer(terms('withdraw_gold',null,0,4,'West bank vault'),'I retrieve four handfuls from West bank vault.');
 await press(remainder,'withdraw-remainder');assert.deepEqual(root.errors,[]);assert.equal(goldHandfuls(snapshot().resources.gold),11);
 // SRD pp. 55, 76, 80: off-character storage preserves exact equipment and capacity.
 const storePotion=await offer(terms('store_item',snapshot().inventory.find(v=>v.name==='Minor Health Potion').id,1,0,'West bank vault'),'I store one Minor Health Potion at West bank vault.');
 assert.match(storePotion.content,/Store 1 Minor Health Potion at West bank vault/);
 await press(storePotion,'store-potion');assert.deepEqual(root.errors,[]);assert.equal(snapshot().inventory.find(v=>v.name==='Minor Health Potion').quantity,1);
 f.restart();
 // The private action context supplies the exact stored ID; the ID is bound to the receipt.
 const acquiredId=snapshot().inventory.find(v=>v.name==='Minor Health Potion').id;
 const storeAll=await offer(terms('store_item',acquiredId,1,0,'West bank vault'),'I store my remaining Minor Health Potion at West bank vault.');
 await press(storeAll,'store-potion-all');assert.deepEqual(root.errors,[]);assert.equal(snapshot().inventory.some(v=>v.name==='Minor Health Potion'),false);
 assert.equal(exported().stored_inventory.length,3);assert.equal(snapshot().stored_inventory,undefined);assert.match(playerMarkdown(exported()),/Stored Equipment[\s\S]*Minor Health Potion/);
 f.restart();
 const retrieve=await offer(terms('retrieve_item',acquiredId,1,0,'Bank safe'),'I retrieve one Minor Health Potion from Bank safe.');
 assert.match(retrieve.content,/Retrieve 1 Minor Health Potion from Bank safe/);
 await press(retrieve,'retrieve-potion');assert.deepEqual(root.errors,[]);assert.equal(snapshot().inventory.find(v=>v.name==='Minor Health Potion').quantity,1);
 f.restart();await press(retrieve,'retrieve-potion');assert.deepEqual(root.errors,[]);assert.equal(snapshot().inventory.find(v=>v.name==='Minor Health Potion').quantity,1);
 // Reviewed baseline is not replenished after withdrawal, and stack ancestry is persisted.
 const remainingGold=await offer(terms('withdraw_gold',null,0,2,'Bank safe'),'I withdraw the two handfuls already in my legacy vault.');
 await press(remainingGold,'legacy-gold');assert.deepEqual(root.errors,[]);assert.equal(goldHandfuls(snapshot().resources.gold),13);assert.deepEqual(exported().stored_gold,[]);
 const pendant=await offer(terms('retrieve_item','legacy-pendants',1,0,'Bank safe'),"I retrieve one of my three Timekeeper's Pendants from the vault.");
 await press(pendant,'legacy-pendant');assert.deepEqual(root.errors,[]);assert.equal(snapshot().inventory.find(v=>v.name==="Timekeeper's Pendant").quantity,1);
 assert.equal(exported().stored_inventory.find(v=>v.item.id==='legacy-pendants').item.quantity,2);
 f.restart();assert.deepEqual(exported().stored_gold,[]);assert.equal(exported().stored_inventory.find(v=>v.item.id==='legacy-pendants').item.quantity,2);
 assert.deepEqual(getCharacter('pc').data.resources.gold,undefined);
});


test('SRD pp. 76-77: recorded imported trait totals and Honing selection use baseline-relative deltas',()=>{
 const relic={id:'h',name:'Honing Relic',category:'item',quantity:1},data={experiences:[{name:'Investigator',modifier:2},{name:'Athlete',modifier:1}]};
 assert.throws(()=>planOwnedItemSelection([relic],'h','Invented',data),/owned Experience/);
 const plan=planOwnedItemSelection([relic],'h','Investigator',data);
 assert.deepEqual(ownedItemExperienceDeltas([relic],plan.inventoryAfter),[{name:'Investigator',amount:1}]);
 assert.throws(()=>planOwnedItemSelection(plan.inventoryAfter,'h','Athlete',data),/unconfigured/);
 assert.deepEqual(ownedItemExperienceDeltas(plan.inventoryAfter,plan.inventoryAfter),[]);
 assert.deepEqual(ownedItemExperienceDeltas(plan.inventoryAfter,[]),[{name:'Investigator',amount:-1}]);
 const projected=structuredClone(data);applyOwnedItemExperienceDeltas(projected,ownedItemExperienceDeltas([relic],plan.inventoryAfter));assert.equal(projected.experiences[0].modifier,3);
});
test('imported relic sale and Honing selection use existing private inventory receipts and canonical Experience',async t=>{
 const f=await nativeFeatureUseFixture(t),root=f.f,getCharacter=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const c=getCharacter(id);return id==='pc'?{...c,data:{...c.data,traits:{...c.data.traits,Agility:3},experiences:[{name:'Investigator',modifier:2},{name:'Athlete',modifier:1}],inventory:[{id:'imported',name:'Stride Relic',category:'item',quantity:1}],resources:{...c.data.resources,gold:ten}}}:c;};
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>{throw Error('Selection should not draw dice');};
 const withLot=seedLots(f,[terms('loot','Honing Relic',1,0,'cache')]);
 let source,kind,change;
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const option=history[0].toolResults[0].result.operations.find(v=>v.action.kind===kind&&(kind!=='equipment.offer_item_selection'||v.action.parameters.selection==='Investigator'));
   assert.ok(option);const {reason,...proposal}=option;
   proposal.action.parameters={...proposal.action.parameters,...change,pressure:'calm',declaration:source.text};
   return {toolCalls:[{id:'offer',name:'action_propose',arguments:proposal}]};
  }
  assert.equal(history[1].toolResults[0].result.effects_committed,false);
  return {text:'These are your choices.',materialClaims:[]};
 }};
 f.restart();const snapshot=()=>f.options.readActorSnapshot('c','pc').data;
 const offer=async(k,x,text,label)=>{
  kind=k;change=k==='equipment.offer_exchange'?withLot(x):x;source=await f.authoredSource('pc',text);
  const origin=f.options.sourceAuthority.eventForReference(source.id),count=root.sent.length;
  root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:text,webhookId:null,system:false});
  await root.root.drain();assert.deepEqual(root.errors,[]);
  const notice=root.sent.slice(count).find(m=>m.components?.some(r=>r.components.some(b=>b.label===label)));assert.ok(notice);return notice;
 };
 const press=async(notice,id,user='u')=>{root.client.emit('interactionCreate',{id,client:root.client,guildId:'c',channelId:'private',user:{id:user,bot:false},message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async p=>root.replies.push(p)});await root.root.drain();};
 assert.equal(snapshot().traits.Agility,3);
 const sell=await offer('equipment.offer_exchange',terms('sale','imported',1,1,'market'),'I sell the Stride Relic for one handful.','Confirm exchange');
 await press(sell,'sell-imported');assert.deepEqual(root.errors,[]);assert.equal(snapshot().traits.Agility,2);assert.equal(goldHandfuls(snapshot().resources.gold),11);
 const loot=await offer('equipment.offer_exchange',terms('loot','Honing Relic',1,0,'cache'),'I take the Honing Relic from the cache.','Confirm exchange');
 await press(loot,'loot-honing');assert.deepEqual(root.errors,[]);assert.equal(snapshot().experiences[0].modifier,2);
 const select=await offer('equipment.offer_item_selection',{},'I choose Investigator for my Honing Relic.','Confirm selection');
 assert.match(select.content,/Choose Investigator for Honing Relic/);
 await press(select,'wrong-owner','other');assert.equal(root.errors.length,1);root.errors.length=0;assert.equal(snapshot().experiences[0].modifier,2);
 await press(select,'select-honing');assert.deepEqual(root.errors,[]);assert.equal(snapshot().experiences[0].modifier,3);assert.equal(snapshot().experiences[1].modifier,1);
 f.restart();await press(select,'select-honing');assert.deepEqual(root.errors,[]);assert.equal(snapshot().experiences[0].modifier,3);
 const relic=snapshot().inventory.find(v=>v.name==='Honing Relic');assert.deepEqual(relic.effectSelection,{kind:'experience',name:'Investigator'});
 const resale=await offer('equipment.offer_exchange',terms('sale',relic.id,1,1,'market'),'I sell the Honing Relic for a handful.','Confirm exchange');
 await press(resale,'sell-honing');assert.deepEqual(root.errors,[]);assert.equal(snapshot().experiences[0].modifier,2);assert.equal(snapshot().traits.Agility,2);
 f.restart();assert.equal(snapshot().experiences[0].modifier,2);
});


test('Veiled City Modern Equipment field gear uses the exact catalog and ordinary acquisition',()=>{
 const names=['Black Salt Ampoule','Silver Nitrate Spray','Cold-Iron Nails','Emergency Ward Strip','Ghost Battery','Burner Phone','Red Thread Kit',"Mourner's Candle",'Veil Chalk','Glass Market Scrip','Mnemonic Gum','Static Coin'];
 for(const name of names){const entry=inventoryExchangeCatalog(name);assert.equal(entry.house,'content/PLAYER/MODERN_EQUIPMENT.md');const result=planInventoryExchange(terms('loot',name,1,0),[],zero,{itemId:'new'});assert.equal(result.inventoryAfter[0].name,name);assert.equal(result.inventoryAfter[0].category,entry.category);assert.equal(result.source.house,entry.house);}
 assert.throws(()=>planInventoryExchange(terms('loot','Black Salt Ampoule',6,0),[],zero,{itemId:'new'}),/limit/);
});

test('SRD p. 84: stored gold is conserved and rejects shortages',()=>{
 assert.deepEqual(planStoredGold(190,'deposit_gold',19),{before:190,after:209});
 assert.deepEqual(planStoredGold(209,'withdraw_gold',19),{before:209,after:190});
 assert.throws(()=>planStoredGold(0,'withdraw_gold',1),/Insufficient stored gold/);
 assert.throws(()=>planStoredGold(1,'deposit_gold',0),/Exact stored gold/);
 assert.throws(()=>planStoredGold(1,'award',1),/Exact stored gold/);
 assert.throws(()=>planInventoryExchange(terms('withdraw_gold',null,0,2),[],{handfuls:9,bags:9,chests:1}),/capacity/);
 assert.throws(()=>planInventoryExchange(terms('deposit_gold',null,0,2),[],zero),/Insufficient gold/);
});

test('SRD pp. 55, 76, 80: storage keeps item identity and enforces carried capacities on retrieval',()=>{
 const potion={id:'p',name:'Minor Health Potion',category:'consumable',quantity:2},loc='Vault';
 const deposited=planInventoryStorage(terms('store_item','p',1,0,loc),[potion],[],{itemId:'split'});
 assert.deepEqual(deposited.inventoryAfter,[{...potion,quantity:1}]);assert.deepEqual(deposited.storedAfter,[{location:loc,item:{...potion,id:'split',quantity:1}}]);
 assert.throws(()=>planInventoryStorage(terms('retrieve_item','split',1,0,'Wrong vault'),deposited.inventoryAfter,deposited.storedAfter),/available item/);
 assert.throws(()=>planInventoryStorage(terms('retrieve_item','split',1,0,loc),[{...potion,quantity:5}],deposited.storedAfter),/consumable limit/);
 const returned=planInventoryStorage(terms('retrieve_item','split',1,0,loc),deposited.inventoryAfter,deposited.storedAfter);
 assert.deepEqual(returned.storedAfter,[]);assert.equal(returned.inventoryAfter.reduce((n,v)=>n+v.quantity,0),2);
 assert.throws(()=>planInventoryStorage(terms('store_item','p',1,0,loc),[potion],[],{itemId:'split',canStore:()=>false}),/available item/);
 const relic={id:'r',name:'Stride Relic',category:'item'},other={id:'r2',name:'Bolster Relic',category:'item'};
 const storedRelic=planInventoryStorage(terms('store_item','r',1,0,loc),[relic],[]);
 assert.deepEqual(ownedItemAttributeDeltas([relic],storedRelic.inventoryAfter),[{attribute:'agility',amount:-1}]);
 assert.throws(()=>planInventoryStorage(terms('retrieve_item','r',1,0,loc),[other],storedRelic.storedAfter),/one carried relic/);
 const armor={id:'a',name:'Tactical Vest',category:'armor',tier:1,equipped:false,storage:'stowed',marked_slots:1};
 const storedArmor=planInventoryStorage(terms('store_item','a',1,0,loc),[armor],[]);
 assert.deepEqual(planInventoryStorage(terms('retrieve_item','a',1,0,loc),[],storedArmor.storedAfter).inventoryAfter,[armor]);
 assert.throws(()=>planInventoryStorage(terms('store_item','a',1,0,loc),[{...armor,equipped:true}],[]),/available item/);
});

test('populated or malformed legacy storage cannot silently become an empty native balance',()=>{
 assert.doesNotThrow(()=>assertStorageImportReconciled({stored_inventory:[],stored_gold:[]}));
 assert.doesNotThrow(()=>assertStorageImportReconciled({}));
 for(const data of [{stored_inventory:[{location:'vault',item:{id:'p'}}]},{stored_gold:[{location:'vault',handfuls:2}]},{stored_gold:5}])
  assert.throws(()=>assertStorageImportReconciled(data),/reviewed native reconciliation/);
});
test('storage resolves stable identity and rejects an unknown, ambiguous or retired location',()=>{
 const input={campaignId:'c',sceneId:'s',exchange:terms('deposit_gold',null,0,1,'Bank safe')};
 const entity={id:'vault',type:'location',status:'active',humanControlled:false,name:'West bank vault',aliases:['Bank safe']};
 const w={campaignId:'c',sceneId:'s',complete:true,entities:[entity]};
 assert.deepEqual(resolveStorageLocation(input,()=>w),{ref:'vault',name:'West bank vault',aliases:['Bank safe']});
 assert.throws(()=>resolveStorageLocation(input,()=>({...w,entities:[]})),/unambiguous/);
 assert.throws(()=>resolveStorageLocation(input,()=>({...w,entities:[entity,{...entity,id:'vault2'}]})),/unambiguous/);
 assert.throws(()=>resolveStorageLocation(input,()=>({...w,entities:[{...entity,status:'closed'}]})),/unambiguous/);
});

import {armorProfile,armorStats,armorAttackStress} from '../../src/v2/rules/srd-armor-profiles.js';
test('SRD p.74 Burning acquisition qualifies exact equipped source and actual Melee range',()=>{
 const loot=planInventoryExchange(terms('loot','Emberwoven Armor',1,0),[],ten,{itemId:'ember'});
 assert.deepEqual(loot.source,{page:74});
 const [stowed]=loot.inventoryAfter;
 assert.equal(stowed.equipped,false);assert.equal(stowed.tier,4);
 const equipped={...stowed,equipped:true};delete equipped.storage;delete equipped.marked_slots;
 const profile=armorProfile(equipped),stats=armorStats(profile,8);
 assert.deepEqual(stats,{thresholds:{major:21,severe:44},slots:6});
 const sheet={level:8,thresholds:stats.thresholds,resources:{armor:{current:6,max:6}},inventory:[equipped]};
 assert.equal(armorAttackStress(sheet,'Melee').amount,1);
 assert.equal(armorAttackStress(sheet,'Very Close'),null);
 assert.equal(armorAttackStress({...sheet,inventory:[stowed]},'Melee'),null);
 assert.throws(()=>armorAttackStress({...sheet,inventory:[equipped,equipped]},'Melee'));
 assert.throws(()=>armorAttackStress({...sheet,level:7},'Melee'));
});

import {armorHpMarkStress} from '../../src/v2/rules/srd-armor-profiles.js';
test('SRD p.74 Accursed catalog acquisition uses exact equipped source and level',()=>{
 const loot=planInventoryExchange(terms('loot','Circle-Forged Dreadplate',1,0),[],ten,{itemId:'dreadplate'});assert.deepEqual(loot.source,{page:74});
 const [stowed]=loot.inventoryAfter;assert.equal(stowed.equipped,false);assert.equal(stowed.tier,4);
 const equipped={...stowed,equipped:true};delete equipped.storage;delete equipped.marked_slots;
 const profile=armorProfile(equipped),stats=armorStats(profile,8);assert.deepEqual(stats,{thresholds:{major:22,severe:46},slots:6});
 const sheet={level:8,thresholds:stats.thresholds,resources:{armor:{current:6,max:6}},inventory:[equipped]};
 assert.equal(armorHpMarkStress(sheet).amount,true);assert.equal(armorHpMarkStress({...sheet,inventory:[stowed]}),null);
 assert.throws(()=>armorHpMarkStress({...sheet,inventory:[equipped,equipped]}));assert.throws(()=>armorHpMarkStress({...sheet,level:7}));
});

import {nativeStaticArmorDefense,armorAttackDefense} from '../../src/v2/rules/srd-armor-profiles.js';
test('SRD pp.73-74 Armor mark effects qualify ordinary acquisition and exact equipped source',()=>{
 for(const [name,page,level,type] of [['Runes of Fortification',73,5,'stress'],['Godbound Laminar',74,8,'hope']]){
  const loot=planInventoryExchange(terms('loot',name,1,0),[],ten,{itemId:'mark-armor'});assert.deepEqual(loot.source,{page});
  const [stowed]=loot.inventoryAfter;assert.equal(stowed.equipped,false);
  const equipped={...stowed,equipped:true};delete equipped.storage;delete equipped.marked_slots;
  const stats=armorStats(armorProfile(equipped),level),weapon={...inventoryExchangeCatalog('Buckler'),id:'buckler',equipped:true};
  const sheet={level,thresholds:stats.thresholds,resources:{armor:{current:0,max:stats.slots}},inventory:[equipped,weapon]};
  assert.match(nativeStaticArmorDefense(sheet,'physical').defenses.sourceRef,new RegExp('^armor:armor-mark-'+type+':'));
  assert.equal(armorAttackDefense(sheet).itemId,'buckler');
  assert.equal(nativeStaticArmorDefense({...sheet,inventory:[stowed,weapon]},'physical'),null);
  assert.throws(()=>nativeStaticArmorDefense({...sheet,inventory:[equipped,equipped,weapon]},'physical'));
  assert.throws(()=>nativeStaticArmorDefense({...sheet,level:level-1},'physical'));
 }
});

import {armorPaidSpellcastOdds} from '../../src/v2/rules/srd-armor-profiles.js';
test('SRD p.73 Stellar catalog acquisition uses exact equipped source and level',()=>{
 const loot=planInventoryExchange(terms('loot','Astral Raiment',1,0),[],ten,{itemId:'stellar'});assert.deepEqual(loot.source,{page:73});
 const [stowed]=loot.inventoryAfter;assert.equal(stowed.equipped,false);
 const equipped={...stowed,equipped:true};delete equipped.storage;delete equipped.marked_slots;
 const stats=armorStats(armorProfile(equipped),5),sheet={level:5,thresholds:stats.thresholds,resources:{armor:{current:0,max:stats.slots}},inventory:[equipped]};
 assert.deepEqual(stats,{thresholds:{major:16,severe:32},slots:5});
 const proof=armorPaidSpellcastOdds(sheet);assert.equal(proof.feature,'Stellar');assert.equal(proof.cost,1);assert.equal(proof.kind,'advantage');
 assert.equal(armorPaidSpellcastOdds({...sheet,inventory:[stowed]}),null);
 assert.throws(()=>armorPaidSpellcastOdds({...sheet,inventory:[equipped,equipped]}));
 assert.throws(()=>armorPaidSpellcastOdds({...sheet,level:4}));
});
