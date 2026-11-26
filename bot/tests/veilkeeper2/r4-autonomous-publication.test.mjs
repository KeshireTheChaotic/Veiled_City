import {claim,narrative} from './helpers/mock-semantic-provider.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import {join} from 'node:path';import {DatabaseSync} from 'node:sqlite';
import {PermissionsBitField} from 'discord.js';
import {nativeCostFixture} from './helpers/native-cost-root-fixture.mjs';import {openTurnStore} from '../../src/v2/turn-store.js';import {buildNativeCommands} from '../../src/v2/command-definitions.js';import {gmCommandInput} from '../../src/v2/discord-gm-input.js';import {splitPublication} from '../../src/v2/autonomous-publication.js';
async function fixture(t,{generate=()=>({text:'Rain taps against the glass.'}),sendFailure=false,publicationEnabled=true,inferenceDeadlineMs=120000}={}){
 const packets=[],f=await nativeCostFixture(t,{sendFailure,publicationEnabled,inferenceDeadlineMs,characterName:'Mira',provider:{generate:async request=>{packets.push(request);return generate(request,packets.length);}}});
 const message={id:'greeting',guildId:'c',channelId:'private',author:{id:'u',bot:false},content:'Good evening.',webhookId:null,system:false},read=f.channel.messages.fetch;f.channel.messages.fetch=async o=>o.message===message.id?message:read(o);
 const row=()=>{const turns=openTurnStore(join(f.directory,'turns.sqlite'));try{const dbRows=turns.recentDrafts('c',20);if(dbRows.length)return turns.inspectNative('c',dbRows.find(r=>r.draft.delivery.messageId===message.id)?.source??dbRows[0].source);const source=f.root.sceneStore.readers.readMessage('c',message.id);return source;}finally{turns.close();}};
 return {...f,get root(){return f.root;},packets,message,row,async dispatch(){f.client.emit('messageCreate',message);await f.root.drain();},publication(source){const turns=openTurnStore(join(f.directory,'turns.sqlite'));try{return turns.inspectNative('c',source);}finally{turns.close();}}};
}
test('ordinary speech autonomously publishes with one scoped model call and no Human-GM interaction',async t=>{
 const f=await fixture(t);await f.dispatch();assert.equal(f.packets.length,1);assert.equal(f.sent.length,1);assert.equal(f.sent[0].content,'Rain taps against the glass.');assert.deepEqual(f.sent[0].allowedMentions,{parse:[]});assert.equal(f.replies.length,0);assert.equal(f.root.actionStore.readHope('c','pc').hope,3);assert.equal(JSON.stringify(f.packets).includes('cost-hook-canary'),false);assert.deepEqual(f.errors,[]);
 const source=f.packets[0].context.source_ref,row=f.publication(source);assert.equal(row.status,'published');assert.equal(row.data.authorization.authority,'native_ai_gm');assert.equal(row.data.deliveredParts.length,1);assert.equal(row.data.approval,undefined);await f.dispatch();assert.equal(f.packets.length,1);assert.equal(f.sent.length,1);
});
test('explicit shadow mode remains no-send and offers no narrative approval commands',async t=>{
 const f=await fixture(t,{publicationEnabled:false});await f.dispatch();assert.equal(f.packets.length,1);assert.equal(f.sent.length,0);assert.equal(f.row().status,'draft_saved');const gm=buildNativeCommands().find(c=>c.name==='vc-gm');assert.ok(!gm.options.some(o=>['drafts','publish-draft'].includes(o.name)));
 for(const sub of ['drafts','publish-draft'])assert.equal(gmCommandInput({isChatInputCommand:()=>true,commandName:'vc-gm',options:{getSubcommand:()=>sub,getString:()=> 'forged'}}),null);
});
test('source revocation during inference prevents automatic publication',async t=>{
 let f;f=await fixture(t,{generate:()=>{f.message.content='Edited after inference';return {text:'Rain taps against the glass.'};}});await f.dispatch();assert.equal(f.sent.length,0);assert.ok(f.errors.length>0);
});
test('cinematic multipart narration preserves exact text and once-only durable part receipts',async t=>{
 const text=('Rain beads against the window.\n\n').repeat(160),f=await fixture(t,{generate:()=>({text})});await f.dispatch();const expected=text.split(/\n[\t ]*\n+/).filter(t=>t.trim()).join('\n\n');assert.ok(f.sent.length>1);assert.equal(f.sent.map(m=>m.content).join(''),expected);assert.equal(new Set(f.sent.map(m=>m.nonce)).size,f.sent.length);const row=f.publication(f.packets[0].context.source_ref);assert.equal(row.status,'published');assert.equal(row.data.deliveredParts.length,f.sent.length);f.restart();await f.dispatch();assert.equal(f.packets.length,1);assert.equal(f.sent.length,row.data.deliveredParts.length);
 const emoji='🌑'.repeat(1200);assert.equal(splitPublication(emoji).join(''),emoji);assert.ok(splitPublication(emoji).every(p=>!/[\uD800-\uDBFF]$/.test(p)));
});
test('uncertain send retains publication state and cold replay does not rerun inference or resend',async t=>{
 const f=await fixture(t,{sendFailure:true});await f.dispatch();assert.equal(f.sent.length,1);const row=f.publication(f.packets[0].context.source_ref);assert.equal(row.status,'publication_uncertain');f.restart();await f.dispatch();assert.equal(f.sent.length,1);assert.equal(f.packets.length,1);
});
test('a detected PC-agency violation is repaired by the AI within the same audience and then published',async t=>{
 const f=await fixture(t,{generate:(request,n)=>(n===1?narrative('Mira smiles and pockets the relic.',[claim('Mira smiles and pockets the relic.')]):narrative('The clerk leaves the relic on the counter.'))});await f.dispatch();assert.equal(f.packets.length,2);assert.equal(f.sent.length,1);assert.equal(f.sent[0].content,'The clerk leaves the relic on the counter.');assert.ok(f.packets[1].context.repair);assert.equal(f.packets[1].context.source_ref,f.packets[0].context.source_ref);assert.equal(f.replies.length,0);assert.deepEqual(f.errors,[]);
});
test('repeated invalid prose produces an honest system notice instead of approval requests or invented effects',async t=>{
 const f=await fixture(t,{generate:()=>narrative('Mira smiles and pockets the relic.',[claim('Mira smiles and pockets the relic.')])});await f.dispatch();assert.ok(f.packets.length<=3);assert.equal(f.sent.length,1);assert.match(f.sent[0].content,/couldn't finish/);assert.doesNotMatch(f.sent[0].content,/review|approv|Mira smiles/i);assert.equal(f.publication(f.packets[0].context.source_ref).data.authorization.kind,'system_notice');assert.equal(f.root.actionStore.readHope('c','pc').hope,3);
});
test('confirmed never-sent drafts resume autonomously after restart without another model call',async t=>{
 const f=await fixture(t);await f.root.turns.respond({guildId:'c',channelId:'private',sceneId:'s',messageId:f.message.id,userId:'u',actorId:'pc',mode:'private',ownerUserId:'u',gmRoleId:'gm'});assert.equal(f.sent.length,0);assert.equal(f.packets.length,1);f.restart();await f.dispatch();assert.equal(f.sent.length,1);assert.equal(f.packets.length,1);assert.equal(f.publication(f.packets[0].context.source_ref).status,'published');assert.deepEqual(f.errors,[]);
});
test('partial delivery preserves acknowledged parts and stops when the original source changes',async t=>{
 const f=await fixture(t,{generate:()=>({text:'Rain sweeps the square. '.repeat(200)})}),send=f.channel.send;f.channel.send=async body=>{const sent=await send(body);if(f.sent.length===1)f.message.content='Changed while publishing';return sent;};await f.dispatch();assert.equal(f.sent.length,1);const row=f.publication(f.packets[0].context.source_ref);assert.equal(row.status,'publication_uncertain');assert.equal(row.data.deliveredParts.length,1);assert.equal(row.data.uncertain.observedParts.length,1);f.restart();await f.dispatch();assert.equal(f.sent.length,1);
});
test('party narrative uses the exact live recipient scope without private owner-only inference',async t=>{
 const f=await fixture(t);f.members.set('v',{id:'v',permissions:new PermissionsBitField(0n),roles:{cache:new Map()}});f.guild.memberCount=3;const {revision,ownerUserId,...channel}=f.root.sceneStore.readers.readChannel('c','private');f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'party-channel',records:[{kind:'channel',expectedRevision:Number(revision),data:{...channel,kind:'party',recipientIds:['u','v'],writerIds:['u','v']}}]},{check(){}});await f.dispatch();assert.equal(f.sent.length,1);assert.deepEqual(f.publication(f.packets[0].context.source_ref).data.draft.audience.recipients,['u','v']);assert.equal(JSON.stringify(f.packets).includes('cost-hook-canary'),false);assert.deepEqual(f.errors,[]);
});
test('an independent NPC may address or make an attributed allegation about a PC without becoming PC authority',async t=>{
 const f=await fixture(t,{generate:()=>({text:'Ilex says, “Mira agreed to pay.”'})});f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'clerk',records:[{kind:'actor',expectedRevision:null,data:{id:'clerk',name:'Ilex',campaignId:'c',sceneId:'s',kind:'npc',status:'active',controllerUserId:null}}]},{check(){}});await f.dispatch();assert.equal(f.packets.length,1);assert.equal(f.sent.length,1);assert.equal(f.sent[0].content,'Ilex says, “Mira agreed to pay.”');assert.equal(f.root.actionStore.readHope('c','pc').hope,3);assert.equal(f.replies.length,0);
});
test('changed live audiences and closed scenes cannot authorize a saved narrative or a forged native grant',async t=>{
 for(const change of [f=>{f.members.set('outsider',{id:'outsider',permissions:new PermissionsBitField(0n),roles:{cache:new Map()}});f.guild.memberCount=3;},f=>{const {revision,authorityRevision,participantRevisions,...scene}=f.root.sceneStore.readers.readScene('c','s');f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'closed-before-send',records:[{kind:'scene',expectedRevision:Number(revision),data:{...scene,status:'closed'}}]},{check(){}});}]){const f=await fixture(t),turn=await f.root.turns.respond({guildId:'c',channelId:'private',sceneId:'s',messageId:f.message.id,userId:'u',actorId:'pc',mode:'private',ownerUserId:'u',gmRoleId:'gm'});assert.throws(()=>f.root.turns.inspectSend({}),/Issued autonomous/);change(f);await assert.rejects(f.root.publisher.publish(turn.publication.id));assert.equal(f.sent.length,0);assert.equal(f.packets.length,1);}
});

test('provider failure produces one audience-scoped operational notice and no fictional memory',async t=>{
 const f=await fixture(t,{generate:()=>{throw new Error('private provider details');}});
 await f.dispatch();
 assert.equal(f.packets.length,1);assert.equal(f.sent.length,1);assert.match(f.sent[0].content,/couldn't finish/);
 assert.doesNotMatch(f.sent[0].content,/private provider details/);
 const source=f.packets[0].context.source_ref,row=f.publication(source);
 assert.equal(row.status,'published');assert.equal(row.data.draft.operationalNotice,true);assert.equal(row.data.authorization.kind,'system_notice');
 assert.equal(f.root.knowledgeStore.candidateRefs('c','s').length,1);
 await assert.rejects(f.root.turns.inspectPublication(row.data.draft.id),/not available/);
 f.restart();await f.dispatch();assert.equal(f.sent.length,1);assert.equal(f.packets.length,1);
});

test('provider failure after tool dispatch never repeats the tool and retains an operational notice',async t=>{
 const f=await fixture(t,{generate:(request,n)=>{if(n===1)return {toolCalls:[{id:'read',name:'context_read',arguments:{topic:'conversation'}}]};throw new Error('timeout');}});
 await f.dispatch();assert.equal(f.packets.length,2);assert.equal(f.sent.length,1);
 const row=f.publication(f.packets[0].context.source_ref);assert.equal(row.data.authorization.kind,'system_notice');
 await f.dispatch();assert.equal(f.packets.length,2);assert.equal(f.sent.length,1);
});

test('never-sent provider failure notice resumes after restart without becoming narrative',async t=>{
 const f=await fixture(t,{generate:()=>{throw new Error('timeout');}});
 await f.root.turns.respond({guildId:'c',channelId:'private',sceneId:'s',messageId:f.message.id,userId:'u',actorId:'pc',mode:'private',ownerUserId:'u',gmRoleId:'gm'});
 assert.equal(f.sent.length,0);assert.equal(f.packets.length,1);f.restart();await f.dispatch();
 assert.equal(f.sent.length,1);assert.equal(f.packets.length,1);
 assert.equal(f.publication(f.packets[0].context.source_ref).data.authorization.kind,'system_notice');
});

test('one inference deadline spans tool rounds, aborts a slow provider and still publishes an operational notice',async t=>{
 const f=await fixture(t,{inferenceDeadlineMs:120,generate:async(request,n)=>{
   if(n===1)return {toolCalls:[{id:'read',name:'context_read',arguments:{topic:'conversation'}}]};
   await new Promise((resolve,reject)=>{
     const timer=setTimeout(resolve,1000);
     request.signal.addEventListener('abort',()=>{clearTimeout(timer);reject(request.signal.reason);},{once:true});
     if(request.signal.aborted){clearTimeout(timer);reject(request.signal.reason);}
   });
   return {text:'This late result must not be published.'};
 }});
 await f.dispatch();assert.equal(f.packets.length,2);assert.equal(f.packets[1].signal.aborted,true);
 assert.equal(f.sent.length,1);assert.match(f.sent[0].content,/couldn't finish/);
 assert.equal(f.publication(f.packets[0].context.source_ref).data.authorization.kind,'system_notice');
});

for(const fault of ['finish','part'])test('exact recorded Discord readback repairs interrupted publication '+fault+' without resending',async t=>{
 const f=await fixture(t),db=new DatabaseSync(join(f.directory,'turns.sqlite'));
 const when=fault==='finish'?"NEW.status='published'":"NEW.status='publishing' AND OLD.status='publishing' AND json_array_length(json_extract(NEW.data,'$.deliveredParts'))>0";
 db.exec("CREATE TRIGGER fixture_readback BEFORE UPDATE ON vk2_turns WHEN "+when+" BEGIN SELECT RAISE(ABORT,'Injected delivery commit fault'); END");
 try{await f.dispatch();}finally{db.exec('DROP TRIGGER fixture_readback');db.close();}
 const ref=f.packets[0].context.source_ref;
 assert.equal(f.publication(ref).status,'publication_uncertain');assert.equal(f.sent.length,1);assert.equal(f.packets.length,1);
 const before=f.publication(ref);assert.equal(before.data.uncertain.observedParts.length,1);
 const original=f.channel.messages.fetch;
 f.channel.messages.fetch=async args=>{const msg=await original(args);return msg.id===f.sent[0].id?{...msg,content:'Edited content'}:msg;};
 f.restart();await f.dispatch();assert.equal(f.publication(ref).status,'publication_uncertain');assert.equal(f.sent.length,1);assert.equal(f.packets.length,1);assert.ok(f.errors.length);
 f.channel.messages.fetch=original;f.errors.length=0;await f.dispatch();
 assert.deepEqual(f.errors,[]);assert.equal(f.publication(ref).status,'published');assert.equal(f.publication(ref).data.reconciliation.kind,'exact_discord_readback');
 assert.equal(f.sent.length,1);assert.equal(f.packets.length,1);
 const memory=f.root.knowledgeStore.candidateRefs('c','s').filter(r=>r.startsWith('gm-statement:'));assert.equal(memory.length,1);
 f.restart();await f.dispatch();assert.deepEqual(f.errors,[]);assert.equal(f.sent.length,1);assert.equal(f.packets.length,1);assert.deepEqual(f.root.knowledgeStore.candidateRefs('c','s').filter(r=>r.startsWith('gm-statement:')),memory);
});
test('missing response ID after accepted send stays held across restart; no guessed readback or resend',async t=>{
 const f=await fixture(t),send=f.channel.send;f.channel.send=async body=>{await send(body);return {};};await f.dispatch();
 const ref=f.packets[0].context.source_ref,row=f.publication(ref);assert.equal(row.status,'publication_uncertain');assert.deepEqual(row.data.uncertain.observedParts,[]);assert.deepEqual(row.data.deliveredParts,[]);assert.equal(f.sent.length,1);
 f.restart();await f.dispatch();assert.equal(f.publication(ref).status,'publication_uncertain');assert.equal(f.packets.length,1);assert.equal(f.sent.length,1);assert.equal(f.root.knowledgeStore.candidateRefs('c','s').filter(r=>r.startsWith('gm-statement:')).length,0);
});
test('duplicate response ID in multipart send cannot establish complete narrative delivery',async t=>{
 const f=await fixture(t,{generate:()=>({text:'Rain sweeps the square. '.repeat(200)})}),send=f.channel.send;f.channel.send=async body=>{const m=await send(body);return {...m,id:f.sent[0].id};};await f.dispatch();
 const ref=f.packets[0].context.source_ref,row=f.publication(ref);assert.equal(row.status,'publication_uncertain');assert.equal(row.data.deliveredParts.length,1);assert.equal(row.data.uncertain.observedParts.length,2);assert.equal(f.sent.length,2);
 f.restart();await f.dispatch();assert.equal(f.publication(ref).status,'publication_uncertain');assert.equal(f.packets.length,1);assert.equal(f.sent.length,2);assert.equal(f.root.knowledgeStore.candidateRefs('c','s').filter(r=>r.startsWith('gm-statement:')).length,0);
});
