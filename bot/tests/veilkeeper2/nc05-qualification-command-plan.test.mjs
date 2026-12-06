import test from 'node:test';
import assert from 'node:assert/strict';
import {buildNativeCommands} from '../../src/v2/command-definitions.js';
import {planRestrictedSetupCommand,verifyRestrictedSetupCommandBefore,planRestrictedSetupCommandRollback,verifyRestrictedSetupCommandRollback} from '../../scripts/veilkeeper2/qualification-command-plan.mjs';
const scope={guildId:'10001',applicationId:'10002',commandId:'10003'};
const fixture=()=>({...buildNativeCommands().find(c=>c.name==='vc-gm'),id:scope.commandId,application_id:scope.applicationId,guild_id:scope.guildId,version:'10004',default_member_permissions:'8',name_localizations:{de:'vc-gm'},description_localizations:null});
test('qualification command review adds only exact source option, preserves existing schema and emits no mutation authority',()=>{
 const command=fixture(),prior=structuredClone(command),plan=planRestrictedSetupCommand(command,scope);
 assert.deepEqual(command,prior);assert.equal(plan.mutationAuthority,false);
 assert.deepEqual(Object.keys(plan.patch),['options']);assert.deepEqual(plan.patch.options.slice(0,-1),prior.options);
 const addition=plan.patch.options.at(-1);assert.deepEqual(addition,buildNativeCommands({qualificationSetupEnabled:true}).find(c=>c.name==='vc-gm').options.at(-1));
 assert.deepEqual(verifyRestrictedSetupCommandBefore(plan,structuredClone(command)),plan.patch);
 assert.ok(!buildNativeCommands().find(c=>c.name==='vc-gm').options.some(o=>o.name==='qualification-import'));
 const after={...command,...plan.patch,version:'10005'},rollback=planRestrictedSetupCommandRollback(plan,after);
 assert.equal(rollback.mutationAuthority,false);assert.deepEqual(verifyRestrictedSetupCommandRollback(rollback,after),{options:prior.options});
 assert.deepEqual({...after,...rollback.patch,version:prior.version},prior);
});
test('wrong command scope, global command, missing prerequisites, duplicate option and already-added command fail closed',()=>{
 const c=fixture();
 for(const bad of [{...c,id:'10009'},{...c,guild_id:null},{...c,application_id:'10009'},{...c,name:'vc-player'},{...c,options:c.options.filter(o=>o.name!=='bootstrap-review')},{...c,options:[...c.options,c.options[0]]}])assert.throws(()=>planRestrictedSetupCommand(bad,scope));
 const malformed=structuredClone(c);malformed.options.find(o=>o.name==='bootstrap-review').options.find(o=>o.name==='snapshot').required=false;assert.throws(()=>planRestrictedSetupCommand(malformed,scope));
 const plan=planRestrictedSetupCommand(c,scope);assert.throws(()=>planRestrictedSetupCommand({...c,...plan.patch},scope),/already exists/);
});
test('edited version, permissions, localized description, option drift or tampered plan require fresh review',()=>{
 const c=fixture(),p=planRestrictedSetupCommand(c,scope);
 for(const changed of [{...c,version:'10008'},{...c,default_member_permissions:'0'},{...c,description_localizations:{de:'changed'}},{...c,options:c.options.slice(1)}])assert.throws(()=>verifyRestrictedSetupCommandBefore(p,changed));
 const tampered=structuredClone(p);tampered.patch.options.pop();assert.throws(()=>verifyRestrictedSetupCommandBefore(tampered,c));
});
test('uncertain or changed readback cannot produce rollback; concurrent change cannot overwrite other command updates',()=>{
 const c=fixture(),p=planRestrictedSetupCommand(c,scope),after={...c,...p.patch,version:'10005'};
 assert.throws(()=>planRestrictedSetupCommandRollback(p,c),/unconfirmed/);
 assert.throws(()=>planRestrictedSetupCommandRollback(p,{...after,default_member_permissions:'0'}),/changed/);
 assert.throws(()=>planRestrictedSetupCommandRollback(p,{...after,options:[...after.options].reverse()}),/changed/);
 const rollback=planRestrictedSetupCommandRollback(p,after);assert.throws(()=>verifyRestrictedSetupCommandRollback(rollback,{...after,version:'10006'}),/rollback held/);
 const bad=structuredClone(rollback);bad.patch.options.pop();assert.throws(()=>verifyRestrictedSetupCommandRollback(bad,after));
});

test('execution-affecting string restrictions cannot masquerade as required administrative inputs',()=>{
 const c=fixture();const snapshot=c=>c.options.find(o=>o.name==='bootstrap-review').options.find(o=>o.name==='snapshot');
 for(const fields of [{autocomplete:true},{choices:[{name:'fixed',value:'0'.repeat(64)}]},{min_value:1},{channel_types:[0]}]){const bad=structuredClone(c);Object.assign(snapshot(bad),fields);assert.throws(()=>planRestrictedSetupCommand(bad,scope));}
 const unrestricted=structuredClone(c);Object.assign(snapshot(unrestricted),{choices:[],autocomplete:false});assert.doesNotThrow(()=>planRestrictedSetupCommand(unrestricted,scope));
});
test('only observed null localization defaults on the added option can be accepted on detail readback',()=>{
 const c=fixture(),p=planRestrictedSetupCommand(c,scope),after={...structuredClone(c),options:structuredClone(p.patch.options),version:'10005'};
 const added=after.options.at(-1);for(const node of [added,...added.options])Object.assign(node,{name_localizations:null,description_localizations:null});
 const r=planRestrictedSetupCommandRollback(p,after);assert.deepEqual(verifyRestrictedSetupCommandRollback(r,after),{options:c.options});
 const changed=structuredClone(after);changed.options.at(-1).options[0].name_localizations={de:'different'};assert.throws(()=>planRestrictedSetupCommandRollback(p,changed),/changed/);
 const old=structuredClone(after);old.options[0].description_localizations=null;assert.throws(()=>planRestrictedSetupCommandRollback(p,old),/changed/);
 const other=structuredClone(after);other.options.at(-1).options[0].autocomplete=false;assert.throws(()=>planRestrictedSetupCommandRollback(p,other),/changed/);
});
