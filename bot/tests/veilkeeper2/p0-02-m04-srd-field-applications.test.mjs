import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {createFieldApplicationHistory,fieldApplicationDuration} from '../../src/v2/rules/field-application-history.js';
import {planNarrativeEquipmentUse} from '../../src/v2/rules/narrative-equipment-use.js';
import {restReceiptKey} from '../../src/v2/rules/rest-history.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
function fixture(t,name,level=4){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE vk3_action_events(campaign TEXT,source TEXT,data TEXT,PRIMARY KEY(campaign,source))');
 const put=row=>db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c',row.id,JSON.stringify(row));
 const source={campaign:'c',scene:'s',principal:'u',actors:['pc'],revision:'1'};
 const item={id:'item',name,category:'consumable',quantity:1},declaration='I use my '+name;
 const {fieldUse,inventoryAfter}=planNarrativeEquipmentUse([item],item.id,declaration);
 const duration=fieldApplicationDuration(name,level);if(duration)fieldUse.fictionalDuration=duration;
 const use={id:'use',kind:'native_equipment_use',campaignId:'c',actorId:'pc',ownerUserId:'u',fieldUse,inventoryAfter,input:{campaignId:'c',actorId:'pc',sceneId:'s',useItemId:item.id,declaration,sourceRef:'owner',sourceRevision:'1'},effectsCommitted:true,publicationAuthority:false};
 put(use);
 const deliveries=new Map(),scene={id:'s',status:'active',revision:'1'};
 const store={inspectNative:(c,id)=>c==='c'?deliveries.get(id):null};
 const o={check(){},sourceAuthority:{revalidate:()=>true,inspectControl:()=>({role:'owner',kind:'pc',actorId:'pc'})},narrativeStore:store,readScene:()=>scene};
 const compose=()=>createFieldApplicationHistory(db,(check,fn)=>{check();return fn();});
 let api=compose();
 function delivery(id,text,recipients=['u'],s='s'){
  const draft={audience:{scene:s,recipients},delivery:{mode:'private'}},value={heldCount:0,candidateText:text};
  const review={value,fingerprint:hash(value)},authorization={authority:'native_ai_gm',kind:'narrative',parts:[text],textHash:hash(text),sourceRef:id,sourceRevision:'1',reviewHash:review.fingerprint},deliveredParts=[{index:0,messageId:'m-'+id,textHash:hash(text)}],published={messageIds:['m-'+id]};
  deliveries.set(id,{status:'published',revision:'1',data:{draft,fingerprint:hash(draft),review,authorization,deliveredParts,published}});
  return {...source,id,scene:s};
 }
 function record(id,subject,excerpt,state='observed',opts={}){
  return api.recordFieldApplication(delivery(id,excerpt,opts.recipients,opts.scene),{useRef:use.id,subject,excerpt,state},o);
 }
 function rest(ref,result,actor='pc',owner='u'){
  const input={restRef:ref},state={life:{actorId:actor,ownerUserId:owner}};
  put({id:restReceiptKey(ref),kind:'native_party_rest',campaignId:'c',input,inputHash:hash(input),result,effectsCommitted:true,actors:[{actorId:actor,before:state,after:state}]});
 }
 return {db,use,record,rest,read:(u='u',s='s')=>api.readFieldApplications('c','pc',u,s,'1',store),candidates:(text='',u='u',s='s')=>api.readFieldApplicationCandidates('c','pc',u,s,store,'1',text),restart:()=>{api=compose();},delivery};
}
const cases=[
 ['Gill Salve','your neck','The Gill Salve on your neck lets you breathe underwater.',4],
 ['Acidpaste','the iron hatch','Bright flashes eat away the iron hatch.',null,'history'],
 ['Featherbone','your descent','Featherbone lets you control your descent.',4],
 ['Wingsprout','Your wings','Your wings unfurl and permit flight.',4],
 ['Bridge Seed','the blue arch','Climbable vines grow to the blue arch within Far range.',null,'fiction','short'],
 ['Bonding Honey','The red plate and brass ring','The red plate and brass ring become permanently glued together.',null,'history'],
 ['Warding Candle','The west candle','The west candle casts a protective Close halo.',60],
 ['Verglasian Seed','The shallow pond','The shallow pond freezes instantly within Close range.',null,'history'],
 ['Packet of Space Dust','the picnic basket','The covered contents of the picnic basket become lighter than air.',60],
 ["Deathseer's Powder",'the deceased courier','A spectral reprise shows the final minute of the deceased courier.',null,'history'],
 ["Slayer's Salt",'the north threshold','A line of salt bars undead from crossing the north threshold.'],
 ['Glowmoss Mushroom','The three mushroom pieces','The three mushroom pieces glow bright blue.',null,'fiction','long'],
 ['Instant Camp','The canvas tent','The canvas tent unfolds, safely housing six people.',null,'fiction','long'],
 ['Gossip Flower','The blue flower','The blue flower grows in soil and records audible speech.'],
 ["Stonemason's Fortune",'The stone wall','The stone wall rises where the brick struck the ground, six feet high, ten feet wide, two feet deep.',null,'history'],
 ['Sunlight Orb','The courtyard','The courtyard within Very Far appears sunlit.',1440],
 ['Moonlight Orb','The courtyard','The courtyard within Very Far appears moonlit.',1440],
 ["Psychopomp's Shroud",'the deceased guard','The shroud covers the deceased guard and the spirit becomes a spectral assistant.'],
 ['Phial of Deep Ink','Your cephalopod form','Your cephalopod form has rubbery skin, soft bones, underwater breathing and eight limbs.',60],
 ['Quintessential Severant','The silver enchantment','The silver enchantment is severed and the blade shatters.',null,'history'],
 ["Necroprancer's Bell",'The skeletal steed','The skeletal steed rises from the earth and serves you until sunrise.']
];
for(const [name,subject,excerpt,minutes=null,scope='fiction',expiry=null] of cases)test('SRD application: '+name,t=>{
 const f=fixture(t,name);const candidate=f.candidates()[0];
 assert.equal(candidate.name,name);assert.ok(candidate.task);assert.equal(candidate.fictionalDuration?.minutes??null,minutes);
 assert.equal(candidate.restExpiry??null,expiry);assert.deepEqual(f.read(),[]);assert.deepEqual(f.candidates('','other'),[]);
 const receipt=f.record('first',subject,excerpt);assert.equal(receipt.effectsCommitted,true);
 assert.deepEqual(f.record('first',subject,excerpt),receipt);
 assert.throws(()=>f.record('wrong-subject','other','The other thing appears.'),/subject and scope/);
 assert.throws(()=>f.record('private',subject,excerpt,'observed',{recipients:['other']}),/owner field application delivery/);
 const [application]=f.read();assert.equal(application.status,scope==='history'?'historical_application':'last_observed_application');
 assert.equal(application.fictional_duration?.minutes??null,minutes);assert.equal(application.rest_expiry??null,expiry);
 assert.deepEqual(application.observations,[excerpt]);assert.deepEqual(f.read('other'),[]);
 f.restart();assert.deepEqual(f.read(),[application]);
 if(scope==='history'){assert.deepEqual(f.candidates(excerpt),[]);return;}
 if(expiry){
  f.rest('other',expiry,'other','other');f.rest('interrupted','none');f.rest('wrong',expiry==='short'?'long':'short');
  assert.equal(f.read()[0].status,'last_observed_application');
  f.rest('correct',expiry);assert.equal(f.read()[0].status,'application_ended');assert.equal(f.read()[0].expiry_reason,'completed_'+expiry+'_rest');
  assert.deepEqual(f.candidates(excerpt),[]);assert.throws(()=>f.record('late',subject,excerpt),/subject and scope/);
  assert.deepEqual(f.record('first',subject,excerpt),receipt);
  f.restart();assert.equal(f.read()[0].status,'application_ended');
 }else{
  assert.deepEqual(f.candidates('Unrelated event.'),[]);
  const ending=subject+' no longer has the printed effect.';
  f.record('end',subject,ending,'ended');assert.equal(f.read()[0].status,'application_ended');assert.deepEqual(f.candidates(ending),[]);
 }
});
test('rest expiry prevents first observation from resurrecting an expired application',t=>{
 const f=fixture(t,'Instant Camp');f.rest('long','long');
 assert.deepEqual(f.candidates(),[]);assert.throws(()=>f.record('late','The tent','The tent unfolds.'),/subject and scope/);
 assert.deepEqual(f.read(),[]);
});
test('printed level duration is frozen and no fabricated clock is used',t=>{
 for(const name of ['Gill Salve','Featherbone','Wingsprout']){
  assert.deepEqual(fieldApplicationDuration(name,1),{minutes:1,level:1});
  assert.deepEqual(fieldApplicationDuration(name,10),{minutes:10,level:10});
  assert.throws(()=>fieldApplicationDuration(name,0),/activation level/);
 }
 const f=fixture(t,'Wingsprout',7);f.record('first','The wings','The wings unfold.');
 assert.equal(f.read()[0].fictional_duration.minutes,7);
 f.rest('short','short');assert.equal(f.read()[0].status,'last_observed_application');
});


// Mocked Discord integration; the same generic use/delivered observation
// flow is already used by modern field gear. No model-quality claim.
test('SRD applications pass through contextual owner confirmation and delivered GM narration',async t=>{
 const {nativeFeatureUseFixture}=await import('./helpers/native-feature-use-fixture.mjs');
 const f=await nativeFeatureUseFixture(t,{level:4}),root=f.f,getCharacter=root.repository.getCharacter;
 const name='Gill Salve',id='gill';
 root.repository.getCharacter=ref=>{const pc=getCharacter(ref);return ref==='pc'?{...pc,data:{...pc.data,inventory:[{id,name,category:'consumable',quantity:1}]}}:pc;};
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 const subject='your neck',excerpt='The salve on your neck lets you breathe underwater for four minutes.';
 let source,phase='offer';
 root.rootOptions.nativeFeatureRollsEnabled=true;
 root.rootOptions.rng=()=>{throw Error('No dice for this application');};
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(context.purpose==='native_environmental_equipment'){
   const candidate=context.fieldApplications.find(v=>v.itemRef===id);
   if(phase==='observe'){
    assert.ok(candidate);assert.deepEqual(candidate.fictionalDuration,{minutes:4,level:4});
    return {text:JSON.stringify({events:[],applications:[{useRef:candidate.ref,subject,excerpt,state:'observed'}]})};
   }
   return {text:'{"events":[],"applications":[]}'};
  }
  if(phase==='observe')return {text:excerpt,materialClaims:[]};
  if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const {reason,...proposal}=history[0].toolResults[0].result.operations.find(v=>v.action.kind==='equipment.offer_use'&&v.action.parameters.item===id);
   proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:source.text};
   return {toolCalls:[{id:'offer',name:'action_propose',arguments:proposal}]};
  }
  return {text:'The salve is ready.',materialClaims:[]};
 }};
 f.restart();
 const before=f.rules.readPcLife('c','pc');
 async function say(text){
  source=await f.authoredSource('pc',text);const event=f.options.sourceAuthority.eventForReference(source.id);
  root.client.emit('messageCreate',{id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);
 }
 await say('I apply my Gill Salve to my neck.');
 const notice=root.sent.findLast(m=>m.content?.startsWith('Use one Gill Salve?'));assert.ok(notice);assert.match(notice.content,/4 fictional minutes/);
 assert.equal(f.options.readActorSnapshot('c','pc').data.inventory[0].quantity,1);
 const choice={id:'gill-choice',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async payload=>root.replies.push(payload)};
 root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.equal(f.options.readActorSnapshot('c','pc').data.inventory.length,0);
 const scene=root.root.sceneStore.readers.readScene('c',source.scene),epoch=scene.authorityRevision??scene.revision;
 assert.deepEqual(f.rules.readEquipmentUseHistory('c','pc','s','u',epoch)[0].fictional_duration,{minutes:4,level:4});
 assert.deepEqual(f.rules.readFieldApplications('c','pc','u','s',epoch,f.turns),[]);
 phase='observe';await say('What is the result of the salve?');
 const [application]=f.rules.readFieldApplications('c','pc','u','s',epoch,f.turns);
 assert.ok(application);assert.equal(application.subject,subject);assert.deepEqual(application.observations,[excerpt]);
 assert.deepEqual(application.fictional_duration,{minutes:4,level:4});assert.deepEqual(f.rules.readPcLife('c','pc'),before);
 assert.deepEqual(f.rules.readFieldApplications('c','pc','other','s',epoch,f.turns),[]);
 f.restart();assert.deepEqual(f.rules.readFieldApplications('c','pc','u','s',epoch,f.turns),[application]);
 root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(f.options.readActorSnapshot('c','pc').data.inventory.length,0);
});
