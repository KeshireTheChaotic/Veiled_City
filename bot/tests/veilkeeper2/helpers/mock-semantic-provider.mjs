// Synthetic verdicts for transport and persistence tests; never used by production.
export const claim=(excerpt,kind="pc_agency",segment=0,receipt=null)=>({excerpt,kind,segment,receipt});
export const narrative=(text,materialClaims=[])=>({text,materialClaims});
export function mockSemanticProvider(provider){
 if(!provider)return provider;
 return {...provider,async generate(input){const result=await provider.generate(input);return input.materialProtocol&&typeof result?.text==="string"&&!result.toolCalls?.length&&!Object.hasOwn(result,"materialClaims")?{...result,materialClaims:[]}:result;}};
}
