import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {planDomainLoadout} from '../../src/v2/rules/domain-loadout.js';
import {compileRestMoves} from '../../src/v2/native-party-rest-offers.js';
import {openActionStore} from '../../src/v2/rules/action-store.js';
import {openRecallStore} from '../../src/v2/recall-store.js';
import {createFictionalRecallTime} from '../../src/v2/fictional-recall-time.js';
import {restChoiceText} from '../../src/v2/rules/party-rest.js';
import {restOfferRef,restDeclineText} from '../../src/v2/rules/party-rest-offers.js';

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

function openOffer(f,ref='offer',requested='short',interrupted=false){
 const source={id:ref,revision:'1',campaign:'c',scene:'scene',principal:'owner-pc1',recipients:['owner-pc1'],actorId:'pc1',actors:['pc1'],origin:'discord_message',text:'I suggest we take a '+requested+' rest.'};
 f.sources.set(ref,source);
 const row=f.store.openPartyRestOffer(source,{declaration:source.text,requested,interrupted,gmSourceRef:'gm',gmSourceRevision:'1'},f.options);
 assert.equal(row.restRef,restOfferRef(source));
 return {row,source};
}
test('rest offer stages private owner choices without spending, then settles once and survives restart',t=>{
 const f=fixture(t),{row}=openOffer(f),input=f.make(row.restRef),before=f.store.readPcLife('c','pc1');
 assert.equal(f.store.readPartyRestOffer('c','scene').status,'pending');
 assert.throws(()=>f.store.settlePartyRestOffer('c','scene',row.restRef,f.options),/All present owners/);
 f.store.recordPartyRestOfferChoice('c','scene',row.restRef,input.choices[0],f.options);
 assert.deepEqual(f.store.readPcLife('c','pc1'),before);
 f.reopen();
 f.store.recordPartyRestOfferChoice('c','scene',row.restRef,input.choices[1],f.options);
 const receipt=f.store.settlePartyRestOffer('c','scene',row.restRef,{...f.options,rng:()=>1});
 assert.equal(receipt.result,'short');assert.equal(f.store.readPartyRestOffer('c','scene').status,'settled');
 assert.equal(receipt.actors[0].after.defenses.hp.current,1);
 f.reopen();assert.deepEqual(f.store.settlePartyRestOffer('c','scene',row.restRef,{...f.options,rng(){throw Error('redraw');}}),receipt);
});
test('revoked offer declaration, changed roster and private refusal cannot cause rest effects',t=>{
 const f=fixture(t),{row,source}=openOffer(f),input=f.make(row.restRef),before=f.store.readPcLife('c','pc1');
 f.store.recordPartyRestOfferChoice('c','scene',row.restRef,input.choices[0],f.options);
 source.revoked=true;
 assert.throws(()=>f.store.recordPartyRestOfferChoice('c','scene',row.restRef,input.choices[1],f.options),/private rest owner/);
 source.revoked=false;
 const removed=f.participants.pop();
 assert.throws(()=>f.store.recordPartyRestOfferChoice('c','scene',row.restRef,input.choices[1],f.options),/roster changed/);
 f.participants.push(removed);
 const decline={id:'decline',revision:'1',campaign:'c',scene:'scene',principal:'owner-pc2',recipients:['owner-pc2'],actorId:'pc2',actors:['pc2'],origin:'discord_component',text:restDeclineText({...row.terms,restRef:row.restRef})};
 f.sources.set(decline.id,decline);
 const receipt=f.store.declinePartyRestOffer('c','scene',row.restRef,decline,f.options);
 assert.equal(receipt.actorId,'pc2');
 assert.throws(()=>f.store.settlePartyRestOffer('c','scene',row.restRef,f.options),/approved party rest/);
 assert.deepEqual(f.store.readPcLife('c','pc1'),before);
 assert.equal(f.store.readPartyRestOffer('c','scene').status,'cancelled');
 assert.equal(openOffer(f,'another-offer').row.terms.requested,'short');
});
test('offer settlement of a third consecutive short rest does not invalidate its own commit',t=>{
 const f=fixture(t);
 for(let i=0;i<3;i++){
  const {row}=openOffer(f,'rest'+i),input=f.make(row.restRef,'short',false,[[],[]]);
  for(const choice of input.choices)f.store.recordPartyRestOfferChoice('c','scene',row.restRef,choice,f.options);
  assert.equal(f.store.settlePartyRestOffer('c','scene',row.restRef,{...f.options,rng:()=>1}).result,'short');
 }
 assert.throws(()=>openOffer(f,'fourth'),/must choose a long rest/);
 assert.equal(openOffer(f,'long','long').row.terms.requested,'long');
});

test('an owner can correct a pending rest selection, never overwrite a newer selection with an old control',t=>{
 const f=fixture(t),{row}=openOffer(f),input=f.make(row.restRef,'short',false,[['prepare'],[]]),old=input.choices[0];
 f.store.recordPartyRestOfferChoice('c','scene',row.restRef,old,f.options);
 const corrected={...old,sourceRef:old.sourceRef+'-corrected',moves:['hp']};
 f.sources.set(corrected.sourceRef,{...f.sources.get(old.sourceRef),id:corrected.sourceRef,text:restChoiceText(input,corrected.moves)});
 const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
 assert.throws(()=>f.store.recordPartyRestOfferChoice('c','scene',row.restRef,corrected,f.options),/choice changed/);
 f.store.recordPartyRestOfferChoice('c','scene',row.restRef,corrected,f.options,hash(old));
 assert.throws(()=>f.store.recordPartyRestOfferChoice('c','scene',row.restRef,old,f.options,hash(corrected)),/superseded/);
 f.store.recordPartyRestOfferChoice('c','scene',row.restRef,input.choices[1],f.options);
 const result=f.store.settlePartyRestOffer('c','scene',row.restRef,{...f.options,rng:()=>1});
 assert.equal(result.actors[0].after.defenses.hp.current,1);
 assert.equal(result.actors[0].after.hope.hope,5);
});
test('rest selection compiler accepts printed recovery and joint Prepare only, with explicit ally scope',()=>{
 const terms={campaignId:'c',sceneId:'s',restRef:'r',requested:'short'};
 assert.deepEqual(compileRestMoves(terms,['joint_prepare',{kind:'hp',targetActorId:'ally'}],true,['ally']),[{kind:'prepare',group:'r'},{kind:'hp',targetActorId:'ally'}]);
 assert.deepEqual(compileRestMoves(terms,['hp','hp'],false,[]),['hp','hp']);
 for(const moves of [['invented'],['hp','hp','hp'],['joint_prepare','joint_prepare'],[{kind:'hp',targetActorId:'stranger'}]])assert.throws(()=>compileRestMoves(terms,moves,false,[]));
});

function avoidDeath(f){
 const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex'),store=f.store,check=()=>{},a='pc2',u='owner-pc2',c='c',sceneId='scene';
 const attack={id:'final-hit',campaignId:c,sceneId,actorId:a,ownerUserId:u,controlRevision:'1',resultRef:'roll',resultHash:'roll-hash',termsHash:'offer-hash',sourceRef:'attack-source',sourceRevision:'1',damage:10,major:8,severe:16,defenses:{resistance:'none',armorReduction:1,armorAllowed:true}};
 const armor={id:'armor',kind:'incoming_armor_choice',campaignId:c,sceneId,attackRef:attack.id,actorId:a,ownerUserId:u,controlRevision:'1',resultRef:'roll',resultHash:'roll-hash',termsHash:'offer-hash',sourceRef:'armor-source',sourceRevision:'1',useArmor:false};
 store.commitIncomingDamage({campaignId:c,attackRef:attack.id,expectedRevision:1},{check,readAttack:()=>attack,readArmorChoice:()=>armor});
 const sourceAuthority={inspectReference:()=>({campaign:c,scene:sceneId,principal:u,actors:[a],recipients:[u]})};
 const readActorSnapshot=()=>{const {life,defenses,hope}=store.readPcLife(c,a);return {actorId:a,ownerUserId:u,controlRevision:'1',status:life.status,data:{level:life.level,death_state:life.deathState,resources:{hp:defenses.hp,armor:defenses.armorSlots,stress:life.stress,hope:hope.hope,hope_max:hope.cap},features:[]}};};
 const eligibility=store.readIncomingDeath(c,attack.id),base={campaignId:c,sceneId,actorId:a,ownerUserId:u,controlRevision:'1',requestRef:eligibility.id,eligibilityHash:hash(eligibility),resourceRevision:2,actorSnapshotHash:hash(readActorSnapshot()),sourceRef:'owner-source',sourceRevision:'1'};
 const review={...base,id:'review',kind:'incoming_death_review',sequence:1},choice={...base,id:'choice',kind:'incoming_death_choice',sequence:2,reviewRef:'review',move:'avoid_death'};
 store.recordIncomingDeathReview(c,attack.id,{check,sourceAuthority,readEvidence:()=>review});
 store.recordIncomingDeathChoice(c,attack.id,{check,sourceAuthority,readEvidence:()=>choice});
 return store.resolveIncomingDeath(c,attack.id,{check,sourceAuthority,readActorSnapshot,rng:()=>12});
}
test('SRD p. 53: unconscious Avoid Death PC cannot take rest moves, but actual ally healing wakes them',t=>{
 const f=fixture(t),death=avoidDeath(f);
 assert.equal(death.result,'unconscious');
 assert.throws(()=>f.store.settlePartyRest(f.make('unconscious-move','short',false,[[],['prepare']]),f.options),/cannot take downtime moves/);
 const result=f.store.settlePartyRest(f.make('aid','short',false,[[{kind:'hp',targetActorId:'pc2'}],[]],['pc2']),{...f.options,rng:()=>1});
 const p=result.actors[1].after;
 assert.equal(p.defenses.hp.current,3);assert.equal(p.life.deathState.status,'recovered');assert.equal(p.hope.cap,6);
});
test('SRD p. 53: interrupted long rest does not wake Avoid Death; completed long rest wakes without inventing HP recovery',t=>{
 const f=fixture(t);avoidDeath(f);
 const options={...f.options,rng:()=>1};
 const interrupted=f.store.settlePartyRest(f.make('interrupted','long',true,[[],[]]),options);
 assert.equal(interrupted.actors[1].after.life.deathState.status,'unconscious');
 const complete=f.store.settlePartyRest(f.make('complete','long',false,[[],[]]),options);
 assert.equal(complete.actors[1].after.life.deathState.status,'recovered');
 assert.equal(complete.actors[1].after.defenses.hp.current,6);
 const healing=f.store.settlePartyRest(f.make('heal','short',false,[[],['hp']]),options);
 assert.equal(healing.actors[1].after.defenses.hp.current,2);
});

test('SRD pp. 8, 52: private rest loadout selection projects exactly, even if rest is interrupted',t=>{
 const f=fixture(t),cards=Array.from({length:6},(_,i)=>({name:'Card '+i,domain:'Hex',level:1,active:i<5}));
 const sheets=new Map(['pc1','pc2'].map(a=>[a,{id:a,guild_id:'c',owner_user_id:'owner-'+a,data:{domain_cards:structuredClone(cards)}}]));
 const o={...f.options,readCharacter:a=>sheets.get(a),rng:()=>1};
 const first=f.make('loadout','short',true,[[],[]]),choice=first.choices[0],names=['Card 0','Card 2','Card 4','Card 5'];
 choice.loadout=names;
 const source=f.sources.get(choice.sourceRef);
 assert.throws(()=>f.store.settlePartyRest(first,o),/private rest confirmation/);
 source.text=restChoiceText(first,choice.moves,false,names);
 const result=f.store.settlePartyRest(first,o);
 assert.equal(result.result,'none');assert.deepEqual(result.dice,[]);
 const projected=f.store.projectDomainLoadout('c','pc1','owner-pc1',cards);
 assert.deepEqual(projected.filter(c=>c.active).map(c=>c.name),names);
 assert.equal(f.store.readPcLife('c','pc1').life.stress.current,5);
 assert.deepEqual(f.store.projectDomainLoadout('c','pc2','owner-pc2',cards),cards);
 f.reopen();
 assert.deepEqual(f.store.projectDomainLoadout('c','pc1','owner-pc1',cards),projected);
 const second=f.make('second-loadout','long',false,[[],[]]);
 second.choices[0].loadout=['Card 1'];
 f.sources.get(second.choices[0].sourceRef).text=restChoiceText(second,[],false,['Card 1']);
 assert.deepEqual(f.store.settlePartyRest(second,o).loadouts[0].before,projected);
 assert.deepEqual(f.store.projectDomainLoadout('c','pc1','owner-pc1',cards).filter(c=>c.active).map(c=>c.name),['Card 1']);
 assert.throws(()=>f.store.projectDomainLoadout('c','pc1','owner-pc2',cards),/Exact owned/);
 assert.throws(()=>f.store.projectDomainLoadout('c','pc1','owner-pc1',cards.slice(0,5)),/Exact owned/);
});
test('SRD p. 8: loadout cannot add unowned, duplicate, or more than five cards',()=>{
 const cards=Array.from({length:6},(_,i)=>({name:'Card '+i,active:i<5}));
 for(const names of [cards.map(c=>c.name),['Card 0','Card 0'],['Unknown']])assert.throws(()=>planDomainLoadout(cards,names),/unique already owned/);
 assert.deepEqual(planDomainLoadout(cards,[]),cards.map(c=>({...c,active:false})));
});

test('SRD pp. 52, 91: automatic long-rest project ticks persist, require owner choice, and stop at zero',t=>{
 const f=fixture(t),o={...f.options,rng:()=>1};
 const start={kind:'project',mode:'automatic',title:'Decipher the tablet',countdown:3};
 const input=f.make('project-start','long',false,[[start],[]]);
 const result=f.store.settlePartyRest(input,o);
 const project=result.projects[0].after;
 assert.equal(project.remaining,2);
 assert.equal(project.startingValue,3);
 assert.deepEqual(result.dice,[1]);
 f.reopen();
 assert.deepEqual(f.store.readDowntimeProjects('c','pc1','owner-pc1'),[project]);
 assert.deepEqual(f.store.readDowntimeProjects('c','pc2','owner-pc2'),[]);
 assert.throws(()=>f.store.readDowntimeProjects('c','pc1','owner-pc2'),/Exact owner project/);
 const advance={kind:'project',mode:'automatic',projectRef:project.projectRef};
 const interrupted=f.store.settlePartyRest(f.make('project-interrupted','long',true,[[advance],[]]),o);
 assert.equal(interrupted.result,'short');
 assert.equal(interrupted.projects,undefined);
 assert.deepEqual(f.store.readDowntimeProjects('c','pc1','owner-pc1'),[project]);
 assert.throws(()=>f.make('short-project','short',false,[[advance],[]]),/supported rest moves/);
 assert.throws(()=>f.store.settlePartyRest(f.make('wrong-owner','long',false,[[],[advance]]),o),/Current owned project/);
 assert.throws(()=>f.store.settlePartyRest(f.make('duplicate-start','long',false,[[start],[]]),o),/not restarted/);
 const doneInput=f.make('project-done','long',false,[[advance,advance],[]]);
 const done=f.store.settlePartyRest(doneInput,o);
 assert.deepEqual(done.projects.map(v=>v.after.remaining),[1,0]);
 assert.equal(f.store.readDowntimeProjects('c','pc1','owner-pc1')[0].remaining,0);
 assert.deepEqual(f.store.settlePartyRest(doneInput,{...o,rng(){throw Error('redraw');}}),done);
 assert.throws(()=>f.store.settlePartyRest(f.make('project-too-far','long',false,[[advance],[]]),o),/Completed project/);
});
test('project progress uses the exact selected GM-approved automatic terms, not arbitrary outcomes',t=>{
 const f=fixture(t),terms={campaignId:'c',sceneId:'scene',restRef:'work',requested:'long'};
 const start={kind:'project',mode:'automatic',title:'Read sigils',countdown:4};
 assert.deepEqual(compileRestMoves(terms,[start],false,[]),[start]);
 for(const move of [{...start,countdown:0},{...start,mode:'invented'},{...start,advance:3}])
  assert.throws(()=>compileRestMoves(terms,[move],false,[]));
 const input=f.make('project-edited','long',false,[[start],[]]);
 input.choices[0].moves[0]={...start,countdown:1};
 assert.throws(()=>f.store.settlePartyRest(input,f.options),/private rest confirmation/);
 assert.deepEqual(f.store.readDowntimeProjects('c','pc1','owner-pc1'),[]);
});

test('SRD p. 75 automatic owned loot recovery uses the completed rest transaction',t=>{
 const f=fixture(t),bedroll={id:'bedroll',name:'Premium Bedroll',category:'item',quantity:1};
 f.equipment.set('pc1',{inventory:[bedroll]});
 f.equipment.set('pc2',{inventory:[{...bedroll,disposition:'lost'}]});
 const interrupted=f.store.settlePartyRest(f.make('no-rest','short',true,[[],[]]),{...f.options,rng(){throw Error('No interrupted rest dice');}});
 assert.equal(interrupted.actors[0].after.life.stress.current,5);
 const input=f.make('bedroll','short',false,[['hp','prepare'],[]]);
 let draws=0;const result=f.store.settlePartyRest(input,{...f.options,rng:()=>{draws++;return 1;}});
 assert.equal(draws,2);assert.equal(result.actors[0].after.life.stress.current,4);assert.equal(result.actors[0].itemRecovery.cleared,1);
 assert.equal(result.actors[1].after.life.stress.current,5);
 f.reopen();assert.deepEqual(f.store.settlePartyRest(input,{...f.options,rng(){throw Error('No redraw');}}),result);
 const capped=f.store.settlePartyRest(f.make('full-clear','long',false,[['stress'],[]]),{...f.options,rng:()=>1});
 assert.equal(capped.actors[0].after.life.stress.current,0);assert.equal(capped.actors[0].itemRecovery,undefined);
});
test('SRD p. 75 owned loot ambiguity refuses settlement before rest dice',t=>{
 const f=fixture(t),item={id:'bedroll',name:'Premium Bedroll',category:'item'};
 f.equipment.set('pc1',{inventory:[item,item]});
 assert.throws(()=>f.store.settlePartyRest(f.make('duplicate','short',false,[[],[]]),{...f.options,rng(){throw Error('No dice before preflight');}}),/Exact owned item identity/);
 assert.equal(f.store.readPcLife('c','pc1').life.stress.current,5);
});

test('P1-03-E native completed rest receipts issue one fictional recall cycle each, with exact restart and interruption ancestry',t=>{
 const f=fixture(t),options={...f.options,rng:()=>1},file=join(f.file,'..','recall.sqlite');
 let recall=openRecallStore(file);
 try{
 let time=createFictionalRecallTime({recallStore:recall,readCompletedCycles:c=>f.store.readCompletedRestCycles(c)});
 const rest=(ref,requested='short',interrupted=false)=>f.store.settlePartyRest(f.make(ref,requested,interrupted,[[],[]]),options);
 assert.equal(time.sync('c'),0);
 rest('complete-1');assert.equal(time.sync('c'),1);
 rest('short-interruption','short',true);assert.equal(time.sync('c'),1);
 rest('long-interruption','long',true);assert.equal(time.sync('c'),2);
 rest('complete-long','long');assert.equal(time.sync('c'),3);
 assert.equal(time.sync('c'),3);assert.equal(time.sync('foreign'),0);
 assert.equal(f.store.readCompletedRestCycles('c').length,3);
 f.reopen();recall.close();recall=openRecallStore(file);
 time=createFictionalRecallTime({recallStore:recall,readCompletedCycles:c=>f.store.readCompletedRestCycles(c)});
 assert.equal(time.sync('c'),3);rest('next');assert.equal(time.sync('c'),4);
 const original=f.store.readCompletedRestCycles('c');
 const tampered=createFictionalRecallTime({recallStore:recall,readCompletedCycles:()=>original.map((v,i)=>i===0?{...v,receiptHash:'a'.repeat(64)}:v)});
 assert.throws(()=>tampered.sync('c'),/history requires reconciliation/);assert.equal(recall.readClock('c'),4);
 const missing=createFictionalRecallTime({recallStore:recall,readCompletedCycles:()=>original.slice(1)});
 assert.throws(()=>missing.sync('c'),/missing from source history/);assert.equal(recall.readClock('c'),4);
 }finally{recall.close();}
});

test('SRD p. 52: a later GM interruption preserves confirmations, changes benefits, and cannot be bypassed',t=>{
 const f=fixture(t),before=f.store.readPcLife('c','pc1');
 for(const requested of ['short','long']){
  const {row}=openOffer(f,'later-'+requested,requested),input=f.make(row.restRef,requested,false,[['hp'],[]]);
  f.store.recordPartyRestOfferChoice('c','scene',row.restRef,input.choices[0],f.options);
  const terms={campaignId:'c',sceneId:'scene',restRef:row.restRef,gmSourceRef:'gm',gmSourceRevision:'1'};
  assert.throws(()=>f.store.recordPartyRestInterruption(terms,{...f.options,gmSourceAuthority:{...f.options.gmSourceAuthority,inspectControl:()=>({role:'owner',kind:'pc'})}}),/independent GM/);
  assert.throws(()=>f.store.recordPartyRestInterruption(terms,{...f.options,check(){throw Error('revoked');}}),/revoked/);
  assert.equal(f.store.readPartyRestOffer('c','scene').interruption,undefined);
  const interrupted=f.store.recordPartyRestInterruption(terms,f.options);
  assert.equal(interrupted.effectsCommitted,false);assert.deepEqual(f.store.recordPartyRestInterruption(terms,f.options),interrupted);
  assert.deepEqual(f.store.readPartyRestOffer('c','scene').choices,[input.choices[0]]);
  assert.deepEqual(f.store.readPcLife('c','pc1'),before);
  f.reopen();
  f.store.recordPartyRestOfferChoice('c','scene',row.restRef,input.choices[1],f.options);
  assert.throws(()=>f.store.settlePartyRest(input,f.options),/Exact recorded GM rest interruption/);
  assert.throws(()=>f.store.settlePartyRest({...input,interrupted:true},f.options),/Exact recorded GM rest interruption/);
  const faces=[],receipt=f.store.settlePartyRestOffer('c','scene',row.restRef,{...f.options,rng:s=>{faces.push(s);return 1;}});
  assert.equal(receipt.input.interruptionRef,interrupted.id);
  assert.equal(receipt.result,requested==='short'?'none':'short');assert.deepEqual(faces,requested==='short'?[]:[4,4]);
  assert.equal(receipt.actors[0].after.defenses.hp.current,requested==='short'?4:1);
  assert.throws(()=>f.store.recordPartyRestInterruption(terms,f.options),/no longer interruptible/);
  f.reopen();assert.deepEqual(f.store.settlePartyRestOffer('c','scene',row.restRef,{...f.options,rng(){throw Error('redraw');}}),receipt);
 }
});

import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
test('conversational GM interruption of a pending long rest retains private owner selections across restart',async t=>{
 const second={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Ivo',
  data:{level:2,resources:{hp:{current:2,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
 const f=await nativeFeatureUseFixture(t,{extraPc:second,pcOnly:true,deferEncounter:true,hpMarked:4}),root=f.f;
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 let kind='downtime.offer_rest',declaration='I suggest we take a long rest.',moves=['hp'];
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=sides=>{assert.equal(sides,4);return 1;};
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'rest-options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const option=history[0].toolResults[0].result.operations.find(v=>v.action.kind===kind&&(kind!=='downtime.offer_rest'||v.action.parameters.requested==='long'));
   assert.ok(option,'discover '+kind);const {reason,...proposal}=option;
   if(kind==='downtime.offer_rest')proposal.action.parameters={requested:'long',interrupted:false,declaration};
   if(kind==='downtime.offer_rest_moves')proposal.action.parameters={...proposal.action.parameters,moves,accept_help:false,loadout:null,declaration};
   return {toolCalls:[{id:'rest-propose',name:'action_propose',arguments:proposal}]};
  }
  assert.equal(history[1].toolResults[0].result.effects_committed,false);
  return {text:kind==='downtime.interrupt_rest'?'A burst of noise interrupts the rest.':'Your downtime choices are yours.',materialClaims:[]};
 }};
 f.restart();
 async function say(actor,text){
  declaration=text;const src=await f.authoredSource(actor,text),origin=f.options.sourceAuthority.eventForReference(src.id);
  root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:actor==='pc'?'private':'private-pc2',author:{id:actor==='pc'?'u':'u2',bot:false},content:text,webhookId:null,system:false});
  await root.root.drain();assert.deepEqual(root.errors,[]);
 }
 const press=(id,user,message)=>({id,client:root.client,guildId:'c',channelId:message.channelId,user:{id:user,bot:false},message,customId:message.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async p=>root.replies.push(p),reply:async p=>root.replies.push(p)});
 const emit=async e=>{root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);};
 const control=ch=>root.sent.find(m=>m.channelId===ch&&m.components?.some(r=>r.components.some(b=>b.custom_id.startsWith('vk2rest:')&&b.custom_id.endsWith(':confirm'))));
 await say('pc',declaration);
 assert.equal(root.sent.filter(m=>m.content?.startsWith('The GM offers a long rest')).length,2);
 kind='downtime.offer_rest_moves';await say('pc','I tend my wounds.');
 await emit(press('rest-confirm-first','u',control('private')));
 const pending=f.rules.readPartyRestOffer('c','s');assert.equal(pending.choices.length,1);assert.equal(f.rules.readPcLife('c','pc').defenses.hp.current,4);
 kind='downtime.interrupt_rest';await say('pc','I hear something outside the door.');
 const interrupted=f.rules.readPartyRestOffer('c','s');
 assert.ok(interrupted.interruption);assert.deepEqual(interrupted.choices,pending.choices);
 assert.equal(root.sent.filter(m=>m.content?.startsWith('The long rest was interrupted.')).length,2);
 assert.equal(f.rules.readPcLife('c','pc').defenses.hp.current,4);
 f.restart();kind='downtime.offer_rest_moves';moves=[];await say('pc2','I forgo both downtime moves.');
 await emit(press('rest-confirm-second','u2',control('private-pc2')));
 const receipt=f.rules.readPartyRestOffer('c','s').result;assert.equal(receipt.result,'short');assert.equal(receipt.input.interruptionRef,interrupted.interruption.id);assert.deepEqual(receipt.dice,[1,1]);assert.equal(f.rules.readPcLife('c','pc').defenses.hp.current,1);
});

for(const [faces,expectedTicks] of [[[12,1],2],[[1,12],1],[[4,4],3],[[2,1],0],[[1,2],0]])test('complex project roll '+faces.join('/')+' uses confirmed move and ordinary owner Action Roll across restart',async t=>{
 const second={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Ivo',
  data:{level:2,resources:{hp:{current:2,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
 const f=await nativeFeatureUseFixture(t,{extraPc:second,pcOnly:true,deferEncounter:true,hpMarked:4}),root=f.f;
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 let kind='downtime.offer_rest',declaration='I suggest we take a long rest.',moves=[{kind:'project',mode:'rolled',title:'Read sigils',countdown:4}];
 root.rootOptions.nativeFeatureRollsEnabled=true;let draws=0;root.rootOptions.clock=()=>30000;root.rootOptions.rng=sides=>{if(sides===4)return 1;assert.equal(sides,12);return faces[draws++];};
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication'){
   if(kind==='project-roll'){const selected=context.options.find(v=>v.kind==='downtime.roll_project');assert.ok(selected);return {text:JSON.stringify({decision:'roll',option:selected.index,declaration,distance:null,bands:[],trait:'Instinct',difficulty:10,stakes:'Read the sigils; progress depends on the Action Roll.'})};}
   return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  }
  if(context.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(context.purpose==='post_roll_gm_move')return {text:'{"move":"fiction_only"}'};
  if(context.purpose==='post_roll_consequence')return {text:context.outcome.success?'The sigils reveal another clue.':'The translation remains difficult.',materialClaims:[]};
  if(kind==='project-roll')return {text:'The sigils require closer study.',materialClaims:[]};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'rest-options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const option=history[0].toolResults[0].result.operations.find(v=>v.action.kind===kind&&(kind!=='downtime.offer_rest'||v.action.parameters.requested==='long'));
   assert.ok(option,'discover '+kind);const {reason,...proposal}=option;
   if(kind==='downtime.offer_rest')proposal.action.parameters={requested:'long',interrupted:false,declaration};
   if(kind==='downtime.offer_rest_moves')proposal.action.parameters={...proposal.action.parameters,moves,accept_help:false,loadout:null,declaration};
   return {toolCalls:[{id:'rest-propose',name:'action_propose',arguments:proposal}]};
  }
  assert.equal(history[1].toolResults[0].result.effects_committed,false);
  return {text:kind==='downtime.interrupt_rest'?'A burst of noise interrupts the rest.':'Your downtime choices are yours.',materialClaims:[]};
 }};
 f.restart();
 async function say(actor,text){
  declaration=text;const src=await f.authoredSource(actor,text),origin=f.options.sourceAuthority.eventForReference(src.id);
  root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:actor==='pc'?'private':'private-pc2',author:{id:actor==='pc'?'u':'u2',bot:false},content:text,webhookId:null,system:false});
  await root.root.drain();assert.deepEqual(root.errors,[]);return src;
 }
 const press=(id,user,message)=>({id,client:root.client,guildId:'c',channelId:message.channelId,user:{id:user,bot:false},message,customId:message.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async p=>root.replies.push(p),reply:async p=>root.replies.push(p)});
 const emit=async e=>{root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);};
 const control=ch=>root.sent.find(m=>m.channelId===ch&&m.components?.some(r=>r.components.some(b=>b.custom_id.startsWith('vk2rest:')&&b.custom_id.endsWith(':confirm'))));
 await say('pc',declaration);
 assert.equal(root.sent.filter(m=>m.content?.startsWith('The GM offers a long rest')).length,2);
 kind='downtime.offer_rest_moves';await say('pc','I work on deciphering the sigils.');
 await emit(press('rest-confirm-first','u',control('private')));
 const pending=f.rules.readPartyRestOffer('c','s');assert.equal(pending.choices.length,1);assert.equal(f.rules.readPcLife('c','pc').defenses.hp.current,4);
 f.restart();kind='downtime.offer_rest_moves';moves=[];await say('pc2','I forgo both downtime moves.');
 await emit(press('project-rest-second','u2',control('private-pc2')));
 const receipt=f.rules.readPartyRestOffer('c','s').result;assert.equal(receipt.result,'long');assert.equal(receipt.projects[0].after.remaining,4);
 const grants=f.rules.readPendingProjectRolls('c','pc','u');assert.equal(grants.length,1);assert.deepEqual(f.rules.readPendingProjectRolls('c','pc2','u2'),[]);
 assert.equal(draws,0);
 kind='project-roll';const source=await say('pc','I roll to read the sigils.');
 const plan=f.rules.readNativeOwnerActionRollPlan('c',source.id);assert.ok(plan);const q=plan.prospectiveRequest.id;
 assert.equal(draws,0);assert.equal(f.rules.read('c',q).status,'awaiting_player_roll');
 const notice=root.sent.at(-1);notice.createdTimestamp=10000;
 f.restart();
 const choice={...press('project-roll-choice','u',notice),customId:'vk2roll:'+q,createdTimestamp:20000};
 await emit(choice);
 const rolled=f.rules.readProjectRoll('c',q);assert.ok(rolled);assert.equal(rolled.ticks,expectedTicks);assert.equal(rolled.after.remaining,4-expectedTicks);assert.equal(draws,2);
 assert.deepEqual(f.rules.readPendingProjectRolls('c','pc','u'),[]);
 assert.equal(f.rules.readDowntimeProjects('c','pc','u')[0].remaining,4-expectedTicks);
 f.restart();assert.deepEqual(f.rules.readProjectRoll('c',q),rolled);assert.deepEqual(f.rules.readPendingProjectRolls('c','pc','u'),[]);
});

test('SRD pp. 52, 91, 184: rolled project entitlements require effective long rest and one selected move',t=>{
 const f=fixture(t),move={kind:'project',mode:'rolled',title:'Restore the archive',countdown:5},o={...f.options,rng:()=>1};
 assert.deepEqual(compileRestMoves({campaignId:'c',sceneId:'scene',restRef:'work',requested:'long'},[move],false,[]),[move]);
 const interrupted=f.store.settlePartyRest(f.make('interrupted-project','long',true,[[move],[]]),o);
 assert.equal(interrupted.result,'short');
 assert.deepEqual(f.store.readPendingProjectRolls('c','pc1','owner-pc1'),[]);
 const settled=f.store.settlePartyRest(f.make('project-grant','long',false,[[move],[]]),o);
 assert.equal(settled.projects[0].after.remaining,5);
 const grants=f.store.readPendingProjectRolls('c','pc1','owner-pc1');assert.equal(grants.length,1);
 assert.deepEqual(f.store.readPendingProjectRolls('c','pc1','owner-pc2'),[]);
 f.reopen();assert.deepEqual(f.store.readPendingProjectRolls('c','pc1','owner-pc1'),grants);
});

test('SRD pp. 79-80: private potion use and rest controls deliver exact current extra moves',async t=>{
 const second={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Ivo',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
 const f=await nativeFeatureUseFixture(t,{extraPc:second,pcOnly:true,deferEncounter:true,hpMarked:4,stressMarked:4,armorMarked:2}),root=f.f;
 const original=root.repository.getCharacter;
 root.repository.getCharacter=id=>{const c=original(id);return id==='pc'?{...c,data:{...c.data,inventory:[{id:'pendant',name:"Timekeeper's Pendant",category:'item',quantity:1},{id:'stability',name:'Potion of Stability',category:'consumable',quantity:1}]}}:c;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 let kind='equipment.offer_consume',declaration='I drink the Potion of Stability.',moves=['hp','stress','armor','prepare'];
 let draws=0;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=sides=>{assert.equal(sides,4);draws++;return 1;};
 root.rootOptions.provider={async generate({context,history}){
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const option=history[0].toolResults[0].result.operations.find(v=>v.action.kind===kind&&(kind!=='downtime.offer_rest'||v.action.parameters.requested==='long')&&(kind!=='equipment.offer_consume'||v.action.parameters.item==='stability'));
   assert.ok(option,'discover '+kind);const {reason,...proposal}=option;
   if(kind==='equipment.offer_consume'){assert.match(reason,/additional downtime move/);proposal.action.parameters={...proposal.action.parameters,pressure:'calm',declaration};}
   if(kind==='downtime.offer_rest')proposal.action.parameters={requested:'long',interrupted:false,declaration};
   if(kind==='downtime.offer_rest_moves'){assert.match(reason,moves.length?/up to 4 downtime moves/:/up to 2 downtime moves/);proposal.action.parameters={...proposal.action.parameters,moves,accept_help:false,loadout:null,declaration};}
   return {toolCalls:[{id:'propose',name:'action_propose',arguments:proposal}]};
  }
  assert.equal(history[1].toolResults[0].result.effects_committed,false);
  return {text:'The choice is yours.',materialClaims:[]};
 }};
 f.restart();
 async function say(text,actor='pc'){
  declaration=text;const src=await f.authoredSource(actor,text),origin=f.options.sourceAuthority.eventForReference(src.id);
  root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:actor==='pc'?'private':'private-pc2',author:{id:actor==='pc'?'u':'u2',bot:false},content:text,webhookId:null,system:false});
  await root.root.drain();assert.deepEqual(root.errors,[]);
 }
 const press=async(id,message,owner='u')=>{
  root.client.emit('interactionCreate',{id,client:root.client,guildId:'c',channelId:message.channelId,user:{id:owner,bot:false},message,customId:message.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async p=>root.replies.push(p)});
  await root.root.drain();assert.deepEqual(root.errors,[]);
 };
 await say(declaration);
 const potion=root.sent.find(m=>m.content?.startsWith('Use one Potion of Stability?'));assert.ok(potion);assert.match(potion.content,/additional downtime move/);
 await press('drink-stability',potion);assert.equal(draws,0);
 assert.equal(f.rules.readRestTimedConsumableBonuses('c','pc','u').find(v=>v.attribute==='downtime_moves').amount,1);
 f.restart();
 kind='downtime.offer_rest';await say('I propose we take a long rest.');
 const invite=root.sent.find(m=>m.channelId==='private'&&m.content?.startsWith('The GM offers a long rest.'));assert.match(invite.content,/up to 4 downtime moves/);
 kind='downtime.offer_rest_moves';await say('I tend my wounds, clear stress, repair armor, and prepare.');
 const control=root.sent.find(m=>m.content?.startsWith('Confirm your long rest moves:'));assert.ok(control);assert.match(control.content,/Tend to Wounds; Clear Stress; Repair Armor; Prepare/);
 await press('extra-rest-choice',control);assert.equal(draws,0);
 moves=[];await say('I forgo my downtime moves.','pc2');
 const other=root.sent.find(m=>m.channelId==='private-pc2'&&m.content?.startsWith('Confirm your long rest moves:'));assert.ok(other);
 await press('other-rest-choice',other,'u2');assert.equal(draws,1);
 const receipt=f.rules.readPartyRestOffer('c','s').result;assert.equal(receipt.actors[0].moveEntitlement.limit,4);assert.equal(receipt.actors[0].after.defenses.hp.current,0);assert.equal(receipt.actors[0].after.life.stress.current,0);assert.equal(receipt.actors[0].after.defenses.armorSlots.current,0);
 assert.deepEqual(f.rules.readRestTimedConsumableBonuses('c','pc','u'),[]);
 f.restart();await press('extra-rest-choice',control);assert.equal(draws,1);assert.deepEqual(f.rules.readPartyRestOffer('c','s').result,receipt);
});

test('SRD pp. 75-77: crafting consumes exact materials or Stress as one native downtime move',t=>{
 const f=fixture(t);
 const recipe=(id,name)=>({id,name,category:'item',quantity:1});
 const ingredient=(id,name)=>({id,name,category:'mundane',quantity:1});
 const base=[recipe('stamina','Minor Stamina Potion Recipe'),recipe('health','Minor Health Potion Recipe'),recipe('smoke','Vial of Darksmoke Recipe'),recipe('dust','Mythic Dust Recipe'),ingredient('bone','Creature Bone'),ingredient('blood','Vial of Blood'),ingredient('gold','Handful of Fine Gold Dust')];
 const options={...f.options,readCharacter:a=>({id:a,guild_id:'c',owner_user_id:'owner-'+a,data:{inventory:a==='pc1'?base:[]}}),rng:()=>1};
 const craft=(recipeItemId,ingredientItemId)=>({kind:'craft',recipeItemId,ingredientItemId});
 const inventory=()=>f.store.projectWeaponInventory('c','pc1','owner-pc1',base);
 assert.throws(()=>f.store.settlePartyRest(f.make('invalid','short',false,[[craft('health','bone')],[]]),options),/recipe ingredient/);
 assert.deepEqual(inventory(),base);
 const interrupted=f.store.settlePartyRest(f.make('interrupted-craft','short',true,[[craft('stamina','bone')],[]]),options);
 assert.equal(interrupted.actors[0].crafts,undefined);
 assert.deepEqual(inventory(),base);
 const input=f.make('craft-first','short',false,[[craft('stamina','bone'),craft('smoke',null)],[]]);
 const result=f.store.settlePartyRest(input,options);
 assert.equal(result.actors[0].crafts.length,2);
 assert.equal(result.actors[0].after.life.stress.current,6);
 assert.deepEqual(result.dice,[1]);
 assert.ok(inventory().some(v=>v.name==='Minor Stamina Potion'));
 assert.ok(inventory().some(v=>v.name==='Vial of Darksmoke'));
 assert.ok(!inventory().some(v=>v.id==='bone'));
 assert.throws(()=>f.store.settlePartyRest(f.make('full-stress','short',false,[[craft('smoke',null)],[]]),options),/affordable/);
 f.reopen();
 assert.deepEqual(f.store.settlePartyRest(input,{...options,rng(){throw Error('redraw');}}),result);
 const next=f.store.settlePartyRest(f.make('craft-second','long',false,[[craft('health','blood'),craft('dust','gold')],[]]),options);
 assert.equal(next.actors[0].crafts.length,2);
 assert.ok(inventory().some(v=>v.name==='Minor Health Potion'));
 assert.ok(inventory().some(v=>v.name==='Mythic Dust'));
 assert.equal(inventory().filter(v=>v.category==='item').length,4);
 assert.equal(inventory().filter(v=>v.category==='mundane').length,0);
});

test('SRD pp. 81-82: rest consumables supplement native downtime moves and shared Clear Stress',t=>{
 const f=fixture(t),base=[{id:'moss',name:'Sweet Moss',category:'consumable',quantity:2},{id:'pipe',name:'Pipeweed',category:'consumable',quantity:1}],calls=[];
 const use=(itemId,resource)=>({kind:'rest_item',itemId,resource}),moves=['stress','prepare',use('moss','hp'),use('pipe','stress')];
 const options={...f.options,readCharacter:a=>({id:a,guild_id:'c',owner_user_id:'owner-'+a,data:{inventory:a==='pc1'?base:[]}}),rng:sides=>{calls.push(sides);return sides===10?3:1;}};
 const inventory=()=>f.store.projectWeaponInventory('c','pc1','owner-pc1',base);
 assert.deepEqual(compileRestMoves({campaignId:'c',sceneId:'scene',restRef:'supplements',requested:'short'},moves,false,[]),moves);
 assert.throws(()=>f.store.settlePartyRest(f.make('wrong-rest','long',false,[moves,['stress']]),options),/Pipeweed requires/);
 assert.throws(()=>f.store.settlePartyRest(f.make('no-clear','short',false,[[use('pipe','stress')],[]]),options),/Pipeweed requires/);
 assert.throws(()=>f.store.settlePartyRest(f.make('wrong-item','short',false,[[use('unknown','hp')],[]]),options),/carried rest consumable/);
 const interrupted=f.store.settlePartyRest(f.make('interrupted-consume','short',true,[moves,['stress']]),options);
 assert.equal(interrupted.result,'none');assert.deepEqual(calls,[]);assert.deepEqual(inventory(),base);
 const input=f.make('supplements','short',false,[moves,['stress']]),result=f.store.settlePartyRest(input,options);
 assert.deepEqual(calls,[4,4,10,4]);assert.deepEqual(result.dice,[1,1,3,1]);
 assert.equal(result.actors[0].after.defenses.hp.current,1);assert.equal(result.actors[0].after.life.stress.current,1);assert.equal(result.actors[1].after.life.stress.current,0);
 assert.equal(result.actors[0].restItemEffects[0].sides,10);assert.equal(result.actors[0].restItemEffects[0].cleared,3);
 assert.equal(result.actors[1].restItemEffects[0].cleared,1);
 assert.deepEqual(inventory(),[{...base[0],quantity:1}]);
 f.reopen();assert.deepEqual(f.store.settlePartyRest(input,{...options,rng(){throw Error('redraw');}}),result);
 const last=f.store.settlePartyRest(f.make('moss-long','long',false,[[use('moss','stress')],[]]),options);
 assert.equal(last.actors[0].after.life.stress.current,0);assert.deepEqual(inventory(),[]);
});

test('Veiled City Mnemonic Gum: confirmed rest dose, exact conversation, replay and long-rest expiry',t=>{
 const f=fixture(t),base=[{id:'gum',name:'Mnemonic Gum',category:'consumable',quantity:2}],move={kind:'rest_item',itemId:'gum',resource:'conversation'};
 const options={...f.options,readCharacter:a=>({id:a,guild_id:'c',owner_user_id:'owner-'+a,data:{inventory:a==='pc1'?base:[]}}),rng:()=>1};
 const inventory=()=>f.store.projectWeaponInventory('c','pc1','owner-pc1',base),h=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
 const rows=new Map(),narrativeStore={inspectNative:(c,ref)=>rows.get(ref)};
 function deliver(ref,text){
  const source={id:ref,revision:'1',campaign:'c',scene:'scene',principal:'owner-pc1',recipients:['owner-pc1'],actors:['pc1'],actorId:'pc1'};
  const draft={audience:{scene:'scene',recipients:['owner-pc1']},delivery:{mode:'private'}},review={heldCount:0,candidateText:text};
  const authorization={reviewHash:h(review),authority:'native_ai_gm',kind:'narrative',parts:[text],textHash:h(text),sourceRef:ref,sourceRevision:'1'};
  rows.set(ref,{status:'published',revision:'1',data:{draft,fingerprint:h(draft),review:{value:review,fingerprint:h(review)},authorization,deliveredParts:[{index:0,messageId:'m-'+ref,textHash:h(text)}],published:{messageIds:['m-'+ref]}}});
  return source;
 }
 const read=()=>f.store.readRetainedConversations('c','pc1','owner-pc1',narrativeStore),o={...options,narrativeStore};
 const interrupted=f.store.settlePartyRest(f.make('gum-interrupted','short',true,[[move],[]]),options);
 assert.equal(interrupted.result,'none');assert.deepEqual(inventory(),base);assert.deepEqual(read(),[]);
 const result=f.store.settlePartyRest(f.make('gum-rest','short',false,[[move],[]]),options);
 assert.equal(result.actors[0].consumedRestItems[0].name,'Mnemonic Gum');assert.equal(inventory()[0].quantity,1);assert.equal(read()[0].status,'pending');
 assert.deepEqual(f.store.readRetainedConversations('c','pc1','owner-pc2',narrativeStore),[]);
 const one=deliver('conversation-one','A guard whispers, “The door opens at dusk.”');
 assert.throws(()=>f.store.recordRetainedConversation(one,{decision:'complete',excerpts:['Door opens at sunset.']},o),/Exact unique delivered/);
 f.store.recordRetainedConversation(one,{decision:'continue',excerpts:['The door opens at dusk.']},o);
 assert.equal(read()[0].status,'capturing');f.reopen();
 assert.deepEqual(f.store.recordRetainedConversation(one,{decision:'continue',excerpts:['The door opens at dusk.']},o),[]);
 const two=deliver('conversation-two','“Bring the key,” the guard replies.');
 f.store.recordRetainedConversation(two,{decision:'complete',excerpts:['Bring the key,']},o);
 const retained=read();assert.equal(retained[0].status,'retained');assert.deepEqual(retained[0].transcript,['The door opens at dusk.','Bring the key,']);
 const unrelated=deliver('later','“This is a different conversation.”');
 assert.deepEqual(f.store.recordRetainedConversation(unrelated,{decision:'complete',excerpts:['This is a different conversation.']},o),[]);
 f.reopen();assert.deepEqual(read(),retained);
 f.store.settlePartyRest(f.make('gum-short','short',false,[[],[]]),options);assert.deepEqual(read(),retained);
 f.store.settlePartyRest(f.make('gum-interrupted-long','long',true,[[],[]]),options);assert.deepEqual(read(),retained);
 f.store.settlePartyRest(f.make('gum-long','long',false,[[move],[]]),options);
 assert.equal(inventory().length,0);assert.equal(read().length,1);assert.equal(read()[0].status,'pending');assert.notEqual(read()[0].ref,retained[0].ref);
 f.store.recordRetainedConversation(unrelated,{decision:'blocked',excerpts:[]},o);assert.equal(read()[0].status,'requires_reconciliation');
});

import {createNativeRetainedConversation} from '../../src/v2/native-retained-conversation.js';
test('Veiled City Mnemonic Gum: independent party hearing, exact player and GM speech, no private or deaf listener leak',async t=>{
 const f=fixture(t),base=[{id:'gum',name:'Mnemonic Gum',category:'consumable',quantity:1}],move={kind:'rest_item',itemId:'gum',resource:'conversation'};
 const options={...f.options,readCharacter:a=>({id:a,guild_id:'c',owner_user_id:'owner-'+a,data:{inventory:a==='pc2'?base:[]}}),rng:()=>1};
 f.store.settlePartyRest(f.make('gum-party','short',false,[[],[move]]),options);
 const h=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex'),rows=new Map(),sources=new Map(),events=new Map();
 const narrativeStore={inspectNative:(c,ref)=>rows.get(ref),isLatestTurn:()=>true};
 function deliver(ref,text,party,player='“Where is the key?”'){
  const recipients=party?['owner-pc1','owner-pc2']:['owner-pc1'];
  const source={id:ref,revision:'1',campaign:'c',scene:'scene',principal:'owner-pc1',recipients,actors:['pc1'],actorId:'pc1',text:player};
  const draft={audience:{scene:'scene',recipients},delivery:{mode:party?'party':'private'}},review={heldCount:0,candidateText:text};
  const authorization={reviewHash:h(review),authority:'native_ai_gm',kind:'narrative',parts:[text],textHash:h(text),sourceRef:ref,sourceRevision:'1'};
  rows.set(ref,{status:'published',revision:'1',data:{draft,fingerprint:h(draft),review:{value:review,fingerprint:h(review)},authorization,deliveredParts:[{index:0,messageId:'m-'+ref,textHash:h(text)}],published:{messageIds:['m-'+ref]}}});
  sources.set(ref,source);events.set(ref,{event:{actorId:'pc1',userId:'owner-pc1'}});return source;
 }
 const read=()=>f.store.readRetainedConversations('c','pc2','owner-pc2',narrativeStore);
 let deaf=false,calls=0,decision={decision:'none',excerpts:[],hearing:null};
 const readers={...options,readPerception:(c,a)=>({sceneId:'scene',actorRevision:'1',presence:'present',canHear:!deaf})};
 const authority={...options.sourceAuthority,inspectReference:ref=>sources.get(ref)};
 const consider=createNativeRetainedConversation({actionStore:f.store,turnStore:narrativeStore,registry:{get:ref=>events.get(ref)},sourceAuthority:authority,sceneStore:{readers},canonical:{readActorName:(c,a)=>a},provider:{async generate(p){calls++;assert.equal(p.context.listener.actorId,'pc2');return {text:JSON.stringify(decision)};}},inferenceDeadlineMs:10000,onError:e=>{throw e;}});
 const privateSource=deliver('private','PC2 hears the guard say: “The key is in the cellar.”',false);
 const o={...readers,sourceAuthority:authority,narrativeStore};
 const peer={actorId:'pc2',ownerUserId:'owner-pc2',hearing:'PC2 hears the guard'};
 assert.throws(()=>f.store.recordRetainedConversation(privateSource,{decision:'complete',excerpts:['The key is in the cellar.']},o,null,peer),/owner conversation|party hearing/);
 await consider('c','private');assert.equal(calls,0);assert.equal(read()[0].status,'pending');
 deliver('unheard','The guard whispers privately to PC1: “It is in the attic.”',true);
 await consider('c','unheard');assert.equal(calls,1);assert.equal(read()[0].status,'pending');
 deliver('heard','PC2 hears both the question and the guard’s answer: “The key is in the cellar.”',true);
 deaf=true;await consider('c','heard');assert.equal(calls,1);assert.equal(read()[0].status,'pending');deaf=false;
 const heard=sources.get('heard');
 assert.throws(()=>f.store.recordRetainedConversation(heard,{decision:'complete',excerpts:['The key is in the cellar.']},o,null,{...peer,hearing:'fabricated hearing'}),/party hearing/);
 decision={decision:'complete',excerpts:[{origin:'player',text:'Where is the key?'},{origin:'delivered',text:'The key is in the cellar.'}],hearing:'PC2 hears both the question and the guard’s answer'};
 await consider('c','heard');assert.equal(calls,2);
 assert.equal(read()[0].status,'retained');assert.deepEqual(read()[0].transcript,['Where is the key?','The key is in the cellar.']);
 assert.deepEqual(f.store.readRetainedConversations('c','pc1','owner-pc1',narrativeStore),[]);
 f.reopen();assert.deepEqual(read()[0].transcript,['Where is the key?','The key is in the cellar.']);
});

test('Veiled City Authorized Load: owner-selected material is a free completed long-rest inventory election',async t=>{
 const {inventoryExchangeCatalog}=await import('../../src/v2/rules/inventory-catalog.js');
 const {attackMaterial,availableRestEquipmentSelections}=await import('../../src/v2/rules/rest-equipment-selection.js');
 const {acquiredWeaponEquipQualified,sheetWeapons}=await import('../../src/v2/rules/pc-attack.js');
 const f=fixture(t),base=[{...inventoryExchangeCatalog('Lantern Office Sidearm'),id:'sidearm',equipped:true}];
 const options={...f.options,readCharacter:a=>({id:a,guild_id:'c',owner_user_id:'owner-'+a,data:{inventory:a==='pc2'?base:[]}}),rng:()=>1};
 const inventory=()=>f.store.projectWeaponInventory('c','pc2','owner-pc2',base);
 const move=selection=>({kind:'rest_selection',itemId:'sidearm',selection});
 const selection=()=>attackMaterial({level:5,inventory:inventory()},sheetWeapons({inventory:inventory()}).find(w=>w.name==='Lantern Office Sidearm'));
 assert.equal(acquiredWeaponEquipQualified(base[0]),true);
 assert.deepEqual(availableRestEquipmentSelections(base,5,'long')[0].choices,['radiant','cold-iron','silver','mundane']);
 assert.deepEqual(availableRestEquipmentSelections(base,5,'short'),[]);
 assert.equal(selection(),null);
 assert.throws(()=>compileRestMoves({campaignId:'c',sceneId:'scene',restRef:'bad',requested:'short'},[move('silver')],false,[]));
 assert.throws(()=>f.store.settlePartyRest(f.make('wrong-rest','short',false,[[],[move('silver')]]),options),/completed rest required/);
 assert.throws(()=>f.store.settlePartyRest(f.make('bad-material','long',false,[[],[move('fire')]]),options),/Printed rest equipment selection/);
 assert.throws(()=>f.store.settlePartyRest(f.make('duplicate-material','long',false,[[],[move('silver'),move('radiant')]]),options),/One exact rest equipment selection/);
 const interrupted=f.store.settlePartyRest(f.make('interrupted-load','long',true,[[],[move('silver')]]),options);
 assert.equal(interrupted.result,'short');assert.equal(selection(),null);
 for(const material of ['silver','radiant','cold-iron','mundane']){
  const input=f.make('load-'+material,'long',false,[[],['hp','stress',move(material)]]);
  assert.equal(compileRestMoves(input,input.choices[1].moves,false,[]).length,3);
  const result=f.store.settlePartyRest(input,options);
  assert.equal(result.actors[1].restEquipmentSelections[0].after.name,material);
  assert.equal(selection().material,material);assert.equal(inventory()[0].damage_type,'magic');assert.equal(inventory()[0].quantity,undefined);
  f.reopen();assert.deepEqual(f.store.settlePartyRest(input,{...options,rng(){throw Error('no redraw');}}),result);assert.equal(selection().material,material);
 }
});

test('Authorized Load conversational long rest confirms exact material privately and survives restart',async t=>{
 const {inventoryExchangeCatalog}=await import('../../src/v2/rules/inventory-catalog.js');
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Ivo',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:0,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}};
 const f=await nativeFeatureUseFixture(t,{level:5,extraPc,pcOnly:true,deferEncounter:true,hpMarked:4,stressMarked:3}),root=f.f,original=root.repository.getCharacter;
 const base=[{...inventoryExchangeCatalog('Lantern Office Sidearm'),id:'sidearm',equipped:true}];
 root.repository.getCharacter=id=>{const c=original(id);return id==='pc'?{...c,data:{...c.data,inventory:base}}:c;};
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 let kind='downtime.offer_rest',declaration='I suggest we take a long rest.',moves=['hp','stress',{kind:'rest_selection',itemId:'sidearm',selection:'cold-iron'}];
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.rng=sides=>{assert.equal(sides,4);return 1;};
 const actual=process.env.VK2_AUTHORIZED_LOAD_INFERENCE==='1';
 const actualProvider=actual?(await import('../../scripts/veilkeeper2/qualification-provider.mjs')).chatgptTestingProvider():null;
 const actualCalls=[],artifact=actual?'./.reports/p0-02-m02-authorized-load-rest-inference-final.json':null;
 const save=actual?(await import('node:fs')).writeFileSync:null;
 root.rootOptions.provider={async generate(input){
  const {context,history}=input;
  // Actual model selects the rest proposal from the real delivered context tool.
  // Surrounding setup/other participants remain deterministic; no production data.
  if(actual&&kind==='downtime.offer_rest_moves'&&moves.length){
   if(actualCalls.length>=12)throw Error('Synthetic inference call budget exhausted');
   const {signal,...safe}=input,call={input:safe,startedAt:new Date().toISOString()},start=performance.now();actualCalls.push(call);
   try{const response=await actualProvider.generate(input);call.response={text:response.text,toolCalls:response.toolCalls,usage:response.usage,materialClaims:response.materialClaims};return response;}
   catch(e){call.error=e.code??e.message;throw e;}finally{call.elapsedMs=Math.round(performance.now()-start);save(artifact,JSON.stringify({scope:'Actual model entire owner rest selection turn; opening and other participant deterministic',calls:actualCalls},null,2));}
  }
  if(context.purpose==='native_intent_adjudication')return {text:'{"decision":"none","option":null,"declaration":null,"distance":null,"bands":[]}'};
  if(context.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(context.purpose==='npc_spotlight')return {text:'{"move":"pass"}'};
  if(!history?.length)return {toolCalls:[{id:'rest-options',name:'context_read',arguments:{topic:'actions'}}]};
  if(history.length===1){
   const option=history[0].toolResults[0].result.operations.find(v=>v.action.kind===kind&&(kind!=='downtime.offer_rest'||v.action.parameters.requested==='long'));
   assert.ok(option);const {reason,...proposal}=option;
   if(kind==='downtime.offer_rest')proposal.action.parameters={requested:'long',interrupted:false,declaration};
   else {if(moves.length){assert.match(reason,/sidearm/);assert.match(reason,/cold-iron/);}proposal.action.parameters={...proposal.action.parameters,moves,accept_help:false,loadout:null,declaration};}
   return {toolCalls:[{id:'rest-propose',name:'action_propose',arguments:proposal}]};
  }
  assert.equal(history[1].toolResults[0].result.effects_committed,false);
  return {text:'Your downtime choices are yours.',materialClaims:[]};
 }};
 f.restart();
 async function say(text,actor='pc'){declaration=text;const src=await f.authoredSource(actor,text),origin=f.options.sourceAuthority.eventForReference(src.id);
  root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:actor==='pc'?'private':'private-pc2',author:{id:actor==='pc'?'u':'u2',bot:false},content:text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);
 }
 await say(declaration);kind='downtime.offer_rest_moves';await say('I tend my wounds, clear Stress, and select cold-iron ammunition for my Lantern Office Sidearm.');
 const inventory=()=>f.rules.projectWeaponInventory('c','pc','u',base);
 assert.equal(inventory()[0].restSelection,undefined);
 const message=root.sent.find(m=>m.channelId==='private'&&m.components?.some(r=>r.components.some(b=>b.custom_id.startsWith('vk2rest:')&&b.custom_id.endsWith(':confirm'))));
 assert.ok(message);assert.match(message.content,/cold-iron/);assert.match(message.content,/no downtime move/);
 const event={id:'authorized-load-confirm',client:root.client,guildId:'c',channelId:'private',user:{id:'u',bot:false},message,customId:message.components[0].components[0].custom_id,isButton:()=>true,deferReply:async()=>{},editReply:async p=>root.replies.push(p)};
 f.restart();root.client.emit('interactionCreate',event);await root.root.drain();assert.deepEqual(root.errors,[]);
 assert.equal(f.rules.readPartyRestOffer('c','s').choices.length,1);assert.equal(inventory()[0].restSelection,undefined);
 moves=[];await say('I forgo my downtime moves.','pc2');const other=root.sent.find(m=>m.channelId==='private-pc2'&&m.components?.some(r=>r.components.some(b=>b.custom_id.startsWith('vk2rest:')&&b.custom_id.endsWith(':confirm'))));assert.ok(other);
 root.client.emit('interactionCreate',{...event,id:'authorized-load-confirm-peer',channelId:'private-pc2',user:{id:'u2',bot:false},message:other,customId:other.components[0].components[0].custom_id});await root.root.drain();assert.deepEqual(root.errors,[]);
 const receipt=f.rules.readPartyRestOffer('c','s').result;assert.ok(receipt);assert.equal(receipt.result,'long');assert.equal(receipt.actors[0].restEquipmentSelections[0].after.name,'cold-iron');
 assert.equal(inventory()[0].restSelection.name,'cold-iron');assert.equal(f.rules.readPcLife('c','pc').defenses.hp.current,0);assert.equal(f.rules.readPcLife('c','pc').life.stress.current,0);
 assert.ok(root.sent.some(m=>m.channelId==='private'&&m.content?.includes('Selected equipment: Lantern Office Sidearm')));
 f.restart();root.client.emit('interactionCreate',event);await root.root.drain();assert.deepEqual(f.rules.readPartyRestOffer('c','s').result,receipt);
});
