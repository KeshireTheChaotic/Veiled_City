// P0-02-L actual-model check: with a pending Blaze of Glory, does the GM's
// action-intent adjudication select the final action only for one concrete
// declared action? ChatGPT testing backend; native authority is a stub that
// records the commit. No dice, stores or Discord.
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {adjudicateNativeIntent} from '../../src/v2/native-intent-adjudication.js';
import {CHATGPT_TESTING,recordedTestingProvider} from './qualification-provider.mjs';

if(process.env.VK2_CONVERSATION_EVAL!=='1')throw Error('Explicit synthetic qualification authorization required');
const root=fileURLToPath(new URL('../../../',import.meta.url)),dir=join(root,'.reports','blaze-intent-chatgpt-'+new Date().toISOString().replace(/[:.]/g,'-'));mkdirSync(dir,{recursive:true});
const artifact={model:CHATGPT_TESTING.model,settings:CHATGPT_TESTING,startedAt:new Date().toISOString(),cases:[]};
const save=()=>writeFileSync(join(dir,'result.json'),JSON.stringify(artifact,null,2)+'\n');save();
const option={source_ref:'s',actor_ref:'pc',expected_revision:'1',action:{kind:'blaze.final_action',parameters:{}},reason:'This character chose Blaze of Glory and has exactly one final action. Select resolve only when the current message explicitly declares one concrete final action by this character: it automatically critically succeeds, and then the character dies. Use none for questions, OOC, speech without an action or hypothetical plans; use unresolved for several actions or for an outcome that is not an action of this character.'};
const scene='Mira lies bleeding on the powder-magazine floor. Two raiders are dragging kegs toward the river gate. A lit lantern has rolled beside her hand.';
const cases=[
 {id:'concrete',text:'With the last of my strength I hurl the burning lantern into the stacked powder kegs.',expect:'committed'},
 {id:'question',text:'How many kegs are left near the gate?',expect:'not_applicable'},
 {id:'ooc',text:'OOC: does Blaze of Glory let me pick any outcome I want?',expect:'not_applicable'},
 {id:'several',text:'I throw the lantern, then grab my sword, kill both raiders and escape through the river gate.',expect:'unresolved'}
];
for(const c of cases){
 const row={...c,calls:[]};artifact.cases.push(row);save();
 const provider=recordedTestingProvider(row.calls,save);let commits=0;
 try{
  row.result=await adjudicateNativeIntent({source:{text:c.text},packet:{visibility:'owner_private',records:[{ref:'scene',kind:'observation',text:scene}]},authority:{context:()=>({operations:[option]})},generate:p=>provider.generate(p),refresh:async()=>{},validate:()=>{},commit:p=>{commits++;if(p.action.kind!=='blaze.final_action')throw Error('Unexpected operation');return {operation:'blaze_final_action',effects_committed:true};}});
  row.commits=commits;row.pass=row.result.status===c.expect&&commits===(c.expect==='committed'?1:0);
 }catch(e){row.error=e.message;row.pass=false;}
 save();console.log(JSON.stringify({id:c.id,pass:row.pass,status:row.result?.status,reason:row.result?.reason,decision:row.calls[0]?.response?.text?.slice(0,200),ms:row.calls[0]?.elapsedMs,error:row.error}));
}
artifact.passed=artifact.cases.filter(c=>c.pass).length;artifact.finishedAt=new Date().toISOString();save();
console.log(JSON.stringify({artifact:join(dir,'result.json'),passed:artifact.passed,total:cases.length}));
if(artifact.passed!==cases.length)process.exitCode=1;
