// Rule reference (native audit):
// SRD 2.0 pp. 47-49: action/reaction roll procedure, Duality, modifiers, Hope/Fear
// pp. 86-90: GM rolls and Difficulty. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 7: owner control and dice integrity.
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {featureRollSource} from './feature-roll-source.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const keys='actorId,campaignId,difficulty,id,modifierRefs,revision,sceneId,sourceRef,sourceRevision,stakes,status,trait';
/** Native adjudicator storage only. Does not approve decisions, roll dice or authorize effects. */
export function openRollAdjudications(filename=':memory:',{catalog=null,readActorSnapshot=null,inspectTarget=null}={}){
 if(inspectTarget!==null&&typeof inspectTarget!=='function')throw new TypeError('Native adjudication target reader required');
 if((catalog!==null||readActorSnapshot!==null||inspectTarget!==null)&&(typeof catalog?.findDomainCard!=='function'||typeof readActorSnapshot!=='function'))throw new TypeError('Complete native Spellcast identity sources required');
 const db=new DatabaseSync(filename);
 let identityColumn;
 try{if(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().some(t=>t.name!=='vk3_roll_adjudications'))throw new Error('Dedicated roll adjudication store required');db.exec('CREATE TABLE IF NOT EXISTS vk3_roll_adjudications(campaign TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(campaign,id))');identityColumn=db.prepare('PRAGMA table_info(vk3_roll_adjudications)').all().some(c=>c.name==='roll_identity');if(catalog&&!identityColumn){db.exec('ALTER TABLE vk3_roll_adjudications ADD COLUMN roll_identity TEXT');identityColumn=true;}}catch(e){db.close();throw e;}
 function read(campaign,ref){const r=db.prepare('SELECT data FROM vk3_roll_adjudications WHERE campaign=? AND id=?').get(campaign,ref);return r?JSON.parse(r.data):null;}
 function targetEntry(a,ref){
  if(!id(ref)||typeof inspectTarget!=='function')throw new Error('Native target reader and reference required');
  const t=inspectTarget(a,ref);
  if(!t||t.targetRef!==ref||t.campaignId!==a.campaignId||t.sceneId!==a.sceneId||t.observerActorId!==a.actorId||![t.targetActorId,t.receiptRef,t.openingRevision].every(id)||!Number.isSafeInteger(t.revision)||t.revision<1)throw new Error('Exact source-owned adjudication target required');
  return {campaignId:t.campaignId,sceneId:t.sceneId,observerActorId:t.observerActorId,targetRef:ref,targetActorId:t.targetActorId,receiptRef:t.receiptRef,revision:t.revision,openingRevision:t.openingRevision};
 }
 function targetShape(a,t){return t&&Object.keys(t).sort().join(',')==='campaignId,observerActorId,openingRevision,receiptRef,revision,sceneId,targetActorId,targetRef'&&t.campaignId===a.campaignId&&t.sceneId===a.sceneId&&t.observerActorId===a.actorId&&[t.targetRef,t.targetActorId,t.receiptRef,t.openingRevision].every(id)&&Number.isSafeInteger(t.revision)&&t.revision>=1;}
 function identityEntry(a,owner,locator,targetRef=null){
  if(!catalog||!readActorSnapshot)throw new Error('Native Spellcast identity sources required');
  const actor=readActorSnapshot(a.campaignId,a.actorId);
  if(!id(owner)||actor?.actorId!==a.actorId||actor.ownerUserId!==owner||actor.status!=='active'||!id(actor.controlRevision))throw new Error('Current native Spellcast owner required');
  const identity=featureRollSource(catalog,{id:actor.actorId,data:actor.data},locator);
  if(identity.trait.toLowerCase()!==a.trait.toLowerCase())throw new Error('Native Spellcast subclass trait required');
  return {entry:{version:targetRef===null?1:2,classification:'spellcast',actorId:a.actorId,ownerUserId:owner,controlRevision:actor.controlRevision,identityHash:identity.identity_hash,binding:{adjudicationHash:hash(a),...structuredClone(locator)},...(targetRef===null?{}:{target:targetEntry(a,targetRef)})},actorHash:hash(actor)};
 }
 function savedIdentity(campaign,ref){if(!identityColumn)return null;const row=db.prepare('SELECT roll_identity FROM vk3_roll_adjudications WHERE campaign=? AND id=?').get(campaign,ref);return row?.roll_identity==null?null:JSON.parse(row.roll_identity);}
 function readRollIdentity(campaign,ref){
  const row=savedIdentity(campaign,ref);if(!row)return null;
  const a=read(campaign,ref);
  const targeted=Object.hasOwn(row,'target');
  if(!a||row.version!==(targeted?2:1)||Object.keys(row).sort().join(',')!==(targeted?'actorId,binding,classification,controlRevision,identityHash,ownerUserId,target,version':'actorId,binding,classification,controlRevision,identityHash,ownerUserId,version')||targeted&&!targetShape(a,row.target)||Object.keys(row.binding??{}).sort().join(',')!=='adjudicationHash,feature,slot,source_hash')throw new Error('Saved native roll identity malformed');
  // Card/trait identity is a separate dependency from target eligibility. Target
  // consumers must use readTargetIdentity; do not repeat private target reads
  // on every ordinary trait/condition inspection inside the dice transaction.
  const {adjudicationHash,...locator}=row.binding,first=identityEntry(a,row.ownerUserId,locator),expected={...first.entry,version:row.version,...(targeted?{target:row.target}:{})};
  if(hash(expected)!==hash(row)||hash(identityEntry(a,row.ownerUserId,locator))!==hash(first))throw new Error('Native reviewed roll identity changed');
  return structuredClone(row.binding);
 }
 function readTargetIdentity(campaign,ref){
  const row=savedIdentity(campaign,ref);if(!row)return null;readRollIdentity(campaign,ref);if(!row.target)return null;
  const a=read(campaign,ref),first=targetEntry(a,row.target.targetRef);
  if(hash(first)!==hash(row.target)||hash(targetEntry(a,row.target.targetRef))!==hash(first)||hash(savedIdentity(campaign,ref))!==hash(row))throw new Error('Native adjudication target identity changed');
  return structuredClone(first);
 }
 function save(source,decision,{check,spellcast=null,targetRef=null}={}){
  const a=structuredClone(decision);
  if(typeof check!=='function'||!source||!a||Object.keys(a).sort().join(',')!==keys||!['id','revision','campaignId','sceneId','actorId','sourceRef','sourceRevision'].every(k=>id(a[k]))||a.status!=='accepted'||a.campaignId!==source.campaign||a.sceneId!==source.scene||a.sourceRef!==source.id||a.sourceRevision!==source.revision||!Array.isArray(source.actors)||!source.actors.includes(a.actorId)||!Number.isSafeInteger(a.difficulty)||a.difficulty<0||typeof a.stakes!=='string'||!a.stakes.trim()||a.stakes.length>16000||typeof a.trait!=='string'||!['agility','strength','finesse','instinct','presence','knowledge'].includes(a.trait.toLowerCase())||!Array.isArray(a.modifierRefs)||a.modifierRefs.length>64||a.modifierRefs.some(r=>!id(r))||new Set(a.modifierRefs).size!==a.modifierRefs.length)throw new Error('Exact native source-bound roll adjudication required');
  if(targetRef!==null&&(spellcast===null||!id(targetRef)))throw new Error('Targeted native Spellcast identity required');
  const fingerprint=hash([source,a,spellcast,targetRef]),identity=spellcast===null?null:identityEntry(a,source.principal,spellcast,targetRef);
  const current=()=>{check();if(hash([source,decision,spellcast,targetRef])!==fingerprint||identity&&hash(identityEntry(a,source.principal,spellcast,targetRef))!==hash(identity))throw new Error('Native adjudication or roll identity changed during persistence');};
  db.exec('BEGIN IMMEDIATE');try{current();const prior=read(a.campaignId,a.id);if(prior&&(hash(prior)!==hash(a)||hash(savedIdentity(a.campaignId,a.id))!==hash(identity?.entry??null)))throw new Error('Immutable native adjudication conflict');if(!prior){if(identity)db.prepare('INSERT INTO vk3_roll_adjudications(campaign,id,data,roll_identity) VALUES(?,?,?,?)').run(a.campaignId,a.id,JSON.stringify(a),JSON.stringify(identity.entry));else db.prepare('INSERT INTO vk3_roll_adjudications(campaign,id,data) VALUES(?,?,?)').run(a.campaignId,a.id,JSON.stringify(a));}current();db.exec('COMMIT');return read(a.campaignId,a.id);}catch(e){db.exec('ROLLBACK');throw e;}
 }
 return Object.freeze({read,readRollIdentity,readTargetIdentity,save,close:()=>db.close()});
}
