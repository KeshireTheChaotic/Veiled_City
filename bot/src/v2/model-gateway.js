import {performance} from 'node:perf_hooks';
import {GENERIC_TOOL_CONTRACTS} from './tool-contracts.js';
import {gmConversationInstructions} from './conversation-instructions.js';
import {MATERIAL_INSTRUCTIONS,parseMaterialOutput} from './semantic-material.js';

const fail=code=>Object.assign(new Error(code),{code});

/** Shared bounded transport loop only. The caller validates its opaque context;
 * returned text and tool results carry no audience, publication or effect grant. */
export async function runModelConversation({provider,instructions,packet,capabilities=null,validate,signal,materialProtocol=false}){
  if(typeof provider?.generate!=='function'||typeof instructions!=='string'||typeof validate!=='function'||capabilities!==null&&(Object.keys(capabilities).sort().join(',')!==GENERIC_TOOL_CONTRACTS.map(t=>t.name).sort().join(',')||Object.values(capabilities).some(f=>typeof f!=='function')))throw new TypeError('Native context validation and exactly four capabilities required');
    let result,continuation,modelCalls=0,toolCalls=0;const usage={},history=[],completed=new Map();
    while(modelCalls<6){
      validate();
      try{result=await provider.generate({instructions,context:packet,signal,...(materialProtocol?{materialProtocol:true}:{}),...(continuation?{continuation}:{}),
        ...(capabilities?{tools:GENERIC_TOOL_CONTRACTS,history:structuredClone(history)}:{})});modelCalls++;}
      catch{throw fail(signal?.aborted?'generation_aborted':'generation_failed');}
      continuation=result?.continuation;
      validate();
      for(const key of ['inputTokens','outputTokens','cost'])if(Number.isFinite(result?.usage?.[key])&&result.usage[key]>=0)usage[key]=(usage[key]??0)+result.usage[key];
      if(result?.toolCalls===undefined||Array.isArray(result.toolCalls)&&result.toolCalls.length===0)break;
      if(!capabilities||!Array.isArray(result.toolCalls)||!result.toolCalls.length||result.toolCalls.length>4)throw fail('invalid_tool_batch');
      if(modelCalls===6||toolCalls+result.toolCalls.length>16)throw fail('tool_budget_exhausted');
      let calls;
      try{calls=JSON.parse(JSON.stringify(result.toolCalls));if(JSON.stringify(calls).length>128000)throw new Error();}catch{throw fail('invalid_tool_batch');}
      const results=[];
      for(const call of calls){
        validate();toolCalls++;
        if(!call||Object.keys(call).sort().join(',')!=='arguments,id,name'||typeof call.id!=='string'||!call.id||call.id.length>256||typeof call.name!=='string')throw fail('invalid_tool_call');
        const fingerprint=JSON.stringify([call.name,call.arguments]),prior=completed.get(call.id);let output;
        if(prior){if(prior.fingerprint!==fingerprint)throw fail('tool_call_replay_conflict');output=prior.output;}
        else{
          if(!Object.hasOwn(capabilities,call.name))output={status:'blocked',code:'unknown_capability'};
          else try{output=await capabilities[call.name](call.arguments);}catch{output={status:'blocked',code:'native_capability_failed'};}
          validate();completed.set(call.id,{fingerprint,output});
        }
        results.push({id:call.id,name:call.name,result:output});
      }
      history.push({toolCalls:calls,toolResults:results});
    }
    validate();
    if(materialProtocol){const material=parseMaterialOutput(result);return {...material,modelCalls,toolCalls,usage};}
    if(!result||typeof result.text!=='string'||!result.text.trim()||result.text.length>20000)throw fail('invalid_model_draft');
  return {text:result.text,modelCalls,toolCalls,usage};
}

/** Ordinary speech takes one inference; optional native tool rounds are bounded.
 * Provider responses use {text,usage} or {toolCalls:[{id,name,arguments}],usage}.
 * Its result remains an unverified draft, never a publication grant.
 */
export function createModelGateway({contextAuthority,provider,clock=()=>performance.now()}){
  if(typeof contextAuthority?.inspect!=='function'||typeof provider?.generate!=='function')throw new TypeError('Scoped context authority and model provider required');
  const drafts=new WeakMap();
  async function generate(grant,{signal,capabilities=null,validateContext=()=>{},intent=null,conditionState=null,table=null}={}){
    signal?.throwIfAborted();
    if(typeof validateContext!=='function'||capabilities!==null&&(Object.keys(capabilities).sort().join(',')!==GENERIC_TOOL_CONTRACTS.map(t=>t.name).sort().join(',')||Object.values(capabilities).some(f=>typeof f!=='function')))throw new TypeError('Exactly four native capabilities required');
    const base=contextAuthority.inspect(grant),packet={...base,...(intent?{native_intent_resolution:intent}:{}),...(conditionState?{native_condition_state:conditionState}:{}),...(table?{present_characters:table.characters,...(table.assembly?{opening_style:table.assembly}:{})}:{})},started=clock();
    if(packet.visibility==='npc_private'||packet.visibility==='gm_private')throw fail('private_context_is_not_audience_context');
    const validate=()=>{signal?.throwIfAborted();contextAuthority.inspect(grant);validateContext();};
    const {text,materialClaims,modelCalls,toolCalls,usage}=await runModelConversation({provider,instructions:gmConversationInstructions(packet)+(intent?"\nThe native_intent_resolution is the GM adjudication of the current message. not_applicable means do not resolve movement or condition recovery; answer a question or portray ordinary fiction without inventing a move. unresolved means no supported completion: leave the attempt open and portray only external circumstances; do not add PC preparations or partial movement. awaiting_roll means a native roll plan exists but no dice or effects are committed; describe the external scene and uncertainty without adding preparatory PC movement, speech, feelings, or saying the action succeeds or fails, and let the separate native notice present the exact terms. If the receipt operation is owner_experience_offer, acknowledge that the Experience is relevant to the existing attempt, not a new action; its optional control will be presented separately, and no Hope has been spent. If the receipt operation is owner_help_invitation, the speaker has offered assistance, but the GM has not confirmed any peer's pending roll or their consent. Acknowledge only the proposed assistance, do not say the target is waiting, accepts, acts, or that Help is applied. A separate optional share-and-cost button follows; nothing has been spent or rolled. committed means describe only the declared action and exact native receipt. Use its ref and effects for mechanical material claims. Do not call another no-roll action or contradict the decision.":"")+(conditionState?"\nThe native_condition_state is verified current status for the owner-private delivered reaction conditions listed, not an exhaustive character sheet. Use active/cleared/expired status and the stated expiry rule in preference to older narrative memories. until_cleared does not expire with elapsed time; next_spotlight expires at the relevant NPC spotlight, not a player turn. Do not invent other expiry rules. Do not invent another clear or effect. An absent condition is not evidence of absence. Do not reveal internal references.":"")+"\n"+MATERIAL_INSTRUCTIONS,packet,capabilities,validate,signal,materialProtocol:true});
    const draft=Object.freeze(Object.create(null));
    const pendingRollStakes=intent?.status==='awaiting_roll'&&intent.receipt?.operation==='owner_action_roll_preparation'&&intent.receipt.effects_committed===false&&intent.receipt.source_ref===packet.source_ref&&typeof intent.receipt.stakes==='string'&&intent.receipt.stakes.trim()?intent.receipt.stakes:null;
    drafts.set(draft,Object.freeze({grant,text,...(pendingRollStakes?{pendingRollStakes}:{}),materialClaims:structuredClone(materialClaims),traceId:packet.trace_id,modelCalls,toolCalls,validateContext,elapsedMs:Math.max(0,clock()-started),usage:Object.freeze(usage)}));
    return draft;
  }
  function inspect(draft){
    const row=draft&&drafts.get(draft);if(!row)throw fail('unissued_model_draft');
    contextAuthority.inspect(row.grant);row.validateContext();return row;
  }
  return Object.freeze({generate,inspect});
}
