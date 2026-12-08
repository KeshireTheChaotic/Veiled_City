import test from 'node:test';
import assert from 'node:assert/strict';
import {adjudicateNativeIntent} from '../../src/v2/native-intent-adjudication.js';
// Controlled boundary packet: the distinct historical authorship is produced
// by the registered downstream fixture, not supplied by a player in production.
const historic={ref:'historical',revision:'1',text:'A wall of pressure was visible.',kind:'testimony',authorship:{kind:'gm_reaction_statement'}};
const ordinary={ref:'ordinary',revision:'1',text:'The beam is dry.',kind:'testimony',authorship:{kind:'gm_statement'}};
const source={text:'I cross the beam.'},roll={decision:'roll',option:0,declaration:source.text,distance:'Close',bands:[],trait:'Agility',difficulty:10,stakes:'Success crosses the beam; failure leaves you on this side.'};
for(const [label,records,ref,expectedAvailable,expected] of [
 ['historical only',[historic],'historical',false,'unresolved'],
 ['historical in mixed packet',[historic,ordinary],'historical',true,'unresolved'],
 ['ordinary evidence unaffected',[historic,ordinary],'ordinary',true,'awaiting_roll']
]){
 test('NC4 contextual odds boundary '+label,async()=>{
  let commits=0,calls=0;
  const op={reason:'Current movement',action:{kind:'movement.resolve_no_roll',parameters:{distance:null,updates:[]}}};
  const result=await adjudicateNativeIntent({source,packet:{visibility:'gm_private',records},authority:{context:()=>({operations:[op]}),prepareRolled(){}},refresh:async()=>{},validate(){},generate:async p=>{calls++;assert.equal(p.context.contextual_odds,expectedAvailable);return {text:JSON.stringify({...roll,odds:{kind:'advantage',record_ref:ref,excerpt:records.find(r=>r.ref===ref).text}})};},commit(_op,decision){commits++;assert.equal(decision.odds.record_ref,'ordinary');assert.equal(decision.odds.record_revision,'1');return {operation:'owner_action_roll_preparation',effects_committed:false};}});
  assert.equal(result.status,expected);assert.equal(calls,1);assert.equal(commits,expected==='awaiting_roll'?1:0);
 });
}
