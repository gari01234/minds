// Whose tasks does the assistant speak about? In Window, the owner's. In the Office, the rule of «Heute» (Gari, 23.11.2026): those a member is
// responsible for, and those they created that nobody is responsible for. Until 23.12.2026 the agenda of the chat held everybody's tasks, and
// every look in the background (overdue notice, first word of the day, voice, routines) went by who had typed the task: whoever got one
// assigned never heard of it, and whoever assigned it was reminded of it.
const TEAM='team:minds_work_task_assignees!minds_work_task_assignees_task_id_fkey';
const byDate=(a,b)=>(a.due_date?0:1)-(b.due_date?0:1)||String(a.due_date||'').localeCompare(String(b.due_date||''));
/** Open to a session or a service client: it always asks for this one person. shape() adds filters and order; it runs on each part.
 * @param {any} sb @param {string} userId @param {{multi_user?:boolean}|null|undefined} profile @param {string} cols
 * @param {(q:any)=>any} shape @param {number} [limit] @returns {Promise<{data:any[]|null,error:any}>} */
export async function ownTasks(sb,userId,profile,cols,shape,limit=40){
  const from=extra=>sb.from('isabella_tasks').select(cols+extra);
  if(!profile?.multi_user)return shape(from('').eq('user_id',userId)).limit(limit);
  const [given,created]=await Promise.all([
    shape(from(','+TEAM+'!inner(person_id)').eq('team.person_id',userId)).limit(limit),
    shape(from(','+TEAM+'()').eq('user_id',userId).is('team',null)).limit(limit)
  ]);
  const error=given.error||created.error;
  if(error)return {data:null,error};
  return {data:[...(given.data||[]),...(created.data||[])].map(({team:_team,...row})=>row).sort(byDate).slice(0,limit),error:null};
}
/** Which of these rows (with id and user_id) are this member's, by the same rule. Without an answer from the database: null, never a guess.
 * @param {any} sb @param {string} userId @param {any[]} rows @returns {Promise<Set<string>|null>} */
export async function ownTaskIds(sb,userId,rows){
  const ids=[...new Set((rows||[]).map(r=>r&&r.id).filter(Boolean))].slice(0,200);
  if(!ids.length)return new Set();
  const {data,error}=await sb.from('minds_work_task_assignees').select('task_id,person_id').in('task_id',ids);
  if(error)return null;
  const team=new Map();for(const a of data||[])team.set(a.task_id,[...(team.get(a.task_id)||[]),a.person_id]);
  return new Set(rows.filter(r=>team.has(r.id)?team.get(r.id).includes(userId):r.user_id===userId).map(r=>r.id));
}
