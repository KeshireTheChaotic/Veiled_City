import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {createDomainCardCatalog} from '../../src/v2/rules/domain-card-catalog.js';import {createSpellcastConditionModifiers} from '../../src/v2/rules/spellcast-condition-modifiers.js';import {createRollTermsReader} from '../../src/v2/rules/roll-terms.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
function fixture(){const catalog=createDomainCardCatalog(new URL('../../../content/CARDS/domain_cards.json',import.meta.url)),source={id:'source',revision:'1',campaign:'c',scene:'s',principal:'u',actors:['pc']},actor={actorId:'pc',ownerUserId:'u',controlRevision:'1',status:'active',data:{class:'Witch',subclass:'Hedge',level:1,domains:['Hex'],domain_cards:[{name:'Jinx',active:true}],traits:{Knowledge:2}}},a={id:'a',revision:'1',campaignId:'c',sceneId:'s',actorId:'pc',sourceRef:'source',sourceRevision:'1',status:'accepted',difficulty:12,stakes:'The guard hears.',trait:'Knowledge',modifierRefs:[]},rows=new Map(),listing={complete:true,refs:[]};let valid=true;
const identity=()=>({adjudicationHash:hash(a),feature:'domain:hex:jinx',slot:'base',source_hash:catalog.findDomainCard('domain:hex:jinx').source_hash}),deps={catalog,readRollIdentity:identity,readConditionRefs:()=>listing,inspectCondition(_c,ref){if(!valid)throw new Error('Condition ancestry invalid');return rows.get(ref);}},modifiers=createSpellcastConditionModifiers(deps),reader=createRollTermsReader({readActorSnapshot:()=>actor,...modifiers});
function add(ref){listing.refs.push(ref);rows.set(ref,{record_key:ref,subject_key:'pc',status:'active',data:{cause:{condition:'Restrained',expiry:'until_freed',spellcast_disadvantage:true},privateNote:'not for inference'}});}return {source,actor,a,rows,listing,deps,modifiers,reader,add,revoke(){valid=false;}};}
test('multiple ancestry-qualified Restrained conditions supply one compulsory disadvantage and cannot be omitted',()=>{const f=fixture();f.add('one');f.add('two');assert.throws(()=>f.reader.inspect(f.source,f.a),/modifier references/);f.a.modifierRefs=f.modifiers.readMandatoryRefs(f.source,f.a,f.actor);const terms=f.reader.inspect(f.source,f.a);assert.equal(terms.disadvantage,1);assert.equal(terms.modifier,2);assert.equal(terms.termProof.modifiers.length,1);assert.equal(JSON.stringify(terms).includes('privateNote'),false);});
test('cleared and expired native conditions cease imposing current odds and stale refs cannot apply',()=>{const f=fixture();f.add('one');const ref=f.modifiers.readMandatoryRefs(f.source,f.a,f.actor)[0];for(const status of ['cleared','expired']){f.rows.get('one').status=status;assert.deepEqual(f.modifiers.readMandatoryRefs(f.source,f.a,f.actor),[]);assert.throws(()=>f.modifiers.inspectModifier(f.source,f.a,ref,f.actor));}assert.equal(f.reader.inspect(f.source,f.a).disadvantage,0);});
test('incomplete discovery, foreign actor, malformed cause and invalid native ancestry are held',()=>{for(const change of [f=>f.listing.complete=false,f=>f.listing.refs.push('one'),f=>f.rows.get('one').subject_key='other',f=>f.rows.get('one').data.cause.expiry='invented',f=>f.revoke()]){const f=fixture();f.add('one');change(f);assert.throws(()=>f.modifiers.readMandatoryRefs(f.source,f.a,f.actor));}});
test('reviewed identity cannot be replaced by prose, stale adjudication hash or the wrong subclass trait',()=>{for(const change of [f=>f.deps.readRollIdentity=()=>null,f=>f.deps.readRollIdentity=()=>({adjudicationHash:'stale',feature:'domain:hex:jinx',slot:'base',source_hash:'x'}),f=>f.a.trait='Agility',f=>f.actor.data.domain_cards[0].active=false]){const f=fixture();change(f);const m=createSpellcastConditionModifiers(f.deps);assert.throws(()=>m.readMandatoryRefs(f.source,f.a,f.actor));}});
test('changing native condition evidence during a read cannot establish stable odds',()=>{const f=fixture();f.add('one');let n=0;f.deps.inspectCondition=()=>({...f.rows.get('one'),data:{cause:{condition:'Restrained',expiry:'until_freed',spellcast_disadvantage:true},revision:++n}});const m=createSpellcastConditionModifiers(f.deps);assert.throws(()=>m.readMandatoryRefs(f.source,f.a,f.actor),/evidence changed/);});

test('sheet condition prose grants no odds without native condition evidence',()=>{const f=fixture();f.actor.data.conditions=['Restrained'];assert.deepEqual(f.modifiers.readMandatoryRefs(f.source,f.a,f.actor),[]);assert.equal(f.reader.inspect(f.source,f.a).disadvantage,0);});

test('SRD p. 74 and Modern Equipment: Channeling adds one to verified Spellcast terms',()=>{
 for(const [name,tier,level,major,severe,slots] of [
  ['Channeling Armor',4,8,21,44,5],
  ['Sigil-Lined Vest',2,2,11,23,4]
 ]){
  const f=fixture(),item={id:'armor',name,tier,category:'armor',equipped:true};
  Object.assign(f.actor.data,{level,inventory:[item],thresholds:{major,severe},resources:{armor:{current:0,max:slots}}});
  f.add('one');
  f.a.modifierRefs=f.modifiers.readMandatoryRefs(f.source,f.a,f.actor);
  const terms=f.reader.inspect(f.source,f.a);
  assert.equal(terms.modifier,3);
  assert.equal(terms.disadvantage,1);
  assert.equal(terms.termProof.modifiers.length,2);
  item.equipped=false;
  assert.throws(()=>f.reader.inspect(f.source,f.a),/modifier reference/);
  f.a.modifierRefs=f.modifiers.readMandatoryRefs(f.source,f.a,f.actor);
  assert.equal(f.reader.inspect(f.source,f.a).modifier,2);
  item.equipped=true;
  f.actor.data.thresholds.major++;
  assert.throws(()=>f.modifiers.readMandatoryRefs(f.source,f.a,f.actor),/baseline requires reconciliation/);
 }
});
