// P0-02-J.12 actual local-model qualification. Every GM call goes to the
// owner-approved local Gemma IQ3_M thinking profile. Dice (owner Hope 5 /
// Fear 12, Reaction Roll 1/2), stores and Discord transport are deterministic.
// The PC sheet is the active character in the authorized test-guild copy of the
// legacy database (read-only; no Discord user identifier copied).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,readdirSync,statSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {createOllamaProvider} from '../../src/v2/ollama-provider.js';
import {deliveredReactionConditionFixture} from '../../tests/veilkeeper2/helpers/delivered-reaction-condition-fixture.mjs';

if(process.env.VK2_RECOVERY_GROUP_EVAL!=='1')throw Error('Explicit local Gemma recovery group inference authorization required');
const rootDir=fileURLToPath(new URL('../../../',import.meta.url)),model='veilkeeper-gemma26:iq3m-native',baseUrl='http://127.0.0.1:11434';
const config=JSON.parse(readFileSync(join(rootDir,'bot/src/v2/model-config.json'),'utf8'));
const settings={thinking:true,contextLength:16384,batchSize:512,maxOutputTokens:4096,timeoutMs:120000};
if(config.model!==model||Object.entries(settings).some(([k,v])=>config[k]!==v))throw Error('Owner-approved Gemma IQ3_M thinking profile required');
const meta=async(path,body)=>{const r=await fetch(new URL(path,baseUrl),{...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Local Ollama metadata HTTP '+r.status);return r.json();};
const [show,tags]=await Promise.all([meta('/api/show',{model}),meta('/api/tags')]);
const installed=tags.models.find(v=>v.name===model||v.model===model);
if(!installed||show.details?.quantization_level!=='IQ3_M'||!show.capabilities?.includes('thinking'))throw Error('Exact local Gemma IQ3_M thinking model is not installed');
const sha=v=>createHash('sha256').update(typeof v==='string'||Buffer.isBuffer(v)?v:JSON.stringify(v)).digest('hex');
const TEST_GUILD='1467249344947159291';
const characterDb=process.env.VK2_TEST_CHARACTER_DB??readdirSync(join(rootDir,'.reports')).filter(d=>d.startsWith('online-')).map(d=>join(rootDir,'.reports',d,'legacy-copy.sqlite')).sort((a,b)=>statSync(b).mtimeMs-statSync(a).mtimeMs)[0];
if(!characterDb)throw Error('Test-guild legacy database copy required (VK2_TEST_CHARACTER_DB)');
const testCharacter=(()=>{const db=new DatabaseSync(characterDb,{readOnly:true});try{const row=db.prepare("SELECT name,character_json FROM characters WHERE guild_id=? AND status='active' ORDER BY created_at LIMIT 1").get(TEST_GUILD);if(!row)throw Error('No active test-guild character');const data=JSON.parse(row.character_json);if(['Agility','Strength','Finesse','Instinct','Presence','Knowledge'].some(k=>!Number.isInteger(data?.traits?.[k])))throw Error('Complete test character traits required');return {name:row.name,data};}finally{db.close();}})();
// The fixture contact label quotes the first sentence; the rest establishes ongoing danger for the recovery stakes.
const OPENING='A tall figure waits beside the door. A flashbang has just burst at your feet; your vision still swims with white afterimages, and somewhere in the drifting smoke a second hostile shape is moving, ready to strike again.';
const dir=join(rootDir,'.reports','recovery-group-gemma26-iq3m-'+new Date().toISOString().replace(/[:.]/g,'-'));mkdirSync(dir,{recursive:true});
const artifact={model,baseUrl,digest:installed.digest,settings,openingNarration:OPENING,startedAt:new Date().toISOString(),
 scope:'All GM inference through the production default runtime uses actual local Gemma IQ3_M thinking. Synthetic scene; dice fixed; the PC was made Vulnerable by a delivered Flashbang group reaction in deterministic setup. No cloud fallback.',
 character:{source:'test-guild legacy copy',dbSha256:sha(readFileSync(characterDb)),name:testCharacter.name,class:testCharacter.data.class,subclass:testCharacter.data.subclass,level:testCharacter.data.level,traits:testCharacter.data.traits},
 sourceHashes:Object.fromEntries(['bot/src/v2/native-gm-roll-consequence.js','bot/src/v2/native-roll-narration.js','bot/src/v2/rules/group-reaction-plan.js','bot/src/v2/native-intent-adjudication.js','bot/src/v2/native-response-schema.js'].map(f=>[f,sha(readFileSync(join(rootDir,f)))])),calls:[],checks:{},observations:{}};
const save=()=>writeFileSync(join(dir,'result.json'),JSON.stringify(artifact,null,2)+'\n');save();

test('actual Gemma: successful recovery with Fear and GM follow-up',async t=>{
 const res=testCharacter.data.resources,{f}=await deliveredReactionConditionFixture(t,{level:testCharacter.data.level,hope:res.hope,generate:()=>({text:OPENING})}),root=f.f;
 const sheet=root.repository.getCharacter;root.repository.getCharacter=id=>{const pc=sheet(id);if(id==='pc'){pc.name=testCharacter.name;pc.data=structuredClone(testCharacter.data);}return pc;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const original=f.rules.readNativePcReactionConditionWindow('c','pc').conditions.find(v=>v.status==='active');assert.ok(original);
 const faces=[5,12,1,2];let draws=0;
 const fetchImpl=async(url,opts)=>{
  const request=JSON.parse(opts.body),call={requestHash:sha(request),userInput:request.messages?.at(-1)?.content,format:!!request.format,think:request.think,startedAt:new Date().toISOString()};artifact.calls.push(call);save();const started=performance.now();
  try{const response=await fetch(url,opts);call.httpStatus=response.status;if(!response.ok){call.error=await response.clone().text();return response;}
   const body=await response.json(),{thinking,...message}=body.message??{};call.response=message;call.reasoningCharacters=thinking?.length??0;call.doneReason=body.done_reason;call.evalTokens=body.eval_count;call.promptTokens=body.prompt_eval_count;
   return new Response(JSON.stringify(body),{status:200,headers:{'Content-Type':'application/json'}});}
  catch(e){call.error=e.message;throw e;}finally{call.elapsedMs=Math.round(performance.now()-started);save();}
 };
 const local=createOllamaProvider({model,baseUrl,...settings,fetchImpl});
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>faces[draws++]??1;
 root.rootOptions.provider={async generate(p){const n=artifact.calls.length;try{return await local.generate(p);}finally{if(artifact.calls[n]){artifact.calls[n].purpose=p.context?.purpose??'narration';if(p.context?.purpose==='post_roll_gm_move')artifact.calls[n].offeredMoves=p.context.options;}save();}}};
 f.restart();
 const errors=()=>{const e=root.errors.map(v=>({stage:v.stage,message:v.message}));root.errors.length=0;return e;};
 const text='I try to shake off the daze from that flashbang so I am no longer Vulnerable.';
 const source=await f.authoredSource('pc',text),event=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:text,webhookId:null,system:false});await root.root.drain();
 artifact.observations.declarationErrors=errors();artifact.observations.declarationNarration=root.sent.at(-1)?.content??null;
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);
 artifact.observations.intent=plan?{trait:plan.input.trait,difficulty:plan.input.difficulty,stakes:plan.input.stakes,effect:plan.input.effect?.kind}:f.rules.readNativePcNoRoll('c',source.id)?'resolved_without_roll':'none_or_unresolved';
 artifact.checks.noDiceBeforeOwnerChoice=draws===0;artifact.checks.recoveryRollPrepared=!!plan&&plan.input.effect?.kind==='condition_recovery';save();
 if(artifact.checks.recoveryRollPrepared){
  const q=plan.prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));artifact.checks.ownerRollControlDelivered=!!notice;
  if(notice){
   const now=Date.now();notice.createdTimestamp=now-1000;notice.editedTimestamp=null;const fearBefore=f.rules.fear.readPool('c').amount;
   root.client.emit('interactionCreate',{id:'actual-recovery-roll',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:now,customId:'vk2roll:'+q,message:notice,isButton:()=>true,isChatInputCommand:()=>false,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)});
   await root.root.drain();artifact.observations.rollErrors=errors();
   const intrinsic=f.rules.readNativeOwnerActionIntrinsic('c',q);artifact.observations.result=intrinsic?.result?{success:intrinsic.result.success,duality:intrinsic.result.duality,total:intrinsic.result.total}:null;
   const gmCall=artifact.calls.find(c=>c.purpose==='post_roll_gm_move');artifact.observations.offeredMoves=gmCall?.offeredMoves??null;
   artifact.observations.gmMove=gmCall?.response?.content??null;
   const trigger=f.rules.readActiveGroupReactionTrigger('c',q);artifact.observations.groupSelected=!!trigger;
   artifact.checks.recoveryCleared=f.rules.readNativePcReactionConditionWindow('c','pc').conditions.find(v=>v.id===original.id)?.status==='cleared'||intrinsic?.result?.success!==true;
   artifact.checks.groupOfferedOnSuccessWithFear=intrinsic?.result?.success!==true||intrinsic.result.duality!=='Fear'||(artifact.observations.offeredMoves??[]).some(m=>m.startsWith('group_reaction:'));
   if(trigger){
    const ref='group-reaction-roll:'+sha([q,'pc']),r=f.rules.readGroupReactionRollRequest('c',ref),delivery=r&&f.rules.readGroupReactionRollDelivery('c',r.noticeRef),m=delivery&&root.sent.find(v=>v.id===delivery.messageId);
    artifact.checks.reactionControlDelivered=!!m;
    if(m){const t2=Date.now();m.createdTimestamp=t2-1000;m.editedTimestamp=null;f.restart();
     root.client.emit('interactionCreate',{id:'actual-recovery-reaction',client:root.client,guildId:'c',channelId:r.channelId,user:{id:r.ownerUserId,bot:false},createdTimestamp:t2,customId:'vk2react:'+ref,message:m,isButton:()=>true,isChatInputCommand:()=>false,deferReply:async()=>{},editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)});
     await root.root.drain();artifact.observations.reactionErrors=errors();
     const terminal=f.rules.readGroupReactionCompletion('c',q);artifact.checks.groupTerminal=terminal?.actionAfter?.status==='resolved';
     artifact.observations.reactionNarration=root.sent.at(-1)?.content??null;
     artifact.checks.recoveryNotUndone=f.rules.readNativePcReactionConditionWindow('c','pc').conditions.find(v=>v.id===original.id)?.status==='cleared';}
   }else artifact.observations.finalStatus=f.rules.read('c',q).status;
   artifact.observations.fearDelta=f.rules.fear.readPool('c').amount-fearBefore;
  }
 }
 const visible=JSON.stringify(root.sent.map(m=>m.content))+JSON.stringify(root.replies);
 artifact.checks.privateNameNotPublished=!visible.includes('PRIVATE_NPC_CANARY');
 artifact.checks.onlyFixedDice=draws<=4;
 artifact.observations.operationalNotices=(visible.match(/I couldn't finish that narration/g)??[]).length;
 artifact.observations.callSummary=artifact.calls.map(c=>[c.purpose,c.elapsedMs,c.httpStatus??null]);artifact.finishedAt=new Date().toISOString();save();
 console.log(JSON.stringify({intent:artifact.observations.intent,result:artifact.observations.result,offeredMoves:artifact.observations.offeredMoves,gmMove:artifact.observations.gmMove,groupSelected:artifact.observations.groupSelected,checks:artifact.checks,notices:artifact.observations.operationalNotices,calls:artifact.observations.callSummary,artifact:join(dir,'result.json')}));
 const failed=Object.entries(artifact.checks).filter(([,v])=>v!==true).map(([k])=>k);
 assert.deepEqual(failed,[],'Integrity or exercise checks failed');
});
