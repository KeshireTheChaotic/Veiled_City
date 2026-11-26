import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {nativeFeatureUseFixture} from './helpers/native-feature-use-fixture.mjs';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
async function exercise(t,mode='success'){
 const extraPc={id:'pc2',guild_id:'c',owner_user_id:'u2',status:'active',name:'Sable',data:{level:2,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6},gm_private:'PEER_PRIVATE_CANARY'}};
 const f=await nativeFeatureUseFixture(t,{extraPc,pairwiseRanges:[{first:'pc2',second:'npc',band:'Far'}]}),root=f.f;
 const combined=mode.startsWith('combined_'),experienceFirst=['combined_experience_first','combined_help_fault'].includes(mode);
 if(combined){const get=root.repository.getCharacter;root.repository.getCharacter=id=>{const pc=get(id);return id==='pc'?{...pc,data:{...pc.data,experiences:[{name:'Acrobat',modifier:3},{name:'Urban Explorer',modifier:4}]}}:pc;};}
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const recipient=await f.authoredSource('pc','I try to cross the unstable walkway. RECIPIENT_PRIVATE_CANARY.'),helper=await f.authoredSource('pc2','I steady the plank to help Mira cross. HELPER_PRIVATE_CANARY.');
 const source=helper.text.split(' HELPER_PRIVATE_CANARY')[0],events=[recipient,helper].map(s=>{const e=f.options.sourceAuthority.eventForReference(s.id);return {id:e.messageId,guildId:'c',channelId:s===recipient?'private':'private-pc2',author:{id:s.principal,bot:false},content:s.text,webhookId:null,system:false};});
 let draws=[],intents=0,eligibility=0,helperPacket,outcome;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=sides=>{draws.push(sides);return sides===6?4:draws.filter(s=>s===12).length===1?8:3;};
 root.rootOptions.provider={async generate(p){
  const c=p.context;
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='native_experience_followup'){assert.equal(c.declaration,recipient.text);const index=c.experiences.find(v=>c.utterance.includes(v.name))?.index;assert.notEqual(index,undefined);return {text:JSON.stringify({experience_offer:index})};}
  if(c.purpose==='native_intent_adjudication'){
   intents++;
   if(c.utterance===helper.text){helperPacket=c;assert.equal(c.help_offer,true);assert.doesNotMatch(JSON.stringify(c),/RECIPIENT_PRIVATE_CANARY|PEER_PRIVATE_CANARY/);return {text:JSON.stringify(mode==='invalid_intent'?{decision:'help',option:null,declaration:'I cast a spell.',target:'Mira',distance:null,bands:[]}:{decision:'help',option:null,declaration:source,target:'Mira',distance:null,bands:[]})};}
   const option=c.options.find(v=>v.kind==='movement.resolve_no_roll');assert.ok(option);return {text:JSON.stringify({decision:'roll',option:option.index,declaration:recipient.text,distance:'Very Close',bands:['Far'],trait:'Instinct',difficulty:14,stakes:'Success crosses; failure remains unresolved.',...(combined?{experience_offer:mode==='combined_help_no_initial'?null:0}:{})})};
  }
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='native_help_eligibility'){
   eligibility++;if(mode==='review_retry'&&eligibility===1)throw Error('provider timeout');assert.equal(c.visibility,'gm_private');assert.equal(c.attempt,recipient.text);assert.equal(c.assistance,source);assert.doesNotMatch(JSON.stringify(c),/HELPER_PRIVATE_CANARY|PEER_PRIVATE_CANARY/);
   return {text:JSON.stringify({decision:mode==='rejected'?'reject':'approve'})};
  }
  if(c.purpose==='post_roll_gm_move')return {text:'{"move":"fiction_only"}'};
  if(c.purpose==='post_roll_consequence'){outcome=c;return {text:'The rain lets up.',materialClaims:[]};}
  assert.equal(c.native_intent_resolution.status,'awaiting_roll');
  if(c.native_intent_resolution.receipt.operation==='owner_help_invitation'){assert.doesNotMatch(JSON.stringify(c),/RECIPIENT_PRIVATE_CANARY|PEER_PRIVATE_CANARY/);return {text:'You can offer your assistance; the other player can decide whether to accept.',materialClaims:[]};}
  return {text:'The walkway shifts in the rain.',materialClaims:[]};
 }};
 f.restart();const start=root.sent.length;
 const before=f.rules.readPcLife('c','pc'),helperBefore=f.rules.readPcLife('c','pc2');
 const emit=async e=>{root.client.emit('interactionCreate',e);await root.root.drain();};
 function event(id,notice,user=notice.channelId==='private'?'u':'u2'){
  notice.createdTimestamp=10000;notice.editedTimestamp=null;
  const e={id,client:root.client,guildId:'c',channelId:notice.channelId,user:{id:user,bot:false},createdTimestamp:20000,customId:notice.components[0].components[0].custom_id,message:notice,isButton:()=>true,isChatInputCommand:()=>false,deferReply:async()=>{e.deferred=true;e.ephemeral=true;},editReply:async body=>{e.replied=true;root.replies.push(body);},reply:async body=>root.replies.push(body)};return e;
 }
 if(mode!=='no_target'&&mode!=='future_target'){ root.client.emit('messageCreate',events[0]);await root.root.drain();assert.deepEqual(root.errors,[]);}
 const p=f.rules.readNativeOwnerActionRollPlan('c',recipient.id);let q=p?.prospectiveRequest.id,original=root.sent.find(m=>m.components?.[0]?.components[0]?.custom_id==='vk2roll:'+q);if(original)original.createdTimestamp=10000;
 const initialNotice=original;
 const rollNotice=id=>root.sent.find(m=>m.components?.[0]?.components[0]?.custom_id==='vk2roll:'+id);
 async function addExperience(request,name,notice=null){
  rollNotice(request).createdTimestamp=10000;
  let e;if(notice){e=event('exp-initial-'+name,notice);e.customId='vk2exp:'+request;}
  else{const s=await f.authoredSource('pc','Can I also use '+name+' for this attempt?'),origin=f.options.sourceAuthority.eventForReference(s.id);root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:'private',author:{id:'u',bot:false},content:s.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);const offer=root.sent.find(m=>m.components?.[0]?.components[0]?.custom_id==='vk2ef:'+request);assert.ok(offer);e=event('exp-followup-'+name,offer);}
  if(mode==='combined_exp_fault'&&name==='Urban Explorer'){const db=new DatabaseSync(join(root.directory,'actions.sqlite')),life=f.rules.readPcLife('c','pc'),helperLife=f.rules.readPcLife('c','pc2');try{db.exec("CREATE TRIGGER fail_combined_exp BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='native_owner_action_replacement' BEGIN SELECT RAISE(ABORT,'combined Experience write fault'); END;");await emit(e);assert.ok(root.errors.length);assert.equal(f.rules.readNativeOwnerActionReplacement('c',request),null);assert.deepEqual(f.rules.readPcLife('c','pc'),life);assert.deepEqual(f.rules.readPcLife('c','pc2'),helperLife);assert.deepEqual(draws,[6]);}finally{db.exec('DROP TRIGGER fail_combined_exp');db.close();}root.errors.length=0;f.restart();e=event('exp-retry-'+name,e.message);}
  await emit(e);assert.deepEqual(root.errors,[]);const next=f.rules.readNativeOwnerActionReplacement('c',request).newRequestRef,paid=f.rules.readNativeOwnerActionExperience('c',next);assert.equal(paid.experience.name,name);assert.equal(paid.hopeSpent,1);assert.ok(rollNotice(next));return {next,paid,event:e};
 }
 const earlier=[];if(experienceFirst){const a=await addExperience(q,'Acrobat',original);earlier.push(a.paid);const b=await addExperience(a.next,'Urban Explorer');earlier.push(b.paid);q=b.next;original=rollNotice(q);original.createdTimestamp=10000;assert.deepEqual(draws,[]);assert.equal(f.rules.rolls.readRequest('c',q).experience,7);}
 const recipientBeforeHelp=f.rules.readPcLife('c','pc');
 root.client.emit('messageCreate',events[1]);await root.root.drain();
 const helperNotice=root.sent.find(m=>m.components?.[0]?.components[0]?.custom_id?.startsWith('vk2help:h:'));
 assert.ok(helperPacket);assert.equal(eligibility,0);assert.deepEqual(draws,[]);assert.deepEqual(f.rules.readPcLife('c','pc'),recipientBeforeHelp);assert.deepEqual(f.rules.readPcLife('c','pc2'),helperBefore);
 if(mode==='invalid_intent'){assert.equal(helperNotice,undefined);return;}
 assert.deepEqual(root.errors,[]);assert.ok(helperNotice,JSON.stringify(root.sent.slice(start)));assert.equal(helperNotice.channelId,'private-pc2');assert.match(helperNotice.content,/Offer Help to Mira.*1 Hope/);assert.doesNotMatch(helperNotice.content,/RECIPIENT_PRIVATE_CANARY|HELPER_PRIVATE_CANARY|Difficulty|roll-request:|\/vc-roll/);
 const h=event('help-share',helperNotice,mode==='foreign_helper'?'u':'u2');
 if(mode==='tampered_helper')helperNotice.components[0].components[0].label='Free';
 if(mode==='helper_skip'){assert.equal(eligibility,0);assert.equal(root.sent.filter(m=>m.components?.[0]?.components[0]?.custom_id?.startsWith('vk2help:r:')).length,0);return;}
 let restore=()=>{};
 if(mode==='lost_offer'){const send=root.channel.send;root.channel.send=async body=>{const m=await send(body);if(body.components?.[0]?.components?.[0]?.custom_id?.startsWith('vk2help:r:'))throw Error('Lost recipient offer response');return m;};restore=()=>{root.channel.send=send;};}
 if(mode==='known_offer'){const fetch=root.channel.messages.fetch;root.channel.messages.fetch=async q=>{const m=await fetch(q);if(m.components?.[0]?.components?.[0]?.custom_id?.startsWith('vk2help:r:'))throw Error('Failed recipient offer readback');return m;};restore=()=>{root.channel.messages.fetch=fetch;};}
 await emit(h);restore();
 if(mode==='review_retry'){const offers=()=>root.sent.filter(m=>m.components?.[0]?.components[0]?.custom_id?.startsWith('vk2help:r:'));assert.equal(eligibility,1);assert.equal(offers().length,0);assert.ok(root.errors.length);root.errors.length=0;await emit(event('help-share-again',helperNotice));assert.deepEqual(root.errors,[]);assert.equal(eligibility,2);assert.equal(offers().length,1);assert.match(root.replies.at(-1).content,/Your offer is recorded. No Hope has been spent yet/);assert.deepEqual(draws,[]);assert.deepEqual(f.rules.readPcLife('c','pc2'),helperBefore);return;}
 assert.deepEqual(draws,[]);assert.deepEqual(f.rules.readPcLife('c','pc2'),helperBefore);
 const offer=root.sent.find(m=>m.components?.[0]?.components[0]?.custom_id?.startsWith('vk2help:r:'));
 if(['foreign_helper','tampered_helper'].includes(mode)){assert.ok(root.errors.length);assert.equal(eligibility,0);assert.equal(offer,undefined);return;}
 if(mode==='lost_offer'||mode==='known_offer'){assert.ok(root.errors.length);root.errors.length=0;}else assert.deepEqual(root.errors,[]);assert.match(root.replies.at(-1).content,/Your offer is recorded. No Hope has been spent yet/);
 assert.doesNotMatch(root.replies.at(-1).content,/RECIPIENT_PRIVATE_CANARY|Difficulty|Mira|roll-request:/);
 if(mode==='future_target'){assert.equal(offer,undefined);assert.equal(eligibility,0);root.client.emit('messageCreate',events[0]);await root.root.drain();assert.deepEqual(root.errors,[]);const count=root.sent.length;f.restart();await emit(h);assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count);assert.equal(eligibility,0);assert.deepEqual(draws,[]);return;}
 if(mode==='no_target'||mode==='rejected'){assert.equal(offer,undefined);assert.equal(eligibility,mode==='no_target'?0:1);return;}
 if(mode==='lost_offer'){assert.ok(offer);const count=root.sent.length;f.restart();await emit(h);assert.ok(root.errors.length);assert.equal(root.sent.length,count);assert.equal(eligibility,1);root.errors.length=0;await emit(event('lost-offer-click',offer));assert.ok(root.errors.length);assert.deepEqual(draws,[]);assert.deepEqual(f.rules.readPcLife('c','pc2'),helperBefore);return;}
 assert.equal(eligibility,1);assert.ok(offer);assert.equal(offer.channelId,'private');assert.match(offer.content,/Sable offers Help:.*I steady the plank to help Mira cross/);assert.doesNotMatch(offer.content,/HELPER_PRIVATE_CANARY|PEER_PRIVATE_CANARY|RECIPIENT_PRIVATE_CANARY|\/vc-roll/);
 const count=root.sent.length;
 f.restart();await emit(h);assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count);assert.equal(eligibility,1);
 const r=event('help-accept',offer,mode==='foreign_recipient'?'u2':'u');
 if(mode==='tampered_recipient')offer.components[0].components[0].label='Free';
 if(mode==='recipient_skip'){await emit(event('original-roll',original));assert.deepEqual(root.errors,[]);const after=f.rules.readPcLife('c','pc');await emit(r);assert.deepEqual(draws,[12,12]);assert.deepEqual(f.rules.readPcLife('c','pc'),after);assert.deepEqual(f.rules.readPcLife('c','pc2'),helperBefore);assert.equal(f.rules.readNativeOwnerActionReplacement('c',q),null);return;}
 if(mode==='known_roll_notice'){const fetch=root.channel.messages.fetch;root.channel.messages.fetch=async q=>{const m=await fetch(q);if(m.components?.[0]?.components?.[0]?.custom_id?.startsWith('vk2roll:')&&m.id!==original.id)throw Error('Failed revised notice readback');return m;};restore=()=>{root.channel.messages.fetch=fetch;};}else restore=()=>{};
 if(mode==='combined_help_fault'){const db=new DatabaseSync(join(root.directory,'actions.sqlite')),action=f.rules.read('c',q);try{db.exec("CREATE TRIGGER fail_combined_help BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='native_owner_action_replacement' BEGIN SELECT RAISE(ABORT,'combined Help write fault'); END;");await emit(r);assert.ok(root.errors.length);assert.deepEqual(draws,[6]);assert.deepEqual(f.rules.read('c',q),action);assert.deepEqual(f.rules.readPcLife('c','pc'),recipientBeforeHelp);assert.deepEqual(f.rules.readPcLife('c','pc2'),helperBefore);assert.equal(f.rules.readNativeOwnerActionReplacement('c',q),null);assert.equal(f.rules.readNativeOwnerHelpDraw('c',q).status,'held');}finally{db.exec('DROP TRIGGER fail_combined_help');db.close();}root.errors.length=0;f.restart();await emit(event('help-retry',offer));assert.deepEqual(draws,[6]);assert.deepEqual(f.rules.readPcLife('c','pc'),recipientBeforeHelp);assert.deepEqual(f.rules.readPcLife('c','pc2'),helperBefore);assert.equal(f.rules.readNativeOwnerActionReplacement('c',q),null);return;}
 await emit(r);restore();
 if(mode==='known_roll_notice'){assert.ok(root.errors.length);root.errors.length=0;assert.deepEqual(draws,[6]);const count=root.sent.length;f.restart();await emit(r);assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,count+1);assert.deepEqual(draws,[6]);}
 if(['foreign_recipient','tampered_recipient'].includes(mode)){assert.ok(root.errors.length);assert.deepEqual(draws,[]);assert.deepEqual(f.rules.readPcLife('c','pc2'),helperBefore);assert.equal(f.rules.readNativeOwnerActionReplacement('c',q),null);return;}
 assert.deepEqual(root.errors,[]);assert.deepEqual(draws,[6]);assert.deepEqual(f.rules.readPcLife('c','pc'),recipientBeforeHelp);assert.equal(f.rules.readPcLife('c','pc2').hope.hope,helperBefore.hope.hope-1);
 const replacement=f.rules.readNativeOwnerActionReplacement('c',q),next=replacement.newRequestRef,paid=f.rules.readNativeOwnerActionHelp('c',next);
 assert.equal(paid.face,4);assert.equal(paid.authorization.invitation.declaration,source);assert.equal(paid.authorization.choices[0].choice.ownerUserId,'u2');assert.equal(paid.authorization.choices[1].choice.ownerUserId,'u');
 const updated=root.sent.find(m=>m.components?.[0]?.components[0]?.custom_id==='vk2roll:'+next);assert.ok(updated);assert.match(updated.content,/ally spent 1 Hope and rolled a 4/);
 const receiptNotice=root.sent.find(m=>m.channelId==='private-pc2'&&m.content.includes('Your Help was accepted: you spent 1 Hope'));assert.ok(receiptNotice);assert.match(receiptNotice.content,/rolled 4/);assert.doesNotMatch(receiptNotice.content,/RECIPIENT_PRIVATE_CANARY|Difficulty|roll-request:/);
 const afterCount=root.sent.length;f.restart();await emit(r);assert.deepEqual(root.errors,[]);assert.equal(root.sent.length,afterCount);assert.deepEqual(draws,[6]);assert.equal(f.rules.readPcLife('c','pc2').hope.hope,helperBefore.hope.hope-1);
 let last=next,lastNotice=updated;
 if(combined){
  if(experienceFirst){assert.deepEqual(paid.inherited,earlier.map(v=>({id:v.id,hash:hash(v)})));assert.equal(f.rules.rolls.readRequest('c',last).experience,7);}
  else{const a=await addExperience(last,'Acrobat',mode==='combined_help_no_initial'?null:updated);assert.deepEqual(a.paid.inheritedHelp,{id:paid.id,hash:hash(paid)});const b=await addExperience(a.next,'Urban Explorer');assert.deepEqual(b.paid.inheritedHelp,{id:paid.id,hash:hash(paid)});assert.deepEqual(b.paid.inherited,[{id:a.paid.id,hash:hash(a.paid)}]);last=b.next;lastNotice=rollNotice(last);f.restart();await emit(b.event);assert.deepEqual(root.errors,[]);}
  assert.deepEqual(f.rules.readNativeOwnerActionHelp('c',last),paid);assert.match(lastNotice.content,/Experience \+7/);assert.match(lastNotice.content,/2 Hope spent/);assert.match(lastNotice.content,/ally spent 1 Hope and rolled a 4/);assert.equal(f.rules.readPcLife('c','pc').hope.hope,before.hope.hope-2);assert.equal(f.rules.readPcLife('c','pc2').hope.hope,helperBefore.hope.hope-1);assert.deepEqual(draws,[6]);
  f.restart();await emit(r);assert.deepEqual(root.errors,[]);assert.deepEqual(draws,[6]);
  const oldRef=initialNotice.components[0].components[0].custom_id.slice('vk2roll:'.length),oldState=f.rules.read('c',oldRef),oldLife=f.rules.readPcLife('c','pc'),oldHelper=f.rules.readPcLife('c','pc2');await emit(event('obsolete-root-roll',initialNotice));assert.equal(oldState.status,'cancelled');assert.deepEqual(f.rules.read('c',oldRef),oldState);assert.deepEqual(f.rules.readPcLife('c','pc'),oldLife);assert.deepEqual(f.rules.readPcLife('c','pc2'),oldHelper);assert.equal(f.rules.rolls.readDiceAttempt('c',oldRef),null);root.errors.length=0;assert.deepEqual(draws,[6]);
  if(mode==='combined_tamper_help'){const db=new DatabaseSync(join(root.directory,'actions.sqlite'));try{const row=JSON.parse(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c',paid.drawRef).data);db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify({...row,face:6}),'c',paid.drawRef);}finally{db.close();}f.restart();await emit(event('tampered-help-roll',lastNotice));assert.ok(root.errors.length);assert.deepEqual(draws,[6]);assert.equal(f.rules.readPcLife('c','pc').hope.hope,before.hope.hope-2);assert.equal(f.rules.readPcLife('c','pc2').hope.hope,helperBefore.hope.hope-1);return;}
 }
 await emit(event('helped-roll',lastNotice));assert.deepEqual(root.errors,[]);assert.deepEqual(draws,[6,12,12]);assert.equal(outcome.outcome.total,combined?24:17);assert.equal(outcome.outcome.success,true);assert.equal(f.rules.read('c',last).status,'resolved');
 assert.equal(f.rules.readPcLife('c','pc').hope.hope,before.hope.hope+(combined?-1:1));assert.equal(f.rules.readPcLife('c','pc2').hope.hope,helperBefore.hope.hope-1);
}
test('natural-language Help uses two contextual controls and recipient Roll without slash commands',t=>exercise(t));
test('Help offer without a target roll gives the same private helper acknowledgement',t=>exercise(t,'no_target'));
test('GM rejects irrelevant Help without disclosure or cost',t=>exercise(t,'rejected'));
test('forged declaration cannot publish a helper invitation',t=>exercise(t,'invalid_intent'));
test('foreign helper cannot authorize sharing',t=>exercise(t,'foreign_helper'));
test('tampered helper control cannot authorize sharing',t=>exercise(t,'tampered_helper'));
test('foreign recipient cannot accept or spend helper Hope',t=>exercise(t,'foreign_recipient'));
test('tampered recipient control cannot spend helper Hope',t=>exercise(t,'tampered_recipient'));
test('recipient can decline Help by rolling normally',t=>exercise(t,'recipient_skip'));
test('a failed GM relevance check is resumed by the helper pressing Offer Help again',t=>exercise(t,'review_retry'));
test('helper can decline sharing by not using the offer',t=>exercise(t,'helper_skip'));
test('a Help offer with no eligible target cannot attach to a later roll',t=>exercise(t,'future_target'));
test('lost recipient Help send acknowledgement cannot resend or authorize cost',t=>exercise(t,'lost_offer'));
test('known recipient Help send response recovers readback without resending',t=>exercise(t,'known_offer'));
test('committed Help recovers known revised roll notice without another cost or die',t=>exercise(t,'known_roll_notice'));
test('combined Experiences then Help retain both Hope costs and original helper die',t=>exercise(t,'combined_experience_first'));
test('combined Help then Experiences retain the original helper die and separate owner payments',t=>exercise(t,'combined_help_first'));
test('combined modifier history rejects a tampered inherited Help entropy audit',t=>exercise(t,'combined_tamper_help'));
test('combined Help then newly requested Experiences with no initial offer',t=>exercise(t,'combined_help_no_initial'));
test('combined paid Experience then Help fault preserves paid Experiences and holds helper entropy',t=>exercise(t,'combined_help_fault'));
test('combined Help then Experience write fault preserves prior costs and permits safe Experience retry',t=>exercise(t,'combined_exp_fault'));

// Three independently controlled PCs; each Help offer binds the current roll.
async function multipleHelpers(t,mode='success'){
 const pc=(id,owner,name)=>({id,guild_id:'c',owner_user_id:owner,status:'active',name,data:{level:2,resources:{hp:{current:0,max:6},armor:{current:3,max:3},stress:{current:0,max:6},hope:3,hope_max:6}}});
 const f=await nativeFeatureUseFixture(t,{extraPc:pc('pc2','u2','Sable'),extraPcs:[pc('pc3','u3','Ash')],pairwiseRanges:[{first:'pc2',second:'npc',band:'Far'},{first:'pc3',second:'npc',band:'Far'}]}),root=f.f;
 for(const [k,v] of Object.entries(f.conditions))if(!Object.hasOwn(root.repository,k)&&k!=='close')root.repository[k]=v;
 const get=root.repository.getCharacter;root.repository.getCharacter=id=>{const p=get(id);return id==='pc'?{...p,data:{...p.data,experiences:[{name:'Acrobat',modifier:3}]}}:p;};
 let draws=[],outcome;
 root.rootOptions.nativeFeatureRollsEnabled=true;root.rootOptions.clock=()=>30000;root.rootOptions.rng=sides=>{draws.push(sides);return sides===6?(draws.filter(x=>x===6).length===1?2:5):draws.filter(x=>x===12).length===1?8:3;};
 root.rootOptions.provider={async generate({context:c}){
  if(c.purpose==='encounter_adjudication')return {text:'{"npcs":[],"ranges":[],"contacts":[]}'};
  if(c.purpose==='native_intent_adjudication'){if(c.help_offer)return {text:JSON.stringify({decision:'help',option:null,declaration:c.utterance,target:'Mira',distance:null,bands:[]})};const option=c.options.find(v=>v.kind==='movement.resolve_no_roll');return {text:JSON.stringify({decision:'roll',option:option.index,declaration:c.utterance,distance:'Very Close',bands:['Far'],trait:'Instinct',difficulty:14,stakes:'Success crosses; failure remains unresolved.',experience_offer:0})};}
  if(c.purpose==='native_help_eligibility')return {text:'{"decision":"approve"}'};
  if(c.purpose==='native_pending_action_review')return {text:'{"material_claims":[]}'};
  if(c.purpose==='post_roll_gm_move')return {text:'{"move":"fiction_only"}'};
  if(c.purpose==='post_roll_consequence'){outcome=c;return {text:'The rain lets up.',materialClaims:[]};}
  return {text:'The walkway shifts in the rain.',materialClaims:[]};
 }};
 f.restart();
 async function message(actor,text){const s=await f.authoredSource(actor,text),origin=f.options.sourceAuthority.eventForReference(s.id);root.client.emit('messageCreate',{id:origin.messageId,guildId:'c',channelId:actor==='pc'?'private':'private-'+actor,author:{id:s.principal,bot:false},content:s.text,webhookId:null,system:false});await root.root.drain();assert.deepEqual(root.errors,[]);return s;}
 let i=0;async function click(m,user,customId=m.components[0].components[0].custom_id){m.createdTimestamp=10000;m.editedTimestamp=null;const e={id:'multi-choice-'+(++i),client:root.client,guildId:'c',channelId:m.channelId,user:{id:user,bot:false},createdTimestamp:20000,customId,message:m,isButton:()=>true,isChatInputCommand:()=>false,deferReply:async()=>{e.deferred=true;e.ephemeral=true;},editReply:async body=>{e.replied=true;root.replies.push(body);},reply:async body=>root.replies.push(body)};root.client.emit('interactionCreate',e);await root.root.drain();assert.deepEqual(root.errors,[]);return e;}
 const notice=q=>root.sent.find(m=>m.components?.[0]?.components[0]?.custom_id==='vk2roll:'+q);
 const s=await message('pc','I try to cross the unstable walkway.'),first=f.rules.readNativeOwnerActionRollPlan('c',s.id).prospectiveRequest.id,initial=notice(first);
 let q=first;const helpers=[];
 async function help(actor,user,text){notice(q).createdTimestamp=10000;const start=root.sent.length;await message(actor,text);const invite=root.sent.slice(start).find(m=>m.components?.[0]?.components[0]?.custom_id?.startsWith('vk2help:h:'));assert.ok(invite);const before=root.sent.length;await click(invite,user);const offer=root.sent.slice(before).find(m=>m.components?.[0]?.components[0]?.custom_id?.startsWith('vk2help:r:'));if(!offer)return false;await click(offer,'u');const replacement=f.rules.readNativeOwnerActionReplacement('c',q);q=replacement.newRequestRef;helpers.push(f.rules.readNativeOwnerActionHelp('c',q,replacement.helpRef));assert.ok(notice(q));return true;}
 assert.equal(await help('pc2','u2','I steady the plank to help Mira cross.'),true);
 if(mode==='fault'){const db=new DatabaseSync(join(root.directory,'actions.sqlite')),before=f.rules.readPcLife('c','pc3'),current=q;try{db.exec("CREATE TRIGGER fail_second_help BEFORE INSERT ON vk3_action_events WHEN json_extract(NEW.data,'$.kind')='native_owner_action_replacement' BEGIN SELECT RAISE(ABORT,'second Help write fault'); END;");await assert.rejects(()=>help('pc3','u3','I hold the rope to help Mira cross.'));assert.deepEqual(draws,[6,6]);assert.equal(f.rules.readNativeOwnerActionReplacement('c',current),null);assert.deepEqual(f.rules.readPcLife('c','pc3'),before);assert.equal(f.rules.readPcLife('c','pc2').hope.hope,2);assert.equal(f.rules.readNativeOwnerHelpDraw('c',current).status,'held');assert.deepEqual(f.rules.readNativeOwnerActionHelps('c',current),helpers);}finally{db.exec('DROP TRIGGER fail_second_help');db.close();}root.errors.length=0;f.restart();assert.equal(await help('pc3','u3','I try again to help Mira cross.'),false);assert.deepEqual(draws,[6,6]);assert.equal(f.rules.readPcLife('c','pc3').hope.hope,3);return;}
 assert.equal(await help('pc3','u3','I hold the rope to help Mira cross.'),true);
 assert.deepEqual(draws,[6,6]);assert.deepEqual(f.rules.readNativeOwnerActionHelps('c',q),helpers);assert.deepEqual(helpers.map(v=>v.face),[2,5]);
 assert.match(notice(q).content,/2 allies each spent 1 Hope for Help and rolled 2, 5/);
 assert.equal(await help('pc2','u2','I brace the plank again to help Mira cross.'),false);assert.deepEqual(draws,[6,6]);
 assert.equal(f.rules.readPcLife('c','pc2').hope.hope,2);assert.equal(f.rules.readPcLife('c','pc3').hope.hope,2);
 const old=q;await click(notice(q),'u','vk2exp:'+q);q=f.rules.readNativeOwnerActionReplacement('c',q).newRequestRef;
 assert.deepEqual(f.rules.readNativeOwnerActionHelps('c',q),helpers);assert.equal(f.rules.rolls.readRequest('c',q).experience,3);
 assert.equal(f.rules.readPcLife('c','pc').hope.hope,2);f.restart();
 await click(initial,'u');assert.deepEqual(draws,[6,6]);assert.equal(f.rules.read('c',first).status,'cancelled');assert.equal(f.rules.read('c',old).status,'cancelled');
 if(mode==='tamper'){const db=new DatabaseSync(join(root.directory,'actions.sqlite'));try{const r=JSON.parse(db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get('c',helpers[0].drawRef).data);db.prepare('UPDATE vk3_action_events SET data=? WHERE campaign=? AND source=?').run(JSON.stringify({...r,face:6}),'c',helpers[0].drawRef);}finally{db.close();}f.restart();assert.throws(()=>f.rules.readNativeOwnerActionHelps('c',q),/Help|ancestry/);await assert.rejects(()=>click(notice(q),'u'));assert.deepEqual(draws,[6,6]);assert.equal(f.rules.readPcLife('c','pc').hope.hope,2);assert.equal(f.rules.readPcLife('c','pc2').hope.hope,2);assert.equal(f.rules.readPcLife('c','pc3').hope.hope,2);return;}
 await click(notice(q),'u');assert.deepEqual(draws,[6,6,12,12]);assert.equal(outcome.outcome.total,21);assert.equal(f.rules.read('c',q).status,'resolved');assert.equal(f.rules.readPcLife('c','pc').hope.hope,3);assert.equal(f.rules.readPcLife('c','pc2').hope.hope,2);assert.equal(f.rules.readPcLife('c','pc3').hope.hope,2);
}
test('multiple helpers independently pay and use highest die, with duplicate help blocked',t=>multipleHelpers(t));
test('multiple helpers preserve earlier Help when second Help transaction fails',t=>multipleHelpers(t,'fault'));
test('multiple helpers reject a tampered earlier helper audit without drawing dice',t=>multipleHelpers(t,'tamper'));
