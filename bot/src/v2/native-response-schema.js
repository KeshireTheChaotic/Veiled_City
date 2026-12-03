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
  const approaches=band.enum.map(range=>`approach:${npc.npcId}:${range}`).filter(move=>simple.delete(move));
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
 if(context?.purpose==='native_pending_action_review')return object({material_claims:{type:'array',items:object({segment:{type:'integer',minimum:0},kind:select('pc_agency','pc_inner_state','mechanical_result'),excerpt:str,receipt:nil})}});
 if(context?.purpose==='native_intent_adjudication'&&Array.isArray(context.options)&&(context.options.length>0||context.help_offer===true)&&context.options.length<=16){
  const options=context.options.map(v=>v.index);
  if(options.some((v,i)=>v!==i))throw Error('Closed native intent candidate indices required');
  const choice={decision:select('resolve'),option:{type:'integer',enum:options},declaration:str,distance:{anyOf:[nil,band]},bands:{type:'array',items:band,maxItems:16}};
  const ordinary=context.options.filter(v=>!Array.isArray(v.parameters?.additional_targets)&&!Array.isArray(v.parameters?.targets)).map(v=>v.index);
  const withOption=indices=>({...choice,option:{type:'integer',enum:indices}});
  const roll={decision:select('roll'),trait,difficulty:{type:'integer',minimum:5,maximum:30},stakes:str,
   ...(Array.isArray(context.experiences)&&context.experiences.length?{experience_offer:{anyOf:[nil,{type:'integer',enum:context.experiences.map(v=>v.index)}]}}:{}),
   ...(context.contextual_odds===true?{odds:{anyOf:[nil,object({kind:select("advantage","disadvantage"),record_ref:str,excerpt:str})]}}:{})};
  const rolls=[];
  if(context.rolled_actions===true){
   const movementAvailable=context.options.some(v=>v.kind==='movement.resolve_no_roll');
   function addRoll(indices,parameters={}){
    rolls.push(object({...withOption(indices),...roll,...parameters}));
    const after=movementAvailable?indices.filter(index=>context.options[index].kind==='attack.npc'&&!context.options[index].parameters?.requires_movement):[];
    if(after.length)rolls.push(object({...withOption(after),...roll,...parameters,
     distance:select('Melee','Very Close','Close'),movement_timing:select('after')}));
   }
   if(ordinary.length)addRoll(ordinary);
   for(const v of context.options){
    const targets=v.parameters?.targets;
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
   ...(ordinary.length?[object(withOption(ordinary))]:[]),...rolls,
  ]};
 }
 if(context?.purpose==='encounter_adjudication'&&Array.isArray(context.independentNpcs)&&Array.isArray(context.candidateContacts)){
  const ids=list=>[...new Set(list.filter(v=>typeof v==='string'&&v))],arrayOf=(item,values)=>values.length?{type:'array',items:item(values),maxItems:Math.min(values.length,32)}:empty;
  const npcIds=ids(context.independentNpcs.map(v=>v?.actorId)),profileRefs=ids((context.profiles??[]).map(v=>v?.profileRef)),contactIds=ids(context.candidateContacts),accessIds=ids([...contactIds,...(context.staleAttackAccess??[]).map(v=>v?.actorId)]);
  const fresh=!context.existingEncounter&&profileRefs.length;
  return object({npcs:fresh?arrayOf(v=>object({actorId:{enum:v},profileRef:{enum:profileRefs}}),npcIds):empty,ranges:fresh?{type:'array',items:object({first:str,second:str,band}),maxItems:64}:empty,contacts:arrayOf(v=>object({actorId:{enum:v},label:str}),contactIds),attackAccess:arrayOf(v=>object({actorId:{enum:v},availability:select('available','unavailable')}),accessIds)});
 }
 if(context?.purpose==='native_interrupted_action_adjudication')return {anyOf:[object({decision:select('continue'),difficulty:{type:'integer',minimum:5,maximum:30},stakes:str}),object({decision:select('fresh_declaration','unresolved')})]};
 if(['post_roll_gm_move','npc_spotlight'].includes(context?.purpose)&&Array.isArray(context.options)&&context.options.length>0&&context.options.length<=32&&context.options.every(v=>typeof v==='string'&&v.length>0&&v.length<=256))
  return spotlightSchema(context.options,context.purpose==='npc_spotlight'?context.npcs:undefined);
 return null;
}
