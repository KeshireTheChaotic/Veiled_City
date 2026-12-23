import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const docs = 'docs/veilkeeper2';
const script = 'bot/scripts/veilkeeper2/priority-accounting.mjs';
const packageRegister = docs + '/PRIORITY_WORK_PACKAGES.md';
const ledgerPath = docs + '/NC_TRANSFER_LEDGER.json';
const snapshotPath = docs + '/NC0_COORDINATION_INVENTORY_20261204.json';
const read = path => readFileSync(join(root, path), 'utf8');
const run = (cwd, ...args) => spawnSync(process.execPath, [script, ...args], {cwd, encoding: 'utf8'});

test('supersession preserves evidence, transfer parity, and unrelated runnable priorities after restart', () => {
  const snapshot = JSON.parse(read(docs + '/NC0_COORDINATION_INVENTORY_20261204.json'));
  const ledger = JSON.parse(read(ledgerPath));
  const register = new Map(read(packageRegister).split(/\r?\n/).flatMap(line => {
    const match = /^\| (P0-02-M(?:\.\d+){0,2}) \| /.exec(line);
    return match ? [[match[1], line]] : [];
  }));
  const unfinished = snapshot.registerRows.filter(row => ['Open', 'In progress'].includes(row.oldStatus));
  const retained = snapshot.registerRows.filter(row => ['Closed', 'Excluded'].includes(row.oldStatus));
  assert.equal(register.size, snapshot.registerRows.length);
  assert.equal(unfinished.length, 223);
  assert.equal(retained.length, 252);
  assert.deepEqual(ledger.transfers.map(row => row.originalId).sort(), unfinished.map(row => row.id).sort());
  assert.deepEqual(ledger.retained.map(row => row.originalId).sort(), retained.map(row => row.id).sort());
  for (const row of unfinished) {
    assert.equal(register.get(row.id), row.rawRow.replace(` | ${row.oldStatus} | `, ' | Superseded | '));
  }
  for (const row of retained) assert.equal(register.get(row.id), row.rawRow);
  const parity = ledger.transfers.find(row => row.originalId === 'P0-02-M.08');
  assert.equal(parity.owner, 'NC6');
  assert.ok(parity.sourceRefs.some(ref => ref.endsWith('RULE_PARITY_MATRIX.md')));
  assert.ok(parity.exclusionsOrDeferrals.length >= 3);

  const accounting = run(root);
  assert.equal(accounting.status, 0, accounting.stderr);
  const {packages, subitems, acceptance, drift, parents} = JSON.parse(accounting.stdout);
  assert.deepEqual(drift, []);
  assert.deepEqual({closed:packages.closed, runnable:packages.inProgress+packages.open,
    superseded:packages.superseded, total:packages.total, unqualified:packages.unqualified},
  {closed:56, runnable:3, superseded:2, total:61, unqualified:5});
  assert.deepEqual(parents, {closed:11, partial:4, outstanding:0});
  assert.equal(subitems['P0-02-M'].unqualified, 7);
  assert.deepEqual(['02','03','04'].map(id => acceptance['P0-02-M.' + id].unqualified), [34,4,177]);
  const restarted = run(root, '--runnable');
  assert.equal(restarted.status, 0, restarted.stderr);
  assert.deepEqual(JSON.parse(restarted.stdout), ['NC5-01','NC7-01','NC7-02']);
});

test('selection rejects reopened descendants and missing transfer rows', () => {
  const fixture = mkdtempSync(join(tmpdir(), 'nc00-scheduling-'));
  try {
    const files = [script, packageRegister, ledgerPath, snapshotPath, docs + '/PRIORITY_ITEMS.md', docs + '/RESUME_HANDOFF.md',
      'bot/src/v2/rules/srd-inventory-catalog.json', 'content/PLAYER/MODERN_EQUIPMENT.md', docs + '/NC_CATALOG_SOURCE_DELTA.json', 'content/SRD/21-combat-wheelchair.md'];
    for (const path of files) {
      const destination = join(fixture, path);
      mkdirSync(dirname(destination), {recursive:true});
      cpSync(join(root, path), destination);
    }
    const register = read(packageRegister);
    writeFileSync(join(fixture, packageRegister), register.replace(
      '| P0-02-M.03.16 | Superseded |', '| P0-02-M.03.16 | Open |'));
    const reopened = run(fixture, '--runnable');
    assert.notEqual(reopened.status, 0);
    assert.match(reopened.stderr, /Superseded parent has runnable work: P0-02-M\.03\.16/);

    writeFileSync(join(fixture, packageRegister), register);
    const ledger = JSON.parse(read(ledgerPath));
    ledger.transfers = ledger.transfers.filter(row => row.originalId !== 'P0-02-M.08');
    writeFileSync(join(fixture, ledgerPath), JSON.stringify(ledger));
    const missing = run(fixture, '--runnable');
    assert.notEqual(missing.status, 0);
    assert.match(missing.stderr, /Superseded queue and NC transfer ledger differ/);
  } finally {
    rmSync(fixture, {recursive:true, force:true});
  }
});


test('reviewed source imports preserve historical coverage and reject altered or unreviewed profiles', () => {
  const fixture=mkdtempSync(join(tmpdir(),'nc00-catalog-delta-'));
  const catalogPath='bot/src/v2/rules/srd-inventory-catalog.json';
  const manifestPath=docs+'/NC_CATALOG_SOURCE_DELTA.json';
  const sourcePath='content/SRD/21-combat-wheelchair.md';
  try{
    for(const p of [script,packageRegister,ledgerPath,snapshotPath,docs+'/PRIORITY_ITEMS.md',docs+'/RESUME_HANDOFF.md',catalogPath,manifestPath,sourcePath,'content/PLAYER/MODERN_EQUIPMENT.md']){
      const dest=join(fixture,p);mkdirSync(dirname(dest),{recursive:true});cpSync(join(root,p),dest);
    }
    const manifest=JSON.parse(read(manifestPath));
    const additions=manifest.sourceDelta.profiles;
    const key=r=>JSON.stringify([r.category,r.name]);
    const additionKeys=new Set(additions.map(key));
    const baseline=JSON.parse(read(catalogPath)).filter(r=>!additionKeys.has(key(r)));
    const clean=v=>v.replaceAll('<br>',' ').replace(/[\*_]/g,'').replace(/\s+/g,' ').trim();
    const profiles=read(sourcePath).split(/\r?\n/).filter(l=>/^\|\*\*.*Wheelchair/.test(l)).map(line=>{
      const [name,tier,trait,range,damage,burden,feature]=line.split('|').slice(1,-1).map(clean);
      const m=/^d(\d+)(?:\+(\d+))? (phy|mag)$/.exec(damage);
      const entry=additions.find(r=>r.name===name);assert.ok(entry);
      return {name,category:'weapon',tier:Number(tier),weapon_slot:'primary',hands:burden==='One-Handed'?1:2,trait,range,damage_die:Number(m[1]),damage_modifier:Number(m[2]??0),damage_type:m[3]==='phy'?'physical':'magic',features:[feature.split(':')[0]],feature,page:Number(entry.source.ref.split('=')[1])};
    });
    assert.equal(profiles.length,12);
    const write=rows=>writeFileSync(join(fixture,catalogPath),JSON.stringify(rows));
    const checked=()=>{
      const result=run(fixture);assert.equal(result.status,0,result.stderr);return JSON.parse(result.stdout);
    };
    write(baseline);const original=checked();
    assert.equal(original.weaponAcceptance.currentCatalogProfiles,326);
    assert.equal(original.weaponAcceptance.sourceDelta.addedProfiles,0);
    const expanded=[...baseline,...profiles];
    write(expanded);const current=checked();
    assert.equal(current.weaponAcceptance.currentCatalogProfiles,338);
    assert.deepEqual(current.weaponAcceptance.sourceDelta,{reviewedProfiles:12,addedProfiles:12,unqualifiedProfiles:12,featureOccurrences:{Heavy:4,Quick:4,Reliable:4}});
    assert.deepEqual(current.weaponAcceptance.overall,original.weaponAcceptance.overall);
    assert.deepEqual(current.acceptance,original.acceptance);
    assert.deepEqual(current.runnable,original.runnable);
    assert.deepEqual(current.drift,[]);
    for(const [rows,error] of [
      [[{...baseline[0],name:'altered historical identity'},...baseline.slice(1),...profiles],/Historical inventory catalog drift/],
      [[...baseline,{...profiles[0],damage_modifier:99},...profiles.slice(1)],/Unreviewed weapon source delta/],
      [[...expanded,{...profiles[0],name:'Unreviewed source'}],/unreviewed source delta/],
      [[...expanded,profiles[0]],/Duplicate current inventory identity/],
      [[...baseline,...profiles.slice(1)],/Partial NC catalog source delta/]
    ]){
      write(rows);const result=run(fixture);assert.notEqual(result.status,0);assert.match(result.stderr,error);
    }
    write(expanded);
    const source=read(sourcePath);
    const changed=source.replace('When you make an attack','When you make an action');
    assert.notEqual(changed,source);
    writeFileSync(join(fixture,sourcePath),changed);
    const invalid=run(fixture);assert.notEqual(invalid.status,0);assert.match(invalid.stderr,/Reviewed source evidence drift/);
  }finally{rmSync(fixture,{recursive:true,force:true});}
});

test('approved NC transition fails closed after legacy restore or invalid ledger disposition', () => {
 const fixture=mkdtempSync(join(tmpdir(),'nc00-transition-integrity-'));
 try {
  for(const p of [script,packageRegister,ledgerPath,snapshotPath,docs+'/PRIORITY_ITEMS.md',docs+'/RESUME_HANDOFF.md','bot/src/v2/rules/srd-inventory-catalog.json',docs+'/NC_CATALOG_SOURCE_DELTA.json','content/SRD/21-combat-wheelchair.md','content/PLAYER/MODERN_EQUIPMENT.md']){
   const dest=join(fixture,p);mkdirSync(dirname(dest),{recursive:true});cpSync(join(root,p),dest);
  }
  const original=read(packageRegister);
  for(const altered of [original.replace('| NC4-01 | Closed |','| P0-02-N | Closed |'),original.replace(/^\| NC5-01 \|[^\r\n]*\r?\n/m,''),original.replace(/^\| NC7-01 \|.*$/m,line=>line+'\n'+line.replace('| NC7-01 |','| P2-04-F |'))]){
   assert.notEqual(altered,original);
   writeFileSync(join(fixture,packageRegister),altered);
   const result=run(fixture,'--runnable');assert.notEqual(result.status,0);assert.match(result.stderr,/NC package rename reverted, missing or duplicated/);assert.equal(result.stdout,'');
  }
  writeFileSync(join(fixture,packageRegister),original);
  const renameLedger=JSON.parse(read(ledgerPath));renameLedger.activePackageRenames[0].owner='NC7';writeFileSync(join(fixture,ledgerPath),JSON.stringify(renameLedger));
  const invalidRename=run(fixture,'--runnable');assert.notEqual(invalidRename.status,0);assert.match(invalidRename.stderr,/Missing or altered NC package rename mapping/);
  writeFileSync(join(fixture,ledgerPath),read(ledgerPath));
  writeFileSync(join(fixture,packageRegister),original.replace('| P2-04-D | Superseded |','| P2-04-D | Open |'));
  const reopenedMigration=run(fixture,'--runnable');assert.notEqual(reopenedMigration.status,0);assert.match(reopenedMigration.stderr,/Owner scope supersession reverted/);
  writeFileSync(join(fixture,packageRegister),original);
  const scopeLedger=JSON.parse(read(ledgerPath));delete scopeLedger.scopeSupersededPackages;writeFileSync(join(fixture,ledgerPath),JSON.stringify(scopeLedger));
  const missingScope=run(fixture,'--runnable');assert.notEqual(missingScope.status,0);assert.match(missingScope.stderr,/Missing or altered owner scope supersession/);
  writeFileSync(join(fixture,ledgerPath),read(ledgerPath));
  const snapshot=JSON.parse(read(snapshotPath));
  const rows=new Map(snapshot.registerRows.map(row=>[row.id,row.rawRow]));
  const restore=original.replace(/^\| (P0-02-M(?:\.\d+){0,2}) \|.*$/gm,(line,id)=>rows.get(id)||line);
  writeFileSync(join(fixture,packageRegister),restore);
  for(const args of [['--runnable'],['--write']]){
   const result=run(fixture,...args);assert.notEqual(result.status,0);assert.match(result.stderr,/NC transition reverted or incomplete/);assert.equal(result.stdout,'');
  }
  assert.equal(readFileSync(join(fixture,packageRegister),'utf8'),restore);
  writeFileSync(join(fixture,packageRegister),original);
  const mutations=[
   [ledger=>{ledger.retained=ledger.retained.filter(row=>row.originalId!=='P0-02-M.01')},/NC retained evidence differs/],
   [ledger=>{ledger.transfers.find(row=>row.originalId==='P0-02-M.08').owner='NC99'},/Incomplete or unauthorized NC transfer/],
   [ledger=>{ledger.transfers.find(row=>row.originalId==='P0-02-M.08').disposition='Complete'},/Incomplete or unauthorized NC transfer/],
   // Closure dispositions need coordinator-recorded evidence; anything less fails closed.
   [ledger=>{ledger.transfers.find(row=>row.originalId==='P0-02-M.08').disposition='NC qualified'},/Incomplete or unauthorized NC transfer/],
   [ledger=>{Object.assign(ledger.transfers.find(row=>row.originalId==='P0-02-M.08'),{disposition:'NC qualified',qualification:{adoptedSha:'a'.repeat(40),independentSha:'a'.repeat(40),tests:['x'],recordedBy:'NC0',date:'2026-12-08'}})},/Incomplete or unauthorized NC transfer/],
   [ledger=>{Object.assign(ledger.transfers.find(row=>row.originalId==='P0-02-M.08'),{disposition:'NC qualified',qualification:{adoptedSha:'a'.repeat(40),independentSha:'b'.repeat(40),tests:[],recordedBy:'NC0',date:'2026-12-08'}})},/Incomplete or unauthorized NC transfer/],
   [ledger=>{Object.assign(ledger.transfers.find(row=>row.originalId==='P0-02-M.08'),{disposition:'NC qualified',qualification:{adoptedSha:'a'.repeat(40),independentSha:'b'.repeat(40),tests:['x'],recordedBy:'NC6',date:'2026-12-08'}})},/Incomplete or unauthorized NC transfer/],
   [ledger=>{Object.assign(ledger.transfers.find(row=>row.originalId==='P0-02-M.08'),{disposition:'Owner deferred',ownerApproval:{quote:' ',date:'2026-12-08'}})},/Incomplete or unauthorized NC transfer/],
   [ledger=>{ledger.transfers.find(row=>row.originalId==='P0-02-M.08').qualification={}},/Incomplete or unauthorized NC transfer/]
  ];
  for(const [mutate,error] of mutations){
   const ledger=JSON.parse(read(ledgerPath));mutate(ledger);writeFileSync(join(fixture,ledgerPath),JSON.stringify(ledger));
   const result=run(fixture,'--runnable');assert.notEqual(result.status,0);assert.match(result.stderr,error);assert.equal(result.stdout,'');
  }
  // Evidence-bearing closures are accepted, counted, and never make superseded work runnable.
  const closed=JSON.parse(read(ledgerPath));
  const initialCount=status=>closed.transfers.filter(row=>row.disposition===status).length;
  const expectedCounts={
   'Transferred; qualification outstanding':initialCount('Transferred; qualification outstanding')-2,
   'NC qualified':initialCount('NC qualified')+1,
   'Owner deferred':initialCount('Owner deferred')+1
  };
  Object.assign(closed.transfers.find(row=>row.originalId==='P0-02-M.08'),{disposition:'NC qualified',qualification:{adoptedSha:'a'.repeat(40),independentSha:'b'.repeat(40),tests:['node --test bot/tests/veilkeeper2/example.test.mjs: 1/1 pass'],recordedBy:'NC0',date:'2026-12-08'}});
  Object.assign(closed.transfers.find(row=>row.originalId==='P0-02-M.07'),{disposition:'Owner deferred',ownerApproval:{quote:'Defer this.',date:'2026-12-08'}});
  writeFileSync(join(fixture,ledgerPath),JSON.stringify(closed));
  const counted=run(fixture);assert.equal(counted.status,0,counted.stderr);
  const counts=JSON.parse(counted.stdout);
  assert.deepEqual(counts.ncTransfers,expectedCounts);
  assert.deepEqual(counts.runnable,['NC5-01','NC7-01','NC7-02']);
  writeFileSync(join(fixture,ledgerPath),read(ledgerPath));
  // A coherent deletion from all mutable inputs must not shrink the approved denominator.
  const omittedId='P0-02-M.03.16';
  const omittedSnapshot={...snapshot,registerRows:snapshot.registerRows.filter(row=>row.id!==omittedId)};
  const omittedLedger=JSON.parse(read(ledgerPath));
  omittedLedger.transfers=omittedLedger.transfers.filter(row=>row.originalId!==omittedId);
  const omittedRegister=original.split(/\r?\n/).filter(line=>!line.startsWith('| '+omittedId+' |')).join('\n');
  writeFileSync(join(fixture,snapshotPath),JSON.stringify(omittedSnapshot));
  writeFileSync(join(fixture,ledgerPath),JSON.stringify(omittedLedger));
  writeFileSync(join(fixture,packageRegister),omittedRegister);
  for(const args of [['--runnable'],['--write']]){
   const result=run(fixture,...args);assert.notEqual(result.status,0);assert.match(result.stderr,/NC approved historical inventory drift/);assert.equal(result.stdout,'');
  }
  assert.equal(readFileSync(join(fixture,packageRegister),'utf8'),omittedRegister);
  writeFileSync(join(fixture,snapshotPath),read(snapshotPath));
  writeFileSync(join(fixture,ledgerPath),read(ledgerPath));
  const alteredRegister=original.replace('Post-hit reaction forced movement (Drag Down)','Altered historical requirement');
  assert.notEqual(alteredRegister,original);
  writeFileSync(join(fixture,packageRegister),alteredRegister);
  for(const args of [['--runnable'],['--write']]){
   const result=run(fixture,...args);assert.notEqual(result.status,0);assert.match(result.stderr,/NC historical register evidence changed: P0-02-M\.03\.16/);assert.equal(result.stdout,'');
  }
  assert.equal(readFileSync(join(fixture,packageRegister),'utf8'),alteredRegister);
  writeFileSync(join(fixture,packageRegister),original);
  const valid=run(fixture,'--runnable');assert.equal(valid.status,0,valid.stderr);
  assert.deepEqual(JSON.parse(valid.stdout),['NC5-01','NC7-01','NC7-02']);
 } finally {rmSync(fixture,{recursive:true,force:true});}
});
