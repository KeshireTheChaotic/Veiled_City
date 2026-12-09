// NC6 independent cases for NC7 8afd37e3: private denial for registered commands no native handler claims.
import test from 'node:test';import assert from 'node:assert/strict';
import {MessageFlags} from 'discord.js';
import {characterExportFixture} from './helpers/character-export-fixture.mjs';
test('NC6 a claimed command never reaches the unhandled-command fallback or its denial',async t=>{
 const f=characterExportFixture(t);await f.dispatch(f.event('export'));
 assert.deepEqual(f.fallback,[]);assert.equal(f.replies.filter(r=>/unavailable or needs native review/.test(r.content??'')).length,0);
});
test('NC6 a repeated unclaimed interaction is denied once and the denial carries no request text',async t=>{
 const f=characterExportFixture(t),e=f.event('pending',{commandName:'vc-roll',sub:'pending',query:'PRIVATE_CANARY'});
 await f.dispatch(e);await f.dispatch(e);
 assert.deepEqual(f.fallback,['pending','pending']);assert.equal(f.replies.length,1);
 const [r]=f.replies;assert.equal(r.flags,MessageFlags.Ephemeral);assert.deepEqual(r.allowedMentions,{parse:[]});
 assert.doesNotMatch(JSON.stringify(r),/PRIVATE_CANARY|pc|Mira/);assert.equal(r.content,'This control is unavailable or needs native review. No new action was confirmed.');
});
