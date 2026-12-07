import { HttpError, guard, ensureMethod, respond } from '../lib/server.js';
import { verifyWebhookSignature } from '../lib/billing-pure.js';
import { syncSubscription } from '../lib/billing-server.js';

// Raw payload is mandatory for HMAC verification; parsed JSON must never be reserialized for verification.
export const config = { api: { bodyParser: false } };
async function rawBody(req) {
  const chunks=[];let n=0;
  for await (const chunk of req) { const buf=Buffer.from(chunk);n+=buf.length;if(n>262144)throw new HttpError(413,'Webhook too large');chunks.push(buf); }
  return Buffer.concat(chunks).toString('utf8');
}
export default guard(async(req,res)=>{
  ensureMethod(req,'POST');
  const secret=process.env.PADDLE_WEBHOOK_SECRET;
  if(!secret) throw new HttpError(503,'Webhook has not been configured');
  const raw=await rawBody(req);
  if(!verifyWebhookSignature(raw,req.headers['paddle-signature'],secret))throw new HttpError(401,'Invalid webhook signature');
  let event;
  try{event=JSON.parse(raw);}catch{throw new HttpError(400,'Invalid webhook JSON');}
  const result=await syncSubscription(event);
  if(!result.processed && ['unsigned_checkout_metadata','price_plan_mismatch','missing_transaction_metadata'].includes(result.reason)) console.warn('Paddle subscription not provisioned:',result.reason,event?.event_type,event?.event_id);
  return respond(res,200,{ok:true,processed:result.processed});
});
