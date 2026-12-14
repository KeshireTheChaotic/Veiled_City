import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createProviderFromEnv} from '../../src/v2/native-start.js';
import {createChatGptOAuthClient} from '../../src/v2/chatgpt-oauth-client.js';
const input={instructions:'Synthetic GM test.',context:{utterance:'Synthetic message.'}};
const response=()=>new Response('data: '+JSON.stringify({type:'response.completed',response:{status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'The clerk waits.'}]}]}})+'\n');
function fixture(t){const dir=mkdtempSync(join(tmpdir(),'vk2-chatgpt-default-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const authFile=join(dir,'auth.json');writeFileSync(authFile,JSON.stringify({auth_mode:'chatgpt',tokens:{access_token:'synthetic-token',account_id:'synthetic-account'}}));return authFile;}
test('unset provider selects Codex OAuth and the approved model profile without local or API-key configuration',async t=>{const authFile=fixture(t),requests=[];const p=await createProviderFromEnv({VK2_MAX_TURNS:'1',OLLAMA_HOST:'http://unavailable.invalid',OPENAI_API_KEY:'unused',AI_AUTH_MODE:'api_key'},{createChatGptClient:()=>createChatGptOAuthClient({authFile,fetchImpl:async(url,o)=>{requests.push({url,body:JSON.parse(o.body),auth:o.headers.Authorization});return response();}})});assert.equal(p.remaining,1);assert.equal((await p.generate(input)).text,'The clerk waits.');assert.equal(requests.length,1);assert.equal(requests[0].url,'https://chatgpt.com/backend-api/codex/responses');assert.equal(requests[0].auth,'Bearer synthetic-token');assert.equal(requests[0].body.model,'gpt-6.3-astra');assert.equal(requests[0].body.max_output_tokens,4096);assert.deepEqual(requests[0].body.reasoning,{effort:'medium'});assert.equal(requests[0].body.store,false);assert.equal(p.remaining,0);await assert.rejects(p.generate(input),/budget/);assert.equal(requests.length,1);});
test('qualification shares the native Astra profile and respects labelled comparisons',async t=>{
  for(const key of ['VK2_CHATGPT_MODEL','VK2_CHATGPT_EFFORT']){
    const saved=process.env[key];
    t.after(()=>{if(saved===undefined)delete process.env[key];else process.env[key]=saved;});
    delete process.env[key];
  }
  const defaults=await import('../../scripts/veilkeeper2/qualification-provider.mjs?default');
  const expected={backend:'chatgpt_oauth',model:'gpt-6.3-astra',reasoningEffort:'medium',maxOutputTokens:4096,timeoutMs:120000};
  assert.deepEqual(defaults.qualificationSettings('chatgpt'),expected);
  process.env.VK2_CHATGPT_MODEL='comparison-fixture';
  process.env.VK2_CHATGPT_EFFORT='low';
  const comparison=await import('../../scripts/veilkeeper2/qualification-provider.mjs?comparison');
  assert.deepEqual(comparison.CHATGPT_TESTING,{...expected,model:'comparison-fixture',reasoningEffort:'low'});
});
test('explicit ChatGPT OAuth honors model and effort overrides and uses the 25-call default',async()=>{const bodies=[];const p=await createProviderFromEnv({VK2_PROVIDER:'chatgpt',VK2_CHATGPT_MODEL:'model-fixture',VK2_CHATGPT_EFFORT:'high'},{createChatGptClient:()=>({responses:{create:async(b,o)=>{bodies.push({b,o});return {status:'completed',output:[]};}}})});assert.equal(p.remaining,25);await p.generate({...input,thinking:false});assert.equal(bodies[0].b.model,'model-fixture');assert.equal(bodies[0].b.reasoning.effort,'low');assert.equal(bodies[0].o.timeout,120000);assert.equal(bodies[0].o.maxRetries,0);assert.equal(p.remaining,24);});
test('default native ChatGPT admits 25 attempts and refuses the next before dispatch',async()=>{
  let calls=0;
  const provider=await createProviderFromEnv({},{createChatGptClient:()=>({responses:{async create(){
    calls++;
    if(calls===1)throw Error('synthetic failure');
    return {status:'completed',output:[]};
  }}})});
  assert.equal(provider.remaining,25);
  await assert.rejects(provider.generate(input),/provider_request_failed/);
  assert.equal(provider.remaining,24);
  for(let n=0;n<24;n++)await provider.generate(input);
  assert.equal(provider.used,25);
  assert.equal(provider.remaining,0);
  await assert.rejects(provider.generate(input),/budget/);
  assert.equal(calls,25);
});
test('missing sign-in and rejected remote responses never fall back to a local provider',async t=>{const file=fixture(t);let calls=0;const p=await createProviderFromEnv({},{createChatGptClient:()=>createChatGptOAuthClient({authFile:file+'.missing',fetchImpl:async()=>{calls++;throw Error('unexpected request');}})});await assert.rejects(p.generate(input),/provider_request_failed/);assert.equal(calls,0);const q=await createProviderFromEnv({},{createChatGptClient:()=>createChatGptOAuthClient({authFile:file,fetchImpl:async()=>{calls++;return new Response('',{status:401});}})});await assert.rejects(q.generate(input),/provider_request_failed/);assert.equal(calls,1);await assert.rejects(createProviderFromEnv({VK2_CONTINUOUS_LOCAL:'1'}),/restricted to local/);await assert.rejects(createProviderFromEnv({VK2_MAX_TURNS:'101'}),/1-100/);});
test('explicit Ollama remains optional and does not construct the OAuth client',async()=>{const p=await createProviderFromEnv({VK2_PROVIDER:'ollama',VK2_MAX_TURNS:'1'},{createChatGptClient:()=>{throw Error('unexpected OAuth construction');}});assert.equal(p.remaining,1);});
