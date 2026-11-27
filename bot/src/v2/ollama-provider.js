import {nativeResponseSchema} from './native-response-schema.js';
import {createHash} from 'node:crypto';
import {GENERIC_TOOL_CONTRACTS} from './tool-contracts.js';
import {conversationInput} from './conversation-input.js';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail=code=>Object.assign(new Error(code),{code});

/** Local Ollama chat transport. No retries, cloud fallback or model-driven endpoint selection. */
export function createOllamaProvider({model,baseUrl='http://localhost:11434',fetchImpl=fetch,timeoutMs=120000,maxOutputTokens=1024,thinking=false,contextLength,batchSize}){
  const url=new URL(baseUrl);
  if(!['http:','https:'].includes(url.protocol)||!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||url.username||url.password||url.search||url.hash||url.pathname!=='/'||typeof model!=='string'||!model.trim()||typeof fetchImpl!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>120000||!Number.isSafeInteger(maxOutputTokens)||maxOutputTokens<1||maxOutputTokens>32000)throw new TypeError('Local Ollama endpoint, model and bounded settings required');
  if(contextLength!==undefined&&(!Number.isSafeInteger(contextLength)||contextLength<1||contextLength>262144)||batchSize!==undefined&&(!Number.isSafeInteger(batchSize)||batchSize<1||batchSize>2048))throw new TypeError('Bounded local context and batch settings required');
  if(typeof thinking!=='boolean')throw new TypeError('Explicit boolean thinking setting required');
  const continuations=new WeakMap();
  async function generate({instructions,context,tools=[],history=[],continuation,signal,materialProtocol=false,thinking:requestThinking}){
    signal?.throwIfAborted();
    if(requestThinking!==undefined&&typeof requestThinking!=='boolean')throw new TypeError('Per-call thinking override must be boolean');
    if(typeof instructions!=='string'||!context||!Array.isArray(history)||history.length>5||!Array.isArray(tools)||tools.length&&JSON.stringify(tools)!==JSON.stringify(GENERIC_TOOL_CONTRACTS))throw fail('invalid_provider_request');
    const format=nativeResponseSchema(context,materialProtocol);const binding=hash([instructions,context,tools,materialProtocol]);let messages=[{role:'system',content:instructions},{role:'user',content:conversationInput(context)}];
    if(continuation){
      const prior=continuations.get(continuation),step=history.at(-1);
      if(!prior||prior.binding!==binding||history.length!==prior.historyLength+1||hash(history.slice(0,-1))!==prior.historyHash||JSON.stringify(step?.toolCalls)!==JSON.stringify(prior.calls)||!Array.isArray(step.toolResults)||step.toolResults.length!==prior.calls.length)throw fail('invalid_provider_continuation');
      messages=[...structuredClone(prior.messages),structuredClone(prior.message),...step.toolResults.map((result,i)=>{
        if(result.id!==prior.calls[i].id||result.name!==prior.calls[i].name)throw fail('invalid_provider_tool_results');
        return {role:'tool',tool_name:result.name,content:JSON.stringify(result.result)};
      })];
    }else if(history.length)throw fail('invalid_provider_continuation');
    const requestSignal=signal?AbortSignal.any([signal,AbortSignal.timeout(timeoutMs)]):AbortSignal.timeout(timeoutMs);
    let response;
    try{
      // Repeated names and scene facts are essential continuity, not repetition to punish.
      // Explicit settings avoid inheriting a model's high novelty/presence defaults.
      const result=await fetchImpl(new URL('/api/chat',url),{method:'POST',headers:{'Content-Type':'application/json'},signal:requestSignal,body:JSON.stringify({model,messages,stream:false,think:requestThinking??thinking,...(format?{format}:{}),options:{num_predict:maxOutputTokens,...(contextLength===undefined?{}:{num_ctx:contextLength}),...(batchSize===undefined?{}:{num_batch:batchSize}),temperature:0.7,top_p:0.8,top_k:20,presence_penalty:0,repeat_penalty:1},...(tools.length?{tools:tools.map(t=>({type:'function',function:t}))}:{})})});
      if(!result.ok)throw new Error();response=await result.json();
    }catch{throw fail(signal?.aborted?'provider_aborted':'provider_request_failed');}
    signal?.throwIfAborted();
    const message=response?.message;
    if(response?.done!==true||response.done_reason==='length'||message?.role!=='assistant'||typeof message.content!=='string'||message.tool_calls!==undefined&&!Array.isArray(message.tool_calls))throw fail('provider_response_incomplete');
    const usage={};for(const [from,to] of [['prompt_eval_count','inputTokens'],['eval_count','outputTokens']])if(Number.isFinite(response[from])&&response[from]>=0)usage[to]=response[from];
    const calls=(message.tool_calls??[]).map((call,i)=>{
      const fn=call?.function;if(typeof fn?.name!=='string'||!tools.some(t=>t.name===fn.name)||!fn.arguments||typeof fn.arguments!=='object'||Array.isArray(fn.arguments))throw fail('invalid_provider_tool_call');
      return {id:`ollama:${history.length}:${i}`,name:fn.name,arguments:structuredClone(fn.arguments)};
    });
    if(calls.length){const token=Object.freeze(Object.create(null));continuations.set(token,{binding,messages:structuredClone(messages),message:structuredClone(message),calls,historyLength:history.length,historyHash:hash(history)});return {toolCalls:calls,usage,continuation:token};}
    return {text:message.content,usage};
  }
  return Object.freeze({generate});
}
