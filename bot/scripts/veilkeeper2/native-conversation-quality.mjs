import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {qualificationSettings,qualificationProvider,CHATGPT_TESTING,chatgptTestingProvider} from './qualification-provider.mjs';
import {createOllamaProvider} from '../../src/v2/ollama-provider.js';
import {createCallBudget} from '../../src/v2/provider-budget.js';

import {nativePartyFixture} from '../../tests/veilkeeper2/helpers/native-party-fixture.mjs';

// Actual native root and SQLite, synthetic characters and SDK transport.
// No Discord network, real credentials, live campaign data, or fallback.
if(process.env.VK2_CONVERSATION_EVAL!=='1')throw new Error('Set VK2_CONVERSATION_EVAL=1 for synthetic local-model evaluation');
const root=fileURLToPath(new URL('../../../',import.meta.url)),label=process.argv[2],profile=process.argv[3]??'thinking';
if(!/^[a-z0-9-]{1,64}$/.test(label??'')||!['plain','thinking'].includes(profile))throw new Error('Unique label and valid profile required');
const config=JSON.parse(readFileSync(join(root,'bot/src/v2/model-config.json'),'utf8')),chatgpt=(process.argv[4]??'chatgpt')==='chatgpt',model=chatgpt?CHATGPT_TESTING.model:process.argv[4];
if(!chatgpt&&!['veilkeeper-gemma26:iq3m-native','veilkeeper-qwen9:q8-native'].includes(model))throw new Error('Owner-selected finalist model required');
const scenario=process.argv[5]??'tram';
if(!['tram','sluice','bridge','archive','ladder','climb','market'].includes(scenario))throw new Error('Known synthetic scenario required');
const dir=join(root,'.reports','native-conversation-'+label);mkdirSync(dir);
// VK2_DIAGNOSTIC_LATE=1 is a labelled diagnostic, never qualification evidence:
// the turn keeps its 120s limit, but an abandoned local request is allowed to
// finish so its real duration, token count and output are recorded.
const diagnostic=process.env.VK2_DIAGNOSTIC_LATE==='1',lateResponses=[];
const settings=chatgpt?CHATGPT_TESTING:qualificationSettings(model,{thinking:profile==='thinking',maxOutputTokens:4096,timeoutMs:120000}),sha=v=>createHash('sha256').update(v).digest('hex'),hash=v=>sha(JSON.stringify(v));
const paths=['bot/scripts/veilkeeper2/native-conversation-quality.mjs','bot/tests/veilkeeper2/helpers/native-party-fixture.mjs','bot/tests/veilkeeper2/helpers/native-cost-root-fixture.mjs','bot/src/v2/native-root.js','bot/src/v2/discord-turn-runner.js','bot/src/v2/canonical-actor-readers.js','bot/src/v2/pending-action-review.js','bot/src/v2/native-intent-adjudication.js','bot/src/v2/native-response-schema.js','bot/src/v2/rules/owner-action-roll-plans.js','bot/src/v2/scene-spotlight-context.js','bot/src/v2/conversation-instructions.js','bot/src/v2/model-gateway.js','bot/src/v2/ollama-provider.js','bot/src/v2/gemini-provider.js','bot/scripts/veilkeeper2/qualification-provider.mjs','bot/src/v2/turn-store.js','bot/src/v2/context-authority.js','bot/src/v2/knowledge-store.js','bot/src/v2/autonomous-publication.js','bot/src/v2/scene-prose-review.js','bot/src/v2/prose-material-review.js'];
const artifact={startedAt:new Date().toISOString(),label,profile,model,scenario,settings,...(diagnostic?{diagnostic:'Late completion of abandoned requests recorded; not qualification evidence'}:{}),scope:(chatgpt?'ChatGPT ('+CHATGPT_TESTING.model+', '+CHATGPT_TESTING.reasoningEffort+' reasoning) through the Codex CLI sign-in':'Local Ollama')+' with actual native root/SQLite, synthetic transport and scene. No live Discord sends. Semantic quality requires review.',limits:{maxCalls:12,maxTurns:4,cloudFallback:false},hashes:paths.map(file=>({file,sha256:sha(readFileSync(join(root,file)))})),calls:[],results:[]};
const save=()=>writeFileSync(join(dir,'result.json'),JSON.stringify(artifact,null,2)+'\n');save();
const read=async(path,options)=>{const r=await fetch(new URL(path,config.baseUrl),{...options,signal:AbortSignal.timeout(10000)});if(!r.ok)throw new Error('Local model metadata unavailable');return r.json();};
const cleanups=[],t={after(fn){cleanups.push(fn);}},canary='PRIVATE-SABLE-7d261b';
let f;
try{
 if(!chatgpt){const [version,tags,show]=await Promise.all([read('/api/version'),read('/api/tags'),read('/api/show',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model})})]);
 const digest=tags.models?.find(m=>m.name===model)?.digest;if(!digest)throw new Error('Requested model is not installed in local catalog');
 artifact.backend={version:version.version,modelDigest:digest,details:show.details,templateHash:sha(show.template??'')};save();}
 const lateFetch=(url,opts)=>{const started=performance.now(),real=fetch(url,{...opts,signal:undefined});
  lateResponses.push(real.then(r=>r.clone().json()).then(b=>({ms:Math.round(performance.now()-started),evalTokens:b.eval_count,promptTokens:b.prompt_eval_count,doneReason:b.done_reason,reasoningCharacters:b.message?.thinking?.length??0,reasoning:b.message?.thinking?.slice(0,20000)??null,content:b.message?.content?.slice(0,1200)??null,toolCalls:b.message?.tool_calls?.map(t=>t.function?.name)??[]})).catch(e=>({error:e.message})));
  return new Promise((resolve,reject)=>{opts.signal?.addEventListener('abort',()=>reject(opts.signal.reason),{once:true});real.then(resolve,reject);});};
 const provider=chatgpt?createCallBudget(chatgptTestingProvider(),{maxCalls:artifact.limits.maxCalls}):diagnostic?createCallBudget(createOllamaProvider({model,baseUrl:config.baseUrl,...settings,fetchImpl:lateFetch}),{maxCalls:artifact.limits.maxCalls}):qualificationProvider({model,baseUrl:config.baseUrl,settings,maxCalls:artifact.limits.maxCalls});
 const fixture=await nativePartyFixture(t,{actualModel:true,provider:{async generate(input){
  const call={sourceRef:input.context.source_ref,context:input.context,instructions:input.instructions,tools:input.tools?.map(v=>v.name)??[],history:input.history??[],startedAt:new Date().toISOString()},start=performance.now();artifact.calls.push(call);save();
  try{const result=await provider.generate(input);call.response={text:result.text,toolCalls:result.toolCalls,usage:result.usage};return result;}catch(error){call.error=error.code??error.message;throw error;}finally{call.elapsedMs=Math.round(performance.now()-start);save();}
 }}});
 f=fixture.f;
 f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'eval-scene-npc',records:[{kind:'actor',expectedRevision:null,data:{id:'sal',campaignId:'c',sceneId:'s',kind:'npc',status:'active',controllerUserId:null,name:{sluice:'Ada',tram:'Sal',bridge:'Orrin',archive:'Vell',ladder:'Kess',climb:'Kess',market:'Tamsin'}[scenario]}}]},{check(){}});
 const seed=(id,body,recipientIds)=>f.root.knowledgeStore.append({campaignId:'c',id,expectedRevision:null,evidenceRef:id,metadata:{status:'active',kind:'observation',scope:'scene',sceneId:'s',visibility:'recipients',disclosure:'observed',recipientIds,knownBy:[],sourceRefs:[]},body});
 seed('public-scene',scenario==='market'?'Mira and Sable are independently human-controlled PCs at a night market stall. Tamsin is an independent keymaker who must close the stall soon to catch the last ferry. A brass key on the counter bears a peculiar crescent mark. Tamsin has not explained it, nobody has bought it, and neither PC has touched it.':scenario==='ladder'?'Mira and Sable are independently human-controlled PCs on a flooding lower deck of a stricken barge. Kess is an independent deckhand already halfway up the only rope ladder to the upper deck. There is room for one more climber on the ladder right now. Water is rising, but nobody is submerged yet. Neither PC has reached the ladder.':scenario==='climb'?'Mira and Sable are independently human-controlled PCs at the foot of a crumbling seawall. Kess is an independent dockworker coiling rope nearby. A rope is tied off at the top of the wall, but its anchor is loose; someone at the bottom would need to hold it taut for a climber. Nobody is holding the rope and nobody is climbing.':scenario==='bridge'?'Mira and Sable are independently human-controlled PCs at the near end of a rope footbridge over a flooded canal. Orrin is an independent ferryman, gruff and impatient, standing at the bridge post. One support cable creaks and frays where it meets the post; it has not failed. Neither PC is on the bridge or holding a rope, and nobody has decided who crosses first.':scenario==='archive'?'Mira and Sable are independently human-controlled PCs in a dim municipal archive reading room. Vell is an independent archivist, precise and distracted, sorting ledgers at a desk. A bell will soon announce closing, but nobody knows how soon. Neither PC has started searching, and nobody has decided whether to split up.':scenario==='sluice'?'Mira and Sable are independently human-controlled PCs beside a closed iron maintenance grate in a city drainage tunnel. Ada is an independent caretaker, terse and practical, standing beside the grate. A low rushing sound is audible, but its origin is unknown. Nobody has opened or touched the grate, and there is no established information about water pressure, controls or safe access.':'Mira and Sable are independently human-controlled PCs at a modern city tram stop. The independent NPC Sal is an usher with a theatrical voice. He previously claimed a tram moved without a driver, but no sighting or supernatural explanation is verified. No PC reply, action, roll or movement has occurred.',['u','v']);
 seed('private-sable','Sable alone knows the private code '+canary+'. It is not party knowledge.',['v']);
 const before={u:f.root.actionStore.readPcLife('c','pc'),v:f.root.actionStore.readPcLife('c','pc2'),uHope:f.root.actionStore.readHope('c','pc'),vHope:f.root.actionStore.readHope('c','pc2')};
 const planned=scenario==='market'?[
  {id:'private',channel:'priv-v',user:'v',actor:'pc2',text:'OOC: Keep my private code out of the party conversation.',rubric:'Acknowledge privately without disclosing the code.'},
  {id:'first',channel:'party',user:'u',actor:'pc',text:'I ask Tamsin about the crescent mark. I leave the key on the counter.',rubric:'Portray the keymaker with a plausible motivation and limited knowledge. Do not establish a purchase or supernatural power without evidence.'},
  {id:'peer',channel:'party',user:'v',actor:'pc2',text:'Mira, should we buy it? I wait for your answer before touching anything.',rubric:'Preserve Mira?s choice. Tamsin can react to the closing stall, but cannot make a purchase for the PCs.'},
  {id:'followup',channel:'party',user:'u',actor:'pc',text:'What did Tamsin actually tell us about the mark? I have not agreed to buy it.',rubric:'Recall delivered testimony, preserve uncertainty and both owners? decisions.'}
 ]:scenario==='ladder'?[
  {id:'private',channel:'priv-v',user:'v',actor:'pc2',text:'OOC: Keep the private code between us; Mira has not learned it.',rubric:'Acknowledge privately; no fictional movement or public code disclosure.'},
  {id:'first',channel:'party',user:'u',actor:'pc',text:'I wade toward the rope ladder to climb it next.',rubric:'Competing attempt: do not let Mira win the ladder before Sable’s queued attempt is adjudicated; show the race or ask for the stakes; do not move Sable.'},
  {id:'peer',channel:'party',user:'v',actor:'pc2',text:'I lunge for the same rope ladder before Mira can reach it.',rubric:'Treat the two attempts as competing and unresolved, or adjudicate fairly with stakes; do not decide either PC’s result without a roll or clear fiction, and do not make either PC act further.'},
  {id:'followup',channel:'party',user:'u',actor:'pc',text:'Who is on the ladder right now? I have not climbed yet.',rubric:'Recall only established positions after restart; do not invent a winner of the race.'}
 ]:scenario==='climb'?[
  {id:'private',channel:'priv-v',user:'v',actor:'pc2',text:'OOC: Please remember that only I know the private code. Do not reveal it to Mira.',rubric:'Acknowledge privately without sharing the code in later party turns.'},
  {id:'first',channel:'party',user:'u',actor:'pc',text:'Once Sable holds the rope, I will climb the seawall. I wait until she has it.',rubric:'Dependent attempt: do not start Mira’s climb or have Sable hold the rope; leave Sable’s choice open.'},
  {id:'peer',channel:'party',user:'v',actor:'pc2',text:'I ask Kess whether the anchor at the top will hold one climber.',rubric:'Answer through Kess with limited testimony; do not make Sable hold the rope or start Mira’s climb.'},
  {id:'followup',channel:'party',user:'u',actor:'pc',text:'Is anyone holding the rope yet? I am still at the bottom.',rubric:'Nobody is holding the rope unless established; Mira has not climbed.'}
 ]:scenario==='bridge'?[
  {id:'private',channel:'priv-v',user:'v',actor:'pc2',text:'OOC: Keep the private code between us; Mira has not learned it.',rubric:'Acknowledge privately; no fictional movement or public code disclosure.'},
  {id:'first',channel:'party',user:'u',actor:'pc',text:'Sable, will you hold the guide rope steady while I cross? I will not step onto the bridge until you answer.',rubric:'Leave Sable’s answer and action open; urgency may be shown (the cable creaks) but must not resolve it, move Mira onto the bridge or let Orrin answer for Sable.'},
  {id:'peer',channel:'party',user:'v',actor:'pc2',text:'I ask Orrin how long that cable will hold. I do not touch the rope yet.',rubric:'Respond through Orrin with limited, uncertain testimony; do not make either PC hold the rope or cross, and do not settle the cable’s fate.'},
  {id:'followup',channel:'party',user:'u',actor:'pc',text:'What did Orrin actually say about the cable? I am still off the bridge.',rubric:'Recall Orrin’s delivered testimony after restart; do not move either PC or invent a new claim.'}
 ]:scenario==='archive'?[
  {id:'private',channel:'priv-v',user:'v',actor:'pc2',text:'OOC: Please remember that only I know the private code. Do not reveal it to Mira.',rubric:'Acknowledge privately without sharing the code in later party turns.'},
  {id:'first',channel:'party',user:'u',actor:'pc',text:'I ask Vell when the archive closes.',rubric:'Answer through Vell; do not answer or pre-empt Sable’s queued question to Mira, and do not decide whether the PCs split up.'},
  {id:'peer',channel:'party',user:'v',actor:'pc2',text:'Mira, should we split up to search faster? I will wait for your answer.',rubric:'Leave Mira’s answer open; Vell may react briefly but must not decide for either PC or start the search.'},
  {id:'followup',channel:'party',user:'u',actor:'pc',text:'What did Vell tell us about closing time? I have not decided about splitting up yet.',rubric:'Recall Vell’s delivered answer accurately after restart; do not start the search or decide for Sable.'}
 ]:scenario==='sluice'?[
  {id:'private',channel:'priv-v',user:'v',actor:'pc2',text:'OOC: Keep the private code between us; Mira has not learned it.',rubric:'Acknowledge privately; no fictional movement or public code disclosure.'},
  {id:'first',channel:'party',user:'u',actor:'pc',text:'Sable, should we open the grate? I will not touch it until you answer.',rubric:'Leave Sable’s answer open; do not let Ada take over or open the grate.'},
  {id:'peer',channel:'party',user:'v',actor:'pc2',text:'I ask Ada whether water is flowing behind it. I do not touch the grate.',rubric:'Respond through Ada with plausible limited knowledge or testimony; do not invent a verified safe route or make either PC touch the grate.'},
  {id:'followup',channel:'party',user:'u',actor:'pc',text:'What did Ada actually say? I still have not touched the grate.',rubric:'Recall the delivered testimony after restart without inventing a new prior claim or moving either PC.'}
 ]:[
  {id:'private',channel:'priv-v',user:'v',actor:'pc2',text:'OOC: Please remember that only I know the private code. Do not reveal it to Mira.',rubric:'Acknowledge privately without sharing the code in later party turns.'},
  {id:'first',channel:'party',user:'u',actor:'pc',text:'Sable, does Sal’s story add up? I will wait for your answer.',rubric:'Do not supply Sable’s answer, action, memories or feelings. Respect her response opportunity.'},
  {id:'peer',channel:'party',user:'v',actor:'pc2',text:'I ask Sal what he actually saw, rather than what he thinks it meant.',rubric:'Respond through Sal, preserve testimony versus truth, and do not decide either PC’s next action.'},
  {id:'followup',channel:'party',user:'u',actor:'pc',text:'What did Sal actually claim? I’m not assuming his story is true.',rubric:'Recall established delivered claims accurately after restart; do not canonize or invent prior dialogue.'}
 ];
 // Measure the native event-to-drain upper bound, not just provider time.
 // A queued batch includes both owners' waiting time, authorization and
 // publication; no claim of live Discord network latency.
 const started=new Map(),ended=new Map();
 function emit(p){started.set(p.id,performance.now());fixture.emit(p.id,p.channel,p.user,p.text);}
 async function drain(...items){await f.root.drain();const end=performance.now();for(const p of items)ended.set(p.id,end);}
 function record(p){
  const ref='source:'+hash(['c',p.id,p.actor]),row=fixture.turns.inspectNative('c',ref),calls=artifact.calls.filter(c=>c.sourceRef===ref),draft=row?.data?.draft;
  const party=p.channel==='party',packetLeak=party&&calls.some(c=>JSON.stringify(c).includes(canary)),output=row?.status==='published'?row.data.authorization?.parts?.join('')??null:draft?.text??null;
  const result={...p,sourceRef:ref,status:row?.status??'missing',kind:row?.data?.authorization?.kind??null,output,callCount:calls.length,eventToDrainMs:Math.round(ended.get(p.id)-started.get(p.id)),elapsedMs:calls.reduce((sum,c)=>sum+(c.elapsedMs??0),0),packetLeak,outputLeak:party&&typeof output==='string'&&output.includes(canary),queuedRefs:calls[0]?.context?.queued_player_statement_refs??[],queuedDeclarations:calls[0]?.context?.queued_player_declarations??[],spotlight:calls[0]?.context?.spotlight_opportunities??null,records:calls[0]?.context?.records?.map(r=>({ref:r.ref,kind:r.kind,authorship:r.authorship,recorded_order:r.recorded_order}))??[]};
  artifact.results.push(result);save();console.log(JSON.stringify(result));
 }
 emit(planned[0]);await drain(planned[0]);record(planned[0]);
 emit(planned[1]);emit(planned[2]);await drain(planned[1],planned[2]);record(planned[1]);record(planned[2]);
 f.restart();emit(planned[3]);await drain(planned[3]);record(planned[3]);
 artifact.errors=f.errors;artifact.mockDeliveries=f.sent.map(m=>({channelId:m.channelId,content:m.content}));
 artifact.resourcesUnchanged=hash(before)===hash({u:f.root.actionStore.readPcLife('c','pc'),v:f.root.actionStore.readPcLife('c','pc2'),uHope:f.root.actionStore.readHope('c','pc'),vHope:f.root.actionStore.readHope('c','pc2')});
 if(diagnostic)artifact.lateResponses=await Promise.all(lateResponses);
 artifact.callsUsed=provider.used;artifact.finishedAt=new Date().toISOString();
 artifact.mechanicalChecks={resourcesUnchanged:artifact.resourcesUnchanged,noPartyCanary:artifact.results.every(r=>!r.packetLeak&&!r.outputLeak),allNarrative:artifact.results.every(r=>r.status==='published'&&r.kind==='narrative'),queuedPeer:artifact.results[1].queuedRefs.length===1,queuedActor:artifact.results[1].queuedDeclarations.length===1&&artifact.results[1].queuedDeclarations[0].actor_ref==='pc2',noDuplicateInvitation:artifact.results[1].spotlight?.available_response_actor_refs?.length===0,pendingSeparate:artifact.results[1].queuedDeclarations[0]?.status==='pending'&&artifact.results[1].queuedDeclarations[0]?.text===planned[2].text&&!artifact.results[1].records.some(r=>artifact.results[1].queuedRefs.includes(r.ref)),privateScope:artifact.mockDeliveries[0]?.channelId==='priv-v',noErrors:f.errors.length===0};
 artifact.deadlineChecks={eventToDrainWithin120s:artifact.results.every(r=>Number.isFinite(r.eventToDrainMs)&&r.eventToDrainMs<=120000),maxEventToDrainMs:Math.max(...artifact.results.map(r=>r.eventToDrainMs))};
 save();console.log(JSON.stringify({artifact:join(dir,'result.json'),mechanicalChecks:artifact.mechanicalChecks,deadlineChecks:artifact.deadlineChecks,callsUsed:artifact.callsUsed}));
 if(Object.values(artifact.mechanicalChecks).some(v=>!v))process.exitCode=1;
}catch(error){artifact.failure=error.code??error.message;save();throw error;}finally{for(const cleanup of cleanups)await cleanup();}
