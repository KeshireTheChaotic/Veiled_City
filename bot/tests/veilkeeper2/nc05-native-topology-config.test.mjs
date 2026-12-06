import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
const root=resolve(import.meta.dirname,'../../..'),compose=join(root,'docker-compose.yml');
const docker=spawnSync('docker',['compose','version','--short'],{encoding:'utf8',windowsHide:true});
test('native packaging restricts build inputs rather than copying the complete bot tree',()=>{
 const file=readFileSync(join(root,'Dockerfile'),'utf8'),ignore=readFileSync(join(root,'.dockerignore'),'utf8').replace(/\r\n/g,'\n').split('\n');
 assert.doesNotMatch(file,/^COPY bot \.\//m);
 assert.doesNotMatch(file,/DATABASE_PATH|VK2_LEGACY_DB/);
 assert.match(file,/^COPY bot\/src \.\/src$/m);
 assert.match(file,/^COPY bot\/tooling\/veilkeeper2\/runtime-snapshot\.mjs \.\/tooling\/veilkeeper2\/runtime-snapshot\.mjs$/m);
 assert.equal(ignore.find(v=>v&&!v.startsWith('#')),'**');
 for(const value of ['!bot/package.json','!bot/package-lock.json','!bot/src/**','!content/**','content/STATE/**','content/GM_PRIVATE/PLAYERS/**','**/.env*','**/node_modules/**','**/.reports/**','**/*.sqlite*','**/*.db','**/*.key'])assert.ok(ignore.includes(value),value);
});
test('Compose offline configuration requires explicit data, lease and runtime environment locations',{skip:docker.status!==0?'Docker Compose CLI unavailable':false},t=>{
 const dir=mkdtempSync(join(tmpdir(),'nc5-compose-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const data=join(dir,'native data'),leases=join(dir,'shared leases'),runtime=join(dir,'runtime.env'),interpolation=join(dir,'empty.env');
 mkdirSync(data);mkdirSync(leases);writeFileSync(interpolation,'');writeFileSync(runtime,'DISCORD_TOKEN=fixture-not-live\nVK2_ALLOWED_GUILD_ID=10001\nVK2_GM_ROLE_ID=10002\nOLLAMA_HOST=http://127.0.0.1:11434\n');
 const values={VK2_HOST_DATA_DIR:data,VK2_HOST_LEASE_DIR:leases,VK2_HOST_ENV_FILE:runtime};
 const env={...process.env};for(const key of Object.keys(values))delete env[key];
 const config=over=>spawnSync('docker',['compose','--env-file',interpolation,'--project-directory',root,'-f',compose,'config','--format','json'],{env:{...env,...over},encoding:'utf8',windowsHide:true,timeout:15000});
 for(const name of Object.keys(values)){const v={...values};delete v[name];const r=config(v);assert.notEqual(r.status,0,name);assert.ok(r.stderr.includes(name),name);}
 const r=config(values);assert.equal(r.status,0,r.stderr);const service=JSON.parse(r.stdout).services.veilkeeper;
 assert.equal(service.network_mode,'host');assert.equal(service.ports,undefined);assert.equal(service.environment.VK2_NATIVE_DIR,'/app/data/veilkeeper2');assert.equal(service.environment.VK2_GUILD_LEASE_DIR,'/app/leases');assert.equal(service.environment.OLLAMA_HOST,'http://127.0.0.1:11434');
 const mounts=Object.fromEntries(service.volumes.map(v=>[v.target,v]));assert.deepEqual(Object.keys(mounts).sort(),['/app/data','/app/leases']);
 for(const [target,path] of [['/app/data',data],['/app/leases',leases]]){const mount=mounts[target];assert.equal(mount.type,'bind');assert.equal(resolve(mount.source),resolve(path));assert.equal(mount.bind.create_host_path,false);}
});
