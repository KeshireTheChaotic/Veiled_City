// A current-only supplemental window proves the exact native window the
// planner consumes. It contributes no independent conditions or authority.
import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function verifyConditionWindowPair(native,supplement){
 if(!Object.hasOwn(supplement??{},'sourceKind')&&!Object.hasOwn(supplement??{},'nativeWindowHash'))return;
 const family=native?.family==='native_npc_condition'?'native_mixed_condition':native?.family==='native_pc_reaction_condition'?'pc_native_condition':null;
 if(!family||native.complete!==true||!Array.isArray(native.conditions)||supplement?.sourceKind!=='current_native_only'||supplement.family!==family||supplement.complete!==true||!Array.isArray(supplement.refs)||supplement.refs.length||!Array.isArray(supplement.conditions)||supplement.conditions.length||supplement.nativeWindowHash!==hash(native))throw Error('Exact current native condition window proof required');
}
