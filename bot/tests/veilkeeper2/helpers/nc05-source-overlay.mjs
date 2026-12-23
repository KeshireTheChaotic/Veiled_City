// NC5/NC6: isolated, test-only data package. Never modify the live catalog.
import {cpSync,existsSync,mkdtempSync,mkdirSync,readFileSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {fixtureDefinitions} from './nc06-source-fixtures.mjs';

const root=fileURLToPath(new URL('../../../../',import.meta.url));
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const opsPath='bot/src/frameworks/daggerheart/native-feature-operations.json';
const catalogPath='bot/src/v2/rules/srd-inventory-catalog.json';

export function sourceFixturePackage(){
 const operations=JSON.parse(readFileSync(join(root,opsPath),'utf8'));
 const catalog=JSON.parse(readFileSync(join(root,catalogPath),'utf8'));
 const fixtures=fixtureDefinitions();
 for(const fixture of fixtures){
  const {id,name,source,printed}=fixture;
  assert.equal(fixture.fixtureOnly,true);
  const entries=Object.entries(operations.equipment.definitions).filter(([,d])=>d.name===printed.name&&d.category===printed.category);
  assert.equal(entries.length,1);
  const [origin,definition]=entries[0];
  assert.equal(definition.itemHash,source.catalogHash);
  assert.equal(hash(printed),source.catalogHash);
  assert.equal(definition.source.hash,source.rowHash);
  assert.equal(definition.source.ref,'content/SRD/'+source.file+'#page='+source.page);
  assert.equal(definition.source.edition,'Daggerheart '+source.edition);
  assert.equal(Object.hasOwn(operations.equipment.definitions,id),false);
  assert.equal(catalog.some(row=>row.name===name),false);
  const row={...printed,name};
  catalog.push(row);
  operations.equipment.definitions[id]={name,category:row.category,itemHash:hash(row),origin};
 }
 return {operations,catalog,fixtures};
}

// A fresh temp package runs the real, unchanged runtime with only its bundled
// data replaced. There is no environment flag or exported production mutator.
export function createSourceFixturePackage(t,{registered=false,mutate=null}={}){
 const path=mkdtempSync(join(tmpdir(),'nc05-source-fixture-'));
 t.after(()=>rmSync(path,{recursive:true,force:true}));
 mkdirSync(join(path,'bot'),{recursive:true});
 cpSync(join(root,'bot','src'),join(path,'bot','src'),{recursive:true});
 cpSync(join(root,'bot','package.json'),join(path,'bot','package.json'));
 cpSync(join(root,'content'),join(path,'content'),{recursive:true});
 if(registered){
  cpSync(join(root,'bot','tests','veilkeeper2'),join(path,'bot','tests','veilkeeper2'),{recursive:true});
  const deps=join(root,'bot','node_modules');
  assert.ok(existsSync(deps),'Registered tests require installed dependencies');
  symlinkSync(deps,join(path,'bot','node_modules'),process.platform==='win32'?'junction':'dir');
 }
 const data=sourceFixturePackage();
 mutate?.(data);
 writeFileSync(join(path,opsPath),JSON.stringify(data.operations));
 writeFileSync(join(path,catalogPath),JSON.stringify(data.catalog));
 return {path,...data};
}
