import {createHash} from 'node:crypto';
import {materialFragments,validateMaterialClaims} from './semantic-material.js';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
// Semantic findings are model-supplied; native code validates evidence and authority.
export function createProseMaterialReview({validateAudience=()=>{},authorizeMaterial=()=>false}={}){
 if(typeof validateAudience!=='function'||typeof authorizeMaterial!=='function')throw new TypeError('Native prose review dependencies required');
 function review(text,audience,{receiptDependencies=[],materialClaims}={}){
  validateAudience(audience);
  const claims=validateMaterialClaims(text,materialClaims);
  return Object.freeze(materialFragments(text).map((body,index)=>{
   const issues=claims.filter(c=>c.segment===index).filter(c=>{
    try{const decision=authorizeMaterial(Object.freeze({...c,text:body,audience,receiptDependencies}));if(decision&&typeof decision.then==='function'){Promise.resolve(decision).catch(()=>{});return true;}return decision!==true;}catch{return true;}
   }).map(c=>Object.freeze({kind:c.kind,excerpt:c.excerpt,offset:body.indexOf(c.excerpt)}));
   return Object.freeze({id:'segment:'+hash([audience,body,index]),index,text:body,status:issues.length?'withheld':'screened',issues:Object.freeze(issues)});
  }));
 }
 return Object.freeze({review});
}
