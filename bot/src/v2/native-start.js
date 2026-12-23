// Rule reference (native audit):
// Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 2, 6, 7: control, attendance, knowledge and resource authority
// ENGINE/PERSISTENCE_SCHEMA.md: Save rule and Never cross the firewall. Infrastructure delegates specific mechanics
// no independent SRD rule asserted.
import {pathToFileURL} from 'node:url';
import {readFileSync,existsSync,lstatSync} from 'node:fs';
import {join,isAbsolute} from 'node:path';
import {parseEnv} from 'node:util';
import {enabled,nativeOptions} from './runtime-options.js';
import {restrictedQualificationOptions,installRestrictedDiscordQualification} from './restricted-discord-qualification.js';
import {prepareRuntimeDirectory} from './runtime-directory.js';
import {acquireGuildRuntimeLease,defaultGuildLeaseDirectory} from './guild-runtime-lease.js';
import {randomInt,createHash} from 'node:crypto';
import {prepareStartingCharacter} from './starting-character-preparation.js';
import {Client,GatewayIntentBits} from 'discord.js';
import {openNativeCampaignRepository} from './native-campaign-repository.js';
import {createNativeRoot} from './native-root.js';
import {createOpenAIResponsesProvider} from './openai-provider.js';
import {createOllamaProvider} from './ollama-provider.js';
import {createChatGptOAuthClient} from './chatgpt-oauth-client.js';
import {createGeminiProvider} from './gemini-provider.js';
import {createCallBudget} from './provider-budget.js';
/** Inference defaults on; VK2_INFERENCE=0 disables it. ChatGPT OAuth is the default.
 * VK2_PROVIDER=ollama, gemini or openai explicitly selects an alternative.
 * VK2_MAX_TURNS (1-100) bounds remote calls. Native ChatGPT defaults to 25
 * attempted calls per process. Explicit Ollama can run continuously.
 * VK2_CONTINUOUS_LOCAL=0 restores its ten-call cap.
 * Remote calls always retain the qualification cap. Live turns publish autonomously.
 * VK2_NO_SEND=1 is shadow mode.
 */
export async function createOpenAIProviderFromEnv(env){
  if(env.VK2_CONTINUOUS_LOCAL==='1')throw new Error('Continuous inference is restricted to local Ollama');
  const chatgpt=String(env.AI_AUTH_MODE??'').trim().toLowerCase()==='chatgpt',{OPENAI_API_KEY:apiKey}=env,model=env.VK2_MODEL||(chatgpt?env.OPENAI_GM_MODEL:null),maxCalls=Number(env.VK2_MAX_TURNS??10);
  if(!model||!chatgpt&&!apiKey)throw new Error(chatgpt?'AI_AUTH_MODE=chatgpt requires VK2_MODEL or OPENAI_GM_MODEL':'VK2_INFERENCE=1 requires OPENAI_API_KEY and VK2_MODEL');
  if(!Number.isSafeInteger(maxCalls)||maxCalls<1||maxCalls>100)throw new Error('VK2_MAX_TURNS must be 1-100');
  // ChatGPT mode reuses the legacy Codex-login client: local testing only, no API key or spend.
  const client=chatgpt?(await import('../frameworks/ai-provider/public.js')).createChatGptClient({timeoutMs:60000}):new (await import('openai')).default({apiKey});
  return createCallBudget(createOpenAIResponsesProvider({client,model,maxOutputTokens:1024,timeoutMs:60000}),{maxCalls});
}
const readModelConfig=()=>JSON.parse(readFileSync(new URL('./model-config.json',import.meta.url),'utf8'));
const selectedProvider=(env,config=readModelConfig())=>String(env.VK2_PROVIDER??config.provider).trim().toLowerCase();
function geminiKey(env){
  if(env.GEMINI_API_KEY!==undefined)return env.GEMINI_API_KEY;
  const file=env.VK2_GEMINI_ENV_FILE||(env.LOCALAPPDATA?join(env.LOCALAPPDATA,'Veilkeeper','Secrets','gemini.env'):null);
  if(!file)return undefined;
  try{return parseEnv(readFileSync(file,'utf8')).GEMINI_API_KEY;}
  catch{throw new Error('Gemini key file unavailable; configure GEMINI_API_KEY or VK2_GEMINI_ENV_FILE');}
}
/** ChatGPT OAuth is the default; alternatives require explicit selection, never fallback. */
export async function createProviderFromEnv(env,{createChatGptClient=createChatGptOAuthClient}={}){
  const config=readModelConfig();
  const provider=selectedProvider(env,config);
  if(provider==='chatgpt'){
    if(env.VK2_CONTINUOUS_LOCAL==='1')throw new Error('Continuous inference is restricted to local Ollama');
    const maxCalls=Number(env.VK2_MAX_TURNS??25);
    if(!Number.isSafeInteger(maxCalls)||maxCalls<1||maxCalls>100)throw new Error('VK2_MAX_TURNS must be 1-100');
    return createCallBudget(createOpenAIResponsesProvider({client:createChatGptClient(),model:env.VK2_MODEL||env.VK2_CHATGPT_MODEL||config.chatgptModel,reasoningEffort:env.VK2_CHATGPT_EFFORT||config.chatgptReasoningEffort,maxOutputTokens:config.chatgptMaxOutputTokens,timeoutMs:config.chatgptTimeoutMs}),{maxCalls});
  }
  if(provider==='openai')return createOpenAIProviderFromEnv(env);
  if(provider==='gemini'){
    if(env.VK2_CONTINUOUS_LOCAL==='1')throw new Error('Continuous inference is restricted to local Ollama');
    const maxCalls=Number(env.VK2_MAX_TURNS??10);
    if(!Number.isSafeInteger(maxCalls)||maxCalls<1||maxCalls>100)throw new Error('VK2_MAX_TURNS must be 1-100');
    return createCallBudget(createGeminiProvider({apiKey:geminiKey(env),model:env.VK2_MODEL||config.geminiModel,thinkingLevel:env.VK2_GEMINI_THINKING_LEVEL||config.geminiThinkingLevel,maxOutputTokens:config.geminiMaxOutputTokens??4096,timeoutMs:config.geminiTimeoutMs}),{maxCalls});
  }
  if(provider!=='ollama')throw new Error('VK2_PROVIDER must be chatgpt, ollama, openai or gemini');
  if(env.VK2_CONTINUOUS_LOCAL!==undefined&&!['0','1'].includes(env.VK2_CONTINUOUS_LOCAL))throw new Error('VK2_CONTINUOUS_LOCAL must be 0 or 1');
  const continuous=enabled(env,'VK2_CONTINUOUS_LOCAL',env.VK2_MAX_TURNS===undefined);
  if(continuous&&env.VK2_MAX_TURNS!==undefined)throw new Error('Continuous local play and VK2_MAX_TURNS qualification cap are mutually exclusive');
  const maxCalls=Number(env.VK2_MAX_TURNS??10);
  if(!Number.isSafeInteger(maxCalls)||maxCalls<1||maxCalls>100)throw new Error('VK2_MAX_TURNS must be 1-100');
  const model=env.VK2_MODEL||env.OLLAMA_MODEL||config.model,isDefaultModel=model===config.model;
  const local=createOllamaProvider({model,baseUrl:env.OLLAMA_HOST||config.baseUrl,thinking:config.thinking??false,maxOutputTokens:isDefaultModel?(config.maxOutputTokens??1024):4096,timeoutMs:config.timeoutMs??120000,contextLength:isDefaultModel?config.contextLength:undefined,batchSize:isDefaultModel?config.batchSize:undefined});
  return continuous?local:createCallBudget(local,{maxCalls});
}
/** Explicit GM configuration for campaigns whose record names no GM role: VK2_GM_ROLE_ID, VK2_GM_USER_IDS
 * (comma-separated user ids) and/or VK2_GM_ALLOW_ADMINISTRATORS=1. All are opt-in; none is inferred.
 */
export function gmPolicyFromEnv(env){
  const ids=String(env.VK2_GM_USER_IDS??'').split(',').map(v=>v.trim()).filter(Boolean),role=env.VK2_GM_ROLE_ID?.trim()||null;
  if(role&&!/^\d{5,25}$/.test(role)||ids.some(v=>!/^\d{5,25}$/.test(v)))throw new Error('VK2_GM_ROLE_ID and VK2_GM_USER_IDS must be Discord ids');
  return {gmRoleId:role,gmUserIds:ids,allowAdministrators:env.VK2_GM_ALLOW_ADMINISTRATORS==='1'};
}
/** Current native start. The campaign and character source lives in campaign.sqlite
 * inside the native directory. Existing current manifests resume by default;
 * VK2_RESUME=0 requires fresh state. Required: VK2_NATIVE_DIR, DISCORD_TOKEN,
 * VK2_ALLOWED_GUILD_ID and explicit GM policy. No external database is opened.
 * Natural-message inference publishes autonomously after native validation.
 * VK2_NO_SEND=1 selects explicit shadow testing; it is not a Human-GM approval mode.
 * Native launchers share a local guild lease across worktrees/data directories.
 * Packaged/custom layouts require VK2_GUILD_LEASE_DIR, identical for all launchers.
 * Private imports, Director, integrated rules and supported feature rolls default on.
 * Only complete current-version stores are admitted. Restore needs the exact reviewed snapshot hash.
 */
export async function startNative({env=process.env,createClient=()=>new Client({intents:[GatewayIntentBits.Guilds,GatewayIntentBits.GuildMembers,GatewayIntentBits.GuildMessages,GatewayIntentBits.MessageContent]}),openRepository=openNativeCampaignRepository,createRoot=createNativeRoot,createProvider=createProviderFromEnv,loadEnvFile=process.loadEnvFile.bind(process),rng=sides=>randomInt(1,sides+1),onError=error=>console.error('native-error',error?.message)}={}){
  if(!enabled(env,'VK2_NATIVE'))throw new Error('VK2_NATIVE=0 disables native startup; use npm run start:legacy explicitly if needed');
  // Optional environment file: loaded by path; existing environment values win.
  if(env.VK2_ENV_FILE)loadEnvFile(env.VK2_ENV_FILE);
  const settings=nativeOptions(env);
  if(settings.inference&&selectedProvider(env)==='gemini'&&env.VK2_GEMINI_ALLOW_LIVE!=='1')throw new Error('Gemini live startup requires explicit VK2_GEMINI_ALLOW_LIVE=1 after reviewing cloud data-use terms');
  if(!settings.native)throw new Error('VK2_NATIVE=0 disables native startup');
  const {VK2_NATIVE_DIR:directory,DISCORD_TOKEN:token,VK2_ALLOWED_GUILD_ID:guildId}=env;
  const inferenceDeadlineMs=Number(env.VK2_TURN_INFERENCE_DEADLINE_MS??120000);
  if(!Number.isSafeInteger(inferenceDeadlineMs)||inferenceDeadlineMs<1000||inferenceDeadlineMs>600000)throw new Error('VK2_TURN_INFERENCE_DEADLINE_MS must be 1000-600000');
  if(!directory||!token)throw new Error('VK2_NATIVE_DIR and DISCORD_TOKEN are required');
  if(!/^\d{5,25}$/.test(guildId??''))throw new Error('VK2_ALLOWED_GUILD_ID (the single guild to serve) is required');
  const qualificationScope=restrictedQualificationOptions(env,guildId);
  if(qualificationScope&&(env.VK2_RESUME!=='0'||existsSync(join(directory,'runtime.sqlite'))))throw Error('Restricted online qualification requires a fresh isolated native directory');
  if(qualificationScope&&settings.inference&&(!/^(?:[1-9]|1\d|2[0-5])$/.test(env.VK2_MAX_TURNS??'')||env.VK2_CONTINUOUS_LOCAL==='1'))throw Error('Restricted online qualification requires an explicit bounded inference budget of 1-25 calls');
  let reviewedPacket=null;
  if(qualificationScope?.reviewedImport){
    const {path,sha256}=qualificationScope.reviewedImport;
    if(!isAbsolute(path)||/^[/\\]{2}/.test(path))throw Error('Exact reviewed local synthetic packet required');
    try{const stat=lstatSync(path);if(!stat.isFile()||stat.size<1||stat.size>65536)throw Error();reviewedPacket=readFileSync(path);if(reviewedPacket.length!==stat.size||createHash('sha256').update(reviewedPacket).digest('hex')!==sha256)throw Error();prepareStartingCharacter(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(reviewedPacket)));}catch{throw Error('Exact reviewed local synthetic packet required');}
  }
  const gmPolicy=gmPolicyFromEnv(env);if(!gmPolicy.gmRoleId&&!gmPolicy.gmUserIds.length&&!gmPolicy.allowAdministrators)throw Error('Explicit native GM policy required');
  const guildLease=acquireGuildRuntimeLease({guildId,directory:env.VK2_GUILD_LEASE_DIR??defaultGuildLeaseDirectory()});let runtime,privateImportsEnabled=false,ready=false;
  try{runtime=prepareRuntimeDirectory({directory,guildId,resume:enabled(env,'VK2_RESUME',existsSync(join(directory,'runtime.sqlite')))});const manifest=runtime.inspectManifest(),restored=manifest.restoration;ready=manifest.phase==='ready';privateImportsEnabled=settings.privateImports;if(manifest.phase==='ready'&&privateImportsEnabled&&!manifest.stores.some(s=>s.name==='private-hooks.sqlite'))throw new Error('Existing runtime lacks its required private import store');if(restored&&env.VK2_RESTORED_SNAPSHOT_HASH!==restored.snapshotHash)throw new Error('Restored runtime requires explicit VK2_RESTORED_SNAPSHOT_HASH review before login');}catch(error){try{runtime?.close();}finally{guildLease.close();}throw error;}
  let repository,client,root,qualification;
  async function closeResources(){qualification?.close();try{root?.close();}finally{try{repository?.close();}finally{try{await client?.destroy?.();}finally{try{runtime.close();}finally{guildLease.close();}}}}}
  try{
    const provider=settings.inference?await createProvider(env):null;
    repository=openRepository(join(runtime.directory,'campaign.sqlite'),{campaignId:guildId});
    const config=repository.getCampaign(guildId);
    if(ready&&!config)throw Error('Saved native campaign configuration required');
    if(config){if(config.gm_role_id!==gmPolicy.gmRoleId)throw Error('Saved native campaign GM role differs from configuration');}
    else repository.initializeCampaign({campaignId:guildId,gmRoleId:gmPolicy.gmRoleId,veilExposure:0},{check(){}});
    repository.withValidationSnapshot(()=>repository.listCampaignPartyCharacters(guildId));
    client=createClient();
    if(qualificationScope)qualification=installRestrictedDiscordQualification({client,scope:qualificationScope,reviewedPacket,onError});
    root=createRoot({client,directory:runtime.directory,characterRepository:repository,campaignRepository:repository,rng,provider:qualification?qualification.provider(provider):provider,...(qualification?{qualificationScope:qualification,gmImportFetch:async()=>{throw Error('Remote attachment import is not enabled in restricted qualification');}}:{}),inferenceDeadlineMs,directorEnabled:settings.director,publicationEnabled:settings.publication,privateImportsEnabled,nativeRulesStoreEnabled:settings.rules,nativeFeatureRollsEnabled:settings.featureRolls,allowedGuildIds:new Set([guildId]),gmPolicy,onDraft:(turn,request)=>console.log('native-turn',request.messageId,turn.delivery?.status??'shadow_no_send',...(turn.metrics?.intent?['intent='+turn.metrics.intent.status+(turn.metrics.intent.reason?'/'+turn.metrics.intent.reason:'')]:[]),...(Number.isSafeInteger(turn.metrics?.modelCalls)?['calls='+turn.metrics.modelCalls]:[])),onError,onGenerationFailure:onError,handleOtherCommand:async()=>false,handleOtherComponent:async()=>false});
    if(qualification)qualification.bindSceneStore(root.sceneStore);
    runtime.seal();await client.login(token);
    if(qualification)await qualification.activate();
  }catch(error){await closeResources();throw error;}
  let closed=false;
  return Object.freeze({client,root,runId:runtime.runId,...(qualification?{qualification}:{}),async close(){if(closed)return;closed=true;await closeResources();}});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const app=await startNative();
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{void app.close().finally(()=>process.exit(0));});
}
