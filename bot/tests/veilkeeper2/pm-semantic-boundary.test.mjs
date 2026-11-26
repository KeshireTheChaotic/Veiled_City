import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createProseMaterialReview} from '../../src/v2/prose-material-review.js';
import {createModelGateway} from '../../src/v2/model-gateway.js';
import {parseMaterialOutput} from '../../src/v2/semantic-material.js';
const audience={campaign:'c',scene:'s',recipients:['u']};
const claim=(excerpt,kind,receipt=null)=>({segment:0,excerpt,kind,receipt});
const envelope=(narration,material_claims)=>({text:JSON.stringify({narration,material_claims})});
test('native disposition is invariant to paraphrase given identical semantic findings and evidence',()=>{
 const review=createProseMaterialReview();
 for(const [kind,variants] of [['pc_agency',['You nod.','You incline your head.','Without hesitation, your hand finds the latch.','Silence is all the answer you give.']],['pc_inner_state',['You are afraid.','Dread takes root in your mind.']],['mechanical_result',['You take 3 damage.','Mark three hit points.','Your Hope increases by one.']]]){
  for(const text of variants){const parsed=parseMaterialOutput(envelope(text,[claim(text,kind)]));const [row]=review.review(parsed.text,audience,parsed);assert.equal(row.status,'withheld');assert.equal(row.issues[0].kind,kind);}
 }
 for(const text of ['Would you nod?','The clerk says you agreed.','You can hear rain.'])assert.equal(review.review(text,audience,{materialClaims:[]})[0].status,'screened');
});
test('no unstructured final narration, missing claims, duplicate spans or arbitrary fields silently clear the gate',()=>{
 for(const bad of [{text:'Unstructured draft'},{text:'{"narration":"A door."}'},{text:'{"narration":"A door.","material_claims":[],"extra":true}'},envelope('Door. Door.',[claim('Door.','pc_agency')]),envelope('A door.',[claim('Not in narration','pc_agency')]),envelope('A door.',[claim('A door.','pc_agency',{ref:'fake',effect:'resource_spent',resource:'hope',amount:1})])])assert.throws(()=>parseMaterialOutput(bad));
 assert.throws(()=>createProseMaterialReview().review('A door.',audience),/structured semantic/);
});
test('real gateway accepts closed JSON envelope in one ordinary call and rejects plain text without fallback',async()=>{
 const packet={trace_id:'trace',records:[],utterance:'What do I see?'},grant={},authority={inspect:()=>packet};let calls=0;
 const gateway=createModelGateway({contextAuthority:authority,provider:{async generate(input){calls++;assert.equal(input.materialProtocol,true);return envelope('Rain beads on the window.',[]);}}});
 const handle=await gateway.generate(grant),draft=gateway.inspect(handle);assert.equal(calls,1);assert.equal(draft.text,'Rain beads on the window.');assert.deepEqual(draft.materialClaims,[]);
 const invalid=createModelGateway({contextAuthority:authority,provider:{async generate(){return {text:'Rain.'};}}});await assert.rejects(()=>invalid.generate(grant),/Structured semantic narration/);
});
test('audited semantic modules do not reintroduce regex-based language interpretation',()=>{
 for(const file of ['prose-material-review.js','native-action-authority.js','npc-speech-lineage.js','npc-decision-planner.js','rules/feature-roll-source.js','character-packages.js']){
  const source=readFileSync(new URL('../../src/v2/'+file,import.meta.url),'utf8');
  assert.doesNotMatch(source,/new RegExp|\.matchAll\(|\.match\(|\/\^You spent|PORTRAYAL:|characterCanonMatch|make \\?\(\?:a/,'language scanner returned in '+file);
 }
});
