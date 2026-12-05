import test from 'node:test';
import assert from 'node:assert/strict';
import {adjudicateNativeIntent} from '../../src/v2/native-intent-adjudication.js';
import {nativeResponseSchema} from '../../src/v2/native-response-schema.js';
const source={id:'source',revision:'r',text:'I take two steps back.'},packet={visibility:'recipients',records:[]};
const option={source_ref:'source',actor_ref:'pc',expected_revision:'r',reason:'Qualified movement',action:{kind:'movement.resolve_no_roll',parameters:{distance:null,updates:[{target_ref:'target:one',band:'Close'}]}}};
const none={decision:'none',option:null,declaration:null,distance:null,bands:[]};
const move={decision:'resolve',option:0,declaration:source.text,distance:'Very Close',bands:['Close']};
function fixture(decision,initial=[option]){
 let options=initial,commits=[],calls=0,refreshes=0;
 const args={source,packet,authority:{context:()=>({operations:structuredClone(options)}),prepareRolled(){}},generate:async p=>{calls++;assert.equal(p.context.purpose,'native_intent_adjudication');assert.equal(p.thinking,false);assert.match(p.instructions,/even minor injury is meaningful/);assert.match(p.instructions,/easy Difficulty 5 or 10 does not mean automatic success/);assert.match(p.instructions,/jump equal to the character height is Difficulty 10/);assert.match(p.instructions,/prospective successful movement only/);assert.match(p.instructions,/5 very easy, 10 easy, 15 average, 20 hard, 25 very hard, 30 nearly impossible/);assert.match(p.instructions,/lowest benchmark/);assert.ok(!p.tools);return {text:JSON.stringify(decision)};},refresh:async()=>{refreshes++;},validate(){},commit(p){commits.push(p);return {effects_committed:true,receipt_ref:'receipt'};}};
 return {args,commits,get calls(){return calls;},get refreshes(){return refreshes;},change(v){options=v;}};
}
test('no candidate incurs no inference; non-action and uncertain intent never commit',async()=>{
 let f=fixture(none,[]);assert.equal(await adjudicateNativeIntent(f.args),null);assert.equal(f.calls,0);
 f=fixture(none);assert.deepEqual(await adjudicateNativeIntent(f.args),{status:'not_applicable'});assert.equal(f.calls,1);assert.equal(f.commits.length,0);
 f=fixture({...none,decision:'unresolved',declaration:source.text});assert.equal((await adjudicateNativeIntent(f.args)).status,'unresolved');assert.equal(f.commits.length,0);
});
test('exact current source and complete range terms compile the original option, not model-supplied references',async()=>{
 const f=fixture(move),result=await adjudicateNativeIntent(f.args);assert.equal(result.status,'committed');assert.equal(f.refreshes,2);assert.deepEqual(f.commits,[{...option,action:{...option.action,parameters:{distance:'Very Close',updates:[{target_ref:'target:one',band:'Close'}]}}}]);
 for(const decision of [{...move,declaration:'I already succeeded.'},{...move,option:9},{...move,bands:[]},{...move,extra:true},{...move,distance:'10 feet'}]){
  const g=fixture(decision);assert.equal((await adjudicateNativeIntent(g.args)).status,'unresolved');assert.equal(g.commits.length,0);
 }
});
test('changed options after inference revoke the action, and blocked native effects remain unresolved',async()=>{
 const f=fixture(move);f.args.refresh=async()=>{if(f.calls)f.change([{...option,reason:'Changed'}]);};
 await assert.rejects(adjudicateNativeIntent(f.args),/options changed/);assert.equal(f.commits.length,0);
 const g=fixture(move);g.args.commit=()=>({status:'blocked'});assert.equal((await adjudicateNativeIntent(g.args)).status,'unresolved');
});

test('uncertain equal-height Agility leap prepares a Difficulty 10 owner roll with concrete stakes',async()=>{
 const decision={decision:'roll',option:0,declaration:source.text,distance:'Very Close',bands:['Close'],trait:'Agility',difficulty:10,stakes:'Success: land on the far side. Failure: fall into the shallow pit and suffer a minor injury.'};
 const f=fixture(decision);f.args.commit=(proposal,actual)=>{f.commits.push({proposal,actual});return {operation:'owner_action_roll_preparation',effects_committed:false,receipt_ref:'prepared-roll'};};
 const result=await adjudicateNativeIntent(f.args);
 assert.equal(result.status,'awaiting_roll');assert.equal(result.receipt.receipt_ref,'prepared-roll');
 assert.equal(f.commits.length,1);assert.equal(f.commits[0].actual.decision,'roll');assert.equal(f.commits[0].actual.trait,'Agility');assert.equal(f.commits[0].actual.difficulty,10);
 assert.equal(f.commits[0].proposal.action.parameters.distance,'Very Close');assert.equal(f.commits[0].proposal.action.parameters.updates[0].band,'Close');
});

test('an attack with bundled movement requires current complete range terms and at most Close travel',async()=>{
 const attack={...option,action:{kind:'attack.npc',parameters:{target_ref:'target:one',weapon:'Dagger',requires_movement:true}}};
 const quote='I close with the sentry and stab with my dagger.';
 const base={decision:'roll',option:1,declaration:quote,distance:'Close',bands:['Melee'],trait:'Finesse',difficulty:15,stakes:'Reach the sentry and strike.'};
 for(const invalid of [{distance:null,bands:[]},{distance:'Far'},{bands:[]},{bands:['Melee','Very Close']}]){
  const f=fixture({...base,...invalid},[option,attack]);
  f.args.source={...source,text:quote};
  assert.equal((await adjudicateNativeIntent(f.args)).status,'unresolved');
  assert.equal(f.commits.length,0);
 }
 const f=fixture(base,[option,attack]);
 f.args.source={...source,text:quote};
 f.args.commit=proposal=>{f.commits.push(proposal);return {operation:'owner_action_roll_preparation',effects_committed:false};};
 assert.equal((await adjudicateNativeIntent(f.args)).status,'awaiting_roll');
 assert.deepEqual(f.commits[0].action.parameters,{target_ref:'target:one',weapon:'Dagger',
  movement:{distance:'Close',updates:[{target_ref:'target:one',band:'Melee'}]}});
 const after={...base,movement_timing:'after'};
 const invalid=fixture(after,[option,attack]);
 invalid.args.source={...source,text:quote};
 assert.equal((await adjudicateNativeIntent(invalid.args)).status,'unresolved');
 assert.equal(invalid.commits.length,0);
 const inReach=structuredClone(attack);
 delete inReach.action.parameters.requires_movement;
 const valid=fixture(after,[option,inReach]);
 valid.args.source={...source,text:quote};
 valid.args.commit=proposal=>{valid.commits.push(proposal);return {operation:'owner_action_roll_preparation',effects_committed:false};};
 assert.equal((await adjudicateNativeIntent(valid.args)).status,'awaiting_roll');
 assert.equal(valid.commits[0].action.parameters.movement.after,true);
});

test('a grouped paired attack accepts only the secondary bound to its primary target',async()=>{
 const attack={...option,action:{kind:'attack.npc',parameters:{weapon:'Enchanted Chakram',thrown:true,secondary:'single',targets:[
  {target_ref:'target:one',additional_targets:['target:two']},
  {target_ref:'target:two',additional_targets:['target:three']}
 ],secondary_contacts:[{target_ref:'target:three',label:'the farther guard'}]}}};
 const quote='I mark Stress and throw my chakram at the two guards.';
 const decision={decision:'roll',option:0,declaration:quote,target_ref:'target:one',distance:null,bands:[],trait:'Finesse',difficulty:12,stakes:'The chakram strikes both guards if the roll connects.'};
 for(const extra of [[],['target:three'],['target:two','target:three']]){
  const f=fixture({...decision,additional_targets:extra},[attack]);
  f.args.source={...source,text:quote};
  assert.equal((await adjudicateNativeIntent(f.args)).status,'unresolved');
  assert.equal(f.commits.length,0);
 }
 const f=fixture({...decision,additional_targets:['target:two']},[attack]);
 f.args.source={...source,text:quote};
 f.args.commit=p=>{f.commits.push(p);return {operation:'owner_action_roll_preparation',effects_committed:false};};
 assert.equal((await adjudicateNativeIntent(f.args)).status,'awaiting_roll');
 assert.deepEqual(f.commits[0].action.parameters,{weapon:'Enchanted Chakram',thrown:true,target_ref:'target:one',additional_target:'target:two'});
});

test('SRD p. 51: recovery supports explicitly declared Close movement on a roll only',async()=>{
 const recovery={...option,action:{kind:'condition.clear_no_roll',parameters:{condition_ref:'condition'}}};
 const quote='I try to steady myself and then step behind the bench.';
 const result={decision:'roll',option:1,declaration:quote,distance:'Very Close',bands:['Close'],
  trait:'Instinct',difficulty:12,stakes:'Clear your head before the next strike.',movement_timing:'after'};
 const f=fixture(result,[option,recovery]);
 f.args.source={...source,text:quote};
 const generate=f.args.generate;
 f.args.generate=input=>{
  const variants=nativeResponseSchema(input.context,false).anyOf;
  assert.ok(variants.some(v=>v.properties.movement_timing?.enum.includes('after')&&v.properties.option.enum.includes(1)));
  return generate(input);
 };
 assert.equal((await adjudicateNativeIntent(f.args)).status,'committed');
 assert.deepEqual(f.commits[0].action.parameters,{condition_ref:'condition',
  movement:{distance:'Very Close',updates:[{target_ref:'target:one',band:'Close'}],after:true}});
 for(const [distance,bands] of [['Far',['Close']],['Close',[]],[null,['Close']]]){
  const g=fixture({...result,distance,bands},[option,recovery]);
  g.args.source=f.args.source;
  assert.equal((await adjudicateNativeIntent(g.args)).status,'unresolved');
  assert.equal(g.commits.length,0);
 }
 const g=fixture({decision:'resolve',option:1,declaration:quote,distance:'Very Close',bands:['Close']},[option,recovery]);
 g.args.source=f.args.source;
 assert.equal((await adjudicateNativeIntent(g.args)).status,'unresolved');
 assert.equal(g.commits.length,0);
});

test('SRD p. 73: silent movement classification is confined to the standalone movement roll',async()=>{
 const quote='I try to slip past the sentry without making a sound.';
 const decision={decision:'roll',option:0,declaration:quote,distance:'Very Close',bands:['Close'],
  trait:'Finesse',difficulty:12,stakes:'The sentry might hear.',move_silently:true};
 const f=fixture(decision);
 f.args.source={...source,text:quote};
 f.args.commit=(proposal,terms)=>{
  assert.equal(terms.move_silently,true);
  f.commits.push(proposal);
  return {operation:'owner_action_roll_preparation',effects_committed:false};
 };
 assert.equal((await adjudicateNativeIntent(f.args)).status,'awaiting_roll');
 assert.equal(f.commits.length,1);
 const attack={...option,action:{kind:'attack.npc',parameters:{target_ref:'target:one',weapon:'Dagger'}}};
 const g=fixture(decision,[attack]);
 g.args.source=f.args.source;
 assert.equal((await adjudicateNativeIntent(g.args)).status,'unresolved');
 assert.equal(g.commits.length,0);
});

test('SRD pp. 51-52: only condition recovery accepts success-dependent bundled movement',async()=>{
 const recovery={...option,action:{kind:'condition.clear_no_roll',parameters:{condition_ref:'condition'}}};
 const attack={...option,action:{kind:'attack.npc',parameters:{target_ref:'target:one',weapon:'Dagger'}}};
 const quote='I try to recover and move behind the bench if I succeed.';
 const result={decision:'roll',option:1,declaration:quote,distance:'Very Close',bands:['Close'],
  trait:'Instinct',difficulty:12,stakes:'Recover, then move only if successful.',movement_timing:'after_success'};
 const f=fixture(result,[option,recovery,attack]);f.args.source={...source,text:quote};
 const generate=f.args.generate;
 f.args.generate=input=>{
  const variants=nativeResponseSchema(input.context,false).anyOf.filter(v=>v.properties.movement_timing?.enum.includes('after_success'));
  assert.ok(variants.some(v=>v.properties.option.enum.includes(1)));
  assert.ok(variants.every(v=>!v.properties.option.enum.includes(2)));
  return generate(input);
 };
 assert.equal((await adjudicateNativeIntent(f.args)).status,'committed');
 assert.deepEqual(f.commits[0].action.parameters,{condition_ref:'condition',
  movement:{distance:'Very Close',updates:[{target_ref:'target:one',band:'Close'}],after:true,on_success:true}});
 for(const invalid of [{option:2},{distance:'Far'},{distance:null,bands:[]},{bands:[]}]){
  const g=fixture({...result,...invalid},[option,recovery,attack]);g.args.source=f.args.source;
  assert.equal((await adjudicateNativeIntent(g.args)).status,'unresolved');assert.equal(g.commits.length,0);
 }
});

test('SRD pp. 66-69: forced relocation uses complete target bands and no voluntary movement',async()=>{
 const attack={...option,action:{kind:'attack.npc',parameters:{target_ref:'target:one',weapon:'Grappler',forced_updates:[{target_ref:'self',band:'Melee'},{target_ref:'other',band:'Far'}]}}};
 const result={decision:'roll',option:1,declaration:source.text,distance:null,bands:['Melee','Close'],trait:'Finesse',difficulty:12,stakes:'Pull target on a hit.'};
 const f=fixture(result,[option,attack]);
 assert.equal((await adjudicateNativeIntent(f.args)).status,'committed');
 assert.deepEqual(f.commits[0].action.parameters.forced_updates,[{target_ref:'self',band:'Melee'},{target_ref:'other',band:'Close'}]);
 for(const invalid of [{bands:['Melee']},{bands:['Close','Close']},{distance:'Close'},{movement_timing:'after'}]){
  const g=fixture({...result,...invalid},[option,attack]);
  assert.equal((await adjudicateNativeIntent(g.args)).status,'unresolved');assert.equal(g.commits.length,0);
 }
});

test('SRD p. 51: explicit approach and forced rider have independent geometry',async()=>{
 const attack={...option,action:{kind:'attack.npc',parameters:{target_ref:'target:one',weapon:'Grappler',forced_updates:[{target_ref:'self',band:'Melee'}]}}};
 const result={decision:'roll',option:1,declaration:source.text,distance:'Very Close',bands:['Very Close'],forced_bands:['Melee'],forced_context:{ground:'natural',routeTravel:'unknown'},trait:'Finesse',difficulty:12,stakes:'Move then pull on hit.'};
 const f=fixture(result,[option,attack]);
 assert.equal((await adjudicateNativeIntent(f.args)).status,'committed');
 assert.deepEqual(f.commits[0].action.parameters,{...attack.action.parameters,forced_context:result.forced_context,movement:{distance:'Very Close',updates:[{target_ref:'target:one',band:'Very Close'}]}});
 for(const invalid of [{forced_bands:[]},{forced_context:{ground:'fabricated',routeTravel:'unknown'}},{movement_timing:'after'}]){
  const g=fixture({...result,...invalid},[option,attack]);assert.equal((await adjudicateNativeIntent(g.args)).status,'unresolved');
 }
});
test('SRD p. 51: incidental movement is confined to legal ordinary Close travel',async()=>{
 const result={decision:'roll',option:0,declaration:source.text,distance:'Very Close',bands:['Close'],trait:'Instinct',difficulty:12,stakes:'Study the object.',incidental_movement:true};
 const f=fixture(result);assert.equal((await adjudicateNativeIntent(f.args)).status,'committed');
 for(const invalid of [{distance:'Far'},{move_silently:true},{incidental_movement:false}]){
  const g=fixture({...result,...invalid});assert.equal((await adjudicateNativeIntent(g.args)).status,'unresolved');
 }
});

test('SRD p. 51: post-forced movement requires separately adjudicated hit and unchanged destinations',async()=>{
 const attack={...option,action:{kind:'attack.npc',parameters:{target_ref:'target:one',weapon:'Grappler',forced_updates:[{target_ref:'self',band:'Melee'}]}}};
 const result={decision:'roll',option:1,declaration:source.text,distance:'Very Close',bands:['Far'],forced_bands:['Melee'],movement_timing:'after',movement_hit_bands:['Very Close'],trait:'Finesse',difficulty:12,stakes:'Pull on hit then retreat.'};
 const f=fixture(result,[option,attack]);assert.equal((await adjudicateNativeIntent(f.args)).status,'committed');
 assert.deepEqual(f.commits[0].action.parameters.movement,{distance:'Very Close',updates:[{target_ref:'target:one',band:'Far'}],after:true,hit_updates:[{target_ref:'target:one',band:'Very Close'}]});
 for(const invalid of [{movement_hit_bands:[]},{movement_hit_bands:['Unknown']},{movement_timing:'after_success'}]){const g=fixture({...result,...invalid},[option,attack]);assert.equal((await adjudicateNativeIntent(g.args)).status,'unresolved');}
});
