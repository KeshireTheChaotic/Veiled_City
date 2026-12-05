import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {createEnvironmentalEquipment,readEnvironmentalConditions} from '../../src/v2/rules/environmental-equipment.js';
import {advanceNativeSpotlight} from '../../src/v2/rules/action-roll-settlement.js';
import {planNarrativeEquipmentUse} from '../../src/v2/rules/narrative-equipment-use.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
test('environmental ward deployment conserves quantity, binds placement, applies one condition and expires on the target spotlight',()=>{
 const db=new DatabaseSync(':memory:');try{
 db.exec('CREATE TABLE vk3_action_events(campaign TEXT,source TEXT,data TEXT,PRIMARY KEY(campaign,source))');
 const c='campaign',scene='scene',actor='owner',item={id:'ward',name:'Emergency Ward Strip',category:'item',quantity:2};
 const input={campaignId:c,sceneId:scene,actorId:actor,useItemId:item.id,sourceRef:'source',declaration:'Apply Emergency Ward Strip to the cellar doorway.'};
 const plan=planNarrativeEquipmentUse([item],item.id,input.declaration,input.sourceRef);
 assert.equal(plan.inventoryAfter.reduce((sum,x)=>sum+x.quantity,0),2);
 assert.equal(plan.inventoryAfter[0].quantity,1);assert.equal(plan.inventoryAfter[1].disposition,'deployed');
 assert.throws(()=>planNarrativeEquipmentUse(plan.inventoryAfter,plan.fieldUse.deploymentId,input.declaration,'other'),/Exact carried/);
 const r={id:'use',kind:'native_equipment_use',campaignId:c,actorId:actor,ownerUserId:'user',input,...plan,effectsCommitted:true,publicationAuthority:false};
 db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,r.id,JSON.stringify(r));
 const service=createEnvironmentalEquipment(db,(check,fn)=>{db.exec('BEGIN');try{check();const r=fn();check();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}});
 const text='The Emergency Ward Strip adheres to the cellar doorway. A hostile wraith crosses the cellar doorway.';
 const source={campaign:c,scene,revision:'1',id:'turn',actors:[actor],principal:'user'};
 const a={kind:'narrative',authority:'native_ai_gm',sourceRef:source.id,sourceRevision:source.revision,parts:[text],textHash:hash(text)};
 const review={heldCount:0,candidateText:text};a.reviewHash=hash(review);
 const draft={audience:{scene,recipients:['user']},delivery:{mode:'private'}};
 const row={status:'published',revision:source.revision,data:{authorization:a,draft,fingerprint:hash(draft),review:{value:review,fingerprint:hash(review)},deliveredParts:[{index:0,messageId:'m',textHash:hash(text)}],published:{messageIds:['m']}}};
 const o={check(){},sourceAuthority:{revalidate:()=>true},narrativeStore:{inspectNative:()=>row},readActor:(c,id)=>['wraith','other'].includes(id)?{id,kind:'npc',status:'active',sceneId:scene}:null};
 assert.equal(service.readEnvironmentalEquipmentCandidates(c,scene).length,1);
 const cross={kind:'cross',useRef:r.id,placementRef:'not-yet-placed',targetActorId:'wraith',excerpt:'A hostile wraith crosses the cellar doorway.'};
 assert.throws(()=>service.recordEnvironmentalEquipment(source,cross,o),/placed/);
 assert.throws(()=>service.recordEnvironmentalEquipment(source,{kind:'place',useRef:r.id,excerpt:'invented'},o),/excerpt/);
 const placed=service.recordEnvironmentalEquipment(source,{kind:'place',useRef:r.id,anchor:'cellar doorway',excerpt:'The Emergency Ward Strip adheres to the cellar doorway.'},o);cross.placementRef=placed.id;
 const trigger=service.recordEnvironmentalEquipment(source,cross,o);
 assert.equal(readEnvironmentalConditions(db,c,'wraith','npc')[0].status,'active');
 assert.equal(readEnvironmentalConditions(db,c,'wraith','npc')[0].condition,'Vulnerable');
 assert.deepEqual(service.recordEnvironmentalEquipment(source,{...cross,targetActorId:'other'},o),trigger);
 assert.equal(readEnvironmentalConditions(db,c,'other','npc').length,0);
 advanceNativeSpotlight(db,c,scene,'encounter','other');assert.equal(readEnvironmentalConditions(db,c,'wraith','npc')[0].status,'active');
 advanceNativeSpotlight(db,c,scene,'encounter','wraith');assert.equal(readEnvironmentalConditions(db,c,'wraith','npc')[0].status,'expired');
 assert.equal(service.readEnvironmentalEquipmentCandidates(c,scene).length,0);
 }finally{db.close();}
});

import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
test('Ward Strip: private confirmation, published placement and crossing reach the actual native NPC condition window',async t=>{
 const f=await nativeFeatureUseFixture(t),root=f.f,original=root.repository.getCharacter;
 const ward={id:'ward',name:'Emergency Ward Strip',category:'item',quantity:1};
 root.repository.getCharacter=id=>{const pc=original(id);return id==='pc'?{...pc,data:{...pc.data,inventory:[ward]}}:pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>{throw Error('No ward dice');};
 let source,phase='offer';
 const placement='The Emergency Ward Strip adheres to the iron cellar doorway.',crossing='A hostile supernatural thrall crosses the iron cellar doorway.';
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(context.purpose==='native_environmental_equipment'){
   const w=context.candidates[0];return {text:JSON.stringify({events:phase==='cross'&&w?[{kind:'place',useRef:w.ref,anchor:'iron cellar doorway',excerpt:placement},{kind:'cross',useRef:w.ref,placementRef:'new',targetActorId:'npc',excerpt:crossing}]:[],applications:[]})};
  }
  if(phase==='cross')return {text:placement+' '+crossing,materialClaims:[]};
  if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const {reason,...proposal}=history[0].toolResults[0].result.operations.find(v=>v.action.kind==='equipment.offer_use');
   proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration:source.text};
   return {toolCalls:[{id:'offer',name:'action_propose',arguments:proposal}]};
  }
  return {text:'The doorway is within reach.',materialClaims:[]};
 }};
 f.restart();source=await f.authoredSource('pc','I apply my Emergency Ward Strip to the iron cellar doorway.');
 const emit=async s=>{const e=f.options.sourceAuthority.eventForReference(s.id);root.client.emit('messageCreate',{id:e.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:s.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);};
 await emit(source);
 const notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.label==='Confirm use')));assert.ok(notice);
 const choice={id:'ward-choice',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:notice.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async body=>root.replies.push(body)};
 root.client.emit('interactionCreate',choice);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.equal(f.options.readActorSnapshot('c','pc').data.inventory[0].disposition,'deployed');
 assert.equal(f.rules.readNativeNpcConditionWindow('c','npc').conditions.length,0);
 phase='cross';const follow=await f.authoredSource('pc','What happens at the doorway?');await emit(follow);
 const window=()=>f.rules.readNativeNpcConditionWindow('c','npc').conditions;
 assert.equal(window().length,1);assert.equal(window()[0].status,'active');assert.equal(window()[0].condition,'Vulnerable');
 f.restart();assert.equal(window().length,1);assert.equal(window()[0].status,'active');
 assert.deepEqual(f.rules.readEnvironmentalEquipmentCandidates('c','s',f.turns),[]);
});

test('Ward Strip cross-scene identity and explicit removal are persisted; unrelated doorway cannot trigger',()=>{
 const db=new DatabaseSync(':memory:');try{
 db.exec('CREATE TABLE vk3_action_events(campaign TEXT,source TEXT,data TEXT,PRIMARY KEY(campaign,source))');
 const c='c',a='pc',u='u',item={id:'ward',name:'Emergency Ward Strip',category:'item',quantity:2};
 const refs=['use1','use2','use3'];
 for(const [i,ref] of refs.entries()){
  const input={campaignId:c,sceneId:'first',actorId:a,useItemId:item.id,sourceRef:'owner-use-'+i,declaration:'Apply Emergency Ward Strip.'},plan=planNarrativeEquipmentUse([item],item.id,input.declaration,input.sourceRef);
  db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,ref,JSON.stringify({id:ref,kind:'native_equipment_use',campaignId:c,actorId:a,ownerUserId:u,input,...plan,effectsCommitted:true,publicationAuthority:false}));
 }
 const tx=(check,fn)=>{db.exec('BEGIN');try{check();const r=fn();check();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
 let service=createEnvironmentalEquipment(db,tx);const rows=new Map();
 function deliver(id,scene,text){
  const source={campaign:c,scene,revision:'1',id,actors:[a],principal:u};
  const auth={kind:'narrative',authority:'native_ai_gm',sourceRef:id,sourceRevision:'1',parts:[text],textHash:hash(text)},review={heldCount:0,candidateText:text};auth.reviewHash=hash(review);
  const draft={audience:{scene,recipients:[u]},delivery:{mode:'private'}};
  rows.set(id,{status:'published',revision:'1',data:{authorization:auth,draft,fingerprint:hash(draft),review:{value:review,fingerprint:hash(review)},deliveredParts:[{index:0,messageId:'m-'+id,textHash:hash(text)}],published:{messageIds:['m-'+id]}}});return source;
 }
 const o={check(){},sourceAuthority:{revalidate:()=>true},narrativeStore:{inspectNative:(c,id)=>rows.get(id)},readActor:(c,id)=>({id,kind:id==='peer'?'pc':'npc',status:'active',sceneId:'return',...(id==='peer'?{ownerUserId:'other-owner'}:{})}),readActorSnapshot:()=>({data:{inventory:[],resources:{armor:{current:0,max:0}}}})};
 const p1='A ward is fixed to the bronze cellar doorway at the old mill.',s1=deliver('placement1','first',p1);
 const p2='A second ward is fixed to the red west doorway at the old mill.',s2=deliver('placement2','first',p2);
 const first=service.recordEnvironmentalEquipment(s1,{kind:'place',useRef:refs[0],anchor:'bronze cellar doorway at the old mill',excerpt:p1},o);
 const second=service.recordEnvironmentalEquipment(s2,{kind:'place',useRef:refs[1],anchor:'red west doorway at the old mill',excerpt:p2},o);
 const p3='A third ward is fixed to the brass east doorway at the old mill.',s3=deliver('placement3','first',p3);
 const third=service.recordEnvironmentalEquipment(s3,{kind:'place',useRef:refs[2],anchor:'brass east doorway at the old mill',excerpt:p3},o);
 service=createEnvironmentalEquipment(db,tx);
 assert.equal(service.readEnvironmentalEquipmentCandidates(c,'return',o.narrativeStore).length,3);
 const unrelated='A hostile ghost crosses the bronze doorway of the hotel.',bad=deliver('wrong','return',unrelated);
 const cross={kind:'cross',useRef:refs[0],placementRef:first.id,targetActorId:'ghost',excerpt:unrelated};
 assert.throws(()=>service.recordEnvironmentalEquipment(bad,cross,o),/placed/);
 const correct='A hostile ghost crosses the same warded bronze cellar doorway at the old mill.',good=deliver('cross','return',correct);
 assert.throws(()=>service.recordEnvironmentalEquipment(good,{...cross,placementRef:second.id,excerpt:correct},o),/placed/);
 service.recordEnvironmentalEquipment(good,{...cross,excerpt:correct},o);
 assert.equal(readEnvironmentalConditions(db,c,'ghost','npc')[0].status,'active');
 const removal='The ward is torn off the red west doorway at the old mill.',rs=deliver('removal','return',removal);
 service.recordEnvironmentalEquipment(rs,{kind:'remove',useRef:refs[1],placementRef:second.id,excerpt:removal},o);
 const pcCross='A hostile supernatural peer crosses the brass east doorway at the old mill.',pcs=deliver('peer-cross','return',pcCross);
 service.recordEnvironmentalEquipment(pcs,{kind:'cross',useRef:refs[2],placementRef:third.id,targetActorId:'peer',excerpt:pcCross},o);
 assert.equal(readEnvironmentalConditions(db,c,'peer','pc')[0].status,'active');
 advanceNativeSpotlight(db,c,'return','encounter','peer');assert.equal(readEnvironmentalConditions(db,c,'peer','pc')[0].status,'expired');
 const known=service.readOwnerEnvironmentalPlacements(c,a,u,o.narrativeStore);assert.equal(known.length,3);assert.ok(known.every(v=>v.status==='application_ended'));assert.deepEqual(service.readOwnerEnvironmentalPlacements(c,a,'other-owner',o.narrativeStore),[]);
 assert.deepEqual(service.readEnvironmentalEquipmentCandidates(c,'return',o.narrativeStore),[]);
 const later='A hostile ghost crosses the red west doorway at the old mill.',ls=deliver('later','return',later);
 service.recordEnvironmentalEquipment(ls,{kind:'cross',useRef:refs[1],placementRef:second.id,targetActorId:'another',excerpt:later},o);
 assert.deepEqual(readEnvironmentalConditions(db,c,'another','npc'),[]);
 }finally{db.close();}
});
