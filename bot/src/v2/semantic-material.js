// The model reasons about language. Native code checks closed evidence fields,
// never infers intentions, actions or mechanical results from words in narration.
const kinds=['pc_agency','pc_inner_state','mechanical_result'];
const exact=(v,keys)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
const bounded=(v,n)=>typeof v==='string'&&v.trim().length>0&&v.length<=n;
export const materialFragments=text=>text.split(/\n[\t ]*\n+/).filter(t=>t.trim());
export const MATERIAL_INSTRUCTIONS='Return one JSON object with narration (the exact player-facing prose) and material_claims (an array, possibly empty). Before responding, reason about the meaning of every assertion in the narration in light of the current player declaration, authority, and any actual tool receipts. Prefer independent NPC/world action and sensory detail. Identify any new or unsupported voluntary PC or human-proxy action, words, choices or feelings (pc_agency or pc_inner_state), and every objective mechanical result (mechanical_result). Do not classify a conditional, offer, question, attributed NPC allegation, sensory observation, or faithful restatement of the actual owner declaration as an unauthorized PC action. For each material claim include the zero-based segment (paragraph separated by blank lines), kind, a unique exact excerpt from that paragraph (use the entire paragraph if needed), and receipt: null unless a mechanical claim is supported by an exact native receipt observed in this turn, in which case provide ref, effect, resource, amount. A receipt never authorizes unrelated actions. Never omit a material claim because of wording, tense, synonym, punctuation, or narrative style. Remove unsupported claims before finalizing when possible. The JSON metadata is private and never shown to players. Continue using the normal tools when needed; return the JSON only as your final response.';
const receiptSchema={type:'object',additionalProperties:false,required:['ref','effect','resource','amount'],properties:{ref:{type:'string'},effect:{type:'string'},resource:{type:'string'},amount:{type:'integer'}}};
export const MATERIAL_SCHEMA=Object.freeze({type:'object',additionalProperties:false,required:['narration','material_claims'],properties:{narration:{type:'string'},material_claims:{type:'array',items:{type:'object',additionalProperties:false,required:['segment','kind','excerpt','receipt'],properties:{segment:{type:'integer'},kind:{type:'string',enum:kinds},excerpt:{type:'string'},receipt:{anyOf:[{type:'null'},receiptSchema]}}}}}});
export function validateMaterialClaims(text,claims){
 if(!bounded(text,20000)||!Array.isArray(claims)||claims.length>256)throw new Error('Bounded structured semantic material required');
 const fragments=materialFragments(text),seen=new Set();
 if(!fragments.length||fragments.length>256)throw new Error('Bounded narrative fragments required');
 return claims.map(claim=>{
  if(!exact(claim,'excerpt,kind,receipt,segment')||!Number.isSafeInteger(claim.segment)||claim.segment<0||claim.segment>=fragments.length||!kinds.includes(claim.kind)||!bounded(claim.excerpt,20000))throw new Error('Closed semantic material claim required');
  const fragment=fragments[claim.segment],offset=fragment.indexOf(claim.excerpt);
  if(offset<0||fragment.indexOf(claim.excerpt,offset+1)!==-1)throw new Error('Exact unambiguous semantic evidence span required');
  const r=claim.receipt;
  if(r!==null&&(claim.kind!=='mechanical_result'||!exact(r,'amount,effect,ref,resource')||!bounded(r.ref,256)||!bounded(r.effect,128)||!bounded(r.resource,128)||!Number.isSafeInteger(r.amount)||r.amount<1))throw new Error('Closed semantic receipt claim required');
  const key=JSON.stringify([claim.segment,claim.kind,offset,claim.excerpt]);
  if(seen.has(key))throw new Error('Duplicate semantic material claim');seen.add(key);
  return {segment:claim.segment,kind:claim.kind,excerpt:claim.excerpt,receipt:r===null?null:{...r}};
 });
}
export function parseMaterialOutput(result){
 if(typeof result?.text!=='string'||!result.text.trim()||result.toolCalls?.length)throw new Error('Final structured semantic narration required');
 let text,claims;
 if(Object.hasOwn(result,'materialClaims')){text=result.text;claims=result.materialClaims;}
 else{
  if(result.text.length>150000)throw new Error('Bounded semantic output required');
  let value;try{value=JSON.parse(result.text);}catch{throw new Error('Structured semantic narration required');}
  if(!exact(value,'material_claims,narration'))throw new Error('Closed semantic narration required');
  text=value.narration;claims=value.material_claims;
 }
 return {text,materialClaims:validateMaterialClaims(text,claims)};
}
