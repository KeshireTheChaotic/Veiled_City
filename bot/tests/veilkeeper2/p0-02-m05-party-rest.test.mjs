import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {openActionStore} from '../../src/v2/rules/action-store.js';
import {restChoiceText} from '../../src/v2/rules/party-rest.js';

function fixture(t,{hope=5,armorMax=4}={}){
 const dir=mkdtempSync(join(tmpdir(),'vk2-rest-')),file=join(dir,'actions.sqlite');
 let store=openActionStore(file,{rulesEnabled:true});
 t.after(()=>{store.close();assert.ok(resolve(dir).startsWith(resolve(tmpdir())+sep));rmSync(dir,{recursive:true,force:true});});
 const campaignId='c',sceneId='scene',check=()=>{},participants=['pc1','pc2'].map(actorId=>({actorId,userId:'owner-'+actorId,presence:'present'}));
 const sources=new Map(),equipment=new Map(),gm={id:'gm',revision:'1',campaign:campaignId,scene:sceneId};
 for(const {actorId,userId} of participants){
  const terms={campaignId,actorId,ownerUserId:userId},controlRevision='1';
  store.initializeHope({...terms,hope,cap:6},{check});
  store.initializePcDefenses({...terms,controlRevision,hp:{current:4,max:6},armorSlots:{current:3,max:armorMax}},{check});
  store.initializePcLife({...terms,controlRevision,level:actorId==='pc1'?2:5,sourceRef:'sheet',sourceRevision:'1',stress:{current:5,max:6}},{check});
 }
 store.fear.initialize('c',8,{check});
 const options={check,readScene:()=>({id:sceneId,campaignId,sessionId:'session',revision:'1',status:'active',participants}),readSession:()=>({id:'session',campaignId,status:'active'}),
  readActor:(c,a)=>({id:a,campaignId:c,sceneId,kind:'pc',status:'active',controlRole:'owner',ownerUserId:'owner-'+a,controllerUserId:'owner-'+a,controlRevision:'1'}),
  readActorSnapshot:(c,a)=>({actorId:a,ownerUserId:'owner-'+a,controlRevision:'1',
   data:{level:store.readPcLife(c,a).life.level,...equipment.get(a)}}),
  gmSourceAuthority:{inspectReference:()=>gm,revalidate:s=>s===gm,inspectControl:()=>({role:'ai_gm',kind:'world'})},
  sourceAuthority:{inspectReference:(ref,revision)=>{const value=sources.get(ref);if(value?.revision!==revision)throw Error('Stale owner choice');return value;},
   eventForReference:ref=>({messageId:ref}),revalidate:s=>s.revoked!==true,inspectControl:s=>({role:'owner',kind:'pc',actorId:s.actorId})},
  readMessage:(_c,ref)=>({origin:sources.get(ref)?.origin})};
 const make=(restRef,requested='short',interrupted=false,moves=[['hp','prepare'],['stress','armor']],help=[])=>{
  const input={campaignId,sceneId,restRef,requested,interrupted,gmSourceRef:gm.id,gmSourceRevision:gm.revision,choices:[]};
  input.choices=participants.map(({actorId,userId},i)=>{
   const sourceRef=restRef+'-'+actorId,sourceRevision='1',acceptHelp=help.includes(actorId);
   sources.set(sourceRef,{id:sourceRef,revision:sourceRevision,campaign:campaignId,scene:sceneId,principal:userId,recipients:[userId],actorId,
    origin:'discord_component',text:restChoiceText(input,moves[i],acceptHelp)});
   return {actorId,sourceRef,sourceRevision,moves:moves[i],...(acceptHelp?{acceptHelp}:{})};
  });
  return input;
 };
 return {file,get store(){return store;},options,make,sources,equipment,participants,reopen(){store.close();store=openActionStore(file,{rulesEnabled:true});}};
}

test('short rest applies each confirmed move with native tier and one capped Fear gain',t=>{
 const f=fixture(t),input=f.make('short'),sequence=[4,1,1,1];
 const {restRef,choices,interrupted,...terms}=input;
 const preview=f.store.previewPartyRestWindow(terms,f.options);
 assert.deepEqual(preview.actors.map(a=>a.actorId),['pc1','pc2']);
 assert.ok(preview.actors.every(a=>!Object.hasOwn(a,'state')));
 assert.equal(preview.effectsCommitted,false);
 assert.equal(f.store.readPcLife('c','pc1').defenses.hp.current,4);
 const result=f.store.settlePartyRest(input,{...f.options,rng:sides=>{assert.equal(sides,4);return sequence.shift();}});
 const [p1,p2]=result.actors.map(v=>v.after);
 assert.equal(p1.defenses.hp.current,1);
 assert.equal(p1.hope.hope,6);
 assert.equal(p2.life.stress.current,1);
 assert.equal(p2.defenses.armorSlots.current,0);
 assert.deepEqual(result.fear,{before:8,after:12});
 assert.deepEqual(result.dice,[4,1,1,1]);
 f.reopen();
 assert.deepEqual(f.store.settlePartyRest(input,{...f.options,rng(){throw Error('unexpected redraw');}}),result);
 assert.throws(()=>f.store.settlePartyRest({...input,interrupted:true},f.options),/replay conflict/);
});

test('interruption grants no short-rest benefit and reduces long-rest benefits to short',t=>{
 const f=fixture(t),noDraw=()=>{throw Error('unexpected draw');};
 const short=f.store.settlePartyRest(f.make('interrupted-short','short',true),{...f.options,rng:noDraw});
 assert.equal(short.result,'none');assert.deepEqual(short.dice,[]);assert.equal(f.store.readPcLife('c','pc1').defenses.hp.current,4);
 const long=f.store.settlePartyRest(f.make('interrupted-long','long',true),{...f.options,rng:()=>1});
 assert.equal(long.result,'short');assert.equal(f.store.readPcLife('c','pc1').defenses.hp.current,1);assert.deepEqual(long.fear,{before:8,after:9});
});

test('a fourth consecutive short rest is held until a completed long rest',t=>{
 const f=fixture(t),options={...f.options,rng:()=>1};
 for(const ref of ['one','two','three'])f.store.settlePartyRest(f.make(ref,'short',false,[[],[]]),options);
 assert.throws(()=>f.store.settlePartyRest(f.make('four'),options),/must choose a long rest/);
 const long=f.store.settlePartyRest(f.make('long','long',false,[['hp','stress'],['armor','prepare']]),options);
 assert.deepEqual(long.dice,[1]);assert.deepEqual(long.fear,{before:11,after:12});
 assert.equal(f.store.readPcLife('c','pc1').life.stress.current,0);
 assert.equal(f.store.readPcLife('c','pc1').defenses.hp.current,0);
 assert.equal(f.store.readPcLife('c','pc2').defenses.armorSlots.current,0);
 assert.equal(f.store.settlePartyRest(f.make('short-after-long'),options).result,'short');
});

test('SRD p. 52: party rest history survives attendance changes and restart',t=>{
 const f=fixture(t),options={...f.options,rng:()=>1};
 const rest=(ref,requested='short',interrupted=false)=>{
  const input=f.make(ref,requested,interrupted,[[],[]]);
  input.choices=input.choices.filter(choice=>f.participants.some(
   member=>member.actorId===choice.actorId&&member.presence!=='absent'));
  return f.store.settlePartyRest(input,options);
 };
 rest('both');
 f.participants[1].presence='absent';
 rest('one');
 assert.equal(rest('interruption','short',true).result,'none');
 f.participants[0].presence='absent';
 f.participants[1].presence='present';
 rest('other');
 f.reopen();
 f.participants[0].presence='late';
 assert.throws(()=>rest('four'),/must choose a long rest/);
 assert.equal(rest('interrupted-long','long',true).result,'short');
 assert.throws(()=>rest('still-four'),/must choose a long rest/);
 f.participants[0].presence='absent';
 assert.equal(rest('long','long').result,'long');
 f.participants[0].presence='present';
 assert.equal(rest('reset').result,'short');
});

test('SRD pp. 52, 73: equipped Self-Healing Armor clears a mark without a downtime move',t=>{
 const f=fixture(t,{armorMax:5}),options={...f.options,rng:()=>1};
 const armor={id:'cuirass',name:'Trollhide Cuirass',category:'armor',tier:2,equipped:true};
 f.equipment.set('pc1',{inventory:[armor],thresholds:{major:13,severe:25}});
 f.equipment.set('pc2',{inventory:[{...armor,equipped:false}]});
 const interrupted=f.store.settlePartyRest(f.make('interrupted','short',true,[[],[]]),options);
 assert.equal(interrupted.actors[0].after.defenses.armorSlots.current,3);
 const input=f.make('self-heal','short',false,[['prepare','prepare'],[]]);
 const short=f.store.settlePartyRest(input,options);
 assert.equal(short.actors[0].after.defenses.armorSlots.current,2);
 assert.equal(short.actors[0].armorRecovery.itemId,armor.id);
 assert.equal(short.actors[0].armorRecovery.cleared,1);
 assert.equal(short.actors[1].after.defenses.armorSlots.current,3);
 assert.deepEqual(short.dice,[1]);
 f.reopen();
 assert.deepEqual(f.store.settlePartyRest(input,{...options,rng(){throw Error('redraw');}}),short);
 const long=f.store.settlePartyRest(f.make('long','long',false,[[],[]]),options);
 assert.equal(long.actors[0].after.defenses.armorSlots.current,1);
 const repair=f.store.settlePartyRest(f.make('repair','short',false,[['armor'],[]]),options);
 assert.equal(repair.actors[0].after.defenses.armorSlots.current,0);
 assert.equal(repair.actors[0].armorRecovery,undefined);
});

test('a public confirmation, omitted owner and invalid die leave resources untouched',t=>{
 const f=fixture(t),input=f.make('choice'),before=f.store.readPcLife('c','pc1');
 f.sources.get(input.choices[0].sourceRef).recipients.push('other');
 assert.throws(()=>f.store.settlePartyRest(input,f.options),/private rest confirmation/);
 assert.throws(()=>f.store.settlePartyRest({...input,choices:input.choices.slice(1)},f.options),/Every present PC/);
 f.sources.get(input.choices[0].sourceRef).recipients.pop();
 assert.throws(()=>f.store.settlePartyRest(input,{...f.options,rng:()=>0}),/d4 out of range/);
 assert.throws(()=>f.store.settlePartyRest(input,f.options),/reconciliation/);
 assert.deepEqual(f.store.readPcLife('c','pc1'),before);
 assert.equal(f.store.fear.readPool('c').amount,8);
});

test('failure updating a second owner rolls back the rest and retains the dice claim',t=>{
 const f=fixture(t),other=new DatabaseSync(f.file);
 try{other.exec("CREATE TRIGGER fail_rest BEFORE UPDATE ON vk3_pc_life WHEN NEW.actor='pc2' BEGIN SELECT RAISE(ABORT,'failed second owner'); END;");}
 finally{other.close();}
 const before=f.store.readPcLife('c','pc1'),input=f.make('rollback');
 assert.throws(()=>f.store.settlePartyRest(input,{...f.options,rng:()=>1}),/failed second owner/);
 f.reopen();
 assert.deepEqual(f.store.readPcLife('c','pc1'),before);
 assert.equal(f.store.fear.readPool('c').amount,8);
 assert.throws(()=>f.store.settlePartyRest(input,{...f.options,rng(){throw Error('unexpected redraw');}}),/reconciliation/);
});

test('assisted recovery requires recipient consent and joint Prepare requires matching owner choices',t=>{
 const f=fixture(t,{hope:1}),prepare={kind:'prepare',group:'camp-watch'};
 const moves=[[{kind:'hp',targetActorId:'pc2'},prepare],[{kind:'armor',targetActorId:'pc1'},prepare]];
 const options={...f.options,rng:()=>1};
 assert.throws(()=>f.store.settlePartyRest(f.make('missing-consent','short',false,moves,['pc2']),options),/recipient must accept/);
 assert.throws(()=>f.store.settlePartyRest(f.make('no-partner','short',false,[[prepare],[]]),options),/at least two confirmed PCs/);
 const input=f.make('together','short',false,moves,['pc1','pc2']);
 const result=f.store.settlePartyRest(input,options);
 assert.deepEqual(result.dice,[1,1,1]);
 assert.equal(result.actors[0].after.defenses.armorSlots.current,0);
 assert.equal(result.actors[0].after.defenses.hp.current,4);
 assert.equal(result.actors[1].after.defenses.hp.current,1,'recovery uses the assisting tier');
 assert.equal(result.actors[1].after.defenses.armorSlots.current,3);
 assert.deepEqual(result.actors.map(v=>v.after.hope.hope),[3,3]);
});
