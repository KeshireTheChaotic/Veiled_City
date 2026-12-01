import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createChatGptOAuthClient} from '../../src/v2/chatgpt-oauth-client.js';
import {createOpenAIResponsesProvider} from '../../src/v2/openai-provider.js';

const TOKEN='test-access-token-not-real';
function authFile(t,data={auth_mode:'chatgpt',tokens:{access_token:TOKEN,account_id:'acct'}}){
 const dir=mkdtempSync(join(tmpdir(),'vk2-chatgpt-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const file=join(dir,'auth.json');writeFileSync(file,JSON.stringify(data));return file;
}
const sse=response=>['event: response.created','data: {"type":"response.created"}','','event: response.completed','data: '+JSON.stringify({type:'response.completed',response}),''].join('\n');
const completed=text=>({status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text}]}],usage:{input_tokens:3,output_tokens:2}});

test('client streams one request with the sign-in headers and returns the completed response',async t=>{
 const seen=[];const client=createChatGptOAuthClient({authFile:authFile(t),fetchImpl:async(url,o)=>{seen.push({url,o});return new Response(sse(completed('{"move":"pass"}')),{status:200});}});
 const r=await client.responses.create({model:'m',input:[]},{timeout:1000});
 assert.equal(r.output[0].content[0].text,'{"move":"pass"}');
 assert.equal(seen.length,1);assert.equal(seen[0].url,'https://chatgpt.com/backend-api/codex/responses');
 assert.equal(seen[0].o.headers.Authorization,'Bearer '+TOKEN);assert.equal(seen[0].o.headers['chatgpt-account-id'],'acct');
 assert.equal(JSON.parse(seen[0].o.body).stream,true);
});
test('missing sign-in, rejected sign-in and incomplete streams fail with codes that never contain the token',async t=>{
 const none=createChatGptOAuthClient({authFile:join(tmpdir(),'vk2-missing-auth.json'),fetchImpl:async()=>{throw Error('must not send');}});
 await assert.rejects(none.responses.create({}),{code:'chatgpt_auth_unavailable'});
 const apiKey=createChatGptOAuthClient({authFile:authFile(t,{auth_mode:'apikey',tokens:{}}),fetchImpl:async()=>{throw Error('must not send');}});
 await assert.rejects(apiKey.responses.create({}),{code:'chatgpt_auth_unavailable'});
 for(const [status,body,code] of [[401,'',"chatgpt_auth_rejected"],[500,'',"chatgpt_http_500"],[200,'data: {"type":"response.created"}\n',"chatgpt_response_incomplete"],[200,'data: {"type":"response.failed"}\n',"chatgpt_response_failed"]]){
  const c=createChatGptOAuthClient({authFile:authFile(t),fetchImpl:async()=>new Response(body,{status})});
  await assert.rejects(c.responses.create({}),e=>e.code===code&&!e.message.includes(TOKEN));
 }
});
test('provider applies native grammars strictly, wraps a choice root and lowers reasoning for a thinking:false rewrite',async t=>{
 const bodies=[];const client={responses:{create:async b=>{bodies.push(b);return completed(b.text?.format?.schema?.required?.[0]==='result'?'{"result":{"decision":"unresolved"}}':'{"move":"pass"}');}}};
 const p=createOpenAIResponsesProvider({client,model:'m',maxOutputTokens:4096,timeoutMs:120000,reasoningEffort:'medium'});
 await p.generate({instructions:'x',context:{visibility:'gm_private',purpose:'npc_spotlight',options:['pass','move:npc:Far']}});
 const f=bodies[0].text.format;assert.equal(f.type,'json_schema');assert.equal(f.strict,true);assert.deepEqual(f.schema.properties.move.enum,['pass','move:npc:Far']);
 assert.deepEqual(bodies[0].reasoning,{effort:'medium'});
 await p.generate({instructions:'x',context:{purpose:'post_roll_consequence'},materialProtocol:true,thinking:false});
 assert.equal(bodies[1].text.format.name,'gm_narrative');assert.deepEqual(bodies[1].reasoning,{effort:'low'});
 assert.equal((await p.generate({instructions:'x',context:{purpose:'native_interrupted_action_adjudication'}})).text,'{"decision":"unresolved"}','the wrapper is removed before the game sees the answer');
 assert.deepEqual(bodies[2].text.format.schema.required,['result'],'a choice-of-shapes root is wrapped in one field');assert.equal(bodies[2].text.format.strict,true);
 assert.throws(()=>createOpenAIResponsesProvider({client,model:'m',reasoningEffort:'max'}),TypeError);
});
