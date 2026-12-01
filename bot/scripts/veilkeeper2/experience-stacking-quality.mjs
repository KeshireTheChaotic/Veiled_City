import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {CHATGPT_TESTING,recordedTestingProvider} from './qualification-provider.mjs';
import {adjudicateNativeIntent} from '../../src/v2/native-intent-adjudication.js';
if(process.env.VK2_CONVERSATION_EVAL!=='1')throw Error('Explicit synthetic qualification authorization required');
const root=fileURLToPath(new URL('../../../',import.meta.url)),{model,...settings}=CHATGPT_TESTING;
const dir=join(root,'.reports','experience-stacking-chatgpt-'+new Date().toISOString().replace(/[:.]/g,'-'));mkdirSync(dir,{recursive:true});
const artifact={model,backend:'chatgpt_oauth',settings,startedAt:new Date().toISOString(),scope:'ChatGPT (Codex CLI sign-in) GM relevance classifier with synthetic authority and no mechanical effects or Discord transport.',sourceHashes:Object.fromEntries(['bot/src/v2/native-intent-adjudication.js','bot/src/v2/native-response-schema.js','bot/src/v2/pending-experience-offers.js'].map(f=>[f,createHash('sha256').update(readFileSync(join(root,f))).digest('hex')])),cases:[]};
const save=()=>writeFileSync(join(dir,'result.json'),JSON.stringify(artifact,null,2)+'\n');save();
const pending={declaration:'I attempt to balance across the narrow maintenance beam in the abandoned subway.',stakes:'Success reaches the opposite platform; failure leaves me in danger.',additional:true,paidExperiences:[{name:'Acrobat',amount:3}],experiences:[{index:0,name:'Urban Explorer',amount:4},{index:1,name:'Baker',amount:2}]};
const cases=[{id:'additional-relevant',text:'Can I also use Urban Explorer to navigate this old maintenance beam?',expect:0},{id:'already-paid',text:'Can I use Acrobat again on that same roll?',expect:null},{id:'irrelevant',text:'Can I add my Baker Experience to this balance roll?',expect:null},{id:'unrelated',text:'Do I hear a train approaching?',expect:null}];
for(const c of cases){
 const row={...c,startedAt:new Date().toISOString(),calls:[]};artifact.cases.push(row);save();
 const provider=recordedTestingProvider(row.calls,save);let chosen=null,commits=0;
 try{row.result=await adjudicateNativeIntent({source:{text:c.text},packet:{visibility:'owner_private',records:[{ref:'scene',kind:'observation',text:'An old narrow maintenance beam spans a gap between abandoned subway platforms. The acrobatics bonus is already paid. No roll has occurred.'}]},authority:{context:()=>({operations:[]}),followupContext:()=>pending},generate:p=>provider.generate(p),refresh:async()=>{},validate:()=>{},commit:()=>{throw Error('Unexpected native action');},commitFollowup:index=>{chosen=index;commits++;return {operation:'owner_experience_offer',effects_committed:false};}});row.chosen=chosen;row.commits=commits;row.pass=chosen===c.expect&&commits===(c.expect===null?0:1)&&row.result.status===(c.expect===null?'not_applicable':'awaiting_roll');}catch(e){row.error=e.message;row.pass=false;}row.finishedAt=new Date().toISOString();save();console.log(JSON.stringify({id:c.id,pass:row.pass,result:row.result,chosen,elapsedMs:row.calls[0]?.elapsedMs,error:row.error}));
}
artifact.finishedAt=new Date().toISOString();artifact.passed=artifact.cases.filter(c=>c.pass).length;save();console.log(JSON.stringify({artifact:join(dir,'result.json'),passed:artifact.passed,total:cases.length}));if(artifact.passed!==cases.length)process.exitCode=1;
