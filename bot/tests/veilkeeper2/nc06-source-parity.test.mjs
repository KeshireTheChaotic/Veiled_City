import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {fixtureDefinitions,inventoryInstance,installInventory} from './helpers/nc06-source-fixtures.mjs';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {sheetWeapons,weaponAttackTraitOptions} from '../../src/v2/rules/pc-attack.js';
import {planEquipmentAttachment} from '../../src/v2/rules/equipment-attachment.js';

test('NC6 fixture sources pin printed Quick, Health Potion and Entangling without admitting fixture-only identities',()=>{
 const definitions=fixtureDefinitions();
 assert.equal(new Set(definitions.map(d=>d.id)).size,3);
 for(const d of definitions){
  assert.equal(d.fixtureOnly,true);
  assert.match(d.source.rowHash,/^[a-f0-9]{64}$/);
  assert.match(d.source.catalogHash,/^[a-f0-9]{64}$/);
  assert.equal(inventoryExchangeCatalog(d.name),null);
 }
});

async function discover(t,items){
 const f=await nativeFeatureUseFixture(t,{initialRange:'Melee',
  additionalNpcs:[{actorId:'second',profileRef:'adversary:pale-court-fixer'}],
  pairwiseRanges:[{first:'pc',second:'second',band:'Melee'}]});
 const second=f.observeTarget('second');
 installInventory(f,items);
 const source=await f.authoredSource('pc','I attack both figures if my equipment permits it.');
 const before=f.rules.readPcLife('c','pc');
 const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const options=authority.context(source).operations;
 assert.deepEqual(f.rules.readPcLife('c','pc'),before);
 assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);
 assert.doesNotMatch(JSON.stringify(options),/PRIVATE_NPC_CANARY|PRIVATE_NPC_second/);
 return {f,source,second,options};
}
function extraTargetOptions(options,name){
 return options.filter(({action:a})=>a.kind==='attack.npc'&&a.parameters.weapon===name&&
  (a.parameters.additional_target||a.parameters.additional_targets?.length||a.parameters.secondary==='subset'));
}

test('NC6 printed Quick discovery is eligible but a renamed unadmitted copy receives no Quick option',async t=>{
 const [quick]=fixtureDefinitions();
 const valid=inventoryInstance(quick);
 const {options}=await discover(t,[valid]);
 assert.ok(extraTargetOptions(options,valid.name).length,'positive printed control');
 const renamed=inventoryInstance(quick,{renamed:true});
 const other=await discover(t,[renamed]);
 assert.equal(extraTargetOptions(other.options,renamed.name).length,0);
});

test('NC6 source authority: imported Katana burden mismatch cannot grant Quick',async t=>{
 const [quick]=fixtureDefinitions();
 // Same printed name and damage, but mismatched burden; exercise imported IDs,
 // not just acquired:* items which already take the exact-source guard.
 const forged=inventoryInstance(quick,{id:'imported:katana',hands:1});
 const {options}=await discover(t,[forged]);
 assert.equal(extraTargetOptions(options,forged.name).length,0,
  'reviewed ownership does not authorize a forged printed profile');
});

test('NC6 Entangling discovery requires the actual secondary source rather than its copied feature text',async t=>{
 const [, ,entangling]=fixtureDefinitions();
 const dagger={...inventoryExchangeCatalog('Dagger'),id:'nc06-dagger',equipped:true};
 const optionsFor=async wire=>(await discover(t,[dagger,wire])).options.filter(({action:a})=>
  a.kind==='attack.npc'&&a.parameters.weapon==='Dagger'&&a.parameters.success_condition==='Vulnerable');
 assert.ok((await optionsFor(inventoryInstance(entangling))).length,'positive printed control');
 assert.equal((await optionsFor(inventoryInstance(entangling,{renamed:true}))).length,0);
});

// SRD 2.0 pp.80-81. Reuse one registered owner fixture for missing printed
// recovery variants; Major Health and Stamina already have registered controls.
for(const [name,resource,bonus,face,hpMarked,stressMarked,number,page] of [
 ['Health Potion','hp',1,4,2,3,'19',80],
 ['Minor Health Potion','hp',0,1,5,5,'07',80],
 ['Minor Stamina Potion','stress',0,1,5,5,'08',80],
 ['Major Stamina Potion','stress',2,1,5,5,'44',81]
])test('NC6 '+name+' fixed-input registered recovery has private owner control and durable replay',async t=>{
 const {readFileSync}=await import('node:fs');
 const expression='1d4'+(bonus?'+'+bonus:''),label=resource==='hp'?'HP':'Stress';
 const text=readFileSync(new URL('../../../content/SRD/24-consumables-and-gold.md',import.meta.url),'utf8');
 const row=text.split(/\r?\n/).find(line=>line.startsWith('|'+number+'|'));
 assert.ok(row);assert.ok(row.replaceAll('**','').replaceAll('<br>',' ').includes('|'+name+'|Clear '+expression+' '+label+'.|'));
 assert.equal(Number([...text.slice(0,text.indexOf(row)).matchAll(/<!-- SRD page (\d+) -->/g)].at(-1)?.[1]),page);
 const [,recovery]=fixtureDefinitions();
 const f=await nativeFeatureUseFixture(t,{hpMarked,stressMarked,hope:3});
 const root=f.f,profile=inventoryExchangeCatalog(name);
 assert.equal(profile?.page,page);
 const printed={...profile,id:'printed',quantity:2},
  renamed={...profile,id:'unadmitted',name:recovery.name,quantity:1};
 installInventory(f,[printed,renamed]);
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 const draws=[];
 root.rootOptions.nativeFeatureRollsEnabled=true;
 root.rootOptions.rng=sides=>{assert.equal(sides,4);draws.push(sides);return face;};
 const source=await f.authoredSource('pc','I drink my '+name+'.');
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const choices=history[0].toolResults[0].result.operations.filter(v=>v.action.kind==='equipment.offer_consume');
   assert.ok(choices.every(v=>v.action.parameters.item!=='unadmitted'));
   const {reason,...proposal}=choices.find(v=>v.action.parameters.item==='printed');
   proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:source.text};
   return {toolCalls:[{id:'offer',name:'action_propose',arguments:proposal}]};
  }
  assert.equal(history[1].toolResults[0].result.effects_committed,false);
  return {text:'The vial remains in your hand.',materialClaims:[]};
 }};
 f.restart();
 const state=()=>f.rules.readPcLife('c','pc');
 const inventory=()=>f.options.readActorSnapshot('c','pc').data.inventory;
 const before=structuredClone(state()),initialInventory=structuredClone(inventory());
 const origin=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',
  author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});
 await root.root.drain();assert.deepEqual(root.errors,[]);
 const notice=root.sent.find(m=>m.content?.startsWith('Use one '+name+'?'));
 assert.ok(notice);assert.equal(notice.channelId,'private');
 assert.ok(notice.content.includes('Roll '+expression+' to clear '+label));
 assert.deepEqual(draws,[]);assert.deepEqual(state(),before);assert.deepEqual(inventory(),initialInventory);
 function click(user,id){root.client.emit('interactionCreate',{id,client:root.client,guildId:'c',channelId:'private',
  user:{id:user,bot:false},message:notice,customId:notice.components[0].components[0].custom_id,
  isButton:()=>true,deferReply:async()=>{},editReply:async payload=>root.replies.push(payload)});}
 click('other','nc06-rejected');await root.root.drain();
 assert.equal(root.errors.length,1);root.errors.length=0;
 assert.deepEqual(draws,[]);assert.deepEqual(state(),before);assert.deepEqual(inventory(),initialInventory);
 click('u','nc06-recovery');await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.deepEqual(draws,[4]);
 assert.equal(state().defenses.hp.current,resource==='hp'?Math.max(0,hpMarked-face-bonus):hpMarked);
 assert.equal(state().life.stress.current,resource==='stress'?Math.max(0,stressMarked-face-bonus):stressMarked);
 assert.deepEqual(state().defenses.armorSlots,before.defenses.armorSlots);assert.deepEqual(state().hope,before.hope);
 assert.equal(inventory().find(v=>v.id==='printed').quantity,1);
 assert.equal(inventory().find(v=>v.id==='unadmitted').quantity,1);
 const after=structuredClone(state()),afterInventory=structuredClone(inventory());
 f.restart();click('u','nc06-recovery');await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.deepEqual(draws,[4]);assert.deepEqual(state(),after);assert.deepEqual(inventory(),afterInventory);
});

test('NC6 known-source contradictions fail at discovery and direct preparation; valid legacy omissions still qualify',async t=>{
 const [quick]=fixtureDefinitions();
 const printed=inventoryInstance(quick,{id:'imported:katana'});
 const items=[printed];
 const {f,source,options}=await discover(t,items);
 const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const proposal=extraTargetOptions(options,printed.name).find(v=>v.action.parameters.additional_target&&!v.action.parameters.thrown);
 assert.ok(proposal);
 const {reason,...input}=proposal;
 const decision=()=>({decision:'roll',declaration:source.text,trait:'Agility',difficulty:10,stakes:'Resolve the attack against both creatures.'});
 const before=f.rules.readPcLife('c','pc');
 const mutations=[
  {category:'armor'},{tier:2},{hands:1},{weapon_slot:'secondary'},{trait:'Finesse'},
  {range:'Close'},{damage_die:8},{damage_modifier:4},{damage_type:'magic'},
  {features:['Quick','Reliable']},{feature:'Reliable: +1 to attack rolls'}
 ];
 for(const id of ['imported:katana','acquired:katana']){
  for(const change of mutations){
   items[0]={...printed,id,...change};
   assert.equal(extraTargetOptions(authority.context(source).operations,printed.name).length,0,JSON.stringify({id,change}));
   assert.throws(()=>authority.prepareRolled(source,structuredClone(input),decision()),/Current visible target and sheet weapon required/);
   assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);
   assert.deepEqual(f.rules.readPcLife('c','pc'),before);
  }
 }
 items[0]={...printed};
 for(const key of ['category','tier','hands','weapon_slot','features','feature'])delete items[0][key];
 assert.ok(extraTargetOptions(authority.context(source).operations,printed.name).length,'historical omitted metadata remains compatible');
 for(const mutation of [
  p=>{p.actor_ref='other';},
  p=>{p.action.parameters.target_ref='target:unseen';},
  p=>{p.action.parameters.additional_target=p.action.parameters.target_ref;}
 ]){
  const invalid=structuredClone(input);mutation(invalid);
  assert.throws(()=>authority.prepareRolled(source,invalid,decision()),/Current owner rolled action|Current visible target|Distinct visible paid attack target/);
  assert.equal(f.rules.readNativeOwnerActionRollPlan('c',source.id),null);
  assert.deepEqual(f.rules.readPcLife('c','pc'),before);
 }
 const result=authority.prepareRolled(source,structuredClone(input),decision());
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);
 assert.ok(result);assert.ok(plan);assert.match(plan.input.stakes,/marks 1 Stress \(Quick\)/);
 assert.equal(f.rules.rolls.readRequest('c',plan.prospectiveRequest.id),null);
 assert.deepEqual(f.rules.readPcLife('c','pc'),before);
 // The prepared request is not a capability to ignore later source/instance changes.
 items[0]={...printed,hands:1};
 assert.throws(()=>f.rules.previewPcAttack(plan.input.effect.request,f.options),/Exact sheet weapon required/);
 assert.deepEqual(f.rules.readPcLife('c','pc'),before);
});

for(const [mode,label] of [['settle','settles exact owner cost, shared damage and durable replay'],['revoked','rejects changed source after private notice and restart'],['partial','preserves separate ordinary NPC difficulties and receipts'],['duplicate','rejects duplicate owned item identity after private notice']])test('NC6 historical Quick import '+label,async t=>{
 const [quick]=fixtureDefinitions();
 const old=inventoryInstance(quick,{id:'imported:legacy-katana'});
 for(const key of ['category','tier','hands','weapon_slot','features','feature'])delete old[key];
 const f=await nativeFeatureUseFixture(t,{initialRange:'Melee',profileRef:'adversary:pale-court-fixer',
  additionalNpcs:[{actorId:'second',profileRef:mode==='partial'?'adversary:pale-court-elder':'adversary:pale-court-fixer'}],
  pairwiseRanges:[{first:'pc',second:'second',band:'Melee'}]});
 const root=f.f,second=f.observeTarget('second');
 const items=[old]; installInventory(f,items);
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const source=await f.authoredSource('pc','I mark one Stress to use Quick with my Katana against both guards.');
 const draws=[],faces=mode==='partial'?[[12,10],[12,4],[10,4]]:[[12,12],[12,5],[10,4]];
 root.rootOptions.nativeFeatureRollsEnabled=true;
 root.rootOptions.clock=()=>30000;
 root.rootOptions.rng=sides=>{
  const next=faces[draws.length];assert.ok(next,'no unexpected entropy');assert.equal(sides,next[0]);
  if(!draws.length)assert.equal(f.rules.readPcLife('c','pc').life.stress.current,1);
  draws.push([sides,next[1]]);return next[1];
 };
 root.rootOptions.provider={async generate({context:c}){
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='native_intent_adjudication'){
   const option=c.options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon==='Katana'&&
    v.parameters.additional_target===second.targetRef&&!v.parameters.thrown);
   assert.ok(option);
   return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,
    distance:null,bands:[],trait:'Agility',difficulty:10,stakes:'Strike both guards.'})};
  }
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='post_roll_gm_move')return {text:JSON.stringify({move:c.options.includes('fiction_only')?'fiction_only':c.options[0]})};
  return {text:'The guards brace at the doorway.',materialClaims:[]};
 }};
 f.restart();
 const origin=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},
  content:source.text,webhookId:null,system:false});
 await root.root.drain();assert.deepEqual(root.errors,[]);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id),q=plan.prospectiveRequest.id;
 const notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));
 assert.ok(notice);assert.equal(notice.channelId,'private');notice.createdTimestamp=10000;
 const before=f.rules.readPcLife('c','pc');
 assert.equal(before.life.stress.current,0);assert.deepEqual(draws,[]);
 const interaction={id:'nc06-legacy-quick',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},
  message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,
  deferReply:async()=>{},editReply:async payload=>root.replies.push(payload)};
 if(mode==='revoked'||mode==='duplicate'){
  const state=()=>({life:f.rules.readPcLife('c','pc'),attack:f.rules.readPcAttack('c',q),cost:f.rules.readPcAttackCost('c',q),
   settlement:f.rules.readActionRollSettlement('c',q),result:f.rules.rolls.readResultForRequest('c',q),
   targets:['npc','second'].map(id=>f.rules.inspectEncounterNpc('c','s',id,f.options).hp)});
  const initial=structuredClone(state());
  root.client.emit('interactionCreate',{...interaction,id:'nc06-wrong-owner',user:{id:'other',bot:false}});
  await root.root.drain();assert.equal(root.errors.length,1);root.errors.length=0;
  assert.deepEqual(draws,[]);assert.deepEqual(state(),initial);
  if(mode==='duplicate')items.push({...old,equipped:false});else items[0]={...old,hands:1};
  f.restart();
  root.client.emit('interactionCreate',interaction);await root.root.drain();
  assert.deepEqual(draws,[],'source revocation must precede all entropy');
  assert.deepEqual(state(),initial,'revoked source must not spend Stress or commit damage');
  const heldErrors=root.errors.length;const replies=root.replies.map(v=>v.content??'').join('\n');
  assert.ok(heldErrors||/held|reconcil|stale|changed|obsolete|fresh/i.test(replies),'owner receives a hold or fresh-action result');
  root.errors.length=0;f.restart();root.client.emit('interactionCreate',interaction);await root.root.drain();
  assert.deepEqual(draws,[]);assert.deepEqual(state(),initial);
  return;
 }
 root.client.emit('interactionCreate',interaction);await root.root.drain();assert.deepEqual(root.errors,[]);
 const receipt=f.rules.readPcAttack('c',q),cost=f.rules.readPcAttackCost('c',q),settlement=f.rules.readActionRollSettlement('c',q);
 assert.ok(receipt);assert.ok(settlement);assert.equal(cost.feature,'Quick');
 assert.deepEqual(draws,faces);assert.deepEqual(receipt.targets.map(v=>v.appliedDamage),mode==='partial'?[7,0]:[7,7]);
 assert.deepEqual(receipt.targets.map(v=>v.hit),mode==='partial'?[true,false]:[true,true]);
 const state=()=>({life:f.rules.readPcLife('c','pc'),attack:f.rules.readPcAttack('c',q),cost:f.rules.readPcAttackCost('c',q),
  settlement:f.rules.readActionRollSettlement('c',q),targets:['npc','second'].map(id=>f.rules.inspectEncounterNpc('c','s',id,f.options).hp)});
 const after=structuredClone(state());assert.equal(after.life.life.stress.current,1);
 f.restart();root.client.emit('interactionCreate',interaction);await root.root.drain();
 assert.deepEqual(root.errors,[]);assert.deepEqual(draws,faces);assert.deepEqual(state(),after);
});

test('NC6 packaged Quick adapter rejects malformed descriptor and source variants in isolated copies',async t=>{
 const {mkdtempSync,mkdirSync,copyFileSync,readFileSync,writeFileSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join,dirname}=await import('node:path');
 const {pathToFileURL,fileURLToPath}=await import('node:url');
 const {createHash}=await import('node:crypto');
 const root=fileURLToPath(new URL('../../../',import.meta.url));
 const work=mkdtempSync(join(tmpdir(),'nc06-descriptor-'));
 t.after(()=>rmSync(work,{recursive:true,force:true}));
 const registry='bot/src/frameworks/daggerheart/native-feature-operations.json',
  source='content/SRD/20-equipment-and-weapons.md',
  adapter='bot/src/v2/rules/srd-quick-weapon-profiles.js';
 const files=[registry,source,adapter,'bot/src/v2/rules/inventory-catalog.js',
  'bot/src/v2/rules/srd-inventory-catalog.json','bot/src/frameworks/daggerheart/feature-operation-descriptors.js',
  'bot/src/frameworks/daggerheart/feature-operation-plans.js','bot/src/frameworks/daggerheart/native-failure.js',
  'bot/src/kernel/arbitration-failure.js'];
 const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
 const [quick]=fixtureDefinitions(),item=inventoryInstance(quick);
 const weapon={name:item.name,trait:item.trait,range:item.range,damage:'d10+3',damageType:item.damage_type,
  itemHash:hash(item),features:['Quick']};
 const variants=[
  ['unchanged source',()=>{},true],
  ['wrong edition',d=>{d.source.edition='unknown';}],
  ['wrong page',d=>{d.source.ref=d.source.ref.replace('56','57');}],
  ['wrong row hash',d=>{d.source.hash='0'.repeat(64);}],
  ['wrong profile hash',d=>{d.itemHash='0'.repeat(64);}],
  ['unsupported operator',d=>{d.descriptors[0].kind='arbitrary_patch';}],
  ['wrong resource',d=>{d.descriptors[0].cost.resource='hope';}],
  ['negative amount',d=>{d.descriptors[0].cost.amount=-1;}],
  ['extra target count',d=>{d.descriptors[0].maximumExtraTargets=2;}],
  ['forged range',d=>{d.descriptors[0].range='Far';}],
  ['unknown operator field',d=>{d.descriptors[0].arbitrary=true;}],
  ['duplicate operation',d=>{d.descriptors.push(structuredClone(d.descriptors[0]));}],
  ['duplicate identity',(d,r)=>{r.equipment.definitions['nc06:duplicate']=structuredClone(d);}],
  ['missing descriptor',d=>{d.descriptors=[];}],
  ['changed printed source',()=>{},false,true]
 ];
 for(let i=0;i<variants.length;i++){
  const [label,mutate,accepted=false,changeSource]=variants[i],dir=join(work,String(i));
  for(const file of files){
   const dest=join(dir,file);mkdirSync(dirname(dest),{recursive:true});copyFileSync(join(root,file),dest);
  }
  // Fresh real module graph per case. No production file changes, no mock validator,
  // and no positive synthetic admission inferred from an altered registry.
  writeFileSync(join(dir,'package.json'),'{"type":"module"}');
  const data=JSON.parse(readFileSync(join(dir,registry),'utf8'));
  const d=Object.values(data.equipment.definitions).find(v=>v.name==='Katana');
  assert.ok(d);mutate(d,data);writeFileSync(join(dir,registry),JSON.stringify(data));
  if(changeSource){
   const original=readFileSync(join(dir,source),'utf8');
   const changed=original.replace(/^\|\*\*Katana\*\*\|.*$/m,line=>line.replace('mark a<br>Stress','spend a<br>Hope'));
   assert.ok(changed!==original,"source mutation must change the printed row");
   writeFileSync(join(dir,source),changed);
  }
  const {hasQuick}=await import(pathToFileURL(join(dir,adapter)).href);
  assert.equal(hasQuick(weapon,{inventory:[item]}),accepted,label);
 }
});

// NC6 source-parity family: SRD 2.0 p. 77 trait gems (P0-02-M.04.153-158).
// Printed effect: "attach this gem to a weapon, allowing you to use your <Trait>
// when making an attack with that weapon." Exercises the registered
// conversational attach offer, private owner confirmation and a fixed-dice
// attack whose hit depends on the gem trait (printed weapon trait would miss).
const gemRows=[
 ['P0-02-M.04.153','Gem of Alacrity','Agility','Battleaxe'],
 ['P0-02-M.04.154','Gem of Might','Strength','Longsword'],
 ['P0-02-M.04.155','Gem of Precision','Finesse','Longsword'],
 ['P0-02-M.04.156','Gem of Insight','Instinct','Longsword'],
 ['P0-02-M.04.157','Gem of Audacity','Presence','Longsword'],
 ['P0-02-M.04.158','Gem of Sagacity','Knowledge','Longsword']
];
const allTraits=['Agility','Strength','Finesse','Instinct','Presence','Knowledge'];
const quietPurposes=context=>{
 if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
 if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
 if(context.purpose==='native_environmental_equipment')return {text:'{"events":[],"applications":[]}'};
 if(context.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
 if(context.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
 if(context.purpose==='post_roll_gm_move')return {text:'{"move":"fiction_only"}'};
 return null;
};
async function gemFixture(t,{weaponName,inventory,traits}){
 const f=await nativeFeatureUseFixture(t,{initialRange:'Melee'}),root=f.f,old=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=old(id);if(id==='pc')pc.data={...pc.data,inventory,proficiency:1,traits};return pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const state={phase:'attach',draws:0,faces:[],source:null,attackTrait:null,attach:null};
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;
 root.rootOptions.rng=()=>{if(state.phase!=='attack')throw Error('No dice outside the attack roll');return state.faces[state.draws++];};
 root.rootOptions.provider={async generate({context,history}){
  if(state.phase==='attack'&&context.purpose==='native_intent_adjudication'){
   const option=context.options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon===weaponName&&v.parameters.target_ref===f.contact.targetRef);assert.ok(option,'registered attack option offered');
   return {text:JSON.stringify({decision:'roll',option:option.index,declaration:state.source.text,distance:null,bands:[],trait:state.attackTrait,difficulty:10,stakes:'The strike may hit or miss.'})};
  }
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  const quiet=quietPurposes(context);if(quiet)return quiet;
  if(state.phase==='attack')return {text:'The blade swings.',materialClaims:[]};
  if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1)return state.attach(history[0].toolResults[0].result.operations);
  state.proposalResult=history[1].toolResults[0].result;
  return {text:'Confirm the attachment.',materialClaims:[]};
 }};
 f.restart();
 const snapshot=()=>f.options.readActorSnapshot('c','pc').data,weapon=()=>sheetWeapons(snapshot()).find(w=>w.name===weaponName);
 const say=async text=>{const source=await f.authoredSource('pc',text),origin=f.options.sourceAuthority.eventForReference(source.id),start=root.sent.length;state.source=source;
  root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();return root.sent.slice(start);};
 const press=async (message,customId,id,user='u',extra={})=>{root.client.emit('interactionCreate',{id,client:root.client,guildId:'c',channelId:'private',user:{id:user,bot:false},message,customId,isButton:()=>true,deferReply:async()=>{},editReply:async p=>root.replies.push(p),...extra});await root.root.drain();};
 async function attack(trait,faces){
  state.phase='attack';state.attackTrait=trait;state.faces=faces;state.draws=0;
  await say('I attack the thrall with my '+weaponName+'.');assert.deepEqual(root.errors,[]);assert.equal(state.draws,0,'no draw before owner roll');
  const q=f.rules.readNativeOwnerActionRollPlan('c',state.source.id).prospectiveRequest.id;
  const notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(notice,'private owner roll notice');notice.createdTimestamp=10000;
  await press(notice,'vk2roll:'+q,'roll-wrong-'+trait,'other',{createdTimestamp:20000});assert.equal(state.draws,0,'wrong owner cannot roll');root.errors.length=0;
  await press(notice,'vk2roll:'+q,'roll-'+trait,'u',{createdTimestamp:20000});assert.deepEqual(root.errors,[]);
  return {q,roll:f.rules.rolls.readResultForRequest('c',q),hit:f.rules.readPcAttack('c',q)};
 }
 return {f,root,state,snapshot,weapon,say,press,attack};
}
const printedWeapon=name=>{const {page,house,...w}=inventoryExchangeCatalog(name);return {...w,id:'blade',equipped:true};};
for(const [ledgerId,gemName,gemTrait,weaponName] of gemRows)test('NC6 '+ledgerId+' '+gemName+': registered attach then fixed-dice '+gemTrait+' attack (SRD p.77)',async t=>{
 const w=printedWeapon(weaponName);assert.notEqual(w.trait,gemTrait);assert.deepEqual(w.features??[],[]);
 const traits=Object.fromEntries(allTraits.map(k=>[k,k===gemTrait?3:k===w.trait?-2:0]));
 const x=await gemFixture(t,{weaponName,traits,inventory:[w,{id:'gem',name:gemName,category:'item',quantity:1}]});
 x.state.attach=operations=>{
  const options=operations.filter(v=>v.action.kind==='equipment.offer_attach');assert.equal(options.length,1);
  const {reason,...proposal}=options[0];assert.match(reason,new RegExp('Grants Attack with '+gemTrait));
  proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:x.state.source.text};
  return {toolCalls:[{id:'offer',name:'action_propose',arguments:proposal}]};
 };
 const sent=await x.say('I attach the '+gemName+' to my '+weaponName+'.');assert.deepEqual(x.root.errors,[]);
 const notice=sent.find(m=>m.content?.startsWith('Attach '+gemName+' to '+weaponName+' to grant Attack with '+gemTrait+'?'));assert.ok(notice,'private attach confirmation');
 assert.equal(x.state.proposalResult.effects_committed,false);
 assert.deepEqual(weaponAttackTraitOptions(x.snapshot(),x.weapon()),[]);
 const id=notice.components[0].components[0].custom_id;
 await x.press(notice,id,'attach-wrong','other');assert.equal(x.root.errors.length,1,'wrong owner rejected');x.root.errors.length=0;
 assert.equal(x.snapshot().inventory.find(v=>v.id==='gem')?.quantity,1);
 await x.press(notice,id,'attach');assert.deepEqual(x.root.errors,[]);
 assert.equal(x.snapshot().inventory.find(v=>v.id==='gem'),undefined,'gem moved onto weapon');
 assert.deepEqual(x.weapon().features??[],[],'printed weapon features unchanged');
 assert.deepEqual(weaponAttackTraitOptions(x.snapshot(),x.weapon()),[gemTrait]);
 x.f.restart();await x.press(notice,id,'attach');assert.deepEqual(x.root.errors,[]);assert.deepEqual(weaponAttackTraitOptions(x.snapshot(),x.weapon()),[gemTrait],'replay after restart is idempotent');
 // Hope 4 + Fear 3 + gem trait 3 = 10 meets Pale Court Thrall Difficulty 10; printed trait -2 would give 5.
 const {q,roll,hit}=await x.attack(gemTrait,[4,3,6]);
 assert.deepEqual([roll.hope,roll.fear],[4,3]);
 assert.equal(x.state.draws,3);assert.ok(hit,'attack hit through registered settlement');
 assert.equal(hit.request.attackTrait,gemTrait);assert.equal(hit.weapon.trait,w.trait,'printed weapon trait preserved');
 assert.equal(hit.damage.total,6+w.damage_modifier,'printed damage d10+3 at Proficiency 1');
 // Durable settlement: the same owner control after restart replays without new dice or a second settlement.
 x.f.restart();
 const notice2=x.root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));
 await x.press(notice2,'vk2roll:'+q,'roll-'+gemTrait,'u',{createdTimestamp:20000});assert.deepEqual(x.root.errors,[]);
 assert.equal(x.state.draws,3,'no new draws on replay');assert.deepEqual(x.f.rules.readPcAttack('c',q),hit);
});

// Negative family cases on the same registered path: forged names and an
// unowned item receive no attach offer and a forged proposal commits nothing;
// a model-chosen trait without a matching attached gem keeps the printed trait.
test('NC6 trait gems reject forged, unowned and unqualified-trait inputs through the registered path',async t=>{
 const w=printedWeapon('Longsword');
 const attached=planEquipmentAttachment([w,{id:'real',name:'Gem of Might',category:'item',quantity:1}],'real','blade').inventoryAfter[0];
 const forged=[{id:'fake',name:'Gem of Mightt',category:'item',quantity:1},{id:'lower',name:'gem of might',category:'item',quantity:1},{id:'wrongcat',name:'Gem of Might',category:'consumable',quantity:1}];
 const traits=Object.fromEntries(allTraits.map(k=>[k,k==='Knowledge'?3:k==='Agility'?-2:0]));
 const x=await gemFixture(t,{weaponName:'Longsword',traits,inventory:[attached,...forged]});
 assert.deepEqual(weaponAttackTraitOptions(x.snapshot(),x.weapon()),['Strength']);
 for(const item of ['ghost','fake']){
  x.state.attach=operations=>{
   assert.deepEqual(operations.filter(v=>v.action.kind==='equipment.offer_attach'),[],'no attach offer for forged or unowned gems');
   return {toolCalls:[{id:'forged',name:'action_propose',arguments:{source_ref:x.state.source.id,expected_revision:x.state.source.revision,actor_ref:'pc',action:{kind:'equipment.offer_attach',parameters:{item,target_item:'blade',pressure:'calm',declaration:x.state.source.text}}}}]};
  };
  x.state.proposalResult=undefined;
  const sent=await x.say('I attach the Gem of Might to my Longsword.');
  assert.ok(!sent.some(m=>m.content?.startsWith('Attach ')),'no private attach confirmation for '+item);
  assert.equal(x.state.proposalResult?.status,'blocked');
  x.root.errors.length=0;
 }
 assert.deepEqual(x.snapshot().inventory.map(v=>v.id).sort(),['blade','fake','lower','wrongcat']);
 assert.deepEqual(weaponAttackTraitOptions(x.snapshot(),x.weapon()),['Strength']);
 // Model asks for Knowledge (3) but only Strength is attached: printed Agility -2 applies, 4+3-2=5 misses Difficulty 10.
 const {q,hit}=await x.attack('Knowledge',[4,3]);
 const plan=x.f.rules.readNativeOwnerActionRollPlan('c',x.state.source.id);
 assert.equal(plan.input.trait,'Agility');assert.equal(Object.hasOwn(plan.input.effect.request,'attackTrait'),false);
 assert.equal(x.state.draws,2);assert.equal(hit,null,'unqualified trait cannot convert the miss into a hit');
 assert.ok(q);
});
