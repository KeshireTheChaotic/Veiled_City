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
  {closed:55, runnable:5, superseded:1, total:61, unqualified:6});
  assert.deepEqual(parents, {closed:11, partial:4, outstanding:0});
  assert.equal(subitems['P0-02-M'].unqualified, 7);
  assert.deepEqual(['02','03','04'].map(id => acceptance['P0-02-M.' + id].unqualified), [34,4,177]);
  const restarted = run(root, '--runnable');
  assert.equal(restarted.status, 0, restarted.stderr);
  assert.deepEqual(JSON.parse(restarted.stdout), ['P0-02-N','P2-04-D','P2-04-E','P2-04-F','P2-04-G']);
});

test('selection rejects reopened descendants and missing transfer rows', () => {
  const fixture = mkdtempSync(join(tmpdir(), 'nc00-scheduling-'));
  try {
    const files = [script, packageRegister, ledgerPath, docs + '/PRIORITY_ITEMS.md', docs + '/RESUME_HANDOFF.md',
      'bot/src/v2/rules/srd-inventory-catalog.json', 'content/PLAYER/MODERN_EQUIPMENT.md'];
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
