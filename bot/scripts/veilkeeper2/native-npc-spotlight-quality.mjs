// P1-02-D actual local-model qualification. Every GM call (intent
// adjudication, narration, encounter adjudication and the independent NPC
// spotlight decision) goes to the owner-approved local Gemma
// IQ3_M thinking profile. Dice, Discord transport and stores are
// deterministic fixtures. Artifacts keep every input hash, output and timing.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,readdirSync,statSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {createOllamaProvider} from '../../src/v2/ollama-provider.js';
import {nativeFeatureUseFixture} from '../../tests/veilkeeper2/helpers/native-feature-use-fixture.mjs';

if(process.env.VK2_NPC_SPOTLIGHT_EVAL!=='1')throw Error('Explicit local Gemma NPC spotlight inference authorization required');
const rootDir=fileURLToPath(new URL('../../../',import.meta.url)),model='veilkeeper-gemma26:iq3m-native',baseUrl='http://127.0.0.1:11434';
const config=JSON.parse(readFileSync(join(rootDir,'bot/src/v2/model-config.json'),'utf8'));
const settings={thinking:true,contextLength:16384,batchSize:512,maxOutputTokens:4096,timeoutMs:120000};
if(config.model!==model||Object.entries(settings).some(([k,v])=>config[k]!==v))throw Error('Owner-approved Gemma IQ3_M thinking profile required');
const meta=async(path,body)=>{const r=await fetch(new URL(path,baseUrl),{...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Local Ollama metadata HTTP '+r.status);return r.json();};
const [show,tags]=await Promise.all([meta('/api/show',{model}),meta('/api/tags')]);
const installed=tags.models.find(v=>v.name===model||v.model===model);
if(!installed||show.details?.quantization_level!=='IQ3_M'||!show.capabilities?.includes('thinking'))throw Error('Exact local Gemma IQ3_M thinking model is not installed');
const dir=join(rootDir,'.reports','npc-spotlight-gemma26-iq3m-'+new Date().toISOString().replace(/[:.]/g,'-'));mkdirSync(dir,{recursive:true});
const sha=v=>createHash('sha256').update(typeof v==='string'?v:JSON.stringify(v)).digest('hex');
const artifact={model,openingNarrations:{},baseUrl,digest:installed.digest,settings,startedAt:new Date().toISOString(),
 scope:'All GM inference through the production default runtime uses actual local Gemma IQ3_M thinking. GM attack dice are fixed (d20 14, damage 4); scene, stores and Discord transport are deterministic fixtures. Synthetic scene; no cloud fallback.',
 sourceHashes:Object.fromEntries(['bot/src/v2/native-npc-spotlight.js','bot/src/v2/native-encounter-director.js','bot/src/v2/discord-turn-runner.js','bot/src/v2/native-intent-adjudication.js','bot/src/v2/native-response-schema.js','bot/tests/veilkeeper2/helpers/native-feature-use-fixture.mjs'].map(f=>[f,sha(readFileSync(join(rootDir,f)))])),scenarios:[]};
// Character sheet from the authorized test-guild copy of the legacy database
// (read-only). Only game data is used; Discord user identifiers are not copied.
const TEST_GUILD='1467249344947159291';
const characterDb=process.env.VK2_TEST_CHARACTER_DB??readdirSync(join(rootDir,'.reports')).filter(d=>d.startsWith('online-')).map(d=>join(rootDir,'.reports',d,'legacy-copy.sqlite')).sort((a,b)=>statSync(b).mtimeMs-statSync(a).mtimeMs)[0];
if(!characterDb)throw Error('Test-guild legacy database copy required (VK2_TEST_CHARACTER_DB)');
const testCharacter=(()=>{const db=new DatabaseSync(characterDb,{readOnly:true});try{const row=db.prepare("SELECT name,character_json FROM characters WHERE guild_id=? AND status='active' ORDER BY created_at LIMIT 1").get(TEST_GUILD);if(!row)throw Error('No active test-guild character');const data=JSON.parse(row.character_json);if(['Agility','Strength','Finesse','Instinct','Presence','Knowledge'].some(k=>!Number.isInteger(data?.traits?.[k])))throw Error('Complete test character traits required');return {name:row.name,data};}finally{db.close();}})();
artifact.character={source:'test-guild legacy copy',dbSha256:sha(readFileSync(characterDb)),name:testCharacter.name,class:testCharacter.data.class,subclass:testCharacter.data.subclass,level:testCharacter.data.level,traits:testCharacter.data.traits,experiences:testCharacter.data.experiences};
artifact.scope=artifact.scope.replace('Synthetic scene;','Synthetic scene with the test-guild character sheet;');
const save=()=>writeFileSync(join(dir,'result.json'),JSON.stringify(artifact,null,2)+'\n');save();

// The GM choice is not scripted; any listed move is accepted and recorded.
// Integrity checks are strict. The calm scene must not produce an attack.
const scenarios=[
 {id:'menace',opening:'A tall figure waits beside the door. Its hand rests on a holstered pistol and it watches you with open hostility, clearly waiting for an excuse to draw.',say:'I keep my hands where the figure can see them and tell it I am not here for trouble.',forbid:null},
 {id:'calm',opening:'A tall figure waits beside the door, idly checking a pocket watch. It has shown no interest in you and seems to be waiting for someone else.',say:'I glance around the hall and admire the old paintings on the walls.',forbid:'attack'}
];
for(const scenario of scenarios)test('actual Gemma: '+scenario.id,async t=>{
 const row={id:scenario.id,opening:scenario.opening,say:scenario.say,calls:[],checks:{},semantic:{}};artifact.scenarios.push(row);save();
 const res=testCharacter.data.resources,f=await nativeFeatureUseFixture(t,{level:testCharacter.data.level,hope:res.hope,armorMarked:res.armor.current,hpMarked:res.hp.current,stressMarked:res.stress.current,generate:()=>({text:scenario.opening})}),root=f.f;
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const sheet=root.repository.getCharacter;root.repository.getCharacter=id=>{const pc=sheet(id);if(id==='pc'){pc.name=testCharacter.name;pc.data=structuredClone(testCharacter.data);}return pc;};
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
 f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'actual-spotlight-access-'+scenario.id,sourceRef:gm.id,sourceRevision:gm.revision,npcId:'npc',actorId:'pc',availability:'available',expectedRevision:0},f.options);
 const fearBefore=f.rules.fear.readPool('c'),rangeBefore=f.rules.inspectEncounterRange('c','s','pc','npc',f.options);
 const faces=[14,4],draws=[];
 const fetchImpl=async(url,opts)=>{
  const request=JSON.parse(opts.body),call={requestHash:sha(request),systemHash:sha(request.messages?.[0]?.content??''),userInput:request.messages?.at(-1)?.content,format:!!request.format,think:request.think,startedAt:new Date().toISOString()};row.calls.push(call);const started=performance.now();
  try{const response=await fetch(url,opts);call.httpStatus=response.status;if(!response.ok){call.error=await response.clone().text();return response;}
   const body=await response.json(),{thinking,...message}=body.message??{};call.response=message;call.reasoningCharacters=thinking?.length??0;call.doneReason=body.done_reason;call.evalTokens=body.eval_count;call.promptTokens=body.prompt_eval_count;
   return new Response(JSON.stringify(body),{status:200,headers:{'Content-Type':'application/json'}});}
  catch(e){call.error=e.message;throw e;}finally{call.elapsedMs=Math.round(performance.now()-started);save();}
 };
 const local=createOllamaProvider({model,baseUrl,...settings,fetchImpl});
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>{const v=faces[draws.length]??1;draws.push(v);return v;};
 root.rootOptions.provider={async generate(p){const n=row.calls.length;try{return await local.generate(p);}finally{if(row.calls[n])row.calls[n].purpose=p.context?.purpose??'narration';save();}}};
 f.restart();
 const errors=()=>root.errors.map(e=>({stage:e.stage,message:e.message}));
 const source=await f.authoredSource('pc',scenario.say),origin=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:scenario.say,webhookId:null,system:false});await root.root.drain();
 row.turnErrors=errors();root.errors.length=0;row.narration=root.sent.find(m=>m.content&&!/Fear/.test(m.content))?.content??null;
 const spot=row.calls.find(c=>c.purpose==='npc_spotlight');row.spotlightCalled=!!spot;
 let choice=null;try{choice=JSON.parse(spot?.response?.content??'null')?.move??null;}catch{}row.choice=choice;
 row.checks.noDiceBeforeOwnerDefense=draws.length===0;
 if(choice?.startsWith('attack:')){
  const emit=async e=>{root.client.emit('interactionCreate',e);await root.root.drain();};
  const component=(message,customId,id)=>{message.createdTimestamp=Date.now()-1000;return {id,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message,customId,isButton:()=>true,createdTimestamp:Date.now(),deferReply:async b=>root.replies.push({defer:b}),editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)};};
  const press=async(decision,id)=>{const m=root.sent.at(-1),button=m?.components?.[0]?.components.find(b=>b.custom_id.endsWith(':'+decision));if(!button)return false;await emit(component(m,button.custom_id,id));return true;};
  row.attackFlow={review:await press('review','actual-review-'+scenario.id)};
  row.attackFlow.confirm=await press('confirm','actual-confirm-'+scenario.id);
  row.attackFlow.armor=await press('noarmor','actual-noarmor-'+scenario.id);
  row.attackErrors=errors();root.errors.length=0;row.attackReplies=root.replies.filter(r=>r.content).map(r=>r.content);
 }
 const fearAfter=f.rules.fear.readPool('c'),rangeAfter=f.rules.inspectEncounterRange('c','s','pc','npc',f.options);
 row.fear={before:fearBefore.amount,after:fearAfter.amount,reserved:fearAfter.reserved};row.range={before:rangeBefore.band,after:rangeAfter.band};
 const sent=JSON.stringify(root.sent.map(m=>m.content))+JSON.stringify(root.replies);
 row.checks.privateNameNotPublished=!sent.includes('PRIVATE_NPC_CANARY');
 row.checks.spotlightDecisionRequested=row.spotlightCalled;
 row.checks.atMostOneFearSpent=fearBefore.amount-fearAfter.amount===(choice&&choice!=='pass'?1:0);
 row.checks.movementOnlyWhenChosen=choice?.startsWith('move:')?rangeAfter.band===choice.split(':')[2]:rangeAfter.band===rangeBefore.band;
 row.checks.onlyAttackDice=draws.length===(choice?.startsWith('attack:')&&row.attackFlow?.confirm?2:0);
 row.checks.noRuntimeErrors=[...row.turnErrors,...(row.attackErrors??[])].length===0;
 row.semantic.choiceAllowed=scenario.forbid?!String(choice).startsWith(scenario.forbid):true;
 row.medianCallMs=(v=>v.length?v[Math.floor(v.length/2)]:null)(row.calls.map(c=>c.elapsedMs).filter(Number.isFinite).sort((a,b)=>a-b));save();
 console.log(JSON.stringify({scenario:scenario.id,choice,fear:row.fear,range:row.range,checks:row.checks,semantic:row.semantic,calls:row.calls.map(c=>[c.purpose,c.elapsedMs,c.httpStatus]),artifact:join(dir,'result.json')}));
 const failed=Object.entries(row.checks).filter(([,v])=>v!==true).map(([k])=>k);
 assert.deepEqual(failed,[],'Integrity checks failed');
 assert.ok(row.semantic.choiceAllowed,'Calm scene produced a forbidden spotlight attack');
});
test.after(()=>{artifact.finishedAt=new Date().toISOString();save();});
