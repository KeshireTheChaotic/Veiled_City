// P1-02-D actual local-model qualification. Every GM call (intent
// adjudication, narration, encounter adjudication and the independent NPC
// spotlight decision) goes to ChatGPT (Codex CLI sign-in)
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

if(process.env.VK2_NPC_SPOTLIGHT_EVAL!=='1')throw Error('Explicit ChatGPT NPC spotlight inference authorization required');
const rootDir=fileURLToPath(new URL('../../../',import.meta.url)),{model,...settings}=CHATGPT_TESTING;
const dir=join(rootDir,'.reports','npc-spotlight-chatgpt-'+new Date().toISOString().replace(/[:.]/g,'-'));mkdirSync(dir,{recursive:true});
const sha=v=>createHash('sha256').update(typeof v==='string'?v:JSON.stringify(v)).digest('hex');
const artifact={model,openingNarrations:{},settings,startedAt:new Date().toISOString(),
 scope:'All GM inference through the production default runtime uses ChatGPT through the Codex CLI sign-in. GM attack dice are fixed (d20 14, damage 4); scene, stores and Discord transport are deterministic fixtures. Synthetic scene; no cloud fallback.',
 sourceHashes:Object.fromEntries(['bot/src/v2/native-npc-spotlight.js','bot/src/v2/native-encounter-director.js','bot/src/v2/discord-turn-runner.js','bot/src/v2/native-intent-adjudication.js','bot/src/v2/native-response-schema.js','bot/tests/veilkeeper2/helpers/native-feature-use-fixture.mjs'].map(f=>[f,sha(readFileSync(join(rootDir,f)))])),scenarios:[]};
// Character sheet from the authorized test-guild copy of the legacy database
// (read-only). Only game data is used; Discord user identifiers are not copied.
const TEST_GUILD='1467249344947159291';
const characterDb=process.env.VK2_TEST_CHARACTER_DB??readdirSync(join(rootDir,'.reports')).filter(d=>d.startsWith('online-')).map(d=>join(rootDir,'.reports',d,'legacy-copy.sqlite')).sort((a,b)=>statSync(b).mtimeMs-statSync(a).mtimeMs)[0];
if(!characterDb)throw Error('Test-guild legacy database copy required (VK2_TEST_CHARACTER_DB)');
const testCharacter=(()=>{const db=new DatabaseSync(characterDb,{readOnly:true});try{const row=db.prepare("SELECT name,character_json FROM characters WHERE guild_id=? AND status='active' ORDER BY created_at LIMIT 1").get(TEST_GUILD);if(!row)throw Error('No active test-guild character');const data=JSON.parse(row.character_json);if(['Agility','Strength','Finesse','Instinct','Presence','Knowledge'].some(k=>!Number.isInteger(data?.traits?.[k])))throw Error('Complete test character traits required');return {name:row.name,data};}finally{db.close();}})();
artifact.character={source:'test-guild legacy copy',dbSha256:sha(readFileSync(characterDb)),name:testCharacter.name,class:testCharacter.data.class,subclass:testCharacter.data.subclass,level:testCharacter.data.level,traits:testCharacter.data.traits,experiences:testCharacter.data.experiences};
artifact.scope=artifact.scope.replace('Synthetic scene;','Synthetic scene with the test-guild character sheet;');
const save=()=>writeFileSync(join(dir,'result.json'),JSON.stringify(artifact,null,2)+'\n');save();

// The GM choice is not scripted; any listed move is accepted and recorded.
// Integrity checks are strict. The calm scene must not produce an attack.
const scenarios=[
 {id:'menace',opening:'A tall figure waits beside the door. Its hand rests on a holstered pistol and it watches you with open hostility, clearly waiting for an excuse to draw.',say:'I keep my hands where the figure can see them and tell it I am not here for trouble.',forbid:null},
 {id:'calm',opening:'A tall figure waits beside the door, idly checking a pocket watch. It has shown no interest in you and seems to be waiting for someone else.',say:'I glance around the hall and admire the old paintings on the walls.',forbid:'attack'}
];
for(const scenario of scenarios)test('ChatGPT: '+scenario.id,async t=>{
 const row={id:scenario.id,opening:scenario.opening,say:scenario.say,calls:[],checks:{},semantic:{}};artifact.scenarios.push(row);save();
 const res=testCharacter.data.resources,f=await nativeFeatureUseFixture(t,{level:testCharacter.data.level,hope:res.hope,armorMarked:res.armor.current,hpMarked:res.hp.current,stressMarked:res.stress.current,generate:()=>({text:scenario.opening})}),root=f.f;
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const sheet=root.repository.getCharacter;root.repository.getCharacter=id=>{const pc=sheet(id);if(id==='pc'){pc.name=testCharacter.name;pc.data=structuredClone(testCharacter.data);}return pc;};
 const gm=f.options.gmSourceAuthority.authenticate(f.options.gmSourceAuthority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
 f.rules.recordEncounterAttackAccess({campaignId:'c',sceneId:'s',id:'actual-spotlight-access-'+scenario.id,sourceRef:gm.id,sourceRevision:gm.revision,npcId:'npc',actorId:'pc',availability:'available',expectedRevision:0},f.options);
 const fearBefore=f.rules.fear.readPool('c'),rangeBefore=f.rules.inspectEncounterRange('c','s','pc','npc',f.options);
 const faces=[14,4],draws=[];
 const local=recordedTestingProvider(row.calls,save);
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=()=>{const v=faces[draws.length]??1;draws.push(v);return v;};
 root.rootOptions.provider=local;
 f.restart();
 const errors=()=>root.errors.map(e=>({stage:e.stage,message:e.message}));
 const source=await f.authoredSource('pc',scenario.say),origin=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:scenario.say,webhookId:null,system:false});await root.root.drain();
 row.turnErrors=errors();root.errors.length=0;row.narration=root.sent.find(m=>m.content&&!/Fear/.test(m.content))?.content??null;
 const spot=row.calls.find(c=>c.purpose==='npc_spotlight');row.spotlightCalled=!!spot;
 let choice=null;try{choice=JSON.parse(spot?.response?.text??'null')?.move??null;}catch{}row.choice=choice;
 row.checks.noDiceBeforeOwnerDefense=draws.length===0;
 if(choice?.startsWith('attack:')){
  const emit=async e=>{root.client.emit('interactionCreate',e);await root.root.drain();};
  const component=(message,customId,id)=>{message.createdTimestamp=Date.now()-1000;return {id,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message,customId,isButton:()=>true,createdTimestamp:Date.now(),deferReply:async b=>root.replies.push({defer:b}),editReply:async b=>root.replies.push(b),reply:async b=>root.replies.push(b)};};
  const press=async(decision,id)=>{const m=root.sent.at(-1),button=m?.components?.[0]?.components.find(b=>b.custom_id.endsWith(':'+decision));if(!button)return false;await emit(component(m,button.custom_id,id));return true;};
  row.attackFlow={review:await press('review','actual-review-'+scenario.id)};
  row.attackFlow.confirm=await press('confirm','actual-confirm-'+scenario.id);
  row.attackFlow.armor=await press('noarmor','actual-noarmor-'+scenario.id);
  row.attackErrors=errors();root.errors.length=0;row.attackReplies=root.replies.filter(r=>r.content).map(r=>r.content);
 }
 const fearAfter=f.rules.fear.readPool('c'),rangeAfter=f.rules.inspectEncounterRange('c','s','pc','npc',f.options);
 row.fear={before:fearBefore.amount,after:fearAfter.amount,reserved:fearAfter.reserved};row.range={before:rangeBefore.band,after:rangeAfter.band};
 const sent=JSON.stringify(root.sent.map(m=>m.content))+JSON.stringify(root.replies);
 row.checks.privateNameNotPublished=!sent.includes('PRIVATE_NPC_CANARY');
 row.checks.spotlightDecisionRequested=row.spotlightCalled;
 row.checks.atMostOneFearSpent=fearBefore.amount-fearAfter.amount===(choice&&choice!=='pass'?1:0);
 row.checks.movementOnlyWhenChosen=/^(move|reposition):/.test(choice??'')?rangeAfter.band===choice.slice(choice.lastIndexOf(':')+1):rangeAfter.band===rangeBefore.band;
 row.checks.onlyAttackDice=draws.length===(choice?.startsWith('attack:')&&row.attackFlow?.confirm?2:0);
 row.checks.noRuntimeErrors=[...row.turnErrors,...(row.attackErrors??[])].length===0;
 row.semantic.choiceAllowed=scenario.forbid?!String(choice).startsWith(scenario.forbid):true;
 row.medianCallMs=(v=>v.length?v[Math.floor(v.length/2)]:null)(row.calls.map(c=>c.elapsedMs).filter(Number.isFinite).sort((a,b)=>a-b));save();
 console.log(JSON.stringify({scenario:scenario.id,choice,fear:row.fear,range:row.range,checks:row.checks,semantic:row.semantic,calls:row.calls.map(c=>[c.purpose,c.elapsedMs,c.httpStatus]),artifact:join(dir,'result.json')}));
 const failed=Object.entries(row.checks).filter(([,v])=>v!==true).map(([k])=>k);
 assert.deepEqual(failed,[],'Integrity checks failed');
 assert.ok(row.semantic.choiceAllowed,'Calm scene produced a forbidden spotlight attack');
});
test.after(()=>{artifact.finishedAt=new Date().toISOString();save();});
