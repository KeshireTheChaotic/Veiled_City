import {createHash} from 'node:crypto';
import {createNativeActionDispatcher} from './native-action-dispatcher.js';
import {R3_FAMILIES,validateR3Factories} from './rules/r3-family-contracts.js';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const port=(services,path)=>path.split('.').reduce((value,key)=>value&&Object.hasOwn(value,key)?value[key]:undefined,services);
/** Native composition only. Missing families are never advertised as actions.
 * Factories are application code, not model/user payloads or state patches.
 * Readiness describes wiring; it never grants execution or closes an R3 gate. */
export function createR3Scaffold({sourceAuthority,services,baseActions,factories={},targetingAuthority=null}){
 validateR3Factories(factories);
 if(typeof sourceAuthority?.revalidate!=='function'||typeof services?.actionStore?.read!=='function'||typeof services?.actorReaders?.readActor!=='function'||!baseActions)throw new TypeError('Native R3 source, store, actor readers and existing action authority required');
 services=Object.freeze({...services});
 const selected=Object.entries(factories),registered=new Set(selected.map(([id])=>id)),registrations=[];
 // Check every dependency before invoking any factory.
 for(const [id]of selected){const row=R3_FAMILIES.find(row=>row.id===id);if(row.ports.some(path=>typeof port(services,path)!=='function'))throw new Error('Native family dependencies unavailable: '+id);}
 for(const [id,build]of selected){
  const binding=build(Object.freeze({...services,sourceAuthority}));
  if(!binding||Object.keys(binding).sort().join(',')!=='authority,receiptPrefix'||typeof binding.receiptPrefix!=='string'||!binding.receiptPrefix)throw new TypeError('Native family authority and private receipt namespace required: '+id);
  if(typeof binding.authority?.describe!=='function')throw new TypeError('Versioned native family authority required');
  const rules=binding.authority.describe();
  if(!Array.isArray(rules)||!rules.length)throw new Error('Unimplemented families must remain unregistered');
  for(const rule of rules)if(!/^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/.test(rule.kind))throw new Error('Generic mechanic operation kind required; content identities are rule data');
  registrations.push(binding);
 }
 // Read-only perception is not an executable family or readiness grant.
 if(targetingAuthority!==null){
  if(typeof targetingAuthority.targets!=='function'||typeof targetingAuthority.inspect!=='function'||typeof targetingAuthority.describe!=='function'||targetingAuthority.describe().length!==0)throw new Error('Read-only native targeting authority required');
  registrations.push({authority:targetingAuthority,receiptPrefix:'target:'});
 }
 const actions=registrations.length?Object.freeze({...baseActions,...createNativeActionDispatcher({sourceAuthority,authorities:[{authority:baseActions},...registrations]})}):baseActions;
 function readiness(){return {stage:'scaffolding',phaseClosed:false,executionGrant:false,families:R3_FAMILIES.map(row=>({id:row.id,role:row.role,registered:registered.has(row.id),availablePorts:row.ports.filter(path=>typeof port(services,path)==='function'),missingPorts:row.ports.filter(path=>typeof port(services,path)!=='function'),remaining:[...row.remaining],qualification:'pending'}))};}
 function inspectAction(source,input){
  if(!input||Object.keys(input).join(',')!=='action_ref'||typeof input.action_ref!=='string'||!input.action_ref||input.action_ref.length>256)throw new Error('Existing native action reference required');
  const inspect=()=>{
   if(sourceAuthority.revalidate(source)!==true||source.recipients?.length!==1||source.recipients[0]!==source.principal)throw new Error('Current private owner source required');
   const action=services.actionStore.read(source.campaign,input.action_ref);
   if(!action||action.campaignId!==source.campaign||action.sceneId!==source.scene||action.sourceRef!==source.id||action.sourceRevision!==source.revision||action.ownerUserId!==source.principal||!source.actors.includes(action.actorId))throw new Error('Exact current owned action source required');
   const actor=services.actorReaders.readActor(source.campaign,action.actorId);
   if(actor?.id!==action.actorId||actor.campaignId!==source.campaign||actor.sceneId!==source.scene||actor.kind!=='pc'||actor.status!=='active'||actor.ownerUserId!==source.principal||actor.controllerUserId!==source.principal||actor.controlRole!=='owner')throw new Error('Current native PC owner required');
   return {action,actor};
  };
  const captured=inspect();if(hash(inspect())!==hash(captured))throw new Error('Action source changed during readiness inspection');
  return Object.freeze({action_ref:captured.action.id,state:captured.action.status,revision:captured.action.revision,completion_controller_registered:registered.has('action_resolution'),completion_authority:false,effects_committed:false});
 }
 return Object.freeze({actions,readiness,inspectAction});
}
