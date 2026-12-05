import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {tmpdir} from 'node:os';
import {createDomainCardCatalog} from '../../src/v2/rules/domain-card-catalog.js';
function fixture(t){const dir=mkdtempSync(join(tmpdir(),'vk2-domain-snapshot-')),file=join(dir,'cards.json'),data={Hex:[{name:'Jinx',level:1,text:'original'}],Other:[{name:'Independent',level:1,text:'independent'}]};t.after(()=>{assert.ok(resolve(dir).startsWith(resolve(tmpdir())+sep));rmSync(dir,{recursive:true,force:true});});writeFileSync(file,JSON.stringify(data));return {file,data,catalog:createDomainCardCatalog(file)};}
test('domain snapshots share exact immutable definitions only within one native validation',t=>{const f=fixture(t),before=f.catalog.findDomainCard('domain:hex:jinx');const value=f.catalog.withDomainSnapshot(()=>{const a=f.catalog.findDomainCard('domain:hex:jinx'),b=f.catalog.withDomainSnapshot(()=>f.catalog.findDomainCard('domain:hex:jinx'));assert.equal(a.card,b.card);assert.throws(()=>{a.card.text='invented';},TypeError);return a;});assert.deepEqual(value,before);f.data.Hex[0].text='changed';writeFileSync(f.file,JSON.stringify(f.data));assert.notEqual(f.catalog.findDomainCard('domain:hex:jinx').source_hash,before.source_hash);});
test('file changes during a domain validation cannot return a partially current or stale grant',t=>{const f=fixture(t),before=f.catalog.findDomainCard('domain:hex:jinx');assert.throws(()=>f.catalog.withDomainSnapshot(()=>{assert.deepEqual(f.catalog.findDomainCard('domain:hex:jinx'),before);f.data.Hex[0].text='edited during validation';writeFileSync(f.file,JSON.stringify(f.data));assert.deepEqual(f.catalog.findDomainCard('domain:hex:jinx'),before);return 'must not escape';}),/source changed/);assert.equal(f.catalog.findDomainCard('domain:hex:jinx').card.text,'edited during validation');});
test('one ambiguous source stays local and failed or asynchronous validation leaves no cached authority',t=>{const f=fixture(t);f.data.Hex.push({...f.data.Hex[0]});writeFileSync(f.file,JSON.stringify(f.data));assert.throws(()=>f.catalog.withDomainSnapshot(()=>f.catalog.findDomainCard('domain:hex:jinx')),/Ambiguous/);assert.equal(f.catalog.findDomainCard('domain:other:independent').card.text,'independent');assert.throws(()=>f.catalog.withDomainSnapshot(async()=>true),/Synchronous/);assert.throws(()=>f.catalog.withDomainSnapshot(()=>f.catalog.withDomainSnapshot(async()=>true)),/Synchronous/);f.data.Other[0].text='current';writeFileSync(f.file,JSON.stringify(f.data));assert.equal(f.catalog.withDomainSnapshot(()=>f.catalog.findDomainCard('domain:other:independent')).card.text,'current');});

// SRD 2.0, domain card tables: page boundaries can cross domain headings.
test('packaged SRD recall metadata covers all 210 printed cards using their actual domains',()=>{
 const raw=JSON.parse(readFileSync(new URL('../../src/v2/rules/srd-domain-card-metadata.json',import.meta.url),'utf8'));
 const entries=Object.values(raw.entries),counts={};assert.equal(entries.length,210);
 for(const e of entries){counts[e.domain]=(counts[e.domain]??0)+1;assert.match(e.sourceRef,/content\/SRD\/.*#page=\d+$/);assert.match(e.sourceHash,/^[0-9a-f]{64}$/);assert.ok(Number.isSafeInteger(e.recallCost)&&e.recallCost>=0);}
 assert.equal(Object.keys(counts).length,10);assert.ok(Object.values(counts).every(n=>n===21));
 const catalog=createDomainCardCatalog(new URL('../../../content/CARDS/domain_cards.json',import.meta.url));
 assert.equal(catalog.findRecallCard('Blade','Reaper?s Strike').domain,'Blade');
 assert.equal(catalog.findRecallCard('Bone','Reaper?s Strike'),null);
 assert.equal(catalog.findRecallCard('Hex','Jinx').recallCost,1);
});
