// Rule reference (native audit):
// Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 2, 6, 7: control, attendance, knowledge and resource authority
// ENGINE/PERSISTENCE_SCHEMA.md: Save rule and Never cross the firewall. Infrastructure delegates specific mechanics
// no independent SRD rule asserted.
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {openSync,closeSync,writeFileSync,readFileSync,fsyncSync,existsSync,realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {ACTION_BASE_SCHEMA,ACTION_RULES_SCHEMA,actionTableSql} from './action-schema.js';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fileHash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const fail=code=>Object.assign(new Error(code),{code});
const normalized=sql=>sql.replace(/IF\s+NOT\s+EXISTS/gi,'').replace(/\s+/g,'').toLowerCase();
const base=Object.keys(ACTION_BASE_SCHEMA),rules=Object.keys(ACTION_RULES_SCHEMA);
const versions={native7:base,native9:[...base,...rules.slice(0,2)],native12:[...base,...rules]};
function snapshot(db){
 const objects=db.prepare("SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all();
 const names=objects.map(row=>row.name),version=Object.keys(versions).find(key=>JSON.stringify([...versions[key]].sort())===JSON.stringify(names));
 if(!version||objects.some(row=>row.type!=='table'||normalized(row.sql)!==normalized(actionTableSql(row.name))))throw fail('NATIVE_RULES_SCHEMA_UNRECOGNIZED');
 const tables=Object.fromEntries(names.map(name=>{const rows=db.prepare(`SELECT * FROM ${name} ORDER BY rowid`).all();return [name,{rows:rows.length,contentHash:hash(rows),schema:normalized(actionTableSql(name))}];}));
 const metadata={userVersion:db.prepare('PRAGMA user_version').get().user_version,applicationId:db.prepare('PRAGMA application_id').get().application_id};
 return {version,tables,metadata,fingerprint:hash({tables,metadata})};
}
function openExisting(filename,readOnly){
 if(typeof filename!=='string'||!filename||filename===':memory:'||!existsSync(filename))throw fail('EXISTING_NATIVE_DATABASE_REQUIRED');
 const db=new DatabaseSync(filename,{readOnly});db.exec('PRAGMA busy_timeout=5000');return db;
}
function consistentSnapshot(db){db.exec('BEGIN');try{return snapshot(db);}finally{db.exec('ROLLBACK');}}
export function inspectRulesStore(filename){const db=openExisting(filename,true);try{return consistentSnapshot(db);}finally{db.close();}}
export function previewRulesStoreAdoption(filename){
 const before=inspectRulesStore(filename);
 return {status:before.version==='native12'?'already_adopted':'preview',before,addTables:rules.filter(name=>!Object.hasOwn(before.tables,name)),writes:false,fearInitialization:'No new campaign balances are inferred or initialized'};
}
function outputPath(path,databasePath){
 if(typeof path!=='string'||!path||resolve(path).toLowerCase()===databasePath.toLowerCase())throw fail('DISTINCT_NEW_NATIVE_BACKUP_AND_RECEIPT_PATHS_REQUIRED');
 return resolve(path);
}
function newFile(path,content){const fd=openSync(path,'wx');try{if(content!==undefined)writeFileSync(fd,content);fsyncSync(fd);}finally{closeSync(fd);}}
/** Offline schema-only adoption. The app never calls this automatically.
 * A consistent backup and fsynced immutable receipt precede schema commit.
 * A failed/crashed attempt may leave artifacts, retained as recovery evidence. */
export function adoptRulesStore(filename,{backupPath,receiptPath,expectedFingerprint,check=()=>{}}={}){
 const databasePath=realpathSync(filename),backup=outputPath(backupPath,databasePath),receiptFile=outputPath(receiptPath,databasePath);
 if(backup.toLowerCase()===receiptFile.toLowerCase()||typeof check!=='function'||!/^[a-f0-9]{64}$/.test(expectedFingerprint??'')||existsSync(backup)||existsSync(receiptFile))throw fail('NEW_BACKUP_RECEIPT_AND_CURRENT_NATIVE_FINGERPRINT_REQUIRED');
 const db=openExisting(databasePath,false);let inTransaction=false;
 try{
  check();const before=consistentSnapshot(db);
  if(before.fingerprint!==expectedFingerprint)throw fail('NATIVE_RULES_SOURCE_CHANGED');
  if(before.version==='native12')throw fail('NATIVE_RULES_ALREADY_ADOPTED');
  newFile(backup);db.prepare('VACUUM main INTO ?').run(backup);
  if(inspectRulesStore(backup).fingerprint!==before.fingerprint)throw fail('NATIVE_RULES_BACKUP_MISMATCH');
  db.exec('BEGIN EXCLUSIVE');inTransaction=true;check();
  if(snapshot(db).fingerprint!==before.fingerprint)throw fail('NATIVE_RULES_SOURCE_CHANGED');
  const addedTables=rules.filter(name=>!Object.hasOwn(before.tables,name));
  for(const name of addedTables)db.exec(actionTableSql(name));
  const after=snapshot(db);check();
  const receipt={kind:'native_rules_schema_adoption',version:1,databasePath,backupPath:backup,backupSha256:fileHash(backup),before,after,addedTables};
  // An intent receipt is valid only when verified against the actual database.
  newFile(receiptFile,JSON.stringify(receipt,null,2)+'\n');check();
  db.exec('COMMIT');inTransaction=false;
  return {status:'adopted',receiptPath:receiptFile,receipt};
 }catch(error){if(inTransaction)db.exec('ROLLBACK');throw error;}finally{db.close();}
}
/** Refuses rollback after ANY native state/schema change, including entropy.
 * No database is overwritten or copied over a newer gameplay state. */
export function rollbackRulesStore(filename,{receiptPath,check=()=>{}}={}){
 if(typeof receiptPath!=='string'||typeof check!=='function')throw fail('NATIVE_ADOPTION_RECEIPT_REQUIRED');
 const receipt=JSON.parse(readFileSync(receiptPath,'utf8')),databasePath=realpathSync(filename);
 if(receipt?.kind!=='native_rules_schema_adoption'||receipt.version!==1||receipt.databasePath!==databasePath||!['native7','native9'].includes(receipt.before?.version)||receipt.after?.version!=='native12'||!existsSync(receipt.backupPath)||fileHash(receipt.backupPath)!==receipt.backupSha256)throw fail('NATIVE_ADOPTION_RECEIPT_OR_BACKUP_CHANGED');
 const backup=inspectRulesStore(receipt.backupPath),expectedAdded=rules.filter(name=>!Object.hasOwn(backup.tables,name));
 if(hash(backup)!==hash(receipt.before)||hash(receipt.addedTables)!==hash(expectedAdded)||receipt.after.fingerprint!==hash({tables:receipt.after.tables,metadata:receipt.after.metadata}))throw fail('NATIVE_ADOPTION_RECEIPT_OR_BACKUP_CHANGED');
 const db=openExisting(databasePath,false);let inTransaction=false;
 try{
  db.exec('BEGIN EXCLUSIVE');inTransaction=true;check();const current=snapshot(db);
  if(current.fingerprint===backup.fingerprint){db.exec('ROLLBACK');inTransaction=false;return {status:'already_rolled_back',state:current};}
  if(current.fingerprint!==receipt.after.fingerprint)throw fail('NATIVE_RULES_CHANGED_AFTER_ADOPTION');
  // Prove the declared post-state is exactly old data plus empty new tables.
  for(const [name,table]of Object.entries(backup.tables))if(hash(current.tables[name])!==hash(table))throw fail('NATIVE_RULES_CHANGED_AFTER_ADOPTION');
  if(expectedAdded.some(name=>current.tables[name].rows!==0))throw fail('NATIVE_RULES_CHANGED_AFTER_ADOPTION');
  for(const name of [...expectedAdded].reverse())db.exec(`DROP TABLE ${name}`);
  const after=snapshot(db);if(after.fingerprint!==backup.fingerprint)throw fail('NATIVE_RULES_ROLLBACK_MISMATCH');check();
  db.exec('COMMIT');inTransaction=false;return {status:'rolled_back',state:after};
 }catch(error){if(inTransaction)db.exec('ROLLBACK');throw error;}finally{db.close();}
}
