import { HttpError, guard, ensureMethod, checkOrigin, bodyJSON, requireUser, requireAdmin, respond } from '../lib/server.js';
import { billingFor, customerBillingConfig, paddleConfiguration, startCheckout, customerPortal } from '../lib/billing-server.js';

export default guard(async (req,res)=>{
  ensureMethod(req,'GET','POST');
  checkOrigin(req);
  const user=await requireUser(req);
  if(req.method==='GET') return respond(res,200,customerBillingConfig(await billingFor(user.orgId)));
  requireAdmin(user);
  const b=await bodyJSON(req);
  if(b.action==='checkout') return respond(res,200,await startCheckout(user,String(b.plan||'')));
  if(b.action==='portal') return respond(res,200,await customerPortal(user));
  throw new HttpError(400,'Unknown billing action');
});
