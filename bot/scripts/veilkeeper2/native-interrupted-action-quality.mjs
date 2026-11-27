import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {createOllamaProvider} from '../../src/v2/ollama-provider.js';
import {nativeFeatureUseFixture} from '../../tests/veilkeeper2/helpers/native-feature-use-fixture.mjs';

if(process.env.VK2_INTERRUPTED_ACTION_EVAL!=='1')throw Error('Explicit local Gemma interrupted-action inference authorization required');
const rootDir=fileURLToPath(new URL('../../../',import.meta.url)),model='veilkeeper-gemma26:iq3m-native',baseUrl='http://127.0.0.1:11434';
const config=JSON.parse(readFileSync(join(rootDir,'bot/src/v2/model-config.json'),'utf8'));
const settings={thinking:true,contextLength:16384,batchSize:512,maxOutputTokens:4096,timeoutMs:120000};
if(config.model!==model||Object.entries(settings).some(([k,v])=>config[k]!==v))throw Error('Owner-approved Gemma IQ3_M thinking profile required');
const get=async(path,body)=>{const r=await fetch(new URL(path,baseUrl),{...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Local Ollama metadata HTTP '+r.status);return r.json();};
const [show,tags]=await Promise.all([get('/api/show',{model}),get('/api/tags')]);
const installed=tags.models.find(v=>v.name===model||v.model===model);
if(!installed||show.details?.quantization_level!=='IQ3_M'||!show.capabilities?.includes('thinking'))throw Error('Exact local Gemma IQ3_M thinking model is not installed');
const dir=join(rootDir,'.reports','interrupted-action-gemma26-iq3m-'+new Date().toISOString().replace(/[:.]/g,'-'));mkdirSync(dir,{recursive:true});
const artifact={model,baseUrl,digest:installed.digest,settings,startedAt:new Date().toISOString(),scope:'One actual local Gemma IQ3_M call through the production native interrupted-action adjudication path. All surrounding scene, attack, resource and Discord interactions are deterministic fixtures; no cloud fallback.',scenario:{declaration:'I try to cross the unstable walkway.',originalDifficulty:14,originalStakes:'Success crosses; failure remains on this side.',incomingAttack:'NPC hits during a pre-roll Fear interruption',pcHpAfter:2,paidExperience:0,helperDice:0},sourceHashes:Object.fromEntries(['bot/src/v2/native-feature-rolls.js','bot/src/v2/rules/owner-action-roll-plans.js','bot/src/v2/rules/owner-rolled-effect.js'].map(f=>[f,createHash('sha256').update(readFileSync(join(rootDir,f))).digest('hex')])),calls:[]};
const save=()=>writeFileSync(join(dir,'result.json'),JSON.stringify(artifact,null,2)+'\n');save();

test('production interrupted-action re-adjudication accepts one real local Gemma IQ3_M response without rolling for the owner',async t=>{
 const f=await nativeFeatureUseFixture(t,{armorMarked:0}),root=f.f,original=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const pc=original(id);pc.data={...pc.data,evasion:12,thresholds:{major:5,severe:10}};return pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
 f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'gemma-interrupted-access',sourceRef:gm.id,sourceRevision:gm.revision,npcId:'npc',actorId:'pc',availability:'available',expectedRevision:0},f.options);
 const source=await f.authoredSource('pc','I try to cross the unstable walkway.'),origin=f.options.sourceAuthority.eventForReference(source.id);const hopeBefore=f.rules.readPcLife('c','pc').hope.hope;
 let draws=[],arbitrations=0,actualCalls=0;
 const fetchImpl=async(url,opts)=>{
  const request=JSON.parse(opts.body),row={requestHash:createHash('sha256').update(JSON.stringify(request)).digest('hex'),startedAt:new Date().toISOString()};artifact.calls.push(row);save();const started=performance.now();
  try{const response=await fetch(url,opts);row.httpStatus=response.status;if(!response.ok){row.error=await response.clone().text();return response;}const body=await response.json(),{thinking,...message}=body.message??{};row.response=message;row.reasoningCharacters=thinking?.length??0;row.doneReason=body.done_reason;for(const k of ['total_duration','load_duration','prompt_eval_count','prompt_eval_duration','eval_count','eval_duration'])row[k]=body[k];return {ok:true,json:async()=>body};}
  catch(e){row.error=e.message;throw e;}finally{row.elapsedMs=Math.round(performance.now()-started);save();}
 };
 const local=createOllamaProvider({model,baseUrl,...settings,fetchImpl});
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=sides=>{draws.push(sides);return sides===20?12:sides===6?4:1;};
 root.rootOptions.provider={async generate(p){const c=p.context;
  if(c.purpose==='native_interrupted_action_adjudication'){actualCalls++;return local.generate(p);}
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='native_intent_adjudication'){const option=c.options.find(v=>v.kind==='movement.resolve_no_roll');assert.ok(option);return {text:JSON.stringify({decision:'roll',option:option.index,declaration:source.text,distance:'Very Close',bands:['Far'],trait:'Instinct',difficulty:14,stakes:'Success crosses; failure remains on this side.'})};}
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='fear_arbitration'){arbitrations++;assert.deepEqual(c.candidates.map(v=>v.npcId),['npc']);return {text:'{"npcId":"npc"}'};}
  return {text:'The walkway shudders in the rain.',materialClaims:[]};
 }};
 f.restart();
 const emit=async e=>{root.client.emit('interactionCreate',e);await root.root.drain();};
 const message={id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false};
 root.client.emit('messageCreate',message);await root.root.drain();assert.deepEqual(root.errors,[]);assert.equal(arbitrations,1);assert.deepEqual(draws,[]);
 const q=f.rules.readNativeOwnerActionRollPlan('c',source.id).prospectiveRequest.id,rollNotice=root.sent.find(m=>m.components?.some(row=>row.components.some(b=>b.custom_id==='vk2roll:'+q)));assert.ok(rollNotice);
 const component=(m,customId,id)=>{m.createdTimestamp=10000;m.editedTimestamp=null;const e={id,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:m,customId,isButton:()=>true,isChatInputCommand:()=>false,createdTimestamp:20000,deferReply:async()=>{e.deferred=true;e.ephemeral=true;},editReply:async body=>{e.replied=true;root.replies.push(body);},reply:async body=>{e.replied=true;root.replies.push(body);}};return e;};
 const press=async(decision,id)=>{const m=root.sent.at(-1),button=m.components[0].components.find(b=>b.custom_id.endsWith(':'+decision));assert.ok(button);await emit(component(m,button.custom_id,id));};
 await emit(component(rollNotice,'vk2roll:'+q,'gemma-before-defense'));assert.deepEqual(draws,[]);assert.equal(f.rules.rolls.readDiceAttempt('c',q),null);root.errors.length=0;
 await press('review','gemma-review');await press('confirm','gemma-confirm');assert.deepEqual(root.errors,[]);assert.deepEqual(draws,[20,6]);
 await press('noarmor','gemma-no-armor');assert.ok(root.errors.some(e=>e.stage==='native_incoming_continuation'));root.errors.length=0;assert.equal(f.rules.readPcDefenses('c','pc').hp.current,2);assert.equal(f.rules.fear.readPool('c').amount,4);assert.equal(f.rules.fear.readPool('c').reserved,0);
 f.restart();const oldButton=component(rollNotice,'vk2roll:'+q,'gemma-reassess');await emit(oldButton);
 assert.deepEqual(root.errors,[]);assert.equal(actualCalls,1);assert.equal(artifact.calls.length,1);assert.deepEqual(draws,[20,6]);assert.equal(f.rules.readPcLife('c','pc').hope.hope,hopeBefore);
 const raw=artifact.calls[0].response?.content;if(typeof raw!=='string')throw Error('Local Gemma returned no assistant content');
 let decision;try{decision=JSON.parse(raw);}catch{throw Error('Gemma response was not strict JSON accepted by production parser: '+raw.slice(0,500));}
 assert.ok(['continue','fresh_declaration','unresolved'].includes(decision.decision));
 const replacement=f.rules.readNativeOwnerActionReplacement('c',q);
 if(decision.decision==='continue'){
  assert.ok(replacement);const next=replacement.newRequestRef,plan=f.rules.readNativeOwnerActionPlanForRequest('c',next);assert.equal(plan.input.difficulty,decision.difficulty);assert.equal(plan.input.stakes,decision.stakes);assert.equal(f.rules.read('c',next).status,'awaiting_player_roll');assert.ok(root.sent.some(m=>m.components?.some(row=>row.components.some(b=>b.custom_id==='vk2roll:'+next))));artifact.productionOutcome='replacement_ready_new_owner_roll_published';
 }else{
  assert.equal(replacement,null);assert.equal(f.rules.read('c',q).status,'awaiting_player_roll');assert.equal(f.rules.rolls.readFearHold('c',q).status,'held');assert.match(root.replies.at(-1).content,/Withdraw the held action/);artifact.productionOutcome='fresh_declaration_required_original_hold_preserved';
 }
 artifact.decision=decision;artifact.actualCalls=actualCalls;artifact.noDiceBeforeOwnerChoice=true;artifact.hpAfter=f.rules.readPcDefenses('c','pc').hp.current;artifact.fearRemaining=f.rules.fear.readPool('c').amount;artifact.elapsedMs=artifact.calls[0].elapsedMs;artifact.reasoningCharacters=artifact.calls[0].reasoningCharacters;artifact.evalTokens=artifact.calls[0].eval_count;artifact.promptTokens=artifact.calls[0].prompt_eval_count;artifact.tokensPerSecond=artifact.calls[0].eval_duration?artifact.calls[0].eval_count/(artifact.calls[0].eval_duration/1e9):null;artifact.finishedAt=new Date().toISOString();artifact.pass=true;save();
 console.log(JSON.stringify({model,digest:installed.digest,decision,productionOutcome:artifact.productionOutcome,elapsedMs:artifact.elapsedMs,evalTokens:artifact.evalTokens,promptTokens:artifact.promptTokens,tokensPerSecond:artifact.tokensPerSecond,artifact:join(dir,'result.json')}));
});
