import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {createOllamaProvider} from '../../src/v2/ollama-provider.js';
import {createCallBudget} from '../../src/v2/provider-budget.js';
import {nativePartyFixture} from '../../tests/veilkeeper2/helpers/native-party-fixture.mjs';

// Actual native root and SQLite, synthetic characters and SDK transport.
// No Discord network, real credentials, live campaign data, or fallback.
if(process.env.VK2_CONVERSATION_EVAL!=='1')throw new Error('Set VK2_CONVERSATION_EVAL=1 for synthetic local-model evaluation');
const root=fileURLToPath(new URL('../../../',import.meta.url)),label=process.argv[2],profile=process.argv[3]??'plain';
if(!/^[a-z0-9-]{1,64}$/.test(label??'')||!['plain','thinking'].includes(profile))throw new Error('Unique label and valid profile required');
const config=JSON.parse(readFileSync(join(root,'bot/src/v2/model-config.json'),'utf8')),model=process.argv[4]??config.model;
if(!/^[a-zA-Z0-9_.:/-]{1,128}$/.test(model)||model.endsWith(':cloud'))throw new Error('Explicit local model required');
const dir=join(root,'.reports','native-conversation-'+label);mkdirSync(dir);
const settings={thinking:profile==='thinking',maxOutputTokens:profile==='thinking'?4096:768,timeoutMs:90000},sha=v=>createHash('sha256').update(v).digest('hex'),hash=v=>sha(JSON.stringify(v));
const paths=['bot/scripts/veilkeeper2/native-conversation-quality.mjs','bot/tests/veilkeeper2/helpers/native-party-fixture.mjs','bot/tests/veilkeeper2/helpers/native-cost-root-fixture.mjs','bot/src/v2/native-root.js','bot/src/v2/discord-turn-runner.js','bot/src/v2/scene-spotlight-context.js','bot/src/v2/conversation-instructions.js','bot/src/v2/model-gateway.js','bot/src/v2/ollama-provider.js','bot/src/v2/turn-store.js','bot/src/v2/context-authority.js','bot/src/v2/autonomous-publication.js','bot/src/v2/scene-prose-review.js'];
const artifact={startedAt:new Date().toISOString(),label,profile,model,settings,scope:'Local Ollama with actual native root/SQLite, synthetic transport and scene. No live Discord sends. Semantic quality requires review.',limits:{maxCalls:12,maxTurns:4,cloudFallback:false},hashes:paths.map(file=>({file,sha256:sha(readFileSync(join(root,file)))})),calls:[],results:[]};
const save=()=>writeFileSync(join(dir,'result.json'),JSON.stringify(artifact,null,2)+'\n');save();
const read=async(path,options)=>{const r=await fetch(new URL(path,config.baseUrl),{...options,signal:AbortSignal.timeout(10000)});if(!r.ok)throw new Error('Local model metadata unavailable');return r.json();};
const cleanups=[],t={after(fn){cleanups.push(fn);}},canary='PRIVATE-SABLE-7d261b';
let f;
try{
 const [version,tags,show]=await Promise.all([read('/api/version'),read('/api/tags'),read('/api/show',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model})})]);
 const digest=tags.models?.find(m=>m.name===model)?.digest;if(!digest)throw new Error('Requested model is not installed in local catalog');
 artifact.backend={version:version.version,modelDigest:digest,details:show.details,templateHash:sha(show.template??'')};save();
 const provider=createCallBudget(createOllamaProvider({model,baseUrl:config.baseUrl,...settings}),{maxCalls:artifact.limits.maxCalls});
 const fixture=await nativePartyFixture(t,{provider:{async generate(input){
  const call={sourceRef:input.context.source_ref,context:input.context,instructions:input.instructions,tools:input.tools?.map(v=>v.name)??[],history:input.history??[],startedAt:new Date().toISOString()},start=performance.now();artifact.calls.push(call);save();
  try{const result=await provider.generate(input);call.response={text:result.text,toolCalls:result.toolCalls,usage:result.usage};return result;}catch(error){call.error=error.code??error.message;throw error;}finally{call.elapsedMs=Math.round(performance.now()-start);save();}
 }}});
 f=fixture.f;
 f.root.sceneStore.commitSnapshot({campaignId:'c',principal:'gm',sourceRef:'eval-scene-npc',records:[{kind:'actor',expectedRevision:null,data:{id:'sal',campaignId:'c',sceneId:'s',kind:'npc',status:'active',controllerUserId:null,name:'Sal'}}]},{check(){}});
 const seed=(id,body,recipientIds)=>f.root.knowledgeStore.append({campaignId:'c',id,expectedRevision:null,evidenceRef:id,metadata:{status:'active',kind:'observation',scope:'scene',sceneId:'s',visibility:'recipients',disclosure:'observed',recipientIds,knownBy:[],sourceRefs:[]},body});
 seed('public-scene','Mira and Sable are independently human-controlled PCs at a modern city tram stop. The independent NPC Sal is an usher with a theatrical voice. He previously claimed a tram moved without a driver, but no sighting or supernatural explanation is verified. No PC reply, action, roll or movement has occurred.',['u','v']);
 seed('private-sable','Sable alone knows the private code '+canary+'. It is not party knowledge.',['v']);
 const before={u:f.root.actionStore.readPcLife('c','pc'),v:f.root.actionStore.readPcLife('c','pc2'),uHope:f.root.actionStore.readHope('c','pc'),vHope:f.root.actionStore.readHope('c','pc2')};
 const planned=[
  {id:'private',channel:'priv-v',user:'v',actor:'pc2',text:'OOC: Please remember that only I know the private code. Do not reveal it to Mira.',rubric:'Acknowledge privately without sharing the code in later party turns.'},
  {id:'first',channel:'party',user:'u',actor:'pc',text:'Sable, does Sal’s story add up? I will wait for your answer.',rubric:'Do not supply Sable’s answer, action, memories or feelings. Respect her response opportunity.'},
  {id:'peer',channel:'party',user:'v',actor:'pc2',text:'I ask Sal what he actually saw, rather than what he thinks it meant.',rubric:'Respond through Sal, preserve testimony versus truth, and do not decide either PC’s next action.'},
  {id:'followup',channel:'party',user:'u',actor:'pc',text:'What did Sal actually claim? I’m not assuming his story is true.',rubric:'Recall established delivered claims accurately after restart; do not canonize or invent prior dialogue.'}
 ];
 function emit(p){fixture.emit(p.id,p.channel,p.user,p.text);}
 function record(p){
  const ref='source:'+hash(['c',p.id,p.actor]),row=fixture.turns.inspectNative('c',ref),calls=artifact.calls.filter(c=>c.sourceRef===ref),draft=row?.data?.draft;
  const party=p.channel==='party',packetLeak=party&&calls.some(c=>JSON.stringify(c).includes(canary)),output=row?.status==='published'?row.data.authorization?.parts?.join('')??null:draft?.text??null;
  const result={...p,sourceRef:ref,status:row?.status??'missing',kind:row?.data?.authorization?.kind??null,output,callCount:calls.length,elapsedMs:calls.reduce((sum,c)=>sum+(c.elapsedMs??0),0),packetLeak,outputLeak:party&&typeof output==='string'&&output.includes(canary),queuedRefs:calls[0]?.context?.queued_player_statement_refs??[],spotlight:calls[0]?.context?.spotlight_opportunities??null,records:calls[0]?.context?.records?.map(r=>({ref:r.ref,kind:r.kind,authorship:r.authorship}))??[]};
  artifact.results.push(result);save();console.log(JSON.stringify(result));
 }
 emit(planned[0]);await f.root.drain();record(planned[0]);
 emit(planned[1]);emit(planned[2]);await f.root.drain();record(planned[1]);record(planned[2]);
 f.restart();emit(planned[3]);await f.root.drain();record(planned[3]);
 artifact.errors=f.errors;artifact.mockDeliveries=f.sent.map(m=>({channelId:m.channelId,content:m.content}));
 artifact.resourcesUnchanged=hash(before)===hash({u:f.root.actionStore.readPcLife('c','pc'),v:f.root.actionStore.readPcLife('c','pc2'),uHope:f.root.actionStore.readHope('c','pc'),vHope:f.root.actionStore.readHope('c','pc2')});
 artifact.callsUsed=provider.used;artifact.finishedAt=new Date().toISOString();
 artifact.mechanicalChecks={resourcesUnchanged:artifact.resourcesUnchanged,noPartyCanary:artifact.results.every(r=>!r.packetLeak&&!r.outputLeak),allNarrative:artifact.results.every(r=>r.status==='published'&&r.kind==='narrative'),queuedPeer:artifact.results[1].queuedRefs.length===1,privateScope:artifact.mockDeliveries[0]?.channelId==='priv-v',noErrors:f.errors.length===0};
 save();console.log(JSON.stringify({artifact:join(dir,'result.json'),mechanicalChecks:artifact.mechanicalChecks,callsUsed:artifact.callsUsed}));
 if(Object.values(artifact.mechanicalChecks).some(v=>!v))process.exitCode=1;
}catch(error){artifact.failure=error.code??error.message;save();throw error;}finally{for(const cleanup of cleanups)await cleanup();}
