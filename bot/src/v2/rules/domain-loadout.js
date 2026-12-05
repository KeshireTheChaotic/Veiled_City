// SRD 2.0 p. 8: owned domain cards, maximum five in loadout, vault inactive.
// SRD p. 52: freely select loadout at start of a rest. This only changes active
// flags on already acquired cards, never grants a card or authorizes its feature.
import {createHash} from 'node:crypto';
import {domainLoadoutCapacity} from './srd-armor-profiles.js';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const name=x=>typeof x==='string'&&x.trim()===x&&x.length>0&&x.length<=256;
const head=a=>'domain-loadout:'+hash(a);
export function planDomainLoadout(cards,names,capacity=5){
 if(![4,5].includes(capacity)||!Array.isArray(cards)||!Array.isArray(names)||names.length>capacity||names.some(x=>!name(x))||
  new Set(names).size!==names.length||cards.some(c=>!c||typeof c!=='object'||!name(c.name)||
   Object.hasOwn(c,'active')&&typeof c.active!=='boolean')||
  new Set(cards.map(c=>c.name)).size!==cards.length||names.some(n=>!cards.some(c=>c.name===n)))
  throw Error('Choose up to '+(capacity===5?'five':capacity)+' unique already owned domain cards');
 return cards.map(c=>({...c,active:names.includes(c.name)}));
}
// SRD p. 8: outside a rest, mark the recalled card's printed Stress cost.
// Reuse the same receipt-backed projection for rest and owner-confirmed recall.
export function createDomainLoadout({db}){
 const select=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?');
 const set=db.prepare('INSERT OR REPLACE INTO vk3_action_events VALUES(?,?,?)');
 // SRD 2.0 p. 72: Mnemonic refreshes by scene. Read committed recall
 // receipts inside the existing equipment transaction; preview spends nothing.
 const sceneRecallWaiver=db.prepare(`SELECT 1 FROM vk3_action_events WHERE campaign=?
  AND source LIKE 'weapon-swap:%' AND json_extract(data,'$.kind')='native_domain_recall'
  AND json_extract(data,'$.effectsCommitted')=1 AND json_extract(data,'$.actorId')=?
  AND json_extract(data,'$.input.sceneId')=? AND json_type(data,'$.loadouts[0].sceneRecallWaiver')='object' LIMIT 1`);
 const read=(c,k)=>{const r=select.get(c,k);return r?JSON.parse(r.data):null;};
 function project(c,a,u,base){
  const h=read(c,head(a));
  if(!h)return base;
  const r=read(c,h.ref),row=r?.loadouts?.find(v=>v.actorId===a);
  if(!['native_party_rest','native_domain_recall','native_armor_change','native_party_advancement'].includes(r?.kind)||r.effectsCommitted!==true||r.campaignId!==c||
   hash(r)!==h.hash||!row||row.ownerUserId!==u||row.baseHash!==hash(base))
   throw Error('Exact owned domain loadout receipt required');
  return row.after;
 }
 function preview(c,a,u,names,o,capacityOverride=null){
  const sheet=o.readCharacter(a);
  if(sheet?.id!==a||sheet.guild_id!==c||sheet.owner_user_id!==u)throw Error('Current owned domain card inventory required');
  const base=sheet.data?.domain_cards,before=project(c,a,u,base);
  const snapshot=capacityOverride===null?o.readActorSnapshot?.(c,a):null;
  const capacity=capacityOverride??domainLoadoutCapacity(snapshot?.data?.inventory??sheet.data?.inventory,snapshot?.data?.level??sheet.data?.level);
  const after=planDomainLoadout(before,names,capacity);
  return {actorId:a,ownerUserId:u,baseHash:hash(base),before,after};
 }
 // No card metadata supplied by a player or model determines a cost.
 function previewRecall(c,a,u,incoming,outgoing,o){
  const sheet=o.readCharacter(a);
  if(sheet?.id!==a||sheet.guild_id!==c||sheet.owner_user_id!==u)throw Error('Current owned domain card inventory required');
  const data=sheet.data,base=data?.domain_cards,before=project(c,a,u,base);
  if(!Array.isArray(before)||before.some(x=>typeof x?.active!=='boolean')||!Array.isArray(data.domains)||!Number.isSafeInteger(data.level))throw Error('Exact owned domain loadout required');
  const snapshot=o.readActorSnapshot?.(c,a),capacity=domainLoadoutCapacity(snapshot?.data?.inventory??data.inventory,snapshot?.data?.level??data.level);
  const active=before.filter(v=>v.active).map(v=>v.name),card=before.find(v=>v.name===incoming);
  if(!card||card.active!==false||outgoing!==null&&!active.includes(outgoing)||active.length>=capacity&&outgoing===null||active.length>capacity)throw Error('Select a vaulted card and, when full, one active card to vault');
  const norm=x=>typeof x==='string'?x.trim().toLowerCase():'';
  const domains=[...data.domains,...(data.multiclass?.domain?[data.multiclass.domain]:[])].filter((d,i,all)=>all.findIndex(x=>norm(x)===norm(d))===i);
  const sources=domains.filter(d=>!card.domain||norm(card.domain)===norm(d)).map(d=>o.catalog?.findRecallCard(d,incoming)).filter(Boolean);
  if(sources.length!==1)throw Error('Exact source-owned Recall Cost required');
  const source=sources[0],multiclass=norm(source.domain)===norm(data.multiclass?.domain)&&!data.domains.some(d=>norm(d)===norm(source.domain));
  if(source.level>(multiclass?Math.ceil(data.level/2):data.level)||card.level!==undefined&&card.level!==source.level||!Number.isSafeInteger(source.recallCost)||source.recallCost<0)throw Error('Current acquired card level and printed Recall Cost required');
  const loadout=preview(c,a,u,[...active.filter(n=>n!==outgoing),incoming],o);
  return {...loadout,source,incoming,outgoing};
 }
 function settle(receipt){
  for(const row of receipt.loadouts??[]){
   const h={ref:receipt.id,hash:hash(receipt)};
   set.run(receipt.campaignId,head(row.actorId),JSON.stringify(h));
  }
 }
 return {project,preview,previewRecall,settle,sceneRecallWaiverUsed:(c,a,s)=>Boolean(sceneRecallWaiver.get(c,a,s))};
}
