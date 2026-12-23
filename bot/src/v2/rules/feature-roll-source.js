// Rule reference (native audit):
// SRD 2.0 p. 8: domain loadout, vault, usage
// p. 48: Spellcast Rolls
// pp. 52-53: condition, duration and spending. Veiled City content/CARDS/DOMAINS/HEX.md: Jinx
// CARDS/DOMAIN_ACCESS.md. Only source-pinned implemented effects are supported.
/** Read-only feature roll identity. This grants no activation, payment, dice or effect. */
import {createHash} from 'node:crypto';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail=code=>new Error(code);
const SRD='https://www.daggerheart.com/wp-content/uploads/2026/08/DH_SRD_2_2026_08_25.pdf';
const VERSION='2.0 (2026-08-25)';
// Reviewed packaged rule evidence. Content hash pins the entire card; offsets are evidence only.
const spellcastSources=new Map([
  ["domain:veil:sanctuary-line",{"sourceHash":"9b406072edaeb46af70a9fe2fac797175431fa2199153fb4e15fc90522def0a3","start":44,"end":65}],
  ["domain:hex:salt-circle",{"sourceHash":"523511c474ca6ee7fefe27ac62f5b0f9d4bac657d8aa04be8aafbae65aef9597","start":50,"end":71}],
  ["domain:hex:sympathetic-thread",{"sourceHash":"06e95ae2435b8edb75436fd97688cf0d945daa0765a66c644d2b19b8ce6752ee","start":71,"end":92}],
  ["domain:hex:jinx",{"sourceHash":"237ac94aa6cbf6d23f72e954fdc0c958947d33dca427664295985b2a1b2829bd","start":0,"end":21}],
  ["domain:hex:pin-the-shadow",{"sourceHash":"2f4a0e20f4e571b81d2b22209ea12acb5214f13a601c4afbd956fec183eb7e98","start":0,"end":21}],
  ["domain:hex:countercurse",{"sourceHash":"a342b1e1826c204a075666619213eafa33b67786f48815ade131cbf099d75d41","start":32,"end":53}],
  ["domain:hex:mirror-the-malice",{"sourceHash":"2901535d58c0b0d32c329554094ece3d9158df9613d95c3c8b391800e8a31925","start":78,"end":99}],
  ["domain:hex:binding-clause",{"sourceHash":"78f21885d49f2dccbd0adeff47e11023c943a45cfc2684647618a1ab2f383336","start":71,"end":92}],
  ["domain:hex:break-the-working",{"sourceHash":"e99dfd6a8d729273d8e76af8de6e738f550bc9a19fa549b985a08e587578d7ad","start":0,"end":21}],
  ["domain:hex:circle-without-door",{"sourceHash":"f7f5c71efd25795482b87cc90032e54bfdafe5483f77585d952af89581a847e9","start":0,"end":21}],
  ["domain:hex:sever-the-name",{"sourceHash":"7cd59ac044945642a6cd868c85e1023605e43f5c91535759eeb46f65c8059395","start":20,"end":41}],
  ["domain:hex:doom-mark",{"sourceHash":"2c205436ba064dc735daa3f0a1862b05e2bef2b5e49f65b4144e762d2f8585e2","start":17,"end":38}],
  ["domain:hex:rewrite-the-bargain",{"sourceHash":"691b09b991ce557ae3a80594e1572a0f48a6361e5dbe440284b34a403b76c3a7","start":101,"end":122}],
  ["domain:hex:word-of-unmaking",{"sourceHash":"e32a0103db1324396254675bc706c144d786fccd60ddcf7d73d7873d95edb2b8","start":136,"end":157}],
  ["domain:signal:ghost-in-the-machine",{"sourceHash":"0e31221746147619d5ea6985133c61b45377e4379da9deade53edf9737073f69","start":45,"end":66}],
  ["domain:signal:dead-zone",{"sourceHash":"60d3a37119b6e0d5e2a7880e20370acb017594f1eaf962396990ddc9850b5f85","start":0,"end":21}],
  ["domain:signal:static-arc",{"sourceHash":"0949bc46932ea31fca8734203848d0c69e3132e662a8c9a419b81e8f689826f0","start":0,"end":21}],
  ["domain:signal:backdoor",{"sourceHash":"3a35b831ce0957c2ea021cac908713f1707714a5660878b06aad2139b25ccb0c","start":0,"end":21}],
  ["domain:signal:infrastructure-spirit",{"sourceHash":"884b34ad7373b8dd4a7beafd6ad2af5756512727ed603f4b3b4c0171dd5bd6c3","start":76,"end":97}],
  ["domain:signal:hard-reset",{"sourceHash":"bb2c63aefe496353bacc017457855fb401bbb39a4e9203c1598fa9c624c2c82e","start":0,"end":21}],
  ["domain:signal:blackout",{"sourceHash":"0bcb83e1acdf3efa4be57509ca8c90652669ed37fc5f53b89759adf2765a9422","start":15,"end":36}],
  ["domain:signal:machine-possession",{"sourceHash":"9a2665797e4a7e68451f59fb38dc58f5da63d6f1230103a55a2ee2a8354bf666","start":0,"end":21}],
  ["domain:signal:quantum-alibi",{"sourceHash":"53860de76f4331a2498545ee23c8fe888f7b6bd7e03c0690da575da70db990ed","start":99,"end":120}],
  ["domain:signal:kill-switch",{"sourceHash":"945d665286509f060206befe4b4991b6911227b819740882dc5b39b757923c3e","start":20,"end":41}],
  ["domain:veil:borrowed-face",{"sourceHash":"3559139a376a9251b9cd4f2368217d0c16fb18e52cf206ba8516d2e5241096bd","start":0,"end":21}],
  ["domain:veil:blind-spot",{"sourceHash":"bdb0eb0da8edccceeb6d2a3a892bc13895866108f18a8050fbeefd0359ed0d76","start":0,"end":21}],
  ["domain:veil:missing-minute",{"sourceHash":"a68fd9e7df8dc757a93b15ca31016d19b91ea073f9e91f9b9cdebcfeb8992c9b","start":34,"end":55}],
  ["domain:veil:door-between",{"sourceHash":"3d42bd898b55924466d0530ada2868158dfeddc791de4a58cda67a9d537a6276","start":86,"end":107}],
  ["domain:veil:seal-the-threshold",{"sourceHash":"254eb71b4b973ea0d6b7985fa0c8154cf97698e366d713d943b0ff6bfbd1685d","start":0,"end":21}],
  ["domain:veil:local-rewrite",{"sourceHash":"8f723a1cbdd7dea7b5cbb7b1aa832702f4ce5c2931142b163687c912bb5e59c9","start":129,"end":150}],
  ["domain:veil:veil-sovereign",{"sourceHash":"1708a3030ffeb2a81132bc2857e6de7bbb94833f327d65445f566f1110cfee11","start":0,"end":21}],
  ["domain:pact:call-the-witness",{"sourceHash":"3b2f8bdede8fb5c7f16ae59d1b13a970dc220f2835dca44875f87c4bc327c32c","start":0,"end":21}],
  ["domain:pact:spirit-road",{"sourceHash":"254b61efa49259aaa6770d2823644eda60f40648e841fd450d4d3a711c49e9d0","start":17,"end":38}],
  ["domain:pact:greater-invocation",{"sourceHash":"c7aad3a72e88d7a728759d88d9d8d153963139161432da19d0b597b5f7aacf67","start":170,"end":191}],
  ["domain:pact:shared-fate",{"sourceHash":"2caa6bc08e761f749b72d14789641ac5b9a68c49990b358de4da5f8a014679f6","start":45,"end":66}],
  ["domain:pact:become-the-clause",{"sourceHash":"1dc49ef061348ff8a801796af109a8b353c29112983fdb57db295542496d4a9f","start":20,"end":41}]
]);
// Explicit subclass sources: class alone is insufficient (notably Assassin and Witch).
const subclasses=[
  ['Assassin','Executioners Guild','Agility',8],['Assassin','Poisoners Guild','Knowledge',9],
  ['Bard','Troubadour','Presence',10],['Bard','Wordsmith','Presence',10],
  ['Druid','Warden of the Elements','Instinct',13],['Druid','Warden of Renewal','Instinct',14],
  ['Ranger','Beastbound','Agility',19],['Ranger','Wayfinder','Agility',20],
  ['Rogue','Nightwalker','Finesse',22],['Rogue','Syndicate','Finesse',22],
  ['Seraph','Divine Wielder','Strength',23],['Seraph','Winged Sentinel','Strength',23],
  ['Sorcerer','Elemental Origin','Instinct',24],['Sorcerer','Primal Origin','Instinct',24],
  ['Warlock','Pact of the Endless','Presence',26],['Warlock','Pact of the Wrathful','Presence',26],
  ['Witch','Hedge','Knowledge',28],['Witch','Moon','Instinct',29],
  ['Wizard','School of Knowledge','Knowledge',30],['Wizard','School of War','Knowledge',30]
];
const normalize=s=>typeof s==='string'?s.trim().toLowerCase():'';

/** Source lookup only; the owner/native roll workflow still owns trait selection and use. */
// SRD pp. 11-13, 19-20, 28-29: these foundations have no Spellcast trait.
// SRD pp. 48,54: the passive trait is the primary subclass's trait, or the
// multiclass foundation if that is the only Spellcast source. Choosing between
// two different Spellcast traits is expressly for a Spellcast Roll (p. 54).
const nonSpellcastSubclasses=new Map([['brawler',['juggernaut','martial artist']],['guardian',['stalwart','vengeance']],['warrior',['call of the brave','call of the slayer']]]);
export function passiveSpellcastTraitSource(data){
 const hasNone=role=>nonSpellcastSubclasses.get(normalize(role?.class))?.includes(normalize(role?.subclass))===true;
 if(!hasNone(data))return spellcastTraitSource(data);
 if(!data.multiclass)return null;
 return hasNone(data.multiclass)?null:spellcastTraitSource(data,{slot:'multiclass'});
}
export function spellcastTraitSource(data,{slot='base'}={}){
  if(!['base','multiclass'].includes(slot))throw fail('spellcast_subclass_slot');
  const role=slot==='base'?data:data?.multiclass,
    source=subclasses.find(([cls,sub])=>normalize(cls)===normalize(role?.class)&&normalize(sub)===normalize(role?.subclass));
  if(!source)throw fail('spellcast_subclass_source_unavailable');
  return Object.freeze({slot,class:source[0],subclass:source[1],trait:source[2],authority:'RAW',version:VERSION,source_ref:`${SRD}#page=${source[3]+1}`});
}

/** Qualify a current packaged domain card and its explicit roll clause, never a sheet's prose claims. */
export function featureRollSource(library,pc,input){
  if(!input||Object.keys(input).sort().join()!=='feature,slot,source_hash'||typeof input.feature!=='string'
    ||typeof library?.findDomainCard!=='function')throw fail('feature_roll_source_locators');
  if(!Array.isArray(pc?.data?.domain_cards)||!Array.isArray(pc.data.domains))throw fail('feature_roll_current_owned_source');
  let source;
  try{source=library.findDomainCard(input.feature);}catch{throw fail('feature_roll_source_unavailable');}
  const card=source?.card,owned=pc.data.domain_cards.filter(c=>c&&typeof c==='object'&&c.name===card?.name&&c.active===true);
  if(!source||source.feature!==input.feature||hash(card)!==source.source_hash||source.source_hash!==input.source_hash
    ||owned.length!==1||!Array.isArray(pc.data.domains)||!pc.data.domains.some(d=>normalize(d)===normalize(source.domain))
    ||!Number.isSafeInteger(pc.data.level)||!Number.isSafeInteger(card.level)||card.level>pc.data.level
    ||typeof card.text!=='string')throw fail('feature_roll_current_owned_source');
  const evidence=spellcastSources.get(source.feature);
  if(!evidence||evidence.sourceHash!==source.source_hash)throw fail('feature_roll_explicit_spellcast_source_unavailable');
  const subclass=spellcastTraitSource(pc.data,{slot:input.slot}),clause=card.text.slice(evidence.start,evidence.end),data={version:1,classification:'spellcast',
    feature:source.feature,source_ref:source.source_ref,source_hash:source.source_hash,subclass,trait:subclass.trait,
    clause:{start:evidence.start,end:evidence.end,hash:hash(clause)},
    execution_authorized:false,authority:'Roll identity only. Native source/owner/trigger/cost/effect gates remain required.'};
  return Object.freeze({...data,identity_hash:hash(data)});
}
