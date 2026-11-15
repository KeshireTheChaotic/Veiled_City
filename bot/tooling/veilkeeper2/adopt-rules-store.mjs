import {pathToFileURL} from 'node:url';
import {previewRulesStoreAdoption,adoptRulesStore,rollbackRulesStore} from '../../src/v2/rules/rules-store-adoption.js';
/** Offline native administration only; never registered with the AI kernel. */
export function runRulesAdoption(args){
 const values={},flags=new Set();
 for(let i=0;i<args.length;i++){
  const key=args[i];
  if(['--apply','--rollback','--offline'].includes(key)){if(flags.has(key))throw new Error('Duplicate migration flag');flags.add(key);}
  else if(['--db','--backup','--receipt','--expected'].includes(key)&&args[i+1]&&!args[i+1].startsWith('--')){if(Object.hasOwn(values,key))throw new Error('Duplicate migration parameter');values[key]=args[++i];}
  else throw new Error('Unknown or incomplete migration argument: '+key);
 }
 if(!values['--db']||flags.has('--apply')&&flags.has('--rollback'))throw new Error('One existing --db and at most one mutation mode required');
 if((flags.has('--apply')||flags.has('--rollback'))&&!flags.has('--offline'))throw new Error('Stop the application and explicitly select --offline before schema changes');
 if(flags.has('--apply'))return adoptRulesStore(values['--db'],{backupPath:values['--backup'],receiptPath:values['--receipt'],expectedFingerprint:values['--expected']});
 if(flags.has('--rollback'))return rollbackRulesStore(values['--db'],{receiptPath:values['--receipt']});
 return previewRulesStoreAdoption(values['--db']);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{console.log(JSON.stringify(runRulesAdoption(process.argv.slice(2)),null,2));}catch(error){console.error(error.code??error.message);process.exitCode=1;}
}
