/* Orbiqra — production pilot frontend. No fake data, all writes go through authenticated APIs. */
const state = { user: null, records: { leads: [], quotes: [], tasks: [] }, members: [], page: 'overview', search: '', modal: null, billing: null, automation: null, aiReply: '', ready: false };
const $ = (id) => document.getElementById(id);
const h = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (v) => new Intl.NumberFormat('en-US', { style:'currency', currency:'USD', maximumFractionDigits:0 }).format(Number(v || 0));
const dateLabel = (s) => s ? new Date(`${s}T12:00:00`).toLocaleDateString('en-US', { month:'short', day:'numeric', year:'numeric' }) : '—';
const STATUS = ['New', 'Contacted', 'Qualified', 'Quoted', 'Won', 'Lost'];
const NAV = [ ['overview','Overview','layout-dashboard'], ['automation','AI Automation','sparkles'], ['leads','Leads','users'], ['pipeline','Sales Pipeline','layers'], ['quotes','Quotes','file-text'], ['tasks','Follow-ups','clock'], ['team','Team','user-round-plus'], ['billing','Billing','credit-card'], ['settings','Settings','settings'] ];

/* Stroke-only icons drawn in SVG; soft 3D depth comes from CSS rather than filled glyphs. */
const GLASS_ICON_PATHS = Object.freeze({
  'layout-dashboard':'<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
  'users':'<path d="M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 20v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  'user-round-plus':'<path d="M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"/><circle cx="9.5" cy="7" r="4"/><path d="M19 8v6m-3-3h6"/>',
  'layers':'<path d="m12 2 9.5 5.5L12 13 2.5 7.5 12 2Z"/><path d="m2.5 12 9.5 5.5 9.5-5.5M2.5 16.5 12 22l9.5-5.5"/>',
  'file-text':'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h8"/>',
  'clock':'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  'credit-card':'<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6.5 15.5h4"/>',
  'settings':'<path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z"/><path d="m19.4 15 .9 1.6-1.7 2.9-1.8-.1a8 8 0 0 1-1.7 1l-.9 1.6h-3.4l-.9-1.6a8 8 0 0 1-1.7-1l-1.8.1-1.7-2.9.9-1.6a8 8 0 0 1 0-2l-.9-1.6 1.7-2.9 1.8.1a8 8 0 0 1 1.7-1l.9-1.6h3.4l.9 1.6a8 8 0 0 1 1.7 1l1.8-.1 1.7 2.9-.9 1.6a8 8 0 0 1 0 2Z"/>',
  'arrow-up-right':'<path d="M7 17 17 7M7 7h10v10"/>',
  'chevron-down':'<path d="m6 9 6 6 6-6"/>',
  'check-circle':'<circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  'sparkles':'<path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3ZM19 17l.7 2.3L22 20l-2.3.7L19 23l-.7-2.3L16 20l2.3-.7L19 17Z"/>',
  'search':'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  'plus':'<path d="M12 5v14M5 12h14"/>'
});
function glassOutlineIcon(icon, size=20){
  const paths=GLASS_ICON_PATHS[icon] || GLASS_ICON_PATHS['layers'];
  return '<svg class="glass-outline-svg" width="'+Number(size)+'" height="'+Number(size)+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+paths+'</svg>';
}

const LABELS = { automation:['AI Automation','Priority insights, suggested workflows and an optional AI writing copilot.'],overview:['Overview','A clearer view of your business.'],leads:['Lead Management','Your customer inquiries and new opportunities.'],pipeline:['Sales Pipeline','Move opportunities through the sales process.'],quotes:['Quotes & Estimates','Keep pricing and proposals organized.'],tasks:['Follow-up Tasks','Stay ahead of callbacks and next steps.'],team:['Team Members','Invite your colleagues into the same workspace.'],billing:['Billing & Plans','Manage your workspace subscription and payment method.'],settings:['Settings','Keep your workspace and account secure.'] };
function toast(message, type = 'success') { const el = document.createElement('div'); el.className = `toast ${type}`; el.textContent = message; $('toasts').appendChild(el); setTimeout(() => el.remove(), 4500); }
function loading(el = 'app-body') { $(el).innerHTML = '<div class="loading">Loading your workspace…</div>'; }
async function api(url, method = 'GET', data) {
  let response;
  try { response = await fetch(url, { method, credentials:'same-origin', cache:'no-store', headers: data ? { 'Content-Type':'application/json' } : {}, body:data ? JSON.stringify(data) : undefined }); }
  catch { throw new Error('Network error. Check your internet connection and try again.'); }
  let json = {};
  try { json = await response.json(); } catch { /* avoid exposing internal errors */ }
  if (!response.ok) {
    if (response.status === 401 && !url.startsWith('/api/auth')) { state.user = null; location.hash = '#/login'; }
    throw new Error(json.error || `Request failed (${response.status})`);
  }
  return json;
}
async function loadSession() {
  try { const data = await api('/api/auth'); state.user = data.user; }
  catch { state.user = null; }
  state.ready = true;
}
function showView(view) {
  $('website').classList.toggle('hidden', view !== 'website');
  $('auth-view').classList.toggle('hidden', view !== 'auth');
  $('application').classList.toggle('hidden', view !== 'app');
  document.body.style.background = view === 'app' ? '#e9f0f2' : '#0b2632';
}
function routePath() {
  const hash = decodeURI(location.hash.substring(1));
  if (!hash.startsWith('/')) return { type:'website', path:hash };
  const raw = hash.split('?')[0];
  if (raw.startsWith('/app')) return {type:'app',page:raw.split('/')[2] || 'overview'};
  if (raw === '/login' || raw === '/signup') return {type:'auth',mode:raw.slice(1)};
  if (raw.startsWith('/join/')) return {type:'auth',mode:'signup',invite:raw.slice('/join/'.length)};
  return {type:'website'};
}
async function route() {
  if (!state.ready) return;
  const info = routePath();
  if (info.type === 'website') {showView('website'); return;}
  if (info.type === 'auth') {
    if (state.user && !info.invite) { location.hash='#/app/overview'; return; }
    showView('auth'); renderAuth(info.mode,info.invite); return;
  }
  if (!state.user) { location.hash = '#/login'; return; }
  showView('app');
  state.page = LABELS[info.page] ? info.page : 'overview';
  state.search = '';
  renderNav();
  $('app-title').textContent = LABELS[state.page][0];
  $('app-subtitle').textContent = LABELS[state.page][1];
  $('app-crumb').textContent = state.page.toUpperCase();
  $('workspace-name').textContent = state.user.orgName;
  $('workspace-avatar').textContent = (state.user.orgName || 'L').slice(0,1).toUpperCase();
  $('workspace-role').textContent = `${state.user.role} account`;
  $('head-actions').innerHTML = ['leads','quotes','tasks'].includes(state.page) ? `<button class="button button-accent" data-action="new-record" data-type="${state.page}">+ New ${state.page==='leads'?'lead':state.page==='quotes'?'quote':'task'}</button>` : '';
  loading();
  await refreshPage();
}
function renderAuth(mode, invite = '') {
  const signup = mode === 'signup';
  const join = Boolean(invite);
  const title = signup ? (join ? 'Join your team' : 'Create your workspace') : 'Welcome back';
  $('auth-form').innerHTML = `<h2>${title}</h2><p class="description">${signup ? (join ? 'Sign up with the email address your teammate invited.' : 'Your next customer deserves a better system. Start organizing your work today.') : 'Sign in to continue managing your leads, quotes and follow-ups.'}</p>
  <form class="form-stack" id="auth-entry">
    ${signup ? '<label class="field">Full name<input autocomplete="name" name="name" maxlength="120" required placeholder="Your full name"></label>' : ''}
    ${signup && !join ? '<label class="field">Business name<input name="orgName" maxlength="140" required placeholder="e.g. Summit Roofing Co."></label>' : ''}
    <label class="field">Work email<input autocomplete="email" name="email" type="email" required maxlength="160" placeholder="you@company.com"></label>
    <label class="field">Password<input autocomplete="${signup?'new-password':'current-password'}" name="password" type="password" required minlength="${signup?'12':'1'}" maxlength="128" placeholder="${signup?'At least 12 characters':'Your password'}"></label>
    ${signup ? '<p class="helper-text">Use a strong, unique password. Password-reset email is not available during early access.</p>' : ''}
    <div id="form-error" class="error-text hidden"></div><button class="button button-accent" type="submit">${signup ? 'Create account' : 'Sign in'} </button>
    ${signup ? '<div class="info-box">Your workspace starts empty. Customer information stays in private server-side storage, not your browser.</div>' : ''}
  </form><div class="auth-switch">${signup ? 'Already have an account? <a href="#/login">Log in</a>' : 'New to Orbiqra? <a href="#/signup">Create an account</a>'}</div>`;
  const form=$('auth-entry');
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const btn=form.querySelector('[type="submit"]'); btn.disabled=true; btn.textContent='Please wait…';
    const f=new FormData(form);
    const body={ action:signup?'register':'login', email:f.get('email'),password:f.get('password') };
    if(signup){body.name=f.get('name');if(!join)body.orgName=f.get('orgName');if(join)body.inviteCode=invite;}
    try { const d=await api('/api/auth','POST',body);state.user=d.user;toast(signup?'Workspace created successfully':'Welcome back');location.hash='#/app/overview'; }
    catch(err){const el=$('form-error');el.textContent=err.message;el.classList.remove('hidden');btn.disabled=false;btn.textContent=signup?'Create account':'Sign in';}
  });
}
function renderNav() {
  const grouped = [
    ['', NAV.slice(0,3)],
    ['SALES & ACTIVITY', NAV.slice(3,6)],
    ['ORGANIZATION', NAV.slice(6)]
  ];
  const link=([key,label,icon])=>'<a class="nav-link '+(state.page===key?'active':'')+'" href="#/app/'+key+'"><span class="navicon lp-icon-3d">'+glassOutlineIcon(icon,20)+'</span><span>'+label+'</span></a>';
  $('app-nav').innerHTML=grouped.map(([label,items])=>'<div class="nova-nav-group"><div class="nova-nav-group-title">'+label+'</div>'+items.map(link).join('')+'</div>').join('');
  $('mobile-app-menu').innerHTML=NAV.map(link).join('')+'<button data-action="logout">Sign out</button>';
  $('mobile-app-menu').classList.add('hidden');
}
async function refreshPage() {
  try {
    if (state.page==='automation') { const result=await api('/api/ai','POST',{action:'insights'}); state.automation=result.insights; }
    else if (state.page==='team') {state.members=(await api('/api/team')).members;}
    else if (state.page==='billing') {state.billing=await api('/api/billing');}
    else if (state.page!=='settings') {
      if (state.page==='overview') await Promise.all(['leads','quotes','tasks'].map(loadType));
      else if (state.page==='pipeline') await loadType('leads');
      else await loadType(state.page);
    }
    renderPage();
  } catch(e) { $('app-body').innerHTML=`<div class="panel empty-state"><h3>Could not load this page</h3><p>${h(e.message)}</p><button class="button button-light" data-action="refresh">Try again</button></div>`; }
}
async function loadType(type) {state.records[type] = (await api(`/api/records?type=${encodeURIComponent(type)}`)).records || [];}
function renderPage(){const content={automation:automationPage,overview:overviewPage,leads:leadsPage,pipeline:pipelinePage,quotes:quotesPage,tasks:tasksPage,team:teamPage,billing:billingPage,settings:settingsPage};$('app-body').innerHTML=content[state.page]();}
function automationPage(){
 const a=state.automation;
 if(!a) return '<div class="panel"><p>Loading automation workspace…</p></div>';
 const s=a.summary;
 const tiles=[['Active opportunities',s.activeLeads],['High-priority leads',s.highPriority],['Follow-ups due',s.tasksDue],['Open quotes',s.openQuotes]];
 const leadRows=a.priorities.length?a.priorities.map(l=>`<div class="ai-lead-row"><div><strong>${h(l.name)}</strong><small>${h(l.status)} · ${h(l.reason)}</small></div><div class="ai-score">${l.score}/100</div></div>`).join(''):'<p class="ai-muted">Add leads to see data-based priorities here.</p>';
 const actions=a.suggestions.length?a.suggestions.map((s,i)=>`<article class="ai-action"><div><strong>${h(s.title)}</strong><p>${h(s.reason)} · Due ${h(s.due)}</p></div><button class="button button-light button-small" data-action="ai-create-task" data-index="${i}">Create task</button></article>`).join(''):'<p class="ai-muted">No pending suggested follow-ups. Your active deals are organized.</p>';
 return `<div class="ai-workspace"><section class="ai-banner"><span class="ai-kicker">ORBIQRA AUTOMATION STUDIO</span><h2>Your business, one step ahead.</h2><p>See lead priorities, review follow-up suggestions and draft messages with an AI copilot when Gateway access is enabled.</p><div class="ai-banner-foot"><span>✦ Private workspace insights</span><span>◉ Human-approved actions</span></div></section>
 <div class="ai-metrics">${tiles.map(([name,val])=>`<article class="ai-metric"><small>${h(name)}</small><strong>${Number(val)||0}</strong></article>`).join('')}</div>
 <div class="ai-columns"><section class="panel ai-panel"><div class="panel-title"><div><h2>Priority opportunities</h2><p>Scored with transparent rules, not predictive AI</p></div></div>${leadRows}</section><section class="panel ai-panel"><div class="panel-title"><div><h2>Recommended actions</h2><p>Review and create a task with one click</p></div></div>${actions}</section></div>
 <section class="panel ai-compose"><div class="panel-title"><div><h2>AI writing copilot</h2><p>Prepare sales replies, outreach and follow-up drafts—nothing is sent automatically.</p></div><span class="ai-optional">AI GATEWAY</span></div><form id="ai-compose-form"><label class="field">What would you like help writing?<textarea id="ai-prompt" maxlength="1400" rows="4" required minlength="5" placeholder="Write a friendly follow-up message after sending a roofing estimate..."></textarea></label><div class="ai-form-footer"><small>Only your text and aggregate metrics are shared with the AI model. Review every draft before using it.</small><button class="button button-accent" type="submit">Generate draft ✦</button></div></form><div id="ai-result" class="ai-result" role="status" aria-live="polite" hidden></div></section>
 <p class="ai-privacy">${h(a.scoring)} Automated email/SMS sending and scheduled agents are not enabled.</p></div>`;
}
function actionEmpty(text,sub,record){return `<div class="empty-state"><div class="empty-icon lp-icon-3d">${glassOutlineIcon("layers",34)}</div><h3>${text}</h3><p>${sub}</p>${record?`<button class="button button-accent" data-action="new-record" data-type="${record}">+ Add your first ${record.slice(0,-1)}</button>`:''}</div>`;}
function statusTag(s){return `<span class="tag tag-${h(String(s).toLowerCase().replace(/\s+/g,'-'))}">${h(s)}</span>`;}
function initials(s){return h(String(s||'?').split(' ').slice(0,2).map(p=>p.charAt(0)).join('').toUpperCase());}
function leadRows(items){return `<div class="table-overflow"><table class="data-table"><thead><tr><th>Customer</th><th>Service</th><th>Opportunity</th><th>Stage</th><th>Follow-up</th><th>Actions</th></tr></thead><tbody>${items.map(x=>`<tr><td><div class="person-cell"><div class="person-avatar">${initials(x.name)}</div><div><strong>${h(x.name)}</strong><small>${h(x.company||x.email||'Direct inquiry')}</small></div></div></td><td>${h(x.service||'—')}</td><td><strong>${money(x.value)}</strong></td><td>${statusTag(x.status)}</td><td>${dateLabel(x.nextFollowup)}</td><td><div class="app-actions"><button class="action-btn" data-action="edit-record" data-type="leads" data-id="${h(x.id)}">Edit</button>${isAdmin()?`<button class="action-btn danger" data-action="delete-record" data-type="leads" data-id="${h(x.id)}">Delete</button>`:''}</div></td></tr>`).join('')}</tbody></table></div>`;}
function overviewPage(){
 const leads=state.records.leads, tasks=state.records.tasks, quotes=state.records.quotes;
 const active=leads.filter(x=>!['Won','Lost'].includes(x.status));
 const overdue=tasks.filter(x=>x.status!=='Done'&&x.due&&x.due<=new Date().toISOString().slice(0,10));
 const pipeline=active.reduce((n,x)=>n+Number(x.value||0),0);
 const stat=[['Total leads',leads.length,'users','All customer inquiries'],['Open opportunities',active.length,'layers','Active conversations'],['Pipeline value',money(pipeline),'credit-card','Estimated deal values'],['Tasks due',overdue.length,'clock','Due today or earlier']];
 const counts=STATUS.map(s=>[s,leads.filter(x=>x.status===s).length]);
 return `<div class="stat-grid">${stat.map(([l,v,ic,sub])=>`<div class="stat-panel"><span class="stat-icon lp-icon-3d">${glassOutlineIcon(ic,22)}</span><span>${l}</span><strong>${v}</strong><small>${sub}</small></div>`).join('')}</div>
 <div class="overview-grid"><section class="panel"><div class="panel-title"><div><h2>Recent opportunities</h2><p>Keep the conversation moving forward</p></div><button class="panel-link" data-action="nav" data-page="leads">All leads</button></div>${leads.length?leadRows([...leads].slice(0,5)):actionEmpty('No leads yet','Add your first real customer inquiry to get started.','leads')}</section><section class="panel"><div class="panel-title"><div><h2>Pipeline by stage</h2><p>Current opportunity distribution</p></div></div>${leads.length?`<div class="metric-list">${counts.map(([s,n])=>`<div><div class="metric-row"><span>${s}</span><b>${n}</b></div><div class="metric-bar"><span style="width:${leads.length?Math.round(n/leads.length*100):0}%"></span></div></div>`).join('')}</div>`:actionEmpty('Your pipeline is clear','Stage breakdowns will appear as leads come in.')}</section></div>
 <div class="overview-grid"><section class="panel"><div class="panel-title"><h2>Upcoming follow-ups</h2><button class="panel-link" data-action="nav" data-page="tasks">See all</button></div>${tasks.length?taskRows([...tasks].filter(x=>x.status!=='Done').slice(0,5)):actionEmpty('No follow-ups planned','Schedule tasks to stay on top of next steps.','tasks')}</section><section class="panel"><div class="panel-title"><h2>Quote status</h2><button class="panel-link" data-action="nav" data-page="quotes">See quotes</button></div>${quotes.length?`<div class="metric-list">${['Draft','Sent','Accepted','Declined'].map(s=>`<div class="metric-row"><span>${statusTag(s)}</span><b>${quotes.filter(q=>q.status===s).length}</b></div>`).join('')}</div>`:actionEmpty('No estimates created','Track quotes you prepare for your customers.','quotes')}</section></div>`;
}
function isAdmin(){return ['owner','admin'].includes(state.user?.role);}
function leadsPage(){return `<div class="panel"><div class="toolbar"><div class="toolbar-left"><input id="search-input" placeholder="Search name, company, service…" value="${h(state.search)}" aria-label="Search leads"><select id="stage-filter"><option value="">All stages</option>${STATUS.map(s=>`<option value="${s}">${s}</option>`).join('')}</select></div><div class="toolbar-right"><button class="button button-light button-small" data-action="export">↓ Export CSV</button></div></div><div id="leads-results">${filteredLeadContent()}</div></div>`;}
function filteredLeadContent(){const q=state.search.toLowerCase();const stage=$('stage-filter')?.value||'';const matches=state.records.leads.filter(x=>!stage||x.status===stage).filter(x=>[x.name,x.company,x.email,x.service,x.phone].some(v=>String(v||'').toLowerCase().includes(q)));return matches.length?leadRows(matches):actionEmpty(state.records.leads.length?'No leads match your search':'Build your first pipeline',state.records.leads.length?'Try another search or filter.':'Add a real customer inquiry to start managing your sales workflow.',state.records.leads.length?null:'leads');}
function pipelinePage(){const leads=state.records.leads;return `<div class="notice">Tip: Use the stage menu on each card to move an opportunity through the pipeline. All changes are saved to your workspace.</div><div class="pipeline-board">${STATUS.map(s=>{const items=leads.filter(x=>x.status===s);return `<section class="stage"><div class="stage-head"><span>${h(s)}</span><b>${items.length}</b></div>${items.map(x=>`<article class="pipeline-card"><strong>${h(x.name)}</strong><p>${h(x.service||x.company||'General inquiry')}</p><div class="money">${money(x.value)}</div><select data-action="stage-change" data-id="${x.id}" aria-label="Move ${h(x.name)} to stage">${STATUS.map(t=>`<option value="${t}" ${t===x.status?'selected':''}>${t}</option>`).join('')}</select><button class="action-btn" data-action="edit-record" data-type="leads" data-id="${x.id}">Details</button></article>`).join('')}${!items.length?'<p style="color:#8b9bab;font-size:12px;margin:10px">No leads</p>':''}</section>`}).join('')}</div>`;}
function quoteRows(items){return `<div class="table-overflow"><table class="data-table"><thead><tr><th>Estimate</th><th>Customer</th><th>Amount</th><th>Status</th><th>Valid until</th><th>Actions</th></tr></thead><tbody>${items.map(x=>`<tr><td><strong>${h(x.title)}</strong></td><td>${h(x.customer)}</td><td><strong>${money(x.amount)}</strong></td><td>${statusTag(x.status)}</td><td>${dateLabel(x.validUntil)}</td><td><div class="app-actions"><button class="action-btn" data-action="edit-record" data-type="quotes" data-id="${x.id}">Edit</button>${isAdmin()?`<button class="action-btn danger" data-action="delete-record" data-type="quotes" data-id="${x.id}">Delete</button>`:''}</div></td></tr>`).join('')}</tbody></table></div>`;}
function quotesPage(){const items=state.records.quotes;return `<div class="panel"><div class="panel-title"><div><h2>All estimates</h2><p>${items.length} saved quote${items.length===1?'':'s'} in your workspace</p></div></div>${items.length?quoteRows(items):actionEmpty('No estimates yet','Create your first quote to track pricing and follow-up status.','quotes')}</div>`;}
function taskRows(items){return `<div class="table-overflow"><table class="data-table"><thead><tr><th>Task</th><th>Due date</th><th>Status</th><th>Actions</th></tr></thead><tbody>${items.map(x=>`<tr><td><strong>${h(x.title)}</strong><br><span style="color:#91a0af;font-size:11px">${h(x.notes||'')}</span></td><td><span class="${x.status==='Done'?'task-done':'task-due'}">${dateLabel(x.due)}</span></td><td>${statusTag(x.status)}</td><td><div class="app-actions"><button class="action-btn" data-action="edit-record" data-type="tasks" data-id="${x.id}">Edit</button>${isAdmin()?`<button class="action-btn danger" data-action="delete-record" data-type="tasks" data-id="${x.id}">Delete</button>`:''}</div></td></tr>`).join('')}</tbody></table></div>`;}
function tasksPage(){const items=[...state.records.tasks].sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'));return `<div class="panel"><div class="panel-title"><div><h2>Callbacks & reminders</h2><p>Keep follow-up tasks visible until they are done</p></div></div>${items.length?taskRows(items):actionEmpty('Nothing to follow up on','Add a callback, appointment reminder or next-step task.','tasks')}</div>`;}
function teamPage(){return `<div class="settings-grid"><div class="panel"><div class="panel-title"><div><h2>People in your workspace</h2><p>Role-based access is enforced by the server</p></div></div>${state.members.length?`<div class="table-overflow"><table class="data-table"><thead><tr><th>Member</th><th>Role</th><th>Status</th><th></th></tr></thead><tbody>${state.members.map(x=>`<tr><td><div class="person-cell"><div class="person-avatar">${initials(x.name)}</div><div><strong>${h(x.name)}</strong><small>${h(x.email)}</small></div></div></td><td class="member-role">${h(x.role)}</td><td>${x.disabled?'<span class="tag tag-lost">Disabled</span>':'<span class="tag tag-won">Active</span>'}</td><td>${state.user.role==='owner'&&x.role!=='owner'&&!x.disabled?`<button class="action-btn danger" data-action="disable-member" data-email="${h(x.email)}">Disable</button>`:''}</td></tr>`).join('')}</tbody></table></div>`:actionEmpty('No team members','Invite colleagues to collaborate in your workspace.')}</div><div class="panel"><div class="panel-title"><h2>Invite a teammate</h2></div>${isAdmin()?`<form id="invite-form" class="form-stack"><label class="field">Teammate email<input type="email" name="email" required placeholder="coworker@company.com"></label><label class="field">Access role<select name="role"><option value="member">Member — manage records</option><option value="admin">Admin — manage records and invites</option></select></label><button class="button button-accent" type="submit">Generate invitation link</button></form><div id="invitation-link"></div><p class="subtle-note">Invitation links expire in 3 days and are restricted to the invited email. Share the link privately; this feature does not send an email automatically.</p>`:'<p class="subtle-note">Ask the workspace owner or an admin to invite new colleagues.</p>'}</div></div>`;}
function settingsPage(){return `<div class="settings-grid"><section class="panel"><div class="panel-title"><div><h2>Your profile</h2><p>Update your account display name</p></div></div><form id="profile-form" class="form-stack"><label class="field">Full name<input name="name" required maxlength="120" value="${h(state.user.name)}"></label><label class="field">Account email<input value="${h(state.user.email)}" disabled></label><label class="field">Organization<input value="${h(state.user.orgName)}" disabled></label><button class="button button-dark" type="submit">Save profile</button></form></section><section class="panel"><div class="panel-title"><div><h2>Security</h2><p>Change your account password</p></div></div><form id="password-form" class="form-stack"><label class="field">Current password<input name="oldPassword" type="password" required autocomplete="current-password"></label><label class="field">New password<input name="newPassword" type="password" required autocomplete="new-password" minlength="12" maxlength="128"></label><button class="button button-dark" type="submit">Update password</button><div class="settings-warning">Early access: email verification, password recovery and two-factor authentication have not been enabled. Use a unique password and avoid storing highly sensitive customer information.</div></form></section><section class="panel orbiqra-appearance-panel"><div class="panel-title"><div><h2>Appearance</h2><p>Choose the color mode for your Orbiqra dashboard.</p></div></div><div class="orbiqra-appearance-actions"><button id="appearance-theme-toggle" class="button button-dark" type="button" aria-pressed="true">Switch to Light Mode</button><span>Changes are saved automatically.</span></div><details class="orbiqra-theme-reference"><summary>View Pinterest theme animation reference</summary><div class="orbiqra-theme-embed"><iframe src="https://assets.pinterest.com/ext/embed.html?id=893331276102476946" loading="lazy" height="532" width="345" title="Pinterest light and dark mode animation reference" frameborder="0" scrolling="no" referrerpolicy="strict-origin-when-cross-origin"></iframe></div></details></section></div>`;}

const forms={
  leads:[['name','Customer name','text',true],['company','Business / property','text'],['email','Email','email'],['phone','Phone','tel'],['service','Service requested','text'],['source','Lead source','text'],['value','Opportunity value (USD)','number'],['status','Sales stage','select',false,STATUS],['nextFollowup','Next follow-up','date'],['notes','Notes','textarea']],
  quotes:[['title','Quote title','text',true],['customer','Customer name','text',true],['amount','Quote amount (USD)','number'],['status','Quote status','select',false,['Draft','Sent','Accepted','Declined']],['validUntil','Valid until','date'],['notes','Notes','textarea']],
  tasks:[['title','Task title','text',true],['due','Due date','date'],['status','Status','select',false,['Open','In Progress','Done']],['notes','Details','textarea']]
};
function fieldControl(field,item){const [key,label,kind,required=false,values=[]]=field;const value=item?.[key]??'';const str=kind==='textarea'?`<textarea name="${key}" maxlength="3000">${h(value)}</textarea>`:kind==='select'?`<select name="${key}">${values.map(v=>`<option ${value===v?'selected':''} value="${h(v)}">${h(v)}</option>`).join('')}</select>`:`<input name="${key}" type="${kind}" value="${h(value)}" ${required?'required':''} ${kind==='number'?'min="0" max="1000000000" step="0.01"':''} maxlength="${kind==='tel'?'50':'200'}">`;return `<label class="field ${kind==='textarea'?'wide':''}">${label}${str}</label>`;}
function openRecord(type,id){const existing=id?state.records[type].find(x=>x.id===id):null; if(id&&!existing){toast('Record not found','error');return; }const label={leads:'lead',quotes:'quote',tasks:'task'}[type];$('modal-root').innerHTML=`<div class="modal-backdrop" role="dialog" aria-modal="true"><div class="modal"><div class="modal-head"><h2>${existing?'Edit':'New'} ${label}</h2><button class="modal-close" data-action="close-modal" aria-label="Close dialog">×</button></div><form id="record-form" class="form-stack" data-type="${type}" data-id="${h(id||'')}"><div class="form-cols">${forms[type].map(f=>fieldControl(f,existing)).join('')}</div><p class="subtle-note">Information is saved privately to your business workspace.</p><div class="modal-footer"><button class="button button-light" type="button" data-action="close-modal">Cancel</button><button class="button button-accent" type="submit">${existing?'Save changes':'Create '+label}</button></div></form></div></div>`;}
function closeModal(){$('modal-root').innerHTML='';}
async function saveRecord(form){const type=form.dataset.type,id=form.dataset.id,fd=new FormData(form),body={};for(const [key,,kind] of forms[type])body[key]=kind==='number'?Number(fd.get(key)||0):fd.get(key);if(id){const prior=state.records[type].find(x=>x.id===id);body.id=id;body.updatedAt=prior?.updatedAt;}
 const button=form.querySelector('[type="submit"]');button.disabled=true;button.textContent='Saving…';
 try{await api(`/api/records?type=${type}`,id?'PATCH':'POST',body);closeModal();toast(id?'Record updated':'Record created');await loadType(type);renderPage();}
 catch(e){toast(e.message,'error');button.disabled=false;button.textContent='Save changes';}}
async function deleteRecord(type,id){if(!confirm('Delete this record permanently? This cannot be undone.'))return;try{await api(`/api/records?type=${type}`,'DELETE',{id});toast('Record deleted');await loadType(type);renderPage();}catch(e){toast(e.message,'error');}}
async function moveStage(id,status){const x=state.records.leads.find(v=>v.id===id);if(!x)return;try{await api('/api/records?type=leads','PATCH',{...x,status});toast(`Moved to ${status}`);await loadType('leads');renderPage();}catch(e){toast(e.message,'error');renderPage();}}
function exportLeads(){const columns=['name','company','email','phone','service','source','value','status','notes','nextFollowup'];const cell=s=>{let t=String(s??'');if(/^[=+@-]/.test(t))t=`'${t}`;return `"${t.replace(/"/g,'""')}"`;};const rows=[columns.join(','),...state.records.leads.map(x=>columns.map(k=>cell(x[k])).join(','))];const data=new Blob(['\ufeff'+rows.join('\r\n')],{type:'text/csv;charset=utf-8'});const uri=URL.createObjectURL(data);const a=document.createElement('a');a.href=uri;a.download='leadpilot-leads.csv';a.click();setTimeout(()=>URL.revokeObjectURL(uri),1000);}
function updateSearch(){const target=$('leads-results');if(target)target.innerHTML=filteredLeadContent();}

async function logout(){try{await api('/api/auth','POST',{action:'logout'});}catch{ /* local state still clears */ }state.user=null;state.records={leads:[],quotes:[],tasks:[]};location.hash='#/login';toast('You have signed out');}

window.addEventListener('hashchange', route);
document.addEventListener('click',async e=>{
 const t=e.target.closest('[data-action]');if(!t)return;
 const action=t.dataset.action;
 if(action==='logout')return logout();
 if(action==='ai-create-task'){
   const suggestion=state.automation?.suggestions?.[Number(t.dataset.index)];
   if(!suggestion)return toast('Suggestion is no longer available','error');
   t.disabled=true;
   try{
     await api('/api/records?type=tasks','POST',{title:suggestion.title,leadId:suggestion.leadId,due:suggestion.due,status:'Open',notes:suggestion.notes});
     toast('Follow-up task added');
     await refreshPage();
   }catch(err){toast(err.message,'error');t.disabled=false;}
   return;
 }
 if(action==='nav'){location.hash=`#/app/${t.dataset.page}`;return;}
 if(action==='new-record')return openRecord(t.dataset.type);
 if(action==='edit-record')return openRecord(t.dataset.type,t.dataset.id);
 if(action==='close-modal')return closeModal();
 if(action==='refresh')return refreshPage();
 if(action==='export')return exportLeads();
 if(action==='delete-record')return deleteRecord(t.dataset.type,t.dataset.id);
 if(action==='copy-invite'){
   try{await navigator.clipboard.writeText(t.dataset.url);toast('Invitation link copied');}
   catch{toast('Copy this link manually','error');}
 }
 if(action==='disable-member'){
   if(!confirm(`Disable account ${t.dataset.email}? This will end their access.`))return;
   try{await api('/api/team','POST',{action:'disable',email:t.dataset.email});state.members=(await api('/api/team')).members;renderPage();toast('Member access disabled');}
   catch(err){toast(err.message,'error');}
 }
});
document.addEventListener('submit',async event=>{
 if(event.target.id!=='ai-compose-form') return;
 event.preventDefault();
 const form=event.target, button=form.querySelector('button[type="submit"]'), output=$('ai-result');
 const message=$('ai-prompt')?.value.trim() || '';
 if(message.length<5) return toast('Enter a longer request','error');
 button.disabled=true;button.textContent='Generating...';output.hidden=false;output.textContent='Requesting a draft from AI Gateway...';
 try{
   const result=await api('/api/ai','POST',{action:'draft',message});
   output.textContent=result.text+'\n\nDraft only — review before sending.';
 }catch(error){output.textContent=error.message;}
 finally{button.disabled=false;button.textContent='Generate draft ✦';}
});
document.addEventListener('change',async e=>{if(e.target.matches('[data-action="stage-change"]'))return moveStage(e.target.dataset.id,e.target.value);if(e.target.id==='stage-filter')updateSearch();});
document.addEventListener('input',e=>{if(e.target.id==='search-input'){state.search=e.target.value;updateSearch();}});
document.addEventListener('submit',async e=>{
 const form=e.target;
 if(!['record-form','invite-form','profile-form','password-form'].includes(form.id))return;
 e.preventDefault();
 if(form.id==='record-form')return saveRecord(form);
 const data=new FormData(form);const btn=form.querySelector('[type="submit"]');btn.disabled=true;
 try{
   if(form.id==='invite-form'){
     const r=await api('/api/team','POST',{action:'invite',email:data.get('email'),role:data.get('role')});
     const url=`${location.origin}/#/join/${r.inviteCode}`;
     $('invitation-link').innerHTML=`<p class="subtle-note">Share this private link with <b>${h(r.email)}</b>:</p><div class="invite-code">${h(url)}</div><button class="button button-light button-small" type="button" data-action="copy-invite" data-url="${h(url)}">Copy invitation link</button>`;
     form.reset();toast('Invitation link generated');
   } else if(form.id==='profile-form') {
     const r=await api('/api/auth','POST',{action:'profile',name:data.get('name')});state.user=r.user;toast('Profile saved');
   } else if(form.id==='password-form'){
     await api('/api/auth','POST',{action:'password',oldPassword:data.get('oldPassword'),newPassword:data.get('newPassword')});form.reset();toast('Password updated and other sessions revoked');
   }
 }catch(err){toast(err.message,'error');}finally{btn.disabled=false;}
});
$('mobile-menu-btn').addEventListener('click',()=>{$('mobile-app-menu').classList.toggle('hidden');});
$('modal-root').addEventListener('click',e=>{if(e.target.classList.contains('modal-backdrop'))closeModal();});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal();});
// Responsive marketing navigation (stays separate from the authenticated app menu).
const siteMenuButton=$('site-menu-toggle');
const siteMobileNav=$('site-mobile-nav');
function toggleSiteMenu(open) {
 if(!siteMenuButton||!siteMobileNav)return;
 siteMobileNav.hidden=!open;
 siteMenuButton.setAttribute('aria-expanded',String(open));
 siteMenuButton.setAttribute('aria-label',open?'Close navigation':'Open navigation');
}
siteMenuButton?.addEventListener('click',()=>toggleSiteMenu(siteMobileNav.hidden));
siteMobileNav?.addEventListener('click',event=>{if(event.target.closest('a'))toggleSiteMenu(false);});
document.addEventListener('keydown',event=>{if(event.key==='Escape')toggleSiteMenu(false);});
window.addEventListener('hashchange',()=>toggleSiteMenu(false));
window.addEventListener('resize',()=>{if(window.innerWidth>920)toggleSiteMenu(false);});

/* Convert design-preview icon markers into lightweight accessible outlined SVGs. */
for (const node of document.querySelectorAll('[data-glass-icon]')){
  const name=node.getAttribute('data-glass-icon');
  if (Object.hasOwn(GLASS_ICON_PATHS,name)) {
    node.innerHTML=glassOutlineIcon(name, node.classList.contains('lp-mini-icon')?23:17);
    node.classList.add('glass-icon-ready');
  }
}
const glassStage=document.querySelector('.lp-hero-stage');
if(glassStage && window.matchMedia && !window.matchMedia('(prefers-reduced-motion: reduce)').matches){
  let raf=0;
  glassStage.addEventListener('pointermove',evt=>{
    if(evt.pointerType!=='mouse')return;
    if(raf)cancelAnimationFrame(raf);
    raf=requestAnimationFrame(()=>{
      const rect=glassStage.getBoundingClientRect();
      const x=((evt.clientX-rect.left)/rect.width-.5)*2;
      const y=((evt.clientY-rect.top)/rect.height-.5)*2;
      glassStage.style.setProperty('--gl-shift-x',`${(x*8).toFixed(1)}px`);
      glassStage.style.setProperty('--gl-shift-y',`${(y*5).toFixed(1)}px`);
      raf=0;
    });
  },{passive:true});
  glassStage.addEventListener('pointerleave',()=>{
    glassStage.style.setProperty('--gl-shift-x','0px');
    glassStage.style.setProperty('--gl-shift-y','0px');
  });
}


/* Collapsible desktop navigation. Only one sidebar mode is visible at a time. */
(function setupCollapsibleSidebar(){
 const sidebar=document.getElementById('orbiqra-collapsible-sidebar');
 const open=document.getElementById('orbiqra-rail-open');
 const close=document.getElementById('orbiqra-sidebar-close');
 if(!sidebar||!open||!close)return;
 function expanded(on){
  sidebar.classList.toggle('orbiqra-expanded',on);
  open.setAttribute('aria-expanded',String(on));
  close.setAttribute('aria-expanded',String(on));
 }
 expanded(false);
 open.addEventListener('click',()=>expanded(true));
 close.addEventListener('click',()=>expanded(false));
 sidebar.querySelectorAll('.orbiqra-collapsed-rail a[href]').forEach(link=>link.addEventListener('click',()=>expanded(true)));
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&sidebar.classList.contains('orbiqra-expanded')){expanded(false);open.focus();}});
})();


/* Orbiqra desktop 3D pointer tilt */
(function initOrbiqra3D(){
 const stage=document.querySelector('.website.nova .nova-hero-split .nova-stage');
 if(!stage||!window.matchMedia('(hover: hover) and (min-width: 921px) and (prefers-reduced-motion: no-preference)').matches)return;
 let raf=0;
 stage.addEventListener('pointermove',event=>{
   if(raf)return;
   raf=requestAnimationFrame(()=>{
     const r=stage.getBoundingClientRect();
     const x=Math.max(-1,Math.min(1,(event.clientX-r.left)/r.width*2-1));
     const y=Math.max(-1,Math.min(1,(event.clientY-r.top)/r.height*2-1));
     stage.style.setProperty('--oq-tilt-y',(-x*7).toFixed(2)+'deg');
     stage.style.setProperty('--oq-tilt-x',(y*5).toFixed(2)+'deg');
     raf=0;
   });
 },{passive:true});
 stage.addEventListener('pointerleave',()=>{stage.style.setProperty('--oq-tilt-x','3deg');stage.style.setProperty('--oq-tilt-y','-5deg')},{passive:true});
})();

$('year').textContent = new Date().getFullYear();
(async()=>{await loadSession();await route();})();
