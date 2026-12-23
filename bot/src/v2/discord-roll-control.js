import {experienceOfferLabel} from './rules/equipment-trigger-history.js';
import {ButtonStyle,ComponentType} from 'discord.js';
export const rollControlPrefix='vk2roll:';
export const experienceControlPrefix='vk2exp:';
export const followupExperienceControlPrefix='vk2ef:';
export const rollReviewControlPrefix='vk2rr:';
export function rollControlId(ref){
  const id=rollControlPrefix+ref;
  if(typeof ref!=='string'||!ref||id.length>100)throw new Error('Native roll control reference required');
  return id;
}
export function rollInteractionRoute(e){
  if(e.isButton?.()===true&&typeof e.customId==='string'&&e.customId.startsWith(rollReviewControlPrefix)){
    const [,review,ref]=/^vk2rr:(keep|reroll|physical|magic|hp|stress|activate|decline|condition|relocate|hope_only|stress_only|both):(.+)$/.exec(e.customId)??[];
    if(!ref||e.customId.length>100)return null;
    rollControlId(ref);
    return {ref,button:true,review,identity:['button',null,'review',ref,review]};
  }
  if(e.isButton?.()===true&&typeof e.customId==='string'&&e.customId.startsWith(rollControlPrefix)){
    const ref=e.customId.slice(rollControlPrefix.length);
    if(rollControlId(ref)!==e.customId)return null;
    return {ref,button:true,identity:['button',null,'resolve',ref]};
  }
  if(e.isButton?.()===true&&typeof e.customId==='string'&&e.customId.startsWith(experienceControlPrefix)){
    const ref=e.customId.slice(experienceControlPrefix.length);rollControlId(ref);
    return {ref,button:true,offer:true,identity:['button',null,'experience',ref]};
  }
  if(e.isButton?.()===true&&typeof e.customId==='string'&&e.customId.startsWith(followupExperienceControlPrefix)){
    const ref=e.customId.slice(followupExperienceControlPrefix.length);rollControlId(ref);
    return {ref,button:true,followup:true,identity:['button',null,'experience',ref]};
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
export function ownerRollReviewComponents(ref,kind,{unavailable=false,alternatives=null}={}){
  rollControlId(ref);
  const button=(decision,label,style)=>{
    const custom_id=rollReviewControlPrefix+decision+':'+ref;
    if(custom_id.length>100)throw Error('Native roll review control reference required');
    return {type:ComponentType.Button,style,custom_id,label,disabled:false};
  };
  if(kind==='recovery_resource')return [{type:ComponentType.ActionRow,components:[button('hp','Clear 1 HP',ButtonStyle.Primary),button('stress','Clear 1 Stress',ButtonStyle.Secondary)]}];
  if(kind==='success_cost')return [{type:ComponentType.ActionRow,components:[...(unavailable?[]:alternatives?alternatives.map(v=>button(v.decision,v.benefit,ButtonStyle.Primary)):[button('activate','Use optional feature',ButtonStyle.Primary)]),button('decline','Continue without feature',ButtonStyle.Secondary)]}];
  if(kind==='damage_type')return [{type:ComponentType.ActionRow,components:[button('physical','Physical damage',ButtonStyle.Primary),button('magic','Magic damage',ButtonStyle.Secondary)]}];
  return [{type:ComponentType.ActionRow,components:[button('reroll','Reroll with disadvantage',ButtonStyle.Primary),
    button('keep','Keep this result',ButtonStyle.Secondary)]}];
}
export function ownerRollComponents(request,offer=null){
  return [{type:ComponentType.ActionRow,components:[{type:ComponentType.Button,style:ButtonStyle.Primary,custom_id:rollControlId(request.id),label:'Roll '+request.termProof.trait.name,disabled:false},...(offer?[{type:ComponentType.Button,style:ButtonStyle.Secondary,custom_id:experienceControlPrefix+request.id,label:('Use '+offer.name.slice(0,48)+' (+'+offer.amount+', '+experienceOfferLabel(offer)+')').slice(0,80),disabled:false}]:[])]}];
}
export function hasOwnerRollControl(message,request,offer=null){
  const rows=message?.components??[];
  const row=rows[0],expected=ownerRollComponents(request,offer)[0].components;
  return rows.length===1&&row.components.length===expected.length&&expected.every((value,i)=>{const button=row.components[i],data=button?.toJSON?.()??button?.data??button;return data?.type===value.type&&data.style===value.style&&data.custom_id===value.custom_id&&data.label===value.label&&data.disabled!==true;});
}
export function followupExperienceComponents(ref,offer){
 return [{type:ComponentType.ActionRow,components:[{type:ComponentType.Button,style:ButtonStyle.Secondary,custom_id:followupExperienceControlPrefix+ref,label:('Use '+offer.name.slice(0,48)+' (+'+offer.amount+', '+experienceOfferLabel(offer)+')').slice(0,80),disabled:false}]}];
}
export function hasFollowupExperienceControl(message,ref,offer){
 const rows=message?.components??[],button=rows[0]?.components?.[0],data=button?.toJSON?.()??button?.data??button,expected=followupExperienceComponents(ref,offer)[0].components[0];
 return rows.length===1&&rows[0].components.length===1&&data?.type===expected.type&&data.style===expected.style&&data.custom_id===expected.custom_id&&data.label===expected.label&&data.disabled!==true;
}
