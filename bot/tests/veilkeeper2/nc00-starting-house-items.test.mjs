import test from 'node:test';
import assert from 'node:assert/strict';
import {startingInventoryChoice,validateStartingInventory} from '../../src/v2/starting-character-terms.js';
// Owner ruling 2026-12-15: house occult items may be chosen at creation.
const pick=(name,i)=>startingInventoryChoice({name,quantity:1,equipped:false},i);
test('house occult items are allowed at creation beside exactly one SRD potion',()=>{
 const items=['Black Salt Ampoule',"Mourner's Candle",'Veil Chalk','Minor Stamina Potion'].map(pick);
 assert.equal(items.length,4);assert.doesNotThrow(()=>validateStartingInventory(items));
});
test('SRD consumables other than the starting potion stay refused, and one potion is still required',()=>{
 assert.throws(()=>pick('Major Health Potion',0),/Unsupported starting inventory source/);
 assert.throws(()=>validateStartingInventory([pick('Black Salt Ampoule',0)]),/Choose one starting/);
 assert.throws(()=>validateStartingInventory(['Minor Health Potion','Minor Stamina Potion'].map(pick)),/Choose one starting/);
});
