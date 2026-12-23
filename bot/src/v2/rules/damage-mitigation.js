// Rule reference (native audit):
// SRD 2.0 p. 51: resistance, immunity, direct damage
// p. 53: rounding up and incoming damage.
const types = ['physical', 'magic'];
const modes = ['none', 'half', 'immune'];

/** The same damage reduction applies to native PC and NPC resources. */
export function damageAfterMitigation(damage, mode) {
  if (!Number.isSafeInteger(damage) || damage < 0 || !modes.includes(mode)) {
    throw new Error('Verified native damage and mitigation required');
  }
  if (mode === 'immune') return 0;
  return mode === 'half' ? Math.ceil(damage / 2) : damage;
}

/** This data belongs to the hash-verified stat block. Descriptions and model
 * text do not confer resistance. Combined damage needs protection for both types. */
export function profileDamageMitigation(defenses, damageTypes) {
  if (!Array.isArray(damageTypes) || !damageTypes.length || damageTypes.length > types.length ||
      new Set(damageTypes).size !== damageTypes.length || damageTypes.some(type => !types.includes(type))) {
    throw new Error('Verified native damage types required');
  }
  if (defenses === undefined) return 'none';
  if (!defenses || typeof defenses !== 'object' || Array.isArray(defenses) ||
      Object.entries(defenses).some(([type, mode]) => !types.includes(type) || !modes.includes(mode))) {
    throw new Error('Verified native profile damage defenses required');
  }
  const selected = damageTypes.map(type => Object.hasOwn(defenses,type) ? defenses[type] : 'none');
  if (selected.includes('none')) return 'none';
  return selected.every(mode=>mode==='immune') ? 'immune' : 'half';
}
