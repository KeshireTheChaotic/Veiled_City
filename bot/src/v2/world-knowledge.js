import {createHash,randomUUID} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.trim().length>0&&v.length<=256;
const exact=(v,required,optional=[])=>v&&typeof v==='object'&&!Array.isArray(v)&&required.every(k=>Object.hasOwn(v,k))&&Object.keys(v).every(k=>required.includes(k)||optional.includes(k));
const independent=e=>e?.type==='npc'&&e.status==='active'&&e.controllerUserId===null&&e.ownerUserId==null&&e.controlRole==null&&e.delegationRef==null&&e.proxyAuthorized!==true;
const relations=new Set(['trust','fear','hostility','affection','respect','family','ally','rival','contact','suspicion','protective','other']);
const normalize=s=>s.normalize('NFKC').trim().toLocaleLowerCase('en-US');
/** Independent ordinary world records in the existing knowledge history. This is
 * a knowledge_propose implementation, not a second narrative or rules engine.
 * All records start GM-private. Existence/attitude never grants mechanics,
 * perception, reciprocal consent, actor control or player disclosure.
 * readScope is a complete native identity/canon reservation snapshot, not model JSON.
 */
export function createWorldKnowledgeAuthority({store,sourceAuthority,readScope}){
 if(['metadata','metadataVersion','worldRecordRefs','propose','proposal','append','readText'].some(k=>typeof store?.[k]!=='function')||['revalidate','inspectControl','inspectRecordedOrigin','humanControlledActors'].some(k=>typeof sourceAuthority?.[k]!=='function')||typeof readScope!=='function')throw new TypeError('Complete native world history, source and identity scope required');
 const cursors=new Map();
 function current(source){const c=sourceAuthority.revalidate(source)&&sourceAuthority.inspectControl(source);if(c?.role!=='ai_gm'||c.kind!=='world'||c.actorIds?.length!==0||source.actors?.length!==0||source.recipients.length!==1||source.recipients[0]!==source.principal)throw new Error('Independent private world author required');}
 function scope(source,skip){
  current(source);const native=structuredClone(readScope(source));
  if(!exact(native,['campaignId','sceneId','revision','complete','entities'])||native.campaignId!==source.campaign||native.sceneId!==source.scene||!id(native.revision)||native.complete!==true||!Array.isArray(native.entities)||native.entities.length>16384||native.entities.some(e=>!id(e.id)||!id(e.name)||!['pc','npc','proxy','location','protected'].includes(e.type)||!['active','closed','reserved'].includes(e.status))||new Set(native.entities.map(e=>e.id)).size!==native.entities.length)throw new Error('Complete native world identity and protected-name scope required');
  const world=store.worldRecordRefs(source.campaign).filter(ref=>ref!==skip).map(ref=>{const row=store.metadata(source.campaign,ref);if(!validate(row))throw new Error('World history ancestry requires reconciliation');return row;});
  return {native,world};
 }
 function entities(frame){
  const projections=new Map(frame.native.entities.filter(e=>e.worldIdentityRef).map(e=>[e.id,e]));
  const identities=frame.world.filter(r=>r.kind==='identity');
  for(const [ref,e] of projections){const row=identities.find(r=>r.subjectRef===ref);if(row&&(row.id!==e.worldIdentityRef||row.attributes.name!==e.name||row.attributes.type!=='npc'||!['npc','proxy'].includes(e.type)))throw new Error('World identity projection requires reconciliation');}
  return [...frame.native.entities,...identities.filter(r=>!projections.has(r.subjectRef)).map(r=>({id:r.subjectRef,type:r.attributes.type,name:r.attributes.name,parentRef:r.attributes.parent_ref,status:r.status==='active'?'active':'reserved',sceneId:r.authoredSceneId,recordRef:r.id,recordRevision:r.revision,persistence:r.persistence??'provisional',controllerUserId:null,ownerUserId:null,proxyAuthorized:false}))];}
 function compile(source,input){
  current(source);
  if(!exact(input,['source_ref','kind','claim','subject_ref','record'],['evidence_refs'])||input.source_ref!==source.id||!['identity','relationship','observation','goal'].includes(input.kind)||typeof input.claim!=='string'||!input.claim.trim()||input.claim.length>8000||!id(input.subject_ref)||input.evidence_refs!==undefined&&(!Array.isArray(input.evidence_refs)||input.evidence_refs.length)||!exact(input.record,['key','attributes'],['expected_revision','status'])||!id(input.record.key)||input.record.expected_revision!==undefined&&!/^[1-9][0-9]*$/.test(input.record.expected_revision)||input.record.status!==undefined&&!['active','retracted'].includes(input.record.status))throw new Error('Closed ordinary world record required; beliefs/facts/canon need their separate evidence');
  const r=input.record,a=r.attributes,ref='world-record:'+hash([source.campaign,r.key]),prior=store.metadata(source.campaign,ref),frame=scope(source,ref),all=entities(frame),subject=all.filter(e=>e.id===input.subject_ref),status=r.status??'active',humans=new Set(sourceAuthority.humanControlledActors(source)),allowedNpc=e=>independent(e)&&!humans.has(e.id);let attributes,knownBy=[];
  if(input.kind==='identity'){
   if(!exact(a,['type','name','parent_ref'])||!['npc','location'].includes(a.type)||!id(a.name)||!id(a.parent_ref)||humans.has(input.subject_ref)||subject.length||all.some(e=>normalize(e.name)===normalize(a.name))||a.parent_ref!==source.scene&&!all.some(e=>e.id===a.parent_ref&&e.type==='location'&&e.status==='active'))throw new Error('Ordinary unique identity and existing parent required; no protected collision');
   attributes={type:a.type,name:a.name.trim(),parent_ref:a.parent_ref};
   if(prior&&(prior.attributes.type!==a.type||prior.attributes.parent_ref!==a.parent_ref))throw new Error('Identity correction cannot move an actor or change entity kind');
  }else{
   if(subject.length!==1||subject[0].status!=='active')throw new Error('Existing unambiguous world subject required');
   if(input.kind==='relationship'){
    const target=all.filter(e=>e.id===a?.target_ref);
    if(!exact(a,['target_ref','type'])||!relations.has(a.type)||a.target_ref===input.subject_ref||!allowedNpc(subject[0])||target.length!==1||!allowedNpc(target[0]))throw new Error('Directional independent NPC relationship required; no PC/proxy or reciprocal commitment');
    attributes={target_ref:a.target_ref,type:a.type};
   }else{
    if(input.kind==='goal'){
     if(!exact(a,[],['actor_owned'])||Object.hasOwn(a,'actor_owned')&&a.actor_owned!==true||!allowedNpc(subject[0]))throw new Error('Ordinary observation or independent NPC goal required');
     // A goal can be a GM-only seed or this NPC's own motivation. Neither
     // form establishes the factual premises of the goal as knowledge.
     attributes=a.actor_owned===true?{actor_owned:true}:{};
     if(attributes.actor_owned)knownBy=[input.subject_ref];
    }else{
     if(!exact(a,[])||subject[0].type!=='location'&&!allowedNpc(subject[0]))throw new Error('Ordinary observation or independent NPC goal required');attributes={};
    }
   }
  }
  if(prior&&(prior.worldAuthority!=='independent_gm'||prior.kind!==input.kind||prior.subjectRef!==input.subject_ref||prior.kind==='relationship'&&prior.attributes.target_ref!==attributes.target_ref))throw new Error('World correction cannot replace another record or epistemic kind');
  if(!prior&&status==='retracted'||prior?.status==='retracted'&&status!=='retracted')throw new Error('Retraction preserves history; a new claim needs a new key');
  const expectedRevision=r.expected_revision??null,metadata={kind:input.kind,status,scope:'campaign',sceneId:null,authoredSceneId:source.scene,visibility:'gm',disclosure:'private',recipientIds:[],knownBy,sourceRefs:[],worldAuthority:'independent_gm',...(input.kind==='identity'?{persistence:'provisional'}:{}),promotionAuthority:false,subjectRef:input.subject_ref,attributes,actorKnowledgeAuthority:false,mechanicalAuthority:false,consentAuthority:false,canonAuthority:false,publicationAuthority:false};
  return {ref,expectedRevision,metadata,body:input.claim,frame};
 }
 function propose(source,input){
  const p=compile(source,input),basis=hash(p.frame),request={id:p.ref,expectedRevision:p.expectedRevision,metadata:p.metadata,body:p.body},evidenceRef='world-authorship:'+hash([source.id,source.revision,request]);
  request.metadata.origin={kind:'native_world_authorship',evidenceRef};
  const event={id:evidenceRef,campaignId:source.campaign,kind:'native_world_authorship',sourceRef:source.id,sourceRevision:source.revision,record:request};
  const signature=hash(input),check=()=>{current(source);if(hash(input)!==signature||hash(scope(source,p.ref))!==basis)throw new Error('World source, identity reservations or actor control changed');};
  store.propose(event,{check});
  const row=store.append({campaignId:source.campaign,id:p.ref,expectedRevision:p.expectedRevision,evidenceRef,metadata:request.metadata,body:p.body},{check});
  return Object.freeze({status:row.status==='retracted'?'retracted':'established',knowledge_ref:row.id,revision:row.revision,visibility:'gm_private',effects_committed:false,publication_authority:false});
 }
 function validate(row){try{
  if(row?.origin?.kind!=='native_world_authorship'||row.worldAuthority!=='independent_gm')return false;
  const e=store.proposal(row.campaignId,row.origin.evidenceRef),r=e?.record,o=e&&sourceAuthority.inspectRecordedOrigin(e.sourceRef,e.sourceRevision);
  if(e?.kind!=='native_world_authorship'||e.id!==row.evidenceRef||e.campaignId!==row.campaignId||o?.role!=='ai_gm'||o.actorIds.length!==0||o.campaignId!==row.campaignId||o.sceneId!==row.authoredSceneId||r?.id!==row.id||r.expectedRevision!==row.previousRevision||String(Number(r.expectedRevision??0)+1)!==row.revision||hash(r.metadata)!==hash(Object.fromEntries(Object.keys(r.metadata).map(k=>[k,row[k]])))||createHash('sha256').update(r.body).digest('hex')!==row.contentHash)return false;
  return true;
 }catch{return false;}}
 function page(source,input){
  current(source);if(!exact(input,['focus'],['cursor'])||input.focus!=='world:index'||input.cursor!==undefined&&!id(input.cursor))throw new Error('Native world index query required');
  const frame=scope(source,null),snapshotHash=hash(frame),prior=input.cursor===undefined?null:cursors.get(input.cursor);
  if(input.cursor!==undefined&&(!prior||prior.sourceRef!==source.id||prior.sourceRevision!==source.revision||prior.snapshotHash!==snapshotHash))throw new Error('World index cursor unavailable or stale');
  const humanRefs=new Set(sourceAuthority.humanControlledActors(source)),rank=e=>e.id===source.scene?0:humanRefs.has(e.id)?1:e.sceneId===source.scene||e.parentRef===source.scene?2:3;
  const listing=entities(frame).sort((a,b)=>rank(a)-rank(b)||a.id.localeCompare(b.id)).map(e=>({entry:'entity',value:{id:e.id,type:e.type,name:e.name,status:e.status,human_controlled:e.type==='pc'||e.type==='proxy'||humanRefs.has(e.id)||e.type==='npc'&&!independent(e),...(e.parentRef?{parent_ref:e.parentRef}:{}),...(e.recordRef?{record_ref:e.recordRef,revision:e.recordRevision,persistence:e.persistence}:{})}}));
  listing.push(...frame.world.map(r=>({entry:'record',value:{ref:r.id,revision:r.revision,kind:r.kind,status:r.status,subject_ref:r.subjectRef,attributes:structuredClone(r.attributes),...(r.persistence?{persistence:r.persistence}:{})}})));
  const offset=prior?.offset??0,selected=listing.slice(offset,offset+64);let next_cursor=null;
  if(hash(scope(source,null))!==snapshotHash)throw new Error('World index changed during read');current(source);
  if(offset+selected.length<listing.length){next_cursor='world-page:'+randomUUID();cursors.set(next_cursor,{sourceRef:source.id,sourceRevision:source.revision,snapshotHash,offset:offset+selected.length});if(cursors.size>256)cursors.delete(cursors.keys().next().value);}
  return Object.freeze({visibility:'gm_private',entities:selected.filter(e=>e.entry==='entity').map(e=>e.value),records:selected.filter(e=>e.entry==='record').map(e=>e.value),total:listing.length,next_cursor,effects_committed:false,publication_authority:false});
 }
 function inspect(source,ref){current(source);if(ref==='world:index')return page(source,{focus:ref});const row=store.metadata(source.campaign,ref);if(!validate(row))throw new Error('Verified native world record required');const body=store.readText(source.campaign,ref,row.revision);if(!body||body.revision!==row.revision||createHash('sha256').update(body.text).digest('hex')!==row.contentHash)throw new Error('World record changed');current(source);return Object.freeze({ref,revision:row.revision,kind:row.kind,status:row.status,subject_ref:row.subjectRef,attributes:structuredClone(row.attributes),...(row.persistence?{persistence:row.persistence}:{}),promotion_authority:false,text:body.text,visibility:'gm_private',effects_committed:false,publication_authority:false});}
 // Native consumers only: no bodies and no actor knowledge/publication grant.
 // Unlike model discovery this is a complete metadata snapshot, not a page.
 function snapshot(source){
  const frame=scope(source,null),signature=hash(frame),humans=new Set(sourceAuthority.humanControlledActors(source));
  const result={campaignId:source.campaign,sceneId:source.scene,sourceRef:source.id,sourceRevision:source.revision,scopeRevision:frame.native.revision,complete:true,
   entities:entities(frame).map(e=>({id:e.id,type:e.type,status:e.status,humanControlled:e.type==='pc'||e.type==='proxy'||humans.has(e.id)||e.type==='npc'&&!independent(e)})),
   records:frame.world.map(r=>({id:r.id,revision:r.revision,kind:r.kind,status:r.status,subjectRef:r.subjectRef,attributes:structuredClone(r.attributes),contentHash:r.contentHash,evidenceRef:r.evidenceRef}))};
  if(hash(scope(source,null))!==signature||hash([...sourceAuthority.humanControlledActors(source)])!==hash([...humans]))throw new Error('Native world snapshot changed');current(source);
  return Object.freeze(result);
 }
 function registerSceneNpcs(source,sceneStore){
  current(source);const frame=scope(source,null);
  const rows=frame.world.filter(r=>r.kind==='identity'&&r.status==='active'&&r.persistence==='provisional'&&r.attributes.type==='npc'&&r.attributes.parent_ref===source.scene);
  if(rows.length>32)throw new Error('Provisional scene NPC roster requires curation');
  const receipts=[];
  for(const row of rows){
   const data={id:row.subjectRef,campaignId:source.campaign,sceneId:source.scene,kind:'npc',status:'active',controllerUserId:null,name:row.attributes.name,worldIdentityRef:row.id};
   const existing=sceneStore.readers.readActor(source.campaign,row.subjectRef);
   if(existing){
    if(existing.worldIdentityRef!==row.id||existing.name!==data.name||existing.kind!=='npc')throw new Error('Provisional NPC identity conflicts with registered actor');
    continue; // Never reopen or reclaim a closed/proxied actor.
   }
   const check=()=>{
    current(source);if(hash(store.metadata(source.campaign,row.id))!==hash(row)||!validate(row))throw new Error('Provisional world identity changed');
    const latest=scope(source,null);
    if(latest.native.entities.some(e=>(e.id===data.id||normalize(e.name)===normalize(data.name))&&!(e.id===data.id&&e.worldIdentityRef===row.id&&e.name===data.name)))throw new Error('Provisional NPC conflicts with current identity reservation');
   };
   const reservation=frame.native.entities.find(e=>e.id===data.id||normalize(e.name)===normalize(data.name));
   if(reservation)throw new Error('Provisional NPC conflicts with current identity reservation');
   receipts.push(sceneStore.commitSnapshot({campaignId:source.campaign,principal:source.principal,sourceRef:'world-npc-registration:'+hash([source.campaign,row.id,row.revision]),records:[{kind:'actor',expectedRevision:null,data}]},{check}));
  }
  return receipts;
 }
 return Object.freeze({propose,inspect,page,snapshot,validate,registerSceneNpcs,knownOrigin:(row,actorId)=>row?.status==='active'&&row.kind==='goal'&&row.attributes?.actor_owned===true&&row.subjectRef===actorId&&JSON.stringify(row.knownBy)===JSON.stringify([actorId])&&validate(row)});
}
