import {helpControlPrefix} from './native-help-offers.js';
import {weaponSwapControlPrefix} from './native-weapon-swap-offers.js';
import {goldTransferControlPrefix} from './native-gold-transfer-offers.js';
import {partyRestControlPrefix} from './native-party-rest-offers.js';
import {advancementControlPrefix} from './native-party-advancement-offers.js';
import {createDiscordAllyRoster} from './discord-ally-roster.js';
import {createDiscordRollCommands} from './discord-roll-commands.js';
import {rollControlPrefix,experienceControlPrefix,followupExperienceControlPrefix,rollReviewControlPrefix} from './discord-roll-control.js';
import {incomingDefensePrefix} from './discord-incoming-defense.js';
import {createDiscordCanonRequests} from './discord-canon-requests.js';
import {createDiscordCostCommands} from './discord-cost-commands.js';
import {createNativeCostWorkflow} from './native-cost-workflow.js';
import {MessageFlags} from 'discord.js';
import {createNativeDeathWorkflow} from './native-death-workflow.js';
import {createDiscordDeathCommands} from './discord-death-commands.js';
import {createDiscordSessionAttendance} from './discord-session-attendance.js';
import {createDiscordGmSession} from './discord-gm-session.js';
import {createDiscordPlayerChannel} from './discord-player-channel.js';
import {createDiscordGmAuthority} from './discord-gm-authority.js';
import {createDiscordCharacterExports} from './discord-character-exports.js';
import {createDiscordGmCharacterExports} from './discord-gm-character-exports.js';
import {createDiscordGmHookImports} from './discord-gm-hook-imports.js';
import {createDiscordCharacterImports} from './discord-character-imports.js';
/** Owns the interaction surface on a fresh native client. The host must route
 * other native commands/components through the supplied callbacks, not install
 * additional peer listeners. Natural message intake is a separate GM surface.
 */
export function createDiscordInteractionRouter({client,nativeDeath,nativeRoll=null,nativeCost=null,nativeSession=null,nativeAllyRoster=null,nativeGm=null,nativeCharacterExports=null,nativeGmCharacterExports=null,nativeGmHookImports=null,nativeCharacterImports=null,allowedGuildIds=null,handleOtherCommand=async()=>false,handleOtherComponent=async()=>false,onError=()=>{}}){
  if(typeof client?.on!=='function'||typeof client?.off!=='function'||typeof client?.listenerCount!=='function'||typeof handleOtherCommand!=='function'||typeof handleOtherComponent!=='function'||typeof onError!=='function'||typeof nativeDeath?.readOwnerRoute!=='function')throw new TypeError('Exclusive native interaction router dependencies required');
  if(client.listenerCount('interactionCreate')!==0)throw new Error('Native interaction router requires an unclaimed client; do not install alongside legacy handlers');
  let workflow,costs,costCommands,rollCommands,rollService,commands,attendance,playerChannel,gmAuthority,gmSession,characterExports,gmCharacterExports,gmHookImports,characterImports,canonRequests,allyRoster,closed=false;const pending=new Map(),denials=new Set(),observed=new WeakSet(),controller=new AbortController();
  const report=(error,event,stage)=>{try{onError(error,{interactionId:event?.id??null,stage});}catch{}};
  try{
    workflow=createNativeDeathWorkflow({...nativeDeath,client,onError,sceneQueue:nativeDeath.sceneQueue??nativeRoll?.sceneQueue??null,onResolved:async(c,ref,o)=>{await rollService?.reactions?.resumeDeath(c,ref,o);const peer=await rollService?.resumePeerDeath?.(c,ref,o);return (await rollService?.resumeSelfDeath?.(c,ref,o))??peer;}});
    commands=createDiscordDeathCommands({...nativeDeath,client,workflow,readRoute:nativeDeath.readOwnerRoute,onError,sceneQueue:nativeDeath.sceneQueue??nativeRoll?.sceneQueue??null});
    if(nativeRoll){
      rollService=nativeRoll.build({wasObserved:e=>observed.has(e),interactionReceipts:nativeDeath.interactionReceipts,sceneQueue:nativeRoll.sceneQueue,onError,presentDeath:workflow.present});
      rollCommands=createDiscordRollCommands({...nativeRoll,client,controller:rollService.controller,defense:rollService.defense,narration:rollService.narration,gmConsequences:rollService.gmConsequences,presentDeath:workflow.present,sceneStore:nativeDeath.sceneStore,interactionReceipts:nativeDeath.interactionReceipts,wasObserved:e=>observed.has(e),onError});
    }
    if(nativeAllyRoster)allyRoster=createDiscordAllyRoster({...nativeAllyRoster,client,interactionReceipts:nativeDeath.interactionReceipts,wasObserved:e=>observed.has(e),onError});
    if(nativeCharacterExports)characterExports=createDiscordCharacterExports({...nativeCharacterExports,client,interactionReceipts:nativeDeath.interactionReceipts,wasObserved:e=>observed.has(e),onError});
    if(nativeCost){costs=createNativeCostWorkflow({...nativeCost,client,allowedGuildIds,onError});costCommands=createDiscordCostCommands({...nativeCost,client,workflow:costs,onError});}
    if(nativeSession){attendance=createDiscordSessionAttendance({...nativeSession,client,sceneStore:nativeDeath.sceneStore,interactionReceipts:nativeDeath.interactionReceipts,onError});playerChannel=createDiscordPlayerChannel({client,readOwnerSession:nativeSession.readOwnerSession,sceneStore:nativeDeath.sceneStore,interactionReceipts:nativeDeath.interactionReceipts,onError});}
    if(nativeGm?.canonStore&&nativeSession)canonRequests=createDiscordCanonRequests({client,sceneStore:nativeDeath.sceneStore,readOwnerSession:nativeSession.readOwnerSession,hookStore:nativeGm.canonStore,wasObserved:e=>observed.has(e),interactionReceipts:nativeDeath.interactionReceipts,onError});
    if(nativeGm){const {readPolicy,clock,leaseMs,checkDispatch,...services}=nativeGm;gmAuthority=createDiscordGmAuthority({client,readPolicy,checkDispatch,...(clock?{clock}:{}),...(leaseMs?{leaseMs}:{})});gmSession=createDiscordGmSession({...services,readGmRoleId:c=>readPolicy(c).gmRoleId,client,gmAuthority,sceneStore:nativeDeath.sceneStore,interactionReceipts:nativeDeath.interactionReceipts,onError});}
    if(nativeGmCharacterExports)gmCharacterExports=createDiscordGmCharacterExports({...nativeGmCharacterExports,client,gmAuthority,interactionReceipts:nativeDeath.interactionReceipts,onError});
    if(nativeCharacterImports)characterImports=createDiscordCharacterImports({...nativeCharacterImports,client,gmAuthority,interactionReceipts:nativeDeath.interactionReceipts,onError});
    if(nativeGmHookImports)gmHookImports=createDiscordGmHookImports({...nativeGmHookImports,client,gmAuthority,interactionReceipts:nativeDeath.interactionReceipts,onError});
  }catch(error){allyRoster?.close();rollCommands?.close();rollService?.close();canonRequests?.close();gmHookImports?.close();characterImports?.close();gmCharacterExports?.close();characterExports?.close();costCommands?.close();costs?.close();gmSession?.close();gmAuthority?.close();playerChannel?.close();attendance?.close();commands?.close();workflow?.close();throw error;}
  async function deny(event,content='This control is unavailable or needs native review. No new action was confirmed.'){
    if(closed||denials.has(event.id))return;denials.add(event.id);if(denials.size>1024)denials.delete(denials.values().next().value);
    try{
      if(!event.deferred&&!event.replied&&typeof event.reply==='function')await event.reply({content,flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}});
      else if(event.ephemeral===true&&typeof event.editReply==='function')await event.editReply({content,allowedMentions:{parse:[]}});
    }catch(error){report(error,event,'private_denial');}
  }
  async function route(event){
    if(closed||event?.client!==client||event.user?.bot!==false||allowedGuildIds&&!allowedGuildIds.has(event.guildId))return;
    try{
      if(event.isChatInputCommand?.()===true){
        if(allyRoster?.claimsRoute(event)){await allyRoster.handle(event);return;}
        if(rollService?.reactions?.claimsRoute(event)){await rollService.reactions.handle(event,{signal:controller.signal});return;}
        if(rollCommands?.claimsRoute(event)){await rollCommands.handle(event,{signal:controller.signal});return;}
        if(canonRequests?.claimsRoute(event)){await canonRequests.handle(event);return;}
        if(characterImports?.claimsRoute(event)){await characterImports.handle(event);return;}
        if(gmHookImports?.claimsRoute(event)){await gmHookImports.handle(event);return;}
        if(gmCharacterExports?.claimsRoute(event)){await gmCharacterExports.handle(event);return;}
        if(characterExports?.claimsRoute(event)){await characterExports.handle(event);return;}
        const claimed=commands.claimsRoute(event),handled=await commands.handle(event);
        if(handled)return;if(claimed){await deny(event);return;}
        if(costCommands&&costCommands.claimsRoute(event)){await costCommands.handle(event);return;}
        if(attendance){const claimedAttendance=attendance.claimsRoute(event),attended=await attendance.handle(event);if(attended)return;if(claimedAttendance){await deny(event);return;}}
        if(playerChannel&&playerChannel.claimsRoute(event)){await playerChannel.handle(event);return;}
        if(gmSession&&gmSession.claimsRoute(event)){await gmSession.handle(event);return;}
        // A registered command no native handler claims still needs its 3 s acknowledgement.
        if(!closed&&!await handleOtherCommand(event,{signal:controller.signal}))await deny(event);
      }else if(typeof event.customId==='string'){
        if(event.customId.startsWith(advancementControlPrefix)){if(rollService?.advancement)await rollService.advancement.handle(event,{signal:controller.signal});else await deny(event);return;}
        if(event.customId.startsWith(partyRestControlPrefix)){if(rollService?.partyRests)await rollService.partyRests.handle(event,{signal:controller.signal});else await deny(event);return;}
        if(event.customId.startsWith(goldTransferControlPrefix)){if(rollService?.goldTransfers)await rollService.goldTransfers.handle(event,{signal:controller.signal});else await deny(event);return;}
        if(event.customId.startsWith(weaponSwapControlPrefix)){if(rollService?.weaponSwaps)await rollService.weaponSwaps.handle(event,{signal:controller.signal});else await deny(event);return;}
        if(event.customId.startsWith(helpControlPrefix)){if(rollService?.help)await rollService.help.handle(event,{signal:controller.signal});else await deny(event);return;}
        if(event.customId.startsWith('vk2react:')||event.customId.startsWith('vk2rc:')){if(rollService?.reactions)await rollService.reactions.handle(event,{signal:controller.signal});else await deny(event);return;}
        if(event.customId.startsWith(incomingDefensePrefix)){if(rollService?.defense?.claimsRoute(event))await rollService.defense.handle(event,{signal:controller.signal});else await deny(event);return;}
        if(rollService?.reactions?.claimsRoute(event)){await rollService.reactions.handle(event,{signal:controller.signal});return;}
        if((event.customId.startsWith(rollControlPrefix)||event.customId.startsWith(experienceControlPrefix)||event.customId.startsWith(followupExperienceControlPrefix)||event.customId.startsWith(rollReviewControlPrefix))){if(rollCommands?.claimsRoute(event))await rollCommands.handle(event,{signal:controller.signal});else await deny(event);return;}
        if(event.customId.startsWith('vk2cost:')&&nativeCost){if(!nativeCost.promptStore.readPrompt(event.customId))await deny(event);return;}
        if(event.customId.startsWith('vk2death:')){if(!nativeDeath.promptStore.readPrompt(event.customId))await deny(event);return;}
        if(!closed)await handleOtherComponent(event,{signal:controller.signal});
      }
    }catch(error){report(error,event,'routing');await deny(event,error?.code==='not_roll_owner'?'Only the player who made this attempt can roll it. Nothing was rolled.':undefined);}
  }
  const listener=event=>{
    if(closed||event?.client!==client||typeof event.id!=='string'||!event.id||pending.has(event.id))return;
    observed.add(event);
    const key=event.id,job=route(event);pending.set(key,job);void job.catch(error=>report(error,event,'routing')).finally(()=>pending.delete(key));
  };
  client.on('interactionCreate',listener);
  return Object.freeze({costs,rolls:rollService?.controller??null,fearDefense:rollService?.defense??null,resumeTerminalDeath:rollService?.resumePeerDeath??null,async drain(){await Promise.allSettled([...pending.values()]);await costs?.drain();return workflow.drain();},close(){if(closed)return;closed=true;controller.abort();client.off('interactionCreate',listener);allyRoster?.close();rollCommands?.close();rollService?.close();canonRequests?.close();gmHookImports?.close();characterImports?.close();gmCharacterExports?.close();characterExports?.close();costCommands?.close();costs?.close();gmSession?.close();gmAuthority?.close();playerChannel?.close();attendance?.close();commands.close();workflow.close();}});
}

