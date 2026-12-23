import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {createFeaturePreparation} from '../../src/v2/rules/feature-preparation.js';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';

// SRD pp. 48, 50-51, 93-94 and Veiled City Signal/Static Arc.
async function cast(t,{profileRef='adversary:pale-court-thrall',faces=[12,1],damageFaces=[3,4],initialRange='Close',overflow=false,timing=null,expectedRange=null,prevented=false,tonic=false,draught=false,shrinking=false,homet=false}={}){
 const f=await nativeFeatureUseFixture(t,{profileRef,initialRange,level:3,...(overflow?{additionalNpcs:[{actorId:'extra',profileRef:'adversary:pale-court-thrall'},{actorId:'far',profileRef:'adversary:pale-court-thrall'}],pairwiseRanges:[{first:'pc',second:'extra',band:'Close'},{first:'pc',second:'far',band:'Far'},{first:'npc',second:'extra',band:'Close'},{first:'npc',second:'far',band:'Far'},{first:'extra',second:'far',band:'Far'}]}:{}),readWorldSnapshot:(c,s)=>({complete:true,campaignId:c,sceneId:s,sourceRef:'fixture-world',sourceRevision:'1',scopeRevision:'1',entities:[{id:'npc',type:'npc',status:'active',humanControlled:false}],records:[]})});
 const original=f.f.repository.getCharacter,doseName=tonic?'Lionheart Tonic':draught?"Demiurge's Draught":shrinking?'Shrinking Potion':homet?"Homet's Secret Potion":null;
 f.f.repository.getCharacter=id=>{const c=original(id);c.data={...c.data,level:3,proficiency:shrinking?1:2,...(shrinking?{traits:{...c.data.traits,Agility:1}}:{}),domains:['Signal'],domain_cards:[{name:'Static Arc',active:true}],...(doseName?{inventory:[{id:'dose',name:doseName,category:'consumable',quantity:1}]}:{})};return c;};
 if(doseName){
  const declaration='I drink '+doseName+'.',dose=await f.authoredSource('pc',declaration);
  const store=f.f.root.sceneStore,gm=f.options.gmSourceAuthority,frame=gm.authenticate(gm.issueWorldFrame({campaignId:'c',sceneId:'s'}));
  store.commitSnapshot({campaignId:'c',principal:'u',sourceRef:'tonic-choice',records:[{kind:'message',expectedRevision:null,data:{id:'tonic-choice',campaignId:'c',userId:'u',channelId:'private',deleted:false,text:'Confirm.',origin:'discord_component'}}]},{check(){}});
  const choice=f.options.sourceAuthority.authenticate({campaignId:'c',messageId:'tonic-choice',userId:'u',actorId:'pc'});
  const input={campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:dose.id,sourceRevision:dose.revision,gmSourceRef:frame.id,gmSourceRevision:frame.revision,useItemId:'dose',declaration};
  const options={...f.options,readCharacter:id=>f.f.repository.getCharacter(id),inspectEquipmentOpportunity:()=>({pressure:'calm',revision:'1'})};
  const plan=f.rules.previewWeaponSwap(input,options);
  f.rules.commitWeaponSwap(input,'tonic-choice',{...options,readEquipmentChoice:()=>({decision:'accept',sourceRef:choice.id,sourceRevision:choice.revision,termsHash:plan.termsHash})});
  assert.equal(f.options.readActorSnapshot('c','pc').data.proficiency,tonic?3:shrinking?0:2);
 }
 if(overflow){f.observeTarget('extra');f.observeTarget('far');}
 const source=await f.authoredSource('pc',timing==='before'?'I step closer, then cast Static Arc at the figure.':timing==='after'?'I cast Static Arc at the figure, then step back.':'I cast Static Arc at the figure.');
 const authority=createNativeNoRollAuthority({actionStore:f.rules,authorities:f.options}),compiler=createFeaturePreparation({actionStore:f.rules,modifiers:f.modifiers,movementAuthority:authority,...f.options});
 const locator={feature:'domain:signal:static-arc',slot:'base',source_hash:f.catalog.findDomainCard('domain:signal:static-arc').source_hash};
 const forced=overflow?{updates:authority.featureForcedTargets(source,'npc').map(v=>({target_ref:v.target_ref,band:v.target_ref==='self'?'Very Close':v.band}))}:null;
 const movement=timing?{declaration:timing==='before'?'step closer':'step back',distance:'Close',timing,updates:[{target_ref:f.contact.targetRef,band:timing==='before'?'Close':'Far'}],...(timing==='after'?{hit_bands:['Close']}: {})}:null;
 const parameters={...locator,target_ref:f.contact.targetRef,...(forced?{forced}:{}),...(movement?{movement}:{})};
 const before=f.rules.inspectEncounterNpc('c','s','npc',f.options),range=f.rules.inspectEncounterRange('c','s','pc','npc',f.options);
 assert.throws(()=>compiler.prepare(source,'pc',{...parameters,forced:{updates:forced?forced.updates.map(v=>v.target_ref==='self'?{...v,band:'Far'}:v):[{target_ref:'self',band:'Far'}]}}),/printed destination/);
 const prepared=compiler.prepare(source,'pc',parameters),q=prepared.requestRef,r=f.rules.rolls.readRequest('c',q);
 if(draught)assert.match(r.stakes,/gain \+1 Proficiency from pending equipment/);
 const binding=f.rules.readFeatureUseBinding('c',q);assert.deepEqual(binding.limit,{scope:'declaration'});
 assert.equal(f.rules.readFeatureUseClaim('c',q),null);
 assert.deepEqual(f.rules.inspectEncounterRange('c','s','pc','npc',f.options),range);
 await f.publish(r,source);let draws=0,damageDraws=0;
 const roll=f.rules.rolls.generateOwnerRoll('c',q,{interactionId:'static-arc',ownerUserId:'u',bindingHash:'a'.repeat(64)},{check(){},rng(){return faces[draws++];}});
 f.lifecycle.ownerRolled(source,q,roll.id);
 f.rules.commitActionRoll({campaignId:'c',requestRef:q,rollRef:roll.id,expectedActionRevision:4,expectedHopeRevision:1,expectedLifeRevision:1},{sourceAuthority:f.options.sourceAuthority,ownerInspector:f.ownerInspector,rollStore:f.rules.rolls,readEncounter:(c,s)=>f.rules.readEncounter(c,s,f.options),check(){}});
 const input={campaignId:'c',requestRef:q,rollRef:roll.id,expectedActionRevision:5},success=faces[0]===12||faces[1]===12||faces[0]===faces[1],options={...f.options,rng(){return damageFaces[damageDraws++];}};
 const complete=success&&(homet||faces[0]>=faces[1]);
 const receipt=complete?f.rules.resolveFeatureAction(source,input,options):f.rules.commitFeatureCondition(source,input,options),damage=f.rules.readDomainDamage('c',q);
 assert.equal(draws,2);assert.equal(damageDraws,success?damageFaces.length:0);assert.equal(!!damage,success);if(success)assert.equal(damage.forcedMovement.prevented,prevented);
 const after=f.rules.inspectEncounterNpc('c','s','npc',f.options);
 assert.equal(after.hp.current,before.hp.current-(damage?.marks??0));
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,expectedRange??(success?'Very Close':initialRange));
 f.restart();const savedSource=f.options.sourceAuthority.inspectReference(source.id,source.revision);
 assert.deepEqual(f.rules.readDomainDamage('c',q),damage);
 assert.deepEqual(complete?f.rules.resolveFeatureAction(savedSource,input,{...f.options,rng(){throw Error('No redraw');}}):f.rules.commitFeatureCondition(savedSource,input,f.options),receipt);
 assert.equal(f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band,expectedRange??(success?'Very Close':initialRange));
 if(overflow){assert.equal(f.rules.inspectEncounterNpc('c','s','extra',f.options).hp.current,0);assert.equal(f.rules.inspectEncounterNpc('c','s','far',f.options).hp.current,1);}
 return {f,damage,receipt,binding};
}
test('Static Arc reuses source-owned Spellcast, proficiency, NPC HP and forced range receipts',async t=>{
 const ordinary=await cast(t);assert.equal(ordinary.damage.damage.total,10);assert.equal(ordinary.damage.damage.bonus,undefined);assert.equal(ordinary.damage.forcedMovement.rule.anchorBand,'Very Close');
 const failure=await cast(t,{faces:[1,2],damageFaces:[]});assert.equal(failure.damage,null);
});
test('Static Arc adds exactly one source-qualified signal die and critical maximum',async t=>{
 const {damage}=await cast(t,{profileRef:'adversary:static-wraith',faces:[8,8],damageFaces:[3,4,5]});
 assert.equal(damage.damage.total,37);assert.equal(damage.damage.criticalBonus,22);assert.deepEqual(damage.damage.bonus,{sides:6,die:5});
});

test('Static Arc shares SRD p. 94 Minion overflow, reach and restart with weapon attacks',async t=>{
 const {damage}=await cast(t,{overflow:true});assert.deepEqual(damage.minionOverflow.map(v=>v.npcId),['extra']);assert.equal(damage.minionOverflow[0].marks,1);
});

for(const [timing,faces,initialRange,expectedRange] of [['before',[12,1],'Far','Very Close'],['before',[1,2],'Far','Close'],['after',[12,1],'Close','Close'],['after',[1,2],'Close','Far']]){
 test('Static Arc combined '+timing+' '+(faces[0]===12?'hit':'miss')+' uses exact projected range',async t=>{
  const {receipt}=await cast(t,{timing,faces,initialRange,expectedRange,damageFaces:faces[0]===12?[3,4]:[]});assert.equal(receipt.movementTiming,timing);assert.ok(receipt.movementRef);
 });
}

test('Static Arc post-hit voluntary travel uses the unchanged branch when Predatory Grace prevents relocation',async t=>{
 const {damage,receipt}=await cast(t,{profileRef:'adversary:pale-court-knight',timing:'after',faces:[12,12],damageFaces:[3,4],expectedRange:'Far',prevented:true});
 assert.equal(damage.forcedMovement.prevention.feature,'Predatory Grace');assert.ok(receipt.movementRef);
});


// SRD pp. 48,50,84: pre-roll Spellcast binding remains exact when the same
// Fear result expires the temporary Proficiency before damage settlement.
test('Lionheart Tonic expires before Fear Spellcast damage; Hope retains the die',async t=>{
 const fear=await cast(t,{tonic:true,faces:[5,12],damageFaces:[3,4]});
 assert.equal(fear.binding.damageFrame.proficiency,3);
 assert.equal(fear.damage.damage.expression,'2d8+3');
 assert.equal(fear.f.options.readActorSnapshot('c','pc').data.proficiency,2);
 const hope=await cast(t,{tonic:true,faces:[12,5],damageFaces:[3,4,5]});
 assert.equal(hope.damage.damage.expression,'3d8+3');
 assert.equal(hope.f.options.readActorSnapshot('c','pc').data.proficiency,3);
});


test('SRD pp.48,50,83 Demiurge Draught applies to a successful damaging Spellcast',async t=>{
 const {f,damage,binding}=await cast(t,{draught:true,faces:[12,5],damageFaces:[3,4,5]});
 assert.equal(binding.damageFrame.attackRider.amount,1);
 assert.equal(damage.damage.expression,'3d8+3');
 assert.equal(f.options.readActorSnapshot('c','pc').data.proficiency,2);
 assert.equal(f.rules.readEquipmentUseHistory('c','pc','s','u','1').find(v=>v.name==="Demiurge's Draught").status,'use_recorded_not_current_effect');
});

test('SRD pp.50,81: zero Proficiency from Shrinking Potion preserves domain flat modifier without base dice',async t=>{
 const {damage}=await cast(t,{shrinking:true,damageFaces:[]});
 assert.deepEqual(damage.damage.dice,[]);assert.equal(damage.damage.total,3);assert.equal(damage.damage.criticalBonus,0);
});

test('Homet Secret Potion converts a successful Fear damaging Spellcast without replacing dice',async t=>{
 const {f,damage}=await cast(t,{homet:true,faces:[5,12],damageFaces:[3,4]});
 assert.equal(damage.damage.criticalBonus,16);assert.equal(damage.damage.total,26);
 const r=f.rules.readActionRollSettlement('c',damage.requestRef);
 assert.deepEqual([r.evidence.result.hope,r.evidence.result.fear],[5,12]);assert.equal(r.evidence.result.duality,'Critical');assert.equal(r.evidence.result.naturalDuality,'Fear');
 assert.equal(r.effects.fearGain,0);assert.equal(r.effects.hopeGain,1);
 assert.equal(f.rules.readPendingCriticalConversion('c','pc','u'),null);
});
