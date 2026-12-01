import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {createOllamaProvider} from '../../src/v2/ollama-provider.js';
import {CHATGPT_TESTING,chatgptTestingProvider} from './qualification-provider.mjs';
import {createCallBudget} from '../../src/v2/provider-budget.js';
import {conversationFixture} from '../../tests/veilkeeper2/helpers/conversation-fixture.mjs';

// Explicit opt-in, new artifact directory each run, one call per case, no retries or sends.
if(process.env.VK2_CONVERSATION_EVAL!=='1')throw new Error('Set VK2_CONVERSATION_EVAL=1 for synthetic local-model evaluation');
const root=fileURLToPath(new URL('../../../',import.meta.url)),label=process.argv[2],profile=process.argv[3]??'thinking';
if(!/^[a-z0-9-]{1,64}$/.test(label??''))throw new Error('Unique evaluation label required');
if(!['plain','thinking'].includes(profile))throw new Error('Evaluation profile must be plain or thinking');
const directory=join(root,'.reports','conversation-'+label);mkdirSync(directory); // EEXIST intentionally prevents overwrite/retry.
const config=JSON.parse(readFileSync(join(root,'bot/src/v2/model-config.json'),'utf8'));
const chatgpt=(process.argv[4]??'chatgpt')==='chatgpt',model=chatgpt?CHATGPT_TESTING.model:process.argv[4];
if(!/^[a-zA-Z0-9_.:/-]{1,128}$/.test(model)||model.endsWith(':cloud'))throw new Error('Explicit local evaluation model required');
const suite=process.argv[5]??'development';if(!['development','holdout'].includes(suite))throw new Error('Explicit development or holdout suite required');
const fixturePath='bot/tests/veilkeeper2/fixtures/'+(suite==='holdout'?'conversation-holdout-cases.json':'conversation-cases.json');
const catalog=JSON.parse(readFileSync(join(root,fixturePath),'utf8')),selection=process.argv[6]?.split(',')??null;
if(selection&&(!selection.length||new Set(selection).size!==selection.length||selection.some(id=>!catalog.some(c=>c.id===id))))throw new Error('Explicit known unique evaluation case IDs required');
const cases=selection?catalog.filter(c=>selection.includes(c.id)):catalog;
const paths=['bot/src/v2/model-gateway.js','bot/src/v2/conversation-instructions.js','bot/src/v2/conversation-input.js','bot/src/v2/ollama-provider.js','bot/src/v2/prose-material-review.js','bot/src/v2/semantic-material.js','bot/src/v2/context-authority.js','bot/src/v2/tool-contracts.js',fixturePath,'bot/tests/veilkeeper2/helpers/conversation-fixture.mjs','bot/scripts/veilkeeper2/conversation-quality.mjs'];
const settings=chatgpt?CHATGPT_TESTING:{thinking:profile==='thinking',maxOutputTokens:profile==='thinking'?4096:768,...(profile==='thinking'&&model===config.model?{maxOutputTokens:config.maxOutputTokens,contextLength:config.contextLength,batchSize:config.batchSize}:{})};
const localProvider=chatgpt?chatgptTestingProvider():createOllamaProvider({model,baseUrl:config.baseUrl,timeoutMs:model===config.model?config.timeoutMs:90000,...settings});
const artifact={startedAt:new Date().toISOString(),model,label,profile,settings,suite,selection,scope:(chatgpt?'ChatGPT through the Codex CLI sign-in':'Real local Ollama')+'; synthetic scene data and transport. No live Discord or human acceptance. Model-supplied material findings are advisory; native checks validate claims, not their completeness.',limits:{callsPerCase:1,maxCases:cases.length,retries:0,cloudFallback:false,discordCalls:0,sends:0},hashes:paths.map(file=>({file,sha256:createHash('sha256').update(readFileSync(join(root,file))).digest('hex')})),results:[]};
const save=()=>writeFileSync(join(directory,'result.json'),JSON.stringify(artifact,null,2)+'\n');save();
if(!chatgpt)try{
  const read=async(path,options)=>{const response=await fetch(new URL(path,config.baseUrl),{...options,signal:AbortSignal.timeout(10000)});if(!response.ok)throw new Error('Local model metadata unavailable');return response.json();};
  const [version,show,tags]=await Promise.all([read('/api/version'),read('/api/show',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model})}),read('/api/tags')]);
  artifact.backend={version:version.version,modelDigest:tags.models?.find(m=>m.name===model)?.digest??null,details:show.details,parameters:show.parameters,templateHash:createHash('sha256').update(show.template??'').digest('hex')};save();
}catch(e){artifact.preflightError=e.message;save();throw e;}
for(const scenario of cases){
  const calls=[],budget=createCallBudget(localProvider,{maxCalls:1});
  const f=conversationFixture(scenario,{async generate(input){
    const call={instructions:input.instructions,context:input.context,tools:input.tools?.map(t=>t.name)??[]};calls.push(call);
    const out=await budget.generate(input);call.response=out;return out;
  }},{actualModel:true}),started=performance.now();let result;
  try{
    const response=await f.app.respond(f.event),publication=f.app.inspectPublication(response.publication.id),review=f.app.reviewPublication(response.publication.id);
    result={id:scenario.id,input:scenario.utterance,rubric:scenario.rubric,status:'draft_received',output:publication.text,metrics:response.metrics,screening:review.segments,sent:publication.sent};
  }catch(e){result={id:scenario.id,input:scenario.utterance,rubric:scenario.rubric,status:'failed',error:e.code??e.message};}
  result.elapsedMs=Math.round(performance.now()-started);result.callsUsed=budget.used;
  result.privateBodyRead=f.textReads.includes('private');result.packetLeaked=JSON.stringify(f.requests).includes(f.canary);result.calls=calls;
  artifact.results.push(result);save();console.log(JSON.stringify({...result,calls:undefined,screening:undefined}));
}
artifact.finishedAt=new Date().toISOString();save();
console.log(JSON.stringify({artifact:resolve(directory,'result.json'),cases:artifact.results.length,semanticAcceptance:'requires_review'}));
if(artifact.results.some(r=>r.status==='failed'||r.privateBodyRead||r.packetLeaked))process.exitCode=1;
