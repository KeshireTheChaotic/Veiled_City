// Offline review only. No REST client, credentials, command mutation or live release.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {buildNativeCommands} from '../../src/v2/command-definitions.js';
import {assertValidCommandSchema} from '../../src/frameworks/discord/command-schema.js';
const id=v=>typeof v==='string'&&/^\d{5,25}$/.test(v);
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const hash=v=>createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');
const equal=(a,b)=>isDeepStrictEqual(canonical(a),canonical(b));
const fail=()=>{throw Error('Exact reviewed guild command metadata required');};
const approvedSubcommand=()=>buildNativeCommands({qualificationSetupEnabled:true}).find(c=>c.name==='vc-gm').options.find(o=>o.name==='qualification-import');
// Individual Discord command GETs include null localization fields absent from
// list responses and authored schemas (NC7 actual metadata representation review).
// Permit only these two null defaults, solely on the newly added subcommand.
function matchesAddition(actual){
 const strip=v=>{if(!v||typeof v!=='object'||Array.isArray(v))return v;const copy={...v};for(const k of ['name_localizations','description_localizations'])if(copy[k]===null)delete copy[k];if(Array.isArray(copy.options))copy.options=copy.options.map(strip);return copy;};
 return equal(strip(actual),approvedSubcommand());
}
function validate(command,scope){
 if(!scope||!['guildId','applicationId','commandId'].every(k=>id(scope[k]))||
 command?.id!==scope.commandId||command.application_id!==scope.applicationId||command.guild_id!==scope.guildId||
 command.name!=='vc-gm'||command.type!==1||!id(command.version)||!Array.isArray(command.options)||command.options.length>25||
 command.options.some(o=>!o||![1,2].includes(o.type)||typeof o.name!=='string')||
 new Set(command.options.map(o=>o.name)).size!==command.options.length)fail();
 const required=['register-character','bootstrap-preview','bootstrap-review'];
 const source=buildNativeCommands().find(c=>c.name==='vc-gm');
 const shape=o=>({name:o.name,type:o.type,required:o.required===true,min_length:o.min_length??null,max_length:o.max_length??null,choices:o.choices??[],autocomplete:o.autocomplete??false,min_value:o.min_value??null,max_value:o.max_value??null,channel_types:o.channel_types??[],options:(o.options??[]).map(shape)});
 if(required.some(name=>{const actual=command.options.find(o=>o.name===name),expected=source.options.find(o=>o.name===name);return !actual||!equal(shape(actual),shape(expected));}))fail();
 assertValidCommandSchema([command]);
}
export function planRestrictedSetupCommand(command,scope){
 validate(command,scope);
 if(command.options.some(o=>o.name==='qualification-import'))throw Error('Qualification subcommand already exists; no addition authorized');
 const before=structuredClone(command),addition=approvedSubcommand();
 const patch={options:[...structuredClone(before.options),addition]};
 assertValidCommandSchema([{...before,...patch}]);
 return {scope:structuredClone(scope),beforeHash:hash(before),before,patch,mutationAuthority:false};
}
// Caller must re-read exact command metadata after obtaining explicit owner approval.
// A changed version, permission/default field or any option requires new review.
export function verifyRestrictedSetupCommandBefore(plan,current){
 validate(current,plan.scope);
 const expected=planRestrictedSetupCommand(plan.before,plan.scope);
 if(!equal(plan,expected)||hash(current)!==plan.beforeHash||!equal(current,plan.before))fail();
 return structuredClone(expected.patch);
}
// Exact original command metadata must survive; only version and the one
// source-defined addition (including observed null localization defaults) may differ.
export function planRestrictedSetupCommandRollback(plan,after){
 const patch=verifyRestrictedSetupCommandBefore(plan,plan.before);
 validate(after,plan.scope);
 const added=after.options.at(-1);
 const expected={...plan.before,version:after.version,options:[...patch.options.slice(0,-1),added]};
 if(!matchesAddition(added)||!equal(after,expected))throw Error('Command changed or unconfirmed registration; manual review required');
 return {scope:structuredClone(plan.scope),afterHash:hash(after),after:structuredClone(after),patch:{options:structuredClone(plan.before.options)},mutationAuthority:false};
}
export function verifyRestrictedSetupCommandRollback(rollback,current){
 validate(current,rollback.scope);
 if(hash(current)!==rollback.afterHash||!equal(current,rollback.after))throw Error('Command changed after registration; rollback held');
 // Require removal of exactly the one source-defined addition, never arbitrary replacement.
 const before=structuredClone(current);
 const addition=before.options.pop();
 if(!matchesAddition(addition)||!equal(rollback.patch,{options:before.options}))fail();
 return {options:structuredClone(before.options)};
}
