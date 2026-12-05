import {DatabaseSync} from 'node:sqlite';
import {createLegacyGmExportReader} from './legacy-gm-export-readers.js';
import {protectedIdentityCollision} from './world-identity-scope.js';
import {createHash} from 'node:crypto';
import {normalizeEntityKey} from '../kernel/entity-key.js';
/** Existing legacy rows for native identity and condition-ancestry validation.
 * Opens read-only, never creating/migrating tables or granting inference access.
 * Raw condition/event/ruling bodies are native validation input only.
 */
export function openLegacyReadOnlyRepository(filename){
  if(typeof filename!=='string'||!filename||filename===':memory:')throw new TypeError('Existing legacy database file required');
  const db=new DatabaseSync(filename,{readOnly:true});
  const character=db.prepare('SELECT * FROM characters WHERE id=?'),campaign=db.prepare('SELECT * FROM campaigns WHERE guild_id=?');
  const parse=row=>row?{...row,data:JSON.parse(row.character_json)}:null;
  let inSnapshot=false;
  const required=(...values)=>{if(values.some(v=>typeof v!=='string'||!v))throw new TypeError('Native legacy source identity required');};
  function encounter(row){
    if(!row)return null;
    if(!db.prepare('SELECT 1 FROM sessions WHERE guild_id=? AND id=?').get(row.guild_id,row.session_id))throw new Error('Legacy encounter session scope requires reconciliation');
    const value={...row,composition:JSON.parse(row.composition_json),adjustments:JSON.parse(row.adjustment_json),combat_state:JSON.parse(row.combat_state_json),pc_start_state:JSON.parse(row.pc_start_state_json)};
    if(![value.composition,value.adjustments,value.pc_start_state].every(Array.isArray)||!value.combat_state||typeof value.combat_state!=='object'||Array.isArray(value.combat_state))throw new Error('Explicit legacy encounter JSON requires reconciliation');
    return value;
  }
  return Object.freeze({
    readGmCharacterExportFacets:createLegacyGmExportReader(db),
    findExportCharacter(guildId,query){
      required(guildId,query);const rows=db.prepare('SELECT * FROM characters WHERE guild_id=? AND (id=? OR name=?) LIMIT 2').all(guildId,query,query);
      if(rows.length>1)throw new Error('One exact campaign character export selection required');return parse(rows[0]);
    },
    getCharacter:id=>parse(character.get(id)),
    // Structured identity reservations only; private bodies are not loaded.
    readWorldIdentityReservations(guildId){
      required(guildId);
      const queries=[
        ['pc','SELECT id AS key,name FROM characters WHERE guild_id=?'],
        ['npc','SELECT npc_key AS key,display_name AS name FROM npc_profiles WHERE guild_id=?'],
        ['reference','SELECT entity_key AS key,display_name AS name FROM reference_entries WHERE guild_id=?'],
        ['proxy','SELECT DISTINCT npc_key AS key,npc_name AS name FROM npc_proxies WHERE guild_id=?'],
        ['simulation','SELECT entity_key AS key,entity_key AS name FROM simulation_entities WHERE guild_id=?'],
        ['district','SELECT location_key AS key,location_key AS name FROM district_locations WHERE guild_id=?'],
        ['combatant','SELECT id AS key,base_name AS name FROM encounter_combatants WHERE guild_id=?'],
        ['canon','SELECT DISTINCT canon_key AS key,canon_key AS name FROM canon_events WHERE guild_id=?'],
        ['canon-proposal','SELECT DISTINCT canon_key AS key,canon_key AS name FROM canon_proposals WHERE guild_id=?'],
        ['seed','SELECT DISTINCT entry_key AS key,entry_key AS name FROM seed_catalog WHERE guild_id=?'],
        ['fact','SELECT DISTINCT fact_key AS key,fact_key AS name FROM facts WHERE guild_id=?'],
        ['city-subject',"SELECT DISTINCT subject_key AS key,subject_key AS name FROM city_records WHERE guild_id=? AND subject_key IS NOT NULL AND subject_key<>''"],
        ['city-actor',"SELECT DISTINCT actor_key AS key,actor_key AS name FROM city_records WHERE guild_id=? AND actor_key<>''"],
        ['city-location',"SELECT DISTINCT location_key AS key,location_key AS name FROM city_records WHERE guild_id=? AND location_key<>''"],
        ['relationship-from',"SELECT DISTINCT from_key AS key,CASE WHEN from_label='' THEN from_key ELSE from_label END AS name FROM relationships WHERE guild_id=?"],
        ['relationship-to',"SELECT DISTINCT to_key AS key,CASE WHEN to_label='' THEN to_key ELSE to_label END AS name FROM relationships WHERE guild_id=?"]
      ];
      const rows=[];
      for(const [kind,sql] of queries){
        for(const row of db.prepare(sql+' ORDER BY key,name LIMIT 16385').all(guildId))rows.push({kind,...row});
        if(rows.length>16384)throw new Error('Complete legacy identity reservations require curation');
      }
      // Weighted Lore ??4,7-9; reserve explicitly stored aliases/nicknames
      // using the existing legacy identity shapes, not inferred prose identities.
      const structured=[
        ['pc-alias','SELECT id AS key,character_json AS body FROM characters WHERE guild_id=?'],
        ['simulation-alias',"SELECT entity_key AS key,state_json AS body FROM simulation_entities WHERE guild_id=? AND entity_type IN ('npc','location','faction')"],
        ['city-alias',"SELECT record_key AS key,data_json AS body FROM city_records WHERE guild_id=? AND kind IN ('autonomous_entity','faction','institution','organization','district','world_draft')"],
        ['seed-alias',"SELECT entry_key AS key,data_json AS body FROM seed_catalog WHERE guild_id=? AND kind IN ('npc','location','faction')"]
      ];
      let bytes=0,count=0;
      for(const [kind,sql] of structured)for(const row of db.prepare(sql+' ORDER BY key LIMIT 16385').iterate(guildId)){
        if(++count>16384||(bytes+=Buffer.byteLength(row.body,'utf8'))>32*1024*1024)throw Error('Structured identity aliases require curation');
        const value=JSON.parse(row.body);
        for(const data of [value,value?.data]){
          if(!data||typeof data!=='object'||Array.isArray(data))continue;
          const names=[data.name,data.title,data.display_name,...(Array.isArray(data.aliases)?data.aliases:[]),...(kind==='pc-alias'&&Array.isArray(data.nicknames)?data.nicknames:[])];
          for(const name of new Set(names))if(typeof name==='string'&&name.trim()){
            if(name.length>256||rows.length>=16384)throw Error('Structured identity aliases require curation');
            rows.push({kind,key:row.key,name});
          }
        }
      }
      return rows;
    },
    // Weighted Lore sections 7-9: read private authored text only to hold a
    // colliding ordinary identity; don't export text or treat it as fact.
    hasProtectedWorldName(guildId,name){return protectedIdentityCollision(db,[
      "SELECT value body FROM canon_events WHERE guild_id=? AND status='current'",
      "SELECT proposed_value body FROM canon_proposals WHERE guild_id=? AND status IN ('pending','conflict')",
      "SELECT content body FROM facts WHERE guild_id=? AND visibility='gm' AND source='gm'",
      "SELECT title||' '||premise||' '||suggested_entry body FROM character_gm_hooks WHERE guild_id=? AND status IN ('active','resolved')",
      "SELECT markdown body FROM character_narratives WHERE guild_id=? AND scope='gm_private'",
      "SELECT data_json body FROM seed_catalog WHERE guild_id=? AND visibility='gm'"
    ],guildId,name);},
    // Veiled City GM_PRIVATE/FACTIONS/FACTION_DOSSIERS.md: authored pressure
    // stages, not SRD objective countdowns. Reuse the legacy faction seed
    // key and clock baseline, with no writes to the legacy database.
    readWorldPressureTracks(guildId){
      required(guildId);
      const rows=db.prepare("SELECT c.entry_key,c.data_json,c.source_path,d.body,d.sha256,d.encoding,d.visibility AS document_visibility FROM seed_catalog c JOIN seed_documents d USING(guild_id,source_path) WHERE c.guild_id=? AND c.kind='faction' AND c.visibility='gm' ORDER BY c.source_path,c.entry_key LIMIT 257").all(guildId);
      if(rows.length>256)throw Error('Native pressure catalog requires curation');
      const tracks=[],seen=new Set();
      for(const r of rows){
        if(r.encoding!=='utf8'||r.document_visibility!=='gm'||createHash('sha256').update(r.body,'utf8').digest('hex')!==r.sha256)throw Error('Exact private pressure source archive required');
        const doc=JSON.parse(r.body.replace(/^\uFEFF/,'')),d=JSON.parse(r.data_json);
        const original=Array.isArray(doc)?doc[Number(r.entry_key)]:typeof doc?.name==='string'?doc:doc?.[r.entry_key];
        if(JSON.stringify(original)!==JSON.stringify(d))throw Error('Pressure catalog source changed');
        if(!Array.isArray(d.clock)||d.clock.length<2)continue;
        if(typeof d.name!=='string'||!normalizeEntityKey(d.name)||d.clock.length>64||d.clock.some(v=>typeof v!=='string'||!v.trim()||v.length>512))throw Error('Bounded authored pressure stages required');
        const key='faction:'+normalizeEntityKey(d.name),max=d.clock.length-1;
        if(seen.has(key))throw Error('Ambiguous authored pressure track');seen.add(key);
        const legacy=db.prepare('SELECT * FROM clocks WHERE guild_id=? AND clock_key=?').get(guildId,key);
        if(legacy&&(legacy.visibility!=='gm'||legacy.subject_user_id!==null||legacy.subject_character_id!==null||legacy.max_value!==max||!Number.isSafeInteger(legacy.value)||legacy.value<0||legacy.value>max))throw Error('Existing pressure clock baseline requires reconciliation');
        tracks.push({key,name:d.name,stages:d.clock,initial:legacy?.value??0,sourcePath:r.source_path,sourceHash:r.sha256,entryKey:r.entry_key,legacyBaseline:legacy?{value:legacy.value,max:legacy.max_value,updatedAt:legacy.updated_at}:null});
      }
      return tracks;
    },
    getCampaign:guildId=>campaign.get(guildId)??null,
    getSession(guildId,sessionId){
      required(guildId,sessionId);return db.prepare('SELECT * FROM sessions WHERE guild_id=? AND id=?').get(guildId,sessionId)??null;
    },
    getActiveSession(guildId){
      required(guildId);return db.prepare("SELECT s.* FROM sessions s JOIN campaigns c ON c.active_session_id=s.id WHERE c.guild_id=? AND s.guild_id=? AND s.status='active'").get(guildId,guildId)??null;
    },
    getEncounter(guildId,encounterId){
      required(guildId,encounterId);return encounter(db.prepare('SELECT * FROM encounters WHERE guild_id=? AND id=?').get(guildId,encounterId));
    },
    getCurrentEncounter(guildId,sessionId){
      required(guildId,sessionId);
      const rows=db.prepare("SELECT * FROM encounters WHERE guild_id=? AND session_id=? AND status IN ('active','planned') ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END,encounter_number DESC LIMIT 2").all(guildId,sessionId);
      if(rows.length===2&&(rows.every(row=>row.status==='active')||rows.every(row=>row.status==='planned')&&rows[0].encounter_number===rows[1].encounter_number))throw new Error('Ambiguous active/planned legacy encounters require reconciliation');
      return encounter(rows[0]);
    },
    listCombatants(guildId,encounterId,{includeRemoved=false}={}){
      required(guildId,encounterId);if(typeof includeRemoved!=='boolean')throw new TypeError('Explicit native combatant status filter required');
      const owner=db.prepare('SELECT session_id FROM encounters WHERE guild_id=? AND id=?').get(guildId,encounterId);if(!owner)return [];
      if(!db.prepare('SELECT 1 FROM sessions WHERE guild_id=? AND id=?').get(guildId,owner.session_id)||db.prepare('SELECT 1 FROM encounter_combatants WHERE encounter_id=? AND guild_id<>? LIMIT 1').get(encounterId,guildId))throw new Error('Legacy combatant campaign/session scope requires reconciliation');
      const rows=db.prepare(`SELECT * FROM encounter_combatants WHERE guild_id=? AND encounter_id=?${includeRemoved?'':" AND status!='removed'"} ORDER BY base_name,instance_index,id LIMIT 257`).all(guildId,encounterId);
      if(rows.length>256||rows.some(row=>row.session_id!==owner.session_id))throw new Error('Complete legacy combatant window requires reconciliation');
      return rows.map(row=>{const conditions=JSON.parse(row.conditions_json);if(!Array.isArray(conditions))throw new Error('Explicit legacy combatant conditions required');return {...row,conditions};});
    },
    // SRD pp. 53-54: the native milestone must include the entire active party.
    listCampaignPartyCharacters(guildId){
      required(guildId);const rows=db.prepare("SELECT * FROM characters WHERE guild_id=? AND status IN ('active','guest') ORDER BY id LIMIT 257").all(guildId);
      if(rows.length>256)throw Error('Complete campaign party requires curation');return rows.map(parse);
    },
    listCharacters(guildId,ownerUserId,{includeClosed=true}={}){
      const sql=`SELECT * FROM characters WHERE guild_id=? AND owner_user_id=?${includeClosed?'':" AND status IN ('active','reserve','guest')"} ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'reserve' THEN 1 WHEN 'guest' THEN 2 ELSE 3 END,name`;
      return db.prepare(sql).all(guildId,ownerUserId).map(parse);
    },
    playerFactsFor(guildId,ownerUserId,{characterId,limit=200}={}){
      required(guildId,ownerUserId,characterId);
      if(!Number.isSafeInteger(limit)||limit<1||limit>200||!db.prepare('SELECT 1 FROM characters WHERE guild_id=? AND owner_user_id=? AND id=?').get(guildId,ownerUserId,characterId))throw new Error('Owned character fact export scope required');
      return db.prepare("SELECT * FROM facts WHERE guild_id=? AND archived=0 AND (visibility IN ('public','party') OR visibility='player' AND subject_user_id=? OR visibility='character' AND subject_character_id=?) ORDER BY created_at DESC LIMIT ?").all(guildId,ownerUserId,characterId,limit);
    },
    playerExportRelationships(guildId,ownerUserId,characterId){
      required(guildId,ownerUserId,characterId);
      if(!db.prepare('SELECT 1 FROM characters WHERE guild_id=? AND owner_user_id=? AND id=?').get(guildId,ownerUserId,characterId))throw new Error('Owned character relationship export scope required');
      const rows=db.prepare("SELECT * FROM relationships WHERE guild_id=? AND (from_key=? OR to_key=? OR source_character_id=?) AND (visibility IN ('public','party','character') OR visibility='player' AND instr(note,?)>0) ORDER BY updated_at DESC,id LIMIT 10001").all(guildId,characterId,characterId,characterId,`player:${ownerUserId}`);
      if(rows.length>10000)throw new Error('Complete relationship export requires reconciliation');
      // Legacy player tags must match the whole account id, not a prefix of another id.
      return rows.filter(row=>{
        if(row.visibility==='player')return [...String(row.note).matchAll(/(?:^|[^A-Za-z0-9_])player:([A-Za-z0-9_-]+)/g)].some(match=>match[1]===ownerUserId);
        if(row.visibility!=='character')return true;
        if(row.source_character_id)return row.source_character_id===characterId;
        if(row.from_type==='character'&&row.from_key===characterId)return true;
        throw new Error('Private relationship recipient requires reconciliation');
      });
    },
    withValidationSnapshot(inspect){
      if(typeof inspect!=='function'||/Async|Generator/.test(inspect.constructor?.name??''))throw new TypeError('Synchronous materialized native validation required');
      if(inSnapshot)throw new Error('Nested legacy validation snapshot unsupported');
      inSnapshot=true;
      try{db.exec('BEGIN');const result=inspect();if(result&&typeof result.then==='function'){Promise.resolve(result).catch(()=>{});throw new TypeError('Synchronous materialized native validation required');}const saved=structuredClone(result);db.exec('COMMIT');return saved;}catch(error){try{db.exec('ROLLBACK');}catch{}throw error;}finally{inSnapshot=false;}
    },
    getCityRecord(guildId,kind,key){
      required(guildId,kind,key);const row=db.prepare('SELECT * FROM city_records WHERE guild_id=? AND kind=? AND record_key=?').get(guildId,kind,key);
      return row?{...row,data:JSON.parse(row.data_json)}:null;
    },
    getWorldEvent(guildId,key){
      required(guildId,key);const row=db.prepare('SELECT * FROM world_events WHERE guild_id=? AND event_key=?').get(guildId,key);
      return row?{...row,details:JSON.parse(row.details_json)}:null;
    },
    getRulesRuling(guildId,key){
      required(guildId,key);return db.prepare('SELECT * FROM rules_rulings WHERE guild_id=? AND ruling_key=? AND active=1').get(guildId,key)??null;
    },
    getMutation(guildId,key){
      required(guildId);if(!(typeof key==='string'&&key||Number.isSafeInteger(key)))throw new TypeError('Native mutation identity required');
      return db.prepare('SELECT * FROM mutation_ledger WHERE guild_id=? AND id=?').get(guildId,key)??null;
    },
    ownerAuthoredSource(guildId,key,user){
      required(guildId,key,user);return !!db.prepare("SELECT 1 FROM mutation_ledger WHERE guild_id=? AND source_layer='city' AND mutation_type='world_event_index' AND entity_key=? AND actor_id=? LIMIT 1").get(guildId,key,user);
    },
    getSavedRoll(guildId,key){
      required(guildId);if(!(typeof key==='string'&&key||Number.isSafeInteger(key)))throw new TypeError('Native saved roll identity required');
      const row=db.prepare('SELECT * FROM rolls WHERE guild_id=? AND id=?').get(guildId,key);
      return row?{...row,payload:JSON.parse(row.payload_json)}:null;
    },
    readPcConditionRefs(guildId,actorId){
      required(guildId,actorId);
      // Include every status: an unproven clear/expiry must not hide a condition.
      // Missing tables, misindexed records and overflow are holds, never healthy defaults.
      const rows=db.prepare("SELECT record_key,actor_key,subject_key FROM city_records WHERE guild_id=? AND kind='pc_native_condition' AND (actor_key=? OR subject_key=?) ORDER BY record_key LIMIT 257").all(guildId,actorId,actorId);
      if(rows.length>256||rows.some(r=>r.actor_key!==actorId||r.subject_key!==actorId||typeof r.record_key!=='string'||!r.record_key||r.record_key.length>256)||new Set(rows.map(r=>r.record_key)).size!==rows.length)throw new Error('Complete native condition addressing/window requires reconciliation');
      return {complete:true,refs:rows.map(r=>r.record_key)};
    },
    readNpcConditionRefs(guildId,actorId){
      required(guildId,actorId);
      const rows=db.prepare("SELECT record_key,actor_key,subject_key,data_json FROM city_records WHERE guild_id=? AND kind='native_mixed_condition' AND (actor_key=? OR subject_key=? OR json_extract(data_json,'$.target.key')=?) ORDER BY record_key LIMIT 257").all(guildId,actorId,actorId,actorId);
      if(rows.length>256||rows.some(r=>{const d=JSON.parse(r.data_json);return r.actor_key!==actorId||r.subject_key!==null||d.target?.kind!=='npc'||d.target.key!==actorId||typeof r.record_key!=='string'||!r.record_key||r.record_key.length>256;})||new Set(rows.map(r=>r.record_key)).size!==rows.length)throw new Error('Complete native NPC condition addressing/window requires reconciliation');
      return {complete:true,refs:rows.map(r=>r.record_key)};
    },
    close:()=>db.close()
  });
}
