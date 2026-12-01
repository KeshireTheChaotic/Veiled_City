import {readFileSync} from 'node:fs';
import {createGeminiProvider} from '../../src/v2/gemini-provider.js';
import {createOllamaProvider} from '../../src/v2/ollama-provider.js';
import {createCallBudget} from '../../src/v2/provider-budget.js';
import {createOpenAIResponsesProvider} from '../../src/v2/openai-provider.js';
import {createChatGptOAuthClient} from '../../src/v2/chatgpt-oauth-client.js';
import {performance} from 'node:perf_hooks';
export const isGeminiQualification=model=>model==='gemini-3.5-flash-lite'||model==='gemini-3.8-flash';
export const isChatgptTesting=model=>model==='chatgpt';
export function qualificationSettings(model,local){
 if(isChatgptTesting(model))return CHATGPT_TESTING;
 const config=JSON.parse(readFileSync(new URL('../../src/v2/model-config.json',import.meta.url),'utf8'));
 if(model===config.model&&local.thinking)return {...local,maxOutputTokens:config.maxOutputTokens,contextLength:config.contextLength,batchSize:config.batchSize,timeoutMs:config.timeoutMs};
 if(['veilkeeper-gemma26:iq3m-native','veilkeeper-qwen9:q8-native'].includes(model))return {...local,maxOutputTokens:4096,contextLength:16384,batchSize:512,timeoutMs:120000};
 if(!isGeminiQualification(model))throw Error('Only owner-selected local finalists are qualified for native inference tests');
 if(process.env.VK2_QUALIFICATION_BACKEND!=='gemini'||process.env.VK2_CONVERSATION_EVAL!=='1')throw Error('Explicit synthetic Gemini qualification authorization required');
 return {thinkingLevel:'LOW',maxOutputTokens:4096,timeoutMs:60000};
}
export function qualificationProvider({model,baseUrl,settings,maxCalls}){
  if(isChatgptTesting(model))return createCallBudget(chatgptTestingProvider(),{maxCalls});
  if(!isGeminiQualification(model))return createCallBudget(createOllamaProvider({model,baseUrl,...settings}),{maxCalls});
 const limit=Number(process.env.VK2_MAX_TURNS??maxCalls);
 if(!Number.isSafeInteger(limit)||limit<1||limit>maxCalls)throw Error('Invalid remote fixture request budget');
 const remote=createCallBudget(createGeminiProvider({model,apiKey:process.env.GEMINI_API_KEY,...settings}),{maxCalls:limit});
 let stop=null;
 return Object.freeze({get used(){return remote.used;},get remaining(){return remote.remaining;},async generate(input){
  if(stop)throw Object.assign(new Error('Gemini qualification held after '+stop),{code:stop});
  try{return await remote.generate(input);}catch(e){if(['gemini_http_401','gemini_http_403','gemini_http_404','gemini_http_429'].includes(e.code))stop=e.code;throw e;}
 }});
}

// Owner direction 2026-12-01: inference testing uses ChatGPT through the
// Codex CLI sign-in. The model and effort default to the Codex configuration
// and may be overridden for a labelled comparison. Tokens are never recorded.
export const CHATGPT_TESTING=Object.freeze({backend:'chatgpt_oauth',model:process.env.VK2_CHATGPT_MODEL??'gpt-6.2-sol',reasoningEffort:process.env.VK2_CHATGPT_EFFORT??'medium',maxOutputTokens:4096,timeoutMs:120000});
export function chatgptTestingProvider(){
 const {model,reasoningEffort,maxOutputTokens,timeoutMs}=CHATGPT_TESTING;
 return createOpenAIResponsesProvider({client:createChatGptOAuthClient(),model,reasoningEffort,maxOutputTokens,timeoutMs});
}
// Records each call's purpose, timing, usage and returned text or tool calls.
export function recordedTestingProvider(calls,save=()=>{}){
 const provider=chatgptTestingProvider();
 return Object.freeze({async generate(input){
  const call={purpose:input.context?.purpose??'narration',thinkingOverride:input.thinking??null,...(Array.isArray(input.context?.options)?{options:structuredClone(input.context.options)}:{}),startedAt:new Date().toISOString()},started=performance.now();calls.push(call);save();
  try{const r=await provider.generate(input);call.response={text:r.text??null,toolCalls:r.toolCalls??null};call.usage=r.usage;return r;}
  catch(e){call.error=e.code??e.message;throw e;}
  finally{call.elapsedMs=Math.round(performance.now()-started);save();}
 }});
}
