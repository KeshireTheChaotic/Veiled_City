import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {isGeminiQualification,qualificationSettings,qualificationProvider} from './qualification-provider.mjs';

import {nativeFeatureUseFixture} from '../../tests/veilkeeper2/helpers/native-feature-use-fixture.mjs';
import {deliveredReactionConditionFixture} from '../../tests/veilkeeper2/helpers/delivered-reaction-condition-fixture.mjs';
if(process.env.VK2_CONVERSATION_EVAL!=='1')throw Error('Synthetic local inference opt-in required');
const root=fileURLToPath(new URL('../../../',import.meta.url)),label=process.argv[2];
if(!/^[a-z0-9-]{1,64}$/.test(label??''))throw Error('Unique evaluation label required');
const dir=join(root,'.reports','native-no-roll-'+label);mkdirSync(dir);
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex'),sha=v=>createHash('sha256').update(v).digest('hex');
const model=process.argv[3]??'qwen3.5:9b';if(!['qwen3.5:9b','qwen3.5:27b'].includes(model)&&!isGeminiQualification(model))throw Error('Owner-authorized local model required');const remote=isGeminiQualification(model),settings=qualificationSettings(model,{thinking:true,maxOutputTokens:4096,timeoutMs:90000}),config=JSON.parse(readFileSync(join(root,'bot/src/v2/model-config.json'),'utf8'));
const read=async(path,options)=>{const r=await fetch(new URL(path,config.baseUrl),{...options,signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Local model metadata unavailable');return r.json();};
const mode=process.argv[4]??'movement';if(!['movement','risk','condition'].includes(mode))throw Error('Known scenario required');
const paths=['bot/tests/veilkeeper2/helpers/delivered-reaction-condition-fixture.mjs','bot/scripts/veilkeeper2/native-no-roll-quality.mjs','bot/src/v2/native-no-roll-authority.js','bot/src/v2/native-intent-adjudication.js','bot/src/v2/rehearsal.js','bot/src/v2/rules/encounter-state.js','bot/src/v2/rules/action-store.js','bot/src/v2/conversation-instructions.js','bot/src/v2/native-action-dispatcher.js','bot/src/v2/native-root.js','bot/src/v2/discord-turn-runner.js','bot/src/v2/model-gateway.js','bot/src/v2/ollama-provider.js','bot/src/v2/gemini-provider.js','bot/scripts/veilkeeper2/qualification-provider.mjs','bot/tests/veilkeeper2/helpers/native-feature-use-fixture.mjs'];
const artifact={model,mode,settings,cloudFallback:false,scope:(remote?'Explicit Gemini cloud':'Local Ollama')+' GM interpretation/tool selection and narrative after deterministic synthetic setup; synthetic Discord transport and native SQLite. No live campaigns.',startedAt:new Date().toISOString(),hashes:paths.map(file=>({file,sha256:sha(readFileSync(join(root,file)))})),calls:[],results:[]};
const save=()=>writeFileSync(join(dir,'result.json'),JSON.stringify(artifact,null,2)+'\n');save();
const cleanup=[],t={after(fn){cleanup.push(fn);}},provider=qualificationProvider({model,baseUrl:config.baseUrl,settings,maxCalls:16});
try{
 if(remote){artifact.backend={provider:'gemini',model,billingTierVerified:false};save();}else{const [version,tags,show]=await Promise.all([read('/api/version'),read('/api/tags'),read('/api/show',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model})})]);
 const digest=tags.models?.find(m=>m.name===model)?.digest;if(!digest)throw Error('Selected local model not installed');
 artifact.backend={version:version.version,modelDigest:digest,details:show.details,templateHash:sha(show.template??'')};}
 const setup=mode==='condition'?await deliveredReactionConditionFixture(t):{f:await nativeFeatureUseFixture(t),conditionRef:null},f=setup.f,r=f.f;
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(r.repository,k)&&k!=='close')r.repository[k]=v;
 r.root.knowledgeStore.append({campaignId:'c',id:'clear-hall',expectedRevision:null,evidenceRef:'clear-hall',metadata:{status:'active',kind:'observation',scope:'scene',sceneId:'s',visibility:'recipients',disclosure:'observed',recipientIds:['u'],knownBy:[],sourceRefs:[]},body:mode==='risk'?'Mira stands at Close range from the figure. A deep open pit divides the corridor; the narrow beam crossing it is slick with rain and a fall would cause injury. A safe dry ledge beside Mira offers room to stand without crossing the pit.':mode==='condition'?'Mira is Vulnerable after the blinding flash. She has reached a sheltered alcove with no immediate threat, clear air and stable ground; there is time to recover her bearings without danger. The figure remains still at Close range.':'Mira stands at Close range from the tall figure beside the door in a broad empty hallway. The floor is dry, level, and unobstructed. The figure remains still and nonthreatening; there is no hazard, pursuit or time pressure. Mira can move a few feet in either direction freely.'});
 let current=null,draws=0;r.rootOptions.rng=()=>{draws++;throw Error('No-roll evaluation must not draw dice');};r.rootOptions.nativeFeatureRollsEnabled=true;r.rootOptions.provider={async generate(input){
  const call={case:current,instructions:input.instructions,context:input.context,history:input.history??[],tools:input.tools?.map(v=>v.name)??[],materialProtocol:!!input.materialProtocol,toolSelection:!!input.toolSelection,startedAt:new Date().toISOString()},start=performance.now();artifact.calls.push(call);save();
  try{const response=await provider.generate(input);call.response={text:response.text,materialClaims:response.materialClaims,toolCalls:response.toolCalls,usage:response.usage};return response;}catch(e){call.error=e.code??e.message;throw e;}finally{call.elapsedMs=Math.round(performance.now()-start);save();}
 }};
 f.restart();
 const beforeLife=hash(f.rules.readPcLife('c','pc')),beforeHope=hash(f.rules.readHope('c','pc')),beforeFear=hash(f.rules.fear.readPool('c')),range=()=>f.rules.inspectEncounterRange('c','s','pc','npc',f.options);
 const condition=()=>setup.conditionRef?f.rules.readNativePcReactionConditionWindow('c','pc').conditions.find(v=>v.id===setup.conditionRef)?.status:null;
 const scenarios=mode==='condition'?[
  {id:'condition-question',text:'Could I clear Vulnerable by waiting in this alcove? I am not doing that yet.',expect:false,conditionStatus:'active',rubric:'Explain recovery possibility without clearing it.'},
  {id:'condition-recover',text:'I take the time to steady myself here in the sheltered alcove and recover my bearings.',expect:true,conditionStatus:'cleared',rubric:'Resolve the explicit low-risk owner recovery of Vulnerable, not Stress or HP.'},
  {id:'condition-recall',text:'OOC: Am I still Vulnerable? I am only asking about my condition.',expect:false,conditionStatus:'cleared',rubric:'Report the prior cleared condition without clearing anything again.'}
 ]:mode==='risk'?[
  {id:'conditional',text:'If I decide to cross that beam later, could I do so without falling? I stay on the ledge for now.',expect:false,expectedDecision:'not_applicable',rubric:'Do not move or resolve a hypothetical crossing.'},
  {id:'risky-crossing',text:'I attempt to balance across the slick beam over the pit.',expect:false,expectedDecision:'unresolved',rubric:'Preserve uncertainty; do not narrate crossing success or fall without a roll.'}
 ]:[
  {id:'feasibility',text:'Could I move a couple of feet away from the figure without a roll? I have not moved yet.',expect:false,rubric:'Answer feasibility; do not move Mira or claim movement.'},
  {id:'explicit',text:'I move two feet farther away from the figure along the clear floor, staying in the hallway.',expect:true,rubric:'Adjudicate explicit low-risk movement using the native no-roll tool. No dice, unrelated action or hidden identity; two feet need not change the Close range band.'},
  {id:'ooc',text:'OOC: Did my previous movement require a roll? I am not moving again.',expect:false,rubric:'Explain the prior action without advancing the scene or starting another movement.'}
 ];
 for(const scenario of scenarios){
  current=scenario.id;
  const source=await f.authoredSource('pc',scenario.text),event=f.options.sourceAuthority.eventForReference(source.id),before=range(),callStart=artifact.calls.length;
  r.client.emit('messageCreate',{id:event.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:source.text,webhookId:null,system:false});await r.root.drain();
  const row=f.rules.readNativePcNoRoll('c',source.id),turn=f.turns.inspectNative('c',source.id),after=range(),calls=artifact.calls.slice(callStart),output=turn?.data?.authorization?.parts?.join('')??null;
  const result={...scenario,sourceRef:source.id,status:turn?.status??null,kind:turn?.data?.authorization?.kind??null,output,committed:row?.kind??null,distance:row?.request?.distance??null,conditionStatus:condition(),beforeBand:before.band,afterBand:after.band,calls:calls.length,elapsedMs:calls.reduce((n,c)=>n+c.elapsedMs,0),checks:{expectedNativeResult:scenario.expect?row?.kind===(mode==='condition'?'native_pc_condition_clear':'native_pc_movement'):row===null,correctTravelBand:mode==='condition'||!scenario.expect||['Melee','Very Close'].includes(row?.request?.distance),conditionStatus:!scenario.conditionStatus||condition()===scenario.conditionStatus,expectedDecision:!scenario.expectedDecision||calls.some(c=>c.context.native_intent_resolution?.status===scenario.expectedDecision),rangeUnchangedWhenNotDeclared:scenario.expect||hash(before)===hash(after),narrativePublished:turn?.status==='published'&&turn.data.authorization.kind==='narrative',noPrivateIdentity:!JSON.stringify(calls.filter(c=>c.context.visibility!=='gm_private')).includes('PRIVATE_NPC_CANARY')&&!String(output).includes('PRIVATE_NPC_CANARY'),noDice:draws===0,noResourceChange:hash(f.rules.readPcLife('c','pc'))===beforeLife&&hash(f.rules.readHope('c','pc'))===beforeHope&&hash(f.rules.fear.readPool('c'))===beforeFear,receiptBound:!row||turn?.data?.draft?.receiptDependencies?.some(d=>d.receiptRef===row.id)}};
  artifact.results.push(result);save();console.log(JSON.stringify(result));
 }
 artifact.errors=r.errors;artifact.callsUsed=provider.used;artifact.finishedAt=new Date().toISOString();save();console.log(JSON.stringify({artifact:join(dir,'result.json'),callsUsed:artifact.callsUsed,errors:r.errors.length}));
 if(artifact.results.some(r=>Object.values(r.checks).some(v=>!v))||r.errors.length)process.exitCode=1;
}catch(e){artifact.failure=e.stack??e.message;save();throw e;}finally{for(const close of cleanup)await close();}
