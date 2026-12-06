import {commandAttachment} from './gm-hook-import-input.js';
const snowflake=v=>typeof v==='string'&&/^\d{5,25}$/.test(v);
export function qualificationSheetImportRoute(e){
 try{return e?.isChatInputCommand?.()===true&&(e.commandName==='vc-gm'||e.commandName==='vc'&&e.options.getSubcommandGroup(false)==='gm')&&e.options.getSubcommand()==='qualification-import';}catch{return false;}
}
export function characterSheetImportRoute(e){
 try{return e?.isChatInputCommand?.()===true&&(e.commandName==='vc-character'||e.commandName==='vc'&&e.options.getSubcommandGroup(false)==='character')&&e.options.getSubcommand()==='import';}catch{return false;}
}
export function characterSheetReconcileRoute(e){
 try{return e?.isChatInputCommand?.()===true&&(e.commandName==='vc-character'||e.commandName==='vc'&&e.options.getSubcommandGroup(false)==='character')&&e.options.getSubcommand()==='import-reconcile';}catch{return false;}
}
export function characterSheetReconcileInput(e){
 if(!characterSheetReconcileRoute(e))return null;
 const interaction=e.options.getString('interaction',true);
 if(!snowflake(interaction)||interaction===e.id)throw Error('Exact original native admission interaction required');
 return {interaction};
}
// Existing administrative import option, not a grant from the uploaded packet.
export function characterSheetImportInput(e){
 if(qualificationSheetImportRoute(e)){const localPacketHash=e.options.getString('snapshot',true);if(!snowflake(e.user?.id)||e.user.bot!==false||!(/^[a-f0-9]{64}$/).test(localPacketHash??''))throw Error('Exact reviewed local synthetic packet digest required');return {ownerUserId:e.user.id,localPacketHash};}
 if(!characterSheetImportRoute(e))return null;
 const player=e.options.getUser('player'),narrative=e.options.getAttachment('narrative');
 if(!snowflake(player?.id)||player.bot!==false||narrative)throw Error('Explicit current test/campaign owner and standalone starting sheet required');
 return {ownerUserId:player.id,file:commandAttachment(e,e.options.getAttachment('file',true),'.json',2_000_000)};
}
