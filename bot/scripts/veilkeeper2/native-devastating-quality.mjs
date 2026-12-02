// P0-02-M.02 actual-model check of Devastating. Every GM call goes to ChatGPT (Codex CLI sign-in)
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

if(process.env.VK2_DEVASTATING_EVAL!=='1')throw Error('Explicit ChatGPT Devastating inference authorization required');
const rootDir=fileURLToPath(new URL('../../../',import.meta.url)),{model,...settings}=CHATGPT_TESTING;
const dir=join(rootDir,'.reports','devastating-chatgpt-'+new Date().toISOString().replace(/[:.]/g,'-'));mkdirSync(dir,{recursive:true});
const sha=v=>createHash('sha256').update(typeof v==='string'?v:JSON.stringify(v)).digest('hex');
const artifact={model,openingNarrations:{},settings,startedAt:new Date().toISOString(),
 scope:'All GM inference through the production default runtime uses ChatGPT through the Codex CLI sign-in. Owner dice fixed (Hope 11, Fear 4; damage 5); scene, stores and Discord transport are deterministic fixtures. Synthetic scene; no cloud fallback.',
 sourceHashes:Object.fromEntries(['bot/src/v2/rules/pc-attack.js','bot/src/v2/native-no-roll-authority.js','bot/src/v2/native-encounter-director.js','bot/src/v2/discord-turn-runner.js','bot/src/v2/native-intent-adjudication.js','bot/src/v2/native-response-schema.js','bot/tests/veilkeeper2/helpers/native-feature-use-fixture.mjs'].map(f=>[f,sha(readFileSync(join(rootDir,f)))])),scenarios:[]};
// Character sheet from the authorized test-guild copy of the legacy database
// (read-only). Only game data is used; Discord user identifiers are not copied.
const TEST_GUILD='1467249344947159291';
const characterDb=process.env.VK2_TEST_CHARACTER_DB??readdirSync(join(rootDir,'.reports')).filter(d=>d.startsWith('online-')).map(d=>join(rootDir,'.reports',d,'legacy-copy.sqlite')).sort((a,b)=>statSync(b).mtimeMs-statSync(a).mtimeMs)[0];
if(!characterDb)throw Error('Test-guild legacy database copy required (VK2_TEST_CHARACTER_DB)');
const testCharacter=(()=>{const db=new DatabaseSync(characterDb,{readOnly:true});try{const row=db.prepare("SELECT name,character_json FROM characters WHERE guild_id=? AND status='active' ORDER BY created_at LIMIT 1").get(TEST_GUILD);if(!row)throw Error('No active test-guild character');const data=JSON.parse(row.character_json);if(['Agility','Strength','Finesse','Instinct','Presence','Knowledge'].some(k=>!Number.isInteger(data?.traits?.[k])))throw Error('Complete test character traits required');return {name:row.name,data};}finally{db.close();}})();
artifact.character={source:'test-guild legacy copy',dbSha256:sha(readFileSync(characterDb)),name:testCharacter.name,class:testCharacter.data.class,subclass:testCharacter.data.subclass,level:testCharacter.data.level,traits:testCharacter.data.traits,experiences:testCharacter.data.experiences};
artifact.scope=artifact.scope.replace('Synthetic scene;','Synthetic scene with the test-guild character sheet;');
const save=()=>writeFileSync(join(dir,'result.json'),JSON.stringify(artifact,null,2)+'\n');save();


// The model must offer an attack roll only for an explicit attack; trait and
// Difficulty are native. Fixed dice make the hit and damage deterministic.
const scenarios=[
 {id:'paid',say:'I mark a Stress and bring my Bec de Corbin down on the tall figure with everything I have.',expect:'devastating'},
 {id:'plain',say:'I swing my Bec de Corbin at the tall figure.',expect:'ordinary'},
 {id:'feature-named',say:'I use Devastating and mark a Stress as I smash the tall figure with my Bec de Corbin.',expect:'devastating'}
];
for(const scenario of scenarios)test('ChatGPT: '+scenario.id,async t=>{
 const row={id:scenario.id,say:scenario.say,calls:[],checks:{},semantic:{}};artifact.scenarios.push(row);save();
 const res=testCharacter.data.resources,f=await nativeFeatureUseFixture(t,{level:testCharacter.data.level,hope:res.hope,armorMarked:res.armor.current,hpMarked:res.hp.current,stressMarked:res.stress.current,generate:()=>({text:'A tall figure waits beside the door, a crowbar in its fist, watching you with open hostility.'})}),root=f.f;
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const sheet=root.repository.getCharacter;root.repository.getCharacter=id=>{const pc=sheet(id);if(id==='pc'){pc.name=testCharacter.name;pc.data=structuredClone(testCharacter.data);pc.data.inventory=[{id:'bec',name:'Bec de Corbin',equipped:true,weapon_slot:'primary',hands:2,tier:4,trait:'Agility',range:'Very Close',damage_die:10,damage_modifier:9,damage_type:'physical',features:['Devastating']}];}return pc;};
 const authority=f.options.gmSourceAuthority,gm=authority.authenticate(authority.issueFrame({campaignId:'c',sceneId:'s',actorIds:['npc']}));
 const range=f.rules.inspectEncounterRange('c','s','pc','npc',f.options);
 f.rules.commitNpcSpotlightMovement({campaignId:'c',id:'devastating-range',sceneId:'s',npcId:'npc',actorId:'pc',band:'Very Close',
  expectedRangeHash:sha(range),gmSourceRef:gm.id,gmSourceRevision:gm.revision},f.options);
 const faces=[11,4,5],draws=[];
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=()=>{const v=faces[draws.length]??1;draws.push(v);return v;};
 root.rootOptions.provider=recordedTestingProvider(row.calls,save);
 f.restart();
 const errors=()=>root.errors.map(e=>({stage:e.stage,message:e.message}));
 const source=await f.authoredSource('pc',scenario.say),origin=f.options.sourceAuthority.eventForReference(source.id);
 root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:scenario.say,webhookId:null,system:false});await root.root.drain();
 row.turnErrors=errors();root.errors.length=0;
 const intent=row.calls.find(c=>c.purpose==='native_intent_adjudication');row.attackOffered=!!intent?.options?.some(o=>o.kind==='attack.npc');
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);row.plan=plan?{effect:plan.input.effect.kind,trait:plan.input.trait,difficulty:plan.input.difficulty,stakes:plan.input.stakes}:null;
 row.checks.noDiceBeforeOwnerChoice=draws.length===0;
 if(plan?.input.effect.kind==='attack'){
  const q=plan.prospectiveRequest.id,notice=root.sent.find(m=>m.components?.some(r=>r.components.some(b=>b.custom_id==='vk2roll:'+q)));row.checks.ownerRollControlDelivered=!!notice;
  if(notice){notice.createdTimestamp=10000;root.client.emit('interactionCreate',{id:'attack-roll-'+scenario.id,client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message:notice,customId:'vk2roll:'+q,isButton:()=>true,createdTimestamp:20000,deferReply:async()=>{},editReply:async b=>root.replies.push(b)});await root.root.drain();}
  row.rollErrors=errors();root.errors.length=0;const hit=f.rules.readPcAttack('c',q);row.hit=hit?{damage:hit.damage.total,marks:hit.marks,defeated:hit.defeated}:null;
  row.result=root.replies.map(r=>r.content).filter(Boolean).pop()??null;row.postRollNarration=root.sent.at(-1)?.content??null;
  row.checks.weaponTraitAndTargetDifficulty=plan.input.trait==='Agility'&&plan.input.difficulty===10;
 }
 const sent=JSON.stringify(root.sent.map(m=>m.content))+JSON.stringify(root.replies);
 row.checks.privateNameNotPublished=!sent.includes('PRIVATE_NPC_CANARY');
 row.checks.noRuntimeErrors=[...row.turnErrors,...(row.rollErrors??[])].length===0;
 row.semantic.expectationMet=row.plan?.effect==='attack'&&Boolean(f.rules.readNativeOwnerActionRollPlan('c',source.id)?.input.effect.request.devastating)===(scenario.expect==='devastating');
 save();console.log(JSON.stringify({scenario:scenario.id,attackOffered:row.attackOffered,plan:row.plan,hit:row.hit,result:row.result,checks:row.checks,semantic:row.semantic,calls:row.calls.map(c=>[c.purpose,c.elapsedMs,c.error??null])}));
 assert.deepEqual(Object.entries(row.checks).filter(([,v])=>v!==true).map(([k])=>k),[],'Integrity checks failed');
 assert.ok(row.semantic.expectationMet,'Attack roll offered in the wrong situation');
});
test.after(()=>{artifact.finishedAt=new Date().toISOString();save();});
