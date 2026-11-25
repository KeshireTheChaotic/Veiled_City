import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
async function run(t,mode){
 let proposal,generated=0,arbitrations=0,draws=0,packet;
 const f=await nativeFeatureUseFixture(t,{armorMarked:0,generate:async p=>{
  if(p.context.purpose==='fear_arbitration'){
   arbitrations++;packet=p.context;
   if(mode==='failure')throw new Error('Provider failed');
   if(mode==='revoked'){
    const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
    f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'revoked',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'npc',actorId:'pc',availability:'unavailable',expectedRevision:1},f.options);
   }
   return {text:JSON.stringify({npcId:mode==='pass'?null:mode==='invented'?'unknown':'npc'})};
  }
  if(!proposal)return {text:'A tall figure waits beside the door.'};
  if(!generated++)return {toolCalls:[{id:'prepare',name:'action_propose',arguments:proposal}]};
  return {text:'The figure lunges toward you.'};
 }});
 const root=f.f,original=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,evasion:12,thresholds:{major:5,severe:10}};return pc;};
 for(const [key,value] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,key)&&key!=='close')root.repository[key]=value;
 const source=await f.authoredSource('pc','I cast Jinx on the figure.');
 const event=f.options.sourceAuthority.eventForReference(source.id),message={id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false};
 if(mode!=='noaccess'){
  const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
  f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'access',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'npc',actorId:'pc',availability:'available',expectedRevision:0},f.options);
 }
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=sides=>{draws++;return sides===20?12:sides===6?4:1;};f.restart();
 const target=f.rules.describeTargets(source,f.options).targets[0];
 proposal={source_ref:source.id,actor_ref:'pc',expected_revision:source.revision,action:{kind:'feature.prepare',parameters:{...f.locator,target_ref:target.target_ref}}};
 const sentBefore=root.sent.length;
 root.client.emit('messageCreate',message);await root.root.drain();
 const dep=f.turns.inspectNative('c',source.id).data.draft.receiptDependencies.find(r=>r.receiptRef.startsWith('feature-preparation:')),q=dep.receiptRef.slice('feature-preparation:'.length);
 const selection=root.root.knowledgeStore.proposal('c','gm-roll-arbitration:'+hash(['c',q])+':selection');
 return {f,root,source,message,q,selection,sentBefore,arbitrations,packet,get draws(){return draws;}};
}
test('autonomous GM selects a qualified interruption and dispatches exact owner controls only once',async t=>{
 const x=await run(t,'attack'),{f,root,q}=x;
 assert.deepEqual(root.errors,[]);assert.equal(x.arbitrations,1);assert.deepEqual(x.packet.candidates.map(a=>a.npcId),['npc']);assert.equal(x.selection.npcId,'npc');
 assert.equal(f.rules.fear.read('c',q).status,'announced');assert.equal(f.rules.fear.readPool('c').reserved,1);assert.equal(f.rules.fear.readPool('c').amount,5);
 assert.equal(f.rules.rolls.readFearHold('c',q).status,'held');assert.equal(x.draws,0);
 assert.equal(root.sent.length,x.sentBefore+4);assert.match(root.sent.at(-2).content,/reserves 1 Fear/);assert.match(root.sent.at(-1).content,/Review your defensive options/);
 const count=root.sent.length;f.restart();root.client.emit('messageCreate',x.message);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count);assert.equal(x.draws,0);
 const press=async(decision,id)=>{
  const msg=root.sent.at(-1),customId=msg.components[0].components.find(b=>b.custom_id.endsWith(':'+decision)).custom_id;
  root.client.emit('interactionCreate',{id,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:msg,customId,isButton:()=>true,deferReply:async()=>{},editReply:async()=>{}});await root.root.drain();
 };
 await press('review','r');await press('confirm','d');await press('armor','a');
 assert.deepEqual(root.errors,[]);assert.equal(x.draws,2);assert.equal(f.rules.fear.readPool('c').amount,4);assert.equal(f.rules.readPcDefenses('c','pc').hp.current,1);assert.equal(f.rules.rolls.readFearHold('c',q).status,'completed');
});
for(const [mode,reason,calls] of [['pass','gm_conserves_fear',1],['invented','gm_selection_unavailable',1],['failure','gm_selection_unavailable',1],['revoked','qualified_attack_changed',1],['noaccess','no_qualified_interrupt',0]])test('GM arbitration safely passes: '+mode,async t=>{
 const x=await run(t,mode),{f,root,q}=x;assert.deepEqual(root.errors,[]);assert.equal(x.arbitrations,calls);
 assert.equal(x.selection.npcId,null);assert.equal(x.selection.reason,reason);assert.equal(f.rules.inspectGmRollPass('c',q,f.options).status,'ready');
 assert.equal(f.rules.fear.read('c',q),null);assert.equal(f.rules.rolls.readFearHold('c',q),null);assert.equal(f.rules.fear.readPool('c').amount,5);assert.equal(x.draws,0);assert.equal(root.sent.length,x.sentBefore+2);
});
