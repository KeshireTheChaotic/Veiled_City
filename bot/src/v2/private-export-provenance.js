// Read-only current-native export validation. Existing writers remain authoritative.
import {createHash} from 'node:crypto';
import {prepareImportedRelationships} from './relationship-import.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const exact=(a,b)=>hash(a)===hash(b);
const fail=()=>{throw Error('Complete private export provenance required');};
const requireProof=v=>{if(!v)fail();};
const decode=r=>r?.data?JSON.parse(r.data):null;
const key=(h,i)=>String(h.key||h.title||'imported-'+i).trim().toLowerCase().replace(/[^a-z0-9._-]+/g,'-').replace(/^-+|-+$/g,'')||'imported-'+i;
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export function readPrivateExportProvenance(db,c,actor,verify){
 requireProof(id(c)&&id(actor)&&typeof verify==='function');
 const all=(sql,...args)=>{const rows=db.prepare(sql+' LIMIT 2001').all(...args);requireProof(rows.length<=2000);return rows;};
 const imports=new Map(),reviews=new Map(),proposals=new Map();
 const verifySource=(record,principal,sourceRef,requestRef,receiptId,actorId)=>requireProof(verify({campaignId:c,principal,sourceRef,requestRef,receiptId,actorId,receiptHash:hash(record)})===true);
 function importReceipt(character,source){
  const cache=JSON.stringify([character,source]);if(imports.has(cache))return imports.get(cache);
  const r=decode(db.prepare('SELECT data FROM vk2_hook_imports WHERE campaign=? AND source=?').get(c,source)),p=r?.prepared;
  requireProof(r?.status==='imported_private'&&r.campaignId===c&&r.characterId===character&&r.sourceRef===source&&r.id===p?.id&&p.campaignId===c&&p.characterId===character&&p.sourceRef===source&&id(p.sourceRevision)&&id(p.importedBy)&&p.scope==='hooks'&&p.visibility==='gm'&&p.status==='awaiting_native_validation'&&p.executionAuthority===false&&p.publicationAuthority===false&&p.canonAuthority===false&&r.executionAuthority===false&&r.publicationAuthority===false&&r.canonAuthority===false);
  const {id:preparedId,...fields}=p;requireProof(preparedId==='character-import:'+hash(fields));
  requireProof(Array.isArray(p.content?.hooks)&&Array.isArray(p.content?.canon_suggestions)&&r.hooks===p.content.hooks.length&&r.canonSuggestions===p.content.canon_suggestions.length);
  let document=null;
  if(r.narrativeRevision!==null){
   const n=decode(db.prepare('SELECT data FROM vk2_private_narratives WHERE campaign=? AND character=? AND revision=?').get(c,character,r.narrativeRevision));
   requireProof(n?.campaignId===c&&n.characterId===character&&n.revision===r.narrativeRevision&&n.sourceRef===source&&n.sourceRevision===p.sourceRevision&&n.importedBy===p.importedBy&&n.visibility==='gm'&&n.executionAuthority===false&&n.publicationAuthority===false&&n.canonAuthority===false&&id(n.attachmentId)&&id(n.sourceFilename)&&digest(n.sha256)&&typeof n.text==='string'&&Buffer.byteLength(n.text,'utf8')<=128*1024);
   document={text:n.text,attachmentId:n.attachmentId,sourceFilename:n.sourceFilename,sha256:n.sha256};
   // Existing fingerprint hashes the original document's insertion order.
   // Select its original ordered fields rather than normalizing raw attachment bytes.
   document=Object.fromEntries(Object.entries(n).filter(([k])=>Object.hasOwn(document,k)));
  }
  requireProof(r.fingerprint===hash(document===null?p:{prepared:p,narrative:document}));
  verifySource(r,p.importedBy,source,'gm-hook-import',r.id,'human-gm:'+p.importedBy);
  imports.set(cache,r);return r;
 }
 function reviewReceipt(raw){
  const r=decode(raw),q=r?.request;
  requireProof(q?.campaignId===c&&q.sourceRef===raw.source&&id(q.characterId)&&id(q.principal)&&id(q.sourceRevision)&&r.id==='canon-review:'+hash([c,q.sourceRef])&&r.fingerprint===hash(q)&&r.proposalId===q.proposalId&&['accepted','rejected','conflict'].includes(r.status)&&r.publicationAuthority===false&&r.knowledgeAcknowledged===false);
  if(reviews.has(r.id)){requireProof(exact(reviews.get(r.id),r));return r;}
  verifySource(r,q.principal,q.sourceRef,'canon-review:'+q.proposalId,'canon:'+q.sourceRef,'human-gm:'+q.principal);
  reviews.set(r.id,r);return r;
 }
 function proposal(raw){
  const p=decode(raw);requireProof(p?.id===raw.id&&p.character_id===raw.character&&p.visibility==='gm'&&p.canon_authority===false&&id(p.source_ref)&&id(p.canon_key)&&typeof p.proposed_value==='string');
  if(proposals.has(p.id)){requireProof(exact(proposals.get(p.id),p));return p;}
  let base;
  if(p.source_type==='private_owner_request'){
   // The writer hashes the ordered, closed owner declaration. The committed
   // interaction hash then binds the original pending proposal before review.
   const input={campaignId:c,characterId:p.character_id,principal:p.proposed_by,sourceRef:p.source_ref,sourceRevision:p.source_revision,key:p.canon_key,value:p.proposed_value};
   requireProof(id(input.principal)&&id(input.sourceRevision)&&p.id==='owner-canon-proposal:'+hash(input));
   base={id:p.id,character_id:p.character_id,canon_key:p.canon_key,proposed_value:p.proposed_value,proposed_visibility:'gm',visibility:'gm',status:'pending',reason:'Explicit private owner request',source_ref:p.source_ref,source_revision:p.source_revision,proposed_by:p.proposed_by,source_type:'private_owner_request',canon_authority:false};
   verifySource(base,input.principal,input.sourceRef,'private-canon-proposal',p.id,p.character_id);
  }else{
   const r=importReceipt(p.character_id,p.source_ref),s=r.prepared.content.canon_suggestions.find(s=>'import-canon:'+hash([c,p.character_id,s.key.trim().toLowerCase(),s.value.trim()])===p.id);
   requireProof(s);
   base={id:p.id,character_id:p.character_id,canon_key:s.key.trim().toLowerCase(),proposed_value:s.value.trim(),proposed_visibility:['public','party','gm'].includes(s.visibility)?s.visibility:'gm',visibility:'gm',status:'pending',reason:String(s.reason||''),source_ref:r.sourceRef,imported_by:r.prepared.importedBy,payload:s,canon_authority:false};
  }
  const last=db.prepare("SELECT source,data FROM vk2_canon_reviews WHERE campaign=? AND json_extract(data,'$.proposalId')=? AND json_extract(data,'$.request.characterId')=? ORDER BY rowid DESC LIMIT 1").get(c,p.id,p.character_id);
  if(last){
   const r=reviewReceipt(last),q=r.request,entry=r.status==='accepted'?r.entry:r.existing;
   requireProof(q.proposalId===p.id&&q.characterId===p.character_id&&q.sourceRef!==p.source_ref);
   base={...base,status:r.status,current_value:entry?.value??null,canon_event_id:r.status==='accepted'?entry.id:null,resolution_value:r.status==='accepted'?entry.value:r.status==='rejected'?r.existing?.value??'':'',resolution_note:q.note,review_ref:r.id};
  }
  requireProof(exact(p,base));proposals.set(p.id,p);return p;
 }
 const hooks=all('SELECT h.key,h.revision,r.data FROM vk2_hook_heads h LEFT JOIN vk2_hook_history r USING(campaign,character,key,revision) WHERE h.campaign=? AND h.character=? ORDER BY h.key',c,actor).map(raw=>{
  const h=decode(raw);requireProof(h?.guild_id===c&&h.character_id===actor&&h.hook_key===raw.key&&h.revision===raw.revision&&h.id==='hook:'+hash([c,actor,raw.key]));
  const r=importReceipt(actor,h.source_ref),p=r.prepared,source=p.content.hooks.find((v,i)=>key(v,i)===raw.key);requireProof(source);
  requireProof(exact(h,{id:h.id,guild_id:c,character_id:actor,hook_key:raw.key,title:String(source.title||raw.key),hook_type:String(source.type||'other'),premise:String(source.premise||''),permission:String(source.permission||'open_question'),suggested_entry:String(source.suggested_entry||''),status:source.status||'active',visibility:'gm',payload:source,source:'external_character_creator',source_ref:p.sourceRef,source_revision:p.sourceRevision,imported_by:p.importedBy,revision:raw.revision,execution_authority:false,publication_authority:false}));
  return h;
 });
 // A committed history without any head must not disappear from a relevant
 // export. Older revisions with an existing head remain normal history.
 // Scope from the retained history, not the opaque relationship identifier.
 requireProof(!db.prepare("SELECT 1 FROM vk2_relationship_history r LEFT JOIN vk2_relationship_heads h USING(campaign,id) WHERE r.campaign=? AND h.id IS NULL AND (json_extract(r.data,'$.from_key')=? OR json_extract(r.data,'$.to_key')=? OR json_extract(r.data,'$.source_character_id')=?) LIMIT 1").get(c,actor,actor,actor));
 // A dangling head has no trustworthy actor scope. Include it in the
 // bounded read so the existing proof check holds the private export.
 // Never infer the missing endpoint from the opaque relationship id.
 const relationships=all("SELECT h.id,h.revision,r.data FROM vk2_relationship_heads h LEFT JOIN vk2_relationship_history r USING(campaign,id,revision) WHERE h.campaign=? AND (r.data IS NULL OR json_extract(r.data,'$.from_key')=? OR json_extract(r.data,'$.to_key')=? OR json_extract(r.data,'$.source_character_id')=?) ORDER BY h.id",c,actor,actor,actor).map(raw=>{
  const e=decode(raw),p=e?.provenance;
  requireProof(e?.guild_id===c&&e.id===raw.id&&e.revision===raw.revision&&e.id==='relationship:'+hash([c,e.from_type,e.from_key,e.to_type,e.to_key,e.relationship_type])&&e.from_type==='character'&&e.from_key===e.source_character_id&&e.to_type==='character'&&id(e.to_key)&&id(e.to_label)&&id(e.from_label)&&digest(p?.target_revision));
  const r=importReceipt(e.from_key,p.source_ref),prepared=r.prepared,hook=prepared.content.hooks[p.hook_index],target=hook?.targets?.[p.target_index],query=target?.key||String(target?.label||'').trim();
  requireProof(target&&[e.to_key,e.to_label].includes(query)&&r.relationshipsApplied>0&&!r.relationshipHolds.some(h=>h.hookIndex===p.hook_index&&h.targetIndex===p.target_index));
  // The import receipt retains the target declaration, not a separate full
  // resolved-target snapshot. Reconstruct only the recorded declaration fields.
  const result=prepareImportedRelationships(prepared,{id:e.from_key,name:e.from_label},(_c,q)=>q.type==='character'&&(q.key||q.label)===query?{campaignId:c,type:'character',status:'active',id:e.to_key,label:e.to_label,revision:p.target_revision}:null);
  const expected=result.rows.find(v=>v.provenance.hook_index===p.hook_index&&v.provenance.target_index===p.target_index);
  requireProof(expected&&exact(e,{...expected,id:raw.id,guild_id:c,revision:raw.revision}));return e;
 });
 const selected=all('SELECT character,id,data FROM vk2_hook_canon WHERE campaign=? AND character=? ORDER BY id',c,actor).map(proposal);
 const narrative=decode(db.prepare('SELECT data FROM vk2_private_narratives WHERE campaign=? AND character=? ORDER BY revision DESC LIMIT 1').get(c,actor));
 if(narrative){const r=importReceipt(actor,narrative.sourceRef);requireProof(narrative.characterId===actor&&narrative.revision===r.narrativeRevision);}
 const keys=new Set(selected.map(p=>p.canon_key));
 for(const row of all("SELECT DISTINCT key FROM vk2_canon_history WHERE campaign=? AND json_extract(data,'$.character_id')=?",c,actor))keys.add(row.key);
 const canon=[];
 for(const k of keys){
  const raw=db.prepare('SELECT h.key,h.revision,r.data FROM vk2_canon_heads h LEFT JOIN vk2_canon_history r USING(campaign,key,revision) WHERE h.campaign=? AND h.key=?').get(c,k);
  if(!raw){requireProof(!selected.some(p=>p.canon_key===k&&p.status==='accepted'));continue;}
  const entry=decode(raw);requireProof(entry?.canon_key===raw.key&&entry.revision===raw.revision&&entry.id==='canon:'+hash([c,k,raw.revision])&&id(entry.character_id)&&entry.status==='current');
  const pRaw=db.prepare('SELECT character,id,data FROM vk2_hook_canon WHERE campaign=? AND character=? AND id=?').get(c,entry.character_id,entry.proposal_id);
  requireProof(pRaw&&proposal(pRaw).canon_key===k);
  const r=reviewReceipt(db.prepare('SELECT source,data FROM vk2_canon_reviews WHERE campaign=? AND source=?').get(c,entry.source_ref));
  requireProof(r.status==='accepted'&&r.request.characterId===entry.character_id&&r.proposalId===entry.proposal_id&&exact(r.entry,entry));
  if(entry.character_id===actor)canon.push(entry);
 }
 return {hooks,relationships,proposals:selected,narrative,canon};
}
