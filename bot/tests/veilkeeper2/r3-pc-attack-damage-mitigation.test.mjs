import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {createPcAttack, sheetWeapons} from '../../src/v2/rules/pc-attack.js';
import {damageAfterMitigation, profileDamageMitigation} from '../../src/v2/rules/damage-mitigation.js';
import {actionTableSql} from '../../src/v2/rules/action-schema.js';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

test('typed profile defenses require protection for every damage type', () => {
  assert.equal(profileDamageMitigation({physical:'immune'},['physical','magic']),'none');
  assert.equal(profileDamageMitigation({physical:'immune',magic:'half'},['physical','magic']),'half');
  assert.equal(profileDamageMitigation({physical:'immune',magic:'immune'},['physical','magic']),'immune');
  assert.equal(damageAfterMitigation(9,'half'),5);
  for (const invalid of [null, {physical:true}, {psychic:'half'}]) {
    assert.throws(()=>profileDamageMitigation(invalid,['physical']),/profile damage defenses/);
  }
});

test('PC attack storage applies a verified stat block defense before marking NPC HP and preserves the draw on replay', t => {
  for (const [mitigation, expectedDamage, expectedMarks] of [['half',4,1],['immune',0,0]]) {
    const db = new DatabaseSync(':memory:');
    t.after(()=>db.close());
    db.exec(actionTableSql('vk3_action_events'));
    const tx=(check,fn)=>{db.exec('BEGIN IMMEDIATE');try{check();const value=fn();check();db.exec('COMMIT');return value;}catch(error){db.exec('ROLLBACK');throw error;}};
    const template={name:'Fixture Adversary',type:'Standard',difficulty:12,hp:5,thresholds:'8 / 12',damageDefenses:{physical:mitigation}};
    const profile={profileRef:'adversary:fixture-adversary',sourceRef:'fixture:stat-block',sourceHash:hash(template),template};
    const pool={hp:{current:5,max:5},stress:{current:0,max:2},revision:1};
    db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run('c','npc-resources:'+hash('npc'),JSON.stringify(pool));
    const npc={controlRevision:'1',profileRef:profile.profileRef,profileSourceRef:profile.sourceRef,profileHash:profile.sourceHash,difficulty:12,hp:pool.hp,resourceRevision:1};
    const range={band:'Close'};
    const data={inventory:['Fixture Bow — Finesse, Far, d8 physical'],proficiency:1};
    const input={campaignId:'c',sceneId:'s',actorId:'pc',npcId:'npc',resolution:'requires_roll',gmSourceRef:'gm',gmSourceRevision:'1',sourceRef:'owner',sourceRevision:'1',expectedRangeHash:hash(range),weapon:sheetWeapons(data)[0]};
    const attacks=createPcAttack({db,tx,readPcLife:()=>({life:{ownerUserId:'u'}}),encounter:{inspectEncounterNpc:()=>npc,inspectEncounterRange:()=>range}});
    let draws=0;
    const options={catalog:{findAdversary:()=>profile},readActorSnapshot:()=>({data}),check(){},rng(){draws++;return 8;}};
    assert.ok(attacks.previewPcAttack(input,options).defenseHash);
    assert.equal(draws,0);
    attacks.claimPcAttackDamage('c','q',options);
    const provenance={requestRef:'q',proof:{requestRef:'q'},critical:false};
    const outcome=tx(options.check,()=>attacks.commitPcAttack(input,options,provenance));
    assert.equal(outcome.damage.total,8);
    assert.equal(outcome.appliedDamage,expectedDamage);
    assert.equal(outcome.marks,expectedMarks);
    assert.equal(outcome.hpAfter.current,5-expectedMarks);
    const savedPool=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c','npc-resources:'+hash('npc'));
    assert.equal(JSON.parse(savedPool.data).revision,expectedMarks?2:1);
    assert.deepEqual(attacks.commitPcAttack(input,options,provenance),outcome);
    assert.equal(draws,1);
  }
});
