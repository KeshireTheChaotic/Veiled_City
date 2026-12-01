import {readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
const error=code=>Object.assign(new Error(code),{code});

/** Responses client over the ChatGPT sign-in held by the Codex CLI, for
 * inference testing only. The access token is read from the Codex auth file
 * on each request and is never logged, returned or persisted; refreshing it
 * stays with the Codex CLI (`codex login`). Only the final completed response
 * of the event stream is returned, in Responses API shape. */
export function createChatGptOAuthClient({authFile=join(homedir(),'.codex','auth.json'),baseUrl='https://chatgpt.com/backend-api/codex',fetchImpl=fetch}={}){
 function credentials(){
  let auth;try{auth=JSON.parse(readFileSync(authFile,'utf8'));}catch{throw error('chatgpt_auth_unavailable');}
  const t=auth?.tokens;
  if(auth?.auth_mode!=='chatgpt'||typeof t?.access_token!=='string'||!t.access_token||typeof t.account_id!=='string'||!t.account_id)throw error('chatgpt_auth_unavailable');
  return {token:t.access_token,account:t.account_id};
 }
 async function create(body,{signal,timeout}={}){
  const {token,account}=credentials(),deadline=Number.isSafeInteger(timeout)?AbortSignal.timeout(timeout):null;
  const combined=signal&&deadline?AbortSignal.any([signal,deadline]):signal??deadline??undefined;
  const response=await fetchImpl(baseUrl+'/responses',{method:'POST',signal:combined,headers:{'Content-Type':'application/json',Accept:'text/event-stream',Authorization:'Bearer '+token,'chatgpt-account-id':account,originator:'codex_cli_rs'},body:JSON.stringify({...body,stream:true})});
  if(response.status===401||response.status===403)throw error('chatgpt_auth_rejected');
  // The server's error text names the rejected field; it never contains the token.
  if(!response.ok)throw Object.assign(error('chatgpt_http_'+response.status),{detail:(await response.text()).slice(0,500)});
  let completed=null;
  for(const line of (await response.text()).split('\n')){
   if(!line.startsWith('data:'))continue;
   let event;try{event=JSON.parse(line.slice(5));}catch{continue;}
   if(event?.type==='response.completed')completed=event.response;
   else if(event?.type==='response.failed'||event?.type==='error')throw error('chatgpt_response_failed');
  }
  if(!completed)throw error('chatgpt_response_incomplete');
  return completed;
 }
 return Object.freeze({responses:Object.freeze({create})});
}
