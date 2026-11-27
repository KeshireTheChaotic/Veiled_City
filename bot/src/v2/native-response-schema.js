import {MATERIAL_SCHEMA} from './semantic-material.js';
// Only code-owned, known private decision purposes select a grammar. The
// grammar restricts syntax; native adjudication still verifies source,
// current candidate, declaration, complete terms and authority.
const object=properties=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
const nil={type:'null'},str={type:'string'},empty={type:'array',items:{type:'string'},maxItems:0};
const band={type:'string',enum:['Melee','Very Close','Close','Far','Very Far']};
const trait={type:'string',enum:['Agility','Strength','Finesse','Instinct','Presence','Knowledge']};
const select=(...values)=>({enum:values});
export function nativeResponseSchema(context,materialProtocol){
 if(materialProtocol)return MATERIAL_SCHEMA;
 if(context?.purpose==='native_experience_followup'&&Array.isArray(context.experiences)&&context.experiences.length>0&&context.experiences.length<=16)return object({experience_offer:{anyOf:[nil,{type:'integer',enum:context.experiences.map(v=>v.index)}]}});
 if(['native_experience_eligibility','native_help_eligibility'].includes(context?.purpose))return object({decision:select('approve','reject')});
 if(context?.purpose==='native_pending_action_review')return object({material_claims:{type:'array',items:object({segment:{type:'integer',minimum:0},kind:select('pc_agency','pc_inner_state','mechanical_result'),excerpt:str,receipt:nil})}});
 if(context?.purpose==='native_intent_adjudication'&&Array.isArray(context.options)&&(context.options.length>0||context.help_offer===true)&&context.options.length<=16){
  const options=context.options.map(v=>v.index);
  if(options.some((v,i)=>v!==i))throw Error('Closed native intent candidate indices required');
  const choice={decision:select('resolve'),option:{type:'integer',enum:options},declaration:str,distance:{anyOf:[nil,band]},bands:{type:'array',items:band,maxItems:16}};
  return {anyOf:[object({decision:select('none'),option:nil,declaration:nil,distance:nil,bands:empty}),object({decision:select('unresolved'),option:nil,declaration:str,distance:nil,bands:empty}),...(context.help_offer===true?[object({decision:select('help'),option:nil,declaration:str,target:str,distance:nil,bands:empty})]:[]),...(options.length?[object(choice)]:[]),...(context.rolled_actions===true&&options.length?[object({...choice,decision:select('roll'),trait,difficulty:{type:'integer',minimum:5,maximum:30},stakes:str,...(Array.isArray(context.experiences)&&context.experiences.length?{experience_offer:{anyOf:[nil,{type:'integer',enum:context.experiences.map(v=>v.index)}]}}:{}),...(context.contextual_odds===true?{odds:{anyOf:[nil,object({kind:select("advantage","disadvantage"),record_ref:str,excerpt:str})]}}:{})})]:[])]};
 }
 if(context?.purpose==='native_interrupted_action_adjudication')return {anyOf:[object({decision:select('continue'),difficulty:{type:'integer',minimum:5,maximum:30},stakes:str}),object({decision:select('fresh_declaration','unresolved')})]};
 if(context?.purpose==='post_roll_gm_move'&&Array.isArray(context.options)&&context.options.length>0&&context.options.length<=32&&context.options.every(v=>typeof v==='string'&&v.length>0&&v.length<=256))
  return object({move:{type:'string',enum:[...new Set(context.options)]}});
 return null;
}
