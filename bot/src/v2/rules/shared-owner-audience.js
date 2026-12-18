// Owner ruling 2026-12-10: an ordinary Action Roll may be declared, noticed, rolled, settled and narrated
// in a multi-reader party channel; only its owner may act on it. Every other owner path keeps the owner
// as the sole reader. plan is the exact native owner action roll plan of the source, q its request.
// predecessor (optional): the renewal row for q, so an Experience-renewed request of the same plan
// keeps the original request's shared audience.
export function ownerAudience(recipients,owner,plan,q,predecessor=null){
 if(!Array.isArray(recipients)||!recipients.includes(owner))return false;
 const root=plan?.prospectiveRequest?.id,same=root===q||predecessor?.newRequestRef===q&&predecessor.rootRequestRef===root;
 return recipients.length===1||plan?.input?.effect?.kind==='ordinary'&&plan.ownerUserId===owner&&Boolean(root)&&same;
}
