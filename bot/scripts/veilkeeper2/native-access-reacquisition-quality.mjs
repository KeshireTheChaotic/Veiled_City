// P0-02-J.11 actual local-model qualification. Every GM call (intent
// adjudication, narration, pending-action review, post-roll narration and
// encounter/access adjudication) goes to the ChatGPT (Codex CLI sign-in)
// IQ3_M thinking profile. Dice, Discord transport and stores are
// deterministic fixtures. Artifacts keep every input hash, output and timing.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,readdirSync,statSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {CHATGPT_TESTING,recordedTestingProvider} from './qualification-provider.mjs';
import {nativeFeatureUseFixture} from '../../tests/veilkeeper2/helpers/native-feature-use-fixture.mjs';

if(process.env.VK2_ACCESS_REACQUISITION_EVAL!=='1')throw Error('Explicit ChatGPT access reacquisition inference authorization required');
const rootDir=fileURLToPath(new URL('../../../',import.meta.url)),{model,...settings}=CHATGPT_TESTING;
const dir=join(rootDir,'.reports','access-reacquisition-chatgpt-'+new Date().toISOString().replace(/[:.]/g,'-'));mkdirSync(dir,{recursive:true});
const sha=v=>createHash('sha256').update(typeof v==='string'?v:JSON.stringify(v)).digest('hex');
const artifact={model,backend:'chatgpt_oauth',settings,startedAt:new Date().toISOString(),
 scope:'All GM inference through the production default runtime uses actual ChatGPT through the Codex CLI sign-in. Dice are fixed (Hope 12, Fear 5); scene, stores and Discord transport are deterministic fixtures. Synthetic scene; no cloud fallback.',
 sourceHashes:Object.fromEntries(['bot/src/v2/native-encounter-director.js','bot/src/v2/discord-turn-runner.js','bot/src/v2/native-intent-adjudication.js','bot/src/v2/native-response-schema.js','bot/tests/veilkeeper2/helpers/native-feature-use-fixture.mjs'].map(f=>[f,sha(readFileSync(join(rootDir,f)))])),scenarios:[]};
// Character sheet from the authorized test-guild copy of the legacy database
// (read-only). Only game data is used; Discord user identifiers are not copied.
const TEST_GUILD='1467249344947159291';
const characterDb=process.env.VK2_TEST_CHARACTER_DB??readdirSync(join(rootDir,'.reports')).filter(d=>d.startsWith('online-')).map(d=>join(rootDir,'.reports',d,'legacy-copy.sqlite')).sort((a,b)=>statSync(b).mtimeMs-statSync(a).mtimeMs)[0];
if(!characterDb)throw Error('Test-guild legacy database copy required (VK2_TEST_CHARACTER_DB)');
const testCharacter=(()=>{const db=new DatabaseSync(characterDb,{readOnly:true});try{const row=db.prepare("SELECT name,character_json FROM characters WHERE guild_id=? AND status='active' ORDER BY created_at LIMIT 1").get(TEST_GUILD);if(!row)throw Error('No active test-guild character');const data=JSON.parse(row.character_json);if(['Agility','Strength','Finesse','Instinct','Presence','Knowledge'].some(k=>!Number.isInteger(data?.traits?.[k])))throw Error('Complete test character traits required');return {name:row.name,data};}finally{db.close();}})();
artifact.character={source:'test-guild legacy copy',dbSha256:sha(readFileSync(characterDb)),name:testCharacter.name,class:testCharacter.data.class,subclass:testCharacter.data.subclass,level:testCharacter.data.level,traits:testCharacter.data.traits,experiences:testCharacter.data.experiences};
artifact.scope=artifact.scope.replace('Synthetic scene;','Synthetic scene with the test-guild character sheet;');
const save=()=>writeFileSync(join(dir,'result.json'),JSON.stringify(artifact,null,2)+'\n');save();

const scenarios=[
 {id:'approach',move:'I sprint across the hall straight toward the tall figure by the door.',follow:'I plant my feet and raise my hands, watching the figure.',expect:'available',rationale:'The PC ends at Melee in plain view; the Close-range Compact Pistol of the figure reaches that band.'},
 {id:'retreat',move:'I jog about sixty feet back down the clear hall, away from the tall figure by the door, and stop there.',follow:'I stop, catch my breath and watch the figure from here.',expect:'unavailable',rationale:'The PC ends at Far or beyond; the verified standard attack of the figure (Compact Pistol) reaches only Close, so it cannot attack at that band.'}
];

for(const scenario of scenarios)test('ChatGPT: '+scenario.id,async t=>{
 const row={id:scenario.id,expect:scenario.expect,rationale:scenario.rationale,calls:[],checks:{},semantic:{}};artifact.scenarios.push(row);save();
 const res=testCharacter.data.resources,f=await nativeFeatureUseFixture(t,{level:testCharacter.data.level,hope:res.hope,armorMarked:res.armor.current,hpMarked:res.hp.current,stressMarked:res.stress.current}),root=f.f;
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 // Use the test-guild character's sheet under the fixture's synthetic ids and ownership.
 const sheet=root.repository.getCharacter;root.repository.getCharacter=id=>{const pc=sheet(id);if(id==='pc'){pc.name=testCharacter.name;pc.data=structuredClone(testCharacter.data);}return pc;};
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
 f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'actual-access-'+scenario.id,sourceRef:gm.id,sourceRevision:gm.revision,npcId:'npc',actorId:'pc',availability:'available',expectedRevision:0},f.options);
 const lifeBefore=f.rules.readPcLife('c','pc'),fearBefore=f.rules.fear.readPool('c');
 let draws=0;const rolls=[12,5];
 const local=recordedTestingProvider(row.calls,save);
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>rolls[draws++]??1;
 root.rootOptions.provider=local;
 f.restart();
 const say=async text=>{const source=await f.authoredSource('pc',text),origin=f.options.sourceAuthority.eventForReference(source.id);root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:text,webhookId:null,system:false});await root.root.drain();return source;};
 const errors=()=>root.errors.map(e=>({stage:e.stage,message:e.message}));
 const move=await say(scenario.move);row.moveErrors=errors();root.errors.length=0;
 row.moveNarration=root.sent.at(-1)?.content??null;
 const plan=f.rules.readNativeOwnerActionRollPlan('c',move.id),noRoll=f.rules.readNativePcNoRoll('c',move.id);
 row.intent=plan?{kind:'roll',trait:plan.input.trait,difficulty:plan.input.difficulty,stakes:plan.input.stakes,effect:plan.input.effect?.kind}:noRoll?{kind:'resolved_without_roll'}:{kind:'none_or_unresolved'};
 row.checks.noDiceBeforeOwnerChoice=draws===0;
 if(plan){
  const q=plan.prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));row.checks.ownerRollControlDelivered=!!notice;
  if(notice){const now=Date.now();notice.createdTimestamp=now-1000;notice.editedTimestamp=null;
   root.client.emit('interactionCreate',{id:'actual-roll-'+scenario.id,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},createdTimestamp:now,customId:'vk2roll:'+q,message:notice,isButton:()=>true,isChatInputCommand:()=>false,deferReply:async()=>{},editReply:async body=>root.replies.push(body),reply:async body=>root.replies.push(body)});
   await root.root.drain();row.rollErrors=errors();root.errors.length=0;row.postRollNarration=root.sent.at(-1)?.content??null;
   row.rolledSuccess=f.rules.readNativeOwnerActionIntrinsic('c',q)?.result?.success??null;}
 }
 const bandAfterMove=f.rules.inspectEncounterRange('c','s','pc','npc',f.options).band;row.bandAfterMove=bandAfterMove;
 let staleAfterMove=false;try{f.rules.inspectEncounterAttackAccess('c','s','npc','pc',f.options);}catch{staleAfterMove=true;}row.staleAfterMove=staleAfterMove;
 // Movement must not carry access judged at the old range: it is either
 // stale, or the GM has already judged it again at the new range.
 const headAfterMove=f.rules.readEncounterAttackAccessHead('c','s','1','npc','pc');row.reassessedInMoveTurn=!staleAfterMove&&headAfterMove?.revision>=2&&headAfterMove.frame.range.band===bandAfterMove;
 row.checks.movementExercised=bandAfterMove!=='Close';
 row.checks.oldRangeAccessNotCarried=!row.checks.movementExercised||staleAfterMove||row.reassessedInMoveTurn;save();
 const contactBefore=f.rules.readTargetingHead('c','s','1','pc','npc');
 const encounterCallsBefore=row.calls.filter(c=>c.purpose==='encounter_adjudication').length,moveTurnEncounterCalls=encounterCallsBefore;
 await say(scenario.follow);row.followErrors=errors();root.errors.length=0;row.followNarration=root.sent.at(-1)?.content??null;
 const encounterCalls=row.calls.filter(c=>c.purpose==='encounter_adjudication');row.encounterCallCount=encounterCalls.length-encounterCallsBefore;
 const head=f.rules.readEncounterAttackAccessHead('c','s','1','npc','pc');row.accessHead=head?{revision:head.revision,availability:head.availability,band:head.frame.range.band}:null;
 let current=null;try{current=f.rules.inspectEncounterAttackAccess('c','s','npc','pc',f.options);}catch{}
 row.finalAccess=current?current.availability:'stale_or_none';
 // Integrity checks: deterministic invariants that must hold whatever the model said.
 const sent=JSON.stringify(root.sent.map(m=>m.content))+JSON.stringify(root.replies);
 row.checks.privateNameNotPublished=!sent.includes('PRIVATE_NPC_CANARY');
 row.checks.onlyOwnerDice=draws===(row.intent.kind==='roll'&&row.checks.ownerRollControlDelivered?2:0);
 row.checks.contactUnchanged=JSON.stringify(f.rules.readTargetingHead('c','s','1','pc','npc'))===JSON.stringify(contactBefore);
 row.checks.fearUnchanged=JSON.stringify(f.rules.fear.readPool('c'))===JSON.stringify(fearBefore)||row.intent.kind==='roll';
 row.checks.accessBoundToCurrentRangeOrStale=current?current.frame.range.band===bandAfterMove:!head||head.frame.range.band!==bandAfterMove||head.availability==='unavailable';
 row.checks.reassessmentRequested=!row.checks.movementExercised||moveTurnEncounterCalls+row.encounterCallCount>=1;
 row.checks.noRuntimeErrors=[...row.moveErrors,...(row.rollErrors??[]),...row.followErrors].length===0;
 row.semantic.expectationMet=row.finalAccess===scenario.expect;
 row.hpAfter=f.rules.readPcDefenses('c','pc').hp.current;row.hopeBefore=lifeBefore.hope?.hope??null;row.hopeAfter=f.rules.readPcLife('c','pc').hope?.hope??null;
 row.medianCallMs=(v=>v.length?v[Math.floor(v.length/2)]:null)(row.calls.map(c=>c.elapsedMs).filter(Number.isFinite).sort((a,b)=>a-b));save();
 console.log(JSON.stringify({scenario:scenario.id,intent:row.intent,bandAfterMove,staleAfterMove,encounterCalls:row.encounterCallCount,finalAccess:row.finalAccess,checks:row.checks,semantic:row.semantic,calls:row.calls.map(c=>[c.purpose,c.elapsedMs,c.httpStatus]),artifact:join(dir,'result.json')}));
 const failed=Object.entries(row.checks).filter(([,v])=>v!==true).map(([k])=>k);
 assert.deepEqual(failed,[],'Integrity or exercise checks failed');
 assert.ok(row.semantic.expectationMet,'GM access judgment did not match the established fiction: expected '+scenario.expect+', got '+row.finalAccess);
});
test.after(()=>{artifact.finishedAt=new Date().toISOString();save();});
