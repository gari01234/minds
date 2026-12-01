// Office · Threads in Work (Gari, 01.12.2026: a colleague's thread never got an answer). The scoped provider conversation
// of a work thread needs a lease on the conversation row, which the Office does not grant its members; the turn failed
// with «conversation_lock: permission denied for table conversations». In the Office a thread now uses the bounded history
// of the main chat (its recent messages from the database). Window keeps its scoped thread conversation.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {interactiveTurnContract} from '../supabase/functions/_shared/turn-capability-contract.mjs';

const chat=readFileSync(new URL('../supabase/functions/isabella-chat/index.ts',import.meta.url),'utf8');

test('the contract still asks for a scoped thread conversation; the Office profile turns it into bounded history',()=>{
  assert.equal(interactiveTurnContract({surface:'chat_browser',workThread:true}).provider_history,'scoped_work_thread');
  assert.equal(interactiveTurnContract({surface:'chat_browser',workThread:false}).provider_history,'bounded_scoped');
  const at=chat.indexOf('let boundedGlobalChat=turnContract.provider_history==="bounded_scoped";');
  const office=chat.indexOf('if(assistantProfile.multi_user&&turnContract.provider_history==="scoped_work_thread")boundedGlobalChat=true;');
  assert.ok(at>0&&office>at,'decided right after the contract');
  assert.ok(chat.indexOf('const assistantProfile=resolveAssistantProfile(')<at,'the profile is known by then');
  // Bounded turns never open or lease a provider conversation; the thread's messages come from its own scope.
  assert.match(chat,/if\(!background&&!boundedGlobalChat\)\{\n    try\{\n      conversationInfo=activeConversation=await getOrCreateOpenAIConversation\(/);
  assert.match(chat,/recentConversation\(req,effectiveMessage,currentWorkThread\?\.conversation_id\|\|null,exposureScope\.key,!currentWorkThread\)/);
});
