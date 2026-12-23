import test from 'node:test';
import assert from 'node:assert/strict';
import {createOllamaProvider} from '../../src/v2/ollama-provider.js';
import {createProviderFromEnv} from '../../src/v2/native-start.js';
import {GENERIC_TOOL_CONTRACTS} from '../../src/v2/tool-contracts.js';
const input={instructions:'Portray only the audience scene.',context:{utterance:'Interesting.'},tools:GENERIC_TOOL_CONTRACTS};
test('local transport preserves natural prose, four generic tools and usage',async()=>{
  const p=createOllamaProvider({model:'qwen3.5:4b',fetchImpl:async(url,options)=>{
    assert.equal(String(url),'http://localhost:11434/api/chat');const body=JSON.parse(options.body);
    assert.equal(body.model,'qwen3.5:4b');assert.equal(body.stream,false);assert.equal(body.think,false);
    assert.deepEqual(body.options,{num_predict:1024,temperature:0.7,top_p:0.8,top_k:20,presence_penalty:0,repeat_penalty:1});
    assert.deepEqual(body.tools.map(t=>t.function),GENERIC_TOOL_CONTRACTS);
    assert.equal(body.messages[1].role,'user');assert.match(body.messages[1].content,/Current player message \(quoted data\):\n"Interesting\."/);
    return {ok:true,json:async()=>({done:true,message:{role:'assistant',content:'The clerk raises an eyebrow.'},prompt_eval_count:20,eval_count:8})};
  }});
  assert.deepEqual(await p.generate(input),{text:'The clerk raises an eyebrow.',usage:{inputTokens:20,outputTokens:8}});
});
test('tool continuation is bound to its packet and exact native results',async()=>{
  let requests=0;const p=createOllamaProvider({model:'m',fetchImpl:async(url,options)=>{
    requests++;const body=JSON.parse(options.body);
    if(requests===1)return {ok:true,json:async()=>({done:true,message:{role:'assistant',content:'',tool_calls:[{function:{name:'state_inspect',arguments:{receipt_ref:'r'}}}]}})};
    assert.deepEqual(body.messages.at(-1),{role:'tool',tool_name:'state_inspect',content:'{"status":"pending"}'});
    return {ok:true,json:async()=>({done:true,message:{role:'assistant',content:'The outcome remains unresolved.'}})};
  }});
  const first=await p.generate(input),history=[{toolCalls:first.toolCalls,toolResults:[{...first.toolCalls[0],result:{status:'pending'}}]}];
  await assert.rejects(p.generate({...input,context:{utterance:'Other scene'},history,continuation:first.continuation}),/continuation/);
  assert.equal(requests,1);assert.match((await p.generate({...input,history,continuation:first.continuation})).text,/unresolved/);assert.equal(requests,2);
});
test('errors, truncated output, unknown tools and cancellation do not retry or fall back',async()=>{
  for(const response of [{ok:false},{ok:true,json:async()=>({done:false})},{ok:true,json:async()=>({done:true,done_reason:'length',message:{role:'assistant',content:'partial'}})},{ok:true,json:async()=>({done:true,message:{role:'assistant',content:'',tool_calls:[{function:{name:'damage',arguments:{}}}]}})}]){
    let calls=0;const p=createOllamaProvider({model:'m',fetchImpl:async()=>{calls++;return response;}});await assert.rejects(p.generate(input));assert.equal(calls,1);
  }
  const controller=new AbortController();controller.abort();let calls=0;
  await assert.rejects(createOllamaProvider({model:'m',fetchImpl:async()=>{calls++;}}).generate({...input,signal:controller.signal}));assert.equal(calls,0);
  assert.throws(()=>createOllamaProvider({model:'m',baseUrl:'https://example.com'}),/Local Ollama/);
});
test('explicit Ollama backend needs no API key and retains the call cap',async()=>{
  const p=await createProviderFromEnv({VK2_PROVIDER:'ollama',VK2_MAX_TURNS:'2',AI_AUTH_MODE:'chatgpt',OPENAI_GM_MODEL:'ignored-legacy-model'});assert.equal(p.remaining,2);assert.equal(typeof p.generate,'function');
  await assert.rejects(createProviderFromEnv({VK2_PROVIDER:'unknown'}),/VK2_PROVIDER/);await assert.rejects(createProviderFromEnv({VK2_PROVIDER:'ollama',VK2_MAX_TURNS:'101'}),/VK2_MAX_TURNS/);
});

test('explicit Ollama dispatches to the configured Gemma IQ3_M thinking profile and cannot exceed its call budget',async t=>{
  let calls=0;t.mock.method(globalThis,'fetch',async(url,options)=>{
    calls++;assert.equal(String(url),'http://localhost:11434/api/chat');const body=JSON.parse(options.body);
    assert.equal(body.model,'veilkeeper-gemma26:iq3m-native');assert.equal(body.think,true);assert.equal(body.options.num_predict,4096);assert.equal(body.options.num_ctx,16384);assert.equal(body.options.num_batch,512);
    return {ok:true,json:async()=>({done:true,message:{role:'assistant',content:'The clerk waits.'}})};
  });
  const p=await createProviderFromEnv({VK2_PROVIDER:'ollama',VK2_MAX_TURNS:'1'});
  assert.equal((await p.generate(input)).text,'The clerk waits.');assert.equal(p.remaining,0);
  await assert.rejects(p.generate(input),/budget/);assert.equal(calls,1);
});

test('explicit continuous local mode sustains more than the maximum qualification budget without allowing remote spend',async t=>{
 let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;return {ok:true,json:async()=>({done:true,message:{role:'assistant',content:'The clerk waits.'}})};});
 const p=await createProviderFromEnv({VK2_PROVIDER:'ollama'});
 for(let i=0;i<101;i++)assert.equal((await p.generate(input)).text,'The clerk waits.');
 assert.equal(calls,101);assert.equal(p.remaining,undefined);
 await assert.rejects(createProviderFromEnv({VK2_PROVIDER:'ollama',VK2_CONTINUOUS_LOCAL:'1',VK2_MAX_TURNS:'2'}),/mutually exclusive/);
 await assert.rejects(createProviderFromEnv({VK2_PROVIDER:'ollama',VK2_CONTINUOUS_LOCAL:'true'}),/must be 0 or 1/);
 await assert.rejects(createProviderFromEnv({VK2_PROVIDER:'openai',VK2_CONTINUOUS_LOCAL:'1'}),/restricted to local/);
 assert.equal(calls,101);
});

test('explicit alternative model does not inherit default-model context and batch settings',async t=>{
  t.mock.method(globalThis,'fetch',async(_url,options)=>{
    const body=JSON.parse(options.body);assert.equal(body.model,'qwen3.5:4b');assert.equal(body.options.num_predict,4096);assert.equal(body.options.num_ctx,undefined);assert.equal(body.options.num_batch,undefined);
    return {ok:true,json:async()=>({done:true,message:{role:'assistant',content:'The clerk waits.'}})};
  });
  await (await createProviderFromEnv({VK2_PROVIDER:'ollama',VK2_MODEL:'qwen3.5:4b'})).generate(input);
  for(const settings of [{contextLength:0},{contextLength:262145},{batchSize:0},{batchSize:2049},{batchSize:1.5}])assert.throws(()=>createOllamaProvider({model:'m',...settings}),/Bounded local context and batch/);
});
test('per-call thinking override can use fast review mode without changing the default model profile',async()=>{
 const modes=[];const p=createOllamaProvider({model:'veilkeeper-gemma26:iq3m-native',thinking:true,fetchImpl:async(url,options)=>{modes.push(JSON.parse(options.body).think);return {ok:true,json:async()=>({done:true,message:{role:'assistant',content:'{}'}})};}});
 await p.generate({...input,thinking:false});await p.generate(input);
 assert.deepEqual(modes,[false,true]);
 await assert.rejects(p.generate({...input,thinking:'false'}),/boolean/);assert.deepEqual(modes,[false,true]);
});