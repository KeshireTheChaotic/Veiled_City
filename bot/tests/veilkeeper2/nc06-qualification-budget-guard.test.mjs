// NC6 independent check of NC7 2055619a: the restricted online qualification budget guard
// accepts exactly the canonical decimal strings 1-25 and fails closed on everything else,
// including continuous local play.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {startNative} from '../../src/v2/native-start.js';

const G='10001',C='10002',B='10003',A='10004',R='10005';
const base={VK2_QUALIFICATION_CHANNEL_ID:C,VK2_QUALIFICATION_BOT_ID:B,VK2_QUALIFICATION_READER_IDS:A+','+R,VK2_QUALIFICATION_ACTOR_IDS:A};
const refused=/explicit bounded inference budget of 1-25 calls/;

test('qualification budget guard: exact 1-25 only, continuous local play refused',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'nc6-budget-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const config={...base,VK2_GUILD_LEASE_DIR:join(dir,'leases'),VK2_ALLOWED_GUILD_ID:G,VK2_GM_ROLE_ID:'10008',VK2_RESUME:'0',DISCORD_TOKEN:'fixture-not-live'};
 let n=0;const start=extra=>startNative({env:{...config,VK2_NATIVE_DIR:join(dir,'native-'+(n++)),...extra},createClient(){throw Error('budget guard passed');}});
 for(let turns=1;turns<=25;turns++)await assert.rejects(()=>start({VK2_MAX_TURNS:String(turns)}),/budget guard passed/,'accepts '+turns);
 for(const bad of ['025','01','25.0','10.0',' 25','25 ','25\n','\t5','2.5','1e1','0x19','+5','-1','0','26','30','99','100','1000','١٠','5,0'])
  await assert.rejects(()=>start({VK2_MAX_TURNS:bad}),refused,'rejects '+JSON.stringify(bad));
 for(const turns of ['1','10','25'])await assert.rejects(()=>start({VK2_MAX_TURNS:turns,VK2_CONTINUOUS_LOCAL:'1'}),refused,'continuous local with '+turns);
 await assert.rejects(()=>start({}),refused,'missing budget');
});
