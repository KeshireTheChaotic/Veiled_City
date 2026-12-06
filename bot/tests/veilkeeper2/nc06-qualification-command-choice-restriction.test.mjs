import test from 'node:test';
import assert from 'node:assert/strict';
import {buildNativeCommands} from '../../src/v2/command-definitions.js';
import {assertValidCommandSchema} from '../../src/frameworks/discord/command-schema.js';
import {planRestrictedSetupCommand} from '../../scripts/veilkeeper2/qualification-command-plan.mjs';
test('NC6 reviewed prerequisite must accept a freshly generated bootstrap snapshot hash rather than fixed choices',()=>{
 const scope={guildId:'10001',applicationId:'10002',commandId:'10003'};
 const c={...buildNativeCommands().find(c=>c.name==='vc-gm'),id:scope.commandId,application_id:scope.applicationId,guild_id:scope.guildId,version:'10004'};
 const snapshot=c.options.find(o=>o.name==='bootstrap-review').options.find(o=>o.name==='snapshot');
 assert.equal(snapshot.min_length,64);assert.equal(snapshot.max_length,64);assert.equal(snapshot.choices,undefined);
 snapshot.choices=[{name:'Unrelated saved snapshot',value:'0'.repeat(64)}];
 assertValidCommandSchema([c]);
 let rejected=false;try{planRestrictedSetupCommand(c,scope);}catch{rejected=true;}
 console.log('NC6_BOOTSTRAP_FIXED_CHOICE',JSON.stringify({reviewRejected:rejected,freshHashCanBeEntered:false}));
 assert.ok(rejected,'A fixed choice prevents entry of a fresh arbitrary bootstrap digest; the existing command is not an exact usable prerequisite');
});
