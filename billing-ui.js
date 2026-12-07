/* LeadPilot AI billing UI: displays provider-verified subscription state, never grants access from client events. */
function billingPage(){
  const billing = state.billing;
  if (!billing) return '<div class="panel"><p>Loading billing details…</p></div>';
  const sub=billing.subscription||{plan:'free',status:'free',paidAccess:false};
  const isBuyer=isAdmin();
  const active=sub.paidAccess;
  const statusText=sub.status==='free'?'Free early-access workspace':String(sub.status).replace(/_/g,' ');
  const badge=active?'<span class="tag tag-won">PAID ACCESS</span>':'<span class="tag">EARLY ACCESS</span>';
  const notice=!billing.enabled
    ?'<div class="notice">Payment checkout is not available yet. The merchant must complete Paddle onboarding, create subscription prices, and securely configure the server. No charge can occur now.</div>'
    : billing.mode==='sandbox'
      ?'<div class="notice">PAYMENT TEST MODE — Paddle sandbox transactions do not collect real money.</div>'
      : '<div class="notice">Payments are securely processed by Paddle. Charges occur only when you confirm them in the Paddle checkout.</div>';
  const cards=Object.entries(billing.plans).map(([id,p])=>{
    const available=p.checkoutReady&&isBuyer&&!active;
    const isPlanned=id!=='starter'&&!p.checkoutReady;
    const label=!isBuyer?'Workspace admin required':active?'Manage existing subscription':!p.checkoutReady?(isPlanned?'Coming soon':'Checkout unavailable'):`Subscribe for $${p.amountUsd}/month`;
    const planText=id==='starter'?'Live CRM: leads, quotes, follow-ups and team invites':id==='growth'?'Planned: expanded team workflows and reporting':'Planned: multi-location tools and priority onboarding';
    const previewNote=isPlanned?`<p class="subtle-note">${p.priceConfigured?'Paddle monthly price configured; checkout not yet launched.':'Pricing setup pending.'} Planned features are not yet included. <a href="/contact" style="text-decoration:underline">Ask about this tier</a></p>`:'';
    return `<article class="panel billing-plan billing-tier-${id}"><div class="billing-plan-glow"></div><div class="billing-plan-top"><span class="billing-plan-icon lp-icon-3d">${glassOutlineIcon(id==="starter"?"layers":id==="growth"?"users":"settings",23)}</span><span class="billing-plan-status">${p.checkoutReady?"AVAILABLE":"PLANNED"}</span></div><div class="price-name">${h(p.label)}</div><div class="billing-price">$${p.amountUsd}<small> / month, USD${isPlanned?' (planned)':''}</small></div><p class="subtle-note">${h(planText)}</p>${available?'<label class="field" style="margin:14px 0 12px">Discount code (optional)<input class="billing-discount-code" name="discountCode" maxlength="32" autocomplete="off" placeholder="Enter code before checkout"></label>':''}${previewNote}<button type="button" class="button ${id==='growth'?'button-accent':'button-light'}" data-action="checkout-plan" data-plan="${id}" ${available?'':'disabled'}>${h(label)}</button></article>`;
  }).join('');
  const recovery = billing.enabled && billing.mode==='live' && isBuyer && !active
    ? '<section class="panel" style="margin:18px 0 20px"><h3>Already subscribed in Paddle?</h3><p class="subtle-note">If your Paddle subscription is Active but LeadPilot still shows Early access, enter its subscription ID. We verify it directly with Paddle and securely match it to your workspace. No payment is created.</p><label class="field" style="max-width:470px;margin:14px 0">Paddle subscription ID<input id="paddle-existing-subscription-id" maxlength="30" autocomplete="off" placeholder="sub_..." aria-label="Paddle subscription ID"></label><button type="button" class="button button-dark" data-action="sync-subscription">Verify & sync existing subscription</button></section>'
    : '';
  return `${notice}${recovery}<div class="settings-grid"><section class="panel"><div class="panel-title"><div><h2>Current subscription</h2><p>Workspace billing status, verified by the server</p></div>${badge}</div><div class="metric-row"><span>Plan</span><strong>${h(sub.plan==='free'?'Early access':sub.plan)}</strong></div><div class="metric-row"><span>Status</span><strong>${h(statusText)}</strong></div>${sub.nextBilledAt?`<div class="metric-row"><span>Next billing date</span><strong>${h(sub.nextBilledAt.slice(0,10))}</strong></div>`:''}${sub.scheduledChange?.effective_at?`<p class="subtle-note">Scheduled change effective ${h(sub.scheduledChange.effective_at.slice(0,10))}</p>`:''}<p class="subtle-note">Only Paddle's verified server-to-server events can activate a paid subscription.</p>${isBuyer&&sub.customerPortalAvailable&&billing.enabled?'<button type="button" class="button button-dark" data-action="billing-portal">Manage subscription & invoices ↗</button>':''}</section><section class="panel"><div class="panel-title"><div><h2>How payments work</h2><p>Secure, recurring billing</p></div></div><p class="subtle-note">Choose a plan, review the price in Paddle Checkout, and confirm payment. Paddle handles card details, receipts, and tax calculation. Your status updates only after a verified Paddle webhook.</p><p class="subtle-note">During early access, workspace access remains available without a paid subscription. Future feature limits and paid-only access will be published before enforcement.</p></section></div><div class="billing-plans">${cards}</div><p class="subtle-note">No payment is taken without your confirmation in Paddle's checkout. Additional features may be introduced as LeadPilot evolves.</p>`;
}
async function initializePaddle(){
  if(window.Paddle && window.__leadpilotPaddleInitialized) return;
  const c=state.billing;
  if(!c?.enabled||!c.clientToken) throw new Error('Billing is not available yet');
  if(!window.Paddle){
    await new Promise((resolve,reject)=>{
      const node=document.createElement('script');node.src='https://cdn.paddle.com/paddle/v2/paddle.js';node.async=true;
      node.onload=resolve;node.onerror=()=>reject(new Error('Cannot load secure checkout. Please try again.'));
      document.head.appendChild(node);
    });
  }
  if(c.mode==='sandbox') window.Paddle.Environment.set('sandbox');
  window.Paddle.Initialize({token:c.clientToken,eventCallback:(event)=>{
    if(event.name==='checkout.completed'){
      toast('Payment submitted. Checking subscription status…');
      let attempts=0;
      const poll=async()=>{
        try{state.billing=await api('/api/billing');if(state.billing.subscription?.paidAccess){toast('Subscription confirmed!');if(state.page==='billing')renderPage();return;}}catch{}
        if(++attempts<8)setTimeout(poll,3500);
        else toast('Payment confirmation is processing. Refresh Billing later.','error');
      };
      setTimeout(poll,2500);
    }
  }});
  window.__leadpilotPaddleInitialized=true;
}
async function beginCheckout(plan,button){
  const codeField=button.closest('.billing-plan')?.querySelector('.billing-discount-code');
  const discountCode=String(codeField?.value||'').trim();
  if(discountCode && !/^[A-Za-z0-9]{1,32}$/.test(discountCode)) { toast('Discount codes must contain only letters and numbers (maximum 32).','error'); return; }
  button.disabled=true;const old=button.textContent;button.textContent='Opening secure checkout…';
  try{
    await initializePaddle();
    const checkout=await api('/api/billing','POST',{action:'checkout',plan});
    window.Paddle.Checkout.open({transactionId:checkout.transactionId,...(discountCode?{discountCode}:{}),customer:{email:state.user.email},settings:{displayMode:'overlay',theme:'light',showAddDiscounts:true}});
  }catch(e){toast(e.message,'error');}
  finally{button.disabled=false;button.textContent=old;}
}
async function openBillingPortal(button){
  button.disabled=true;
  try{const session=await api('/api/billing','POST',{action:'portal'});window.location.assign(session.url);}
  catch(e){toast(e.message,'error');button.disabled=false;}
}
async function syncPaddleSubscription(button){
  const id=String(document.getElementById('paddle-existing-subscription-id')?.value||'').trim();
  if(!/^sub_[a-z0-9]{26}$/.test(id)){toast('Copy your subscription ID (sub_...) from Paddle Subscriptions.','error');return;}
  button.disabled=true;const previousLabel=button.textContent;button.textContent='Verifying with Paddle…';
  try{
    state.billing=await api('/api/billing','POST',{action:'sync',subscriptionId:id});
    toast(state.billing.subscription?.paidAccess?'Paddle subscription verified and activated!':'Subscription synced. Check its status in Paddle.');
    if(state.page==='billing')renderPage();
  }catch(error){toast(error.message,'error');button.disabled=false;button.textContent=previousLabel;}
}
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-action]');if(!button)return;
  if(button.dataset.action==='checkout-plan')beginCheckout(button.dataset.plan,button);
  else if(button.dataset.action==='billing-portal')openBillingPortal(button);
  else if(button.dataset.action==='sync-subscription')syncPaddleSubscription(button);
});
