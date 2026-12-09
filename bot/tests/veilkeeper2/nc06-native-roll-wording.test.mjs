// NC6 independent check of NC4 07c5c372: the no-physical-dice rule coexists with native roll-notice guidance.
import test from 'node:test';import assert from 'node:assert/strict';
import {gmConversationInstructions,pendingNarrationPresentation} from '../../src/v2/conversation-instructions.js';
test('NC6 the no-physical-dice rule is conditional and keeps the native roll notice as the dice path',()=>{
 const base=gmConversationInstructions({utterance:'I search the shelves.'}),awaiting=base+pendingNarrationPresentation('awaiting_roll');
 assert.match(base,/only native roll controls draw dice\./);
 assert.match(base,/If no native roll was prepared for an uncertain attempt, describe the situation and leave the attempt open/);
 assert.match(awaiting,/The separate native roll notice presents the exact approved stakes and terms/);
 // No blanket ban on mentioning a prepared native roll or its terms.
 assert.doesNotMatch(base,/never (mention|refer to) (a|the) (native )?roll/i);
});
