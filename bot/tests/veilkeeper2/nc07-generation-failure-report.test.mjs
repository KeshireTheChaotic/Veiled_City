import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
import {createCallBudget} from '../../src/v2/provider-budget.js';
import {nativeNarrationFailureNotice} from '../../src/v2/conversation-instructions.js';
// Live run nc07-cc-live-07, turn 5: the narration call failed (likely the 10-call budget) and the
// runner published the fixed notice without reporting why. It now reports a fixed category only, through
// the operator's onGenerationFailure (native-start wires it to onError); the notice itself is not an error.
const declaration='I uncork the little red healing draught from my satchel and drink it.';
const canary='PRIVATE_PROMPT_CANARY';
const cases=[
 ['call_budget_exhausted',null],
 ['generation_failed',new Error('Inference call budget of 1 exhausted '+canary,{cause:new Error(canary)})],
 ['deadline',Object.assign(new Error(canary+' '+declaration),{name:'TimeoutError'})],
 ['deadline',Object.assign(new Error(canary),{name:'AbortError'})],
 ['invalid_model_output',new SyntaxError(canary+' '+declaration)]
];
for(const [category,failure] of cases)test((failure?.name??'Call budget')+' is reported as '+category+' with no provider text',async t=>{
 const f=await nativeFeatureUseFixture(t,{deferEncounter:true}),root=f.f;
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const source=await f.authoredSource('pc',declaration),event=f.options.sourceAuthority.eventForReference(source.id);
 const purposes=[];
 const inner={async generate(p){
  purposes.push(p.context.purpose??'narration');
  if(p.context.purpose==='native_intent_adjudication')return {text:JSON.stringify({decision:'none',option:null,declaration:null,distance:null,bands:[]})};
  if(failure)throw failure;
  return {text:'{}'};
 }};
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.provider=failure?inner:createCallBudget(inner,{maxCalls:1});
 const reported=[];root.rootOptions.onGenerationFailure=(error,context)=>reported.push({error,context});
 f.restart();root.errors.length=0;const sent=root.sent.length;
 root.client.emit('messageCreate',{id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:declaration,webhookId:null,system:false});
 await root.root.drain();
 assert.equal(purposes[0],'native_intent_adjudication');
 assert.equal(root.sent.at(-1).content,nativeNarrationFailureNotice);assert.equal(root.sent.length,sent+1);
 assert.deepEqual(reported.map(({error,context})=>[error.message,error.category,context]),
  [['Native generation failed: '+category,category,{stage:'native_generation'}]]);
 assert.equal(root.errors.filter(e=>e.stage==='native_generation').length,0);
 // Error messages, stacks and causes are non-enumerable.
 for(const error of [...reported.map(r=>r.error),...root.errors]){
  assert.doesNotMatch([error.message,error.stack,error.cause,JSON.stringify(error)].join('\n'),/PRIVATE_PROMPT_CANARY|healing draught/);
 }
 assert.doesNotMatch(JSON.stringify(root.sent.at(-1)),/PRIVATE_PROMPT_CANARY|healing draught/);
});
