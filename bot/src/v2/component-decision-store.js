import {DatabaseSync} from 'node:sqlite';
/** Native-only observed interaction envelopes; never expose token lookup to AI. */
export function openComponentDecisionStore(filename=':memory:'){
  const db=new DatabaseSync(filename);try{if(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().some(r=>r.name!=='vk3_component_decisions'))throw new Error('Dedicated component decision database required');db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS vk3_component_decisions(id TEXT PRIMARY KEY,data TEXT NOT NULL)');}catch(e){db.close();throw e;}
  const get=id=>{const row=db.prepare('SELECT data FROM vk3_component_decisions WHERE id=?').get(id);return row?JSON.parse(row.data):null;};
  function put(envelope){const id=envelope?.record?.interactionId;if(typeof id!=='string'||!id||typeof envelope.customId!=='string'||!envelope.customId)throw new Error('Native observed decision envelope required');const data=JSON.stringify(envelope);db.prepare('INSERT OR IGNORE INTO vk3_component_decisions VALUES(?,?)').run(id,data);if(JSON.stringify(get(id))!==data)throw new Error('Immutable observed decision conflict');return get(id);}
  function validateCommand(envelope){
    const r=envelope?.record,keys='actorId,campaignId,channelId,createdAt,decision,deliveryHash,interactionId,kind,noticeCreatedAt,noticeMessageId,noticeRef,noticeRevisionAt,observedAt,ownerUserId,publicationRef,requestHash,requestRef,sceneId,sourceRef,sourceRevision,termHash,version';
    if(!envelope||Object.keys(envelope).sort().join(',')!=='commandHash,record'||typeof envelope.commandHash!=='string'||!/^[a-f0-9]{64}$/.test(envelope.commandHash)||!r||Object.keys(r).sort().join(',')!==keys||r.version!==1||r.kind!=='owner_roll_choice'||r.decision!=='roll'||!['createdAt','observedAt','noticeCreatedAt','noticeRevisionAt'].every(k=>Number.isSafeInteger(r[k])&&r[k]>=0)||r.noticeRevisionAt<r.noticeCreatedAt||r.createdAt<r.noticeRevisionAt||r.createdAt>r.observedAt+5000||r.observedAt-r.createdAt>300000||Object.entries(r).some(([k,v])=>!['version','createdAt','observedAt','noticeCreatedAt','noticeRevisionAt'].includes(k)&&(typeof v!=='string'||!v||v.length>256))||!['requestHash','deliveryHash','termHash'].every(k=>/^[a-f0-9]{64}$/.test(r[k])))throw new Error('Closed native owner roll command evidence required');
    return envelope;
  }
  function putCommand(envelope){validateCommand(envelope);const ref=envelope.record.interactionId,data=JSON.stringify(envelope);db.prepare('INSERT OR IGNORE INTO vk3_component_decisions VALUES(?,?)').run(ref,data);if(JSON.stringify(get(ref))!==data)throw new Error('Immutable observed decision conflict');return get(ref);}
  function readCommand(ref){const row=get(ref);return row?.record?.kind==='owner_roll_choice'?validateCommand(row):null;}
  return Object.freeze({get,put,putCommand,readCommand,incomingChoiceRefs(c,q,promptRef){
    if(![c,q,promptRef].every(v=>typeof v==='string'&&v.length>0&&v.length<=256))throw new Error('Exact native incoming prompt scope required');
    const rows=db.prepare("SELECT id FROM vk3_component_decisions WHERE json_extract(data,'$.record.kind')='native_incoming_owner_choice' AND json_extract(data,'$.record.campaignId')=? AND json_extract(data,'$.record.requestRef')=? AND json_extract(data,'$.record.promptRef')=? ORDER BY rowid LIMIT 33").all(c,q,promptRef);
    if(rows.length>32)throw new Error('Incoming owner decision history requires reconciliation');return rows.map(r=>r.id);
  },sequenceFor(id){const row=db.prepare('SELECT rowid AS sequence FROM vk3_component_decisions WHERE id=?').get(id);return row?.sequence??null;},close:()=>db.close()});
}
