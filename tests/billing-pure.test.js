import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createCheckoutMetadata, verifyCheckoutMetadata, verifyWebhookSignature, planForPrice, hasPaidAccess } from '../lib/billing-pure.js';
const secret='s'.repeat(80);
const id='0193998c-2e12-7000-8000-df4d2a8c2556';
const priceId='pri_'+'a'.repeat(26);
test('checkout metadata is signed and cannot be forged',()=>{
  const m=createCheckoutMetadata(id,'starter',secret);
  assert.equal(verifyCheckoutMetadata(m,secret),true);
  assert.equal(verifyCheckoutMetadata({...m,lp_plan:'agency'},secret),false);
  assert.equal(verifyCheckoutMetadata({...m,lp_org:'0193998c-2e12-7000-8000-df4d2a8c2557'},secret),false);
  assert.equal(verifyCheckoutMetadata({...m,lp_proof:'a'.repeat(64)},secret),false);
});
test('checkout always uses server allowlisted Paddle prices',()=>{
  assert.equal(planForPrice([{price:{id:priceId},quantity:1}],{starter:priceId}),'starter');
  assert.equal(planForPrice([{price:{id:'pri_'+'b'.repeat(26)},quantity:1}],{starter:priceId}),null);
  assert.equal(planForPrice([{price:{id:priceId},quantity:2}],{starter:priceId}),null);
});
test('webhook validates signature and replay age against exact raw body',()=>{
  const raw='{"event_type":"subscription.created","x":1}';
  const timestamp=Math.floor(Date.now()/1000);
  const signature=crypto.createHmac('sha256','webhook-secret').update(`${timestamp}:${raw}`).digest('hex');
  const header=`ts=${timestamp};h1=${signature}`;
  assert.equal(verifyWebhookSignature(raw,header,'webhook-secret'),true);
  assert.equal(verifyWebhookSignature(raw+' ','ts='+timestamp+';h1='+signature,'webhook-secret'),false);
  assert.equal(verifyWebhookSignature(raw,header,'incorrect-secret'),false);
  assert.equal(verifyWebhookSignature(raw,header,'webhook-secret',(timestamp+1000)*1000),false);
});
test('entitlements are based on provider subscription state',()=>{
  assert.equal(hasPaidAccess('active'),true);
  assert.equal(hasPaidAccess('trialing'),true);
  assert.equal(hasPaidAccess('past_due'),true);
  assert.equal(hasPaidAccess('paused'),false);
  assert.equal(hasPaidAccess('canceled'),false);
});
