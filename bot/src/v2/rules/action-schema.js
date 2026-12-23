// Rule reference (native audit):
// Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 1, 2, 6, 7: control, attendance, knowledge and resource authority
// ENGINE/PERSISTENCE_SCHEMA.md: Save rule and Never cross the firewall. Infrastructure delegates specific mechanics
// no independent SRD rule asserted.
/** One schema definition for the native store and explicit offline adoption.
 * This contains no gameplay migrations, balance defaults or mutation authority. */
export const ACTION_BASE_SCHEMA=Object.freeze({
 vk3_actions:'campaign TEXT,id TEXT,data TEXT,PRIMARY KEY(campaign,id)',
 vk3_action_events:'campaign TEXT,source TEXT,data TEXT,PRIMARY KEY(campaign,source)',
 vk3_action_hope:'campaign TEXT,actor TEXT,data TEXT,PRIMARY KEY(campaign,actor)',
 vk3_cost_terms:'campaign TEXT,action TEXT,data TEXT,PRIMARY KEY(campaign,action)',
 vk3_cost_consents:'campaign TEXT,id TEXT,data TEXT,PRIMARY KEY(campaign,id)',
 vk3_pc_defenses:'campaign TEXT,actor TEXT,data TEXT,PRIMARY KEY(campaign,actor)',
 vk3_pc_life:'campaign TEXT,actor TEXT,data TEXT,PRIMARY KEY(campaign,actor)'
});
export const ACTION_RULES_SCHEMA=Object.freeze({
 vk3_fear_pool:'campaign TEXT PRIMARY KEY,amount INTEGER',
 vk3_fear_reservations:'campaign TEXT,request TEXT,data TEXT,PRIMARY KEY(campaign,request)',
 vk3_requests:'campaign TEXT,id TEXT,data TEXT,PRIMARY KEY(campaign,id)',
 vk3_roll_events:'sequence INTEGER PRIMARY KEY,campaign TEXT,request TEXT,kind TEXT,id TEXT,data TEXT,UNIQUE(campaign,request,kind),UNIQUE(campaign,id)',
 vk3_roll_fear_holds:'campaign TEXT,request TEXT,data TEXT,PRIMARY KEY(campaign,request)'
});
export const actionTableSql=(name,{ifNotExists=false}={})=>{
 const fields=Object.hasOwn(ACTION_BASE_SCHEMA,name)?ACTION_BASE_SCHEMA[name]:Object.hasOwn(ACTION_RULES_SCHEMA,name)?ACTION_RULES_SCHEMA[name]:null;
 if(!fields)throw new Error('Known native action table required');
 return `CREATE TABLE ${ifNotExists?'IF NOT EXISTS ':''}${name}(${fields})`;
};
