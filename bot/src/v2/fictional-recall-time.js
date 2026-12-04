// Veiled City WEIGHTED_LORE_FRAMEWORK.md sections 4-5,7: decay follows
// fictional time; frameworks/world/simulation.js commitNpcDirector advances
// one tick per round, scene or downtime cycle. SRD 2.0 p. 52 distinguishes
// completed and interrupted rests. Reuse native receipts and recall.advance;
// never turn these ticks into minutes, weeks, rest benefits or faction moves.
import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function createFictionalRecallTime({recallStore,readCompletedCycles,readCompletedSceneCycles=()=>[]}){
 if(typeof readCompletedCycles!=='function'||typeof readCompletedSceneCycles!=='function'||typeof recallStore?.readAdvance!=='function')throw TypeError('Committed fictional cycle readers required');
 function sync(c){
  const readers=[['downtime',readCompletedCycles],['scene',readCompletedSceneCycles]],streams=readers.map(([kind,reader])=>{
   const cycles=reader(c);
   if(!Array.isArray(cycles)||cycles.length>4096||new Set(cycles.map(v=>v.id)).size!==cycles.length||cycles.some(v=>v.campaignId!==c||v.kind!==kind||typeof v.id!=='string'||!v.id||typeof v.sceneId!=='string'||!/^[a-f0-9]{64}$/.test(v.receiptHash)))throw Error('Exact committed fictional cycle history required');
   return {kind,reader,cycles,entries:cycles.map(v=>({ref:'fictional-cycle:'+hash([c,v.kind,v.id]),sourceHash:hash(v)}))};
  });
  // Both stores have an independent ordered receipt history. No cross-store
  // wall-clock ordering is invented during crash reconciliation. The count is
  // a salience clock, and no new causes are admitted until synchronization.
  const indexed=new Set(streams.flatMap(s=>s.entries.map(e=>e.ref)));
  const advances=recallStore.readAdvances(c);
  if(advances.some(v=>v.id.startsWith('fictional-cycle:')&&!indexed.has(v.id)))throw Error('Committed fictional cycle is missing from source history');
  const ticks=new Set();
  for(const {entries} of streams){
   let last=-1,missing=false;
   for(const {ref,sourceHash} of entries){
    const prior=recallStore.readAdvance(c,ref);
    if(!prior){missing=true;continue;}
    if(missing||prior.campaignId!==c||prior.id!==ref||prior.sourceHash!==sourceHash||prior.tick!==prior.expectedTick+1||prior.expectedTick<last||prior.tick>recallStore.readClock(c)||ticks.has(prior.tick))throw Error('Fictional cycle history requires reconciliation');
    ticks.add(prior.tick);last=prior.tick;
   }
  }
  for(const {entries} of streams)for(const {ref,sourceHash} of entries){
   if(recallStore.readAdvance(c,ref))continue;
   const expectedTick=recallStore.readClock(c);
   recallStore.advance({campaignId:c,id:ref,expectedTick,tick:expectedTick+1,sourceHash},{check(){
    if(streams.some(({reader,cycles})=>hash(reader(c))!==hash(cycles)))throw Error('Fictional cycle source changed');
   }});
  }
  return recallStore.readClock(c);
 }
 return Object.freeze({sync});
}
