/* Orbiqra automation insights. Deterministic, private, per-workspace analysis. */
const CLOSED = new Set(['Won','Lost']);
const DAY = 86400000;
const ymd = d => new Date(d).toISOString().slice(0,10);
function daysSince(value, now) {
  if (!value || Number.isNaN(Date.parse(value))) return null;
  return Math.floor((now - Date.parse(value)) / DAY);
}
export function analyseWorkspace(leads, quotes, tasks, now = Date.now()) {
  const active = leads.filter(x => !CLOSED.has(x.status));
  const openTasks = tasks.filter(x => x.status !== 'Done');
  const due = openTasks.filter(x => x.due && x.due <= ymd(now));
  const value = active.reduce((sum,x) => sum + (Number(x.value)||0), 0);
  const priorities = active.map(x => {
    const stage = x.status || 'New';
    const followup = x.nextFollowup ? daysSince(x.nextFollowup,now) : null;
    const updated = daysSince(x.updatedAt || x.createdAt,now);
    let score = Math.min(30, Math.floor(Math.max(0,Number(x.value)||0)/2000)*3);
    if (stage === 'Qualified' || stage === 'Quoted') score += 25;
    else if (stage === 'Contacted') score += 15;
    else score += 10;
    if (followup !== null && followup >= 0) score += 35;
    else if (followup !== null && followup >= -3) score += 18;
    if (updated !== null && updated >= 7) score += 15;
    if (updated !== null && updated >= 14) score += 10;
    return {id:x.id,name:x.name || 'Unnamed lead',service:x.service||'',status:stage,value:Number(x.value)||0,score:Math.max(0,Math.min(100,score)),reason:followup!==null&&followup>=0?'Follow-up due':stage==='Quoted'?'Quote ready for a decision':updated!==null&&updated>=7?'No recent activity':'Keep the conversation moving',nextFollowup:x.nextFollowup||null};
  }).sort((a,b)=>b.score-a.score||b.value-a.value);
  const taskSuggestions = priorities.filter(x=>x.score>=30).slice(0,6).map(x=>({
    leadId:x.id,
    title:'Follow up: '+x.name.slice(0,105),
    due:ymd(now),
    notes:'Suggested from opportunity stage '+x.status+'. '+x.reason+'. Review before creating.',
    score:x.score,
    reason:x.reason,
    alreadyExists:openTasks.some(t=>t.leadId===x.id && /^follow up:/i.test(t.title||''))
  }));
  const available = taskSuggestions.filter(x=>!x.alreadyExists);
  return {summary:{totalLeads:leads.length,activeLeads:active.length,openQuotes:quotes.filter(x=>!['Accepted','Declined'].includes(x.status)).length,pipelineValue:value,openTasks:openTasks.length,tasksDue:due.length,highPriority:priorities.filter(x=>x.score>=65).length},priorities:priorities.slice(0,12),suggestions:available,generatedAt:new Date(now).toISOString(),scoring:'Rule-based priority scoring, not a predictive AI model. No customer data is sent to a third party for this analysis.'};
}
