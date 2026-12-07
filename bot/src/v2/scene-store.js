import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {SESSION_ASSEMBLIES} from './session-occasions.js';
import {validRosterMembers,digest} from './campaign-roster.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const ids=v=>Array.isArray(v)&&v.length<=256&&v.every(id)&&new Set(v).size===v.length;
const currentSceneStores=new WeakSet();
export const isCurrentNativeSceneStore=value=>currentSceneStores.has(value);
const fields={campaignRoster:['id','campaignId','sessionId','campaignRevision','members','setup'],allyRoster:['id','campaignId','sceneId','actorId','ownerUserId','interactionId','channelId','frameHash','actorRefs'],perception:['id','campaignId','sceneId','actorRevision','auditoryZone','presence','canHear','canSpeak'],message:['id','campaignId','userId','channelId','deleted','text','origin'],channel:['id','campaignId','sceneId','kind','permissionsVerified','recipientIds','writerIds','ownerUserId'],
  scene:['id','campaignId','sessionId','status','participants'],session:['id','campaignId','status','title','assembly','setup','partyChannelId'],actor:['id','campaignId','sceneId','status','kind','ownerUserId','controllerUserId','controlRole','proxyAuthorized','delegationRef','name','worldIdentityRef']};
const decode=r=>r?JSON.parse(r.data):null;
function valid(kind,d){
  if(!d||typeof d!=='object'||Array.isArray(d)||!fields[kind]||Object.keys(d).some(k=>!fields[kind].includes(k))||!id(d.id)||!id(d.campaignId))return false;
  if(kind==='campaignRoster')return d.id==='campaign-roster'&&id(d.sessionId)&&digest(d.campaignRevision)&&validRosterMembers(d.members)&&JSON.stringify(d.members.map(p=>p.actorId))===JSON.stringify(d.members.map(p=>p.actorId).sort())&&d.setup&&Object.keys(d.setup).sort().join(',')==='interactionId,principal,snapshotHash,sourceRef,sourceRevision'&&Object.values(d.setup).every(id)&&digest(d.setup.snapshotHash);
  if(kind==='allyRoster')return [d.sceneId,d.actorId,d.ownerUserId,d.interactionId,d.channelId].every(id)&&/^[a-f0-9]{64}$/.test(d.frameHash)&&ids(d.actorRefs)&&!d.actorRefs.includes(d.actorId);
  if(kind==='perception')return id(d.sceneId)&&id(d.actorRevision)&&id(d.auditoryZone)&&['present','absent'].includes(d.presence)&&typeof d.canHear==='boolean'&&typeof d.canSpeak==='boolean';
  if(kind==='message')return id(d.userId)&&id(d.channelId)&&typeof d.deleted==='boolean'&&typeof d.text==='string'&&d.text.length<=16000&&(d.origin===undefined||['discord_message','discord_component'].includes(d.origin));
  if(kind==='channel')return id(d.sceneId)&&['party','private'].includes(d.kind)&&typeof d.permissionsVerified==='boolean'&&ids(d.recipientIds)&&ids(d.writerIds)&&(d.ownerUserId==null||id(d.ownerUserId));
  if(kind==='session')return (d.partyChannelId===undefined||id(d.partyChannelId))&&['active','ended'].includes(d.status)&&(d.title===undefined||typeof d.title==='string'&&d.title.length<=256)&&(d.assembly===undefined||SESSION_ASSEMBLIES.includes(d.assembly))&&(d.setup===undefined||d.setup&&Object.keys(d.setup).sort().join(',')==='interactionId,principal,snapshotHash,sourceRef,sourceRevision'&&Object.values(d.setup).every(id)&&/^[a-f0-9]{64}$/.test(d.setup.snapshotHash));
  if(kind==='scene')return id(d.sessionId)&&['active','closed'].includes(d.status)&&Array.isArray(d.participants)&&d.participants.length<=256&&d.participants.every(p=>p&&Object.keys(p).sort().join(',')==='actorId,presence,userId'&&id(p.actorId)&&id(p.userId)&&['present','late','guest','absent'].includes(p.presence))&&new Set(d.participants.map(p=>p.actorId)).size===d.participants.length;
  return id(d.sceneId)&&['active','closed'].includes(d.status)&&['pc','npc'].includes(d.kind)&&[null,undefined,'owner','proxy'].includes(d.controlRole)
    &&[d.ownerUserId,d.controllerUserId,d.delegationRef].every(v=>v==null||id(v))&&(d.proxyAuthorized===undefined||typeof d.proxyAuthorized==='boolean')&&(d.name===undefined||id(d.name))&&(d.worldIdentityRef===undefined||d.kind==='npc'&&id(d.worldIdentityRef));
}
/** Native source snapshots only. No gameplay state or AI-callable mutation API.
 * check must validate the originating transport/admin evidence inside the transaction.
 */
export function openSceneStore(filename=':memory:',{onCommitted,checkEffect=null}={}){
  if(onCommitted!==undefined&&typeof onCommitted!=='function')throw new TypeError('Native post-commit callback required');
  const db=new DatabaseSync(filename);
  try{
    if(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().some(r=>!['vk2_scene_heads','vk2_scene_history','vk2_scene_receipts'].includes(r.name)))throw new Error('Dedicated scene database required');
    db.exec(`PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS vk2_scene_heads(campaign TEXT,kind TEXT,id TEXT,revision INTEGER,PRIMARY KEY(campaign,kind,id));
      CREATE TABLE IF NOT EXISTS vk2_scene_history(campaign TEXT,kind TEXT,id TEXT,revision INTEGER,data TEXT NOT NULL,source TEXT NOT NULL,PRIMARY KEY(campaign,kind,id,revision));
      CREATE TABLE IF NOT EXISTS vk2_scene_receipts(campaign TEXT,source TEXT,data TEXT NOT NULL,PRIMARY KEY(campaign,source));`);
  }catch(e){db.close();throw e;}
  function read(kind,campaign,id){return decode(db.prepare('SELECT r.data FROM vk2_scene_history r JOIN vk2_scene_heads h USING(campaign,kind,id,revision) WHERE r.campaign=? AND r.kind=? AND r.id=?').get(campaign,kind,id));}
  function commitSnapshot(input,{check}){
    if(typeof check!=='function'||!input||Object.keys(input).sort().join(',')!=='campaignId,principal,records,sourceRef'||![input.campaignId,input.principal,input.sourceRef].every(id)
      ||!Array.isArray(input.records)||!input.records.length||input.records.length>256)throw new Error('Bounded authenticated native snapshot required');
    const snapshot=JSON.parse(JSON.stringify(input)),fingerprint=hash(snapshot),seen=new Set();
    for(const item of snapshot.records){
      if(!item||Object.keys(item).sort().join(',')!=='data,expectedRevision,kind'||!valid(item.kind,item.data)||item.data.campaignId!==snapshot.campaignId
        ||item.kind==='campaignRoster'&&item.expectedRevision!==null||item.expectedRevision!==null&&(!Number.isSafeInteger(item.expectedRevision)||item.expectedRevision<1))throw new Error('Closed native scene record required');
      const identity=`${item.kind}:${item.data.id}`;if(seen.has(identity))throw new Error('Duplicate snapshot record');seen.add(identity);
    }
    db.exec('BEGIN IMMEDIATE');try{
      checkEffect?.();check();checkEffect?.();const old=decode(db.prepare('SELECT data FROM vk2_scene_receipts WHERE campaign=? AND source=?').get(snapshot.campaignId,snapshot.sourceRef));
      if(old){if(old.fingerprint!==fingerprint)throw new Error('Native source replay conflict');check();checkEffect?.();db.exec('COMMIT');return old;}
      const records=[];
      for(const {kind,data,expectedRevision} of snapshot.records){
        const current=read(kind,snapshot.campaignId,data.id);
        if(kind==='perception'){const actor=read('actor',snapshot.campaignId,data.id);if(!actor||actor.controlRevision!==data.actorRevision||actor.sceneId!==data.sceneId||actor.status!=='active')throw new Error('Current native perception actor frame required');}
        if((current?Number(current.revision):null)!==expectedRevision)throw new Error('Native scene revision conflict');
        const revision=(expectedRevision??0)+1,row={...data,revision:String(revision),...(kind==='actor'?{controlRevision:String(revision)}:{})};
        if(kind==='scene'){
          row.authorityRevision=current&&current.status===data.status&&current.sessionId===data.sessionId?current.authorityRevision??current.revision:String(revision);
          row.participantRevisions=Object.fromEntries(data.participants.map(p=>{const before=current?.participants.find(v=>v.actorId===p.actorId);const unchanged=before&&before.userId===p.userId&&before.presence===p.presence;return [p.actorId,unchanged?current.participantRevisions?.[p.actorId]??current.revision:String(revision)];}));
        }
        db.prepare('INSERT INTO vk2_scene_history VALUES(?,?,?,?,?,?)').run(snapshot.campaignId,kind,data.id,revision,JSON.stringify(row),snapshot.sourceRef);
        db.prepare('INSERT INTO vk2_scene_heads VALUES(?,?,?,?) ON CONFLICT(campaign,kind,id) DO UPDATE SET revision=excluded.revision').run(snapshot.campaignId,kind,data.id,revision);
        records.push({kind,id:data.id,revision});
      }
      const receipt={sourceRef:snapshot.sourceRef,campaignId:snapshot.campaignId,principal:snapshot.principal,fingerprint,status:'recorded',records};
      db.prepare('INSERT INTO vk2_scene_receipts VALUES(?,?,?)').run(snapshot.campaignId,snapshot.sourceRef,JSON.stringify(receipt));check();checkEffect?.();db.exec('COMMIT');
      if(onCommitted)try{const result=onCommitted(structuredClone(receipt));if(result&&typeof result.then==='function')Promise.resolve(result).catch(()=>{});}catch{}return receipt;
    }catch(e){db.exec('ROLLBACK');throw e;}
  }
  // The fixed campaign record is committed with the authenticated session
  // creation snapshot; verify the original receipt, not a current roster count.
  function readCampaignRoster(c){
    const record=read('campaignRoster',c,'campaign-roster');if(!record)return null;
    const {revision,...data}=record,source='session-start:'+data.setup?.sourceRef;
    if(revision!=='1'||data.campaignId!==c||!valid('campaignRoster',data))throw Error('Exact immutable campaign roster record required');
    const receipt=decode(db.prepare('SELECT data FROM vk2_scene_receipts WHERE campaign=? AND source=?').get(c,source));
    if(receipt?.campaignId!==c||receipt.sourceRef!==source||receipt.principal!==data.setup.principal||receipt.status!=='recorded'||!Array.isArray(receipt.records)||![3,4].includes(receipt.records.length))throw Error('Exact campaign roster setup receipt required');
    const kinds=receipt.records.map(r=>r.kind).sort().join(',');if(!['campaignRoster,scene,session','campaignRoster,channel,scene,session'].includes(kinds))throw Error('Exact campaign roster setup records required');
    const records=receipt.records.map(r=>{
      if(r.revision!==1||!id(r.id))throw Error('Exact initial setup revision required');
      const row=db.prepare('SELECT data,source FROM vk2_scene_history WHERE campaign=? AND kind=? AND id=? AND revision=1').get(c,r.kind,r.id);
      if(row?.source!==source)throw Error('Exact campaign roster source history required');
      const {revision,authorityRevision,participantRevisions,...d}=JSON.parse(row.data);
      if(revision!=='1'||d.id!==r.id||d.campaignId!==c||!valid(r.kind,d))throw Error('Exact campaign roster snapshot required');
      return {kind:r.kind,data:d,expectedRevision:null};
    });
    const session=records.find(r=>r.kind==='session').data,scene=records.find(r=>r.kind==='scene').data,initial=records.find(r=>r.kind==='campaignRoster').data;
    if(session.id!==data.sessionId||scene.id!==data.sessionId+':opening'||scene.sessionId!==session.id||session.status!=='active'||scene.status!=='active'||scene.participants.length||hash(session.setup)!==hash(data.setup)||hash(initial)!==hash(data)||(session.partyChannelId!==undefined&&!records.some(r=>r.kind==='channel'&&r.data.id===session.partyChannelId&&r.data.sceneId===scene.id&&r.data.kind==='party')||hash({title:session.title,assembly:session.assembly,campaignRoster:data.members.map(p=>p.actorId),...(session.partyChannelId?{partyChannelId:session.partyChannelId}:{})})!==data.setup.snapshotHash)||hash({campaignId:c,principal:receipt.principal,sourceRef:source,records})!==receipt.fingerprint)throw Error('Exact reviewed campaign roster ancestry required');
    return {record:data,receiptHash:hash(receipt)};
  }
  const readers=Object.freeze({readAllyRoster:(c,id)=>read('allyRoster',c,id),readPerception:(c,id)=>read('perception',c,id),readMessage:(c,id)=>read('message',c,id),readChannel:(c,id)=>read('channel',c,id),readScene:(c,id)=>read('scene',c,id),readSession:(c,id)=>read('session',c,id),readActor:(c,id)=>read('actor',c,id)});
  // Veiled City WEIGHTED_LORE_FRAMEWORK sections 4-5 and legacy Director
  // simulation.js commitNpcDirector: count a completed scene cycle, never
  // attendance, creation of a closed snapshot, wall time or a fixed round.
  function readCompletedSceneCycles(c){
    const rows=db.prepare("SELECT h.data,h.source,p.data prior,p.source priorSource FROM vk2_scene_history h JOIN vk2_scene_history p ON p.campaign=h.campaign AND p.kind=h.kind AND p.id=h.id AND p.revision=h.revision-1 WHERE h.campaign=? AND h.kind='scene' AND json_extract(p.data,'$.status')='active' AND json_extract(h.data,'$.status')='closed' ORDER BY h.rowid LIMIT 4097").all(c);
    if(rows.length>4096)throw Error('Native completed scene history requires curation');
    const exactReceipt=(r,source)=>{
      const v=decode(db.prepare('SELECT data FROM vk2_scene_receipts WHERE campaign=? AND source=?').get(c,source));
      if(!v||v.campaignId!==c||v.sourceRef!==source||v.status!=='recorded'||!v.records.some(a=>a.kind==='scene'&&a.id===r.id&&String(a.revision)===r.revision))throw Error('Exact committed scene cycle required');
      return v;
    };
    return rows.map(({data,source,prior,priorSource})=>{
      const row=JSON.parse(data),previous=JSON.parse(prior);
      if(row.campaignId!==c||previous.campaignId!==c||row.id!==previous.id||row.sessionId!==previous.sessionId||row.authorityRevision!==row.revision||Number(row.revision)!==Number(previous.revision)+1)throw Error('Exact active-to-closed scene cycle required');
      const receipt=exactReceipt(row,source),origin=exactReceipt(previous,priorSource);
      return {kind:'scene',id:'scene-cycle:'+hash([c,row.id,previous.authorityRevision??previous.revision]),campaignId:c,sceneId:row.id,receiptHash:hash([receipt,origin,row,previous])};
    });
  }
  const store=Object.freeze({readers,commitSnapshot,readCampaignRoster,readCompletedSceneCycles,readReceipt:(c,ref)=>decode(db.prepare('SELECT data FROM vk2_scene_receipts WHERE campaign=? AND source=?').get(c,ref)),worldIdentityRows(campaign){
    const rows=db.prepare("SELECT r.kind,r.data FROM vk2_scene_history r JOIN vk2_scene_heads h USING(campaign,kind,id,revision) WHERE r.campaign=? AND r.kind IN ('actor','scene') ORDER BY r.kind,r.id LIMIT 16385").all(campaign);
    if(rows.length>16384)throw new Error('Complete native identity scope requires curation');
    return rows.map(r=>({kind:r.kind,data:decode(r)}));
  },sceneNpcRefs(campaign,scene){const rows=db.prepare("SELECT r.id FROM vk2_scene_history r JOIN vk2_scene_heads h USING(campaign,kind,id,revision) WHERE r.campaign=? AND r.kind='actor' AND json_extract(r.data,'$.sceneId')=? AND json_extract(r.data,'$.kind')='npc' AND json_extract(r.data,'$.status')='active' ORDER BY r.id LIMIT 257").all(campaign,scene);if(rows.length>256)throw new Error('Native NPC scene roster requires curation');return rows.map(r=>r.id);},activeSessions:campaign=>db.prepare("SELECT r.data FROM vk2_scene_history r JOIN vk2_scene_heads h USING(campaign,kind,id,revision) WHERE r.campaign=? AND r.kind='session' AND json_extract(r.data,'$.status')='active'").all(campaign).map(decode),activeScenes:(campaign,sessionId)=>db.prepare("SELECT r.data FROM vk2_scene_history r JOIN vk2_scene_heads h USING(campaign,kind,id,revision) WHERE r.campaign=? AND r.kind='scene' AND json_extract(r.data,'$.sessionId')=? AND json_extract(r.data,'$.status')='active'").all(campaign,sessionId).map(decode),sessionScenes:(campaign,sessionId)=>db.prepare("SELECT r.data FROM vk2_scene_history r JOIN vk2_scene_heads h USING(campaign,kind,id,revision) WHERE r.campaign=? AND r.kind='scene' AND json_extract(r.data,'$.sessionId')=?").all(campaign,sessionId).map(decode),scenePartyChannel:(campaign,sceneId)=>{const rows=db.prepare("SELECT r.data FROM vk2_scene_history r JOIN vk2_scene_heads h USING(campaign,kind,id,revision) WHERE r.campaign=? AND r.kind='channel' AND json_extract(r.data,'$.sceneId')=? AND json_extract(r.data,'$.kind')='party' LIMIT 2").all(campaign,sceneId).map(decode);return rows.length===1&&rows[0].permissionsVerified===true?rows[0]:null;},ownerPrivateChannel:(campaign,sceneId,ownerUserId)=>{const rows=db.prepare("SELECT r.data FROM vk2_scene_history r JOIN vk2_scene_heads h USING(campaign,kind,id,revision) WHERE r.campaign=? AND r.kind='channel' AND json_extract(r.data,'$.sceneId')=? AND json_extract(r.data,'$.kind')='private' AND json_extract(r.data,'$.ownerUserId')=?").all(campaign,sceneId,ownerUserId).map(decode);return rows.length===1&&rows[0].permissionsVerified===true?rows[0]:null;},history:(campaign,kind,id)=>db.prepare('SELECT data,source FROM vk2_scene_history WHERE campaign=? AND kind=? AND id=? ORDER BY revision').all(campaign,kind,id).map(r=>({record:decode(r),sourceRef:r.source})),close:()=>db.close()});
  currentSceneStores.add(store);return store;
}
