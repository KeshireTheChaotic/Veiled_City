import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';

export const knowledgeHash=text=>createHash('sha256').update(text).digest('hex');
const json=value=>JSON.stringify(value);
const decode=row=>row?JSON.parse(row.data):null;

/** Dedicated v2 knowledge database. Never initializes or migrates a legacy campaign DB. */
export function openKnowledgeStore(filename=':memory:'){
  const db=new DatabaseSync(filename);
  try{
    const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
    if(tables.some(t=>!['vk2_knowledge_heads','vk2_knowledge_history','vk2_knowledge_proposals'].includes(t.name)))throw new Error('Dedicated v2 knowledge database required');
    db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS vk2_knowledge_heads(campaign TEXT NOT NULL,id TEXT NOT NULL,revision INTEGER NOT NULL,PRIMARY KEY(campaign,id));
      CREATE TABLE IF NOT EXISTS vk2_knowledge_history(campaign TEXT NOT NULL,id TEXT NOT NULL,revision INTEGER NOT NULL,evidence_ref TEXT NOT NULL,data TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(campaign,id,revision),UNIQUE(campaign,evidence_ref));
      CREATE TABLE IF NOT EXISTS vk2_knowledge_proposals(campaign TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(campaign,id));`);
  }catch(error){db.close();throw error;}
  function metadata(campaign,id){
    return decode(db.prepare('SELECT r.data FROM vk2_knowledge_history r JOIN vk2_knowledge_heads h USING(campaign,id,revision) WHERE r.campaign=? AND r.id=?').get(campaign,id));
  }
  function transaction(fn,check=()=>{}){db.exec('BEGIN IMMEDIATE');try{check();const value=fn();check();db.exec('COMMIT');return value;}catch(error){db.exec('ROLLBACK');throw error;}}
  function append({campaignId,id,expectedRevision,evidenceRef,metadata:input,body},{check}={}){
    if(check!==undefined&&typeof check!=='function')throw new TypeError('Native knowledge append check required');
    return transaction(()=>{
      const replay=db.prepare('SELECT data,body FROM vk2_knowledge_history WHERE campaign=? AND evidence_ref=?').get(campaignId,evidenceRef);
      const payloadHash=knowledgeHash(json([id,expectedRevision,input,body]));
      if(replay){const prior=decode(replay);if(prior.payloadHash!==payloadHash)throw new Error('Immutable evidence conflict');return prior;}
      const current=metadata(campaignId,id);
      if((current?.revision??null)!==expectedRevision)throw new Error('Knowledge revision conflict');
      const revision=String(Number(current?.revision??0)+1);
      const row={...input,id,campaignId,revision,evidenceRef,previousRevision:current?.revision??null,contentHash:knowledgeHash(body),payloadHash};
      db.prepare('INSERT INTO vk2_knowledge_history VALUES(?,?,?,?,?,?)').run(campaignId,id,Number(revision),evidenceRef,json(row),body);
      db.prepare('INSERT INTO vk2_knowledge_heads VALUES(?,?,?) ON CONFLICT(campaign,id) DO UPDATE SET revision=excluded.revision').run(campaignId,id,Number(revision));
      return row;
    },check);
  }
  return Object.freeze({metadata,append,metadataVersion:(campaign,id,revision)=>decode(db.prepare('SELECT data FROM vk2_knowledge_history WHERE campaign=? AND id=? AND revision=?').get(campaign,id,Number(revision))),
    npcKnownRefs(campaign,scene,actor){
      if([campaign,scene,actor].some(v=>typeof v!=='string'||!v||v.length>256))throw new Error('Exact native NPC context scope required');
      const rows=db.prepare("SELECT r.id FROM vk2_knowledge_history r JOIN vk2_knowledge_heads h USING(campaign,id,revision) WHERE r.campaign=? AND json_extract(r.data,'$.status')='active' AND (json_extract(r.data,'$.scope')='campaign' OR json_extract(r.data,'$.scope')='scene' AND json_extract(r.data,'$.sceneId')=?) AND EXISTS(SELECT 1 FROM json_each(r.data,'$.knownBy') k WHERE k.value=?) ORDER BY CASE WHEN json_extract(r.data,'$.kind') IN ('goal','identity') THEN 0 ELSE 1 END,r.rowid DESC,r.id LIMIT 16385").all(campaign,scene,actor);if(rows.length>16384)throw new Error('NPC private context requires native curation');return rows.map(r=>r.id);
    },
    worldRecordRefs(campaign){
      if(typeof campaign!=='string'||!campaign||campaign.length>256)throw new Error('Native world campaign required');
      const rows=db.prepare("SELECT r.id FROM vk2_knowledge_history r JOIN vk2_knowledge_heads h USING(campaign,id,revision) WHERE r.campaign=? AND json_extract(r.data,'$.worldAuthority')='independent_gm' ORDER BY r.id LIMIT 16385").all(campaign);
      if(rows.length>16384)throw new Error('World history requires native curation');return rows.map(r=>r.id);
    },
    npcOpportunityCount(campaign,actor){return db.prepare("SELECT count(*) n FROM vk2_knowledge_proposals WHERE campaign=? AND json_extract(data,'$.kind')='native_npc_scene_opportunity' AND json_extract(data,'$.actorId')=?").get(campaign,actor).n;},
    claimNpcSceneOpportunity(input,{check}){
      if(typeof check!=='function'||!input||Object.keys(input).sort().join(',')!=='actorId,actorRevision,campaignId,sceneId,sourceRef,sourceRevision'||Object.values(input).some(v=>typeof v!=='string'||!v||v.length>256))throw new Error('Native scene opportunity required');
      return transaction(()=>{const ref='npc-scene-opportunity:'+knowledgeHash(json([input.sourceRef,input.actorId])),old=decode(db.prepare('SELECT data FROM vk2_knowledge_proposals WHERE campaign=? AND id=?').get(input.campaignId,ref));if(old){if(old.kind!=='native_npc_scene_opportunity'||old.sourceRef!==input.sourceRef||old.actorId!==input.actorId)throw new Error('Native opportunity identity conflict');return {created:false,ref};}const row={id:ref,kind:'native_npc_scene_opportunity',...input,status:'claimed',executionAuthority:false,publicationAuthority:false};db.prepare('INSERT INTO vk2_knowledge_proposals VALUES(?,?,?)').run(input.campaignId,ref,json(row));return {created:true,ref};},check);
    },
    npcPlanRefs(campaign,scene,actor){
      if([campaign,scene,actor].some(v=>typeof v!=='string'||!v||v.length>256))throw new Error('Exact native NPC plan scope required');
      const rows=db.prepare("SELECT r.id FROM vk2_knowledge_history r JOIN vk2_knowledge_heads h USING(campaign,id,revision) WHERE r.campaign=? AND json_extract(r.data,'$.status')='active' AND json_extract(r.data,'$.kind')='plan' AND json_extract(r.data,'$.authorship')='native_npc_proposal' AND json_extract(r.data,'$.disposition')='unexecuted' AND json_extract(r.data,'$.visibility')='gm' AND json_extract(r.data,'$.disclosure')='private' AND json_extract(r.data,'$.scope')='scene' AND json_extract(r.data,'$.sceneId')=? AND json_extract(r.data,'$.decisionManifest.actorId')=? AND EXISTS(SELECT 1 FROM json_each(r.data,'$.knownBy') k WHERE k.value=?) ORDER BY r.id LIMIT 257").all(campaign,scene,actor,actor);
      if(rows.length>256)throw new Error('NPC private plan history requires curation');return rows.map(r=>r.id);
    },
    npcSpeechIntents(campaign,source){
      if([campaign,source].some(v=>typeof v!=='string'||!v||v.length>256))throw new Error('Exact native speech source required');
      const rows=db.prepare("SELECT data FROM vk2_knowledge_proposals WHERE campaign=? AND json_extract(data,'$.kind')='native_npc_speech_intent' AND json_extract(data,'$.sourceRef')=? ORDER BY id LIMIT 257").all(campaign,source);
      if(rows.length>256)throw new Error('Native speech intent window requires curation');return rows.map(decode);
    },
    npcSpeechEventRefs(campaign,source){
      if([campaign,source].some(v=>typeof v!=='string'||!v||v.length>256))throw new Error('Exact native speech source required');
      const rows=db.prepare("SELECT id FROM vk2_knowledge_proposals WHERE campaign=? AND json_extract(data,'$.kind')='native_npc_speech' AND json_extract(data,'$.sourceRef')=? ORDER BY json_extract(data,'$.offset'),id LIMIT 257").all(campaign,source);
      if(rows.length>256)throw new Error('Native delivered speech history requires curation');
      return rows.map(row=>row.id);
    },
    // Preserve relevance ranking separately from relative recording order.
    // Only explicitly selected refs are returned, never global sequence IDs.
    recordedOrder(campaign,refs){
      if(typeof campaign!=='string'||!campaign||campaign.length>256||!Array.isArray(refs)||refs.length>64||refs.some(ref=>typeof ref!=='string'||!ref||ref.length>256)||new Set(refs).size!==refs.length)throw new Error('Bounded native recording order required');
      if(!refs.length)return [];
      const rows=db.prepare('SELECT id,MIN(rowid) first_record FROM vk2_knowledge_history WHERE campaign=? AND id IN ('+refs.map(()=>'?').join(',')+') GROUP BY id ORDER BY first_record,id').all(campaign,...refs);
      if(rows.length!==refs.length)throw new Error('Exact selected recording order required');
      return rows.map(r=>r.id);
    },
    exportDeliveredRefs(campaign,owner,actor){
      if([campaign,owner,actor].some(v=>typeof v!=='string'||!v||v.length>256))throw Error('Exact native export audience required');
      const rows=db.prepare("SELECT r.id FROM vk2_knowledge_history r JOIN vk2_knowledge_heads h USING(campaign,id,revision) WHERE r.campaign=? AND json_extract(r.data,'$.status')='active' AND json_extract(r.data,'$.scope')='campaign' AND json_extract(r.data,'$.kind')='testimony' AND json_extract(r.data,'$.visibility')='recipients' AND json_extract(r.data,'$.disclosure')='observed' AND json_extract(r.data,'$.origin.kind') IN ('native_gm_statement','native_npc_speech','native_shared_reaction_statement') AND EXISTS(SELECT 1 FROM json_each(r.data,'$.recipientIds') v WHERE v.value=?) AND (json_type(r.data,'$.viewActorIds') IS NULL OR EXISTS(SELECT 1 FROM json_each(r.data,'$.viewActorIds') v WHERE v.value=?)) ORDER BY r.rowid,r.id LIMIT 2001").all(campaign,owner,actor);
      if(rows.length>2000)throw Error('Complete delivered export window exceeds bound');return rows.map(r=>r.id);
    },
    candidateRefs(campaign,scene){
      if(typeof campaign!=='string'||!campaign||typeof scene!=='string'||!scene)throw new Error('Native knowledge candidate scope required');
      // Metadata references only. Entitlement/complete ancestry must still precede every body read.
      const rows=db.prepare("SELECT r.id FROM vk2_knowledge_history r JOIN vk2_knowledge_heads h USING(campaign,id,revision) WHERE r.campaign=? AND json_extract(r.data,'$.status')='active' AND json_extract(r.data,'$.visibility') IN ('public','recipients') AND (json_extract(r.data,'$.scope')='campaign' OR json_extract(r.data,'$.scope')='scene' AND json_extract(r.data,'$.sceneId')=?) ORDER BY r.rowid DESC,r.id LIMIT 16385").all(campaign,scene);if(rows.length>16384)throw new Error('Knowledge candidates require native curation');return rows.map(row=>row.id);
    },
    evidence(campaign,ref){return decode(db.prepare('SELECT data FROM vk2_knowledge_history WHERE campaign=? AND evidence_ref=?').get(campaign,ref));},
    readText(campaign,id,revision){
      const row=db.prepare('SELECT r.body FROM vk2_knowledge_history r JOIN vk2_knowledge_heads h USING(campaign,id,revision) WHERE r.campaign=? AND r.id=? AND r.revision=?').get(campaign,id,Number(revision));
      return row?{revision:String(revision),text:row.body}:null;
    },
    history(campaign,id){return db.prepare('SELECT data,body FROM vk2_knowledge_history WHERE campaign=? AND id=? ORDER BY revision').all(campaign,id).map(row=>({...decode(row),body:row.body}));},
    propose(proposal,{check,claim=false}={}){
      if(check!==undefined&&typeof check!=='function'||typeof claim!=='boolean')throw new TypeError('Native knowledge proposal check required');
      return transaction(()=>{
        const old=decode(db.prepare('SELECT data FROM vk2_knowledge_proposals WHERE campaign=? AND id=?').get(proposal.campaignId,proposal.id));
        if(old&&json(old)!==json(proposal))throw new Error('Immutable proposal conflict');
        if(!old)db.prepare('INSERT INTO vk2_knowledge_proposals VALUES(?,?,?)').run(proposal.campaignId,proposal.id,json(proposal));
        const row=old??structuredClone(proposal);return claim?{created:!old,row}:row;
      },check);
    },
    // Veiled City Weighted Lore Framework sections 4, 8: candidate metadata,
    // never accepted world truth or audience disclosure.
    worldCandidates(campaign,source,revision){
      if([campaign,source,revision].some(v=>typeof v!=='string'||!v||v.length>256))throw new Error('Exact world candidate source required');
      const rows=db.prepare("SELECT data FROM vk2_knowledge_proposals WHERE campaign=? AND json_extract(data,'$.sourceRef')=? AND json_extract(data,'$.sourceRevision')=? AND json_extract(data,'$.authorship')='model_proposal' AND json_extract(data,'$.status')='proposed' AND json_extract(data,'$.visibility')='gm' AND json_extract(data,'$.kind') IN ('identity','observation','goal','relationship') ORDER BY id LIMIT 17").all(campaign,source,revision);
      if(rows.length>16)throw new Error('World candidates require curation');
      return rows.map(decode);
    },
    proposal(campaign,id){return decode(db.prepare('SELECT data FROM vk2_knowledge_proposals WHERE campaign=? AND id=?').get(campaign,id));},
    incomingDefensePrompts(campaign,request,phase){
      if([campaign,request].some(v=>typeof v!=='string'||!v||v.length>256)||!['damage_dice','armor'].includes(phase))throw Error('Exact peer defense prompt history required');
      const rows=db.prepare("SELECT data FROM vk2_knowledge_proposals WHERE campaign=? AND json_extract(data,'$.kind')='native_incoming_prompt' AND json_extract(data,'$.requestRef')=? AND json_extract(data,'$.phase')=? ORDER BY id LIMIT 33").all(campaign,request,phase);
      if(rows.length>32)throw Error('Peer defense prompt history requires reconciliation');
      return rows.map(decode);
    },
    sessionRulings(campaign,session){if([campaign,session].some(v=>typeof v!=='string'||!v||v.length>256))throw new Error('Exact native ruling session required');const rows=db.prepare("SELECT data FROM vk2_knowledge_proposals WHERE campaign=? AND json_extract(data,'$.kind')='native_provisional_ruling' AND json_extract(data,'$.sessionId')=? ORDER BY id LIMIT 257").all(campaign,session);if(rows.length>256)throw new Error('Session ruling journal requires curation');return rows.map(decode);},
    close:()=>db.close()
  });
}
