import {createHash} from 'node:crypto';
import {nativeResponseSchema} from './native-response-schema.js';
import {GENERIC_TOOL_CONTRACTS} from './tool-contracts.js';
import {conversationInput} from './conversation-input.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const fail=code=>Object.assign(new Error(code),{code});
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const models=new Set(['gemini-3.8-flash','gemini-3.5-flash-lite']);
/** Explicit Google Developer API transport, no SDK auto-tool execution, retries,
 * model-selected network addresses, grounding, or fallback. */
export function createGeminiProvider({apiKey,model='gemini-3.8-flash',thinkingLevel='LOW',maxOutputTokens=4096,timeoutMs=60000,fetchImpl=fetch}={}){
 if(typeof apiKey!=='string'||!apiKey.trim()||!models.has(model)||!['MINIMAL','LOW','MEDIUM','HIGH'].includes(thinkingLevel)||!Number.isSafeInteger(maxOutputTokens)||maxOutputTokens<1||maxOutputTokens>8192||!Number.isSafeInteger(timeoutMs)||timeoutMs<1000||timeoutMs>120000||typeof fetchImpl!=='function')throw new TypeError('Explicit Gemini Flash model, key and bounded settings required');
 const url='https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',continuations=new WeakMap();
 async function generate({instructions,context,tools=[],history=[],continuation,signal,materialProtocol=false}){
  signal?.throwIfAborted();
  if(typeof instructions!=='string'||!object(context)||!Array.isArray(history)||history.length>5||!Array.isArray(tools)||tools.length&&JSON.stringify(tools)!==JSON.stringify(GENERIC_TOOL_CONTRACTS))throw fail('invalid_provider_request');
  const binding=hash([instructions,context,tools,materialProtocol]);
  let contents=[{role:'user',parts:[{text:conversationInput(context)}]}];
  if(continuation){
   const prior=continuations.get(continuation),step=history.at(-1);
   if(!prior||prior.binding!==binding||history.length!==prior.historyLength+1||hash(history.slice(0,-1))!==prior.historyHash||JSON.stringify(step?.toolCalls)!==JSON.stringify(prior.calls)||!Array.isArray(step.toolResults)||step.toolResults.length!==prior.calls.length)throw fail('invalid_provider_continuation');
   const parts=step.toolResults.map((result,i)=>{
    const call=prior.calls[i],wire=prior.wireCalls[i];
    if(result.id!==call.id||result.name!==call.name)throw fail('invalid_provider_tool_results');
    return {functionResponse:{name:call.name,...(wire.id?{id:wire.id}:{}),response:{result:result.result}}};
   });
   // Preserve the complete model content, including opaque thought signatures.
   contents=[...structuredClone(prior.contents),structuredClone(prior.content),{role:'user',parts}];
  }else if(history.length)throw fail('missing_provider_continuation');
  const format=nativeResponseSchema(context,materialProtocol);const generationConfig={maxOutputTokens,thinkingConfig:{thinkingLevel,includeThoughts:false},...(format?{responseMimeType:'application/json',responseJsonSchema:format}:{})};
  const body={systemInstruction:{parts:[{text:instructions}]},contents,generationConfig,...(tools.length?{tools:[{functionDeclarations:tools.map(t=>({name:t.name,description:t.description,parametersJsonSchema:t.parameters}))}],toolConfig:{functionCallingConfig:{mode:'AUTO'}}}:{})};
  const requestSignal=signal?AbortSignal.any([signal,AbortSignal.timeout(timeoutMs)]):AbortSignal.timeout(timeoutMs);
  let response;
  try{
   const r=await fetchImpl(url,{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':apiKey},redirect:'error',signal:requestSignal,body:JSON.stringify(body)});
   if(!r.ok)throw fail('gemini_http_'+r.status);
   response=await r.json();
  }catch(e){throw fail(signal?.aborted?'provider_aborted':/^gemini_http_[0-9]{3}$/.test(e?.code??'')?e.code:requestSignal.aborted?'provider_timeout':'provider_request_failed');}
  signal?.throwIfAborted();
  if(response?.promptFeedback?.blockReason)throw fail('provider_refused');
  const candidate=response?.candidates?.[0],content=candidate?.content;
  if(response?.candidates?.length!==1||candidate.finishReason!=='STOP'||content?.role!=='model'||!Array.isArray(content.parts))throw fail('provider_response_incomplete');
  const calls=[],wireCalls=[],texts=[],ids=new Set();
  for(const part of content.parts){
   if(part.functionCall){
    const f=part.functionCall,id=f.id??('gemini:'+history.length+':'+calls.length);
    if(!tools.some(t=>t.name===f.name)||!object(f.args)||typeof id!=='string'||!id||id.length>256||ids.has(id))throw fail('invalid_provider_tool_call');
    ids.add(id);wireCalls.push(structuredClone(f));calls.push({id,name:f.name,arguments:structuredClone(f.args)});
   }else if(part.thought===true){continue;}
   else if(typeof part.text==='string'){texts.push(part.text);}
   else throw fail('unsupported_provider_output');
  }
  const u=response.usageMetadata??{},usage={};
  if(Number.isFinite(u.promptTokenCount)&&u.promptTokenCount>=0)usage.inputTokens=u.promptTokenCount;
  if(Number.isFinite(u.candidatesTokenCount)&&u.candidatesTokenCount>=0)usage.outputTokens=u.candidatesTokenCount+(Number.isFinite(u.thoughtsTokenCount)&&u.thoughtsTokenCount>=0?u.thoughtsTokenCount:0);
  if(calls.length){const token=Object.freeze(Object.create(null));continuations.set(token,{binding,contents:structuredClone(contents),content:structuredClone(content),calls,wireCalls,historyLength:history.length,historyHash:hash(history)});return {toolCalls:calls,usage,continuation:token};}
  return {text:texts.join(''),usage};
 }
 return Object.freeze({generate});
}
