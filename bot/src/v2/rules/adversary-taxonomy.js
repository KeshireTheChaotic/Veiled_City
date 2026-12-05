// Veiled City owner:signal-taxonomy:v1; ADVERSARY_COMPENDIUM.md and
// adversaries.json. Shared, pinned classifications; never infer from a
// player's assertion, a name, or a model's description.
import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const signalProfiles=new Map([
 ['adversary:static-wraith','df4233402bab5e0b353a19ad0fa0b9617e4c9b88c943cd5dc0d4ee9f116f3fc1'],
 ['adversary:choir-relay','8d96b1f9606e8910602b63021d03b23d7e564daf015b062db86ffa66d4e7e364'],
 ['adversary:morrowline-echo','0f13e7907d40b5379c238c4c26f73702acbf8b46c1d476e4ebc7f69cfc58c27f'],
 ['adversary:traffic-saint','7e899508db8331d30664201d226ce4f2ff2c19b7837bab3255a4ce820a358140'],
 ['adversary:choir-junction-intelligence','5c43d1e56113bec4f5aa07f311d79497fe6b5e7e5f8289aabef031ec6c28b85b'],
 ['adversary:morrowline-matured','ac82c9eb16bc13d7294fccf9c8cb6f71796cce992c030a7f77c81c16263bccad'],
 ['adversary:citywide-choir','54e14f252028372412bb36247086bd664f38867b07c3b571cd6d330cec19a4d1'],
 ['adversary:choir-storm-node','633f044799981991e3a3f94078a9484a46a8566a25cc201df7698c1ac4e341af']
]);
// Exact packaged descriptions: River Hound is a water spirit, Thorn-Hound
// of the Green a wolf-like spirit, Old Green Warden an ancient local
// spirit; Wraith Pack consists of the same dead impressions as Static Wraith.
// Ambiguous entities are not automatically classified as spirits.
const spiritProfiles=new Map([
 ['adversary:river-hound','3f7e7cc1ce17c16b7e50d3e1b86822d11f57c60ac97ff49f066df2cae91da9cd'],
 ['adversary:thorn-hound-of-the-green','635605d21fb6678134b9c6c825a216849d8ca4b8ec854ad719ccb1207103e861'],
 ['adversary:old-green-warden','63b0c285b5c94bfb6777b6056f35c692c7b4373a4692fa18cea06bb63d202fa1'],
 ['adversary:wraith-pack','29443b5656d82edc36bc6ab63a9fdc734fa77d985ba59249da5a5027be50ec3c']
]);
export const signalProfileHash=ref=>signalProfiles.get(ref)??null;
export function adversaryTaxonomyProof(npc,profile){
 if(!profile||profile.profileRef!==npc.profileRef||profile.sourceHash!==npc.profileHash||hash(profile.template)!==npc.profileHash||profile.sourceRef!==npc.profileSourceRef)throw Error('Exact adversary taxonomy source required');
 const signal=signalProfileHash(npc.profileRef),spirit=spiritProfiles.get(npc.profileRef);
 if(signal&&signal!==npc.profileHash||spirit&&spirit!==npc.profileHash)throw Error('Adversary taxonomy source changed');
 return {profileRef:npc.profileRef,profileHash:npc.profileHash,signal:!!signal,spirit:!!spirit};
}
