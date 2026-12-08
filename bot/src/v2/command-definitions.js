import {buildCommands as buildLegacyCommands} from '../frameworks/discord/command-definitions.js';
import {assertValidCommandSchema} from '../frameworks/discord/command-schema.js';

// Migration-only schema reuse. No legacy handler or GM pipeline is imported.
const string=(name,description,required=true,digest=false)=>({type:3,name,description,required,...(digest?{max_length:64,min_length:64}:{})});
const sub=(name,description,...options)=>({type:1,name,description,options});
export function buildNativeCommands({featureRollsEnabled=true,qualificationSetupEnabled=false}={}){
  const commands=JSON.parse(JSON.stringify(buildLegacyCommands()));
  const command=name=>{const row=commands.find(c=>c.name===name);if(!row)throw new Error(`Missing baseline command ${name}`);return row;};
  const start=command('vc-session').options.find(s=>s.name==='start');
  if(!start||start.options.some(o=>o.name==='campaign-roster'))throw Error('Unexpected session-start schema');
  start.options.push({...string('campaign-roster','Initial mechanical campaign roster: reviewed comma-separated native PC IDs',false),max_length:6000},{type:5,name:'party-channel',description:'Explicitly register this channel as shared scene play',required:false});
  for(const name of ['absent','leave']){
    const row=command('vc-session').options.find(s=>s.name===name);
    if(!row||row.options.some(o=>o.name==='character'))throw new Error('Unexpected baseline attendance schema');
    row.options.push(string('character','Owned character name; defaults to your only active character',false));
  }
  command('vc-character').options.push(sub('import-reconcile','Check a saved character admission without importing again',string('interaction','Original character import interaction ID')));
  command('vc-player').options.push(sub('canon-propose','Privately suggest character canon; does not establish world truth',string('key','Canonical proposition key'),{...string('value','Your exact proposed value'),max_length:4000},string('character','Owned character; defaults to your only active character',false)));
  const player=command('vc-player'),privateIndex=player.options.findIndex(s=>s.name==='private-channel');
  if(privateIndex<0)throw new Error('Missing baseline owner private-channel command');
  player.options.splice(privateIndex+1,0,
    sub('allies','Declare your complete current scene ally roster privately',string('actors','Comma-separated character IDs, or none'),string('character','Your owned character, if needed',false)),sub('death-review',"Privately review your character's death choice for a pending incoming attack",string('request','Death request id from the prompt (incoming-death:...)')),
    sub('death-refresh','Replace your expired death-choice controls; saved choices are kept',string('request','Death request id from the prompt (incoming-death:...)'),string('prompt','Prompt id of the expired controls')),
    sub('death-reconcile','Check the saved outcome of a death-choice click that showed no confirmation',string('interaction','Interaction id of that click')),
    sub('cost-reconcile','Check a saved cost decision after an uncertain confirmation',string('interaction','Saved interaction id; defaults to your only unresolved cost in this channel',false)));
  command('vc-gm').options.push(
    sub('session-reopen','Reopen a session that was ended with /vc-session end',string('session','Session id')),
    sub('register-character','Register an existing character to its owner in the active scene',string('character','Character id')),
    sub('rebind-character','Point a registered character at its current owner, in place',string('character','Character id')),
    sub('bootstrap-preview',"Privately preview a character's saved sheet before approving its native state",string('character','Character id')),
    sub('bootstrap-review',"Approve the exact previewed sheet and create the character's native state",string('character','Character id'),string('snapshot','Snapshot hash shown by bootstrap-preview',true,true)));
  command('vc-gm').options.push(sub('canon-review','Administer an imported protected canon proposal; never narrative approval',string('character','Character id'),string('proposal','Pending canon proposal id'),{...string('resolution','Protected proposal decision'),choices:['accept','reject','custom'].map(name=>({name,value:name}))},string('revision','Current canon revision; use 0 if no entry exists'),{...string('value','Custom value for a custom resolution',false),max_length:4000},{...string('note','Administrative decision note',false),max_length:4000},{...string('visibility','Stored canon classification; does not publish it',false),choices:['gm','party','public'].map(name=>({name,value:name}))},{type:5,name:'replace',description:'Explicitly replace a conflicting existing canonical value',required:false}));
  if(featureRollsEnabled)command('vc-roll').options.push(sub('resolve','Roll the confirmed native request',string('request','Native request reference shown in the roll notice')),sub('reconcile','Recover a recorded native roll without rolling again',string('request','Native request reference shown in the roll notice')),sub('defense-reconcile','Resume an interrupted native defense using your recorded choices',string('request','Native request reference shown in the roll notice')),sub('withdraw','Withdraw an unrolled action without undoing committed consequences',string('request','Native request reference shown in the roll notice')),sub('experience','Spend 1 Hope on a relevant Experience if approved; no dice yet',string('request','Native request reference shown in the roll notice'),{...string('name','Exact Experience name on your sheet'),max_length:100},{...string('reason','Why this Experience applies to your declared attempt'),max_length:500}));
  if(qualificationSetupEnabled)command('vc-gm').options.push(sub('qualification-import','Admit the reviewed local synthetic sheet in a restricted test',string('snapshot','SHA-256 of the reviewed local synthetic packet',true,true)));
  assertValidCommandSchema(commands);return commands;
}
