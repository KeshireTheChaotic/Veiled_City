import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createGeminiProvider} from '../../src/v2/gemini-provider.js';
import {createProviderFromEnv,startNative} from '../../src/v2/native-start.js';
import {GENERIC_TOOL_CONTRACTS} from '../../src/v2/tool-contracts.js';
import {MATERIAL_SCHEMA} from '../../src/v2/semantic-material.js';
const input={instructions:'GM',context:{utterance:'Look around.'},materialProtocol:true};
const reply=(parts,finishReason='STOP')=>({ok:true,json:async()=>({candidates:[{finishReason,content:{role:'model',parts}}],usageMetadata:{promptTokenCount:40,candidatesTokenCount:8,thoughtsTokenCount:12}})});
test('Gemini structured narration uses fixed endpoint, header authentication and bounded thinking; excludes thoughts',async()=>{
 const p=createGeminiProvider({apiKey:'synthetic-test-only',fetchImpl:async(url,opts)=>{
  assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent');
  assert.equal(opts.headers['x-goog-api-key'],'synthetic-test-only');assert.equal(opts.redirect,'error');
  const body=JSON.parse(opts.body);assert.deepEqual(body.generationConfig.responseJsonSchema,MATERIAL_SCHEMA);
  assert.equal(body.generationConfig.responseMimeType,'application/json');assert.deepEqual(body.generationConfig.thinkingConfig,{thinkingLevel:'LOW',includeThoughts:false});assert.equal(body.generationConfig.maxOutputTokens,4096);
  assert.equal(body.tools,undefined);assert.equal(body.systemInstruction.parts[0].text,'GM');
  return reply([{thought:true,text:'private reasoning'},{text:'{"narration":"Rain falls.","material_claims":[]}'}]);
 }});
 const r=await p.generate(input);assert.deepEqual(r,{text:'{"narration":"Rain falls.","material_claims":[]}',usage:{inputTokens:40,outputTokens:20}});
});
test('native tool continuation preserves exact Gemini signatures, call IDs, source and tool results',async()=>{
 let requests=0;
 const part={functionCall:{id:'fc-1',name:'state_inspect',args:{receipt_ref:'r'}},thoughtSignature:'opaque-signature'};
 const p=createGeminiProvider({apiKey:'synthetic-test-only',model:'gemini-3.5-flash-lite',fetchImpl:async(url,opts)=>{
  const b=JSON.parse(opts.body);assert.equal(b.tools[0].functionDeclarations.length,4);assert.deepEqual(b.tools[0].functionDeclarations[0].parametersJsonSchema,GENERIC_TOOL_CONTRACTS[0].parameters);
  if(++requests===1)return reply([part]);
  assert.deepEqual(b.contents[1],{role:'model',parts:[part]});
  assert.deepEqual(b.contents[2],{role:'user',parts:[{functionResponse:{id:'fc-1',name:'state_inspect',response:{result:{status:'pending'}}}}]});
  return reply([{text:'{"narration":"The door remains closed.","material_claims":[]}'}]);
 }});
 const req={...input,tools:GENERIC_TOOL_CONTRACTS},first=await p.generate(req),history=[{toolCalls:first.toolCalls,toolResults:[{id:'fc-1',name:'state_inspect',result:{status:'pending'}}]}];
 await assert.rejects(p.generate({...req,context:{utterance:'Other scene'},history,continuation:first.continuation}),/continuation/);
 await assert.rejects(p.generate({...req,history:[{...history[0],toolResults:[{id:'wrong',name:'state_inspect',result:{}}]}],continuation:first.continuation}),/tool_results/);
 assert.equal(requests,1);
 assert.match((await p.generate({...req,history,continuation:first.continuation})).text,/door remains closed/);assert.equal(requests,2);
});
test('provider rejects unavailable, blocked, incomplete and unauthorized calls without fallback or retry',async()=>{
 for(const [r,pattern] of [[{ok:false,status:429},/gemini_http_429/],[{ok:false,status:403},/gemini_http_403/],[{ok:true,json:async()=>({promptFeedback:{blockReason:'SAFETY'}})},/provider_refused/],[reply([{text:'partial'}],'MAX_TOKENS'),/provider_response_incomplete/],[reply([{functionCall:{name:'damage',args:{}}}]),/invalid_provider_tool_call/]]){
  let n=0;const p=createGeminiProvider({apiKey:'synthetic-test-only',fetchImpl:async()=>{n++;return r;}});
  await assert.rejects(p.generate({...input,tools:GENERIC_TOOL_CONTRACTS}),pattern);assert.equal(n,1);
 }
 const p=createGeminiProvider({apiKey:'synthetic-test-only',fetchImpl:async()=>{throw new Error('sensitive raw error');}});
 await assert.rejects(p.generate(input),e=>e.code==='provider_request_failed'&&!e.message.includes('sensitive'));
 const c=new AbortController();c.abort();await assert.rejects(p.generate({...input,signal:c.signal}));
});
test('explicit remote backend enforces hard per-process call cap and rejects missing credentials or unknown models',async t=>{
 let n=0;t.mock.method(globalThis,'fetch',async()=>{n++;return reply([{text:'ok'}]);});
 const env={VK2_PROVIDER:'gemini',GEMINI_API_KEY:'synthetic-test-only',VK2_MAX_TURNS:'1'};
 const p=await createProviderFromEnv(env);assert.equal(p.remaining,1);await p.generate(input);assert.equal(p.remaining,0);await assert.rejects(p.generate(input),/budget/);assert.equal(n,1);
 await assert.rejects(createProviderFromEnv({...env,GEMINI_API_KEY:''}),/key/);
 await assert.rejects(createProviderFromEnv({...env,VK2_MODEL:'arbitrary'}),/model/);
 await assert.rejects(createProviderFromEnv({...env,VK2_CONTINUOUS_LOCAL:'1'}),/local Ollama/);
 await assert.rejects(createProviderFromEnv({...env,VK2_MAX_TURNS:'101'}),/1-100/);
});

test('Gemini Discord startup requires separate explicit cloud data-use acknowledgement',async()=>{
 let opened=0;
 await assert.rejects(startNative({env:{VK2_PROVIDER:'gemini'},createClient:()=>{opened++;throw Error('must not open');}}),/VK2_GEMINI_ALLOW_LIVE/);
 assert.equal(opened,0);
});
test('Explicit Gemini reads a private key file only when selected, and retains its cap',async t=>{
 const local=mkdtempSync(join(tmpdir(),'vk2-gemini-key-'));t.after(()=>rmSync(local,{recursive:true,force:true}));
 const dir=join(local,'Veilkeeper','Secrets');mkdirSync(dir,{recursive:true});writeFileSync(join(dir,'gemini.env'),'GEMINI_API_KEY=synthetic-fixture-key\nVK2_MAX_TURNS=100\n');
 let calls=0;t.mock.method(globalThis,'fetch',async(url,opts)=>{calls++;assert.match(url,/gemini-3\.8-flash:generateContent$/);assert.equal(opts.headers['x-goog-api-key'],'synthetic-fixture-key');return reply([{text:'ok'}]);});
 const p=await createProviderFromEnv({VK2_PROVIDER:'gemini',LOCALAPPDATA:local});assert.equal(p.remaining,10);await p.generate(input);assert.equal(p.remaining,9);assert.equal(calls,1);
 await assert.rejects(createProviderFromEnv({VK2_PROVIDER:'gemini'}),/key/);await assert.rejects(createProviderFromEnv({VK2_PROVIDER:'gemini',VK2_GEMINI_ENV_FILE:join(local,'missing.env')}),/key file unavailable/);
 assert.equal(calls,1);
 const alternative=await createProviderFromEnv({VK2_PROVIDER:'ollama',VK2_GEMINI_ENV_FILE:join(local,'missing.env')});assert.equal(typeof alternative.generate,'function');assert.equal(calls,1);
});
test('default local startup does not require cloud acknowledgement',async()=>{
 await assert.rejects(startNative({env:{},createClient:()=>{throw Error('must not open');}}),/required/);
 await assert.rejects(startNative({env:{VK2_INFERENCE:'0'}}),/required/);
});