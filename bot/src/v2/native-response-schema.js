// Rule reference (native audit):
// Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 2, 6, 7: control, attendance, knowledge and resource authority
// ENGINE/PERSISTENCE_SCHEMA.md: Save rule and Never cross the firewall. Infrastructure delegates specific mechanics
// no independent SRD rule asserted.
import {MATERIAL_SCHEMA} from './semantic-material.js';
// Only code-owned, known private decision purposes select a grammar. The
// grammar restricts syntax; native adjudication still verifies source,
// current candidate, declaration, complete terms and authority.
const object=properties=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
const nil={type:'null'},str={type:'string'},empty={type:'array',items:{type:'string'},maxItems:0};
const band={type:'string',enum:['Melee','Very Close','Close','Far','Very Far']};
const trait={type:'string',enum:['Agility','Strength','Finesse','Instinct','Presence','Knowledge']};
const select=(...values)=>({enum:values});
function spotlightSchema(moves,npcs){
 const simple=new Set(moves),movement=[];
 for(const npc of npcs??[]){
  const actors=(npc.otherRanges??[]).map(({actorId})=>actorId);
  const approaches=[...band.enum.flatMap(range=>[`approach:${npc.npcId}:${range}`,`after_attack:${npc.npcId}:${range}`]),...moves.filter(move=>move.startsWith(`after_clear:${npc.npcId}:`)&&band.enum.some(range=>move.endsWith(':'+range)))].filter(move=>simple.delete(move));
  const choices=band.enum.flatMap(range=>[...(actors.length?[`move:${npc.npcId}:${range}`]:[]),`reposition:${npc.npcId}:${range}`]).filter(move=>simple.delete(move));
  const bands=actors.length?{type:'array',items:object({actorId:select(...actors),band}),maxItems:actors.length}:empty;
  if(approaches.length)movement.push(object({move:select(...approaches),distance:select('Melee','Very Close','Close'),bands}));
  if(!choices.length)continue;
  movement.push(object({move:select(...choices),distance:band,bands}));
 }
 const variants=[...(simple.size?[object({move:{type:'string',enum:[...simple]}})]:[]),...movement];
 return variants.length===1?variants[0]:{anyOf:variants};
}
export function nativeResponseSchema(context,materialProtocol){
 if(materialProtocol)return MATERIAL_SCHEMA;
 if(context?.purpose==='native_experience_followup'&&Array.isArray(context.experiences)&&context.experiences.length>0&&context.experiences.length<=16)return object({experience_offer:{anyOf:[nil,{type:'integer',enum:context.experiences.map(v=>v.index)}]}});
 if(['native_experience_eligibility','native_help_eligibility'].includes(context?.purpose))return object({decision:select('approve','reject')});
 if(context?.purpose==='native_reaction_manifestation'&&Object.hasOwn(context,'deliveredParagraphs')){const paragraphs=context.deliveredParagraphs,indices=context.eligibleObservers?.map(v=>v.index);if(!Array.isArray(paragraphs)||!paragraphs.length||paragraphs.length>16||new Set(paragraphs).size!==paragraphs.length||paragraphs.some(v=>typeof v!=='string'||!v.trim()||v.trim()!==v||v.length>600)||!Array.isArray(indices)||!indices.length||indices.length>31||indices.some((i,n)=>i!==n))throw Error('Exact bounded manifestation options required');return object({decision:select('propose','none','uncertain'),manifestation:{anyOf:[nil,{type:'string',enum:paragraphs}]},observers:{type:'array',items:{type:'integer',enum:indices},maxItems:indices.length}});}
 if(context?.purpose==='native_reaction_manifestation_review'){if(context.eventDepictionEstablished!==true)return object({decision:select('approve','reject','uncertain')});const indices=context.eligibleObservers?.map(v=>v.index);if(!Array.isArray(indices)||!indices.length||indices.length>31||new Set(indices).size!==indices.length||indices.some(i=>!Number.isSafeInteger(i)||i<0||i>30))throw Error('Exact event witness options required');return object({decision:select('approve','reject','uncertain'),witnessed:{type:'array',items:{type:'integer',enum:indices},maxItems:indices.length}});}
 if(context?.purpose==='native_pending_action_review')return object({material_claims:{type:'array',items:object({segment:{type:'integer',minimum:0},kind:select('pc_agency','pc_inner_state','mechanical_result'),excerpt:str,receipt:nil})}});
 if(context?.purpose==='native_intent_adjudication'&&Array.isArray(context.options)&&(context.options.length>0||context.help_offer===true)&&context.options.length<=17){ // 16 specific options plus the ordinary-roll catch-all
  const options=context.options.map(v=>v.index);
  if(options.some((v,i)=>v!==i))throw Error('Closed native intent candidate indices required');
  const choice={decision:select('resolve'),option:{type:'integer',enum:options},declaration:str,distance:{anyOf:[nil,band]},bands:{type:'array',items:band,maxItems:16}};
  const ordinary=context.options.filter(v=>!Array.isArray(v.parameters?.additional_targets)&&!Array.isArray(v.parameters?.targets)&&!Array.isArray(v.parameters?.forced_updates)).map(v=>v.index);
  // SRD pp. 47-48: these options are always rolled. When no roll is needed the answer is "none", so "resolve" is not offered.
  const rollOnly=['action.roll_ordinary','attack.npc','equipment.roll_context','downtime.roll_project'];
  const resolvable=ordinary.filter(index=>!context.options[index].parameters?.trait_boost&&!rollOnly.includes(context.options[index].kind));
  const withOption=indices=>({...choice,option:{type:'integer',enum:indices}});
  const roll={decision:select('roll'),trait,difficulty:{type:'integer',minimum:5,maximum:30},stakes:str,
   ...(Array.isArray(context.experiences)&&context.experiences.length?{experience_offer:{anyOf:[nil,{type:'integer',enum:context.experiences.map(v=>v.index)}]}}:{}),
   ...(context.contextual_odds===true?{odds:{anyOf:[nil,object({kind:select("advantage","disadvantage"),record_ref:str,excerpt:str})]}}:{})};
  const rolls=[];
  if(context.rolled_actions===true){
   const movementAvailable=context.options.some(v=>v.kind==='movement.resolve_no_roll');
   // SRD pp. 51,73: native owner context determines Action Roll travel.
   const travel=select('Melee','Very Close','Close',...(context.action_movement_range==='Far'?['Far']:[]));
   function addRoll(indices,parameters={}){
    // SRD pp. 66-69; Modern Equipment / Hooked. Forced movement is a
    // successful attack rider, not an independent voluntary movement roll.
    const forced=indices.filter(index=>Array.isArray(context.options[index].parameters?.forced_updates));
    for(const index of forced){
     const count=context.options[index].parameters.forced_updates.length;
     const contextTerms={forced_context:object({ground:select('natural','other','unknown'),routeTravel:select('marked','other','unknown')})};
     for(const extra of [{},contextTerms]){
      rolls.push(object({...withOption([index]),...roll,...parameters,...extra,distance:nil,bands:{type:'array',items:band,minItems:count,maxItems:count}}));
      // SRD p. 51: separate geometry for the declared approach and successful rider.
      if(movementAvailable){
       const forced_bands={type:'array',items:band,minItems:count,maxItems:count};
       const n=context.options.find(v=>v.kind==='movement.resolve_no_roll').parameters?.updates?.length;
       rolls.push(object({...withOption([index]),...roll,...parameters,...extra,distance:travel,forced_bands}));
       if(n)rolls.push(object({...withOption([index]),...roll,...parameters,...extra,distance:travel,forced_bands,movement_timing:select('after'),movement_hit_bands:{type:'array',items:band,minItems:n,maxItems:n}}));
      }
     }
    }
    indices=indices.filter(index=>!forced.includes(index));
    if(!indices.length)return;
    rolls.push(object({...withOption(indices),...roll,...parameters}));
    const after=movementAvailable?indices.filter(index=>['attack.npc','condition.clear_no_roll'].includes(context.options[index].kind)&&!context.options[index].parameters?.requires_movement&&!context.options[index].parameters?.forced_updates):[];
    if(after.length)rolls.push(object({...withOption(after),...roll,...parameters,
     distance:travel,movement_timing:select('after')}));
      // SRD 2.0 pp. 51-52: condition-dependent travel is sequenced only after recovery.
      const contingent=after.filter(index=>context.options[index].kind==='condition.clear_no_roll');
      if(contingent.length)rolls.push(object({...withOption(contingent),...roll,...parameters,
       distance:travel,movement_timing:select('after_success')}));
   }
   if(ordinary.length)addRoll(ordinary);
   // SRD 2.0 p. 73, Quiet: the standalone movement roll can qualify for
   // silent travel modifiers, using the same closed decision schema.
   const silent=ordinary.filter(index=>context.options[index].kind==='movement.resolve_no_roll');
   if(silent.length){rolls.push(object({...withOption(silent),...roll,move_silently:{type:'boolean',enum:[true]}}));
    // SRD p. 51: incidental Close travel with a different ordinary roll.
    rolls.push(object({...withOption(silent),...roll,distance:travel,incidental_movement:{type:'boolean',enum:[true]}}));
   }
   for(const v of context.options){
    const targets=v.parameters?.targets;
    if(Array.isArray(v.parameters?.forced_updates)&&!Array.isArray(targets))addRoll([v.index]);
    if(Array.isArray(targets)&&targets.length){
     const refs=[...new Set(targets.flatMap(t=>t.additional_targets??[]))],paired=v.parameters.secondary==='single';
     addRoll([v.index],{target_ref:{type:'string',enum:targets.map(t=>t.target_ref)},
      ...(v.parameters.secondary?{additional_targets:refs.length?{type:'array',items:{type:'string',enum:refs},
       minItems:v.parameters.includes_primary?0:1,maxItems:paired?1:Math.min(refs.length,12)}:empty}:{})});
    }
    const refs=v.parameters?.additional_targets;
    const min=v.parameters?.includes_primary?0:1;
    if(Array.isArray(refs)&&refs.length>=min)addRoll([v.index],{
     additional_targets:refs.length?{type:'array',items:{type:'string',enum:refs},minItems:min,maxItems:Math.min(refs.length,12)}:empty});
   }
  }
  return {anyOf:[
   object({decision:select('none'),option:nil,declaration:nil,distance:nil,bands:empty}),
   object({decision:select('unresolved'),option:nil,declaration:str,distance:nil,bands:empty}),
   ...(context.help_offer===true?[object({decision:select('help'),option:nil,declaration:str,target:str,distance:nil,bands:empty})]:[]),
   // SRD p. 60: paid trait options are Action Rolls, never no-roll effects.
   ...(resolvable.length?[object(withOption(resolvable))]:[]),...rolls,
  ]};
 }
 if(context?.purpose==='encounter_adjudication'&&Array.isArray(context.independentNpcs)&&Array.isArray(context.candidateContacts)){
  const ids=list=>[...new Set(list.filter(v=>typeof v==='string'&&v))],arrayOf=(item,values)=>values.length?{type:'array',items:item(values),maxItems:Math.min(values.length,32)}:empty;
  const npcIds=ids(context.independentNpcs.map(v=>v?.actorId)),profileRefs=ids((context.profiles??[]).map(v=>v?.profileRef)),contactIds=ids(context.candidateContacts),accessIds=ids([...contactIds,...(context.staleAttackAccess??[]).map(v=>v?.actorId)]).filter(id=>npcIds.includes(id));
  const admissionIds=context.existingEncounter?ids(context.candidateArrivals??[]).filter(id=>npcIds.includes(id)):npcIds,fresh=admissionIds.length&&profileRefs.length;
  // SRD 2.0 pp. 51-52: existing directional sight adjudication.
  const reconsider=ids((context.reconsiderContacts??[]).map(v=>v?.actorId)).filter(id=>contactIds.includes(id)),withdrawable=ids((context.reconsiderContacts??[]).filter(v=>v?.availability==='available').map(v=>v.actorId)).filter(id=>contactIds.includes(id));
  const contactSchema=v=>withdrawable.length?{anyOf:[object({actorId:{enum:v},label:str,availability:select('available')}),object({actorId:{enum:withdrawable},label:str,availability:select('unavailable')})]}:reconsider.length?object({actorId:{enum:v},label:str,availability:select('available')}):object({actorId:{enum:v},label:str});
  // Owner ruling 2026-12-18 (pop-up combat): shared narration may record first sight for the other present PCs.
  const others=(context.otherObservers??[]).filter(o=>typeof o?.actorId==='string'&&o.actorId&&ids(o.unseenNpcs??[]).length);
  const shared=(own,values,extra)=>!others.length?arrayOf(own,values):{type:'array',maxItems:32,items:{anyOf:[...(values.length?[own(values)]:[]),...others.map(o=>object({observer:select(o.actorId),actorId:{enum:ids(o.unseenNpcs)},...extra}))]}};
  return object({npcs:fresh?arrayOf(v=>object({actorId:{enum:v},profileRef:{enum:profileRefs}}),admissionIds):empty,ranges:fresh||context.peerConflictSetup===true||Array.isArray(context.freshPeerRanges)&&context.freshPeerRanges.length?{type:'array',items:object({first:str,second:str,band}),maxItems:64}:empty,contacts:shared(contactSchema,contactIds,{label:str}),attackAccess:shared(v=>object({actorId:{enum:v},availability:select('available','unavailable')}),accessIds,{availability:select('available','unavailable')})});
 }
 if(context?.purpose==='native_interrupted_action_adjudication')return {anyOf:[object({decision:select('continue'),difficulty:{type:'integer',minimum:5,maximum:30},stakes:str}),object({decision:select('fresh_declaration','unresolved')})]};
 if(['post_roll_gm_move','npc_spotlight'].includes(context?.purpose)&&Array.isArray(context.options)&&context.options.length>0&&context.options.length<=32&&context.options.every(v=>typeof v==='string'&&v.length>0&&v.length<=256))
  return spotlightSchema(context.options,context.purpose==='npc_spotlight'?context.npcs:undefined);
 return null;
}
