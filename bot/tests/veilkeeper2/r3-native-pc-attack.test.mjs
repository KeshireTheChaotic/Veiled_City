import test from 'node:test';
import {secondaryWeaponBonus} from '../../src/v2/rules/srd-secondary-weapon-profiles.js';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {acquiredWeaponEquipQualified,qualifyNpcAreaCohort,passiveWeaponReach,weaponRangeTerms,minionOverflowReach,compileWeaponThrow,extraTargetWeaponRule,hasExtending,pairedWeaponRule,sheetWeapons,paidWeaponProficiency,pcWeaponDamage,npcHpMarks} from '../../src/v2/rules/pc-attack.js';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {createCanonicalActorReaders} from '../../src/v2/canonical-actor-readers.js';
import {nativeConditionFixture} from './helpers/native-condition-fixture.mjs';
import {openKnowledgeStore} from '../../src/v2/knowledge-store.js';
import {createWorldKnowledgeAuthority} from '../../src/v2/world-knowledge.js';
import {alternateWeaponProfile} from '../../src/v2/rules/srd-alternate-weapon-profiles.js';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
import {adjudicateNativeIntent} from '../../src/v2/native-intent-adjudication.js';
import {nativeResponseSchema} from '../../src/v2/native-response-schema.js';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
const equippedPistol={id:'owned-pistol',name:'Compact Pistol',equipped:true,trait:'Finesse',range:'Close',damage_die:8,damage_modifier:0,damage_type:'physical'};

test('crowded attack discovery retains every seen primary target in one weapon choice',async t=>{
 const each=Array.from({length:17},(_,i)=>'crowd-'+i);
 const f=await nativeFeatureUseFixture(t,{additionalNpcs:each.map(actorId=>({actorId,profileRef:'adversary:pale-court-thrall'})),
  pairwiseRanges:each.map(second=>({first:'pc',second,band:'Close'}))});
 const seen=each.slice(0,-1).map(id=>f.observeTarget(id));
 const original=f.f.repository.getCharacter;
 f.f.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,inventory:[equippedPistol,arcWand],proficiency:1,traits:{Finesse:2,Presence:1}};return pc;};
 const source=await f.authoredSource('pc','I shoot the guard on the far end of the line with my pistol.');
 const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options});
 const options=authority.context(source).operations;
 // Owner ruling: the targetless action.roll_ordinary catch-all is always the single extra, last option.
 assert.equal(options.length,4);assert.equal(options.filter(v=>v.action.kind==='attack.npc').length,3);assert.deepEqual(options.slice(0,3).map(v=>v.action.kind),['attack.npc','attack.npc','attack.npc']);
 assert.equal(options[3].action.kind,'action.roll_ordinary');assert.deepEqual(options[3].action.parameters,{});
 const {targets}=options[0].action.parameters;
 assert.equal(targets.length,17);
 for(const contact of seen)assert.ok(targets.some(v=>v.target_ref===contact.targetRef));
 const selected=targets.at(-1).target_ref;
 let committed=0;
 const run=target_ref=>adjudicateNativeIntent({source,authority,packet:{visibility:'recipients'},
  generate:async input=>{
   const variants=nativeResponseSchema(input.context,false).anyOf;
   const roll=variants.find(v=>v.properties.decision.enum.includes('roll')&&v.properties.option.enum.includes(0)); // the grouped attack, not the catch-all
   assert.deepEqual(roll.properties.target_ref.enum,targets.map(v=>v.target_ref));
   return {text:JSON.stringify({decision:'roll',option:0,target_ref,declaration:source.text,distance:null,bands:[],trait:'Agility',difficulty:25,stakes:'A clean hit can stop the guard.'})};
  },refresh:async()=>{},validate(){},commit(proposal,decision){
   committed++;
   assert.deepEqual(proposal.action.parameters,{weapon:equippedPistol.name,target_ref:selected});
   return authority.prepareRolled(source,proposal,decision);
  }});
 assert.equal((await run('target:unseen')).status,'unresolved');
 assert.equal(committed,0);
 const intent=await run(selected);
 assert.equal(intent.status,'awaiting_roll');
 assert.equal(committed,1);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);
 assert.equal(plan.input.trait,'Finesse');
 assert.equal(plan.input.difficulty,10);
 assert.equal(plan.input.effect.request.npcId,f.rules.inspectTarget(source,selected,f.options).targetActorId);
 assert.equal(f.rules.rolls.readRequest('c',plan.prospectiveRequest.id),null);

 const paidSource=await f.authoredSource('pc','I mark one Stress to hit both guards with my Arc Wand.');
 const paidOptions=authority.context(paidSource).operations;
 const paidIndex=paidOptions.findIndex(v=>v.action.parameters.secondary==='subset');
 const paidChoice=paidOptions[paidIndex].action.parameters.targets.find(v=>v.target_ref===selected);
 assert.equal(paidChoice.additional_targets.length,16);
 const secondary=paidChoice.additional_targets.at(-1);
 const pay=additional_targets=>adjudicateNativeIntent({source:paidSource,authority,packet:{visibility:'recipients'},
  generate:async input=>{
   const variant=nativeResponseSchema(input.context,false).anyOf.find(v=>v.properties.option.enum?.includes(paidIndex)&&v.properties.additional_targets);
   assert.ok(variant.properties.additional_targets.items.enum.includes(selected),'the primary of this attack is eligible as a secondary for different attacks');
   return {text:JSON.stringify({decision:'roll',option:paidIndex,target_ref:selected,additional_targets,declaration:paidSource.text,distance:null,bands:[],trait:'Presence',difficulty:10,stakes:'A clean shot catches both guards.'})};
  },refresh:async()=>{},validate(){},commit:(p,d)=>authority.prepareRolled(paidSource,p,d)});
 assert.equal((await pay([selected])).status,'unresolved');
 assert.equal(f.rules.readNativeOwnerActionRollPlan('c',paidSource.id),null);
 assert.equal((await pay([secondary])).status,'awaiting_roll');
 const paidPlan=f.rules.readNativeOwnerActionRollPlan('c',paidSource.id);
 assert.equal(paidPlan.input.effect.request.additionalTargets[0].targetRef,secondary);
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,0);
});

// P0-02-M.01: SRD player attacks on NPCs.
test('automatic SRD weapon features change damage and marks as printed',()=>{
 const [w]=sheetWeapons({inventory:['Hooked Glaive — Strength, Very Close, d8+2 physical, Two-Handed; Powerful: roll an additional damage die; Brutal: ...; Serrated; Piercing; Deadly; Scary; Sharpwing']});
 assert.deepEqual(w.features,['Powerful','Brutal','Serrated','Piercing','Deadly','Scary','Sharpwing']);
 // Proficiency 1 + Powerful: two dice [1,8], drop the 1; Brutal: the 8 adds a die [1]; Serrated: that 1 counts as 8; Sharpwing adds Agility 2.
 const faces=[1,8,1];let i=0;const d=pcWeaponDamage(w,1,false,()=>faces[i++],{agility:2});
 assert.deepEqual(d.rolled,faces);assert.deepEqual(d.dice,[8,8]);assert.equal(d.total,8+8+2+2);
 assert.equal(npcHpMarks('10 / 20',8,6,['Piercing']),2,'Piercing lowers Major by 2');assert.equal(npcHpMarks('10 / 20',20,6,['Deadly']),4,'Deadly adds a mark on Severe');
 assert.deepEqual(sheetWeapons({inventory:['Shortsword — Agility, Melee, d8 physical, One-Handed; Reliable: +1 to attack rolls']})[0].features,['Reliable']);
});
test('weapon lines, Proficiency damage, critical bonus and threshold marks follow the SRD',()=>{
 const weapons=sheetWeapons({inventory:['Compact Pistol — Finesse, Close, 1d8 physical, One-Handed; Concealable','Folding Knife — Finesse, Melee, d6+1 physical, One-Handed','Lantern','Reinforced Streetwear — base thresholds 5/11, Armor Score 3']});
 assert.deepEqual(weapons.slice(0,2),[{name:'Compact Pistol',trait:'Finesse',range:'Close',damage:'d8',damageType:'physical',features:[]},{name:'Folding Knife',trait:'Finesse',range:'Melee',damage:'d6+1',damageType:'physical',features:[]}]);
 assert.deepEqual(weapons.slice(2).map(w=>[w.name,w.trait,w.range,w.damage]),[['Unarmed (Strength)','Strength','Melee','d4'],['Unarmed (Finesse)','Finesse','Melee','d4']],'SRD unarmed attacks: Strength or Finesse, Proficiency d4');
 const faces=[3,5];let i=0;const rng=()=>faces[i++];
 assert.deepEqual(pcWeaponDamage(weapons[1],2,false,rng),{expression:'2d6+1',dice:[3,5],modifier:1,criticalBonus:0,total:9});
 i=0;assert.equal(pcWeaponDamage(weapons[1],2,true,rng).total,9+12,'a critical adds the dice maximum');
 assert.equal(npcHpMarks('8 / 15',7,6),1);assert.equal(npcHpMarks('8 / 15',8,6),2);assert.equal(npcHpMarks('8 / 15',15,6),3);assert.equal(npcHpMarks('8 / 15',0,6),0);
 assert.equal(npcHpMarks('—',1,1),1,'a Minion is defeated by any damage');
 for(const malformed of [undefined,'','bogus','18 / 10','0 / 5'])assert.throws(()=>npcHpMarks(malformed,1,6),/thresholds/);
});
test('structured equipped weapons supersede old text, reject ambiguous copies, and omit unavailable items',()=>{
 const text='Compact Pistol — Finesse, Close, d8 physical';
 const inactive={...equippedPistol,equipped:false};
 const names=inventory=>sheetWeapons({inventory}).map(w=>w.name);
 assert.ok(!names([inactive,text]).includes('Compact Pistol'));
 assert.ok(!names([{...equippedPistol,active:false},text]).includes('Compact Pistol'));
 assert.ok(!names([equippedPistol,{...equippedPistol,id:'second'}]).includes('Compact Pistol'));
 assert.ok(!names([{...equippedPistol,damage_die:NaN},text]).includes('Compact Pistol'));
 const [weapon]=sheetWeapons({inventory:[equippedPistol,text]});
 assert.equal(weapon.damage,'d8');
 assert.match(weapon.itemHash,/^[a-f0-9]{64}$/);
 assert.notEqual(weapon.itemHash,sheetWeapons({inventory:[{...equippedPistol,id:'other-copy'}]})[0].itemHash);
});

async function attack(t,faces,{weaponFeature='',profileRef,inventory,localMesh=false,thrown=false,throwRange='Very Close',throwTrait='Finesse',retention='dropped',potion=false,coating=false,devastating=false,ignoreAimed=false,stressMarked=0,pairedFeature=null,secondRange='Very Close',expectNoPaidOption=false,extraTargets=0,paidAdds=2,alternate=false,moveBefore=false,moveAfter=false,damageFault=false,initialRange='Close',declaration=null,withJinx=false,provisionalNpc=false,forced=false,forcedPair=false,successCondition=null,successProficiency=null,gold=null,hpMarked=0,successDrain=false,armorMax=3,level=2,traitBoost=false,pairedPrimaryRange='Very Close',armorThresholds=null,fieldPotion=null,conversion=false,postHitDecision=undefined,hope=3,actualWeaponInference=false,targetStressFull=false}={}){
 const extraIds=Array.from({length:extraTargets},(_,i)=>'extra-'+i);
 const fixtureOptions={armorMarked:0,armorMax,level,hpMarked,stressMarked,hope,profileRef,provisionalNpc,initialRange:moveAfter?'Melee':initialRange,...(localMesh?{additionalNpcs:[{actorId:'relay',profileRef:'adversary:choir-relay'}],pairwiseRanges:[{first:'npc',second:'relay',band:'Close'}]}:{}),
  ...(forcedPair?{additionalNpcs:[{actorId:'forced-observer',profileRef:'adversary:pale-court-thrall'}],pairwiseRanges:[{first:'pc',second:'forced-observer',band:'Close'},{first:'npc',second:'forced-observer',band:'Far'}]}:{}),
  ...(pairedFeature?{initialRange:pairedPrimaryRange,additionalNpcs:['second',...extraIds].map(actorId=>({actorId,profileRef:'adversary:pale-court-thrall'})),
   pairwiseRanges:[{first:'pc',second:'second',band:secondRange},{first:'npc',second:'second',band:pairedFeature==='Ricochet'?'Very Close':'Close'},
    ...extraIds.map(second=>({first:'pc',second,band:'Close'}))]}:{})};
 const cast=withJinx?await nativeConditionFixture(t,{apply:false,fixtureOptions}):null;
 const f=cast?cast.f:await nativeFeatureUseFixture(t,fixtureOptions),root=f.f,original=root.repository.getCharacter;
 if(targetStressFull){const {DatabaseSync}=await import('node:sqlite'),db=new DatabaseSync(join(root.directory,'actions.sqlite'));try{const key='npc-resources:'+createHash('sha256').update(JSON.stringify('npc')).digest('hex'),row=JSON.parse(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c',key).data);row.stress.current=row.stress.max;row.revision++;db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify(row),'c',key);}finally{db.close();}}
 if(cast)assert.equal(f.rules.resolveFeatureAction(f.source,cast.input,f.options).actionAfter.status,'resolved');
 let secondContact;
 if(pairedFeature)secondContact=f.observeTarget('second');
 if(forcedPair)f.observeTarget('forced-observer');
 const extraContacts=extraIds.map(id=>f.observeTarget(id));
 root.repository.getCharacter=id=>{const pc=original(id);if(id==='pc')pc.data={...pc.data,...(gold?{resources:{...pc.data.resources,gold}}:{}),...(armorThresholds?{thresholds:armorThresholds}:{}),proficiency:1,traits:{Agility:0,Strength:0,Finesse:2,Instinct:2,Presence:0,Knowledge:0},inventory:[...(inventory??['Compact Pistol — Finesse, Close, 1d8 physical, One-Handed; Concealable'+weaponFeature]),...(potion?[{category:'consumable',id:'control',name:'Control Potion',quantity:1},...(potion===2?[{category:'consumable',id:'control2',name:'Control Potion',quantity:1}]:[])]:[]),...(coating?[{category:'consumable',id:'venom',name:'Grindletooth Venom',quantity:1},...(coating===2?[{category:'consumable',id:'venom2',name:'Improved Grindletooth Venom',quantity:1}]:[])]:[])]};return pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 if(['Meridian Cutlass','Sledge Axe',"Demon's Edge"].includes(inventory?.[0]?.name))root.rootOptions.worldScopeReader=()=>({campaignId:'c',sceneId:'s',revision:'dueling-scope',complete:true,entities:[{id:'pc',type:'pc',name:'Mira',status:'active'},{id:'npc',type:'npc',name:'Guard',status:'active',controllerUserId:null}]});
 if(localMesh){
  const scope=()=>({campaignId:'c',sceneId:'s',revision:'qualified-test-scope',complete:true,entities:[{id:'pc',type:'pc',name:'Mira',status:'active'},...['npc','relay'].map(id=>({id,type:'npc',name:id,status:'active',controllerUserId:null}))]});
  root.rootOptions.worldScopeReader=scope;
  const authority=f.options.gmSourceAuthority,frame=authority.authenticate(authority.issueWorldFrame({campaignId:'c',sceneId:'s'}));
  const store=openKnowledgeStore(join(root.directory,'knowledge.sqlite'));
  try{
   const world=createWorldKnowledgeAuthority({store,sourceAuthority:authority,readScope:scope});
   for(const [from,to] of [['npc','relay'],['relay','npc']])world.propose(frame,{source_ref:frame.id,kind:'relationship',subject_ref:from,claim:`PRIVATE_MESH_CANARY ${from} trusts ${to}`,record:{key:`${from}:${to}`,attributes:{target_ref:to,type:'ally'}}});
  }finally{store.close();}
 }
 if(thrown&&!pairedFeature||devastating){
  const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
  const range=f.rules.inspectEncounterRange('c','s','pc','npc',f.options);
  f.rules.commitNpcSpotlightMovement({campaignId:'c',id:'throw-range',sceneId:'s',npcId:'npc',actorId:'pc',band:throwRange,
   expectedRangeHash:createHash('sha256').update(JSON.stringify(range)).digest('hex'),gmSourceRef:gm.id,gmSourceRevision:gm.revision},f.options);
 }
 if(fieldPotion)await useEventPotion(f,root,fieldPotion);
 if(potion){
  await useAttackConsumable(f,root,{id:'control',utterance:'I drink the Control Potion.',prompt:'Use one Control Potion? Gain +1 to your next Finesse roll.',
   projection:{field:'next_trait_bonus',value:{trait:'finesse',amount:1}}});
  if(potion===2)await useAttackConsumable(f,root,{id:'control2',utterance:'I drink the second Control Potion.',prompt:'Use one Control Potion? Gain +1 to your next Finesse roll.',projection:{field:'next_trait_bonus',value:{trait:'finesse',amount:1}}});
  assert.equal(f.rules.readTraitConsumableModifier('c','pc','u','1','Strength','different-trait'),null);
  assert.equal(f.rules.readTraitConsumableModifier('c','pc','u','1','Finesse','preview').amount,potion===2?2:1);
 }
 if(conversion)await useAttackConsumable(f,root,{id:'saliva',utterance:'I apply Chimeric Saliva to my Compact Pistol.',prompt:'Use one Chimeric Saliva? Change Compact Pistol damage to magic until your next rest.',projection:{field:'next_weapon_damage',value:{damageType:'physical',replacementDamageType:'magic',until:'rest',itemId:equippedPistol.id,name:equippedPistol.name}},weaponId:equippedPistol.id});
 if(coating)await useAttackConsumable(f,root,{id:'venom',utterance:'I apply Grindletooth Venom to my Compact Pistol.',
  prompt:'Use one Grindletooth Venom? Add 1d6 to the next damage roll with Compact Pistol.',
  projection:{field:'next_weapon_damage',value:{damageType:'physical',sides:6,itemId:equippedPistol.id,name:equippedPistol.name}},weaponId:equippedPistol.id});
 if(coating===2)await useAttackConsumable(f,root,{id:'venom2',utterance:'I apply Improved Grindletooth Venom to my Compact Pistol.',prompt:'Use one Improved Grindletooth Venom? Add 1d8 to the next damage roll with Compact Pistol.',projection:{field:'next_weapon_damage',value:{damageType:'physical',sides:8,itemId:equippedPistol.id,name:equippedPistol.name}},weaponId:equippedPistol.id});
 const volleyed=pairedFeature==='Volleyed',variable=pairedFeature==='Bouncing'||volleyed,totalTargets=inventory?.[0]?.name==='Ricochet Axes',stressCost=variable?paidAdds+Number(totalTargets):1;
 const paidDeclaration=volleyed?`I spend a Hope to use Volleyed with my ${inventory[0].name} against the guard and the other figure.`:variable&&`I mark ${stressCost} Stress to attack with my ${inventory[0].name} using Bouncing: ${paidAdds===0?'the Fixer only':paidAdds===1?'the Fixer and the first thrall':'the Fixer and the first two thralls'}.`;
 const source=await f.authoredSource('pc',declaration??(moveBefore?'I close the distance to the tall figure, then stab with my dagger.':moveAfter?'I stab the tall figure with my dagger and then back away to Close range.':alternate?'I channel a long-range shot from my Casting Sword at the tall figure.':variable?paidDeclaration:pairedFeature?`I mark 1 Stress to ${thrown?'throw':'strike with'} my ${inventory[0].name} at the Fixer and catch the thrall with ${pairedFeature}.`:thrown?`I throw my ${inventory[0].name} at the tall figure.`:'I draw my pistol and shoot the tall figure.'));let draws=0,option=null,narration=null;
 root.rootOptions.nativeFeatureRollsEnabled=true;if(provisionalNpc)root.rootOptions.directorEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>{
  if(volleyed&&draws===0)assert.equal(f.rules.readPcLife('c','pc').hope.hope,2);
  else if((devastating||ignoreAimed||pairedFeature||traitBoost)&&draws===0)assert.equal(f.rules.readPcLife('c','pc').life.stress.current,stressMarked+stressCost);
  return faces[draws++];
 };
 const actualProvider=actualWeaponInference?(await import('../../scripts/veilkeeper2/qualification-provider.mjs')).chatgptTestingProvider():null;
 const actualCalls=[],save=actualWeaponInference?(await import('node:fs')).writeFileSync:null;
 root.rootOptions.provider={async generate(p){const c=p.context;
  if(actualProvider&&['native_intent_adjudication','post_roll_consequence'].includes(c.purpose)){
   assert.doesNotMatch(JSON.stringify(c),/profileHash|damageTaxonomy|adversary:|PRIVATE_NPC_CANARY/);
   if(c.purpose==='post_roll_consequence')narration=c;
   const {signal,...safe}=p,call={input:safe,startedAt:new Date().toISOString()},start=performance.now();actualCalls.push(call);
   try{const response=await actualProvider.generate(p);call.response={text:response.text,toolCalls:response.toolCalls,materialClaims:response.materialClaims,usage:response.usage};return response;}
   catch(e){call.error=e.code??e.message;throw e;}finally{call.elapsedMs=Math.round(performance.now()-start);save('./.reports/p0-02-m02-disruptive-inference.json',JSON.stringify({scope:'Actual model native intent and post-roll narration; deterministic synthetic combat and transport',calls:actualCalls},null,2));}
  }
  if(c.visibility==='recipients')assert.doesNotMatch(JSON.stringify(c),/PRIVATE_MESH_CANARY/);
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='native_intent_adjudication'){
   const isPrimary=ref=>ref!==secondContact?.targetRef&&!extraContacts.some(contact=>contact.targetRef===ref);
   option=c.options.find(v=>v.kind==='attack.npc'&&Boolean(v.parameters.thrown)===thrown&&Boolean(v.parameters.devastating)===devastating&&Boolean(v.parameters.ignore_aimed)===ignoreAimed&&Boolean(v.parameters.alternate)===alternate&&Boolean(v.parameters.forced_updates)===forced&&(v.parameters.success_condition??null)===successCondition&&(v.parameters.success_proficiency??null)===successProficiency&&Boolean(v.parameters.success_drain)===successDrain&&Boolean(v.parameters.trait_boost)===traitBoost&&(!traitBoost||v.parameters.weapon===inventory[0].name)&&(!(successCondition||successProficiency||successDrain)||v.parameters.weapon===inventory[0].name)&&(!forced||v.parameters.target_ref===f.contact.targetRef)&&
    (moveBefore?v.parameters.requires_movement===true&&v.parameters.weapon===inventory[0].name:!v.parameters.requires_movement)&&
    (variable?(v.parameters.additional_targets?.length===extraIds.length+1&&isPrimary(v.parameters.target_ref)||
       v.parameters.secondary==='subset'&&v.parameters.targets?.some(row=>isPrimary(row.target_ref)&&row.additional_targets?.length===extraIds.length+1)):v.parameters.additional_target===secondContact?.targetRef));
   if(expectNoPaidOption)return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
   assert.ok(option,'qualified attack offered for the visible target');
   return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:moveBefore||moveAfter?'Close':null,bands:forced?option.parameters.forced_updates.map(v=>v.target_ref==='self'?v.band:'Close'):moveBefore?['Melee']:moveAfter?['Close']:[],...(moveAfter?{movement_timing:'after'}:{}),trait:'Strength',difficulty:25,stakes:'Resolve the attack separately against each chosen target.',
    ...(variable?{additional_targets:[secondContact.targetRef,...extraContacts.map(contact=>contact.targetRef)].slice(0,paidAdds),...(option.parameters.targets?{target_ref:option.parameters.targets.find(row=>isPrimary(row.target_ref)&&row.additional_targets?.length===extraIds.length+1).target_ref}:{})}:{})})};
  }
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='fear_arbitration')return {text:'{"npcId":null}'};
  if(c.purpose==='post_roll_gm_move')return {text:JSON.stringify({move:c.options.includes('fiction_only')?'fiction_only':c.options[0]})};
  if(c.purpose==='post_roll_consequence'){narration=c;return {text:'The shot lands and the figure crumples against the door.',materialClaims:c.committedReceipt?[{segment:0,kind:'mechanical_result',excerpt:'the figure crumples against the door.',receipt:c.committedReceipt}]:[]};}
  return {text:'The tall figure tenses beside the door.',materialClaims:[]};
 }};
 f.restart();
 const event=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);
 if(expectNoPaidOption){assert.equal(option,undefined);assert.equal(plan,null);assert.equal(draws,0);return {f};}
 assert.ok(plan);
 assert.equal(plan.input.effect.kind,'attack');assert.equal(plan.input.trait,throwTrait,'the native trait, not the model trait');assert.equal(draws,0);
 if(moveBefore)assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Close','preparation never moves the PC');
 if(variable&&!totalTargets&&!volleyed){
  const request=plan.input.effect.request,[first,second]=request.additionalTargets;
  assert.equal(f.rules.readPcLife('c','pc').life.stress.current,stressMarked);
  assert.throws(()=>f.rules.previewPcAttack({...request,additionalTargets:[first,first]},f.options),/distinct additional target/);
  const contact=extraContacts[1],npcId=extraIds[1],range=f.rules.inspectEncounterRange('c','s','pc',npcId,f.options);
  const third={npcId,primaryRef:first.primaryRef,targetRef:contact.targetRef,expectedRangeHash:createHash('sha256').update(JSON.stringify(range)).digest('hex')};
  assert.throws(()=>f.rules.previewPcAttack({...request,additionalTargets:[first,second,third]},f.options),/native_resource_operation_capacity/);
 }
 if(thrown){
  assert.equal(plan.input.effect.request.thrown,true);
  assert.match(plan.input.stakes,retention==='returned'?/returns to your hand/:retention==='stockpiled'?/stock remains ready/:/unequipped whether the attack hits or misses/);
  assert.equal(f.options.readActorSnapshot('c','pc').data.inventory[0].equipped,true);
 }
 const q=plan.prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));notice.createdTimestamp=10000;
 const hpBefore=f.rules.inspectEncounterNpc('c','s','npc',f.options).hp.current;
 root.client.emit('interactionCreate',{id:'attack-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b)});
 await root.root.drain();
 if(damageFault)assert.match(root.errors.at(-1)?.message,/die out of range/);
 else assert.deepEqual(root.errors,[]);
 const review=f.rules.rolls.readReviewNotice('c',q);
 if(review?.reviewKind==='success_cost'){
  const prompt=root.sent.find(m=>m.id===review.messageId);
  assert.ok(prompt);assert.equal(f.rules.readPcAttack('c',q),null);assert.equal(f.rules.readActionRollSettlement('c',q),null);
  assert.equal(draws,2+f.rules.rolls.readOriginalRoll('c',q).advDice.length+Number(/Recovery d4:/.test(prompt.content)));assert.match(prompt.content,/The attack succeeded/);
  if(postHitDecision===undefined)postHitDecision=successCondition||successProficiency||successDrain||forced?'activate':'decline';
  if(postHitDecision!==null){
   f.restart();root.client.emit('interactionCreate',rollReviewButton(root,prompt,postHitDecision,'paid-hit-review'));await root.root.drain();assert.deepEqual(root.errors,[]);
  }
 }
 return {f,root,q,plan,hpBefore,draws:()=>draws,narration:()=>narration};
}

async function useAttackConsumable(f,root,{id,utterance,prompt,projection,weaponId}){
 const source=await f.authoredSource('pc',utterance);
 root.rootOptions.nativeFeatureRollsEnabled=true;
 root.rootOptions.rng=()=>{throw Error('Applying this consumable does not draw dice');};
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'gear',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const choices=history[0].toolResults[0].result.operations.filter(entry=>entry.action.kind==='equipment.offer_consume'&&entry.action.parameters.item===id);
   assert.deepEqual(choices.map(entry=>entry.action.parameters.weapon_item),[weaponId]);
   const [option]=choices;
   assert.ok(option);
   const {reason,...proposal}=option;
   proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:source.text};
   return {toolCalls:[{id:'potion',name:'action_propose',arguments:proposal}]};
  }
  assert.deepEqual(history[1].toolResults[0].result[projection.field],projection.value);
  return {text:'The small glass vial rests in your hand.',materialClaims:[]};
 }};
 f.restart();
 const event=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});
 await root.root.drain();
 assert.deepEqual(root.errors,[]);
 const message=root.sent.findLast(entry=>entry.content?.includes(prompt));
 assert.ok(message);
 const customId=message.components[0].components[0].custom_id;
 root.client.emit('interactionCreate',{id:'consume-'+id,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},
  message,customId,isButton:()=>true,deferReply:async()=>{},editReply:async b=>root.replies.push(b)});
 await root.root.drain();
 assert.deepEqual(root.errors,[]);
 assert.equal(f.options.readActorSnapshot('c','pc').data.inventory.some(entry=>entry?.id===id),false);
}

test('Control Potion applies to the next matching owner roll and survives restart as exact roll evidence',async t=>{
 const {f,q,plan,draws}=await attack(t,[12,5,6],{potion:true});
 const bonus=plan.prospectiveRequest.termProof.modifiers.find(row=>row.stackKey==='consumable-trait:finesse');
 assert.equal(bonus.amount,1);
 assert.equal(plan.prospectiveRequest.modifier,3);
 assert.equal(draws(),3);
 f.restart();
 assert.equal(f.rules.readTraitConsumableModifier('c','pc','u','1','Finesse','next-roll'),null);
 assert.deepEqual(f.rules.readTraitConsumableModifier('c','pc','u','1','Finesse',plan.id),bonus);
 assert.equal(f.rules.readNativeOwnerActionIntrinsic('c',q).result.success,true);
});

for(const [result,faces] of [['miss',[1,2]],['critical',[6,6,4,3]]]){
 test(`weapon coating uses the exact physical weapon and handles a ${result}`,async t=>{
  const magic={...equippedPistol,id:'wand',name:'Focus Wand',weapon_slot:'secondary',damage_type:'magic'};
  const {f,q,plan,draws}=await attack(t,faces,{inventory:[equippedPistol,magic],coating:true});
  assert.equal(draws(),faces.length);
  const receipt=f.rules.readPcAttack('c',q);
  f.restart();
  if(result==='miss'){
   assert.equal(receipt,null);
   assert.equal(f.rules.previewPcAttack(plan.input.effect.request,f.options).coating.sides,6);
  }else{
   assert.equal(receipt.damage.total,21);
   assert.equal(receipt.damage.criticalBonus,14);
   assert.equal(receipt.damage.coating.itemId,equippedPistol.id);
   assert.equal(receipt.damage.coating.die,3);
   assert.deepEqual(f.rules.readPcAttack('c',q),receipt);
   assert.equal(f.rules.readNativeOwnerActionIntrinsic('c',q).result.success,true);
  }
 });
}
test('ordinary weapon throws hold special features and require exact owned item identity',()=>{
 const sort=(inventory)=>compileWeaponThrow({inventory},sheetWeapons({inventory})[0]);
 assert.equal(sort([equippedPistol]).item.id,equippedPistol.id);
 assert.equal(sort([{...equippedPistol,features:['Returning']}]),null);
 assert.equal(sort([{...equippedPistol,features:['Stockpiled']}]),null);
 assert.equal(sort([{...equippedPistol,feature:'Ricochet'}]),null);
 assert.equal(sort([{...equippedPistol,id:null}]),null);
 assert.equal(sort([equippedPistol,{id:equippedPistol.id,name:'Other asset'}]),null);
});
const returningAxe={...equippedPistol,id:'returning-axe',name:'Returning Axe',trait:'Agility',damage_die:6,damage_modifier:4,features:['Returning']};
const chakram={...equippedPistol,id:'chakram',name:'Enchanted Chakram',damage_die:6,damage_modifier:1,damage_type:'magic',features:['Ricochet']};
const javelins={...equippedPistol,id:'javelins',name:'Javelins',trait:'Agility',range:'Very Close',damage_die:6,damage_modifier:6,features:['Stockpiled']};
test('special throws require the exact printed profile and use its native throw rule',()=>{
 const compile=item=>compileWeaponThrow({inventory:[item]},sheetWeapons({inventory:[item]})[0]);
 assert.equal(compile(returningAxe).retention,'returned');
 assert.equal(compile(returningAxe).range,'Close');
 assert.equal(compile({...returningAxe,damage_modifier:5}),null);
 assert.equal(compile({...returningAxe,features:['Stockpiled']}),null);
 assert.equal(compile({...equippedPistol,name:'Enchanted Chakram'}),null);
 assert.equal(compile(javelins).range,'Far');
 const knives={...equippedPistol,id:'knives',name:'Throwing Knives',range:'Melee',features:['Stockpiled']};
 assert.equal(compile(knives).range,'Close');
 assert.equal(compile(knives).trait,'Finesse');
});
test('Ricochet return is qualified for all four printed Chakram tiers',()=>{
 const compile=item=>compileWeaponThrow({inventory:[item]},sheetWeapons({inventory:[item]})[0]);
 for(const [prefix,damage_modifier] of [['',1],['Improved ',4],['Advanced ',7],['Legendary ',10]]){
  const item={...chakram,name:prefix+'Enchanted Chakram',damage_modifier};
  assert.deepEqual(compile(item),{item,trait:'Finesse',range:'Very Close',retention:'returned',feature:'Ricochet'});
  assert.equal(compile({...item,damage_modifier:damage_modifier+1}),null);
 }
});
for(const outcome of [
 {name:'both hit',faces:[12,5,5],hits:[true,true]},
 {name:'only the extra target hits',faces:[6,4,5],hits:[false,true]},
 {name:'both miss',faces:[4,2],hits:null}
]){
 test(`paid Ricochet settles one roll when ${outcome.name}`,async t=>{
  const {f,root,q,plan,draws}=await attack(t,outcome.faces,{inventory:[chakram],profileRef:'adversary:pale-court-fixer',
   thrown:true,pairedFeature:'Ricochet',secondRange:'Close',retention:'returned'});
  assert.equal(plan.prospectiveRequest.difficulty,10);
  assert.match(plan.input.stakes,/Rolling marks 1 Stress \(Ricochet\)/);
  assert.equal(draws(),outcome.faces.length);
  assert.equal(f.rules.readPcAttackCost('c',q).feature,'Ricochet');
  const receipt=f.rules.readPcAttack('c',q);
  if(outcome.hits){
   assert.deepEqual(receipt.targets.map(row=>row.hit),outcome.hits);
   assert.deepEqual(receipt.targets.map(row=>row.appliedDamage),outcome.hits.map(hit=>hit?6:0));
   assert.equal(receipt.damage.total,6);
  }else{
   assert.equal(receipt,null);
   const request=plan.input.effect.request,target=request.additionalTarget;
   assert.throws(()=>f.rules.previewPcAttack({...request,additionalTarget:{...target,npcId:request.npcId}},f.options,q),/distinct additional target/);
   assert.throws(()=>f.rules.previewPcAttack({...request,additionalTarget:{...target,pairHash:'0'.repeat(64)}},f.options,q),/remain within Very Close/);
  }
  assert.ok(root.replies.some(reply=>reply.content?.includes('Thrown weapon returned')));
  f.restart();
  assert.deepEqual(f.rules.readPcAttack('c',q),receipt);
  assert.equal(f.rules.readThrow('c',q).retention,'returned');
 });
}
const whip={...equippedPistol,id:'whip',name:'Bladed Whip',trait:'Agility',range:'Very Close',damage_die:8,damage_modifier:3,features:['Quick']};
test('Quick qualifies only a matching printed attack profile',()=>{
 const profiles=[
  ...['','Improved ','Advanced ','Legendary '].flatMap((prefix,i)=>[
   [prefix+'Katana','Agility','Melee','d10+'+(3+3*i)],[prefix+'Rapier','Presence','Melee',i?'d8+'+3*i:'d8']]),
  ['Bladed Whip','Agility','Very Close','d8+3'],['Chained Scythe','Instinct','Very Close','d10+5'],
  ['Dual-Ended Sword','Agility','Melee','d10+9'],['Clockwork Crossbow','Finesse','Far','d6+11']
 ];
 for(const [name,trait,range,damage] of profiles){
  const weapon={name,trait,range,damage,damageType:'physical'};
  assert.deepEqual(pairedWeaponRule(weapon),{feature:'Quick'});
  assert.equal(pairedWeaponRule({...weapon,damageType:'magic'}),null);
 }
 assert.equal(pairedWeaponRule({name:'Unlisted Sword',trait:'Agility',range:'Melee',damage:'d10+3',damageType:'physical',features:['Quick']}),null);
});
test('Quick uses the attack range of the owner and shares one damage roll',async t=>{
 const {f,q,plan,draws}=await attack(t,[12,5,5],{inventory:[whip],profileRef:'adversary:pale-court-fixer',pairedFeature:'Quick',throwTrait:'Agility'});
 assert.match(plan.input.stakes,/Rolling marks 1 Stress \(Quick\)/);
 assert.equal(draws(),3);
 assert.equal(f.rules.readPcAttackCost('c',q).feature,'Quick');
 const receipt=f.rules.readPcAttack('c',q);
 assert.deepEqual(receipt.targets.map(target=>target.appliedDamage),[8,8]);
 f.restart();
 assert.deepEqual(f.rules.readPcAttack('c',q),receipt);
});
test('Quick can add a target within actual throw range and leaves the thrown weapon recoverable',async t=>{
 const {f,q,draws}=await attack(t,[7,4,5],{inventory:[whip],profileRef:'adversary:pale-court-fixer',pairedFeature:'Quick',thrown:true});
 assert.equal(draws(),3);
 assert.deepEqual(f.rules.readPcAttack('c',q).targets.map(target=>target.hit),[false,true]);
 assert.equal(f.rules.readThrow('c',q).inventoryAfter[0].disposition.kind,'thrown');
});
test('Quick outside weapon range or at full Stress leaves the paid option unavailable',async t=>{
 for(const setup of [{secondRange:'Close'},{stressMarked:6}]){
  const {f}=await attack(t,[],{inventory:[whip],pairedFeature:'Quick',throwTrait:'Agility',expectNoPaidOption:true,...setup});
  assert.equal(f.rules.readPcLife('c','pc').life.stress.current,setup.stressMarked??0);
 }
});
const arcWand={...equippedPistol,id:'arc-wand',name:'Arc Wand',trait:'Presence',damage_modifier:6,damage_type:'magic',features:['Bouncing']};
const ricochetAxes={...equippedPistol,id:'ricochet-axes',name:'Ricochet Axes',trait:'Agility',range:'Far',damage_die:6,damage_modifier:11,features:['Bouncing']};
const castingSword={...equippedPistol,id:'casting-sword',name:'Casting Sword',trait:'Strength',range:'Melee',damage_die:10,damage_modifier:4,damage_type:'magic'};
const bladedStar={...equippedPistol,id:'bladed-star',name:'Bladed Star',trait:'Knowledge',damage_modifier:7,features:['Rebounding']};
for(const [outcome,faces] of [['hit',[12,4,5]],['miss',[3,1]]]){
 test('bundled movement reaches melee and settles on an attack '+outcome,async t=>{
  const dagger={...inventoryExchangeCatalog('Dagger'),id:'dagger',equipped:true};
  const {f,q,plan,draws}=await attack(t,faces,{inventory:[dagger],moveBefore:true});
  assert.match(plan.input.stakes,/Move Close before the attack, ending Melee/);
  const settlement=f.rules.readActionRollSettlement('c',q),intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q);
  assert.equal(settlement.spotlight.count,1);
  assert.equal(settlement.evidence.result.success,outcome==='hit');
  assert.equal(draws(),faces.length);
  assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Melee');
  assert.equal(Boolean(f.rules.readPcAttack('c',q)),outcome==='hit');
  assert.equal(typeof intrinsic.movementRef,'string');
  f.restart();
  assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);
  assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Melee');
 });
}
test('bundled movement rolls back if attack damage fails after the range write',async t=>{
 const dagger={...inventoryExchangeCatalog('Dagger'),id:'dagger',equipped:true};
 const {f,q,draws}=await attack(t,[12,4,0],{inventory:[dagger],moveBefore:true,damageFault:true});
 assert.equal(draws(),3);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Close');
 assert.equal(f.rules.readActionRollSettlement('c',q),null);
 assert.equal(f.rules.readNativeOwnerActionIntrinsic('c',q),null);
 assert.equal(f.rules.readPcAttack('c',q),null);
 assert.equal(f.rules.readHope('c','pc').hope,3);
 assert.equal(f.rules.rolls.readDiceAttempt('c',q).status,'recorded');
 f.restart();
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Close');
 assert.ok(f.rules.rolls.readResultForRequest('c',q));
});
for(const [outcome,faces] of [['hit',[12,4,5]],['miss',[3,1]]]){
 test('attack then move uses the starting reach on a '+outcome,async t=>{
  const dagger={...inventoryExchangeCatalog('Dagger'),id:'dagger',equipped:true};
  const {f,q,plan,draws}=await attack(t,faces,{inventory:[dagger],moveAfter:true});
  assert.equal(plan.input.effect.movementAfter,true);
  assert.match(plan.input.stakes,/Move Close after the attack, ending Close/);
  const settlement=f.rules.readActionRollSettlement('c',q),intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q);
  assert.equal(settlement.spotlight.count,1);
  assert.equal(settlement.evidence.result.success,outcome==='hit');
  assert.equal(draws(),faces.length);
  assert.equal(Boolean(f.rules.readPcAttack('c',q)),outcome==='hit');
  assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Close');
  f.restart();
  assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);
 });
}
const starThrow={inventory:[bladedStar],thrown:true,retention:'returned'};
function rollReviewButton(root,notice,decision,id,userId='u'){
 notice.createdTimestamp??=25000;
 const customId=notice.components[0].components.find(b=>b.custom_id.startsWith('vk2rr:'+decision+':')).custom_id;
 return {id,client:root.client,guildId:'c',channelId:'private',user:{id:userId,bot:false},message:notice,customId,
  isButton:()=>true,createdTimestamp:30000,deferReply:async()=>{},editReply:async body=>root.replies.push(body)};
}
test('Rebounding offers no extra choice on a hit and returns the weapon',async t=>{
 const {f,root,q,draws}=await attack(t,[12,5,5],starThrow);
 assert.equal(draws(),3);
 assert.equal(f.rules.rolls.readReviewNotice('c',q),null);
 assert.equal(f.rules.readThrow('c',q).retention,'returned');
 assert.equal(root.sent.some(m=>m.components?.flatMap(r=>r.components).some(b=>b.custom_id.startsWith('vk2rr:'))),false);
});
test('Rebounding accepts the exact private choice after restart and settles only the reroll',async t=>{
 const {f,root,q,draws}=await attack(t,[3,1,12,4,2,5],starThrow);
 assert.equal(draws(),2);
 const initial=f.rules.rolls.readOriginalRoll('c',q),saved=f.rules.rolls.readReviewNotice('c',q);
 const notice=root.sent.find(m=>m.id===saved.messageId),content=notice.content;
 assert.match(content,/attack missed.*reroll with disadvantage/);
 assert.equal(f.rules.readActionRollSettlement('c',q),null);
 assert.equal(f.rules.readHope('c','pc').hope,3);
 assert.equal(f.rules.readThrow('c',q),null);
 assert.throws(()=>f.rules.rolls.resolveReview('c',q,{decision:'keep',messageId:notice.id,interactionId:'forged',bindingHash:'a'.repeat(64),createdTimestamp:30000},
  {check(){},rng(){throw Error('Forged control cannot draw');}}),/review choice changed/);
 f.restart();
 root.client.emit('interactionCreate',rollReviewButton(root,notice,'reroll','other-owner','other'));
 await root.root.drain();assert.equal(draws(),2);assert.ok(root.errors.length);
 root.errors.length=0;
 notice.content='Changed terms';
 root.client.emit('interactionCreate',rollReviewButton(root,notice,'reroll','edited-notice'));
 await root.root.drain();assert.equal(draws(),2);assert.match(root.errors.at(-1)?.message,/Exact delivered owner roll review/);
 assert.equal(f.rules.rolls.readReviewChoice('c',q),null);
 notice.content=content;root.errors.length=0;
 const savedCharacter=root.repository.getCharacter;
 root.repository.getCharacter=id=>{
  const pc=savedCharacter(id);
  return id==='pc'?{...pc,data:{...pc.data,inventory:[{...bladedStar,equipped:false}]}}:pc;
 };
 root.client.emit('interactionCreate',rollReviewButton(root,notice,'reroll','unequipped-before-review'));
 await root.root.drain();assert.equal(draws(),2);assert.match(root.errors.at(-1)?.message,/Exact sheet weapon/);
 assert.equal(f.rules.rolls.readReviewChoice('c',q),null);
 root.repository.getCharacter=savedCharacter;root.errors.length=0;
 const accepted=rollReviewButton(root,notice,'reroll','take-reroll');
 root.client.emit('interactionCreate',accepted);
 await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.equal(draws(),6);
 assert.deepEqual(f.rules.rolls.readOriginalRoll('c',q),initial);
 const verdict=f.rules.rolls.readReviewChoice('c',q),effect=f.rules.readPcAttack('c',q),settlement=f.rules.readActionRollSettlement('c',q);
 assert.deepEqual(verdict.faces,[{sides:12,value:12},{sides:12,value:4},{sides:6,value:2}]);
 assert.equal(settlement.request.rollRef,'owner-reroll:take-reroll');
 assert.equal(settlement.spotlight.count,1);
 assert.equal(f.rules.readHope('c','pc').hope,4);
 assert.equal(effect.damage.total,12);
 assert.equal(f.rules.readThrow('c',q).retention,'returned');
 f.restart();
 root.client.emit('interactionCreate',accepted);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.equal(draws(),6);
 assert.deepEqual(f.rules.readActionRollSettlement('c',q),settlement);
});
test('Rebounding keep settles the original roll and prevents a later reroll',async t=>{
 const {f,root,q,draws}=await attack(t,[3,1],starThrow);
 const notice=root.sent.find(m=>m.id===f.rules.rolls.readReviewNotice('c',q).messageId);
 root.client.emit('interactionCreate',rollReviewButton(root,notice,'keep','keep-first-roll'));
 root.client.emit('interactionCreate',rollReviewButton(root,notice,'reroll','competing-reroll'));
 await root.root.drain();
 assert.equal(draws(),2);
 assert.equal(f.rules.rolls.readReviewChoice('c',q).choice.decision,'keep');
 assert.equal(f.rules.readActionRollSettlement('c',q).request.rollRef,'owner-roll:attack-roll');
 assert.equal(f.rules.readHope('c','pc').hope,4);
 assert.equal(f.rules.readPcAttack('c',q),null);
 assert.equal(f.rules.readThrow('c',q).retention,'returned');
});
test('Rebounding holds an interrupted reroll without settling or redrawing after restart',async t=>{
 const {f,root,q,draws}=await attack(t,[3,1,0],starThrow);
 const notice=root.sent.find(m=>m.id===f.rules.rolls.readReviewNotice('c',q).messageId);
 const interrupted=rollReviewButton(root,notice,'reroll','interrupted-reroll');
 root.client.emit('interactionCreate',interrupted);
 await root.root.drain();
 assert.match(root.errors.at(-1)?.message,/die out of range/);
 const verdict=f.rules.rolls.readReviewChoice('c',q);
 assert.equal(verdict.status,'held');
 assert.deepEqual(verdict.faces,[{sides:12,value:0}]);
 f.restart();root.errors.length=0;
 root.client.emit('interactionCreate',interrupted);
 await root.root.drain();
 assert.equal(draws(),3);
 assert.deepEqual(f.rules.rolls.readReviewChoice('c',q),verdict);
 assert.equal(f.rules.readActionRollSettlement('c',q),null);
 assert.equal(f.rules.readHope('c','pc').hope,3);
});
test('Versatile profiles reject altered base terms and preserve printed alternate bonuses',()=>{
 const [sword]=sheetWeapons({inventory:[castingSword]});
 assert.deepEqual(alternateWeaponProfile(sword),{...sword,trait:'Knowledge',range:'Far',damage:'d6+3'});
 assert.equal(alternateWeaponProfile({...sword,damage:'d10+5'}),null);
 const scepter={name:'Advanced Scepter',trait:'Presence',range:'Far',damage:'d6+6',damageType:'magic'};
 assert.equal(alternateWeaponProfile(scepter).damage,'d8+4');
 const sling={name:'Hand Sling',trait:'Finesse',range:'Very Far',damage:'d6+4',damageType:'physical'};
 assert.equal(alternateWeaponProfile(sling).range,'Close');
 const gun={name:'Gunblade',trait:'Agility',range:'Far',damage:'d6+6',damageType:'magic'};
 assert.deepEqual(alternateWeaponProfile(gun),{...gun,range:'Melee',damage:'d8+6',damageType:'physical'});
 assert.equal(alternateWeaponProfile({...gun,damageType:'physical'}),null);
});
const infiniteStaff={...equippedPistol,id:'infinite-staff',name:'Infinite Staff',trait:'Presence',range:'Melee',damage_die:10,damage_modifier:9,features:['Extending']};
test('Extending uses the native penalty for each actual range band before the owner rolls',async t=>{
 const [weapon]=sheetWeapons({inventory:[infiniteStaff]});
 assert.equal(hasExtending(weapon),true);
 assert.equal(hasExtending({...weapon,damage:'d10+8'}),false);
 const {f,q,plan,draws}=await attack(t,[8,5],{inventory:[infiniteStaff],initialRange:'Very Far',throwTrait:'Presence',declaration:'I extend my Infinite Staff to strike the guard across the hall.'});
 assert.match(plan.input.stakes,/Extending applies -4/);
 assert.equal(plan.prospectiveRequest.modifier,-4);
 assert.equal(f.rules.readNativeOwnerActionIntrinsic('c',q).result.success,false);
 assert.equal(f.rules.readPcAttack('c',q),null);
 assert.equal(draws(),2);
});
test('Extending hits at Close using one attack and the original printed weapon damage',async t=>{
 const {f,q,plan,draws}=await attack(t,[8,5,6],{inventory:[infiniteStaff],throwTrait:'Presence',declaration:'I extend my Infinite Staff and hit at the guard.'});
 assert.equal(plan.prospectiveRequest.modifier,-2);
 const effect=f.rules.readPcAttack('c',q);
 assert.equal(effect.damage.total,15);
 assert.equal(effect.damage.expression,'1d10+9');
 assert.equal(draws(),3);
 f.restart();
 assert.deepEqual(f.rules.readPcAttack('c',q),effect);
});
test('Omnipresent extended attacks apply mandatory disadvantage through native terms',async t=>{
 const razor={...equippedPistol,id:'razor',name:'Displacement Razor',trait:'Finesse',range:'Melee',damage_die:8,damage_modifier:3,damage_type:'magic',features:['Omnipresent']};
 const {f,q,plan,draws}=await attack(t,[8,5,3,5],{inventory:[razor],initialRange:'Very Far',throwTrait:'Finesse',declaration:'I strike the tall figure across the hall with my Displacement Razor.'});
 assert.match(plan.input.stakes,/Omnipresent.*disadvantage/);
 assert.equal(plan.prospectiveRequest.disadvantage,1);
 assert.equal(plan.prospectiveRequest.modifier,2);
 const receipt=f.rules.readPcAttack('c',q);
 assert.equal(receipt.damage.total,8);
 assert.equal(draws(),4);
 f.restart();
 assert.deepEqual(f.rules.readPcAttack('c',q),receipt);
});
test('Versatile alternate Casting Sword uses native range, trait and damage without changing its item',async t=>{
 const {f,q,plan,draws}=await attack(t,[12,5,5],{inventory:[castingSword],alternate:true,throwTrait:'Knowledge'});
 assert.equal(plan.input.effect.request.alternate,true);
 assert.match(plan.input.stakes,/Alternate Casting Sword attack \(Knowledge, Far, d6\+3 magic\)/);
 assert.equal(f.rules.readPcAttack('c',q).damage.expression,'1d6+3');
 assert.equal(draws(),3);
 assert.deepEqual(f.options.readActorSnapshot('c','pc').data.inventory,[castingSword]);
 const receipt=f.rules.readPcAttack('c',q);
 f.restart();
 assert.deepEqual(f.rules.readPcAttack('c',q),receipt);
});
test('paid target profiles require the exact printed weapon and count the right targets',()=>{
 const [wand,axe,axes]=sheetWeapons({inventory:[arcWand,{...arcWand,id:'axe',name:"Storm God's Greataxe",trait:'Strength',
  range:'Very Close',damage_die:10,damage_modifier:9},ricochetAxes]});
 assert.equal(extraTargetWeaponRule(wand).includesPrimary,false);
 assert.equal(extraTargetWeaponRule(axe).includesPrimary,false);
 assert.equal(extraTargetWeaponRule(axes).includesPrimary,true);
 assert.equal(extraTargetWeaponRule({...wand,damage:'d8+7'}),null);
 assert.equal(extraTargetWeaponRule({...wand,name:'Ricochet Axes'}),null);
});
test('Bouncing pays only for the chosen extra targets, then compares one roll with each Difficulty',async t=>{
 const {f,q,plan,draws}=await attack(t,[7,4,5],{inventory:[arcWand],profileRef:'adversary:pale-court-fixer',pairedFeature:'Bouncing',throwTrait:'Presence',stressMarked:4,extraTargets:2});
 assert.match(plan.input.stakes,/Rolling marks 2 Stress \(Bouncing\)/);
 assert.equal(draws(),3);
 const receipt=f.rules.readPcAttack('c',q),cost=f.rules.readPcAttackCost('c',q);
 assert.deepEqual(receipt.targets.map(target=>[target.npcId,target.hit]),[['npc',false],['second',true],['extra-0',true]]);
 assert.equal(f.rules.inspectEncounterNpc('c','s','extra-1',f.options).hp.current,0);
 assert.deepEqual(receipt.minionOverflow.map(v=>v.npcId),['extra-1']);
 assert.equal(cost.stressAfter.current-cost.stressBefore.current,2);
 f.restart();
 assert.deepEqual(f.rules.readPcAttack('c',q),receipt);
 assert.deepEqual(f.rules.readPcAttackCost('c',q),cost);
});
test('Ricochet Axes prices both chosen targets and resolves one attack across their separate Difficulties',async t=>{
 const {f,q,plan,draws}=await attack(t,[7,4,5],{inventory:[ricochetAxes],profileRef:'adversary:pale-court-fixer',pairedFeature:'Bouncing',throwTrait:'Agility',stressMarked:4,paidAdds:1,extraTargets:1,secondRange:'Far'});
 assert.match(plan.input.stakes,/Rolling marks 2 Stress \(Bouncing\)/);
 assert.equal(draws(),3);
 const receipt=f.rules.readPcAttack('c',q),cost=f.rules.readPcAttackCost('c',q);
 assert.deepEqual(receipt.targets.map(target=>[target.npcId,target.hit]),[['npc',false],['second',true]]);
 assert.equal(receipt.damage.expression,'1d6+11');
 assert.equal(cost.stressAfter.current-cost.stressBefore.current,2);
 assert.equal(f.rules.inspectEncounterNpc('c','s','extra-0',f.options).hp.current,0);
 assert.deepEqual(receipt.minionOverflow.map(v=>v.npcId),['extra-0']);
 f.restart();
 assert.deepEqual(f.rules.readPcAttack('c',q),receipt);
 assert.deepEqual(f.rules.readPcAttackCost('c',q),cost);
});
test('Ricochet Axes can pay for a single chosen target and retains that cost on a miss',async t=>{
 const {f,q,plan,draws}=await attack(t,[7,4],{inventory:[ricochetAxes],profileRef:'adversary:pale-court-fixer',pairedFeature:'Bouncing',throwTrait:'Agility',stressMarked:5,paidAdds:0});
 assert.match(plan.input.stakes,/Rolling marks 1 Stress \(Bouncing\)/);
 assert.deepEqual(plan.input.effect.request.additionalTargets,[]);
 assert.equal(draws(),2);
 assert.equal(f.rules.readPcAttack('c',q),null);
 assert.equal(f.rules.readPcAttackCost('c',q).stressAfter.current,6);
 assert.equal(f.rules.inspectEncounterNpc('c','s','second',f.options).hp.current,1);
});
for(const item of [
 {weapon:returningAxe,faces:[1,3],trait:'Finesse',range:'Very Close',retention:'returned',reply:'Thrown weapon returned'},
 {weapon:javelins,faces:[12,5,6],trait:'Agility',range:'Far',retention:'stockpiled',reply:'Stockpiled weapon remains ready'},
 {weapon:chakram,faces:[1,3],trait:'Finesse',range:'Very Close',retention:'returned',reply:'Thrown weapon returned',miss:true}
]){
 test(`special throw retains ${item.weapon.name} through a verified owner roll`,async t=>{
  const {f,root,q,draws,narration}=await attack(t,item.faces,{inventory:[item.weapon],thrown:true,
   throwTrait:item.trait,throwRange:item.range,retention:item.retention});
  const receipt=f.rules.readThrow('c',q);
  assert.equal(receipt.retention,item.retention);
  if(item.miss){
   assert.equal(f.rules.readPcAttack('c',q),null);
   assert.equal(receipt.feature,'Ricochet');
  }
  assert.equal(receipt.revision,0,'unchanged carried inventory does not create a new revision');
  assert.equal(draws(),item.faces.length);
  assert.equal(narration().committedIntrinsicEffect.weaponRetention,item.retention);
  assert.ok(root.replies.some(row=>row.content?.includes(item.reply)));
  f.restart();
  const snapshot=f.options.readActorSnapshot('c','pc');
  assert.deepEqual(snapshot.data.inventory,[item.weapon]);
  assert.equal(f.rules.readNativeOwnerActionIntrinsic('c',q).weaponDispositionRef,receipt.id);
 });
}
for(const [name,faces,hit] of [['hit',[12,5,6],true],['miss',[1,3],false]]){
 test(`ordinary weapon throw persists its disposition on a ${name}`,async t=>{
  const inventory=[{id:'axe',name:'Axe',equipped:true,weapon_slot:'primary',hands:1,tier:1,trait:'Strength',range:'Melee',damage_die:8,damage_modifier:0,damage_type:'physical'}];
  const {f,root,q,draws,narration}=await attack(t,faces,{inventory,thrown:true});
  const consequence=f.rules.readNativeOwnerActionIntrinsic('c',q);
  assert.equal(consequence.result.success,hit);
  const thrown=f.rules.readThrow('c',q);
  assert.equal(consequence.weaponDispositionRef,thrown.id);
  assert.equal(draws(),hit?3:2);
  assert.equal(Boolean(f.rules.readPcAttack('c',q)),hit);
  assert.equal(narration().committedIntrinsicEffect.weaponThrown,true);
  assert.ok(root.replies.some(row=>row.content?.includes('Thrown weapon unequipped')));
  f.restart();
  const data=f.options.readActorSnapshot('c','pc').data;
  assert.deepEqual(data.inventory[0].disposition,{kind:'thrown',sceneId:'s',receiptRef:thrown.id});
  assert.equal(data.inventory[0].equipped,false);
  assert.ok(!sheetWeapons(data).some(weapon=>weapon.name==='Axe'));
  assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),consequence);
  if(hit)await recoverAxe(f,root,thrown);
 });
}
async function recoverAxe(f,root,thrown){
 await confirmAxeChange(f,root,{utterance:'I pick up my axe.',operation:'recovery',offer:'Retrieve Axe?',reply:'Recovered Axe.'});
 const held=f.options.readActorSnapshot('c','pc').data.inventory[0];
 assert.equal(held.disposition,undefined);
 assert.equal(held.equipped,false);
 await confirmAxeChange(f,root,{utterance:'I ready my axe again.',operation:'equip',offer:'Equip Axe?',reply:'Equipped Axe.'});
 assert.ok(sheetWeapons(f.options.readActorSnapshot('c','pc').data).some(weapon=>weapon.name==='Axe'));
 assert.deepEqual(f.rules.readThrow('c',thrown.proof.requestRef),thrown,'recovering does not erase original provenance');
}
async function confirmAxeChange(f,root,{utterance,operation,offer,reply}){
 const source=await f.authoredSource('pc',utterance);
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'gear',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const option=history[0].toolResults[0].result.operations.find(value=>value.action.kind==='equipment.offer_'+operation&&!value.action.parameters.equip);
   assert.ok(option);
   const {reason,...proposal}=option;
   proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:source.text};
   return {toolCalls:[{id:'recover',name:'action_propose',arguments:proposal}]};
  }
  assert.equal(history[1].toolResults[0].result.operation,'weapon_'+operation+'_offer');
  return {text:'There is a moment of quiet by the door.',materialClaims:[]};
 }};
 f.restart();
 const origin=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});
 await root.root.drain();
 assert.deepEqual(root.errors,[]);
 const message=root.sent.find(value=>value.content?.startsWith(offer));
 assert.ok(message);
 assert.equal(f.options.readActorSnapshot('c','pc').data.inventory[0].equipped,false);
 const customId=message.components[0].components[0].custom_id;
 root.client.emit('interactionCreate',{id:operation+'-axe',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message,customId,
  isButton:()=>true,deferReply:async()=>{},editReply:async payload=>root.replies.push(payload)});
 await root.root.drain();
 assert.deepEqual(root.errors,[]);
 assert.ok(root.replies.some(value=>value.content===reply));
}
test('a hit draws Proficiency damage once and marks the minion target, which is defeated',async t=>{
 const {f,root,q,plan,hpBefore,draws,narration}=await attack(t,[12,5,6]);
 assert.equal(plan.input.difficulty,10,'the target Difficulty, not the model Difficulty');
 assert.equal(draws(),3,'two Duality Dice and one damage die');
 const hit=f.rules.readPcAttack('c',q);assert.equal(hit.damage.total,6);assert.equal(hit.marks,hpBefore);assert.equal(hit.defeated,true);
 assert.equal(f.rules.inspectEncounterNpc('c','s','npc',f.options).hp.current,0);
 assert.match(root.replies.find(v=>v.content?.includes('Success with Hope'))?.content??'',/Hit: 6 physical damage, target marks 1 HP and is defeated/);
 assert.deepEqual(narration().committedIntrinsicEffect.attack,{damage:6,damageType:'physical',hpMarked:1,defeated:true});
 assert.equal(narration().committedReceipt.effect,'npc_defeated');
 assert.ok(root.sent.some(m=>m.content==='The shot lands and the figure crumples against the door.'),'the cited defeat publishes without repair');
 assert.doesNotMatch(JSON.stringify(root.sent),/PRIVATE_NPC_CANARY/);
});
test('Reliable supplies the qualifying +1 and lets the owner hit on an exact tie',async t=>{
 const {f,q,plan,draws}=await attack(t,[4,3,6],{weaponFeature:'; Reliable: +1 to attack rolls'});
 assert.equal(plan.input.difficulty,10);
 assert.equal(plan.prospectiveRequest.modifier,3);
 assert.equal(f.rules.readPcAttack('c',q).defeated,true);
 assert.equal(draws(),3);
});

test('the owner can roll and settle an attack with a structured equipped sheet item',async t=>{
 const {f,q,plan,draws,narration}=await attack(t,[12,5,6],{inventory:[equippedPistol]});
 const hit=f.rules.readPcAttack('c',q);
 assert.equal(hit.damage.total,6);
 assert.equal(draws(),3);
 assert.match(plan.input.effect.request.weapon.itemHash,/^[a-f0-9]{64}$/);
 assert.equal(hit.weapon.itemHash,plan.input.effect.request.weapon.itemHash);
 assert.ok(!JSON.stringify(narration()).includes(hit.weapon.itemHash));
});

test('weapon attacks use the same source-owned defensive Difficulty as Spellcast',async t=>{
 const {f,q,plan,draws}=await attack(t,[8,4],{profileRef:'adversary:ritual-enforcement-team'});
 assert.equal(plan.input.difficulty,15,'Stack Formation increases base Difficulty 14 at full HP');
 assert.equal(f.rules.readPcAttack('c',q),null,'14 would have hit without the source-owned modifier');
 assert.equal(draws(),2);
});
test('the runtime reads existing private world relationships for Local Mesh without disclosing them',async t=>{
 const profileRef='adversary:static-wraith';
 const {f,root,q,plan,draws}=await attack(t,[3,5],{profileRef,localMesh:true});
 assert.equal(plan.input.difficulty,f.catalog.findAdversary(profileRef).template.difficulty+1);
 assert.equal(f.rules.readPcAttack('c',q),null);
 assert.equal(draws(),2);
 assert.doesNotMatch(JSON.stringify(root.sent),/PRIVATE_MESH_CANARY|world-authorship/);
});
test('a miss draws no damage and leaves the target untouched',async t=>{
 const {f,q,hpBefore,draws}=await attack(t,[1,3]);
 assert.equal(draws(),2);assert.equal(f.rules.readPcAttack('c',q),null);assert.equal(f.rules.inspectEncounterNpc('c','s','npc',f.options).hp.current,hpBefore);
});

// P0-02-M.02: printed secondary-weapon slot features for primary weapon attacks.
test('secondary weapon slot features follow the printed SRD row, range and slots',async t=>{
 const {createHash}=await import('node:crypto'),hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
 const primary={...equippedPistol,weapon_slot:'primary',hands:1,tier:1},weapon={itemHash:hash(primary)};
 const shortsword={id:'blade',name:'Shortsword',equipped:true,weapon_slot:'secondary',hands:1,tier:1,trait:'Agility',range:'Melee',damage_die:8,damage_modifier:0,damage_type:'physical'};
 const sheet=extra=>({inventory:[primary,...extra]});
 assert.deepEqual(secondaryWeaponBonus(sheet([shortsword]),weapon,'Melee'),{feature:'Paired',damage:2,itemHash:hash(shortsword)});
 assert.equal(secondaryWeaponBonus(sheet([shortsword]),weapon,'Very Close'),null,'Paired applies only within Melee');
 assert.equal(secondaryWeaponBonus(sheet([{...shortsword,damage_modifier:3}]),weapon,'Melee'),null,'a mismatched profile gets no printed feature');
 assert.equal(secondaryWeaponBonus(sheet([{...shortsword,equipped:false}]),weapon,'Melee'),null,'an unequipped secondary grants nothing');
 assert.equal(secondaryWeaponBonus(sheet([shortsword]),{itemHash:hash(shortsword)},'Melee'),null,'only attacks with the primary weapon benefit');
 const runes={id:'runes',name:'Improved Focus Runes',equipped:true,weapon_slot:'secondary',hands:1,tier:2,trait:'Instinct',range:'Very Close',damage_die:6,damage_modifier:2,damage_type:'magic'};
 assert.equal(secondaryWeaponBonus(sheet([runes]),weapon,'Very Close').damage,1);assert.equal(secondaryWeaponBonus(sheet([runes]),weapon,'Close'),null);
 const shield={id:'shield',name:'Spiked Shield',equipped:true,weapon_slot:'secondary',hands:1,tier:2,trait:'Strength',range:'Melee',damage_die:6,damage_modifier:2,damage_type:'physical'};
 assert.equal(secondaryWeaponBonus(sheet([shield]),weapon,'Melee').feature,'Double Duty');
});
test('Trusty adds +1 to attack rolls with the primary weapon through native roll terms',async t=>{
 const hammer={id:'hammer',name:'Tinker’s Hammer',equipped:true,weapon_slot:'secondary',hands:1,tier:3,trait:'Strength',range:'Melee',damage_die:8,damage_modifier:4,damage_type:'physical'};
 const {f,q,plan}=await attack(t,[4,3,6],{inventory:[{...equippedPistol,weapon_slot:'primary',hands:1,tier:1},hammer]});
 assert.equal(plan.input.effect.request.weapon.name,'Compact Pistol');
 assert.equal(plan.prospectiveRequest.modifier,3,'Finesse 2 plus Trusty 1');
 assert.equal(f.rules.readPcAttack('c',q).defeated,true,'the +1 turns an exact tie into a hit');
});

// P0-02-M.02: Devastating, the owner's paid choice before the attack roll.
const devastatingWeapon={...equippedPistol,name:'Bec de Corbin',trait:'Agility',range:'Very Close',damage_die:10,damage_modifier:9,features:['Devastating']};
test('Devastating marks the last Stress slot before drawing and uses a d20 damage die',async t=>{
 const hit=await attack(t,[12,5,17],{inventory:[devastatingWeapon],devastating:true,throwTrait:'Agility',stressMarked:5}),{f,q,plan}=hit;
 assert.equal(plan.input.effect.request.devastating,true);
 assert.match(plan.input.stakes,/Rolling marks 1 Stress \(Devastating\)/,'the roll notice discloses the cost before the press');
 const attackRow=f.rules.readPcAttack('c',q);assert.equal(attackRow.damage.expression,'1d20+9');assert.equal(attackRow.damage.total,26);
 const cost=f.rules.readPcAttackCost('c',q);assert.equal(cost.stressAfter.current,cost.stressBefore.current+1);
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,cost.stressAfter.current);
});
test('Devastating is paid on a miss and is not offered without an unmarked Stress slot',async t=>{
 const {f,q}=await attack(t,[1,3],{inventory:[devastatingWeapon],devastating:true,throwTrait:'Agility'});
 assert.equal(f.rules.readPcAttack('c',q),null);assert.equal(f.rules.readPcAttackCost('c',q).stressAfter.current,f.rules.readPcAttackCost('c',q).stressBefore.current+1);
 await assert.rejects(attack(t,[12,5,17],{inventory:[devastatingWeapon],devastating:true,throwTrait:'Agility',stressMarked:6}),'no Devastating option without an unmarked Stress slot, so no plan');
});
test('Devastating charges Stress before the critical clears it',async t=>{
 const {f,q}=await attack(t,[8,8,17],{inventory:[devastatingWeapon],devastating:true,throwTrait:'Agility'});
 const cost=f.rules.readPcAttackCost('c',q);
 assert.equal(cost.stressAfter.current,1);
 assert.equal(f.rules.readActionRollSettlement('c',q).effects.stressCleared,1);
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,0);
 assert.equal(f.rules.readPcAttack('c',q).damage.criticalBonus,20);
});

// SRD 2.0 pp. 50,52,93: the native condition window supplies the compulsory target advantage.
test('Vulnerable target from committed Jinx grants one mandatory attack advantage',async t=>{
 const {f,q,plan,draws}=await attack(t,[5,2,4,3],{withJinx:true,inventory:[equippedPistol]});
 assert.equal(plan.prospectiveRequest.advantage,1);
 assert.equal(plan.prospectiveRequest.disadvantage,0);
 assert.ok(plan.prospectiveRequest.termProof.modifiers.some(v=>v.stackKey==='weapon:target-vulnerable'));
 assert.equal(draws(),4,'two duality dice, one advantage die, one damage die');
 assert.equal(f.rules.inspectEncounterNpc('c','s','npc',f.options).hp.current,0);
 assert.ok(f.rules.rolls.readRequest('c',q));
});


// Veiled City MODERN_EQUIPMENT.md / SRD 2.0 p. 57: shared Aimed and owner Stress waiver.
const huntingRifle={...equippedPistol,name:'Hunting Rifle',trait:'Agility',range:'Very Far',damage_die:8,damage_modifier:3,features:['Aimed']};
test('Hunting Rifle Aimed proximity uses mandatory disadvantage before the owner rolls',async t=>{
 const {f,q,plan,draws}=await attack(t,[12,5,2,4],{inventory:[huntingRifle],initialRange:'Very Close',throwTrait:'Agility',declaration:'I shoot the tall figure with my Hunting Rifle.'});
 assert.equal(plan.prospectiveRequest.disadvantage,1);
 assert.match(plan.input.stakes,/Aimed.*disadvantage/);
 assert.equal(f.rules.readPcAttackCost('c',q),null);
 assert.equal(f.rules.readPcAttack('c',q).damage.total,7);
 assert.equal(draws(),4);
});
test('Hunting Rifle Aimed waiver pays one owner-selected Stress before dice even on a miss',async t=>{
 const {f,q,plan,draws}=await attack(t,[1,2],{inventory:[huntingRifle],initialRange:'Very Close',ignoreAimed:true,throwTrait:'Agility',declaration:'I mark a Stress to ignore Aimed and shoot the tall figure with my Hunting Rifle.'});
 assert.equal(plan.input.effect.request.ignoreAimed,true);
 assert.equal(plan.prospectiveRequest.disadvantage,0);
 assert.match(plan.input.stakes,/marks 1 Stress.*Aimed/);
 assert.equal(f.rules.readPcAttackCost('c',q).feature,'Aimed');
 assert.equal(f.rules.readPcAttackCost('c',q).stressAfter.current,1);
 assert.equal(f.rules.readPcAttack('c',q),null);
 assert.equal(draws(),2);
});

// Veiled City Modern Equipment: ammunition is narrative, not a tracked resource.
const servicePistol={...equippedPistol,id:'service-pistol',name:'Service Pistol',range:'Far',damage_die:6,damage_modifier:2,weapon_slot:'primary',hands:1,tier:1};
test('Service Pistol resolves a native attack without ammunition costs or reload state',async t=>{
 const item={...servicePistol,ammo:0};
 const {f,q,plan,draws}=await attack(t,[12,1,4],{inventory:[item],declaration:'I shoot the tall figure with my Service Pistol.'});
 assert.equal(draws(),3);
 assert.doesNotMatch(plan.input.stakes,/Spend 1 Ammo/);
 assert.equal(f.rules.readPcAttackCost('c',q),null);
 assert.ok(f.rules.readPcAttack('c',q));
 assert.equal(Object.hasOwn(f.rules.readNativeOwnerActionIntrinsic('c',q),'weaponAmmoRef'),false);
 assert.equal(f.options.readActorSnapshot('c','pc').data.inventory[0].ammo,0);
});

test('P1-03-E committed owner encounter result contributes existing interaction weight only for its bound provisional target',async t=>{
 const {f,root,q}=await attack(t,[12,1,6],{provisionalNpc:true});
 const hit=f.rules.readPcAttack('c',q);assert.ok(hit);assert.deepEqual(hit.targetBindings,[{actorId:'npc',controlRevision:'1'}]);
 const causes=root.root.recallStore.readCauses('c'),actor=root.root.sceneStore.readers.readActor('c','npc');
 const interactions=causes.filter(c=>c.kind==='interaction');
 assert.equal(interactions.length,1,JSON.stringify([causes,root.errors]));assert.deepEqual(interactions[0].targetRefs,[actor.worldIdentityRef]);
 const before=structuredClone(interactions[0]);f.restart();assert.deepEqual(root.root.recallStore.readCause('c',before.id),before);
 assert.equal(root.root.world.recordResolvedInteraction('c','invented-narrative',q).length,0);
 assert.equal(root.root.world.recordResolvedInteraction('c','invented-narrative','invented-request').length,0);
 assert.deepEqual(root.root.recallStore.readCauses('c'),causes);
 assert.ok(!root.root.knowledgeStore.candidateRefs('c','s').includes(actor.worldIdentityRef));
});

const dualWeapon={...equippedPistol,id:'warded',name:'Warded Carbine',trait:'Agility',range:'Far',damage_die:10,damage_modifier:4,damage_type:'physical/magic',features:['Otherworldly']};
test('Otherworldly normalizes only exact printed dual damage profiles',()=>{
 for(const [prefix,damage_modifier] of [['',0],['Improved ',3],['Advanced ',6],['Legendary ',9]]){
  const item={...dualWeapon,name:prefix+'Shadowblade',trait:'Presence',range:'Melee',damage_die:8,damage_modifier};
  for(const damage_type of ['physical','magic','physical/magic','phy/mag']){
   const [w]=sheetWeapons({inventory:[{...item,damage_type}]});assert.equal(w.damageType,'physical/magic');
  }
  assert.ok(!sheetWeapons({inventory:[{...item,damage_modifier:damage_modifier+1}]}).some(w=>w.name===item.name));
 }
 assert.ok(!sheetWeapons({inventory:[{...dualWeapon,name:'Forged Dual Weapon'}]}).some(w=>w.name==='Forged Dual Weapon'));
});
for(const selection of ['physical','magic'])test('Otherworldly '+selection+' choice follows the recorded hit, survives restart and does not reroll',async t=>{
 const {f,root,q,draws}=await attack(t,[12,5,6],{inventory:[dualWeapon],throwTrait:'Agility',profileRef:'adversary:ritual-enforcement-team',declaration:'I fire my Warded Carbine at the figure.'});
 assert.equal(draws(),2);assert.equal(f.rules.readPcAttack('c',q),null);assert.equal(f.rules.readActionRollSettlement('c',q),null);
 const original=f.rules.rolls.readOriginalRoll('c',q),saved=f.rules.rolls.readReviewNotice('c',q),notice=root.sent.find(m=>m.id===saved.messageId);
 assert.equal(saved.reviewKind,'damage_type');assert.match(notice.content,/attack succeeded.*Choose physical or magic/);
 assert.throws(()=>f.rules.rolls.resolveReview('c',q,{decision:selection,messageId:notice.id,interactionId:'forged',bindingHash:'a'.repeat(64),createdTimestamp:30000},{check(){},rng(){throw Error('Forged control cannot draw');}}),/review choice changed/);
 f.restart();root.client.emit('interactionCreate',rollReviewButton(root,notice,selection,'other-owner','other'));await root.root.drain();assert.ok(root.errors.length);assert.equal(draws(),2);root.errors.length=0;
 const content=notice.content;notice.content='Altered terms';root.client.emit('interactionCreate',rollReviewButton(root,notice,selection,'altered-control'));await root.root.drain();assert.ok(root.errors.length);assert.equal(draws(),2);root.errors.length=0;notice.content=content;
 const accepted=rollReviewButton(root,notice,selection,'chosen-damage');
 root.client.emit('interactionCreate',accepted);await root.root.drain();assert.deepEqual(root.errors,[]);
 const hit=f.rules.readPcAttack('c',q),verdict=f.rules.rolls.readReviewChoice('c',q);
 assert.equal(hit.damageType,selection);assert.equal(hit.damage.total,10);assert.equal(verdict.choice.decision,selection);assert.deepEqual(verdict.faces,[]);assert.equal(draws(),3);assert.deepEqual(f.rules.rolls.readResultForRequest('c',q),original);
 f.restart();root.client.emit('interactionCreate',accepted);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws(),3);assert.deepEqual(f.rules.readPcAttack('c',q),hit);
});
test('Otherworldly miss has no damage choice and no damage dice',async t=>{
 const {f,q,draws}=await attack(t,[1,2],{inventory:[dualWeapon],throwTrait:'Agility',profileRef:'adversary:ritual-enforcement-team',declaration:'I fire my Warded Carbine at the figure.'});
 assert.equal(draws(),2);assert.equal(f.rules.rolls.readReviewNotice('c',q),null);assert.equal(f.rules.readPcAttack('c',q),null);
});

test('Dueling uses shared advantage dice against an isolated target',async t=>{
 const inventory=[{...equippedPistol,name:'Meridian Cutlass',trait:'Presence',range:'Melee',damage_die:10,damage_modifier:5}];
 const {f,q,plan,draws}=await attack(t,[12,5,4,6],{inventory,throwTrait:'Presence',initialRange:'Melee',profileRef:'adversary:ritual-enforcement-team',declaration:'I attack the isolated enemy with my Meridian Cutlass.'});
 assert.equal(draws(),4);
 assert.ok(plan.prospectiveRequest.termProof.modifiers.some(m=>m.stackKey==='weapon:position-odds'&&m.kind==='advantage'));
 assert.equal(f.rules.readPcAttack('c',q).damage.total,11);
});

test('Destructive settles direct damage and area Stress in the native owner transaction',async t=>{
 const inventory=[{...equippedPistol,name:'Sledge Axe',trait:'Strength',range:'Melee',damage_die:12,damage_modifier:13,tier:4,hands:2,weapon_slot:'primary'}];
 const {f,q,draws}=await attack(t,[12,5,3],{inventory,level:8,throwTrait:'Strength',initialRange:'Melee',profileRef:'adversary:ritual-enforcement-team',declaration:'I swing my Sledge Axe at the enemy.'});
 const hit=f.rules.readPcAttack('c',q);
 assert.equal(draws(),3);
 assert.equal(hit.areaStress.feature,'Destructive');
 assert.equal(hit.areaStress.triggers,1);
 assert.ok(hit.areaStress.outcomes.every(v=>v.actorId==='npc'));
 const saved=structuredClone(hit);f.restart();assert.deepEqual(f.rules.readPcAttack('c',q),saved);
});

const grappler={...equippedPistol,id:'grappler',name:'Grappler',damage_die:6,features:['Hooked']};
for(const [label,faces,expected] of [['hit',[12,4,3],'Melee'],['miss',[3,1],'Close']]){
 test('SRD pp. 66-69: forced movement complete tracked pairs on '+label,async t=>{
  const {f,q,plan,draws,narration}=await attack(t,faces,{inventory:[grappler],forced:true,forcedPair:true,declaration:'I attack the tall figure with my Grappler and pull it to me on a hit.'});
  const request=plan.input.effect.request;
  assert.equal(request.npcId,'npc');assert.equal(request.forcedMovement.updates.length,2);
  assert.match(plan.input.stakes,/On a hit, you can choose to pull/);
  assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,expected);
  assert.equal(f.rules.inspectEncounterRange('c','s','npc','forced-observer',f.options).band,label==='hit'?'Close':'Far');
  assert.equal(f.rules.inspectEncounterRange('c','s','pc','forced-observer',f.options).band,'Close');
  assert.equal(draws(),faces.length);
  assert.equal(f.rules.readActionRollSettlement('c',q).spotlight.count,1);
  const hit=f.rules.readPcAttack('c',q);
  if(label==='hit'){
   assert.equal(hit.forcedMovement.prevented,false);
   assert.equal(narration().committedIntrinsicEffect.attack.forcedMovement,'Melee');
   assert.ok(narration().committedReceipts.some(v=>v.effect==='forced_movement'));
  }else assert.equal(hit,null);
  f.restart();
  assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,expected);
  assert.equal(f.rules.inspectEncounterRange('c','s','npc','forced-observer',f.options).band,label==='hit'?'Close':'Far');
  assert.deepEqual(f.rules.readPcAttack('c',q),hit);
 });
}
test('Veiled City Predatory Grace prevents first successful forced movement',async t=>{
 const {f,q,draws,narration}=await attack(t,[12,12,1],{inventory:[grappler],profileRef:'adversary:pale-court-knight',forced:true,declaration:'I attack the tall figure with my Grappler and pull it to me.'});
 const hit=f.rules.readPcAttack('c',q);
 assert.equal(hit.forcedMovement.prevented,true);
 assert.equal(hit.forcedMovement.prevention.feature,'Predatory Grace');
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Close');
 assert.equal(narration().committedIntrinsicEffect.attack.forcedMovement,'prevented');
 assert.equal(draws(),3);
 f.restart();assert.deepEqual(f.rules.readPcAttack('c',q),hit);
});

for(const [name,trait,range,die,modifier,type,feature,destination,initialRange] of [
 ['Rocket Maul','Strength','Melee',10,7,'magic','Concussive','Far','Melee'],
 ['Swinging Ropeblade','Presence','Close',8,9,'physical','Grappling','Melee','Close']
])for(const [outcome,faces] of [['Hope hit',[12,3,1]],['Fear hit',[7,12,1]],['miss',[1,2]]]){
 test(feature+' conditional Hope and forced range: '+outcome,async t=>{
  const inventory=[{...equippedPistol,name,trait,range,damage_die:die,damage_modifier:modifier,damage_type:type,features:[feature]}];
  const {f,q,plan,draws}=await attack(t,faces,{inventory,throwTrait:trait,forced:true,initialRange,profileRef:'adversary:ritual-enforcement-team',declaration:'I attack the enemy with '+name+' and spend Hope on '+feature+' to move the enemy to '+destination+' if I hit.'});
  const receipt=f.rules.readActionRollSettlement('c',q),hit=f.rules.readPcAttack('c',q);
  assert.deepEqual(plan.successHopeCost,{feature,amount:1});
  assert.equal(draws(),faces.length);
  assert.equal(receipt.effects.hopeSpent,outcome==='miss'?undefined:1);
  assert.equal(receipt.after.hope.hope,receipt.before.hope.hope+receipt.effects.hopeGain-(outcome==='miss'?0:1));
  assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,outcome==='miss'?initialRange:destination);
  if(outcome==='miss')assert.equal(hit,null);else assert.equal(hit.forcedMovement.rule.anchorBand,destination);
  f.restart();assert.deepEqual(f.rules.readActionRollSettlement('c',q),receipt);assert.deepEqual(f.rules.readPcAttack('c',q),hit);
 });
}

for(const [feature,condition,inventory,trait] of [
 ['Grappling','Restrained',[{...equippedPistol,name:'Swinging Ropeblade',trait:'Presence',damage_die:8,damage_modifier:9,features:['Grappling']}],'Presence'],
 ['Entangling','Vulnerable',[{...inventoryExchangeCatalog('Dagger'),id:equippedPistol.id,equipped:true},{id:'wire',name:'Razor Wire',equipped:true,weapon_slot:'secondary',trait:'Finesse',range:'Very Close',damage_die:6,damage_modifier:3,damage_type:'physical',features:['Entangling']}],'Finesse']
])for(const [label,faces] of [['hit',[12,3,1]],['miss',[1,2]]]){
 test(feature+' uses paid temporary condition on '+label,async t=>{
  const {f,q,plan,draws}=await attack(t,faces,{inventory,throwTrait:trait,successCondition:condition,initialRange:'Melee',profileRef:'adversary:ritual-enforcement-team',declaration:'I attack with '+inventory[0].name+' and spend a Hope to apply '+condition+' on a hit using '+feature+'.'});
  assert.equal(draws(),faces.length);
  assert.deepEqual(plan.successHopeCost,{feature,amount:1});
  const settlement=f.rules.readActionRollSettlement('c',q),hit=f.rules.readPcAttack('c',q);
  assert.equal(settlement.effects.hopeSpent,label==='hit'?1:undefined);
  assert.equal(hit?.appliedCondition,label==='hit'?condition:undefined);
  const active=()=>f.rules.readNativeNpcConditionWindow('c','npc').conditions.filter(v=>v.status==='active'&&v.condition===condition);
  assert.equal(active().length,label==='hit'?1:0);
  f.restart();assert.equal(active().length,label==='hit'?1:0);assert.deepEqual(f.rules.readPcAttack('c',q),hit);
 });
}

for(const [feature,secondary] of [
 ['Follow-Up',{id:'hatchet',name:'Hatchet',equipped:true,weapon_slot:'secondary',trait:'Agility',range:'Melee',damage_die:8,damage_modifier:0,damage_type:'physical',features:['Follow-Up']}],
 ['Charged',{id:'gauntlet',name:'Powered Gauntlet',equipped:true,weapon_slot:'secondary',trait:'Knowledge',range:'Close',damage_die:6,damage_modifier:4,damage_type:'physical',features:['Charged']}]
])for(const [label,faces] of [['hit',[12,3,2,3]],['critical',[6,6,2,3]],['miss',[1,2]]]){
 test(feature+' adds one paid proficiency die on '+label,async t=>{
  const inventory=[{...inventoryExchangeCatalog('Dagger'),id:equippedPistol.id,equipped:true},secondary];
  const {f,q,plan,draws}=await attack(t,faces,{inventory,successProficiency:feature,initialRange:'Melee',profileRef:'adversary:ritual-enforcement-team',declaration:'I attack with my Dagger and use '+feature+' for one Stress on a hit.'});
  const receipt=f.rules.readActionRollSettlement('c',q),hit=f.rules.readPcAttack('c',q);
  assert.deepEqual(plan.successStressCost,{feature,amount:1});
  assert.equal(draws(),faces.length);
  assert.equal(receipt.effects.stressSpent,label==='miss'?undefined:1);
  if(label==='miss')assert.equal(hit,null);else{
   assert.equal(hit.damage.expression,'2d8+1');assert.equal(hit.damage.proficiencyBonus,1);
   assert.equal(hit.damage.total,6+(label==='critical'?16:0));
  }
  f.restart();assert.deepEqual(f.rules.readActionRollSettlement('c',q),receipt);assert.deepEqual(f.rules.readPcAttack('c',q),hit);
 });
}

for(const [label,faces] of [['hit',[12,3,2,3]],['critical',[6,6,2,3]],['miss',[1,2]]]){
 test('Greedy spends one handful only on successful damage: '+label,async t=>{
  const inventory=[{...equippedPistol,name:'Midas Scythe',trait:'Knowledge',range:'Melee',damage_die:10,damage_modifier:9,damage_type:'magic',features:['Greedy']}],gold={handfuls:0,bags:1,chests:0};
  const {f,q,plan,draws}=await attack(t,faces,{inventory,gold,throwTrait:'Knowledge',successProficiency:'Greedy',initialRange:'Melee',profileRef:'adversary:ritual-enforcement-team',declaration:'I attack with my Midas Scythe and spend a handful of gold on Greedy if I hit.'});
  const hit=f.rules.readPcAttack('c',q),expected=label==='miss'?gold:{handfuls:9,bags:0,chests:0};
  assert.equal(draws(),faces.length);
  assert.deepEqual(plan.successGoldCost.before,gold);
  assert.deepEqual(f.rules.projectGoldBalance('c','pc','u',gold),expected);
  if(label==='miss')assert.equal(hit,null);else{assert.equal(hit.damage.expression,'2d10+9');assert.equal(hit.damage.total,14+(label==='critical'?20:0));assert.deepEqual(hit.goldCost.after,expected);}
  assert.equal(f.rules.readActionRollSettlement('c',q).effects.stressSpent,undefined);
  f.restart();assert.deepEqual(f.rules.projectGoldBalance('c','pc','u',gold),expected);assert.deepEqual(f.rules.readPcAttack('c',q),hit);
 });
}

const siphoning={...equippedPistol,name:'Siphoning Gauntlets',trait:'Presence',range:'Melee',damage_die:10,damage_modifier:9,damage_type:'magic',features:['Lifestealing']};
for(const selection of ['hp','stress'])test('Lifestealing selects '+selection+' only after a saved six',async t=>{
 const {f,root,q,draws}=await attack(t,[12,5,6,3],{inventory:[siphoning],throwTrait:'Presence',initialRange:'Melee',hpMarked:2,stressMarked:2,profileRef:'adversary:ritual-enforcement-team',declaration:'I attack the guard with my Siphoning Gauntlets.'});
 assert.equal(draws(),3);assert.equal(f.rules.readPcAttack('c',q),null);
 const saved=f.rules.rolls.readReviewNotice('c',q),notice=root.sent.find(m=>m.id===saved.messageId);
 assert.equal(saved.reviewKind,'recovery_resource');assert.match(notice.content,/Recovery d6: 6/);
 f.restart();root.client.emit('interactionCreate',rollReviewButton(root,notice,selection,'life-recovery'));await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.equal(draws(),4);
 const receipt=f.rules.readActionRollSettlement('c',q),hit=f.rules.readPcAttack('c',q);
 assert.equal(receipt.successRecovery.face,6);assert.equal(receipt.successRecovery.rule.resource,selection);assert.equal(receipt.successRecovery.cleared,1);assert.equal(receipt.after.defenses.hp.current,selection==='hp'?1:2);assert.equal(receipt.after.life.stress.current,selection==='stress'?1:2);assert.equal(hit.damage.total,12);
 f.restart();assert.deepEqual(f.rules.readPcAttack('c',q),hit);assert.deepEqual(f.rules.readActionRollSettlement('c',q),receipt);
});
test('Lifestealing non-six draws no extra recovery choice or clear',async t=>{
 const {f,q,draws}=await attack(t,[12,5,4,3],{inventory:[siphoning],throwTrait:'Presence',initialRange:'Melee',hpMarked:2,stressMarked:2,profileRef:'adversary:ritual-enforcement-team',declaration:'I attack the guard with my Siphoning Gauntlets.'});
 assert.equal(draws(),4);assert.equal(f.rules.rolls.readReviewNotice('c',q),null);
 const receipt=f.rules.readActionRollSettlement('c',q);assert.equal(receipt.successRecovery.face,4);assert.equal(receipt.successRecovery.cleared,0);assert.equal(receipt.successRecovery.rule.resource,null);assert.equal(receipt.after.defenses.hp.current,2);assert.equal(receipt.after.life.stress.current,2);
});
test('Lifestealing miss draws no trigger',async t=>{
 const {f,q,draws}=await attack(t,[1,2],{inventory:[siphoning],throwTrait:'Presence',initialRange:'Melee',profileRef:'adversary:ritual-enforcement-team',declaration:'I attack the guard with my Siphoning Gauntlets.'});
 assert.equal(draws(),2);assert.equal(f.rules.rolls.readReviewNotice('c',q),null);assert.equal(f.rules.readActionRollSettlement('c',q).successRecovery,undefined);
});

for(const [label,profileRef,faces] of [
 ['mark','adversary:ritual-enforcement-team',[12,5,2]],
 ['overflow','adversary:pale-court-thrall',[12,5,2]],
 ['miss','adversary:ritual-enforcement-team',[1,2]]
])test('Draining exact target resource and capped self recovery: '+label,async t=>{
 const inventory=[{...equippedPistol,name:'Soul Chain',trait:'Presence',range:'Very Close',damage_die:6,damage_modifier:5,damage_type:'magic',features:['Draining']}];
 const {f,q,plan,draws}=await attack(t,faces,{inventory,throwTrait:'Presence',initialRange:'Very Close',successDrain:true,stressMarked:2,profileRef,declaration:'I strike the guard with my Soul Chain and spend Hope on Draining if I hit.'});
 assert.deepEqual(plan.successHopeCost,{feature:'Draining',amount:1});
 assert.equal(draws(),faces.length);
 const receipt=f.rules.readActionRollSettlement('c',q),hit=f.rules.readPcAttack('c',q),intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q);
 assert.equal(receipt.effects.hopeSpent,label==='miss'?undefined:1);
 if(label==='miss'){assert.equal(hit,null);assert.equal(intrinsic.resourceAfter,undefined);}else{
  assert.equal(hit.resourceTransfer.marked,label==='mark'?1:0);
  assert.equal(hit.resourceTransfer.hpOverflow,label==='overflow'?1:0);
  assert.equal(intrinsic.resourceAfter.life.stress.current,label==='mark'?1:2);
 }
 assert.equal(f.rules.readPcLife('c','pc').life.stress.current,label==='mark'?1:2);
 f.restart();assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);assert.deepEqual(f.rules.readPcAttack('c',q),hit);
});

for(const [label,faces] of [['hit',[12,3,2]],['miss',[1,2]]])test('thrown Armor Score weapon removes slots on '+label+' without redrawing',async t=>{
 const {inventoryExchangeCatalog}=await import('../../src/v2/rules/inventory-catalog.js');
 const inventory=[{...inventoryExchangeCatalog('Round Shield'),id:'owned-shield',equipped:true}];
 const {f,q,draws}=await attack(t,faces,{inventory,armorMax:1,thrown:true,initialRange:'Close',profileRef:'adversary:ritual-enforcement-team',declaration:'I throw my Round Shield at the guard.'});
 assert.equal(draws(),faces.length);
 const intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q);
 assert.deepEqual(intrinsic.resourceAfter.defenses.armorSlots,{current:0,max:0});
 assert.equal(f.options.readActorSnapshot('c','pc').data.inventory[0].equipped,false);
 assert.deepEqual(f.rules.readPcLife('c','pc').defenses.armorSlots,{current:0,max:0});
 f.restart();assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);
});

for(const [label,faces] of [['hit',[12,5,5]],['critical',[6,6,5]],['miss',[1,2]]])test('Volleyed pays Hope once and halves group damage: '+label,async t=>{
 const {inventoryExchangeCatalog}=await import('../../src/v2/rules/inventory-catalog.js');
 const inventory=[{...inventoryExchangeCatalog('Splintershaft Bow'),id:'owned-bow',equipped:true}];
 const {f,q,plan,draws}=await attack(t,faces,{inventory,throwTrait:'Agility',pairedFeature:'Volleyed',extraTargets:1,paidAdds:2,profileRef:'adversary:ritual-enforcement-team'});
 assert.match(plan.input.stakes,/spends 1 Hope.*half damage/);
 assert.equal(draws(),faces.length);
 const receipt=f.rules.readActionRollSettlement('c',q),hit=f.rules.readPcAttack('c',q),cost=f.rules.readPcAttackCost('c',q);
 assert.equal(cost.resource,'hope');assert.equal(cost.amount,1);assert.equal(cost.hopeBefore,3);assert.equal(cost.hopeAfter,2);
 assert.equal(receipt.before.hope.hope,2);assert.equal(receipt.before.life.stress.current,0);
 if(label==='miss')assert.equal(hit,null);else{
  assert.equal(hit.damage.total,label==='critical'?17:11);assert.equal(hit.targets.length,3);
  assert.ok(hit.targets.every(x=>x.hit&&x.appliedDamage===(label==='critical'?9:6)));
 }
 f.restart();assert.deepEqual(f.rules.readPcAttack('c',q),hit);assert.deepEqual(f.rules.readPcAttackCost('c',q),cost);
});

 // SRD p. 60: paid Presence bonus applies before dice on success or failure.
 for(const [outcome,faces] of [['hit',[12,1,3]],['miss',[1,2]]])test('Persuasive shares pre-roll cost and flat modifier on '+outcome,async t=>{
  const inventory=[{id:'wand',name:'Wand of Enthrallment',equipped:true,trait:'Presence',range:'Far',damage_die:6,damage_modifier:4,damage_type:'magic',weapon_slot:'primary',hands:1,tier:2,features:['Persuasive']}];
  const {f,q,plan,draws}=await attack(t,faces,{inventory,traitBoost:true,throwTrait:'Presence',stressMarked:2,declaration:'I mark a Stress to invoke Persuasive and attack with the Wand of Enthrallment.'});
  assert.equal(plan.prospectiveRequest.modifier,2);assert.equal(plan.input.effect.request.paidTraitBonus.feature,'Persuasive');assert.match(plan.input.stakes,/mark 1 Stress.*\+2/);
  const cost=f.rules.readPcAttackCost('c',q);assert.equal(cost.feature,'Persuasive');assert.equal(cost.stressBefore.current,2);assert.equal(cost.stressAfter.current,3);assert.equal(draws(),faces.length);
  assert.equal(Boolean(f.rules.readPcAttack('c',q)),outcome==='hit');f.restart();assert.deepEqual(f.rules.readPcAttackCost('c',q),cost);
 });

test('SRD pp.53,80 two privately confirmed Control Potions stack on one next Finesse attack',async t=>{
 const {f,q,plan,draws}=await attack(t,[12,5,6],{potion:2});
 const bonus=plan.prospectiveRequest.termProof.modifiers.find(row=>row.stackKey==='consumable-trait:finesse');
 assert.equal(bonus.amount,2);assert.equal(plan.prospectiveRequest.modifier,4);assert.equal(draws(),3);
 f.restart();assert.equal(f.rules.readTraitConsumableModifier('c','pc','u','1','Finesse','next-roll'),null);
 assert.deepEqual(f.rules.readTraitConsumableModifier('c','pc','u','1','Finesse',plan.id),bonus);
 assert.equal(f.rules.readNativeOwnerActionIntrinsic('c',q).result.success,true);
});

for(const [result,faces] of [['miss',[1,2]],['critical',[6,6,4,3,5]]]){
 test('SRD pp.50,53,80-81 stacked weapon coatings: '+result,async t=>{
  const {f,q,plan,draws}=await attack(t,faces,{inventory:[equippedPistol],coating:2});
  assert.equal(draws(),faces.length);const receipt=f.rules.readPcAttack('c',q);
  f.restart();
  if(result==='miss'){assert.equal(receipt,null);assert.deepEqual(f.rules.previewPcAttack(plan.input.effect.request,f.options).coating.doses.map(v=>v.sides),[6,8]);}
  else{assert.equal(receipt.damage.total,34);assert.equal(receipt.damage.criticalBonus,22);assert.deepEqual(receipt.damage.coatings.map(v=>[v.sides,v.die]),[[6,3],[8,5]]);assert.deepEqual(f.rules.readPcAttack('c',q),receipt);}
 });
}

test('SRD p.77 Flickerfly grants only fixed Very Close reach for carried physical Melee weapons',()=>{
 const sword={name:'Dagger',range:'Melee',damageType:'physical',features:[]},item={id:'pendant',name:'Flickerfly Pendant',category:'item',quantity:2};
 const source=passiveWeaponReach({inventory:[item]},sword);
 assert.equal(source.range,'Very Close');assert.equal(sword.range,'Melee');
 assert.deepEqual(weaponRangeTerms(sword,'Very Close',{passiveReach:source}),{reachable:true});
 assert.deepEqual(weaponRangeTerms(sword,'Close',{passiveReach:source}),{reachable:false});
 assert.equal(passiveWeaponReach({inventory:[item]},{...sword,damageType:'magic'}),null);
 assert.equal(passiveWeaponReach({inventory:[item]},{...sword,name:'Unarmed (Finesse)'}),null);
 assert.equal(passiveWeaponReach({inventory:[{...item,storage:'stowed'}]},sword),null);
 assert.equal(passiveWeaponReach({inventory:[{...item,active:false}]},sword),null);
 assert.equal(minionOverflowReach(sword,'Very Close','Very Close',{passiveReach:source}),true);
 assert.equal(minionOverflowReach(sword,'Very Close','Close',{passiveReach:source}),false);
 assert.deepEqual(weaponRangeTerms(sword,'Very Close',{thrownRange:'Melee',passiveReach:source}),{reachable:false});
});
test('SRD p.77 Flickerfly Pendant enables a native owner-confirmed attack at Very Close without moving',async t=>{
 const dagger={id:'blade',name:'Dagger',category:'weapon',tier:1,weapon_slot:'primary',hands:1,trait:'Finesse',range:'Melee',damage_die:8,damage_modifier:1,damage_type:'physical',equipped:true};
 const pendant={id:'pendant',name:'Flickerfly Pendant',category:'item',quantity:1};
 const {f,q,plan,draws}=await attack(t,[12,5,4],{inventory:[dagger,pendant],initialRange:'Very Close',declaration:'I slash the figure with my dagger using its gossamer reach.'});
 assert.match(plan.input.stakes,/Flickerfly Pendant permits attacks within Very Close/);
 assert.equal(plan.input.effect.request.weapon.range,'Melee');assert.equal(draws(),3);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Very Close');
 const hit=f.rules.readPcAttack('c',q);assert.equal(hit.damage.total,5);
 f.restart();assert.deepEqual(f.rules.readPcAttack('c',q),hit);
});

// SRD pp. 50, 53, 60, 73: Sharp is target-qualified on a shared Bouncing roll.
test('Sharp shared damage die applies only to successful Melee targets and survives restart',async t=>{
 for(const [primaryRange,secondRange,faces,expectedTargets,bonus] of [
  ['Very Close','Melee',[7,4,5,3],['second'],3],
  ['Melee','Very Close',[7,4,5],[],0],
  ['Melee','Melee',[6,6,5,3],['npc','second'],7]
 ]){
  const inventory=[arcWand,{id:'spiked',name:'Spiked Plate Armor',category:'armor',tier:3,equipped:true}];
  const {f,q,draws}=await attack(t,faces,{inventory,level:5,armorMax:5,armorThresholds:{major:15,severe:30},
   profileRef:'adversary:pale-court-fixer',pairedFeature:'Bouncing',throwTrait:'Presence',stressMarked:4,extraTargets:2,
   pairedPrimaryRange:primaryRange,secondRange});
  assert.equal(draws(),faces.length);
  const {DatabaseSync}=await import('node:sqlite');
  const readClaim=()=>{const db=new DatabaseSync(join(f.f.directory,'actions.sqlite'),{readOnly:true});try{return JSON.parse(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c','pc-attack-damage-claim:'+createHash('sha256').update(JSON.stringify(q)).digest('hex')).data);}finally{db.close();}};
  const hit=f.rules.readPcAttack('c',q),claim=readClaim();
  assert.ok(hit);
  assert.deepEqual(hit.damage.conditionalBonus?.sources.map(v=>v.targetId)??[],expectedTargets);
  assert.equal(hit.damage.conditionalBonus?hit.damage.conditionalBonus.die+hit.damage.conditionalBonus.criticalBonus:0,bonus);
  for(const target of hit.targets)assert.equal(target.appliedDamage,target.hit?hit.damage.total+(expectedTargets.includes(target.npcId)?bonus:0):0);
  assert.deepEqual(claim.conditionalDamageDice?.map(v=>v.targetId)??[],[...(primaryRange==='Melee'?['npc']:[]),...(secondRange==='Melee'?['second']:[])]);
  f.restart();
  assert.deepEqual(f.rules.readPcAttack('c',q),hit);
  assert.deepEqual(readClaim(),claim);
 }
});

import {readFileSync as sharedReadFileSync} from 'node:fs';
import {inventoryExchangeCatalog as sharedInventoryCatalog} from '../../src/v2/rules/inventory-catalog.js';
const sharedSourceCatalog=JSON.parse(sharedReadFileSync(new URL('../../src/v2/rules/srd-inventory-catalog.json',import.meta.url),'utf8')).filter(v=>v.category==='weapon');
const sharedSourceItem=name=>({...sharedInventoryCatalog(name),id:'acquired:'+name,equipped:true});
const sharedThrowTerms=item=>{const sheet={inventory:[item]},weapon=sheetWeapons(sheet).find(v=>v.itemHash);const result=compileWeaponThrow(sheet,weapon);if(!result)return null;const {item:ignored,...rest}=result;return rest;};
// SRD pp. 55-69: same printed weapon, same thrown attack qualification,
// independent of whether its feature text was explicitly serialized.
test('all printed weapon profiles preserve throw eligibility across structured imports',()=>{
 assert.ok(sharedSourceCatalog.length>=326);
 for(const entry of sharedSourceCatalog){const complete=sharedSourceItem(entry.name),{features,feature,...omitted}=complete;assert.deepEqual(sharedThrowTerms(omitted),sharedThrowTerms(complete),entry.name);}
});
test('unqualified compulsory feature cannot bypass throw gate by omitting its text',()=>{
 const complete=sharedSourceItem('Black Powder Serpentine'),{features,feature,...omitted}=complete;
 assert.deepEqual(sharedThrowTerms(omitted),sharedThrowTerms(complete));
 const unknown=sharedSourceItem('Hammer of Exota');assert.deepEqual(sharedThrowTerms(unknown),sharedThrowTerms({...unknown,features:undefined,feature:undefined}));
 const held=sharedSourceCatalog.find(v=>v.features?.includes('Scattershot')||v.features?.includes('Long'));
 assert.ok(held);const full=sharedSourceItem(held.name);assert.equal(sharedThrowTerms(full),null);assert.equal(sharedThrowTerms({...full,features:undefined,feature:undefined}),null);
});
// Veiled City MODERN_EQUIPMENT.md: no mandatory reload checks or ammo Stress.
test('printed Reloading does not impose a throw eligibility restriction',()=>{
 const full=sharedSourceItem('Black Powder Revolver');assert.ok(full.features.includes('Reloading'));
 assert.deepEqual(sharedThrowTerms(full),{trait:'Finesse',range:'Very Close',retention:'dropped'});
});

// SRD pp. 60, 63-65: area effects cannot omit a potentially affected PC.
test('shared adversary area gate holds non-allied peers and binds verified ally evidence',()=>{
 const r={campaignId:'c',sceneId:'s',actorId:'pc',npcId:'npc'};
 const encounter={readEncounter:()=>({id:'enc',status:'active',actorIds:['pc','npc','peer']})};
 const actor={id:'peer',kind:'pc',sceneId:'s',status:'active'};
 const npc={actorId:'npc'};
 const area={others:[{ref:'npc',actor:{kind:'npc'},npc,range:{band:'Melee'}},{ref:'peer',actor,range:{band:'Very Close'}}]};
 let refs=[],revision='1';
 const o={readActor:()=>actor,readAlliedActors:()=>({complete:true,campaignId:'c',sceneId:'s',actorId:'pc',actorRefs:refs,revision,evidenceRefs:['allies']})};
 for(const error of ['Area Stress requires affected-PC resource authority','Area reaction requires affected-PC reaction authority']){
  assert.throws(()=>qualifyNpcAreaCohort(area,'Very Close',r,encounter,o,error),new RegExp(error));
 }
 refs=['peer'];
 const a=qualifyNpcAreaCohort(area,'Very Close',r,encounter,o,'held');
 assert.deepEqual(a.targets.map(v=>v.npc),[npc]);
 revision='2';
 assert.notEqual(qualifyNpcAreaCohort(area,'Very Close',r,encounter,o,'held').evidenceHash,a.evidenceHash);
 refs=[];
 assert.deepEqual(qualifyNpcAreaCohort(area,'Melee',r,encounter,o,'held').targets.map(v=>v.npc),[npc]);
 assert.throws(()=>qualifyNpcAreaCohort(area,'Very Close',r,encounter,{...o,readAlliedActors:()=>null},'held'),/ally declaration required/);
});

// SRD pp. 55-69, 76-77: acquisition and attachments use printed identity.
test('all printed weapon profiles preserve acquisition qualification across imports',()=>{
 for(const entry of sharedSourceCatalog){
  const full=sharedSourceItem(entry.name),{features,feature,...omitted}=full;
  const expected=acquiredWeaponEquipQualified(full);
  assert.equal(acquiredWeaponEquipQualified(omitted),expected,entry.name);
  assert.equal(acquiredWeaponEquipQualified({...omitted,features:[]}),expected,entry.name);
  assert.equal(acquiredWeaponEquipQualified({...full,features:[...(features??[]),'Invented Feature']}),false,entry.name);
  assert.equal(acquiredWeaponEquipQualified({...full,feature:'Invented Feature: no rules source'}),false,entry.name);
  assert.ok(!sheetWeapons({inventory:[{...full,features:[...(features??[]),'Invented Feature']}]}).some(v=>v.itemHash),entry.name);
  assert.ok(!sheetWeapons({inventory:[{...full,damage_modifier:full.damage_modifier+1}]}).some(v=>v.itemHash),entry.name);
 }
});
test('source-qualified permanent and limited attachments survive acquired weapon qualification',async()=>{
 const {planEquipmentAttachment}=await import('../../src/v2/rules/equipment-attachment.js');
 const {weaponAttackTraitOptions,weaponAttackActivationOptions}=await import('../../src/v2/rules/pc-attack.js');
 const source=(name,id)=>({name,id,category:'item',quantity:1});
 const blade={...sharedSourceItem('Longsword'),equipped:false};
 let items=[blade,source('Greatstone','stone'),source('Gem of Might','gem'),source('Airblade Charm','charm')];
 for(const id of ['stone','gem','charm'])items=planEquipmentAttachment(items,id,blade.id).inventoryAfter;
 assert.equal(items.length,1);assert.equal(acquiredWeaponEquipQualified(items[0]),true);
 const equipped={...items[0],equipped:true},sheet={inventory:[equipped]},weapon=sheetWeapons(sheet).find(v=>v.itemHash);
 assert.deepEqual(weapon.features,['Powerful']);
 assert.deepEqual(weaponAttackTraitOptions(sheet,weapon),['Strength']);
 assert.deepEqual(weaponAttackActivationOptions(sheet,weapon).map(v=>[v.range,v.limit]),[['Close',3]]);
 const faces=[2,4,7];assert.equal(pcWeaponDamage(weapon,2,false,()=>faces.shift()).total,14);assert.equal(faces.length,0);
 assert.throws(()=>planEquipmentAttachment([{...blade,feature:'Invented Feature'},source('Gem of Might','gem')],'gem',blade.id),/printed/);
 const {features,feature,...printed}=sharedSourceItem('Broadsword');
 assert.throws(()=>planEquipmentAttachment([printed,source('Greatstone','stone')],'stone',printed.id),/featureless/);
});


// SRD pp. 83-84: actual owner-confirmed event-limited attribute use.
async function useEventPotion(f,root,name){
 const source=await f.authoredSource('pc','I drink my '+name+'.');
 root.rootOptions.nativeFeatureRollsEnabled=true;
 root.rootOptions.rng=()=>{throw Error('Event potion needs no entropy');};
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const {reason,...proposal}=history[0].toolResults[0].result.operations.find(v=>v.action.kind==='equipment.offer_use'&&v.action.parameters.item==='event-dose');
   proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:source.text};
   return {toolCalls:[{id:'offer',name:'action_propose',arguments:proposal}]};
  }
  return {text:'The potion is ready.',materialClaims:[]};
 }};
 f.restart();const origin=f.options.sourceAuthority.eventForReference(source.id),start=root.sent.length;
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();
 assert.deepEqual(root.errors,[]);const notice=root.sent.slice(start).find(m=>m.content?.startsWith('Use one '+name+'?'));assert.ok(notice);
 const choice={id:'event-potion-choice',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async payload=>root.replies.push(payload)};
 root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.ok(!f.options.readActorSnapshot('c','pc').data.inventory.some(v=>v.id==='event-dose'));
 if(name==='Lionheart Tonic')assert.equal(f.options.readActorSnapshot('c','pc').data.proficiency,2);
}

for(const [duality,faces,expected] of [['Hope',[12,5,3,4],2],['Fear',[5,12,3],1],['Critical',[6,6,3,4],2]]){
 test('SRD p.84 Lionheart Tonic: committed '+duality+' attack uses the correct Proficiency and expiry',async t=>{
  const name='Lionheart Tonic';
  const {f,q,draws}=await attack(t,faces,{fieldPotion:name,inventory:[equippedPistol,{category:'consumable',id:'event-dose',name,quantity:1}]});
  const hit=f.rules.readPcAttack('c',q);assert.ok(hit);
  assert.equal(hit.damage.expression,expected+'d8');
  assert.equal(draws(),faces.length);
  f.restart();assert.equal(f.options.readActorSnapshot('c','pc').data.proficiency,expected);
  assert.deepEqual(f.rules.readPcAttack('c',q),hit);
 });
}


test('SRD p.82 Yakamel Milk adds one actual HP clear to a successful Lifestealing recovery',async t=>{
 const name='Yakamel Milk';
 const {f,root,q,draws}=await attack(t,[12,5,6,3],{fieldPotion:name,inventory:[siphoning,{category:'consumable',id:'event-dose',name,quantity:1}],throwTrait:'Presence',initialRange:'Melee',hpMarked:3,stressMarked:2,profileRef:'adversary:ritual-enforcement-team',declaration:'I attack the guard with my Siphoning Gauntlets.'});
 const saved=f.rules.rolls.readReviewNotice('c',q),notice=root.sent.find(m=>m.id===saved.messageId);
 assert.equal(saved.reviewKind,'recovery_resource');
 f.restart();root.client.emit('interactionCreate',rollReviewButton(root,notice,'hp','yakamel-recovery'));await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.equal(draws(),4);const receipt=f.rules.readActionRollSettlement('c',q);
 assert.equal(receipt.hpClearRider.baseCleared,1);assert.equal(receipt.hpClearRider.extraCleared,1);
 assert.equal(receipt.effects.hpCleared,2);assert.equal(receipt.after.defenses.hp.current,1);
 f.restart();assert.equal(f.rules.readPcLife('c','pc').defenses.hp.current,1);
 assert.ok(f.rules.readNativeOwnerActionIntrinsic('c',q));
 assert.equal(f.rules.readEquipmentUseHistory('c','pc','s','u','1').find(v=>v.name===name).status,'use_recorded_not_current_effect');
});

// SRD pp. 50,53,65-69: decline the native owner-private payment after
// the hit. No feature payment, effect, or damage die is generated twice.
for(const [label,options] of [
 ['hope',{inventory:[{...equippedPistol,name:'Swinging Ropeblade',trait:'Presence',damage_die:8,damage_modifier:9,features:['Grappling']}],throwTrait:'Presence',successCondition:'Restrained',declaration:'I attack with my Swinging Ropeblade and consider Grappling on a hit.'}],
 ['stress',{inventory:[{...inventoryExchangeCatalog('Dagger'),id:equippedPistol.id,equipped:true},{id:'hatchet',name:'Hatchet',equipped:true,weapon_slot:'secondary',trait:'Agility',range:'Melee',damage_die:8,damage_modifier:0,damage_type:'physical',features:['Follow-Up']}],successProficiency:'Follow-Up',declaration:'I attack with my Dagger and consider Follow-Up on a hit.'}],
 ['gold',{inventory:[{...equippedPistol,name:'Midas Scythe',trait:'Knowledge',range:'Melee',damage_die:10,damage_modifier:9,damage_type:'magic',features:['Greedy']}],gold:{handfuls:0,bags:1,chests:0},throwTrait:'Knowledge',successProficiency:'Greedy',declaration:'I attack with my Midas Scythe and consider Greedy on a hit.'}]
])test('post-hit cost election declines without paying '+label,async t=>{
 const {f,root,q,plan,draws}=await attack(t,[12,3,2],{...options,initialRange:'Melee',profileRef:'adversary:ritual-enforcement-team',postHitDecision:null});
 assert.equal(plan.successCostReview.resource,label);
 assert.equal(draws(),2);
 const notice=f.rules.rolls.readReviewNotice('c',q),message=root.sent.find(m=>m.id===notice.messageId),before=f.rules.readPcLife('c','pc');
 assert.equal(notice.reviewKind,'success_cost');assert.equal(f.rules.readPcAttack('c',q),null);assert.equal(f.rules.readActionRollSettlement('c',q),null);
 const wrong=rollReviewButton(root,message,'activate','wrong-owner-review','wrong-user');
 root.client.emit('interactionCreate',wrong);await root.root.drain();
 assert.equal(f.rules.rolls.readReviewChoice('c',q),null);assert.equal(draws(),2);assert.deepEqual(f.rules.readPcLife('c','pc'),before);root.errors.length=0;
 f.restart();
 const decline=rollReviewButton(root,message,'decline','decline-paid-hit');
 root.client.emit('interactionCreate',decline);await root.root.drain();assert.deepEqual(root.errors,[]);
 const hit=f.rules.readPcAttack('c',q),settlement=f.rules.readActionRollSettlement('c',q),intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q);
 assert.equal(draws(),3);assert.equal(f.rules.rolls.readReviewChoice('c',q).choice.decision,'decline');
 assert.equal(hit.request[plan.successCostReview.key],undefined);assert.equal(hit.appliedCondition,undefined);assert.equal(hit.damage.proficiencyBonus,undefined);assert.equal(hit.goldCost,undefined);
 assert.equal(settlement.effects.hopeSpent,undefined);assert.equal(settlement.effects.stressSpent,undefined);assert.equal(intrinsic.allActionConsequencesCommitted,true);
 if(options.gold)assert.deepEqual(f.rules.projectGoldBalance('c','pc','u',options.gold),options.gold);
 f.restart();
 root.client.emit('interactionCreate',decline);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);assert.deepEqual(f.rules.readPcAttack('c',q),hit);assert.equal(draws(),3);
 root.client.emit('interactionCreate',rollReviewButton(root,message,'activate','late-paid-hit'));await root.root.drain();
 assert.deepEqual(f.rules.readPcAttack('c',q),hit);assert.equal(draws(),3);
});


for(const [label,faces,hit] of [['miss',[1,2],false],['Hope',[12,5,3,4],true],['Critical',[6,6,3,4],true]]){
 test('SRD p.83 Demiurge Draught: '+label+' attack consumes only on success',async t=>{
  const name="Demiurge's Draught";
  const {f,q,plan,draws}=await attack(t,faces,{fieldPotion:name,inventory:[equippedPistol,{category:'consumable',id:'event-dose',name,quantity:1}]});
  assert.match(plan.prospectiveRequest.stakes,/gain \+1 Proficiency from pending equipment/);
  const receipt=f.rules.readPcAttack('c',q);assert.equal(!!receipt,hit);
  if(hit){assert.equal(receipt.attackRider.amount,1);assert.equal(receipt.damage.expression,'2d8');assert.equal(receipt.damage.criticalBonus,label==='Critical'?16:0);}
  assert.equal(draws(),faces.length);
  f.restart();assert.deepEqual(f.rules.readPcAttack('c',q),receipt);
  assert.equal(f.options.readActorSnapshot('c','pc').data.proficiency,1);
  assert.equal(f.rules.readEquipmentUseHistory('c','pc','s','u','1').find(v=>v.name===name).status,hit?'use_recorded_not_current_effect':'active_fictional_permission');
 });
}

// Ordinary attacks discover the one exact optional printed success payment
// without requiring prior owner invocation or changing the attack terms.
test('ordinary attack offers one source-qualified post-hit cost without preauthorization',async t=>{
 const inventory=[{...equippedPistol,name:'Midas Scythe',trait:'Knowledge',range:'Melee',damage_die:10,damage_modifier:9,damage_type:'magic',features:['Greedy']}],gold={handfuls:0,bags:1,chests:0};
 const {f,root,q,plan,draws}=await attack(t,[12,3,2,3],{inventory,gold,throwTrait:'Knowledge',initialRange:'Melee',profileRef:'adversary:ritual-enforcement-team',declaration:'I attack the guard with my Midas Scythe.',postHitDecision:null});
 assert.equal(plan.successCostReview.feature,'Greedy');assert.match(plan.input.stakes,/you can choose to spend/);
 assert.equal(draws(),2);assert.deepEqual(f.rules.projectGoldBalance('c','pc','u',gold),gold);assert.equal(f.rules.readPcAttack('c',q),null);
 const saved=f.rules.rolls.readReviewNotice('c',q),message=root.sent.find(m=>m.id===saved.messageId);
 f.restart();root.client.emit('interactionCreate',rollReviewButton(root,message,'activate','ordinary-paid-hit'));await root.root.drain();assert.deepEqual(root.errors,[]);
 const hit=f.rules.readPcAttack('c',q);assert.equal(draws(),4);assert.equal(hit.damage.expression,'2d10+9');assert.equal(hit.damage.total,14);
 assert.deepEqual(f.rules.projectGoldBalance('c','pc','u',gold),{handfuls:9,bags:0,chests:0});
 f.restart();assert.deepEqual(f.rules.readPcAttack('c',q),hit);
});

// SRD pp. 62-64: the same election controls optional paid relocation;
// declining preserves the actual range and still settles the ordinary hit.
test('declining paid relocation keeps the original target range',async t=>{
 const inventory=[{...equippedPistol,name:'Rocket Maul',trait:'Strength',range:'Melee',damage_die:10,damage_modifier:7,damage_type:'magic',features:['Concussive']}];
 const {f,q,plan,draws}=await attack(t,[12,3,2],{inventory,throwTrait:'Strength',forced:true,initialRange:'Melee',profileRef:'adversary:ritual-enforcement-team',postHitDecision:'decline',declaration:'I attack with my Rocket Maul and consider Concussive if I hit.'});
 assert.equal(plan.successCostReview.key,'forcedMovement');assert.equal(draws(),3);
 const hit=f.rules.readPcAttack('c',q),settlement=f.rules.readActionRollSettlement('c',q);
 assert.equal(hit.forcedMovement,undefined);assert.equal(settlement.effects.hopeSpent,undefined);assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Melee');
 f.restart();assert.deepEqual(f.rules.readPcAttack('c',q),hit);assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,'Melee');
});

// SRD pp. 48,50,83: one successful-attack trigger; a failed damage
// settlement holds its exact sources instead of making them reusable.
test('Demiurge Draught survives interrupted damage as a held claim',async t=>{
 const name="Demiurge's Draught";
 const {f,q,draws}=await attack(t,[12,5,0],{fieldPotion:name,inventory:[equippedPistol,{category:'consumable',id:'event-dose',name,quantity:1}],damageFault:true});
 assert.equal(draws(),3);
 assert.equal(f.rules.readPcAttack('c',q),null);
 assert.equal(f.rules.readActionRollSettlement('c',q),null);
 f.restart();
 const rider=f.rules.readPendingSuccessfulAttackRider('c','pc','u',q);
 assert.equal(rider.amount,1);
 assert.throws(()=>f.rules.readPendingSuccessfulAttackRider('c','pc','u','other-request'),/held for damage reconciliation/);
 const canonical=createCanonicalActorReaders({sceneStore:f.f.root.sceneStore,actionStore:f.rules,characterRepository:f.f.repository});
 assert.throws(()=>canonical.readCharacterExport('c','pc'),/held for damage reconciliation/);
 assert.equal(draws(),3);
});

// SRD pp. 56, 66: a one-handed Shadowblade may be paired with an
// equipped Hatchet. Both decisions are made after one successful hit.
for(const [type,decision] of [['physical','activate'],['magic','decline']])test('Otherworldly and Follow-Up elect independently: '+type+' '+decision,async t=>{
 const inventory=[{...dualWeapon,id:'shadowblade',name:'Shadowblade',trait:'Presence',range:'Melee',damage_die:8,damage_modifier:0,weapon_slot:'primary',hands:1},{id:'hatchet',name:'Hatchet',equipped:true,weapon_slot:'secondary',trait:'Agility',range:'Melee',damage_die:8,damage_modifier:0,damage_type:'physical',features:['Follow-Up'],hands:1}];
 const {f,root,q,plan,draws}=await attack(t,decision==='activate'?[12,5,3,4]:[12,5,3],{inventory,throwTrait:'Presence',initialRange:'Melee',profileRef:'adversary:ritual-enforcement-team',declaration:'I attack the guard with my Shadowblade.',postHitDecision:null});
 assert.equal(plan.successCostReview.feature,'Follow-Up');
 const original=f.rules.rolls.readOriginalRoll('c',q),first=f.rules.rolls.readReviewNotice('c',q,'damage_type'),firstMessage=root.sent.find(m=>m.id===first.messageId);
 assert.ok(first);assert.equal(draws(),2);assert.equal(f.rules.rolls.readReviewNotice('c',q,'success_cost'),null);assert.equal(f.rules.readPcAttack('c',q),null);
 f.restart();
 const firstChoice=rollReviewButton(root,firstMessage,type,'first-independent-review');
 root.client.emit('interactionCreate',firstChoice);await root.root.drain();assert.deepEqual(root.errors,[]);
 const typed=f.rules.rolls.readReviewChoice('c',q,'damage_type'),second=f.rules.rolls.readReviewNotice('c',q,'success_cost'),secondMessage=root.sent.find(m=>m.id===second.messageId);
 assert.equal(typed.choice.decision,type);assert.ok(second);assert.notEqual(first.id,second.id);assert.ok(second.sequence>typed.sequence);assert.equal(draws(),2);assert.equal(f.rules.readPcAttack('c',q),null);assert.equal(f.rules.readActionRollSettlement('c',q),null);
 // Replaying the first choice cannot select or overwrite the second.
 f.restart();root.client.emit('interactionCreate',firstChoice);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.deepEqual(f.rules.rolls.readReviewNotice('c',q,'success_cost'),second);assert.equal(f.rules.rolls.readReviewChoice('c',q,'success_cost'),null);assert.equal(draws(),2);
 const secondChoice=rollReviewButton(root,secondMessage,decision,'second-independent-review');
 root.client.emit('interactionCreate',secondChoice);await root.root.drain();assert.deepEqual(root.errors,[]);
 const hit=f.rules.readPcAttack('c',q),settlement=f.rules.readActionRollSettlement('c',q),paid=f.rules.rolls.readReviewChoice('c',q,'success_cost');
 assert.equal(hit.damageType,type);assert.equal(paid.choice.decision,decision);assert.equal(hit.damageTypeSelection.reviewRef,typed.id);
 assert.equal(hit.damage.total,decision==='activate'?7:3);assert.equal(settlement.effects.stressSpent,decision==='activate'?1:undefined);assert.equal(draws(),decision==='activate'?4:3);
 assert.deepEqual(f.rules.rolls.readResultForRequest('c',q),original);
 f.restart();assert.deepEqual(f.rules.readPcAttack('c',q),hit);assert.deepEqual(f.rules.rolls.readReviewChoice('c',q,'damage_type'),typed);assert.deepEqual(f.rules.rolls.readReviewChoice('c',q,'success_cost'),paid);
 root.client.emit('interactionCreate',secondChoice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.deepEqual(f.rules.readPcAttack('c',q),hit);
});

// SRD pp. 49-50,53,64,66: the exact outcome grants Hope or frees one
// Stress slot before optional hit payments, not before the attack.
for(const [resource,duality,faces,available] of [
 ['hope','Hope',[12,5,3],true],['hope','Fear',[5,12,3],false],
 ['stress','Critical',[6,6,3,4],true],['stress','Hope',[12,5,3],false]
])test('post-hit affordability follows actual Duality: '+resource+' '+duality,async t=>{
 const inventory=resource==='hope'?[{...equippedPistol,name:'Swinging Ropeblade',trait:'Presence',damage_die:8,damage_modifier:9,features:['Grappling']}]:[{...inventoryExchangeCatalog('Dagger'),id:equippedPistol.id,equipped:true},{id:'hatchet',name:'Hatchet',equipped:true,weapon_slot:'secondary',trait:'Agility',range:'Melee',damage_die:8,damage_modifier:0,damage_type:'physical',features:['Follow-Up']}];
 const {f,root,q,plan,draws}=await attack(t,faces,{inventory,throwTrait:resource==='hope'?'Presence':'Finesse',initialRange:'Melee',profileRef:'adversary:ritual-enforcement-team',hope:resource==='hope'?0:3,stressMarked:resource==='stress'?6:0,declaration:'I attack the guard.',postHitDecision:null});
 assert.equal(plan.successCostReview.resource,resource);assert.equal(draws(),2);
 const notice=f.rules.rolls.readReviewNotice('c',q,'success_cost'),message=root.sent.find(m=>m.id===notice.messageId),before=f.rules.readPcLife('c','pc');
 assert.equal(message.components[0].components.some(b=>b.custom_id==='vk2rr:activate:'+q),available);
 if(!available){
  assert.match(message.content,/not affordable/);
  root.client.emit('interactionCreate',{...rollReviewButton(root,message,'decline','forged-unaffordable'),customId:'vk2rr:activate:'+q});await root.root.drain();
  assert.equal(f.rules.rolls.readReviewChoice('c',q,'success_cost'),null);assert.equal(draws(),2);assert.deepEqual(f.rules.readPcLife('c','pc'),before);root.errors.length=0;
 }
 f.restart();root.client.emit('interactionCreate',rollReviewButton(root,message,available?'activate':'decline','available-election'));await root.root.drain();assert.deepEqual(root.errors,[]);
 const hit=f.rules.readPcAttack('c',q),settlement=f.rules.readActionRollSettlement('c',q);
 assert.equal(settlement.evidence.result.duality,duality);assert.equal(draws(),faces.length);
 assert.equal(settlement.effects.hopeSpent,available&&resource==='hope'?1:undefined);
 assert.equal(settlement.effects.stressSpent,available&&resource==='stress'?1:undefined);
 if(resource==='hope')assert.equal(settlement.after.hope.hope,0);
 else assert.equal(settlement.after.life.stress.current,6);
 assert.equal(Object.hasOwn(hit.request,plan.successCostReview.key),available);
 f.restart();assert.deepEqual(f.rules.readPcAttack('c',q),hit);assert.deepEqual(f.rules.readActionRollSettlement('c',q),settlement);
});

// SRD p. 64: a single Hope buys ONE of the printed effects. The player
// chooses after the successful original roll, never both or another roll.
for(const decision of ['condition','relocate','decline'])test('Grappling mutually exclusive post-hit alternatives: '+decision,async t=>{
 const inventory=[{...equippedPistol,name:'Swinging Ropeblade',trait:'Presence',damage_die:8,damage_modifier:9,features:['Grappling']}];
 const {f,root,q,plan,draws}=await attack(t,[12,5,3],{inventory,throwTrait:'Presence',initialRange:'Close',profileRef:'adversary:ritual-enforcement-team',declaration:'I attack the guard with my Swinging Ropeblade.',postHitDecision:null});
 assert.equal(plan.successCostReview.feature,'Grappling');
 assert.deepEqual(plan.successCostReview.alternatives.map(v=>v.decision),['condition','relocate']);
 assert.equal(draws(),2);assert.equal(f.rules.readPcAttack('c',q),null);
 const notice=f.rules.rolls.readReviewNotice('c',q,'success_cost'),message=root.sent.find(m=>m.id===notice.messageId),original=f.rules.rolls.readOriginalRoll('c',q);
 assert.equal(message.components[0].components.length,3);
 const before=f.rules.readPcLife('c','pc');
 root.client.emit('interactionCreate',{...rollReviewButton(root,message,'decline','forged-both'),customId:'vk2rr:activate:'+q});await root.root.drain();
 assert.equal(f.rules.rolls.readReviewChoice('c',q,'success_cost'),null);assert.equal(draws(),2);assert.deepEqual(f.rules.readPcLife('c','pc'),before);root.errors.length=0;
 f.restart();
 const event=rollReviewButton(root,message,decision,'grappling-choice');
 root.client.emit('interactionCreate',event);await root.root.drain();assert.deepEqual(root.errors,[]);
 const hit=f.rules.readPcAttack('c',q),settlement=f.rules.readActionRollSettlement('c',q),intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q);
 assert.equal(draws(),3);assert.equal(settlement.effects.hopeSpent,decision==='decline'?undefined:1);
 assert.equal(Object.hasOwn(hit.request,'successCondition'),decision==='condition');
 assert.equal(Object.hasOwn(hit.request,'forcedMovement'),decision==='relocate');
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,decision==='relocate'?'Melee':'Close');
 assert.deepEqual(f.rules.rolls.readResultForRequest('c',q),original);
 f.restart();root.client.emit('interactionCreate',event);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws(),3);assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);assert.deepEqual(f.rules.readPcAttack('c',q),hit);
});


// SRD p. 82: the same printed weapon deals magic damage after a
// confirmed rest-timed coating, without consuming a die or changing identity.
test('Chimeric Saliva converts the exact owned weapon until rest',async t=>{
 const {f,q,plan,draws}=await attack(t,[12,5,6],{inventory:[equippedPistol,{category:'consumable',id:'saliva',name:'Chimeric Saliva',quantity:1}],conversion:true});
 const receipt=f.rules.readPcAttack('c',q);
 assert.equal(receipt.weapon.damageType,'physical');assert.equal(receipt.damageType,'magic');
 assert.equal(receipt.conversion.sources[0].itemId,equippedPistol.id);
 assert.equal(receipt.damage.total,6);assert.equal(draws(),3);
 assert.equal(f.options.readActorSnapshot('c','pc').data.inventory.find(v=>v.id===equippedPistol.id).damage_type,'physical');
 f.restart();assert.deepEqual(f.rules.readPcAttack('c',q),receipt);
});

// SRD pp. 63,66: Impact Gauntlet is one-handed and Hatchet is an
// equipped secondary. Independent costs never imply a mandatory bundle.
for(const [decision,hope,stress,duality,expected] of [
 ['hope_only',3,0,[12,5],['hope_only','stress_only','both','decline']],
 ['stress_only',3,0,[12,5],['hope_only','stress_only','both','decline']],
 ['both',3,0,[12,5],['hope_only','stress_only','both','decline']],
 ['decline',3,0,[12,5],['hope_only','stress_only','both','decline']],
 ['hope_only',0,6,[12,5],['hope_only','decline']],
 ['stress_only',0,0,[5,12],['stress_only','decline']],
 ['both',0,6,[6,6],['hope_only','stress_only','both','decline']]
])test('independent Hope and Stress post-hit payments: '+decision+' '+hope+' '+stress+' '+duality.join('-'),async t=>{
 const inventory=[{...equippedPistol,id:'impact',name:'Impact Gauntlet',trait:'Strength',range:'Melee',damage_die:10,damage_modifier:11,damage_type:'physical',features:['Concussive'],weapon_slot:'primary',hands:1},{id:'hatchet',name:'Hatchet',equipped:true,weapon_slot:'secondary',trait:'Agility',range:'Melee',damage_die:8,damage_modifier:0,damage_type:'physical',features:['Follow-Up'],hands:1}];
 const useHope=['hope_only','both'].includes(decision),useStress=['stress_only','both'].includes(decision),faces=[...duality,2,...(useStress?[3]:[])];
 const {f,root,q,plan,draws}=await attack(t,faces,{inventory,level:8,throwTrait:'Strength',initialRange:'Melee',profileRef:'adversary:ritual-enforcement-team',hope,stressMarked:stress,declaration:'I attack the guard with my Impact Gauntlet.',postHitDecision:null});
 assert.deepEqual(plan.successCostReview.payments.map(v=>[v.resource,v.feature]),[['hope','Concussive'],['stress','Follow-Up']]);assert.equal(draws(),2);
 const original=f.rules.rolls.readOriginalRoll('c',q),notice=f.rules.rolls.readReviewNotice('c',q,'success_cost'),message=root.sent.find(m=>m.id===notice.messageId);
 assert.deepEqual(message.components[0].components.map(b=>b.custom_id.split(':')[1]),expected);
 assert.equal(f.rules.readPcAttack('c',q),null);assert.equal(f.rules.readActionRollSettlement('c',q),null);
 if(!expected.includes('both')){
  root.client.emit('interactionCreate',{...rollReviewButton(root,message,'decline','forged-unaffordable-subset'),customId:'vk2rr:both:'+q});await root.root.drain();
  assert.equal(f.rules.rolls.readReviewChoice('c',q,'success_cost'),null);assert.equal(draws(),2);root.errors.length=0;
 }
 f.restart();
 const event=rollReviewButton(root,message,decision,'independent-payment-choice');root.client.emit('interactionCreate',event);await root.root.drain();assert.deepEqual(root.errors,[]);
 const hit=f.rules.readPcAttack('c',q),settlement=f.rules.readActionRollSettlement('c',q),intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q);
 assert.equal(draws(),faces.length);assert.equal(settlement.effects.hopeSpent,useHope?1:undefined);assert.equal(settlement.effects.stressSpent,useStress?1:undefined);
 assert.equal(Object.hasOwn(hit.request,'forcedMovement'),useHope);assert.equal(Object.hasOwn(hit.request,'successProficiency'),useStress);
 assert.equal(hit.damage.total,13+(useStress?3:0)+(duality[0]===duality[1]?(useStress?20:10):0));
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,useHope?'Far':'Melee');
 assert.deepEqual(f.rules.rolls.readResultForRequest('c',q),original);
 f.restart();root.client.emit('interactionCreate',event);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws(),faces.length);assert.deepEqual(f.rules.readPcAttack('c',q),hit);assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);
});

// SRD pp. 55-56,62-63,66: printed burden is authoritative even if
// an imported two-handed primary falsely advertises one hand.
test('independent hit payment discovery respects printed weapon burden',()=>{
 const hatchet={id:'hatchet',name:'Hatchet',equipped:true,weapon_slot:'secondary',trait:'Agility',range:'Melee',damage_die:8,damage_modifier:0,damage_type:'physical',features:['Follow-Up'],hands:1};
 for(const [name,damage_modifier,damage_type,allowed] of [['Rocket Maul',7,'magic',false],['Impact Gauntlet',11,'physical',true]]){
  const sheet={inventory:[{id:'primary',name,equipped:true,weapon_slot:'primary',trait:'Strength',range:'Melee',damage_die:10,damage_modifier,damage_type,features:['Concussive'],hands:1},hatchet]};
  const weapon=sheetWeapons(sheet).find(v=>v.name===name);assert.ok(weapon);
  assert.equal(paidWeaponProficiency(sheet,weapon,'Melee')?.feature,allowed?'Follow-Up':undefined);
 }
});


// SRD pp. 48-50,81: the potion changes the successful outcome, not the
// authenticated raw dice; a miss keeps the trigger pending.
for(const [label,faces,success,natural] of [['Hope',[12,5,3],true,'Hope'],['Fear',[5,12,3],true,'Fear'],['miss',[1,2],false,'Fear'],['natural critical',[6,6,3],true,'Critical']]){
 test('Homet Secret Potion: '+label+' attack preserves natural dice and only converts a hit',async t=>{
  const name="Homet's Secret Potion";
  const {f,root,q,plan,draws}=await attack(t,faces,{fieldPotion:name,stressMarked:2,inventory:[equippedPistol,{category:'consumable',id:'event-dose',name,quantity:1}]});
  assert.match(plan.prospectiveRequest.stakes,/pending equipment effect makes it a critical success/);
  const settlement=f.rules.readActionRollSettlement('c',q),r=settlement.evidence.result,hit=f.rules.readPcAttack('c',q);
  assert.deepEqual([r.hope,r.fear],faces.slice(0,2));assert.equal(r.success,success);
  assert.equal(r.duality,success?'Critical':natural);
  if(success){
   assert.equal(r.naturalDuality,natural);assert.equal(r.criticalConversion.sources.length,1);
   assert.equal(hit.damage.criticalBonus,8);assert.equal(hit.damage.total,11);
   assert.equal(settlement.effects.hopeGain,1);assert.equal(settlement.effects.stressCleared,1);assert.equal(settlement.effects.fearGain,0);
   assert.match(root.replies.at(-1).content??root.replies.at(-1),/Critical success/);
  }else{assert.equal(r.criticalConversion,undefined);assert.equal(hit,null);}
  assert.equal(draws(),faces.length);
  assert.equal(!!f.rules.readPendingCriticalConversion('c','pc','u'),!success);
  f.restart();assert.deepEqual(f.rules.readActionRollSettlement('c',q),settlement);assert.deepEqual(f.rules.readPcAttack('c',q),hit);
  assert.equal(!!f.rules.readPendingCriticalConversion('c','pc','u'),!success);
 });
}

// SRD pp. 63,67: two independent Hope payments, not the Grappling either/or.
for(const [decision,hope,faces,expected] of [
 ['relocate',3,[12,5,2],['relocate','condition','both','decline']],
 ['condition',3,[12,5,2],['relocate','condition','both','decline']],
 ['both',1,[12,5,2],['relocate','condition','both','decline']],
 ['decline',3,[12,5,2],['relocate','condition','both','decline']],
 ['condition',0,[12,5,2],['relocate','condition','decline']],
 ['relocate',1,[5,12,2],['relocate','condition','decline']],
 ['decline',0,[5,12,2],['decline']]
])test('independent same-resource hit payments: '+decision+' '+hope+' '+faces[0],async t=>{
 const inventory=[{...equippedPistol,id:'impact',name:'Impact Gauntlet',trait:'Strength',range:'Melee',damage_die:10,damage_modifier:11,damage_type:'physical',features:['Concussive'],weapon_slot:'primary',hands:1},{id:'wire',name:'Razor Wire',equipped:true,weapon_slot:'secondary',trait:'Finesse',range:'Very Close',damage_die:6,damage_modifier:3,damage_type:'physical',features:['Entangling'],hands:1}];
 const {f,root,q,plan,draws}=await attack(t,faces,{inventory,level:8,throwTrait:'Strength',initialRange:'Melee',profileRef:'adversary:ritual-enforcement-team',hope,declaration:'I attack the guard with my Impact Gauntlet.',postHitDecision:null});
 const relocate=['relocate','both'].includes(decision),condition=['condition','both'].includes(decision),amount=Number(relocate)+Number(condition);
 assert.equal(plan.successHopeCost.amount,2);assert.deepEqual(plan.successCostReview.payments.map(v=>v.feature),['Concussive','Entangling']);assert.equal(draws(),2);
 const original=f.rules.rolls.readOriginalRoll('c',q),notice=f.rules.rolls.readReviewNotice('c',q,'success_cost'),message=root.sent.find(m=>m.id===notice.messageId);
 assert.deepEqual(message.components[0].components.map(b=>b.custom_id.split(':')[1]),expected);
 assert.equal(f.rules.readPcAttack('c',q),null);assert.equal(f.rules.readActionRollSettlement('c',q),null);
 if(!expected.includes('both')){
  root.client.emit('interactionCreate',{...rollReviewButton(root,message,'decline','forged-aggregate'),customId:'vk2rr:both:'+q});await root.root.drain();
  assert.equal(f.rules.rolls.readReviewChoice('c',q,'success_cost'),null);assert.equal(draws(),2);root.errors.length=0;
 }
 f.restart();const event=rollReviewButton(root,message,decision,'aggregate-hit-choice');root.client.emit('interactionCreate',event);await root.root.drain();assert.deepEqual(root.errors,[]);
 const hit=f.rules.readPcAttack('c',q),settlement=f.rules.readActionRollSettlement('c',q),intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q);
 assert.equal(draws(),3);assert.equal(settlement.effects.hopeSpent,amount||undefined);assert.equal(settlement.after.hope.hope,hope+Number(faces[0]>faces[1])-amount);
 assert.equal(Object.hasOwn(hit.request,'forcedMovement'),relocate);assert.equal(Object.hasOwn(hit.request,'successCondition'),condition);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,relocate?'Far':'Melee');assert.equal(hit.damage.total,13);
 if(amount===2)assert.deepEqual(settlement.successHopeCost.rule.payments,plan.successHopeCost.payments);
 if(amount===1)assert.equal(settlement.successHopeCost.rule.feature,relocate?'Concussive':'Entangling');
 assert.deepEqual(f.rules.rolls.readResultForRequest('c',q),original);
 f.restart();root.client.emit('interactionCreate',event);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws(),3);assert.deepEqual(f.rules.readPcAttack('c',q),hit);assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);
});

// SRD pp. 60,66-67: fixed conditional recovery and independently
// elected secondary weapon costs share one successful attack.
for(const [label,secondary,stress,hope,duality,face,decision,available] of [
 ['recovery enables Follow-Up','hatchet',6,3,[12,5],4,'activate',true],
 ['failed recovery holds Follow-Up','hatchet',6,3,[12,5],1,'decline',false],
 ['recovery persists on decline','hatchet',6,3,[12,5],4,'decline',true],
 ['critical and recovery both clear','hatchet',6,3,[6,6],4,'activate',true],
 ['recovery with Entangling','wire',2,0,[12,5],4,'activate',true],
 ['failed recovery with Entangling decline','wire',2,3,[12,5],2,'decline',true]
])test('fixed recovery with independent hit election: '+label,async t=>{
 const inventory=[{...equippedPistol,id:'scepter',name:'Scepter of Elias',trait:'Presence',range:'Far',damage_die:6,damage_modifier:3,damage_type:'magic',features:['Invigorating'],weapon_slot:'primary',hands:1},secondary==='hatchet'?{id:'hatchet',name:'Hatchet',equipped:true,weapon_slot:'secondary',trait:'Agility',range:'Melee',damage_die:8,damage_modifier:0,damage_type:'physical',features:['Follow-Up'],hands:1}:{id:'wire',name:'Razor Wire',equipped:true,weapon_slot:'secondary',trait:'Finesse',range:'Very Close',damage_die:6,damage_modifier:3,damage_type:'physical',features:['Entangling'],hands:1}];
 const paid=decision==='activate',stressPaid=paid&&secondary==='hatchet',hopePaid=paid&&secondary==='wire',faces=[...duality,face,2,...(stressPaid?[3]:[])];
 const {f,root,q,plan,draws}=await attack(t,faces,{inventory,level:4,throwTrait:'Presence',initialRange:'Melee',profileRef:'adversary:ritual-enforcement-team',stressMarked:stress,hope,declaration:'I attack the guard with my Scepter of Elias.',postHitDecision:null});
 assert.equal(plan.successCostReview.resource,secondary==='hatchet'?'stress':'hope');assert.equal(draws(),3);
 const original=f.rules.rolls.readOriginalRoll('c',q),notice=f.rules.rolls.readReviewNotice('c',q,'success_cost'),message=root.sent.find(m=>m.id===notice.messageId),before=f.rules.readPcLife('c','pc');
 assert.match(message.content,new RegExp('Recovery d4: '+face));assert.equal(message.components[0].components.some(v=>v.custom_id==='vk2rr:activate:'+q),available);
 assert.equal(f.rules.readPcAttack('c',q),null);assert.equal(f.rules.readActionRollSettlement('c',q),null);
 if(!available){
  root.client.emit('interactionCreate',{...rollReviewButton(root,message,'decline','forged-recovery'),customId:'vk2rr:activate:'+q});await root.root.drain();assert.equal(f.rules.rolls.readReviewChoice('c',q,'success_cost'),null);assert.deepEqual(f.rules.readPcLife('c','pc'),before);assert.equal(draws(),3);root.errors.length=0;
 }
 f.restart();const event=rollReviewButton(root,message,decision,'recovery-cost-election');root.client.emit('interactionCreate',event);await root.root.drain();assert.deepEqual(root.errors,[]);
 const hit=f.rules.readPcAttack('c',q),settlement=f.rules.readActionRollSettlement('c',q),intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q),critical=duality[0]===duality[1]?1:0,cleared=face===4?1:0;
 assert.equal(draws(),faces.length);assert.equal(settlement.successRecovery.face,face);assert.equal(settlement.successRecovery.cleared,cleared);assert.ok(settlement.successRecovery.trigger);assert.equal(settlement.effects.stressCleared,critical+cleared);
 assert.equal(settlement.effects.stressSpent,stressPaid?1:undefined);assert.equal(settlement.effects.hopeSpent,hopePaid?1:undefined);assert.equal(settlement.after.life.stress.current,stress-critical-cleared+Number(stressPaid));
 assert.equal(Object.hasOwn(hit.request,plan.successCostReview.key),paid);assert.equal(hit.damage.total,5+(stressPaid?3:0)+critical*(stressPaid?12:6));
 assert.deepEqual(f.rules.rolls.readResultForRequest('c',q),original);
 f.restart();root.client.emit('interactionCreate',event);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(draws(),faces.length);assert.deepEqual(f.rules.readPcAttack('c',q),hit);assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);
});

// SRD pp. 50,60,66: a miss grants neither the conditional recovery
// die nor the independently optional paid Proficiency.
test('fixed recovery with independent hit election: miss draws no trigger',async t=>{
 const inventory=[{...equippedPistol,id:'scepter',name:'Scepter of Elias',trait:'Presence',range:'Far',damage_die:6,damage_modifier:3,damage_type:'magic',features:['Invigorating'],weapon_slot:'primary',hands:1},{id:'hatchet',name:'Hatchet',equipped:true,weapon_slot:'secondary',trait:'Agility',range:'Melee',damage_die:8,damage_modifier:0,damage_type:'physical',features:['Follow-Up'],hands:1}];
 const {f,q,plan,draws}=await attack(t,[1,2],{inventory,level:4,throwTrait:'Presence',initialRange:'Melee',profileRef:'adversary:ritual-enforcement-team',stressMarked:6,declaration:'I attack the guard with my Scepter of Elias.',postHitDecision:null});
 assert.ok(plan.successCostReview);assert.equal(draws(),2);assert.equal(f.rules.rolls.readReviewNotice('c',q,'success_cost'),null);
 const settlement=f.rules.readActionRollSettlement('c',q);
 assert.equal(settlement.evidence.result.success,false);assert.equal(settlement.successRecovery,undefined);assert.equal(settlement.effects.stressSpent,undefined);assert.equal(settlement.after.life.stress.current,6);assert.equal(f.rules.readPcAttack('c',q),null);
 f.restart();assert.deepEqual(f.rules.readActionRollSettlement('c',q),settlement);
});

// SRD pp. 51,66-67: attack range is sampled at the actual attack,
// regardless of independent bundled travel or the later hit election.
for(const [timing,feature,decision,faces] of [
 ['before','Follow-Up','activate',[12,5,2,3]],
 ['before','Follow-Up','decline',[12,5,2]],
 ['before','Follow-Up','miss',[1,2]],
 ['after','Follow-Up','activate',[12,5,2,3]],
 ['after','Follow-Up','decline',[12,5,2]],
 ['before','Entangling','activate',[12,5,2]],
 ['after','Entangling','activate',[12,5,2]]
])test('bundled travel with independent hit election: '+timing+' '+feature+' '+decision,async t=>{
 const proficiency=feature==='Follow-Up',paid=decision==='activate',hitExpected=decision!=='miss';
 const inventory=[{...inventoryExchangeCatalog('Dagger'),id:'dagger',equipped:true},proficiency?{id:'hatchet',name:'Hatchet',equipped:true,weapon_slot:'secondary',trait:'Agility',range:'Melee',damage_die:8,damage_modifier:0,damage_type:'physical',features:['Follow-Up'],hands:1}:{id:'wire',name:'Razor Wire',equipped:true,weapon_slot:'secondary',trait:'Finesse',range:'Very Close',damage_die:6,damage_modifier:3,damage_type:'physical',features:['Entangling'],hands:1}];
 const {f,root,q,plan,draws}=await attack(t,faces,{inventory,moveBefore:timing==='before',moveAfter:timing==='after',initialRange:timing==='before'?'Close':'Melee',profileRef:'adversary:ritual-enforcement-team',postHitDecision:null});
 assert.equal(plan.successCostReview.feature,feature);assert.ok(plan.input.effect.movement);
 if(hitExpected){
  assert.equal(draws(),2);assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,timing==='before'?'Close':'Melee');
  const notice=f.rules.rolls.readReviewNotice('c',q,'success_cost'),message=root.sent.find(v=>v.id===notice.messageId);
  f.restart();root.client.emit('interactionCreate',rollReviewButton(root,message,decision,'travel-hit-election'));await root.root.drain();assert.deepEqual(root.errors,[]);
 }else assert.equal(f.rules.rolls.readReviewNotice('c',q,'success_cost'),null);
 const hit=f.rules.readPcAttack('c',q),settlement=f.rules.readActionRollSettlement('c',q),intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q);
 assert.equal(draws(),faces.length);assert.equal(Boolean(hit),hitExpected);assert.ok(intrinsic.movementRef);
 assert.equal(settlement.effects.stressSpent,paid&&proficiency?1:undefined);assert.equal(settlement.effects.hopeSpent,paid&&!proficiency?1:undefined);
 if(hitExpected){assert.equal(Object.hasOwn(hit.request,proficiency?'successProficiency':'successCondition'),paid);assert.equal(hit.damage.total,3+(paid&&proficiency?3:0));}
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,timing==='before'?'Melee':'Close');
 f.restart();assert.deepEqual(f.rules.readNativeOwnerActionIntrinsic('c',q),intrinsic);assert.deepEqual(f.rules.readPcAttack('c',q),hit);
});

test('Veiled City Disruptive: Severe damage to the printed spirit or Signal profile imposes one Stress, not extra damage dice',async t=>{
 const {inventoryExchangeCatalog}=await import('../../src/v2/rules/inventory-catalog.js');
 const weapon={...inventoryExchangeCatalog('Choirbreaker Rifle'),id:'choirbreaker',equipped:true};
 assert.equal(acquiredWeaponEquipQualified(weapon),true);
 for(const spec of [
  {profileRef:'adversary:river-hound',face:8,expectedStress:1,expectedHp:3},
  {profileRef:'adversary:river-hound',face:7,expectedStress:0,expectedHp:2},
  {profileRef:'adversary:static-wraith',face:6,expectedStress:1,expectedHp:3,localMesh:true},
  {profileRef:'adversary:aster-vale-contractor',face:6,expectedStress:0,expectedHp:3}
 ])await t.test(spec.profileRef+' '+spec.face,async t=>{
  const {f,root,q,draws,narration,hpBefore}=await attack(t,[12,1,spec.face],{...spec,inventory:[weapon],level:5,throwTrait:'Knowledge',declaration:'I fire my Choirbreaker Rifle at the figure.'});
  const row=f.rules.readPcAttack('c',q),pool=f.rules.inspectEncounterNpc('c','s','npc',f.options);
  assert.equal(row.damage.total,spec.face+6);assert.equal(row.stressMarked,spec.expectedStress);assert.equal(row.marks,spec.expectedHp);
  assert.equal(pool.stress.current,spec.expectedStress);assert.equal(pool.hp.current,hpBefore-spec.expectedHp);
  assert.equal(row.severityStress.triggered,!!spec.expectedStress);assert.equal(draws(),3);
  assert.doesNotMatch(JSON.stringify(narration()),/profileHash|damageTaxonomy|adversary:|PRIVATE_NPC_CANARY/);
  assert.equal(narration().committedIntrinsicEffect.attack.stressMarked??0,spec.expectedStress);
  const previous=structuredClone(row);f.restart();assert.deepEqual(f.rules.readPcAttack('c',q),previous);assert.equal(draws(),3);
 });
});

test('Disruptive actual-model intent and committed narration', {skip:process.env.VK2_DISRUPTIVE_INFERENCE!=='1'},async t=>{
 const {inventoryExchangeCatalog}=await import('../../src/v2/rules/inventory-catalog.js');
 const weapon={...inventoryExchangeCatalog('Choirbreaker Rifle'),id:'choirbreaker',equipped:true};
 const {f,root,q,plan,draws,narration}=await attack(t,[12,1,8],{profileRef:'adversary:river-hound',inventory:[weapon],level:5,throwTrait:'Knowledge',declaration:'I fire my Choirbreaker Rifle at the figure. I cannot tell what it is.',actualWeaponInference:true});
 assert.equal(plan.input.difficulty,10);assert.equal(plan.input.trait,"Knowledge");
 const row=f.rules.readPcAttack('c',q);assert.equal(row.marks,3);assert.equal(row.stressMarked,1);assert.equal(draws(),3);assert.equal(narration().committedIntrinsicEffect.attack.stressMarked,1);
 const report=JSON.parse((await import('node:fs')).readFileSync('./.reports/p0-02-m02-disruptive-inference.json','utf8'));
 assert.ok(report.calls.some(c=>c.input.context.purpose==='native_intent_adjudication'&&c.response));
 const post=report.calls.find(c=>c.input.context.purpose==='post_roll_consequence');
 assert.ok(post?.response?.text);assert.doesNotMatch(post.response.text,/River Hound|water spirit|Signal adversary|PRIVATE_NPC_CANARY|profileHash/i);
 assert.ok(root.sent.every(m=>!m.content?.includes('PRIVATE_NPC_CANARY')));
});

test('Disruptive full target Stress uses existing imposed-HP overflow, not a cost or damage reroll',async t=>{
 const {inventoryExchangeCatalog}=await import('../../src/v2/rules/inventory-catalog.js');
 const weapon={...inventoryExchangeCatalog('Choirbreaker Rifle'),id:'choirbreaker',equipped:true};
 const {f,q,draws}=await attack(t,[12,1,4,8],{profileRef:'adversary:river-hound',targetStressFull:true,inventory:[weapon],level:5,throwTrait:'Knowledge',declaration:'I fire my Choirbreaker Rifle at the figure.'});
 const row=f.rules.readPcAttack('c',q),pool=f.rules.inspectEncounterNpc('c','s','npc',f.options);
 assert.equal(row.damage.total,14);assert.equal(row.marks,4);assert.equal(row.stressMarked,0);assert.equal(row.stressOverflowHp,1);assert.equal(pool.stress.current,pool.stress.max);assert.equal(pool.hp.current,1);assert.equal(draws(),4);assert.equal(row.severityStress.triggered,true);
 f.restart();assert.deepEqual(f.rules.readPcAttack('c',q),row);assert.equal(draws(),4);
});
