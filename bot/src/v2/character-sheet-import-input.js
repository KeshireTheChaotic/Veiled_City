import {commandAttachment} from './gm-hook-import-input.js';
const snowflake=v=>typeof v==='string'&&/^\d{5,25}$/.test(v);
export function characterSheetImportRoute(e){
 try{return e?.isChatInputCommand?.()===true&&(e.commandName==='vc-character'||e.commandName==='vc'&&e.options.getSubcommandGroup(false)==='character')&&e.options.getSubcommand()==='import';}catch{return false;}
}
// Existing administrative import option, not a grant from the uploaded packet.
export function characterSheetImportInput(e){
 if(!characterSheetImportRoute(e))return null;
 const player=e.options.getUser('player'),narrative=e.options.getAttachment('narrative');
 if(!snowflake(player?.id)||player.bot!==false||narrative)throw Error('Explicit current test/campaign owner and standalone starting sheet required');
 return {ownerUserId:player.id,file:commandAttachment(e,e.options.getAttachment('file',true),'.json',2_000_000)};
}
