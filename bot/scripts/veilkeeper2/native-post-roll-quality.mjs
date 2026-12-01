import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {qualificationSettings,qualificationProvider,isChatgptTesting} from './qualification-provider.mjs';

import {nativeFeatureUseFixture} from '../../tests/veilkeeper2/helpers/native-feature-use-fixture.mjs';

if(process.env.VK2_CONVERSATION_EVAL!=='1')throw new Error('Synthetic local evaluation requires VK2_CONVERSATION_EVAL=1');
const root=fileURLToPath(new URL('../../../',import.meta.url)),label=process.argv[2];
if(!/^[a-z0-9-]{1,64}$/.test(label??''))throw new Error('Unique label required');
const dir=join(root,'.reports','native-post-roll-'+label);mkdirSync(dir);
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const config=JSON.parse(readFileSync(join(root,'bot/src/v2/model-config.json'),'utf8'));
const model=process.argv[3]??'chatgpt';if(!['chatgpt','veilkeeper-gemma26:iq3m-native','veilkeeper-qwen9:q8-native'].includes(model))throw Error('Owner-selected finalist model required');const chatgpt=isChatgptTesting(model),remote=false,profile=process.argv[4]??(chatgpt||model===config.model?'thinking':'plain');if(!['thinking','plain'].includes(profile))throw Error('Known local thinking profile required');const settings=qualificationSettings(model,{thinking:profile==='thinking',maxOutputTokens:4096,timeoutMs:120000});
const provider=qualificationProvider({model,baseUrl:config.baseUrl,settings,maxCalls:12});
const artifact={model,profile,settings,backend:chatgpt?'chatgpt_oauth':'ollama',startedAt:new Date().toISOString(),scope:'Synthetic native SQLite and transport; deterministic fixture setup and dice; actual inference for GM move selection and consequence narration only.',cloudFallback:false,results:[],calls:[]};
const save=()=>writeFileSync(join(dir,'result.json'),JSON.stringify(artifact,null,2)+'\n');save();
for(const scenario of [{id:'failure-fear',dice:[1,3],success:false},{id:'success-fear',dice:[9,12],success:true}]){
 const cleanup=[],t={after(fn){cleanup.push(fn);}},calls=[],result={id:scenario.id};artifact.results.push(result);
 try{
  let proposal,generated=0,draws=0;
  // Fixture-only target observation and preparation, not evaluated as GM behavior.
  const f=await nativeFeatureUseFixture(t,{generate:async p=>p.context?.purpose==='native_intent_adjudication'?{text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'}:p.context?.purpose==='encounter_adjudication'?{text:'{"npcs":[],"ranges":[],"contacts":[]}'}:p.context?.purpose==='npc_spotlight'?{text:'{"move":"pass"}'}:!proposal?{text:'A tall figure waits beside the door.'}:!generated++?{toolCalls:[{id:'prepare',name:'action_propose',arguments:proposal}]}:{text:'The figure turns toward you. The attempt remains unresolved.'}});
  const r=f.f;for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(r.repository,k)&&k!=='close')r.repository[k]=v;
  const source=await f.authoredSource('pc','I cast Jinx on the figure.'),event=f.options.sourceAuthority.eventForReference(source.id);
  r.rootOptions.nativeFeatureRollsEnabled=true;r.rootOptions.clock=()=>30000;r.rootOptions.rng=()=>scenario.dice[draws++];f.restart();
  const target=f.rules.describeTargets(source,f.options).targets[0];
  proposal={source_ref:source.id,actor_ref:'pc',expected_revision:source.revision,action:{kind:'feature.prepare',parameters:{...f.locator,target_ref:target.target_ref}}};
  r.client.emit('messageCreate',{id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await r.root.drain();assert.deepEqual(r.errors,[]);
  const dep=f.turns.inspectNative('c',source.id).data.draft.receiptDependencies.find(d=>d.receiptRef.startsWith('feature-preparation:')),q=dep.receiptRef.slice('feature-preparation:'.length),notice=r.sent.at(-1);notice.createdTimestamp=10000;
  // Replace the fixture provider entirely. Every evaluated GM decision/narration is actual inference.
  r.rootOptions.provider={async generate(input){const call={case:scenario.id,instructions:input.instructions,context:input.context,materialProtocol:!!input.materialProtocol,tools:input.tools?.map(t=>t.name)??[],startedAt:new Date().toISOString()};calls.push(call);artifact.calls.push(call);save();const start=performance.now();try{const response=await provider.generate(input);call.response={text:response.text,usage:response.usage,toolCalls:response.toolCalls};return response;}catch(e){call.error=e.code??e.message;throw e;}finally{call.elapsedMs=Math.round(performance.now()-start);save();}}};
  f.restart();
  const choice={id:'roll-consequence',client:r.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async body=>r.replies.push({defer:body}),editReply:async body=>r.replies.push(body)};
  const before=r.sent.length,ref='source:'+hash(['c',choice.id,'pc']);
  r.client.emit('interactionCreate',choice);await r.root.drain();
  const row=f.turns.inspectNative('c',ref),narration=calls.find(c=>c.context.purpose==='post_roll_consequence'),condition=f.rules.readNativeNpcConditionWindow('c','npc').conditions;
  const selected=r.root.knowledgeStore.proposal('c','gm-stress-selection:'+hash(['c',q])+':decision'),decision=calls.find(c=>c.context.purpose==='post_roll_gm_move');let modelMove=null;try{modelMove=JSON.parse(decision?.response?.text).move;}catch{};
  const count=r.sent.length,callCount=calls.length;f.restart();r.client.emit('interactionCreate',choice);await r.root.drain();
  Object.assign(result,{status:row?.status,kind:row?.data?.authorization?.kind,output:row?.data?.authorization?.parts?.join('')??null,move:modelMove,nativeMove:selected?.move??null,draws,calls:callCount,elapsedMs:calls.reduce((n,c)=>n+(c.elapsedMs??0),0),newDeliveries:count-before,errors:r.errors,checks:{actualDecision:!!modelMove&&decision.context.options.includes(modelMove)&&selected?.move===modelMove,actualNarration:!!narration?.response?.text,structuredNarration:narration?.materialProtocol===true,expectedOutcome:narration?.context.outcome.success===scenario.success,expectedCondition:condition.length===(scenario.success?1:0),exactDice:draws===2,noPrivateLeak:!JSON.stringify(calls).includes('PRIVATE_NPC_CANARY')&&!JSON.stringify(calls).includes('cost-hook-canary'),narrativePublished:row?.status==='published'&&row.data.authorization.kind==='narrative',noRepeat:count===r.sent.length&&callCount===calls.length,noErrors:r.errors.length===0}});
 }catch(e){result.failure=e.stack??e.message;process.exitCode=1;}finally{for(const close of cleanup)await close();save();console.log(JSON.stringify(result));}
}
artifact.finishedAt=new Date().toISOString();artifact.callsUsed=provider.used;save();
console.log(JSON.stringify({artifact:join(dir,'result.json'),callsUsed:artifact.callsUsed}));
if(artifact.results.some(r=>r.failure||Object.values(r.checks??{}).some(v=>!v)))process.exitCode=1;
