// Rule reference (native audit):
// SRD 2.0 p. 53: Blaze of Glory, Avoid Death, Risk It All
// p. 50: final HP. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md section 9: owner-private choice and lifecycle.
import {hopeCap} from './pc-resources.js';
import {ownedItemEffect} from './owned-item-effects.js';
import {armorRiskHopeSpend} from './srd-armor-profiles.js';
/** Pinned native death eligibility; feature-specific mappings remain required. */
export function assertDeathEligibility(snapshot,move){
  const data=snapshot.data,r=data?.resources;
  if(!Number.isSafeInteger(r?.hp?.max)||r.hp.max<1||r.hp.max>12||r.hp.current!==r.hp.max||!Number.isSafeInteger(r.stress?.current)||!Number.isSafeInteger(r.stress?.max)||r.stress.max<1||r.stress.current<0||r.stress.current>r.stress.max||!Number.isSafeInteger(data.level)||data.level<1||data.level>10||hopeCap(data)<1||!Number.isSafeInteger(r.hope)||r.hope<0||r.hope>hopeCap(data))throw new Error('Verified final HP, Stress, level and Hope slots required before native death dice');
  // SRD p. 76: validate the carried scar modifier before death entropy.
  if(move==='avoid_death')ownedItemEffect(data,'scar_roll');
  // SRD p. 78: qualify the owned Hope Die modifier before entropy.
  if(move==='risk_it_all'){
    ownedItemEffect(data,'risk_hope_die');
    // SRD p. 74: qualify the actual equipped source, not an arbitrary named feature.
    const armor=armorRiskHopeSpend(data);
    if([...(data.features||[]),...(data.domain_cards||[]),...(data.transformations||[]),data.transformation,...(data.inventory||[])].some(v=>v&&(typeof v==='string'||v.active!==false&&v.equipped!==false)&&(typeof v==='string'?v:v.name)==='Hallowed Heroplate'&&(!armor||!data.inventory?.includes(v)||v.id!==armor.itemId)))throw Error('Owned death feature requires a supported native mapping/review before dice');
    // SRD p. 78: only inventory establishes the owned item; a same-name
    // unsupported feature elsewhere on the sheet is not an item grant.
    if([...(data.features||[]),...(data.domain_cards||[]),...(data.transformations||[]),data.transformation].some(v=>v&&(typeof v==='string'||v.active!==false&&v.equipped!==false)&&(typeof v==='string'?v:v.name)==='Reliquary of the Sightless Saint'))throw Error('Owned death feature requires a supported native mapping/review before dice');
  }
  const sources=[...(data.inventory||[]),...(data.domain_cards||[]),...(data.features||[]),...(data.transformations||[]),data.transformation].filter(v=>v&&(typeof v==='string'||v.active!==false&&v.equipped!==false));
  const special=new Set(['Won’t Stay Dead',"Won't Stay Dead",'Reanimated']);
  if(sources.some(v=>typeof v==='object'&&v.death_move||move==='risk_it_all'&&special.has(typeof v==='string'?v:v.name)))throw new Error('Owned death feature requires a supported native mapping/review before dice');
}
