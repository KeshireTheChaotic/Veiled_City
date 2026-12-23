// Rule reference (native audit):
// SRD 2.0 pp. 50-51: HP, thresholds, attacks
// pp. 93-94: adversary stat blocks and defeat. Veiled City content/errata (native-house-errata.json) HR11 v1: marked versus remaining HP (review-only source interpretation).
/** Deterministic combat-state helpers. These functions do not narrate or invoke AI. */
/** Read-only remaining/marked adapter. It is not PC resource math or permission to change HP. */
export function adversaryHpState(combatant){
  const {hp_current:remaining,hp_max:max}=combatant||{};
  if(!Number.isSafeInteger(max)||max<1||!Number.isSafeInteger(remaining)||remaining<0||remaining>max)
    throw Object.assign(new Error('Verified adversary remaining HP required; PC marked HP is a different representation.'),{code:'COMBAT_HEALTH'});
  return Object.freeze({remaining,max,marked:max-remaining,marked_half_or_more:max-remaining>=Math.ceil(max/2)});
}
export function wouldMarkLastAdversaryHp(combatant,marks){
  if(!Number.isSafeInteger(marks)||marks<0)throw Object.assign(new Error('Verified nonnegative native HP marks required.'),{code:'COMBAT_HEALTH'});
  const hp=adversaryHpState(combatant);return hp.remaining>0&&marks>=hp.remaining;
}
export function hpMarksForDamage(c,damage){
  const n=Math.max(0,Number(damage)||0); if(n<=0) return 0;
  if(c.role==="Minion") return 1;
  if(c.severe_threshold!=null && n>=c.severe_threshold) return 3;
  if(c.major_threshold!=null && n>=c.major_threshold) return 2;
  return 1;
}
