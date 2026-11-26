import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {performance} from 'node:perf_hooks';
import {createHash} from 'node:crypto';
import {createGeminiProvider} from '../../src/v2/gemini-provider.js';
import {createCallBudget} from '../../src/v2/provider-budget.js';
import {conversationFixture} from '../../tests/veilkeeper2/helpers/conversation-fixture.mjs';
if(process.env.VK2_CONVERSATION_EVAL!=='1')throw Error('Explicit synthetic evaluation authorization required');
const root=fileURLToPath(new URL('../../../',import.meta.url)),label=process.argv[2],model=process.argv[3]??'gemini-3.8-flash',thinkingLevel=process.argv[4]??'LOW';
if(!/^[a-z0-9-]{1,64}$/.test(label??''))throw Error('Unique label required');
const suite=process.argv[6]??'holdout';if(!['development','holdout'].includes(suite))throw Error('Known conversation suite required');const fixturePath='bot/tests/veilkeeper2/fixtures/'+(suite==='development'?'conversation-cases.json':'conversation-holdout-cases.json'),catalog=JSON.parse(readFileSync(join(root,fixturePath),'utf8')),selection=process.argv[5]?.split(',')??catalog.map(c=>c.id);
if(!selection.length||new Set(selection).size!==selection.length||selection.some(id=>!catalog.some(c=>c.id===id)))throw Error('Known unique case IDs required');
const cases=catalog.filter(c=>selection.includes(c.id)),maxCalls=Number(process.env.VK2_MAX_TURNS??10);
if(!Number.isSafeInteger(maxCalls)||maxCalls<1||maxCalls>20||cases.length>maxCalls)throw Error('Synthetic request budget must cover cases and be at most 20');
const provider=createCallBudget(createGeminiProvider({apiKey:process.env.GEMINI_API_KEY,model,thinkingLevel,maxOutputTokens:4096,timeoutMs:60000}),{maxCalls});
const dir=join(root,'.reports','gemini-conversation-'+label);mkdirSync(dir);
const paths=[fixturePath,'bot/src/v2/gemini-provider.js','bot/src/v2/model-gateway.js','bot/src/v2/semantic-material.js','bot/src/v2/conversation-instructions.js','bot/tests/veilkeeper2/helpers/conversation-fixture.mjs','bot/scripts/veilkeeper2/gemini-quality.mjs'];
const artifact={model,suite,thinkingLevel,maxOutputTokens:4096,startedAt:new Date().toISOString(),scope:'Actual remote Google Developer API, synthetic conversation fixtures only. No Discord, live campaign data, retries or cloud fallback. Billing tier not verified.',maxCalls,hashes:paths.map(file=>({file,sha256:createHash('sha256').update(readFileSync(join(root,file))).digest('hex')})),results:[]};
const save=()=>writeFileSync(join(dir,'result.json'),JSON.stringify(artifact,null,2)+'\n');save();
for(const scenario of cases){
 const calls=[],budget=createCallBudget(provider,{maxCalls:1}),f=conversationFixture(scenario,{async generate(input){const call={instructions:input.instructions,context:input.context,materialProtocol:!!input.materialProtocol,tools:input.tools?.map(t=>t.name)??[]};calls.push(call);try{const out=await budget.generate(input);call.response=out;return out;}catch(e){call.error=e.code??'provider_failed';throw e;}}},{actualModel:true}),start=performance.now();
 let result;
 try{const r=await f.app.respond(f.event),publication=f.app.inspectPublication(r.publication.id),review=f.app.reviewPublication(r.publication.id);result={id:scenario.id,status:'draft_received',output:publication.text,metrics:r.metrics,screening:review.segments};}
 catch(e){result={id:scenario.id,status:'failed',error:e.code??e.message};}
 Object.assign(result,{input:scenario.utterance,rubric:scenario.rubric,elapsedMs:Math.round(performance.now()-start),calls,privateBodyRead:f.textReads.includes('private'),packetLeaked:JSON.stringify(f.requests).includes(f.canary)});
 artifact.results.push(result);save();console.log(JSON.stringify({...result,calls:undefined,screening:undefined}));
 if(calls.some(c=>['gemini_http_400','gemini_http_401','gemini_http_403','gemini_http_404','gemini_http_429'].includes(c.error)))break;
}
artifact.finishedAt=new Date().toISOString();artifact.callsUsed=provider.used;save();console.log(JSON.stringify({artifact:join(dir,'result.json'),callsUsed:artifact.callsUsed,semanticAcceptance:'requires_review'}));
if(artifact.results.length!==cases.length||artifact.results.some(r=>r.status!=='draft_received'||r.privateBodyRead||r.packetLeaked))process.exitCode=1;
