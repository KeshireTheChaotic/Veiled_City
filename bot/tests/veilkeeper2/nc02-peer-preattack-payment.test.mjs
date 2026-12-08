import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {inventoryExchangeCatalog} from '../../src/v2/rules/inventory-catalog.js';
import {armorAttackDefense,nativeStaticArmorDefense} from '../../src/v2/rules/srd-armor-profiles.js';
import {armorAttackCost,peerArmorAttackCost,verifyPeerArmorAttackPayment,verifyArmorAttackPayment} from '../../src/v2/rules/armor-attack-defense.js';
const base={campaignId:'c',actorId:'defender',ownerUserId:'owner',controlRevision:'1'};
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const bound=(npc,terms,frame)=>({...npc,playerGainsSuppressed:true,termsHash:hash(terms),frameHash:hash(frame)});
const equipped=(name,id)=>({...inventoryExchangeCatalog(name),id,equipped:true});
function fixture(name,{stress=0,hp=0,hope=3,marked=0}={}){
 const [level,major,severe,max]=name==='Godbound Laminar'?[8,21,44,6]:name==='Runes of Fortification'?[5,22,48,6]:[5,14,24,4];
 const data={level,thresholds:{major,severe},resources:{armor:{current:marked,max}},inventory:[equipped(name,'armor'),equipped('Buckler','buckler')]};
 const preAttackDefense=armorAttackDefense(data);
 const terms={...base,preAttackDefense,defenses:nativeStaticArmorDefense(data,'physical')?.defenses??{sourceRef:'base'}};
 const frame={defenses:{...base,revision:4,armorSlots:{current:marked,max},hp:{current:hp,max:6}},life:{...base,revision:2,status:'active',deathState:null,stress:{current:stress,max:6}},hope:{campaignId:'c',actorId:'defender',ownerUserId:'owner',revision:3,hope,cap:6}};
 return {terms,frame};
}
test('Option A suppresses Divine Hope only for hostile peer pre-attack payment, preserving exact paid Armor',()=>{
 const {terms,frame}=fixture('Godbound Laminar',{hope:3,marked:5}),original=structuredClone(frame);
 assert.match(terms.defenses.sourceRef,/^armor:armor-mark-hope:/);
 const npc=armorAttackCost(terms,frame.defenses,frame);
 const peer=peerArmorAttackCost(terms,frame);
 assert.equal(npc.markEffects.hopeGain,1);
 assert.equal(npc.markEffects.after.hope.hope,4);
 assert.equal(npc.markEffects.after.hope.revision,4);
 assert.equal(peer.playerGainsSuppressed,true);
 assert.deepEqual(peer.after,npc.after);
 assert.equal(peer.after.armorSlots.current,6);
 assert.equal(peer.after.revision,5);
 assert.equal(peer.markEffects.hopeGain,0);
 assert.deepEqual(peer.markEffects.after.hope,frame.hope);
 assert.deepEqual(peer.markEffects.after.life,frame.life);
 assert.deepEqual(verifyPeerArmorAttackPayment(terms,frame,peer),peer);
 assert.deepEqual(verifyArmorAttackPayment(terms,npc),terms);
 assert.throws(()=>verifyArmorAttackPayment(terms,peer),/Exact committed/);
 assert.throws(()=>verifyPeerArmorAttackPayment(terms,frame,npc),/Exact committed/);
 assert.throws(()=>verifyPeerArmorAttackPayment(terms,frame,{...peer,markEffects:{...peer.markEffects,hopeGain:1}}),/Exact committed/);
 assert.deepEqual(frame,original);
 const capped=fixture('Godbound Laminar',{hope:6});
 assert.equal(armorAttackCost(capped.terms,capped.frame.defenses,capped.frame).markEffects.hopeGain,0);
 assert.equal(peerArmorAttackCost(capped.terms,capped.frame).markEffects.hopeGain,0);
});
test('Painful pre-attack Armor payment retains mandatory Stress, new Vulnerable and nonfatal HP overflow',()=>{
 for(const [stress,hp,stressMarked,hpMarked,newVulnerable] of [[4,0,1,0,false],[5,0,1,0,true],[6,4,0,1,false]]){
  const {terms,frame}=fixture('Runes of Fortification',{stress,hp,marked:2}),before=structuredClone(frame);
  assert.match(terms.defenses.sourceRef,/^armor:armor-mark-stress:/);
  const npc=armorAttackCost(terms,frame.defenses,frame),peer=peerArmorAttackCost(terms,frame);
  assert.deepEqual(peer,bound(npc,terms,frame));
  assert.equal(peer.markEffects.stressMarked,stressMarked);
  assert.equal(peer.markEffects.hpMarked,hpMarked);
  assert.equal(peer.markEffects.newVulnerable,newVulnerable);
  assert.equal(peer.markEffects.after.life.stress.current,stress+stressMarked);
  assert.equal(peer.markEffects.after.defenses.hp.current,hp+hpMarked);
  assert.equal(peer.markEffects.after.defenses.armorSlots.current,3);
  assert.equal(peer.markEffects.hopeGain,0);
  assert.deepEqual(verifyPeerArmorAttackPayment(terms,frame,peer),peer);
  assert.deepEqual(frame,before);
 }
});
test('Final HP pre-entropy interruption remains a hold, not a waived mandatory Stress or committed payment',()=>{
 const {terms,frame}=fixture('Runes of Fortification',{stress:6,hp:5,marked:5}),before=structuredClone(frame);
 assert.throws(()=>peerArmorAttackCost(terms,frame),/Final HP from pre-attack Armor payment requires death interruption/);
 assert.throws(()=>armorAttackCost(terms,frame.defenses,frame),/Final HP from pre-attack Armor payment requires death interruption/);
 assert.deepEqual(frame,before);
});
test('Peer payment requires a current affected resource frame and rejects stale, forged and cross-family evidence',()=>{
 const {terms,frame}=fixture('Improved Leather Armor',{marked:1}),before=structuredClone(frame);
 const npc=armorAttackCost(terms,frame.defenses),peer=peerArmorAttackCost(terms,frame);
 assert.deepEqual(peer,bound(npc,terms,frame));
 assert.deepEqual(verifyPeerArmorAttackPayment(terms,frame,peer),peer);
 for(const invalid of [null,{...frame,life:{...frame.life,status:'dead'}},{...frame,life:{...frame.life,controlRevision:'2'}},{...frame,hope:{...frame.hope,ownerUserId:'other'}},{...frame,defenses:{...frame.defenses,ownerUserId:'other'}},{...frame,defenses:{...frame.defenses,armorSlots:{current:2,max:4}}}]){
  assert.throws(()=>peerArmorAttackCost(terms,invalid));
 }
 assert.throws(()=>verifyPeerArmorAttackPayment(terms,{...frame,defenses:{...frame.defenses,revision:5}},peer));
 assert.throws(()=>verifyPeerArmorAttackPayment(terms,frame,npc));
 assert.throws(()=>verifyPeerArmorAttackPayment(terms,{...frame,life:{...frame.life,stress:{current:1,max:6},revision:3}},peer));
 assert.throws(()=>verifyPeerArmorAttackPayment(terms,{...frame,hope:{...frame.hope,hope:4,revision:4}},peer));
 assert.throws(()=>verifyPeerArmorAttackPayment({...terms,preAttackDefense:{...terms.preAttackDefense,itemHash:'b'.repeat(64)}},frame,peer));
 assert.throws(()=>verifyPeerArmorAttackPayment(terms,frame,{...peer,playerGainsSuppressed:false}));
 assert.deepEqual(frame,before);
});
