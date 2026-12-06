import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
import {existsSync,mkdirSync,readdirSync,lstatSync,statSync} from 'node:fs';
import {resolve,join} from 'node:path';
const hash=value=>createHash('sha256').update(value).digest('hex');
export const nativeStoreNames=Object.freeze(['campaign.sqlite','actions.sqlite','cost-prompts.sqlite','decisions.sqlite','interactions.sqlite','knowledge.sqlite','recall.sqlite','prompts.sqlite','scenes.sqlite','sources.sqlite','turns.sqlite','private-hooks.sqlite','feature-adjudications.sqlite']);
const stores=nativeStoreNames;
export const requiredNativeStoreNames=Object.freeze(['campaign.sqlite','actions.sqlite','cost-prompts.sqlite','decisions.sqlite','interactions.sqlite','prompts.sqlite','scenes.sqlite','sources.sqlite']);
const completeCore=rows=>requiredNativeStoreNames.every(name=>rows.some(r=>r.name===name));
const STATE='runtime.sqlite',FORMAT='veilkeeper2-native-v2';
function storeSnapshot(directory){
  const rows=stores.filter(name=>existsSync(join(directory,name))).map(name=>{
    const file=join(directory,name),stat=statSync(file,{bigint:true});if(!stat.isFile()||stat.ino===0n)throw new Error('Stable native store identity required');
    const db=new DatabaseSync(file,{readOnly:true});try{const schema=db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all();return {name,device:stat.dev.toString(),inode:stat.ino.toString(),schemaHash:hash(JSON.stringify([schema,db.prepare('PRAGMA user_version').get().user_version,db.prepare('PRAGMA application_id').get().application_id]))};}finally{db.close();}
  });
  if(new Set(rows.map(r=>r.device+':'+r.inode)).size!==rows.length)throw Error('Distinct native store file identities required');return rows;
}
function entries(directory){
  for(const name of readdirSync(directory)){
    const valid=[STATE,...stores].includes(name)||[STATE,...stores].some(base=>['-journal','-wal','-shm'].some(suffix=>name===base+suffix));
    if(!valid||lstatSync(join(directory,name)).isSymbolicLink()||!lstatSync(join(directory,name)).isFile())throw new Error('Unknown native directory content requires review');
  }
}
/** Startup boundary only. No campaign import, state repair, gameplay capability or source backfill.
 * SQLite owns the process-lifetime lock, including release after a crash. Only the
 * current format is admitted; missing/foreign stores are not replaced with empty state.
 */
export function prepareRuntimeDirectory({directory,guildId,resume=false,restoreSnapshotHash}){
  if(restoreSnapshotHash!==undefined&&(resume||typeof restoreSnapshotHash!=='string'||!/^[a-f0-9]{64}$/.test(restoreSnapshotHash)))throw new Error('Fresh explicit offline restoration hash required');
  if(typeof directory!=='string'||!directory||!/^\d{5,25}$/.test(guildId??''))throw Error('Exact native directory and guild required');
  const target=resolve(directory),source={kind:'current_native_campaign',store:'campaign.sqlite'};
  if(existsSync(target)&&(!lstatSync(target).isDirectory()||lstatSync(target).isSymbolicLink()))throw Error('Regular native runtime directory required');
  if(existsSync(target)&&readdirSync(target).length&&!resume)throw new Error('Native stores need a new or empty directory, or explicit VK2_RESUME=1');
  mkdirSync(target,{recursive:true});entries(target);
  if(resume&&!existsSync(join(target,STATE)))throw new Error('Native runtime manifest is missing');
  const mutex=new DatabaseSync(join(target,STATE));let manifest,closed=false;
  function save(value){mutex.prepare("INSERT OR REPLACE INTO vk2_runtime_manifest VALUES('runtime',?)").run(JSON.stringify(value));mutex.exec('COMMIT; BEGIN EXCLUSIVE');}
  try{
    mutex.exec('PRAGMA busy_timeout=0; PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE');
    if(mutex.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().some(t=>t.name!=='vk2_runtime_manifest'))throw new Error('Dedicated native runtime manifest required');
    if(resume){
      const row=mutex.prepare("SELECT data FROM vk2_runtime_manifest WHERE id='runtime'").get();if(!row)throw new Error('Native runtime manifest requires review');manifest=JSON.parse(row.data);
      if(manifest.format!==FORMAT||typeof manifest.runId!=='string'||manifest.guildId!==guildId||JSON.stringify(manifest.source)!==JSON.stringify(source)||!Array.isArray(manifest.stores)||!['initializing','ready'].includes(manifest.phase))throw new Error('Current native manifest source, guild or version mismatch');
      if(manifest.restorationPending)throw new Error('Incomplete offline restoration requires review; native startup is held');
      const actual=storeSnapshot(target);
      if(manifest.phase==='initializing'&&actual.length||manifest.phase==='ready'&&!completeCore(actual)||manifest.phase==='ready'&&manifest.stores.some(expected=>!actual.some(current=>JSON.stringify(current)===JSON.stringify(expected)))||actual.some(current=>!manifest.stores.some(expected=>expected.name===current.name)))throw new Error('Native store identity/schema changed');
    }else{
      mutex.exec('CREATE TABLE vk2_runtime_manifest(id TEXT PRIMARY KEY,data TEXT NOT NULL)');
      manifest={format:FORMAT,runId:randomUUID(),guildId,source,phase:'initializing',stores:[],...(restoreSnapshotHash?{restorationPending:{snapshotHash:restoreSnapshotHash}}:{})};save(manifest);
    }
  }catch(error){try{mutex.exec('ROLLBACK');}catch{}mutex.close();throw error;}
  return Object.freeze({directory:target,get runId(){return manifest.runId;},inspectManifest(){
    if(closed)throw new Error('Runtime directory closed');entries(target);
    if(JSON.stringify(storeSnapshot(target))!==JSON.stringify(manifest.stores))throw new Error('Runtime snapshot store identity/schema changed');return structuredClone(manifest);
  },adoptOfflineSnapshot(original,{snapshotHash}){
    if(closed||resume||manifest.phase!=='initializing'||manifest.stores.length||manifest.restorationPending?.snapshotHash!==snapshotHash||!original||original.restorationPending||original.format!==FORMAT||original.phase!=='ready'||original.guildId!==guildId||typeof original.runId!=='string'||!original.runId||!Array.isArray(original.stores)||typeof snapshotHash!=='string'||!/^[a-f0-9]{64}$/.test(snapshotHash))throw new Error('Fresh reviewed offline snapshot restoration required');
    if(JSON.stringify(original.source)!==JSON.stringify(source))throw new Error('Exact current native snapshot source required');
    entries(target);const actual=storeSnapshot(target);
    if(!completeCore(actual)||actual.length!==original.stores.length||new Set(original.stores.map(s=>s.name)).size!==original.stores.length||actual.some(s=>!original.stores.some(old=>old.name===s.name&&old.schemaHash===s.schemaHash)))throw new Error('Restored native schema/file set does not match the snapshot');
    manifest={...structuredClone(original),source,stores:actual,restoration:{snapshotHash,previousRunId:original.runId,previousRestoration:original.restoration??null}};save(manifest);return structuredClone(manifest);
  },seal(){
    if(closed)throw new Error('Runtime directory closed');
    entries(target);const actual=storeSnapshot(target);
    if(!completeCore(actual))throw Error('Complete current native core stores required');
    if(manifest.stores.some(expected=>!actual.some(current=>JSON.stringify(current)===JSON.stringify(expected))))throw new Error('Native startup changed an existing store schema or identity');
    manifest={...manifest,phase:'ready',stores:actual};save(manifest);
  },close(){if(closed)return;closed=true;try{mutex.exec('ROLLBACK');}finally{mutex.close();}}});
}
