import {parentPort,workerData} from 'node:worker_threads';
import {openSceneStore} from '../../../src/v2/scene-store.js';
import {openSourceRegistry} from '../../../src/v2/source-registry.js';
import {openTurnStore} from '../../../src/v2/turn-store.js';
import {createCanonicalActorReaders} from '../../../src/v2/canonical-actor-readers.js';
import {createSourceAuthority} from '../../../src/v2/source-authority.js';
import {createGmSourceAuthority} from '../../../src/v2/gm-source-authority.js';
import {openActionStore} from '../../../src/v2/rules/action-store.js';
import {createDomainCardCatalog} from '../../../src/v2/rules/domain-card-catalog.js';
import {createAdversaryCatalog} from '../../../src/v2/rules/adversary-catalog.js';
import {openLegacyReadOnlyRepository} from '../../../src/v2/legacy-readonly-repository.js';
import {openRollAdjudications} from '../../../src/v2/rules/roll-adjudications.js';
import {createNativeFeatureConditionModifiers} from '../../../src/v2/rules/spellcast-condition-modifiers.js';
import {createRollTermsReader} from '../../../src/v2/rules/roll-terms.js';
import {createOrdinaryRollPreparation} from '../../../src/v2/rules/ordinary-roll-preparation.js';
const d=workerData??JSON.parse(process.argv[2]),opened=[],open=(factory,...args)=>{const s=factory(...args);opened.push(s);return s;};
try{
 const scenes=open(openSceneStore,d.scenes),registry=open(openSourceRegistry,d.registry),turns=open(openTurnStore,d.turns),rules=open(openActionStore,d.rules,{rulesEnabled:true}),canonical=createCanonicalActorReaders({sceneStore:scenes,actionStore:rules,characterRepository:{getCharacter:()=>structuredClone(d.character)}}),sourceAuthority=createSourceAuthority({...canonical.readers,sourceRegistry:registry}),gmSourceAuthority=createGmSourceAuthority({...scenes.readers,sourceRegistry:registry}),catalog=Object.freeze({...createDomainCardCatalog(new URL('../../../../content/CARDS/domain_cards.json',import.meta.url)),...createAdversaryCatalog(new URL('../../../../content/GM_PRIVATE/ADVERSARIES/adversaries.json',import.meta.url))}),conditions=open(openLegacyReadOnlyRepository,d.conditions),adjudications=open(openRollAdjudications,d.adjudications,{catalog,readActorSnapshot:canonical.readActorSnapshot,inspectTarget:(a,ref)=>rules.inspectTarget(sourceAuthority.inspectReference(a.sourceRef,a.sourceRevision),ref,options)}),modifiers=createNativeFeatureConditionModifiers({repository:conditions,catalog,adjudications,sourceAuthority,readActorSnapshot:canonical.readActorSnapshot,actionStore:rules,inspectTarget:(s,ref)=>rules.inspectTarget(s,ref,options)}),termReader=createRollTermsReader({readActorSnapshot:canonical.readActorSnapshot,...modifiers}),preparation=createOrdinaryRollPreparation({sourceAuthority,readActor:canonical.readActor,readAdjudication:adjudications.read,rollStore:rules.rolls,termReader}),options={...canonical.readers,sourceAuthority,gmSourceAuthority,narrativeSourceAuthority:sourceAuthority,narrativeStore:turns,catalog,adjudications,preparation,readActorSnapshot:canonical.readActorSnapshot,check(){}};
 function perform(){let draws=0,result,error;try{rules.inspectFeatureUseBinding('c',d.requestRef,options);const r=rules.rolls.generateOwnerRoll('c',d.requestRef,d.binding,{check(){rules.inspectFeatureUseBinding('c',d.requestRef,options);},rng(){draws++;if(d.crash)process.exit(78);return [8,4][draws-1];}});result={id:r.id,draws};}catch(e){error=e.message;}finally{for(const s of opened.reverse())s.close();}return {result,error,draws};}
 if(parentPort){parentPort.postMessage({ready:true});parentPort.once('message',()=>parentPort.postMessage(perform()));}else{const result=perform();process.stdout.write(JSON.stringify(result));process.exitCode=result.error?1:0;}
}catch(error){for(const s of opened.reverse())try{s.close();}catch{}if(parentPort)parentPort.postMessage({error:error.message});else{process.stderr.write(error.message);process.exitCode=1;}}
