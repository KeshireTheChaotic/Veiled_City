import test from 'node:test';
import {secondaryWeaponBonus} from '../../src/v2/rules/srd-secondary-weapon-profiles.js';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {compileWeaponThrow,extraTargetWeaponRule,hasExtending,pairedWeaponRule,sheetWeapons,pcWeaponDamage,npcHpMarks} from '../../src/v2/rules/pc-attack.js';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {openKnowledgeStore} from '../../src/v2/knowledge-store.js';
import {createWorldKnowledgeAuthority} from '../../src/v2/world-knowledge.js';
import {alternateWeaponProfile} from '../../src/v2/rules/srd-alternate-weapon-profiles.js';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
import {adjudicateNativeIntent} from '../../src/v2/native-intent-adjudication.js';
import {nativeResponseSchema} from '../../src/v2/native-response-schema.js';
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
 assert.equal(options.length,3);
 const {targets}=options[0].action.parameters;
 assert.equal(targets.length,17);
 for(const contact of seen)assert.ok(targets.some(v=>v.target_ref===contact.targetRef));
 const selected=targets.at(-1).target_ref;
 let committed=0;
 const run=target_ref=>adjudicateNativeIntent({source,authority,packet:{visibility:'recipients'},
  generate:async input=>{
   const variants=nativeResponseSchema(input.context,false).anyOf;
   const roll=variants.find(v=>v.properties.decision.enum.includes('roll'));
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

async function attack(t,faces,{weaponFeature='',profileRef,inventory,localMesh=false,thrown=false,throwRange='Very Close',throwTrait='Finesse',retention='dropped',potion=false,coating=false,devastating=false,stressMarked=0,pairedFeature=null,secondRange='Very Close',expectNoPaidOption=false,extraTargets=0,paidAdds=2,alternate=false,moveBefore=false,moveAfter=false,damageFault=false,initialRange='Close',declaration=null,provisionalNpc=false}={}){
 const extraIds=Array.from({length:extraTargets},(_,i)=>'extra-'+i);
 const f=await nativeFeatureUseFixture(t,{armorMarked:0,stressMarked,profileRef,provisionalNpc,initialRange:moveAfter?'Melee':initialRange,...(localMesh?{additionalNpcs:[{actorId:'relay',profileRef:'adversary:choir-relay'}],pairwiseRanges:[{first:'npc',second:'relay',band:'Close'}]}:{}),
  ...(pairedFeature?{initialRange:'Very Close',additionalNpcs:['second',...extraIds].map(actorId=>({actorId,profileRef:'adversary:pale-court-thrall'})),
   pairwiseRanges:[{first:'pc',second:'second',band:secondRange},{first:'npc',second:'second',band:pairedFeature==='Ricochet'?'Very Close':'Close'},
    ...extraIds.map(second=>({first:'pc',second,band:'Close'}))]}:{})}),root=f.f,original=root.repository.getCharacter;
 let secondContact;
 if(pairedFeature)secondContact=f.observeTarget('second');
 const extraContacts=extraIds.map(id=>f.observeTarget(id));
 root.repository.getCharacter=id=>{const pc=original(id);if(id==='pc')pc.data={...pc.data,proficiency:1,traits:{Agility:0,Strength:0,Finesse:2,Instinct:2,Presence:0,Knowledge:0},inventory:[...(inventory??['Compact Pistol — Finesse, Close, 1d8 physical, One-Handed; Concealable'+weaponFeature]),...(potion?[{category:'consumable',id:'control',name:'Control Potion',quantity:1}]:[]),...(coating?[{category:'consumable',id:'venom',name:'Grindletooth Venom',quantity:1}]:[])]};return pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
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
 if(potion){
  await useAttackConsumable(f,root,{id:'control',utterance:'I drink the Control Potion.',prompt:'Use one Control Potion? Gain +1 to your next Finesse roll.',
   projection:{field:'next_trait_bonus',value:{trait:'finesse',amount:1}}});
  assert.equal(f.rules.readTraitConsumableModifier('c','pc','u','1','Strength','different-trait'),null);
  assert.equal(f.rules.readTraitConsumableModifier('c','pc','u','1','Finesse','preview').amount,1);
 }
 if(coating)await useAttackConsumable(f,root,{id:'venom',utterance:'I apply Grindletooth Venom to my Compact Pistol.',
  prompt:'Use one Grindletooth Venom? Add 1d6 to the next damage roll with Compact Pistol.',
  projection:{field:'next_weapon_damage',value:{damageType:'physical',sides:6,itemId:equippedPistol.id,name:equippedPistol.name}},weaponId:equippedPistol.id});
 const variable=pairedFeature==='Bouncing',totalTargets=inventory?.[0]?.name==='Ricochet Axes',stressCost=variable?paidAdds+Number(totalTargets):1;
 const paidDeclaration=variable&&`I mark ${stressCost} Stress to attack with my ${inventory[0].name} using Bouncing: ${paidAdds===0?'the Fixer only':paidAdds===1?'the Fixer and the first thrall':'the Fixer and the first two thralls'}.`;
 const source=await f.authoredSource('pc',declaration??(moveBefore?'I close the distance to the tall figure, then stab with my dagger.':moveAfter?'I stab the tall figure with my dagger and then back away to Close range.':alternate?'I channel a long-range shot from my Casting Sword at the tall figure.':variable?paidDeclaration:pairedFeature?`I mark 1 Stress to ${thrown?'throw':'strike with'} my ${inventory[0].name} at the Fixer and catch the thrall with ${pairedFeature}.`:thrown?`I throw my ${inventory[0].name} at the tall figure.`:'I draw my pistol and shoot the tall figure.'));let draws=0,option=null,narration=null;
 root.rootOptions.nativeFeatureRollsEnabled=true;if(provisionalNpc)root.rootOptions.directorEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>{
  if((devastating||pairedFeature)&&draws===0)assert.equal(f.rules.readPcLife('c','pc').life.stress.current,stressMarked+stressCost);
  return faces[draws++];
 };
 root.rootOptions.provider={async generate(p){const c=p.context;
  if(c.visibility==='recipients')assert.doesNotMatch(JSON.stringify(c),/PRIVATE_MESH_CANARY/);
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(c.purpose==='native_intent_adjudication'){
   option=c.options.find(v=>v.kind==='attack.npc'&&Boolean(v.parameters.thrown)===thrown&&Boolean(v.parameters.devastating)===devastating&&Boolean(v.parameters.alternate)===alternate&&
    (moveBefore?v.parameters.requires_movement===true&&v.parameters.weapon===inventory[0].name:!v.parameters.requires_movement)&&
    (variable?v.parameters.additional_targets?.length===extraIds.length+1&&v.parameters.target_ref!==secondContact.targetRef&&
      !extraContacts.some(contact=>contact.targetRef===v.parameters.target_ref):v.parameters.additional_target===secondContact?.targetRef));
   if(expectNoPaidOption)return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
   assert.ok(option,'qualified attack offered for the visible target');
   return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:moveBefore||moveAfter?'Close':null,bands:moveBefore?['Melee']:moveAfter?['Close']:[],...(moveAfter?{movement_timing:'after'}:{}),trait:'Strength',difficulty:25,stakes:'Resolve the attack separately against each chosen target.',
    ...(variable?{additional_targets:[secondContact.targetRef,...extraContacts.map(contact=>contact.targetRef)].slice(0,paidAdds)}:{})})};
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
 if(variable&&!totalTargets){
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
 const message=root.sent.find(entry=>entry.content?.includes(prompt));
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
  const dagger={...equippedPistol,id:'dagger',name:'Dagger',range:'Melee',damage_die:6};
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
 const dagger={...equippedPistol,id:'dagger',name:'Dagger',range:'Melee',damage_die:6};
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
  const dagger={...equippedPistol,id:'dagger',name:'Dagger',range:'Melee',damage_die:6};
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
 assert.equal(f.rules.inspectEncounterNpc('c','s','extra-1',f.options).hp.current,1);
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
 assert.equal(f.rules.inspectEncounterNpc('c','s','extra-0',f.options).hp.current,1);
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
