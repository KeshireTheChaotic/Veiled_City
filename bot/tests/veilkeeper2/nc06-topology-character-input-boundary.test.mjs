import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
const root=resolve(import.meta.dirname,'../../..');
const rules=readFileSync(join(root,'.dockerignore'),'utf8').split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&!x.startsWith('#'));
const dockerfile=readFileSync(join(root,'Dockerfile'),'utf8');
// Static packaging-policy test for the actual broad content allowlist.
// No production files, no synthetic files added to the build context, and
// no claim that a Docker daemon has actually built or inspected an image.
for(const directory of ['content/PLAYER/PLAYERS','content/GM_PRIVATE/PLAYERS'])test('NC6 image input policy excludes character imports: '+directory,()=>{
 assert.match(dockerfile,/^COPY content \/app\/content$/m);
 const allow=rules.lastIndexOf('!content/**');
 assert.ok(allow>=0,'Expected current authored-content allowlist');
 const exclusions=rules.slice(allow+1).filter(x=>[directory,directory+'/**',directory+'/*'].includes(x)||x==='content/**/PLAYERS/**'||x==='content/**/PLAYERS');
 assert.ok(exclusions.length>0,'Missing explicit character-package subtree exclusion after the broad authored-content inclusion: '+directory);
});
