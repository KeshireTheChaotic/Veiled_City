// Synthetic verdicts for transport and persistence tests; never used by production.
export const claim=(excerpt,kind="pc_agency",segment=0,receipt=null)=>({excerpt,kind,segment,receipt});
export const narrative=(text,materialClaims=[])=>({text,materialClaims});
export function mockSemanticProvider(provider){
 if(!provider)return provider;
 // The post-turn NPC spotlight decision (P1-02-D) defaults to pass so a scripted
 // sequence is not consumed by it; spotlight tests replace the provider directly.
 return {...provider,async generate(input){if(input.context?.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};const result=await provider.generate(input);return input.materialProtocol&&typeof result?.text==="string"&&!result.toolCalls?.length&&!Object.hasOwn(result,"materialClaims")?{...result,materialClaims:[]}:result;}};
}
