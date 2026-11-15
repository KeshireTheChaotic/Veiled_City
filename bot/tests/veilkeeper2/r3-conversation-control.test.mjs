import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {nativeCostFixture} from './helpers/native-cost-root-fixture.mjs';

async function conversation(t,{revoke=false,requestCost=false}={}){
  const packets=[];let f;
  f=await nativeCostFixture(t,{initialCost:requestCost,characterName:'Mira',provider:{generate:async request=>{
    packets.push(request);if(requestCost&&packets.length===1)return {toolCalls:[{id:'cost',name:'action_propose',arguments:{source_ref:request.context.source_ref,actor_ref:'pc',action:{kind:'hope_cost.request_consent',parameters:{action_ref:'cost'}}}}]};if(revoke)f.repository.getCharacter=()=>({id:'pc',guild_id:'c',owner_user_id:'other',status:'active'});
    return {text:'Rain taps against the glass.'};
  }}});
  // Isolated database fixture: registered identity with no mechanical resource bootstrap.
  const db=new DatabaseSync(join(f.directory,'actions.sqlite'));
  try{for(const table of ['vk3_pc_life','vk3_pc_defenses','vk3_action_hope'])db.prepare(`DELETE FROM ${table} WHERE campaign=? AND actor=?`).run('c','pc');}finally{db.close();}
  const message={id:requestCost?'attempt':'conversation',guildId:'c',channelId:'private',author:{id:'u',bot:false},content:requestCost?'I use the ability.':'Good evening.',webhookId:null,system:false},read=f.channel.messages.fetch;
  f.channel.messages.fetch=async o=>o.message===message.id?message:read(o);
  f.client.emit('messageCreate',message);await f.root.drain();return {...f,packets};
}
test('registered owner conversation publishes without mechanical bootstrap or resource defaults',async t=>{
  const f=await conversation(t);assert.equal(f.packets.length,1);assert.equal(f.sent.length,1);assert.equal(f.sent[0].content,'Rain taps against the glass.');
  assert.deepEqual(f.errors,[]);assert.equal(f.root.actionStore.readHope('c','pc'),null);assert.equal(f.root.actionStore.readPcDefenses('c','pc'),null);assert.equal(f.root.actionStore.readPcLife('c','pc'),null);
  assert.equal(JSON.stringify(f.packets).includes('cost-hook-canary'),false);assert.equal(f.replies.length,0);
});
test('repository ownership revocation during unbootstrapped conversation prevents publication',async t=>{
  const f=await conversation(t,{revoke:true});assert.equal(f.packets.length,1);assert.equal(f.sent.length,0);assert.ok(f.errors.length>0);
});

test('conversational source cannot request native cost consent without mechanical readiness',async t=>{
  const f=await conversation(t,{requestCost:true});assert.equal(f.packets.length,2);assert.equal(f.packets[1].history[0].toolResults[0].result.status,'blocked');
  assert.equal(f.sent.length,1);assert.equal(f.sent[0].content,'Rain taps against the glass.');assert.equal(f.root.actionStore.read('c','cost').status,'pending');
  assert.equal(f.root.actionStore.readOutcome('c','cost'),null);assert.equal(f.root.actionStore.readHope('c','pc'),null);assert.equal(f.replies.length,0);
});
