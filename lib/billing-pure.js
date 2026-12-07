import crypto from 'node:crypto';

export const BILLING_PLANS = Object.freeze({
  starter: { label: 'Starter', amountUsd: 99 },
  growth: { label: 'Growth', amountUsd: 299 },
  agency: { label: 'Agency', amountUsd: 999 }
});
export const BILLING_STATUSES = new Set(['active','trialing','past_due','paused','canceled']);
export const hasPaidAccess = status => ['active','trialing','past_due'].includes(status);

export function planForPrice(items, priceIds) {
  if (!Array.isArray(items) || items.length !== 1 || items[0].quantity !== 1) return null;
  const id = items[0]?.price?.id ?? items[0]?.price_id;
  if (!id) return null;
  return Object.keys(BILLING_PLANS).find(key => priceIds[key] === id) || null;
}
export function createCheckoutMetadata(orgId, plan, secret, nonce = crypto.randomBytes(16).toString('hex')) {
  if (!/^[0-9a-f-]{36}$/.test(orgId) || !BILLING_PLANS[plan] || !secret || secret.length < 48) throw new Error('Invalid checkout metadata');
  const data = { lp_org: orgId, lp_plan: plan, lp_nonce: nonce, lp_version: '1' };
  data.lp_proof = crypto.createHmac('sha256', secret).update(`leadpilot-billing:v1:${orgId}:${plan}:${nonce}`).digest('hex');
  return data;
}
export function verifyCheckoutMetadata(data, secret) {
  if (!data || typeof data !== 'object' || data.lp_version !== '1' || !/^[0-9a-f-]{36}$/.test(data.lp_org || '') || !BILLING_PLANS[data.lp_plan] || !/^[0-9a-f]{32}$/.test(data.lp_nonce || '') || !/^[0-9a-f]{64}$/.test(data.lp_proof || '') || !secret || secret.length < 48) return false;
  const expected = createCheckoutMetadata(data.lp_org, data.lp_plan, secret, data.lp_nonce).lp_proof;
  return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(data.lp_proof, 'hex'));
}
export function verifyWebhookSignature(rawBody, header, secret, clock = Date.now()) {
  if (typeof rawBody !== 'string' || !secret || typeof header !== 'string') return false;
  const fields = Object.fromEntries(header.split(';').map(item=>item.trim().split('=').map(s=>s.trim())).filter(pair=>pair.length===2));
  const ts = fields.ts;
  const sig = fields.h1;
  if (!/^\d{10}$/.test(ts||'') || !/^[0-9a-f]{64}$/i.test(sig||'')) return false;
  if (Math.abs(clock - Number(ts)*1000)>300000) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${ts}:${rawBody}`).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(sig.toLowerCase(), 'hex'));
}
