// NC7 cc live timing launcher: test guild only, fresh isolated native dir, no token/IDs-of-interaction-token logged.
import {performance} from 'node:perf_hooks';
import {appendFileSync,existsSync,readFileSync} from 'node:fs';
import {parseEnv} from 'node:util';
import {fileURLToPath} from 'node:url';
import {Client,GatewayIntentBits} from 'discord.js';
import {startNative} from '../../src/v2/native-start.js';
if(!process.env.NC7_OUT)throw Error('NC7_OUT output directory required');
const here=process.env.NC7_OUT.replaceAll('\\','/').replace(/\/?$/,'/');
const log=here+'timing.jsonl',dir=here+'native-'+(process.env.NC7_RUN??'a');
if(existsSync(dir))throw Error('native dir must be fresh');
const t0=performance.now(),now=()=>+(performance.now()-t0).toFixed(1);
const rec=o=>{appendFileSync(log,JSON.stringify({t:now(),wall:Date.now(),...o})+'\n');};
const route=(path,method)=>{ // categories only; never the token
 if(/\/interactions\/\d+\/[^/]+\/callback/.test(path))return 'interaction_callback';
 if(/\/webhooks\/\d+\/[^/]+\/messages\/@original/.test(path)||/\/webhooks\/\d+\/[^/]+\/messages\/%40original/.test(path))return 'webhook_original_'+method;
 if(/\/webhooks\//.test(path))return 'webhook_other_'+method;
 if(/\/guilds\/\d+\/members\/\d+$/.test(path))return 'member_get';
 if(/\/guilds\/\d+\/members$/.test(path))return 'members_list';
 if(/\/guilds\/\d+\/roles$/.test(path))return 'roles';
 if(/\/guilds\/\d+$/.test(path))return 'guild';
 if(/\/channels\/\d+\/messages/.test(path))return 'channel_messages_'+method;
 if(/\/channels\/\d+$/.test(path))return 'channel';
 return 'other_'+method;
};
const env={...process.env,VK2_NATIVE:'1',VK2_RESUME:'0',VK2_NATIVE_DIR:dir,VK2_GUILD_LEASE_DIR:'D:/Library/Development/Veiled_City_2/baseline/.vk2-runtime-leases',
 VK2_ENV_FILE:'D:/Library/Development/Veiled_City/bot/.env',VK2_ALLOWED_GUILD_ID:'1467249344947159291',
 VK2_QUALIFICATION_CHANNEL_ID:'1555291485682008137',VK2_QUALIFICATION_BOT_ID:'1555295975042457702',
 VK2_QUALIFICATION_READER_IDS:'512114528889339919',VK2_QUALIFICATION_ACTOR_IDS:'512114528889339919',VK2_GM_USER_IDS:'512114528889339919',
 VK2_QUALIFICATION_SYNTHETIC_IMPORT:'1',VK2_QUALIFICATION_IMPORT_PATH:fileURLToPath(new URL('../../../.reports/nc05-synthetic-packet-20261206/nc7-synthetic-archivist.json',import.meta.url)),
 VK2_QUALIFICATION_IMPORT_SHA256:'75ee3d2ea5af842f7fbc3f04356309458651e31292b4c034a3c197d279199b20',
 AI_AUTH_MODE:'chatgpt',VK2_PROVIDER:'chatgpt',VK2_INFERENCE:process.env.VK2_INFERENCE??'1',VK2_MAX_TURNS:process.env.VK2_MAX_TURNS??'10'};
let ctr=0;
function createClient(){
 const client=new Client({intents:[GatewayIntentBits.Guilds,GatewayIntentBits.GuildMembers,GatewayIntentBits.GuildMessages,GatewayIntentBits.MessageContent]});
 client.on('raw',p=>{if(p?.t==='INTERACTION_CREATE'){const d=p.d,created=Number((BigInt(d.id)>>22n)+1420070400000n);rec({ev:'gateway_interaction',iid:d.id.slice(-6),name:d.data?.name,sub:d.data?.options?.[0]?.name,ageAtGatewayMs:Date.now()-created});}
  else if(p?.t==='MESSAGE_CREATE')rec({ev:'gateway_message',mid:p.d.id.slice(-6),bot:!!p.d.author?.bot});});
 const inner=client.emit.bind(client); // becomes the qualification guard's inner emit
 client.emit=(name,...a)=>{if(name==='interactionCreate')rec({ev:'guard_passed_interaction',iid:a[0]?.id?.slice(-6)});if(name==='messageCreate')rec({ev:'guard_passed_message'});return inner(name,...a);};
 client.rest.on('rateLimited',d=>rec({ev:'sdk_rate_limited',route:d.route,method:d.method,limit:d.limit,timeToReset:d.timeToReset,global:d.global}));
 const o=client.rest.options,raw=o.makeRequest.bind(o);
 o.makeRequest=async(url,req)=>{const n=++ctr,u=new URL(url),r=route(u.pathname,req?.method);const s=performance.now();rec({ev:'http_start',n,r});
  try{const res=await raw(url,req);rec({ev:'http_end',n,r,status:res?.status,ms:+(performance.now()-s).toFixed(1),date:res?.headers?.get?.('date')});return res;}
  catch(e){rec({ev:'http_error',n,r,ms:+(performance.now()-s).toFixed(1),err:e?.name});throw e;}};
 return client;
}
rec({ev:'start',dir:dir.split('/').pop()});
const loadEnvFile=f=>{for(const [k,v] of Object.entries(parseEnv(readFileSync(f,'utf8'))))if(env[k]===undefined)env[k]=v;};
const app=await startNative({env,createClient,loadEnvFile,onError:(e,ctx)=>{rec({ev:'native_error',msg:String(e?.message).slice(0,160),stage:ctx?.stage,boundary:e?.qualificationBoundary,qstage:e?.qualificationStage,qhttp:e?.qualificationHttpStatus,qcode:e?.qualificationDiscordCode});console.error('native-error',e?.message,ctx?.stage??'');}});
// Outer wrapper: entry into guard makeRequest (after SDK queue, before second audience refresh)
const o=app.client.rest.options,guard=o.makeRequest.bind(o);
o.makeRequest=async(url,req)=>{const u=new URL(url),r=route(u.pathname,req?.method);if(r==='interaction_callback'||r.startsWith('webhook')||r.startsWith('channel_messages'))rec({ev:'guard_request_entry',r});return guard(url,req);};
rec({ev:'ready',status:app.qualification?.status?.(),user:app.client.user?.id===env.VK2_QUALIFICATION_BOT_ID});
console.log('nc7-ready',app.qualification?.status?.());
setInterval(()=>{const s=app.qualification?.status?.();if(s!=='active'){rec({ev:'guard_status',s});console.log('guard',s);}},5000).unref();
const stop=()=>{rec({ev:'closing'});void app.close().finally(()=>{rec({ev:'closed'});process.exit(0);});};
for(const sig of ['SIGINT','SIGTERM','SIGBREAK'])process.once(sig,stop);
process.stdin.on('data',d=>{if(String(d).trim()==='q')stop();});
setInterval(()=>{if(existsSync(here+'STOP'))stop();},1000);
