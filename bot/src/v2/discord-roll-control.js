import {ButtonStyle,ComponentType} from 'discord.js';
export const rollControlPrefix='vk2roll:';
export function rollControlId(ref){
  const id=rollControlPrefix+ref;
  if(typeof ref!=='string'||!ref||id.length>100)throw new Error('Native roll control reference required');
  return id;
}
export function rollInteractionRoute(e){
  if(e.isButton?.()===true&&typeof e.customId==='string'&&e.customId.startsWith(rollControlPrefix)){
    const ref=e.customId.slice(rollControlPrefix.length);
    if(rollControlId(ref)!==e.customId)return null;
    return {ref,button:true,identity:['button',null,'resolve',ref]};
  }
  if(e.isChatInputCommand?.()!==true)return null;
  const group=e.commandName==='vc'?e.options.getSubcommandGroup(false):null;
  if(!(e.commandName==='vc-roll'||e.commandName==='vc'&&group==='roll'))return null;
  const operation=e.options.getSubcommand();
  if(!['resolve','reconcile','defense-reconcile','withdraw','experience'].includes(operation))return null;
  const ref=e.options.getString('request',true);
  if(operation==='experience'){
   const name=e.options.getString('name',true),reason=e.options.getString('reason',true);
   if(typeof name!=='string'||!name.trim()||name.length>100||typeof reason!=='string'||!reason.trim()||reason.length>500)throw Error('Exact Experience name and relevance required');
   return {ref,button:false,identity:[e.commandName,group,operation,ref,name,reason],experience:{name,reason}};
  }
  return {ref,button:false,identity:[e.commandName,group,operation,ref]};
}
export function ownerRollComponents(request){
  return [{type:ComponentType.ActionRow,components:[{type:ComponentType.Button,style:ButtonStyle.Primary,custom_id:rollControlId(request.id),label:'Roll '+request.termProof.trait.name,disabled:false}]}];
}
export function hasOwnerRollControl(message,request){
  const rows=message?.components??[];
  const row=rows[0],button=row?.components?.[0],data=button?.toJSON?.()??button?.data??button;
  const expected=ownerRollComponents(request)[0].components[0];
  return rows.length===1&&row.components.length===1&&data?.type===expected.type&&data.style===expected.style&&data.custom_id===expected.custom_id&&data.label===expected.label&&data.disabled!==true;
}
