// Derived from NC6 12acf397 existing registered cases; only fixture identity/metadata adapted.
import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {fixtureDefinitions,inventoryInstance,installInventory} from './helpers/nc06-source-fixtures.mjs';
import {createNativeNoRollAuthority} from '../../src/v2/native-no-roll-authority.js';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';

for(const [name,resource,bonus,face,hpMarked,stressMarked,number,page] of [
 ['Health Potion','hp',1,4,2,3,'19',80]
])test('NC5 renamed '+name+' fixed-input registered recovery has private owner control and durable replay',async t=>{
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
 const printed={...profile,id:'printed',name:recovery.name,quantity:2},
  renamed={...profile,id:'unadmitted',name:'Unregistered Recovery Copy',quantity:1};
 installInventory(f,[printed,renamed]);
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 const draws=[];
 root.rootOptions.nativeFeatureRollsEnabled=true;
 root.rootOptions.rng=sides=>{assert.equal(sides,4);draws.push(sides);return face;};
 const source=await f.authoredSource('pc','I drink my '+recovery.name+'.');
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
 const notice=root.sent.find(m=>m.content?.startsWith('Use one '+recovery.name+'?'));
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

for(const [mode,label] of [['settle','settles exact owner cost, shared damage and durable replay'],['revoked','rejects changed source after private notice and restart'],['partial','preserves separate ordinary NPC difficulties and receipts'],['duplicate','rejects duplicate owned item identity after private notice'],['provenance','rejects contradictory page after private notice']])test('NC5 renamed Quick import '+label,async t=>{
 const [quick]=fixtureDefinitions();
 const old=inventoryInstance(quick,{id:'imported:fixture-quick',renamed:true});
 const f=await nativeFeatureUseFixture(t,{initialRange:'Melee',profileRef:'adversary:pale-court-fixer',
  additionalNpcs:[{actorId:'second',profileRef:mode==='partial'?'adversary:pale-court-elder':'adversary:pale-court-fixer'}],
  pairwiseRanges:[{first:'pc',second:'second',band:'Melee'}]});
 const root=f.f,second=f.observeTarget('second');
 const items=[old]; installInventory(f,items);
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const source=await f.authoredSource('pc','I mark one Stress to use Quick with my '+quick.name+' against both guards.');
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
   const option=c.options.find(v=>v.kind==='attack.npc'&&v.parameters.weapon===quick.name&&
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
 if(mode==='revoked'||mode==='duplicate'||mode==='provenance'){
  const state=()=>({life:f.rules.readPcLife('c','pc'),attack:f.rules.readPcAttack('c',q),cost:f.rules.readPcAttackCost('c',q),
   settlement:f.rules.readActionRollSettlement('c',q),result:f.rules.rolls.readResultForRequest('c',q),
   targets:['npc','second'].map(id=>f.rules.inspectEncounterNpc('c','s',id,f.options).hp)});
  const initial=structuredClone(state());
  root.client.emit('interactionCreate',{...interaction,id:'nc06-wrong-owner',user:{id:'other',bot:false}});
  await root.root.drain();assert.equal(root.errors.length,1);root.errors.length=0;
  assert.deepEqual(draws,[]);assert.deepEqual(state(),initial);
  if(mode==='duplicate')items.push({...old,equipped:false});else items[0]={...old,...(mode==='provenance'?{page:57}:{hands:1})};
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
