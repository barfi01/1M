import { BILLING_PLANS, BILLING_STATUSES, hasPaidAccess, createCheckoutMetadata, verifyCheckoutMetadata, planForPrice } from './billing-pure.js';
import { HttpError, readBlob, writeBlob, timestamp } from './server.js';

const SECRET = () => process.env.SESSION_SECRET || '';
const PATH = org => process.env.PADDLE_ENVIRONMENT === 'live'
  ? `organizations/${org}/billing/live/current.json`
  : `organizations/${org}/billing/current.json`;
const KEYNAME = { starter: 'PADDLE_PRICE_STARTER', growth:'PADDLE_PRICE_GROWTH', agency:'PADDLE_PRICE_AGENCY' };
// Prices can be configured before a new tier is ready to sell.
// Keep unreleased tiers server-side disabled even if a user edits the checkout UI.
const isPlanReleased = plan => plan === 'starter' ||
  (plan === 'growth' && process.env.PADDLE_ENABLE_GROWTH_CHECKOUT === 'true') ||
  (plan === 'agency' && process.env.PADDLE_ENABLE_AGENCY_CHECKOUT === 'true');

export function paddleConfiguration() {
  const mode = process.env.PADDLE_ENVIRONMENT || 'sandbox';
  const priceIds = Object.fromEntries(Object.entries(KEYNAME).map(([p,k])=>[p,process.env[k]||'']));
  const clientToken = process.env.PADDLE_CLIENT_TOKEN || '';
  const active = (mode === 'sandbox' || mode === 'live') &&
    !!process.env.PADDLE_API_KEY && !!process.env.PADDLE_WEBHOOK_SECRET &&
    !!clientToken && clientToken.startsWith(mode==='live'?'live_':'test_') &&
    (/^pri_[a-z0-9]{26}$/.test(priceIds.starter));
  return { mode, enabled: active, clientToken: active ? clientToken : null, priceIds };
}
export async function billingFor(orgId) {
  const doc = await readBlob(PATH(orgId));
  return doc ? { ...doc.value, _etag: doc.etag } : null;
}
export function publicBilling(record) {
  if (!record) return { plan:'free', status:'free', paidAccess:false, customerPortalAvailable:false };
  const { plan, status, nextBilledAt, scheduledChange, updatedAt, paddleCustomerId } = record;
  return { plan, status, nextBilledAt: nextBilledAt||null, scheduledChange:scheduledChange||null, updatedAt, paidAccess:hasPaidAccess(status), customerPortalAvailable: Boolean(paddleCustomerId) };
}
export function customerBillingConfig(record) {
  const c = paddleConfiguration();
  return { enabled: c.enabled, mode:c.enabled ? c.mode : 'not_configured', clientToken:c.clientToken, plans:Object.fromEntries(Object.entries(BILLING_PLANS).map(([id,p])=>[id,{...p,priceConfigured:/^pri_[a-z0-9]{26}$/.test(c.priceIds[id]),checkoutReady:c.enabled && isPlanReleased(id) && /^pri_[a-z0-9]{26}$/.test(c.priceIds[id])}])), subscription:publicBilling(record) };
}
export async function paddleRequest(method, path, body) {
  if (!process.env.PADDLE_API_KEY) throw new HttpError(503,'Payment provider is not configured');
  const mode = process.env.PADDLE_ENVIRONMENT==='live' ? 'live':'sandbox';
  const base=mode==='live' ? 'https://api.paddle.com' : 'https://sandbox-api.paddle.com';
  let response;
  try {
    response=await fetch(`${base}${path}`,{ method, headers:{'Authorization':`Bearer ${process.env.PADDLE_API_KEY}`,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000) });
  } catch { throw new HttpError(502,'Payment provider is unavailable. Try again later'); }
  let result;
  try {result=await response.json();} catch {throw new HttpError(502,'Invalid payment provider response');}
  if(!response.ok || !result?.data){console.error('Paddle API response:',response.status,result?.error?.code||'unknown');if(path.startsWith('/subscriptions/') && response.status===403)throw new HttpError(503,'Paddle subscription verification requires a Live API key with Subscriptions: Read permission');if(path.startsWith('/subscriptions/') && response.status===404)throw new HttpError(404,'Subscription not found in Paddle Live');throw new HttpError(502,'Unable to complete the Paddle request. Check merchant configuration or try later');}
  return result.data;
}
export async function startCheckout(user, plan) {
  const config=paddleConfiguration();
  if(!config.enabled) throw new HttpError(503,'Live checkout is not enabled. The merchant must finish Paddle setup.');
  if(!BILLING_PLANS[plan]) throw new HttpError(400,'Invalid billing plan');
  if(!isPlanReleased(plan)) throw new HttpError(503,'This tier is planned and not open for paid checkout yet');
  if(!/^pri_[a-z0-9]{26}$/.test(config.priceIds[plan]||'')) throw new HttpError(503,'This plan is not yet available for checkout');
  // Before charging for a newly released tier, verify the actual Paddle catalog
  // amount and billing interval, not merely the user-configured price ID.
  if(plan!=='starter') {
    const price=await paddleRequest('GET',`/prices/${config.priceIds[plan]}`);
    const valid=price.id===config.priceIds[plan] && price.status==='active' &&
      price.type==='standard' && price.unit_price?.currency_code==='USD' &&
      price.unit_price?.amount===String(BILLING_PLANS[plan].amountUsd*100) &&
      price.billing_cycle?.interval==='month' && price.billing_cycle?.frequency===1 &&
      price.trial_period===null && (!price.unit_price_overrides || price.unit_price_overrides.length===0);
    if(!valid) throw new HttpError(409,'The Paddle price does not match this plan. Checkout is disabled to prevent an incorrect charge.');
  }
  const current=await billingFor(user.orgId);
  if (current && hasPaidAccess(current.status)) throw new HttpError(409,'You already have an active subscription. Use Manage Billing for changes.');
  const custom_data=createCheckoutMetadata(user.orgId,plan,SECRET());
  const data=await paddleRequest('POST','/transactions',{items:[{price_id:config.priceIds[plan],quantity:1}],collection_mode:'automatic',custom_data});
  if(!/^txn_[a-z0-9]{26}$/.test(data.id||'')) throw new HttpError(502,'Invalid checkout transaction');
  return { transactionId:data.id, mode:config.mode };
}
export async function customerPortal(user) {
  const record=await billingFor(user.orgId);
  if(!record?.paddleCustomerId || !/^ctm_[a-z0-9]{26}$/.test(record.paddleCustomerId)) throw new HttpError(404,'No subscription is linked to this workspace');
  const session=await paddleRequest('POST',`/customers/${record.paddleCustomerId}/portal-sessions`, record.paddleSubscriptionId?{subscription_ids:[record.paddleSubscriptionId]}:{});
  const url=session?.urls?.general?.overview;
  if (typeof url!=='string'||!url.startsWith('https://')||!new URL(url).hostname.endsWith('paddle.com')) throw new HttpError(502,'Payment portal unavailable');
  return { url };
}
// Recovery flow for a subscription already created in Paddle.
// Do not trust a pasted subscription ID alone: the Paddle API response must contain
// the signed, server-created checkout metadata bound to this workspace and plan.
export async function syncVerifiedSubscription(user, subscriptionId) {
  const id = String(subscriptionId || '').trim();
  if (process.env.PADDLE_ENVIRONMENT !== 'live') throw new HttpError(400, 'Existing subscription sync is only available in Paddle Live');
  if (!/^sub_[a-z0-9]{26}$/.test(id)) throw new HttpError(400, 'Enter a valid Paddle subscription ID (sub_...)');
  const sub = await paddleRequest('GET', `/subscriptions/${id}`);
  if (sub.id !== id || !BILLING_STATUSES.has(sub.status)) throw new HttpError(409, 'Paddle returned an invalid subscription');
  const metadata = sub.custom_data;
  if (!verifyCheckoutMetadata(metadata, SECRET()) || metadata.lp_org !== user.orgId)
    throw new HttpError(403, 'This subscription was not created for your LeadPilot workspace');
  const plan = planForPrice(sub.items, paddleConfiguration().priceIds);
  if (!plan || plan !== metadata.lp_plan) throw new HttpError(409, 'Subscription plan does not match the original LeadPilot checkout');
  const occurredAt = sub.updated_at || sub.created_at;
  if (!Number.isFinite(Date.parse(occurredAt || ''))) throw new HttpError(409, 'Paddle returned an invalid subscription update date');
  const result = await syncSubscription({
    event_type: 'subscription.updated',
    event_id: `verified_sync_${id}_${Date.parse(occurredAt)}`,
    occurred_at: occurredAt,
    data: sub
  });
  if (!result.processed && !['duplicate', 'old_event'].includes(result.reason))
    throw new HttpError(409, 'Subscription could not be synced: ' + result.reason);
  return customerBillingConfig(await billingFor(user.orgId));
}

export async function syncSubscription(event) {
  if(!event?.event_type?.startsWith('subscription.') || !event.data) return { processed:false, reason:'unhandled_event' };
  const sub=event.data;
  if(!/^sub_[a-z0-9]{26}$/.test(sub.id||'') || !BILLING_STATUSES.has(sub.status)) return { processed:false, reason:'invalid_subscription' };
  let custom=sub.custom_data;
  // Paddle copies custom data from transaction to subscription. For older/partial events, recover it from the initial transaction.
  if(!custom?.lp_proof && /^txn_[a-z0-9]{26}$/.test(sub.transaction_id||'')) {
    try {custom=(await paddleRequest('GET',`/transactions/${sub.transaction_id}`))?.custom_data;} catch {return {processed:false,reason:'missing_transaction_metadata'};}
  }
  if(!verifyCheckoutMetadata(custom, SECRET())) return { processed:false, reason:'unsigned_checkout_metadata' };
  const config=paddleConfiguration();
  const plan=planForPrice(sub.items,config.priceIds);
  if(!plan || plan!==custom.lp_plan) return {processed:false,reason:'price_plan_mismatch'};
  const eventAt=event.occurred_at;
  if (!Number.isFinite(Date.parse(eventAt||''))) return { processed:false, reason:'invalid_date' };
  const path=PATH(custom.lp_org);
  for (let attempt=0; attempt<3; attempt++) {
    const existing=await readBlob(path);
    const prev=existing?.value;
    if(prev?.lastEventId===event.event_id) return {processed:false,reason:'duplicate'};
    if(prev?.lastEventAt && Date.parse(prev.lastEventAt)>Date.parse(eventAt)) return {processed:false,reason:'old_event'};
    if(prev?.paddleSubscriptionId && prev.paddleSubscriptionId!==sub.id && prev.status!=='canceled' && prev.status!=='paused') return {processed:false,reason:'different_active_subscription'};
    const next={orgId:custom.lp_org,plan,status:sub.status,paddleSubscriptionId:sub.id,
      paddleCustomerId:sub.customer_id, nextBilledAt:sub.next_billed_at||null,
      scheduledChange:sub.scheduled_change||null, lastEventId:event.event_id,lastEventAt:eventAt, updatedAt:timestamp()};
    try {await writeBlob(path,next,existing?.etag);return {processed:true};}
    catch(e){if(!(e instanceof HttpError && e.status===409)||attempt===2)throw e;}
  }
  return {processed:false,reason:'conflict'};
}
