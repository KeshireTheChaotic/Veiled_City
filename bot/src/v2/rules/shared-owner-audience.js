// Owner ruling 2026-12-10: an ordinary Action Roll may be declared, noticed, rolled, settled and narrated
// in a multi-reader party channel; only its owner may act on it.
// Owner ruling 2026-12-18 (pop-up combat): attacks, movement, combat items and condition recovery may run
// in a shared party channel too. Dice and results are visible to every reader; only the acting owner acts.
// Every other owner path keeps the owner as the sole reader.
export const sharedOwnerRollKinds=Object.freeze(['ordinary','attack','movement','equipment_context','condition_recovery']);
// The principal reads the channel. Callers still prove that the principal owns and controls the acting PC.
export function actingOwnerAudience(recipients,owner){
 return Array.isArray(recipients)&&typeof owner==='string'&&recipients.includes(owner);
}
// plan is the exact native owner action roll plan of the source, q its request.
// predecessor (optional): the renewal row for q, so an Experience-renewed request of the same plan
// keeps the original request's shared audience.
export function ownerAudience(recipients,owner,plan,q,predecessor=null){
 if(!actingOwnerAudience(recipients,owner))return false;
 const root=plan?.prospectiveRequest?.id,same=root===q||predecessor?.newRequestRef===q&&predecessor.rootRequestRef===root;
 return recipients.length===1||sharedOwnerRollKinds.includes(plan?.input?.effect?.kind)&&plan.ownerUserId===owner&&Boolean(root)&&same;
}
