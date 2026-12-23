// Rule reference (native audit):
// Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 2, 6, 7: control, attendance, knowledge and resource authority
// ENGINE/PERSISTENCE_SCHEMA.md: Save rule and Never cross the firewall. Infrastructure delegates specific mechanics
// no independent SRD rule asserted.
/** Composition contracts, not executable content definitions or parity claims. */
const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
const family=(id,role,reuse,ports,remaining,scenarios)=>({id,role,reuse,ports,remaining,scenarios});
const common=['preview','replay','restart','source_revocation','transaction_rollback'];
export const R3_FAMILIES=freeze([
 family('action_resolution','action',['roll-action-lifecycle.js','action-roll-settlement.js','feature-conditions.js'],['actionStore.read','actionStore.readActionRollSettlement'],['native consequence plan','all-effects completion','atomic finalization'],[...common,'concurrent_replay']),
 family('rolls','action',['roll-store.js','roll-terms.js','owner-roll-evidence.js','dice.js'],['actionStore.rolls.createRequest','actionStore.rolls.readDiceAttempt'],['delivered terms and stakes','owner/controller integration','shared rolls'],[...common,'fixed_rng','concurrent_replay']),
 family('costs','action',['feature-cost-plan.js','native-resource-plan.js','fear-reservations.js'],['actionStore.readHope','actionStore.fear.reserved'],['source-bound timing','paid/contextual modifiers','all-resource settlement'],[...common,'concurrent_replay']),
 family('combat','action',['combat.js','incoming-damage.js','incoming-damage-authority.js'],['actionStore.commitIncomingDamage','actionStore.readIncomingDamage'],['generic attack controller','multi-target damage','owner defenses'],[...common,'fixed_rng','concurrent_replay']),
 family('reactions','action',['group-feature-rules.js','group-feature-outcomes.js','pre-roll-fear-coordinator.js'],['actionStore.rolls.readResultForRequest','actionStore.fear.rollIncoming'],['native trigger/window issuer','optional payment','interrupt and multi-owner controller'],[...common,'fixed_rng','concurrent_replay']),
 family('conditions','action',['feature-conditions.js','condition-history.js','spellcast-condition-modifiers.js'],['actionStore.readNativeNpcConditionWindow','actionStore.previewFeatureCondition'],['PC condition controller','event-duration extensions','post-write revocation and non-ally cases'],common),
 family('consent_pvp','action',['owner-roll-evidence.js','pc-attack.js','incoming-damage.js','../../frameworks/daggerheart/pvp-damage-defense.js'],['actorReaders.readActor','actionStore.readIncomingDamage'],['standard PC-to-PC action resolution without bilateral consent','no player resource gains','owner-authenticated optional costs and defenses'],[...common,'fixed_rng','concurrent_replay']),
 family('death','action',['pc-life-state.js','pc-death-eligibility.js','blaze-of-glory.js'],['actionStore.readPcLife','actionStore.resolveIncomingDeath'],['final Blaze mechanics-plan issuer','final-action controller'],[...common,'fixed_rng','concurrent_replay']),
 family('movement_access','action',['encounter-state.js','targeting-state.js'],['actionStore.inspectEncounterRange','sceneReaders.readActor'],['owner-controlled movement','source-bound access and range transitions'],common),
 family('equipment','action',['weapon-inventory.js','../../frameworks/daggerheart/pc-effect-rules.js'],['actorReaders.readActorSnapshot','actionStore.previewWeaponSwap','actionStore.commitWeaponSwap'],['delivered equipment choices','armor equipment','atomic consume/transfer'],[...common,'concurrent_replay']),
 family('economy','action',['native-resource-plan.js'],['actorReaders.readActorSnapshot'],['source-bound prices and terms','atomic payment/exchange'],[...common,'concurrent_replay']),
 family('downtime','action',['../../frameworks/daggerheart/rules-srd.js'],['sceneReaders.readScene','actorReaders.readActorSnapshot'],['native rest/session window','owner-selected activities'],common),
 family('recovery','action',['native-resource-plan.js','pc-life-state.js'],['actionStore.readPcLife'],['source-defined recovery','eligibility and timing','atomic pool updates'],[...common,'fixed_rng']),
 family('advancement','action',['../../frameworks/daggerheart/rules-srd.js'],['actorReaders.readActorSnapshot'],['level/choice prerequisites','owned advancement revisions'],common),
 family('timed_effects','action',['../../frameworks/daggerheart/feature-operation-plans.js'],['sceneReaders.readScene','actionStore.read'],['source-bound countdown/event transitions','native event timing and costs','no wall-clock fictional advancement'],common),
 family('world_facts','service',['../world-authoring.js','../knowledge-authority.js','../context-authority.js'],['worldFacts.readCurrentScope'],['canonical/imported fact reconciliation','identity materialization','complete source-qualified relationship context'],common),
 family('randomness','service',['dice.js','roll-store.js','fear-reservations.js'],['actionStore.rolls.readDiceAttempt','actionStore.readIncomingDeathDraw'],['durable NPC action/reaction controller adoption','crash boundaries'],['fixed_rng','replay','restart','concurrent_replay','crash_recovery']),
 family('previews','service',['action-roll-settlement.js','feature-conditions.js','encounter-state.js'],['actionStore.previewActionRoll','actionStore.previewFeatureCondition'],['every remaining family dry run','no entropy/consent/publication grant'],['preview','source_revocation']),
 family('parity','qualification',['../../../tooling/veilkeeper2/r3-qualification.mjs'],[],['source-linked fixed-RNG scenarios for all supported families'],['fixed_rng']),
 family('adoption','qualification',['action-store.js','../../../tooling/veilkeeper2/r3-qualification.mjs'],[],['populated adoption','old-runtime compatibility','rollback preserving claims and ancestry'],['adoption_reject','adopt_rollback'])
]);
export function r3Family(id){const row=R3_FAMILIES.find(row=>row.id===id);if(!row)throw new Error('Unknown native R3 mechanic family');return row;}
export function validateR3Factories(factories){
 if(!factories||typeof factories!=='object'||Array.isArray(factories)||![null,Object.prototype].includes(Object.getPrototypeOf(factories)))throw new TypeError('Code-owned native family factories required');
 for(const [id,factory]of Object.entries(factories))if(r3Family(id).role!=='action'||typeof factory!=='function')throw new TypeError('Only native action-family factories may register execution');
}
