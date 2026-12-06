// Current native source store. Permanent sheet and campaign policy only;
// all scene control, resource settlement, knowledge and receipts stay with
// their existing native owners. SRD 2.0 pp.4-8,49-53,72,84 and
// content/PLAYER/CHARACTER_CREATION.md; MULTIPLAYER_GM_RULES.md sections 1,4,6.
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {existsSync,lstatSync,readFileSync} from 'node:fs';
import {normalizeEntityKey} from '../kernel/entity-key.js';
import {containsIdentityName} from './world-identity-scope.js';
import {CLASS_DOMAINS,CUSTOM_DOMAINS,TRAITS,normalizeClassName} from '../character-system.js';
import {createCharacterCreationRules} from '../frameworks/daggerheart/character-creation-rules.js';
import {nativeResourcePlan} from './rules/native-resource-plan.js';
import {goldHandfuls} from './rules/gold-wallet.js';
import {createDomainCardCatalog} from './rules/domain-card-catalog.js';
import {playerCharacterProjection} from './character-packages.js';
import {passiveSpellcastTraitSource} from './rules/feature-roll-source.js';
import {armorProfile,armorStats} from './rules/srd-armor-profiles.js';
import {inventoryExchangeCatalog,printedWeaponFeatureDeclarationsMatch} from './rules/inventory-catalog.js';
import {weaponStaticAttributes} from './rules/weapon-static-attributes.js';
import {startingCharacterTerms,validateStartingInventory} from './starting-character-terms.js';

const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=256;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,keys)=>object(v)&&Object.keys(v).sort().join(',')===keys;
const schemaVersion=1;
const nativeRepositories=new WeakSet();
export const isCurrentNativeCampaignRepository=value=>nativeRepositories.has(value);
// Authored setting sources. Identity reservation is not actor registration,
// disclosure, NPC knowledge, canon promotion or a mechanical grant.
const factionSource='content/GM_PRIVATE/FACTIONS/factions.json';
const authoredIdentitySources=Object.freeze([
 ['faction',factionSource],
 ['npc','content/GM_PRIVATE/NPCS/npcs.json'],
 ['location','content/GM_PRIVATE/LOCATIONS/locations.json']
]);
function authoredCatalog(kind,path){
 const text=readFileSync(new URL('../../../'+path,import.meta.url),'utf8');
 if(Buffer.byteLength(text,'utf8')>2_000_000)throw Error('Bounded authored identity source required');
 const rows=JSON.parse(text.replace(/^\uFEFF/,''));
 if(!Array.isArray(rows)||!rows.length||rows.length>256||rows.some(r=>!object(r)||!id(r.name)||!normalizeEntityKey(r.name)))throw Error('Complete authored '+kind+' source required');
 const keys=rows.map(r=>kind+':'+normalizeEntityKey(r.name));
 if(new Set(keys).size!==keys.length)throw Error('Ambiguous authored '+kind+' identity');
 return {kind,path,text,rows,keys,sourceHash:createHash('sha256').update(text,'utf8').digest('hex')};
}
const factionCatalog=()=>authoredCatalog('faction',factionSource);
const identityCatalogs=()=>authoredIdentitySources.map(([kind,path])=>authoredCatalog(kind,path));
const tables=['vk2_campaign_source','vk2_character_source'];
const rules=createCharacterCreationRules({classDomains:CLASS_DOMAINS,customDomains:CUSTOM_DOMAINS,traits:TRAITS,normalizeClassName});
const catalog=createDomainCardCatalog(new URL('../../../content/CARDS/domain_cards.json',import.meta.url));
const fields=new Set('name level class subclass ancestry community domains traits resources experiences domain_cards inventory evasion proficiency thresholds subclass_rank multiclass advancement_state background home person obligation opening_status goals unresolved_incident faction_connections entry_hooks exit_hooks hook_permissions notes aliases nicknames pronouns description'.split(' '));
const textFields=['name','class','subclass','ancestry','community'];
function boundedClone(value){
 const raw=JSON.stringify(value);
 if(typeof raw!=='string'||Buffer.byteLength(raw,'utf8')>2_000_000)throw Error('Bounded native character source required');
 return JSON.parse(raw);
}
// This is a reviewed permanent level-one baseline, NOT an automatic character
// generator or claim of complete build legality. The existing administrative
// bootstrap separately verifies current ownership and native resource setup.
export function prepareNativeCharacterSheet(input){
 const d=boundedClone(input);
 if(!object(d)||Object.keys(d).some(k=>!fields.has(k))||hash(playerCharacterProjection(d))!==hash(d)||textFields.some(k=>!id(d[k]))||d.level!==1||d.subclass_rank!==undefined&&d.subclass_rank!=='foundation'||d.multiclass!=null||d.advancement_state!==undefined&&hash(d.advancement_state)!==hash({trait_marks:[],slot_usage:{},history:[]}))throw Error('Closed level-one player-safe sheet required');
 if(!Array.isArray(d.domains)||d.domains.length!==2||new Set(d.domains).size!==2||!rules.validateDomainAccess(d.class,d.domains).ok||normalizeClassName(d.class)!==d.class)throw Error('Exact class domain access required');
 passiveSpellcastTraitSource(d); // Exact class/subclass foundation, including non-Spellcast classes.
 const starting=startingCharacterTerms(d);
 if(!object(d.traits)||Object.keys(d.traits).length!==6||new Set(Object.keys(d.traits).map(k=>k.toLowerCase())).size!==6||Object.values(d.traits).some(v=>!Number.isSafeInteger(v)))throw Error('Exact six starting traits required');
 if(!Array.isArray(d.experiences)||!Array.isArray(d.domain_cards)||d.experiences.length!==2||d.domain_cards.length!==starting.cards)throw Error('Exact starting Experiences and domain loadout required');
 if(d.experiences.some(x=>!exact(x,'modifier,name')||!id(x.name)||![2,3].includes(x.modifier))||new Set(d.experiences.map(x=>x.name.toLowerCase())).size!==2||d.experiences.reduce((sum,x)=>sum+x.modifier,0)!==4+starting.experienceBonus)throw Error('Exact starting Experiences required');
 const cards=catalog.withDomainSnapshot(()=>d.domain_cards.map(x=>{
  if(!exact(x,'active,domain,name')||x.active!==true||!id(x.name)||!d.domains.includes(x.domain))throw Error('Exact active starting domain card required');
  const source=catalog.findRecallCard(x.domain,x.name);
  if(!source||source.level!==1)throw Error('Printed level-one domain card required');
  return {feature:source.feature,sourceHash:source.sourceHash};
 }));
 if(new Set(cards.map(x=>x.feature)).size!==starting.cards)throw Error('Distinct starting cards required');
 const r=d.resources;
 if(!exact(r,'armor,gold,hope,hope_max,hp,stress')||r.hope!==2||r.hope_max!==6||r.stress?.max!==starting.stress||r.hp?.max!==starting.hp||r.hp?.current!==0||r.stress?.current!==0||r.armor?.current!==0||d.proficiency!==1||!Number.isSafeInteger(d.evasion)||d.evasion<0||!exact(d.thresholds,'major,severe')||!Number.isSafeInteger(d.thresholds.major)||!Number.isSafeInteger(d.thresholds.severe)||d.thresholds.major<1||d.thresholds.severe<=d.thresholds.major)throw Error('Explicit starting resources and defense terms required');
 for(const pool of [r.hp,r.stress,r.armor])nativeResourcePlan(pool,0);
 if(goldHandfuls(r.gold)!==1)throw Error('Exact fresh starting gold required');
 if(!Array.isArray(d.inventory)||d.inventory.length>256||d.inventory.some(x=>!object(x)||!id(x.id)||!id(x.name)||!id(x.category)||!Number.isSafeInteger(x.quantity)||x.quantity<1)||new Set(d.inventory.map(x=>x.id)).size!==d.inventory.length)throw Error('Distinct owned starting inventory identities required');
 // Source-derived effects must not be smuggled through arbitrary nested
 // sheet fields. Reviewed ordinary equipment data remains documentary;
 // actual activation still uses existing source catalog checks.
 const scan=value=>{if(!value||typeof value!=='object')return;for(const [k,v] of Object.entries(value)){if(/^native/i.test(k)||['equipment_effects','death_state','stored_inventory','stored_gold','gm_private','canon_proposals','sourceRevision','sourceRef'].includes(k))throw Error('Runtime effect or private authority is not a starting sheet');scan(v);}};
 scan(d);
 const inventorySources=validateStartingInventory(d.inventory);
 // SRD pp. 5,55-74: reuse the existing printed equipment sources and
 // calculators. No content-specific execution or inferred equipment grant.
 const equipped=d.inventory.filter(x=>x.equipped===true);
 if(equipped.some(x=>!['weapon','armor'].includes(x.category)||x.active===false||x.quantity!==1||x.attachment!==undefined))throw Error('Exact starting equipped item required');
 const armor=equipped.filter(x=>x.category==='armor'),weapons=equipped.filter(x=>x.category==='weapon');
 const profile=armor.length===1&&armorProfile(armor[0]);
 if(!profile||profile.tier!==1)throw Error('Exact Tier 1 starting Armor required');
 for(const item of weapons){
  const source=inventoryExchangeCatalog(item.name);
  if(!source||source.category!=='weapon'||source.tier!==1||['category','tier','weapon_slot','hands','trait','range','damage_die','damage_modifier','damage_type'].some(k=>item[k]!==source[k])||!printedWeaponFeatureDeclarationsMatch(item,source))throw Error('Exact Tier 1 starting weapon source required');
 }
 const primary=weapons.filter(x=>x.weapon_slot==='primary'),secondary=weapons.filter(x=>x.weapon_slot==='secondary');
 if(primary.length!==1||secondary.length>1||weapons.length!==primary.length+secondary.length||primary[0].hands===2&&secondary.length||primary[0].hands===1&&(secondary.length!==1||secondary[0].hands!==1))throw Error('Exact legal starting weapon loadout required');
 const mods=weaponStaticAttributes(d.inventory,d.level),baseTraits=Object.fromEntries(Object.entries(d.traits).map(([k,v])=>{const trait=TRAITS.find(x=>x.toLowerCase()===k.toLowerCase());return [k,v-(profile.traits?.[trait]??0)-(mods.traits[trait]??0)];}));
 if(!rules.validateTraitSpread(baseTraits).ok)throw Error('Exact starting trait spread before equipment adjustments required');
 const defense=armorStats(profile,d.level,d);
 if(d.evasion!==starting.evasion+profile.evasion+mods.evasion||defense.thresholds.major!==d.thresholds.major||defense.thresholds.severe!==d.thresholds.severe||defense.slots!==r.armor.max)throw Error('Exact starting Armor thresholds and slots required');
 return Object.freeze({sheet:d,sheetHash:hash(d),cards,startingSources:{rules:starting.sources,inventory:inventorySources}});
}
const readJson=row=>row?JSON.parse(row.data):null;
const validAdmissionInteraction=v=>exact(v,'bindingHash,id')&&id(v.id)&&/^[a-f0-9]{64}$/.test(v.bindingHash);
const admissionFingerprint=r=>hash([r.campaignId,r.actorId,r.ownerUserId,r.principal,r.sourceRef,r.sourceRevision,r.sheetHash,r.cardSources,r.startingSources,...(r.interaction?[r.interaction]:[])]);
const configValid=c=>exact(c,'campaignId,gmRoleId,veilExposure')&&id(c.campaignId)&&(c.gmRoleId===null||id(c.gmRoleId))&&Number.isSafeInteger(c.veilExposure)&&c.veilExposure>=0&&c.veilExposure<=6;
export function openNativeCampaignRepository(filename,{campaignId}={}){
 if(typeof filename!=='string'||!filename||!id(campaignId))throw TypeError('Explicit native campaign source file and guild required');
 if(filename!==':memory:'&&existsSync(filename)&&!lstatSync(filename).isFile())throw Error('Dedicated native campaign file required');
 const db=new DatabaseSync(filename);let closed=false,reading=false;
 try{
  db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; BEGIN IMMEDIATE');
  const names=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(r=>r.name);
  const version=db.prepare('PRAGMA user_version').get().user_version;
  if(!names.length&&version===0){
   db.exec(`CREATE TABLE vk2_campaign_source(campaign TEXT PRIMARY KEY NOT NULL,data TEXT NOT NULL);
    CREATE TABLE vk2_character_source(campaign TEXT NOT NULL,id TEXT PRIMARY KEY NOT NULL,owner TEXT NOT NULL,source TEXT NOT NULL,data TEXT NOT NULL,UNIQUE(campaign,source),FOREIGN KEY(campaign) REFERENCES vk2_campaign_source(campaign)); PRAGMA user_version=1`);
  }else if(version!==schemaVersion||JSON.stringify(names)!==JSON.stringify(tables))throw Error('Current native campaign source schema required');
  if(db.prepare('SELECT 1 FROM vk2_campaign_source WHERE campaign<>? LIMIT 1').get(campaignId)||db.prepare('SELECT 1 FROM vk2_character_source WHERE campaign<>? LIMIT 1').get(campaignId))throw Error('Foreign native campaign source');
  db.exec('COMMIT');
 }catch(error){try{db.exec('ROLLBACK');}catch{}db.close();throw error;}
 const scope=c=>{if(closed||c!==campaignId)throw Error('Current native campaign scope required');};
 const currentConfig=()=>{const row=readJson(db.prepare('SELECT data FROM vk2_campaign_source WHERE campaign=?').get(campaignId));if(row&&(!configValid(row.config)||row.config.campaignId!==campaignId||row.fingerprint!==hash(row.config)))throw Error('Native campaign source integrity required');return row;};
 const synchronous=fn=>{const result=fn();if(result&&typeof result.then==='function'){Promise.resolve(result).catch(()=>{});throw Error('Synchronous native source authority required');}return result;};
 function transaction(check,body){
  if(closed||reading||typeof check!=='function')throw Error('Current authenticated native source transaction required');
  db.exec('BEGIN IMMEDIATE');
  try{synchronous(check);const value=body();synchronous(check);db.exec('COMMIT');return structuredClone(value);}catch(error){db.exec('ROLLBACK');throw error;}
 }
 function initializeCampaign(input,{check}={}){
  const config=boundedClone(input);if(!configValid(config)||config.campaignId!==campaignId)throw Error('Exact native campaign configuration required');
  const receipt={config,fingerprint:hash(config)};
  return transaction(check,()=>{const prior=currentConfig();if(prior){if(hash(prior)!==hash(receipt))throw Error('Existing native campaign configuration conflict');return prior;}db.prepare('INSERT INTO vk2_campaign_source VALUES(?,?)').run(campaignId,JSON.stringify(receipt));return receipt;});
 }
 function getCampaign(c){scope(c);const row=currentConfig();return row?{guild_id:c,gm_role_id:row.config.gmRoleId,veil_exposure:row.config.veilExposure,revision:row.fingerprint}:null;}
 function verify(row){
  if(!row)return null;
  const v=readJson(row),r=v.receipt,s=v.sheet,expected='pc:'+hash([campaignId,row.source]);
  if(row.campaign!==campaignId||row.id!==expected||!(exact(r,'actorId,campaignId,cardSources,fingerprint,kind,ownerUserId,principal,sheetHash,sourceRef,sourceRevision,startingSources')||exact(r,'actorId,campaignId,cardSources,fingerprint,interaction,kind,ownerUserId,principal,sheetHash,sourceRef,sourceRevision,startingSources')&&validAdmissionInteraction(r.interaction))||!id(row.owner)||r.kind!=='native_character_sheet_admission'||r.campaignId!==campaignId||r.actorId!==row.id||r.ownerUserId!==row.owner||r.sourceRef!==row.source||r.sheetHash!==hash(s)||r.fingerprint!==admissionFingerprint(r)||!id(r.principal)||!id(r.sourceRevision))throw Error('Exact native permanent sheet receipt required');
  return {id:row.id,guild_id:campaignId,owner_user_id:row.owner,name:s.name,status:'active',is_guest:0,data:s,revision:r.fingerprint};
 }
 function getCharacter(actor){if(closed||!id(actor))throw Error('Native character identity required');return verify(db.prepare('SELECT * FROM vk2_character_source WHERE campaign=? AND id=?').get(campaignId,actor));}
 // Read only a committed sheet with exact original transport ancestry.
 function readAdmissionForInteraction(c,interactionId,bindingHash){
  scope(c);if(!validAdmissionInteraction({id:interactionId,bindingHash}))throw Error('Exact admission interaction required');
  const rows=db.prepare("SELECT * FROM vk2_character_source WHERE campaign=? AND json_extract(data,'$.receipt.interaction.id')=? LIMIT 2").all(c,interactionId);
  if(!rows.length)return null;
  if(rows.length!==1)throw Error('Ambiguous native admission interaction');
  verify(rows[0]);const receipt=readJson(rows[0]).receipt;
  if(receipt.interaction.bindingHash!==bindingHash)throw Error('Admission interaction binding changed');
  return receipt;
 }
 function readRows(sql,...args){const rows=db.prepare(sql+' LIMIT 257').all(campaignId,...args);if(rows.length>256)throw Error('Complete native character window requires curation');return rows.map(verify);}
 function listCharacters(c,owner,{includeClosed=true}={}){scope(c);if(!id(owner)||typeof includeClosed!=='boolean')throw Error('Exact native character owner required');return readRows('SELECT * FROM vk2_character_source WHERE campaign=? AND owner=? ORDER BY id',owner);}
 function listCampaignPartyCharacters(c){scope(c);return readRows('SELECT * FROM vk2_character_source WHERE campaign=? ORDER BY id');}
 function findExportCharacter(c,query){scope(c);if(!id(query))throw Error('Exact native character export selection required');const rows=listCampaignPartyCharacters(c).filter(v=>v.id===query||v.name===query);if(rows.length>1)throw Error('Ambiguous native character export selection');return rows[0]??null;}
 // The caller is an authenticated setup boundary, not an AI-callable tool.
 // Bind the exact owner and sheet to the already reviewed declaration. The
 // review callback is re-read on both transaction edges; never accept review
 // fields from the uploaded JSON. A committed source cannot be edited.
 function admitReviewedCharacter(input,{check,readReview}={}){
  const declaration=boundedClone(input);
  if(!(exact(declaration,'campaignId,ownerUserId,principal,sheet,sourceRef,sourceRevision')||exact(declaration,'campaignId,interaction,ownerUserId,principal,sheet,sourceRef,sourceRevision')&&validAdmissionInteraction(declaration.interaction))||declaration.campaignId!==campaignId||![declaration.ownerUserId,declaration.principal,declaration.sourceRef,declaration.sourceRevision].every(id)||typeof readReview!=='function'||typeof check!=='function')throw Error('Authenticated native sheet declaration required');
  const {sheet,sheetHash,cards,startingSources}=prepareNativeCharacterSheet(declaration.sheet),{ownerUserId,principal,sourceRef,sourceRevision}=declaration,actorId='pc:'+hash([campaignId,sourceRef]);
  const interaction=declaration.interaction?{interaction:declaration.interaction}:{};
  const review={campaignId,ownerUserId,principal,sourceRef,sourceRevision,sheetHash,...interaction};
  const receipt={kind:'native_character_sheet_admission',campaignId,actorId,ownerUserId,principal,sourceRef,sourceRevision,sheetHash,cardSources:cards,startingSources,...interaction};receipt.fingerprint=admissionFingerprint(receipt);
  const guard=()=>{synchronous(check);if(hash(synchronous(readReview))!==hash(review)||hash(prepareNativeCharacterSheet(sheet))!==hash({sheet,sheetHash,cards,startingSources}))throw Error('Native sheet review or source changed');};
  return transaction(guard,()=>{
   if(!currentConfig())throw Error('Native campaign configuration required before sheet admission');
   const old=db.prepare('SELECT * FROM vk2_character_source WHERE campaign=? AND source=?').get(campaignId,sourceRef);
   if(old){verify(old);if(hash(readJson(old))!==hash({sheet,receipt}))throw Error('Native sheet source replay conflict');return receipt;}
   if(declaration.interaction&&db.prepare("SELECT 1 FROM vk2_character_source WHERE campaign=? AND json_extract(data,'$.receipt.interaction.id')=?").get(campaignId,declaration.interaction.id))throw Error('Native admission interaction already bound');
   db.prepare('INSERT INTO vk2_character_source VALUES(?,?,?,?,?)').run(campaignId,actorId,ownerUserId,sourceRef,JSON.stringify({sheet,receipt}));
   return receipt;
  });
 }
 function withValidationSnapshot(inspect){
  if(closed||reading||typeof inspect!=='function'||/Async|Generator/.test(inspect.constructor?.name??''))throw Error('Synchronous native validation snapshot required');
  db.exec('BEGIN');reading=true;
  try{const result=structuredClone(synchronous(inspect));db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}finally{reading=false;}
 }
 // Weighted Lore sections 4,7-9: use existing authored identity, not a
 // second canon writer. Expose only the exact public-facing source excerpt
 // to the private world author, never wants, secrets or cognition.
 function readAuthoredIdentity(c,ref){
  scope(c);if(!id(ref))throw Error('Exact authored identity reference required');
  const found=identityCatalogs().flatMap(s=>s.keys.flatMap((key,i)=>key===ref&&s.kind!=='faction'?[{s,row:s.rows[i]}]:[]));
  if(found.length!==1)throw Error('Exact authored NPC or location required');
  const {s,row}=found[0];
  if(typeof row.public!=='string'||!row.public.trim()||row.public.length>8000)throw Error('Bounded authored identity description required');
  return {ref,type:s.kind,name:row.name,description:row.public,sourcePath:s.path,sourceHash:s.sourceHash,entryHash:hash(row)};
 }
 function readWorldIdentityReservations(c){
  scope(c);const rows=listCampaignPartyCharacters(c).flatMap(v=>[v.name,...(Array.isArray(v.data.aliases)?v.data.aliases:[]),...(Array.isArray(v.data.nicknames)?v.data.nicknames:[])].map(name=>({kind:'pc',key:v.id,name})));
  for(const source of identityCatalogs())rows.push(...source.rows.map((r,i)=>({kind:source.kind,key:source.keys[i],name:r.name})));
  if(rows.length>16384||rows.some(r=>!id(r.name)))throw Error('Complete structured native identity source required');
  return rows;
 }
 function hasProtectedWorldName(c,name){scope(c);if(!id(name))throw Error('Exact protected name required');return identityCatalogs().some(source=>containsIdentityName(source.text,name));}
 function readWorldPressureTracks(c){
  scope(c);const {rows,keys,sourceHash}=factionCatalog();
  return rows.flatMap((r,i)=>{
   if(!Array.isArray(r.clock)||r.clock.length<2)return [];
   if(r.clock.length>64||r.clock.some(v=>typeof v!=='string'||!v.trim()||v.length>512))throw Error('Bounded authored pressure stages required');
   return [{key:keys[i],name:r.name,stages:r.clock,initial:0,sourcePath:factionSource,sourceHash,entryKey:String(i)}];
  });
 }
 const repository=Object.freeze({initializeCampaign,getCampaign,admitReviewedCharacter,readAdmissionForInteraction,getCharacter,listCharacters,listCampaignPartyCharacters,findExportCharacter,withValidationSnapshot,readWorldIdentityReservations,readAuthoredIdentity,hasProtectedWorldName,readWorldPressureTracks,close(){if(closed)return;if(reading)throw Error('Native validation snapshot in progress');closed=true;db.close();}});
 nativeRepositories.add(repository);return repository;
}
