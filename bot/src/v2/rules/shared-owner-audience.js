// Owner ruling 2026-12-10: an ordinary Action Roll may be declared, noticed, rolled, settled and narrated
// in a multi-reader party channel; only its owner may act on it. Every other owner path keeps the owner
// as the sole reader. plan is the exact native owner action roll plan of the source, q its request.
export function ownerAudience(recipients,owner,plan,q){
 if(!Array.isArray(recipients)||!recipients.includes(owner))return false;
 return recipients.length===1||plan?.input?.effect?.kind==='ordinary'&&plan.ownerUserId===owner&&plan.prospectiveRequest?.id===q;
}
