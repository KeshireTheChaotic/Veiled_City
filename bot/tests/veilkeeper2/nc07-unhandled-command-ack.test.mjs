import test from 'node:test';import assert from 'node:assert/strict';
import {MessageFlags} from 'discord.js';
import {characterExportFixture} from './helpers/character-export-fixture.mjs';
// Live run nc07-cc-live-07: /vc-roll pending is registered (baseline schema) but no
// native handler claims it, so nothing acknowledged it within Discord's 3 s window.
test('a registered command no native handler claims gets one private denial, not silence',async t=>{
 const f=characterExportFixture(t);
 await f.dispatch(f.event('pending',{commandName:'vc-roll',sub:'pending'}));
 assert.deepEqual(f.fallback,['pending']);assert.deepEqual(f.errors,[]);
 assert.equal(f.replies.length,1);const [reply]=f.replies;
 assert.equal(reply.id,'pending');assert.equal(reply.flags,MessageFlags.Ephemeral);assert.deepEqual(reply.allowedMentions,{parse:[]});
 assert.match(reply.content,/unavailable or needs native review\. No new action was confirmed\./);
 assert.equal(f.inferenceCalls,0);
});
