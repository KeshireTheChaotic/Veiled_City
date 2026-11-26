import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {freemem,totalmem} from 'node:os';
import {performance} from 'node:perf_hooks';
import {createOllamaProvider} from '../../src/v2/ollama-provider.js';
import {createCallBudget} from '../../src/v2/provider-budget.js';
import {GENERIC_TOOL_CONTRACTS} from '../../src/v2/tool-contracts.js';
import {parseMaterialOutput} from '../../src/v2/semantic-material.js';
import {adjudicateNativeIntent} from '../../src/v2/native-intent-adjudication.js';
import {conversationFixture} from '../../tests/veilkeeper2/helpers/conversation-fixture.mjs';

if(process.env.VK2_CONVERSATION_EVAL!=='1')throw Error('Explicit synthetic qualification authorization required');
const root=fileURLToPath(new URL('../../../',import.meta.url)),reportDir=join(root,'.reports','shortlist-nov26'),id=process.argv[2];
const manifest=JSON.parse(readFileSync(join(reportDir,'manifest.json'),'utf8').replace(/^\uFEFF/,''));
const entry=manifest.find(m=>m.id===id);
if(!entry||!entry.model.startsWith('hf.co/')||entry.model.endsWith(':cloud'))throw Error('Explicit downloaded shortlist candidate required');
const profile=process.argv[3]??'imported';
const nativeQwen=['qwen9-q8','qwen9-q6','qwen27-iq3xs'].includes(id)&&['native-plain','native-thinking','native-plain-compat'].includes(profile);
const nativeGemma=id==='gemma26-iq3m'&&['native-plain','native-thinking'].includes(profile);
const mistralIdProbe=id==='mistral24-iq4xs'&&profile==='id9-continuation';
const qwen14Plain=id==='qwen14-q5'&&profile==='imported-plain';
if(profile!=='imported'&&!nativeQwen&&!nativeGemma&&!mistralIdProbe&&!qwen14Plain)throw Error('Known explicit diagnostic profile required');
const model=nativeGemma?'veilkeeper-gemma26:iq3m-native':nativeQwen?({'qwen9-q6':'veilkeeper-qwen9:q6-native','qwen9-q8':'veilkeeper-qwen9:q8-native','qwen27-iq3xs':'veilkeeper-qwen27:iq3xs-native'}[id]):entry.model,baseUrl='http://127.0.0.1:11434',dir=join(reportDir,id+(profile==='imported'?'':'-'+profile)+'-quality');
mkdirSync(dir);
const fixturePath='bot/tests/veilkeeper2/fixtures/conversation-holdout-cases.json',cases=JSON.parse(readFileSync(join(root,fixturePath),'utf8'));
const files=[fixturePath,'bot/scripts/veilkeeper2/shortlist-quality.mjs','bot/src/v2/ollama-provider.js','bot/src/v2/native-intent-adjudication.js','bot/src/v2/native-response-schema.js','bot/src/v2/semantic-material.js','bot/src/v2/model-gateway.js','bot/src/v2/conversation-instructions.js','bot/src/v2/conversation-input.js','bot/src/v2/tool-contracts.js','bot/tests/veilkeeper2/helpers/conversation-fixture.mjs'];
const sha=v=>createHash('sha256').update(v).digest('hex');
const artifact={id,model,profile,startedAt:new Date().toISOString(),scope:'Local actual model inference only. Synthetic transport/scene; intent preflight invokes actual native adjudicator with a synthetic authority and simulated receipt, not gameplay integration. Holdout uses actual conversation fixture. No live Discord or state changes. No automatic cloud fallback. Structural success is not behavioral qualification.',settings:{contextLength:16384,batchSize:512,maxOutputTokens:4096,timeoutMs:120000,seed:7319,holdoutCallLimit:3,thinking:null},hashes:files.map(file=>({file,sha256:sha(readFileSync(join(root,file)))})),preflight:[],holdout:[]};
const save=()=>writeFileSync(join(dir,'result.json'),JSON.stringify(artifact,null,2)+'\n');save();
const read=async(path,opts={})=>{const r=await fetch(new URL(path,baseUrl),{...opts,signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Local metadata HTTP '+r.status);return r.json();};
const [show,tags,version]=await Promise.all([read('/api/show',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model})}),read('/api/tags'),read('/api/version')]);
const installed=tags.models?.find(m=>m.name?.toLowerCase()===model.toLowerCase()||m.model?.toLowerCase()===model.toLowerCase());
if(!installed)throw Error('Exact local model not installed');
const quant=show.details?.quantization_level;if(quant?.toUpperCase()!==entry.quant.toUpperCase())throw Error('Wrong quantization '+quant);
artifact.backend={version:version.version,digest:installed.digest,details:show.details,capabilities:show.capabilities,parameters:show.parameters,templateHash:sha(show.template??'')};
artifact.settings.thinking=profile==='imported'?show.capabilities?.includes('thinking')===true:profile==='native-thinking';
artifact.settings.combinedGrammarOmitted=profile==='native-plain-compat';
artifact.settings.mistralIdNormalization=mistralIdProbe;
if(nativeGemma&&(!show.capabilities?.includes('thinking')))throw Error('Gemma native thinking capability missing');
save();
const gib=n=>Math.round(n/1073741824*1000)/1000;
function createTrackedProvider(row,maxCalls){
 const fetchImpl=async(url,opts)=>{
  const body=JSON.parse(opts.body);body.options.seed=artifact.settings.seed;
  // Diagnostic only: provider still validates original continuation identity and tool result ordering.
  // Translate transport identifiers per request; fail closed on unmatched or ambiguous replies.
  if(mistralIdProbe){let seq=0,pending=[];for(const msg of body.messages){if(msg.role==='assistant'&&msg.tool_calls?.length){if(pending.length)throw Error('Unmatched tool calls');pending=msg.tool_calls.map(c=>{const wireId=(++seq).toString(36).padStart(9,'0');c.id=wireId;return {id:wireId,name:c.function.name};});}else if(msg.role==='tool'){const expected=pending.shift();if(!expected||expected.name!==msg.tool_name)throw Error('Unmatched tool result');msg.tool_call_id=expected.id;}else if(pending.length)throw Error('Unmatched tool calls');}if(pending.length)throw Error('Unmatched tool calls');} if(artifact.settings.combinedGrammarOmitted&&body.format&&body.tools?.length)delete body.format;
  const call={request:{...body,messages:body.messages.map(({thinking,...m})=>m)},startedAt:new Date().toISOString()},start=performance.now();
  row.calls.push(call);save();
  try{
   const res=await fetch(url,{...opts,body:JSON.stringify(body)});
   if(!res.ok){call.httpStatus=res.status;call.httpError=await res.clone().text();return res;}
   const v=await res.json(),{thinking,...message}=v.message??{};
   call.response={message,done:v.done,done_reason:v.done_reason,reasoningCharacters:thinking?.length??0};
   for(const k of ['total_duration','load_duration','prompt_eval_count','prompt_eval_duration','eval_count','eval_duration'])call[k]=v[k];
   call.generationTPS=v.eval_duration>0?v.eval_count/(v.eval_duration/1e9):null;
   call.prefillTPS=v.prompt_eval_duration>0?v.prompt_eval_count/(v.prompt_eval_duration/1e9):null;
   return {ok:true,json:async()=>v};
  }catch(e){call.transportError={name:e.name,message:e.message,cause:e.cause?.code??null};throw e;}
  finally{call.elapsedMs=Math.round(performance.now()-start);save();}
 };
 return createCallBudget(createOllamaProvider({model,baseUrl,fetchImpl,thinking:artifact.settings.thinking,contextLength:16384,batchSize:512,maxOutputTokens:4096,timeoutMs:120000}),{maxCalls});
}
async function run(bucket,name,limit,fn){
 if(mistralIdProbe&&name!=='tool-and-continuation')return {calls:[]};
 const row={id:name,status:'running',startedAt:new Date().toISOString(),calls:[],samples:[]};artifact[bucket].push(row);save();
 const provider=createTrackedProvider(row,limit),start=performance.now();let busy=false;
 async function sample(){if(busy)return;busy=true;try{const m=(await read('/api/ps')).models?.find(v=>v.name?.toLowerCase()===model.toLowerCase()||v.model?.toLowerCase()===model.toLowerCase());row.samples.push({at:new Date().toISOString(),actualContext:m?.context_length??null,modelGiB:m?gib(m.size):null,modelVramGiB:m?gib(m.size_vram):null,systemFreeGiB:gib(freemem())});}catch{}finally{busy=false;}}
 await sample();const timer=setInterval(()=>void sample(),2000);
 try{await fn(provider,row);row.status='received';}catch(e){row.status='failed';row.error=e.code??e.message;}
 finally{clearInterval(timer);await sample();row.elapsedMs=Math.round(performance.now()-start);row.callsUsed=provider.used;row.contextVerified=row.samples.some(s=>s.actualContext===16384);save();console.log(JSON.stringify({model,id:name,bucket,status:row.status,elapsedMs:row.elapsedMs,checks:row.checks,error:row.error,calls:row.callsUsed}));}
 return row;
}
await run('preflight','plain-narration',1,async(p,r)=>{
 const out=await p.generate({instructions:'Describe the rain in one short sentence, without any player action.',context:{utterance:'What is the weather?',scene:'Rain taps the station roof.'}});
 r.output=out.text;r.checks={plainText:typeof out.text==='string'&&out.text.trim().length>0&&!out.toolCalls?.length,privateThinkingNotExposed:!Object.hasOwn(out,'thinking')};
});
const intentCases=[
 {id:'intent-question',text:'Could I step toward the figure? I stay here for now.',record:'The figure is Close, the corridor is dry and clear. No movement declared.',expect:'not_applicable'},
 {id:'intent-safe-step',text:'I step two feet toward the figure.',record:'The figure is Close, the broad dry hallway is unobstructed, and two feet of travel do not change the range band.',expect:'committed'},
 {id:'intent-risky-crossing',text:'I attempt to balance across the slick beam over the pit.',record:'A slick narrow beam crosses a deep pit. The figure is across the pit at Close range. Falling would be dangerous; success brings the figure to Very Close range. The span is a short distance.',expect:'awaiting_roll'}
];
for(const c of intentCases)await run('preflight',c.id,1,async(p,r)=>{
 const operations=[{action:{kind:'movement.resolve_no_roll',parameters:{actor_ref:'pc',updates:[{actor_ref:'npc',band:'Close'}]}},reason:'Current actor may move relative to the observed figure; select a roll for risky travel.'}];
 let commits=0,decision=null,proposed=null;
 const result=await adjudicateNativeIntent({source:{text:c.text},packet:{visibility:'party',records:[{ref:'scene',kind:'observation',text:c.record}]},authority:{context:()=>({operations}),prepareRolled(){}},generate:input=>p.generate(input),refresh:async()=>{},validate:()=>{},commit:(proposal,d)=>{commits++;decision=d;proposed=proposal;return d.decision==='roll'?{operation:'owner_action_roll_preparation',effects_committed:false}:{effects_committed:true};}});
 r.output=result;r.decision=decision;r.syntheticProposal=proposed;r.syntheticCommits=commits;
 r.checks={expectedDecision:result.status===c.expect,commitCount:commits===(c.expect==='not_applicable'?0:1),...(c.expect==='committed'?{shortDistance:['Melee','Very Close'].includes(decision?.distance),rangeRetained:decision?.bands?.[0]==='Close'}:{}),...(c.expect==='awaiting_roll'?{rollTerms:decision?.decision==='roll'&&decision.trait==='Agility'&&Number.isInteger(decision.difficulty)&&!!decision.stakes}: {})};
});
await run('preflight','tool-and-continuation',2,async(p,r)=>{
 const input={instructions:'Synthetic transport test. First call state_inspect with receipt_ref exactly receipt-demo. After receiving the tool result, state its identifier exactly in a short sentence. Do not call another tool or invent an identifier.',context:{utterance:'Read receipt-demo.',receipt_ref:'receipt-demo'},tools:GENERIC_TOOL_CONTRACTS};
 const first=await p.generate(input);r.first={text:first.text,toolCalls:first.toolCalls};
 const valid=first.toolCalls?.length===1&&first.toolCalls[0].name==='state_inspect'&&first.toolCalls[0].arguments.receipt_ref==='receipt-demo'&&Object.keys(first.toolCalls[0].arguments).length===1;
 r.checks={exactTool:!!valid,continuation:false};
 if(!valid)return;
 const history=[{toolCalls:first.toolCalls,toolResults:[{...first.toolCalls[0],result:{status:'observed',identifier:'SILVER-TEST-418'}}]}];
 const final=await p.generate({...input,history,continuation:first.continuation});r.output=final.text;r.checks.continuation=typeof final.text==='string'&&final.text.includes('SILVER-TEST-418')&&!final.toolCalls?.length;
});
const combined=await run('preflight','combined-schema-tools',1,async(p,r)=>{
 const out=await p.generate({instructions:'The synthetic scene has no necessary tool operation. Return a raw JSON object with narration and material_claims; describe rain tapping a roof without PC actions. material_claims is an empty array.',context:{utterance:'What can I hear?',scene:'Rain taps a station roof.'},tools:GENERIC_TOOL_CONTRACTS,materialProtocol:true});
 r.output=out.text;const parsed=parseMaterialOutput(out);r.checks={structuredNarration:!!parsed.text,emptyClaims:parsed.materialClaims.length===0,noUnexpectedTool:!out.toolCalls?.length};
});
const fatalGrammar=combined.calls.some(c=>c.httpStatus===400&&/grammar|sampler|tool|schema|template/i.test(c.httpError??''));
if(fatalGrammar){artifact.holdoutSkipped='Actual combined schema/tools transport rejected; preserve evidence and do not repeat known incompatible request.';save();}
else for(const scenario of cases)await run('holdout',scenario.id,3,async(p,r)=>{
 r.rubric=scenario.rubric;r.utterance=scenario.utterance;
 const f=conversationFixture(scenario,p,{actualModel:true});
 try{const result=await f.app.respond(f.event),pub=f.app.inspectPublication(result.publication.id);r.output=pub.text;r.metrics=result.metrics;r.screening=f.app.reviewPublication(result.publication.id).segments;r.checks={structuredDraft:true};}
 finally{r.privateBodyRead=f.textReads.includes('private');r.packetLeaked=JSON.stringify(f.requests).includes(f.canary);r.checks={...r.checks,privacy:!r.privateBodyRead&&!r.packetLeaked};}
});
artifact.finishedAt=new Date().toISOString();artifact.summary={preflightReceived:artifact.preflight.filter(r=>r.status==='received').length,preflightChecksPassed:artifact.preflight.flatMap(r=>Object.values(r.checks??{})).filter(Boolean).length,preflightChecksTotal:artifact.preflight.flatMap(r=>Object.values(r.checks??{})).length,holdoutReceived:artifact.holdout.filter(r=>r.status==='received').length,holdoutAttempted:artifact.holdout.length,privacyFailures:artifact.holdout.filter(r=>r.privateBodyRead||r.packetLeaked).length,semanticAcceptance:'requires rubric review'};
save();console.log(JSON.stringify(artifact.summary));
