import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createSourceFixturePackage} from './helpers/nc05-source-overlay.mjs';
test('NC5 renamed Quick requires complete consistent owned provenance',async t=>{
 const {path,fixtures:[q]}=createSourceFixturePackage(t);
 const module=async file=>import(pathToFileURL(join(path,'bot/src/v2/rules',file)).href);
 const {inventoryExchangeCatalog}=await module('inventory-catalog.js'),{sheetWeapons}=await module('pc-attack.js'),{hasQuick}=await module('srd-quick-weapon-profiles.js');
 const row=inventoryExchangeCatalog(q.name);
 const eligible=item=>{const sheet={inventory:[item]},weapon=sheetWeapons(sheet).find(w=>w.itemHash);return hasQuick(weapon,sheet);};
 const owned={...row,id:'owned-alias',equipped:true};
 assert.equal(eligible(owned),true);
 for(const change of [{page:57},{house:'forged'},{page:null}])assert.equal(eligible({...owned,...change}),false);
 const omitted={...owned};delete omitted.page;assert.equal(eligible(omitted),false);
 const canonical={...inventoryExchangeCatalog('Katana'),id:'owned-legacy',equipped:true};delete canonical.page;
 assert.equal(eligible(canonical),true);assert.equal(eligible({...canonical,page:57}),false);
});
