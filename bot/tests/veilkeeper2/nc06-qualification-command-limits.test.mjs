import test from 'node:test';
import assert from 'node:assert/strict';
import {buildNativeCommands} from '../../src/v2/command-definitions.js';
import {commandCharacterCount,assertValidCommandSchema} from '../../src/frameworks/discord/command-schema.js';
import {planRestrictedSetupCommand,verifyRestrictedSetupCommandBefore,planRestrictedSetupCommandRollback,verifyRestrictedSetupCommandRollback} from '../../scripts/veilkeeper2/qualification-command-plan.mjs';
const scope={guildId:'10001',applicationId:'10002',commandId:'10003'};
const fixture=()=>({...buildNativeCommands().find(c=>c.name==='vc-gm'),id:scope.commandId,application_id:scope.applicationId,guild_id:scope.guildId,version:'10004',default_member_permissions:'8',name_localizations:{de:'vc-gm'},description_localizations:null});
test('NC6 single-command addition preserves the 25-option limit without evicting an existing subcommand',()=>{
 const c=fixture();
 while(c.options.length<24)c.options.push({type:1,name:'fixture-'+c.options.length,description:'Existing synthetic subcommand'});
 assertValidCommandSchema([c]);
 const original=structuredClone(c),p=planRestrictedSetupCommand(c,scope);
 assert.equal(p.patch.options.length,25);assert.deepEqual(p.patch.options.slice(0,-1),original.options);assert.deepEqual(c,original);
 c.options.push({type:1,name:'fixture-full',description:'Existing synthetic subcommand'});
 assertValidCommandSchema([c]);const full=structuredClone(c);
 assert.throws(()=>planRestrictedSetupCommand(c,scope),/26 options/);assert.deepEqual(c,full);
});
test('NC6 command review accounts for localized nested metadata budget before returning a patch',()=>{
 const c=fixture(),addition=planRestrictedSetupCommand(c,scope).patch.options.at(-1),addedChars=commandCharacterCount(addition);
 // Add unrelated valid subcommands with localized nested string parameters
 // to approach the exact existing aggregate character budget.
 const required=c.options.filter(o=>['register-character','bootstrap-preview','bootstrap-review'].includes(o.name));
 c.options=required;
 for(let i=0;i<12;i++)c.options.push({type:1,name:'fixture-'+i,description:'Existing option',options:[{type:3,name:'value',description:'Existing input',description_localizations:{de:'x'.repeat(100)},choices:Array.from({length:5},(_,j)=>({name:'choice-'+j,value:'y'.repeat(100)}))}]});
 // Trim choices/localizations to a known valid size near the boundary.
 while(commandCharacterCount(c)>8000-addedChars){const last=c.options.at(-1).options[0];if(last.choices.length)last.choices.pop();else c.options.pop();}
 let remainder=8000-commandCharacterCount(c);
 while(remainder>0){
  const sub=c.options.find(o=>o.name.startsWith('fixture-')&&o.description.length<100);
  if(!sub)break;
  const grow=Math.min(remainder,100-sub.description.length);sub.description+='z'.repeat(grow);remainder-=grow;
 }
 assertValidCommandSchema([c]);
 assert.ok(commandCharacterCount(c)+addedChars>8000);
 const before=structuredClone(c);
 assert.throws(()=>planRestrictedSetupCommand(c,scope),/maximum is 8000/);assert.deepEqual(c,before);
});
test('NC6 nested metadata drift and detached rollback data preserve exact reviewed options',()=>{
 const c=fixture();c.options[0].description_localizations={de:'Original description'};
 const prior=structuredClone(c),p=planRestrictedSetupCommand(c,scope);
 const patch=verifyRestrictedSetupCommandBefore(p,c);
 patch.options[0].description_localizations.de='Edited returned object';
 assert.deepEqual(c,prior);assert.deepEqual(p.before,prior);assert.deepEqual(p.patch.options.slice(0,-1),prior.options);
 const after={...c,...p.patch,version:'10005'},r=planRestrictedSetupCommandRollback(p,after);
 const output=verifyRestrictedSetupCommandRollback(r,after);output.options[0].description_localizations.de='Edited rollback output';
 assert.deepEqual(r.patch.options,prior.options);
 const drift=structuredClone(after);drift.options[0].description_localizations.de='Concurrent localized change';
 assert.throws(()=>verifyRestrictedSetupCommandRollback(r,drift),/rollback held/);
 assert.deepEqual(verifyRestrictedSetupCommandRollback(r,after).options,prior.options);
});
