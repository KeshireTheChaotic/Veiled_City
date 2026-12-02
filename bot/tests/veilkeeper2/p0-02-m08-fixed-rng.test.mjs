import assert from 'node:assert/strict';
import test from 'node:test';
import * as legacy from '../../src/frameworks/daggerheart/dice.js';
import * as native from '../../src/v2/rules/dice.js';
import {hpMarksForDamage} from '../../src/frameworks/daggerheart/combat.js';
import {createPvpAttackTerms} from '../../src/frameworks/daggerheart/pvp-attack-terms.js';
import {npcHpMarks, pcWeaponDamage, sheetWeapons} from '../../src/v2/rules/pc-attack.js';
import {RANGE_BANDS} from '../../src/v2/rules/encounter-state.js';

function withDice(sequence, resolve) {
  let index = 0;
  const result = resolve(sides => {
    const next = sequence[index++];
    assert.ok(next, `Unexpected draw of d${sides}`);
    assert.equal(sides, next[0]);
    return next[1];
  });
  assert.equal(index, sequence.length, 'Expected all prescribed draws');
  return result;
}

const dualityCases = [
  ['Hope', {modifier: -1, experience: 2}, [[12, 11], [12, 2]]],
  ['Fear with equal advantage and disadvantage', {advantage: 2, disadvantage: 2}, [[12, 2], [12, 11]]],
  ['critical with advantage and Help', {advantage: 1, helperDice: [5]}, [[12, 7], [12, 7], [6, 4]]],
  ['disadvantage without Help', {disadvantage: 2}, [[12, 8], [12, 3], [6, 6]]]
];
for (const [name, input, dice] of dualityCases) {
  test(`fixed RNG Duality parity: ${name}`, () => {
    const {id: legacyId, ...before} = withDice(dice, rng => legacy.dualityRoll(input, rng));
    const {id: nativeId, ...after} = withDice(dice, rng => native.dualityRoll(input, rng));
    assert.ok(legacyId && nativeId);
    assert.deepEqual(after, before);
  });
}

const gmCases = [
  ['attack miss draws no damage', {kind: 'attack', modifier: 2, difficulty: 12}, [[20, 9]]],
  ['attack hits on an exact tie', {kind: 'attack', modifier: 2, difficulty: 12}, [[20, 10], [8, 3], [8, 6]]],
  ['natural 20 attack with advantage', {kind: 'attack', modifier: -1, difficulty: 25, advantage: true}, [[20, 6], [20, 20], [8, 3], [8, 6]]],
  ['reaction with disadvantage', {kind: 'reaction', modifier: 1, difficulty: 15, disadvantage: true}, [[20, 20], [20, 12]]],
  ['natural 20 reaction', {kind: 'reaction', modifier: -1, difficulty: 25}, [[20, 20]]]
];
for (const [name, input, dice] of gmCases) {
  test(`fixed RNG GM roll parity: ${name}`, () => {
    const run = rules => withDice(dice, rng => {
      const roll = rules.gmD20Roll(input, rng);
      const damage = input.kind === 'attack' ? rules.gmAttackDamage(roll, '2d8+1', rng) : null;
      return {roll, damage};
    });
    assert.deepEqual(run(native), run(legacy));
  });
}

const legacyWeaponTerms=createPvpAttackTerms({fail:reason=>{throw new Error(reason);},rangeBands:RANGE_BANDS});
for(const [modifier, label] of [[-2,'negative modifier'],[0,'no modifier'],[3,'positive modifier']]){
  test(`fixed RNG equipped damage parity: ${label}`,()=>{
    const item={name:'Fixture Weapon',equipped:true,trait:'Strength',range:'Close',damage_die:8,damage_modifier:modifier,damage_type:'physical'};
    const data={inventory:[item],proficiency:2};
    const terms=legacyWeaponTerms.calculatePvpAttackTerms({kind:'weapon',weapon:item.name,trait:item.trait},{data},{data:{evasion:15}},'Close');
    const [weapon]=sheetWeapons(data);
    const faces=[[8,2],[8,5]];
    const before=withDice(faces,rng=>legacy.parseDice(terms.damage,rng));
    const {criticalBonus,...after}=withDice(faces,rng=>pcWeaponDamage(weapon,data.proficiency,false,rng));
    assert.equal(criticalBonus,0);
    assert.equal(weapon.range,terms.range);
    assert.equal(weapon.damageType,terms.damage_type);
    assert.deepEqual(after,before);
  });
}

test('adversary threshold parity includes zero, exact boundaries and a one-HP Minion',()=>{
  const standard={role:'Standard',major_threshold:9,severe_threshold:14};
  for(const damage of [0,1,8,9,13,14,30])assert.equal(npcHpMarks('9 / 14',damage,6),hpMarksForDamage(standard,damage));
  for(const damage of [0,1,30])assert.equal(npcHpMarks('—',damage,1),hpMarksForDamage({role:'Minion'},damage));
});
