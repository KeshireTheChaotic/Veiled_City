// NC6 independent check of NC7 9c133455: each turn's metrics carry only a closed intent status and
// reason (no prompt, player or draft text), "none" is still the instruction for speech and questions,
// and "unresolved" is reserved for ambiguity.
import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';

const CANARIES=['CANARY-SPEECH-41','CANARY-QUESTION-42','CANARY-AMBIG-43','CANARY-ROLL-44','CANARY-STAKES-45','CANARY-NARRATION-46'];
const REASONS=new Set(['adjudication_unavailable','invalid_terms','native_defense_pending','native_resolution_blocked','uncertain_or_risky','unsupported']);

async function scene(t,reply){
 const f=await nativeFeatureUseFixture(t,{deferEncounter:true}),root=f.f;
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const state={instructions:[],drafts:[],draws:0};
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>[3,9][state.draws++%2];
 root.rootOptions.onDraft=turn=>state.drafts.push(turn);
 root.rootOptions.provider={async generate(p){
  const purpose=p.context.purpose;
  if(purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(purpose==='native_intent_adjudication'){state.instructions.push(p.instructions);return {text:JSON.stringify(reply(p.context))};}
  if(purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(purpose)return {text:'{}'};
  return {text:'The attendant looks up. CANARY-NARRATION-46',materialClaims:[]};
 }};
 f.restart();
 const {revision,ownerUserId,...ch}=root.root.sceneStore.readers.readChannel('c','private');
 root.root.sceneStore.commitSnapshot({campaignId:'c',principal:'native-setup',sourceRef:'party-channel',records:[{kind:'channel',expectedRevision:Number(revision),data:{...ch,kind:'party'}}]},{check(){}});
 const say=async(id,content)=>{const m={id,guildId:'c',channelId:'private',author:{id:'u',bot:false},content,webhookId:null,system:false},fetch=root.channel.messages.fetch;
  root.channel.messages.fetch=async q=>q.message===id?m:fetch(q);root.client.emit('messageCreate',m);await root.root.drain();};
 return {f,root,state,say};
}
const none={decision:'none',option:null,declaration:null,distance:null,bands:[]};
function closed(metrics){
 const text=JSON.stringify(metrics);
 for(const c of CANARIES)assert.ok(!text.includes(c),'metrics leak '+c);
 assert.deepEqual(Object.keys(metrics.intent).filter(k=>!['status','reason'].includes(k)),[]);
 assert.ok(['not_applicable','unresolved','awaiting_roll','committed','no_offer'].includes(metrics.intent.status));
 if('reason'in metrics.intent)assert.ok(REASONS.has(metrics.intent.reason));
 assert.ok(Number.isSafeInteger(metrics.modelCalls)&&metrics.modelCalls>=1);
}

test('speech, a question and an ambiguous attempt report closed intent statuses with no text',async t=>{
 const replies=[none,none,{decision:'unresolved',option:null,declaration:'I go for it.',distance:null,bands:[]}];
 const {root,state,say}=await scene(t,()=>replies.shift());
 await say('m-speech','"Lovely evening for it, CANARY-SPEECH-41," I tell the attendant.');
 await say('m-question','Is the attendant still watching the desk? CANARY-QUESTION-42');
 await say('m-ambig','I go for it. CANARY-AMBIG-43');
 assert.deepEqual(root.errors,[]);
 assert.equal(state.instructions.length,3);
 assert.deepEqual(state.drafts.map(d=>d.metrics.intent),[{status:'not_applicable'},{status:'not_applicable'},{status:'unresolved',reason:'uncertain_or_risky'}]);
 for(const d of state.drafts)closed(d.metrics);
 assert.equal(state.draws,0);
 const ins=state.instructions[0];
 assert.match(ins,/Use none for questions, hypothetical or conditional plans, OOC, speech, or unrelated actions/);
 assert.match(ins,/Use unresolved only when you cannot tell what the character attempts or which listed target is meant/);
 assert.match(ins,/still an attempt when it declares a current action/);
 assert.ok(!/speech[^.]*roll|roll[^.]*for (pure )?(speech|conversation)/i.test(ins.replace(/Use none for[^.]*\./,'')),'no instruction to roll for conversation');
});

test('an ordinary roll offer reports awaiting_roll with no stakes or declaration text in the metrics',async t=>{
 const {root,state,say}=await scene(t,ctx=>{const o=ctx.options.find(v=>v.kind==='action.roll_ordinary');
  return {decision:'roll',option:o.index,declaration:ctx.utterance,distance:null,bands:[],trait:'Instinct',difficulty:12,stakes:'Success: you slip past. Failure: you are seen. CANARY-STAKES-45'};});
 await say('m-roll','I slip behind the shelves before the attendant turns. CANARY-ROLL-44');
 assert.deepEqual(root.errors,[]);
 assert.deepEqual(state.drafts.at(-1).metrics.intent,{status:'awaiting_roll'});
 closed(state.drafts.at(-1).metrics);
});
